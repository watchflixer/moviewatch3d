/**
 * Security-rules test for the client-side room backend.
 *
 *   npm run test:rules
 *
 * Requires Java (the Realtime Database emulator is a JVM service). It spins up
 * the emulator, applies database.rules.json, and asserts that room creation
 * works for the host while every spoofing attempt is denied.
 */
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { ref, set, get, child } from 'firebase/database';
import fs from 'node:fs';

const rules = JSON.parse(fs.readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'));

const env = await initializeTestEnvironment({
  projectId: 'demo-moviewatch',
  database: { rules, host: '127.0.0.1', port: 9000 },
});

const summary = {
  id: 'room-123',
  name: 'Friday Night',
  code: 'ABC234',
  movieId: 'pd-the-stranger',
  movieTitle: 'The Stranger',
  moviePosterUrl: '/poster.jpg',
  youtubeId: '',
  streamType: 'youtube',
  hostUserId: 'host-uid',
  hostName: 'Host',
  isPrivate: false,
  hasPassword: false,
  maxSeats: 32,
  playbackControl: 'everyone',
  createdAt: 1700000000000,
};

const room = {
  summary,
  occupiedSeats: {},
  participants: {},
  playback: { isPlaying: false, currentTime: 0, playbackRate: 1, updatedAtServerMs: 1, updatedBy: 'Host' },
  lighting: { preset: 'off', brightness: 0 },
  messages: {
    welcome: {
      id: 'welcome', userId: 'system', username: 'Concierge', avatarKey: 'amber',
      text: 'hi', timestamp: 1, mentions: [], system: true,
    },
  },
  typing: {},
  reactions: {},
  ended: false,
};

const indexEntry = {
  id: 'room-123', name: 'Friday Night', movieTitle: 'The Stranger', hostName: 'Host',
  isPrivate: false, maxSeats: 32, createdAt: 1700000000000, code: 'ABC234',
};

const host = env.authenticatedContext('host-uid', { email: 'host@example.com' }).database();
const other = env.authenticatedContext('other-uid', { email: 'other@example.com' }).database();
const anon = env.unauthenticatedContext().database();

let pass = 0;
let fail = 0;
const allowed = async (label, promise) => {
  try { await assertSucceeds(promise); pass += 1; console.log('  ✓', label); }
  catch (error) { fail += 1; console.log('  ✗ (should allow)', label, '-', String(error.message).slice(0, 120)); }
};
const denied = async (label, promise) => {
  try { await assertFails(promise); pass += 1; console.log('  ✓', label, '(denied)'); }
  catch (error) { fail += 1; console.log('  ✗ (should deny)', label, '-', String(error.message).slice(0, 120)); }
};

console.log('\nHost can set up a room');
await allowed('create room', set(ref(host, 'rooms/room-123'), room));
await allowed('write code index', set(ref(host, 'roomCodes/ABC234'), 'room-123'));
await allowed('write public index entry', set(ref(host, 'roomIndex/room-123'), indexEntry));
await allowed('grant self room access', set(ref(host, 'roomGrants/room-123/host-uid'), true));

console.log('\nLobby and join-by-code stay readable');
await allowed('another member reads the public index', get(ref(other, 'roomIndex')));
await allowed('another member resolves a code', get(ref(other, 'roomCodes/ABC234')));
await allowed('another member opens a public room', get(ref(other, 'rooms/room-123')));

console.log('\nSpoofing and tampering are rejected');
await denied('anonymous creates a room', set(ref(anon, 'rooms/room-666'), { ...room, summary: { ...summary, id: 'room-666' } }));
await denied('member forges hostUserId', set(ref(other, 'rooms/room-777'), { ...room, summary: { ...summary, id: 'room-777' } }));
await denied('member overwrites an existing room', set(ref(other, 'rooms/room-123'), room));
await denied('member writes a code index entry', set(ref(other, 'roomCodes/ZZZ999'), 'room-123'));
await denied('member deletes a code index entry', set(ref(other, 'roomCodes/ABC234'), null));
await denied('member grants themselves access', set(ref(other, 'roomGrants/room-123/other-uid'), true));
await denied('member rewrites the public index entry', set(ref(other, 'roomIndex/room-123'), { ...indexEntry, name: 'HACKED' }));
await denied('anonymous reads room contents', get(ref(anon, 'rooms/room-123')));
await denied('anonymous lists the public index', get(child(ref(anon), 'roomIndex')));

await env.cleanup();
console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
