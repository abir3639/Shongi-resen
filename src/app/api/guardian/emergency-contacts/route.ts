import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  deleteEmergencyContactForGuardian,
  saveEmergencyContactForGuardian,
} from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const ContactSchema = z.object({
  name: z.string().min(1).max(100),
  relationship: z.string().max(60).optional(),
  phone: z.string().min(3).max(40),
  isPrimary: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = ContactSchema.parse(await request.json());
    const contact = await saveEmergencyContactForGuardian(user, body);
    return jsonOk({ contact }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return jsonOk({ error: "Contact id required" }, 400);
    await deleteEmergencyContactForGuardian(user, id);
    return jsonOk({ deleted: true });
  } catch (err) {
    return jsonError(err);
  }
}
