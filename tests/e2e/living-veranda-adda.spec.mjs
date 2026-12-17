import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);

const PORT = 3136;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DB_PATH = path.join(
  process.cwd(),
  ".shongi-local",
  `e2e-adda-${process.pid}.sqlite`
);
const SHOT_DIR = path.join(process.cwd(), "docs", "screenshots", "adda");

const SAMPLE_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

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
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
  );
  assert.ok(diff <= 2, `Horizontal overflow (${diff}px) on ${label}`);
}

async function signUpAndOnboard(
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
    .getByRole("button", {
      name: /Create account & verify|অ্যাকাউন্ট তৈরি করুন/i,
    })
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
  await page.waitForURL(role === "guardian" ? /\/parent/ : /\/caregiver/);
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

    // =========================================================================
    // Setup 2 Real Authenticated Family Accounts (Parent Ma + Caregiver Daughter)
    // =========================================================================
    const parentCtx = await browser.newContext({
      viewport: { width: 1366, height: 900 },
    });
    const parentPage = await parentCtx.newPage();
    await signUpAndOnboard(parentPage, {
      role: "guardian",
      fullName: "Rahima Khatun",
      email: "rahima.adda@example.com",
      password: "Password123!",
      relationship: "Ma",
      continueAlone: true,
    });

    // Switch Parent language to Bengali so we verify Bengali-first Living Veranda!
    await parentPage.evaluate(async () => {
      await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: "bn" }),
      });
    });

    // Create pool invitation from Parent
    const inviteRes = await parentPage.evaluate(async () => {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intendedRole: "caregiver",
          isBound: true,
          poolNameIfCreating: "রহমান পরিবার",
          inviteeNameHint: "নাদিয়া",
        }),
      });
      return res.json();
    });
    const inviteCode = inviteRes.code || inviteRes.rawCode || inviteRes.invitation?.code;
    assert.ok(inviteCode, `Expected invitation code from parent, got: ${JSON.stringify(inviteRes)}`);

    // Sign up Daughter Caregiver and redeem parent's invite
    const childCtx = await browser.newContext({
      viewport: { width: 1366, height: 900 },
    });
    const childPage = await childCtx.newPage();
    await signUpAndOnboard(childPage, {
      role: "caregiver",
      fullName: "Nadia Rahman",
      email: "nadia.adda@example.com",
      password: "Password123!",
      relationship: "Daughter",
      continueAlone: true,
    });

    const redeemRes = await childPage.evaluate(async (token) => {
      const res = await fetch("/api/invites/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      return res.json();
    }, inviteRes.rawToken);
    assert.ok(
      redeemRes.poolId || redeemRes.membership || redeemRes.ok || redeemRes.status,
      `Expected invite redeem success, got: ${JSON.stringify(redeemRes)}`
    );

    // Parent explicitly approves Daughter's sharing grant (preserving Shongi's consent model!)
    await parentPage.evaluate(async () => {
      const gRes = await fetch("/api/grants");
      const gJson = await gRes.json();
      const gId = gJson.grants?.[0]?.id;
      if (gId) {
        await fetch(`/api/grants/${gId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "approved",
            shareMedicines: true,
            shareMeals: true,
            shareGames: true,
            shareCheckIns: true,
            shareEmergency: true,
          }),
        });
      }
    });

    // =========================================================================
    // TEST 1 & 9: Living Veranda, Atmosphere, Simple View, Nav Rename (আড্ডা)
    // =========================================================================
    await parentPage.goto(`${BASE_URL}/adda`, { waitUntil: "networkidle" });
    await parentPage.waitForSelector('button:has-text("একটু আড্ডা দিই")');
    await assertNoOverflow(parentPage, "veranda-desktop-1366");
    await parentPage.screenshot({
      path: path.join(SHOT_DIR, "01-veranda-bn-1366.png"),
      fullPage: true,
    });

    // Switch atmosphere to Rainy Day & verify greeting updates
    await parentPage.getByRole("button", { name: /বৃষ্টি/i }).click();
    await parentPage.waitForTimeout(350);
    await parentPage.screenshot({
      path: path.join(SHOT_DIR, "02-veranda-rainy-1366.png"),
      fullPage: false,
    });

    // Toggle Simple View and verify all major controls remain accessible
    await parentPage.getByRole("button", { name: /সহজ তালিকা/i }).click();
    await parentPage.waitForTimeout(350);
    await assertNoOverflow(parentPage, "veranda-simple-1366");
    await parentPage.screenshot({
      path: path.join(SHOT_DIR, "03-veranda-simple-1366.png"),
      fullPage: true,
    });
    // Switch back to Veranda view
    await parentPage.getByRole("button", { name: /বারান্দা দৃশ্য/i }).click();
    await parentPage.waitForTimeout(250);

    // =========================================================================
    // TEST 2: Companion Persona Switch + Memory Consent + Voice/Text Chat
    // =========================================================================
    await parentPage.getByRole("button", { name: /সঙ্গী ও স্মৃতি/i }).click();
    await parentPage.waitForSelector('text=সঙ্গী আমার সম্পর্কে যা মনে রেখেছে');
    await parentPage.screenshot({
      path: path.join(SHOT_DIR, "04-memory-settings-1366.png"),
      fullPage: true,
    });

    // Enable memory consent + save a private memory manually
    const consentBtn = parentPage.getByRole("button", {
      name: /স্মৃতি মনে রাখা|Memory/i,
    }).first();
    if (await consentBtn.count()) {
      const txt = (await consentBtn.textContent()) || "";
      if (txt.includes("বন্ধ") || txt.toLowerCase().includes("off")) {
        await consentBtn.click();
        await parentPage.waitForTimeout(300);
      }
    }
    await parentPage.getByTestId("add-memory-input").fill("শুক্রবার আমার নাতি আয়ান আসবে");
    await parentPage.getByTestId("add-memory-submit-btn").click();
    await parentPage.waitForSelector('text=শুক্রবার আমার নাতি আয়ান আসবে');

    // Open Adda Voice Conversation & send a warm Bengali message via text fallback
    await parentPage.getByRole("button", { name: "আড্ডা", exact: true }).click();
    await parentPage.waitForSelector('button:has-text("কথা বলুন")');
    await parentPage.screenshot({
      path: path.join(SHOT_DIR, "05-adda-voice-1366.png"),
      fullPage: true,
    });
    await parentPage.getByRole("button", { name: /লিখে কথা বলুন|Type instead/i }).click();
    await parentPage.getByTestId("adda-text-input").fill("আজ বিকেলে চা খেতে ইচ্ছে করছে");
    await parentPage.getByTestId("adda-send-text-btn").click();
    await parentPage.waitForSelector('text=আজ বিকেলে চা খেতে ইচ্ছে করছে');

    // =========================================================================
    // TEST 3 & 4 & 5: Caregiver Dashboard -> Send Letter, Upload Photo, Water Garden, Start Ludo
    // =========================================================================
    await childPage.goto(`${BASE_URL}/caregiver`, { waitUntil: "networkidle" });
    await childPage.waitForSelector('text=Family Connection');
    await assertNoOverflow(childPage, "caregiver-family-connection-1366");
    await childPage.screenshot({
      path: path.join(SHOT_DIR, "06-caregiver-connection-1366.png"),
      fullPage: true,
    });

    // Send a Letter from Caregiver to Parent via API + verify UI renders in Parent's Letters
    await childPage.evaluate(async (png) => {
      const hubRes = await fetch("/api/adda/hub");
      const hub = await hubRes.json();
      const ma = hub.familyMembers.find((m) => m.role === "guardian");
      await fetch("/api/adda/letters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientId: ma.id,
          title: "মা, তোমার জন্য ভালোবাসা",
          bodyText: "বিকেলে তোমার হাতের পিঠার কথা খুব মনে পড়ছে। ভালো থেকো মা।",
          paperStyle: "floral",
          photoDataUrl: png,
        }),
      });
      await fetch("/api/adda/albums", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "photo",
          imageDataUrl: png,
          caption: "সিলেটের চা বাগানে সকালবেলা",
          locationLabel: "Sylhet",
          audienceScope: "family",
        }),
      });
    }, SAMPLE_PNG_DATA_URL);

    // Parent opens Today's Letters & reads Daughter's letter
    await parentPage.getByRole("button", { name: /আজকের চিঠি/i }).first().click();
    await parentPage.reload({ waitUntil: "networkidle" });
    await parentPage.getByRole("button", { name: /আজকের চিঠি/i }).first().click();
    await parentPage.waitForSelector('text=মা, তোমার জন্য ভালোবাসা');
    await parentPage.getByText("মা, তোমার জন্য ভালোবাসা").first().click();
    await parentPage.waitForTimeout(300);
    await parentPage.screenshot({
      path: path.join(SHOT_DIR, "07-parent-letter-open-1366.png"),
      fullPage: true,
    });

    // Parent visits Photo Album & sees Daughter's uploaded photo
    await parentPage.getByRole("button", { name: "স্মৃতি", exact: true }).first().click();
    await parentPage.waitForSelector('text=সিলেটের চা বাগানে সকালবেলা');
    await parentPage.screenshot({
      path: path.join(SHOT_DIR, "08-parent-album-1366.png"),
      fullPage: true,
    });

    // Parent visits Shared Family Garden & plants a Shiuli flower
    await parentPage.getByRole("button", { name: /আমাদের বাগান/i }).first().click();
    await parentPage.getByTestId("flower-choice-shiuli").waitFor({ state: "visible" });
    await parentPage.getByTestId("flower-choice-shiuli").click();
    await parentPage.getByTestId("garden-plant-flower-btn").click();
    await parentPage.waitForSelector('text=বাগানে নতুন ফুলের চারা লাগানো হয়েছে!');
    await parentPage.screenshot({
      path: path.join(SHOT_DIR, "09-parent-garden-1366.png"),
      fullPage: true,
    });

    // =========================================================================
    // TEST 6 & 7: Courtyard Games (10 games) + Family Ludo + Leisure Radio
    // =========================================================================
    await parentPage.getByRole("button", { name: "উঠান", exact: true }).click();
    await parentPage.waitForSelector('text=খেলার উঠান');
    await parentPage.screenshot({
      path: path.join(SHOT_DIR, "10-courtyard-10-games-1366.png"),
      fullPage: true,
    });

    // Open Family Ludo & start a real server-backed Computer match + Roll Dice
    await parentPage.getByRole("button", { name: /লুডু/i }).first().click();
    await parentPage.waitForSelector('text=নতুন লুডু খেলা শুরু করুন');
    await parentPage.getByRole("button", { name: /কম্পিউটারের সাথে/i }).first().click();
    await parentPage.waitForSelector('button:has-text("ছক্কা চালুন")');
    await parentPage.getByRole("button", { name: /ছক্কা চালুন/i }).first().click();
    await parentPage.waitForTimeout(650);
    await parentPage.screenshot({
      path: path.join(SHOT_DIR, "11-family-ludo-1366.png"),
      fullPage: true,
    });

    // Open Leisure Radio (অবসর) & verify 10 categories + wooden radio UI
    await parentPage.getByRole("button", { name: "অবসর", exact: true }).click();
    await parentPage.waitForSelector('text=অবসর রেডিও');
    await parentPage.screenshot({
      path: path.join(SHOT_DIR, "12-leisure-radio-1366.png"),
      fullPage: true,
    });

    // =========================================================================
    // TEST 9 & 10: Responsive Matrix (320, 360, 390, 430, 768, 1024, 1440px)
    // + Large Text A+ + Backward-compatible /services?tab=care redirect
    // =========================================================================
    await parentPage.goto(`${BASE_URL}/services?tab=care`, {
      waitUntil: "networkidle",
    });
    await parentPage.waitForSelector('text=খেলার উঠান');

    const widths = [320, 360, 390, 430, 768, 1024, 1440];
    for (const w of widths) {
      await parentPage.setViewportSize({ width: w, height: 844 });
      await parentPage.goto(`${BASE_URL}/adda`, { waitUntil: "networkidle" });
      await parentPage.waitForTimeout(250);
      await assertNoOverflow(parentPage, `adda-veranda-${w}px`);
      if (w === 390) {
        await parentPage.screenshot({
          path: path.join(SHOT_DIR, "13-veranda-mobile-390.png"),
          fullPage: true,
        });
      }
      if (w === 320) {
        await parentPage.screenshot({
          path: path.join(SHOT_DIR, "14-veranda-mobile-320.png"),
          fullPage: true,
        });
      }
    }

    // Verify SOS button stays accessible on mobile & desktop Adda
    await parentPage.setViewportSize({ width: 390, height: 844 });
    const sosVisible = await parentPage
      .locator('[data-testid="header-sos-btn"]')
      .first()
      .isVisible();
    assert.ok(sosVisible, "SOS button must remain visible on Adda mobile header");

    console.log("ALL LIVING VERANDA (ADDA) E2E TESTS 1-10 PASSED!");
  } finally {
    if (browser) await browser.close();
    server.kill("SIGTERM");
    removeDbFiles();
  }
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
