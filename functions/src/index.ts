import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDatabase } from 'firebase-admin/database';
import { initializeApp } from 'firebase-admin/app';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

initializeApp();
const database = getDatabase();
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface MovieInput {
  id: string;
  title: string;
  posterUrl: string;
  youtubeId: string;
  streamType?: 'youtube' | 'hls' | 'mp4' | 'embed';
  hlsUrl?: string;
  mp4Url?: string;
  embedUrl?: string;
  isLiveChannel?: boolean;
}

function cleanText(value: unknown, maxLength: number): string {
  return String(value ?? '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function createCode(): string {
  const bytes = randomBytes(6);
  return Array.from(bytes, (byte) => ROOM_CODE_CHARS[byte % ROOM_CODE_CHARS.length]).join('');
}

function getSummary(
  room: Record<string, unknown>,
): (Record<string, unknown> & { createdAt?: number; viewerCount: number; occupiedCount: number }) | null {
  const summary = room.summary as Record<string, unknown> | undefined;
  if (!summary) return null;
  const participants = room.participants as Record<string, unknown> | undefined;
  const occupiedSeats = room.occupiedSeats as Record<string, unknown> | undefined;
  return {
    ...summary,
    viewerCount: participants ? Object.keys(participants).length : 0,
    occupiedCount: occupiedSeats ? Object.keys(occupiedSeats).length : 0,
  };
}

async function findRoomByCode(code: string): Promise<{ id: string; room: Record<string, unknown> } | null> {
  const index = await database.ref(`roomCodes/${code}`).get();
  const roomId = index.val();
  if (typeof roomId !== 'string') return null;
  const snapshot = await database.ref(`rooms/${roomId}`).get();
  if (!snapshot.exists()) return null;
  const room = snapshot.val() as Record<string, unknown>;
  if (room.ended === true) return null;
  return { id: roomId, room };
}

async function grantRoomAccess(roomId: string, uid: string): Promise<void> {
  await database.ref(`roomGrants/${roomId}/${uid}`).set(true);
}

export const createWatchRoom = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in as a guest or member to create a room.');

  const movie = request.data?.movie as MovieInput | undefined;
  if (!movie || typeof movie.id !== 'string' || typeof movie.title !== 'string') {
    throw new HttpsError('invalid-argument', 'Choose a movie before creating a room.');
  }
  const name = cleanText(request.data?.name, 64) || `${cleanText(movie.title, 100)} Screening`;
  const hostName = cleanText(request.data?.hostName, 32) || 'Host';
  const isPrivate = request.data?.isPrivate === true;
  const password = isPrivate ? cleanText(request.data?.password, 40) : '';
  if (password && password.length < 4) {
    throw new HttpsError('invalid-argument', 'Room passwords must be at least 4 characters.');
  }

  const roomId = database.ref('rooms').push().key;
  if (!roomId) throw new HttpsError('internal', 'Could not allocate a room ID.');

  let code = createCode();
  let reserved = false;
  for (let attempt = 0; attempt < 8 && !reserved; attempt++) {
    code = createCode();
    const result = await database.ref(`roomCodes/${code}`).transaction((current) => current ?? roomId);
    reserved = result.committed && result.snapshot.val() === roomId;
  }
  if (!reserved) throw new HttpsError('resource-exhausted', 'Could not reserve a room code. Try again.');

  const now = Date.now();
  const maxSeats = Math.max(32, Math.min(80, Number(request.data?.maxSeats) || 64));
  const streamType =
    movie.streamType ?? (movie.hlsUrl ? 'hls' : movie.mp4Url ? 'mp4' : movie.embedUrl ? 'embed' : 'youtube');
  const room = {
    summary: {
      id: roomId,
      name,
      code,
      movieId: movie.id,
      movieTitle: cleanText(movie.title, 200),
      moviePosterUrl: cleanText(movie.posterUrl, 1000),
      youtubeId: cleanText(movie.youtubeId, 64),
      streamType,
      ...(movie.hlsUrl ? { hlsUrl: cleanText(movie.hlsUrl, 2000) } : {}),
      ...(movie.mp4Url ? { mp4Url: cleanText(movie.mp4Url, 2000) } : {}),
      ...(movie.embedUrl ? { embedUrl: cleanText(movie.embedUrl, 2000) } : {}),
      isLiveChannel: movie.isLiveChannel === true,
      hostUserId: uid,
      hostName,
      isPrivate,
      hasPassword: Boolean(password),
      maxSeats,
      playbackControl: request.data?.playbackControl === 'host' ? 'host' : 'everyone',
      createdAt: now,
    },
    occupiedSeats: {},
    participants: {},
    playback: {
      isPlaying: false,
      currentTime: 0,
      playbackRate: 1,
      updatedAtServerMs: now,
      updatedBy: hostName,
    },
    lighting: { preset: 'off', brightness: 0 },
    messages: {
      welcome: {
        id: 'welcome',
        userId: 'system',
        username: 'Theater Concierge',
        avatarKey: 'amber',
        text: `Welcome to ${name}. Choose a seat in the theater!`,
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
    await database.ref(`rooms/${roomId}`).set(room);
    await grantRoomAccess(roomId, uid);
    if (password) {
      await database.ref(`roomSecrets/${roomId}`).set({ passwordHash: await bcrypt.hash(password, 10) });
    }
  } catch (error) {
    await Promise.all([
      database.ref(`rooms/${roomId}`).remove(),
      database.ref(`roomCodes/${code}`).remove(),
      database.ref(`roomGrants/${roomId}`).remove(),
    ]);
    throw error;
  }

  return { room: getSummary(room) };
});

export const listPublicWatchRooms = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to browse rooms.');
  const snapshot = await database.ref('rooms').get();
  const rooms = snapshot.val() as Record<string, Record<string, unknown>> | null;
  if (!rooms) return { rooms: [] };
  const summaries = Object.values(rooms)
    .filter((room) => room.ended !== true && (room.summary as Record<string, unknown> | undefined)?.isPrivate !== true)
    .map((room) => getSummary(room))
    .filter(
      (
        summary,
      ): summary is Record<string, unknown> & {
        createdAt?: number;
        viewerCount: number;
        occupiedCount: number;
      } => summary !== null,
    )
    .sort((a, b) => b.viewerCount - a.viewerCount || Number(b.createdAt) - Number(a.createdAt));
  return { rooms: summaries };
});

