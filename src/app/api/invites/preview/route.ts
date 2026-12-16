import { previewInvitation } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token") ?? undefined;
    const code = searchParams.get("code") ?? undefined;
    const preview = await previewInvitation({ token, code });
    return jsonOk({ preview });
  } catch (err) {
    return jsonError(err);
  }
}
