import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { savePushSubscription } from "@/lib/server/push";

const PushSubSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PushSubSchema.parse(await request.json());
    await savePushSubscription(user.id, {
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      userAgent: request.headers.get("user-agent") ?? "",
    });
    return jsonOk({ subscribed: true }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
