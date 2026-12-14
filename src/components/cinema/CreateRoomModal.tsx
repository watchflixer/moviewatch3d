import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lock, Globe, X } from 'lucide-react';
import { CATALOG_MOVIES } from '../../data/catalog';
import { MovieItem, PlaybackControlMode, RoomSummary } from '../../types/allflix';
import { useAppStore } from '../../store/useAppStore';
import { apiUrl, isApiConfigured } from '../../lib/api';

export const CreateRoomModal: React.FC<{
  initialMovie?: MovieItem | null;
  onClose: () => void;
  onCreated: (room: RoomSummary) => void;
}> = ({ initialMovie, onClose, onCreated }) => {
  const { activeProfile, firebaseUser, guestId, showToast } = useAppStore();
  const { data: discoverData } = useQuery({
    queryKey: ['discover-catalog'],
    queryFn: async () => {
      const res = await fetch(apiUrl('/api/tmdb/discover'));
      if (!res.ok) return { movies: CATALOG_MOVIES };
      return (await res.json()) as { movies: MovieItem[] };
    },
    staleTime: 60_000,
  });

  const availableMovies = useMemo(() => {
    const base = discoverData?.movies ?? CATALOG_MOVIES;
    if (initialMovie && !base.some((m) => m.id === initialMovie.id)) {
      return [initialMovie, ...base];
    }
    return base;
  }, [discoverData?.movies, initialMovie]);

  const [movieId, setMovieId] = useState(initialMovie?.id ?? CATALOG_MOVIES[0].id);
  const [name, setName] = useState(
    initialMovie ? `${initialMovie.title} Watch Party` : 'Friday Night Screening',
  );
  const [isPrivate, setIsPrivate] = useState(false);
  const [password, setPassword] = useState('');
  const [maxSeats, setMaxSeats] = useState(64);
  const [playbackControl, setPlaybackControl] = useState<PlaybackControlMode>('everyone');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isApiConfigured) {
      showToast('Watch Together is unavailable on static GitHub Pages. Open the Render deployment to create a room.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/rooms'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          movieId,
          hostUserId: firebaseUser?.uid ?? guestId,
          hostName: activeProfile?.name ?? firebaseUser?.displayName ?? 'Guest Host',
          isPrivate,
          password: isPrivate ? password : '',
          maxSeats,
          playbackControl,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        showToast(err.error || 'Could not create theater room', 'error');
        return;
      }
      const data = (await res.json()) as { room: RoomSummary };
      onCreated(data.room);
    } catch {
      showToast('Network error creating room', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Watch Together room"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] p-6 sm:p-8 space-y-5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold">Open a Watch Together Theater</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create room modal"
            className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-[var(--af-surface-elevated)] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="room-name" className="block text-xs font-medium text-[var(--af-text-muted)]">
            Theater Name
          </label>
          <input
            id="room-name"
            type="text"
            required
            maxLength={64}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--af-bg)] border border-[var(--af-border)] text-sm focus:outline-none focus:border-[#E50914]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="room-movie" className="block text-xs font-medium text-[var(--af-text-muted)]">
            Feature Presentation
          </label>
          <select
            id="room-movie"
            value={movieId}
            onChange={(e) => {
              const id = e.target.value;
              setMovieId(id);
              const found = availableMovies.find((m) => m.id === id);
              if (found) setName(`${found.title} Watch Party`);
            }}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--af-bg)] border border-[var(--af-border)] text-sm"
          >
            {availableMovies.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} ({m.year})
                {m.isLiveChannel
                  ? ' [LIVE .M3U8]'
                  : m.hlsUrl
                    ? ' [.M3U8]'
                    : m.isVivaFilm
                      ? ' [PINOY FULL]'
                      : m.mp4Url || m.embedUrl || m.youtubeId
                        ? ' [FULL MOVIE]'
                        : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setIsPrivate(false)}
            className={`p-3 rounded-xl border text-left transition-colors ${
              !isPrivate
                ? 'border-[#E50914] bg-[#E50914]/10'
                : 'border-[var(--af-border)] bg-[var(--af-bg)]'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Globe className="w-4 h-4" />
              Public
            </div>
            <p className="text-xs text-[var(--af-text-muted)] mt-1">Listed in the live lobby</p>
          </button>

          <button
            type="button"
            onClick={() => setIsPrivate(true)}
            className={`p-3 rounded-xl border text-left transition-colors ${
              isPrivate
                ? 'border-[#E50914] bg-[#E50914]/10'
                : 'border-[var(--af-border)] bg-[var(--af-bg)]'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Lock className="w-4 h-4" />
              Private
            </div>
            <p className="text-xs text-[var(--af-text-muted)] mt-1">Invite code &amp; link only</p>
          </button>
        </div>

        {isPrivate && (
          <div className="space-y-1.5">
            <label htmlFor="room-password" className="block text-xs font-medium text-[var(--af-text-muted)]">
              Optional Room Password
            </label>
            <input
              id="room-password"
              type="password"
              maxLength={40}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Leave blank for code-only access"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--af-bg)] border border-[var(--af-border)] text-sm focus:outline-none focus:border-[#E50914]"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="room-seats" className="block text-xs font-medium text-[var(--af-text-muted)]">
              Theater Capacity
            </label>
            <select
              id="room-seats"
              value={maxSeats}
              onChange={(e) => setMaxSeats(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--af-bg)] border border-[var(--af-border)] text-sm"
            >
              <option value={32}>32 Seats (4 Rows A–D)</option>
              <option value={64}>64 Seats (8 Rows A–H)</option>
              <option value={80}>80 Seats (10 Rows A–J)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="room-control" className="block text-xs font-medium text-[var(--af-text-muted)]">
              Playback Control
            </label>
            <select
              id="room-control"
              value={playbackControl}
              onChange={(e) => setPlaybackControl(e.target.value as PlaybackControlMode)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--af-bg)] border border-[var(--af-border)] text-sm"
            >
              <option value="everyone">Everyone</option>
              <option value="host">Host Only</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-[var(--af-text-muted)] hover:text-[var(--af-text)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 rounded-xl bg-[#E50914] hover:bg-[#c80812] disabled:opacity-50 text-white text-sm font-semibold transition-colors"
          >
            {submitting ? 'Opening Theater...' : 'Launch 3D Room'}
          </button>
        </div>
      </form>
    </div>
  );
};
