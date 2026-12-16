-- Shongi 2 Family Care Core Schema (PostgreSQL / Supabase)
-- Stores timestamps in UTC (timestamptz) and calculates daily windows in Guardian timezone.

create extension if not exists pgcrypto;

-- 1. User Profiles (role is server-managed, never read from user_metadata)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('guardian', 'caregiver')),
  relationship_label text not null default '',
  display_name text not null,
  full_name text not null,
  email text not null,
  verified_email_at timestamptz,
  phone text not null default '',
  verified_phone_at timestamptz,
  language text not null default 'en' check (language in ('en', 'bn')),
  timezone text not null default 'Asia/Dhaka',
  onboarding_completed boolean not null default false,
  avatar_color text not null default '#FCECE0',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_email_idx on public.profiles (lower(email));

-- 2. Family Pools & Memberships (membership is separate from health-record consent)
create table if not exists public.family_pools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists family_pools_created_by_idx on public.family_pools (created_by);

create table if not exists public.pool_memberships (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_role text not null check (member_role in ('guardian', 'caregiver')),
  status text not null default 'active' check (status in ('active', 'left', 'removed')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  unique (pool_id, user_id)
);

create index if not exists pool_memberships_user_idx on public.pool_memberships (user_id, status);
create index if not exists pool_memberships_pool_idx on public.pool_memberships (pool_id, status);

-- 3. Bidirectional Expiring Single-Use Invitations (hashes only)
create table if not exists public.pool_invitations (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  intended_role text not null check (intended_role in ('guardian', 'caregiver')),
  relationship_hint text not null default '',
  invitee_name_hint text not null default '',
  is_bound boolean not null default false,
  token_hash text not null unique,
  code_hash text not null unique,
  status text not null default 'pending' check (
    status in ('pending', 'awaiting_inviter_approval', 'accepted', 'declined', 'revoked', 'expired')
  ),
  claimed_by uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz,
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists pool_invitations_pool_idx on public.pool_invitations (pool_id, status);
create index if not exists pool_invitations_inviter_idx on public.pool_invitations (inviter_id);
create index if not exists pool_invitations_claimed_by_idx on public.pool_invitations (claimed_by);
create index if not exists pool_invitations_pending_idx on public.pool_invitations (expires_at)
  where status in ('pending', 'awaiting_inviter_approval');

-- 4. Per-Guardian Explicit Caregiver Approval & Category Sharing Grants
create table if not exists public.guardian_sharing_grants (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  caregiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending_approval' check (status in ('pending_approval', 'approved', 'revoked')),
  share_medicines boolean not null default true,
  share_meals boolean not null default true,
  share_games boolean not null default true,
  share_check_ins boolean not null default true,
  share_emergency boolean not null default true,
  approved_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pool_id, guardian_id, caregiver_id)
);

create index if not exists guardian_sharing_grants_guardian_idx
  on public.guardian_sharing_grants (guardian_id, status);
create index if not exists guardian_sharing_grants_caregiver_idx
  on public.guardian_sharing_grants (caregiver_id, status);
create index if not exists guardian_sharing_grants_pool_idx
  on public.guardian_sharing_grants (pool_id);

-- 5. Medication Schedules & Per-Occurrence Dose Records
create table if not exists public.medication_schedules (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  label text not null,
  generic_name text not null default '',
  dosage text not null default '1 tablet',
  instructions text not null default '',
  reminder_time text not null, -- HH:mm in Guardian's timezone
  strip_image text not null default '/images/med-strip-bp.jpg',
  child_voice_script_bn text not null default '',
  recorded_audio_url text,
  active boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists medication_schedules_guardian_idx
  on public.medication_schedules (guardian_id, active);

create table if not exists public.dose_occurrences (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid references public.medication_schedules(id) on delete set null,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  local_date date not null,
  scheduled_time text not null,
  scheduled_for_utc timestamptz not null,
  label_snapshot text not null,
  generic_name_snapshot text not null default '',
  dosage_snapshot text not null,
  instructions_snapshot text not null default '',
  strip_image_snapshot text,
  status text not null default 'scheduled' check (status in ('scheduled', 'taken', 'skipped')),
  snoozed_until_utc timestamptz,
  confirmed_at_utc timestamptz,
  confirmed_source text check (confirmed_source in ('guardian_tap', 'guardian_voice', 'guardian_correction')),
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (schedule_id, local_date)
);

create index if not exists dose_occurrences_guardian_date_idx
  on public.dose_occurrences (guardian_id, local_date, scheduled_for_utc);
create unique index if not exists dose_occurrences_idempotency_idx
  on public.dose_occurrences (guardian_id, idempotency_key)
  where idempotency_key is not null;

create table if not exists public.dose_corrections (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references public.dose_occurrences(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  previous_status text not null,
  new_status text not null,
  reason text not null default '',
  corrected_at_utc timestamptz not null default now()
);

create index if not exists dose_corrections_occ_idx on public.dose_corrections (occurrence_id);
create index if not exists dose_corrections_guardian_idx on public.dose_corrections (guardian_id, corrected_at_utc desc);

-- 6. Meals (honest adequacy tracking, distinct unlogged state)
create table if not exists public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  local_date date not null,
  meal_slot text not null check (meal_slot in ('breakfast', 'lunch', 'dinner', 'snack')),
  adequacy text not null check (adequacy in ('full', 'light', 'skipped', 'unsure')),
  food_note text not null default '',
  photo_url text,
  logged_at_utc timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists meal_logs_guardian_date_idx
  on public.meal_logs (guardian_id, local_date, logged_at_utc desc);

-- 7. Instrumented Brain Game Sessions
create table if not exists public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  game_kind text not null,
  game_title text not null,
  local_date date not null,
  status text not null check (status in ('playing', 'paused', 'completed', 'abandoned')),
  active_seconds integer not null default 0 check (active_seconds >= 0),
  started_at_utc timestamptz not null default now(),
  last_activity_at_utc timestamptz not null default now(),
  ended_at_utc timestamptz
);

create index if not exists game_sessions_guardian_date_idx
  on public.game_sessions (guardian_id, local_date, last_activity_at_utc desc);

-- 8. Check-Ins & Caregiver Gentle Nudges
create table if not exists public.check_ins (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  local_date date not null,
  kind text not null check (kind in ('im_okay', 'mood', 'symptom')),
  mood text,
  symptom_code text,
  note text not null default '',
  is_urgent boolean not null default false,
  created_at_utc timestamptz not null default now()
);

create index if not exists check_ins_guardian_date_idx
  on public.check_ins (guardian_id, local_date, created_at_utc desc);

create table if not exists public.caregiver_nudges (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  preset_key text not null,
  message_en text not null,
  message_bn text not null,
  response_key text,
  response_note text,
  responded_at_utc timestamptz,
  created_at_utc timestamptz not null default now()
);

create index if not exists caregiver_nudges_guardian_idx
  on public.caregiver_nudges (guardian_id, created_at_utc desc);
create index if not exists caregiver_nudges_pool_idx
  on public.caregiver_nudges (pool_id);
create index if not exists caregiver_nudges_sender_idx
  on public.caregiver_nudges (sender_id, created_at_utc desc);

-- 9. Unified SOS Incidents, Location Samples, Heart Rate & Acknowledgements
create table if not exists public.sos_incidents (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('active', 'cancelled', 'resolved')),
  is_test boolean not null default false,
  triggered_at_utc timestamptz not null default now(),
  cancelled_at_utc timestamptz,
  resolved_at_utc timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  idempotency_key text unique,
  saved_home_address_snapshot text not null default '',
  blood_group_snapshot text not null default '',
  allergies_snapshot jsonb not null default '[]'::jsonb,
  active_meds_snapshot jsonb not null default '[]'::jsonb,
  notified_recipient_count integer not null default 0
);

create index if not exists sos_incidents_guardian_idx
  on public.sos_incidents (guardian_id, triggered_at_utc desc);
create index if not exists sos_incidents_active_idx
  on public.sos_incidents (guardian_id) where status = 'active';

create table if not exists public.sos_location_samples (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.sos_incidents(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  source text not null check (source in ('live_gps', 'last_known')),
  lat double precision not null,
  lng double precision not null,
  accuracy_meters double precision,
  captured_at_utc timestamptz not null default now(),
  expires_at_utc timestamptz not null
);

create index if not exists sos_location_samples_incident_idx
  on public.sos_location_samples (incident_id, captured_at_utc desc);
create index if not exists sos_location_samples_guardian_idx
  on public.sos_location_samples (guardian_id);

create table if not exists public.sos_heart_rate_samples (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid references public.sos_incidents(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  bpm integer not null check (bpm between 25 and 250),
  source text not null check (source in ('bluetooth_hr', 'manual')),
  device_name text not null default '',
  measured_at_utc timestamptz not null default now()
);

create index if not exists sos_heart_rate_samples_incident_idx
  on public.sos_heart_rate_samples (incident_id, measured_at_utc desc);
create index if not exists sos_heart_rate_samples_guardian_idx
  on public.sos_heart_rate_samples (guardian_id, measured_at_utc desc);

create table if not exists public.sos_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.sos_incidents(id) on delete cascade,
  caregiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'responding' check (status in ('responding', 'arrived', 'called')),
  note text not null default '',
  created_at_utc timestamptz not null default now(),
  unique (incident_id, caregiver_id)
);

create index if not exists sos_acknowledgements_incident_idx
  on public.sos_acknowledgements (incident_id);
create index if not exists sos_acknowledgements_caregiver_idx
  on public.sos_acknowledgements (caregiver_id);

-- 10. Notifications, Preferences & Web Push Subscriptions
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  guardian_id uuid references public.profiles(id) on delete cascade,
  category text not null check (category in ('sos', 'medicines', 'meals', 'games', 'check_ins', 'invites', 'nudges')),
  priority text not null default 'routine' check (priority in ('urgent', 'routine')),
  title_en text not null,
  title_bn text not null,
  body_en text not null,
  body_bn text not null,
  deep_link text not null default '/',
  dedupe_key text,
  group_key text,
  read_at_utc timestamptz,
  expires_at_utc timestamptz,
  delivery_status text not null default 'pending' check (delivery_status in ('pending', 'delivered', 'failed', 'muted')),
  retry_count integer not null default 0,
  created_at_utc timestamptz not null default now()
);

create index if not exists notifications_recipient_idx
  on public.notifications (recipient_id, created_at_utc desc);
create index if not exists notifications_unread_idx
  on public.notifications (recipient_id) where read_at_utc is null;
create unique index if not exists notifications_dedupe_idx
  on public.notifications (recipient_id, dedupe_key) where dedupe_key is not null;

create table if not exists public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  caregiver_id uuid not null references public.profiles(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  routine_mode text not null default 'immediate' check (routine_mode in ('immediate', 'digest', 'muted')),
  quiet_hours_enabled boolean not null default false,
  quiet_start_hhmm text not null default '22:00',
  quiet_end_hhmm text not null default '07:00',
  updated_at_utc timestamptz not null default now(),
  unique (caregiver_id, guardian_id)
);

create index if not exists notification_preferences_caregiver_idx
  on public.notification_preferences (caregiver_id);
create index if not exists notification_preferences_guardian_idx
  on public.notification_preferences (guardian_id);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at_utc timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- 11. Guardian Supporting Tables (Emergency Contacts, Medical Safety, Sugar, Bazar, Calls)
create table if not exists public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  relationship text not null default '',
  phone text not null,
  is_primary boolean not null default false,
  created_at_utc timestamptz not null default now()
);

