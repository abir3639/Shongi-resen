import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { reconcileMedicineInventory } from "@/lib/server/caregiver-health-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const ReconcileSchema = z.object({
  guardianId: z.string().min(1),
  scheduleId: z.string().min(1),
  physicalCount: z.number().min(0),
  unit: z.string().min(1).max(30),
  refillThreshold: z.number().int().min(1).max(180).optional(),
  createRefillTask: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = ReconcileSchema.parse(await request.json());
    const result = await reconcileMedicineInventory(user, body);
    return jsonOk({ result });
  } catch (err) {
    return jsonError(err);
  }
}
