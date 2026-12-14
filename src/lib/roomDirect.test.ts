import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDirectRoomSummary, ROOM_CODE_ALPHABET } from './roomDirect';
import { CATALOG_MOVIES } from '../data/catalog';

const movie = CATALOG_MOVIES[0];
const base = {
  name: '  Friday   Night  ',
  movie,
  hostName: 'Host',
  isPrivate: false,
  password: '',
  maxSeats: 32,
  playbackControl: 'everyone' as const,
};
const summary = buildDirectRoomSummary(base, 'room-abc', 'ABC234', 'uid-1', false);

test('buildDirectRoomSummary produces the fields the room UI reads', () => {
  assert.equal(summary.id, 'room-abc');
  assert.equal(summary.code, 'ABC234');
  assert.equal(summary.hostUserId, 'uid-1');
  assert.equal(summary.movieId, movie.id);
  assert.equal(summary.movieTitle, movie.title);
  assert.equal(summary.playbackControl, 'everyone');
  assert.equal(summary.viewerCount, 0);
  assert.equal(summary.occupiedCount, 0);
  assert.equal(typeof summary.createdAt, 'number');
});

test('buildDirectRoomSummary sanitises the room name and collapses whitespace', () => {
  assert.equal(summary.name, 'Friday Night');
  assert.ok(!summary.name.includes('  '));
});

test('buildDirectRoomSummary strips angle brackets from the movie title', () => {
  const hostile = buildDirectRoomSummary(
    { ...base, movie: { ...movie, title: '<script>alert(1)</script>Horror' } },
    'r',
    'CODE',
    'uid',
    false,
  );
  assert.ok(!hostile.movieTitle.includes('<'));
  assert.ok(!hostile.movieTitle.includes('>'));
});

test('buildDirectRoomSummary clamps seat counts to the supported range', () => {
  const low = buildDirectRoomSummary({ ...base, maxSeats: 1 }, 'r', 'C', 'u', false);
  const high = buildDirectRoomSummary({ ...base, maxSeats: 500 }, 'r', 'C', 'u', false);
  assert.equal(low.maxSeats, 8);
  assert.equal(high.maxSeats, 80);
});

test('buildDirectRoomSummary only trusts the host playback mode', () => {
  const host = buildDirectRoomSummary({ ...base, playbackControl: 'host' }, 'r', 'C', 'u', false);
  const bogus = buildDirectRoomSummary(
    { ...base, playbackControl: 'anything' as unknown as 'everyone' },
    'r',
    'C',
    'u',
    false,
  );
  assert.equal(host.playbackControl, 'host');
  assert.equal(bogus.playbackControl, 'everyone');
});

test('room codes avoid visually ambiguous characters', () => {
  for (const char of ['I', 'O', '0', '1']) {
    assert.equal(ROOM_CODE_ALPHABET.includes(char), false, `${char} should not be used`);
  }
});
