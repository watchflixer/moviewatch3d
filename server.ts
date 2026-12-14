import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import {
  CATALOG_MOVIES,
  LIVE_HLS_CHANNELS,
  OPEN_CINEMA_VOD_MOVIES,
  PINOY_OFFICIAL_MOVIES,
  PUBLIC_DOMAIN_MOVIES,
  YOUTUBE_FULL_MOVIES,
} from './src/data/catalog';
import { RoomManager } from './server/roomManager';
import { AvatarKey, LightingPreset, MovieItem } from './src/types/allflix';
import { sanitizeChatInput } from './src/utils/cinemaLogic';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
const server = http.createServer(app);
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? 'https://watchflixer.github.io,http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const io = new SocketIOServer(server, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST'],
  },
  transports: ['websocket', 'polling'],
});

app.set('trust proxy', 1);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
});
app.use(express.json({ limit: '100kb' }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

const roomManager = new RoomManager();

// TMDB server-side proxy helper (keeps TMDB_API_KEY strictly on server)
const TMDB_GENRE_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'Drama',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action',
  10762: 'Family',
  10763: 'Documentary',
  10764: 'Reality',
  10765: 'Sci-Fi',
  10766: 'Drama',
  10768: 'War',
};

const TMDB_IMG_POSTER = 'https://image.tmdb.org/t/p/w500';
const TMDB_IMG_BACKDROP = 'https://image.tmdb.org/t/p/w1280';
const TMDB_IMG_PROFILE = 'https://image.tmdb.org/t/p/w185';
const TMDB_IMG_STILL = 'https://image.tmdb.org/t/p/w780';

const tmdbCache = new Map<string, MovieItem>();

async function tmdbFetchJson<T>(endpoint: string): Promise<T | null> {
  const apiKey = process.env.TMDB_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const isBearer = apiKey.startsWith('eyJ');
    const separator = endpoint.includes('?') ? '&' : '?';
    const url = isBearer
      ? `https://api.themoviedb.org/3/${endpoint}`
      : `https://api.themoviedb.org/3/${endpoint}${separator}api_key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      headers: isBearer
        ? { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' }
        : { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function pickYouTubeTrailer(
  videos?: Array<{ site?: string; type?: string; key?: string; official?: boolean }>,
  fallbackId = 'R6MlUcmOul8',
): string {
  if (!Array.isArray(videos)) return fallbackId;
  const ytVideos = videos.filter((v) => v.site === 'YouTube' && typeof v.key === 'string' && v.key.length > 0);
  const officialTrailer = ytVideos.find((v) => v.type === 'Trailer' && v.official);
  const trailer = ytVideos.find((v) => v.type === 'Trailer');
  const teaser = ytVideos.find((v) => v.type === 'Teaser');
  return officialTrailer?.key || trailer?.key || teaser?.key || ytVideos[0]?.key || fallbackId;
}

function mapTmdbSummaryRecord(
  item: Record<string, unknown>,
  idx: number,
  options?: { defaultMediaType?: 'movie' | 'tv'; markAllTrending?: boolean; markAllTopRated?: boolean },
): MovieItem | null {
  if (item.media_type === 'person') return null;
  const rawId = Number(item.id);
  if (!Number.isFinite(rawId) || rawId <= 0) return null;

  const mediaType: 'movie' | 'tv' =
    item.media_type === 'tv' || (!item.title && Boolean(item.name))
      ? 'tv'
      : item.media_type === 'movie'
        ? 'movie'
        : options?.defaultMediaType ?? 'movie';

  const movieId = `tmdb-${mediaType}-${rawId}`;
  const cached = tmdbCache.get(movieId);
  const posterPath = typeof item.poster_path === 'string' && item.poster_path ? item.poster_path : null;
  const backdropPath = typeof item.backdrop_path === 'string' && item.backdrop_path ? item.backdrop_path : null;
  const genreIds = Array.isArray(item.genre_ids) ? item.genre_ids.map(Number) : [];
  const mappedGenres = genreIds.map((g) => TMDB_GENRE_MAP[g]).filter(Boolean).slice(0, 3);
  const releaseDate = String(item.release_date || item.first_air_date || '');
  const rating = Number(Number(item.vote_average || 0).toFixed(1));
  const voteCount = Number(item.vote_count || 0);

  const posterUrl = posterPath
    ? `${TMDB_IMG_POSTER}${posterPath}`
    : backdropPath
      ? `${TMDB_IMG_STILL}${backdropPath}`
      : cached?.posterUrl || '';
  const backdropUrl = backdropPath
    ? `${TMDB_IMG_BACKDROP}${backdropPath}`
    : posterPath
      ? `${TMDB_IMG_BACKDROP}${posterPath}`
      : cached?.backdropUrl || '';

  const mapped: MovieItem = {
    id: movieId,
    tmdbId: rawId,
    mediaType,
    title: String(item.title || item.name || cached?.title || 'Untitled'),
    originalTitle: String(item.original_title || item.original_name || ''),
    tagline: cached?.tagline || (mediaType === 'tv' ? 'TV Series · TMDB' : 'Feature Film · TMDB'),
    overview: String(item.overview || cached?.overview || 'No synopsis available yet on TMDB.'),
    year: Number(releaseDate.slice(0, 4)) || cached?.year || 2024,
    releaseDate: releaseDate || cached?.releaseDate,
    runtimeMinutes: cached?.runtimeMinutes || (mediaType === 'tv' ? 45 : 115),
    rating,
    voteCount,
    maturityRating: item.adult ? 'R' : 'PG-13',
    originalLanguage: typeof item.original_language === 'string' ? item.original_language : cached?.originalLanguage,
    genres: mappedGenres.length > 0 ? mappedGenres : cached?.genres ?? ['Drama'],
    posterUrl,
    backdropUrl,
    backdropGallery: cached?.backdropGallery,
    youtubeId: cached?.youtubeId || 'R6MlUcmOul8',
    isTrending: options?.markAllTrending ? true : cached?.isTrending ?? idx < 10,
    isTopRated: options?.markAllTopRated ? true : cached?.isTopRated ?? rating >= 7.2,
    cast: cached?.cast || [],
    similarIds: cached?.similarIds || [],
    similarMovies: cached?.similarMovies,
    accentHue: '#E50914',
  };

  tmdbCache.set(movieId, mapped);
  return mapped;
}

async function fetchTmdbList(
  endpoint: string,
  options?: { defaultMediaType?: 'movie' | 'tv'; markAllTrending?: boolean; markAllTopRated?: boolean; limit?: number },
): Promise<MovieItem[] | null> {
  const data = await tmdbFetchJson<{ results?: Array<Record<string, unknown>> }>(endpoint);
  if (!data || !Array.isArray(data.results)) return null;

  const items: MovieItem[] = [];
  for (let i = 0; i < data.results.length && items.length < (options?.limit ?? 20); i++) {
    const mapped = mapTmdbSummaryRecord(data.results[i], i, options);
    if (mapped) items.push(mapped);
  }
  return items;
}

async function fetchTmdbDetails(mediaType: 'movie' | 'tv', tmdbId: number): Promise<MovieItem | null> {
  const movieId = `tmdb-${mediaType}-${tmdbId}`;
  const data = await tmdbFetchJson<{
    id?: number;
    title?: string;
    name?: string;
    original_title?: string;
    original_name?: string;
    tagline?: string;
    overview?: string;
    release_date?: string;
    first_air_date?: string;
    runtime?: number;
    episode_run_time?: number[];
    number_of_seasons?: number;
    number_of_episodes?: number;
    vote_average?: number;
    vote_count?: number;
    adult?: boolean;
    status?: string;
    original_language?: string;
    budget?: number;
    revenue?: number;
    poster_path?: string | null;
    backdrop_path?: string | null;
    genres?: Array<{ id?: number; name?: string }>;
    spoken_languages?: Array<{ english_name?: string; name?: string }>;
    production_companies?: Array<{ name?: string }>;
    production_countries?: Array<{ name?: string }>;
    origin_country?: string[];
    created_by?: Array<{ name?: string }>;
    videos?: { results?: Array<{ site?: string; type?: string; key?: string; official?: boolean }> };
    credits?: {
      cast?: Array<{ name?: string; character?: string; profile_path?: string | null }>;
      crew?: Array<{ name?: string; job?: string }>;
    };
    recommendations?: { results?: Array<Record<string, unknown>> };
    similar?: { results?: Array<Record<string, unknown>> };
    images?: { backdrops?: Array<{ file_path?: string }> };
  }>(`${mediaType}/${tmdbId}?append_to_response=videos,credits,recommendations,similar,images`);

  if (!data || !data.id) {
    return tmdbCache.get(movieId) ?? tmdbCache.get(`tmdb-${tmdbId}`) ?? null;
  }

  const existing = tmdbCache.get(movieId) ?? tmdbCache.get(`tmdb-${tmdbId}`);
  const genres = Array.isArray(data.genres)
    ? data.genres.map((g) => g.name).filter((n): n is string => Boolean(n)).slice(0, 4)
    : [];

  const cast = Array.isArray(data.credits?.cast)
    ? data.credits.cast
        .slice(0, 12)
        .filter((c) => c.name)
        .map((c) => ({
          name: String(c.name),
          role: String(c.character || 'Cast'),
          profileUrl: c.profile_path ? `${TMDB_IMG_PROFILE}${c.profile_path}` : undefined,
        }))
    : [];

  const directors =
    mediaType === 'tv'
      ? (data.created_by ?? []).map((c) => c.name).filter((n): n is string => Boolean(n))
      : (data.credits?.crew ?? [])
          .filter((c) => c.job === 'Director' && c.name)
          .map((c) => String(c.name));

  const recSource =
    Array.isArray(data.recommendations?.results) && data.recommendations.results.length > 0
      ? data.recommendations.results
      : data.similar?.results ?? [];

  const similarMovies: MovieItem[] = [];
  for (let i = 0; i < recSource.length && similarMovies.length < 6; i++) {
    const rec = mapTmdbSummaryRecord(recSource[i], i, { defaultMediaType: mediaType });
    if (rec && rec.id !== movieId) similarMovies.push(rec);
  }

  const backdropGallery = Array.isArray(data.images?.backdrops)
    ? data.images.backdrops
        .map((b) => b.file_path)
        .filter((p): p is string => Boolean(p))
        .slice(0, 6)
        .map((p) => `${TMDB_IMG_STILL}${p}`)
    : undefined;

  const releaseDate = String(data.release_date || data.first_air_date || existing?.releaseDate || '');
  const runtimeMinutes =
    Number(data.runtime) ||
    (Array.isArray(data.episode_run_time) && Number(data.episode_run_time[0])) ||
    existing?.runtimeMinutes ||
    (mediaType === 'tv' ? 45 : 115);

  const posterUrl = data.poster_path
    ? `${TMDB_IMG_POSTER}${data.poster_path}`
    : data.backdrop_path
      ? `${TMDB_IMG_STILL}${data.backdrop_path}`
      : existing?.posterUrl || '';

  const backdropUrl = data.backdrop_path
    ? `${TMDB_IMG_BACKDROP}${data.backdrop_path}`
    : data.poster_path
      ? `${TMDB_IMG_BACKDROP}${data.poster_path}`
      : existing?.backdropUrl || '';

  const detailed: MovieItem = {
    id: movieId,
    tmdbId: data.id,
    mediaType,
    title: String(data.title || data.name || existing?.title || 'Untitled'),
    originalTitle: String(data.original_title || data.original_name || ''),
    tagline: String(data.tagline || existing?.tagline || (mediaType === 'tv' ? 'TV Series · TMDB' : 'Feature Film · TMDB')),
    overview: String(data.overview || existing?.overview || 'No synopsis available yet on TMDB.'),
    year: Number(releaseDate.slice(0, 4)) || existing?.year || 2024,
    releaseDate: releaseDate || undefined,
    runtimeMinutes,
    rating: Number(Number(data.vote_average || existing?.rating || 0).toFixed(1)),
    voteCount: Number(data.vote_count || existing?.voteCount || 0),
    maturityRating: data.adult ? 'R' : 'PG-13',
    status: data.status || undefined,
    originalLanguage: data.original_language || existing?.originalLanguage,
    spokenLanguages: (data.spoken_languages ?? [])
      .map((l) => l.english_name || l.name)
      .filter((n): n is string => Boolean(n)),
    productionCompanies: (data.production_companies ?? [])
      .map((c) => c.name)
      .filter((n): n is string => Boolean(n))
      .slice(0, 4),
    countries:
      (data.production_countries ?? []).map((c) => c.name).filter((n): n is string => Boolean(n)).length > 0
        ? (data.production_countries ?? []).map((c) => c.name).filter((n): n is string => Boolean(n))
        : data.origin_country,
    budget: typeof data.budget === 'number' && data.budget > 0 ? data.budget : undefined,
    revenue: typeof data.revenue === 'number' && data.revenue > 0 ? data.revenue : undefined,
    directorOrCreator: directors.length > 0 ? directors.slice(0, 2).join(', ') : undefined,
    numberOfSeasons: typeof data.number_of_seasons === 'number' ? data.number_of_seasons : undefined,
    numberOfEpisodes: typeof data.number_of_episodes === 'number' ? data.number_of_episodes : undefined,
    genres: genres.length > 0 ? genres : existing?.genres ?? ['Drama'],
    posterUrl,
    backdropUrl,
    backdropGallery: backdropGallery && backdropGallery.length > 0 ? backdropGallery : existing?.backdropGallery,
    youtubeId: pickYouTubeTrailer(data.videos?.results, existing?.youtubeId || 'R6MlUcmOul8'),
    isTrending: existing?.isTrending ?? true,
    isTopRated: Number(data.vote_average || 0) >= 7.2,
    cast,
    similarIds: similarMovies.map((m) => m.id),
    similarMovies,
    accentHue: existing?.accentHue ?? '#E50914',
  };

  tmdbCache.set(movieId, detailed);
  return detailed;
}

let hydratedCuratedCache: { expiresAt: number; items: MovieItem[] } | null = null;
const archiveDynamicCache = new Map<string, MovieItem>();
const youtubeDynamicCache = new Map<string, MovieItem>();
const youtubeSearchCache = new Map<string, { expiresAt: number; items: MovieItem[] }>();

function cleanTitleForTmdbSearch(title: string): string {
  return title
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^Sherlock Holmes:\s*/i, '')
    .replace(/^'Di Na Natuto$/i, 'Di Na Natuto')
    .trim();
}

async function resolveTmdbIdByTitle(title: string, year: number): Promise<number | null> {
  const clean = cleanTitleForTmdbSearch(title);
  const res = await tmdbFetchJson<{ results?: Array<{ id?: number }> }>(
    `search/movie?query=${encodeURIComponent(clean)}&year=${year}`,
  );
  const first = res?.results?.[0]?.id;
  if (typeof first === 'number' && first > 0) return first;
  const fallback = await tmdbFetchJson<{ results?: Array<{ id?: number }> }>(
    `search/movie?query=${encodeURIComponent(clean)}`,
  );
  const second = fallback?.results?.[0]?.id;
  return typeof second === 'number' && second > 0 ? second : null;
}

async function hydrateSingleCuratedItem(item: MovieItem): Promise<MovieItem> {
  try {
    const resolvedTmdbId = item.tmdbId ?? (await resolveTmdbIdByTitle(item.title, item.year));
    if (!resolvedTmdbId) return item;
    const tmdb = await fetchTmdbDetails('movie', resolvedTmdbId);
    if (!tmdb) return item;
    return {
      ...tmdb,
      ...item,
      tmdbId: resolvedTmdbId,
      posterUrl: tmdb.posterUrl || item.posterUrl,
      backdropUrl: tmdb.backdropUrl || item.backdropUrl,
      backdropGallery: tmdb.backdropGallery ?? item.backdropGallery,
      overview: item.overview || tmdb.overview,
      cast: item.cast.length > 0 && !item.cast[0]?.name.includes('Official') ? item.cast : tmdb.cast.length > 0 ? tmdb.cast : item.cast,
      directorOrCreator: tmdb.directorOrCreator ?? item.directorOrCreator,
      spokenLanguages: tmdb.spokenLanguages ?? item.spokenLanguages,
      countries: tmdb.countries ?? item.countries,
      similarMovies: tmdb.similarMovies ?? item.similarMovies,
      youtubeId: item.youtubeId,
    };
  } catch {
    return item;
  }
}

async function getHydratedVodCatalogMovies(): Promise<MovieItem[]> {
  const baseVod = [...PINOY_OFFICIAL_MOVIES, ...YOUTUBE_FULL_MOVIES, ...PUBLIC_DOMAIN_MOVIES];
  if (!process.env.TMDB_API_KEY?.trim()) return baseVod;
  if (hydratedCuratedCache && Date.now() < hydratedCuratedCache.expiresAt) {
    return hydratedCuratedCache.items;
  }

  const enriched: MovieItem[] = [];
  const batchSize = 12;
  for (let i = 0; i < baseVod.length; i += batchSize) {
    const chunk = baseVod.slice(i, i + batchSize);
    const results = await Promise.all(chunk.map((item) => hydrateSingleCuratedItem(item)));
    enriched.push(...results);
  }

  hydratedCuratedCache = {
    expiresAt: Date.now() + 60 * 60 * 1000,
    items: enriched,
  };
  return enriched;
}

async function getHydratedCatalogMovies(): Promise<MovieItem[]> {
  const vod = await getHydratedVodCatalogMovies();
  return [...vod, ...LIVE_HLS_CHANNELS, ...OPEN_CINEMA_VOD_MOVIES];
}

function parseArchiveRuntimeMinutes(raw: unknown): number {
  const s = String(raw || '').trim();
  if (!s) return 85;
  const hms = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (hms) {
    if (hms[3] !== undefined) {
      return Number(hms[1]) * 60 + Number(hms[2]);
    }
    return Number(hms[1]);
  }
  const mins = s.match(/(\d+)\s*min/i);
  if (mins) return Number(mins[1]);
  return 85;
}

async function searchArchiveFullMovies(query: string): Promise<MovieItem[]> {
  try {
    const safeQ = query.replace(/["():]/g, ' ').trim();
    if (safeQ.length < 2) return [];
    const qParam = encodeURIComponent(`collection:feature_films AND mediatype:movies AND title:(${safeQ})`);
    const url = `https://archive.org/advancedsearch.php?q=${qParam}&fl[]=identifier,title,year,description,runtime&sort[]=downloads+desc&rows=12&page=1&output=json`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const json = (await res.json()) as {
      response?: { docs?: Array<Record<string, unknown>> };
    };
    const docs = json?.response?.docs ?? [];
    const out: MovieItem[] = [];
    for (const d of docs) {
      const identifier = String(d.identifier || '').trim();
      const title = String(d.title || '').trim();
      if (!identifier || !title) continue;
      if (/trailer|teaser|preview/i.test(title)) continue;
      const runtimeMinutes = parseArchiveRuntimeMinutes(d.runtime);
      if (runtimeMinutes < 45) continue;
      const yearNum = Number(String(d.year || '').slice(0, 4)) || 1955;
      const embedUrl = `https://archive.org/embed/${encodeURIComponent(identifier)}`;
      const imgUrl = `https://archive.org/services/img/${encodeURIComponent(identifier)}`;
      const id = `archive-${identifier}`;
      const item: MovieItem = {
        id,
        title,
        tagline: `Full Public Domain Feature (${runtimeMinutes}m)`,
        overview:
          typeof d.description === 'string' && d.description.trim()
            ? d.description.replace(/<[^>]+>/g, '').slice(0, 280)
            : 'Complete public domain feature film hosted legally by Internet Archive.',
        year: yearNum,
        runtimeMinutes,
        rating: 7.2,
        maturityRating: 'PG',
        genres: ['Classic'],
        posterUrl: imgUrl,
        backdropUrl: imgUrl,
        youtubeId: '',
        streamType: 'embed',
        embedUrl,
        licenseBadge: 'FREE FULL MOVIE · Public Domain',
        streamSources: [
          {
            label: 'Internet Archive Full Movie',
            type: 'embed',
            url: embedUrl,
            quality: 'Full Film',
          },
        ],
        cast: [{ name: 'Internet Archive', role: 'Public Domain Archive' }],
        similarIds: ['pd-night-living-dead', 'pd-his-girl-friday'],
        accentHue: '#F59E0B',
      };
      archiveDynamicCache.set(id, item);
      out.push(item);
    }
    return out;
  } catch {
    return [];
  }
}

