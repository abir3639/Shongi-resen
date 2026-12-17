#!/usr/bin/env node
/**
 * Resumable Health Vault Base64 -> Private Storage Migration & Reconciliation CLI.
 *
 * Designed for operators migrating legacy inline `health_vault_documents.file_data_url`
 * attachments into the private Supabase Storage bucket (`health-vault`, public=false).
 *
 * Safe 3-stage workflow (NEVER deletes original base64 rows until Stage 2 verifies SHA-256):
 *   1. Inspect status:
 *      npx tsx scripts/migrate-health-vault-storage.mjs --status
 *   2. Stage 1 — Copy legacy base64 rows to private storage (resumable, preserves originals):
 *      npx tsx scripts/migrate-health-vault-storage.mjs --migrate --batch=25 --dry-run
 *      npx tsx scripts/migrate-health-vault-storage.mjs --migrate --batch=25
 *   3. Stage 2 — Read back & cryptographically verify SHA-256 + exact byte equality:
 *      npx tsx scripts/migrate-health-vault-storage.mjs --verify --batch=50
 *   4. Stage 3 — Explicitly purge `file_data_url` ONLY on verified rows:
 *      npx tsx scripts/migrate-health-vault-storage.mjs --purge-legacy --batch=50 --dry-run
 *      npx tsx scripts/migrate-health-vault-storage.mjs --purge-legacy --batch=50
 *   5. Storage orphan reconciliation (dry-run by default; pass --apply to delete orphans):
 *      npx tsx scripts/migrate-health-vault-storage.mjs --reconcile --grace-min=60
 *      npx tsx scripts/migrate-health-vault-storage.mjs --reconcile --grace-min=60 --apply
 */

import {
  getVaultMigrationStatus,
  migrateLegacyVaultDocuments,
  purgeVerifiedLegacyInlineData,
  reconcileVaultStorageOrphans,
  verifyMigratedVaultDocuments,
} from "../src/lib/server/vault-storage.ts";

function parseIntArg(flag, fallback) {
  const match = process.argv.find((a) => a.startsWith(`${flag}=`));
  if (!match) return fallback;
  const parsed = Number.parseInt(match.slice(flag.length + 1), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const apply = args.has("--apply");
  const batchSize = parseIntArg("--batch", 25);
  const graceWindowMinutes = parseIntArg("--grace-min", 60);

  if (args.has("--status") || process.argv.length <= 2) {
    const status = await getVaultMigrationStatus();
    console.log(JSON.stringify({ action: "status", ...status }, null, 2));
    return;
  }

  if (args.has("--migrate")) {
    const res = await migrateLegacyVaultDocuments({ batchSize, dryRun });
    console.log(JSON.stringify({ action: "migrate", ...res }, null, 2));
    if (res.failed.length > 0) process.exitCode = 1;
    return;
  }

  if (args.has("--verify")) {
    const res = await verifyMigratedVaultDocuments({ batchSize });
    console.log(JSON.stringify({ action: "verify", ...res }, null, 2));
    if (res.mismatches.length > 0) process.exitCode = 1;
    return;
  }

  if (args.has("--purge-legacy")) {
    const res = await purgeVerifiedLegacyInlineData({ batchSize, dryRun });
    console.log(JSON.stringify({ action: "purge-legacy", ...res }, null, 2));
    return;
  }

  if (args.has("--reconcile")) {
    const res = await reconcileVaultStorageOrphans({
      graceWindowMinutes,
      dryRun: !apply,
    });
    console.log(JSON.stringify({ action: "reconcile", ...res }, null, 2));
    return;
  }

  console.error(
    "Usage: npx tsx scripts/migrate-health-vault-storage.mjs [--status | --migrate | --verify | --purge-legacy | --reconcile] [--batch=25] [--dry-run] [--apply]"
  );
  process.exitCode = 2;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
