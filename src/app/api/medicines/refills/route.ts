import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import {
  createMedicineRefillRequest,
  updateMedicineRefillRequest,
} from "@/lib/server/medicines-service";

const CreateRefillSchema = z.object({
  patientId: z.string().nullable().optional(),
  inventoryId: z.string().nullable().optional(),
  medicineName: z.string().min(1).max(160),
  strengthLabel: z.string().max(60).optional(),
  dosageForm: z.string().max(60).optional(),
  requestedQuantity: z.number().int().min(1).max(1000),
  quantityUnit: z.enum([
    "tablets",
    "capsules",
    "bottles",
    "ml",
    "sachets",
    "puffs",
    "drops",
    "tubes",
    "units",
  ]),
  prescriptionId: z.string().nullable().optional(),
  assignedToId: z.string().nullable().optional(),
  notifyFamily: z.boolean().optional(),
});

const PatchRefillSchema = z.object({
  refillId: z.string().min(1),
  action: z.enum(["mark_purchased", "confirm_stocked", "cancel"]),
  actualPurchasedQuantity: z.number().int().min(1).max(2000).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateRefillSchema.parse(await request.json());
    const refill = await createMedicineRefillRequest(user, body);
    return jsonOk({ refill }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PatchRefillSchema.parse(await request.json());
    const refill = await updateMedicineRefillRequest(user, body.refillId, {
      action: body.action,
      actualPurchasedQuantity: body.actualPurchasedQuantity,
    });
    return jsonOk({ refill });
  } catch (err) {
    return jsonError(err);
  }
}
