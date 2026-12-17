import { connection } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  createHealthVaultDocument,
  deleteHealthVaultDocument,
  getHealthVaultDocumentAccess,
  listHealthVaultDocuments,
  updateHealthVaultDocumentSharing,
} from "@/lib/server/caregiver-health-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateVaultSchema = z.object({
  guardianId: z.string().min(1),
  title: z.string().min(1).max(140),
  category: z.enum([
    "prescription",
    "test_report",
    "hospital_document",
    "vaccination",
    "certificate",
    "insurance",
    "doctor_contact",
    "emergency_info",
  ]),
  documentDate: z.string().nullable().optional(),
  providerName: z.string().max(120).optional(),
  notes: z.string().max(800).optional(),
  tags: z.array(z.string().max(40)).max(12).optional(),
  mimeType: z.string().max(80).optional(),
  fileDataUrl: z.string().max(4_400_000).optional(),
  uploadIntentId: z.string().min(1).max(100).optional(),
  ocrDraft: z.record(z.string(), z.unknown()).nullable().optional(),
  ocrSourceLabel: z.string().max(120).optional(),
  sharedWithCaregivers: z.boolean().optional(),
});

const PatchVaultSharingSchema = z.object({
  documentId: z.string().min(1),
  sharedWithCaregivers: z.boolean(),
});

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    // P1-8: single-document short-lived signed URL (metadata lists never carry file blobs)
    const documentId = searchParams.get("id");
    if (documentId) {
      const download = searchParams.get("download") === "1";
      const file = await getHealthVaultDocumentAccess(user, documentId, {
        download,
      });
      return jsonOk({ file });
    }
    const parentId = searchParams.get("parent");
    if (!parentId) return jsonOk({ documents: [] });
    const category = searchParams.get("category") ?? "all";
    const query = searchParams.get("q") ?? "";
    const documents = await listHealthVaultDocuments(user, parentId, {
      category,
      query,
    });
    return jsonOk({ documents });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateVaultSchema.parse(await request.json());
    const document = await createHealthVaultDocument(user, body);
    return jsonOk({ document }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PatchVaultSharingSchema.parse(await request.json());
    const document = await updateHealthVaultDocumentSharing(
      user,
      body.documentId,
      body.sharedWithCaregivers
    );
    return jsonOk({ document });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return jsonOk({ ok: false }, 400);
    await deleteHealthVaultDocument(user, id);
    return jsonOk({ deleted: true });
  } catch (err) {
    return jsonError(err);
  }
}