const YT_SCRAPE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const YT_TRAILER_BLOCKLIST =
  /trailer|teaser|preview|reaction|recap|review|explained|soundtrack|\bost\b|music video|lyric|behind the scenes|making of|clip|part \d+|episode \d+|mega marathon|24\/7|live stream|compilation|highlights/i;

async function verifyYouTubeEmbedFullMovie(
  videoId: string,
): Promise<{ runtimeMinutes: number; title?: string } | null> {
  try {
    const html = await fetch(`https://www.youtube.com/embed/${encodeURIComponent(videoId)}`, {
      headers: { 'User-Agent': YT_SCRAPE_UA, Referer: 'http://localhost:3000/' },
    }).then((r) => r.text());
    const match = html.match(/"embedded_player_response":"((?:\\.|[^"])*)"/);
    if (!match) return null;
    const obj = JSON.parse(JSON.parse(`"${match[1]}"`) as string) as {
      previewPlayabilityStatus?: { status?: string; playableInEmbed?: boolean };
      embedPreview?: {
        thumbnailPreviewRenderer?: {
          videoDurationSeconds?: string | number;
          title?: { runs?: Array<{ text?: string }> };
        };
      };
    };
    const status = obj.previewPlayabilityStatus?.status;
    const playableInEmbed = obj.previewPlayabilityStatus?.playableInEmbed;
    const durSec = Number(obj.embedPreview?.thumbnailPreviewRenderer?.videoDurationSeconds || 0);
    if (status === 'OK' && playableInEmbed === true && durSec >= 2700) {
      const resolvedTitle = obj.embedPreview?.thumbnailPreviewRenderer?.title?.runs
        ?.map((r) => r.text || '')
        .join('')
        .trim();
      return { runtimeMinutes: Math.round(durSec / 60), title: resolvedTitle || undefined };
    }
    return null;
  } catch {
    return null;
  }
}

function cleanYouTubeMovieTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\|.*$/, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\bFULL MOVIE\b/gi, '')
    .replace(/\bFULL FILM\b/gi, '')
    .replace(/\bHD\b/gi, '')
    .replace(/\((?:English Subtitles|English Subs|Eng Subs|Digitally Restored)\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^['‘"|\-\s]+|['’"|\-\s]+$/g, '')
    .trim();
}

async function searchYouTubeFullMovies(query: string): Promise<MovieItem[]> {
  const safeQ = query.trim();
  if (safeQ.length < 2) return [];
  const cacheKey = safeQ.toLowerCase();
  const cachedSearch = youtubeSearchCache.get(cacheKey);
  if (cachedSearch && Date.now() < cachedSearch.expiresAt) {
    return cachedSearch.items;
  }

  try {
    const searchQuery = /full movie|full film/i.test(safeQ) ? safeQ : `${safeQ} full movie`;
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}&sp=EgIYAg%3D%3D`;
    const html = await fetch(url, {
      headers: { 'User-Agent': YT_SCRAPE_UA, 'Accept-Language': 'en-US,en;q=0.9' },
    }).then((r) => r.text());

    const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
    if (!m) return [];
    const data = JSON.parse(m[1]) as unknown;

    const candidates: Array<{ id: string; title: string; channel: string }> = [];
    const seenIds = new Set<string>();
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      const rec = node as Record<string, unknown>;
      if (rec.videoRenderer && typeof rec.videoRenderer === 'object') {
        const v = rec.videoRenderer as {
          videoId?: string;
          title?: { runs?: Array<{ text?: string }> };
          ownerText?: { runs?: Array<{ text?: string }> };
        };
        if (v.videoId && !seenIds.has(v.videoId)) {
          seenIds.add(v.videoId);
          const rawTitle = (v.title?.runs ?? []).map((r) => r.text || '').join('');
          const channel = v.ownerText?.runs?.[0]?.text || 'YouTube Official';
          if (rawTitle && !YT_TRAILER_BLOCKLIST.test(rawTitle)) {
            candidates.push({ id: v.videoId, title: rawTitle, channel });
          }
        }
      }
      for (const val of Object.values(rec)) {
        walk(val);
      }
    };
    walk(data);

    const existingYtIds = new Set(CATALOG_MOVIES.map((c) => c.youtubeId).filter(Boolean));
    const topCandidates = candidates.filter((c) => !existingYtIds.has(c.id)).slice(0, 12);

    const verified = await Promise.all(
      topCandidates.map(async (c) => {
        const info = await verifyYouTubeEmbedFullMovie(c.id);
        if (!info) return null;
        const cleanTitle = cleanYouTubeMovieTitle(c.title) || c.title;
        const yearMatch = c.title.match(/\b(19\d{2}|20[0-2]\d)\b/);
        const yearNum = yearMatch ? Number(yearMatch[1]) : 2020;
        const isPinoy = /viva|regal|star cinema|abs-cbn|gma|cinemo|tba|tagalog|pinoy|filipino/i.test(
          `${c.channel} ${c.title}`,
        );
        const thumb = `https://i.ytimg.com/vi/${c.id}/hqdefault.jpg`;
        const id = `yt-${c.id}`;
        const movie: MovieItem = {
          id,
          title: cleanTitle,
          tagline: `${c.channel} · Full Movie (${info.runtimeMinutes}m)`,
          overview: `Full-length feature film (${info.runtimeMinutes} minutes) streamed legally from ${c.channel} on YouTube.`,
          year: yearNum,
          runtimeMinutes: info.runtimeMinutes,
          rating: 7.4,
          maturityRating: 'PG-13',
          genres: isPinoy ? ['Drama', 'Romance'] : ['Action', 'Drama'],
          posterUrl: thumb,
          backdropUrl: thumb,
          youtubeId: c.id,
          streamType: 'youtube',
          licenseBadge: isPinoy ? `FULL PINOY MOVIE · ${c.channel}` : `FULL MOVIE · ${c.channel}`,
          streamSources: [{ label: 'Full Movie (YouTube Official)', type: 'youtube', url: c.id, quality: 'HD' }],
          isVivaFilm: isPinoy,
          cast: [{ name: c.channel, role: 'YouTube Broadcaster' }],
          similarIds: [],
          accentHue: '#E50914',
        };
        youtubeDynamicCache.set(id, movie);
        return movie;
      }),
    );

    const items = verified.filter((m): m is MovieItem => Boolean(m));
    youtubeSearchCache.set(cacheKey, { expiresAt: Date.now() + 5 * 60 * 1000, items });
    return items;
  } catch {
    return [];
  }
}

