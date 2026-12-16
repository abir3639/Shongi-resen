import { z } from "zod";
import QRCode from "qrcode";
import { requireServerSession } from "@/lib/server/auth";
import {
  createPoolInvitation,
  listPoolInvitations,
} from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateInviteSchema = z.object({
  intendedRole: z.enum(["guardian", "caregiver"]),
  relationshipHint: z.string().max(60).optional(),
  inviteeNameHint: z.string().max(80).optional(),
  isBound: z.boolean().optional(),
  expiresInHours: z.number().int().min(1).max(168).optional(),
  poolNameIfCreating: z.string().max(100).optional(),
});

export async function GET() {
  try {
    const user = await requireServerSession();
    return jsonOk({ invitations: await listPoolInvitations(user.id) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateInviteSchema.parse(await request.json());
    const { invitation, rawToken, rawCode } = await createPoolInvitation(user, body);

    const reqUrl = new URL(request.url);
    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.trim() || `${reqUrl.protocol}//${reqUrl.host}`;
    const inviteUrl = `${origin}/invite/${rawToken}`;
    const qrSvg = await QRCode.toString(inviteUrl, {
      type: "svg",
      margin: 1,
      width: 220,
      color: { dark: "#191919", light: "#FFFFFF" },
    });

    return jsonOk(
      {
        invitation,
        rawToken,
        rawCode,
        inviteUrl,
        qrSvg,
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
