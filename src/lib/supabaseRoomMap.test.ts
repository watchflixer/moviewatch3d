import test from 'node:test';
import assert from 'node:assert/strict';
import { mapRoomRow } from './supabaseRoomMap';

const room = {
  id: 'room-1', code: 'ABC234', name: 'Friday Night',
  movie_id: 'pd-the-stranger', movie_title: 'The Stranger',
  movie_poster_url: '/p.jpg', movie_backdrop_url: '/b.jpg',
  stream_type: 'youtube', youtube_id: 'abc', hls_url: null, mp4_url: null, embed_url: null,
  is_live_channel: false, host_id: 'host-1', host_name: 'Host Juan',
  is_private: false, has_password: false, max_seats: 32, playback_control: 'everyone',
  is_playing: true, position_seconds: 312.75, playback_rate: 1.5,
  playback_updated_at: '2026-12-14T07:44:47.639Z',
  lighting_preset: 'cinema', lighting_brightness: 0.35, ended: false,
  created_at: '2026-12-14T07:44:47.639Z', expires_at: '2026-12-14T19:44:47.639Z',
};

const participants = [
  { room_id: 'room-1', user_id: 'host-1', username: 'Host Juan', avatar_key: 'crimson', seat_id: 'B4', is_host: true, is_muted: false, is_speaking: false, has_video: false, last_seen: '2026-12-14T07:45:00Z' },
  { room_id: 'room-1', user_id: 'guest-1', username: 'Guest Ana', avatar_key: 'amber', seat_id: null, is_host: false, is_muted: false, is_speaking: false, has_video: false, last_seen: '2026-12-14T07:45:00Z' },
];

const messages = [
  { id: 'm2', room_id: 'room-1', user_id: 'guest-1', username: 'Guest Ana', avatar_key: 'amber', body: 'second', is_system: false, created_at: '2026-12-14T07:46:00Z' },
  { id: 'm1', room_id: 'room-1', user_id: 'host-1', username: 'Theater Concierge', avatar_key: 'amber', body: 'first', is_system: true, created_at: '2026-12-14T07:45:00Z' },
];

const state = mapRoomRow(room as never, participants as never, messages as never);

test('mapRoomRow produces the RoomFullState the 3D hall renders', () => {
  assert.equal(state.id, 'room-1');
  assert.equal(state.code, 'ABC234');
  assert.equal(state.movieTitle, 'The Stranger');
  assert.equal(state.maxSeats, 32);
  assert.equal(state.seats.length, 32);
  assert.equal(state.playback.isPlaying, true);
  assert.equal(state.playback.currentTime, 312.75);
  assert.equal(state.playback.playbackRate, 1.5);
  assert.equal(state.lighting, 'cinema');
  assert.equal(state.lightBrightness, 0.35);
});

test('mapRoomRow derives seat occupancy and viewer counts', () => {
  assert.equal(state.viewerCount, 2);
  assert.equal(state.occupiedCount, 1);
  const b4 = state.occupiedSeats.B4;
  assert.equal(b4.userId, 'host-1');
  assert.equal(b4.username, 'Host Juan');
  assert.equal(state.participants.find((p) => p.userId === 'guest-1')?.seatId, null);
});

test('mapRoomRow sorts chat chronologically regardless of query order', () => {
  assert.deepEqual(state.messages.map((m) => m.text), ['first', 'second']);
  assert.equal(state.messages[0].system, true);
});

test('mapRoomRow maps guest ids onto socketId so presence lookups work', () => {
  for (const participant of state.participants) {
    assert.equal(participant.socketId, participant.userId);
  }
});
