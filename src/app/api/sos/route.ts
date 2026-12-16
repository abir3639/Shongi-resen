import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import {
  getActiveSosForGuardian,
  listActiveSosForCaregiver,
  recordHeartRateSample,
  triggerSosIncident,
} from "@/lib/server/sos-service";

const TriggerSosSchema = z.object({
  idempotencyKey: z.string().max(120).optional(),
  isTest: z.boolean().optional(),
});

export async function GET() {
  try {
    const user = await requireServerSession();
    if (user.role === "guardian") {
      return jsonOk({ activeIncident: await getActiveSosForGuardian(user.id) });
    }
    return jsonOk({ activeIncidents: await listActiveSosForCaregiver(user.id) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = TriggerSosSchema.parse(await request.json().catch(() => ({})));
    const result = await triggerSosIncident(user, body);
    return jsonOk(result, result.created ? 201 : 200);
  } catch (err) {
    return jsonError(err);
  }
}

const HeartRateStandaloneSchema = z.object({
  bpm: z.number().int().min(25).max(250),
  source: z.enum(["bluetooth_hr", "manual"]),
  deviceName: z.string().max(120).optional(),
  measuredAtUtc: z.string().optional(),
});

export async function PUT(request: Request) {
  try {
    const user = await requireServerSession();
    const body = HeartRateStandaloneSchema.parse(await request.json());
    const sample = await recordHeartRateSample(user, body);
    return jsonOk({ sample }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
