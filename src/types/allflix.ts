export type LanguageCode = 'en' | 'fil';

export type AvatarKey = 'obsidian' | 'crimson' | 'amber' | 'slate' | 'emerald' | 'cobalt';

export interface ViewerProfile {
  id: string;
  ownerId: string;
  name: string;
  avatarKey: AvatarKey;
  isKids: boolean;
  language: LanguageCode;
  updatedAt?: string;
}

export interface CastMember {
  name: string;
  role: string;
  profileUrl?: string;
}

export type StreamSourceType = 'hls' | 'mp4' | 'embed' | 'youtube';

export interface StreamSourceOption {
  label: string;
  type: StreamSourceType;
  url: string;
  quality?: string;
  isLive?: boolean;
}

export interface MovieItem {
  id: string;
  tmdbId?: number;
  mediaType?: 'movie' | 'tv';
  title: string;
  originalTitle?: string;
  tagline: string;
  overview: string;
  year: number;
  releaseDate?: string;
  runtimeMinutes: number;
  rating: number;
  voteCount?: number;
  maturityRating: string;
  status?: string;
  originalLanguage?: string;
  spokenLanguages?: string[];
  productionCompanies?: string[];
  countries?: string[];
  budget?: number;
  revenue?: number;
  directorOrCreator?: string;
  numberOfSeasons?: number;
  numberOfEpisodes?: number;
  genres: string[];
  posterUrl: string;
  backdropUrl: string;
  backdropGallery?: string[];
  youtubeId: string;
  streamType?: StreamSourceType;
  hlsUrl?: string;
  mp4Url?: string;
  embedUrl?: string;
  isLiveChannel?: boolean;
  licenseBadge?: string;
  streamSources?: StreamSourceOption[];
  isVivaFilm?: boolean;
  isTrending?: boolean;
  isTopRated?: boolean;
  cast: CastMember[];
  similarIds: string[];
  similarMovies?: MovieItem[];
  accentHue: string;
}

export interface WatchProgressItem {
  movieId: string;
  title: string;
  posterUrl: string;
  backdropUrl: string;
  currentTime: number;
  duration: number;
  updatedAt: string;
}

export type LightingPreset = 'on' | 'dim' | 'cinema' | 'off';

export type PlaybackControlMode = 'host' | 'everyone';

export interface SeatPosition3D {
  seatId: string;
  rowLabel: string;
  seatNumber: number;
  rowIndex: number;
  colIndex: number;
  x: number;
  y: number;
  z: number;
}

export interface SeatOccupant {
  seatId: string;
  userId: string;
  username: string;
  avatarKey: AvatarKey;
  isSpeaking?: boolean;
  isMuted?: boolean;
  claimedAt: number;
}

export interface RoomParticipant {
  socketId: string;
  userId: string;
  username: string;
  avatarKey: AvatarKey;
  isHost: boolean;
  seatId: string | null;
  isMuted: boolean;
  isSpeaking: boolean;
  hasVideo: boolean;
}

export interface RoomPlaybackState {
  isPlaying: boolean;
  currentTime: number;
  playbackRate: number;
  updatedAtServerMs: number;
  updatedBy: string;
}

export interface RoomChatMessage {
  id: string;
  userId: string;
  username: string;
  avatarKey: AvatarKey;
  text: string;
  timestamp: number;
  mentions: string[];
  system?: boolean;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  userId: string;
  username: string;
  seatId: string | null;
  createdAt: number;
}

export interface RoomSummary {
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
  hasPassword: boolean;
  maxSeats: number;
  occupiedCount: number;
  viewerCount: number;
  playbackControl: PlaybackControlMode;
  lighting: LightingPreset;
  lightBrightness: number;
  createdAt: number;
}

export interface RoomFullState extends RoomSummary {
  seats: SeatPosition3D[];
  occupiedSeats: Record<string, SeatOccupant>;
  participants: RoomParticipant[];
  playback: RoomPlaybackState;
  messages: RoomChatMessage[];
  ended: boolean;
}
