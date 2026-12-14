import { create } from 'zustand';
import {
  AvatarKey,
  LanguageCode,
  MovieItem,
  ViewerProfile,
  WatchProgressItem,
} from '../types/allflix';
import { CATALOG_MOVIES } from '../data/catalog';
import { describeAuthError } from '../utils/authErrors';
import {
  buildSignInUrl,
  describeSignInEnvironment,
  isInstantPopupClose,
  openTopLevelTab,
} from '../utils/authEnvironment';
import {
  auth,
  collection,
  db,
  deleteDoc,
  doc,
  fbSignOut,
  getDocs,
  getRedirectResult,
  googleProvider,
  handleFirestoreError,
  limit,
  OperationType,
  query,
  serverTimestamp,
  signInAnonymously,
  setDoc,
  signInWithPopup,
  signInWithRedirect,
  where,
} from '../lib/firebase';

const LS_KEY = 'allflix_state_v1';

interface LocalSnapshot {
  theme: 'dark' | 'light';
  language: LanguageCode;
  isGuest: boolean;
  guestId: string;
  profiles: ViewerProfile[];
  activeProfileId: string | null;
  myListIds: string[];
  continueWatching: WatchProgressItem[];
  blockedUserIds: string[];
}

function isValidSnapshot(value: unknown): value is Partial<LocalSnapshot> {
  if (!value || typeof value !== 'object') return false;
  const snapshot = value as Partial<LocalSnapshot>;
  // A corrupt snapshot must never crash the auth gate (profiles.map on undefined).
  if (snapshot.profiles !== undefined && !Array.isArray(snapshot.profiles)) return false;
  if (snapshot.myListIds !== undefined && !Array.isArray(snapshot.myListIds)) return false;
  if (snapshot.continueWatching !== undefined && !Array.isArray(snapshot.continueWatching)) return false;
  if (snapshot.blockedUserIds !== undefined && !Array.isArray(snapshot.blockedUserIds)) return false;
  return true;
}

function loadLocalSnapshot(): LocalSnapshot {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidSnapshot(parsed)) {
        const snapshot = parsed as Partial<LocalSnapshot>;
        return {
          theme: snapshot.theme === 'light' ? 'light' : 'dark',
          language: snapshot.language === 'fil' ? 'fil' : 'en',
          isGuest: Boolean(snapshot.isGuest),
          guestId: typeof snapshot.guestId === 'string' ? snapshot.guestId : '',
          profiles: snapshot.profiles ?? [],
          activeProfileId: snapshot.activeProfileId ?? null,
          myListIds: snapshot.myListIds ?? [],
          continueWatching: snapshot.continueWatching ?? [],
          blockedUserIds: snapshot.blockedUserIds ?? [],
        };
      }
      console.warn('AllFlix: discarding invalid local snapshot');
    }
  } catch {
    // ignore storage failures
  }
  const guestId = `guest-${Math.random().toString(36).slice(2, 10)}`;
  const defaultProfiles: ViewerProfile[] = [
    { id: 'prof-main', ownerId: guestId, name: 'Cinema Buff', avatarKey: 'crimson', isKids: false, language: 'en' },
    { id: 'prof-late', ownerId: guestId, name: 'Late Night', avatarKey: 'amber', isKids: false, language: 'en' },
    { id: 'prof-kids', ownerId: guestId, name: 'Family', avatarKey: 'emerald', isKids: true, language: 'en' },
  ];
  return {
    theme: 'dark',
    language: 'en',
    isGuest: false,
    guestId,
    profiles: defaultProfiles,
    activeProfileId: null,
    myListIds: ['eclipse-horizon', 'manila-nocturne'],
    continueWatching: [
      {
        movieId: 'manila-nocturne',
        title: 'Manila Nocturne',
        posterUrl: CATALOG_MOVIES[1].posterUrl,
        backdropUrl: CATALOG_MOVIES[1].backdropUrl,
        currentTime: 245,
        duration: 600,
        updatedAt: new Date().toISOString(),
      },
    ],
    blockedUserIds: [],
  };
}

