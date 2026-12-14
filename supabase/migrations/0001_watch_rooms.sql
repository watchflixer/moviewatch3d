-- Watch Together rooms. See supabase/README.md.
create extension if not exists pgcrypto;

create table if not exists public.watch_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  movie_id text not null,
  movie_title text not null,
  movie_poster_url text not null default '',
  movie_backdrop_url text not null default '',
  stream_type text not null default 'youtube',
  youtube_id text not null default '',
  hls_url text,
  mp4_url text,
  embed_url text,
  is_live_channel boolean not null default false,
  host_id uuid not null,
  host_name text not null,
  is_private boolean not null default false,
  has_password boolean not null default false,
  max_seats integer not null default 64 check (max_seats between 8 and 80),
  playback_control text not null default 'everyone' check (playback_control in ('host','everyone')),
  is_playing boolean not null default false,
  position_seconds double precision not null default 0,
  playback_rate double precision not null default 1,
  playback_updated_at timestamptz not null default now(),
  lighting_preset text not null default 'off' check (lighting_preset in ('on','dim','cinema','off')),
  lighting_brightness double precision not null default 0,
  ended boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '12 hours')
);

create index if not exists watch_rooms_listing_idx
  on public.watch_rooms (is_private, ended, created_at desc);

create table if not exists public.room_participants (
  room_id uuid not null references public.watch_rooms(id) on delete cascade,
  user_id uuid not null,
  username text not null check (char_length(username) <= 32),
  avatar_key text not null default 'crimson'
    check (avatar_key in ('obsidian','crimson','amber','slate','emerald','cobalt')),
  seat_id text,
  is_host boolean not null default false,
  is_muted boolean not null default false,
  is_speaking boolean not null default false,
  has_video boolean not null default false,
  last_seen timestamptz not null default now(),
  primary key (room_id, user_id)
);

create index if not exists room_seat_unique_idx
  on public.room_participants (room_id, seat_id) where seat_id is not null;

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.watch_rooms(id) on delete cascade,
  user_id uuid not null,
  username text not null,
  avatar_key text not null default 'crimson',
  body text not null check (char_length(body) between 1 and 320),
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists room_messages_feed_idx
  on public.room_messages (room_id, created_at desc);

alter table public.watch_rooms enable row level security;
alter table public.room_participants enable row level security;
alter table public.room_messages enable row level security;

-- Public rooms are readable so Realtime can stream updates to viewers.
create policy "public rooms are readable"
  on public.watch_rooms for select to anon, authenticated using (is_private = false);

create policy "participants of public rooms are readable"
  on public.room_participants for select to anon, authenticated
  using (exists (select 1 from public.watch_rooms r where r.id = room_id and r.is_private = false));

create policy "chat of public rooms is readable"
  on public.room_messages for select to anon, authenticated
  using (exists (select 1 from public.watch_rooms r where r.id = room_id and r.is_private = false));
