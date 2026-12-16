import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { redeemInvitation } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const RedeemSchema = z.object({
  token: z.string().optional(),
  code: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = RedeemSchema.parse(await request.json());
    const result = await redeemInvitation(user, body);
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