export const joinWatchRoomByCode = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to join a room.');
  const code = cleanText(request.data?.code, 8).toUpperCase();
  const found = await findRoomByCode(code);
  if (!found) throw new HttpsError('not-found', 'No active theater found for that code.');
  const summary = found.room.summary as Record<string, unknown>;

  if (summary.hasPassword === true) {
    const password = cleanText(request.data?.password, 40);
    const secretSnapshot = await database.ref(`roomSecrets/${found.id}/passwordHash`).get();
    const hash = secretSnapshot.val();
    if (typeof hash !== 'string' || !password || !(await bcrypt.compare(password, hash))) {
      throw new HttpsError('permission-denied', 'Room password is missing or incorrect.');
    }
  }

  await grantRoomAccess(found.id, uid);
  return { room: getSummary(found.room) };
});

export const verifyWatchRoomAccess = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to enter a room.');
  const roomId = cleanText(request.data?.roomId, 128);
  const snapshot = await database.ref(`rooms/${roomId}`).get();
  if (!snapshot.exists()) throw new HttpsError('not-found', 'Room not found or already ended.');
  const room = snapshot.val() as Record<string, unknown>;
  if (room.ended === true) throw new HttpsError('not-found', 'Room not found or already ended.');
  const summary = room.summary as Record<string, unknown>;

  if (summary.hasPassword === true) {
    const password = cleanText(request.data?.password, 40);
    const secretSnapshot = await database.ref(`roomSecrets/${roomId}/passwordHash`).get();
    const hash = secretSnapshot.val();
    if (typeof hash !== 'string' || !password || !(await bcrypt.compare(password, hash))) {
      throw new HttpsError('permission-denied', 'Room password is missing or incorrect.');
    }
  }

  await grantRoomAccess(roomId, uid);
  return { ok: true, room: getSummary(room) };
});

export const transferWatchRoomHost = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to manage this room.');
  const roomId = cleanText(request.data?.roomId, 128);
  const targetUserId = cleanText(request.data?.targetUserId, 128);
  const roomRef = database.ref(`rooms/${roomId}`);
  const snapshot = await roomRef.get();
  if (!snapshot.exists()) throw new HttpsError('not-found', 'Room not found.');
  const room = snapshot.val() as Record<string, unknown>;
  const summary = room.summary as Record<string, unknown>;
  if (summary.hostUserId !== uid) throw new HttpsError('permission-denied', 'Only the host can transfer host control.');
  const participants = room.participants as Record<string, Record<string, unknown>> | undefined;
  const targetEntry = Object.entries(participants ?? {}).find(([, participant]) => participant.userId === targetUserId);
  if (!targetEntry) throw new HttpsError('not-found', 'The selected participant is no longer in the room.');

  const [targetSocketId, target] = targetEntry;
  const hostEntry = Object.entries(participants ?? {}).find(([, participant]) => participant.userId === uid);
  const updates: Record<string, unknown> = {
    'summary/hostUserId': targetUserId,
    'summary/hostName': cleanText(target.username, 32) || 'Host',
    [`participants/${targetSocketId}/isHost`]: true,
  };
  if (hostEntry) updates[`participants/${hostEntry[0]}/isHost`] = false;
  await roomRef.update(updates);
  return { ok: true };
});
