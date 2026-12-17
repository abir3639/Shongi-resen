import { connection } from "next/server";
import { NextResponse } from "next/server";
import {
  AuthError,
  getProfileByIdLocal,
  requireServerSession,
} from "@/lib/server/auth";
import { getHealthVaultDocumentBinary } from "@/lib/server/caregiver-health-service";
import { dbExecute, dbQueryOne } from "@/lib/server/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import {
  getVaultStorageAdapter,
  validateVaultBinary,
  verifyVaultBlobSignature,
} from "@/lib/server/vault-storage";

const PRIVATE_BLOB_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

/**
 * Short-lived signed read endpoint for local private disk storage AND legacy
 * inline base64 attachments. Always validates HMAC signature, expiry, AND
 * live parent consent/grant in the database so revocation takes effect
 * immediately even before the 90s URL TTL expires.
 */
export async function GET(request: Request) {
  try {
    await connection();
  } catch {
    // Allow direct route invocation in unit tests outside Next.js request scope
  }
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") ?? "";
    const uid = searchParams.get("uid") ?? "";
    const expStr = searchParams.get("exp") ?? "";
    const sig = searchParams.get("sig") ?? "";
    const download = searchParams.get("download") === "1";

    const expMs = Number(expStr);
    if (!id || !uid || !Number.isFinite(expMs) || !sig) {
      throw new AuthError("Invalid signed document URL.", 400, "INVALID_SIGNED_URL");
    }
    if (expMs <= Date.now()) {
      throw new AuthError(
        "This temporary document link has expired. Refresh to open again.",
        410,
        "SIGNED_URL_EXPIRED"
      );
    }
    const payload = `read:${id}:${uid}:${expMs}`;
    if (!verifyVaultBlobSignature(payload, sig)) {
      throw new AuthError("Invalid document signature.", 403, "INVALID_SIGNATURE");
    }

    // Re-check live user identity and parent grant on every single read
    const viewer = await getProfileByIdLocal(uid);
    if (!viewer) {
      throw new AuthError("Viewer account not found.", 403);
    }

    const bin = await getHealthVaultDocumentBinary(viewer, id);
    const safeFileName = bin.title
      .replace(/[^a-zA-Z0-9._ -]/g, "")
      .trim()
      .slice(0, 60) || "shongi-document";
    const ext =
      bin.mimeType === "application/pdf"
        ? "pdf"
        : bin.mimeType === "image/png"
          ? "png"
          : bin.mimeType === "image/webp"
            ? "webp"
            : "jpg";

    return new NextResponse(new Uint8Array(bin.buffer), {
      status: 200,
      headers: {
        ...PRIVATE_BLOB_HEADERS,
        "Content-Type": bin.mimeType,
        "Content-Length": String(bin.buffer.length),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeFileName}.${ext}"`,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}

/**
 * Signed binary upload target for local development & isolated tests.
 * Hosted Supabase deployments upload directly to Supabase Storage signed URLs.
 */
export async function PUT(request: Request) {
  try {
    const sessionUser = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const intentId = searchParams.get("intentId") ?? "";
    const uid = searchParams.get("uid") ?? "";
    const expStr = searchParams.get("exp") ?? "";
    const sig = searchParams.get("sig") ?? "";

    const expMs = Number(expStr);
    if (!intentId || !uid || !Number.isFinite(expMs) || !sig) {
      throw new AuthError("Invalid upload signature.", 400);
    }
    if (uid !== sessionUser.id) {
      throw new AuthError("Upload authorization belongs to another user.", 403);
    }
    if (expMs <= Date.now()) {
      throw new AuthError("Upload session expired. Please retry.", 410);
    }
    if (!verifyVaultBlobSignature(`upload:${intentId}:${uid}:${expMs}`, sig)) {
      throw new AuthError("Invalid upload signature.", 403);
    }

    const intent = await dbQueryOne<{
      id: string;
      uploaded_by: string;
      storage_object_path: string;
      expected_mime_type: string;
      status: string;
      expires_at_utc: string;
    }>("SELECT * FROM health_vault_upload_intents WHERE id = ?", [intentId]);

    if (!intent || intent.uploaded_by !== sessionUser.id) {
      throw new AuthError("Upload session not found.", 404);
    }
    if (intent.status === "committed") {
      throw new AuthError("Upload session already used.", 409);
    }
    if (Date.parse(intent.expires_at_utc) <= Date.now()) {
      throw new AuthError("Upload session expired.", 410);
    }

    const arrayBuf = await request.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const checked = validateVaultBinary(buffer, intent.expected_mime_type);

    const adapter = getVaultStorageAdapter();
    await adapter.uploadObject(intent.storage_object_path, buffer, checked.mimeType);
    await dbExecute(
      "UPDATE health_vault_upload_intents SET status = 'uploaded', sha256_checksum = ? WHERE id = ?",
      [checked.sha256, intent.id]
    );

    return jsonOk({
      uploaded: true,
      intentId: intent.id,
      sizeBytes: checked.sizeBytes,
      sha256: checked.sha256,
    });
  } catch (err) {
    return jsonError(err);
  }
}
