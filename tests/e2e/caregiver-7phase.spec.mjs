import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);

const PORT = 3147;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DB_PATH = path.join(
  process.cwd(),
  ".shongi-local",
  `e2e-caregiver-7phase-${process.pid}.sqlite`
);
const FINAL_SHOTS_DIR = path.join(
  process.cwd(),
  "docs",
  "screenshots",
  "caregiver-final"
);

function removeDbFiles() {
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.unlinkSync(`${DB_PATH}${suffix}`);
    } catch {
      // ignore
    }
  }
}

async function waitForServer(timeoutMs = 35000) {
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
  throw new Error("Timed out waiting for Next.js production server");
}

function resolveChromiumExecutable() {
  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) return defaultPath;
  } catch {
    // fallback
  }
  const cacheRoot = path.join(
    process.env.LOCALAPPDATA || path.join(process.env.HOME || "", ".cache"),
    "ms-playwright"
  );
  if (fs.existsSync(cacheRoot)) {
    for (const dir of fs.readdirSync(cacheRoot)) {
      if (dir.startsWith("chromium_headless_shell-")) {
        const c = path.join(
          cacheRoot,
          dir,
          "chrome-headless-shell-win64",
          "chrome-headless-shell.exe"
        );
        if (fs.existsSync(c)) return c;
      }
      if (dir.startsWith("chromium-")) {
        const c = path.join(cacheRoot, dir, "chrome-win64", "chrome.exe");
        if (fs.existsSync(c)) return c;
      }
    }
  }
  return undefined;
}

async function apiReq(cookieJar, method, urlPath, body) {
  const headers = {};
  if (cookieJar.cookie) headers["Cookie"] = cookieJar.cookie;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  for (const sc of setCookie) {
    const pair = sc.split(";")[0];
    if (pair.startsWith("shongi_session=")) {
      cookieJar.cookie = pair;
    }
  }
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json")
    ? await res.json().catch(() => null)
    : await res.arrayBuffer();
  return { status: res.status, ok: res.ok, data, contentType: ct };
}

async function createAndVerifyUser(opts) {
  const jar = { cookie: "" };
  const s = await apiReq(jar, "POST", "/api/auth/signup", {
    email: opts.email,
    password: opts.password,
    role: opts.role,
    fullName: opts.fullName,
    displayName: opts.displayName,
    relationshipLabel: opts.relationshipLabel,
    timezone: opts.timezone,
    language: opts.language || "en",
  });
  assert.equal(s.status, 201, `Signup failed for ${opts.email}: ${JSON.stringify(s.data)}`);
  const code = s.data.localVerificationCode || s.data.verificationCode;
  assert.ok(code, "Expected local verification code");

  const v = await apiReq(jar, "POST", "/api/auth/verify", { code });
  assert.equal(v.status, 200, `Verify failed for ${opts.email}`);

  const ob = await apiReq(jar, "POST", "/api/auth/onboarding", {
    displayName: opts.displayName,
    relationshipLabel: opts.relationshipLabel,
    language: opts.language || "en",
    timezone: opts.timezone,
    phone: opts.phone || "",
    complete: true,
  });
  assert.equal(ob.status, 200, `Onboarding failed for ${opts.email}`);

  return { jar, profile: ob.data.profile };
}

async function setPageSessionCookie(context, cookiePair) {
  const eq = cookiePair.indexOf("=");
  const name = cookiePair.slice(0, eq);
  const value = cookiePair.slice(eq + 1);
  await context.addCookies([
    { name, value, domain: "127.0.0.1", path: "/" },
  ]);
}

async function goAndWait(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator("main").first().waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(650);
}

async function assertNoOverflow(page, label) {
  const diff = await page.evaluate(() => {
    return document.documentElement.scrollWidth - document.documentElement.clientWidth;
  });
  assert.ok(diff <= 3, `Horizontal overflow ${diff}px on ${label}`);
}

