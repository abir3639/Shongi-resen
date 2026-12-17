import { connection } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  createFamilyCelebration,
  listFamilyCelebrations,
  updateFamilyCelebration,
} from "@/lib/server/caregiver-expenses-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateSchema = z.object({
  guardianId: z.string().min(1),
  kind: z.enum([
    "birthday",
    "visit",
    "eid",
    "anniversary",
    "scheduled_greeting",
    "milestone",
  ]),
  title: z.string().min(1).max(120),
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timezone: z.string().max(80).optional(),
  messageText: z.string().max(500).optional(),
  audioDataUrl: z.string().max(2_000_000).optional(),
});

const PatchSchema = z.object({
  celebrationId: z.string().min(1),
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  title: z.string().min(1).max(120).optional(),
  messageText: z.string().max(500).optional(),
  action: z.enum(["cancel", "dispatch_now"]).optional(),
});

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const parentId = searchParams.get("parent");
    if (!parentId) return jsonOk({ celebrations: [] });
    const celebrations = await listFamilyCelebrations(user, parentId);
    return jsonOk({ celebrations });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateSchema.parse(await request.json());
    const celebration = await createFamilyCelebration(user, body);
    return jsonOk({ celebration }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PatchSchema.parse(await request.json());
    const { celebrationId, ...patch } = body;
    const celebration = await updateFamilyCelebration(user, celebrationId, patch);
    return jsonOk({ celebration });
  } catch (err) {
    return jsonError(err);
  }
}
