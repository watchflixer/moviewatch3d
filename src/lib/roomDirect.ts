/**
 * Direct Realtime Database room backend.
 *
 * The Cloud Functions own room creation because they can hold secrets, but they
 * require the Blaze plan and a manual deploy. On static hosting (GitHub Pages)
 * neither is available, which made Watch Together unusable.
 *
 * Everything the room needs is already database-shaped: `FirebaseRoomSocket`
 * talks to `rooms/$roomId` directly for seats, chat, playback and WebRTC
 * signals. Only create / list / join-by-code / verify went through callables.
 * This module writes those same nodes from the client, guarded by rules.
 */
import { get, ref, set, remove, update } from 'firebase/database';
import { auth, realtimeDb } from './firebase';
import { generateCinemaSeats, generateRoomCode, sanitizeChatInput } from '../utils/cinemaLogic';
import { LightingPreset, MovieItem, PlaybackControlMode, RoomSummary } from '../types/allflix';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface DirectRoomInput {
  name: string;
  movie: MovieItem;
  hostName: string;
  isPrivate: boolean;
  password: string;
  maxSeats: number;
  playbackControl: PlaybackControlMode;
}

/** Room names are read aloud and shown in lists: collapse them to one line. */
function cleanRoomName(raw: string, maxLength: number): string {
  return sanitizeChatInput(raw, maxLength).replace(/\s+/g, ' ').trim();
}

/** Normalises the room fields exactly the way the room UI expects them. */
export function buildDirectRoomSummary(
  input: DirectRoomInput,
  roomId: string,
  code: string,
  hostUserId: string,
  hasPassword: boolean,
): RoomSummary {
  const name = cleanRoomName(input.name, 64) || `${cleanRoomName(input.movie.title, 100)} Screening`;
  const streamType =
    input.movie.streamType ??
    (input.movie.hlsUrl ? 'hls' : input.movie.mp4Url ? 'mp4' : input.movie.embedUrl ? 'embed' : 'youtube');
  return {
    id: roomId,
    name,
    code,
    movieId: input.movie.id,
    movieTitle: cleanRoomName(input.movie.title, 200),
    moviePosterUrl: input.movie.posterUrl,
    youtubeId: input.movie.youtubeId ?? '',
    streamType,
    ...(input.movie.hlsUrl ? { hlsUrl: input.movie.hlsUrl } : {}),
    ...(input.movie.mp4Url ? { mp4Url: input.movie.mp4Url } : {}),
    ...(input.movie.embedUrl ? { embedUrl: input.movie.embedUrl } : {}),
    isLiveChannel: input.movie.isLiveChannel === true,
    hostUserId,
    hostName: cleanRoomName(input.hostName, 32) || 'Host',
    isPrivate: input.isPrivate,
    hasPassword,
    maxSeats: Math.max(8, Math.min(80, Number(input.maxSeats) || 64)),
    occupiedCount: 0,
    viewerCount: 0,
    playbackControl: input.playbackControl === 'host' ? 'host' : 'everyone',
    lighting: 'off' as LightingPreset,
    lightBrightness: 0,
    createdAt: Date.now(),
  };
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error(
      'Watch Together needs a signed-in Firebase session. Sign in with Google, or enable Anonymous sign-in in Firebase Console.',
    );
  }
  return uid;
}

/**
 * Room codes are short and mutable, so the index is what the lobby lists. It
 * deliberately excludes the password-protected rooms' contents.
 */
export interface RoomIndexEntry {
  id: string;
  name: string;
  movieTitle: string;
  moviePosterUrl: string;
  hostName: string;
  isPrivate: boolean;
  maxSeats: number;
  createdAt: number;
  code: string;
}

