import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Armchair, KeyRound, Plus, Users } from 'lucide-react';
import { MovieItem, RoomSummary } from '../types/allflix';
import { useAppStore } from '../store/useAppStore';
import { getDictionary } from '../i18n/messages';
import { CreateRoomModal } from '../components/cinema/CreateRoomModal';
import { SkeletonRow } from '../components/ui/SkeletonRow';
import { apiUrl, isApiConfigured } from '../lib/api';

export const WatchTogetherLobbyPage: React.FC<{
  preselectedMovie?: MovieItem | null;
  onClearPreselected?: () => void;
}> = ({ preselectedMovie, onClearPreselected }) => {
  const navigate = useNavigate();
  const { language, showToast } = useAppStore();
  const t = getDictionary(language);

  const [showCreate, setShowCreate] = useState(Boolean(preselectedMovie));
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['public-rooms'],
    queryFn: async () => {
      const res = await fetch(apiUrl('/api/rooms'));
      if (!res.ok) return { rooms: [] as RoomSummary[] };
      return (await res.json()) as { rooms: RoomSummary[] };
    },
    refetchInterval: 8000,
  });

  const rooms = data?.rooms ?? [];

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    try {
      const res = await fetch(apiUrl('/api/rooms/join-by-code'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: joinCode.trim().toUpperCase(), password: joinPassword || undefined }),
      });
      const body = (await res.json()) as {
        room?: RoomSummary;
        error?: string;
        requiresPassword?: boolean;
      };
      if (res.status === 401 || res.status === 403) {
        setNeedsPassword(true);
        showToast(body.error || 'Password required for this room', 'error');
        return;
      }
      if (!res.ok || !body.room) {
        showToast(body.error || 'Theater not found', 'error');
        return;
      }
      navigate(`/room/${body.room.id}`);
    } catch {
      showToast('Failed to look up theater code', 'error');
    }
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-8 sm:py-10 space-y-10">
      {/* Header & Actions */}
      <section className="rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] p-6 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
        <div className="space-y-3 max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-[#F59E0B]">
            REAL-TIME 3D SHARED CINEMA
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
            {t.roomLobbyTitle}
          </h1>
          <p className="text-sm sm:text-base text-[var(--af-text-muted)] leading-relaxed">
            Pick an open theater or launch your own screening room. Claim your 3D seat, dim the hall lights, talk over WebRTC voice, and watch in frame-accurate sync.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#E50914] hover:bg-[#c80812] text-white text-sm font-semibold whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" />
            {t.createRoom}
          </button>
        </div>
      </section>

      {/* Join by Invite Code */}
      <section className="rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] p-6 space-y-4">
        <h2 className="font-display text-lg font-bold flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#F59E0B]" />
          {t.joinByCode}
        </h2>
        <form onSubmit={(e) => void handleJoinByCode(e)} className="flex flex-wrap items-center gap-3">
          <label htmlFor="invite-code-input" className="sr-only">
            6-digit theater code
          </label>
          <input
            id="invite-code-input"
            type="text"
            maxLength={8}
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="Code (e.g. FLIX26)"
            className="w-full sm:w-72 min-h-[44px] px-4 rounded-xl bg-[var(--af-bg)] border border-[var(--af-border)] text-sm font-mono-tabular focus:outline-none focus:border-[#E50914]"
          />

          {needsPassword && (
            <>
              <label htmlFor="invite-password-input" className="sr-only">
                Room password
              </label>
              <input
                id="invite-password-input"
                type="password"
                value={joinPassword}
                onChange={(e) => setJoinPassword(e.target.value)}
                placeholder="Room password"
                className="w-full sm:w-52 min-h-[44px] px-4 rounded-xl bg-[var(--af-bg)] border border-[var(--af-border)] text-sm focus:outline-none focus:border-[#E50914]"
              />
            </>
          )}

          <button
            type="submit"
            className="min-h-[44px] px-5 rounded-xl bg-[var(--af-surface-elevated)] hover:opacity-90 border border-[var(--af-border)] text-sm font-semibold transition-colors"
          >
            Enter Theater
          </button>
        </form>
      </section>

      {/* Public Rooms List */}
      <section className="space-y-5">
        {!isApiConfigured && (
          <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-[var(--af-text-muted)]">
            GitHub Pages hosts only the static website, so Watch Together rooms are unavailable here. Open the full-stack Render deployment to create or join rooms.
          </div>
        )}
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold">{t.publicRooms}</h2>
          <button
            type="button"
            onClick={() => void refetch()}
            className="text-xs font-medium text-[var(--af-text-muted)] hover:text-[var(--af-text)]"
          >
            Refresh Lobby
          </button>
        </div>

        {isLoading ? (
          <SkeletonRow title="Loading live theaters" />
        ) : rooms.length === 0 ? (
          <div className="rounded-2xl border border-[var(--af-border)] bg-[var(--af-surface)] p-12 text-center space-y-3">
            <p className="font-display text-lg font-semibold">No public screenings running right now</p>
            <p className="text-sm text-[var(--af-text-muted)]">
              Create the first screening room above and invite friends with a 6-digit code.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {rooms.map((room) => {
              const seatsLeft = Math.max(0, room.maxSeats - room.occupiedCount);
              return (
                <article
                  key={room.id}
                  className="rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] overflow-hidden flex flex-col justify-between hover:border-[#E50914] transition-colors"
                >
                  <div className="flex gap-4 p-5">
                    <img
                      src={room.moviePosterUrl}
                      alt={room.movieTitle}
                      referrerPolicy="no-referrer"
                      className="w-20 h-28 object-cover rounded-xl shrink-0 bg-[#0B0B0F]"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-xs font-mono-tabular text-[#F59E0B]">
                        Code {room.code} · {room.playbackControl === 'host' ? 'Host Control' : 'Shared Control'}
                      </p>
                      <h3 className="font-display font-bold text-base leading-snug line-clamp-2">
                        {room.name}
                      </h3>
                      <p className="text-xs text-[var(--af-text-muted)] truncate">
                        Playing: {room.movieTitle}
                      </p>
                      <p className="text-xs text-[var(--af-text-muted)] truncate">
                        Host: {room.hostName}
                      </p>
                    </div>
                  </div>

                  <div className="px-5 py-3.5 border-t border-[var(--af-border)] bg-[var(--af-bg)]/50 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-4 text-xs font-mono-tabular text-[var(--af-text-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        {room.viewerCount} watching
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Armchair className="w-3.5 h-3.5" />
                        {seatsLeft} seats left
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(`/room/${room.id}`)}
                      className="px-4 py-2 rounded-lg bg-[#E50914] hover:bg-[#c80812] text-white text-xs font-semibold whitespace-nowrap transition-colors"
                    >
                      Join Room
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {showCreate && (
        <CreateRoomModal
          initialMovie={preselectedMovie}
          onClose={() => {
            setShowCreate(false);
            onClearPreselected?.();
          }}
          onCreated={(room) => {
            setShowCreate(false);
            onClearPreselected?.();
            navigate(`/room/${room.id}`);
          }}
        />
      )}
    </main>
  );
};
