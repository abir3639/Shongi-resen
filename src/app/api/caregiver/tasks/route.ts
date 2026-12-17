import { connection } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  createCareTask,
  listCareTasksForCaregiver,
} from "@/lib/server/caregiver-family-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateTaskSchema = z.object({
  guardianId: z.string().min(1),
  title: z.string().min(1).max(140),
  instructions: z.string().max(500).optional(),
  category: z
    .enum([
      "appointment",
      "medicine_refill",
      "grocery",
      "call",
      "visit",
      "home_help",
      "general",
    ])
    .optional(),
  ownerId: z.string().nullable().optional(),
  backupId: z.string().nullable().optional(),
  dueAtUtc: z.string().nullable().optional(),
  dueTimezone: z.string().max(80).optional(),
  recurrenceRule: z.string().max(80).optional(),
  linkedAppointmentId: z.string().nullable().optional(),
});

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const parentId = searchParams.get("parent");
    const tasks = await listCareTasksForCaregiver(user, parentId);
    return jsonOk({ tasks });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateTaskSchema.parse(await request.json());
    const task = await createCareTask(user, body);
    return jsonOk({ task }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
