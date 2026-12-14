import React, { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ExternalLink,
  Maximize,
  Minimize,
  Pause,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MovieItem, StreamSourceOption } from '../../types/allflix';
import { useAppStore } from '../../store/useAppStore';
import { apiUrl } from '../../lib/api';

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          videoId: string;
          playerVars?: Record<string, unknown>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onError?: (e: { data: number }) => void;
          };
        },
      ) => YTPlayerInstance;
      PlayerState?: {
        PLAYING: number;
        PAUSED: number;
        ENDED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  setPlaybackRate: (rate: number) => void;
  getAvailableQualityLevels?: () => string[];
  setPlaybackQuality?: (q: string) => void;
  destroy: () => void;
}

let ytApiPromise: Promise<void> | null = null;

export function loadYouTubeIframeAPI(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    document.head.appendChild(tag);
  });

  return ytApiPromise;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export const CustomYouTubePlayer: React.FC<{
  movie: MovieItem;
  initialTime?: number;
  onClose: () => void;
  onWatchTogether: (movie: MovieItem) => void;
}> = ({ movie, initialTime = 0, onClose, onWatchTogether }) => {
  const saveWatchProgress = useAppStore((s) => s.saveWatchProgress);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const ytMountRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialTime);
  const [duration, setDuration] = useState(movie.runtimeMinutes * 60);
  const [volume, setVolume] = useState(85);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [quality, setQuality] = useState('auto');
  const [hlsLevels, setHlsLevels] = useState<Array<{ index: number; height: number }>>([]);
  const [hlsLevel, setHlsLevel] = useState(-1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  const [hydratedMovie, setHydratedMovie] = useState<MovieItem>(movie);
  const [resolvedYoutubeId, setResolvedYoutubeId] = useState(movie.youtubeId);
  const [trailerResolved, setTrailerResolved] = useState(!movie.id.startsWith('archive-'));

  useEffect(() => {
    let cancelled = false;
    setHydratedMovie(movie);
    if (!movie.id.startsWith('archive-')) {
      setResolvedYoutubeId(movie.youtubeId);
      setTrailerResolved(true);
      return;
    }
    setTrailerResolved(false);
    fetch(apiUrl(`/api/tmdb/movie/${encodeURIComponent(movie.id)}`))
      .then((res) => (res.ok ? (res.json() as Promise<{ movie?: MovieItem }>) : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.movie) {
          setHydratedMovie(data.movie);
          setResolvedYoutubeId(data.movie.youtubeId || movie.youtubeId);
        }
        setTrailerResolved(true);
      })
      .catch(() => {
        if (cancelled) return;
        setTrailerResolved(true);
      });
    return () => {
      cancelled = true;
    };
  }, [movie]);

  const sources = useMemo<StreamSourceOption[]>(() => {
    if (hydratedMovie.streamSources && hydratedMovie.streamSources.length > 0) {
      return hydratedMovie.streamSources.map((s) =>
        s.type === 'youtube' ? { ...s, url: resolvedYoutubeId || s.url } : s,
      );
    }
    const list: StreamSourceOption[] = [];
    if (hydratedMovie.hlsUrl) {
      list.push({
        label: hydratedMovie.isLiveChannel ? 'Live HLS (.m3u8)' : 'HLS (.m3u8)',
        type: 'hls',
        url: hydratedMovie.hlsUrl,
        isLive: hydratedMovie.isLiveChannel,
      });
    }
    if (hydratedMovie.mp4Url) {
      list.push({
        label: 'Full Movie (Direct HD)',
        type: 'mp4',
        url: hydratedMovie.mp4Url,
      });
    }
    if (hydratedMovie.embedUrl) {
      list.push({
        label: 'Archive.org Embed',
        type: 'embed',
        url: hydratedMovie.embedUrl,
      });
    }
    if (resolvedYoutubeId) {
      list.push({
        label: 'YouTube Full Film',
        type: 'youtube',
        url: resolvedYoutubeId,
      });
    }
    return list;
  }, [
    hydratedMovie.streamSources,
    hydratedMovie.hlsUrl,
    hydratedMovie.mp4Url,
    hydratedMovie.embedUrl,
    hydratedMovie.isLiveChannel,
    resolvedYoutubeId,
  ]);

  const [sourceIndex, setSourceIndex] = useState(0);
  useEffect(() => {
    setSourceIndex(0);
    setStreamError(null);
  }, [movie.id]);

  const activeSource = sources[sourceIndex] ?? sources[0];
  const activeType = activeSource?.type ?? 'youtube';
  const isLive = Boolean(movie.isLiveChannel || activeSource?.isLive);

  const isNativeVideo = activeType === 'hls' || activeType === 'mp4';

  // HLS (.m3u8) & Direct Full-Movie (.mp4) Playback Effect
  useEffect(() => {
    if (!isNativeVideo || !activeSource?.url || !trailerResolved) return;
    const video = videoRef.current;
    if (!video) return;

    let active = true;
    setIsReady(false);
    setStreamError(null);
    setHlsLevels([]);
    setHlsLevel(-1);

    const startPlayback = () => {
      if (!active) return;
      video.volume = volume / 100;
      video.muted = isMuted;
      if (!isLive && initialTime > 0 && Number.isFinite(video.duration)) {
        video.currentTime = Math.min(initialTime, video.duration);
      }
      video
        .play()
        .then(() => {
          if (active) setIsPlaying(true);
        })
        .catch(() => {
          if (!active) return;
          video.muted = true;
          setIsMuted(true);
          video
            .play()
            .then(() => {
              if (active) setIsPlaying(true);
            })
            .catch(() => undefined);
        });
    };

    const onLoadedMeta = () => {
      if (!active) return;
      setIsReady(true);
      if (!isLive && Number.isFinite(video.duration) && video.duration > 0) {
        setDuration(video.duration);
      }
      startPlayback();
    };
    const onPlay = () => active && setIsPlaying(true);
    const onPause = () => active && setIsPlaying(false);
    const onTimeUpdate = () => {
      if (!active) return;
      setCurrentTime(video.currentTime || 0);
      if (!isLive && Number.isFinite(video.duration) && video.duration > 0) {
        setDuration(video.duration);
      }
    };
    const onVideoError = () => {
      if (!active) return;
      setStreamError(
        activeType === 'mp4'
          ? 'Direct MP4 full movie stream could not load. Switch to Archive.org Embed below.'
          : 'Unable to reach this live .m3u8 feed right now.',
      );
    };

    video.addEventListener('loadedmetadata', onLoadedMeta);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('error', onVideoError);

    if (activeType === 'mp4') {
      video.src = activeSource.url;
    } else if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: isLive,
      });
      hlsRef.current = hls;
      hls.loadSource(activeSource.url);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        if (!active) return;
        const levels = data.levels
          .map((lvl, idx) => ({ index: idx, height: lvl.height || 0 }))
          .filter((lvl) => lvl.height > 0);
        setHlsLevels(levels);
        setIsReady(true);
        startPlayback();
      });

      let networkRetries = 0;
      let mediaRetries = 0;
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (!active || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 1) {
          networkRetries += 1;
          hls.startLoad();
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 1) {
          mediaRetries += 1;
          hls.recoverMediaError();
          return;
        }
        setStreamError('Unable to reach this live .m3u8 feed right now.');
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = activeSource.url;
    } else {
      setStreamError('HLS playback is not supported in this browser.');
    }

    return () => {
      active = false;
      video.removeEventListener('loadedmetadata', onLoadedMeta);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('error', onVideoError);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.removeAttribute('src');
      video.load();
    };
  }, [isNativeVideo, activeType, activeSource?.url, trailerResolved, isLive, initialTime]);

  // Official Embed (e.g. Internet Archive) Effect
  useEffect(() => {
    if (activeType !== 'embed') return;
    setIsReady(true);
    setStreamError(null);
  }, [activeType, activeSource?.url]);

  // YouTube IFrame Player Effect
  useEffect(() => {
    if (activeType !== 'youtube' || !trailerResolved || !activeSource?.url) return;
    let active = true;
    setIsReady(false);
    setStreamError(null);

    loadYouTubeIframeAPI().then(() => {
      if (!active || !ytMountRef.current || !window.YT?.Player) return;
      const el = document.createElement('div');
      el.className = 'w-full h-full';
      ytMountRef.current.innerHTML = '';
      ytMountRef.current.appendChild(el);

      ytPlayerRef.current = new window.YT.Player(el, {
        videoId: activeSource.url,
        playerVars: {
          autoplay: 1,
          controls: 1,
          modestbranding: 1,
          rel: 0,
          enablejsapi: 1,
          start: Math.floor(initialTime),
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            if (!active) return;
            setIsReady(true);
            const dur = e.target.getDuration();
            if (dur > 0) setDuration(dur);
            e.target.setVolume(volume);
            if (isMuted) e.target.mute();
            setIsPlaying(true);
          },
          onStateChange: (e) => {
            if (!active) return;
            const YTState = window.YT?.PlayerState;
            if (e.data === YTState?.PLAYING) {
              setIsPlaying(true);
              const dur = e.target.getDuration();
              if (dur > 0) setDuration(dur);
            } else if (e.data === YTState?.PAUSED || e.data === YTState?.ENDED) {
              setIsPlaying(false);
            }
          },
          onError: () => {
            if (!active) return;
            setStreamError('Playback restricted on third-party embeds.');
          },
        },
      });
    });

    return () => {
      active = false;
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // ignore destroy errors
      }
      ytPlayerRef.current = null;
    };
  }, [activeType, activeSource?.url, trailerResolved, initialTime]);

  useEffect(() => {
    if (activeType !== 'youtube') return;
    const interval = window.setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p || !isReady) return;
      try {
        const t = p.getCurrentTime();
        const d = p.getDuration() || duration;
        setCurrentTime(t);
        if (d > 0) setDuration(d);
      } catch {
        // ignore
      }
    }, 800);
    return () => window.clearInterval(interval);
  }, [activeType, isReady, duration]);

  // Persist watch progress periodically (VOD only)
  useEffect(() => {
    if (isLive || activeType === 'embed') return;
    const saveTimer = window.setInterval(() => {
      if (currentTime > 3 && duration > 0) {
        void saveWatchProgress(movie, currentTime, duration);
      }
    }, 5000);
    return () => window.clearInterval(saveTimer);
  }, [movie, currentTime, duration, isLive, activeType, saveWatchProgress]);

  const togglePlay = () => {
    if (isNativeVideo && videoRef.current) {
      if (videoRef.current.paused) void videoRef.current.play();
      else videoRef.current.pause();
      return;
    }
    const p = ytPlayerRef.current;
    if (!p) return;
    if (isPlaying) p.pauseVideo();
    else p.playVideo();
  };

  const seekBy = (delta: number) => {
    if (isLive) return;
    const next = Math.max(0, Math.min(duration, currentTime + delta));
    if (isNativeVideo && videoRef.current) {
      videoRef.current.currentTime = next;
      setCurrentTime(next);
      return;
    }
    const p = ytPlayerRef.current;
    if (!p) return;
    p.seekTo(next, true);
    setCurrentTime(next);
  };

  const toggleMute = () => {
    if (isNativeVideo && videoRef.current) {
      const next = !isMuted;
      videoRef.current.muted = next;
      setIsMuted(next);
      return;
    }
    const p = ytPlayerRef.current;
    if (!p) return;
    if (isMuted) {
      p.unMute();
      setIsMuted(false);
    } else {
      p.mute();
      setIsMuted(true);
    }
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => undefined);
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => undefined);
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        if (activeType !== 'embed') {
          e.preventDefault();
          togglePlay();
        }
      } else if (e.key.toLowerCase() === 'm') {
        if (activeType !== 'embed') toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        void toggleFullscreen();
      } else if (e.key === 'ArrowRight') {
        if (activeType !== 'embed') seekBy(10);
      } else if (e.key === 'ArrowLeft') {
        if (activeType !== 'embed') seekBy(-10);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const externalSourceUrl =
    activeType === 'hls' || activeType === 'mp4'
      ? activeSource?.url
      : activeType === 'embed'
        ? activeSource?.url.replace('/embed/', '/details/')
        : `https://www.youtube.com/watch?v=${activeSource?.url || movie.youtubeId}`;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${movie.title}`}
      className="fixed inset-0 z-50 bg-black flex flex-col justify-between text-white"
    >
      {/* Top Player Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 bg-gradient-to-b from-black/90 to-transparent z-20">
        <div className="min-w-0">
          <p className="text-xs text-white/70 font-medium flex items-center gap-2">
            {isLive && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E50914] text-white text-[10px] font-bold">
                <Radio className="w-3 h-3" />
                LIVE .M3U8
              </span>
            )}
            <span>
              {movie.licenseBadge ||
                (activeType === 'hls'
                  ? 'Legal Free HLS (.m3u8)'
                  : activeType === 'embed'
                    ? 'Legal Public Domain Full Film'
                    : 'Official YouTube Stream')}{' '}
              · {movie.year}
            </span>
          </p>
          <h2 className="font-display text-lg sm:text-xl font-bold truncate">{movie.title}</h2>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {sources.length > 1 && (
            <div className="flex items-center bg-white/10 rounded-lg p-1">
              {sources.map((src, idx) => (
                <button
                  key={`${src.type}-${src.label}`}
                  type="button"
                  onClick={() => setSourceIndex(idx)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    idx === sourceIndex ? 'bg-[#E50914] text-white' : 'text-white/75 hover:text-white'
                  }`}
                >
                  {src.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => onWatchTogether(movie)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E50914] hover:bg-[#c80812] text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            <Users className="w-4 h-4" />
            Watch Together
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player"
            className="min-w-[44px] min-h-[44px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Video Surface */}
      <div className="relative flex-1 w-full max-w-6xl mx-auto px-4 flex items-center justify-center">
        {streamError ? (
          <div className="rounded-2xl bg-[#14151C] border border-white/10 p-8 max-w-md text-center space-y-4">
            <h3 className="font-display text-xl font-bold">Stream Temporarily Unavailable</h3>
            <p className="text-sm text-[#9AA1B2]">{streamError}</p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {sources.length > 1 && sourceIndex + 1 < sources.length && (
                <button
                  type="button"
                  onClick={() => setSourceIndex(sourceIndex + 1)}
                  className="px-5 py-2.5 rounded-lg bg-white text-black text-sm font-semibold hover:bg-white/90"
                >
                  Switch to {sources[sourceIndex + 1].label}
                </button>
              )}
              {externalSourceUrl && (
                <a
                  href={externalSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#E50914] text-white text-sm font-semibold hover:bg-[#c80812]"
                >
                  Open Source
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="w-full aspect-video rounded-xl overflow-hidden bg-[#0E0F14] ring-1 ring-white/10 relative">
            {isNativeVideo && (
              <video
                ref={videoRef}
                playsInline
                onClick={togglePlay}
                className="w-full h-full object-contain bg-black cursor-pointer"
              />
            )}

            {activeType === 'embed' && (
              <iframe
                key={activeSource.url}
                src={activeSource.url}
                title={movie.title}
                allow="autoplay; fullscreen; encrypted-media"
                allowFullScreen
                className="w-full h-full border-0 bg-black"
              />
            )}

            {activeType === 'youtube' && <div ref={ytMountRef} className="w-full h-full" />}

            {!isReady && (
              <div className="absolute inset-0 af-skeleton flex items-center justify-center pointer-events-none">
                <span className="text-sm font-medium text-white/80">
                  {activeType === 'hls'
                    ? 'Buffering legal HLS (.m3u8) stream...'
                    : activeType === 'mp4'
                      ? 'Loading full-length feature film...'
                      : 'Connecting official player...'}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Custom Player Control Dock */}
      <div className="px-5 py-4 bg-gradient-to-t from-black/95 via-black/80 to-transparent z-20 space-y-3">
        <div className="max-w-6xl mx-auto space-y-3">
          {activeType !== 'embed' && (
            <div className="flex items-center gap-3">
              {isLive ? (
                <div className="flex-1 flex items-center gap-2 text-xs text-white/80">
                  <span className="inline-block w-2 h-2 rounded-full bg-[#E50914] animate-pulse" />
                  <span className="font-semibold">LIVE BROADCAST (.M3U8)</span>
                </div>
              ) : (
                <>
                  <span className="text-xs font-mono-tabular text-white/70 w-12 text-right">
                    {formatTime(currentTime)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, duration)}
                    value={Math.min(duration, currentTime)}
                    aria-label="Seek video timeline"
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setCurrentTime(next);
                      if (isNativeVideo && videoRef.current) {
                        videoRef.current.currentTime = next;
                      } else {
                        ytPlayerRef.current?.seekTo(next, true);
                      }
                    }}
                    className="flex-1 accent-[#E50914] cursor-pointer h-1.5"
                  />
                  <span className="text-xs font-mono-tabular text-white/70 w-12">
                    {formatTime(duration)}
                  </span>
                </>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {activeType !== 'embed' ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="min-w-[44px] min-h-[44px] rounded-lg bg-white text-black hover:bg-white/90 flex items-center justify-center transition-colors"
                >
                  {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                </button>
                {!isLive && (
                  <>
                    <button
                      type="button"
                      onClick={() => seekBy(-10)}
                      aria-label="Rewind 10 seconds"
                      className="min-w-[44px] min-h-[44px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => seekBy(10)}
                      aria-label="Forward 10 seconds"
                      className="min-w-[44px] min-h-[44px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="min-w-[44px] min-h-[44px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={isMuted ? 0 : volume}
                  aria-label="Volume"
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVolume(v);
                    setIsMuted(v === 0);
                    if (isNativeVideo && videoRef.current) {
                      videoRef.current.muted = v === 0;
                      videoRef.current.volume = v / 100;
                    } else {
                      ytPlayerRef.current?.unMute();
                      ytPlayerRef.current?.setVolume(v);
                    }
                  }}
                  className="w-20 sm:w-24 accent-white cursor-pointer hidden sm:block"
                />
              </div>
            ) : (
              <p className="text-xs text-white/70">
                Public Domain full-length stream hosted legally by Internet Archive.
              </p>
            )}

            <div className="flex items-center gap-2 ml-auto">
              {activeType !== 'embed' && !isLive && (
                <>
                  <label className="sr-only" htmlFor="player-speed-select">
                    Playback Speed
                  </label>
                  <select
                    id="player-speed-select"
                    value={playbackRate}
                    onChange={(e) => {
                      const rate = Number(e.target.value);
                      setPlaybackRate(rate);
                      if (isNativeVideo && videoRef.current) {
                        videoRef.current.playbackRate = rate;
                      } else {
                        ytPlayerRef.current?.setPlaybackRate(rate);
                      }
                    }}
                    className="px-2.5 py-2 rounded-lg bg-white/10 text-xs font-medium text-white border border-white/10"
                  >
                    <option value={0.75} className="bg-[#14151C]">0.75x</option>
                    <option value={1} className="bg-[#14151C]">1.0x</option>
                    <option value={1.25} className="bg-[#14151C]">1.25x</option>
                    <option value={1.5} className="bg-[#14151C]">1.5x</option>
                    <option value={2} className="bg-[#14151C]">2.0x</option>
                  </select>
                </>
              )}

              {activeType === 'hls' && hlsLevels.length > 0 && (
                <>
                  <label className="sr-only" htmlFor="hls-quality-select">
                    HLS Quality
                  </label>
                  <select
                    id="hls-quality-select"
                    value={hlsLevel}
                    onChange={(e) => {
                      const lvl = Number(e.target.value);
                      setHlsLevel(lvl);
                      if (hlsRef.current) {
                        hlsRef.current.currentLevel = lvl;
                      }
                    }}
                    className="px-2.5 py-2 rounded-lg bg-white/10 text-xs font-medium text-white border border-white/10"
                  >
                    <option value={-1} className="bg-[#14151C]">Auto HD</option>
                    {hlsLevels.map((lvl) => (
                      <option key={lvl.index} value={lvl.index} className="bg-[#14151C]">
                        {lvl.height}p
                      </option>
                    ))}
                  </select>
                </>
              )}

              {activeType === 'youtube' && (
                <>
                  <label className="sr-only" htmlFor="yt-quality-select">
                    Video Quality
                  </label>
                  <select
                    id="yt-quality-select"
                    value={quality}
                    onChange={(e) => {
                      setQuality(e.target.value);
                      ytPlayerRef.current?.setPlaybackQuality?.(e.target.value);
                    }}
                    className="px-2.5 py-2 rounded-lg bg-white/10 text-xs font-medium text-white border border-white/10"
                  >
                    <option value="auto" className="bg-[#14151C]">Auto HD</option>
                    <option value="hd1080" className="bg-[#14151C]">1080p</option>
                    <option value="hd720" className="bg-[#14151C]">720p</option>
                    <option value="large" className="bg-[#14151C]">480p</option>
                  </select>
                </>
              )}

              {externalSourceUrl && (
                <a
                  href={externalSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium whitespace-nowrap"
                >
                  {activeType === 'hls' ? 'M3U8 Source' : activeType === 'embed' ? 'Archive.org' : 'YouTube'}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                className="min-w-[44px] min-h-[44px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
              >
                {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
