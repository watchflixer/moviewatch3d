-- Guest RPC surface. Every write is a SECURITY DEFINER function so the browser
-- (which only holds the publishable key) never needs table write grants.
-- See supabase/README.md.

create or replace function public.generate_room_code()
returns text
language plpgsql security definer set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  attempt integer := 0;
begin
  loop
    candidate := '';
    for i in 1..6 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.watch_rooms w where w.code = candidate);
    attempt := attempt + 1;
    if attempt > 20 then
      raise exception 'could not allocate a room code';
    end if;
  end loop;
  return candidate;
end;
$$;

create or replace function public.join_room_by_code(p_code text)
returns setof public.watch_rooms
language sql security definer set search_path = public stable
as $$
  select * from public.watch_rooms
   where code = upper(trim(p_code)) and ended = false
   limit 1;
$$;

create or replace function public.create_watch_room(
  p_guest_id uuid,
  p_name text,
  p_movie jsonb,
  p_host_name text,
  p_max_seats integer default 64,
  p_playback_control text default 'everyone'
)
returns public.watch_rooms
language plpgsql security definer set search_path = public
as $$
declare
  v_room public.watch_rooms;
  v_name text;
  v_title text;
  v_recent integer;
begin
  if p_guest_id is null then
    raise exception 'guest id is required';
  end if;

  select count(*) into v_recent from public.watch_rooms
   where host_id = p_guest_id and created_at > now() - interval '10 minutes';
  if v_recent >= 5 then
    raise exception 'Too many rooms created. Wait a few minutes and try again.';
  end if;

  v_title := left(regexp_replace(coalesce(p_movie->>'title', 'Untitled'), '<[^>]*>', '', 'g'), 200);
  v_name := left(
    coalesce(nullif(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'), ''), v_title || ' Screening'),
    64
  );

  insert into public.watch_rooms (
    code, name, movie_id, movie_title, movie_poster_url, movie_backdrop_url,
    stream_type, youtube_id, hls_url, mp4_url, embed_url, is_live_channel,
    host_id, host_name, max_seats, playback_control
  ) values (
    public.generate_room_code(), v_name,
    left(coalesce(p_movie->>'id', 'unknown'), 128), v_title,
    left(coalesce(p_movie->>'posterUrl', ''), 1000),
    left(coalesce(p_movie->>'backdropUrl', ''), 1000),
    left(coalesce(p_movie->>'streamType', 'youtube'), 16),
    left(coalesce(p_movie->>'youtubeId', ''), 64),
    nullif(left(coalesce(p_movie->>'hlsUrl', ''), 2000), ''),
    nullif(left(coalesce(p_movie->>'mp4Url', ''), 2000), ''),
    nullif(left(coalesce(p_movie->>'embedUrl', ''), 2000), ''),
    coalesce((p_movie->>'isLiveChannel')::boolean, false),
    p_guest_id,
    left(coalesce(nullif(regexp_replace(coalesce(p_host_name, ''), '\s+', ' ', 'g'), ''), 'Host'), 32),
    greatest(8, least(80, coalesce(p_max_seats, 64))),
    case when p_playback_control = 'host' then 'host' else 'everyone' end
  )
  returning * into v_room;

  insert into public.room_participants (room_id, user_id, username, avatar_key, is_host)
  values (v_room.id, p_guest_id, left(coalesce(p_host_name, 'Host'), 32), 'crimson', true)
  on conflict (room_id, user_id) do update set is_host = true, last_seen = now();

  insert into public.room_messages (room_id, user_id, username, body, is_system)
  values (v_room.id, p_guest_id, 'Theater Concierge',
          'Welcome to ' || v_name || '. Choose a seat in the theater!', true);

  return v_room;
end;
$$;

create or replace function public.join_watch_room(
  p_room_id uuid, p_guest_id uuid, p_username text, p_avatar_key text default 'crimson'
)
returns public.watch_rooms
language plpgsql security definer set search_path = public
as $$
declare
  v_room public.watch_rooms;
begin
  select * into v_room from public.watch_rooms where id = p_room_id and ended = false;
  if v_room.id is null then
    raise exception 'This theater room could not be found or has ended.';
  end if;

  insert into public.room_participants (room_id, user_id, username, avatar_key, is_host)
  values (
    v_room.id, p_guest_id,
    left(coalesce(nullif(p_username, ''), 'Guest'), 32),
    case when p_avatar_key in ('obsidian','crimson','amber','slate','emerald','cobalt')
         then p_avatar_key else 'crimson' end,
    v_room.host_id = p_guest_id
  )
  on conflict (room_id, user_id) do update
    set last_seen = now(), username = excluded.username, avatar_key = excluded.avatar_key;

  return v_room;
end;
$$;

create or replace function public.claim_watch_seat(p_room_id uuid, p_guest_id uuid, p_seat_id text)
returns text
language plpgsql security definer set search_path = public
as $$
declare v_updated integer;
begin
  if p_seat_id !~ '^[A-J][1-8]$' then
    return 'invalid_seat';
  end if;

  if not exists (select 1 from public.room_participants where room_id = p_room_id and user_id = p_guest_id) then
    return 'not_in_room';
  end if;

  update public.room_participants set seat_id = null, last_seen = now()
   where room_id = p_room_id and user_id = p_guest_id;

  update public.room_participants set seat_id = p_seat_id, last_seen = now()
   where room_id = p_room_id and user_id = p_guest_id
     and not exists (
       select 1 from public.room_participants other
        where other.room_id = p_room_id and other.seat_id = p_seat_id and other.user_id <> p_guest_id
     );

  get diagnostics v_updated = row_count;
  return case when v_updated = 0 then 'seat_occupied' else 'ok' end;
end;
$$;

create or replace function public.leave_watch_room(p_room_id uuid, p_guest_id uuid)
returns void language sql security definer set search_path = public
as $$
  delete from public.room_participants where room_id = p_room_id and user_id = p_guest_id;
$$;

create or replace function public.send_room_chat(p_room_id uuid, p_guest_id uuid, p_body text)
returns public.room_messages
language plpgsql security definer set search_path = public
as $$
declare
  v_participant public.room_participants;
  v_message public.room_messages;
  v_body text;
begin
  select * into v_participant from public.room_participants
   where room_id = p_room_id and user_id = p_guest_id;
  if v_participant.user_id is null then
    raise exception 'Join the theater before sending messages.';
  end if;

  v_body := left(regexp_replace(coalesce(p_body, ''), '[<>]', '', 'g'), 320);
  if char_length(trim(v_body)) = 0 then
    raise exception 'Message cannot be empty.';
  end if;

  insert into public.room_messages (room_id, user_id, username, avatar_key, body)
  values (p_room_id, p_guest_id, v_participant.username, v_participant.avatar_key, v_body)
  returning * into v_message;

  return v_message;
end;
$$;

create or replace function public.update_room_playback(
  p_room_id uuid, p_guest_id uuid, p_is_playing boolean,
  p_position_seconds double precision, p_rate double precision default 1
)
returns public.watch_rooms
language plpgsql security definer set search_path = public
as $$
declare
  v_room public.watch_rooms;
  v_member boolean;
begin
  select * into v_room from public.watch_rooms where id = p_room_id and ended = false;
  if v_room.id is null then
    raise exception 'This theater room has ended.';
  end if;

  select exists (select 1 from public.room_participants
                  where room_id = p_room_id and user_id = p_guest_id) into v_member;
  if not v_member then
    raise exception 'Join the theater before syncing playback.';
  end if;
  if v_room.playback_control = 'host' and v_room.host_id <> p_guest_id then
    raise exception 'Only the host can control playback in this room.';
  end if;

  update public.watch_rooms
     set is_playing = coalesce(p_is_playing, false),
         position_seconds = greatest(0, coalesce(p_position_seconds, 0)),
         playback_rate = greatest(0.25, least(2, coalesce(p_rate, 1))),
         playback_updated_at = now()
   where id = p_room_id
  returning * into v_room;

  return v_room;
end;
$$;

create or replace function public.update_room_lighting(
  p_room_id uuid, p_guest_id uuid, p_preset text, p_brightness double precision
)
returns public.watch_rooms
language plpgsql security definer set search_path = public
as $$
declare v_room public.watch_rooms;
begin
  select * into v_room from public.watch_rooms where id = p_room_id and ended = false;
  if v_room.id is null then
    raise exception 'This theater room has ended.';
  end if;

  if v_room.playback_control = 'host' and v_room.host_id <> p_guest_id then
    raise exception 'Only the host can change the lighting in this room.';
  end if;

  update public.watch_rooms
     set lighting_preset = case when p_preset in ('on','dim','cinema','off')
                                then p_preset else lighting_preset end,
         lighting_brightness = greatest(0, least(1, coalesce(p_brightness, 0)))
   where id = p_room_id
  returning * into v_room;

  return v_room;
end;
$$;

create or replace function public.heartbeat_room(p_room_id uuid, p_guest_id uuid)
returns void language sql security definer set search_path = public
as $$
  update public.room_participants set last_seen = now()
   where room_id = p_room_id and user_id = p_guest_id;
$$;

grant execute on function public.create_watch_room(uuid, text, jsonb, text, integer, text) to anon, authenticated;
grant execute on function public.join_watch_room(uuid, uuid, text, text) to anon, authenticated;
grant execute on function public.claim_watch_seat(uuid, uuid, text) to anon, authenticated;
grant execute on function public.leave_watch_room(uuid, uuid) to anon, authenticated;
grant execute on function public.send_room_chat(uuid, uuid, text) to anon, authenticated;
grant execute on function public.update_room_playback(uuid, uuid, boolean, double precision, double precision) to anon, authenticated;
grant execute on function public.update_room_lighting(uuid, uuid, text, double precision) to anon, authenticated;
grant execute on function public.heartbeat_room(uuid, uuid) to anon, authenticated;
grant execute on function public.join_room_by_code(text) to anon, authenticated;

-- Defence in depth: browsers write only through the RPCs above.
revoke insert, update, delete on public.watch_rooms from anon, authenticated;
revoke insert, update, delete on public.room_participants from anon, authenticated;
revoke insert, update, delete on public.room_messages from anon, authenticated;
