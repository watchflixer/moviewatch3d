# Watch Together backend (Supabase)

Rooms, seats, chat and playback sync are stored in Supabase so Watch Together
works on **static hosting** (GitHub Pages), where neither the Express server nor
Firebase Cloud Functions are available.

## Project

| | |
|---|---|
| Project | `moviewatch3d-rooms` |
| Ref | `doyqzmtubelwzzichvnj` |
| Region | `ap-southeast-2` |
| Tables | `watch_rooms`, `room_participants`, `room_messages` |

The publishable key is safe to ship in the bundle. **Every write** goes through a
`SECURITY DEFINER` function that validates the payload; the browser has no
`INSERT`/`UPDATE`/`DELETE` grant on the tables themselves.

## Guests

Sign-in is not required. Each browser generates a uuid (`allflix_supabase_guest_id`
in `localStorage`) that attributes rows to one viewer. Anonymous sign-in is
deliberately **not** used, so nothing depends on an auth toggle.

## RPC surface

| Function | Purpose |
|---|---|
| `create_watch_room` | Creates a public room + host participant + welcome message. Rate limited to 5 rooms / 10 min per guest. |
| `join_room_by_code` | Case-insensitive code lookup for the lobby. |
| `join_watch_room` | Adds a viewer (idempotent). |
| `claim_watch_seat` | Atomic seat claim. Returns `ok`, `seat_occupied`, `not_in_room` or `invalid_seat`. |
| `leave_watch_room` | Removes the viewer, freeing their seat. |
| `send_room_chat` | Strips `<>` and caps the body at 320 chars. |
| `update_room_playback` | Syncs playhead; honours `playback_control = 'host'`. |
| `update_room_lighting` | Syncs the hall lighting preset. |
| `heartbeat_room` | Refreshes `last_seen` for presence. |

## Realtime

The client subscribes to one channel per room (`watch-room:<id>`) listening to
`postgres_changes` on the three tables. Enable Realtime for those tables in the
dashboard if it is not already on.

## Known limitations

- Password-protected private rooms are not supported here: they need a
  server-side hash. The Cloud Functions path still handles them.
- Host moderation (`host:kick`, `host:transfer`) is not exposed.
- Rooms expire from the lobby after `expires_at` (12h) but rows are not deleted
  automatically; add a `pg_cron` job if you want pruning.

## Tests

```bash
npm test               # unit tests, including the row -> RoomFullState mapper
```
