import React, { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MovieItem } from '../../types/allflix';
import { useAppStore } from '../../store/useAppStore';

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
  const mountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialTime);
  const [duration, setDuration] = useState(movie.runtimeMinutes * 60);
  const [volume, setVolume] = useState(85);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [quality, setQuality] = useState('auto');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [embedBlocked, setEmbedBlocked] = useState(false);

  useEffect(() => {
    let active = true;
    loadYouTubeIframeAPI().then(() => {
      if (!active || !mountRef.current || !window.YT?.Player) return;
      const el = document.createElement('div');
      el.className = 'w-full h-full';
      mountRef.current.innerHTML = '';
      mountRef.current.appendChild(el);

      playerRef.current = new window.YT.Player(el, {
        videoId: movie.youtubeId,
        playerVars: {
          autoplay: 1,
          controls: 1, // Keep official YouTube controls accessible per ToS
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
            setEmbedBlocked(true);
          },
        },
      });
    });

    return () => {
      active = false;
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore destroy errors
      }
      playerRef.current = null;
    };
  }, [movie.youtubeId, initialTime]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const p = playerRef.current;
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
  }, [isReady, duration]);

  // Persist progress periodically
  useEffect(() => {
    const saveTimer = window.setInterval(() => {
      if (currentTime > 3 && duration > 0) {
        void saveWatchProgress(movie, currentTime, duration);
      }
    }, 5000);
    return () => window.clearInterval(saveTimer);
  }, [movie, currentTime, duration, saveWatchProgress]);

  const togglePlay = () => {
    const p = playerRef.current;
    if (!p) return;
    if (isPlaying) p.pauseVideo();
    else p.playVideo();
  };

  const seekBy = (delta: number) => {
    const p = playerRef.current;
    if (!p) return;
    const next = Math.max(0, Math.min(duration, currentTime + delta));
    p.seekTo(next, true);
    setCurrentTime(next);
  };

  const toggleMute = () => {
    const p = playerRef.current;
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
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        void toggleFullscreen();
      } else if (e.key === 'ArrowRight') {
        seekBy(10);
      } else if (e.key === 'ArrowLeft') {
        seekBy(-10);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${movie.title}`}
      className="fixed inset-0 z-50 bg-black flex flex-col justify-between text-white"
    >
      {/* Top Player Bar */}
      <div className="flex items-center justify-between gap-4 px-5 py-4 bg-gradient-to-b from-black/90 to-transparent z-20">
        <div className="min-w-0">
          <p className="text-xs text-white/60 font-medium">Official YouTube Stream · {movie.year}</p>
          <h2 className="font-display text-lg sm:text-xl font-bold truncate">{movie.title}</h2>
        </div>
        <div className="flex items-center gap-3 shrink-0">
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
        {embedBlocked ? (
          <div className="rounded-2xl bg-[#14151C] border border-white/10 p-8 max-w-md text-center space-y-4">
            <h3 className="font-display text-xl font-bold">Playback restricted on third-party embeds</h3>
            <p className="text-sm text-[#9AA1B2]">
              The official rights holder disabled embedded playback for this video. You can watch it directly on YouTube.
            </p>
            <a
              href={`https://www.youtube.com/watch?v=${movie.youtubeId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#E50914] text-white text-sm font-semibold hover:bg-[#c80812]"
            >
              Watch on YouTube
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        ) : (
          <div className="w-full aspect-video rounded-xl overflow-hidden bg-[#0E0F14] ring-1 ring-white/10 relative">
            <div ref={mountRef} className="w-full h-full" />
            {!isReady && (
              <div className="absolute inset-0 af-skeleton flex items-center justify-center">
                <span className="text-sm font-medium text-white/80">Connecting official YouTube player...</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Custom Player Control Dock */}
      <div className="px-5 py-4 bg-gradient-to-t from-black/95 via-black/80 to-transparent z-20 space-y-3">
        <div className="max-w-6xl mx-auto space-y-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono-tabular text-white/70 w-12 text-right">{formatTime(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={Math.max(1, duration)}
              value={currentTime}
              aria-label="Seek video timeline"
              onChange={(e) => {
                const next = Number(e.target.value);
                setCurrentTime(next);
                playerRef.current?.seekTo(next, true);
              }}
              className="flex-1 accent-[#E50914] cursor-pointer h-1.5"
            />
            <span className="text-xs font-mono-tabular text-white/70 w-12">{formatTime(duration)}</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="min-w-[44px] min-h-[44px] rounded-lg bg-white text-black hover:bg-white/90 flex items-center justify-center transition-colors"
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              </button>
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
                  playerRef.current?.unMute();
                  playerRef.current?.setVolume(v);
                }}
                className="w-20 sm:w-24 accent-white cursor-pointer hidden sm:block"
              />
            </div>

            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="yt-speed-select">
                Playback Speed
              </label>
              <select
                id="yt-speed-select"
                value={playbackRate}
                onChange={(e) => {
                  const rate = Number(e.target.value);
                  setPlaybackRate(rate);
                  playerRef.current?.setPlaybackRate(rate);
                }}
                className="px-2.5 py-2 rounded-lg bg-white/10 text-xs font-medium text-white border border-white/10"
              >
                <option value={0.75} className="bg-[#14151C]">0.75x</option>
                <option value={1} className="bg-[#14151C]">1.0x</option>
                <option value={1.25} className="bg-[#14151C]">1.25x</option>
                <option value={1.5} className="bg-[#14151C]">1.5x</option>
                <option value={2} className="bg-[#14151C]">2.0x</option>
              </select>

              <label className="sr-only" htmlFor="yt-quality-select">
                Video Quality
              </label>
              <select
                id="yt-quality-select"
                value={quality}
                onChange={(e) => {
                  setQuality(e.target.value);
                  playerRef.current?.setPlaybackQuality?.(e.target.value);
                }}
                className="px-2.5 py-2 rounded-lg bg-white/10 text-xs font-medium text-white border border-white/10"
              >
                <option value="auto" className="bg-[#14151C]">Auto HD</option>
                <option value="hd1080" className="bg-[#14151C]">1080p</option>
                <option value="hd720" className="bg-[#14151C]">720p</option>
                <option value="large" className="bg-[#14151C]">480p</option>
              </select>

              <a
                href={`https://www.youtube.com/watch?v=${movie.youtubeId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium whitespace-nowrap"
              >
                YouTube
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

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
