import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ALL_GENRES, CATALOG_MOVIES } from '../data/catalog';
import { MovieItem } from '../types/allflix';
import { MovieCard } from '../components/catalog/MovieCard';
import { SkeletonRow } from '../components/ui/SkeletonRow';

export const BrowsePage: React.FC<{ onWatchTogether: (movie: MovieItem) => void }> = ({
  onWatchTogether,
}) => {
  const [selectedGenre, setSelectedGenre] = useState('All');

  const { data, isLoading } = useQuery({
    queryKey: ['discover-catalog'],
    queryFn: async () => {
      const res = await fetch('/api/tmdb/discover');
      if (!res.ok) return { movies: CATALOG_MOVIES };
      return (await res.json()) as { movies: MovieItem[] };
    },
    staleTime: 60_000,
  });

  const movies = useMemo(() => {
    const list = data?.movies ?? CATALOG_MOVIES;
    if (selectedGenre === 'All') return list;
    return list.filter((m) => m.genres.includes(selectedGenre));
  }, [data, selectedGenre]);

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-8 sm:py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl sm:text-4xl font-bold">Browse by Genre</h1>
        <p className="text-sm text-[var(--af-text-muted)]">
          Explore curated legal streams, open cinema archives, and theatrical trailers.
        </p>
      </div>

      {/* Interactive Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1" role="tablist" aria-label="Genre filter">
        {ALL_GENRES.map((genre) => {
          const active = genre === selectedGenre;
          return (
            <button
              key={genre}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedGenre(genre)}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#E50914] text-white'
                  : 'bg-[var(--af-surface)] border border-[var(--af-border)] text-[var(--af-text-muted)] hover:text-[var(--af-text)]'
              }`}
            >
              {genre}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <SkeletonRow title="Loading genre catalog" />
      ) : movies.length === 0 ? (
        <div className="rounded-2xl border border-[var(--af-border)] bg-[var(--af-surface)] p-12 text-center space-y-2">
          <p className="font-display text-lg font-semibold">No titles found in {selectedGenre}</p>
          <p className="text-sm text-[var(--af-text-muted)]">Try selecting another genre above.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
          {movies.map((movie) => (
            <MovieCard key={movie.id} movie={movie} onWatchTogether={onWatchTogether} />
          ))}
        </div>
      )}
    </main>
  );
};