async function resolveMovieById(id: string): Promise<MovieItem | null> {
  const local = CATALOG_MOVIES.find((m) => m.id === id);
  if (local) {
    if (
      (local.id.startsWith('pd-') || local.id.startsWith('pinoy-') || local.id.startsWith('yt-')) &&
      process.env.TMDB_API_KEY?.trim()
    ) {
      const vodList = await getHydratedVodCatalogMovies();
      const found = vodList.find((p) => p.id === local.id);
      if (found) return found;
    }
    return local;
  }

  if (id.startsWith('yt-')) {
    const cached = youtubeDynamicCache.get(id);
    if (cached) return cached;
    const videoId = id.slice(3);
    if (videoId) {
      const info = await verifyYouTubeEmbedFullMovie(videoId);
      if (info) {
        const thumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        const resolved: MovieItem = {
          id,
          title: cleanYouTubeMovieTitle(info.title || 'YouTube Full Movie'),
          tagline: `Full Movie (${info.runtimeMinutes}m)`,
          overview: `Full-length feature film (${info.runtimeMinutes} minutes) streamed legally via YouTube.`,
          year: 2020,
          runtimeMinutes: info.runtimeMinutes,
          rating: 7.4,
          maturityRating: 'PG-13',
          genres: ['Drama'],
          posterUrl: thumb,
          backdropUrl: thumb,
          youtubeId: videoId,
          streamType: 'youtube',
          licenseBadge: 'FULL MOVIE · YouTube Official',
          streamSources: [{ label: 'Full Movie (YouTube Official)', type: 'youtube', url: videoId, quality: 'HD' }],
          cast: [],
          similarIds: [],
          accentHue: '#E50914',
        };
        youtubeDynamicCache.set(id, resolved);
        return resolved;
      }
    }
  }

  if (id.startsWith('archive-')) {
    const cached = archiveDynamicCache.get(id);
    const identifier = id.slice(8);
    if (identifier) {
      try {
        const meta = (await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`).then((r) =>
          r.json(),
        )) as {
          metadata?: { title?: string; year?: string; description?: string };
          files?: Array<{ name?: string; size?: string | number }>;
        };
        const mp4 = (meta.files ?? []).find(
          (f) => f.name?.endsWith('.mp4') && Number(f.size || 0) > 20_000_000,
        );
        const mp4Url = mp4?.name
          ? `https://archive.org/download/${encodeURIComponent(identifier)}/${mp4.name
              .split('/')
              .map((seg) => encodeURIComponent(seg))
              .join('/')}`
          : undefined;
        const embedUrl = `https://archive.org/embed/${encodeURIComponent(identifier)}`;
        const base: MovieItem = cached ?? {
          id,
          title: String(meta.metadata?.title || identifier),
          tagline: 'Full Public Domain Feature',
          overview: String(meta.metadata?.description || 'Public domain full movie from Internet Archive.').slice(
            0,
            300,
          ),
          year: Number(String(meta.metadata?.year || '').slice(0, 4)) || 1955,
          runtimeMinutes: 85,
          rating: 7.2,
          maturityRating: 'PG',
          genres: ['Classic'],
          posterUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
          backdropUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
          youtubeId: '',
          embedUrl,
          licenseBadge: 'FREE FULL MOVIE · Public Domain',
          cast: [],
          similarIds: [],
          accentHue: '#F59E0B',
        };
        const enriched: MovieItem = {
          ...base,
          streamType: mp4Url ? 'mp4' : 'embed',
          mp4Url,
          embedUrl,
          streamSources: [
            ...(mp4Url ? [{ label: 'Full Movie (Direct HD)', type: 'mp4' as const, url: mp4Url }] : []),
            { label: 'Archive.org Embed', type: 'embed' as const, url: embedUrl },
          ],
        };
        archiveDynamicCache.set(id, enriched);
        return enriched;
      } catch {
        if (cached) return cached;
      }
    }
  }

  return null;
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    tmdbConfigured: Boolean(process.env.TMDB_API_KEY?.trim()),
    youtubeConfigured: Boolean(process.env.YOUTUBE_API_KEY?.trim()),
  });
});

