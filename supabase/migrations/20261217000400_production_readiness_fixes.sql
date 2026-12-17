-- Shongi — Phase 8 Production Readiness Fixes (Additive & Non-Destructive)
--
-- 1. Widen notifications.category so every category emitted by the server
--    (src/lib/server/push.ts CreateNotificationInput) is accepted on hosted
--    Postgres. Before this migration, caregiver task notifications ('tasks')
--    and the safe self-test ('system_test') violated the check constraint,
--    causing /api/caregiver/tasks, /api/caregiver/appointments,
--    /api/caregiver/inventory-reconcile and /api/notifications/self-test to
--    fail with HTTP 500 on Supabase while passing on local SQLite.
--
-- Rollback: re-run the constraint block from
--   20261217000100_living_veranda_adda_schema.sql (narrower list). Do this only
--   after deleting rows whose category is outside that list.

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.notifications'::regclass
      and conname = 'notifications_category_check'
  ) then
    alter table public.notifications drop constraint notifications_category_check;
  end if;
  alter table public.notifications add constraint notifications_category_check
    check (category in (
      'sos', 'medicines', 'meals', 'games', 'check_ins', 'emergency', 'invites', 'nudges',
      'moments', 'memories', 'garden', 'fun', 'letters', 'ludo', 'adda',
      'appointments', 'refills', 'tasks', 'system_test'
    ));
end $$;

-- 2. Account deletion tombstone marker.
--    deleteCaregiverAccountSafely() now anonymizes the profile and sets
--    deleted_at instead of DELETE FROM profiles, because ~80 foreign keys
--    reference profiles(id) ON DELETE CASCADE (care_tasks, SOS audit events,
--    nudges, inventory transactions, vault uploads...). A hard delete erased
--    records that belong to the parent and siblings.
-- Rollback: alter table public.profiles drop column if exists deleted_at;
alter table public.profiles add column if not exists deleted_at timestamptz;

-- 3. Row Level Security hardening for the caregiver-experience tables.
--
--    The Supabase anon key is public, so any signed-in user can call PostgREST
--    directly with their own JWT. The Next.js server performs every write
--    through its own Postgres connection after app-level permission checks, and
--    the browser never queries these tables directly. Direct API access is
--    therefore reduced to least-privilege READS. Previously several policies
--    were FOR ALL without WITH CHECK, which allowed, for example, a caregiver to
--    set doctor_visit_shares.parent_authorized_at on their own share, a local
--    helper to edit vault documents, or any pool member to edit greetings.
--
-- Rollback: re-create the previous policies from migrations
--   20261217000200 and 20261217000300 (sections "RLS").

-- Helper: approved + active-membership grant check including financial and
-- local-helper awareness (private.has_guardian_grant has no 'financial').
create or replace function private.has_guardian_grant_ext(
  target_guardian_id uuid,
  category_name text,
  allow_local_helper boolean default false
)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1
    from public.guardian_sharing_grants g
    join public.pool_memberships gm
      on gm.pool_id = g.pool_id and gm.user_id = g.guardian_id and gm.status = 'active'
    join public.pool_memberships cm
      on cm.pool_id = g.pool_id and cm.user_id = g.caregiver_id and cm.status = 'active'
    where g.guardian_id = target_guardian_id
      and g.caregiver_id = (select auth.uid())
      and g.status = 'approved'
      and (allow_local_helper or g.role_template <> 'local_helper')
      and case category_name
        when 'any' then true
        when 'medicines' then g.share_medicines
        when 'meals' then g.share_meals
        when 'games' then g.share_games
        when 'check_ins' then g.share_check_ins
        when 'emergency' then g.share_emergency
        when 'financial' then g.share_financial
        else false
      end
  );
$$;
revoke all on function private.has_guardian_grant_ext(uuid, text, boolean) from public;
grant execute on function private.has_guardian_grant_ext(uuid, text, boolean) to authenticated;

-- Doctor appointments: parent, or medicines-sharing caregiver (not local helper). Read-only.
drop policy if exists "doctor_appointments_access" on public.doctor_appointments;
create policy "doctor_appointments_read" on public.doctor_appointments
  for select to authenticated
  using (
    guardian_id = (select auth.uid())
    or (select private.has_guardian_grant_ext(guardian_id, 'medicines'))
  );

