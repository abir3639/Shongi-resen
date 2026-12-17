import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { sendSafeSelfTestNotification } from "@/lib/server/push";

export async function POST() {
  try {
    const user = await requireServerSession();
    const result = await sendSafeSelfTestNotification(user);
    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
