import {
  child,
  get,
  onChildAdded,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  runTransaction,
  set,
  update,
} from 'firebase/database';
import { httpsCallable } from 'firebase/functions';
import {
  AvatarKey,
  FloatingReaction,
  LightingPreset,
  MovieItem,
  PlaybackControlMode,
  RoomChatMessage,
  RoomFullState,
  RoomParticipant,
  RoomSummary,
  SeatOccupant,
} from '../types/allflix';
import {
  extractMentions,
  filterProfanity,
  generateCinemaSeats,
  LIGHTING_PRESET_BRIGHTNESS,
  sanitizeChatInput,
} from '../utils/cinemaLogic';
import { describeAuthError } from '../utils/authErrors';
import {
  API_BASE_URL,
  canUseLocalRoomBackend,
  functionsUnavailableError,
  isFunctionsUnavailable,
} from './api';
import {
  createRoomDirect,
  joinRoomByCodeDirect,
  listRoomsDirect,
  readRoomDirect,
} from './roomDirect';
import {
  createRoomInSupabase,
  findRoomByCode,
  joinRoomInSupabase,
  fetchRoomState,
  listRoomsFromSupabase,
  SupabaseRoomSocket,
} from './supabaseRooms';
import { supabaseConfigured } from './supabase';
import { auth, functions, realtimeDb, signInAnonymously } from './firebase';

interface RoomIdentity {
  username: string;
  avatarKey: AvatarKey;
}

interface RoomEventHandlers {
  connect: () => void;
  'room:state': (state: RoomFullState) => void;
  'chat:message': (message: RoomChatMessage) => void;
  'chat:typing': (payload: { userId: string; username: string; isTyping: boolean }) => void;
  'reaction:new': (reaction: FloatingReaction) => void;
  'room:kicked': (payload: { reason: string }) => void;
  'room:error': (payload: { message: string }) => void;
  'webrtc:offer': (payload: { fromSocketId: string; sdp: RTCSessionDescriptionInit }) => void;
  'webrtc:answer': (payload: { fromSocketId: string; sdp: RTCSessionDescriptionInit }) => void;
  'webrtc:ice': (payload: { fromSocketId: string; candidate: RTCIceCandidateInit }) => void;
}

interface JoinPayload {
  roomId: string;
  userId: string;
  username: string;
  avatarKey: AvatarKey;
}

interface JoinResult {
  ok?: boolean;
  state?: RoomFullState;
  error?: string;
}

interface SeatClaimResult {
  ok?: boolean;
  reason?: string;
}

type RoomCommand =
  | 'room:join'
  | 'room:leave'
  | 'seat:claim'
  | 'seat:release'
  | 'playback:update'
  | 'lighting:update'
  | 'chat:send'
  | 'chat:typing'
  | 'reaction:send'
  | 'voice:state'
  | 'webrtc:offer'
  | 'webrtc:answer'
  | 'webrtc:ice'
  | 'host:mute'
  | 'host:kick'
  | 'host:transfer'
  | 'host:end';

interface RoomCommandArguments {
  'room:join': [payload: JoinPayload, callback?: (result: JoinResult) => void];
  'room:leave': [];
  'seat:claim': [payload: { roomId: string; seatId: string }, callback?: (result: SeatClaimResult) => void];
  'seat:release': [payload: { roomId: string }];
  'playback:update': [payload: { roomId: string; isPlaying: boolean; currentTime: number; playbackRate?: number }];
  'lighting:update': [payload: { roomId: string; lighting: LightingPreset; brightness?: number }];
  'chat:send': [payload: { roomId: string; text: string }];
  'chat:typing': [payload: { roomId: string; isTyping: boolean }];
  'reaction:send': [payload: { roomId: string; emoji: string }];
  'voice:state': [payload: { roomId: string; isMuted?: boolean; isSpeaking?: boolean; hasVideo?: boolean }];
  'webrtc:offer': [payload: { roomId: string; targetSocketId: string; sdp: RTCSessionDescriptionInit }];
  'webrtc:answer': [payload: { roomId: string; targetSocketId: string; sdp: RTCSessionDescriptionInit }];
  'webrtc:ice': [payload: { roomId: string; targetSocketId: string; candidate: RTCIceCandidateInit }];
  'host:mute': [payload: { roomId: string; targetUserId: string }];
  'host:kick': [payload: { roomId: string; targetUserId: string }];
  'host:transfer': [payload: { roomId: string; targetUserId: string }];
  'host:end': [payload: { roomId: string }];
}