export async function createRoomDirect(input: DirectRoomInput): Promise<RoomSummary> {
  const uid = requireUid();

  // The database rules only allow public rooms to be created from the client:
  // password rooms need a server-side hash and an access grant, which the
  // Cloud Functions provide. Fail with an explanation instead of a raw denial.
  if (input.isPrivate || input.password.trim().length > 0) {
    throw new Error(
      'Private rooms with a password need the Firebase Cloud Functions (Blaze plan). Create a public room instead, or deploy the functions.',
    );
  }
  const roomId = `room-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  // Pick a code that is not taken; the rules make the write create-only, so a
  // collision simply fails and we retry with a fresh code.
  let code = generateRoomCode();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const existing = await get(ref(realtimeDb, `roomCodes/${code}`)).catch(() => null);
    if (!existing?.exists()) break;
    code = generateRoomCode();
  }

  const summary = buildDirectRoomSummary(input, roomId, code, uid, false);
  const now = Date.now();

  const room = {
    summary,
    occupiedSeats: {},
    participants: {},
    playback: {
      isPlaying: false,
      currentTime: 0,
      playbackRate: 1,
      updatedAtServerMs: now,
      updatedBy: summary.hostName,
    },
    lighting: { preset: 'off', brightness: 0 },
    messages: {
      welcome: {
        id: 'welcome',
        userId: 'system',
        username: 'Theater Concierge',
        avatarKey: 'amber',
        text: `Welcome to ${summary.name}. Choose a seat in the theater!`,
        timestamp: now,
        mentions: [],
        system: true,
      },
    },
    typing: {},
    reactions: {},
    ended: false,
  };

  try {
    await set(ref(realtimeDb, `rooms/${roomId}`), room);
    await update(ref(realtimeDb), {
      [`roomCodes/${code}`]: roomId,
      [`roomGrants/${roomId}/${uid}`]: true,
      [`roomIndex/${roomId}`]: {
        id: roomId,
        name: summary.name,
        movieTitle: summary.movieTitle,
        moviePosterUrl: summary.moviePosterUrl,
        hostName: summary.hostName,
        isPrivate: summary.isPrivate,
        maxSeats: summary.maxSeats,
        createdAt: summary.createdAt,
        code,
      },
    });
  } catch (error) {
    // Best-effort rollback so a failed create does not leave a dead room behind.
    await Promise.all([
      remove(ref(realtimeDb, `rooms/${roomId}`)).catch(() => undefined),
      remove(ref(realtimeDb, `roomCodes/${code}`)).catch(() => undefined),
      remove(ref(realtimeDb, `roomIndex/${roomId}`)).catch(() => undefined),
    ]);
    throw error;
  }

  return summary;
}

export async function listRoomsDirect(): Promise<RoomSummary[]> {
  requireUid();
  const snapshot = await get(ref(realtimeDb, 'roomIndex'));
  if (!snapshot.exists()) return [];

  const entries = Object.values(snapshot.val() as Record<string, RoomIndexEntry>)
    .filter((entry) => entry && !entry.isPrivate)
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .slice(0, 40);

  // Live counts come from the room itself; a missing room means it was deleted.
  const rooms = await Promise.all(
    entries.map(async (entry) => {
      const roomSnap = await get(ref(realtimeDb, `rooms/${entry.id}`)).catch(() => null);
      if (!roomSnap?.exists()) return null;
      const value = roomSnap.val() as Record<string, unknown>;
      if (value.ended === true) return null;
      const summary = value.summary as RoomSummary | undefined;
      if (!summary) return null;
      return {
        ...summary,
        id: entry.id,
        occupiedCount: Object.keys((value.occupiedSeats as object) ?? {}).length,
        viewerCount: Object.keys((value.participants as object) ?? {}).length,
        seats: generateCinemaSeats(summary.maxSeats),
      } as RoomSummary;
    }),
  );

  return rooms.filter((room): room is RoomSummary => room !== null);
}

export async function joinRoomByCodeDirect(code: string): Promise<RoomSummary> {
  requireUid();
  const cleanCode = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,8}$/.test(cleanCode)) {
    throw new Error('Enter the 6-character theater code from your host.');
  }
  const codeSnap = await get(ref(realtimeDb, `roomCodes/${cleanCode}`));
  const roomId = codeSnap.val();
  if (typeof roomId !== 'string') {
    throw new Error('No active theater found for that code.');
  }
  return readRoomDirect(roomId);
}

export async function readRoomDirect(roomId: string): Promise<RoomSummary> {
  requireUid();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) {
    throw new Error('That theater room link looks invalid.');
  }
  const snapshot = await get(ref(realtimeDb, `rooms/${roomId}`));
  if (!snapshot.exists()) {
    throw new Error('This theater room could not be found or has ended.');
  }
  const value = snapshot.val() as Record<string, unknown>;
  const summary = value.summary as RoomSummary | undefined;
  if (!summary || value.ended === true) {
    throw new Error('This theater room could not be found or has ended.');
  }
  return {
    ...summary,
    id: roomId,
    occupiedCount: Object.keys((value.occupiedSeats as object) ?? {}).length,
    viewerCount: Object.keys((value.participants as object) ?? {}).length,
  } as RoomSummary;
}

/** Exposed for tests: room codes must stay unambiguous when read aloud. */
export const ROOM_CODE_ALPHABET = CODE_ALPHABET;
