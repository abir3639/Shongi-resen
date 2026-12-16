import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  addScheduledCallForGuardian,
  deleteScheduledCallForGuardian,
} from "@/lib/server/guardian-extras";
import { jsonError, jsonOk } from "@/lib/server/http";

const CallSchema = z.object({
  contactName: z.string().min(1).max(100),
  relationship: z.string().max(60).optional(),
  callType: z.enum(["video", "phone", "appointment"]),
  locationOrNote: z.string().max(200).optional(),
  scheduledAtUtc: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CallSchema.parse(await request.json());
    const call = await addScheduledCallForGuardian(user, body);
    return jsonOk({ call }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return jsonOk({ error: "Call id required" }, 400);
    await deleteScheduledCallForGuardian(user, id);
    return jsonOk({ deleted: true });
  } catch (err) {
    return jsonError(err);
  }
}
