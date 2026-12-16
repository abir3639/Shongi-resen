-- Shongi — The Living Veranda (আড্ডা) Schema (Additive & Non-Destructive)
-- Reuses existing profiles, family_pools, pool_memberships, family_memories,
-- family_gardens, game_sessions, and notifications tables cleanly.

-- 1. Widen notifications.category check constraint additively for Living Veranda categories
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
      'sos', 'medicines', 'meals', 'games', 'check_ins', 'invites', 'nudges',
      'moments', 'memories', 'garden', 'fun', 'letters', 'ludo', 'adda'
    ));
end $$;

-- 2. User Adda & Living Veranda Preferences (private per user)
create table if not exists public.adda_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  view_mode text not null default 'veranda' check (view_mode in ('veranda', 'simple')),
  companion_id text not null default 'tuni' check (companion_id in ('tuni', 'mini', 'mithu', 'niribili')),
  preferred_address text not null default '',
  atmosphere_override text not null default 'auto'
    check (atmosphere_override in ('auto', 'morning', 'afternoon', 'evening', 'night', 'rainy')),
  ambient_sound_enabled boolean not null default false,
  animations_enabled boolean not null default true,
  memory_consent_enabled boolean not null default false,
  updated_at_utc timestamptz not null default now()
);

-- 3. Consent-Based Private Companion Long-Term Memories (strictly private — never exposed to caregivers)
create table if not exists public.companion_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null default 'topic'
    check (category in ('hometown', 'favorite', 'family', 'hobby', 'upcoming_event', 'story', 'topic')),
  summary_text text not null,
  follow_up_date date,
  confirmed_by_user boolean not null default true,
  expires_at_utc timestamptz,
  created_at_utc timestamptz not null default now(),
  updated_at_utc timestamptz not null default now()
);

create index if not exists companion_memories_user_idx
  on public.companion_memories (user_id, created_at_utc desc);

-- 4. Family Memory Albums + Additive Photo Metadata + Parent Voice Stories
create table if not exists public.family_memory_albums (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  cover_photo_url text,
  created_at_utc timestamptz not null default now()
);

create index if not exists family_memory_albums_pool_idx
  on public.family_memory_albums (pool_id, created_at_utc desc);

alter table public.family_memories
  add column if not exists album_id uuid references public.family_memory_albums(id) on delete set null,
  add column if not exists location_label text not null default '',
  add column if not exists people_labels_json jsonb not null default '[]'::jsonb;

