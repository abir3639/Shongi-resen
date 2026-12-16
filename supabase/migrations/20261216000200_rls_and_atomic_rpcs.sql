-- Shongi 2 Row Level Security Policies & Atomic RPCs
-- Follows Supabase Postgres security checklist:
-- - RLS enabled on all public tables
-- - Uses (select auth.uid()) and TO authenticated
-- - Never uses user_metadata for authorization
-- - Private schema helper functions with explicit auth.uid() checks

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Helper: Check if current user is an active member of a pool
create or replace function private.is_active_pool_member(target_pool_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1
    from public.pool_memberships pm
    where pm.pool_id = target_pool_id
      and pm.user_id = (select auth.uid())
      and pm.status = 'active'
  );
$$;

revoke execute on function private.is_active_pool_member(uuid) from public, anon;
grant execute on function private.is_active_pool_member(uuid) to authenticated;

-- Helper: Check if current user is an approved caregiver with category consent for guardian
create or replace function private.has_guardian_grant(target_guardian_id uuid, category_name text)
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
      on gm.pool_id = g.pool_id
     and gm.user_id = g.guardian_id
     and gm.status = 'active'
    join public.pool_memberships cm
      on cm.pool_id = g.pool_id
     and cm.user_id = g.caregiver_id
     and cm.status = 'active'
    where g.guardian_id = target_guardian_id
      and g.caregiver_id = (select auth.uid())
      and g.status = 'approved'
      and case category_name
        when 'medicines' then g.share_medicines
        when 'meals' then g.share_meals
        when 'games' then g.share_games
        when 'check_ins' then g.share_check_ins
        when 'emergency' then g.share_emergency
        else false
      end
  );
$$;

revoke execute on function private.has_guardian_grant(uuid, text) from public, anon;
grant execute on function private.has_guardian_grant(uuid, text) to authenticated;

-- Helper: Check if user is a Guardian in profiles
create or replace function private.is_guardian()
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'guardian'
  );
$$;

revoke execute on function private.is_guardian() from public, anon;
grant execute on function private.is_guardian() to authenticated;

create or replace function private.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select p.role from public.profiles p where p.id = (select auth.uid());
$$;

revoke execute on function private.current_user_role() from public, anon;
grant execute on function private.current_user_role() to authenticated;

create or replace function private.is_pool_creator(target_pool_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1 from public.family_pools fp
    where fp.id = target_pool_id and fp.created_by = (select auth.uid())
  );
$$;

revoke execute on function private.is_pool_creator(uuid) from public, anon;
grant execute on function private.is_pool_creator(uuid) to authenticated;

create or replace function private.shares_active_pool_with(other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1
    from public.pool_memberships me
    join public.pool_memberships them on them.pool_id = me.pool_id
    where me.user_id = (select auth.uid())
      and me.status = 'active'
      and them.user_id = other_user_id
      and them.status = 'active'
  );
$$;

revoke execute on function private.shares_active_pool_with(uuid) from public, anon;
grant execute on function private.shares_active_pool_with(uuid) to authenticated;

-- Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.family_pools enable row level security;
alter table public.pool_memberships enable row level security;
alter table public.pool_invitations enable row level security;
alter table public.guardian_sharing_grants enable row level security;
alter table public.medication_schedules enable row level security;
alter table public.dose_occurrences enable row level security;
alter table public.dose_corrections enable row level security;
alter table public.meal_logs enable row level security;
alter table public.game_sessions enable row level security;
alter table public.check_ins enable row level security;
alter table public.caregiver_nudges enable row level security;
alter table public.sos_incidents enable row level security;
alter table public.sos_location_samples enable row level security;
alter table public.sos_heart_rate_samples enable row level security;
alter table public.sos_acknowledgements enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.emergency_contacts enable row level security;
alter table public.medical_safety_profiles enable row level security;
alter table public.sugar_readings enable row level security;
alter table public.scheduled_calls enable row level security;
alter table public.bazar_items enable row level security;
alter table public.rate_limits enable row level security;

-- Profiles policies
create policy profiles_select_self_or_pool on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select private.shares_active_pool_with(id))
  );

create policy profiles_insert_self on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Family Pools & Memberships
create policy family_pools_select_member on public.family_pools
  for select to authenticated
  using (created_by = (select auth.uid()) or (select private.is_active_pool_member(id)));

create policy family_pools_insert_creator on public.family_pools
  for insert to authenticated
  with check (created_by = (select auth.uid()));

create policy pool_memberships_select_member on public.pool_memberships
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_active_pool_member(pool_id)));

