import { connection } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  createFamilyCoordinationNote,
  listFamilyCoordinationNotes,
} from "@/lib/server/caregiver-family-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateNoteSchema = z.object({
  guardianId: z.string().min(1),
  recipientIds: z.array(z.string().min(1)).min(1),
  bodyText: z.string().min(1).max(600),
});

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const guardianId = searchParams.get("parent");
    if (!guardianId) return jsonOk({ notes: [] });
    const notes = await listFamilyCoordinationNotes(user, guardianId);
    return jsonOk({ notes });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateNoteSchema.parse(await request.json());
    const note = await createFamilyCoordinationNote(user, body);
    return jsonOk({ note }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
