import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ALL_GENRES, CATALOG_MOVIES } from '../data/catalog';
import { MovieItem } from '../types/allflix';
import { MovieCard } from '../components/catalog/MovieCard';
import { SkeletonRow } from '../components/ui/SkeletonRow';
import { apiUrl } from '../lib/api';

type StreamFilter = 'all' | 'free-all' | 'live-m3u8' | 'full-movies';

export const BrowsePage: React.FC<{ onWatchTogether: (movie: MovieItem) => void }> = ({
  onWatchTogether,
}) => {
  const [selectedGenre, setSelectedGenre] = useState('All');
  const [streamFilter, setStreamFilter] = useState<StreamFilter>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['discover-catalog'],
    queryFn: async () => {
      const res = await fetch(apiUrl('/api/tmdb/discover'));
      if (!res.ok) return { movies: CATALOG_MOVIES };
      return (await res.json()) as { movies: MovieItem[] };
    },
    staleTime: 60_000,
  });

  const movies = useMemo(() => {
    let list = data?.movies ?? CATALOG_MOVIES;
    if (streamFilter === 'free-all') {
      list = list.filter((m) => Boolean(m.hlsUrl || m.mp4Url || m.embedUrl || m.licenseBadge));
    } else if (streamFilter === 'live-m3u8') {
      list = list.filter((m) => Boolean(m.isLiveChannel && m.hlsUrl));
    } else if (streamFilter === 'full-movies') {
      list = list.filter((m) => !m.isLiveChannel && Boolean(m.hlsUrl || m.mp4Url || m.embedUrl || m.licenseBadge));
    }
    if (selectedGenre !== 'All') {
      list = list.filter((m) => m.genres.includes(selectedGenre));
    }
    return list;
  }, [data, selectedGenre, streamFilter]);

  const streamTabs: Array<{ id: StreamFilter; label: string }> = [
    { id: 'all', label: 'All Full Titles' },
    { id: 'free-all', label: 'Free .m3u8 & Full Movies' },
    { id: 'live-m3u8', label: 'Live TV (.m3u8)' },
    { id: 'full-movies', label: 'Public Domain & Open Cinema' },
  ];

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-8 sm:py-10 space-y-6">
      <div className="space-y-2">
        <h1 className="font-display text-3xl sm:text-4xl font-bold">Browse Full Movies &amp; Live .M3U8 Channels</h1>
        <p className="text-sm text-[var(--af-text-muted)]">
          Filter 24/7 FAST .m3u8 channels, full-length public domain movies, and open cinema streams — zero trailers.
        </p>
      </div>

      {/* Stream Type Quick Filter */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Stream source filter">
        {streamTabs.map((tab) => {
          const active = tab.id === streamFilter;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStreamFilter(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#F59E0B] text-black'
                  : 'bg-[var(--af-surface)] border border-[var(--af-border)] text-[var(--af-text-muted)] hover:text-[var(--af-text)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Interactive Genre Tabs */}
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
          <p className="font-display text-lg font-semibold">No titles found for those filters</p>
          <p className="text-sm text-[var(--af-text-muted)]">Try resetting the stream or genre filter above.</p>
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
