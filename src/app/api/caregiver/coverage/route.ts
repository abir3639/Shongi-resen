import { connection } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  createCoverageRequest,
  listCoverageRequests,
  respondToCoverageRequest,
} from "@/lib/server/caregiver-family-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateCoverageSchema = z.object({
  guardianId: z.string().min(1),
  assigneeId: z.string().nullable().optional(),
  startAtUtc: z.string().min(1),
  endAtUtc: z.string().min(1),
  note: z.string().max(280).optional(),
});

const RespondCoverageSchema = z.object({
  coverageId: z.string().min(1),
  action: z.enum(["accept", "decline", "cancel"]),
});

export async function GET() {
  await connection();
  try {
    const user = await requireServerSession();
    const requests = await listCoverageRequests(user);
    return jsonOk({ requests });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateCoverageSchema.parse(await request.json());
    const coverage = await createCoverageRequest(user, body);
    return jsonOk({ coverage }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = RespondCoverageSchema.parse(await request.json());
    const coverage = await respondToCoverageRequest(
      user,
      body.coverageId,
      body.action
    );
    return jsonOk({ coverage });
  } catch (err) {
    return jsonError(err);
  }
}
