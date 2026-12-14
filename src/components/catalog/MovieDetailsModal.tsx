import React, { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Play, Plus, Users, X } from 'lucide-react';
import { MovieItem } from '../../types/allflix';
import { useAppStore } from '../../store/useAppStore';
import { CATALOG_MOVIES } from '../../data/catalog';
import { getDictionary } from '../../i18n/messages';
import { apiUrl } from '../../lib/api';

function formatCurrencyUsd(amount?: number): string | null {
  if (!amount || amount <= 0) return null;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export const MovieDetailsModal: React.FC<{
  movie: MovieItem;
  onClose: () => void;
  onWatchTogether: (movie: MovieItem) => void;
}> = ({ movie, onClose, onWatchTogether }) => {
  const { myListIds, toggleMyList, setPlayingMovie, setSelectedMovie, language } = useAppStore();
  const t = getDictionary(language);

  const { data: hydratedMovie, isFetching } = useQuery({
    queryKey: ['movie-details', movie.id],
    queryFn: async () => {
      const res = await fetch(apiUrl(`/api/tmdb/movie/${encodeURIComponent(movie.id)}`));
      if (!res.ok) return movie;
      const body = (await res.json()) as { movie?: MovieItem };
      return body.movie ?? movie;
    },
    enabled:
      movie.id.startsWith('pd-') ||
      movie.id.startsWith('pinoy-') ||
      movie.id.startsWith('yt-') ||
      movie.id.startsWith('archive-') ||
      movie.id.startsWith('tmdb-') ||
      Boolean(movie.tmdbId),
    initialData: movie,
    staleTime: 5 * 60_000,
  });

  const activeMovie = hydratedMovie ?? movie;
  const inList = myListIds.includes(activeMovie.id);

  const similarMovies =
    activeMovie.similarMovies && activeMovie.similarMovies.length > 0
      ? activeMovie.similarMovies
      : CATALOG_MOVIES.filter((m) => activeMovie.similarIds.includes(m.id) && m.id !== activeMovie.id);

  const budgetFormatted = formatCurrencyUsd(activeMovie.budget);
  const revenueFormatted = formatCurrencyUsd(activeMovie.revenue);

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
      aria-label={`${activeMovie.title} details`}
      className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl overflow-hidden bg-[var(--af-surface)] text-[var(--af-text)] border border-[var(--af-border)] shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Backdrop Banner */}
        <div className="relative h-64 sm:h-80 bg-[#0B0B0F]">
          {activeMovie.backdropUrl || activeMovie.posterUrl ? (
            <img
              src={activeMovie.backdropUrl || activeMovie.posterUrl}
              alt={activeMovie.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#1C1E28] to-[#0B0B0F]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--af-surface)] via-black/50 to-transparent" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close movie details"
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="absolute bottom-5 left-6 right-6 flex items-end gap-4 text-white">
            {activeMovie.posterUrl && (
              <img
                src={activeMovie.posterUrl}
                alt={`${activeMovie.title} poster`}
                referrerPolicy="no-referrer"
                className="hidden sm:block w-24 h-36 rounded-xl object-cover border border-white/20 shadow-xl shrink-0 bg-[#14151C]"
              />
            )}
            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-medium text-white/85">
                {activeMovie.licenseBadge
                  ? `${activeMovie.licenseBadge} · `
                  : activeMovie.isVivaFilm
                    ? 'Pinoy Official · '
                    : activeMovie.mediaType === 'tv'
                      ? 'TV Series · '
                      : activeMovie.id.startsWith('tmdb-')
                        ? 'Feature Film · '
                        : ''}
                {activeMovie.releaseDate || activeMovie.year}
                {activeMovie.mediaType === 'tv' && activeMovie.numberOfSeasons
                  ? ` · ${activeMovie.numberOfSeasons} Season${activeMovie.numberOfSeasons > 1 ? 's' : ''}${activeMovie.numberOfEpisodes ? ` (${activeMovie.numberOfEpisodes} Eps)` : ''}`
                  : activeMovie.isLiveChannel
                    ? ' · 24/7 Live Stream'
                    : ` · ${activeMovie.runtimeMinutes}m`}
                {' · '}
                {activeMovie.maturityRating} · ★ {activeMovie.rating.toFixed(1)}
                {activeMovie.voteCount ? ` (${activeMovie.voteCount.toLocaleString()})` : ''}
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-bold leading-tight">
                {activeMovie.title}
              </h2>
              {activeMovie.originalTitle && activeMovie.originalTitle !== activeMovie.title && (
                <p className="text-xs text-white/70">{activeMovie.originalTitle}</p>
              )}
            </div>
          </div>
        </div>

        {/* Details Body */}
        <div className="p-6 sm:p-8 space-y-8">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                setPlayingMovie(activeMovie);
              }}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#E50914] hover:bg-[#c80812] text-white text-sm font-semibold transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              {activeMovie.hlsUrl
                ? activeMovie.isLiveChannel
                  ? 'Watch Live .M3U8'
                  : 'Stream Full .M3U8'
                : 'Watch Full Movie'}
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onWatchTogether(activeMovie);
              }}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[var(--af-surface-elevated)] hover:opacity-90 text-sm font-semibold border border-[var(--af-border)] transition-colors"
            >
              <Users className="w-4 h-4" />
              {t.watchTogether}
            </button>

            <button
              type="button"
              onClick={() => void toggleMyList(activeMovie)}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[var(--af-border)] hover:bg-[var(--af-surface-elevated)] text-sm font-semibold transition-colors"
            >
              {inList ? <Check className="w-4 h-4 text-[#10B981]" /> : <Plus className="w-4 h-4" />}
              {inList ? t.inMyList : t.addToList}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 space-y-3">
              {activeMovie.tagline && (
                <p className="text-sm font-medium text-[#F59E0B]">{activeMovie.tagline}</p>
              )}
              <p className="text-sm sm:text-base text-[var(--af-text-muted)] leading-relaxed">
                {activeMovie.overview}
              </p>
              {isFetching && activeMovie.cast.length === 0 && (
                <p className="text-xs text-[var(--af-text-muted)]">Loading full TMDB details...</p>
              )}
            </div>

            <div className="space-y-3 text-sm border-t md:border-t-0 md:border-l border-[var(--af-border)] pt-4 md:pt-0 md:pl-6">
              {(activeMovie.hlsUrl || activeMovie.mp4Url || activeMovie.embedUrl || activeMovie.licenseBadge) && (
                <div>
                  <span className="text-xs text-[var(--af-text-muted)] block">Stream Format</span>
                  <span className="font-medium text-[#10B981]">
                    {activeMovie.hlsUrl
                      ? 'Adaptive HLS (.m3u8)'
                      : activeMovie.mp4Url
                        ? 'Full Movie (Direct HD + Archive.org)'
                        : activeMovie.embedUrl
                          ? 'Internet Archive Full Film'
                          : activeMovie.licenseBadge}
                  </span>
                </div>
              )}
              <div>
                <span className="text-xs text-[var(--af-text-muted)] block">Genres</span>
                <span className="font-medium">{activeMovie.genres.join(' · ')}</span>
              </div>
              {activeMovie.directorOrCreator && (
                <div>
                  <span className="text-xs text-[var(--af-text-muted)] block">
                    {activeMovie.mediaType === 'tv' ? 'Creator' : 'Director'}
                  </span>
                  <span className="font-medium">{activeMovie.directorOrCreator}</span>
                </div>
              )}
              {activeMovie.status && (
                <div>
                  <span className="text-xs text-[var(--af-text-muted)] block">Status</span>
                  <span className="font-medium">{activeMovie.status}</span>
                </div>
              )}
              {(activeMovie.spokenLanguages?.length || activeMovie.originalLanguage) && (
                <div>
                  <span className="text-xs text-[var(--af-text-muted)] block">Language</span>
                  <span className="font-medium uppercase">
                    {activeMovie.spokenLanguages?.length
                      ? activeMovie.spokenLanguages.join(', ')
                      : activeMovie.originalLanguage}
                  </span>
                </div>
              )}
              {activeMovie.countries && activeMovie.countries.length > 0 && (
                <div>
                  <span className="text-xs text-[var(--af-text-muted)] block">Country</span>
                  <span className="font-medium">{activeMovie.countries.join(', ')}</span>
                </div>
              )}
              {activeMovie.productionCompanies && activeMovie.productionCompanies.length > 0 && (
                <div>
                  <span className="text-xs text-[var(--af-text-muted)] block">Production</span>
                  <span className="font-medium text-xs">{activeMovie.productionCompanies.join(', ')}</span>
                </div>
              )}
              {(budgetFormatted || revenueFormatted) && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {budgetFormatted && (
                    <div>
                      <span className="text-xs text-[var(--af-text-muted)] block">Budget</span>
                      <span className="font-mono-tabular text-xs font-medium">{budgetFormatted}</span>
                    </div>
                  )}
                  {revenueFormatted && (
                    <div>
                      <span className="text-xs text-[var(--af-text-muted)] block">Box Office</span>
                      <span className="font-mono-tabular text-xs font-medium">{revenueFormatted}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {activeMovie.cast.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-[var(--af-border)]">
              <h3 className="font-display text-lg font-bold">Top Cast</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {activeMovie.cast.slice(0, 8).map((c) => (
                  <div
                    key={`${c.name}-${c.role}`}
                    className="flex items-center gap-3 p-2.5 rounded-xl border border-[var(--af-border)] bg-[var(--af-bg)]"
                  >
                    {c.profileUrl ? (
                      <img
                        src={c.profileUrl}
                        alt={c.name}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-11 h-11 rounded-lg object-cover shrink-0 bg-[#14151C]"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-[#1C1E28] text-white/70 flex items-center justify-center text-xs font-bold shrink-0">
                        {c.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{c.name}</p>
                      <p className="text-[11px] text-[var(--af-text-muted)] truncate">{c.role}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeMovie.backdropGallery && activeMovie.backdropGallery.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-[var(--af-border)]">
              <h3 className="font-display text-lg font-bold">Scene Stills &amp; Gallery</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {activeMovie.backdropGallery.map((imgUrl, idx) => (
                  <div
                    key={`${imgUrl}-${idx}`}
                    className="aspect-video rounded-xl overflow-hidden border border-[var(--af-border)] bg-[#0B0B0F]"
                  >
                    <img
                      src={imgUrl}
                      alt={`${activeMovie.title} scene ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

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
                    <div className="aspect-video overflow-hidden bg-[#14151C]">
                      {sim.backdropUrl || sim.posterUrl ? (
                        <img
                          src={sim.backdropUrl || sim.posterUrl}
                          alt={sim.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-[var(--af-text-muted)] px-3 text-center">
                          {sim.title}
                        </div>
                      )}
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
