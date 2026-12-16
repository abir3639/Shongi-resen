import { connection } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import {
  getMedicineNotificationSettings,
  updateMedicineNotificationSettings,
} from "@/lib/server/medicines-service";
import { createAndDispatchNotification } from "@/lib/server/push";

const PatchNotifSchema = z.object({
  discreetLockScreen: z.boolean().optional(),
  remindUpcoming: z.boolean().optional(),
  remindDue: z.boolean().optional(),
  remindFollowup: z.boolean().optional(),
  remindLowStock: z.boolean().optional(),
  remindCourseEnd: z.boolean().optional(),
  remindAppointments: z.boolean().optional(),
  remindFamilyVoice: z.boolean().optional(),
  quietStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  quietEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});

export async function GET() {
  await connection();
  try {
    const user = await requireServerSession();
    const settings = await getMedicineNotificationSettings(user.id);
    const webPushConfigured = Boolean(
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
        process.env.VAPID_PRIVATE_KEY?.trim()
    );
    return jsonOk({ settings, webPushConfigured });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PatchNotifSchema.parse(await request.json());
    const settings = await updateMedicineNotificationSettings(user.id, body);
    return jsonOk({ settings });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST() {
  try {
    const user = await requireServerSession();
    const settings = await getMedicineNotificationSettings(user.id);
    const notif = await createAndDispatchNotification({
      recipientId: user.id,
      guardianId: user.role === "guardian" ? user.id : null,
      category: "medicines",
      priority: "routine",
      titleEn: settings.discreetLockScreen
        ? "Shongi Test Reminder"
        : "Shongi Medicine Reminder Test",
      titleBn: settings.discreetLockScreen
        ? "সঙ্গী পরীক্ষামূলক রিমাইন্ডার"
        : "সঙ্গী ওষুধের রিমাইন্ডার পরীক্ষা",
      bodyEn: settings.discreetLockScreen
        ? "Open Shongi to view your schedule (discreet lock-screen mode active)."
        : "Your Shongi medicine reminder channel is active on this device.",
      bodyBn: settings.discreetLockScreen
        ? "সময়সূচী দেখতে সঙ্গী খুলুন (লক-স্ক্রিন গোপনীয়তা চালু আছে)।"
        : "আপনার ডিভাইসে সঙ্গী ওষুধের রিমাইন্ডার সক্রিয় আছে।",
      deepLink: user.role === "guardian" ? "/parent/medicines" : "/caregiver",
    });
    return jsonOk({ notification: notif, discreetLockScreen: settings.discreetLockScreen });
  } catch (err) {
    return jsonError(err);
  }
}
