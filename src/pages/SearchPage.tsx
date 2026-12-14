import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search as SearchIcon, X } from 'lucide-react';
import { ALL_GENRES } from '../data/catalog';
import { MovieItem } from '../types/allflix';
import { MovieCard } from '../components/catalog/MovieCard';
import { SkeletonRow } from '../components/ui/SkeletonRow';
import { useAppStore } from '../store/useAppStore';
import { getDictionary } from '../i18n/messages';
import { apiUrl } from '../lib/api';

export const SearchPage: React.FC<{ onWatchTogether: (movie: MovieItem) => void }> = ({
  onWatchTogether,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getDictionary(language);

  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [genre, setGenre] = useState('All');
  const [year, setYear] = useState('');
  const [minRating, setMinRating] = useState('0');
  const [freeOnly, setFreeOnly] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(rawQuery), 260);
    return () => window.clearTimeout(timer);
  }, [rawQuery]);

  const { data, isLoading } = useQuery({
    queryKey: ['search', debouncedQuery, genre, year, minRating],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
      if (genre !== 'All') params.set('genre', genre);
      if (year) params.set('year', year);
      if (minRating !== '0') params.set('minRating', minRating);
      const res = await fetch(apiUrl(`/api/tmdb/search?${params.toString()}`));
      if (!res.ok) return { movies: [] as MovieItem[] };
      return (await res.json()) as { movies: MovieItem[] };
    },
  });

  const results = (data?.movies ?? []).filter((m) =>
    freeOnly ? Boolean(m.hlsUrl || m.mp4Url || m.embedUrl || m.licenseBadge) : true,
  );

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-8 sm:py-10 space-y-8">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-3xl sm:text-4xl font-bold">Search Catalog</h1>
          <button
            type="button"
            onClick={() => setFreeOnly((v) => !v)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              freeOnly
                ? 'bg-[#F59E0B] text-black'
                : 'bg-[var(--af-surface)] border border-[var(--af-border)] text-[var(--af-text-muted)] hover:text-[var(--af-text)]'
            }`}
          >
            {freeOnly ? 'Showing: Free .m3u8 & Full Movies' : 'Filter: Free .m3u8 & Full Movies'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-6 relative">
            <label htmlFor="search-catalog-input" className="sr-only">
              Search movies
            </label>
            <SearchIcon className="w-4 h-4 text-[var(--af-text-muted)] absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              id="search-catalog-input"
              type="search"
              value={rawQuery}
              onChange={(e) => setRawQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full min-h-[46px] pl-11 pr-10 rounded-xl bg-[var(--af-surface)] border border-[var(--af-border)] text-sm focus:outline-none focus:border-[#E50914]"
            />
            {rawQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setRawQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--af-text-muted)] hover:text-[var(--af-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="filter-genre" className="sr-only">Filter by Genre</label>
            <select
              id="filter-genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--af-surface)] border border-[var(--af-border)] text-sm"
            >
              {ALL_GENRES.map((g) => (
                <option key={g} value={g}>
                  {g === 'All' ? 'All Genres' : g}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="filter-year" className="sr-only">Filter by Year</label>
            <select
              id="filter-year"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--af-surface)] border border-[var(--af-border)] text-sm"
            >
              <option value="">Any Year</option>
              <option value="2024">2024</option>
              <option value="2023">2023</option>
              <option value="2022">2022</option>
              <option value="2021">2021</option>
              <option value="2020">2020</option>
              <option value="2019">2019</option>
              <option value="2018">2018</option>
              <option value="2017">2017</option>
              <option value="2014">2014</option>
              <option value="2013">2013</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="filter-rating" className="sr-only">Minimum Rating</label>
            <select
              id="filter-rating"
              value={minRating}
              onChange={(e) => setMinRating(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--af-surface)] border border-[var(--af-border)] text-sm"
            >
              <option value="0">Any Rating</option>
              <option value="8.5">8.5★ &amp; Up</option>
              <option value="8.0">8.0★ &amp; Up</option>
              <option value="7.5">7.5★ &amp; Up</option>
            </select>
          </div>
        </div>
      </div>

      {isLoading ? (
        <SkeletonRow title="Searching movies" />
      ) : results.length === 0 ? (
        <div className="rounded-2xl border border-[var(--af-border)] bg-[var(--af-surface)] p-12 text-center space-y-2">
          <p className="font-display text-lg font-semibold">No matching titles found</p>
          <p className="text-sm text-[var(--af-text-muted)]">
            Try clearing your filters or searching another title, genre, or cast member.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs font-medium text-[var(--af-text-muted)] font-mono-tabular">
            Showing {results.length} {results.length === 1 ? 'title' : 'titles'}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            {results.map((movie) => (
              <MovieCard key={movie.id} movie={movie} onWatchTogether={onWatchTogether} />
            ))}
          </div>
        </div>
      )}
    </main>
  );
};
