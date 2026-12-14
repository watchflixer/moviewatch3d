/**
 * Supabase-backed room transport.
 *
 * Implements the same `RoomSocket` contract as the Firebase transport, so the
 * room page does not care which backend is behind it. Reads use PostgREST and
 * Realtime; writes go through the SECURITY DEFINER RPCs in
 * `supabase/migrations/*_guest_rpc_api.sql`.
 */
import { getSupabase } from './supabase';
import {
  mapRoomRow,
  SupabaseMessageRow,
  SupabaseParticipantRow,
  SupabaseRoomRow,
} from './supabaseRoomMap';

export { mapRoomRow } from './supabaseRoomMap';
import {
  AvatarKey,
  FloatingReaction,
  LightingPreset,
  PlaybackControlMode,
  RoomChatMessage,
  RoomFullState,
  RoomSummary,
} from '../types/allflix';
import { extractMentions, sanitizeChatInput } from '../utils/cinemaLogic';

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
  'webrtc:ice': (payload: { fromSocketId: string; sdp: RTCIceCandidateInit }) => void;
}

type Handler<K extends keyof RoomEventHandlers> = RoomEventHandlers[K];

/**
 * Room state shared by the socket and the lobby: one room row, its
 * participants and its recent chat.
 */
export async function fetchRoomState(roomId: string): Promise<RoomFullState | null> {
  const supabase = getSupabase();
  const [{ data: room, error: roomError }, { data: participants }, { data: messages }] =
    await Promise.all([
      supabase.from('watch_rooms').select('*').eq('id', roomId).maybeSingle(),
      supabase.from('room_participants').select('*').eq('room_id', roomId),
      supabase
        .from('room_messages')
        .select('*')
        .eq('room_id', roomId)
        .order('created_at', { ascending: false })
        .limit(120),
    ]);

  if (roomError) throw new Error(roomError.message);
  if (!room) return null;

  return mapRoomRow(
    room as SupabaseRoomRow,
    (participants ?? []) as SupabaseParticipantRow[],
    (messages ?? []) as SupabaseMessageRow[],
  );
}

export interface CreateRoomPayload {
  guestId: string;
  name: string;
  hostName: string;
  maxSeats: number;
  playbackControl: PlaybackControlMode;
  movie: {
    id: string;
    title: string;
    posterUrl: string;
    backdropUrl?: string;
    streamType?: string;
    youtubeId?: string;
    hlsUrl?: string;
    mp4Url?: string;
    embedUrl?: string;
    isLiveChannel?: boolean;
  };
}

export async function createRoomInSupabase(payload: CreateRoomPayload): Promise<RoomFullState> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('create_watch_room', {
    p_guest_id: payload.guestId,
    p_name: payload.name,
    p_movie: payload.movie,
    p_host_name: payload.hostName,
    p_max_seats: payload.maxSeats,
    p_playback_control: payload.playbackControl,
  });
  if (error) throw new Error(error.message);

  const row = (Array.isArray(data) ? data[0] : data) as SupabaseRoomRow;
  const state = await fetchRoomState(row.id);
  if (!state) throw new Error('The room was created but could not be loaded.');
  return state;
}

export async function listRoomsFromSupabase(): Promise<RoomSummary[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('watch_rooms')
    .select('*, room_participants(count)')
    .eq('is_private', false)
    .eq('ended', false)
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) throw new Error(error.message);

  return (data ?? []).map((row: Record<string, unknown>) => {
    const room = row as unknown as SupabaseRoomRow;
    const counts = (row.room_participants as { count: number }[] | undefined) ?? [];
    return {
      id: room.id,
      name: room.name,
      code: room.code,
      movieId: room.movie_id,
      movieTitle: room.movie_title,
      moviePosterUrl: room.movie_poster_url,
      youtubeId: room.youtube_id,
      streamType: room.stream_type as RoomSummary['streamType'],
      hostUserId: room.host_id,
      hostName: room.host_name,
      isPrivate: room.is_private,
      hasPassword: room.has_password,
      maxSeats: room.max_seats,
      occupiedCount: 0,
      viewerCount: counts[0]?.count ?? 0,
      playbackControl: room.playback_control as PlaybackControlMode,
      lighting: room.lighting_preset as LightingPreset,
      lightBrightness: room.lighting_brightness,
      createdAt: new Date(room.created_at).getTime(),
    } satisfies RoomSummary;
  });
}

