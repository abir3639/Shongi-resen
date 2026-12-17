import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import {
  listMobilePushDevicesForUser,
  registerMobilePushDevice,
  unregisterMobilePushDevice,
} from "@/lib/server/push";

const RegisterSchema = z.object({
  installationId: z.string().min(4).max(120),
  platform: z.enum(["android", "ios"]),
  expoPushToken: z.string().min(8).max(300),
  deviceName: z.string().max(120).optional(),
  appEnv: z.enum(["development", "staging", "production"]).optional(),
});

const UnregisterSchema = z.object({
  installationId: z.string().min(4).max(120),
});

export async function GET() {
  try {
    const user = await requireServerSession();
    const devices = await listMobilePushDevicesForUser(user.id);
    return jsonOk({ devices });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = RegisterSchema.parse(await request.json());
    const device = await registerMobilePushDevice(user.id, body);
    return jsonOk({ device }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireServerSession();
    const url = new URL(request.url);
    const qId = url.searchParams.get("installationId");
    if (qId) {
      await unregisterMobilePushDevice(user.id, qId);
      return jsonOk({ unregistered: true });
    }
    const body = UnregisterSchema.parse(await request.json());
    await unregisterMobilePushDevice(user.id, body.installationId);
    return jsonOk({ unregistered: true });
  } catch (err) {
    return jsonError(err);
  }
}