create index if not exists emergency_contacts_guardian_idx on public.emergency_contacts (guardian_id);

create table if not exists public.medical_safety_profiles (
  guardian_id uuid primary key references public.profiles(id) on delete cascade,
  blood_group text not null default '',
  allergies jsonb not null default '[]'::jsonb,
  conditions jsonb not null default '[]'::jsonb,
  home_address text not null default '',
  updated_at_utc timestamptz not null default now()
);

create table if not exists public.sugar_readings (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  mmol numeric(4,1) not null check (mmol between 1.0 and 35.0),
  timing text not null check (timing in ('Fasting', 'After Meal', 'Bedtime')),
  recorded_at_utc timestamptz not null default now()
);

create index if not exists sugar_readings_guardian_idx
  on public.sugar_readings (guardian_id, recorded_at_utc desc);

create table if not exists public.scheduled_calls (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  contact_name text not null,
  relationship text not null default '',
  call_type text not null check (call_type in ('video', 'phone', 'appointment')),
  location_or_note text not null default '',
  scheduled_at_utc timestamptz not null,
  created_at_utc timestamptz not null default now()
);

create index if not exists scheduled_calls_guardian_idx
  on public.scheduled_calls (guardian_id, scheduled_at_utc);

create table if not exists public.bazar_items (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  quantity_label text not null,
  category text not null default 'groceries',
  guard_warning_json jsonb,
  created_at_utc timestamptz not null default now()
);

create index if not exists bazar_items_guardian_idx on public.bazar_items (guardian_id);

create table if not exists public.rate_limits (
  rate_key text primary key,
  hits integer not null default 0,
  window_start_utc timestamptz not null default now()
);