export async function findRoomByCode(code: string): Promise<SupabaseRoomRow | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('join_room_by_code', { p_code: code.trim().toUpperCase() });
  if (error) throw new Error(error.message);
  const rows = (Array.isArray(data) ? data : data ? [data] : []) as SupabaseRoomRow[];
  return rows[0] ?? null;
}

export async function joinRoomInSupabase(
  roomId: string,
  guestId: string,
  username: string,
  avatarKey: string,
): Promise<RoomFullState> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('join_watch_room', {
    p_room_id: roomId,
    p_guest_id: guestId,
    p_username: username,
    p_avatar_key: avatarKey,
  });
  if (error) throw new Error(error.message);
  const state = await fetchRoomState(roomId);
  if (!state) throw new Error('This theater room could not be found or has ended.');
  return state;
}

/**
 * Realtime transport. Room rows, participants and chat are streamed with a
 * single channel so the 3D hall stays in sync for every viewer.
 */
export class SupabaseRoomSocket {
  readonly id: string;
  private handlers = new Map<keyof RoomEventHandlers, Set<(...args: never[]) => void>>();
  private channel: ReturnType<ReturnType<typeof getSupabase>['channel']> | null = null;
  private connected = false;
  private heartbeat: number | null = null;
  private identity: { username: string; avatarKey: AvatarKey };

  constructor(
    private roomId: string,
    private guestId: string,
    identity: { username: string; avatarKey: AvatarKey },
  ) {
    this.id = guestId;
    this.identity = {
      username: sanitizeChatInput(identity.username, 32) || 'Guest',
      avatarKey: identity.avatarKey,
    };
  }

