-- =============================================================================
-- Shongi 2 — Caregiver Experience Phases 4–7 Additive Schema Migration
-- Strictly additive: zero destructive changes to existing tables or rows.
--
-- Covers:
--   Phase 4: doctor_appointments, doctor_visit_shares, health_vault_documents
--   Phase 5: family_celebrations, family_expenses, family_expense_contributions
--   Phase 6: caregiver_ai_cache
--   Phase 7: consented_analytics_events, family_entitlements
-- =============================================================================

-- 1. Phase 4 — Synchronized Doctor Appointments
create table if not exists public.doctor_appointments (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  clinician_name text not null default '',
  specialty text not null default '',
  clinic_name text not null default '',
  clinic_phone text not null default '',
  clinic_address text not null default '',
  scheduled_at_utc timestamptz not null,
  timezone text not null default 'Asia/Dhaka',
  notes text not null default '',
  questions_json jsonb not null default '[]'::jsonb,
  assigned_to_id uuid references public.profiles(id) on delete set null,
  linked_task_id uuid references public.care_tasks(id) on delete set null,
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at_utc timestamptz not null default now(),
  updated_at_utc timestamptz not null default now()
);

create index if not exists idx_doctor_appointments_guardian
  on public.doctor_appointments (guardian_id, scheduled_at_utc asc);

-- 2. Phase 4 — Expiring, Revocable, Parent-Authorized Doctor Visit Shares
create table if not exists public.doctor_visit_shares (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  recipient_label text not null default '',
  included_sections_json jsonb not null default '[]'::jsonb,
  date_from date not null,
  date_to date not null,
  snapshot_json jsonb not null default '{}'::jsonb,
  parent_authorized_by uuid references public.profiles(id) on delete set null,
  parent_authorized_at timestamptz,
  expires_at_utc timestamptz not null,
  revoked_at_utc timestamptz,
  created_at_utc timestamptz not null default now()
);

create index if not exists idx_doctor_visit_shares_guardian
  on public.doctor_visit_shares (guardian_id, created_at_utc desc);

-- 3. Phase 4 — Private Health Vault
create table if not exists public.health_vault_documents (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  category text not null check (category in (
    'prescription', 'test_report', 'hospital_document', 'vaccination',
    'certificate', 'insurance', 'doctor_contact', 'emergency_info'
  )),
  document_date date,
  provider_name text not null default '',
  notes text not null default '',
  tags_json jsonb not null default '[]'::jsonb,
  mime_type text not null default 'application/octet-stream',
  file_data_url text not null default '',
  file_size_bytes integer not null default 0,
  ocr_draft_json jsonb,
  ocr_source_label text not null default '',
  shared_with_caregivers boolean not null default true,
  created_at_utc timestamptz not null default now(),
  updated_at_utc timestamptz not null default now()
);

create index if not exists idx_health_vault_guardian_cat
  on public.health_vault_documents (guardian_id, category, created_at_utc desc);

-- 4. Phase 5 — Family Celebrations & Scheduled Greetings (Eid, Birthdays, Visits)
create table if not exists public.family_celebrations (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'scheduled_greeting' check (kind in (
    'birthday', 'visit', 'eid', 'anniversary', 'scheduled_greeting', 'milestone'
  )),
  title text not null,
  local_date date not null,
  timezone text not null default 'Asia/Dhaka',
  message_text text not null default '',
  audio_data_url text not null default '',
  status text not null default 'scheduled' check (status in ('scheduled', 'sent', 'cancelled')),
  sent_at_utc timestamptz,
  cancelled_at_utc timestamptz,
  created_at_utc timestamptz not null default now(),
  updated_at_utc timestamptz not null default now()
);

create index if not exists idx_family_celebrations_guardian
  on public.family_celebrations (guardian_id, local_date asc);

-- 5. Phase 5 — Private Family Expense Ledger (BDT minor units, multi-currency, no money movement)
create table if not exists public.family_expenses (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  category text not null default 'medicine' check (category in (
    'medicine', 'appointments', 'diagnostics', 'hospital',
    'groceries', 'care', 'travel', 'custom'
  )),
  custom_category text not null default '',
  expense_date date not null,
  currency text not null default 'BDT',
  amount_minor bigint not null check (amount_minor >= 0),
  exchange_rate_to_bdt double precision,
  exchange_rate_date date,
  payer_id uuid references public.profiles(id) on delete set null,
  payer_name text not null default '',
  receipt_data_url text not null default '',
  linked_purchase_ref text,
  notes text not null default '',
  created_at_utc timestamptz not null default now(),
  updated_at_utc timestamptz not null default now()
);

create index if not exists idx_family_expenses_guardian_date
  on public.family_expenses (guardian_id, expense_date desc);
create unique index if not exists idx_family_expenses_linked_purchase
  on public.family_expenses (guardian_id, linked_purchase_ref)
  where linked_purchase_ref is not null and linked_purchase_ref <> '';

create table if not exists public.family_expense_contributions (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.family_expenses(id) on delete cascade,
  contributor_id uuid references public.profiles(id) on delete set null,
  contributor_name text not null,
  share_minor bigint not null check (share_minor >= 0),
  reimbursement_status text not null default 'pending' check (reimbursement_status in ('pending', 'reimbursed', 'waived')),
  reimbursed_at_utc timestamptz,
  created_at_utc timestamptz not null default now()
);

create index if not exists idx_expense_contrib_expense
  on public.family_expense_contributions (expense_id);

