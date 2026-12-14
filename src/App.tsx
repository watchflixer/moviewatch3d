import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase';
import { useAppStore } from './store/useAppStore';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { SplashIntro } from './components/auth/SplashIntro';
import { AuthProfileGate } from './components/auth/AuthProfileGate';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { MovieDetailsModal } from './components/catalog/MovieDetailsModal';
import { CustomYouTubePlayer } from './components/player/CustomYouTubePlayer';
import { SkeletonRow } from './components/ui/SkeletonRow';
import { MovieItem } from './types/allflix';
import { hasSignInRequest } from './utils/authEnvironment';

const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })));
const BrowsePage = lazy(() => import('./pages/BrowsePage').then((m) => ({ default: m.BrowsePage })));
const VivaFilmsPage = lazy(() => import('./pages/VivaFilmsPage').then((m) => ({ default: m.VivaFilmsPage })));
const SearchPage = lazy(() => import('./pages/SearchPage').then((m) => ({ default: m.SearchPage })));
const MyListPage = lazy(() => import('./pages/MyListPage').then((m) => ({ default: m.MyListPage })));
const LegalPage = lazy(() => import('./pages/LegalPage').then((m) => ({ default: m.LegalPage })));
const WatchTogetherLobbyPage = lazy(() =>
  import('./pages/WatchTogetherLobbyPage').then((m) => ({ default: m.WatchTogetherLobbyPage })),
);
const WatchTogetherRoomPage = lazy(() =>
  import('./pages/WatchTogetherRoomPage').then((m) => ({ default: m.WatchTogetherRoomPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const AppShell: React.FC = () => {
  const navigate = useNavigate();
  const {
    splashDone,
    firebaseUser,
    isGuest,
    activeProfile,
    selectedMovie,
    playingMovie,
    continueWatching,
    toast,
    authReady,
    setAuthState,
    checkRedirectSignInResult,
    startGoogleRedirect,
    setSelectedMovie,
    setPlayingMovie,
  } = useAppStore();

  const [watchTogetherMovie, setWatchTogetherMovie] = useState<MovieItem | null>(null);

  useEffect(() => {
    // Completes a redirect-based Google sign-in after the browser returns here.
    void checkRedirectSignInResult();

    // A dedicated sign-in tab (?signin=1) starts the Google redirect itself.
    // This tab is top-level, so no pop-up is involved and the flow always works.
    if (hasSignInRequest(window.location.search)) {
      window.history.replaceState({}, '', window.location.pathname);
      void startGoogleRedirect();
    }

    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        void setAuthState(
          user
            ? {
                uid: user.uid,
                email: user.email,
                displayName: user.displayName,
                emailVerified: user.emailVerified,
                isAnonymous: user.isAnonymous,
              }
            : null,
        );
      },
      (error) => {
        // Initialization failure (offline, blocked domain, invalid config).
        // Surface it as a resolved auth state so the gate never stays blank.
        console.warn('AllFlix: auth initialization failed', error);
        useAppStore.setState({ authReady: true });
      },
    );
    return unsub;
  }, [setAuthState, checkRedirectSignInResult, startGoogleRedirect]);

  const handleWatchTogether = (movie: MovieItem) => {
    setWatchTogetherMovie(movie);
    setSelectedMovie(null);
    setPlayingMovie(null);
    navigate('/watch-together');
  };

  if (!splashDone) {
    return <SplashIntro />;
  }

  if (!authReady) {
    // Firebase is still restoring the session — showing the gate here made the
    // sign-in buttons appear inert because the profile list was not ready yet.
    return (
      <div className="min-h-screen bg-[#0B0B0F] text-white flex flex-col items-center justify-center gap-5 p-6">
        <div
          role="status"
          aria-live="polite"
          className="w-10 h-10 rounded-full border-2 border-white/15 border-t-[#E50914] animate-spin"
        />
        <p className="text-sm text-[#9AA1B2]">Restoring your session…</p>
      </div>
    );
  }

  const readyToBrowse = (Boolean(firebaseUser) || isGuest) && Boolean(activeProfile);
  if (!readyToBrowse) {
    return <AuthProfileGate />;
  }

  const initialProgress = playingMovie
    ? continueWatching.find((p) => p.movieId === playingMovie.id)?.currentTime ?? 0
    : 0;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--af-bg)] text-[var(--af-text)]">
      <Navbar />

      <div className="flex-1">
        <Suspense
          fallback={
            <div className="py-10">
              <SkeletonRow title="Loading screen" />
            </div>
          }
        >
          <Routes>
            <Route path="/" element={<HomePage onWatchTogether={handleWatchTogether} />} />
            <Route path="/browse" element={<BrowsePage onWatchTogether={handleWatchTogether} />} />
            <Route path="/viva-films" element={<VivaFilmsPage onWatchTogether={handleWatchTogether} />} />
            <Route path="/search" element={<SearchPage onWatchTogether={handleWatchTogether} />} />
            <Route path="/my-list" element={<MyListPage onWatchTogether={handleWatchTogether} />} />
            <Route
              path="/watch-together"
              element={
                <WatchTogetherLobbyPage
                  preselectedMovie={watchTogetherMovie}
                  onClearPreselected={() => setWatchTogetherMovie(null)}
                />
              }
            />
            <Route path="/room/:roomId" element={<WatchTogetherRoomPage />} />
            <Route path="/legal" element={<LegalPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </div>

      <Footer />

      {selectedMovie && (
        <MovieDetailsModal
          movie={selectedMovie}
          onClose={() => setSelectedMovie(null)}
          onWatchTogether={handleWatchTogether}
        />
      )}

      {playingMovie && (
        <CustomYouTubePlayer
          movie={playingMovie}
          initialTime={initialProgress}
          onClose={() => setPlayingMovie(null)}
          onWatchTogether={handleWatchTogether}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 px-4 py-3 rounded-xl text-xs sm:text-sm font-semibold shadow-xl border ${
            toast.tone === 'error'
              ? 'bg-[#E50914] text-white border-[#E50914]'
              : toast.tone === 'success'
                ? 'bg-[#10B981] text-black border-[#10B981]'
                : 'bg-[var(--af-surface)] text-[var(--af-text)] border-[var(--af-border)]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <AppShell />
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
