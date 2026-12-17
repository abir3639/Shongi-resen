-- ============================================================================
-- Shongi Caregiver Experience (Phases 1-3) Additive Schema Migration
-- Strictly non-destructive: adds columns with safe defaults and new tables
-- with Postgres RLS & indexes. Preserves all existing Guardian & Caregiver data.
--
-- ROLLBACK GUIDANCE (manual rollback if ever needed):
--   DROP TABLE IF EXISTS public.caregiver_feedback CASCADE;
--   DROP TABLE IF EXISTS public.family_coordination_notes CASCADE;
--   DROP TABLE IF EXISTS public.caregiver_coverage_requests CASCADE;
--   DROP TABLE IF EXISTS public.care_task_events CASCADE;
--   DROP TABLE IF EXISTS public.care_tasks CASCADE;
--   DROP TABLE IF EXISTS public.sos_coordination_events CASCADE;
--   DROP TABLE IF EXISTS public.caregiver_availability CASCADE;
--   ALTER TABLE public.sos_incidents DROP COLUMN IF EXISTS active_responder_id;
--   ALTER TABLE public.notification_preferences
--     DROP COLUMN IF EXISTS preset,
--     DROP COLUMN IF EXISTS event_matrix_json,
--     DROP COLUMN IF EXISTS emergency_bypass_quiet,
--     DROP COLUMN IF EXISTS digest_time_hhmm,
--     DROP COLUMN IF EXISTS travel_timezone;
--   ALTER TABLE public.guardian_sharing_grants
--     DROP COLUMN IF EXISTS role_template,
--     DROP COLUMN IF EXISTS relationship_to_parent,
--     DROP COLUMN IF EXISTS parent_facing_nickname,
--     DROP COLUMN IF EXISTS share_financial,
--     DROP COLUMN IF EXISTS connected_since_utc;
--   ALTER TABLE public.profiles
--     DROP COLUMN IF EXISTS avatar_url,
--     DROP COLUMN IF EXISTS city,
--     DROP COLUMN IF EXISTS country,
--     DROP COLUMN IF EXISTS low_data_mode,
--     DROP COLUMN IF EXISTS auto_download_media,
--     DROP COLUMN IF EXISTS bengali_calendar_opt_in,
--     DROP COLUMN IF EXISTS ramadan_routine_opt_in,
--     DROP COLUMN IF EXISTS analytics_consent,
--     DROP COLUMN IF EXISTS ai_processing_consent;
-- ============================================================================

-- 1. Enrich profiles for Caregiver Profile, Localization & Usability Preferences
alter table public.profiles
  add column if not exists avatar_url text not null default '',
  add column if not exists city text not null default '',
  add column if not exists country text not null default '',
  add column if not exists low_data_mode boolean not null default false,
  add column if not exists auto_download_media boolean not null default true,
  add column if not exists bengali_calendar_opt_in boolean not null default false,
  add column if not exists ramadan_routine_opt_in boolean not null default false,
  add column if not exists analytics_consent boolean not null default false,
  add column if not exists ai_processing_consent boolean not null default true;

-- 2. Enrich guardian_sharing_grants for per-parent nicknames, role templates, financial isolation & connected_since
alter table public.guardian_sharing_grants
  add column if not exists role_template text not null default 'co_caregiver'
    check (role_template in (
      'primary_caregiver', 'co_caregiver', 'emergency_contact',
      'local_helper', 'limited_family', 'professional_caregiver'
    )),
  add column if not exists relationship_to_parent text not null default '',
  add column if not exists parent_facing_nickname text not null default '',
  add column if not exists share_financial boolean not null default false,
  add column if not exists connected_since_utc timestamptz;

-- Backfill connected_since_utc from existing approved grants safely
update public.guardian_sharing_grants
set connected_since_utc = coalesce(approved_at, updated_at, created_at)
where status = 'approved' and connected_since_utc is null;

-- 3. Caregiver Availability, Recurring Hours, Temporary Absence & Backup Contact
create table if not exists public.caregiver_availability (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  work_start_hhmm text not null default '09:00',
  work_end_hhmm text not null default '17:30',
  sleep_start_hhmm text not null default '23:00',
  sleep_end_hhmm text not null default '07:00',
  weekend_days_json jsonb not null default '[0,6]'::jsonb,
  call_window_start_hhmm text not null default '18:00',
  call_window_end_hhmm text not null default '21:30',
  share_call_hours boolean not null default false,
  temporary_absence_enabled boolean not null default false,
  absence_start_utc timestamptz,
  absence_end_utc timestamptz,
  absence_note text not null default '',
  backup_contact_user_id uuid references public.profiles(id) on delete set null,
  backup_contact_name text not null default '',
  backup_contact_phone text not null default '',
  updated_at_utc timestamptz not null default now()
);

