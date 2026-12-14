-- Realtime: the 3D hall listens to postgres_changes on these tables.
-- Supabase requires the tables to be part of the publication.
alter publication supabase_realtime add table public.watch_rooms;
alter publication supabase_realtime add table public.room_participants;
alter publication supabase_realtime add table public.room_messages;
