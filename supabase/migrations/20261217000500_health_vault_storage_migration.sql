-- Shongi — P1-8 Health Vault Private Object Storage Migration (Additive & Non-Destructive)
--
-- Preserves all existing `health_vault_documents.file_data_url` inline rows intact as
-- `storage_provider = 'inline_legacy'` until explicitly migrated, cryptographically
-- SHA-256 verified, and optionally purged via scripts/migrate-health-vault-storage.mjs.
--
-- Rollback (manual execution only; NEVER run after purging file_data_url unless
-- objects have been restored):
--   drop table if exists public.health_vault_upload_intents cascade;
--   alter table public.health_vault_documents
--     drop column if exists storage_provider,
--     drop column if exists storage_bucket,
--     drop column if exists storage_object_path,
--     drop column if exists sha256_checksum,
--     drop column if exists migrated_at_utc,
--     drop column if exists verified_at_utc,
--     drop column if exists legacy_inline_cleared_at_utc;

-- 1. Additive storage & migration integrity columns on health_vault_documents
alter table public.health_vault_documents
  add column if not exists storage_provider text not null default 'inline_legacy'
    check (storage_provider in ('inline_legacy', 'supabase_storage', 'local_disk')),
  add column if not exists storage_bucket text not null default '',
  add column if not exists storage_object_path text not null default '',
  add column if not exists sha256_checksum text not null default '',
  add column if not exists migrated_at_utc timestamptz,
  add column if not exists verified_at_utc timestamptz,
  add column if not exists legacy_inline_cleared_at_utc timestamptz;

create index if not exists idx_health_vault_storage_path
  on public.health_vault_documents (storage_object_path)
  where storage_object_path <> '';

create index if not exists idx_health_vault_migration_queue
  on public.health_vault_documents (migrated_at_utc, verified_at_utc)
  where file_data_url <> '';

-- 2. Short-lived upload intent ledger (single-use authorized upload + orphan cleanup)
create table if not exists public.health_vault_upload_intents (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  storage_provider text not null check (storage_provider in ('supabase_storage', 'local_disk')),
  storage_bucket text not null,
  storage_object_path text not null unique,
  expected_mime_type text not null,
  expected_size_bytes integer not null check (expected_size_bytes > 0 and expected_size_bytes <= 10485760),
  sha256_checksum text not null default '',
  status text not null default 'pending' check (status in ('pending', 'uploaded', 'committed', 'expired', 'cleaned')),
  expires_at_utc timestamptz not null,
  created_at_utc timestamptz not null default now()
);

create index if not exists idx_health_vault_intents_status_exp
  on public.health_vault_upload_intents (status, expires_at_utc);

-- Strictly server-managed: enable RLS with zero authenticated write/read policies
alter table public.health_vault_upload_intents enable row level security;

-- 3. Provision private Supabase Storage bucket when running on Supabase (skipped cleanly on vanilla Postgres/PGlite)
do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'storage'
      and table_name = 'buckets'
  ) then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'health-vault',
      'health-vault',
      false,
      10485760,
      array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    )
    on conflict (id) do update set
      public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;
