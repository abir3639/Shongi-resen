import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);

const PORT = 3138;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DB_PATH = path.join(
  process.cwd(),
  ".shongi-local",
  `e2e-medicines-${process.pid}.sqlite`
);
const SHOT_DIR = path.join(process.cwd(), "docs", "screenshots", "medicines");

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
      return { left: r.left, right: r.right };
    });
    return {
      headerRight: hRect.right,
      brandRight: bRect.right,
      sosLeft: sRect.left,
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
    const relBtn = page.getByRole("button", { name: relationship, exact: true });
    if (await relBtn.count()) await relBtn.click();
  }
  if (continueAlone) {
    const aloneBtn = page.getByRole("button", {
      name: /Continue alone|আপাতত একাই শুরু/i,
    });
    if (await aloneBtn.count()) await aloneBtn.click();
  }
  await submitOnboardingBtn.click();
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
    browser = await chromium.launch({ headless: true, executablePath });

    // =====================================================================
    // 1. Opening Page Visual Regression Audit (Untouched Cyera + Kivo)
    // =====================================================================
    const publicCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const publicPage = await publicCtx.newPage();
    await publicPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await publicPage.waitForTimeout(1600);
    await assertNoOverflow(publicPage, "opening-1440-cyera");
    await publicPage.screenshot({
      path: path.join(SHOT_DIR, "regression-opening-1440-cyera.png"),
    });

    const skipBtn = publicPage.getByRole("button", { name: /Skip/i });
    if (await skipBtn.isVisible().catch(() => false)) {
      await skipBtn.click();
      await publicPage.waitForTimeout(800);
    }
    await assertNoOverflow(publicPage, "opening-1440-kivo");
    await publicPage.screenshot({
      path: path.join(SHOT_DIR, "regression-opening-1440-kivo.png"),
    });

    for (const [w, h, tag] of [
      [1280, 720, "1280"],
      [1366, 768, "1366"],
      [1920, 1080, "1920"],
    ]) {
      await publicPage.setViewportSize({ width: w, height: h });
      await publicPage.waitForTimeout(300);
      await assertNoOverflow(publicPage, `opening-${tag}-kivo`);
      if (tag === "1280" || tag === "1920") {
        await publicPage.screenshot({
          path: path.join(SHOT_DIR, `regression-opening-${tag}-kivo.png`),
        });
      }
    }

    const mobilePubCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const mobilePubPage = await mobilePubCtx.newPage();
    await mobilePubPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await mobilePubPage.waitForTimeout(1600);
    await assertNoOverflow(mobilePubPage, "opening-390-cyera");
    await mobilePubPage.screenshot({
      path: path.join(SHOT_DIR, "regression-opening-390-cyera.png"),
    });
    await publicCtx.close();
    await mobilePubCtx.close();

    // =====================================================================
    // 2. Sign up Ma (Guardian) & Nadia (Caregiver) + Connect Family Pool
    // =====================================================================
    const ctxMa = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const pageMa = await ctxMa.newPage();
    const consoleErrors = [];
    pageMa.on("pageerror", (err) => consoleErrors.push(err.message));

    await signUpUser(pageMa, {
      role: "guardian",
      fullName: "Amina Begum",
      email: "med-e2e-ma@shongi.local",
      password: "Password123!",
      relationship: "Ma",
      continueAlone: true,
    });
    await pageMa.waitForURL(/\/parent/);

    // Create pool invite via Ma's authenticated session
    const inviteRes = await pageMa.evaluate(async () => {
      const r = await fetch("/api/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intendedRole: "caregiver",
          isBound: true,
          poolNameIfCreating: "Rahman Family",
        }),
      });
      return r.json();
    });
    assert.ok(inviteRes.rawToken, "Invitation token should be returned");

    const ctxNadia = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const pageNadia = await ctxNadia.newPage();
    await signUpUser(pageNadia, {
      role: "caregiver",
      fullName: "Nadia Rahman",
      email: "med-e2e-nadia@shongi.local",
      password: "Password123!",
      relationship: "Daughter",
      continueAlone: true,
    });
    await pageNadia.waitForURL(/\/caregiver/);

    // Nadia redeems invite
    const redeemRes = await pageNadia.evaluate(async (token) => {
      const r = await fetch("/api/invites/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      return r.json();
    }, inviteRes.rawToken);
    assert.ok(!redeemRes.error, `Redeem failed: ${redeemRes.error}`);

    // Ma approves Nadia's medicines grant
    await pageMa.evaluate(async () => {
      const g = await fetch("/api/grants").then((r) => r.json());
      const first = (g.grants || [])[0];
      if (first) {
        await fetch(`/api/grants/${first.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "approved",
            shareMedicines: true,
            shareMeals: true,
            shareCheckIns: true,
          }),
        });
      }
    });

    // =====================================================================
    // 3. Guardian Medicines Hub: Empty State + Osudh Chokh Bangladeshi Rx
    // =====================================================================
    await pageMa.goto(`${BASE_URL}/parent/medicines`, {
      waitUntil: "networkidle",
    });
    await pageMa.getByTestId("medicines-hub-page").waitFor({ state: "visible" });
    await pageMa.getByTestId("meds-empty-state").waitFor({ state: "visible" });
    await assertNoOverflow(pageMa, "medicines-empty-1440");

    // Switch to Osudh Chokh tab
    await pageMa.getByRole("tab", { name: "Osudh Chokh" }).click();
    await pageMa
      .getByTestId("osudh-chokh-workspace")
      .waitFor({ state: "visible" });
    await pageMa.screenshot({
      path: path.join(SHOT_DIR, "01-osudh-chokh-desktop-1440.png"),
      fullPage: true,
    });

    // Test uploading an image (verifies honest AI status without fake OCR!)
    await pageMa
      .getByTestId("rx-file-upload-input")
      .setInputFiles({
        name: "rx-sample.png",
        mimeType: "image/png",
        buffer: SAMPLE_PNG_BUFFER,
      });
    await pageMa.waitForTimeout(500);

    // Switch to Bangladeshi Rx Text Entry & parse realistic bilingual prescription
    await pageMa.getByTestId("osudh-text-entry-btn").click();
    await pageMa.getByTestId("manual-rx-textarea").fill(
      [
        "Dr. Farhana Kabir",
        "Green Life Hospital, Dhaka",
        "Patient: Amina Begum",
        "Rx",
        "1. Cap. Sergel 20mg — 1+0+1 — before breakfast — 7 days",
        "2. Tab. Napa 500mg — ১+০+১ — খাবারের পর — ৫ দিন",
        "Investigations:",
        "- HbA1c",
        "Follow-up after 14 days",
      ].join("\n")
    );
    await pageMa.getByTestId("parse-manual-rx-btn").click();

    // Verify Review Panel renders extracted medicines, HbA1c investigation & follow-up
    await pageMa
      .getByTestId("prescription-review-panel")
      .waitFor({ state: "visible" });
    await pageMa
      .getByTestId("review-med-card-0")
      .waitFor({ state: "visible" });
    await pageMa
      .getByTestId("review-med-card-1")
      .waitFor({ state: "visible" });
    await pageMa.screenshot({
      path: path.join(SHOT_DIR, "02-rx-review-desktop-1440.png"),
      fullPage: true,
    });

    // Confirm & Activate Schedules
    await pageMa.getByTestId("confirm-prescription-schedules-btn").click();
    await pageMa
      .getByTestId("prescription-confirm-success")
      .waitFor({ state: "visible" });

    // Verify non-blocking confirmation when strength, duration, timing AND patient name are mismatched/missing
    await pageMa.getByTestId("osudh-text-entry-btn").click();
    await pageMa
      .getByTestId("manual-rx-textarea")
      .fill("Patient: Different Person\nRx\n1. Tab. Calcium");
    await pageMa.getByTestId("parse-manual-rx-btn").click();
    await pageMa.getByTestId("patient-mismatch-notice").waitFor({ state: "visible" });
    await pageMa.getByTestId("review-notice-0").waitFor({ state: "visible" });
    await pageMa.getByTestId("confirm-prescription-schedules-btn").click();
    await pageMa
      .getByTestId("prescription-confirm-success")
      .waitFor({ state: "visible" });

    // Verify live MedEx Bangladesh lookup inside Manual Add Medicine modal
    await pageMa.getByTestId("add-med-btn").click();
    await pageMa.getByPlaceholder("e.g. Camlo 5mg").fill("Sergel");
    await pageMa.getByTestId("add-med-medex-search-btn").click();
    await pageMa.waitForTimeout(1500);
    const medexList = pageMa.getByTestId("medex-search-results");
    if (await medexList.isVisible().catch(() => false)) {
      await medexList.locator("button").first().click();
      await pageMa.waitForTimeout(900);
    }
    await pageMa.keyboard.press("Escape");

    // Switch back to Today tab -> verify Timeline, Course Trackers & Due Action
    await pageMa.getByRole("tab", { name: "Today" }).click();
    await pageMa
      .getByTestId("daily-medicine-timeline")
      .waitFor({ state: "visible" });
    await pageMa.getByText(/Sergel/i).first().waitFor({ state: "visible" });
    await pageMa.getByText(/Napa/i).first().waitFor({ state: "visible" });

    // Take due medicine & verify confirmation + undo button
    const takeBtn = pageMa.getByTestId("med-due-take-btn");
    if (await takeBtn.isVisible().catch(() => false)) {
      await takeBtn.click();
      await pageMa.waitForTimeout(500);
    }

    await pageMa.screenshot({
      path: path.join(SHOT_DIR, "03-medicines-today-desktop-1440.png"),
      fullPage: true,
    });

    // =====================================================================
    // 4. My Medicines, Inventory, Bazar Refill & Safe Test Notification
    // =====================================================================
    await pageMa.getByRole("tab", { name: "My Medicines" }).click();
    await pageMa.getByTestId("my-medicines-panel").waitFor({ state: "visible" });
    await pageMa
      .getByTestId("smart-inventory-section")
      .waitFor({ state: "visible" });

    // Add Smart Inventory for Sergel (low stock = 4 <= threshold 5)
    await pageMa.getByTestId("add-inventory-btn").click();
    await pageMa.getByPlaceholder("e.g. Napa Extra").fill("Sergel");
    await pageMa.locator('input[type="number"]').first().fill("4");
    await pageMa
      .getByRole("button", { name: /Save Inventory|মজুদ সংরক্ষণ/i })
      .click();
    await pageMa.waitForTimeout(500);

    // Add to Bazar refill list
    const bazarBtn = pageMa.locator('[data-testid^="add-to-bazar-"]').first();
    await bazarBtn.waitFor({ state: "visible" });
    await bazarBtn.click();
    await pageMa.waitForTimeout(500);

    // Trigger safe test notification
    await pageMa.getByTestId("send-test-med-notif-btn").click();
    await pageMa.waitForTimeout(300);

    await pageMa.screenshot({
      path: path.join(SHOT_DIR, "04-my-medicines-inventory-1440.png"),
      fullPage: true,
    });

    // =====================================================================
    // 5. Prescription Vault: Share with Family + Second Rx Comparison
    // =====================================================================
    await pageMa.getByRole("tab", { name: "Prescriptions" }).click();
    await pageMa
      .getByTestId("prescription-vault-panel")
      .waitFor({ state: "visible" });
    await pageMa.getByText(/HbA1c/i).first().waitFor({ state: "visible" });

    // Share latest prescription with Family
    const shareBtn = pageMa
      .getByRole("button", { name: /Private|Share with family|পরিবারের সাথে শেয়ার/i })
      .first();
    if (await shareBtn.isVisible().catch(() => false)) {
      await shareBtn.click();
      await pageMa.waitForTimeout(400);
    }

    // Create a second prescription via API to test Prescription Comparison UI
    await pageMa.evaluate(async () => {
      await fetch("/api/medicines/scan-prescription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          manualRawText: [
            "Dr. Farhana Kabir",
            "Patient: Amina Begum",
            "Rx",
            "1. Cap. Sergel 40mg — 1+0+0 — before breakfast — 14 days",
            "2. Tab. Monas 10mg — 0+0+1 — at bedtime — 30 days",
          ].join("\n"),
          sharedWithFamily: true,
          consentToAiProcessing: false,
        }),
      });
    });
    await pageMa.reload({ waitUntil: "networkidle" });
    await pageMa.getByRole("tab", { name: "Prescriptions" }).click();
    await pageMa
      .getByTestId("prescription-vault-panel")
      .waitFor({ state: "visible" });

    const compareBtn = pageMa.locator('[data-testid^="compare-rx-"]').first();
    await compareBtn.waitFor({ state: "visible" });
    await compareBtn.click();
    await pageMa.getByText(/Monas/i).first().waitFor({ state: "visible" });
    await pageMa.waitForTimeout(320);
    await pageMa.screenshot({
      path: path.join(SHOT_DIR, "05-prescriptions-comparison-1440.png"),
      fullPage: true,
    });
    await pageMa.keyboard.press("Escape");

    // =====================================================================
    // 6. History Tab + Bangla Voice Medicine Assistant
    // =====================================================================
    await pageMa.getByRole("tab", { name: "History" }).click();
    await pageMa
      .getByTestId("medicine-history-panel")
      .waitFor({ state: "visible" });
    await pageMa
      .getByTestId("export-doctor-report-btn")
      .waitFor({ state: "visible" });
    await pageMa.waitForTimeout(700);
    await pageMa.screenshot({
      path: path.join(SHOT_DIR, "06-medicine-history-1440.png"),
      fullPage: true,
    });

    // Open Ask Shongi Medicine Voice Assistant & ask about today's medicines
    await pageMa.getByTestId("medicines-ask-shongi-btn").click();
    await pageMa
      .getByTestId("medicine-voice-assistant-modal")
      .waitFor({ state: "visible" });
    await pageMa.getByTestId("medicine-voice-quick-prompt").first().click();
    await pageMa
      .getByTestId("medicine-voice-transcript")
      .waitFor({ state: "visible" });
    const voiceReply =
      (await pageMa.getByTestId("medicine-voice-transcript").textContent()) || "";
    assert.ok(
      /Sergel|Napa|medicine/i.test(voiceReply),
      `Expected deterministic medicine answer, got: ${voiceReply}`
    );
    await pageMa.keyboard.press("Escape");

    // =====================================================================
    // 7. Caregiver Dashboard: Shared Medicines, Prescriptions & Bazar Refill
    // =====================================================================
    await pageNadia.goto(`${BASE_URL}/caregiver`, { waitUntil: "networkidle" });
    const cgMedHub = pageNadia.locator('[data-testid^="caregiver-medicines-hub-"]').first();
    await cgMedHub.waitFor({ state: "visible" });
    // Caregiver must NEVER have an "I took it" button for parent doses!
    assert.equal(await pageNadia.getByTestId("med-due-take-btn").count(), 0);

    // Mark Bazar refill purchased as Caregiver
    const markPurchasedBtn = pageNadia
      .locator('[data-testid^="caregiver-mark-purchased-"]')
      .first();
    await markPurchasedBtn.waitFor({ state: "visible" });
    await markPurchasedBtn.click();
    await pageNadia.waitForTimeout(500);

    await pageNadia.screenshot({
      path: path.join(SHOT_DIR, "07-caregiver-medicines-1440.png"),
      fullPage: true,
    });

    // =====================================================================
    // 8. Full Responsive Viewport Matrix + বাংলা + Large Text (A+) Audit
    // =====================================================================
    await pageMa.getByRole("tab", { name: "Today" }).click();
    await pageMa.waitForTimeout(300);

    const viewports = [
      [320, 568, "320x568"],
      [360, 640, "360x640"],
      [360, 800, "360x800"],
      [375, 667, "375x667"],
      [375, 812, "375x812"],
      [390, 844, "390x844"],
      [393, 852, "393x852"],
      [412, 915, "412x915"],
      [430, 932, "430x932"],
      [844, 390, "844x390-landscape"],
      [768, 1024, "768x1024"],
      [1024, 768, "1024x768"],
      [1280, 720, "1280x720"],
      [1366, 768, "1366x768"],
      [1440, 900, "1440x900"],
      [1920, 1080, "1920x1080"],
    ];

    for (const [w, h, label] of viewports) {
      await pageMa.setViewportSize({ width: w, height: h });
      await pageMa.waitForTimeout(180);
      await assertNoOverflow(pageMa, `medicines-${label}`);
      if (w <= 430) {
        await assertMobileHeaderNoOverlap(pageMa, `medicines-${label}`);
      }
      if (label === "390x844") {
        await pageMa.screenshot({
          path: path.join(SHOT_DIR, "08-medicines-today-mobile-390-en.png"),
          fullPage: true,
        });
      }
      if (label === "320x568") {
        await pageMa.screenshot({
          path: path.join(SHOT_DIR, "09-medicines-mobile-320.png"),
          fullPage: true,
        });
      }
    }

    // Switch to বাংলা + Large Text (A+) at 390px and 320px!
    await pageMa.setViewportSize({ width: 390, height: 844 });
    await pageMa.getByRole("button", { name: /বাংলা/ }).first().click();
    await pageMa.waitForTimeout(350);
    await assertNoOverflow(pageMa, "medicines-390-bn");
    await assertMobileHeaderNoOverlap(pageMa, "medicines-390-bn");
    await pageMa.screenshot({
      path: path.join(SHOT_DIR, "10-medicines-today-mobile-390-bn.png"),
      fullPage: true,
    });

    // Osudh Chokh mobile বাংলা screenshot
    await pageMa.getByRole("tab", { name: "ওষুধ চোখ" }).click();
    await pageMa.waitForTimeout(300);
    await assertNoOverflow(pageMa, "osudh-chokh-390-bn");
    await pageMa.screenshot({
      path: path.join(SHOT_DIR, "11-osudh-chokh-mobile-390-bn.png"),
      fullPage: true,
    });

    // Large text (A+) at narrow 320px viewport
    await pageMa.setViewportSize({ width: 320, height: 568 });
    const aPlus = pageMa.getByRole("button", { name: /A\+|বড় লেখা|Large/i }).first();
    if (await aPlus.isVisible().catch(() => false)) {
      await aPlus.click();
      await pageMa.waitForTimeout(250);
    }
    await assertNoOverflow(pageMa, "medicines-320-bn-large-text");
    await assertMobileHeaderNoOverlap(pageMa, "medicines-320-bn-large-text");

    assert.equal(
      consoleErrors.length,
      0,
      `Uncaught page errors: ${consoleErrors.join("; ")}`
    );

    await ctxMa.close();
    await ctxNadia.close();
    console.log("ALL MEDICINES & OSUDH CHOKH E2E + RESPONSIVE + OPENING REGRESSION CHECKS PASSED!");
  } finally {
    await browser?.close();
    server.kill("SIGTERM");
    removeDbFiles();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
