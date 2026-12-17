import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);

const PORT = 3129;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DB_PATH = path.join(
  process.cwd(),
  ".shongi-local",
  `e2e-mobile-${process.pid}.sqlite`
);
const SHOT_DIR = path.join(process.cwd(), "docs", "screenshots", "mobile");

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

async function main() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  removeDbFiles();

  const nextBin = require.resolve("next/dist/bin/next");
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT)], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      // PHASE8_ISOLATED_ENV: never let local E2E reach hosted Supabase/Postgres or Gemini
      SHONGI_BACKEND_MODE: "sqlite",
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
      SHONGI_LOCAL_DB_PATH: DB_PATH,
      SHONGI_EXPOSE_DEV_CODES: "true",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let logs = "";
  server.stdout.on("data", (d) => (logs += d.toString()));
  server.stderr.on("data", (d) => (logs += d.toString()));

  const executablePath = resolveChromiumExecutable();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ["--disable-webgl"],
  });

  const consoleErrors = [];

  try {
    await waitForServer();

    // ------------------------------------------------------------------
    // 1. Live Mobile 390x844 Full Opening Choreography + Video Recording
    // ------------------------------------------------------------------
    const videoDir = path.join(SHOT_DIR, "video-tmp");
    fs.mkdirSync(videoDir, { recursive: true });

    const mobileRecCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      recordVideo: { dir: videoDir, size: { width: 390, height: 844 } },
    });
    const mp = await mobileRecCtx.newPage();
    mp.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`mobile-390: ${msg.text()}`);
    });

    await mp.goto(`${BASE_URL}/?intro=1`, { waitUntil: "networkidle" });
    await mp.waitForSelector("[data-testid='cyera-opening-stage'][data-beat='hero']", {
      timeout: 5500,
    });
    await mp.waitForTimeout(550);
    await assertNoOverflow(mp, "390-live-hero");
    await mp.screenshot({ path: path.join(SHOT_DIR, "after-390-cyera-hero.png") });

    // Simulate mobile browser URL bar resize mid-hero — MUST NOT restart intro to loader!
    await mp.setViewportSize({ width: 390, height: 760 });
    await mp.waitForTimeout(250);
    const beatAfterResize = await mp
      .getByTestId("cyera-opening-stage")
      .getAttribute("data-beat");
    assert.equal(
      beatAfterResize,
      "hero",
      `Mobile toolbar resize must not restart intro (beat became ${beatAfterResize})`
    );
    await mp.setViewportSize({ width: 390, height: 844 });
    await mp.waitForTimeout(200);

    // Tap Explore Shongi -> Rings -> Guardian -> Caregiver -> Warm Handoff into Kivo
    await mp.getByTestId("cyera-explore-btn").tap();
    await mp.getByText("One family.").waitFor({ state: "visible", timeout: 4500 });
    await mp.waitForTimeout(450);
    await mp.screenshot({ path: path.join(SHOT_DIR, "after-390-cyera-rings.png") });

    await mp.getByText("For parents").waitFor({ state: "visible", timeout: 5500 });
    await mp.waitForTimeout(450);
    await mp.screenshot({ path: path.join(SHOT_DIR, "after-390-cyera-guardian.png") });

    await mp.getByText("For sons and daughters").waitFor({ state: "visible", timeout: 5500 });
    await mp.waitForTimeout(550);
    await mp.screenshot({ path: path.join(SHOT_DIR, "after-390-cyera-caregiver.png") });

    await mp.getByTestId("cyera-finish-btn").tap();
    await mp.getByText("Care for your parents.").waitFor({ state: "visible", timeout: 5000 });
    await mp.waitForFunction(
      () => document.querySelectorAll("[data-testid='cyera-opening-stage']").length === 0,
      { timeout: 4000 }
    );
    await mp.waitForTimeout(450);
    await assertNoOverflow(mp, "390-kivo-after-handoff");
    await mp.screenshot({ path: path.join(SHOT_DIR, "after-390-kivo-hero.png") });

    // Test mobile animated hamburger menu open/close + Escape + focus return
    await mp.getByTestId("mobile-menu-toggle").tap();
    await mp.getByTestId("kivo-mobile-drawer").waitFor({ state: "visible" });
    await mp.waitForTimeout(280);
    await mp.screenshot({ path: path.join(SHOT_DIR, "after-390-mobile-menu.png") });
    await mp.keyboard.press("Escape");
    assert.equal(await mp.getByTestId("kivo-mobile-drawer").count(), 0);

    // Test rapid tab tapping on mobile orange capsule (Meals -> Games -> Family -> Medicines)
    await mp.getByTestId("kivo-tab-meals").tap();
    await mp.getByTestId("kivo-tab-games").tap();
    await mp.getByTestId("kivo-tab-family").tap();
    await mp.waitForTimeout(600);
    await mp
      .locator("#overview-explorer")
      .getByText("Family Pool")
      .first()
      .waitFor({ state: "visible" });
    await mp.getByTestId("kivo-tab-medicines").tap();
    await mp.waitForTimeout(500);

    // Scroll to Orbital Family Pool (verify mobile chips & sphere) & 3 Mini Screens
    await mp.evaluate(() =>
      document.querySelector("#family-pool")?.scrollIntoView({ behavior: "instant", block: "start" })
    );
    await mp.waitForTimeout(350);
    await mp.screenshot({ path: path.join(SHOT_DIR, "after-390-kivo-orbital.png") });

    const mobileVideo = mp.video();
    await mobileRecCtx.close();
    if (mobileVideo) {
      const vp = await mobileVideo.path();
      if (fs.existsSync(vp)) {
        fs.copyFileSync(
          vp,
          path.join(SHOT_DIR, "shongi-mobile-390-opening-and-tabs.webm")
        );
      }
    }
    fs.rmSync(videoDir, { recursive: true, force: true });

    // ------------------------------------------------------------------
    // 2. Full Required Viewport Matrix (Portrait + Landscape + Tablet + Desktop Regression)
    // ------------------------------------------------------------------
    const portraitAndTablet = [
      [320, 568],
      [360, 640],
      [360, 800],
      [375, 667],
      [375, 812],
      [390, 844],
      [393, 852],
      [412, 915],
      [430, 932],
      [768, 1024],
      [820, 1180],
    ];
    const landscapePhones = [
      [667, 375],
      [844, 390],
    ];
    const desktopRegression = [
      [1280, 720],
      [1366, 768],
      [1440, 900],
      [1920, 1080],
    ];

    const checkCtx = await browser.newContext({
      viewport: { width: 320, height: 568 },
      hasTouch: true,
      isMobile: true,
    });
    const cp = await checkCtx.newPage();
    cp.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`matrix: ${msg.text()}`);
    });

    for (const [w, h] of portraitAndTablet) {
      await cp.setViewportSize({ width: w, height: h });
      await cp.goto(`${BASE_URL}/?intro=1&beat=hero`, { waitUntil: "networkidle" });
      await cp.waitForTimeout(180);
      await assertNoOverflow(cp, `${w}x${h}-cyera-hero`);
      if (w === 320 && h === 568) {
        await cp.screenshot({ path: path.join(SHOT_DIR, "after-320-cyera-hero.png") });
        await cp.goto(`${BASE_URL}/?intro=1&beat=guardian`, { waitUntil: "networkidle" });
        await cp.waitForTimeout(180);
        await cp.screenshot({ path: path.join(SHOT_DIR, "after-320-cyera-guardian.png") });
      }
      await cp.goto(`${BASE_URL}/?skip=1`, { waitUntil: "networkidle" });
      await cp.waitForTimeout(200);
      await assertNoOverflow(cp, `${w}x${h}-kivo-overview`);
      if (w === 320 && h === 568) {
        await cp.screenshot({ path: path.join(SHOT_DIR, "after-320-kivo-hero.png") });
      }
    }

    for (const [w, h] of landscapePhones) {
      await cp.setViewportSize({ width: w, height: h });
      for (const beat of ["hero", "rings", "guardian", "caregiver"]) {
        await cp.goto(`${BASE_URL}/?intro=1&beat=${beat}`, { waitUntil: "networkidle" });
        await cp.waitForTimeout(180);
        await assertNoOverflow(cp, `land-${w}x${h}-${beat}`);
        if (w === 667 && (beat === "hero" || beat === "guardian")) {
          await cp.screenshot({
            path: path.join(SHOT_DIR, `after-667x375-land-${beat}.png`),
          });
        }
      }
      await cp.goto(`${BASE_URL}/?skip=1`, { waitUntil: "networkidle" });
      await cp.waitForTimeout(180);
      await assertNoOverflow(cp, `land-${w}x${h}-kivo`);
    }

    // Check mobile form input font-size >= 16px on /auth at 320px (prevents iOS Safari zoom)
    await cp.setViewportSize({ width: 320, height: 568 });
    for (const pubRoute of ["/auth", "/auth/recover", "/join"]) {
      await cp.goto(`${BASE_URL}${pubRoute}`, { waitUntil: "networkidle" });
      await cp.waitForTimeout(180);
      await assertNoOverflow(cp, `320-${pubRoute}`);
      const minInputPx = await cp.evaluate(() => {
        const els = Array.from(
          document.querySelectorAll(
            'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), select, textarea'
          )
        );
        if (!els.length) return 16;
        return Math.min(...els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
      });
      assert.ok(
        minInputPx >= 16,
        `Input font size < 16px (${minInputPx}px) on 320px ${pubRoute} (iOS zoom risk)`
      );
      if (pubRoute === "/auth") {
        await cp.screenshot({ path: path.join(SHOT_DIR, "after-320-auth.png") });
      }
    }

    // Create a local Guardian session & verify ALL signed-in internal routes at 320x568 & 390x844
    const signupRes = await cp.evaluate(async () => {
      const r = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "mobile-ma@example.com",
          password: "password123",
          role: "guardian",
          fullName: "Amina Begum",
          displayName: "Ma",
          language: "en",
          timezone: "Asia/Dhaka",
        }),
      });
      return r.json();
    });
    if (signupRes.localVerificationCode) {
      await cp.evaluate(async (code) => {
        await fetch("/api/auth/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "verify", code }),
        });
        await fetch("/api/auth/onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            displayName: "Ma",
            fullName: "Amina Begum",
            relationshipLabel: "Ma",
            language: "en",
            timezone: "Asia/Dhaka",
            phone: "+8801700000001",
            poolAction: "create",
            poolName: "Rahman Family",
          }),
        });
      }, signupRes.localVerificationCode);
    }

    const signedInGuardianRoutes = [
      "/parent",
      "/parent/medicines",
      "/services",
      "/connect",
      "/health",
      "/bazar",
      "/scan",
      "/profile",
    ];
    for (const route of signedInGuardianRoutes) {
      await cp.setViewportSize({ width: 320, height: 568 });
      await cp.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
      await cp.waitForTimeout(200);
      await assertNoOverflow(cp, `320-guardian-${route}`);
      if (route === "/parent") {
        await cp.screenshot({ path: path.join(SHOT_DIR, "after-320-guardian-parent.png") });
      }
    }

    // Test Caregiver internal dashboard at 320x568 and 768x1024
    await cp.evaluate(async () => {
      await fetch("/api/auth/logout", { method: "POST" });
      const s = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "mobile-daughter@example.com",
          password: "password123",
          role: "caregiver",
          fullName: "Nadia Rahman",
          displayName: "Nadia",
          language: "en",
          timezone: "Europe/London",
        }),
      }).then((r) => r.json());
      if (s.localVerificationCode) {
        await fetch("/api/auth/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "verify", code: s.localVerificationCode }),
        });
        await fetch("/api/auth/onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            displayName: "Nadia",
            fullName: "Nadia Rahman",
            relationshipLabel: "Daughter",
            language: "en",
            timezone: "Europe/London",
            phone: "",
            poolAction: "none",
            poolName: "",
          }),
        });
      }
    });

    for (const [w, h] of [
      [320, 568],
      [768, 1024],
    ]) {
      await cp.setViewportSize({ width: w, height: h });
      await cp.goto(`${BASE_URL}/caregiver`, { waitUntil: "networkidle" });
      await cp.waitForTimeout(220);
      await assertNoOverflow(cp, `${w}x${h}-caregiver`);
      await cp.screenshot({
        path: path.join(SHOT_DIR, `after-${w}-caregiver.png`),
      });
    }
    await checkCtx.close();

    // ------------------------------------------------------------------
    // 3. Desktop Regression Verification (1280x720, 1366x768, 1440x900, 1920x1080)
    // ------------------------------------------------------------------
    const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dp = await deskCtx.newPage();
    dp.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`desktop: ${msg.text()}`);
    });
    for (const [w, h] of desktopRegression) {
      await dp.setViewportSize({ width: w, height: h });
      await dp.goto(`${BASE_URL}/?intro=1&beat=hero`, { waitUntil: "networkidle" });
      await dp.waitForTimeout(220);
      await assertNoOverflow(dp, `desk-${w}x${h}-cyera-hero`);
      if (w === 1440 || w === 1920) {
        await dp.screenshot({
          path: path.join(SHOT_DIR, `desk-regression-${w}x${h}-cyera-hero.png`),
        });
      }
      await dp.goto(`${BASE_URL}/?skip=1`, { waitUntil: "networkidle" });
      await dp.waitForTimeout(260);
      await assertNoOverflow(dp, `desk-${w}x${h}-kivo-hero`);
      if (w === 1440 || w === 1920) {
        await dp.screenshot({
          path: path.join(SHOT_DIR, `desk-regression-${w}x${h}-kivo-hero.png`),
        });
      }
    }
    await deskCtx.close();

    assert.equal(
      consoleErrors.length,
      0,
      `Console errors detected:\n${consoleErrors.join("\n")}`
    );

    console.log("ALL_MOBILE_AND_DESKTOP_REGRESSION_CHECKS_PASSED");
  } catch (err) {
    console.error("MOBILE_CHECK_FAILED:", err);
    console.error("--- SERVER LOGS ---\n" + logs);
    process.exitCode = 1;
  } finally {
    await browser.close();
    if (!server.killed) server.kill("SIGTERM");
    removeDbFiles();
  }
}

void main();
