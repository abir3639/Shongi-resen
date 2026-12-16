import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthProfile } from "@/lib/domain/types";
import {
  createLudoRoom,
  createMemoryAlbum,
  createMemoryVoiceStory,
  createOrSendFamilyLetter,
  deleteCompanionMemory,
  extractMemoryCandidateFromMessage,
  getAddaHubPayload,
  joinLudoRoom,
  performSharedGardenAction,
  recordCourtyardGameProgress,
  replyToFamilyLetter,
  saveCompanionMemory,
  submitLudoAction,
  updateAddaPreferences,
  updateCompanionMemory,
  updateFamilyLetter,
  updateLeisurePlayback,
  uploadAlbumPhoto,
} from "@/lib/server/adda-service";
import {
  createPoolInvitation,
  redeemInvitation,
} from "@/lib/server/care-service";
import { setTestPgExecutor } from "@/lib/server/db";
import {
  applyLudoMove,
  applyLudoRoll,
  createInitialLudoState,
} from "@/lib/server/ludo-engine";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const TINY_AUDIO = "data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////";

let pg: PGlite;
let parentMa: AuthProfile;
let daughterNadia: AuthProfile;
let stranger: AuthProfile;

async function seedUser(input: {
  email: string;
  role: "guardian" | "caregiver";
  fullName: string;
  displayName: string;
  relationshipLabel: string;
}): Promise<AuthProfile> {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await pg.query("INSERT INTO auth.users (id) VALUES ($1)", [id]);
  await pg.query(
    `INSERT INTO public.profiles (
      id, role, relationship_label, display_name, full_name, email,
      verified_email_at, phone, language, timezone, onboarding_completed,
      avatar_color, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, '', 'bn', 'Asia/Dhaka', TRUE, '#FFF8ED', $7, $7)`,
    [
      id,
      input.role,
      input.relationshipLabel,
      input.displayName,
      input.fullName,
      input.email,
      nowIso,
    ]
  );
  return {
    id,
    role: input.role,
    relationshipLabel: input.relationshipLabel,
    displayName: input.displayName,
    fullName: input.fullName,
    email: input.email,
    emailVerified: true,
    phone: "",
    phoneVerified: false,
    language: "bn",
    timezone: "Asia/Dhaka",
    onboardingCompleted: true,
    avatarColor: "#FFF8ED",
    createdAt: nowIso,
  };
}

