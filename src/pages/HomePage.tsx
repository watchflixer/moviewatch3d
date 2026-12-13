import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Info, Play, Users, Volume2, VolumeX } from 'lucide-react';
import { MovieItem } from '../types/allflix';
import { CATALOG_MOVIES } from '../data/catalog';
import { useAppStore } from '../store/useAppStore';
import { getDictionary } from '../i18n/messages';
import { MovieRow } from '../components/catalog/MovieRow';
import { SkeletonRow } from '../components/ui/SkeletonRow';

export const HomePage: React.FC<{ onWatchTogether: (movie: MovieItem) => void }> = ({
  onWatchTogether,
}) => {
  const { language, myListIds, continueWatching, setSelectedMovie, setPlayingMovie, activeProfile } =
    useAppStore();
  const t = getDictionary(language);
  const [heroPreviewMuted, setHeroPreviewMuted] = useState(true);
  const [showLiveHeroTrailer, setShowLiveHeroTrailer] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['discover-catalog'],
    queryFn: async () => {
      const res = await fetch('/api/tmdb/discover');
      if (!res.ok) return { movies: CATALOG_MOVIES };
      return (await res.json()) as { movies: MovieItem[] };
    },
    staleTime: 60_000,
  });

  const allMovies = useMemo(() => {
    const base = data?.movies ?? CATALOG_MOVIES;
    if (activeProfile?.isKids) {
      return base.filter((m) => ['G', 'PG', 'PG-13'].includes(m.maturityRating));
    }
    return base;
  }, [data, activeProfile?.isKids]);

  const heroMovie = allMovies[0] ?? CATALOG_MOVIES[0];

  const trending = useMemo(() => allMovies.filter((m) => m.isTrending), [allMovies]);
  const topRated = useMemo(() => allMovies.filter((m) => m.isTopRated), [allMovies]);
  const vivaFilms = useMemo(() => allMovies.filter((m) => m.isVivaFilm), [allMovies]);
  const myListMovies = useMemo(
    () => allMovies.filter((m) => myListIds.includes(m.id)),
    [allMovies, myListIds],
  );
  const sciFiMovies = useMemo(
    () => allMovies.filter((m) => m.genres.includes('Sci-Fi') || m.genres.includes('Mystery')),
    [allMovies],
  );
  const dramaMovies = useMemo(
    () => allMovies.filter((m) => m.genres.includes('Drama') || m.genres.includes('Romance')),
    [allMovies],
  );

  const continueMovies = useMemo(() => {
    const ids = continueWatching.map((c) => c.movieId);
    return allMovies.filter((m) => ids.includes(m.id));
  }, [allMovies, continueWatching]);

  const progressMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of continueWatching) {
      map[item.movieId] = Math.round((item.currentTime / Math.max(1, item.duration)) * 100);
    }
    return map;
  }, [continueWatching]);

  return (
    <main className="pb-12">
      {/* Hero Billboard */}
      <section className="relative min-h-[520px] sm:min-h-[600px] lg:min-h-[660px] flex items-end overflow-hidden bg-[#0B0B0F] text-white">
        {showLiveHeroTrailer ? (
          <iframe
            title={`${heroMovie.title} muted trailer`}
            src={`https://www.youtube.com/embed/${heroMovie.youtubeId}?autoplay=1&mute=${heroPreviewMuted ? 1 : 0}&controls=0&loop=1&playlist=${heroMovie.youtubeId}&rel=0`}
            allow="autoplay; encrypted-media"
            className="absolute inset-0 w-full h-full scale-110 pointer-events-none"
          />
        ) : (
          <img
            src={heroMovie.backdropUrl}
            alt={heroMovie.title}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        {/* Measured Scrims for >= 4.5:1 Contrast */}
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--af-bg)] via-black/45 to-black/30" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/40 to-transparent" />

        <div className="relative z-10 max-w-[1440px] w-full mx-auto px-4 sm:px-8 lg:px-12 pb-12 sm:pb-16 pt-24 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-4">
            <p className="text-xs sm:text-sm font-medium text-[#F59E0B]">
              Featured Premiere · {heroMovie.year} · {heroMovie.runtimeMinutes}m · ★ {heroMovie.rating.toFixed(1)}
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-balance">
              {heroMovie.title}
            </h1>
            <p className="text-sm sm:text-base text-white/85 leading-relaxed max-w-xl">
              {heroMovie.overview}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPlayingMovie(heroMovie)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#E50914] hover:bg-[#c80812] text-white text-sm font-semibold transition-colors"
              >
                <Play className="w-4 h-4 fill-current" />
                {t.playNow}
              </button>
              <button
                type="button"
                onClick={() => setSelectedMovie(heroMovie)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-semibold backdrop-blur-sm transition-colors"
              >
                <Info className="w-4 h-4" />
                {t.moreInfo}
              </button>
              <button
                type="button"
                onClick={() => onWatchTogether(heroMovie)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-black/55 hover:bg-black/75 border border-white/20 text-white text-sm font-semibold backdrop-blur-sm transition-colors"
              >
                <Users className="w-4 h-4 text-[#F59E0B]" />
                {t.watchTogether}
              </button>
            </div>
          </div>

          {/* Trailer Backdrop Toggle */}
          <div className="flex items-center gap-2 self-start md:self-end">
            <button
              type="button"
              onClick={() => setShowLiveHeroTrailer((v) => !v)}
              className="px-3.5 py-2 rounded-lg bg-black/60 hover:bg-black/80 border border-white/20 text-xs font-medium whitespace-nowrap transition-colors"
            >
              {showLiveHeroTrailer ? 'Show Key Art' : 'Preview Trailer'}
            </button>
            {showLiveHeroTrailer && (
              <button
                type="button"
                onClick={() => setHeroPreviewMuted((m) => !m)}
                aria-label={heroPreviewMuted ? 'Unmute hero trailer' : 'Mute hero trailer'}
                className="min-w-[40px] min-h-[40px] rounded-lg bg-black/60 hover:bg-black/80 border border-white/20 flex items-center justify-center transition-colors"
              >
                {heroPreviewMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Catalog Carousels */}
      {isLoading ? (
        <div className="space-y-6 mt-4">
          <SkeletonRow title="Loading Trending" />
          <SkeletonRow title="Loading Viva Films" />
        </div>
      ) : (
        <div className="max-w-[1440px] mx-auto space-y-6 mt-2">
          {continueMovies.length > 0 && (
            <MovieRow
              title={t.continueWatching}
              subtitle="Resume right where you left off"
              movies={continueMovies}
              progressByMovieId={progressMap}
              onWatchTogether={onWatchTogether}
            />
          )}

          <MovieRow
            title={t.trendingNow}
            subtitle="Most watched titles in shared theaters this week"
            movies={trending}
            onWatchTogether={onWatchTogether}
          />

          <MovieRow
            title={t.vivaFilmsRow}
            subtitle="Official channel embeds curated from Viva Films"
            movies={vivaFilms}
            onWatchTogether={onWatchTogether}
          />

          {myListMovies.length > 0 && (
            <MovieRow
              title={t.myListRow}
              subtitle="Saved for your next solo or Watch Together session"
              movies={myListMovies}
              onWatchTogether={onWatchTogether}
            />
          )}

          <MovieRow
            title={t.topRated}
            movies={topRated}
            onWatchTogether={onWatchTogether}
          />

          <MovieRow
            title={t.becauseYouWatched}
            movies={sciFiMovies}
            onWatchTogether={onWatchTogether}
          />

          <MovieRow
            title="Awarded Drama & Romance"
            movies={dramaMovies}
            onWatchTogether={onWatchTogether}
          />
        </div>
      )}
    </main>
  );
};
