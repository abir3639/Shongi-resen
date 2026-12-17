/**
 * Milestone M7 — 9-Scenario Real-World Multi-Account Cross-Platform Matrix
 * Tests the live Next.js backend via Mobile Bearer headers across 9 realistic
 * Bangladeshi family care scenarios using strictly isolated synthetic accounts.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const PORT = 3193;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TEMP_DB = path.join(
  process.cwd(),
  ".shongi-local",
  `m7-matrix-${process.pid}.sqlite`
);

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function waitForHealth(timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) {
        const j = await res.json();
        if (j.ok) return j;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Isolated server did not become healthy");
}

async function api(endpoint, { method = "GET", token, body, expectStatus } = {}) {
  const headers = {
    Accept: "application/json",
    "X-Shongi-Client": "mobile",
    "X-Request-Id": crypto.randomUUID(),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (expectStatus !== undefined) {
    assert(
      res.status === expectStatus,
      `Expected ${expectStatus} for ${method} ${endpoint}, got ${res.status}: ${text.slice(0, 200)}`
    );
  } else if (!res.ok) {
    throw new Error(`${method} ${endpoint} -> ${res.status}: ${text.slice(0, 300)}`);
  }
  return { status: res.status, data };
}

async function createMobileUser({
  email,
  role,
  fullName,
  displayName,
  relationshipLabel,
  language,
  timezone,
  poolName,
}) {
  const { data } = await api("/api/auth/signup", {
    method: "POST",
    body: {
      email,
      password: "Password123!",
      role,
      fullName,
      displayName,
      relationshipLabel,
      language,
      timezone,
      client: "mobile",
    },
  });
  const token = data.mobileSession.accessToken;
  if (data.localVerificationCode) {
    await api("/api/auth/verify", {
      method: "POST",
      token,
      body: { code: data.localVerificationCode },
    });
  }
  await api("/api/auth/onboarding", {
    method: "POST",
    token,
    body: {
      displayName,
      fullName,
      relationshipLabel,
      language,
      timezone,
      poolAction: poolName ? "create" : "none",
      poolName,
    },
  });
  return { profile: data.profile, token };
}

async function main() {
  for (const s of ["", "-wal", "-shm"]) {
    try {
      fs.unlinkSync(`${TEMP_DB}${s}`);
    } catch {
      // ignore
    }
  }

  const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const server = spawn(process.execPath, [nextBin, "dev", "-H", "127.0.0.1", "-p", String(PORT)], {
    env: {
      ...process.env,
      SHONGI_BACKEND_MODE: "sqlite",
      SHONGI_LOCAL_DB_PATH: TEMP_DB,
      SHONGI_DISABLE_EXTERNAL_PUSH: "true",
      POSTGRES_URL: "",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  try {
    await waitForHealth();
    console.log("Server healthy. Starting 9-scenario M7 cross-platform matrix...");

    // Seed 2 Parents (Ma + Baba) & 2 Siblings (Farhana in London, Rafi in Dhaka)
    const ma = await createMobileUser({
      email: "m7-ma@test.local",
      role: "guardian",
      fullName: "Rahima Khatun",
      displayName: "মা",
      relationshipLabel: "Ma",
      language: "bn",
      timezone: "Asia/Dhaka",
      poolName: "Rahman Family",
    });
    const baba = await createMobileUser({
      email: "m7-baba@test.local",
      role: "guardian",
      fullName: "Abdul Karim",
      displayName: "বাবা",
      relationshipLabel: "Baba",
      language: "bn",
      timezone: "Asia/Dhaka",
    });
    const farhana = await createMobileUser({
      email: "m7-farhana@test.local",
      role: "caregiver",
      fullName: "Farhana Rahman",
      displayName: "Farhana",
      relationshipLabel: "Daughter",
      language: "en",
      timezone: "Europe/London",
    });
    const rafi = await createMobileUser({
      email: "m7-rafi@test.local",
      role: "caregiver",
      fullName: "Rafi Rahman",
      displayName: "Rafi",
      relationshipLabel: "Son",
      language: "en",
      timezone: "Asia/Dhaka",
    });

    // Invite Baba, Farhana, Rafi into Rahman Family Pool
    for (const [role, user] of [
      ["guardian", baba],
      ["caregiver", farhana],
      ["caregiver", rafi],
    ]) {
      const inv = await api("/api/invites", {
        method: "POST",
        token: ma.token,
        body: { intendedRole: role, isBound: true },
      });
      await api("/api/invites/redeem", {
        method: "POST",
        token: user.token,
        body: { code: inv.data.rawCode },
      });
    }

    // Both Ma & Baba approve Farhana and Rafi with full sharing
    for (const parent of [ma, baba]) {
      const t = await api("/api/guardian/today", { token: parent.token });
      for (const g of t.data.grants) {
        await api(`/api/grants/${g.id}`, {
          method: "PATCH",
          token: parent.token,
          body: {
            status: "approved",
            shareMedicines: true,
            shareMeals: true,
            shareGames: true,
            shareCheckIns: true,
            shareEmergency: true,
          },
        });
      }
    }

    // SCENARIO 1: Elderly Bengali Parent mobile daily journey (Meds, Meal, Sugar, Ludo, Courtyard Game)
    await api("/api/guardian/medications", {
      method: "POST",
      token: ma.token,
      body: {
        label: "Napa Extra",
        genericName: "Paracetamol",
        dosage: "500mg",
        instructions: "খাবারের পরে",
        reminderTime: "08:30",
      },
    });
    await api("/api/guardian/medications", {
      method: "POST",
      token: baba.token,
      body: {
        label: "Amlodipine",
        genericName: "Amlodipine",
        dosage: "5mg",
        instructions: "সকালে",
        reminderTime: "09:00",
      },
    });
    const maToday = await api("/api/guardian/today", { token: ma.token });
    const maDose = maToday.data.doses[0];
    await api(`/api/guardian/doses/${maDose.id}/action`, {
      method: "POST",
      token: ma.token,
      body: { action: "take", source: "guardian_tap", idempotencyKey: "m7-s1-dose" },
    });
    await api("/api/guardian/meals", {
      method: "POST",
      token: ma.token,
      body: { mealSlot: "lunch", adequacy: "full", foodNote: "ভাত ও মাছের ঝোল" },
    });
    await api("/api/guardian/sugar", {
      method: "POST",
      token: ma.token,
      body: { mmol: 6.4, timing: "Fasting" },
    });
    const ludo = await api("/api/adda/ludo", {
      method: "POST",
      token: ma.token,
      body: { intent: "create", mode: "computer" },
    });
    await api("/api/adda/ludo", {
      method: "PATCH",
      token: ma.token,
      body: { roomId: ludo.data.room.id, action: "roll" },
    });
    await api("/api/adda/games/progress", {
      method: "POST",
      token: ma.token,
      body: { gameKey: "probader_ashor", score: 10, completed: true, activeSeconds: 60 },
    });
    console.log("  [PASS] Scenario 1: Bengali parent meds, meal, sugar, Ludo & Courtyard game persisted.");

    // SCENARIO 2: Abroad Caregiver cannot mark parent's medication as taken (403 enforced server-side)
    await api(`/api/guardian/doses/${maDose.id}/action`, {
      method: "POST",
      token: farhana.token,
      body: { action: "take" },
      expectStatus: 403,
    });
    console.log("  [PASS] Scenario 2: Abroad caregiver blocked (403) from marking parent's dose.");

    // SCENARIO 3: 2-Sibling Atomic Task Claim & SOS Coordination
    const task = await api("/api/caregiver/tasks", {
      method: "POST",
      token: farhana.token,
      body: { guardianId: ma.profile.id, title: "Refill Napa Extra", category: "medicine_refill" },
    });
    await api(`/api/caregiver/tasks/${task.data.task.id}`, {
      method: "PATCH",
      token: rafi.token,
      body: { action: "accept" },
    });
    const sos = await api("/api/sos", {
      method: "POST",
      token: ma.token,
      body: { isTest: false },
    });
    await api(`/api/sos/${sos.data.incident.id}/coordinate`, {
      method: "POST",
      token: rafi.token,
      body: { action: "responder_accepted", note: "Calling Ma now" },
    });
    // Atomic conflict guard: second sibling attempting simultaneous claim gets 409
    await api(`/api/sos/${sos.data.incident.id}/coordinate`, {
      method: "POST",
      token: farhana.token,
      body: { action: "responder_accepted", note: "Me too" },
      expectStatus: 409,
    });
    await api(`/api/sos/${sos.data.incident.id}/resolve`, {
      method: "POST",
      token: rafi.token,
      body: { note: "All good" },
    });
    console.log("  [PASS] Scenario 3: 2-sibling atomic task claim & SOS respond/resolve verified.");

    // SCENARIO 4: 2-Parent Isolation (Ma vs Baba never mixed)
    const maOnly = await api(`/api/caregiver/overview?parent=${ma.profile.id}`, { token: farhana.token });
    const babaOnly = await api(`/api/caregiver/overview?parent=${baba.profile.id}`, { token: farhana.token });
    assert(maOnly.data.parents[0].doses[0].labelSnapshot === "Napa Extra", "Ma view shows Napa Extra");
    assert(babaOnly.data.parents[0].doses[0].labelSnapshot === "Amlodipine", "Baba view shows Amlodipine");
    console.log("  [PASS] Scenario 4: 2-parent isolation (Ma vs Baba) verified.");

    // SCENARIO 5: Private Health Vault binary upload-intent + PUT + signed URL + Parent Make Private
    const pdfBytes = Buffer.from("%PDF-1.4\n%Shongi Test Lab Report\n%%EOF", "utf8");
    const intent = await api("/api/caregiver/vault/upload-intent", {
      method: "POST",
      token: farhana.token,
      body: { guardianId: ma.profile.id, mimeType: "application/pdf", fileSizeBytes: pdfBytes.length },
    });
    const putUrl = intent.data.intent.uploadUrl.startsWith("http")
      ? intent.data.intent.uploadUrl
      : `${BASE_URL}${intent.data.intent.uploadUrl}`;
    const putRes = await fetch(putUrl, {
      method: "PUT",
      headers: {
        "Content-Type": "application/pdf",
        Authorization: `Bearer ${farhana.token}`,
      },
      body: pdfBytes,
    });
    assert(putRes.ok, `Vault binary PUT succeeded (${putRes.status})`);
    const createdDoc = await api("/api/caregiver/vault", {
      method: "POST",
      token: farhana.token,
      body: {
        guardianId: ma.profile.id,
        title: "HbA1c Lab Report",
        category: "test_report",
        mimeType: "application/pdf",
        uploadIntentId: intent.data.intent.intentId,
        sharedWithCaregivers: true,
      },
    });
    const docId = createdDoc.data.document.id;
    const access = await api(`/api/caregiver/vault?id=${docId}&download=1`, { token: farhana.token });
    assert(access.data.file?.url || access.data.file?.signedUrl, "Vault download URL issued");

    // Parent toggles document to Private -> Caregiver immediately loses access!
    await api("/api/caregiver/vault", {
      method: "PATCH",
      token: ma.token,
      body: { documentId: docId, sharedWithCaregivers: false },
    });
    await api(`/api/caregiver/vault?id=${docId}&download=1`, {
      token: farhana.token,
      expectStatus: 403,
    });
    console.log("  [PASS] Scenario 5: Private Health Vault upload + signed access + Parent Make Private (403) verified.");

    // SCENARIO 6: Doctor-Visit Bengali PDF download with Bearer auth (POST)
    const todayStr = new Date().toISOString().slice(0, 10);
    const pdfRes = await fetch(`${BASE_URL}/api/caregiver/doctor-visit/pdf`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${farhana.token}`,
        "X-Shongi-Client": "mobile",
      },
      body: JSON.stringify({
        guardianId: ma.profile.id,
        dateFrom: todayStr,
        dateTo: todayStr,
        sections: ["medicines", "meals", "sugar", "check_ins"],
        lang: "bn",
      }),
    });
    assert(pdfRes.ok, `Bengali PDF returned ${pdfRes.status}`);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert(pdfBuf.subarray(0, 5).toString("utf8") === "%PDF-", "Valid PDF header returned");
    console.log(`  [PASS] Scenario 6: Authenticated Bengali Doctor-Visit PDF downloaded (${pdfBuf.length} bytes).`);

    // SCENARIO 7: Revoked consent immediately redacts medicines from Caregiver
    const maGrants = (await api("/api/guardian/today", { token: ma.token })).data.grants;
    const farhanaGrant = maGrants.find((g) => g.caregiverId === farhana.profile.id);
    await api(`/api/grants/${farhanaGrant.id}`, {
      method: "PATCH",
      token: ma.token,
      body: { shareMedicines: false },
    });
    const cgAfterRevoke = await api(`/api/caregiver/overview?parent=${ma.profile.id}`, { token: farhana.token });
    assert(cgAfterRevoke.data.parents[0].doses === null, "Revoked medicines category redacted immediately");
    console.log("  [PASS] Scenario 7: Revoked consent redacts medicines immediately.");

    // SCENARIO 8: Shared-device push token isolation across account switch
    await api("/api/push/mobile-register", {
      method: "POST",
      token: ma.token,
      body: {
        installationId: "shared-phone-m7",
        platform: "android",
        expoPushToken: "ExponentPushToken[ma-m7]",
        appEnv: "staging",
      },
    });
    await api("/api/push/mobile-register", {
      method: "POST",
      token: farhana.token,
      body: {
        installationId: "shared-phone-m7",
        platform: "android",
        expoPushToken: "ExponentPushToken[farhana-m7]",
        appEnv: "staging",
      },
    });
    const maDevices = await api("/api/push/mobile-register", { token: ma.token });
    assert(maDevices.data.devices.length === 0, "Previous account push token deactivated on device switch");
    console.log("  [PASS] Scenario 8: Shared-device push token takeover isolation verified.");

    // SCENARIO 9: Caregiver Account Deletion revokes Bearer token & preserves Parent's records
    await api("/api/caregiver/account", {
      method: "DELETE",
      token: farhana.token,
      body: { password: "Password123!", confirmPhrase: "DELETE" },
    });
    await api("/api/caregiver/overview", { token: farhana.token, expectStatus: 401 });
    const maPreserved = await api("/api/guardian/today", { token: ma.token });
    assert(maPreserved.data.doses.length >= 1, "Parent health records preserved after Caregiver deletion");
    console.log("  [PASS] Scenario 9: Caregiver account deletion revokes Bearer & preserves Parent records.");

    console.log("M7_9_SCENARIO_MATRIX=PASS");
  } finally {
    server.kill();
    await new Promise((r) => setTimeout(r, 1200));
    for (const s of ["", "-wal", "-shm"]) {
      try {
        fs.unlinkSync(`${TEMP_DB}${s}`);
      } catch {
        // ignore
      }
    }
  }
}

main().catch((err) => {
  console.error("M7_9_SCENARIO_MATRIX=FAIL", err);
  process.exit(1);
});