create table if not exists public.memory_voice_stories (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.family_memories(id) on delete cascade,
  pool_id uuid references public.family_pools(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  audio_data_url text not null,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  transcript_note text not null default '',
  shared_with_family boolean not null default false,
  recipient_ids_json jsonb not null default '[]'::jsonb,
  created_at_utc timestamptz not null default now()
);

create index if not exists memory_voice_stories_memory_idx
  on public.memory_voice_stories (memory_id, created_at_utc desc);

-- 5. A Letter From Home (আজকের চিঠি) — Private Family Correspondence
create table if not exists public.family_letters (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default '',
  body_text text not null default '',
  paper_style text not null default 'ivory' check (paper_style in ('ivory', 'floral', 'vintage', 'sage')),
  audio_data_url text,
  photo_data_url text,
  video_data_url text,
  drawing_data_url text,
  status text not null default 'sent' check (status in ('draft', 'sent', 'delivered', 'read')),
  is_favorite boolean not null default false,
  is_archived boolean not null default false,
  read_at_utc timestamptz,
  created_at_utc timestamptz not null default now(),
  updated_at_utc timestamptz not null default now()
);

create index if not exists family_letters_recipient_idx
  on public.family_letters (recipient_id, is_archived, created_at_utc desc);
create index if not exists family_letters_sender_idx
  on public.family_letters (sender_id, created_at_utc desc);

create table if not exists public.family_letter_replies (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.family_letters(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body_text text not null default '',
  audio_data_url text,
  created_at_utc timestamptz not null default now()
);

create index if not exists family_letter_replies_letter_idx
  on public.family_letter_replies (letter_id, created_at_utc asc);

-- 6. Shared Bengali Family Garden — Persistent Flower Plots & Family Contributions
create table if not exists public.garden_plants (
  id uuid primary key default gen_random_uuid(),
  garden_key text not null references public.family_gardens(garden_key) on delete cascade,
  pool_id uuid references public.family_pools(id) on delete cascade,
  planted_by_id uuid not null references public.profiles(id) on delete cascade,
  variety text not null check (variety in (
    'golap', 'joba', 'shiuli', 'beli', 'ganda', 'rojonigondha', 'surjomukhi', 'oporajita'
  )),
  plot_x integer not null default 50 check (plot_x between 5 and 95),
  plot_y integer not null default 55 check (plot_y between 15 and 90),
  growth_stage integer not null default 1 check (growth_stage between 1 and 5),
  water_count integer not null default 0 check (water_count >= 0),
  last_watered_by_id uuid references public.profiles(id) on delete set null,
  last_watered_at_utc timestamptz,
  voice_note_url text,
  note_text text not null default '',
  created_at_utc timestamptz not null default now()
);

create index if not exists garden_plants_garden_idx
  on public.garden_plants (garden_key, created_at_utc asc);

create table if not exists public.garden_contributions (
  id uuid primary key default gen_random_uuid(),
  garden_key text not null references public.family_gardens(garden_key) on delete cascade,
  pool_id uuid references public.family_pools(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  action_kind text not null check (action_kind in ('plant', 'water', 'send_flower', 'send_butterfly', 'decorate')),
  plant_id uuid references public.garden_plants(id) on delete set null,
  variety text,
  message_text text not null default '',
  voice_note_url text,
  idempotency_key text,
  created_at_utc timestamptz not null default now()
);

create index if not exists garden_contributions_garden_idx
  on public.garden_contributions (garden_key, created_at_utc desc);
create unique index if not exists garden_contributions_idemp_idx
  on public.garden_contributions (actor_id, idempotency_key)
  where idempotency_key is not null;

-- 7. Courtyard Game Progress & Authoritative Family Ludo Rooms
create table if not exists public.courtyard_game_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_key text not null,
  sessions_played integer not null default 0 check (sessions_played >= 0),
  best_score integer not null default 0 check (best_score >= 0),
  difficulty text not null default 'relaxed',
  state_json jsonb not null default '{}'::jsonb,
  last_played_at_utc timestamptz not null default now(),
  unique (user_id, game_key)
);

create index if not exists courtyard_game_progress_user_idx
  on public.courtyard_game_progress (user_id);

create table if not exists public.ludo_rooms (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid references public.family_pools(id) on delete cascade,
  host_id uuid not null references public.profiles(id) on delete cascade,
  guest_id uuid references public.profiles(id) on delete set null,
  mode text not null default 'family' check (mode in ('family', 'local', 'computer')),
  status text not null default 'waiting' check (status in ('waiting', 'active', 'completed')),
  invite_code text not null,
  state_json jsonb not null,
  updated_at_utc timestamptz not null default now(),
  created_at_utc timestamptz not null default now()
);

create index if not exists ludo_rooms_participants_idx
  on public.ludo_rooms (host_id, guest_id, updated_at_utc desc);
create index if not exists ludo_rooms_pool_idx
  on public.ludo_rooms (pool_id, updated_at_utc desc);

create table if not exists public.ludo_moves (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ludo_rooms(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  turn_number integer not null,
  action_type text not null check (action_type in ('roll', 'move')),
  payload_json jsonb not null default '{}'::jsonb,
  idempotency_key text,
  created_at_utc timestamptz not null default now()
);

create unique index if not exists ludo_moves_idemp_idx
  on public.ludo_moves (room_id, idempotency_key)
  where idempotency_key is not null;

-- 8. Leisure Radio Favorites & Playback History
create table if not exists public.leisure_playback_state (
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_id text not null,
  is_favorite boolean not null default false,
  last_position_sec integer not null default 0 check (last_position_sec >= 0),
  play_count integer not null default 0 check (play_count >= 0),
  last_played_at_utc timestamptz,
  primary key (user_id, item_id)
);

-- ============================================================================
-- Strict Row Level Security Policies (Authenticated Scoped Only)
-- ============================================================================

alter table public.adda_preferences enable row level security;
alter table public.companion_memories enable row level security;
alter table public.family_memory_albums enable row level security;
alter table public.memory_voice_stories enable row level security;
alter table public.family_letters enable row level security;
alter table public.family_letter_replies enable row level security;
alter table public.garden_plants enable row level security;
alter table public.garden_contributions enable row level security;
alter table public.courtyard_game_progress enable row level security;
alter table public.ludo_rooms enable row level security;
alter table public.ludo_moves enable row level security;
alter table public.leisure_playback_state enable row level security;

-- Private per-user tables
create policy adda_preferences_owner on public.adda_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy companion_memories_strict_owner on public.companion_memories
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy courtyard_game_progress_owner on public.courtyard_game_progress
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy leisure_playback_owner on public.leisure_playback_state
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Family Albums: active pool members only
create policy family_memory_albums_pool on public.family_memory_albums
  for all to authenticated
  using (
    exists (
      select 1 from public.pool_memberships fm
      where fm.pool_id = family_memory_albums.pool_id
        and fm.user_id = (select auth.uid())
        and fm.status = 'active'
    )
  )
  with check (
    creator_id = (select auth.uid())
    and exists (
      select 1 from public.pool_memberships fm
      where fm.pool_id = family_memory_albums.pool_id
        and fm.user_id = (select auth.uid())
        and fm.status = 'active'
    )
  );

-- Parent Voice Stories: author ALWAYS sees own; family members ONLY when explicitly shared!
create policy memory_voice_stories_select on public.memory_voice_stories
  for select to authenticated
  using (
    author_id = (select auth.uid())
    or (
      shared_with_family = true
      and pool_id is not null
      and exists (
        select 1 from public.pool_memberships fm
        where fm.pool_id = memory_voice_stories.pool_id
          and fm.user_id = (select auth.uid())
          and fm.status = 'active'
      )
      and (
        jsonb_array_length(recipient_ids_json) = 0
        or recipient_ids_json ? (select auth.uid())::text
      )
    )
  );

create policy memory_voice_stories_write on public.memory_voice_stories
  for all to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

-- Family Letters: strictly sender or recipient within active pool (drafts visible ONLY to sender!)
create policy family_letters_select on public.family_letters
  for select to authenticated
  using (
    (
      sender_id = (select auth.uid())
      or (recipient_id = (select auth.uid()) and status <> 'draft')
    )
    and exists (
      select 1 from public.pool_memberships fm
      where fm.pool_id = family_letters.pool_id
        and fm.user_id = (select auth.uid())
        and fm.status = 'active'
    )
  );

create policy family_letters_insert on public.family_letters
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.pool_memberships fm
      where fm.pool_id = family_letters.pool_id
        and fm.user_id = (select auth.uid())
        and fm.status = 'active'
    )
  );

create policy family_letters_update on public.family_letters
  for update to authenticated
  using (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()))
  with check (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()));

