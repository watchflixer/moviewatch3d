import { AvatarKey, RoomPlaybackState, SeatOccupant, SeatPosition3D } from '../types/allflix';

const ROW_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export const LIGHTING_PRESET_BRIGHTNESS: Record<'on' | 'dim' | 'cinema' | 'off', number> = {
  on: 1.0,
  dim: 0.45,
  cinema: 0.18,
  off: 0,
};

/**
 * Generates deterministic 3D stadium-tiered cinema seat positions facing -Z (the screen)
 * inside a 20m x 25m x 9m commercial hall with center + side aisles and proper sightlines.
 */
export function generateCinemaSeats(maxSeats = 64): SeatPosition3D[] {
  const clampedMax = Math.max(8, Math.min(100, maxSeats));
  const seatsPerRow = clampedMax > 80 ? 10 : 8;
  const rowsCount = Math.ceil(clampedMax / seatsPerRow);
  const seats: SeatPosition3D[] = [];

  let created = 0;
  for (let r = 0; r < rowsCount; r++) {
    const rowLabel = ROW_LABELS[r] ?? `R${r + 1}`;
    const rowRemaining = Math.min(seatsPerRow, clampedMax - created);
    const halfCols = seatsPerRow / 2;
    for (let c = 0; c < rowRemaining; c++) {
      // Wide central walking aisle between left and right banks, leaving side aisles at outer edges
      const aisleOffset = c >= halfCols ? 1.0 : -1.0;
      const centeredCol = c - (seatsPerRow - 1) / 2;
      const x = Number((centeredCol * 1.24 + aisleOffset).toFixed(3));
      const y = Number((0.26 + r * 0.42).toFixed(3));
      const z = Number((-3.6 + r * 1.48).toFixed(3));

      seats.push({
        seatId: `${rowLabel}${c + 1}`,
        rowLabel,
        seatNumber: c + 1,
        rowIndex: r,
        colIndex: c,
        x,
        y,
        z,
      });
      created += 1;
    }
  }

  return seats;
}

export interface SeatClaimResult {
  ok: boolean;
  reason?: 'invalid_seat' | 'seat_occupied' | 'already_seated_there';
  occupiedSeats: Record<string, SeatOccupant>;
  previousSeatId: string | null;
}

/**
 * Atomic seat-claiming transition that enforces first-come, first-served locking
 * and automatically vacates any previous seat held by the same user.
 */
export function claimSeatAtomic(
  seats: SeatPosition3D[],
  occupiedSeats: Record<string, SeatOccupant>,
  seatId: string,
  user: { userId: string; username: string; avatarKey: AvatarKey },
  nowMs = Date.now(),
): SeatClaimResult {
  const seatExists = seats.some((s) => s.seatId === seatId);
  if (!seatExists) {
    return { ok: false, reason: 'invalid_seat', occupiedSeats, previousSeatId: null };
  }

  const currentOccupant = occupiedSeats[seatId];
  if (currentOccupant) {
    if (currentOccupant.userId === user.userId) {
      return {
        ok: true,
        reason: 'already_seated_there',
        occupiedSeats,
        previousSeatId: seatId,
      };
    }
    return { ok: false, reason: 'seat_occupied', occupiedSeats, previousSeatId: null };
  }

  const nextOccupied: Record<string, SeatOccupant> = {};
  let previousSeatId: string | null = null;
  for (const [k, occupant] of Object.entries(occupiedSeats)) {
    if (occupant.userId === user.userId) {
      previousSeatId = k;
      continue;
    }
    nextOccupied[k] = occupant;
  }

  nextOccupied[seatId] = {
    seatId,
    userId: user.userId,
    username: user.username,
    avatarKey: user.avatarKey,
    isMuted: false,
    isSpeaking: false,
    claimedAt: nowMs,
  };

  return {
    ok: true,
    occupiedSeats: nextOccupied,
    previousSeatId,
  };
}

/**
 * Frees any seat occupied by a leaving or disconnecting user.
 */
export function releaseSeatForUser(
  occupiedSeats: Record<string, SeatOccupant>,
  userId: string,
): { releasedSeatId: string | null; occupiedSeats: Record<string, SeatOccupant> } {
  const nextOccupied: Record<string, SeatOccupant> = {};
  let releasedSeatId: string | null = null;

  for (const [seatId, occupant] of Object.entries(occupiedSeats)) {
    if (occupant.userId === userId) {
      releasedSeatId = seatId;
      continue;
    }
    nextOccupied[seatId] = occupant;
  }

  return { releasedSeatId, occupiedSeats: nextOccupied };
}

/**
 * Computes the expected playback position at `nowMs` accounting for elapsed time and rate.
 */
export function computeSyncedTime(playback: RoomPlaybackState, nowMs: number): number {
  if (!playback.isPlaying) {
    return Math.max(0, playback.currentTime);
  }
  const elapsedSec = Math.max(0, (nowMs - playback.updatedAtServerMs) / 1000);
  return Math.max(0, playback.currentTime + elapsedSec * playback.playbackRate);
}

/**
 * Determines whether client playback has drifted past the tolerance threshold.
 */
export function shouldSeekForDrift(
  localTimeSec: number,
  expectedTimeSec: number,
  toleranceSec = 1.25,
): boolean {
  return Math.abs(localTimeSec - expectedTimeSec) > toleranceSec;
}

const PROFANITY_LIST = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'cunt',
  'putangina',
  'gago',
  'ulol',
  'tarantado',
];

/**
 * Strips HTML angle brackets / control characters to prevent XSS, trims, and clamps length.
 */
export function sanitizeChatInput(raw: string, maxLength = 320): string {
  const stripped = raw
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim();
  return stripped.slice(0, maxLength);
}

/**
 * Masks profanity while preserving message legibility.
 */
export function filterProfanity(text: string): string {
  let output = text;
  for (const word of PROFANITY_LIST) {
    const regex = new RegExp(`\\b${word}\\b`, 'gi');
    output = output.replace(regex, (match) => match[0] + '*'.repeat(Math.max(2, match.length - 1)));
  }
  return output;
}

/**
 * Extracts @mentions from sanitized chat text.
 */
export function extractMentions(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9_\-]{2,24})/g);
  if (!matches) return [];
  return Array.from(new Set(matches.map((m) => m.slice(1))));
}

/**
 * Generates an uppercase 6-character alphanumeric room invite code avoiding ambiguous characters.
 */
export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}
