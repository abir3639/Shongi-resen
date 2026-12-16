import { connection } from "next/server";
import { z } from "zod";
import {
  deleteAllCompanionMemories,
  deleteCompanionMemory,
  listCompanionMemories,
  saveCompanionMemory,
  updateCompanionMemory,
} from "@/lib/server/adda-service";
import { AuthError, requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const CategoryEnum = z.enum([
  "hometown",
  "favorite",
  "family",
  "hobby",
  "upcoming_event",
  "story",
  "topic",
]);

const CreateMemSchema = z.object({
  category: CategoryEnum.default("topic"),
  summaryText: z.string().min(3).max(220),
  followUpDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  confirmedByUser: z.boolean().optional(),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
});

const PatchMemSchema = z.object({
  id: z.string().min(1),
  summaryText: z.string().min(3).max(220).optional(),
  category: CategoryEnum.optional(),
  followUpDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  confirmedByUser: z.boolean().optional(),
});

export async function GET() {
  await connection();
  try {
    const user = await requireServerSession();
    const memories = await listCompanionMemories(user.id);
    return jsonOk({ memories });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateMemSchema.parse(await request.json());
    const memory = await saveCompanionMemory(user, {
      ...body,
      bypassConsentCheck: true,
    });
    return jsonOk({ memory }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PatchMemSchema.parse(await request.json());
    const memory = await updateCompanionMemory(user, body.id, body);
    return jsonOk({ memory });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const all = searchParams.get("all") === "1";
    if (all) {
      await deleteAllCompanionMemories(user);
      return jsonOk({ deletedAll: true });
    }
    if (!id) {
      return jsonError(
        new AuthError("Memory id or all=1 is required.", 400, "BAD_REQUEST")
      );
    }
    await deleteCompanionMemory(user, id);
    return jsonOk({ deletedId: id });
  } catch (err) {
    return jsonError(err);
  }
}
