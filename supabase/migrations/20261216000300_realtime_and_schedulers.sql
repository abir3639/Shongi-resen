-- Shongi 2 Realtime Publication & Scheduled Maintenance Reference
-- Note: supabase_realtime publication exists in hosted/local Supabase; guard for plain Postgres.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.dose_occurrences,
      public.meal_logs,
      public.game_sessions,
      public.check_ins,
      public.caregiver_nudges,
      public.sos_incidents,
      public.sos_location_samples,
      public.sos_heart_rate_samples,
      public.sos_acknowledgements,
      public.guardian_sharing_grants,
      public.notifications,
      public.pool_invitations,
      public.pool_memberships;
  end if;
end $$;

-- Atomic invitation redemption RPC (prevents replay, self-join, wrong-role, and race conditions)
create or replace function public.redeem_family_invitation(
  p_token_hash text,
  p_code_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
declare
  v_uid uuid := (select auth.uid());
  v_user_role text;
  v_inv public.pool_invitations%rowtype;
  v_existing_member boolean;
  v_other_member record;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select role into v_user_role from public.profiles where id = v_uid;
  if v_user_role is null then
    raise exception 'Profile not found';
  end if;

  select * into v_inv
  from public.pool_invitations
  where (p_token_hash is not null and token_hash = p_token_hash)
     or (p_code_hash is not null and code_hash = p_code_hash)
  for update;

  if not found then
    raise exception 'Invitation not found';
  end if;

  if v_inv.inviter_id = v_uid then
    raise exception 'Cannot redeem your own invitation';
  end if;

  if v_inv.status = 'revoked' then
    raise exception 'Invitation has been revoked';
  end if;

  if v_inv.status in ('accepted', 'declined') then
    raise exception 'Invitation has already been used';
  end if;

  if v_inv.expires_at <= now() then
    update public.pool_invitations set status = 'expired' where id = v_inv.id;
    raise exception 'Invitation has expired';
  end if;

  if v_inv.intended_role <> v_user_role then
    raise exception 'Role mismatch: invitation is for %', v_inv.intended_role;
  end if;

  select exists(
    select 1 from public.pool_memberships
    where pool_id = v_inv.pool_id and user_id = v_uid and status = 'active'
  ) into v_existing_member;

  if v_existing_member then
    raise exception 'Already an active member of this Family Pool';
  end if;

  -- Unbound links require inviter confirmation before membership activates
  if not v_inv.is_bound then
    update public.pool_invitations
    set status = 'awaiting_inviter_approval',
        claimed_by = v_uid,
        claimed_at = now()
    where id = v_inv.id;

    return jsonb_build_object(
      'status', 'awaiting_inviter_approval',
      'invitation_id', v_inv.id,
      'pool_id', v_inv.pool_id
    );
  end if;

  insert into public.pool_memberships (pool_id, user_id, member_role, status)
  values (v_inv.pool_id, v_uid, v_user_role, 'active')
  on conflict (pool_id, user_id) do update
    set status = 'active', member_role = excluded.member_role, left_at = null, joined_at = now();

  update public.pool_invitations
  set status = 'accepted', accepted_by = v_uid, accepted_at = now()
  where id = v_inv.id;

  -- Create pending consent rows ONLY (never silently grant health access!)
  for v_other_member in
    select user_id, member_role from public.pool_memberships
    where pool_id = v_inv.pool_id and status = 'active' and user_id <> v_uid
  loop
    if v_user_role = 'caregiver' and v_other_member.member_role = 'guardian' then
      insert into public.guardian_sharing_grants (pool_id, guardian_id, caregiver_id, status)
      values (v_inv.pool_id, v_other_member.user_id, v_uid, 'pending_approval')
      on conflict (pool_id, guardian_id, caregiver_id) do nothing;
    elsif v_user_role = 'guardian' and v_other_member.member_role = 'caregiver' then
      insert into public.guardian_sharing_grants (pool_id, guardian_id, caregiver_id, status)
      values (v_inv.pool_id, v_uid, v_other_member.user_id, 'pending_approval')
      on conflict (pool_id, guardian_id, caregiver_id) do nothing;
    end if;
  end loop;

  return jsonb_build_object(
    'status', 'accepted',
    'invitation_id', v_inv.id,
    'pool_id', v_inv.pool_id
  );
end;
$$;

revoke execute on function public.redeem_family_invitation(text, text) from public, anon;
grant execute on function public.redeem_family_invitation(text, text) to authenticated;

-- Scheduled maintenance helper (invoked by Vercel Cron / pg_cron / Next API cron)
create or replace function public.purge_expired_sos_locations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.sos_location_samples where expires_at_utc <= now();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke execute on function public.purge_expired_sos_locations() from public, anon, authenticated;
