/**
 * Phase 8 P1-8 — Health Vault Private Object Storage, Signed URLs,
 * Parent Sharing Control, Revocation, Safe 3-Stage Resumable Migration,
 * SHA-256 Integrity Verification & Orphan Reconciliation (SQLite + Postgres).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getVaultBlob } from "@/app/api/caregiver/vault/blob/route";
import {
  createPoolInvitation,
  listGrantsForUser,
  redeemInvitation,
  updateGuardianGrant,
} from "@/lib/server/care-service";
import {
  createHealthVaultDocument,
  createHealthVaultUploadIntent,
  deleteHealthVaultDocument,
  getHealthVaultDocumentAccess,
  getHealthVaultDocumentBinary,
  listHealthVaultDocuments,
  updateHealthVaultDocumentSharing,
} from "@/lib/server/caregiver-health-service";
import { dbExecute, dbQueryOne } from "@/lib/server/db";
import {
  type VaultStorageAdapter,
  createLocalSignedReadUrl,
  getVaultMigrationStatus,
  getVaultStorageAdapter,
  migrateLegacyVaultDocuments,
  purgeVerifiedLegacyInlineData,
  reconcileVaultStorageOrphans,
  setTestVaultStorageAdapter,
  validateVaultBinary,
  verifyMigratedVaultDocuments,
} from "@/lib/server/vault-storage";
import { TEST_BACKENDS, createBackendHarness } from "./helpers/test-backend";

// Minimal valid 1x1 PNG binary
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const TINY_PNG_BUF = Buffer.from(TINY_PNG_BASE64, "base64");
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`;
const TINY_PDF_BUF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n", "ascii");

describe.each(TEST_BACKENDS)(
  "P1-8 — Health Vault Private Storage & Resumable Migration [%s]",
  (backend) => {
    const harness = createBackendHarness(backend, "vault-storage");
    const vaultDir = path.join(
      process.cwd(),
      ".shongi-local",
      `vitest-vault-${backend}-${process.pid}`
    );

    beforeAll(async () => {
      process.env.SHONGI_VAULT_LOCAL_DIR = vaultDir;
      setTestVaultStorageAdapter(null);
      await harness.start();
    });

    afterAll(async () => {
      setTestVaultStorageAdapter(null);
      await harness.stop();
      delete process.env.SHONGI_VAULT_LOCAL_DIR;
      fs.rmSync(vaultDir, { recursive: true, force: true });
    });

    it("supports authorized uploads, magic-byte validation, short-lived signed URLs, parent-controlled sharing, revocation, deletion, 3-stage resumable migration & orphan cleanup", async () => {
      const { profile: ma } = await harness.createAccount({
        email: "vault-ma@example.com",
        password: "Password123!",
        role: "guardian",
        fullName: "Rahima Khatun",
        displayName: "Ma",
        timezone: "Asia/Dhaka",
      });
      const { profile: mim } = await harness.createAccount({
        email: "vault-mim@example.com",
        password: "Password123!",
        role: "caregiver",
        fullName: "Farhana Mim",
        displayName: "Farhana",
        timezone: "Europe/London",
      });
      const { profile: helper } = await harness.createAccount({
        email: "vault-helper@example.com",
        password: "Password123!",
        role: "caregiver",
        fullName: "Kamal Helper",
        displayName: "Kamal",
        timezone: "Asia/Dhaka",
      });

      for (const cg of [mim, helper]) {
        const inv = await createPoolInvitation(ma, {
          intendedRole: "caregiver",
          isBound: true,
          poolNameIfCreating: "Vault Care Pool",
        });
        await redeemInvitation(cg, { token: inv.rawToken });
      }
      const grants = await listGrantsForUser(ma);
      const mimGrant = grants.find((g) => g.caregiverId === mim.id)!;
      const helperGrant = grants.find((g) => g.caregiverId === helper.id)!;

      await updateGuardianGrant(ma, mimGrant.id, {
        status: "approved",
        roleTemplate: "primary_caregiver",
        shareMedicines: true,
        shareEmergency: true,
      });
      await updateGuardianGrant(ma, helperGrant.id, {
        status: "approved",
        roleTemplate: "local_helper",
        shareMedicines: true,
      });

      // 1. Magic-byte validation rejects disguised HTML/script even when MIME claims PNG
      expect(() =>
        validateVaultBinary(Buffer.from("<script>alert(1)</script>"), "image/png")
      ).toThrow(/do not match/i);

      // 2. Local helper cannot create an upload intent
      await expect(
        createHealthVaultUploadIntent(helper, {
          guardianId: ma.id,
          mimeType: "application/pdf",
          fileSizeBytes: TINY_PDF_BUF.length,
        })
      ).rejects.toThrow(/permission/i);

      // 3. Direct private upload intent -> upload object -> commit metadata
      const intent = await createHealthVaultUploadIntent(mim, {
        guardianId: ma.id,
        mimeType: "application/pdf",
        fileSizeBytes: TINY_PDF_BUF.length,
      });
      expect(intent.storageProvider).toBe("local_disk");

      const intentRow = await dbQueryOne<{ storage_object_path: string }>(
        "SELECT storage_object_path FROM health_vault_upload_intents WHERE id = ?",
        [intent.intentId]
      );
      expect(intentRow?.storage_object_path).toBeTruthy();

      const adapter = getVaultStorageAdapter();
      await adapter.uploadObject(
        intentRow!.storage_object_path,
        TINY_PDF_BUF,
        "application/pdf"
      );

      const doc = await createHealthVaultDocument(mim, {
        guardianId: ma.id,
        title: "Cardiology Discharge Summary",
        category: "hospital_document",
        uploadIntentId: intent.intentId,
      });
      expect(doc.fileDataUrl).toBe("");
      expect(doc.hasFile).toBe(true);
      expect(doc.storageProvider).toBe("local_disk");

      // DB row must store empty file_data_url and non-empty storage_object_path + sha256
      const storedRow = await dbQueryOne<{
        file_data_url: string;
        storage_object_path: string;
        sha256_checksum: string;
      }>(
        "SELECT file_data_url, storage_object_path, sha256_checksum FROM health_vault_documents WHERE id = ?",
        [doc.id]
      );
      expect(storedRow?.file_data_url).toBe("");
      expect(storedRow?.storage_object_path).toBe(intentRow!.storage_object_path);
      expect(storedRow?.sha256_checksum).toBe(
        crypto.createHash("sha256").update(TINY_PDF_BUF).digest("hex")
      );

      // Reusing same intent is blocked (409)
      await expect(
        createHealthVaultDocument(mim, {
          guardianId: ma.id,
          title: "Replay Attempt",
          category: "hospital_document",
          uploadIntentId: intent.intentId,
        })
      ).rejects.toThrow(/already used/i);

      // 4. Short-lived signed URL serves binary & enforces signature, expiry, parent sharing & revocation
      const access = await getHealthVaultDocumentAccess(mim, doc.id);
      expect(access.signedUrl).toContain("/api/caregiver/vault/blob?");
      const blobRes = await getVaultBlob(
        new Request(`http://localhost${access.signedUrl}`)
      );
      expect(blobRes.status).toBe(200);
      expect(blobRes.headers.get("content-type")).toBe("application/pdf");
      expect(blobRes.headers.get("cache-control")).toContain("no-store");
      expect(Buffer.from(await blobRes.arrayBuffer()).equals(TINY_PDF_BUF)).toBe(
        true
      );

      // Tampered signature rejected (403)
      const tampered = await getVaultBlob(
        new Request(`http://localhost${access.signedUrl}tamper`)
      );
      expect(tampered.status).toBe(403);

      // Expired signed URL rejected (410)
      const expired = createLocalSignedReadUrl({
        documentId: doc.id,
        viewerUserId: mim.id,
        ttlSeconds: 15,
      });
      const expiredUrl = expired.signedUrl.replace(/exp=\d+/, "exp=1000");
      const expiredRes = await getVaultBlob(
        new Request(`http://localhost${expiredUrl}`)
      );
      expect(expiredRes.status).toBe(410);

      // 5. Parent-controlled sharing toggle: caregiver cannot toggle (403); parent hides -> caregiver loses access IMMEDIATELY even on existing signed URL!
      await expect(
        updateHealthVaultDocumentSharing(mim, doc.id, false)
      ).rejects.toThrow(/Only the parent/i);

      await updateHealthVaultDocumentSharing(ma, doc.id, false);
      expect(await listHealthVaultDocuments(mim, ma.id)).toHaveLength(0);
      const blockedAfterPrivate = await getVaultBlob(
        new Request(`http://localhost${access.signedUrl}`)
      );
      expect(blockedAfterPrivate.status).toBe(403);
      // Parent still has full access
      const maBin = await getHealthVaultDocumentBinary(ma, doc.id);
      expect(maBin.buffer.equals(TINY_PDF_BUF)).toBe(true);

      // Parent re-shares, then revokes Mim's grant -> existing signed URL immediately returns 403!
      await updateHealthVaultDocumentSharing(ma, doc.id, true);
      await updateGuardianGrant(ma, mimGrant.id, { status: "revoked" });
      const blockedAfterRevoke = await getVaultBlob(
        new Request(`http://localhost${access.signedUrl}`)
      );
      expect(blockedAfterRevoke.status).toBe(403);

      // Re-approve Mim & verify authorized deletion removes BOTH DB row and private storage object
      await updateGuardianGrant(ma, mimGrant.id, {
        status: "approved",
        shareMedicines: true,
        shareEmergency: true,
      });
      await deleteHealthVaultDocument(mim, doc.id);
      expect(await adapter.downloadObject(storedRow!.storage_object_path)).toBeNull();

      // 6. Legacy inline base64 backward compatibility + Safe 3-Stage Resumable Migration
      const legacyId = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const poolRow = await dbQueryOne<{ pool_id: string }>(
        "SELECT pool_id FROM guardian_sharing_grants WHERE id = ?",
        [mimGrant.id]
      );
      await dbExecute(
        `INSERT INTO health_vault_documents (
          id, pool_id, guardian_id, uploaded_by, title, category,
          mime_type, file_data_url, file_size_bytes, storage_provider,
          storage_bucket, storage_object_path, sha256_checksum,
          shared_with_caregivers, created_at_utc, updated_at_utc
        ) VALUES (?, ?, ?, ?, ?, 'prescription', 'image/png', ?, ?, 'inline_legacy', '', '', '', TRUE, ?, ?)`,
        [
          legacyId,
          poolRow!.pool_id,
          ma.id,
          ma.id,
          "Legacy Base64 Rx",
          TINY_PNG_DATA_URL,
          TINY_PNG_BUF.length,
          nowIso,
          nowIso,
        ]
      );

      // Backward compatibility: list returns metadata-only; signed URL serves legacy bytes
      const legacyList = await listHealthVaultDocuments(mim, ma.id);
      expect(legacyList.find((d) => d.id === legacyId)?.hasFile).toBe(true);
      expect(legacyList.find((d) => d.id === legacyId)?.fileDataUrl).toBe("");
      const legacyAccess = await getHealthVaultDocumentAccess(mim, legacyId);
      expect(legacyAccess.storageProvider).toBe("inline_legacy");
      const legacyBlobRes = await getVaultBlob(
        new Request(`http://localhost${legacyAccess.signedUrl}`)
      );
      expect(legacyBlobRes.status).toBe(200);
      expect(Buffer.from(await legacyBlobRes.arrayBuffer()).equals(TINY_PNG_BUF)).toBe(
        true
      );

      // Stage 1: Migrate copies to private storage and PRESERVES file_data_url!
      const stBefore = await getVaultMigrationStatus();
      expect(stBefore.inlineLegacyRemaining).toBe(1);

      const migDry = await migrateLegacyVaultDocuments({ dryRun: true });
      expect(migDry.migrated).toBe(1);
      expect((await getVaultMigrationStatus()).inlineLegacyRemaining).toBe(1);

      const migRes = await migrateLegacyVaultDocuments({ batchSize: 10 });
      expect(migRes.migrated).toBe(1);
      expect(migRes.failed).toHaveLength(0);

      // Purge BEFORE Stage 2 verification MUST refuse to clear unverified legacy row!
      const prematurePurge = await purgeVerifiedLegacyInlineData();
      expect(prematurePurge.purged).toBe(0);

      const stillRetained = await dbQueryOne<{ file_data_url: string; storage_object_path: string }>(
        "SELECT file_data_url, storage_object_path FROM health_vault_documents WHERE id = ?",
        [legacyId]
      );
      expect(stillRetained?.file_data_url).toBe(TINY_PNG_DATA_URL);
      expect(stillRetained?.storage_object_path).toBeTruthy();

      // Stage 2: Cryptographic verification catches tampering, then passes when intact
      await adapter.uploadObject(
        stillRetained!.storage_object_path,
        Buffer.from("corrupted"),
        "image/png"
      );
      const badVerify = await verifyMigratedVaultDocuments();
      expect(badVerify.verified).toBe(0);
      expect(badVerify.mismatches).toHaveLength(1);

      // Restore genuine bytes & verify cleanly
      await adapter.uploadObject(
        stillRetained!.storage_object_path,
        TINY_PNG_BUF,
        "image/png"
      );
      const goodVerify = await verifyMigratedVaultDocuments();
      expect(goodVerify.verified).toBe(1);
      expect(goodVerify.mismatches).toHaveLength(0);

      // Stage 3: Purge clears file_data_url ONLY after verification; document remains readable from private storage
      const purged = await purgeVerifiedLegacyInlineData();
      expect(purged.purged).toBe(1);

      const afterPurge = await dbQueryOne<{
        file_data_url: string;
        legacy_inline_cleared_at_utc: string | null;
      }>(
        "SELECT file_data_url, legacy_inline_cleared_at_utc FROM health_vault_documents WHERE id = ?",
        [legacyId]
      );
      expect(afterPurge?.file_data_url).toBe("");
      expect(afterPurge?.legacy_inline_cleared_at_utc).toBeTruthy();
      expect((await getHealthVaultDocumentBinary(mim, legacyId)).buffer.equals(TINY_PNG_BUF)).toBe(
        true
      );

      // 7. Orphan storage cleanup & reconciliation
      const orphanPath = `${ma.id}/20261201/abandoned-upload.pdf`;
      await adapter.uploadObject(orphanPath, TINY_PDF_BUF, "application/pdf");
      const futureNow = new Date(Date.now() + 2 * 3600_000);
      const dryRec = await reconcileVaultStorageOrphans({
        graceWindowMinutes: 60,
        dryRun: true,
        now: futureNow,
      });
      expect(dryRec.orphansDetected).toContain(orphanPath);
      expect(dryRec.orphansDeleted).toHaveLength(0);

      const appliedRec = await reconcileVaultStorageOrphans({
        graceWindowMinutes: 60,
        dryRun: false,
        now: futureNow,
      });
      expect(appliedRec.orphansDeleted).toContain(orphanPath);
      expect(await adapter.downloadObject(orphanPath)).toBeNull();
      // Active migrated document is untouched!
      expect(await adapter.downloadObject(stillRetained!.storage_object_path)).not.toBeNull();

      // 8. Verify Supabase Storage adapter contract via mock adapter
      const memStore = new Map<string, { buf: Buffer; updatedAtMs: number }>();
      const fakeSupabaseAdapter: VaultStorageAdapter = {
        provider: "supabase_storage",
        bucket: "health-vault",
        async uploadObject(objPath, buffer) {
          memStore.set(objPath, { buf: buffer, updatedAtMs: Date.now() });
        },
        async downloadObject(objPath) {
          return memStore.get(objPath)?.buf ?? null;
        },
        async deleteObject(objPath) {
          memStore.delete(objPath);
        },
        async createSignedUploadUrl(objPath) {
          return {
            uploadUrl: `https://example.supabase.co/storage/v1/object/upload/sign/health-vault/${objPath}?token=mock`,
            method: "PUT",
          };
        },
        async createSignedReadUrl(objPath, _docId, _uid, ttl = 90) {
          return {
            signedUrl: `https://example.supabase.co/storage/v1/object/sign/health-vault/${objPath}?token=short`,
            expiresAtUtc: new Date(Date.now() + ttl * 1000).toISOString(),
          };
        },
        async listObjects() {
          return Array.from(memStore.entries()).map(([p, v]) => ({
            path: p,
            sizeBytes: v.buf.length,
            updatedAtMs: v.updatedAtMs,
          }));
        },
      };
      setTestVaultStorageAdapter(fakeSupabaseAdapter);

      const sbDoc = await createHealthVaultDocument(mim, {
        guardianId: ma.id,
        title: "Supabase Private Bucket Test",
        category: "prescription",
        fileDataUrl: TINY_PNG_DATA_URL,
      });
      expect(sbDoc.storageProvider).toBe("supabase_storage");
      const sbAccess = await getHealthVaultDocumentAccess(mim, sbDoc.id);
      expect(sbAccess.signedUrl).toContain(
        "https://example.supabase.co/storage/v1/object/sign/health-vault/"
      );
      setTestVaultStorageAdapter(null);
    });
  }
);
