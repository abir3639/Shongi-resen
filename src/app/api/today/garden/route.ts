import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { recordGardenRewardEvent } from "@/lib/server/today-service";
import { getLocalDateInTimezone } from "@/lib/timezone";

// Only non-medical family & daily engagement actions can grow the Family Garden
const GardenEventSchema = z.object({
  eventKind: z.enum(["daily_checkin", "family_call", "photo_shared", "daily_puzzle", "love_sent"]),
  labelEn: z.string().min(1).max(160).optional(),
  labelBn: z.string().min(1).max(160).optional(),
  dedupeSuffix: z.string().max(80).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = GardenEventSchema.parse(await request.json());
    const localDate = getLocalDateInTimezone(new Date(), user.timezone);
    const dedupeKey = `${body.eventKind}:${user.id}:${localDate}${body.dedupeSuffix ? `:${body.dedupeSuffix}` : ""}`;

    const defaultLabels: Record<
      typeof body.eventKind,
      { en: string; bn: string }
    > = {
      daily_checkin: {
        en: `${user.displayName} checked in today`,
        bn: `${user.displayName} আজকের খোঁজ জানিয়েছেন`,
      },
      family_call: {
        en: `${user.displayName} called family`,
        bn: `${user.displayName} পরিবারের সাথে কথা বলেছেন`,
      },
      photo_shared: {
        en: `${user.displayName} shared a family photo`,
        bn: `${user.displayName} পারিবারিক ছবি শেয়ার করেছেন`,
      },
      daily_puzzle: {
        en: `${user.displayName} completed today's puzzle`,
        bn: `${user.displayName} আজকের ধাঁধা সমাধান করেছেন`,
      },
      love_sent: {
        en: `${user.displayName} sent love to family`,
        bn: `${user.displayName} পরিবারকে ভালোবাসা পাঠিয়েছেন`,
      },
    };

    const result = await recordGardenRewardEvent(user, {
      eventKind: body.eventKind,
      dedupeKey,
      labelEn: body.labelEn || defaultLabels[body.eventKind].en,
      labelBn: body.labelBn || defaultLabels[body.eventKind].bn,
    });
    return jsonOk(result, result.rewarded ? 201 : 200);
  } catch (err) {
    return jsonError(err);
  }
}
