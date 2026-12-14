import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Play, Users } from 'lucide-react';
import { MovieItem } from '../types/allflix';
import { CATALOG_MOVIES } from '../data/catalog';
import { MovieCard } from '../components/catalog/MovieCard';
import { useAppStore } from '../store/useAppStore';
import { SkeletonRow } from '../components/ui/SkeletonRow';
import { apiUrl } from '../lib/api';

export const VivaFilmsPage: React.FC<{ onWatchTogether: (movie: MovieItem) => void }> = ({
  onWatchTogether,
}) => {
  const setPlayingMovie = useAppStore((s) => s.setPlayingMovie);

  const { data, isLoading } = useQuery({
    queryKey: ['viva-films'],
    queryFn: async () => {
      const res = await fetch(apiUrl('/api/viva-films'));
      if (!res.ok) {
        return {
          channelName: 'Viva Films Official',
          channelUrl: 'https://www.youtube.com/@VivaFilms',
          movies: CATALOG_MOVIES.filter((m) => m.isVivaFilm),
        };
      }
      return (await res.json()) as {
        channelName: string;
        channelUrl: string;
        movies: MovieItem[];
      };
    },
    staleTime: 60_000,
  });

  const vivaMovies = data?.movies ?? CATALOG_MOVIES.filter((m) => m.isVivaFilm);
  const spotlight = vivaMovies[0];

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-8 sm:py-10 space-y-10">
      {/* Brand Spotlight Header */}
      <section className="rounded-2xl overflow-hidden border border-[var(--af-border)] bg-[var(--af-surface)] grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-wider text-[#F59E0B]">
              VIVA FILMS &amp; TAGALOG FULL MOVIES · LIVE PH .M3U8
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight">
              Tagalog Full Movies &amp; Viva Films Showcase
            </h1>
            <p className="text-sm sm:text-base text-[var(--af-text-muted)] leading-relaxed max-w-xl">
              Stream official full-length Tagalog movies from Viva Films, ABS-CBN Star Cinema, Regal Entertainment, GMA Pictures, and TBA Studios plus live Philippine broadcast feeds—100% free, legal, and Watch Together ready.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {spotlight && (
              <>
                <button
                  type="button"
                  onClick={() => setPlayingMovie(spotlight)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#E50914] hover:bg-[#c80812] text-white text-sm font-semibold transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Watch Featured ({spotlight.title})
                </button>
                <button
                  type="button"
                  onClick={() => onWatchTogether(spotlight)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[var(--af-border)] hover:bg-[var(--af-surface-elevated)] text-sm font-semibold transition-colors"
                >
                  <Users className="w-4 h-4" />
                  Host Watch Party
                </button>
              </>
            )}
            <a
              href={data?.channelUrl || 'https://www.youtube.com/@VivaFilms'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-3 text-sm font-medium text-[var(--af-text-muted)] hover:text-[var(--af-text)]"
            >
              Official YouTube Channel
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>

        {spotlight && (
          <div className="lg:col-span-5 relative min-h-[260px] bg-[#0B0B0F]">
            <img
              src={spotlight.backdropUrl}
              alt={spotlight.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
            <div className="absolute bottom-4 left-5 right-5 text-white">
              <p className="font-display font-bold text-lg">{spotlight.title}</p>
              <p className="text-xs text-white/75">
                {spotlight.year} · ★ {spotlight.rating.toFixed(1)} · {spotlight.genres.join(' / ')}
              </p>
            </div>
          </div>
        )}
      </section>

      {isLoading ? (
        <SkeletonRow title="Loading Viva Films" />
      ) : (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-bold">Available Pinoy Full Movies &amp; Live PH TV</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            {vivaMovies.map((movie) => (
              <MovieCard key={movie.id} movie={movie} onWatchTogether={onWatchTogether} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
};
