# AllFlix — Legal Cinema Streaming & 3D Watch Together Platform

AllFlix is a full-stack, ad-free legal cinema streaming application featuring a Netflix-inspired discovery interface, dedicated **Viva Films Official** embeds, and a real-time **3D Watch Together** theater powered by Three.js, Socket.IO, WebRTC, and Firebase.

> **Legal Disclaimer:** AllFlix does not host any video files. All titles stream exclusively via the official YouTube IFrame Player API from authorized channels and open-cinema releases. This product uses the TMDB API but is not endorsed or certified by TMDB.

---

## Architecture Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                         Client (React 19 + Vite)                        │
│  Zustand State │ React Query │ React Router │ Tailwind v4 │ Motion      │
│  Three.js 3D Cinema Hall │ Custom YouTube IFrame Player │ WebRTC Mesh   │
└───────────────────────────────┬──────────────────────┬──────────────────┘
                                │ REST + Socket.IO     │ Auth & Firestore
                                ▼                      ▼
┌──────────────────────────────────────────┐  ┌───────────────────────────┐
│   Node.js + Express + Socket.IO Server   │  │     Firebase Platform     │
│  • /api/tmdb/* (Server-side API Proxy)   │  │  • Google Authentication  │
│  • /api/viva-films (Official Channel)    │  │  • Profiles & My List     │
│  • /api/rooms (bcrypt Passwords + Lobby) │  │  • Continue Watching      │
│  • Atomic Seat Locking & Drift Sync      │  │  • Hardened Rules (RBAC)  │
└──────────────────────────────────────────┘  └───────────────────────────┘
```

---

## Folder Structure

- `server.ts` — Express HTTP server, Socket.IO real-time theater hub, rate limiting, TMDB proxy, and Vite dev/prod middleware.
- `server/roomManager.ts` — Authoritative room manager, `bcryptjs` password hashing, and host moderation actions.
- `src/utils/cinemaLogic.ts` — Pure decoupled logic for 3D stadium seat layout, atomic seat locking, playback drift reconciliation, XSS sanitization, and profanity filtering.
- `src/components/cinema/CinemaCanvas3D.tsx` — Three.js 3D theater with multi-part seats, viewer silhouettes, dynamic lighting presets, raycast seat selection, and smooth exponential camera transitions.
- `src/components/player/CustomYouTubePlayer.tsx` — Official YouTube IFrame Player wrapper with keyboard shortcuts (`Space`/`K`, `M`, `F`, `←`/`→`), speed/quality controls, and embed-blocked fallback.
- `src/hooks/useWebRTCVoice.ts` — Peer-to-peer WebRTC voice/video mesh with Push-to-Talk, speaking detection, and per-user volume.
- `src/lib/firebase.ts` & `firestore.rules` — Firebase client setup and hardened Eight-Pillars Firestore security rules.

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your optional keys (AllFlix runs out-of-the-box with its curated legal catalog even before keys are added):
   - `TMDB_API_KEY` — Obtain a free v3 API key from [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api).
   - `YOUTUBE_API_KEY` — Obtain a YouTube Data API v3 key from [Google Cloud Console](https://console.cloud.google.com/).
   - `APP_URL` — Public URL of your deployed server.

3. **Run unit tests:**
   ```bash
   npm test
   ```

4. **Start development server (port 3000):**
   ```bash
   npm run dev
   ```

5. **Production build & start:**
   ```bash
   npm run build
   npm start
   ```

---

## Deployment Guide

### Option A: Railway / Render (Full-Stack Node + Socket.IO)
Because Watch Together requires persistent WebSockets (Socket.IO) and WebRTC signaling, deploy `server.ts` as a single Node web service:
1. Build command: `npm run build`
2. Start command: `npm start`
3. Set environment variables (`NODE_ENV=production`, `TMDB_API_KEY`, `YOUTUBE_API_KEY`, `APP_URL`).

For Render, the repository includes a Blueprint at `render.yaml`. Create a new Blueprint from this repository and open its deployed service URL; it serves both the app and room backend on the same origin. The free instance can sleep when idle, and active rooms are cleared when the server restarts because room state is currently in memory.

### Option B: Split Frontend (Vercel) + Real-Time Backend (Railway/Render)
1. Deploy the Express + Socket.IO backend (`server.ts`) to Railway or Render.
2. Deploy the Vite static frontend (`dist/`) to Vercel, routing `/api/*` and `/socket.io/*` rewrites to your Railway/Render service URL in `vercel.json`.