-- 4. Per-Parent Notification Matrix & Presets
alter table public.notification_preferences
  add column if not exists preset text not null default 'balanced'
    check (preset in ('essential', 'balanced', 'detailed', 'custom')),
  add column if not exists event_matrix_json jsonb not null default '{}'::jsonb,
  add column if not exists emergency_bypass_quiet boolean not null default true,
  add column if not exists digest_time_hhmm text not null default '20:00',
  add column if not exists travel_timezone text;

-- 5. SOS Atomic Responder Claim & Coordination Event Log
alter table public.sos_incidents
  add column if not exists active_responder_id uuid references public.profiles(id) on delete set null;

create table if not exists public.sos_coordination_events (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.sos_incidents(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (event_type in (
    'created', 'acknowledged', 'responder_accepted', 'contact_attempt',
    'confirmed_contact', 'local_help_requested', 'handover_requested',
    'handover_accepted', 'resolved', 'cancelled'
  )),
  note text not null default '',
  target_user_id uuid references public.profiles(id) on delete set null,
  idempotency_key text,
  created_at_utc timestamptz not null default now()
);

create index if not exists idx_sos_coord_incident
  on public.sos_coordination_events (incident_id, created_at_utc asc);
create unique index if not exists idx_sos_coord_idemp
  on public.sos_coordination_events (incident_id, actor_id, idempotency_key)
  where idempotency_key is not null;

-- 6. Phase 3 — Shared Care Tasks, Task History, Planned Coverage & Family Coordination Notes
create table if not exists public.care_tasks (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  instructions text not null default '',
  category text not null default 'general' check (category in (
    'appointment', 'medicine_refill', 'grocery', 'call', 'visit', 'home_help', 'general'
  )),
  owner_id uuid references public.profiles(id) on delete set null,
  backup_id uuid references public.profiles(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  due_at_utc timestamptz,
  due_local_date date,
  timezone text not null default 'Asia/Dhaka',
  recurrence_rule text not null default 'none' check (recurrence_rule in ('none', 'daily', 'weekly', 'monthly')),
  status text not null default 'open' check (status in (
    'open', 'assigned', 'accepted', 'declined', 'completed', 'cancelled'
  )),
  linked_appointment_id uuid,
  version integer not null default 1,
  created_at_utc timestamptz not null default now(),
  updated_at_utc timestamptz not null default now()
);

create index if not exists idx_care_tasks_guardian_status
  on public.care_tasks (guardian_id, status, due_at_utc asc);
create index if not exists idx_care_tasks_pool
  on public.care_tasks (pool_id, updated_at_utc desc);

create table if not exists public.care_task_events (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.care_tasks(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  note text not null default '',
  created_at_utc timestamptz not null default now()
);

create index if not exists idx_care_task_events_task
  on public.care_task_events (task_id, created_at_utc asc);

create table if not exists public.caregiver_coverage_requests (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  requester_id uuid not null references public.profiles(id) on delete cascade,
  assignee_id uuid references public.profiles(id) on delete set null,
  start_at_utc timestamptz not null,
  end_at_utc timestamptz not null,
  note text not null default '',
  status text not null default 'pending' check (status in (
    'pending', 'accepted', 'declined', 'expired', 'cancelled'
  )),
  responded_at_utc timestamptz,
  created_at_utc timestamptz not null default now()
);

create index if not exists idx_coverage_guardian
  on public.caregiver_coverage_requests (guardian_id, status, end_at_utc desc);

create table if not exists public.family_coordination_notes (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  recipient_ids_json jsonb not null default '[]'::jsonb,
  body_text text not null,
  created_at_utc timestamptz not null default now()
);

create index if not exists idx_coord_notes_guardian
  on public.family_coordination_notes (guardian_id, created_at_utc desc);

-- 7. Caregiver Feedback (Help & Feedback)
create table if not exists public.caregiver_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null default 'general',
  message text not null,
  created_at_utc timestamptz not null default now()
);

-- ============================================================================
-- Strict Row Level Security Policies (Authenticated Scoped Only)
-- ============================================================================

alter table public.caregiver_availability enable row level security;
alter table public.sos_coordination_events enable row level security;
alter table public.care_tasks enable row level security;
alter table public.care_task_events enable row level security;
alter table public.caregiver_coverage_requests enable row level security;
alter table public.family_coordination_notes enable row level security;
alter table public.caregiver_feedback enable row level security;

-- Availability: owner full access; active pool co-members may read ONLY when share_call_hours = true or temporary_absence_enabled = true
create policy caregiver_availability_owner on public.caregiver_availability
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy caregiver_availability_family_read on public.caregiver_availability
  for select to authenticated
  using (
    (share_call_hours = true or temporary_absence_enabled = true)
    and (select private.shares_active_pool_with(user_id))
  );

-- SOS Coordination Events: authorized emergency grant holders or incident guardian
create policy sos_coord_events_select on public.sos_coordination_events
  for select to authenticated
  using (
    exists (
      select 1 from public.sos_incidents si
      where si.id = sos_coordination_events.incident_id
        and (
          si.guardian_id = (select auth.uid())
          or (select private.has_guardian_grant(si.guardian_id, 'emergency'))
        )
    )
  );

create policy sos_coord_events_insert on public.sos_coordination_events
  for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and exists (
      select 1 from public.sos_incidents si
      where si.id = sos_coordination_events.incident_id
        and (
          si.guardian_id = (select auth.uid())
          or (select private.has_guardian_grant(si.guardian_id, 'emergency'))
        )
    )
  );

-- Care Tasks: active caregivers with approved grant for that guardian (local_helper restricted to assigned/backup/created tasks!)
create policy care_tasks_select on public.care_tasks
  for select to authenticated
  using (
    guardian_id = (select auth.uid())
    or exists (
      select 1 from public.guardian_sharing_grants g
      join public.pool_memberships pm
        on pm.pool_id = g.pool_id and pm.user_id = (select auth.uid()) and pm.status = 'active'
      where g.guardian_id = care_tasks.guardian_id
        and g.caregiver_id = (select auth.uid())
        and g.status = 'approved'
        and (
          g.role_template <> 'local_helper'
          or care_tasks.owner_id = (select auth.uid())
          or care_tasks.backup_id = (select auth.uid())
          or care_tasks.created_by = (select auth.uid())
        )
    )
  );

create policy care_tasks_write on public.care_tasks
  for all to authenticated
  using (
    exists (
      select 1 from public.guardian_sharing_grants g
      join public.pool_memberships pm
        on pm.pool_id = g.pool_id and pm.user_id = (select auth.uid()) and pm.status = 'active'
      where g.guardian_id = care_tasks.guardian_id
        and g.caregiver_id = (select auth.uid())
        and g.status = 'approved'
    )
  )
  with check (
    exists (
      select 1 from public.guardian_sharing_grants g
      join public.pool_memberships pm
        on pm.pool_id = g.pool_id and pm.user_id = (select auth.uid()) and pm.status = 'active'
      where g.guardian_id = care_tasks.guardian_id
        and g.caregiver_id = (select auth.uid())
        and g.status = 'approved'
    )
  );

create policy care_task_events_access on public.care_task_events
  for all to authenticated
  using (
    exists (
      select 1 from public.care_tasks t
      where t.id = care_task_events.task_id
    )
  )
  with check (actor_id = (select auth.uid()));

-- Planned Coverage Requests: active pool caregivers linked to that guardian
create policy caregiver_coverage_access on public.caregiver_coverage_requests
  for all to authenticated
  using (
    requester_id = (select auth.uid())
    or assignee_id = (select auth.uid())
    or exists (
      select 1 from public.guardian_sharing_grants g
      where g.guardian_id = caregiver_coverage_requests.guardian_id
        and g.caregiver_id = (select auth.uid())
        and g.status = 'approved'
    )
  )
  with check (
    requester_id = (select auth.uid())
    or assignee_id = (select auth.uid())
  );

-- Family-Only Coordination Notes: strictly caregivers in pool with approved grant (NEVER exposed to parent unless explicitly included; new helpers cannot read old notes prior to approval!)
create policy family_coord_notes_select on public.family_coordination_notes
  for select to authenticated
  using (
    author_id = (select auth.uid())
    or (
      exists (
        select 1 from public.guardian_sharing_grants g
        where g.guardian_id = family_coordination_notes.guardian_id
          and g.caregiver_id = (select auth.uid())
          and g.status = 'approved'
          and (g.role_template <> 'local_helper' or family_coordination_notes.created_at_utc >= coalesce(g.connected_since_utc, g.created_at))
      )
      and (
        jsonb_array_length(recipient_ids_json) = 0
        or recipient_ids_json ? ((select auth.uid())::text)
      )
    )
  );

create policy family_coord_notes_insert on public.family_coordination_notes
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.guardian_sharing_grants g
      where g.guardian_id = family_coordination_notes.guardian_id
        and g.caregiver_id = (select auth.uid())
        and g.status = 'approved'
    )
  );

-- Caregiver Feedback: strict owner
create policy caregiver_feedback_owner on public.caregiver_feedback
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Add new collaborative tables to Supabase Realtime publication when present
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.sos_coordination_events; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.care_tasks; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.caregiver_coverage_requests; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.family_coordination_notes; exception when duplicate_object then null; end;
  end if;
end $$;
