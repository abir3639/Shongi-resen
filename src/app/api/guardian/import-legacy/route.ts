import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { importLegacyGuardianRecords } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const ImportSchema = z.object({
  medications: z
    .array(
      z.object({
        label: z.string().min(1).max(120),
        genericName: z.string().max(120).optional(),
        dosage: z.string().max(80).optional(),
        instructions: z.string().max(200).optional(),
        reminderTime: z.string().regex(/^\d{2}:\d{2}$/),
      })
    )
    .optional(),
  emergencyContact: z
    .object({
      name: z.string().min(1),
      relationship: z.string().optional(),
      phone: z.string().min(3),
    })
    .nullable()
    .optional(),
  homeAddress: z.string().max(300).optional(),
  bloodGroup: z.string().max(20).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = ImportSchema.parse(await request.json());
    const result = await importLegacyGuardianRecords(user, body);
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
