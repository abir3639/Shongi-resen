-- Shongi 2 • Today Emotional Experience Schema (Additive & Non-Destructive)
-- Supports Family Moments, Private-by-Default Mood Check-Ins, Living Family Garden,
-- Family Memories, Daily Fun Progress, and Today Preferences.

-- 1. Widen notifications.category check constraint additively to include Today categories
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
      'moments', 'memories', 'garden', 'fun'
    ));
end $$;

-- 2. Family Moments (love, hug, good morning/night, voice, photo, note)
create table if not exists public.family_moments (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.family_pools(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  moment_type text not null check (
    moment_type in ('love', 'hug', 'good_morning', 'good_night', 'voice', 'photo', 'note')
  ),
  message_text text not null default '',
  audio_data_url text,
  photo_data_url text,
  reply_to_moment_id uuid references public.family_moments(id) on delete set null,
  read_at_utc timestamptz,
  idempotency_key text,
  created_at_utc timestamptz not null default now()
);

create index if not exists family_moments_pool_idx
  on public.family_moments (pool_id, created_at_utc desc);
create index if not exists family_moments_recipient_idx
  on public.family_moments (recipient_id, read_at_utc, created_at_utc desc);
create unique index if not exists family_moments_idempotency_idx
  on public.family_moments (sender_id, idempotency_key)
  where idempotency_key is not null;

create table if not exists public.moment_reactions (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid not null references public.family_moments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reaction_key text not null check (reaction_key in ('heart', 'hug', 'smile', 'pray')),
  created_at_utc timestamptz not null default now(),
  unique (moment_id, user_id)
);

create index if not exists moment_reactions_moment_idx
  on public.moment_reactions (moment_id);

-- 3. Private-by-Default Daily Mood Check-Ins (never auto-shared)
create table if not exists public.mood_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  local_date date not null,
  mood_level text not null check (mood_level in ('great', 'good', 'okay', 'sad', 'unwell')),
  note text not null default '',
  audio_data_url text,
  is_shared boolean not null default false,
  shared_with_user_ids jsonb not null default '[]'::jsonb,
  created_at_utc timestamptz not null default now()
);

create index if not exists mood_entries_user_date_idx
  on public.mood_entries (user_id, local_date desc, created_at_utc desc);

-- 4. Living Family Garden & Non-Medical Growth Ledger
create table if not exists public.family_gardens (
  garden_key text primary key,
  pool_id uuid references public.family_pools(id) on delete cascade,
  owner_id uuid references public.profiles(id) on delete cascade,
  stage integer not null default 1 check (stage between 1 and 5),
  leaves_count integer not null default 0 check (leaves_count >= 0),
  flowers_count integer not null default 0 check (flowers_count >= 0),
  butterflies_count integer not null default 0 check (butterflies_count >= 0),
  plants_count integer not null default 0 check (plants_count >= 0),
  hearts_count integer not null default 0 check (hearts_count >= 0),
  decorations_json jsonb not null default '[]'::jsonb,
  updated_at_utc timestamptz not null default now()
);

create index if not exists family_gardens_pool_idx on public.family_gardens (pool_id);

create table if not exists public.garden_events (
  id uuid primary key default gen_random_uuid(),
  garden_key text not null references public.family_gardens(garden_key) on delete cascade,
  pool_id uuid references public.family_pools(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  event_kind text not null check (
    event_kind in ('daily_checkin', 'family_call', 'photo_shared', 'daily_puzzle', 'love_sent', 'milestone')
  ),
  reward_type text not null check (
    reward_type in ('leaf', 'flower', 'butterfly', 'plant', 'heart', 'decoration')
  ),
  label_en text not null,
  label_bn text not null,
  dedupe_key text not null unique,
  created_at_utc timestamptz not null default now()
);

create index if not exists garden_events_key_idx
  on public.garden_events (garden_key, created_at_utc desc);

-- 5. Today's Family Memories (Private & Audience-Controlled Photos)
create table if not exists public.family_memories (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid references public.family_pools(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id) on delete cascade,
  caption text not null default '',
  voice_caption_url text,
  image_data_url text not null,
  captured_date date not null,
  audience_scope text not null default 'family' check (audience_scope in ('family', 'selected', 'private')),
  audience_user_ids jsonb not null default '[]'::jsonb,
  is_favorite boolean not null default false,
  created_at_utc timestamptz not null default now()
);

create index if not exists family_memories_pool_idx
  on public.family_memories (pool_id, created_at_utc desc);
create index if not exists family_memories_uploader_idx
  on public.family_memories (uploader_id, created_at_utc desc);

create table if not exists public.memory_reactions (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.family_memories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reaction_key text not null default 'heart',
  created_at_utc timestamptz not null default now(),
  unique (memory_id, user_id)
);

create table if not exists public.memory_comments (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.family_memories(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at_utc timestamptz not null default now()
);

create index if not exists memory_comments_memory_idx
  on public.memory_comments (memory_id, created_at_utc asc);

-- 6. Daily Fun Progress & User Today Preferences
create table if not exists public.daily_fun_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  local_date date not null,
  activity_id text not null,
  activity_kind text not null,
  completed boolean not null default true,
  created_at_utc timestamptz not null default now(),
  unique (user_id, local_date, activity_id)
);

create index if not exists daily_fun_user_date_idx
  on public.daily_fun_progress (user_id, local_date);

create table if not exists public.user_today_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  preferred_city text not null default '',
  city_lat double precision,
  city_lng double precision,
  companion_voice_lang text not null default 'bn-BD' check (companion_voice_lang in ('bn-BD', 'en-US')),
  notify_moments boolean not null default true,
  notify_memories boolean not null default true,
  notify_garden boolean not null default true,
  notify_fun boolean not null default false,
  updated_at_utc timestamptz not null default now()
);

