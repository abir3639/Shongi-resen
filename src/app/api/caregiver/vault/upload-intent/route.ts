import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { createHealthVaultUploadIntent } from "@/lib/server/caregiver-health-service";
import { jsonError, jsonOk } from "@/lib/server/http";
import { VAULT_MAX_FILE_BYTES } from "@/lib/server/vault-storage";

const UploadIntentSchema = z.object({
  guardianId: z.string().min(1),
  mimeType: z.string().min(1).max(80),
  fileSizeBytes: z.number().int().min(1).max(VAULT_MAX_FILE_BYTES),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = UploadIntentSchema.parse(await request.json());
    const intent = await createHealthVaultUploadIntent(user, body);
    return jsonOk({ intent }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