export interface RoomSocket {
  readonly id: string;
  on<K extends keyof RoomEventHandlers>(event: K, handler: RoomEventHandlers[K]): this;
  off<K extends keyof RoomEventHandlers>(event: K, handler: RoomEventHandlers[K]): this;
  emit<K extends RoomCommand>(event: K, ...args: RoomCommandArguments[K]): void;
  connect(): void;
  disconnect(): void;
}

const callable = <TRequest, TResponse>(name: string) =>
  httpsCallable<TRequest, TResponse>(functions, name);

/**
 * Calls a Firebase Cloud Function, falling back to the bundled Express server
 * when the Functions are not deployed (the common case: they require Blaze).
 */
async function callRoomService<TRequest, TResponse>(
  name: string,
  localPath: string,
  localMethod: 'GET' | 'POST',
  payload: TRequest,
): Promise<TResponse> {
  try {
    const result = await callable<TRequest, TResponse>(name)(payload);
    return result.data;
  } catch (error) {
    if (!isFunctionsUnavailable(error) || !canUseLocalRoomBackend) {
      throw error;
    }
    const response = await fetch(`${API_BASE_URL}${localPath}`, {
      method: localMethod,
      headers: { 'Content-Type': 'application/json' },
      body: localMethod === 'GET' ? undefined : JSON.stringify(payload),
    }).catch(() => null);
    if (!response) {
      throw isFunctionsUnavailable(error) ? functionsUnavailableError() : error;
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: string; requiresPassword?: boolean };
      throw new Error(body.error ?? `Room service failed (${response.status}).`);
    }
    return (await response.json()) as TResponse;
  }
}

type LocalSocket = {
  id: string;
  on: (event: string, handler: (...args: never[]) => void) => LocalSocket;
  off: (event: string, handler: (...args: never[]) => void) => LocalSocket;
  emit: (event: string, ...args: unknown[]) => void;
  connect: () => void;
  disconnect: () => void;
};

let localSocketFactory: ((roomId: string) => LocalSocket) | null = null;

/**
 * Adapter over the Express/Socket.IO room backend. It implements the same
 * RoomSocket contract as the Firebase implementation, so the room page is
 * unaware of which backend is serving it.
 */
class LocalRoomSocket implements RoomSocket {
  private socket: LocalSocket | null = null;
  private handlers = new Set<{ event: string; handler: (...args: never[]) => void }>();

  constructor(
    private roomId: string,
    private identity: RoomIdentity,
  ) {}

  get id(): string {
    return this.socket?.id ?? this.roomId;
  }

  on<K extends keyof RoomEventHandlers>(event: K, handler: RoomEventHandlers[K]): this {
    const wrapped = handler as unknown as (...args: never[]) => void;
    this.handlers.add({ event, handler: wrapped });
    this.socket?.on(event, wrapped);
    return this;
  }

  off<K extends keyof RoomEventHandlers>(event: K, handler: RoomEventHandlers[K]): this {
    const wrapped = handler as unknown as (...args: never[]) => void;
    for (const entry of this.handlers) {
      if (entry.event === event && entry.handler === wrapped) this.handlers.delete(entry);
    }
    this.socket?.off(event, wrapped);
    return this;
  }

  emit<K extends RoomCommand>(event: K, ...args: RoomCommandArguments[K]): void {
    this.socket?.emit(event, ...args);
  }

  connect(): void {
    if (!localSocketFactory) return;
    this.socket = localSocketFactory(this.roomId);
    for (const entry of this.handlers) {
      this.socket.on(entry.event, entry.handler);
    }
    this.socket.connect();
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
  }
}

/* -------------------------------------------------------------------------- */
/* Supabase guest identity                                                    */
/* -------------------------------------------------------------------------- */

const SUPABASE_GUEST_KEY = 'allflix_supabase_guest_id';

/**
 * Supabase room writes are authorised by a per-browser guest id. It is a plain
 * uuid kept in localStorage, not an auth credential: the database functions
 * only use it to attribute rows to one viewer.
 */
