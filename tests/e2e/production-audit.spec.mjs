/**
 * Phase 8 — Independent production-readiness browser audit.
 *
 * Runs against an isolated local SQLite production build (`next start`) with
 * synthetic accounts only. No hosted Supabase, Gemini, VAPID or push services
 * are reachable (see PHASE8_ISOLATED_ENV below).
 *
 * Usage:  npm run build && node tests/e2e/production-audit.spec.mjs [--matrix]
 *   --matrix  also runs the full 7-width x EN/BN responsive matrix (slower)
 *
 * Writes:
 *   .shongi-local/production-audit/report.json   machine-readable results
 *   .shongi-local/production-audit/shots/*.png   every screenshot (gitignored)
 *   docs/screenshots/production-audit/*.png      curated subset for review
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const RUN_MATRIX = process.argv.includes("--matrix");
const PORT = 3171;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.join(process.cwd(), ".shongi-local", "production-audit");
const SHOTS_DIR = path.join(OUT_DIR, "shots");
const DOC_SHOTS_DIR = path.join(process.cwd(), "docs", "screenshots", "production-audit");
const DB_PATH = path.join(process.cwd(), ".shongi-local", `e2e-prod-audit-${process.pid}.sqlite`);

const checks = [];
const metrics = {};
function check(name, pass, detail = "") {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 600) });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${String(detail).slice(0, 200)}` : ""}`);
}

function removeDbFiles() {
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.unlinkSync(`${DB_PATH}${suffix}`);
    } catch {
      // ignore
    }
  }
}

function resolveChromiumExecutable() {
  try {
    const p = chromium.executablePath();
    if (p && fs.existsSync(p)) return p;
  } catch {
    // fallback below
  }
  const cacheRoot = path.join(process.env.LOCALAPPDATA || path.join(process.env.HOME || "", ".cache"), "ms-playwright");
  if (fs.existsSync(cacheRoot)) {
    for (const dir of fs.readdirSync(cacheRoot)) {
      if (dir.startsWith("chromium-")) {
        const c = path.join(cacheRoot, dir, "chrome-win64", "chrome.exe");
        if (fs.existsSync(c)) return c;
      }
      if (dir.startsWith("chromium_headless_shell-")) {
        const c = path.join(cacheRoot, dir, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
        if (fs.existsSync(c)) return c;
      }
    }
  }
  return undefined;
}

async function waitForServer(timeoutMs = 40000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/welcome`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error("Timed out waiting for production server");
}

async function api(jar, method, urlPath, body) {
  const headers = {};
  if (jar.cookie) headers.Cookie = jar.cookie;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  for (const sc of res.headers.getSetCookie?.() ?? []) {
    const pair = sc.split(";")[0];
    if (pair.startsWith("shongi_session=")) jar.cookie = pair;
  }
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json") ? await res.json().catch(() => null) : await res.text();
  return { status: res.status, ok: res.ok, data };
}

async function must(promise, label, expectStatus) {
  const r = await promise;
  const ok = expectStatus ? r.status === expectStatus : r.ok;
  if (!ok) throw new Error(`${label} failed: ${r.status} ${JSON.stringify(r.data).slice(0, 300)}`);
  return r;
}

async function createUser(o) {
  const jar = { cookie: "" };
  const s = await must(
    api(jar, "POST", "/api/auth/signup", {
      email: o.email,
      password: "Password123!",
      role: o.role,
      fullName: o.fullName,
      displayName: o.displayName,
      relationshipLabel: o.relationshipLabel,
      timezone: o.timezone,
      language: o.language || "en",
    }),
    `signup ${o.email}`,
    201
  );
  const code = s.data.localVerificationCode || s.data.verificationCode;
  await must(api(jar, "POST", "/api/auth/verify", { code }), `verify ${o.email}`);
  const ob = await must(
    api(jar, "POST", "/api/auth/onboarding", {
      displayName: o.displayName,
      relationshipLabel: o.relationshipLabel,
      language: o.language || "en",
      timezone: o.timezone,
      phone: o.phone || "",
      complete: true,
    }),
    `onboarding ${o.email}`
  );
  return { jar, profile: ob.data.profile };
}

async function contextFor(browser, user, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const eq = user.jar.cookie.indexOf("=");
  await ctx.addCookies([
    { name: user.jar.cookie.slice(0, eq), value: user.jar.cookie.slice(eq + 1), domain: "127.0.0.1", path: "/" },
  ]);
  return ctx;
}

async function go(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator("main").first().waitFor({ state: "visible", timeout: 20000 });
  await page.waitForTimeout(700);
}

async function shot(page, name, curated = false) {
  const p = path.join(SHOTS_DIR, `${name}.png`);
  await page.screenshot({ path: p, fullPage: false });
  if (curated) fs.copyFileSync(p, path.join(DOC_SHOTS_DIR, `${name}.png`));
}

async function layoutIssues(page) {
  return page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const clipped = [];
    const smallTargets = [];
    for (const el of Array.from(document.querySelectorAll("main *, header *, nav *"))) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const hasOwnText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
      if (hasOwnText) {
        const clips = cs.overflow === "hidden" || cs.overflowX === "hidden" || cs.textOverflow === "ellipsis" || cs.overflow === "clip";
        if (clips && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 3)) {
          clipped.push(el.textContent.trim().slice(0, 50));
        }
      }
      if ((el.tagName === "BUTTON" || el.tagName === "A") && r.width > 0) {
        if (r.height < 40 && r.width < 40 && !el.closest("[aria-hidden='true']")) {
          smallTargets.push((el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 40));
        }
      }
    }
    return { overflow, clipped: clipped.slice(0, 15), clippedCount: clipped.length, smallTargets: smallTargets.slice(0, 15), smallTargetCount: smallTargets.length };
  });
}

function trackRequests(page) {
  const log = { api: [], streams: 0, scripts: 0, scriptBytes: 0, images: 0, imageBytes: 0 };
  page.on("request", (req) => {
    const u = req.url();
    if (u.includes("/api/realtime/stream")) log.streams += 1;
    else if (u.includes("/api/")) log.api.push(`${req.method()} ${new URL(u).pathname}`);
  });
  page.on("response", async (res) => {
    const type = res.request().resourceType();
    if (type !== "script" && type !== "image") return;
    const len = Number(res.headers()["content-length"] || 0);
    if (type === "script") {
      log.scripts += 1;
      log.scriptBytes += len;
    } else {
      log.images += 1;
      log.imageBytes += len;
    }
  });
  return log;
}

async function navTiming(page) {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const lcp = performance.getEntriesByType("largest-contentful-paint").at(-1);
    return {
      domContentLoadedMs: Math.round(nav?.domContentLoadedEventEnd ?? 0),
      loadMs: Math.round(nav?.loadEventEnd ?? 0),
      transferKb: Math.round(
        performance.getEntriesByType("resource").reduce((s, e) => s + (e.transferSize || 0), 0) / 1024
      ),
      lcpMs: lcp ? Math.round(lcp.startTime) : null,
    };
  });
}

async function main() {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  fs.mkdirSync(DOC_SHOTS_DIR, { recursive: true });
  removeDbFiles();

  const nextBin = require.resolve("next/dist/bin/next");
  const server = spawn(process.execPath, [nextBin, "start", "-H", "127.0.0.1", "-p", String(PORT)], {
    env: {
      ...process.env,
      // PHASE8_ISOLATED_ENV: never let local E2E reach hosted Supabase/Postgres or Gemini
      SHONGI_BACKEND_MODE: "sqlite",
      SHONGI_LOCAL_DB_PATH: DB_PATH,
      SHONGI_EXPOSE_DEV_CODES: "true",
      NEXT_PUBLIC_APP_URL: BASE_URL,
      GEMINI_API_KEY: "",
      POSTGRES_URL: "",
      POSTGRES_PRISMA_URL: "",
      POSTGRES_URL_NON_POOLING: "",
      DATABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      VAPID_PRIVATE_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let serverLogs = "";
  server.stdout.on("data", (c) => (serverLogs += c.toString()));
  server.stderr.on("data", (c) => (serverLogs += c.toString()));

  let browser;
  try {
    await waitForServer();

    // ---------------------------------------------------------------- Seed
    const ma = await createUser({ email: "audit-ma@example.com", role: "guardian", fullName: "Rahima Khatun Chowdhury", displayName: "মা", relationshipLabel: "Mother", timezone: "Asia/Dhaka", language: "bn", phone: "+8801711223344" });
    const baba = await createUser({ email: "audit-baba@example.com", role: "guardian", fullName: "Kamrul Islam", displayName: "Baba", relationshipLabel: "Father", timezone: "Asia/Dhaka" });
    const mim = await createUser({ email: "audit-mim@example.com", role: "caregiver", fullName: "Farhana Mim", displayName: "Farhana", relationshipLabel: "Daughter", timezone: "Europe/London", phone: "+447700900123" });
    const rafi = await createUser({ email: "audit-rafi@example.com", role: "caregiver", fullName: "Rafi Ahmed", displayName: "Rafi", relationshipLabel: "Son", timezone: "Asia/Dhaka" });
    const stranger = await createUser({ email: "audit-stranger@example.com", role: "caregiver", fullName: "Unrelated User", displayName: "Stranger", relationshipLabel: "None", timezone: "Asia/Dhaka" });

    const inv1 = await must(api(ma.jar, "POST", "/api/invites", { intendedRole: "caregiver", isBound: true, poolNameIfCreating: "Chowdhury Bari" }), "invite mim", 201);
    await must(api(mim.jar, "POST", "/api/invites/redeem", { token: inv1.data.rawToken }), "redeem mim");
    const inv2 = await must(api(ma.jar, "POST", "/api/invites", { intendedRole: "caregiver", isBound: true }), "invite rafi", 201);
    await must(api(rafi.jar, "POST", "/api/invites/redeem", { token: inv2.data.rawToken }), "redeem rafi");
    const inv3 = await must(api(baba.jar, "POST", "/api/invites", { intendedRole: "caregiver", isBound: true, poolNameIfCreating: "Sylhet Home" }), "invite mim baba", 201);
    await must(api(mim.jar, "POST", "/api/invites/redeem", { token: inv3.data.rawToken }), "redeem mim baba");

    const maGrants = (await must(api(ma.jar, "GET", "/api/grants"), "ma grants")).data.grants;
    for (const g of maGrants) {
      await must(api(ma.jar, "PATCH", `/api/grants/${g.id}`, { status: "approved", shareMedicines: true, shareMeals: true, shareGames: true, shareCheckIns: true, shareEmergency: true, shareFinancial: g.caregiverId === mim.profile.id }), "approve ma grant");
    }
    const babaGrants = (await must(api(baba.jar, "GET", "/api/grants"), "baba grants")).data.grants;
    await must(api(baba.jar, "PATCH", `/api/grants/${babaGrants[0].id}`, { status: "approved", shareMedicines: true, shareMeals: false, shareEmergency: true }), "approve baba grant");

    await must(api(ma.jar, "POST", "/api/guardian/medications", { label: "Metformin XR", genericName: "Metformin", dosage: "500mg tablet", reminderTime: "08:00" }), "ma med");
    await must(api(baba.jar, "POST", "/api/guardian/medications", { label: "Amlodipine", dosage: "5mg tablet", reminderTime: "09:00" }), "baba med");
    await must(api(ma.jar, "POST", "/api/guardian/meals", { mealSlot: "lunch", adequacy: "full", foodNote: "ভাত, ডাল ও মাছ" }), "ma meal");

    // ----------------------------------------------------- API-level negatives
    const strangerCall = await api(stranger.jar, "GET", `/api/caregiver/call-window?parent=${ma.profile.id}`);
    check("Stranger cannot read a parent's call window (IDOR)", strangerCall.status === 403 || strangerCall.status === 404, `status ${strangerCall.status}`);
    const strangerVault = await api(stranger.jar, "GET", `/api/caregiver/vault?parent=${ma.profile.id}`);
    check("Stranger cannot list a parent's health vault", strangerVault.status === 403 || strangerVault.status === 404, `status ${strangerVault.status}`);
    const strangerExp = await api(stranger.jar, "GET", `/api/caregiver/expenses?parent=${ma.profile.id}`);
    check("Stranger cannot list a parent's expenses", strangerExp.status === 403 || strangerExp.status === 404, `status ${strangerExp.status}`);
    const crossTask = await api(mim.jar, "POST", "/api/caregiver/tasks", { guardianId: ma.profile.id, title: "Cross-family probe", ownerId: stranger.profile.id });
    check("Tasks cannot be assigned to someone outside the parent's care circle", crossTask.status === 400 || crossTask.status === 403, `status ${crossTask.status}`);

    browser = await chromium.launch({ headless: true, executablePath: resolveChromiumExecutable() });

    // --------------------------------------------- Perf: caregiver overview idle
    {
      const ctx = await contextFor(browser, mim);
      const page = await ctx.newPage();
      const log = trackRequests(page);
      await go(page, `${BASE_URL}/caregiver`);
      const timing = await navTiming(page);
      await page.waitForTimeout(8000);
      metrics.caregiverOverview1440 = { ...timing, apiRequestsFirst9s: log.api.length, apiBreakdown: log.api, realtimeStreamsOpened: log.streams, scripts: log.scripts };
      check("Caregiver overview opens at most 2 realtime streams per tab", log.streams <= 2, `${log.streams} streams`);
      check("Caregiver overview issues fewer than 15 API requests in its first 9s", log.api.length < 15, `${log.api.length} requests: ${[...new Set(log.api)].join(", ")}`);
      await ctx.close();
    }

    // ------------------------------------- Modal typing keeps focus (P0 probe)
    {
      const ctx = await contextFor(browser, mim);
      const page = await ctx.newPage();
      await go(page, `${BASE_URL}/caregiver?tab=family&parent=${ma.profile.id}`);
      const openBtn = page.getByRole("button", { name: /Create task|Add task|New task|দায়িত্ব যোগ/i }).first();
      await openBtn.click({ timeout: 10000 });
      const dialog = page.locator('[role="dialog"]').last();
      await dialog.waitFor({ state: "visible" });
      const titleInput = dialog.locator('input[type="text"], input:not([type])').first();
      await titleInput.click();
      await page.keyboard.type("Pharmacy pickup Thursday", { delay: 40 });
      const typed = await titleInput.inputValue();
      check("Typing in a caregiver modal keeps focus (no lost keystrokes)", typed === "Pharmacy pickup Thursday", `value="${typed}"`);
      await shot(page, "modal-task-typing-1440", true);
      // Persist through refresh
      const submit = dialog.getByRole("button", { name: /Create|Save|যোগ করুন|সংরক্ষণ/i }).last();
      await submit.click();
      await page.waitForTimeout(1200);
      await go(page, `${BASE_URL}/caregiver?tab=family&parent=${ma.profile.id}`);
      const bodyText = await page.locator("body").innerText();
      check("A task created in the UI is still listed after a full page refresh", bodyText.includes("Pharmacy pickup Thursday"), "");

      // Edit profile modal typing
      await go(page, `${BASE_URL}/caregiver?tab=profile`);
      await page.getByRole("button", { name: /Edit profile/i }).first().click();
      const pd = page.locator('[role="dialog"]').last();
      await pd.waitFor({ state: "visible" });
      const cityInput = pd.locator("input").filter({ hasNot: page.locator("[type=file]") }).nth(1);
      await cityInput.click();
      await cityInput.fill("");
      await page.keyboard.type("Manchester", { delay: 40 });
      const cityVal = await cityInput.inputValue();
      check("Typing in Edit Profile keeps focus", cityVal.endsWith("Manchester"), `value="${cityVal}"`);
      await page.keyboard.press("Escape");
      await ctx.close();
    }

    // ------------- Parent <-> Caregiver Doctor-Visit Share Approval & PDF Link
    {
      const createdShare = await must(
        api(mim.jar, "POST", "/api/caregiver/doctor-visit", {
          guardianId: ma.profile.id,
          dateFrom: "2026-12-01",
          dateTo: "2026-12-31",
          sections: ["medicines", "allergies"],
          lang: "bn",
          createShare: true,
          recipientLabel: "Ibn Sina Cardiology",
        }),
        "create doctor-visit share",
        201
      );
      const token = createdShare.data.rawToken;
      const beforeAllow = await fetch(`${BASE_URL}/api/caregiver/doctor-visit/share/${encodeURIComponent(token)}`);
      check("Doctor-visit share link is blocked (403) until the parent approves it", beforeAllow.status === 403, `status ${beforeAllow.status}`);

      const ctxMa = await contextFor(browser, ma, { viewport: { width: 390, height: 844 }, isMobile: true });
      const pageMa = await ctxMa.newPage();
      await go(pageMa, `${BASE_URL}/connect`);
      await pageMa.getByTestId("doctor-visit-share-requests").waitFor({ state: "visible", timeout: 10000 });
      await shot(pageMa, "parent-doctor-share-approval-390-bn", true);
      await pageMa.getByRole("button", { name: /শেয়ার করার অনুমতি দিন|Allow sharing/i }).first().click();
      await pageMa.waitForTimeout(800);
      await ctxMa.close();

      const afterAllow = await fetch(`${BASE_URL}/api/caregiver/doctor-visit/share/${encodeURIComponent(token)}`);
      const ct = afterAllow.headers.get("content-type") || "";
      const head = Buffer.from(await afterAllow.arrayBuffer()).subarray(0, 5).toString("ascii");
      check(
        "Parent-approved doctor-visit share link serves printable PDF",
        afterAllow.status === 200 && ct.includes("application/pdf") && head === "%PDF-",
        `status=${afterAllow.status} ct=${ct} head=${head}`
      );
    }

    // ----------------------------- Multi-sibling SOS coordination (Mim + Rafi)
    {
      const sos = await must(api(ma.jar, "POST", "/api/sos", { idempotencyKey: `audit-${Date.now()}` }), "trigger sos");
      const incidentId = sos.data.incident.id;
      const ctxM = await contextFor(browser, mim);
      const ctxR = await contextFor(browser, rafi);
      const pm = await ctxM.newPage();
      const pr = await ctxR.newPage();
      await go(pm, `${BASE_URL}/caregiver`);
      await go(pr, `${BASE_URL}/caregiver`);
      await pm.getByRole("button", { name: /I’m responding|আমি সাড়া দিচ্ছি/i }).first().click({ timeout: 10000 });
      await pr.waitForTimeout(3500);
      const rText = await pr.locator("body").innerText();
      check("Sibling sees who is leading an SOS without reloading", /Farhana|Mim/.test(rText) && /Take over|দায়িত্ব বুঝে নিন/.test(rText), "");
      await shot(pr, "sos-sibling-sees-leader-1440", true);
      const second = await api(rafi.jar, "POST", `/api/sos/${incidentId}/coordinate`, { action: "responder_accepted" });
      check("A second sibling cannot silently claim the same SOS (409)", second.status === 409, `status ${second.status}`);
      await must(api(ma.jar, "POST", `/api/sos/${incidentId}/resolve`, {}), "resolve sos");
      await ctxM.close();
      await ctxR.close();
    }

    // --------------------------------------- Offline / unstable connection
    {
      const ctx = await contextFor(browser, mim);
      const page = await ctx.newPage();
      await go(page, `${BASE_URL}/caregiver`);
      await ctx.setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event("offline")));
      await page.waitForTimeout(2500);
      const offText = await page.locator("body").innerText();
      check("Caregiver UI shows an offline state when the connection drops", /Offline|অফলাইন|Reconnecting|পুনরায় সংযোগ/i.test(offText), "");
      await shot(page, "offline-caregiver-1440", true);
      await page.getByRole("button", { name: /Gentle reminder|কোমল খোঁজ/i }).first().click().catch(() => undefined);
      await page.waitForTimeout(1500);
      const afterTap = await page.locator("body").innerText();
      check("Offline nudge never claims it was sent", !/Gentle reminder sent\./.test(afterTap), "");
      await ctx.setOffline(false);
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await page.waitForTimeout(4000);
      const onText = await page.locator("body").innerText();
      check("Caregiver UI recovers after reconnecting", !/^Offline$/m.test(onText), "");
      await ctx.close();
    }

    // ------------------------------------------- Microphone permission denied
    {
      const ctx = await contextFor(browser, mim, { permissions: [] });
      const page = await ctx.newPage();
      await page.addInitScript(() => {
        if (navigator.mediaDevices) {
          navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
        }
      });
      await go(page, `${BASE_URL}/caregiver?tab=family&parent=${ma.profile.id}`);
      const rec = page.getByRole("button", { name: /(Start recording|Record|রেকর্ড)/i }).first();
      if (await rec.count()) {
        await rec.click();
        await page.waitForTimeout(800);
        const t = await page.locator("body").innerText();
        check("Denied microphone shows a clear, non-crashing message", /Microphone permission|মাইক্রোফোন অনুমতি/i.test(t), "");
        await shot(page, "mic-denied-family-1440", true);
      } else {
        check("Denied microphone shows a clear, non-crashing message", false, "No Record button found on Family tab");
      }
      await ctx.close();
    }

    // ------------------------------------- Notification permission / push
    {
      const ctx = await contextFor(browser, mim, { permissions: [] });
      const page = await ctx.newPage();
      await go(page, `${BASE_URL}/caregiver?tab=alerts`);
      await page.getByRole("button", { name: /Enable browser push|ব্রাউজার পুশ চালু করুন/i }).first().click();
      await page.waitForTimeout(1500);
      const t = await page.locator("body").innerText();
      check("Push enablement never shows success when push is unavailable/denied", !/Browser push enabled/.test(t) && /(denied|VAPID|unsupported|প্রত্যাখ্যান|কনফিগার)/i.test(t), "");
      await ctx.close();
    }

    // ------------------------------------ Access revoked mid-session (Rafi)
    {
      const ctx = await contextFor(browser, rafi);
      const page = await ctx.newPage();
      await go(page, `${BASE_URL}/caregiver?tab=health&parent=${ma.profile.id}`);
      const before = await page.locator("body").innerText();
      const rafiGrant = maGrants.find((g) => g.caregiverId === rafi.profile.id);
      await must(api(ma.jar, "PATCH", `/api/grants/${rafiGrant.id}`, { status: "revoked" }), "revoke rafi");
      await page.waitForTimeout(4000);
      const live = await page.locator("body").innerText();
      await go(page, `${BASE_URL}/caregiver?tab=health&parent=${ma.profile.id}`);
      const after = await page.locator("body").innerText();
      check("Before revocation the sibling can see the parent's medicine", before.includes("Metformin"), "");
      check("Revoked sibling stops seeing medicine without reloading (live)", !live.includes("Metformin"), "");
      check("Revoked sibling cannot see medicine after reload", !after.includes("Metformin"), "");
      const apiAfter = await api(rafi.jar, "GET", `/api/caregiver/health-summary?parent=${ma.profile.id}`);
      check("Revoked sibling gets 403 from health-summary API", apiAfter.status === 403, `status ${apiAfter.status}`);
      await shot(page, "revoked-sibling-health-1440", true);
      await ctx.close();
    }

    // ------------------------ P1-8 Browser E2E: Health Vault Private Storage & Parent Privacy Cutoff
    {
      const ctxC = await contextFor(browser, mim);
      const pageC = await ctxC.newPage();
      await go(pageC, `${BASE_URL}/caregiver?tab=health&parent=${ma.profile.id}`);
      await pageC.getByTestId("upload-vault-btn").click();
      await pageC.waitForTimeout(300);

      const vaultForm = pageC.locator('[role="dialog"] form').first();
      await vaultForm.locator('input[required]').first().fill("Phase8 Private Vault Lab");
      const pdfBytes = Buffer.from("%PDF-1.4\n% Shongi Phase 8 private vault browser regression\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");
      await vaultForm.locator('input[type="file"]').setInputFiles({
        name: "phase8-lab.pdf",
        mimeType: "application/pdf",
        buffer: pdfBytes,
      });
      await vaultForm.locator('button[type="submit"]').click();
      await pageC.getByText("Phase8 Private Vault Lab").first().waitFor({ state: "visible", timeout: 10000 });

      // Confirm metadata-only list returns NO inline base64 blob and fetches short-lived signed URL
      const listRes = await api(mim.jar, "GET", `/api/caregiver/vault?parent=${ma.profile.id}`);
      const uploadedDoc = (listRes.data?.documents ?? []).find((d) => d.title === "Phase8 Private Vault Lab");
      check(
        "Health Vault browser upload stores binary in private object storage (metadata-only list)",
        Boolean(uploadedDoc) && !uploadedDoc.fileDataUrl && uploadedDoc.storageProvider !== "inline_legacy",
        uploadedDoc ? `provider=${uploadedDoc.storageProvider} size=${uploadedDoc.fileSizeBytes}B` : "missing uploaded doc"
      );

      let issuedSignedUrl = "";
      if (uploadedDoc) {
        const accessRes = await api(mim.jar, "GET", `/api/caregiver/vault?id=${uploadedDoc.id}`);
        issuedSignedUrl = accessRes.data?.file?.signedUrl || "";
        const dlRes = await fetch(`${BASE_URL}${issuedSignedUrl}`, {
          headers: { cookie: mim.jar.cookie },
        });
        check(
          "Health Vault short-lived signed URL streams PDF bytes to authorized caregiver",
          Boolean(issuedSignedUrl) && dlRes.status === 200 && (await dlRes.text()).startsWith("%PDF-1.4"),
          `status ${dlRes.status}`
        );

        // Parent visits /connect and toggles document to private
        const ctxP = await contextFor(browser, ma, { viewport: { width: 390, height: 844 } });
        const pageP = await ctxP.newPage();
        await go(pageP, `${BASE_URL}/connect`);
        const privacyCard = pageP.getByTestId("parent-vault-privacy-card");
        await privacyCard.waitFor({ state: "visible", timeout: 10000 });
        const docToggleBtn = privacyCard.locator("li", { hasText: "Phase8 Private Vault Lab" }).getByRole("button").first();
        await docToggleBtn.click();
        await pageP.waitForTimeout(800);

        // Previously issued signed URL MUST immediately return 403!
        const revokedDl = await fetch(`${BASE_URL}${issuedSignedUrl}`, {
          headers: { cookie: mim.jar.cookie },
        });
        check(
          "Parent toggling Health Vault document private immediately blocks active signed URL (403)",
          revokedDl.status === 403,
          `status ${revokedDl.status}`
        );

        // Parent re-enables sharing so Caregiver can cleanly delete test fixture
        await docToggleBtn.click();
        await pageP.waitForTimeout(600);
        await ctxP.close();

        const delVaultRes = await api(mim.jar, "DELETE", `/api/caregiver/vault?id=${uploadedDoc.id}`);
        check("Authorized caregiver deletes Health Vault document and removes private object", delVaultRes.ok, `status ${delVaultRes.status}`);
      }
      await ctxC.close();
    }

    // ------------------------ Elderly Bengali parent with larger text at 360px & 320px nav check
    {
      const ctx320 = await contextFor(browser, ma, { viewport: { width: 320, height: 780 }, isMobile: true, hasTouch: true });
      const page320 = await ctx320.newPage();
      await go(page320, `${BASE_URL}/parent`);
      const clippedLabels = await page320.evaluate(() => {
        const nav = document.querySelector('nav[aria-label="Mobile navigation"]');
        if (!nav) return ["missing-nav"];
        const spans = Array.from(nav.querySelectorAll("a > span:last-child, button > span:last-child"));
        return spans
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => `${(el.textContent || "").trim()} (${el.scrollWidth}>${el.clientWidth})`);
      });
      check(
        "Parent mobile bottom-nav Bengali labels fit cleanly at 320px without ellipsis clipping",
        clippedLabels.length === 0,
        clippedLabels.join(", ") || "all 5 labels unclipped"
      );
      await ctx320.close();
    }

    {
      const ctx = await contextFor(browser, ma, { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
      const page = await ctx.newPage();
      const log = trackRequests(page);
      await go(page, `${BASE_URL}/parent`);
      metrics.parentToday360 = { ...(await navTiming(page)), apiRequests: log.api.length, realtimeStreamsOpened: log.streams };
      const toggle = page.getByRole("button", { name: /বড় লেখা|Toggle larger text/ }).first();
      await toggle.click();
      await page.waitForTimeout(600);
      const issues = await layoutIssues(page);
      check("Parent Today (BN, larger text, 360px) has no horizontal overflow", issues.overflow <= 2, `overflow ${issues.overflow}px`);
      const primary = page.getByRole("button", { name: /খেয়েছি|I took it/ }).first();
      if (await primary.count()) {
        const box = await primary.boundingBox();
        check("Parent primary dose action is at least 48px tall", (box?.height ?? 0) >= 48, `${box?.height}px`);
      }
      metrics.parentToday360LargeText = issues;
      await shot(page, "parent-today-bn-largetext-360", true);
      await ctx.close();
    }

    // ---------------------------------------------------- Reduced motion
    {
      const ctx = await contextFor(browser, ma, { reducedMotion: "reduce" });
      const page = await ctx.newPage();
      await go(page, `${BASE_URL}/parent`);
      await page.waitForTimeout(1500);
      const infinite = await page.evaluate(
        () => document.getAnimations().filter((a) => a.effect?.getTiming?.().iterations === Infinity && a.playState === "running").length
      );
      check("Reduced motion: no infinite animations keep running on Parent Today", infinite === 0, `${infinite} running infinite animations`);
      await ctx.close();
    }

    // -------------------------------------------- Slow 3G first load (parent — visual + true hydrated interactivity)
    {
      // Ensure Ma has a fresh due dose for slow-3G interactive confirmation check
      const beforeToday = await must(api(ma.jar, "GET", "/api/guardian/today"), "ma today before slow3g");
      const firstDose = (beforeToday.data?.doses ?? [])[0];
      if (firstDose && firstDose.status === "taken") {
        await api(ma.jar, "POST", `/api/guardian/doses/${firstDose.id}/action`, { action: "undo", reason: "Reset before slow-3G test" });
      }

      const ctx = await contextFor(browser, ma, { viewport: { width: 360, height: 780 } });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: (500 * 1024) / 8, uploadThroughput: (500 * 1024) / 8 });
      const t0 = Date.now();
      await page.goto(`${BASE_URL}/parent`, { waitUntil: "domcontentloaded", timeout: 120000 });
      await page.locator("main").first().waitFor({ state: "visible", timeout: 120000 });
      const mainVisibleMs = Date.now() - t0;
      const doseBtn = page.getByRole("button", { name: /খেয়েছি|I took it/ }).first();
      await doseBtn.waitFor({ state: "visible", timeout: 120000 }).catch(() => undefined);
      const actionVisibleMs = Date.now() - t0;

      // Measure TRUE hydrated interactivity: click the due dose button until React handles it & dispatches the take POST
      let actionInteractiveMs = -1;
      const doseConfirmPromise = page
        .waitForResponse((res) => res.url().includes("/api/guardian/doses/") && res.url().endsWith("/action") && res.status() < 400, { timeout: 60000 })
        .catch(() => null);
      const clickStart = Date.now();
      while (Date.now() - clickStart < 45000) {
        const visible = await doseBtn.isVisible().catch(() => false);
        if (visible) {
          await doseBtn.click({ timeout: 2000 }).catch(() => undefined);
        }
        const settled = await Promise.race([
          doseConfirmPromise.then((r) => Boolean(r)),
          page.waitForTimeout(250).then(() => false),
        ]);
        if (settled) {
          actionInteractiveMs = Date.now() - t0;
          break;
        }
      }
      const timing = await navTiming(page);
      metrics.parentTodaySlow3g = { mainVisibleMs, actionVisibleMs, actionInteractiveMs, ...timing };
      check(
        "Parent Today due medicine button becomes visible & genuinely interactive under slow 3G (< 12s)",
        actionVisibleMs < 12000 && actionInteractiveMs > 0 && actionInteractiveMs < 12000,
        `visible=${actionVisibleMs}ms, interactive=${actionInteractiveMs}ms, transfer=${timing.transferKb}KB`
      );
      // Restore dose to pending cleanly so subsequent responsive matrix shows the due card
      if (firstDose) {
        await api(ma.jar, "POST", `/api/guardian/doses/${firstDose.id}/action`, { action: "undo", reason: "Restore after slow-3G check" });
      }
      await ctx.close();
    }

    // ---------------------------------------------- Responsive matrix
    if (RUN_MATRIX) {
      const widths = [320, 360, 390, 430, 768, 1024, 1440];
      const parentPages = ["/parent", "/parent/medicines", "/adda", "/health", "/connect", "/profile"];
      const cgPages = ["overview", "health", "family", "alerts", "profile"];
      const matrix = [];
      for (const lang of ["en", "bn"]) {
        await must(api(ma.jar, "PATCH", "/api/auth/profile", { language: lang }), "ma lang");
        await must(api(mim.jar, "PATCH", "/api/auth/profile", { language: lang }), "mim lang");
        const ctxP = await contextFor(browser, ma);
        const ctxC = await contextFor(browser, mim);
        const pp = await ctxP.newPage();
        const pc = await ctxC.newPage();
        for (const w of widths) {
          await pp.setViewportSize({ width: w, height: w < 768 ? 800 : 900 });
          await pc.setViewportSize({ width: w, height: w < 768 ? 800 : 900 });
          for (const route of parentPages) {
            await go(pp, `${BASE_URL}${route}`);
            const iss = await layoutIssues(pp);
            const name = `parent${route.replace(/\//g, "-")}-${w}-${lang}`;
            await shot(pp, name, [360, 1440].includes(w) || (w === 320 && lang === "bn"));
            matrix.push({ page: `parent ${route}`, width: w, lang, ...iss });
          }
          for (const tab of cgPages) {
            await go(pc, `${BASE_URL}/caregiver${tab === "overview" ? "" : `?tab=${tab}`}`);
            const iss = await layoutIssues(pc);
            const name = `caregiver-${tab}-${w}-${lang}`;
            await shot(pc, name, [360, 1440].includes(w) || (w === 320 && lang === "bn"));
            matrix.push({ page: `caregiver ${tab}`, width: w, lang, ...iss });
          }
        }
        await ctxP.close();
        await ctxC.close();
      }
      metrics.responsiveMatrix = matrix;
      const overflowing = matrix.filter((m) => m.overflow > 2);
      check(
        `Responsive matrix: no horizontal overflow across ${matrix.length} page/width/language combinations`,
        overflowing.length === 0,
        overflowing.map((m) => `${m.page}@${m.width}/${m.lang}=${m.overflow}px`).join("; ")
      );
    }
    // Destructive probe last: a parent must not be able to call the caregiver deletion endpoint
    const guardianDelete = await api(baba.jar, "DELETE", "/api/caregiver/account", { password: "Password123!", confirmPhrase: "DELETE" });
    check("A parent cannot use the caregiver account-deletion endpoint", guardianDelete.status === 403, `status ${guardianDelete.status}`);

    // Caregiver deletion must preserve the parent's and siblings' shared records
    const rafiGrantAgain = maGrants.find((g) => g.caregiverId === rafi.profile.id);
    await must(api(ma.jar, "PATCH", `/api/grants/${rafiGrantAgain.id}`, { status: "approved", shareMedicines: true, shareEmergency: true }), "re-approve rafi");
    await must(api(mim.jar, "POST", "/api/caregiver/tasks", { guardianId: ma.profile.id, title: "Sibling-visible refill task" }), "mim task before delete");
    const del = await api(mim.jar, "DELETE", "/api/caregiver/account", { password: "Password123!", confirmPhrase: "DELETE" });
    check("Caregiver can delete their own account after re-authentication", del.ok, `status ${del.status}`);
    const rafiTasks = await api(rafi.jar, "GET", `/api/caregiver/tasks?parent=${ma.profile.id}`);
    const maToday = await api(ma.jar, "GET", "/api/guardian/today");
    check(
      "Deleting a caregiver keeps tasks they created visible to the remaining family",
      rafiTasks.ok && JSON.stringify(rafiTasks.data).includes("Sibling-visible refill task"),
      `status ${rafiTasks.status}`
    );
    check("Deleting a caregiver keeps the parent's own medicines intact", maToday.ok && JSON.stringify(maToday.data).includes("Metformin"), `status ${maToday.status}`);
    const relogin = await api({ cookie: "" }, "POST", "/api/auth/login", { email: "audit-mim@example.com", password: "Password123!" });
    check("A deleted caregiver can no longer sign in", relogin.status === 401, `status ${relogin.status}`);
  } catch (err) {
    check("Audit script completed without crashing", false, err?.stack || String(err));
    console.error(serverLogs.slice(-2500));
  } finally {
    await browser?.close();
    server.kill();
    removeDbFiles();
    const failed = checks.filter((c) => !c.pass);
    fs.writeFileSync(path.join(OUT_DIR, "report.json"), JSON.stringify({ when: new Date().toISOString(), checks, metrics }, null, 2));
    console.log(`\n${checks.length - failed.length}/${checks.length} audit checks passed. Report: ${path.join(OUT_DIR, "report.json")}`);
    if (failed.length) process.exitCode = 1;
  }
}

main();