create policy pool_memberships_insert_pool_creator on public.pool_memberships
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select private.is_pool_creator(pool_id))
    and member_role = (select private.current_user_role())
  );

create policy pool_memberships_update_self on public.pool_memberships
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Pool Invitations (inviter & pool members manage; preview/redeem happens via atomic server RPC)
create policy pool_invitations_select_member on public.pool_invitations
  for select to authenticated
  using (
    inviter_id = (select auth.uid())
    or claimed_by = (select auth.uid())
    or (select private.is_active_pool_member(pool_id))
  );

create policy pool_invitations_insert_member on public.pool_invitations
  for insert to authenticated
  with check (inviter_id = (select auth.uid()) and (select private.is_active_pool_member(pool_id)));

create policy pool_invitations_update_inviter on public.pool_invitations
  for update to authenticated
  using (inviter_id = (select auth.uid()))
  with check (inviter_id = (select auth.uid()));

-- Guardian Sharing Grants (only Guardian approves, modifies, or revokes)
create policy grants_select_participants on public.guardian_sharing_grants
  for select to authenticated
  using (
    guardian_id = (select auth.uid())
    or caregiver_id = (select auth.uid())
  );

create policy grants_insert_guardian on public.guardian_sharing_grants
  for insert to authenticated
  with check (guardian_id = (select auth.uid()) and (select private.is_guardian()));

create policy grants_update_guardian on public.guardian_sharing_grants
  for update to authenticated
  using (guardian_id = (select auth.uid()))
  with check (guardian_id = (select auth.uid()));

-- Medication Schedules & Dose Occurrences (Caregivers have SELECT ONLY when share_medicines = true)
create policy med_schedules_guardian_all on public.medication_schedules
  for all to authenticated
  using (guardian_id = (select auth.uid()) and (select private.is_guardian()))
  with check (guardian_id = (select auth.uid()) and (select private.is_guardian()));

create policy med_schedules_caregiver_select on public.medication_schedules
  for select to authenticated
  using ((select private.has_guardian_grant(guardian_id, 'medicines')));

create policy dose_occurrences_guardian_all on public.dose_occurrences
  for all to authenticated
  using (guardian_id = (select auth.uid()) and (select private.is_guardian()))
  with check (guardian_id = (select auth.uid()) and (select private.is_guardian()));

create policy dose_occurrences_caregiver_select on public.dose_occurrences
  for select to authenticated
  using ((select private.has_guardian_grant(guardian_id, 'medicines')));

create policy dose_corrections_guardian_all on public.dose_corrections
  for all to authenticated
  using (guardian_id = (select auth.uid()) and (select private.is_guardian()))
  with check (guardian_id = (select auth.uid()) and (select private.is_guardian()));

create policy dose_corrections_caregiver_select on public.dose_corrections
  for select to authenticated
  using ((select private.has_guardian_grant(guardian_id, 'medicines')));

-- Meal Logs
create policy meal_logs_guardian_all on public.meal_logs
  for all to authenticated
  using (guardian_id = (select auth.uid()) and (select private.is_guardian()))
  with check (guardian_id = (select auth.uid()) and (select private.is_guardian()));

create policy meal_logs_caregiver_select on public.meal_logs
  for select to authenticated
  using ((select private.has_guardian_grant(guardian_id, 'meals')));

-- Game Sessions
create policy game_sessions_guardian_all on public.game_sessions
  for all to authenticated
  using (guardian_id = (select auth.uid()) and (select private.is_guardian()))
  with check (guardian_id = (select auth.uid()) and (select private.is_guardian()));

create policy game_sessions_caregiver_select on public.game_sessions
  for select to authenticated
  using ((select private.has_guardian_grant(guardian_id, 'games')));

-- Check-Ins
create policy check_ins_guardian_all on public.check_ins
  for all to authenticated
  using (guardian_id = (select auth.uid()) and (select private.is_guardian()))
  with check (guardian_id = (select auth.uid()) and (select private.is_guardian()));

create policy check_ins_caregiver_select on public.check_ins
  for select to authenticated
  using ((select private.has_guardian_grant(guardian_id, 'check_ins')));

-- Caregiver Nudges
create policy nudges_select_approved on public.caregiver_nudges
  for select to authenticated
  using (
    guardian_id = (select auth.uid())
    or exists (
      select 1 from public.guardian_sharing_grants g
      where g.guardian_id = caregiver_nudges.guardian_id
        and g.caregiver_id = (select auth.uid())
        and g.status = 'approved'
    )
  );

