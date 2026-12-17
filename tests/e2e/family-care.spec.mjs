import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);

const PORT = 3123;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DB_PATH = path.join(
  process.cwd(),
  ".shongi-local",
  `e2e-test-${process.pid}.sqlite`
);
const SCREENSHOT_DIR = path.join(process.cwd(), "docs", "screenshots");

function removeDbFiles() {
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.unlinkSync(`${DB_PATH}${suffix}`);
    } catch {
      // ignore missing
    }
  }
}

async function waitForServer(timeoutMs = 30000) {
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

async function assertNoHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth - doc.clientWidth;
  });
  assert.ok(
    overflow <= 2,
    `Horizontal overflow (${overflow}px) detected on ${label}`
  );
}

async function signUpAndOnboard(page, opts) {
  await page.waitForSelector('input[type="email"]');
  await page.getByPlaceholder(/Rabeya Begum|রাবেয়া বেগম/).fill(opts.fullName);
  await page.getByPlaceholder("name@example.com").fill(opts.email);
  await page.locator('input[type="password"]').fill(opts.password);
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
  if (opts.relationship) {
    const relBtn = page.getByRole("button", {
      name: opts.relationship,
      exact: true,
    });
    if (await relBtn.count()) {
      await relBtn.click();
    }
  }
  if (opts.continueAlone) {
    const aloneBtn = page.getByRole("button", {
      name: /Continue alone|আপাতত একাই শুরু/i,
    });
    if (await aloneBtn.count()) {
      await aloneBtn.click();
    }
  }
  await submitOnboardingBtn.click();
}

