import { connection } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  getCaregiverProfileBundle,
  updateCaregiverProfileExtended,
  upsertCaregiverAvailability,
} from "@/lib/server/caregiver-profile-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const HHMM = /^\d{2}:\d{2}$/;

const PatchBundleSchema = z.object({
  profile: z
    .object({
      displayName: z.string().min(1).max(60).optional(),
      fullName: z.string().min(1).max(120).optional(),
      relationshipLabel: z.string().max(60).optional(),
      language: z.enum(["en", "bn"]).optional(),
      timezone: z.string().min(1).max(80).optional(),
      phone: z.string().max(40).optional(),
      avatarUrl: z.string().max(1_700_000).optional(),
      city: z.string().max(80).optional(),
      country: z.string().max(80).optional(),
      lowDataMode: z.boolean().optional(),
      autoDownloadMedia: z.boolean().optional(),
      bengaliCalendarOptIn: z.boolean().optional(),
      ramadanRoutineOptIn: z.boolean().optional(),
      analyticsConsent: z.boolean().optional(),
      aiProcessingConsent: z.boolean().optional(),
    })
    .optional(),
  availability: z
    .object({
      workStartHhmm: z.string().regex(HHMM).optional(),
      workEndHhmm: z.string().regex(HHMM).optional(),
      sleepStartHhmm: z.string().regex(HHMM).optional(),
      sleepEndHhmm: z.string().regex(HHMM).optional(),
      weekendDays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
      callWindowStartHhmm: z.string().regex(HHMM).optional(),
      callWindowEndHhmm: z.string().regex(HHMM).optional(),
      shareCallHours: z.boolean().optional(),
      temporaryAbsenceEnabled: z.boolean().optional(),
      absenceStartUtc: z.string().nullable().optional(),
      absenceEndUtc: z.string().nullable().optional(),
      absenceNote: z.string().max(200).optional(),
      backupContactUserId: z.string().nullable().optional(),
      backupContactName: z.string().max(80).optional(),
      backupContactPhone: z.string().max(40).optional(),
    })
    .optional(),
});

export async function GET() {
  await connection();
  try {
    const user = await requireServerSession();
    const bundle = await getCaregiverProfileBundle(user);
    return jsonOk(bundle);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PatchBundleSchema.parse(await request.json());
    if (body.profile) {
      await updateCaregiverProfileExtended(user, body.profile);
    }
    if (body.availability) {
      await upsertCaregiverAvailability(user, body.availability);
    }
    const bundle = await getCaregiverProfileBundle(user);
    return jsonOk(bundle);
  } catch (err) {
    return jsonError(err);
  }
}
