import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);

const PORT = 3132;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DB_PATH = path.join(
  process.cwd(),
  ".shongi-local",
  `e2e-today-${process.pid}.sqlite`
);
const SHOT_DIR = path.join(process.cwd(), "docs", "screenshots", "today");
const VIDEO_DIR = path.join(process.cwd(), ".shongi-local", "today-videos");

// Valid 1x1 warm peach PNG bytes
const SAMPLE_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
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
        const candidate = path.join(
          cacheRoot,
          dir,
          "chrome-headless-shell-win64",
          "chrome-headless-shell.exe"
        );
        if (fs.existsSync(candidate)) return candidate;
      }
      if (dir.startsWith("chromium-")) {
        const candidate = path.join(cacheRoot, dir, "chrome-win64", "chrome.exe");
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

async function waitForServer(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/`);
      if (res.ok) return;
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("Timed out waiting for Next.js production server");
}

async function assertNoOverflow(page, label) {
  const diff = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  assert.ok(diff <= 2, `Horizontal overflow (${diff}px) on ${label}`);
}

async function assertMobileHeaderNoOverlap(page, label) {
  const boxes = await page.evaluate(() => {
    const sos = document.querySelector('[data-testid="header-sos-btn"]');
    const header = sos?.closest("header");
    const brand = header?.querySelector("a");
    if (!header || !sos || !brand) return null;
    const hRect = header.getBoundingClientRect();
    const sRect = sos.getBoundingClientRect();
    const bRect = brand.getBoundingClientRect();
    const controls = Array.from(header.querySelectorAll("button")).map((b) => {
      const r = b.getBoundingClientRect();
      return { left: r.left, right: r.right, width: r.width };
    });
    return {
      headerRight: hRect.right,
      brandLeft: bRect.left,
      brandRight: bRect.right,
      sosLeft: sRect.left,
      sosRight: sRect.right,
      maxControlRight: Math.max(...controls.map((c) => c.right)),
    };
  });
  assert.ok(boxes, `Header elements missing on ${label}`);
  assert.ok(
    boxes.brandRight <= boxes.sosLeft + 1,
    `Header brand (${boxes.brandRight}) overlaps SOS (${boxes.sosLeft}) on ${label}`
  );
  assert.ok(
    boxes.maxControlRight <= boxes.headerRight + 2,
    `Header control (${boxes.maxControlRight}) clips right edge (${boxes.headerRight}) on ${label}`
  );
}

async function signUpUser(
  page,
  { role, fullName, email, password, relationship, continueAlone = false }
) {
  await page.goto(`${BASE_URL}/auth?mode=signup&role=${role}`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('input[type="email"]');
  await page.getByPlaceholder(/Rabeya Begum|রাবেয়া বেগম/).fill(fullName);
  await page.getByPlaceholder("name@example.com").fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page
    .getByRole("button", { name: /Create account & verify|অ্যাকাউন্ট তৈরি করুন/i })
    .click();

  const codeBox = page.getByTestId("local-verify-code");
  await codeBox.waitFor({ state: "visible" });
  const rawText = (await codeBox.textContent()) || "";
  const match = rawText.match(/\b(\d{6})\b/);
  assert.ok(match, `Expected 6-digit verification code in ${rawText}`);

  await page.getByPlaceholder("123456").fill(match[1]);
  await page
    .getByRole("button", { name: /Verify & continue|যাচাই সম্পন্ন করুন/i })
    .click();

  await page.waitForURL(/\/onboarding/);
  const submitOnboardingBtn = page.getByRole("button", {
    name: /Open my Shongi home|Continue to Family Invite|সঙ্গীতে প্রবেশ করুন|আমন্ত্রণে এগিয়ে যান/i,
  });
  await submitOnboardingBtn.waitFor({ state: "visible" });
  if (relationship) {
    const relBtn = page.getByRole("button", {
      name: relationship,
      exact: true,
    });
    if (await relBtn.count()) {
      await relBtn.click();
    }
  }
  if (continueAlone) {
    const aloneBtn = page.getByRole("button", {
      name: /Continue alone|আপাতত একাই শুরু/i,
    });
    if (await aloneBtn.count()) {
      await aloneBtn.click();
    }
  }
  await submitOnboardingBtn.click();
}

async function main() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  fs.mkdirSync(VIDEO_DIR, { recursive: true });
  removeDbFiles();

  const nextBin = require.resolve("next/dist/bin/next");
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT)], {
    cwd: process.cwd(),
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
      PORT: String(PORT),
      SHONGI_BACKEND_MODE: "sqlite",
      SHONGI_LOCAL_DB_PATH: DB_PATH,
      SHONGI_EXPOSE_DEV_CODES: "true",
    },
    stdio: "pipe",
  });

  let browser;
  try {
    await waitForServer();
    const executablePath = resolveChromiumExecutable();
    browser = await chromium.launch({
      headless: true,
      executablePath,
    });

    // ------------------------------------------------------------------
    // 1. Opening Page Visual Regression Check (Untouched Cyera + Kivo)
    // ------------------------------------------------------------------
    const publicCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const publicPage = await publicCtx.newPage();
    await publicPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await publicPage.waitForTimeout(1600);
    await publicPage.screenshot({
      path: path.join(SHOT_DIR, "opening-after-1440-cyera.png"),
    });
    const skipBtn = publicPage.getByRole("button", { name: /Skip/i });
    if (await skipBtn.isVisible().catch(() => false)) {
      await skipBtn.click();
      await publicPage.waitForTimeout(700);
    }
    await assertNoOverflow(publicPage, "opening-1440");
    await publicPage.screenshot({
      path: path.join(SHOT_DIR, "opening-after-1440-kivo.png"),
    });
    await publicCtx.close();

    // ------------------------------------------------------------------
    // 2. Sign up Ma (Guardian) & Abir (Caregiver) + Connect Family Pool
    // ------------------------------------------------------------------
    const ctxMa = await browser.newContext({
      viewport: { width: 390, height: 844 },
      recordVideo: {
        dir: VIDEO_DIR,
        size: { width: 390, height: 844 },
      },
    });
    const pageMa = await ctxMa.newPage();
    await signUpUser(pageMa, {
      role: "guardian",
      fullName: "Molla Rahman",
      email: "today.ma.e2e@shongi.local",
      password: "Password123!",
      relationship: "Baba",
    });
    await pageMa.waitForURL(/\/parent/);

    // Invite Abir from Guardian API & sign up Abir in second context
    const inviteRes = await pageMa.request.post(`${BASE_URL}/api/invites`, {
      data: {
        intendedRole: "caregiver",
        isBound: true,
        poolNameIfCreating: "Molla Family",
      },
    });
    assert.equal(inviteRes.status(), 201);
    const { rawToken } = await inviteRes.json();

    const ctxAbir = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const pageAbir = await ctxAbir.newPage();
    await signUpUser(pageAbir, {
      role: "caregiver",
      fullName: "Abir Rahman",
      email: "today.abir.e2e@shongi.local",
      password: "Password123!",
      relationship: "Son",
      continueAlone: true,
    });
    await pageAbir.waitForURL(/\/caregiver/);

    const redeemRes = await pageAbir.request.post(
      `${BASE_URL}/api/invites/redeem`,
      { data: { token: rawToken } }
    );
    assert.equal(redeemRes.status(), 200);

    // Approve Abir's sharing grant so full caregiver overview renders
    const grantsRes = await pageMa.request.get(`${BASE_URL}/api/grants`);
    const grantsJson = await grantsRes.json();
    const grantId = grantsJson.grants[0].id;
    await pageMa.request.patch(`${BASE_URL}/api/grants/${grantId}`, {
      data: {
        status: "approved",
        shareMedicines: true,
        shareMeals: true,
        shareGames: true,
        shareCheckIns: true,
        shareEmergency: true,
      },
    });

    // ------------------------------------------------------------------
    // 3. Abir sends a Family Moment (Hug) -> Ma receives & sends love back
    // ------------------------------------------------------------------
    await pageAbir.goto(`${BASE_URL}/caregiver`, { waitUntil: "networkidle" });
    await pageAbir.getByTestId("family-moments-card").waitFor({ state: "visible" });
    await pageAbir.getByTestId("choose-moment-type-btn").click();
    await pageAbir.getByTestId("moment-type-hug").click();
    await pageAbir.getByTestId("submit-family-moment-btn").click();
    await pageAbir.getByText(/Love sent|ভালোবাসা পাঠানো/i).first().waitFor({
      state: "visible",
      timeout: 8000,
    });
    await pageAbir.screenshot({
      path: path.join(SHOT_DIR, "caregiver-moments-1440.png"),
      fullPage: true,
    });

    // Ma reloads /parent and sees Abir's real moment!
    await pageMa.goto(`${BASE_URL}/parent`, { waitUntil: "networkidle" });
    await pageMa.getByTestId("family-moments-card").waitFor({ state: "visible" });
    await pageMa.getByText(/Abir/i).first().waitFor({ state: "visible" });

    // Verify duplicate full-width SOS button is GONE and top header SOS works
    assert.equal(await pageMa.getByTestId("guardian-sos-cta").count(), 0);
    await assertMobileHeaderNoOverlap(pageMa, "mobile-390-en");

    // Tap header SOS -> opens modal -> close without creating incident
    await pageMa.getByTestId("header-sos-btn").click();
    await pageMa.getByRole("button", { name: /Activate Emergency SOS/i }).waitFor({
      state: "visible",
    });
    await pageMa.keyboard.press("Escape");
    const sosCheck = await (await pageMa.request.get(`${BASE_URL}/api/sos`)).json();
    assert.equal(sosCheck.activeIncident, null);

    // Ma sends love back -> heart bursts + persists!
    await pageMa.getByTestId("send-love-back-btn").click();
    await pageMa.getByText(/Love sent|ভালোবাসা পাঠানো/i).first().waitFor({
      state: "visible",
      timeout: 8000,
    });

    // ------------------------------------------------------------------
    // 4. Daily Mood Check-In (Private by Default)
    // ------------------------------------------------------------------
    await pageMa.getByTestId("mood-choice-great").click();
    await pageMa.getByTestId("save-mood-btn").click();
    await pageMa.getByTestId("mood-saved-status").waitFor({ state: "visible" });

    const abirHubAfterPrivateMood = await (
      await pageAbir.request.get(`${BASE_URL}/api/today/hub`)
    ).json();
    assert.equal(
      abirHubAfterPrivateMood.sharedFamilyMoods.length,
      0,
      "Private mood must NOT leak to caregiver"
    );

    // ------------------------------------------------------------------
    // 5. Daily Fun 3D Card Flip & Garden Plant Growth
    // ------------------------------------------------------------------
    await pageMa.getByTestId("daily-fun-reveal-btn").click();
    await pageMa.getByTestId("daily-fun-answer").waitFor({ state: "visible" });

    // ------------------------------------------------------------------
    // 6. Today's Memory Photo Upload
    // ------------------------------------------------------------------
    await pageMa.getByTestId("share-memory-open-btn").click();
    await pageMa.getByTestId("memory-file-input").setInputFiles({
      name: "tea-memory.png",
      mimeType: "image/png",
      buffer: SAMPLE_PNG_BUFFER,
    });
    await pageMa.getByTestId("memory-caption-input").fill("Veranda tea with Abir");
    await pageMa.getByTestId("memory-submit-btn").click();
    await pageMa.getByText("Veranda tea with Abir").first().waitFor({
      state: "visible",
      timeout: 8000,
    });

    // ------------------------------------------------------------------
    // 7. Shongi AI Companion Local Command Response
    // ------------------------------------------------------------------
    await pageMa.getByTestId("companion-open-btn").click();
    await pageMa.getByTestId("companion-quick-prompt").first().click();
    await pageMa.getByTestId("companion-transcript").waitFor({
      state: "visible",
      timeout: 8000,
    });
    await pageMa.keyboard.press("Escape");

    // ------------------------------------------------------------------
    // 8. Living Family Garden Tap & Modal Check
    // ------------------------------------------------------------------
    await pageMa.getByTestId("visit-garden-btn").click();
    await pageMa.getByText(/Stage \d of 5/i).waitFor({ state: "visible" });
    await pageMa.keyboard.press("Escape");

    // Capture Mobile 390 EN screenshot
    await pageMa.evaluate(() => window.scrollTo(0, 0));
    await pageMa.waitForTimeout(300);
    await assertNoOverflow(pageMa, "today-390-en");
    await pageMa.screenshot({
      path: path.join(SHOT_DIR, "today-after-390-en.png"),
      fullPage: true,
    });

    // Verify ALL required viewport widths (320, 360, 375, 412, 430, 768, 1440, 1920)
    const widths = [
      [320, 568],
      [360, 800],
      [375, 812],
      [412, 915],
      [430, 932],
      [768, 1024],
      [1440, 900],
      [1920, 1080],
    ];
    for (const [w, h] of widths) {
      await pageMa.setViewportSize({ width: w, height: h });
      await pageMa.waitForTimeout(180);
      await assertNoOverflow(pageMa, `today-${w}x${h}-en`);
      if (w < 1024) {
        await assertMobileHeaderNoOverlap(pageMa, `today-${w}x${h}-en`);
      }
      if (w === 320) {
        await pageMa.screenshot({
          path: path.join(SHOT_DIR, "today-after-320-en.png"),
          fullPage: false,
        });
      }
      if (w === 768) {
        await pageMa.screenshot({
          path: path.join(SHOT_DIR, "today-after-768-en.png"),
          fullPage: true,
        });
      }
      if (w === 1440) {
        await pageMa.screenshot({
          path: path.join(SHOT_DIR, "today-after-1440-en.png"),
          fullPage: true,
        });
      }
    }

    // Test Enlarged Text (A+) at 320px width — MUST NOT overlap!
    await pageMa.setViewportSize({ width: 320, height: 568 });
    await pageMa.getByRole("button", { name: /Toggle larger text/i }).click();
    await pageMa.waitForTimeout(200);
    await assertNoOverflow(pageMa, "today-320-large-text");
    await assertMobileHeaderNoOverlap(pageMa, "today-320-large-text");
    await pageMa.getByRole("button", { name: /Toggle larger text/i }).click();

    // Switch to বাংলা and inspect 390px + 1440px
    await pageMa.getByRole("button", { name: /বাংলা/i }).click();
    await pageMa.waitForTimeout(400);
    await pageMa.setViewportSize({ width: 390, height: 844 });
    await pageMa.waitForTimeout(200);
    await assertNoOverflow(pageMa, "today-390-bn");
    await assertMobileHeaderNoOverlap(pageMa, "today-390-bn");
    await pageMa.screenshot({
      path: path.join(SHOT_DIR, "today-after-390-bn.png"),
      fullPage: true,
    });

    await pageMa.setViewportSize({ width: 1440, height: 900 });
    await pageMa.waitForTimeout(200);
    await assertNoOverflow(pageMa, "today-1440-bn");
    await pageMa.screenshot({
      path: path.join(SHOT_DIR, "today-after-1440-bn.png"),
      fullPage: true,
    });

    await ctxMa.close();
    await ctxAbir.close();

    console.log("ALL TODAY REDESIGN E2E & RESPONSIVE ASSERTIONS PASSED");
  } finally {
    if (browser) await browser.close();
    server.kill("SIGTERM");
    removeDbFiles();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
