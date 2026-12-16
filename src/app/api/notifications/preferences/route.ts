import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import {
  getNotificationPreferences,
  upsertNotificationPreference,
} from "@/lib/server/push";

const PrefSchema = z.object({
  guardianId: z.string().min(1),
  routineMode: z.enum(["immediate", "digest", "muted"]),
  quietHoursEnabled: z.boolean(),
  quietStartHhmm: z.string().regex(/^\d{2}:\d{2}$/),
  quietEndHhmm: z.string().regex(/^\d{2}:\d{2}$/),
});

export async function GET() {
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