-- 6. Phase 6 — Permission-Versioned AI Insights Cache
create table if not exists public.caregiver_ai_cache (
  id uuid primary key default gen_random_uuid(),
  caregiver_id uuid not null references public.profiles(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  grant_version_stamp text not null,
  query_hash text not null,
  response_json jsonb not null default '{}'::jsonb,
  created_at_utc timestamptz not null default now(),
  expires_at_utc timestamptz not null
);

create unique index if not exists idx_ai_cache_key
  on public.caregiver_ai_cache (caregiver_id, guardian_id, grant_version_stamp, query_hash);

-- 7. Phase 7 — Privacy-Safe Consented Analytics & Disabled-By-Default Plan Preview
create table if not exists public.consented_analytics_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  event_name text not null,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at_utc timestamptz not null default now()
);

create index if not exists idx_consented_analytics_user
  on public.consented_analytics_events (user_id, created_at_utc desc);

create table if not exists public.family_entitlements (
  pool_id uuid primary key references public.family_pools(id) on delete cascade,
  plan_code text not null default 'free' check (plan_code in ('free', 'family_plus', 'family_premium')),
  is_preview_only boolean not null default true,
  updated_at_utc timestamptz not null default now()
);

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================

alter table public.doctor_appointments enable row level security;
alter table public.doctor_visit_shares enable row level security;
alter table public.health_vault_documents enable row level security;
alter table public.family_celebrations enable row level security;
alter table public.family_expenses enable row level security;
alter table public.family_expense_contributions enable row level security;
alter table public.caregiver_ai_cache enable row level security;
alter table public.consented_analytics_events enable row level security;
alter table public.family_entitlements enable row level security;

drop policy if exists "doctor_appointments_access" on public.doctor_appointments;
create policy "doctor_appointments_access" on public.doctor_appointments
  for all to authenticated
  using (
    guardian_id = auth.uid()
    or exists (
      select 1 from public.guardian_sharing_grants g
      where g.guardian_id = doctor_appointments.guardian_id
        and g.caregiver_id = auth.uid()
        and g.status = 'approved'
        and g.share_medicines = true
    )
  );

drop policy if exists "doctor_visit_shares_access" on public.doctor_visit_shares;
create policy "doctor_visit_shares_access" on public.doctor_visit_shares
  for all to authenticated
  using (guardian_id = auth.uid() or created_by = auth.uid());

drop policy if exists "health_vault_access" on public.health_vault_documents;
create policy "health_vault_access" on public.health_vault_documents
  for all to authenticated
  using (
    guardian_id = auth.uid()
    or (
      shared_with_caregivers = true
      and exists (
        select 1 from public.guardian_sharing_grants g
        where g.guardian_id = health_vault_documents.guardian_id
          and g.caregiver_id = auth.uid()
          and g.status = 'approved'
          and g.share_medicines = true
      )
    )
  );

drop policy if exists "family_celebrations_access" on public.family_celebrations;
create policy "family_celebrations_access" on public.family_celebrations
  for all to authenticated
  using (
    guardian_id = auth.uid()
    or exists (
      select 1 from public.pool_memberships pm
      where pm.pool_id = family_celebrations.pool_id
        and pm.user_id = auth.uid()
        and pm.status = 'active'
    )
  );

drop policy if exists "family_expenses_financial_grant" on public.family_expenses;
create policy "family_expenses_financial_grant" on public.family_expenses
  for all to authenticated
  using (
    guardian_id = auth.uid()
    or exists (
      select 1 from public.guardian_sharing_grants g
      where g.guardian_id = family_expenses.guardian_id
        and g.caregiver_id = auth.uid()
        and g.status = 'approved'
        and g.share_financial = true
    )
  );

drop policy if exists "expense_contrib_access" on public.family_expense_contributions;
create policy "expense_contrib_access" on public.family_expense_contributions
  for all to authenticated
  using (
    exists (
      select 1 from public.family_expenses e
      where e.id = family_expense_contributions.expense_id
        and (
          e.guardian_id = auth.uid()
          or exists (
            select 1 from public.guardian_sharing_grants g
            where g.guardian_id = e.guardian_id
              and g.caregiver_id = auth.uid()
              and g.status = 'approved'
              and g.share_financial = true
          )
        )
    )
  );

drop policy if exists "ai_cache_own" on public.caregiver_ai_cache;
create policy "ai_cache_own" on public.caregiver_ai_cache
  for all to authenticated
  using (caregiver_id = auth.uid());

drop policy if exists "consented_analytics_own" on public.consented_analytics_events;
create policy "consented_analytics_own" on public.consented_analytics_events
  for all to authenticated
  using (user_id = auth.uid());

drop policy if exists "family_entitlements_pool_read" on public.family_entitlements;
create policy "family_entitlements_pool_read" on public.family_entitlements
  for select to authenticated
  using (
    exists (
      select 1 from public.pool_memberships pm
      where pm.pool_id = family_entitlements.pool_id
        and pm.user_id = auth.uid()
        and pm.status = 'active'
    )
  );

-- =============================================================================
-- Explicit Rollback Guidance (manual execution only):
--   drop table if exists public.family_entitlements cascade;
--   drop table if exists public.consented_analytics_events cascade;
--   drop table if exists public.caregiver_ai_cache cascade;
--   drop table if exists public.family_expense_contributions cascade;
--   drop table if exists public.family_expenses cascade;
--   drop table if exists public.family_celebrations cascade;
--   drop table if exists public.health_vault_documents cascade;
--   drop table if exists public.doctor_visit_shares cascade;
--   drop table if exists public.doctor_appointments cascade;
-- =============================================================================