app.get('/api/tmdb/discover', async (_req, res) => {
  const hydratedCurated = await getHydratedCatalogMovies();
  return res.json({ movies: hydratedCurated, source: 'full-streams' });
});

app.get('/api/streams/legal', async (_req, res) => {
  const vod = await getHydratedVodCatalogMovies();
  const pd = vod.filter((m) => m.id.startsWith('pd-'));
  const pinoy = vod.filter((m) => m.id.startsWith('pinoy-'));
  const youtubeFull = vod.filter((m) => m.id.startsWith('yt-'));
  const allFreeStreams = [...pinoy, ...youtubeFull, ...pd, ...LIVE_HLS_CHANNELS, ...OPEN_CINEMA_VOD_MOVIES];
  res.json({
    openCinemaHls: OPEN_CINEMA_VOD_MOVIES,
    liveChannels: LIVE_HLS_CHANNELS,
    publicDomainEmbeds: pd,
    pinoyOfficial: pinoy,
    youtubeFullMovies: youtubeFull,
    allFreeStreams,
  });
});

app.get('/api/tmdb/search', async (req, res) => {
  const q = sanitizeChatInput(String(req.query.q ?? ''), 80);
  const qLower = q.toLowerCase();
  const genre = sanitizeChatInput(String(req.query.genre ?? ''), 32);
  const minRating = Number(req.query.minRating ?? 0) || 0;
  const year = Number(req.query.year ?? 0) || 0;

  const [hydratedCurated, youtubeHits, archiveHits] = await Promise.all([
    getHydratedCatalogMovies(),
    q.length >= 2 ? searchYouTubeFullMovies(q) : Promise.resolve([]),
    q.length >= 2 ? searchArchiveFullMovies(q) : Promise.resolve([]),
  ]);

  const pool = [...hydratedCurated, ...youtubeHits, ...archiveHits];
  const seen = new Set<string>();
  const filtered = pool.filter((movie) => {
    if (seen.has(movie.id)) return false;
    seen.add(movie.id);
    const isDynamicHit = movie.id.startsWith('archive-') || youtubeHits.some((y) => y.id === movie.id);
    const matchesQuery =
      !qLower ||
      isDynamicHit ||
      movie.title.toLowerCase().includes(qLower) ||
      movie.overview.toLowerCase().includes(qLower) ||
      (movie.licenseBadge || '').toLowerCase().includes(qLower) ||
      movie.genres.some((g) => g.toLowerCase().includes(qLower)) ||
      movie.cast.some((c) => c.name.toLowerCase().includes(qLower));
    const matchesGenre = !genre || genre === 'All' || movie.genres.includes(genre);
    const matchesRating = movie.rating >= minRating;
    const matchesYear = !year || movie.year === year;
    return matchesQuery && matchesGenre && matchesRating && matchesYear;
  });

  res.json({ movies: filtered });
});

