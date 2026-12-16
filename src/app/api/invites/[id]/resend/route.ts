import QRCode from "qrcode";
import { requireServerSession } from "@/lib/server/auth";
import { resendInvitation } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const { invitation, rawToken, rawCode } = await resendInvitation(user, id);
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

    return jsonOk({ invitation, rawToken, rawCode, inviteUrl, qrSvg });
  } catch (err) {
    return jsonError(err);
  }
}
