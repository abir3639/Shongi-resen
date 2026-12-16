import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { upsertMedicineInventory } from "@/lib/server/medicines-service";

const InventorySchema = z.object({
  patientId: z.string().nullable().optional(),
  primaryScheduleId: z.string().nullable().optional(),
  scheduleGroupKey: z.string().max(180).optional(),
  medicineName: z.string().min(1).max(160),
  strengthLabel: z.string().max(60).optional(),
  dosageForm: z.string().max(60).optional(),
  availableQuantity: z.number().min(0).max(5000).nullable(),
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
  packageSize: z.number().int().min(1).max(2000).nullable().optional(),
  purchaseDate: z.string().max(20).nullable().optional(),
  expiryDate: z.string().max(20).nullable().optional(),
  batchNumber: z.string().max(80).nullable().optional(),
  lowStockThreshold: z.number().int().min(0).max(500).optional(),
  pharmacyName: z.string().max(120).optional(),
  pharmacyPhone: z.string().max(40).optional(),
  reason: z
    .enum([
      "initial",
      "purchase",
      "manual_correction",
      "lost_damaged",
      "removed",
    ])
    .optional(),
  note: z.string().max(240).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = InventorySchema.parse(await request.json());
    const item = await upsertMedicineInventory(user, body);
    return jsonOk({ item }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
