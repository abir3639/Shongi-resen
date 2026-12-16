import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { saveInvestigationOrFollowUp } from "@/lib/server/medicines-service";

const FollowUpSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("investigation"),
    id: z.string().optional(),
    patientId: z.string().nullable().optional(),
    prescriptionId: z.string().nullable().optional(),
    name: z.string().min(1).max(180).optional(),
    notes: z.string().max(400).optional(),
    dueDate: z.string().max(20).nullable().optional(),
    status: z.enum(["proposed", "confirmed", "completed", "dismissed"]).optional(),
  }),
  z.object({
    kind: z.literal("followup"),
    id: z.string().optional(),
    patientId: z.string().nullable().optional(),
    prescriptionId: z.string().nullable().optional(),
    title: z.string().min(1).max(160).optional(),
    doctorName: z.string().max(140).optional(),
    hospitalName: z.string().max(180).optional(),
    relativeInstruction: z.string().max(220).optional(),
    scheduledDate: z.string().max(20).nullable().optional(),
    notes: z.string().max(400).optional(),
    status: z.enum(["proposed", "confirmed", "completed", "cancelled"]).optional(),
  }),
]);

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = FollowUpSchema.parse(await request.json());
    await saveInvestigationOrFollowUp(user, body);
    return jsonOk({ saved: true }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