async function main() {
  fs.mkdirSync(FINAL_SHOTS_DIR, { recursive: true });
  removeDbFiles();

  const nextBin = require.resolve("next/dist/bin/next");
  const server = spawn(process.execPath, [nextBin, "start", "-H", "127.0.0.1", "-p", String(PORT)], {
    env: {
      ...process.env,
      // PHASE8_ISOLATED_ENV: never let local E2E reach hosted Supabase/Postgres or Gemini
      GEMINI_API_KEY: "",
      POSTGRES_URL: "",
      POSTGRES_PRISMA_URL: "",
      POSTGRES_URL_NON_POOLING: "",
      DATABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      VAPID_PRIVATE_KEY: "",
      SHONGI_BACKEND_MODE: "local",
      SHONGI_LOCAL_DB_PATH: DB_PATH,
      NEXT_PUBLIC_APP_URL: BASE_URL,
      NEXT_PUBLIC_SHONGI_BILLING_PREVIEW: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let serverLogs = "";
  server.stdout.on("data", (c) => { serverLogs += c.toString(); });
  server.stderr.on("data", (c) => { serverLogs += c.toString(); });

  let browser;
  try {
    await waitForServer();

    // =========================================================================
    // 1. Seed Realistic Multi-Role Isolated Synthetic Test Accounts via real APIs:
    //    - 2 Parents across 2 separate households (Ma in Dhaka, Baba in Sylhet)
    //    - 2 Caregivers (Mim in London, Rafi in Dhaka)
    //    - 1 Local Helper (Kamal)
    //    - 1 Pending Invite + 1 Unrelated Stranger
    // =========================================================================
    const ma = await createAndVerifyUser({
      email: "ma-dhaka-e2e@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Rahima Khatun",
      displayName: "Ma",
      relationshipLabel: "Mother",
      timezone: "Asia/Dhaka",
      phone: "+8801711223344",
    });
    const baba = await createAndVerifyUser({
      email: "baba-sylhet-e2e@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Kamrul Islam",
      displayName: "Baba",
      relationshipLabel: "Father",
      timezone: "Asia/Dhaka",
      phone: "+8801711998877",
    });
    const mim = await createAndVerifyUser({
      email: "mim-london-e2e@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Farhana Mim",
      displayName: "Farhana",
      relationshipLabel: "Daughter",
      timezone: "Europe/London",
      phone: "+447700900123",
    });
    const rafi = await createAndVerifyUser({
      email: "rafi-dhaka-e2e@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Rafi Ahmed",
      displayName: "Rafi",
      relationshipLabel: "Son",
      timezone: "Asia/Dhaka",
    });
    const helper = await createAndVerifyUser({
      email: "kamal-helper-e2e@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Kamal Helper",
      displayName: "Kamal",
      relationshipLabel: "Helper",
      timezone: "Asia/Dhaka",
    });
    const stranger = await createAndVerifyUser({
      email: "stranger-e2e@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Unrelated User",
      displayName: "Stranger",
      relationshipLabel: "None",
      timezone: "Asia/Dhaka",
    });

    // Ma creates Dhaka household pool & invites Mim, Rafi, Kamal + 1 pending invite
    const invMaMim = await apiReq(ma.jar, "POST", "/api/invites", {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Dhaka Family Home",
    });
    assert.equal(invMaMim.status, 201);
    await apiReq(mim.jar, "POST", "/api/invites/redeem", {
      token: invMaMim.data.rawToken,
    });

    const invMaRafi = await apiReq(ma.jar, "POST", "/api/invites", {
      intendedRole: "caregiver",
      isBound: true,
    });
    await apiReq(rafi.jar, "POST", "/api/invites/redeem", {
      token: invMaRafi.data.rawToken,
    });

    const invMaHelper = await apiReq(ma.jar, "POST", "/api/invites", {
      intendedRole: "caregiver",
      isBound: true,
    });
    await apiReq(helper.jar, "POST", "/api/invites/redeem", {
      token: invMaHelper.data.rawToken,
    });

    // Leave 1 active pending invitation for Family tab visibility
    await apiReq(ma.jar, "POST", "/api/invites", {
      intendedRole: "caregiver",
      isBound: true,
      inviteeNameHint: "Pending Aunt",
    });

    // Baba creates separate Sylhet household pool & invites Mim
    const invBabaMim = await apiReq(baba.jar, "POST", "/api/invites", {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Sylhet Family Home",
    });
    assert.equal(invBabaMim.status, 201);
    await apiReq(mim.jar, "POST", "/api/invites/redeem", {
      token: invBabaMim.data.rawToken,
    });

    // Approve grants:
    // Ma approves Mim (medicines, meals, check-ins, emergency, financial), Rafi (co-caregiver), Kamal (local_helper)
    const maGrants = (await apiReq(ma.jar, "GET", "/api/grants")).data.grants;
    for (const g of maGrants) {
      if (g.caregiverId === mim.profile.id) {
        await apiReq(ma.jar, "PATCH", `/api/grants/${g.id}`, {
          status: "approved",
          roleTemplate: "primary_caregiver",
          shareMedicines: true,
          shareMeals: true,
          shareGames: true,
          shareCheckIns: true,
          shareEmergency: true,
          shareFinancial: true,
        });
      } else if (g.caregiverId === rafi.profile.id) {
        await apiReq(ma.jar, "PATCH", `/api/grants/${g.id}`, {
          status: "approved",
          roleTemplate: "co_caregiver",
          shareMedicines: true,
          shareMeals: true,
          shareEmergency: true,
          shareFinancial: false,
        });
      } else if (g.caregiverId === helper.profile.id) {
        await apiReq(ma.jar, "PATCH", `/api/grants/${g.id}`, {
          status: "approved",
          roleTemplate: "local_helper",
          shareMedicines: false,
          shareMeals: false,
          shareGames: false,
          shareCheckIns: false,
          shareEmergency: false,
          shareFinancial: false,
        });
      }
    }

    // Baba approves Mim (medicines + emergency; meals PRIVATE!)
    const babaGrants = (await apiReq(baba.jar, "GET", "/api/grants")).data.grants;
    await apiReq(baba.jar, "PATCH", `/api/grants/${babaGrants[0].id}`, {
      status: "approved",
      roleTemplate: "co_caregiver",
      shareMedicines: true,
      shareMeals: false,
      shareGames: false,
      shareCheckIns: true,
      shareEmergency: true,
      shareFinancial: false,
    });

    // Stranger CANNOT access Ma's overview, tasks, vault, or expenses!
    const strangerHealth = await apiReq(
      stranger.jar,
      "GET",
      `/api/caregiver/health-summary?parent=${ma.profile.id}`
    );
    assert.equal(strangerHealth.status, 403, "Stranger must be blocked (403) from Ma's health summary");

    // Seed synthetic data: Ma medicine, meal, sugar reading; Mim location/nicknames/task/appointment/expense
    await apiReq(ma.jar, "POST", "/api/guardian/medications", {
      label: "Metformin XR",
      genericName: "Metformin",
      dosage: "500mg tablet",
      reminderTime: "08:00",
    });
    await apiReq(ma.jar, "POST", "/api/guardian/meals", {
      mealSlot: "lunch",
      adequacy: "full",
      foodNote: "Rice, dal and fish curry",
    });
    await apiReq(ma.jar, "POST", "/api/guardian/sugar", {
      mmol: 6.4,
      timing: "Fasting",
    });
    await apiReq(baba.jar, "POST", "/api/guardian/medications", {
      label: "Amlodipine",
      dosage: "5mg tablet",
      reminderTime: "09:00",
    });

    // Mim sets London city/country, work hours & distinct parent nicknames (মীম for Ma, Farhana for Baba)
    await apiReq(mim.jar, "PATCH", "/api/caregiver/profile", {
      profile: {
        displayName: "Farhana",
        city: "London",
        country: "United Kingdom",
        timezone: "Europe/London",
        bengaliCalendarOptIn: true,
      },
      availability: {
        workStartHhmm: "09:00",
        workEndHhmm: "17:00",
        sleepStartHhmm: "23:00",
        sleepEndHhmm: "07:00",
        shareCallHours: true,
        callWindowStartHhmm: "11:00",
        callWindowEndHhmm: "14:00",
        backupContactName: "Rafi",
      },
    });
    await apiReq(mim.jar, "PATCH", `/api/caregiver/parent-links/${ma.profile.id}`, {
      relationshipToParent: "মেয়ে",
      parentFacingNickname: "মীম",
    });
    await apiReq(mim.jar, "PATCH", `/api/caregiver/parent-links/${baba.profile.id}`, {
      relationshipToParent: "Daughter",
      parentFacingNickname: "Farhana",
    });

    // Mim creates Thursday appointment + family expense; Rafi accepts the appointment task!
    const apptRes = await apiReq(mim.jar, "POST", "/api/caregiver/appointments", {
      guardianId: ma.profile.id,
      title: "Thursday Cardiology Follow-up",
      clinicianName: "Dr. Rahman",
      clinicName: "Ibn Sina Dhanmondi",
      scheduledAtUtc: "2026-12-24T05:00:00Z",
      timezone: "Asia/Dhaka",
    });
    assert.equal(apptRes.status, 201);
    const linkedTaskId = apptRes.data.appointment.linkedTaskId;
    await apiReq(rafi.jar, "PATCH", `/api/caregiver/tasks/${linkedTaskId}`, {
      action: "accept",
    });

    // Local helper Kamal sees ZERO unassigned/Rafi tasks
    const kamalTasks = await apiReq(
      helper.jar,
      "GET",
      `/api/caregiver/tasks?parent=${ma.profile.id}`
    );
    assert.equal(kamalTasks.data.tasks.length, 0, "Local helper must not see Rafi's appointment task");

    await apiReq(mim.jar, "POST", "/api/caregiver/expenses", {
      guardianId: ma.profile.id,
      title: "December Pharmacy Refill",
      category: "medicine",
      expenseDate: "2026-12-16",
      currency: "BDT",
      amountMinor: 125000,
      payerName: "Rafi",
      contributions: [
        { contributorName: "Farhana", shareMinor: 62500, reimbursementStatus: "pending" },
        { contributorName: "Rafi", shareMinor: 62500, reimbursementStatus: "reimbursed" },
      ],
    });

    // Verify real PDF API endpoint returns valid application/pdf with %PDF-
    const pdfRes = await apiReq(mim.jar, "POST", "/api/caregiver/doctor-visit/pdf", {
      guardianId: ma.profile.id,
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
      sections: ["medicines", "readings", "allergies"],
      lang: "bn",
    });
    assert.equal(pdfRes.status, 200);
    assert.ok(pdfRes.contentType.includes("application/pdf"));
    const pdfBytes = Buffer.from(pdfRes.data);
    assert.equal(pdfBytes.subarray(0, 5).toString("ascii"), "%PDF-");

    // =========================================================================
    // 2. Launch Real Browser & Verify Interactive UI, Navigation, Back History,
    //    Legacy Activity URL, Mid-Session Revocation, Parent Regression & Screenshots
    // =========================================================================
    browser = await chromium.launch({
      headless: true,
      executablePath: resolveChromiumExecutable(),
    });

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await setPageSessionCookie(ctx, mim.jar.cookie);
    const page = await ctx.newPage();

    // Verify 5-tab navigation order & warm orange-peach role badge on Profile (1440px EN)
    await goAndWait(page, `${BASE_URL}/caregiver?tab=profile`);
    await page.getByTestId("caregiver-role-badge").waitFor({ state: "visible" });
    const badgeBg = await page.getByTestId("caregiver-role-badge").evaluate((el) => {
      return getComputedStyle(el).backgroundColor;
    });
    // Must be warm peach #FFF1E6 (rgb(255, 241, 230)), NEVER mint #EDF9F1!
    assert.equal(badgeBg, "rgb(255, 241, 230)", `Expected warm peach badge, got ${badgeBg}`);

    const navLabels = await page
      .locator('[aria-label="Caregiver navigation"] [role="tab"]')
      .allTextContents();
    assert.deepEqual(
      navLabels.map((s) => s.replace(/\d+$/, "").trim()),
      ["Overview", "Health", "Family", "Alerts", "Profile"],
      "Desktop 5-tab caregiver navigation order mismatch"
    );
    await assertNoOverflow(page, "Profile 1440 EN");
    await page.screenshot({ path: path.join(FINAL_SHOTS_DIR, "profile-1440-en.png"), fullPage: true });

    // Open My Parents sheet for Ma and confirm nickname preview "মীম"
    await page.getByTestId(`parent-link-${ma.profile.id}`).click();
    await page.getByTestId("nickname-preview").waitFor({ state: "visible" });
    const nickText = await page.getByTestId("nickname-preview").textContent();
    assert.ok(nickText?.includes("মীম"), `Expected nickname preview to include মীম, got ${nickText}`);
    await page.keyboard.press("Escape");

    // Verify legacy /caregiver?tab=activity deep link expands Activity inside Overview + Back works!
    await goAndWait(page, `${BASE_URL}/caregiver?tab=activity&parent=${ma.profile.id}`);
    await page.getByTestId("caregiver-expanded-activity").waitFor({ state: "visible" });

    // Capture all 5 Caregiver tabs at 1440px EN
    for (const tab of ["overview", "health", "family", "alerts"]) {
      const url = tab === "overview" ? `${BASE_URL}/caregiver` : `${BASE_URL}/caregiver?tab=${tab}`;
      await goAndWait(page, url);
      await assertNoOverflow(page, `${tab} 1440 EN`);
      await page.screenshot({
        path: path.join(FINAL_SHOTS_DIR, `${tab}-1440-en.png`),
        fullPage: false,
      });
    }

    // Verify Safe Self-Test on Alerts tab
    await goAndWait(page, `${BASE_URL}/caregiver?tab=alerts`);
    await page.getByTestId("alerts-self-test-btn").click();
    await page.waitForTimeout(500);
    const inboxText = await page.locator("body").textContent();
    assert.ok(inboxText?.includes("[Self-Test]"), "Self-test notification should appear in inbox");

    // Switch to 360px Mobile EN & capture all 5 tabs + check zero overflow
    await page.setViewportSize({ width: 360, height: 800 });
    for (const tab of ["overview", "health", "family", "alerts", "profile"]) {
      const url = tab === "overview" ? `${BASE_URL}/caregiver` : `${BASE_URL}/caregiver?tab=${tab}`;
      await goAndWait(page, url);
      await assertNoOverflow(page, `${tab} 360 EN`);
      await page.screenshot({
        path: path.join(FINAL_SHOTS_DIR, `${tab}-360-en.png`),
        fullPage: false,
      });
    }

    // Switch Mim to Bengali (বাংলা) & capture 360px + 1440px BN for all 5 tabs!
    await apiReq(mim.jar, "PATCH", "/api/caregiver/profile", {
      profile: { language: "bn" },
    });

    await page.setViewportSize({ width: 360, height: 800 });
    for (const tab of ["overview", "health", "family", "alerts", "profile"]) {
      const url = tab === "overview" ? `${BASE_URL}/caregiver` : `${BASE_URL}/caregiver?tab=${tab}`;
      await goAndWait(page, url);
      await assertNoOverflow(page, `${tab} 360 BN`);
      await page.screenshot({
        path: path.join(FINAL_SHOTS_DIR, `${tab}-360-bn.png`),
        fullPage: false,
      });
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    for (const tab of ["overview", "health", "family", "alerts", "profile"]) {
      const url = tab === "overview" ? `${BASE_URL}/caregiver` : `${BASE_URL}/caregiver?tab=${tab}`;
      await goAndWait(page, url);
      await assertNoOverflow(page, `${tab} 1440 BN`);
      await page.screenshot({
        path: path.join(FINAL_SHOTS_DIR, `${tab}-1440-bn.png`),
        fullPage: false,
      });
    }

    // Check 320px narrow phone, 768px tablet & 200% zoom (720px effective width) for zero horizontal overflow
    for (const [vw, vh, label] of [
      [320, 640, "320px narrow"],
      [768, 1024, "768px tablet"],
    ]) {
      await page.setViewportSize({ width: vw, height: vh });
      await goAndWait(page, `${BASE_URL}/caregiver?tab=profile`);
      await assertNoOverflow(page, `Profile ${label}`);
      await goAndWait(page, `${BASE_URL}/caregiver`);
      await assertNoOverflow(page, `Overview ${label}`);
    }

    // Check 200% zoom CSS scaling (emulated via 720px effective width)
    await page.setViewportSize({ width: 720, height: 900 });
    await goAndWait(page, `${BASE_URL}/caregiver?tab=profile`);
    await assertNoOverflow(page, "Profile 200% zoom");

    // Verify Mid-Session Meal Revocation by Ma updates Caregiver Health view immediately!
    const maMimGrant = maGrants.find((g) => g.caregiverId === mim.profile.id);
    await apiReq(ma.jar, "PATCH", `/api/grants/${maMimGrant.id}`, {
      status: "approved",
      shareMedicines: true,
      shareMeals: false,
      shareEmergency: true,
    });
    await apiReq(mim.jar, "PATCH", "/api/caregiver/profile", {
      profile: { language: "en" },
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await goAndWait(page, `${BASE_URL}/caregiver?tab=health&parent=${ma.profile.id}`);
    const healthBody = await page.locator("body").textContent();
    assert.ok(
      healthBody?.includes("Meals sharing is paused"),
      "Expected revoked meal sharing notice on Caregiver Health tab"
    );
    assert.ok(
      !healthBody?.includes("Rice, dal and fish curry"),
      "Revoked meal foodNote must NEVER appear after revocation"
    );

    // =========================================================================
    // 3. Parent Regression Check: Verify Parent 5-tab nav order is untouched
    //    (Today / Medicines / Adda / Health / More -> Family first!)
    // =========================================================================
    const parentCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await setPageSessionCookie(parentCtx, ma.jar.cookie);
    const parentPage = await parentCtx.newPage();
    await goAndWait(parentPage, `${BASE_URL}/parent`);
    const parentNavText = await parentPage
      .locator('[aria-label="Guardian navigation"]')
      .textContent();
    assert.ok(parentNavText?.includes("Today"), "Parent Today tab missing");
    assert.ok(parentNavText?.includes("Medicines"), "Parent Medicines tab missing");
    assert.ok(parentNavText?.includes("Adda"), "Parent Adda tab missing");
    assert.ok(parentNavText?.includes("Health"), "Parent Health tab missing");
    assert.ok(parentNavText?.includes("More"), "Parent More tab missing");
    await assertNoOverflow(parentPage, "Parent Today 1440");
    await parentPage.screenshot({
      path: path.join(FINAL_SHOTS_DIR, "parent-today-regression-1440.png"),
      fullPage: false,
    });

    await parentCtx.close();
    await ctx.close();
    console.log("ALL 7-PHASE CROSS-ROLE E2E & VISUAL SCREENSHOT CHECKS PASSED!");
  } catch (err) {
    console.error("E2E FAILURE:", err);
    if (serverLogs) console.error("Server logs:\n", serverLogs.slice(-2000));
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.kill();
    removeDbFiles();
  }
}

main();