export function getSupabaseGuestId(): string {
  try {
    const existing = window.localStorage.getItem(SUPABASE_GUEST_KEY);
    if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing;
  } catch {
    // storage unavailable: fall through to an in-memory id
  }
  const generated =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, '0').slice(-12)}`;
  try {
    window.localStorage.setItem(SUPABASE_GUEST_KEY, generated);
  } catch {
    // ignore quota errors
  }
  return generated;
}

async function ensureSignedIn(): Promise<string> {
  if (auth.currentUser) return auth.currentUser.uid;
  try {
    const credential = await signInAnonymously(auth);
    return credential.user.uid;
  } catch (error) {
    // Give the lobby an actionable reason instead of a raw Firebase code.
    const info = describeAuthError(error);
    throw new Error(
      info.kind === 'provider-disabled'
        ? 'Watch Together needs Anonymous sign-in enabled in Firebase Console → Authentication.'
        : info.kind === 'network'
          ? 'Watch Together could not reach Firebase. Check your connection and try again.'
          : info.message,
    );
  }
}

export interface RoomCreateResult {
  room: RoomSummary;
  /** True when the bundled Express server served the request instead of Firebase. */
  usedLocalBackend: boolean;
}

export async function createWatchRoom(input: {
  name: string;
  movie: MovieItem;
  hostName: string;
  isPrivate: boolean;
  password: string;
  maxSeats: number;
  playbackControl: PlaybackControlMode;
}): Promise<RoomCreateResult> {
  const guestId = getSupabaseGuestId();
  if (supabaseConfigured) {
    try {
      const state = await createRoomInSupabase({
        guestId,
        name: input.name,
        hostName: input.hostName,
        maxSeats: input.maxSeats,
        playbackControl: input.playbackControl,
        movie: input.movie,
      });
      return { room: state, usedLocalBackend: false };
    } catch (error) {
      // A validation message from the database is a real answer, not a reason
      // to silently retry somewhere else.
      const message = error instanceof Error ? error.message : '';
      if (/password|too many rooms|invalid|required/i.test(message)) throw error;
    }
  }

  await ensureSignedIn();
  try {
    const result = await callable<typeof input, { room: RoomSummary }>('createWatchRoom')(input);
    return { room: result.data.room, usedLocalBackend: false };
  } catch (error) {
    if (!isFunctionsUnavailable(error)) throw error;
    if (!canUseLocalRoomBackend) {
      // Static hosting (GitHub Pages): no server of any kind, so write the room
      // straight into Realtime Database from the client.
      return { room: await createRoomDirect(input), usedLocalBackend: false };
    }
    const data = await callRoomService<Record<string, unknown>, { room: RoomSummary }>(
      'createWatchRoom',
      '/api/rooms',
      'POST',
      {
        name: input.name,
        movieId: input.movie.id,
        hostUserId: auth.currentUser?.uid ?? 'guest-host',
        hostName: input.hostName,
        isPrivate: input.isPrivate,
        password: input.password,
        maxSeats: input.maxSeats,
        playbackControl: input.playbackControl,
      },
    );
    return { room: data.room, usedLocalBackend: true };
  }
}

export async function listPublicWatchRooms(): Promise<RoomSummary[]> {
  if (supabaseConfigured) {
    const rooms = await listRoomsFromSupabase().catch(() => null);
    if (rooms) return rooms;
  }
  await ensureSignedIn();
  try {
    const result = await callable<Record<string, never>, { rooms: RoomSummary[] }>('listPublicWatchRooms')({});
    return result.data.rooms;
  } catch (error) {
    if (!isFunctionsUnavailable(error)) throw error;
    if (!canUseLocalRoomBackend) return listRoomsDirect();
    const data = await callRoomService<Record<string, never>, { rooms: RoomSummary[] }>(
      'listPublicWatchRooms',
      '/api/rooms',
      'GET',
      {},
    );
    return data.rooms;
  }
}

export async function joinWatchRoomByCode(code: string, password?: string): Promise<RoomSummary> {
  if (supabaseConfigured) {
    const room = await findRoomByCode(code);
    if (!room) throw new Error('No active theater found for that code.');
    const state = await joinRoomInSupabase(room.id, getSupabaseGuestId(), 'Guest', 'crimson');
    return state;
  }
  await ensureSignedIn();
  try {
    const result = await callable<{ code: string; password?: string }, { room: RoomSummary }>(
      'joinWatchRoomByCode',
    )({ code, password });
    return result.data.room;
  } catch (error) {
    if (!isFunctionsUnavailable(error)) throw error;
    if (!canUseLocalRoomBackend) return joinRoomByCodeDirect(code);
    const data = await callRoomService<{ code: string; password?: string }, { room: RoomSummary }>(
      'joinWatchRoomByCode',
      '/api/rooms/join-by-code',
      'POST',
      { code, password },
    );
    return data.room;
  }
}

export async function verifyWatchRoomAccess(roomId: string, password?: string): Promise<void> {
  if (supabaseConfigured) {
    const state = await fetchRoomState(roomId);
    if (!state) throw new Error('This theater room could not be found or has ended.');
    return;
  }
  await ensureSignedIn();
  try {
    await callable<{ roomId: string; password?: string }, { ok: boolean; room: RoomSummary }>(
      'verifyWatchRoomAccess',
    )({ roomId, password });
  } catch (error) {
    if (!isFunctionsUnavailable(error)) throw error;
    if (!canUseLocalRoomBackend) {
      // Direct reads are authorised by the database rules; this also surfaces a
      // clear "not found / ended" message instead of a transport error.
      await readRoomDirect(roomId);
      return;
    }
    await callRoomService<{ password?: string }, { ok: boolean }>(
      'verifyWatchRoomAccess',
      `/api/rooms/${encodeURIComponent(roomId)}/verify`,
      'POST',
      { password },
    );
  }
}

function objectValues<T>(value: unknown): T[] {
  if (!value || typeof value !== 'object') return [];
  return Object.values(value) as T[];
}

function makeRoomState(roomId: string, value: Record<string, unknown>): RoomFullState | null {
  const summary = value.summary as RoomSummary | undefined;
  if (!summary) return null;
  const occupiedSeats = (value.occupiedSeats as Record<string, SeatOccupant> | undefined) ?? {};
  const participantsById = (value.participants as Record<string, Omit<RoomParticipant, 'socketId'>> | undefined) ?? {};
  const participants = Object.entries(participantsById).map(([socketId, participant]) => ({
    ...participant,
    socketId,
    seatId:
      Object.values(occupiedSeats).find((occupant) => occupant.userId === participant.userId)?.seatId ?? null,
  }));
  const lighting = (value.lighting as { preset?: LightingPreset; brightness?: number } | undefined) ?? {};
  const messages = objectValues<RoomChatMessage>(value.messages)
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-120);

  return {
    ...summary,
    id: roomId,
    occupiedCount: Object.keys(occupiedSeats).length,
    viewerCount: participants.length,
    lighting: lighting.preset ?? 'off',
    lightBrightness: lighting.brightness ?? 0,
    seats: generateCinemaSeats(summary.maxSeats),
    occupiedSeats,
    participants,
    playback: value.playback as RoomFullState['playback'],
    messages,
    ended: value.ended === true,
  };
}

const allowedReactions = ['👏', '😂', '😱', '❤️', '🍿', '🔥'];

class FirebaseRoomSocket implements RoomSocket {
  readonly id: string;
  private readonly uid: string;
  private readonly roomPath: string;
  private readonly handlers = new Map<keyof RoomEventHandlers, Set<(...args: unknown[]) => void>>();
  private roomState: RoomFullState | null = null;
  private joined = false;
  private intentionalLeave = false;
  private initialSnapshotReceived = false;
  private previousTyping: Record<string, { username: string; isTyping: boolean }> = {};
  private unsubs: Array<() => void> = [];

  constructor(roomId: string, identity: RoomIdentity) {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Guest sign-in is still starting. Try entering the room again.');
    this.uid = uid;
    this.id = this.uid;
    this.roomPath = `rooms/${roomId}`;
    this.identity = {
      username: sanitizeChatInput(identity.username, 32) || 'Guest',
      avatarKey: identity.avatarKey,
    };
  }

  private readonly identity: RoomIdentity;

  on<K extends keyof RoomEventHandlers>(event: K, handler: RoomEventHandlers[K]): this {
    let listeners = this.handlers.get(event);
    if (!listeners) {
      listeners = new Set();
      this.handlers.set(event, listeners);
    }
    listeners.add(handler as (...args: unknown[]) => void);
    return this;
  }

  off<K extends keyof RoomEventHandlers>(event: K, handler: RoomEventHandlers[K]): this {
    this.handlers.get(event)?.delete(handler as (...args: unknown[]) => void);
    return this;
  }

  private dispatch<K extends keyof RoomEventHandlers>(event: K, ...args: Parameters<RoomEventHandlers[K]>): void {
    for (const listener of this.handlers.get(event) ?? []) listener(...args);
  }

  connect(): void {
    const roomRef = ref(realtimeDb, this.roomPath);
    this.unsubs.push(
      onValue(
        roomRef,
        (snapshot) => {
          if (!snapshot.exists()) {
            if (this.initialSnapshotReceived) {
              this.dispatch('room:error', { message: 'This room no longer exists.' });
            }
            this.initialSnapshotReceived = true;
            if (!this.joined) this.dispatch('connect');
            return;
          }
          const nextState = makeRoomState(snapshot.key ?? '', snapshot.val() as Record<string, unknown>);
          if (!nextState) return;
          const hadRoomState = this.roomState !== null;
          const previousMessages = new Set(this.roomState?.messages.map((message) => message.id) ?? []);
          this.roomState = nextState;
          this.dispatch('room:state', nextState);
          for (const message of nextState.messages) {
            if (hadRoomState && !previousMessages.has(message.id) && message.userId !== this.uid) {
              this.dispatch('chat:message', message);
            }
          }

          if (this.joined && !nextState.participants.some((participant) => participant.socketId === this.id)) {
            this.joined = false;
            if (!this.intentionalLeave) {
              this.dispatch('room:kicked', { reason: 'Removed by the theater host.' });
            }
          }
          if (!this.initialSnapshotReceived) {
            this.initialSnapshotReceived = true;
            this.dispatch('connect');
          }
        },
        (error) => this.dispatch('room:error', { message: error.message }),
      ),
    );
  }

  disconnect(): void {
    this.intentionalLeave = true;
    this.joined = false;
    for (const unsubscribe of this.unsubs) unsubscribe();
    this.unsubs = [];
    void this.leaveRoom();
  }

  emit<K extends RoomCommand>(event: K, ...args: RoomCommandArguments[K]): void {
    const payload = args[0] as unknown as Record<string, unknown> | undefined;
    const callback = args[1] as ((result: JoinResult | SeatClaimResult) => void) | undefined;
    const task = this.runCommand(event, payload, callback);
    void task.catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Firebase room operation failed.';
      this.dispatch('room:error', { message });
    });
  }

  private async runCommand(
    event: RoomCommand,
    payload: Record<string, unknown> | undefined,
    callback: ((result: JoinResult | SeatClaimResult) => void) | undefined,
  ): Promise<void> {
    switch (event) {
      case 'room:join':
        await this.joinRoom(payload as unknown as JoinPayload, callback as ((result: JoinResult) => void) | undefined);
        break;
      case 'room:leave':
        this.intentionalLeave = true;
        this.joined = false;
        await this.leaveRoom();
        break;
      case 'seat:claim':
        await this.claimSeat(String(payload?.seatId ?? ''), callback as ((result: SeatClaimResult) => void) | undefined);
        break;
      case 'seat:release':
        await this.releaseSeat();
        break;
      case 'playback:update':
        await this.updatePlayback(payload);
        break;
      case 'lighting:update':
        await this.updateLighting(payload);
        break;
      case 'chat:send':
        await this.sendChat(String(payload?.text ?? ''));
        break;
      case 'chat:typing':
        await this.setTyping(payload?.isTyping === true);
        break;
      case 'reaction:send':
        await this.sendReaction(String(payload?.emoji ?? ''));
        break;
      case 'voice:state':
        await this.updateVoice(payload);
        break;
      case 'webrtc:offer':
      case 'webrtc:answer':
      case 'webrtc:ice':
        await this.sendSignal(event, payload);
        break;
      case 'host:mute':
        await this.muteParticipant(String(payload?.targetUserId ?? ''));
        break;
      case 'host:kick':
        await this.kickParticipant(String(payload?.targetUserId ?? ''));
        break;
      case 'host:transfer':
        await this.transferHost(String(payload?.targetUserId ?? ''));
        break;
      case 'host:end':
        await update(ref(realtimeDb, this.roomPath), { ended: true, 'playback/isPlaying': false });
        break;
    }
  }

  private async joinRoom(payload: JoinPayload, callback?: (result: JoinResult) => void): Promise<void> {
    if (payload.roomId !== this.roomPath.slice('rooms/'.length) || payload.userId !== this.uid) {
      callback?.({ ok: false, error: 'Invalid room identity.' });
      return;
    }
    const participantRef = ref(realtimeDb, `${this.roomPath}/participants/${this.id}`);
    await onDisconnect(participantRef).remove();
    await onDisconnect(ref(realtimeDb, `${this.roomPath}/typing/${this.uid}`)).remove();
    const existingSeat = Object.values(this.roomState?.occupiedSeats ?? {}).find(
      (seat) => seat.userId === this.uid,
    );
    const isHost = this.roomState?.hostUserId === this.uid;
    await set(participantRef, {
      userId: this.uid,
      username: this.identity.username,
      avatarKey: this.identity.avatarKey,
      isHost,
      seatId: existingSeat?.seatId ?? null,
      isMuted: false,
      isSpeaking: false,
      hasVideo: false,
    });
    this.joined = true;
    this.listenToRoomSignals();
    const snapshot = await get(ref(realtimeDb, this.roomPath));
    const state = snapshot.exists()
      ? makeRoomState(snapshot.key ?? '', snapshot.val() as Record<string, unknown>)
      : null;
    if (!state || state.ended) {
      callback?.({ ok: false, error: 'Theater room unavailable or ended.' });
      return;
    }
    this.roomState = state;
    callback?.({ ok: true, state });
  }

  private async leaveRoom(): Promise<void> {
    await this.setTyping(false).catch(() => undefined);
    const occupied = this.roomState?.occupiedSeats ?? {};
    const updates: Record<string, null> = {
      [`${this.roomPath}/participants/${this.id}`]: null,
    };
    for (const [seatId, seat] of Object.entries(occupied)) {
      if (seat.userId === this.uid) updates[`${this.roomPath}/occupiedSeats/${seatId}`] = null;
    }
    await update(ref(realtimeDb), updates).catch((error: unknown) => {
      this.dispatch('room:error', {
        message: error instanceof Error ? error.message : 'Could not leave the Firebase room cleanly.',
      });
    });
  }

  private async claimSeat(seatId: string, callback?: (result: SeatClaimResult) => void): Promise<void> {
    const state = this.roomState;
    const seat = state?.seats.find((item) => item.seatId === seatId);
    if (!state || !seat || !this.joined) {
      callback?.({ ok: false, reason: 'not_in_room' });
      return;
    }
    const participant = state.participants.find((item) => item.socketId === this.id);
    if (!participant) {
      callback?.({ ok: false, reason: 'not_in_room' });
      return;
    }
    const occupant: SeatOccupant = {
      seatId,
      userId: this.uid,
      username: participant.username,
      avatarKey: participant.avatarKey,
      isMuted: participant.isMuted,
      isSpeaking: participant.isSpeaking,
      claimedAt: Date.now(),
    };
    const seatRef = ref(realtimeDb, `${this.roomPath}/occupiedSeats/${seatId}`);
    const result = await runTransaction(seatRef, (current) => {
      if (current === null || (current as SeatOccupant).userId === this.uid) return occupant;
      return;
    });
    if (!result.committed) {
      callback?.({ ok: false, reason: 'seat_occupied' });
      return;
    }
    await onDisconnect(seatRef).remove();
    for (const [previousSeatId, current] of Object.entries(state.occupiedSeats)) {
      if (previousSeatId !== seatId && current.userId === this.uid) {
        await remove(ref(realtimeDb, `${this.roomPath}/occupiedSeats/${previousSeatId}`));
      }
    }
    callback?.({ ok: true });
  }

  private async releaseSeat(): Promise<void> {
    for (const [seatId, occupant] of Object.entries(this.roomState?.occupiedSeats ?? {})) {
      if (occupant.userId === this.uid) {
        await remove(ref(realtimeDb, `${this.roomPath}/occupiedSeats/${seatId}`));
      }
    }
  }

  private async updatePlayback(payload: Record<string, unknown> | undefined): Promise<void> {
    if (!this.roomState) return;
    const wasPlaying = this.roomState.playback.isPlaying;
    const isPlaying = payload?.isPlaying === true;
    await set(ref(realtimeDb, `${this.roomPath}/playback`), {
      isPlaying,
      currentTime: Math.max(0, Number(payload?.currentTime) || 0),
      playbackRate: Math.max(0.25, Math.min(2, Number(payload?.playbackRate) || 1)),
      updatedAtServerMs: Date.now(),
      updatedBy: this.identity.username,
    });
    if (!wasPlaying && isPlaying && this.roomState.lighting === 'on') {
      await set(ref(realtimeDb, `${this.roomPath}/lighting`), {
        preset: 'cinema',
        brightness: LIGHTING_PRESET_BRIGHTNESS.cinema,
      });
    }
  }

  private async updateLighting(payload: Record<string, unknown> | undefined): Promise<void> {
    const preset = payload?.lighting;
    if (preset !== 'on' && preset !== 'dim' && preset !== 'cinema' && preset !== 'off') return;
    const brightness = Math.max(0, Math.min(1, Number(payload?.brightness) || 0));
    await set(ref(realtimeDb, `${this.roomPath}/lighting`), { preset, brightness });
  }

  private async sendChat(rawText: string): Promise<void> {
    const text = filterProfanity(sanitizeChatInput(rawText, 320));
    if (!text || !this.roomState) return;
    const participant = this.roomState.participants.find((item) => item.socketId === this.id);
    if (!participant) return;
    const message: RoomChatMessage = {
      id: push(ref(realtimeDb, `${this.roomPath}/messages`)).key ?? `msg-${Date.now()}`,
      userId: this.uid,
      username: participant.username,
      avatarKey: participant.avatarKey,
      text,
      timestamp: Date.now(),
      mentions: extractMentions(text),
    };
    await set(ref(realtimeDb, `${this.roomPath}/messages/${message.id}`), message);
  }

  private async setTyping(isTyping: boolean): Promise<void> {
    const participant = this.roomState?.participants.find((item) => item.socketId === this.id);
    if (!participant) return;
    const typingRef = ref(realtimeDb, `${this.roomPath}/typing/${this.uid}`);
    if (isTyping) {
      await set(typingRef, { username: participant.username, isTyping: true });
    } else {
      await remove(typingRef);
    }
  }

  private listenToRoomSignals(): void {
    const typingRef = ref(realtimeDb, `${this.roomPath}/typing`);
    this.unsubs.push(
      onValue(typingRef, (snapshot) => {
        const typing = (snapshot.val() as Record<string, { username?: string; isTyping?: boolean }> | null) ?? {};
        for (const userId of new Set([...Object.keys(this.previousTyping), ...Object.keys(typing)])) {
          if (userId === this.uid) continue;
          const next = typing[userId];
          const previous = this.previousTyping[userId];
          if (next?.isTyping !== previous?.isTyping || next?.username !== previous?.username) {
            this.dispatch('chat:typing', {
              userId,
              username: next?.username ?? previous?.username ?? 'Guest',
              isTyping: next?.isTyping === true,
            });
          }
        }
        this.previousTyping = Object.fromEntries(
          Object.entries(typing).map(([uid, entry]) => [
            uid,
            { username: entry.username ?? 'Guest', isTyping: entry.isTyping === true },
          ]),
        );
      }),
    );
    this.unsubs.push(
      onChildAdded(ref(realtimeDb, `${this.roomPath}/reactions`), (snapshot) => {
        const reaction = snapshot.val() as FloatingReaction | null;
        if (reaction && reaction.createdAt >= Date.now() - 3000) this.dispatch('reaction:new', reaction);
      }),
    );
    this.unsubs.push(
      onChildAdded(ref(realtimeDb, `${this.roomPath}/signals/${this.id}`), (snapshot) => {
        const signal = snapshot.val() as {
          type?: 'offer' | 'answer' | 'ice';
          fromSocketId?: string;
          payload?: RTCSessionDescriptionInit | RTCIceCandidateInit;
        } | null;
        if (signal?.type && signal.fromSocketId && signal.payload) {
          if (signal.type === 'offer') {
            this.dispatch('webrtc:offer', {
              fromSocketId: signal.fromSocketId,
              sdp: signal.payload as RTCSessionDescriptionInit,
            });
          } else if (signal.type === 'answer') {
            this.dispatch('webrtc:answer', {
              fromSocketId: signal.fromSocketId,
              sdp: signal.payload as RTCSessionDescriptionInit,
            });
          } else {
            this.dispatch('webrtc:ice', {
              fromSocketId: signal.fromSocketId,
              candidate: signal.payload as RTCIceCandidateInit,
            });
          }
        }
        if (snapshot.key) void remove(child(ref(realtimeDb, `${this.roomPath}/signals/${this.id}`), snapshot.key));
      }),
    );
  }

  private async sendReaction(emoji: string): Promise<void> {
    if (!allowedReactions.includes(emoji) || !this.roomState) return;
    const participant = this.roomState.participants.find((item) => item.socketId === this.id);
    if (!participant) return;
    const reactionRef = push(ref(realtimeDb, `${this.roomPath}/reactions`));
    const reaction: FloatingReaction = {
      id: reactionRef.key ?? `rx-${Date.now()}`,
      emoji,
      userId: this.uid,
      username: participant.username,
      seatId: participant.seatId,
      createdAt: Date.now(),
    };
    await set(reactionRef, reaction);
    window.setTimeout(() => {
      void remove(reactionRef).catch((error: unknown) =>
        this.dispatch('room:error', {
          message: error instanceof Error ? error.message : 'Could not clear the room reaction.',
        }),
      );
    }, 3500);
  }

  private async updateVoice(payload: Record<string, unknown> | undefined): Promise<void> {
    const participant = this.roomState?.participants.find((item) => item.socketId === this.id);
    if (!participant) return;
    const updates: Record<string, unknown> = {};
    if (typeof payload?.isMuted === 'boolean') updates.isMuted = payload.isMuted;
    if (typeof payload?.isSpeaking === 'boolean') updates.isSpeaking = payload.isSpeaking;
    if (typeof payload?.hasVideo === 'boolean') updates.hasVideo = payload.hasVideo;
    await update(ref(realtimeDb, `${this.roomPath}/participants/${this.id}`), updates);
    for (const [seatId, occupant] of Object.entries(this.roomState?.occupiedSeats ?? {})) {
      if (occupant.userId === this.uid) {
        await update(ref(realtimeDb, `${this.roomPath}/occupiedSeats/${seatId}`), {
          ...(typeof payload?.isMuted === 'boolean' ? { isMuted: payload.isMuted } : {}),
          ...(typeof payload?.isSpeaking === 'boolean' ? { isSpeaking: payload.isSpeaking } : {}),
        });
      }
    }
  }

  private async sendSignal(
    event: 'webrtc:offer' | 'webrtc:answer' | 'webrtc:ice',
    payload: Record<string, unknown> | undefined,
  ): Promise<void> {
    const target = String(payload?.targetSocketId ?? '');
    if (!target || !this.roomState?.participants.some((participant) => participant.socketId === target)) return;
    const type = event === 'webrtc:offer' ? 'offer' : event === 'webrtc:answer' ? 'answer' : 'ice';
    const signalRef = push(ref(realtimeDb, `${this.roomPath}/signals/${target}`));
    const rawPayload = event === 'webrtc:ice' ? payload?.candidate : payload?.sdp;
    const signalPayload =
      type === 'ice'
        ? (() => {
            const candidate = rawPayload as RTCIceCandidateInit;
            return {
              candidate: candidate.candidate,
              sdpMid: candidate.sdpMid ?? null,
              sdpMLineIndex: candidate.sdpMLineIndex ?? null,
              usernameFragment: candidate.usernameFragment ?? null,
            };
          })()
        : (() => {
            const description = rawPayload as RTCSessionDescriptionInit;
            return { type: description.type, sdp: description.sdp };
          })();
    await set(signalRef, {
      type,
      fromSocketId: this.id,
      fromUserId: this.uid,
      payload: signalPayload,
    });
  }

  private async muteParticipant(targetUserId: string): Promise<void> {
    const target = this.roomState?.participants.find((participant) => participant.userId === targetUserId);
    if (!target) return;
    await update(ref(realtimeDb, `${this.roomPath}/participants/${target.socketId}`), {
      isMuted: true,
      isSpeaking: false,
    });
    if (target.seatId) {
      await update(ref(realtimeDb, `${this.roomPath}/occupiedSeats/${target.seatId}`), {
        isMuted: true,
        isSpeaking: false,
      });
    }
  }

  private async kickParticipant(targetUserId: string): Promise<void> {
    if (targetUserId === this.uid || !this.roomState) return;
    const updates: Record<string, null> = {};
    for (const participant of this.roomState.participants) {
      if (participant.userId === targetUserId) {
        updates[`${this.roomPath}/participants/${participant.socketId}`] = null;
      }
    }
    for (const [seatId, occupant] of Object.entries(this.roomState.occupiedSeats)) {
      if (occupant.userId === targetUserId) updates[`${this.roomPath}/occupiedSeats/${seatId}`] = null;
    }
    await update(ref(realtimeDb), updates);
  }

  private async transferHost(targetUserId: string): Promise<void> {
    await callable<{ roomId: string; targetUserId: string }, { ok: boolean }>('transferWatchRoomHost')({
      roomId: this.roomPath.slice('rooms/'.length),
      targetUserId,
    });
  }
}

export function createRoomSocket(
  roomId: string,
  identity: RoomIdentity,
  backend: 'firebase' | 'local' | 'supabase' = 'firebase',
): RoomSocket {
  if (backend === 'supabase') {
    return new SupabaseRoomSocket(roomId, getSupabaseGuestId(), identity) as unknown as RoomSocket;
  }
  if (backend === 'local') {
    return new LocalRoomSocket(roomId, identity);
  }
  return new FirebaseRoomSocket(roomId, identity);
}

/**
 * Lazily loads socket.io-client so the Express-backed room transport is only
 * bundled when it is actually used.
 */
export async function enableLocalRoomSocket(): Promise<boolean> {
  if (localSocketFactory) return true;
  try {
    const { io } = await import('socket.io-client');
    localSocketFactory = (roomId: string) => {
      const socket = io(API_BASE_URL || window.location.origin, {
        transports: ['websocket', 'polling'],
        autoConnect: false,
      });
      // The local server keys rooms by room id; the page emits it on every command.
      void roomId;
      return socket as unknown as LocalSocket;
    };
    return true;
  } catch {
    return false;
  }
}
