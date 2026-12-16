import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { appendSosLocationSample } from "@/lib/server/sos-service";

const LocationSchema = z.object({
  source: z.enum(["live_gps", "last_known"]),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).nullable().optional(),
  capturedAtUtc: z.string().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = LocationSchema.parse(await request.json());
    const sample = await appendSosLocationSample(user, id, body);
    return jsonOk({ sample }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