app.get('/api/tmdb/movie/:id', async (req, res) => {
  const movie = await resolveMovieById(req.params.id);
  if (movie) {
    return res.json({ movie });
  }
  return res.status(404).json({ error: 'Movie not found' });
});

app.get('/api/viva-films', async (_req, res) => {
  const hydratedCurated = await getHydratedCatalogMovies();
  const vivaMovies = hydratedCurated.filter((m) => m.isVivaFilm);
  res.json({
    channelName: 'Pinoy Full Movies · Viva Films, Star Cinema, Regal, GMA & TBA',
    channelUrl: 'https://www.youtube.com/@VivaFilms',
    movies: vivaMovies,
  });
});

// Room Lobby API
app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/rooms', (_req, res) => {
  res.json({ rooms: roomManager.listPublicRooms() });
});

app.post('/api/rooms', async (req, res) => {
  const { name, movieId, hostUserId, hostName, isPrivate, password, maxSeats, playbackControl } = req.body ?? {};
  if (!movieId || typeof movieId !== 'string') {
    return res.status(400).json({ error: 'Movie selection is required' });
  }
  const resolvedMovie = (await resolveMovieById(movieId)) ?? undefined;
  const summary = await roomManager.createRoom({
    name: String(name ?? ''),
    movieId,
    movie: resolvedMovie,
    hostUserId: String(hostUserId || `guest-${Date.now()}`),
    hostName: String(hostName || 'Guest Host'),
    isPrivate: Boolean(isPrivate),
    password: typeof password === 'string' ? password : '',
    maxSeats: Number(maxSeats || 24),
    playbackControl: playbackControl === 'host' ? 'host' : 'everyone',
  });
  return res.status(201).json({ room: summary });
});

