import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { createFamilyPool, getUserActivePool } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreatePoolSchema = z.object({
  name: z.string().min(1).max(100),
});

export async function GET() {
  try {
    const user = await requireServerSession();
    return jsonOk(await getUserActivePool(user.id));
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreatePoolSchema.parse(await request.json());
    const pool = await createFamilyPool(user, body.name);
    return jsonOk({ pool }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
