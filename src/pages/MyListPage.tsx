import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CATALOG_MOVIES } from '../data/catalog';
import { useAppStore } from '../store/useAppStore';
import { MovieItem } from '../types/allflix';
import { MovieCard } from '../components/catalog/MovieCard';
import { apiUrl } from '../lib/api';

export const MyListPage: React.FC<{ onWatchTogether: (movie: MovieItem) => void }> = ({
  onWatchTogether,
}) => {
  const { myListIds, continueWatching } = useAppStore();
  const { data } = useQuery({
    queryKey: ['discover-catalog'],
    queryFn: async () => {
      const res = await fetch(apiUrl('/api/tmdb/discover'));
      if (!res.ok) return { movies: CATALOG_MOVIES };
      return (await res.json()) as { movies: MovieItem[] };
    },
    staleTime: 60_000,
  });

  const catalog = useMemo(() => data?.movies ?? CATALOG_MOVIES, [data?.movies]);
  const savedMovies = catalog.filter((m) => myListIds.includes(m.id));
  const continueMovies = catalog.filter((m) =>
    continueWatching.some((p) => p.movieId === m.id),
  );

  const progressMap: Record<string, number> = {};
  for (const item of continueWatching) {
    progressMap[item.movieId] = Math.round((item.currentTime / Math.max(1, item.duration)) * 100);
  }

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-8 sm:py-10 space-y-12">
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold">My List</h1>
            <p className="text-sm text-[var(--af-text-muted)] mt-1">
              Titles bookmarked for solo streaming or hosting a Watch Together cinema.
            </p>
          </div>
          <span className="text-xs font-mono-tabular text-[var(--af-text-muted)]">
            {savedMovies.length} saved
          </span>
        </div>

        {savedMovies.length === 0 ? (
          <div className="rounded-2xl border border-[var(--af-border)] bg-[var(--af-surface)] p-12 text-center space-y-4">
            <p className="font-display text-lg font-semibold">Your list is empty</p>
            <p className="text-sm text-[var(--af-text-muted)]">
              Add movies from the Home catalog or Viva Films to keep them handy here.
            </p>
            <Link
              to="/browse"
              className="inline-flex px-5 py-2.5 rounded-xl bg-[#E50914] text-white text-sm font-semibold hover:bg-[#c80812]"
            >
              Browse Catalog
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            {savedMovies.map((movie) => (
              <MovieCard key={movie.id} movie={movie} onWatchTogether={onWatchTogether} />
            ))}
          </div>
        )}
      </section>

      {continueMovies.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-bold">Continue Watching</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            {continueMovies.map((movie) => (
              <MovieCard
                key={movie.id}
                movie={movie}
                progressPercent={progressMap[movie.id]}
                onWatchTogether={onWatchTogether}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
};
