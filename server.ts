import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import { CATALOG_MOVIES } from './src/data/catalog';
import { RoomManager } from './server/roomManager';
import { AvatarKey, LightingPreset, MovieItem } from './src/types/allflix';
import { sanitizeChatInput } from './src/utils/cinemaLogic';

const PORT = 3000;
const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: true,
    methods: ['GET', 'POST'],
  },
  transports: ['websocket', 'polling'],
});

app.set('trust proxy', 1);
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
  18: 'Drama',
  14: 'Fantasy',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  53: 'Thriller',
};

async function fetchTmdbList(endpoint: string): Promise<MovieItem[] | null> {
  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) return null;

  try {
    const separator = endpoint.includes('?') ? '&' : '?';
    const res = await fetch(`https://api.themoviedb.org/3/${endpoint}${separator}api_key=${encodeURIComponent(apiKey)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
    if (!Array.isArray(data.results)) return null;

    return data.results.slice(0, 12).map((item, idx) => {
      const id = String(item.id ?? `tmdb-${idx}`);
      const posterPath = typeof item.poster_path === 'string' ? item.poster_path : null;
      const backdropPath = typeof item.backdrop_path === 'string' ? item.backdrop_path : null;
      const genreIds = Array.isArray(item.genre_ids) ? item.genre_ids.map(Number) : [];
      const fallbackMovie = CATALOG_MOVIES[idx % CATALOG_MOVIES.length];

      return {
        id: `tmdb-${id}`,
        tmdbId: Number(item.id) || undefined,
        title: String(item.title || item.name || fallbackMovie.title),
        tagline: fallbackMovie.tagline,
        overview: String(item.overview || fallbackMovie.overview),
        year: Number(String(item.release_date || '2024').slice(0, 4)) || 2024,
        runtimeMinutes: fallbackMovie.runtimeMinutes,
        rating: Number(Number(item.vote_average || 7.8).toFixed(1)),
        maturityRating: item.adult ? 'R' : 'PG-13',
        genres: genreIds.map((g) => TMDB_GENRE_MAP[g]).filter(Boolean).slice(0, 3) || ['Drama'],
        posterUrl: posterPath ? `https://image.tmdb.org/t/p/w500${posterPath}` : fallbackMovie.posterUrl,
        backdropUrl: backdropPath ? `https://image.tmdb.org/t/p/w1280${backdropPath}` : fallbackMovie.backdropUrl,
        youtubeId: fallbackMovie.youtubeId,
        isTrending: idx < 6,
        isTopRated: Number(item.vote_average || 0) >= 7.5,
        cast: fallbackMovie.cast,
        similarIds: fallbackMovie.similarIds,
        accentHue: fallbackMovie.accentHue,
      };
    });
  } catch {
    return null;
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    tmdbConfigured: Boolean(process.env.TMDB_API_KEY),
    youtubeConfigured: Boolean(process.env.YOUTUBE_API_KEY),
  });
});

app.get('/api/tmdb/discover', async (_req, res) => {
  const tmdbTrending = await fetchTmdbList('trending/movie/week');
  const merged = tmdbTrending ? [...CATALOG_MOVIES, ...tmdbTrending] : CATALOG_MOVIES;
  res.json({ movies: merged, source: tmdbTrending ? 'tmdb+curated' : 'curated' });
});

app.get('/api/tmdb/search', async (req, res) => {
  const q = sanitizeChatInput(String(req.query.q ?? ''), 80).toLowerCase();
  const genre = sanitizeChatInput(String(req.query.genre ?? ''), 32);
  const minRating = Number(req.query.minRating ?? 0) || 0;
  const year = Number(req.query.year ?? 0) || 0;

  let pool = CATALOG_MOVIES;
  if (q && process.env.TMDB_API_KEY) {
    const tmdbHits = await fetchTmdbList(`search/movie?query=${encodeURIComponent(q)}`);
    if (tmdbHits && tmdbHits.length > 0) {
      pool = [...CATALOG_MOVIES, ...tmdbHits];
    }
  }

  const filtered = pool.filter((movie) => {
    const matchesQuery =
      !q ||
      movie.title.toLowerCase().includes(q) ||
      movie.overview.toLowerCase().includes(q) ||
      movie.genres.some((g) => g.toLowerCase().includes(q)) ||
      movie.cast.some((c) => c.name.toLowerCase().includes(q));
    const matchesGenre = !genre || genre === 'All' || movie.genres.includes(genre);
    const matchesRating = movie.rating >= minRating;
    const matchesYear = !year || movie.year === year;
    return matchesQuery && matchesGenre && matchesRating && matchesYear;
  });

  res.json({ movies: filtered });
});

app.get('/api/tmdb/movie/:id', async (req, res) => {
  const id = req.params.id;
  const local = CATALOG_MOVIES.find((m) => m.id === id);
  if (local) {
    if (local.tmdbId && process.env.TMDB_API_KEY) {
      try {
        const videoRes = await fetch(
          `https://api.themoviedb.org/3/movie/${local.tmdbId}/videos?api_key=${encodeURIComponent(process.env.TMDB_API_KEY)}`,
        );
        if (videoRes.ok) {
          const videoJson = (await videoRes.json()) as {
            results?: Array<{ site?: string; type?: string; key?: string }>;
          };
          const yt = videoJson.results?.find((v) => v.site === 'YouTube' && v.type === 'Trailer' && v.key);
          if (yt?.key) {
            return res.json({ movie: { ...local, youtubeId: yt.key } });
          }
        }
      } catch {
        // Fallback to deterministic embed ID
      }
    }
    return res.json({ movie: local });
  }
  return res.status(404).json({ error: 'Movie not found' });
});

app.get('/api/viva-films', (_req, res) => {
  const vivaMovies = CATALOG_MOVIES.filter((m) => m.isVivaFilm);
  res.json({
    channelName: 'Viva Films Official',
    channelUrl: 'https://www.youtube.com/@VivaFilms',
    movies: vivaMovies,
  });
});

// Room Lobby API
app.get('/api/rooms', (_req, res) => {
  res.json({ rooms: roomManager.listPublicRooms() });
});

app.post('/api/rooms', async (req, res) => {
  const { name, movieId, hostUserId, hostName, isPrivate, password, maxSeats, playbackControl } = req.body ?? {};
  if (!movieId || typeof movieId !== 'string') {
    return res.status(400).json({ error: 'Movie selection is required' });
  }
  const summary = await roomManager.createRoom({
    name: String(name ?? ''),
    movieId,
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