-- ============================================================================
-- Row Level Security Policies (Strictly Scoped to Authenticated Users & Pools)
-- ============================================================================

alter table public.family_moments enable row level security;
alter table public.moment_reactions enable row level security;
alter table public.mood_entries enable row level security;
alter table public.family_gardens enable row level security;
alter table public.garden_events enable row level security;
alter table public.family_memories enable row level security;
alter table public.memory_reactions enable row level security;
alter table public.memory_comments enable row level security;
alter table public.daily_fun_progress enable row level security;
alter table public.user_today_preferences enable row level security;

-- Family Moments: only active pool members who are sender or recipient
create policy family_moments_select_participant on public.family_moments
  for select to authenticated
  using (
    (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()))
    and (select private.is_active_pool_member(pool_id))
  );

create policy family_moments_insert_member on public.family_moments
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and (select private.is_active_pool_member(pool_id))
  );

create policy family_moments_update_recipient on public.family_moments
  for update to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

-- Moment Reactions
create policy moment_reactions_select_participant on public.moment_reactions
  for select to authenticated
  using (
    exists (
      select 1 from public.family_moments m
      where m.id = moment_reactions.moment_id
        and (m.sender_id = (select auth.uid()) or m.recipient_id = (select auth.uid()))
        and (select private.is_active_pool_member(m.pool_id))
    )
  );

create policy moment_reactions_write_self on public.moment_reactions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Mood Entries: STRICTLY PRIVATE by default; readable by others ONLY when is_shared = true and explicitly listed
create policy mood_entries_owner_all on public.mood_entries
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy mood_entries_explicit_shared_select on public.mood_entries
  for select to authenticated
  using (
    is_shared = true
    and shared_with_user_ids ? ((select auth.uid())::text)
    and (select private.shares_active_pool_with(user_id))
  );

-- Family Gardens & Events
create policy family_gardens_member_select on public.family_gardens
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or (pool_id is not null and (select private.is_active_pool_member(pool_id)))
  );

create policy family_gardens_member_write on public.family_gardens
  for all to authenticated
  using (
    owner_id = (select auth.uid())
    or (pool_id is not null and (select private.is_active_pool_member(pool_id)))
  )
  with check (
    owner_id = (select auth.uid())
    or (pool_id is not null and (select private.is_active_pool_member(pool_id)))
  );

create policy garden_events_member_select on public.garden_events
  for select to authenticated
  using (
    actor_id = (select auth.uid())
    or (pool_id is not null and (select private.is_active_pool_member(pool_id)))
  );

create policy garden_events_member_insert on public.garden_events
  for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and (pool_id is null or (select private.is_active_pool_member(pool_id)))
  );

-- Family Memories: respect audience_scope ('private' | 'selected' | 'family')
create policy family_memories_select_audience on public.family_memories
  for select to authenticated
  using (
    uploader_id = (select auth.uid())
    or (
      pool_id is not null
      and (select private.is_active_pool_member(pool_id))
      and (
        audience_scope = 'family'
        or (audience_scope = 'selected' and audience_user_ids ? ((select auth.uid())::text))
      )
    )
  );

create policy family_memories_write_uploader on public.family_memories
  for all to authenticated
  using (uploader_id = (select auth.uid()))
  with check (
    uploader_id = (select auth.uid())
    and (pool_id is null or (select private.is_active_pool_member(pool_id)))
  );

create policy memory_reactions_select_visible on public.memory_reactions
  for select to authenticated
  using (
    exists (
      select 1 from public.family_memories m
      where m.id = memory_reactions.memory_id
        and (
          m.uploader_id = (select auth.uid())
          or (
            m.pool_id is not null
            and (select private.is_active_pool_member(m.pool_id))
            and (
              m.audience_scope = 'family'
              or (m.audience_scope = 'selected' and m.audience_user_ids ? ((select auth.uid())::text))
            )
          )
        )
    )
  );

create policy memory_reactions_write_self on public.memory_reactions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy memory_comments_select_visible on public.memory_comments
  for select to authenticated
  using (
    exists (
      select 1 from public.family_memories m
      where m.id = memory_comments.memory_id
        and (
          m.uploader_id = (select auth.uid())
          or (
            m.pool_id is not null
            and (select private.is_active_pool_member(m.pool_id))
            and (
              m.audience_scope = 'family'
              or (m.audience_scope = 'selected' and m.audience_user_ids ? ((select auth.uid())::text))
            )
          )
        )
    )
  );

create policy memory_comments_insert_self on public.memory_comments
  for insert to authenticated
  with check (author_id = (select auth.uid()));

-- Daily Fun Progress & Preferences (strictly self-owned)
create policy daily_fun_progress_self on public.daily_fun_progress
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy user_today_preferences_self on public.user_today_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Register new live tables in Supabase Realtime publication if present
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.family_moments,
      public.moment_reactions,
      public.family_gardens,
      public.garden_events,
      public.family_memories,
      public.memory_reactions,
      public.memory_comments;
  end if;
end $$;
