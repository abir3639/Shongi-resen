import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);

const PORT = 3124;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DB_PATH = path.join(
  process.cwd(),
  ".shongi-local",
  `e2e-opening-${process.pid}.sqlite`
);
const SHOT_DIR = path.join(process.cwd(), "docs", "screenshots", "opening");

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
    await new Promise((r) => setTimeout(r, 350));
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
  server.stdout.on("data", (d) => {
    logs += d.toString();
  });
  server.stderr.on("data", (d) => {
    logs += d.toString();
  });

  const executablePath = resolveChromiumExecutable();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ["--disable-webgl"],
  });

  try {
    await waitForServer();

    // ------------------------------------------------------------------
    // 1. Desktop 1920x898 Reference-Matched Inspection + Video Capture
    // ------------------------------------------------------------------
    const videoDir = path.join(SHOT_DIR, "video-tmp");
    fs.mkdirSync(videoDir, { recursive: true });

    const desktop1920 = await browser.newContext({
      viewport: { width: 1920, height: 898 },
      recordVideo: { dir: videoDir, size: { width: 1280, height: 600 } },
    });
    const p1920 = await desktop1920.newPage();

    const apiHitsDuringDemo = [];
    p1920.on("request", (req) => {
      const url = req.url();
      if (url.includes("/api/guardian/") || url.includes("/api/sos")) {
        apiHitsDuringDemo.push(url);
      }
    });

    // Capture all Cyera beats matching reference 00:37..00:52.4
    for (const [beat, shotName] of [
      ["loader", "01-cyera-loader-1920.png"],
      ["wipe", "02-cyera-wipe-1920.png"],
      ["hero", "03-cyera-hero-1920.png"],
      ["rings", "04-cyera-rings-1920.png"],
      ["guardian", "05-cyera-guardian-1920.png"],
      ["caregiver", "06-cyera-caregiver-1920.png"],
    ]) {
      await p1920.goto(`${BASE_URL}/?intro=1&beat=${beat}`, {
        waitUntil: "networkidle",
      });
      await p1920.waitForTimeout(300);
      await assertNoOverflow(p1920, `1920-${beat}`);
      await p1920.screenshot({
        path: path.join(SHOT_DIR, shotName),
        fullPage: false,
      });
    }

    // Live interactive Cyera run from fresh load: Loader -> Diagonal Wipe -> Hero -> Hover -> Click -> Rings -> Guardian -> Caregiver -> Warm Handoff into Kivo
    await p1920.goto(`${BASE_URL}/?intro=1`, {
      waitUntil: "networkidle",
    });
    const exploreBtn = p1920.getByTestId("cyera-explore-btn");
    await p1920.waitForSelector("[data-testid='cyera-opening-stage'][data-beat='hero']", {
      timeout: 5000,
    });
    await p1920.waitForTimeout(700);
    await exploreBtn.hover();
    await p1920.waitForTimeout(320);
    await p1920.screenshot({
      path: path.join(SHOT_DIR, "03b-cyera-cta-hover-1920.png"),
      fullPage: false,
    });
    await exploreBtn.click();
    await p1920.getByText("One family.").waitFor({ state: "visible", timeout: 4000 });
    await p1920.getByText("For parents").waitFor({ state: "visible", timeout: 5500 });
    await p1920.getByText("For sons and daughters").waitFor({ state: "visible", timeout: 5500 });
    await p1920.waitForTimeout(700);
    await p1920.getByTestId("cyera-finish-btn").click();
    await p1920.getByText("Care for your parents.").waitFor({ state: "visible", timeout: 5000 });
    await p1920.waitForFunction(
      () => document.querySelectorAll("[data-testid='cyera-opening-stage']").length === 0,
      { timeout: 4000 }
    );

    // Kivo 00:00 Overview Hero
    await p1920.waitForTimeout(700);
    await assertNoOverflow(p1920, "1920-kivo-hero");
    await p1920.screenshot({
      path: path.join(SHOT_DIR, "07-kivo-hero-1920.png"),
      fullPage: false,
    });

    // Kivo 00:08.2 Care 2x2 Flyout + Escape close
    await p1920.getByTestId("kivo-care-menu-btn").click();
    await p1920.getByTestId("kivo-care-flyout").waitFor({ state: "visible" });
    await p1920.waitForTimeout(200);
    await p1920.screenshot({
      path: path.join(SHOT_DIR, "08-kivo-flyout-1920.png"),
      fullPage: false,
    });
    await p1920.keyboard.press("Escape");
    assert.equal(await p1920.getByTestId("kivo-care-flyout").count(), 0);

    // Kivo 00:13.6 Product Explorer (honoring scroll-mt-28 below floating header + rapid tab changes + arrow keys)
    await p1920.evaluate(() =>
      document.querySelector("#overview-explorer")?.scrollIntoView({ behavior: "instant", block: "start" })
    );
    await p1920.waitForTimeout(550);
    await p1920.screenshot({
      path: path.join(SHOT_DIR, "09-kivo-explorer-medicines-1920.png"),
      fullPage: false,
    });

    await p1920.getByTestId("kivo-tab-meals").click();
    await p1920.waitForTimeout(550);
    await p1920.getByText("Morning meal").first().waitFor({ state: "visible" });

    await p1920.getByTestId("kivo-tab-games").click();
    await p1920.waitForTimeout(550);
    await p1920.getByText("Brain games").first().waitFor({ state: "visible" });

    await p1920.getByTestId("kivo-tab-family").click();
    await p1920.waitForTimeout(550);
    await p1920.getByText("Family Pool").first().waitFor({ state: "visible" });

    // Keyboard ArrowRight wraps cleanly back to Medicines
    await p1920.getByTestId("kivo-tab-family").focus();
    await p1920.keyboard.press("ArrowRight");
    await p1920.waitForTimeout(450);

    // Kivo 00:16.2 Orbital Family Pool
    await p1920.evaluate(() =>
      document.querySelector("#family-pool")?.scrollIntoView({ behavior: "instant", block: "start" })
    );
    await p1920.waitForTimeout(250);
    await p1920.screenshot({
      path: path.join(SHOT_DIR, "10-kivo-orbital-1920.png"),
      fullPage: false,
    });

    // Kivo 00:21.6 Three Mini Screens
    await p1920.evaluate(() =>
      document.querySelector("#how-it-works")?.scrollIntoView({ behavior: "instant", block: "start" })
    );
    await p1920.waitForTimeout(250);
    await p1920.screenshot({
      path: path.join(SHOT_DIR, "11-kivo-three-mini-1920.png"),
      fullPage: false,
    });

    // Kivo 00:24.3–00:27 Gallery + Closing Roles
    await p1920.evaluate(() =>
      document.querySelector("#capabilities")?.scrollIntoView({ behavior: "instant", block: "start" })
    );
    await p1920.waitForTimeout(250);
    await p1920.screenshot({
      path: path.join(SHOT_DIR, "12-kivo-gallery-1920.png"),
      fullPage: false,
    });

    await p1920.evaluate(() =>
      document.querySelector("#for-families")?.scrollIntoView({ behavior: "instant", block: "start" })
    );
    await p1920.waitForTimeout(200);
    await p1920.screenshot({
      path: path.join(SHOT_DIR, "13-kivo-closing-roles-1920.png"),
      fullPage: false,
    });

    // Guarantee zero real API writes during demo interaction
    assert.equal(
      apiHitsDuringDemo.length,
      0,
      `Demo must never hit backend endpoints: ${apiHitsDuringDemo.join(", ")}`
    );

    const videoObj = p1920.video();
    await desktop1920.close();
    if (videoObj) {
      const savedPath = await videoObj.path();
      const targetVideo = path.join(SHOT_DIR, "shongi-opening-and-tabs.webm");
      if (fs.existsSync(savedPath)) {
        fs.copyFileSync(savedPath, targetVideo);
      }
    }
    fs.rmSync(videoDir, { recursive: true, force: true });

    // ------------------------------------------------------------------
    // 2. Breakpoints: 1440x900, 1366x768, 768x1024, 390x844 Mobile Web Vitals, 360x800 BN + 200% Zoom
    // ------------------------------------------------------------------
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const mPage = await mobileCtx.newPage();

    await mPage.addInitScript(() => {
      window.__shongiVitals = { lcp: 0, cls: 0 };
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            window.__shongiVitals.lcp = Math.max(
              window.__shongiVitals.lcp,
              Math.round(entry.startTime)
            );
          }
        }).observe({ type: "largest-contentful-paint", buffered: true });

        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) {
              window.__shongiVitals.cls += entry.value;
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch {
        // unsupported metric observer
      }
    });

    await mPage.goto(`${BASE_URL}/?skip=1`, { waitUntil: "networkidle" });
    await mPage.waitForTimeout(450);
    await assertNoOverflow(mPage, "390-mobile-kivo");
    const vitals = await mPage.evaluate(() => window.__shongiVitals);
    console.log("MOBILE_390_WEB_VITALS:", JSON.stringify(vitals));
    assert.ok(vitals.cls < 0.1, `Mobile CLS must stay < 0.1 (got ${vitals.cls})`);
    assert.ok(vitals.lcp < 2500, `Mobile LCP must stay < 2500ms (got ${vitals.lcp})`);

    await mPage.screenshot({
      path: path.join(SHOT_DIR, "14-mobile-390-kivo-en.png"),
      fullPage: false,
    });

    // 360x800 Bangla + Cyera hero check
    await mPage.setViewportSize({ width: 360, height: 800 });
    await mPage.goto(`${BASE_URL}/?intro=1&beat=hero`, {
      waitUntil: "networkidle",
    });
    await mPage
      .getByTestId("cyera-opening-stage")
      .getByRole("button", { name: /বাংলা ভাষায় দেখুন|বাংলা/i })
      .click();
    await mPage.waitForTimeout(200);
    await assertNoOverflow(mPage, "360-cyera-bn");
    await mPage.screenshot({
      path: path.join(SHOT_DIR, "15-mobile-360-cyera-bn.png"),
      fullPage: false,
    });

    await mPage.getByTestId("cyera-skip-btn").click();
    await mPage.waitForTimeout(250);
    await assertNoOverflow(mPage, "360-kivo-bn");
    await mPage.screenshot({
      path: path.join(SHOT_DIR, "16-mobile-360-kivo-bn.png"),
      fullPage: false,
    });

    // 768x1024 Tablet + 1366x768 Laptop + 200% Zoom (720 CSS px with 2x scale simulation via 720x450 or deviceScaleFactor)
    await mPage.setViewportSize({ width: 768, height: 1024 });
    await mPage.getByRole("button", { name: /Switch to English|EN/i }).click();
    await mPage.waitForTimeout(200);
    await assertNoOverflow(mPage, "768-kivo-tablet");
    await mPage.screenshot({
      path: path.join(SHOT_DIR, "17-tablet-768-kivo-en.png"),
      fullPage: false,
    });

    await mPage.setViewportSize({ width: 1366, height: 768 });
    await mPage.waitForTimeout(200);
    await assertNoOverflow(mPage, "1366-kivo-laptop");

    // 200% zoom simulation on 1440px (720px CSS viewport width)
    await mPage.setViewportSize({ width: 720, height: 450 });
    await mPage.waitForTimeout(150);
    await assertNoOverflow(mPage, "200pct-zoom-720");

    // Invite context preservation check
    await mPage.goto(`${BASE_URL}/welcome?invite=sample-token-xyz`, {
      waitUntil: "networkidle",
    });
    const guardianHref = await mPage
      .getByTestId("choose-guardian")
      .getAttribute("href");
    assert.ok(
      guardianHref && guardianHref.includes("invite=sample-token-xyz"),
      `Expected invite preserved in choose-guardian href, got ${guardianHref}`
    );
    await mobileCtx.close();

    // ------------------------------------------------------------------
    // 3. Reduced Motion check (no forced wait, immediate accessible CTA)
    // ------------------------------------------------------------------
    const reducedCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    const rPage = await reducedCtx.newPage();
    await rPage.goto(`${BASE_URL}/?intro=1`, { waitUntil: "networkidle" });
    await rPage.getByTestId("cyera-explore-btn").waitFor({ state: "visible" });
    await rPage.getByTestId("cyera-skip-btn").click();
    await rPage.getByText("Care for your parents.").waitFor({ state: "visible" });
    await reducedCtx.close();

    console.log("ALL_OPENING_PAGE_CHECKS_PASSED");
  } catch (err) {
    console.error("OPENING_CHECK_FAILED:", err);
    console.error("--- SERVER LOGS ---\n" + logs);
    process.exitCode = 1;
  } finally {
    await browser.close();
    if (!server.killed) server.kill("SIGTERM");
    removeDbFiles();
  }
}

void main();
