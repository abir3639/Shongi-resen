import { connection } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { requireServerSession, SESSION_COOKIE_NAME } from "@/lib/server/auth";
import {
  deleteCaregiverAccountSafely,
  getAccountDeletionPreview,
} from "@/lib/server/caregiver-profile-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const DeleteSchema = z.object({
  password: z.string().max(128).optional(),
  confirmPhrase: z.string().min(1).max(32),
});

export async function GET() {
  await connection();
  try {
    const user = await requireServerSession();
    const preview = await getAccountDeletionPreview(user);
    return jsonOk({ preview });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireServerSession();
    const body = DeleteSchema.parse(await request.json());
    const result = await deleteCaregiverAccountSafely(user, body);
    const store = await cookies();
    store.delete(SESSION_COOKIE_NAME);
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
