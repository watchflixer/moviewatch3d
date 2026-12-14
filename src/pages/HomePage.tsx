import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Info, Play, Users } from 'lucide-react';
import { MovieItem } from '../types/allflix';
import { CATALOG_MOVIES } from '../data/catalog';
import { useAppStore } from '../store/useAppStore';
import { getDictionary } from '../i18n/messages';
import { MovieRow } from '../components/catalog/MovieRow';
import { SkeletonRow } from '../components/ui/SkeletonRow';
import { apiUrl } from '../lib/api';

export const HomePage: React.FC<{ onWatchTogether: (movie: MovieItem) => void }> = ({
  onWatchTogether,
}) => {
  const { language, myListIds, continueWatching, setSelectedMovie, setPlayingMovie, activeProfile } =
    useAppStore();
  const t = getDictionary(language);

  const { data, isLoading } = useQuery({
    queryKey: ['discover-catalog'],
    queryFn: async () => {
      const res = await fetch(apiUrl('/api/tmdb/discover'));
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

  const heroBase = useMemo(
    () =>
      allMovies.find((m) => !m.isLiveChannel && Boolean(m.backdropUrl)) ??
      allMovies.find((m) => Boolean(m.backdropUrl)) ??
      allMovies[0] ??
      CATALOG_MOVIES[0],
    [allMovies],
  );

  const { data: heroMovie } = useQuery({
    queryKey: ['movie-details', heroBase.id],
    queryFn: async () => {
      const res = await fetch(apiUrl(`/api/tmdb/movie/${encodeURIComponent(heroBase.id)}`));
      if (!res.ok) return heroBase;
      const body = (await res.json()) as { movie?: MovieItem };
      return body.movie ?? heroBase;
    },
    enabled:
      heroBase.id.startsWith('pd-') ||
      heroBase.id.startsWith('pinoy-') ||
      heroBase.id.startsWith('yt-') ||
      heroBase.id.startsWith('archive-') ||
      heroBase.id.startsWith('tmdb-'),
    initialData: heroBase,
    staleTime: 5 * 60_000,
  });

  const liveHlsChannels = useMemo(
    () => allMovies.filter((m) => m.isLiveChannel && Boolean(m.hlsUrl)),
    [allMovies],
  );
  const trendingFullMovies = useMemo(
    () => allMovies.filter((m) => !m.isLiveChannel && m.isTrending),
    [allMovies],
  );
  const horrorThrillerMovies = useMemo(
    () =>
      allMovies.filter(
        (m) =>
          !m.isLiveChannel &&
          (m.genres.includes('Horror') ||
            m.genres.includes('Thriller') ||
            m.genres.includes('Mystery')),
      ),
    [allMovies],
  );
  const actionSciFiMovies = useMemo(
    () =>
      allMovies.filter(
        (m) =>
          !m.isLiveChannel &&
          (m.genres.includes('Action') ||
            m.genres.includes('Sci-Fi') ||
            m.genres.includes('Adventure') ||
            m.genres.includes('Western')),
      ),
    [allMovies],
  );
  const comedyRomanceAnimation = useMemo(
    () =>
      allMovies.filter(
        (m) =>
          !m.isLiveChannel &&
          (m.genres.includes('Comedy') ||
            m.genres.includes('Romance') ||
            m.genres.includes('Animation') ||
            m.genres.includes('Family')),
      ),
    [allMovies],
  );
  const vivaFilms = useMemo(() => allMovies.filter((m) => m.isVivaFilm), [allMovies]);
  const topRatedFull = useMemo(
    () => allMovies.filter((m) => !m.isLiveChannel && m.isTopRated),
    [allMovies],
  );
  const myListMovies = useMemo(
    () => allMovies.filter((m) => myListIds.includes(m.id)),
    [allMovies, myListIds],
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
        <img
          src={heroMovie.backdropUrl}
          alt={heroMovie.title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />

        {/* Measured Scrims for >= 4.5:1 Contrast */}
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--af-bg)] via-black/45 to-black/30" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/40 to-transparent" />

        <div className="relative z-10 max-w-[1440px] w-full mx-auto px-4 sm:px-8 lg:px-12 pb-12 sm:pb-16 pt-24 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-4">
            <p className="text-xs sm:text-sm font-medium text-[#F59E0B]">
              {heroMovie.isLiveChannel ? 'LIVE 24/7 .M3U8 CHANNEL' : 'FREE FULL MOVIE'} ·{' '}
              {heroMovie.releaseDate || heroMovie.year} ·{' '}
              {heroMovie.isLiveChannel ? '24/7 Stream' : `${heroMovie.runtimeMinutes}m`} · ★{' '}
              {heroMovie.rating.toFixed(1)}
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
                {heroMovie.isLiveChannel ? 'Watch Live .m3u8' : 'Watch Full Movie'}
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
        </div>
      </section>

      {/* Catalog Carousels */}
      {isLoading ? (
        <div className="space-y-6 mt-4">
          <SkeletonRow title="Loading Full Movies & Live Channels" />
          <SkeletonRow title="Loading Pinoy Cinema" />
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

          {vivaFilms.length > 0 && (
            <MovieRow
              title="Viva Films & Tagalog Full Movies (Official Free)"
              subtitle="Full-length Tagalog cinema from Viva Films, Star Cinema, Regal, GMA & TBA Studios"
              movies={vivaFilms}
              onWatchTogether={onWatchTogether}
            />
          )}

          {liveHlsChannels.length > 0 && (
            <MovieRow
              title="Live 24/7 Movie & Anime Channels (.m3u8)"
              subtitle="Free legal FAST TV & broadcast streams in adaptive HLS"
              movies={liveHlsChannels}
              onWatchTogether={onWatchTogether}
            />
          )}

          {trendingFullMovies.length > 0 && (
            <MovieRow
              title="Trending Full Movies (Free & Legal)"
              subtitle="Complete feature films — zero trailers, stream full from start to finish"
              movies={trendingFullMovies}
              onWatchTogether={onWatchTogether}
            />
          )}

          {horrorThrillerMovies.length > 0 && (
            <MovieRow
              title="Horror & Thriller Full Movies"
              subtitle="Complete full-length classics, Pinoy horror & cult chillers"
              movies={horrorThrillerMovies}
              onWatchTogether={onWatchTogether}
            />
          )}

          {actionSciFiMovies.length > 0 && (
            <MovieRow
              title="Action, Martial Arts & Sci-Fi Full Movies"
              subtitle="Full-length FPJ action, kung fu, Hollywood & sci-fi features"
              movies={actionSciFiMovies}
              onWatchTogether={onWatchTogether}
            />
          )}

          {comedyRomanceAnimation.length > 0 && (
            <MovieRow
              title="Comedy, Romance & Animation Full Movies"
              subtitle="Complete full features ready for solo or Watch Together"
              movies={comedyRomanceAnimation}
              onWatchTogether={onWatchTogether}
            />
          )}

          {myListMovies.length > 0 && (
            <MovieRow
              title={t.myListRow}
              subtitle="Saved for your next solo or Watch Together session"
              movies={myListMovies}
              onWatchTogether={onWatchTogether}
            />
          )}

          {topRatedFull.length > 0 && (
            <MovieRow
              title="Top Rated Full Cinema"
              movies={topRatedFull}
              onWatchTogether={onWatchTogether}
            />
          )}
        </div>
      )}
    </main>
  );
};
