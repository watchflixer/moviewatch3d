/**
 * Pure mapping between Supabase room rows and the RoomFullState the 3D hall
 * renders. Kept free of Vite/env imports so it can be unit tested in Node.
 */
import {
  AvatarKey,
  LightingPreset,
  PlaybackControlMode,
  RoomChatMessage,
  RoomFullState,
  RoomParticipant,
  RoomSummary,
  SeatOccupant,
} from '../types/allflix';
import { extractMentions, generateCinemaSeats } from '../utils/cinemaLogic';

export interface SupabaseRoomRow {
  id: string;
  code: string;
  name: string;
  movie_id: string;
  movie_title: string;
  movie_poster_url: string;
  movie_backdrop_url: string;
  stream_type: string;
  youtube_id: string;
  hls_url: string | null;
  mp4_url: string | null;
  embed_url: string | null;
  is_live_channel: boolean;
  host_id: string;
  host_name: string;
  is_private: boolean;
  has_password: boolean;
  max_seats: number;
  playback_control: string;
  is_playing: boolean;
  position_seconds: number;
  playback_rate: number;
  playback_updated_at: string;
  lighting_preset: string;
  lighting_brightness: number;
  ended: boolean;
  created_at: string;
  expires_at: string;
}

export interface SupabaseParticipantRow {
  room_id: string;
  user_id: string;
  username: string;
  avatar_key: string;
  seat_id: string | null;
  is_host: boolean;
  is_muted: boolean;
  is_speaking: boolean;
  has_video: boolean;
  last_seen: string;
}

export interface SupabaseMessageRow {
  id: string;
  room_id: string;
  user_id: string;
  username: string;
  avatar_key: string;
  body: string;
  is_system: boolean;
  created_at: string;
}

/** Maps a database row to the shape the room UI already understands. */
export function mapRoomRow(
  room: SupabaseRoomRow,
  participants: SupabaseParticipantRow[],
  messages: SupabaseMessageRow[] = [],
): RoomFullState {
  const occupiedSeats: Record<string, SeatOccupant> = {};
  const mappedParticipants: RoomParticipant[] = participants.map((row) => {
    if (row.seat_id) {
      occupiedSeats[row.seat_id] = {
        seatId: row.seat_id,
        userId: row.user_id,
        username: row.username,
        avatarKey: row.avatar_key as AvatarKey,
        isMuted: row.is_muted,
        isSpeaking: row.is_speaking,
        claimedAt: new Date(row.last_seen).getTime(),
      };
    }
    return {
      socketId: row.user_id,
      userId: row.user_id,
      username: row.username,
      avatarKey: row.avatar_key as AvatarKey,
      seatId: row.seat_id,
      isHost: row.is_host,
      isMuted: row.is_muted,
      isSpeaking: row.is_speaking,
      hasVideo: row.has_video,
    };
  });

  return {
    id: room.id,
    name: room.name,
    code: room.code,
    movieId: room.movie_id,
    movieTitle: room.movie_title,
    moviePosterUrl: room.movie_poster_url,
    youtubeId: room.youtube_id,
    streamType: room.stream_type as RoomSummary['streamType'],
    ...(room.hls_url ? { hlsUrl: room.hls_url } : {}),
    ...(room.mp4_url ? { mp4Url: room.mp4_url } : {}),
    ...(room.embed_url ? { embedUrl: room.embed_url } : {}),
    isLiveChannel: room.is_live_channel,
    hostUserId: room.host_id,
    hostName: room.host_name,
    isPrivate: room.is_private,
    hasPassword: room.has_password,
    maxSeats: room.max_seats,
    occupiedCount: Object.keys(occupiedSeats).length,
    viewerCount: participants.length,
    playbackControl: room.playback_control as PlaybackControlMode,
    lighting: room.lighting_preset as LightingPreset,
    lightBrightness: room.lighting_brightness,
    createdAt: new Date(room.created_at).getTime(),
    seats: generateCinemaSeats(room.max_seats),
    occupiedSeats,
    participants: mappedParticipants,
    playback: {
      isPlaying: room.is_playing,
      currentTime: room.position_seconds,
      playbackRate: room.playback_rate,
      updatedAtServerMs: new Date(room.playback_updated_at).getTime(),
      updatedBy: room.host_name,
    },
    messages: messages
      .map<RoomChatMessage>((row) => ({
        id: row.id,
        userId: row.user_id,
        username: row.username,
        avatarKey: row.avatar_key as AvatarKey,
        text: row.body,
        timestamp: new Date(row.created_at).getTime(),
        mentions: extractMentions(row.body),
        system: row.is_system,
      }))
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-120),
    ended: room.ended,
  };
}

