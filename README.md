# AllFlix — Legal Cinema Streaming & 3D Watch Together Platform

AllFlix is an ad-free legal cinema streaming application featuring a Netflix-inspired discovery interface, dedicated **Viva Films Official** embeds, and a real-time **3D Watch Together** theater powered by Three.js, Firebase Realtime Database, Firebase Cloud Functions, WebRTC, and Firebase Authentication.

> **Legal Disclaimer:** AllFlix does not host any video files. All titles stream exclusively via the official YouTube IFrame Player API from authorized channels and open-cinema releases. This product uses the TMDB API but is not endorsed or certified by TMDB.

---

## Architecture Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                         Client (React 19 + Vite)                        │
│  Zustand State │ React Query │ React Router │ Tailwind v4 │ Motion      │
│  Three.js 3D Cinema Hall │ Firebase RTDB rooms │ WebRTC Mesh           │
└───────────────────────────────┬──────────────────────┬──────────────────┘
                                │ Firebase RTDB + Functions
                                ▼
┌──────────────────────────────┐  ┌─────────────────────────────────────┐
│ Firebase Realtime Database   │  │ Firebase Cloud Functions           │
│ • Live rooms, presence, chat │  │ • Room creation & code lookup       │
│ • Seats, playback, signaling│  │ • Private-room password verification│
└──────────────────────────────┘  └─────────────────────────────────────┘
```

---

## Folder Structure

- `server.ts` — Express HTTP server, rate limiting, TMDB proxy, and Vite dev/prod middleware.
- `src/lib/roomRealtime.ts` — Firebase Realtime Database room state, presence, seat claims, chat, and WebRTC signaling.
- `functions/src/index.ts` — Trusted Firebase callables for room creation, invite/password verification, and public lobby listing.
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

### Firebase Rooms (GitHub Pages frontend)
Watch Together runs directly on Firebase and does not require a separate Render/Railway room server:
1. In Firebase Console, enable **Anonymous** under Authentication → Sign-in method. This lets guest users participate while Firebase rules still authenticate room writes.
2. Create a Realtime Database in the same project. Confirm `databaseURL` in `firebase-applet-config.json` matches the database URL shown in Firebase Console.
3. Switch the Firebase project to the **Blaze** plan for Cloud Functions, then deploy the room functions and Realtime Database rules:
   ```bash
   npx firebase-tools login
   npx firebase-tools deploy --only functions,database
   ```

### Watch Together on static hosting

Rooms are backed by Supabase so the feature works on GitHub Pages, where there is
no Express server and no Cloud Functions. See [`supabase/README.md`](supabase/README.md)
for the schema, RPC surface and security model.

Optional overrides (defaults are already baked in for this project):

```
VITE_SUPABASE_URL=https://doyqzmtubelwzzichvnj.supabase.co
VITE_SUPABASE_ANON_KEY=<publishable key>
```

4. The GitHub Pages Actions workflow will build and publish the frontend. Room state, presence, and WebRTC signaling are stored in Realtime Database; private-room password hashes stay server-side in Cloud Functions.

Cloud Functions deployment and Realtime Database creation must be enabled in the Firebase project; repository changes alone cannot activate Firebase services or change its billing plan. The optional Express server remains available for TMDB/catalog proxy features.