function saveLocalSnapshot(snapshot: Partial<LocalSnapshot>): void {
  try {
    const current = loadLocalSnapshot();
    localStorage.setItem(LS_KEY, JSON.stringify({ ...current, ...snapshot }));
  } catch {
    // ignore quota errors
  }
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface AuthUserSummary {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  isAnonymous?: boolean;
}

interface AppState {
  theme: 'dark' | 'light';
  language: LanguageCode;
  splashDone: boolean;
  authReady: boolean;
  firebaseUser: AuthUserSummary | null;
  isGuest: boolean;
  guestId: string;
  profiles: ViewerProfile[];
  activeProfile: ViewerProfile | null;
  myListIds: string[];
  continueWatching: WatchProgressItem[];
  blockedUserIds: string[];
  selectedMovie: MovieItem | null;
  playingMovie: MovieItem | null;
  toast: ToastMessage | null;
  /** Which auth action is currently in flight, so the gate can show progress. */
  authPending: 'none' | 'google' | 'guest';
  /** Set when the Google popup cannot work here (embedded frame). */
  authNeedsTopLevelTab: boolean;
  /** Human-readable reason the last auth attempt failed (null when clear). */
  authError: string | null;

  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;
  setLanguage: (lang: LanguageCode) => void;
  setSplashDone: (done: boolean) => void;
  setAuthState: (user: AuthUserSummary | null) => Promise<void>;
  enterGuestMode: () => Promise<void>;
  signInGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  continueGoogleInNewTab: () => void;
  /** Starts the Google redirect flow in this tab (used by the sign-in tab). */
  startGoogleRedirect: () => Promise<void>;
  dismissAuthError: () => void;
  /** Consumes a mid-flight redirect sign-in result after the page reloads. */
  checkRedirectSignInResult: () => Promise<void>;
  selectProfile: (profile: ViewerProfile) => void;
  clearActiveProfile: () => void;
  createProfile: (name: string, avatarKey: AvatarKey, isKids: boolean) => Promise<void>;
  toggleMyList: (movie: MovieItem) => Promise<void>;
  saveWatchProgress: (movie: MovieItem, currentTime: number, duration: number) => Promise<void>;
  blockUser: (targetUserId: string) => Promise<void>;
  reportUser: (reportedUserId: string, roomId: string, reason: string) => Promise<void>;
  setSelectedMovie: (movie: MovieItem | null) => void;
  setPlayingMovie: (movie: MovieItem | null) => void;
  showToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const initialLocal = loadLocalSnapshot();
const initialAutostart =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1';

if (typeof document !== 'undefined') {
  document.documentElement.classList.toggle('dark', initialLocal.theme === 'dark');
}

export const useAppStore = create<AppState>((set, get) => ({
  theme: initialLocal.theme,
  language: initialLocal.language,
  splashDone: initialAutostart,
  authReady: false,
  firebaseUser: null,
  isGuest: initialAutostart ? true : initialLocal.isGuest,
  guestId: initialLocal.guestId,
  profiles: initialLocal.profiles,
  activeProfile: initialAutostart
    ? initialLocal.profiles[0] ?? null
    : initialLocal.profiles.find((p) => p.id === initialLocal.activeProfileId) ?? null,
  myListIds: initialLocal.myListIds,
  continueWatching: initialLocal.continueWatching,
  blockedUserIds: initialLocal.blockedUserIds,
  selectedMovie: null,
  playingMovie: null,
  toast: null,
  authPending: 'none',
  authError: null,
  authNeedsTopLevelTab: false,

  setTheme: (theme) => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
    saveLocalSnapshot({ theme });
    set({ theme });
  },

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  setLanguage: (language) => {
    saveLocalSnapshot({ language });
    set({ language });
  },

  setSplashDone: (splashDone) => set({ splashDone }),

  setAuthState: async (user) => {
    if (!user) {
      set({ authReady: true, firebaseUser: null });
      return;
    }

    if (user.isAnonymous) {
      saveLocalSnapshot({ isGuest: true, guestId: user.uid });
      set({ authReady: true, firebaseUser: null, isGuest: true, guestId: user.uid });
      return;
    }

    set({ authReady: true, firebaseUser: user, isGuest: false });

    // Sync user root document & hydrate profiles/list/progress from Firestore
    const userPath = `users/${user.uid}`;
    try {
      await setDoc(
        doc(db, 'users', user.uid),
        {
          uid: user.uid,
          displayName: (user.displayName || 'AllFlix Member').slice(0, 64),
          ...(user.email ? { email: user.email.slice(0, 254) } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } catch {
      // Non-fatal if document already exists with immutable createdAt; update displayName only
    }

    try {
      const profilesSnap = await getDocs(
        query(collection(db, `users/${user.uid}/profiles`), where('ownerId', '==', user.uid), limit(10)),
      );
      let loadedProfiles: ViewerProfile[] = profilesSnap.docs.map((d) => ({
        id: d.id,
        ownerId: String(d.data().ownerId),
        name: String(d.data().name),
        avatarKey: (d.data().avatarKey as AvatarKey) || 'crimson',
        isKids: Boolean(d.data().isKids),
        language: (d.data().language as LanguageCode) || 'en',
      }));

      if (loadedProfiles.length === 0) {
        const defaultName = (user.displayName || 'Primary').split(' ')[0].slice(0, 24);
        const defaultId = 'primary';
        await setDoc(doc(db, `users/${user.uid}/profiles`, defaultId), {
          ownerId: user.uid,
          name: defaultName,
          avatarKey: 'crimson',
          isKids: false,
          language: get().language,
          updatedAt: serverTimestamp(),
        });
        loadedProfiles = [
          {
            id: defaultId,
            ownerId: user.uid,
            name: defaultName,
            avatarKey: 'crimson',
            isKids: false,
            language: get().language,
          },
        ];
      }

      const myListSnap = await getDocs(
        query(collection(db, `users/${user.uid}/myList`), where('ownerId', '==', user.uid), limit(50)),
      );
      const myListIds = myListSnap.docs.map((d) => String(d.data().movieId));

      const progressSnap = await getDocs(
        query(collection(db, `users/${user.uid}/progress`), where('ownerId', '==', user.uid), limit(25)),
      );
      const continueWatching: WatchProgressItem[] = progressSnap.docs.map((d) => ({
        movieId: String(d.data().movieId),
        title: String(d.data().title),
        posterUrl: String(d.data().posterUrl || ''),
        backdropUrl: String(d.data().backdropUrl || ''),
        currentTime: Number(d.data().currentTime || 0),
        duration: Number(d.data().duration || 1),
        updatedAt: new Date().toISOString(),
      }));

      set({
        profiles: loadedProfiles,
        activeProfile: loadedProfiles[0] ?? null,
        myListIds,
        continueWatching,
      });
    } catch (error) {
      if (String(error).includes('permission')) {
        handleFirestoreError(error, OperationType.LIST, userPath);
      }
    }
  },

  enterGuestMode: async () => {
    if (get().authPending !== 'none') return;
    const profiles = get().profiles;
    const fallbackProfile: ViewerProfile = {
      id: 'prof-guest',
      ownerId: get().guestId || 'guest-local',
      name: 'Guest',
      avatarKey: 'crimson',
      isKids: false,
      language: get().language,
    };
    const selectableProfile =
      profiles.find((p) => p.id === get().activeProfile?.id) ?? profiles[0] ?? fallbackProfile;
    const nextProfiles = profiles.length > 0 ? profiles : [fallbackProfile];

    // Optimistically mark the session as guest so the buttons can never feel dead:
    // Firebase Anonymous auth is only needed for shared Watch Together rooms.
    const commitGuest = () => {
      saveLocalSnapshot({
        isGuest: true,
        profiles: nextProfiles,
        activeProfileId: selectableProfile.id,
      });
      set({
        isGuest: true,
        profiles: nextProfiles,
        activeProfile: selectableProfile,
        authPending: 'none',
        authError: null,
      });
    };

    // Local-only guest identity already exists (default profiles are seeded
    // locally), so entering guest mode never has to wait on the network.
    commitGuest();

    try {
      const credential = await signInAnonymously(auth);
      saveLocalSnapshot({ isGuest: true, guestId: credential.user.uid });
      set({ guestId: credential.user.uid, authPending: 'none' });
    } catch (error) {
      const info = describeAuthError(error);
      console.warn('AllFlix: anonymous sign-in unavailable, continuing as local guest.', info.kind);
      set({ authPending: 'none' });
      get().showToast(
        info.kind === 'provider-disabled'
          ? 'Browsing locally as guest. Enable Anonymous sign-in in Firebase to join Watch Together rooms.'
          : 'Browsing locally as guest. Shared rooms need a Firebase connection.',
        'info',
      );
    }
  },

  signInGoogle: async () => {
    if (get().authPending !== 'none') return;
    const env = describeSignInEnvironment();
    set({ authPending: 'google', authError: null });

    // A popup cannot survive inside an embedded frame, so go straight to the
    // redirect flow there instead of opening a window the browser will kill.
    if (env.isEmbedded) {
      try {
        await signInWithRedirect(auth, googleProvider);
        return;
      } catch (error) {
        const info = describeAuthError(error);
        set({
          authPending: 'none',
          authError: info.message,
          authNeedsTopLevelTab: true,
        });
        get().showToast(info.message, 'error');
        return;
      }
    }

    const startedAt = Date.now();
    try {
      await signInWithPopup(auth, googleProvider);
      set({ authPending: 'none', authError: null, authNeedsTopLevelTab: false });
      get().showToast('Signed in to AllFlix', 'success');
    } catch (error) {
      const info = describeAuthError(error);

      // A popup that dies instantly was never shown to the user — the browser
      // or an extension blocked it. Report that honestly instead of "cancelled".
      if (info.kind === 'cancelled' && isInstantPopupClose(startedAt, Date.now())) {
        const message =
          'Your browser blocked the Google sign-in window. Allow pop-ups for this site, or open the app in a new tab and try again.';
        set({
          authPending: 'none',
          authError: message,
          authNeedsTopLevelTab: true,
        });
        get().showToast(message, 'error');
        return;
      }

      if (info.kind === 'cancelled') {
        set({ authPending: 'none', authError: null });
        return;
      }

      // Popup blocked/unsupported: retry with a full-page redirect, which works
      // wherever the domain is authorized.
      if (info.kind === 'popup-blocked' || info.kind === 'network') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectError) {
          const redirectInfo = describeAuthError(redirectError);
          set({
            authPending: 'none',
            authError: redirectInfo.message,
            authNeedsTopLevelTab: redirectInfo.isEnvironmentIssue,
          });
          get().showToast(redirectInfo.message, 'error');
          return;
        }
      }

      set({
        authPending: 'none',
        authError: info.message,
        authNeedsTopLevelTab: info.isEnvironmentIssue,
      });
      get().showToast(info.message, 'error');
    }
  },

  continueGoogleInNewTab: () => {
    const url = buildSignInUrl(window.location.href);
    if (openTopLevelTab(url)) {
      set({ authError: null });
      get().showToast('Opened a sign-in tab. Finish there, then come back — you stay signed in.', 'info');
      return;
    }
    set({ authError: `Allow pop-ups to open the sign-in tab, or copy this link: ${url}` });
    get().showToast('Could not open a new tab — allow pop-ups and try again.', 'error');
  },

  startGoogleRedirect: async () => {
    if (get().authPending !== 'none') return;
    set({ authPending: 'google', authError: null });
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (error) {
      const info = describeAuthError(error);
      set({ authPending: 'none', authError: info.message });
      get().showToast(info.message, 'error');
    }
  },

  checkRedirectSignInResult: async () => {
    try {
      const result = await getRedirectResult(auth);
      if (result?.user) {
        set({ authError: null, authNeedsTopLevelTab: false, authPending: 'none' });
        get().showToast('Signed in to AllFlix', 'success');
      }
    } catch (error) {
      const info = describeAuthError(error);
      if (info.kind === 'cancelled') return;
      set({ authError: info.message, authPending: 'none', authNeedsTopLevelTab: info.isEnvironmentIssue });
    }
  },

  dismissAuthError: () => set({ authError: null, authNeedsTopLevelTab: false }),

  signOut: async () => {
    try {
      await fbSignOut(auth);
    } catch {
      // ignore if guest
    }
    saveLocalSnapshot({ isGuest: false, activeProfileId: null });
    set({ firebaseUser: null, isGuest: false, activeProfile: null, authError: null, authPending: 'none' });
  },

  selectProfile: (profile) => {
    saveLocalSnapshot({ activeProfileId: profile.id });
    set({ activeProfile: profile, language: profile.language });
  },

  clearActiveProfile: () => {
    saveLocalSnapshot({ activeProfileId: null });
    set({ activeProfile: null });
  },

  createProfile: async (name, avatarKey, isKids) => {
    const cleanName = name.trim().slice(0, 32);
    if (!cleanName) return;
    const { firebaseUser, guestId, language, profiles } = get();
    const id = `prof-${Date.now().toString(36)}`;
    const ownerId = firebaseUser?.uid ?? guestId;
    const newProfile: ViewerProfile = {
      id,
      ownerId,
      name: cleanName,
      avatarKey,
      isKids,
      language,
    };
    const nextProfiles = [...profiles, newProfile];
    saveLocalSnapshot({ profiles: nextProfiles });
    set({ profiles: nextProfiles });

    if (firebaseUser) {
      const path = `users/${firebaseUser.uid}/profiles/${id}`;
      try {
        await setDoc(doc(db, `users/${firebaseUser.uid}/profiles`, id), {
          ownerId: firebaseUser.uid,
          name: cleanName,
          avatarKey,
          isKids,
          language,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    }
    get().showToast(`Profile "${cleanName}" created`, 'success');
  },

  toggleMyList: async (movie) => {
    const { myListIds, firebaseUser } = get();
    const exists = myListIds.includes(movie.id);
    const nextIds = exists ? myListIds.filter((id) => id !== movie.id) : [movie.id, ...myListIds];

    saveLocalSnapshot({ myListIds: nextIds });
    set({ myListIds: nextIds });
    get().showToast(
      exists ? `Removed "${movie.title}" from My List` : `Added "${movie.title}" to My List`,
      'info',
    );

    if (firebaseUser && /^[a-zA-Z0-9_-]+$/.test(movie.id)) {
      const path = `users/${firebaseUser.uid}/myList/${movie.id}`;
      try {
        if (exists) {
          await deleteDoc(doc(db, `users/${firebaseUser.uid}/myList`, movie.id));
        } else {
          await setDoc(doc(db, `users/${firebaseUser.uid}/myList`, movie.id), {
            ownerId: firebaseUser.uid,
            movieId: movie.id,
            title: movie.title.slice(0, 200),
            posterUrl: movie.posterUrl.slice(0, 500),
            backdropUrl: movie.backdropUrl.slice(0, 500),
            year: movie.year,
            rating: movie.rating,
            addedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, exists ? OperationType.DELETE : OperationType.CREATE, path);
      }
    }
  },

  saveWatchProgress: async (movie, currentTime, duration) => {
    if (duration <= 0) return;
    const item: WatchProgressItem = {
      movieId: movie.id,
      title: movie.title,
      posterUrl: movie.posterUrl,
      backdropUrl: movie.backdropUrl,
      currentTime: Math.max(0, Math.round(currentTime)),
      duration: Math.max(1, Math.round(duration)),
      updatedAt: new Date().toISOString(),
    };

    const existing = get().continueWatching.filter((p) => p.movieId !== movie.id);
    const next = [item, ...existing].slice(0, 16);
    saveLocalSnapshot({ continueWatching: next });
    set({ continueWatching: next });

    const { firebaseUser } = get();
    if (firebaseUser && /^[a-zA-Z0-9_-]+$/.test(movie.id)) {
      const path = `users/${firebaseUser.uid}/progress/${movie.id}`;
      try {
        await setDoc(doc(db, `users/${firebaseUser.uid}/progress`, movie.id), {
          ownerId: firebaseUser.uid,
          movieId: movie.id,
          title: movie.title.slice(0, 200),
          posterUrl: movie.posterUrl.slice(0, 500),
          backdropUrl: movie.backdropUrl.slice(0, 500),
          currentTime: item.currentTime,
          duration: item.duration,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    }
  },

  blockUser: async (targetUserId) => {
    const cleanId = targetUserId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanId) return;
    const next = Array.from(new Set([...get().blockedUserIds, cleanId]));
    saveLocalSnapshot({ blockedUserIds: next });
    set({ blockedUserIds: next });
    get().showToast('User blocked from your chat feed', 'info');

    const { firebaseUser } = get();
    if (firebaseUser) {
      const path = `users/${firebaseUser.uid}/blocked/${cleanId}`;
      try {
        await setDoc(doc(db, `users/${firebaseUser.uid}/blocked`, cleanId), {
          ownerId: firebaseUser.uid,
          blockedUserId: cleanId,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    }
  },

  reportUser: async (reportedUserId, roomId, reason) => {
    const cleanReason = reason.trim().slice(0, 500);
    if (cleanReason.length < 3) return;
    const { firebaseUser } = get();
    if (firebaseUser) {
      const reportId = `rep-${Date.now().toString(36)}`;
      const path = `reports/${reportId}`;
      try {
        await setDoc(doc(db, 'reports', reportId), {
          reporterId: firebaseUser.uid,
          reportedUserId: reportedUserId.slice(0, 128),
          roomId: roomId.slice(0, 64),
          reason: cleanReason,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    }
    get().showToast('Safety report submitted', 'success');
  },

  setSelectedMovie: (selectedMovie) => set({ selectedMovie }),
  setPlayingMovie: (playingMovie) => set({ playingMovie }),

  showToast: (message, tone = 'info') => {
    const id = String(Date.now());
    set({ toast: { id, message, tone } });
    setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3400);
  },
}));
