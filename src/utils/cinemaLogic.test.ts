import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimSeatAtomic,
  computeSyncedTime,
  extractMentions,
  filterProfanity,
  generateCinemaSeats,
  generateRoomCode,
  releaseSeatForUser,
  sanitizeChatInput,
  shouldSeekForDrift,
} from './cinemaLogic';

test('generateCinemaSeats creates exact seat count with central aisle', () => {
  const seats = generateCinemaSeats(24);
  assert.equal(seats.length, 24);
  assert.equal(seats[0].seatId, 'A1');
  assert.equal(seats[7].seatId, 'A8');
  assert.equal(seats[23].seatId, 'C8');
  // Central aisle gap between column 3 and 4
  assert.ok(seats[4].x - seats[3].x > 2.5);
});

test('generateCinemaSeats supports 10 stadium rows A-J with rising sightlines', () => {
  const seats = generateCinemaSeats(80);
  assert.equal(seats.length, 80);
  assert.equal(seats[0].seatId, 'A1');
  assert.equal(seats[79].seatId, 'J8');
  assert.ok(seats[79].y > seats[0].y + 3.0);
  assert.ok(seats[79].z > seats[0].z + 10.0);
});

test('claimSeatAtomic enforces first-come first-served locking and prevents double booking', () => {
  const seats = generateCinemaSeats(16);
  const alice = { userId: 'u1', username: 'Alice', avatarKey: 'crimson' as const };
  const bob = { userId: 'u2', username: 'Bob', avatarKey: 'amber' as const };

  const first = claimSeatAtomic(seats, {}, 'B4', alice, 1000);
  assert.equal(first.ok, true);
  assert.equal(first.occupiedSeats['B4'].userId, 'u1');

  // Bob attempts to claim the same seat concurrently -> rejected
  const conflict = claimSeatAtomic(seats, first.occupiedSeats, 'B4', bob, 1005);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.reason, 'seat_occupied');
  assert.equal(conflict.occupiedSeats['B4'].userId, 'u1');

  // Alice switches to A2 -> B4 automatically freed
  const switchSeat = claimSeatAtomic(seats, first.occupiedSeats, 'A2', alice, 1010);
  assert.equal(switchSeat.ok, true);
  assert.equal(switchSeat.previousSeatId, 'B4');
  assert.equal(switchSeat.occupiedSeats['B4'], undefined);
  assert.equal(switchSeat.occupiedSeats['A2'].userId, 'u1');
});

test('releaseSeatForUser frees occupied seat on disconnect', () => {
  const seats = generateCinemaSeats(16);
  const alice = { userId: 'u1', username: 'Alice', avatarKey: 'crimson' as const };
  const claimed = claimSeatAtomic(seats, {}, 'A1', alice, 1000);

  const released = releaseSeatForUser(claimed.occupiedSeats, 'u1');
  assert.equal(released.releasedSeatId, 'A1');
  assert.equal(Object.keys(released.occupiedSeats).length, 0);
});

test('computeSyncedTime and shouldSeekForDrift calculate drift accurately', () => {
  const basePlayback = {
    isPlaying: true,
    currentTime: 100,
    playbackRate: 1.0,
    updatedAtServerMs: 10_000,
    updatedBy: 'host',
  };

  assert.equal(computeSyncedTime(basePlayback, 15_000), 105);
  assert.equal(shouldSeekForDrift(104.2, 105, 1.25), false);
  assert.equal(shouldSeekForDrift(102.0, 105, 1.25), true);

  const paused = { ...basePlayback, isPlaying: false };
  assert.equal(computeSyncedTime(paused, 25_000), 100);
});

test('sanitizeChatInput strips XSS angle brackets and filters profanity', () => {
  const dirty = '<script>alert("xss")</script> hello @Alice what the fuck';
  const clean = filterProfanity(sanitizeChatInput(dirty));
  assert.equal(clean.includes('<'), false);
  assert.equal(clean.includes('>'), false);
  assert.equal(clean.includes('fuck'), false);
  assert.deepEqual(extractMentions(clean), ['Alice']);
});

test('generateRoomCode returns 6-character unambiguous uppercase code', () => {
  const code = generateRoomCode();
  assert.equal(code.length, 6);
  assert.match(code, /^[A-Z0-9]{6}$/);
});
