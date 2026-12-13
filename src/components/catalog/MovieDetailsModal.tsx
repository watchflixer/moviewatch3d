import React, { useEffect } from 'react';
import { Check, Play, Plus, Users, X } from 'lucide-react';
import { MovieItem } from '../../types/allflix';
import { useAppStore } from '../../store/useAppStore';
import { CATALOG_MOVIES } from '../../data/catalog';
import { getDictionary } from '../../i18n/messages';

export const MovieDetailsModal: React.FC<{
  movie: MovieItem;
  onClose: () => void;
  onWatchTogether: (movie: MovieItem) => void;
}> = ({ movie, onClose, onWatchTogether }) => {
  const { myListIds, toggleMyList, setPlayingMovie, setSelectedMovie, language } = useAppStore();
  const t = getDictionary(language);
  const inList = myListIds.includes(movie.id);

  const similarMovies = CATALOG_MOVIES.filter((m) => movie.similarIds.includes(m.id) && m.id !== movie.id);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${movie.title} details`}
      className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl overflow-hidden bg-[var(--af-surface)] text-[var(--af-text)] border border-[var(--af-border)] shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Backdrop Banner */}
        <div className="relative h-64 sm:h-80 bg-[#0B0B0F]">
          <img
            src={movie.backdropUrl}
            alt={movie.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--af-surface)] via-black/45 to-transparent" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close movie details"
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="absolute bottom-5 left-6 right-6 space-y-2 text-white">
            <p className="text-xs font-medium text-white/80">
              {movie.isVivaFilm ? 'Viva Films Official · ' : ''}
              {movie.year} · {movie.runtimeMinutes}m · {movie.maturityRating} · ★ {movie.rating.toFixed(1)}
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-bold">{movie.title}</h2>
          </div>
        </div>

        {/* Details Body */}
        <div className="p-6 sm:p-8 space-y-8">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                setPlayingMovie(movie);
              }}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#E50914] hover:bg-[#c80812] text-white text-sm font-semibold transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              {t.playNow}
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onWatchTogether(movie);
              }}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[var(--af-surface-elevated)] hover:opacity-90 text-sm font-semibold border border-[var(--af-border)] transition-colors"
            >
              <Users className="w-4 h-4" />
              {t.watchTogether}
            </button>

            <button
              type="button"
              onClick={() => void toggleMyList(movie)}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[var(--af-border)] hover:bg-[var(--af-surface-elevated)] text-sm font-semibold transition-colors"
            >
              {inList ? <Check className="w-4 h-4 text-[#10B981]" /> : <Plus className="w-4 h-4" />}
              {inList ? t.inMyList : t.addToList}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 space-y-3">
              <p className="text-sm font-medium text-[#F59E0B]">{movie.tagline}</p>
              <p className="text-sm sm:text-base text-[var(--af-text-muted)] leading-relaxed">
                {movie.overview}
              </p>
            </div>

            <div className="space-y-3 text-sm border-t md:border-t-0 md:border-l border-[var(--af-border)] pt-4 md:pt-0 md:pl-6">
              <div>
                <span className="text-xs text-[var(--af-text-muted)] block">Genres</span>
                <span className="font-medium">{movie.genres.join(' · ')}</span>
              </div>
              <div>
                <span className="text-xs text-[var(--af-text-muted)] block">Cast</span>
                <ul className="space-y-1 mt-1">
                  {movie.cast.map((c) => (
                    <li key={c.name} className="text-xs">
                      <span className="font-semibold">{c.name}</span>{' '}
                      <span className="text-[var(--af-text-muted)]">as {c.role}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {similarMovies.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-[var(--af-border)]">
              <h3 className="font-display text-lg font-bold">More Like This</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {similarMovies.map((sim) => (
                  <button
                    key={sim.id}
                    type="button"
                    onClick={() => setSelectedMovie(sim)}
                    className="group text-left rounded-xl overflow-hidden border border-[var(--af-border)] bg-[var(--af-bg)] hover:border-[#E50914] transition-colors"
                  >
                    <div className="aspect-video overflow-hidden">
                      <img
                        src={sim.backdropUrl}
                        alt={sim.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    </div>
                    <div className="p-3">
                      <p className="font-display font-semibold text-sm truncate">{sim.title}</p>
                      <p className="text-xs text-[var(--af-text-muted)]">
                        {sim.year} · ★ {sim.rating.toFixed(1)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