create policy nudges_insert_approved_caregiver on public.caregiver_nudges
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.guardian_sharing_grants g
      where g.pool_id = caregiver_nudges.pool_id
        and g.guardian_id = caregiver_nudges.guardian_id
        and g.caregiver_id = (select auth.uid())
        and g.status = 'approved'
    )
  );

create policy nudges_update_guardian_respond on public.caregiver_nudges
  for update to authenticated
  using (guardian_id = (select auth.uid()))
  with check (guardian_id = (select auth.uid()));

-- SOS Incidents, Location Samples, Heart Rate & Acknowledgements
create policy sos_incidents_guardian_all on public.sos_incidents
  for all to authenticated
  using (guardian_id = (select auth.uid()) and (select private.is_guardian()))
  with check (guardian_id = (select auth.uid()) and (select private.is_guardian()));

create policy sos_incidents_caregiver_select on public.sos_incidents
  for select to authenticated
  using (not is_test and (select private.has_guardian_grant(guardian_id, 'emergency')));

create policy sos_incidents_caregiver_resolve on public.sos_incidents
  for update to authenticated
  using (not is_test and (select private.has_guardian_grant(guardian_id, 'emergency')))
  with check (not is_test and (select private.has_guardian_grant(guardian_id, 'emergency')) and status = 'resolved');

create policy sos_location_guardian_all on public.sos_location_samples
  for all to authenticated
  using (guardian_id = (select auth.uid()) and (select private.is_guardian()))
  with check (guardian_id = (select auth.uid()) and (select private.is_guardian()));

create policy sos_location_caregiver_select on public.sos_location_samples
  for select to authenticated
  using ((select private.has_guardian_grant(guardian_id, 'emergency')) and expires_at_utc > now());

create policy sos_hr_guardian_all on public.sos_heart_rate_samples
  for all to authenticated
  using (guardian_id = (select auth.uid()) and (select private.is_guardian()))
  with check (guardian_id = (select auth.uid()) and (select private.is_guardian()));

create policy sos_hr_caregiver_select on public.sos_heart_rate_samples
  for select to authenticated
  using ((select private.has_guardian_grant(guardian_id, 'emergency')));

create policy sos_ack_select_participants on public.sos_acknowledgements
  for select to authenticated
  using (
    caregiver_id = (select auth.uid())
    or exists (
      select 1 from public.sos_incidents s
      where s.id = sos_acknowledgements.incident_id
        and (s.guardian_id = (select auth.uid()) or (select private.has_guardian_grant(s.guardian_id, 'emergency')))
    )
  );

create policy sos_ack_insert_caregiver on public.sos_acknowledgements
  for insert to authenticated
  with check (
    caregiver_id = (select auth.uid())
    and exists (
      select 1 from public.sos_incidents s
      where s.id = sos_acknowledgements.incident_id
        and s.status = 'active'
        and (select private.has_guardian_grant(s.guardian_id, 'emergency'))
    )
  );

-- Notifications, Preferences & Push Subscriptions
create policy notifications_select_recipient on public.notifications
  for select to authenticated
  using (recipient_id = (select auth.uid()));

create policy notifications_update_recipient on public.notifications
  for update to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

create policy notification_prefs_self on public.notification_preferences
  for all to authenticated
  using (caregiver_id = (select auth.uid()))
  with check (caregiver_id = (select auth.uid()));

create policy push_subscriptions_self on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Supporting Guardian Tables
create policy emergency_contacts_guardian_all on public.emergency_contacts
  for all to authenticated
  using (guardian_id = (select auth.uid()))
  with check (guardian_id = (select auth.uid()));

create policy emergency_contacts_caregiver_select on public.emergency_contacts
  for select to authenticated
  using ((select private.has_guardian_grant(guardian_id, 'emergency')));

create policy med_safety_guardian_all on public.medical_safety_profiles
  for all to authenticated
  using (guardian_id = (select auth.uid()))
  with check (guardian_id = (select auth.uid()));

create policy med_safety_caregiver_select on public.medical_safety_profiles
  for select to authenticated
  using ((select private.has_guardian_grant(guardian_id, 'emergency')));

create policy sugar_guardian_all on public.sugar_readings
  for all to authenticated
  using (guardian_id = (select auth.uid()))
  with check (guardian_id = (select auth.uid()));

create policy calls_guardian_all on public.scheduled_calls
  for all to authenticated
  using (guardian_id = (select auth.uid()))
  with check (guardian_id = (select auth.uid()));

create policy bazar_guardian_all on public.bazar_items
  for all to authenticated
  using (guardian_id = (select auth.uid()))
  with check (guardian_id = (select auth.uid()));
