import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MovieItem } from '../../types/allflix';
import { MovieCard } from './MovieCard';

export const MovieRow: React.FC<{
  title: string;
  subtitle?: string;
  movies: MovieItem[];
  progressByMovieId?: Record<string, number>;
  onWatchTogether: (movie: MovieItem) => void;
}> = ({ title, subtitle, movies, progressByMovieId, onWatchTogether }) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  if (movies.length === 0) return null;

  const scrollRow = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(320, el.clientWidth * 0.75), behavior: 'smooth' });
  };

  return (
    <section className="space-y-4 px-4 sm:px-8 lg:px-12 py-3">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight">{title}</h2>
          {subtitle && <p className="text-xs sm:text-sm text-[var(--af-text-muted)] mt-0.5">{subtitle}</p>}
        </div>

        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => scrollRow(-1)}
            aria-label={`Scroll ${title} left`}
            className="w-9 h-9 rounded-lg border border-[var(--af-border)] bg-[var(--af-surface)] hover:bg-[var(--af-surface-elevated)] flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollRow(1)}
            aria-label={`Scroll ${title} right`}
            className="w-9 h-9 rounded-lg border border-[var(--af-border)] bg-[var(--af-surface)] hover:bg-[var(--af-surface-elevated)] flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="flex gap-4 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory pb-2"
      >
        {movies.map((movie) => (
          <div key={movie.id} className="w-[164px] sm:w-[196px] lg:w-[218px] shrink-0 snap-start">
            <MovieCard
              movie={movie}
              progressPercent={progressByMovieId?.[movie.id]}
              onWatchTogether={onWatchTogether}
            />
          </div>
        ))}
      </div>
    </section>
  );
};