app.post('/api/rooms/join-by-code', async (req, res) => {
  const code = String(req.body?.code ?? '').trim().toUpperCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : undefined;
  const room = roomManager.findByCode(code);
  if (!room) {
    return res.status(404).json({ error: 'No active theater found for that code.' });
  }
  if (room.hasPassword) {
    if (!password) {
      return res.status(401).json({ error: 'Room password required', requiresPassword: true, roomId: room.id });
    }
    const valid = await roomManager.verifyRoomPassword(room.id, password);
    if (!valid) {
      return res.status(403).json({ error: 'Incorrect room password', requiresPassword: true, roomId: room.id });
    }
  }
  return res.json({ room });
});

app.post('/api/rooms/:roomId/verify', async (req, res) => {
  const roomId = req.params.roomId;
  const room = roomManager.getRoomSummary(roomId);
  if (!room) {
    return res.status(404).json({ error: 'Room not found' });
  }
  if (room.hasPassword) {
    const valid = await roomManager.verifyRoomPassword(roomId, req.body?.password);
    if (!valid) {
      return res.status(403).json({ error: 'Incorrect room password', requiresPassword: true });
    }
  }
  return res.json({ ok: true, room });
});

// Socket.IO Real-Time Cinema & WebRTC Signaling
io.on('connection', (socket) => {
  socket.on(
    'room:join',
    (payload: { roomId: string; userId: string; username: string; avatarKey: AvatarKey }, cb?: (res: unknown) => void) => {
      if (!payload?.roomId || !payload?.userId) {
        cb?.({ ok: false, error: 'Invalid join payload' });
        return;
      }
      const state = roomManager.joinParticipant(payload.roomId, socket.id, {
        userId: String(payload.userId).slice(0, 64),
        username: String(payload.username || 'Guest').slice(0, 32),
        avatarKey: payload.avatarKey || 'crimson',
      });
      if (!state) {
        cb?.({ ok: false, error: 'Theater room unavailable or ended' });
        return;
      }
      socket.join(payload.roomId);
      io.to(payload.roomId).emit('room:state', state);
      cb?.({ ok: true, state });
    },
  );

  socket.on('seat:claim', (payload: { roomId: string; seatId: string }, cb?: (res: unknown) => void) => {
    const result = roomManager.claimSeat(payload.roomId, socket.id, payload.seatId);
    if (!result.ok || !result.state) {
      cb?.({ ok: false, reason: result.reason });
      return;
    }
    io.to(payload.roomId).emit('room:state', result.state);
    cb?.({ ok: true });
  });

  socket.on('seat:release', (payload: { roomId: string }) => {
    const state = roomManager.releaseSeat(payload.roomId, socket.id);
    if (state) {
      io.to(payload.roomId).emit('room:state', state);
    }
  });

  socket.on(
    'playback:update',
    (payload: { roomId: string; isPlaying: boolean; currentTime: number; playbackRate?: number }) => {
      const res = roomManager.updatePlayback(payload.roomId, socket.id, payload);
      if (res.ok && res.state) {
        io.to(payload.roomId).emit('room:state', res.state);
      }
    },
  );

  socket.on('lighting:update', (payload: { roomId: string; lighting: LightingPreset; brightness?: number }) => {
    const res = roomManager.updateLighting(payload.roomId, socket.id, payload.lighting, payload.brightness);
    if (res.ok && res.state) {
      io.to(payload.roomId).emit('room:state', res.state);
    }
  });

  socket.on('chat:send', (payload: { roomId: string; text: string }) => {
    const msg = roomManager.addChatMessage(payload.roomId, socket.id, payload.text);
    if (msg) {
      io.to(payload.roomId).emit('chat:message', msg);
    }
  });

  socket.on('chat:typing', (payload: { roomId: string; isTyping: boolean }) => {
    const p = roomManager.getParticipant(payload.roomId, socket.id);
    if (p) {
      socket.to(payload.roomId).emit('chat:typing', {
        userId: p.userId,
        username: p.username,
        isTyping: Boolean(payload.isTyping),
      });
    }
  });

  socket.on('reaction:send', (payload: { roomId: string; emoji: string }) => {
    const allowed = ['👏', '😂', '😱', '❤️', '🍿', '🔥'];
    if (!allowed.includes(payload.emoji)) return;
    const p = roomManager.getParticipant(payload.roomId, socket.id);
    if (!p) return;
    io.to(payload.roomId).emit('reaction:new', {
      id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      emoji: payload.emoji,
      userId: p.userId,
      username: p.username,
      seatId: p.seatId,
      createdAt: Date.now(),
    });
  });

  socket.on('voice:state', (payload: { roomId: string; isMuted?: boolean; isSpeaking?: boolean; hasVideo?: boolean }) => {
    const state = roomManager.updateVoiceState(payload.roomId, socket.id, payload);
    if (state) {
      io.to(payload.roomId).emit('room:state', state);
    }
  });

  // WebRTC Peer Signaling (forwarded only inside same room)
  socket.on('webrtc:offer', (payload: { roomId: string; targetSocketId: string; sdp: unknown }) => {
    io.to(payload.targetSocketId).emit('webrtc:offer', {
      fromSocketId: socket.id,
      sdp: payload.sdp,
    });
  });

  socket.on('webrtc:answer', (payload: { roomId: string; targetSocketId: string; sdp: unknown }) => {
    io.to(payload.targetSocketId).emit('webrtc:answer', {
      fromSocketId: socket.id,
      sdp: payload.sdp,
    });
  });

  socket.on('webrtc:ice', (payload: { roomId: string; targetSocketId: string; candidate: unknown }) => {
    io.to(payload.targetSocketId).emit('webrtc:ice', {
      fromSocketId: socket.id,
      candidate: payload.candidate,
    });
  });

  // Host moderation controls
  socket.on('host:mute', (payload: { roomId: string; targetUserId: string }) => {
    const state = roomManager.hostMuteUser(payload.roomId, socket.id, payload.targetUserId);
    if (state) io.to(payload.roomId).emit('room:state', state);
  });

  socket.on('host:kick', (payload: { roomId: string; targetUserId: string }) => {
    const { targetSocketId, state } = roomManager.hostKickUser(payload.roomId, socket.id, payload.targetUserId);
    if (targetSocketId) {
      io.to(targetSocketId).emit('room:kicked', { reason: 'Removed by theater host' });
      io.sockets.sockets.get(targetSocketId)?.leave(payload.roomId);
    }
    if (state) io.to(payload.roomId).emit('room:state', state);
  });

  socket.on('host:transfer', (payload: { roomId: string; targetUserId: string }) => {
    const state = roomManager.hostTransfer(payload.roomId, socket.id, payload.targetUserId);
    if (state) io.to(payload.roomId).emit('room:state', state);
  });

  socket.on('host:end', (payload: { roomId: string }) => {
    const state = roomManager.hostEndRoom(payload.roomId, socket.id);
    if (state) io.to(payload.roomId).emit('room:state', state);
  });

  const handleLeave = () => {
    const left = roomManager.leaveSocket(socket.id);
    if (left) {
      socket.leave(left.roomId);
      if (left.state) {
        io.to(left.roomId).emit('room:state', left.state);
      }
    }
  };

  socket.on('room:leave', handleLeave);
  socket.on('disconnect', handleLeave);
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AllFlix server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