  on<K extends keyof RoomEventHandlers>(event: K, handler: Handler<K>): this {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as (...args: never[]) => void);
    return this;
  }

  off<K extends keyof RoomEventHandlers>(event: K, handler: Handler<K>): this {
    this.handlers.get(event)?.delete(handler as (...args: never[]) => void);
    return this;
  }

  private dispatch<K extends keyof RoomEventHandlers>(event: K, ...args: Parameters<Handler<K>>): void {
    for (const handler of this.handlers.get(event) ?? []) {
      (handler as (...params: unknown[]) => void)(...args);
    }
  }

  private async refreshAndPublish(): Promise<void> {
    try {
      const state = await fetchRoomState(this.roomId);
      if (!state) {
        this.dispatch('room:error', { message: 'This room no longer exists.' });
        return;
      }
      if (state.ended) {
        this.dispatch('room:kicked', { reason: 'The host ended this theater.' });
        return;
      }
      this.dispatch('room:state', state);
    } catch (error) {
      this.dispatch('room:error', {
        message: error instanceof Error ? error.message : 'Could not sync the theater.',
      });
    }
  }

  connect(): void {
    if (this.connected) return;
    this.connected = true;
    const supabase = getSupabase();

    this.channel = supabase
      .channel(`watch-room:${this.roomId}`, { config: { presence: { key: this.guestId } } })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'watch_rooms', filter: `id=eq.${this.roomId}` },
        () => void this.refreshAndPublish(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_participants', filter: `room_id=eq.${this.roomId}` },
        () => void this.refreshAndPublish(),
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${this.roomId}` },
        (payload) => {
          const row = payload.new as SupabaseMessageRow;
          this.dispatch('chat:message', {
            id: row.id,
            userId: row.user_id,
            username: row.username,
            avatarKey: row.avatar_key as AvatarKey,
            text: row.body,
            timestamp: new Date(row.created_at).getTime(),
            mentions: extractMentions(row.body),
            system: row.is_system,
          });
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.dispatch('connect');
          void this.refreshAndPublish();
        }
      });

    // Presence keeps the viewer list fresh even if a row change is missed.
    this.heartbeat = window.setInterval(() => {
      void supabase.rpc('heartbeat_room', { p_room_id: this.roomId, p_guest_id: this.guestId });
    }, 25_000);
  }

  disconnect(): void {
    this.connected = false;
    if (this.heartbeat !== null) {
      window.clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
    if (this.channel) {
      void getSupabase().removeChannel(this.channel);
      this.channel = null;
    }
    void getSupabase().rpc('leave_watch_room', {
      p_room_id: this.roomId,
      p_guest_id: this.guestId,
    });
  }

  emit(event: string, ...args: unknown[]): void {
    const supabase = getSupabase();
    const payload = (args[0] ?? {}) as Record<string, unknown>;
    const callback = typeof args[1] === 'function' ? (args[1] as (result: unknown) => void) : undefined;

    switch (event) {
      case 'seat:claim':
        void supabase
          .rpc('claim_watch_seat', {
            p_room_id: this.roomId,
            p_guest_id: this.guestId,
            p_seat_id: String(payload.seatId ?? ''),
          })
          .then(({ data, error }) => {
            if (error) {
              callback?.({ ok: false, reason: error.message });
              return;
            }
            const status = String(data);
            callback?.(status === 'ok' ? { ok: true } : { ok: false, reason: status });
            if (status === 'ok') void this.refreshAndPublish();
          });
        return;

      case 'seat:release':
        void supabase
          .rpc('claim_watch_seat', {
            p_room_id: this.roomId,
            p_guest_id: this.guestId,
            p_seat_id: 'Z0',
          })
          .then(() => this.refreshAndPublish());
        void supabase
          .rpc('leave_watch_room', { p_room_id: this.roomId, p_guest_id: this.guestId })
          .then(() => this.refreshAndPublish());
        return;

      case 'playback:update':
        void supabase.rpc('update_room_playback', {
          p_room_id: this.roomId,
          p_guest_id: this.guestId,
          p_is_playing: Boolean(payload.isPlaying),
          p_position_seconds: Number(payload.currentTime ?? 0),
          p_rate: Number(payload.playbackRate ?? 1),
        });
        return;

      case 'lighting:update':
        void supabase.rpc('update_room_lighting', {
          p_room_id: this.roomId,
          p_guest_id: this.guestId,
          p_preset: String(payload.lighting ?? 'off'),
          p_brightness: Number(payload.brightness ?? 0),
        });
        return;

      case 'chat:send':
        void supabase
          .rpc('send_room_chat', {
            p_room_id: this.roomId,
            p_guest_id: this.guestId,
            p_body: String(payload.text ?? ''),
          })
          .then(({ error }) => {
            if (error) this.dispatch('room:error', { message: error.message });
          });
        return;

      case 'chat:typing':
        // Typing indicators are ephemeral; broadcast them over presence instead
        // of writing to the database on every keystroke.
        void this.channel?.track({
          typing: Boolean(payload.isTyping),
          username: this.identity.username,
          avatarKey: this.identity.avatarKey,
        });
        return;

      case 'reaction:send':
        this.dispatch('reaction:new', {
          id: `${this.guestId}-${Date.now()}`,
          emoji: String(payload.emoji ?? '🍿'),
          username: this.identity.username,
          userId: this.guestId,
          seatId: null,
          createdAt: Date.now(),
        });
        return;

      case 'voice:state':
        void supabase
          .from('room_participants')
          .update({
            is_muted: Boolean(payload.isMuted),
            is_speaking: Boolean(payload.isSpeaking),
            has_video: Boolean(payload.hasVideo),
          })
          .eq('room_id', this.roomId)
          .eq('user_id', this.guestId)
          .then(() => undefined);
        return;

      default:
        // host:mute / host:kick / host:transfer need server-side authorisation
        // that the guest RPC surface does not expose yet.
        return;
    }
  }
}