function resolveChromiumExecutable() {
  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) return defaultPath;
  } catch {
    // fallback below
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

async function main() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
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

  let serverLogs = "";
  server.stdout.on("data", (d) => {
    serverLogs += d.toString();
  });
  server.stderr.on("data", (d) => {
    serverLogs += d.toString();
  });

  const executablePath = resolveChromiumExecutable();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });

  try {
    await waitForServer();

    // Verify unauthenticated API guards fail closed
    const unauthGuardian = await fetch(`${BASE_URL}/api/guardian/today`);
    assert.equal(unauthGuardian.status, 401);
    const unauthCaregiver = await fetch(`${BASE_URL}/api/caregiver/overview`);
    assert.equal(unauthCaregiver.status, 401);

    // ------------------------------------------------------------------
    // Context 1: Mother (Guardian) with geolocation permission granted
    // ------------------------------------------------------------------
    const contextMa = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      geolocation: { latitude: 23.7937, longitude: 90.4066, accuracy: 12 },
      permissions: ["geolocation"],
    });
    const pageMa = await contextMa.newPage();

    // Signed-out "/" renders Cyera opening -> Skip brings Kivo public overview immediately
    await pageMa.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await pageMa.getByTestId("cyera-skip-btn").click();
    await pageMa.getByText(/Care for your parents\./).waitFor({ state: "visible" });
    await assertNoHorizontalOverflow(pageMa, "welcome-1440-en");
    await pageMa.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-welcome-en-1440.png"),
      fullPage: false,
    });

    // Public overview in বাংলা @ 360px
    await pageMa.setViewportSize({ width: 360, height: 800 });
    await pageMa.getByRole("button", { name: /বাংলা ভাষায় দেখুন|বাংলা/i }).first().click();
    await pageMa.waitForTimeout(180);
    await assertNoHorizontalOverflow(pageMa, "welcome-360-bn");
    await pageMa.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-welcome-bn-360.png"),
      fullPage: false,
    });
    await pageMa.getByRole("button", { name: /Switch to English|EN/i }).first().click();
    await pageMa.setViewportSize({ width: 1440, height: 900 });

    // Mother chooses "I'm a parent" and completes signup + onboarding
    await pageMa.getByTestId("choose-guardian").click();
    await signUpAndOnboard(pageMa, {
      fullName: "Amina Begum",
      email: "ma.e2e@shongi.local",
      password: "Password123!",
      relationship: "Ma",
    });
    await pageMa.waitForURL(/\/parent/);

    // Verify returning authenticated Guardian visiting / redirects immediately without flashing marketing
    await pageMa.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
    await pageMa.waitForURL(/\/parent/);
    assert.equal(await pageMa.getByTestId("cyera-opening-stage").count(), 0);
    assert.equal(await pageMa.getByText("Care for your parents.").count(), 0);

    // Verify clean new account has ZERO fictional medicines
    await pageMa
      .getByTestId("clear-schedule-state")
      .waitFor({ state: "visible" });
    assert.equal(await pageMa.getByText(/Your schedule is clear/i).count(), 1);
    // Verify duplicate full-width SOS button was removed from Today (only header SOS exists)
    assert.equal(await pageMa.getByTestId("guardian-sos-cta").count(), 0);

    // Add 2 real medicines via /parent/medicines
    await pageMa.goto(`${BASE_URL}/parent/medicines`, { waitUntil: "networkidle" });
    await pageMa.getByTestId("add-med-btn").click();
    await pageMa.getByPlaceholder("e.g. Camlo 5mg").fill("Napa Extra");
    await pageMa.getByPlaceholder("e.g. Amlodipine").fill("Paracetamol + Caffeine");
    await pageMa.locator('input[type="time"]').fill("08:00");
    await pageMa.getByRole("button", { name: "Save Schedule" }).click();
    await pageMa.getByText("Napa Extra").first().waitFor({ state: "visible" });

    await pageMa.getByTestId("add-med-btn").click();
    await pageMa.getByPlaceholder("e.g. Camlo 5mg").fill("Amlodipine");
    await pageMa.getByPlaceholder("e.g. Amlodipine").fill("Amlodipine Besylate");
    await pageMa.locator('input[type="time"]').fill("20:00");
    await pageMa.getByRole("button", { name: "Save Schedule" }).click();
    await pageMa.getByText("Amlodipine").first().waitFor({ state: "visible" });

    // Check Guardian Today in EN (1440), BN (360), and Large Text (768)
    await pageMa.goto(`${BASE_URL}/parent`, { waitUntil: "networkidle" });
    await pageMa.getByText("Napa Extra").first().waitFor({ state: "visible" });
    await assertNoHorizontalOverflow(pageMa, "guardian-1440-en");
    await pageMa.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-guardian-today-en-1440.png"),
      fullPage: true,
    });

    // Switch Guardian to বাংলা @ 360px phone viewport
    await pageMa.setViewportSize({ width: 360, height: 800 });
    await pageMa.getByRole("button", { name: /বাংলা/ }).first().click();
    await pageMa.waitForTimeout(300);
    await assertNoHorizontalOverflow(pageMa, "guardian-360-bn");
    await pageMa.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-guardian-today-bn-360.png"),
      fullPage: true,
    });

    // Large Text @ 768px tablet viewport
    await pageMa.getByRole("button", { name: /EN|English/ }).first().click();
    await pageMa.setViewportSize({ width: 768, height: 1024 });
    await pageMa
      .getByRole("button", { name: /A\+|Toggle larger text|বড় লেখা/i })
      .first()
      .click();
    await pageMa.waitForTimeout(200);
    await assertNoHorizontalOverflow(pageMa, "guardian-768-large");
    await pageMa.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-guardian-today-large-768.png"),
      fullPage: true,
    });
    // Reset text size + 1440 desktop
    await pageMa
      .getByRole("button", { name: /A\+|Toggle larger text|বড় লেখা/i })
      .first()
      .click();
    await pageMa.setViewportSize({ width: 1440, height: 900 });

    // Mother creates Family Pool invite for Daughter on /connect
    await pageMa.goto(`${BASE_URL}/connect`, { waitUntil: "networkidle" });
    await pageMa.getByTestId("generate-invite-btn").click();
    await pageMa.getByTestId("generated-invite-url").waitFor({ state: "visible" });
    const rawInviteUrl = (
      await pageMa.getByTestId("generated-invite-url").textContent()
    )?.trim();
    assert.ok(rawInviteUrl, "Expected generated invite URL");
    const invitePath = new URL(rawInviteUrl).pathname;

    // ------------------------------------------------------------------
    // Context 2: Daughter (Caregiver abroad in America/Toronto)
    // ------------------------------------------------------------------
    const contextDaughter = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "America/Toronto",
    });
    const pageDaughter = await contextDaughter.newPage();

    // Open deep invite link -> verify inviter name shown BEFORE join, health data NOT leaked
    await pageDaughter.goto(`${BASE_URL}${invitePath}`, {
      waitUntil: "networkidle",
    });
    await pageDaughter.getByText("Amina Begum").waitFor({ state: "visible" });
    const bodyBeforeAccept = await pageDaughter.locator("body").textContent();
    assert.ok(
      !bodyBeforeAccept?.includes("Napa Extra"),
      "Health records must NOT be exposed on invite preview"
    );

    await pageDaughter.getByTestId("invite-signup-btn").click();
    await signUpAndOnboard(pageDaughter, {
      fullName: "Nadia Rahman",
      email: "daughter.e2e@shongi.local",
      password: "Password123!",
      relationship: "Daughter",
    });
    await pageDaughter.waitForURL(/\/invite\//);
    await pageDaughter.screenshot({
      path: path.join(SCREENSHOT_DIR, "06-invite-accept-1440.png"),
      fullPage: true,
    });
    await pageDaughter.getByTestId("accept-invite-btn").click();
    await pageDaughter.getByText(/Joined/).waitFor({ state: "visible" });
    await pageDaughter.getByRole("button", { name: "Continue to Dashboard" }).click();
    await pageDaughter.waitForURL(/\/caregiver/);

    // Before Mother's consent, Daughter sees "Waiting for parent approval" & 0 meds
    await pageDaughter
      .getByText(/Waiting for parent approval/i)
      .first()
      .waitFor({ state: "visible" });

    // Verify Caregiver CANNOT mark a parent's medication as taken (API guard)
    const forbiddenTake = await pageDaughter.request.post(
      `${BASE_URL}/api/guardian/check-ins`,
      { data: { kind: "im_okay" } }
    );
    assert.equal(forbiddenTake.status(), 403);

    // Replay of SAME single-use invite by Outsider fails cleanly
    const contextOutsider = await browser.newContext();
    const pageOutsider = await contextOutsider.newPage();
    await pageOutsider.goto(`${BASE_URL}${invitePath}`, {
      waitUntil: "networkidle",
    });
    await pageOutsider.getByText(/no longer active/i).waitFor({ state: "visible" });

    // Wrong role attempt & unauthenticated caregiver endpoints blocked
    const outsiderRes = await pageOutsider.request.get(
      `${BASE_URL}/api/caregiver/overview`
    );
    assert.equal(outsiderRes.status(), 401);
    await contextOutsider.close();

    // Mother reloads /connect and approves Daughter with all categories
    await pageMa.reload({ waitUntil: "networkidle" });
    const grantBtns = pageMa.locator('[data-testid^="approve-grant-"]');
    await grantBtns.first().waitFor({ state: "visible" });
    await grantBtns.first().click();
    await pageMa.getByText("Approved").first().waitFor({ state: "visible" });

    // Daughter sees Mother automatically on Caregiver Dashboard (and Dhaka time difference label)
    await pageDaughter.reload({ waitUntil: "networkidle" });
    await pageDaughter.getByText("Napa Extra").first().waitFor({ state: "visible" });
    await pageDaughter.getByText(/Dhaka time/).first().waitFor({ state: "visible" });

    // Verify Caregiver UI has NO control to mark parent's med taken
    assert.equal(
      await pageDaughter.getByRole("button", { name: "I took it" }).count(),
      0
    );

    // Capture Caregiver Overview screenshots at 1440 EN, 360 BN, 768 EN
    await assertNoHorizontalOverflow(pageDaughter, "caregiver-1440-en");
    await pageDaughter.screenshot({
      path: path.join(SCREENSHOT_DIR, "07-caregiver-overview-en-1440.png"),
      fullPage: true,
    });

    await pageDaughter.setViewportSize({ width: 768, height: 1024 });
    await assertNoHorizontalOverflow(pageDaughter, "caregiver-768-en");
    await pageDaughter.screenshot({
      path: path.join(SCREENSHOT_DIR, "09-caregiver-overview-768.png"),
      fullPage: true,
    });

    await pageDaughter.setViewportSize({ width: 360, height: 800 });
    await pageDaughter.getByRole("button", { name: "বাংলা" }).click();
    await pageDaughter.waitForTimeout(250);
    await assertNoHorizontalOverflow(pageDaughter, "caregiver-360-bn");
    await pageDaughter.screenshot({
      path: path.join(SCREENSHOT_DIR, "08-caregiver-overview-bn-360.png"),
      fullPage: true,
    });

    // Switch back to EN desktop and KEEP OPEN without reload to verify live SSE!
    await pageDaughter.getByRole("button", { name: "EN" }).click();
    await pageDaughter.setViewportSize({ width: 1440, height: 900 });
    await pageDaughter
      .getByText(/Live updates on/i)
      .first()
      .waitFor({ state: "visible", timeout: 10000 });

    // ------------------------------------------------------------------
    // Live SSE WITHOUT refreshing Daughter's browser:
    // Ma snoozes, skips, undoes, double-taps "I took it", logs Meal & Game
    // ------------------------------------------------------------------
    await pageMa.goto(`${BASE_URL}/parent`, { waitUntil: "networkidle" });

    // Snooze first dose
    await pageMa.getByTestId("next-action-snooze-btn").click();
    await pageMa.getByText(/Snoozed/).first().waitFor({ state: "visible" });

    // Rapid double-tap "I took it" -> single idempotent confirmation
    const takeBtn = pageMa.getByTestId("next-action-take-btn");
    await takeBtn.dblclick();
    await pageMa.getByTestId("undo-dose-btn").waitFor({ state: "visible" });

    // Daughter sees confirmed dose + Napa Extra WITHOUT refreshing pageDaughter!
    await pageDaughter.getByText(/1 of 2 doses confirmed/).first().waitFor({
      state: "visible",
      timeout: 10000,
    });

    // Mother logs Full meal on Breakfast (leaving other slots Unlogged)
    await pageMa.getByRole("button", { name: "Breakfast" }).click();
    await pageMa.getByTestId("meal-adequacy-full").click();
    await pageDaughter.getByText("Full meal").first().waitFor({
      state: "visible",
      timeout: 10000,
    });
    await pageDaughter.getByText("Not logged yet").first().waitFor({
      state: "visible",
    });

    // Offline queue + reconnect flush on Mother's browser
    await contextMa.setOffline(true);
    await pageMa
      .getByRole("button", { name: /I’m okay|I'm okay/i })
      .first()
      .click();
    await pageMa.getByText(/Saved offline|offline/i).first().waitFor({
      state: "visible",
    });
    await contextMa.setOffline(false);
    await pageDaughter.getByText(/I'm okay|feeling/i).first().waitFor({
      state: "visible",
      timeout: 12000,
    });

    // Brain Game active presence ("Playing now") clears when closing/leaving
    await pageMa.goto(`${BASE_URL}/services?tab=games`, { waitUntil: "networkidle" });
    await pageMa.getByTestId("game-card-cards").click();
    await pageMa.getByTestId("memory-card-0").click();
    await pageDaughter.getByText("Playing now").first().waitFor({
      state: "visible",
      timeout: 10000,
    });
    await pageMa.goto(`${BASE_URL}/parent`, { waitUntil: "networkidle" });
    await pageDaughter.waitForFunction(
      () => !document.body.innerText.includes("Playing now"),
      undefined,
      { timeout: 10000 }
    );

    // ------------------------------------------------------------------
    // Context 3 & 4: Reverse direction Son -> Father + Sibling Isolation
    // ------------------------------------------------------------------
    const contextSon = await browser.newContext();
    const pageSon = await contextSon.newPage();
    await pageSon.goto(`${BASE_URL}/auth?role=caregiver&mode=signup`, {
      waitUntil: "networkidle",
    });
    await signUpAndOnboard(pageSon, {
      fullName: "Tariq Hasan",
      email: "son.e2e@shongi.local",
      password: "Password123!",
      relationship: "Son",
    });
    await pageSon.waitForURL(/\/caregiver/);
    await pageSon.getByRole("button", { name: "Invite a parent" }).click();
    await pageSon.getByTestId("invite-role-select").selectOption("guardian");
    await pageSon.getByTestId("generate-invite-btn").click();
    const sonInviteCode = (
      await pageSon.getByTestId("generated-invite-code").textContent()
    )?.trim();
    assert.ok(sonInviteCode, "Expected Son->Father invite code");

    const contextBaba = await browser.newContext();
    const pageBaba = await contextBaba.newPage();
    await pageBaba.goto(`${BASE_URL}/auth?role=guardian&mode=signup`, {
      waitUntil: "networkidle",
    });
    await signUpAndOnboard(pageBaba, {
      fullName: "Karim Hasan",
      email: "baba.e2e@shongi.local",
      password: "Password123!",
      relationship: "Baba",
      continueAlone: true,
    });
    await pageBaba.waitForURL(/\/parent/);
    await pageBaba.goto(
      `${BASE_URL}/join?code=${encodeURIComponent(sonInviteCode)}`,
      { waitUntil: "networkidle" }
    );
    await pageBaba.getByRole("button", { name: "Preview Invitation" }).click();
    await pageBaba.getByText("Tariq Hasan").waitFor({ state: "visible" });
    await pageBaba.getByTestId("redeem-code-btn").click();
    await pageBaba.waitForURL(/\/connect/);
    await contextBaba.close();
    await contextSon.close();

    // Unapproved Sibling in Mother's pool sees ZERO health data & gets 403/empty
    await pageMa.goto(`${BASE_URL}/connect`, { waitUntil: "networkidle" });
    await pageMa.getByTestId("generate-invite-btn").click();
    await pageMa.getByTestId("generated-invite-url").waitFor({ state: "visible" });
    const siblingInvitePath = new URL(
      (await pageMa.getByTestId("generated-invite-url").textContent()).trim()
    ).pathname;

    const contextSibling = await browser.newContext();
    const pageSibling = await contextSibling.newPage();
    await pageSibling.goto(`${BASE_URL}${siblingInvitePath}`, {
      waitUntil: "networkidle",
    });
    await pageSibling.getByTestId("invite-signup-btn").click();
    await signUpAndOnboard(pageSibling, {
      fullName: "Imran Rahman",
      email: "sibling.e2e@shongi.local",
      password: "Password123!",
      relationship: "Son",
    });
    await pageSibling.getByTestId("accept-invite-btn").click();
    await pageSibling.getByRole("button", { name: "Continue to Dashboard" }).click();
    await pageSibling.waitForURL(/\/caregiver/);
    await pageSibling
      .getByText(/Waiting for parent approval/i)
      .first()
      .waitFor({ state: "visible" });
    const siblingJson = await (
      await pageSibling.request.get(`${BASE_URL}/api/caregiver/overview`)
    ).json();
    assert.equal(siblingJson.parents.length, 0);
    await contextSibling.close();

    // Instant Revocation: Mother revokes Daughter -> Daughter loses access immediately
    await pageMa.reload({ waitUntil: "networkidle" });
    const nadiaGrantCard = pageMa
      .locator(".rounded-2xl", { hasText: "Nadia Rahman" })
      .first();
    await nadiaGrantCard.locator('[data-testid^="revoke-grant-"]').click();
    await pageDaughter.waitForFunction(
      () => !document.body.innerText.includes("Napa Extra"),
      undefined,
      { timeout: 10000 }
    );
    const afterRevokeJson = await (
      await pageDaughter.request.get(`${BASE_URL}/api/caregiver/overview`)
    ).json();
    assert.equal(afterRevokeJson.parents.length, 0);

    // Re-approve Daughter so we run full live SOS matrix
    await nadiaGrantCard.locator('[data-testid^="approve-grant-"]').click();
    await pageDaughter.getByText("Napa Extra").first().waitFor({
      state: "visible",
      timeout: 10000,
    });

    // ------------------------------------------------------------------
    // SOS Matrix: Safe Modal Open -> Test Mode -> Real SOS + GPS + HR + Respond -> Cancel
    // ------------------------------------------------------------------
    await pageMa.goto(`${BASE_URL}/parent`, { waitUntil: "networkidle" });
    await pageMa.setViewportSize({ width: 360, height: 800 });
    await pageMa.getByTestId("header-sos-btn").click();

    // Opening modal alone creates ZERO server SOS incidents
    const beforeTrigger = await (
      await pageMa.request.get(`${BASE_URL}/api/sos`)
    ).json();
    assert.equal(beforeTrigger.activeIncident, null);

    // Trigger Test Mode first -> isolated from Daughter
    await pageMa.getByRole("button", { name: /Practice in Test Mode/i }).click();
    await pageMa.getByText(/Test Mode SOS Active/i).waitFor({ state: "visible" });
    const caregiverDuringTest = await (
      await pageDaughter.request.get(`${BASE_URL}/api/sos`)
    ).json();
    assert.equal(caregiverDuringTest.activeIncidents.length, 0);
    await pageMa
      .getByRole("button", { name: /Cancel — I pressed by mistake/i })
      .click();
    await pageMa.getByRole("button", { name: /Activate Emergency SOS/i }).waitFor({
      state: "visible",
    });

    // Trigger real SOS (without waiting for GPS/HR) + add Manual HR + consent GPS
    await pageMa.getByRole("button", { name: /Activate Emergency SOS/i }).click();
    await pageMa.getByText(/Recorded on server/i).waitFor({ state: "visible" });
    // Before GPS consent, no invented Dhaka coords appear
    const sosModalTextNoGps = await pageMa.locator("body").textContent();
    assert.ok(!sosModalTextNoGps?.includes("23.7937"));
    assert.ok(sosModalTextNoGps?.includes("Unavailable"));

    // Log Manual HR & grant browser GPS consent
    await pageMa.getByLabel(/Manual BPM/i).fill("96");
    await pageMa.getByRole("button", { name: /^Log$/i }).click();
    await pageMa.getByText(/96 BPM · Manual entry/).first().waitFor({ state: "visible" });
    await pageMa
      .getByLabel(/Share live browser GPS while this alert is active/i)
      .check();
    await pageMa.getByText(/Live GPS fix/).first().waitFor({
      state: "visible",
      timeout: 10000,
    });

    await assertNoHorizontalOverflow(pageMa, "sos-guardian-360");
    await pageMa.screenshot({
      path: path.join(SCREENSHOT_DIR, "10-sos-guardian-active-360.png"),
      fullPage: false,
    });

    // Daughter sees active SOS priority banner with live GPS & Manual HR WITHOUT reload
    await pageDaughter.getByText(/needs urgent attention/i).first().waitFor({
      state: "visible",
      timeout: 10000,
    });
    await pageDaughter.getByText(/96 BPM · Manual entry/).first().waitFor({
      state: "visible",
    });
    await pageDaughter.screenshot({
      path: path.join(SCREENSHOT_DIR, "11-sos-caregiver-active-1440.png"),
      fullPage: true,
    });

    // Daughter taps "I'm responding" -> broadcasts acknowledgement WITHOUT closing incident
    await pageDaughter.getByRole("button", { name: /I’m responding/i }).click();
    await pageMa.getByText(/Responding now: Nadia/).first().waitFor({
      state: "visible",
      timeout: 10000,
    });

    // Mother marks resolved -> cleans up incident & closes cleanly
    await pageMa.getByRole("button", { name: /Mark resolved/i }).click();
    await pageDaughter.waitForFunction(
      () => !document.body.innerText.includes("needs urgent attention"),
      undefined,
      { timeout: 10000 }
    );

    await contextMa.close();
    await contextDaughter.close();
    console.log("ALL_E2E_FLOWS_AND_SCREENSHOTS_PASSED");
  } catch (err) {
    console.error("E2E FAILED:", err);
    if (serverLogs) {
      console.error("--- SERVER LOGS ---\n", serverLogs.slice(-3000));
    }
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.kill("SIGTERM");
    removeDbFiles();
  }
}

void main();