-- Doctor-visit shares: parent and creator may read; only the server (after the
-- parent taps Allow) can set parent_authorized_at.
drop policy if exists "doctor_visit_shares_access" on public.doctor_visit_shares;
create policy "doctor_visit_shares_read" on public.doctor_visit_shares
  for select to authenticated
  using (guardian_id = (select auth.uid()) or created_by = (select auth.uid()));

-- Health vault: parent, or medicines-sharing caregiver for shared documents. Read-only.
drop policy if exists "health_vault_access" on public.health_vault_documents;
create policy "health_vault_read" on public.health_vault_documents
  for select to authenticated
  using (
    guardian_id = (select auth.uid())
    or (
      shared_with_caregivers = true
      and (select private.has_guardian_grant_ext(guardian_id, 'medicines'))
    )
  );

-- Celebrations: parent, creator, or an approved caregiver for that parent. Read-only.
drop policy if exists "family_celebrations_access" on public.family_celebrations;
create policy "family_celebrations_read" on public.family_celebrations
  for select to authenticated
  using (
    guardian_id = (select auth.uid())
    or created_by = (select auth.uid())
    or (select private.has_guardian_grant_ext(guardian_id, 'any'))
  );

-- Expenses + contributions: parent or financial-sharing caregiver. Read-only.
drop policy if exists "family_expenses_financial_grant" on public.family_expenses;
create policy "family_expenses_read" on public.family_expenses
  for select to authenticated
  using (
    guardian_id = (select auth.uid())
    or (select private.has_guardian_grant_ext(guardian_id, 'financial', true))
  );

drop policy if exists "expense_contrib_access" on public.family_expense_contributions;
create policy "expense_contrib_read" on public.family_expense_contributions
  for select to authenticated
  using (
    exists (
      select 1 from public.family_expenses e
      where e.id = family_expense_contributions.expense_id
        and (
          e.guardian_id = (select auth.uid())
          or (select private.has_guardian_grant_ext(e.guardian_id, 'financial', true))
        )
    )
  );

-- Care tasks: writes are server-only (atomic claim, local-helper rules, circle validation).
drop policy if exists care_tasks_write on public.care_tasks;

-- Task events are an audit log: readable when the task is visible, never editable.
drop policy if exists care_task_events_access on public.care_task_events;
create policy care_task_events_read on public.care_task_events
  for select to authenticated
  using (
    exists (select 1 from public.care_tasks t where t.id = care_task_events.task_id)
  );

-- Coverage: requester, assignee, or approved caregiver for that parent. Read-only.
drop policy if exists caregiver_coverage_access on public.caregiver_coverage_requests;
create policy caregiver_coverage_read on public.caregiver_coverage_requests
  for select to authenticated
  using (
    requester_id = (select auth.uid())
    or assignee_id = (select auth.uid())
    or (select private.has_guardian_grant_ext(guardian_id, 'any'))
  );

-- Coordination notes: explicit recipients only, and nobody reads notes written
-- before they were connected (matches the server rule for every role).
drop policy if exists family_coord_notes_select on public.family_coordination_notes;
create policy family_coord_notes_select on public.family_coordination_notes
  for select to authenticated
  using (
    author_id = (select auth.uid())
    or (
      recipient_ids_json ? ((select auth.uid())::text)
      and exists (
        select 1 from public.guardian_sharing_grants g
        join public.pool_memberships cm
          on cm.pool_id = g.pool_id and cm.user_id = g.caregiver_id and cm.status = 'active'
        where g.guardian_id = family_coordination_notes.guardian_id
          and g.caregiver_id = (select auth.uid())
          and g.status = 'approved'
          and family_coordination_notes.created_at_utc >= coalesce(cm.joined_at, g.connected_since_utc, g.created_at)
      )
    )
  );
drop policy if exists family_coord_notes_insert on public.family_coordination_notes;

-- SOS coordination events: server-only writes (atomic responder claim).
drop policy if exists sos_coord_events_insert on public.sos_coordination_events;

-- Own-only tables: read-only through the API (writes go through sanitizers on the server).
drop policy if exists "ai_cache_own" on public.caregiver_ai_cache;
create policy "ai_cache_own_read" on public.caregiver_ai_cache
  for select to authenticated
  using (caregiver_id = (select auth.uid()));

drop policy if exists "consented_analytics_own" on public.consented_analytics_events;
create policy "consented_analytics_own_read" on public.consented_analytics_events
  for select to authenticated
  using (user_id = (select auth.uid()));
