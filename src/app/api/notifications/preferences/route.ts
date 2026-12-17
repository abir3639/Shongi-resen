import { connection } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import {
  getNotificationPreferences,
  upsertNotificationPreference,
} from "@/lib/server/push";

const MatrixSchema = z.object({
  medicines: z.boolean(),
  meals: z.boolean(),
  readings: z.boolean(),
  mood: z.boolean(),
  appointments: z.boolean(),
  refills: z.boolean(),
  family_messages: z.boolean(),
  photos: z.boolean(),
  inactivity_followup: z.boolean(),
  daily_digest: z.boolean(),
  weekly_digest: z.boolean(),
  sos: z.boolean(),
});

const PrefSchema = z.object({
  guardianId: z.string().min(1),
  routineMode: z.enum(["immediate", "digest", "muted"]),
  quietHoursEnabled: z.boolean(),
  quietStartHhmm: z.string().regex(/^\d{2}:\d{2}$/),
  quietEndHhmm: z.string().regex(/^\d{2}:\d{2}$/),
  preset: z.enum(["essential", "balanced", "detailed", "custom"]).optional(),
  eventMatrix: MatrixSchema.optional(),
  emergencyBypassQuiet: z.boolean().optional(),
  digestTimeHhmm: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  travelTimezone: z.string().max(80).optional(),
});

export async function GET() {
  await connection();
  try {
    const user = await requireServerSession();
    return jsonOk({ preferences: await getNotificationPreferences(user.id) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PrefSchema.parse(await request.json());
    const pref = await upsertNotificationPreference(user.id, body);
    return jsonOk({ preference: pref });
  } catch (err) {
    return jsonError(err);
  }
}
