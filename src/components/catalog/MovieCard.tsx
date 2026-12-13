import React, { useRef, useState } from 'react';
import { Check, Info, Play, Plus, Star, Users } from 'lucide-react';
import { MovieItem } from '../../types/allflix';
import { useAppStore } from '../../store/useAppStore';

export const MovieCard: React.FC<{
  movie: MovieItem;
  progressPercent?: number;
  onWatchTogether: (movie: MovieItem) => void;
}> = ({ movie, progressPercent, onWatchTogether }) => {
  const { myListIds, toggleMyList, setSelectedMovie, setPlayingMovie } = useAppStore();
  const inList = myListIds.includes(movie.id);
  const [imgError, setImgError] = useState(false);
  const [previewActive, setPreviewActive] = useState(false);
  const pressTimerRef = useRef<number | null>(null);

  const handleTouchStart = () => {
    pressTimerRef.current = window.setTimeout(() => setPreviewActive(true), 420);
  };

  const handleTouchEnd = () => {
    if (pressTimerRef.current) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  return (
    <article
      className="group relative rounded-xl overflow-hidden bg-[var(--af-surface)] border border-[var(--af-border)] transition-transform duration-200 hover:-translate-y-1 hover:shadow-xl focus-within:ring-2 focus-within:ring-[#E50914]"
      onMouseEnter={() => setPreviewActive(true)}
      onMouseLeave={() => setPreviewActive(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Poster Image with Fallback */}
      <button
        type="button"
        onClick={() => setSelectedMovie(movie)}
        aria-label={`Open details for ${movie.title}`}
        className="block w-full aspect-[3/4] relative overflow-hidden text-left bg-[#14151C]"
      >
        {movie.posterUrl && !imgError ? (
          <img
            key={movie.posterUrl}
            src={movie.posterUrl}
            alt={`${movie.title} poster`}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex flex-col justify-end p-4 bg-gradient-to-br from-[#1C1E28] to-[#0B0B0F]">
            <p className="font-display font-bold text-white text-base">{movie.title}</p>
            <p className="text-xs text-[#9AA1B2] mt-1">{movie.genres.slice(0, 2).join(' · ')}</p>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent opacity-80 group-hover:opacity-95 transition-opacity" />

        {/* Legal Free Stream Badge */}
        {(movie.isLiveChannel || movie.hlsUrl || movie.mp4Url || movie.embedUrl || movie.licenseBadge) && (
          <div className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#11151C]/90 border border-white/15 backdrop-blur-sm shadow-md">
            {movie.isLiveChannel && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#E50914] animate-pulse" aria-hidden="true" />
            )}
            <span className="text-[10px] font-bold tracking-wide text-white leading-none">
              {movie.isLiveChannel ? 'LIVE .M3U8' : movie.hlsUrl ? 'HLS .M3U8' : 'FULL MOVIE'}
            </span>
          </div>
        )}

        {/* Gold Star Rating Badge */}
        <div
          aria-label={`Rated ${movie.rating.toFixed(1)}`}
          className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#11151C]/90 border border-[#FACC15]/45 backdrop-blur-sm shadow-md"
        >
          <Star className="w-3.5 h-3.5 fill-[#FACC15] text-[#FACC15]" />
          <span className="text-xs font-bold font-mono-tabular text-[#FACC15] leading-none">
            {movie.rating.toFixed(1)}
          </span>
        </div>

        {/* Continue watching progress bar */}
        {typeof progressPercent === 'number' && progressPercent > 0 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
            <div
              className="h-full bg-[#E50914]"
              style={{ width: `${Math.min(100, Math.max(4, progressPercent))}%` }}
            />
          </div>
        )}

        {/* Unboxed bottom metadata overlay */}
        <div className="absolute bottom-0 left-0 right-0 p-3.5 space-y-1 text-white">
          <h3 className="font-display font-semibold text-sm sm:text-base leading-tight truncate">
            {movie.title}
          </h3>
          <p className="text-[11px] text-white/75 font-mono-tabular truncate">
            {movie.mediaType === 'tv' ? 'TV · ' : ''}
            {movie.year} · {movie.genres[0] || 'Drama'}
          </p>
        </div>
      </button>

      {/* Quick Action Bar shown on hover / long-press */}
      <div
        className={`px-3 py-2.5 flex items-center justify-between gap-1.5 border-t border-[var(--af-border)] bg-[var(--af-surface)] transition-opacity duration-150 ${
          previewActive ? 'opacity-100' : 'opacity-100 sm:opacity-90'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPlayingMovie(movie)}
            aria-label={`Play ${movie.title}`}
            className="min-w-[36px] min-h-[36px] rounded-lg bg-[#E50914] hover:bg-[#c80812] text-white flex items-center justify-center transition-colors"
          >
            <Play className="w-4 h-4 fill-current" />
          </button>
          <button
            type="button"
            onClick={() => void toggleMyList(movie)}
            aria-label={inList ? `Remove ${movie.title} from My List` : `Add ${movie.title} to My List`}
            className="min-w-[36px] min-h-[36px] rounded-lg border border-[var(--af-border)] hover:bg-[var(--af-surface-elevated)] flex items-center justify-center transition-colors"
          >
            {inList ? <Check className="w-4 h-4 text-[#10B981]" /> : <Plus className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => onWatchTogether(movie)}
            aria-label={`Watch ${movie.title} together`}
            title="Watch Together"
            className="min-w-[36px] min-h-[36px] rounded-lg border border-[var(--af-border)] hover:bg-[var(--af-surface-elevated)] flex items-center justify-center transition-colors"
          >
            <Users className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setSelectedMovie(movie)}
          aria-label={`More info about ${movie.title}`}
          className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[var(--af-surface-elevated)] flex items-center justify-center text-[var(--af-text-muted)] hover:text-[var(--af-text)] transition-colors"
        >
          <Info className="w-4 h-4" />
        </button>
      </div>
    </article>
  );
};