create policy family_letter_replies_participant on public.family_letter_replies
  for all to authenticated
  using (
    exists (
      select 1 from public.family_letters l
      where l.id = family_letter_replies.letter_id
        and (l.sender_id = (select auth.uid()) or l.recipient_id = (select auth.uid()))
    )
  )
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.family_letters l
      where l.id = family_letter_replies.letter_id
        and (l.sender_id = (select auth.uid()) or l.recipient_id = (select auth.uid()))
    )
  );

-- Shared Garden Plants & Contributions: owner or active pool member
create policy garden_plants_access on public.garden_plants
  for all to authenticated
  using (
    planted_by_id = (select auth.uid())
    or (
      pool_id is not null
      and exists (
        select 1 from public.pool_memberships fm
        where fm.pool_id = garden_plants.pool_id
          and fm.user_id = (select auth.uid())
          and fm.status = 'active'
      )
    )
  )
  with check (
    planted_by_id = (select auth.uid())
    or (
      pool_id is not null
      and exists (
        select 1 from public.pool_memberships fm
        where fm.pool_id = garden_plants.pool_id
          and fm.user_id = (select auth.uid())
          and fm.status = 'active'
      )
    )
  );

create policy garden_contributions_access on public.garden_contributions
  for all to authenticated
  using (
    actor_id = (select auth.uid())
    or (
      pool_id is not null
      and exists (
        select 1 from public.pool_memberships fm
        where fm.pool_id = garden_contributions.pool_id
          and fm.user_id = (select auth.uid())
          and fm.status = 'active'
      )
    )
  )
  with check (actor_id = (select auth.uid()));

-- Authoritative Ludo Rooms & Moves: strictly host, guest, or invited pool members
create policy ludo_rooms_participant on public.ludo_rooms
  for all to authenticated
  using (
    host_id = (select auth.uid())
    or guest_id = (select auth.uid())
    or (
      mode = 'family'
      and pool_id is not null
      and exists (
        select 1 from public.pool_memberships fm
        where fm.pool_id = ludo_rooms.pool_id
          and fm.user_id = (select auth.uid())
          and fm.status = 'active'
      )
    )
  )
  with check (
    host_id = (select auth.uid())
    or guest_id = (select auth.uid())
  );

create policy ludo_moves_participant on public.ludo_moves
  for all to authenticated
  using (
    exists (
      select 1 from public.ludo_rooms r
      where r.id = ludo_moves.room_id
        and (r.host_id = (select auth.uid()) or r.guest_id = (select auth.uid()))
    )
  )
  with check (
    actor_id = (select auth.uid())
    and exists (
      select 1 from public.ludo_rooms r
      where r.id = ludo_moves.room_id
        and (r.host_id = (select auth.uid()) or r.guest_id = (select auth.uid()))
    )
  );

-- Enable Supabase Realtime for live family correspondence, shared garden & multiplayer Ludo
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.family_letters; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.family_letter_replies; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.memory_voice_stories; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.garden_plants; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.garden_contributions; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.ludo_rooms; exception when duplicate_object then null; end;
  end if;
end $$;
