import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { recordHeartRateSample } from "@/lib/server/sos-service";

const HrSchema = z.object({
  bpm: z.number().int().min(25).max(250),
  source: z.enum(["bluetooth_hr", "manual"]),
  deviceName: z.string().max(120).optional(),
  measuredAtUtc: z.string().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = HrSchema.parse(await request.json());
    const sample = await recordHeartRateSample(user, { ...body, incidentId: id });
    return jsonOk({ sample }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