beforeAll(async () => {
  pg = new PGlite();

  await pg.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
    END $$;
  `);

  const migDir = path.join(process.cwd(), "supabase", "migrations");
  const files = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = fs
      .readFileSync(path.join(migDir, file), "utf8")
      .replace(/^create extension if not exists pgcrypto;\s*$/im, "")
      .replace(/alter publication supabase_realtime[\s\S]*?;\s*/gi, "");
    await pg.exec(sql);
  }

  setTestPgExecutor({
    async query(sql: string, params?: unknown[]) {
      const res = await pg.query(sql, params);
      return {
        rows: res.rows as Record<string, unknown>[],
        affectedRows: res.affectedRows,
      };
    },
  });

  parentMa = await seedUser({
    email: "rahima@example.com",
    role: "guardian",
    fullName: "Rahima Khatun",
    displayName: "Rahima Ma",
    relationshipLabel: "Mother",
  });
  daughterNadia = await seedUser({
    email: "nadia@example.com",
    role: "caregiver",
    fullName: "Nadia Rahman",
    displayName: "Nadia",
    relationshipLabel: "Daughter",
  });
  stranger = await seedUser({
    email: "stranger@example.com",
    role: "caregiver",
    fullName: "Outside Person",
    displayName: "Stranger",
    relationshipLabel: "Friend",
  });

  // Connect parentMa and daughterNadia in a real Family Pool
  const inv = await createPoolInvitation(parentMa, {
    intendedRole: "caregiver",
    isBound: true,
    poolNameIfCreating: "Rahman Family",
    inviteeNameHint: "Nadia",
  });
  await redeemInvitation(daughterNadia, { token: inv.rawToken });
});

afterAll(async () => {
  setTestPgExecutor(null);
  await pg?.close();
});

describe("Living Veranda (Adda) — Real Postgres Services, Privacy & Ludo Rules", () => {
  it("persists companion & veranda preferences cleanly", async () => {
    const updated = await updateAddaPreferences(parentMa, {
      viewMode: "simple",
      companionId: "mithu",
      preferredAddress: "রহিমা খালা",
      atmosphereOverride: "rainy",
      memoryConsentEnabled: true,
    });
    expect(updated.viewMode).toBe("simple");
    expect(updated.companionId).toBe("mithu");
    expect(updated.preferredAddress).toBe("রহিমা খালা");
    expect(updated.memoryConsentEnabled).toBe(true);

    const hub = await getAddaHubPayload(parentMa);
    expect(hub.preferences.companionId).toBe("mithu");
    expect(hub.preferences.atmosphereOverride).toBe("rainy");
  });

  it("Test 2: enforces consent-based private companion memories & rejects sensitive info", async () => {
    // Rejects financial/medical secrets in memory extraction
    expect(extractMemoryCandidateFromMessage("My bank PIN is 4829", "en")).toBeNull();
    expect(extractMemoryCandidateFromMessage("আমার পাসওয়ার্ড ১২৩৪৫৬", "bn")).toBeNull();
    expect(extractMemoryCandidateFromMessage("My blood pressure medicine dose is 50mg", "en")).toBeNull();

    // Accepts warm family memory
    const candidate = extractMemoryCandidateFromMessage(
      "আগামী শুক্রবার আমার নাতি আসবে।",
      "bn"
    );
    expect(candidate).not.toBeNull();

    // Save private memory for parentMa
    const saved = await saveCompanionMemory(parentMa, {
      category: "upcoming_event",
      summaryText: "আগামী শুক্রবার নাতি আয়ান বেড়াতে আসবে",
      followUpDate: "2026-12-18",
      confirmedByUser: true,
    });
    expect(saved).not.toBeNull();
    expect(saved!.summaryText).toContain("আয়ান");

    // Parent can edit memory
    const edited = await updateCompanionMemory(parentMa, saved!.id, {
      summaryText: "শুক্রবার নাতি আয়ান ও নাদিয়া আসবে",
    });
    expect(edited.summaryText).toContain("নাদিয়া");

    // Caregiver NEVER sees parent's private companion memories!
    const caregiverHub = await getAddaHubPayload(daughterNadia);
    expect(caregiverHub.memories).toHaveLength(0);

    // Parent can delete memory cleanly
    await deleteCompanionMemory(parentMa, saved!.id);
    const parentHubAfter = await getAddaHubPayload(parentMa);
    expect(parentHubAfter.memories.find((m) => m.id === saved!.id)).toBeUndefined();
  });

  it("Test 3: Family Photo Album & private vs shared parent voice stories", async () => {
    const album = await createMemoryAlbum(daughterNadia, {
      title: "Eid 2025 in Sylhet",
      description: "Tea garden morning with Ma",
    });
    expect(album.title).toBe("Eid 2025 in Sylhet");

    const photo = await uploadAlbumPhoto(daughterNadia, {
      imageDataUrl: TINY_PNG,
      caption: "Morning tea on the balcony",
      locationLabel: "Sylhet",
      peopleLabels: ["Rahima Ma", "Nadia"],
      albumId: album.id,
      audienceScope: "family",
    });

    // Parent records a PRIVATE story first
    const privateStory = await createMemoryVoiceStory(parentMa, {
      memoryId: photo.id,
      audioDataUrl: TINY_AUDIO,
      durationSeconds: 12,
      transcriptNote: "My private reflection",
      sharedWithFamily: false,
    });

    // Caregiver must NOT see the unshared private story
    const caregiverHub1 = await getAddaHubPayload(daughterNadia);
    const caregiverPhoto1 = caregiverHub1.photos.find((p) => p.id === photo.id);
    expect(caregiverPhoto1).toBeDefined();
    expect(caregiverPhoto1?.stories.find((s) => s.id === privateStory.id)).toBeUndefined();

    // Parent records a SHARED story
    const sharedStory = await createMemoryVoiceStory(parentMa, {
      memoryId: photo.id,
      audioDataUrl: TINY_AUDIO,
      durationSeconds: 18,
      transcriptNote: "সেদিন সকালে দারুণ বৃষ্টি হয়েছিল!",
      sharedWithFamily: true,
    });

    const caregiverHub2 = await getAddaHubPayload(daughterNadia);
    const caregiverPhoto2 = caregiverHub2.photos.find((p) => p.id === photo.id);
    expect(caregiverPhoto2?.stories.some((s) => s.id === sharedStory.id)).toBe(true);

    // Stranger cannot attach a story to the family's photo
    await expect(
      createMemoryVoiceStory(stranger, {
        memoryId: photo.id,
        audioDataUrl: TINY_AUDIO,
        sharedWithFamily: true,
      })
    ).rejects.toThrow();
  });

  it("Test 4: Family Letter delivery, read receipt, reply & stranger protection", async () => {
    const letter = await createOrSendFamilyLetter(daughterNadia, {
      recipientId: parentMa.id,
      title: "মা, তোমার জন্য ভালোবাসা",
      bodyText: "বিদেশে কাজের ফাঁকে তোমার হাতের পিঠার কথা খুব মনে পড়ছে।",
      paperStyle: "floral",
      photoDataUrl: TINY_PNG,
    });
    expect(letter.status).toBe("sent");

    const parentHub1 = await getAddaHubPayload(parentMa);
    expect(parentHub1.unreadLettersCount).toBeGreaterThanOrEqual(1);

    await updateFamilyLetter(parentMa, letter.id, { markRead: true, isFavorite: true });
    const reply = await replyToFamilyLetter(parentMa, letter.id, {
      bodyText: "ভালো থেকো মা-মনি, আমি ভালো আছি।",
      audioDataUrl: TINY_AUDIO,
    });
    expect(reply.authorId).toBe(parentMa.id);

    const caregiverHub = await getAddaHubPayload(daughterNadia);
    const caregiverLetter = caregiverHub.letters.find((l) => l.id === letter.id);
    expect(caregiverLetter?.status).toBe("read");
    expect(caregiverLetter?.replies).toHaveLength(1);

    // Stranger cannot send letters or reply
    await expect(
      createOrSendFamilyLetter(stranger, {
        recipientId: parentMa.id,
        bodyText: "Unauthorized",
      })
    ).rejects.toThrow();
    await expect(
      replyToFamilyLetter(stranger, letter.id, { bodyText: "Nope" })
    ).rejects.toThrow();
  });

  it("Test 5: Shared Bengali Family Garden planting, remote watering & idempotency", async () => {
    await performSharedGardenAction(parentMa, {
      actionKind: "plant",
      variety: "shiuli",
      messageText: "বারান্দার কোণে শিউলি লাগালাম",
      idempotencyKey: "plant-shiuli-1",
    });

    const hub1 = await getAddaHubPayload(daughterNadia);
    const shiuli = hub1.garden.plants.find((p) => p.variety === "shiuli");
    expect(shiuli).toBeDefined();
    expect(shiuli?.growthStage).toBe(1);

    // Caregiver waters remotely with voice note & idempotency key
    await performSharedGardenAction(daughterNadia, {
      actionKind: "water",
      plantId: shiuli!.id,
      messageText: "মা, তোমার শিউলি গাছে পানি দিলাম!",
      voiceNoteUrl: TINY_AUDIO,
      idempotencyKey: "water-shiuli-1",
    });
    // Repeat with same idempotencyKey must NOT double-water
    await performSharedGardenAction(daughterNadia, {
      actionKind: "water",
      plantId: shiuli!.id,
      messageText: "Duplicate",
      idempotencyKey: "water-shiuli-1",
    });

    await performSharedGardenAction(daughterNadia, {
      actionKind: "send_butterfly",
      messageText: "বাগানে একটি প্রজাপতি পাঠালাম",
    });

    const hub2 = await getAddaHubPayload(parentMa);
    const updatedShiuli = hub2.garden.plants.find((p) => p.id === shiuli!.id);
    expect(updatedShiuli?.waterCount).toBe(1);
    expect(updatedShiuli?.growthStage).toBe(2);
    expect(hub2.garden.butterfliesCount).toBeGreaterThanOrEqual(1);
  });

  it("Test 6 & 8: Authoritative Ludo rules engine + Remote Family Multiplayer & Stranger 403", async () => {
    // Pure engine validation
    const st0 = createInitialLudoState({
      hostId: "u1",
      hostName: "Ma",
      guestId: "u2",
      guestName: "Nadia",
      isComputerGuest: false,
    });
    const rolled6 = applyLudoRoll(st0, 6);
    expect(rolled6.diceValue).toBe(6);
    expect(rolled6.awaitingMove).toBe(true);
    const moved = applyLudoMove(rolled6, 0);
    expect(moved.error).toBeUndefined();
    expect(moved.nextState.seats[0].tokens[0].progress).toBe(0);
    // Rolling a 6 gives a bonus roll!
    expect(moved.nextState.currentTurnSeat).toBe(0);

    // Invalid move before rolling rejected
    const badMove = applyLudoMove(moved.nextState, 0);
    expect(badMove.error).toBeDefined();

    // Real Postgres Remote Family Ludo Room (open pool room -> join by code)
    const room = await createLudoRoom(parentMa, {
      mode: "family",
    });
    expect(room.status).toBe("waiting");
    expect(room.inviteCode.length).toBeGreaterThanOrEqual(6);

    // Stranger CANNOT join family room
    await expect(joinLudoRoom(stranger, room.inviteCode)).rejects.toThrow();

    // Caregiver joins cleanly by invite code
    const activeRoom = await joinLudoRoom(daughterNadia, room.inviteCode);
    expect(activeRoom.status).toBe("active");
    expect(activeRoom.guestId).toBe(daughterNadia.id);

    // Wrong turn player (guest) cannot roll on seat 0's turn
    await expect(
      submitLudoAction(daughterNadia, room.id, { action: "roll" })
    ).rejects.toThrow();

    // Host rolls validly
    const afterHostRoll = await submitLudoAction(parentMa, room.id, {
      action: "roll",
    });
    expect(afterHostRoll.state.diceValue).toBeGreaterThanOrEqual(1);
    expect(afterHostRoll.state.diceValue).toBeLessThanOrEqual(6);
  });

  it("persists courtyard game progress & leisure playback favorites", async () => {
    const prog = await recordCourtyardGameProgress(parentMa, {
      gameKey: "probader_ashor",
      score: 120,
      difficulty: "relaxed",
      activeSeconds: 45,
      completed: true,
    });
    expect(prog.sessionsPlayed).toBe(1);
    expect(prog.bestScore).toBe(120);

    await updateLeisurePlayback(parentMa, {
      itemId: "story-bikel-cha",
      isFavorite: true,
      incrementPlay: true,
    });

    const hub = await getAddaHubPayload(parentMa);
    const fav = hub.leisureState.find((l) => l.itemId === "story-bikel-cha");
    expect(fav?.isFavorite).toBe(true);
    expect(fav?.playCount).toBe(1);
  });

  it("Test 8: revoking family membership immediately revokes shared access", async () => {
    await pg.query(
      "UPDATE public.pool_memberships SET status = 'removed' WHERE user_id = $1",
      [daughterNadia.id]
    );
    const revokedHub = await getAddaHubPayload(daughterNadia);
    expect(revokedHub.poolId).toBeNull();
    expect(revokedHub.letters).toHaveLength(0);
    expect(revokedHub.garden.plants).toHaveLength(0);

    await expect(
      createOrSendFamilyLetter(daughterNadia, {
        recipientId: parentMa.id,
        bodyText: "After removal",
      })
    ).rejects.toThrow();
  });
});
