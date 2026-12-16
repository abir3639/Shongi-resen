import { connection, NextResponse } from "next/server";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError } from "@/lib/server/http";
import { getPrivatePrescriptionPageData } from "@/lib/server/medicines-service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; pageId: string }> }
) {
  await connection();
  try {
    const user = await requireServerSession();
    const { id, pageId } = await context.params;
    const { searchParams } = new URL(request.url);
    const variant =
      searchParams.get("variant") === "processed" ? "processed" : "original";
    const { mimeType, buffer, fileName } = await getPrivatePrescriptionPageData(
      user,
      id,
      pageId,
      variant
    );

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `inline; filename="${fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
