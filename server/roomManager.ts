import bcrypt from 'bcryptjs';
import {
  AvatarKey,
  LightingPreset,
  MovieItem,
  PlaybackControlMode,
  RoomChatMessage,
  RoomFullState,
  RoomParticipant,
  RoomPlaybackState,
  RoomSummary,
  SeatOccupant,
  SeatPosition3D,
  StreamSourceType,
} from '../src/types/allflix';
import {
  LIGHTING_PRESET_BRIGHTNESS,
  claimSeatAtomic,
  extractMentions,
  filterProfanity,
  generateCinemaSeats,
  generateRoomCode,
  releaseSeatForUser,
  sanitizeChatInput,
} from '../src/utils/cinemaLogic';
import { CATALOG_MOVIES } from '../src/data/catalog';

interface InternalRoom {
  id: string;
  name: string;
  code: string;
  movieId: string;
  movieTitle: string;
  moviePosterUrl: string;
  youtubeId: string;
  streamType?: StreamSourceType;
  hlsUrl?: string;
  mp4Url?: string;
  embedUrl?: string;
  isLiveChannel?: boolean;
  hostUserId: string;
  hostName: string;
  isPrivate: boolean;
  passwordHash: string | null;
  maxSeats: number;
  playbackControl: PlaybackControlMode;
  lighting: LightingPreset;
  lightBrightness: number;
  createdAt: number;
  seats: SeatPosition3D[];
  occupiedSeats: Record<string, SeatOccupant>;
  participants: Map<string, RoomParticipant>;
  playback: RoomPlaybackState;
  messages: RoomChatMessage[];
  ended: boolean;
}

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();
  private codeToRoomId = new Map<string, string>();
  private socketToRoom = new Map<string, { roomId: string; userId: string }>();

  constructor() {
    this.seedInitialPublicRoom();
  }

  private seedInitialPublicRoom(): void {
    const featured = CATALOG_MOVIES[0];
    const roomId = 'premiere-eclipse';
    const code = 'FLIX26';
    const seats = generateCinemaSeats(64);
    const room: InternalRoom = {
      id: roomId,
      name: `Midnight Theater: ${featured.title}`,
      code,
      movieId: featured.id,
      movieTitle: featured.title,
      moviePosterUrl: featured.posterUrl,
      youtubeId: featured.youtubeId,
      streamType:
        featured.streamType ??
        (featured.hlsUrl ? 'hls' : featured.mp4Url ? 'mp4' : featured.embedUrl ? 'embed' : 'youtube'),
      hlsUrl: featured.hlsUrl,
      mp4Url: featured.mp4Url,
      embedUrl: featured.embedUrl,
      isLiveChannel: featured.isLiveChannel,
      hostUserId: 'host-cinema-official',
      hostName: 'AllFlix Theater Host',
      isPrivate: false,
      passwordHash: null,
      maxSeats: 64,
      playbackControl: 'everyone',
      lighting: 'off',
      lightBrightness: LIGHTING_PRESET_BRIGHTNESS.off,
      createdAt: Date.now(),
      seats,
      occupiedSeats: {},
      participants: new Map(),
      playback: {
        isPlaying: false,
        currentTime: 0,
        playbackRate: 1,
        updatedAtServerMs: Date.now(),
        updatedBy: 'host-cinema-official',
      },
      messages: [
        {
          id: 'welcome-seed',
          userId: 'system',
          username: 'Theater Concierge',
          avatarKey: 'amber',
          text: 'Welcome to Theater 1. Pick any open seat in the 3D hall to take your spot.',
          timestamp: Date.now(),
          mentions: [],
          system: true,
        },
      ],
      ended: false,
    };
    this.rooms.set(roomId, room);
    this.codeToRoomId.set(code, roomId);
  }

  async createRoom(input: {
    name: string;
    movieId: string;
    movie?: MovieItem;
    hostUserId: string;
    hostName: string;
    isPrivate: boolean;
    password?: string;
    maxSeats: number;
    playbackControl: PlaybackControlMode;
  }): Promise<RoomSummary> {
    const movie = input.movie ?? CATALOG_MOVIES.find((m) => m.id === input.movieId) ?? CATALOG_MOVIES[0];
    const cleanName = sanitizeChatInput(input.name, 64) || `${movie.title} Screening`;
    const cleanHostName = sanitizeChatInput(input.hostName, 32) || 'Host';
    const maxSeats = Math.max(8, Math.min(100, Number(input.maxSeats) || 64));

    let code = generateRoomCode();
    while (this.codeToRoomId.has(code)) {
      code = generateRoomCode();
    }

    const id = `room-${code.toLowerCase()}-${Date.now().toString(36)}`;
    const trimmedPass = (input.password ?? '').trim();
    const passwordHash = trimmedPass ? await bcrypt.hash(trimmedPass, 10) : null;

    const room: InternalRoom = {
      id,
      name: cleanName,
      code,
      movieId: movie.id,
      movieTitle: movie.title,
      moviePosterUrl: movie.posterUrl,
      youtubeId: movie.youtubeId,
      streamType:
        movie.streamType ??
        (movie.hlsUrl ? 'hls' : movie.mp4Url ? 'mp4' : movie.embedUrl ? 'embed' : 'youtube'),
      hlsUrl: movie.hlsUrl,
      mp4Url: movie.mp4Url,
      embedUrl: movie.embedUrl,
      isLiveChannel: movie.isLiveChannel,
      hostUserId: input.hostUserId,
      hostName: cleanHostName,
      isPrivate: Boolean(input.isPrivate),
      passwordHash,
      maxSeats,
      playbackControl: input.playbackControl === 'host' ? 'host' : 'everyone',
      lighting: 'off',
      lightBrightness: LIGHTING_PRESET_BRIGHTNESS.off,
      createdAt: Date.now(),
      seats: generateCinemaSeats(maxSeats),
      occupiedSeats: {},
      participants: new Map(),
      playback: {
        isPlaying: false,
        currentTime: 0,
        playbackRate: 1,
        updatedAtServerMs: Date.now(),
        updatedBy: input.hostUserId,
      },
      messages: [
        {
          id: `sys-${Date.now()}`,
          userId: 'system',
          username: 'Theater Concierge',
          avatarKey: 'amber',
          text: `${cleanHostName} opened "${cleanName}". Choose a seat in the hall!`,
          timestamp: Date.now(),
          mentions: [],
          system: true,
        },
      ],
      ended: false,
    };

    this.rooms.set(id, room);
    this.codeToRoomId.set(code, id);
    return this.toSummary(room);
  }

  listPublicRooms(): RoomSummary[] {
    const list: RoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (!room.isPrivate && !room.ended) {
        list.push(this.toSummary(room));
      }
    }
    return list.sort((a, b) => b.viewerCount - a.viewerCount || b.createdAt - a.createdAt);
  }

  findByCode(code: string): RoomSummary | null {
    const id = this.codeToRoomId.get(code.trim().toUpperCase());
    if (!id) return null;
    const room = this.rooms.get(id);
    if (!room || room.ended) return null;
    return this.toSummary(room);
  }

  getRoomSummary(roomId: string): RoomSummary | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    return this.toSummary(room);
  }

  async verifyRoomPassword(roomId: string, password?: string): Promise<boolean> {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    if (!room.passwordHash) return true;
    if (!password) return false;
    return bcrypt.compare(password, room.passwordHash);
  }

  joinParticipant(
    roomId: string,
    socketId: string,
    user: { userId: string; username: string; avatarKey: AvatarKey },
  ): RoomFullState | null {
    const room = this.rooms.get(roomId);
    if (!room || room.ended) return null;

    // Remove stale participant entry for same userId or socketId (idempotency on reconnect)
    for (const [sid, p] of room.participants.entries()) {
      if (p.userId === user.userId || sid === socketId) {
        room.participants.delete(sid);
      }
    }

    // If seeded room has placeholder host and first real user joins without active host, keep seeded or assign if creator
    const isHost = room.hostUserId === user.userId || room.participants.size === 0 && room.hostUserId === 'host-cinema-official';
    if (isHost && room.hostUserId === 'host-cinema-official') {
      room.hostUserId = user.userId;
      room.hostName = user.username;
    }

    const existingSeat = Object.values(room.occupiedSeats).find((s) => s.userId === user.userId);
    const participant: RoomParticipant = {
      socketId,
      userId: user.userId,
      username: sanitizeChatInput(user.username, 32) || 'Guest',
      avatarKey: user.avatarKey,
      isHost: room.hostUserId === user.userId,
      seatId: existingSeat?.seatId ?? null,
      isMuted: false,
      isSpeaking: false,
      hasVideo: false,
    };

    room.participants.set(socketId, participant);
    this.socketToRoom.set(socketId, { roomId, userId: user.userId });
    return this.toFullState(room);
  }

  leaveSocket(socketId: string): { roomId: string; userId: string; state: RoomFullState | null; releasedSeatId: string | null } | null {
    const meta = this.socketToRoom.get(socketId);
    if (!meta) return null;
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(meta.roomId);
    if (!room) return { roomId: meta.roomId, userId: meta.userId, state: null, releasedSeatId: null };

    room.participants.delete(socketId);
    const { releasedSeatId, occupiedSeats } = releaseSeatForUser(room.occupiedSeats, meta.userId);
    room.occupiedSeats = occupiedSeats;

    // Transfer host automatically if host left and others remain
    if (room.hostUserId === meta.userId && room.participants.size > 0) {
      const nextHost = room.participants.values().next().value as RoomParticipant;
      nextHost.isHost = true;
      room.hostUserId = nextHost.userId;
      room.hostName = nextHost.username;
    }

    return {
      roomId: room.id,
      userId: meta.userId,
      state: this.toFullState(room),
      releasedSeatId,
    };
  }

  claimSeat(
    roomId: string,
    socketId: string,
    seatId: string,
  ): { ok: boolean; reason?: string; state?: RoomFullState } {
    const room = this.rooms.get(roomId);
    if (!room || room.ended) return { ok: false, reason: 'room_not_found' };
    const participant = room.participants.get(socketId);
    if (!participant) return { ok: false, reason: 'not_in_room' };

    const result = claimSeatAtomic(room.seats, room.occupiedSeats, seatId, {
      userId: participant.userId,
      username: participant.username,
      avatarKey: participant.avatarKey,
    });

    if (!result.ok) {
      return { ok: false, reason: result.reason };
    }

    room.occupiedSeats = result.occupiedSeats;
    participant.seatId = seatId;
    return { ok: true, state: this.toFullState(room) };
  }

  releaseSeat(roomId: string, socketId: string): RoomFullState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const participant = room.participants.get(socketId);
    if (!participant) return null;

    const { occupiedSeats } = releaseSeatForUser(room.occupiedSeats, participant.userId);
    room.occupiedSeats = occupiedSeats;
    participant.seatId = null;
    return this.toFullState(room);
  }

  updatePlayback(
    roomId: string,
    socketId: string,
    patch: { isPlaying: boolean; currentTime: number; playbackRate?: number },
  ): { ok: boolean; autoDimmed?: boolean; state?: RoomFullState } {
    const room = this.rooms.get(roomId);
    if (!room || room.ended) return { ok: false };
    const participant = room.participants.get(socketId);
    if (!participant) return { ok: false };

    if (room.playbackControl === 'host' && !participant.isHost) {
      return { ok: false };
    }

    const wasPlaying = room.playback.isPlaying;
    room.playback = {
      isPlaying: Boolean(patch.isPlaying),
      currentTime: Math.max(0, Number(patch.currentTime) || 0),
      playbackRate: Math.max(0.25, Math.min(2, Number(patch.playbackRate) || 1)),
      updatedAtServerMs: Date.now(),
      updatedBy: participant.username,
    };

    // Auto-dim theater lights when the movie starts playing; raise gently when paused near start/end
    let autoDimmed = false;
    if (!wasPlaying && room.playback.isPlaying && room.lighting === 'on') {
      room.lighting = 'cinema';
      room.lightBrightness = LIGHTING_PRESET_BRIGHTNESS.cinema;
      autoDimmed = true;
    }

    return { ok: true, autoDimmed, state: this.toFullState(room) };
  }

  updateLighting(
    roomId: string,
    socketId: string,
    lighting: LightingPreset,
    brightness?: number,
  ): { ok: boolean; state?: RoomFullState } {
    const room = this.rooms.get(roomId);
    if (!room || room.ended) return { ok: false };
    const participant = room.participants.get(socketId);
    if (!participant) return { ok: false };
    if (room.playbackControl === 'host' && !participant.isHost) return { ok: false };
    if (!['on', 'dim', 'cinema', 'off'].includes(lighting)) return { ok: false };

    room.lighting = lighting;
    room.lightBrightness =
      typeof brightness === 'number' && Number.isFinite(brightness)
        ? Math.max(0, Math.min(1, brightness))
        : LIGHTING_PRESET_BRIGHTNESS[lighting];
    return { ok: true, state: this.toFullState(room) };
  }

  addChatMessage(roomId: string, socketId: string, rawText: string): RoomChatMessage | null {
    const room = this.rooms.get(roomId);
    if (!room || room.ended) return null;
    const participant = room.participants.get(socketId);
    if (!participant) return null;

    const sanitized = filterProfanity(sanitizeChatInput(rawText, 320));
    if (!sanitized) return null;

    const msg: RoomChatMessage = {
      id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      userId: participant.userId,
      username: participant.username,
      avatarKey: participant.avatarKey,
      text: sanitized,
      timestamp: Date.now(),
      mentions: extractMentions(sanitized),
    };

    room.messages.push(msg);
    if (room.messages.length > 120) {
      room.messages = room.messages.slice(-120);
    }
    return msg;
  }

  updateVoiceState(
    roomId: string,
    socketId: string,
    voice: { isMuted?: boolean; isSpeaking?: boolean; hasVideo?: boolean },
  ): RoomFullState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const participant = room.participants.get(socketId);
    if (!participant) return null;

    if (typeof voice.isMuted === 'boolean') participant.isMuted = voice.isMuted;
    if (typeof voice.isSpeaking === 'boolean') participant.isSpeaking = voice.isSpeaking;
    if (typeof voice.hasVideo === 'boolean') participant.hasVideo = voice.hasVideo;

    if (participant.seatId && room.occupiedSeats[participant.seatId]) {
      room.occupiedSeats[participant.seatId].isMuted = participant.isMuted;
      room.occupiedSeats[participant.seatId].isSpeaking = participant.isSpeaking;
    }

    return this.toFullState(room);
  }

  hostMuteUser(roomId: string, hostSocketId: string, targetUserId: string): RoomFullState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const host = room.participants.get(hostSocketId);
    if (!host || !host.isHost) return null;

    for (const p of room.participants.values()) {
      if (p.userId === targetUserId) {
        p.isMuted = true;
        p.isSpeaking = false;
        if (p.seatId && room.occupiedSeats[p.seatId]) {
          room.occupiedSeats[p.seatId].isMuted = true;
          room.occupiedSeats[p.seatId].isSpeaking = false;
        }
      }
    }
    return this.toFullState(room);
  }

  hostKickUser(roomId: string, hostSocketId: string, targetUserId: string): { targetSocketId: string | null; state: RoomFullState | null } {
    const room = this.rooms.get(roomId);
    if (!room) return { targetSocketId: null, state: null };
    const host = room.participants.get(hostSocketId);
    if (!host || !host.isHost || host.userId === targetUserId) {
      return { targetSocketId: null, state: null };
    }

    let targetSocketId: string | null = null;
    for (const [sid, p] of room.participants.entries()) {
      if (p.userId === targetUserId) {
        targetSocketId = sid;
        room.participants.delete(sid);
        this.socketToRoom.delete(sid);
      }
    }

    const { occupiedSeats } = releaseSeatForUser(room.occupiedSeats, targetUserId);
    room.occupiedSeats = occupiedSeats;

    return { targetSocketId, state: this.toFullState(room) };
  }

  hostTransfer(roomId: string, hostSocketId: string, targetUserId: string): RoomFullState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const host = room.participants.get(hostSocketId);
    if (!host || !host.isHost) return null;

    let foundTarget: RoomParticipant | null = null;
    for (const p of room.participants.values()) {
      if (p.userId === targetUserId) foundTarget = p;
    }
    if (!foundTarget) return null;

    host.isHost = false;
    foundTarget.isHost = true;
    room.hostUserId = foundTarget.userId;
    room.hostName = foundTarget.username;
    return this.toFullState(room);
  }

  hostEndRoom(roomId: string, hostSocketId: string): RoomFullState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const host = room.participants.get(hostSocketId);
    if (!host || !host.isHost) return null;

    room.ended = true;
    room.playback.isPlaying = false;
    return this.toFullState(room);
  }

  getParticipant(roomId: string, socketId: string): RoomParticipant | undefined {
    return this.rooms.get(roomId)?.participants.get(socketId);
  }

  private toSummary(room: InternalRoom): RoomSummary {
    return {
      id: room.id,
      name: room.name,
      code: room.code,
      movieId: room.movieId,
      movieTitle: room.movieTitle,
      moviePosterUrl: room.moviePosterUrl,
      youtubeId: room.youtubeId,
      streamType: room.streamType,
      hlsUrl: room.hlsUrl,
      mp4Url: room.mp4Url,
      embedUrl: room.embedUrl,
      isLiveChannel: room.isLiveChannel,
      hostUserId: room.hostUserId,
      hostName: room.hostName,
      isPrivate: room.isPrivate,
      hasPassword: Boolean(room.passwordHash),
      maxSeats: room.maxSeats,
      occupiedCount: Object.keys(room.occupiedSeats).length,
      viewerCount: room.participants.size,
      playbackControl: room.playbackControl,
      lighting: room.lighting,
      lightBrightness: room.lightBrightness,
      createdAt: room.createdAt,
    };
  }

  private toFullState(room: InternalRoom): RoomFullState {
    return {
      ...this.toSummary(room),
      seats: room.seats,
      occupiedSeats: room.occupiedSeats,
      participants: Array.from(room.participants.values()),
      playback: room.playback,
      messages: room.messages,
      ended: room.ended,
    };
  }
}
