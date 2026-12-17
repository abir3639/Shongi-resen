import { connection } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  createFamilyExpense,
  listFamilyExpenses,
  updateContributionReimbursement,
} from "@/lib/server/caregiver-expenses-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateExpenseSchema = z.object({
  guardianId: z.string().min(1),
  title: z.string().min(1).max(140),
  category: z.enum([
    "medicine",
    "appointments",
    "diagnostics",
    "hospital",
    "groceries",
    "care",
    "travel",
    "custom",
  ]),
  customCategory: z.string().max(60).optional(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  currency: z.string().min(3).max(6).optional(),
  amountMinor: z.number().int().min(0),
  exchangeRateToBdt: z.number().positive().nullable().optional(),
  exchangeRateDate: z.string().nullable().optional(),
  payerName: z.string().max(80).optional(),
  receiptDataUrl: z.string().max(2_000_000).optional(),
  linkedPurchaseRef: z.string().max(120).nullable().optional(),
  notes: z.string().max(400).optional(),
  contributions: z
    .array(
      z.object({
        contributorId: z.string().nullable().optional(),
        contributorName: z.string().min(1).max(80),
        shareMinor: z.number().int().min(0),
        reimbursementStatus: z
          .enum(["pending", "reimbursed", "waived"])
          .optional(),
      })
    )
    .max(12)
    .optional(),
});

const PatchReimbSchema = z.object({
  contributionId: z.string().min(1),
  status: z.enum(["pending", "reimbursed", "waived"]),
});

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const parentId = searchParams.get("parent");
    if (!parentId) return jsonOk({ expenses: [], currencyTotals: [] });
    const data = await listFamilyExpenses(user, parentId, {
      month: searchParams.get("month") ?? undefined,
      category: searchParams.get("category") ?? undefined,
      currency: searchParams.get("currency") ?? undefined,
    });
    return jsonOk(data);
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateExpenseSchema.parse(await request.json());
    const expense = await createFamilyExpense(user, body);
    return jsonOk({ expense }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PatchReimbSchema.parse(await request.json());
    await updateContributionReimbursement(
      user,
      body.contributionId,
      body.status
    );
    return jsonOk({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
