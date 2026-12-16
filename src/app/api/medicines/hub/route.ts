import { connection } from "next/server";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { getMedicinesHubPayload } from "@/lib/server/medicines-service";

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const patientId = searchParams.get("patientId");
    const payload = await getMedicinesHubPayload(user, patientId);
    return jsonOk(payload);
  } catch (err) {
    return jsonError(err);
  }
}
