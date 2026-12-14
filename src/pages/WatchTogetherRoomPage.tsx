import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Hls from 'hls.js';
import {
  Armchair,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  Flag,
  Lightbulb,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Send,
  ShieldBan,
  Smile,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  FloatingReaction,
  LightingPreset,
  RoomChatMessage,
  RoomFullState,
} from '../types/allflix';
import { useAppStore } from '../store/useAppStore';
import { canUseLocalRoomBackend } from '../lib/api';
import { supabaseConfigured } from '../lib/supabase';
import { CinemaScene } from '../features/cinema/components/CinemaScene';
import { CinemaQualityOption, useCinemaStore } from '../features/cinema/store/useCinemaStore';
import { cinemaAudioEngine } from '../features/cinema/utils/spatialAudio';
import { LIGHTING_PRESET_BRIGHTNESS, computeSyncedTime, shouldSeekForDrift } from '../utils/cinemaLogic';
import { loadYouTubeIframeAPI, YTPlayerInstance } from '../components/player/CustomYouTubePlayer';
import { useWebRTCVoice } from '../hooks/useWebRTCVoice';
import { AvatarBadge } from '../components/ui/BrandLogo';
import {
  createRoomSocket,
  enableLocalRoomSocket,
  RoomSocket,
  verifyWatchRoomAccess,
} from '../lib/roomRealtime';
import { auth } from '../lib/firebase';

const REACTION_EMOJIS = ['👏', '😂', '😱', '❤️', '🍿', '🔥'];

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export const WatchTogetherRoomPage: React.FC = () => {
  const { roomId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  // The lobby tells us which backend created the room; a direct link defaults
  // to Firebase and falls back to the bundled server if that is unreachable.
  const [roomBackend, setRoomBackend] = useState<'firebase' | 'local' | 'supabase'>(() => {
    const state = location.state as { roomBackend?: 'firebase' | 'local' | 'supabase' } | null;
    if (state?.roomBackend === 'local') return 'local';
    // Rooms created from the lobby default to Supabase, which is the only
    // backend that works on static hosting.
    if (state?.roomBackend === 'supabase') return 'supabase';
    return supabaseConfigured ? 'supabase' : 'firebase';
  });
  const {
    activeProfile,
    firebaseUser,
    guestId,
    blockedUserIds,
    blockUser,
    reportUser,
    showToast,
  } = useAppStore();

  const myUserId = firebaseUser?.uid ?? auth.currentUser?.uid ?? guestId;
  const myUsername = activeProfile?.name ?? firebaseUser?.displayName ?? 'Guest';
  const myAvatarKey = activeProfile?.avatarKey ?? 'crimson';

  const socketRef = useRef<RoomSocket | null>(null);
  const [socketReady, setSocketReady] = useState(false);
  const [roomState, setRoomState] = useState<RoomFullState | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [passwordNeeded, setPasswordNeeded] = useState(false);
  const [roomPassword, setRoomPassword] = useState('');
  const [passwordVerified, setPasswordVerified] = useState(false);

  // Views & HUD state (synced with Zustand cinema store)
  const [viewMode, setViewMode] = useState<'3d' | 'theater' | '2d'>('3d');
  const cameraMode = useCinemaStore((s) => s.cameraMode);
  const transitionTarget = useCinemaStore((s) => s.transitionTarget);
  const activeSeatId = useCinemaStore((s) => s.activeSeatId);
  const startSeatTransition = useCinemaStore((s) => s.startSeatTransition);
  const setPendingSeatId = useCinemaStore((s) => s.setPendingSeatId);
  const triggerStandUp = useCinemaStore((s) => s.triggerStandUp);
  const triggerResetView = useCinemaStore((s) => s.triggerResetView);
  const qualityTier = useCinemaStore((s) => s.qualityTier);
  const setQualityTier = useCinemaStore((s) => s.setQualityTier);
  const audioMuted = useCinemaStore((s) => s.audioMuted);
  const setAudioMuted = useCinemaStore((s) => s.setAudioMuted);
  const masterVolume = useCinemaStore((s) => s.masterVolume);
  const ambientSoundEnabled = useCinemaStore((s) => s.ambientSoundEnabled);
  const setAmbientSoundEnabled = useCinemaStore((s) => s.setAmbientSoundEnabled);

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'chat' | 'people' | 'seats'>('chat');
  const [unreadCount, setUnreadCount] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  // Chat & Reactions
  const [chatText, setChatText] = useState('');
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const typingTimeoutRef = useRef<number | null>(null);

  // Synced Media Player (separate DOM mount containers for 3D CinemaHtml vs Theater mode)
  const [yt3dMountEl, setYt3dMountEl] = useState<HTMLDivElement | null>(null);
  const [ytTheaterMountEl, setYtTheaterMountEl] = useState<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const hlsVideoRef = useRef<HTMLVideoElement | null>(null);
  const hlsInstanceRef = useRef<Hls | null>(null);
  const [ytReady, setYtReady] = useState(false);
  const [hlsReady, setHlsReady] = useState(false);
  const [ytBlocked, setYtBlocked] = useState(false);
  const [localTime, setLocalTime] = useState(0);
  const [duration, setDuration] = useState(600);
  const suppressSyncEmitRef = useRef(false);

  const [mp4FallbackEmbed, setMp4FallbackEmbed] = useState(false);

  const roomStreamType = roomState
    ? roomState.streamType ??
      (roomState.hlsUrl ? 'hls' : roomState.mp4Url ? 'mp4' : roomState.embedUrl ? 'embed' : 'youtube')
    : 'youtube';

  const myParticipant = useMemo(
    () => roomState?.participants.find((p) => p.userId === myUserId) ?? null,
    [roomState, myUserId],
  );
  const mySeatId = myParticipant?.seatId ?? null;
  const canControlPlayback = Boolean(
    roomState && (roomState.playbackControl === 'everyone' || myParticipant?.isHost),
  );

  // WebRTC Spatial Voice & Video Call
  const voice = useWebRTCVoice({
    socket: socketRef.current,
    roomId,
    myUserId,
    participants: roomState?.participants ?? [],
    seats: roomState?.seats ?? [],
  });

  // Sync spatial ambient audio controls & playback state
  useEffect(() => {
    cinemaAudioEngine.setMasterControls(
      masterVolume,
      audioMuted,
      ambientSoundEnabled,
      Boolean(roomState?.playback.isPlaying),
    );
  }, [masterVolume, audioMuted, ambientSoundEnabled, roomState?.playback.isPlaying]);

  useEffect(() => {
    return () => {
      cinemaAudioEngine.disposeAll();
    };
  }, []);

  // Verify password if room requires one
  useEffect(() => {
    let active = true;
    void verifyWatchRoomAccess(roomId)
      .then(() => {
        if (active) setPasswordVerified(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        const code = (error as { code?: string }).code;
        if (code === 'functions/permission-denied') {
          setPasswordNeeded(true);
        } else if (code === 'functions/not-found') {
          setJoinError('This theater room could not be found or has ended.');
        } else if (canUseLocalRoomBackend && roomBackend === 'firebase') {
          // Cloud Functions are not reachable on this host: retry against the
          // bundled Express + Socket.IO room server.
          void enableLocalRoomSocket().then((ready) => {
            if (!active) return;
            if (ready) {
              setRoomBackend('local');
            } else {
              setJoinError(
                error instanceof Error ? error.message : 'Unable to reach the room service.',
              );
            }
          });
        } else {
          setJoinError(error instanceof Error ? error.message : 'Unable to reach room service.');
        }
      });
    return () => {
      active = false;
    };
  }, [roomId, roomBackend]);

  // Connect to the room after access has been granted. The local transport
  // lazily loads socket.io-client, so the socket is only created once that
  // module is ready — otherwise the first connect() would be a no-op.
  useEffect(() => {
    if (!passwordVerified || !roomId) return;

    let cancelled = false;
    let socket: RoomSocket | null = null;

    const attachHandlers = (activeSocket: RoomSocket) => {
      socket = activeSocket;
      socketRef.current = activeSocket;

    activeSocket.on('connect', () => {
      setSocketReady(true);
      activeSocket.emit(
        'room:join',
        { roomId, userId: myUserId, username: myUsername, avatarKey: myAvatarKey },
        (res: { ok?: boolean; state?: RoomFullState; error?: string }) => {
          if (!res?.ok || !res.state) {
            setJoinError(res?.error || 'Unable to enter room.');
            return;
          }
          setRoomState(res.state);
          const existingSeat = res.state.participants.find((p) => p.userId === myUserId)?.seatId;
          if (existingSeat) {
            startSeatTransition(existingSeat);
          }
        },
      );
    });

    activeSocket.on('room:state', (nextState: RoomFullState) => {
      setRoomState(nextState);
    });

    activeSocket.on('chat:message', (msg: RoomChatMessage) => {
      setRoomState((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.some((m) => m.id === msg.id)
                ? prev.messages
                : [...prev.messages, msg],
            }
          : prev,
      );
      if (!sidebarOpen || sidebarTab !== 'chat') {
        setUnreadCount((c) => c + 1);
      }
    });

    activeSocket.on('chat:typing', (payload: { userId: string; username: string; isTyping: boolean }) => {
      if (payload.userId === myUserId) return;
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (payload.isTyping) next[payload.userId] = payload.username;
        else delete next[payload.userId];
        return next;
      });
    });

    activeSocket.on('reaction:new', (rx: FloatingReaction) => {
      setReactions((prev) => [...prev.slice(-18), rx]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== rx.id));
      }, 2500);
    });

    activeSocket.on('room:kicked', () => {
      showToast('You were removed from the theater by the host.', 'error');
      navigate('/watch-together');
    });
    activeSocket.on('room:error', ({ message }) => {
      setJoinError(message);
      showToast(message, 'error');
    });

    activeSocket.connect();
    };

    void (async () => {
      if (roomBackend === 'local') {
        const ready = await enableLocalRoomSocket();
        if (!ready) {
          if (!cancelled) setJoinError('The bundled room server could not be loaded.');
          return;
        }
      }
      if (cancelled) return;
      attachHandlers(
        createRoomSocket(roomId, { username: myUsername, avatarKey: myAvatarKey }, roomBackend),
      );
    })();

    return () => {
      cancelled = true;
      socket?.disconnect();
      socketRef.current = null;
      setSocketReady(false);
    };
  }, [passwordVerified, roomId, myUserId, myUsername, myAvatarKey, roomBackend]);

  const showYoutubeIn3D = viewMode === '3d' && cameraMode === 'seated';
  const playerSurfaceMode =
    viewMode === 'theater' ? 'theater' : showYoutubeIn3D ? '3d-screen' : 'none';
  const activeMountEl =
    playerSurfaceMode === 'theater'
      ? ytTheaterMountEl
      : playerSurfaceMode === '3d-screen'
        ? yt3dMountEl
        : null;

  const handleFallbackTo2D = useCallback(() => setViewMode('2d'), []);
  const youtube3dMountNode = useMemo(
    () => <div ref={setYt3dMountEl} className="w-full h-full" />,
    [],
  );

  // Mount synced media player (HLS .m3u8, Direct Full MP4, Official Embed, or YouTube) onto whichever stage surface is active
  useEffect(() => {
    setYtBlocked(false);
    setMp4FallbackEmbed(false);
  }, [roomState?.youtubeId, roomState?.hlsUrl, roomState?.mp4Url, roomState?.embedUrl, roomStreamType]);

  useEffect(() => {
    if (!roomState || playerSurfaceMode === 'none' || !activeMountEl) return;

    // 1. Legal HLS (.m3u8) stream via hls.js
    if (roomStreamType === 'hls' && roomState.hlsUrl) {
      let active = true;
      setHlsReady(false);
      activeMountEl.innerHTML = '';

      const video = document.createElement('video');
      video.className = 'w-full h-full object-contain bg-black';
      video.playsInline = true;
      video.muted = audioMuted;
      video.volume = masterVolume;
      activeMountEl.appendChild(video);
      hlsVideoRef.current = video;

      const onMeta = () => {
        if (!active) return;
        setHlsReady(true);
        if (!roomState.isLiveChannel && Number.isFinite(video.duration) && video.duration > 0) {
          setDuration(video.duration);
        }
      };
      video.addEventListener('loadedmetadata', onMeta);

      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: Boolean(roomState.isLiveChannel),
        });
        hlsInstanceRef.current = hls;
        hls.loadSource(roomState.hlsUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (active) setHlsReady(true);
        });
        let retried = false;
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (!active || !data.fatal) return;
          if (!retried && data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            retried = true;
            hls.startLoad();
          } else {
            setYtBlocked(true);
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = roomState.hlsUrl;
      } else {
        setYtBlocked(true);
      }

      return () => {
        active = false;
        video.removeEventListener('loadedmetadata', onMeta);
        if (hlsInstanceRef.current) {
          hlsInstanceRef.current.destroy();
          hlsInstanceRef.current = null;
        }
        video.removeAttribute('src');
        video.load();
        hlsVideoRef.current = null;
        setHlsReady(false);
      };
    }

    // 1b. Direct Full-Length MP4 (e.g. Internet Archive Public Domain Feature)
    if (roomStreamType === 'mp4' && roomState.mp4Url) {
      let active = true;
      setHlsReady(false);
      activeMountEl.innerHTML = '';

      const video = document.createElement('video');
      video.className = 'w-full h-full object-contain bg-black';
      video.playsInline = true;
      video.preload = 'metadata';
      video.muted = audioMuted;
      video.volume = masterVolume;
      video.src = roomState.mp4Url;
      activeMountEl.appendChild(video);
      hlsVideoRef.current = video;

      const onMeta = () => {
        if (!active) return;
        setHlsReady(true);
        if (Number.isFinite(video.duration) && video.duration > 0) {
          setDuration(video.duration);
        }
      };

      const onError = () => {
        if (!active) return;
        hlsVideoRef.current = null;
        setHlsReady(false);
        if (roomState.embedUrl) {
          setMp4FallbackEmbed(true);
          activeMountEl.innerHTML = '';
          const iframe = document.createElement('iframe');
          iframe.src = roomState.embedUrl;
          iframe.title = roomState.movieTitle;
          iframe.allow = 'autoplay; fullscreen; encrypted-media';
          iframe.allowFullscreen = true;
          iframe.className = 'w-full h-full border-0 bg-black';
          activeMountEl.appendChild(iframe);
        } else {
          setYtBlocked(true);
        }
      };

      video.addEventListener('loadedmetadata', onMeta);
      video.addEventListener('error', onError);

      return () => {
        active = false;
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('error', onError);
        video.removeAttribute('src');
        video.load();
        hlsVideoRef.current = null;
        setHlsReady(false);
      };
    }

    // 2. Legal Official Embed (e.g. Internet Archive Public Domain Full Movie)
    if (roomStreamType === 'embed' && roomState.embedUrl) {
      activeMountEl.innerHTML = '';
      const iframe = document.createElement('iframe');
      iframe.src = roomState.embedUrl;
      iframe.title = roomState.movieTitle;
      iframe.allow = 'autoplay; fullscreen; encrypted-media';
      iframe.allowFullscreen = true;
      iframe.className = 'w-full h-full border-0 bg-black';
      activeMountEl.appendChild(iframe);

      return () => {
        activeMountEl.innerHTML = '';
      };
    }

    // 3. Official YouTube IFrame Player
    if (!roomState.youtubeId) return;
    let active = true;

    loadYouTubeIframeAPI().then(() => {
      if (!active || !activeMountEl.isConnected || !window.YT?.Player) return;
      const el = document.createElement('div');
      el.className = 'w-full h-full';
      activeMountEl.innerHTML = '';
      activeMountEl.appendChild(el);

      ytPlayerRef.current = new window.YT.Player(el, {
        videoId: roomState.youtubeId,
        playerVars: {
          autoplay: 0,
          controls: 1,
          modestbranding: 1,
          rel: 0,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            if (!active) return;
            setYtReady(true);
            const d = e.target.getDuration();
            if (d > 0) setDuration(d);
          },
          onError: () => {
            if (active) setYtBlocked(true);
          },
        },
      });
    });

    return () => {
      active = false;
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
      setYtReady(false);
    };
  }, [roomState?.youtubeId, roomState?.hlsUrl, roomState?.mp4Url, roomState?.embedUrl, roomState?.isLiveChannel, roomStreamType, playerSurfaceMode, activeMountEl]);

  // Keep HLS/MP4 volume/mute synced with room audio controls
  useEffect(() => {
    const video = hlsVideoRef.current;
    if (!video) return;
    video.muted = audioMuted;
    video.volume = masterVolume;
  }, [audioMuted, masterVolume, hlsReady]);

  // Synchronize HLS or YouTube player with authoritative room playback state + drift check
  useEffect(() => {
    if (!roomState?.playback) return;

    if ((roomStreamType === 'hls' || roomStreamType === 'mp4') && hlsReady && hlsVideoRef.current) {
      const video = hlsVideoRef.current;
      const expected = computeSyncedTime(roomState.playback, Date.now());
      if (!roomState.isLiveChannel && shouldSeekForDrift(video.currentTime, expected, 1.5)) {
        video.currentTime = expected;
      }
      if (roomState.playback.isPlaying) {
        if (video.paused) {
          video.play().catch(() => {
            video.muted = true;
            video.play().catch(() => undefined);
          });
        }
      } else if (!video.paused) {
        video.pause();
      }
      return;
    }

    if (!ytReady || !ytPlayerRef.current) return;
    const player = ytPlayerRef.current;
    const expected = computeSyncedTime(roomState.playback, Date.now());

    suppressSyncEmitRef.current = true;
    try {
      const current = player.getCurrentTime();
      if (shouldSeekForDrift(current, expected, 1.5)) {
        player.seekTo(expected, true);
      }
      if (roomState.playback.isPlaying) {
        player.playVideo();
      } else {
        player.pauseVideo();
      }
    } catch {
      // ignore player transitional error
    }
    window.setTimeout(() => {
      suppressSyncEmitRef.current = false;
    }, 300);
  }, [ytReady, hlsReady, roomStreamType, roomState?.isLiveChannel, roomState?.playback]);

  // Periodic drift correction & timeline UI tick
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!roomState?.playback) return;
      const expected = computeSyncedTime(roomState.playback, Date.now());
      setLocalTime(expected);

      if ((roomStreamType === 'hls' || roomStreamType === 'mp4') && hlsReady && hlsVideoRef.current && roomState.playback.isPlaying) {
        const video = hlsVideoRef.current;
        if (!roomState.isLiveChannel && shouldSeekForDrift(video.currentTime, expected, 2.2)) {
          video.currentTime = expected;
        }
        if (!roomState.isLiveChannel && Number.isFinite(video.duration) && video.duration > 0) {
          setDuration(video.duration);
        }
        return;
      }

      if (ytReady && ytPlayerRef.current && roomState.playback.isPlaying) {
        try {
          const actual = ytPlayerRef.current.getCurrentTime();
          if (shouldSeekForDrift(actual, expected, 2.2)) {
            ytPlayerRef.current.seekTo(expected, true);
          }
          const d = ytPlayerRef.current.getDuration();
          if (d > 0) setDuration(d);
        } catch {
          // ignore
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [ytReady, hlsReady, roomStreamType, roomState?.isLiveChannel, roomState?.playback]);

  // Push-to-talk Spacebar listener when voice PTT enabled
  useEffect(() => {
    if (!voice.voiceActive || !voice.pushToTalk) return;
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        voice.setPttHeld(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        voice.setPttHeld(false);
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [voice.voiceActive, voice.pushToTalk, voice.setPttHeld]);

  // Edge case: if our target seat becomes occupied by another user mid-transition, toast and fall back to overview
  useEffect(() => {
    if (!roomState || cameraMode !== 'transitioning' || transitionTarget !== 'seated' || !activeSeatId) {
      return;
    }
    const occ = roomState.occupiedSeats[activeSeatId];
    if (occ && occ.userId !== myUserId) {
      showToast(`Seat ${activeSeatId} was taken by ${occ.username}. Returning to overview.`, 'error');
      triggerStandUp();
    }
  }, [roomState, cameraMode, transitionTarget, activeSeatId, myUserId, showToast, triggerStandUp]);

  const handleStandUp = () => {
    if (!roomState) return;
    socketRef.current?.emit('seat:release', { roomId: roomState.id });
    triggerStandUp();
    showToast('Returned to front theater overview', 'info');
  };

  const handleSelectSeat = (seatId: string) => {
    const socket = socketRef.current;
    if (!socket || !roomState) return;
    // Ignore clicks mid-transition
    if (cameraMode === 'transitioning') return;

    setPendingSeatId(seatId);
    cinemaAudioEngine.unlockAndStartAmbient(roomState.playback.isPlaying);
    socket.emit('seat:claim', { roomId: roomState.id, seatId }, (res: { ok?: boolean; reason?: string }) => {
      setPendingSeatId(null);
      if (!res?.ok) {
        showToast(
          res?.reason === 'seat_occupied' ? 'That seat was just taken by another viewer.' : 'Unable to claim seat.',
          'error',
        );
        return;
      }
      cinemaAudioEngine.playSeatSelectSound();
      startSeatTransition(seatId);
      showToast(`Zooming into ${seatId} — facing the screen`, 'success');
    });
  };

  const handlePlaybackToggle = () => {
    if (!roomState || !canControlPlayback) return;
    const nextPlaying = !roomState.playback.isPlaying;
    const t =
      (roomStreamType === 'hls' || roomStreamType === 'mp4') && hlsVideoRef.current
        ? hlsVideoRef.current.currentTime || 0
        : ytPlayerRef.current && ytReady
          ? ytPlayerRef.current.getCurrentTime()
          : localTime;
    socketRef.current?.emit('playback:update', {
      roomId: roomState.id,
      isPlaying: nextPlaying,
      currentTime: t,
      playbackRate: 1,
    });
  };

  const handleSeek = (nextSec: number) => {
    if (!roomState || !canControlPlayback || roomState.isLiveChannel) return;
    setLocalTime(nextSec);
    if ((roomStreamType === 'hls' || roomStreamType === 'mp4') && hlsVideoRef.current) {
      hlsVideoRef.current.currentTime = nextSec;
    } else {
      ytPlayerRef.current?.seekTo(nextSec, true);
    }
    socketRef.current?.emit('playback:update', {
      roomId: roomState.id,
      isPlaying: roomState.playback.isPlaying,
      currentTime: nextSec,
      playbackRate: 1,
    });
  };

  const handleLightingChange = (preset: LightingPreset, brightness?: number) => {
    if (!roomState || !canControlPlayback) return;
    cinemaAudioEngine.playLightSwitchClick();
    socketRef.current?.emit('lighting:update', {
      roomId: roomState.id,
      lighting: preset,
      brightness: brightness ?? LIGHTING_PRESET_BRIGHTNESS[preset],
    });
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim() || !roomState) return;
    socketRef.current?.emit('chat:send', { roomId: roomState.id, text: chatText });
    socketRef.current?.emit('chat:typing', { roomId: roomState.id, isTyping: false });
    setChatText('');
  };

  const handleCopyInvite = async () => {
    if (!roomState) return;
    const url = `${window.location.origin}${import.meta.env.BASE_URL}room/${roomState.id}`;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopiedCode(true);
    showToast(`Copied invite link (Code: ${roomState.code})`, 'success');
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  if (passwordNeeded && !passwordVerified) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await verifyWatchRoomAccess(roomId, roomPassword);
              setPasswordVerified(true);
              setPasswordNeeded(false);
            } catch (error) {
              showToast(error instanceof Error ? error.message : 'Incorrect room password', 'error');
            }
          }}
          className="max-w-sm w-full rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] p-6 space-y-4"
        >
          <h1 className="font-display text-xl font-bold">Private Theater Access</h1>
          <p className="text-xs text-[var(--af-text-muted)]">Enter the room password to join this screening.</p>
          <input
            type="password"
            required
            value={roomPassword}
            onChange={(e) => setRoomPassword(e.target.value)}
            placeholder="Room password"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--af-bg)] border border-[var(--af-border)] text-sm"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-[#E50914] text-white text-sm font-semibold hover:bg-[#c80812]"
          >
            Unlock Theater
          </button>
        </form>
      </div>
    );
  }

  if (joinError) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] p-8 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold">Theater Unavailable</h1>
          <p className="text-sm text-[var(--af-text-muted)]">{joinError}</p>
          <button
            type="button"
            onClick={() => navigate('/watch-together')}
            className="px-5 py-2.5 rounded-xl bg-[#E50914] text-white text-sm font-semibold"
          >
            Back to Lobby
          </button>
        </div>
      </div>
    );
  }

  if (roomState?.ended) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] p-8 text-center space-y-5">
          <p className="text-xs font-semibold tracking-wider text-[#F59E0B]">SCREENING COMPLETE</p>
          <h1 className="font-display text-3xl font-bold">Thanks for watching together!</h1>
          <p className="text-sm text-[var(--af-text-muted)]">
            {roomState.movieTitle} · Hosted by {roomState.hostName} · {roomState.participants.length} viewers joined.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/watch-together')}
              className="px-5 py-2.5 rounded-xl bg-[#E50914] text-white text-sm font-semibold hover:bg-[#c80812]"
            >
              Browse More Rooms
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-5 py-2.5 rounded-xl border border-[var(--af-border)] text-sm font-semibold"
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!roomState) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] p-8 space-y-4">
          <div className="h-6 w-48 rounded af-skeleton mx-auto" />
          <div className="h-44 rounded-xl af-skeleton" />
          <p className="text-xs text-center text-[var(--af-text-muted)]">
            {socketReady ? 'Loading 3D cinema seats...' : 'Connecting to real-time theater...'}
          </p>
        </div>
      </div>
    );
  }

  const visibleMessages = roomState.messages.filter((m) => !blockedUserIds.includes(m.userId));
  const typingNames = Object.values(typingUsers);

  return (
    <div
      data-state={mySeatId ? 'seated' : 'choosing-seat'}
      className="min-h-[calc(100vh-4rem)] bg-[#07070C] text-white flex flex-col"
    >
      {/* Top Room Header Bar */}
      <div className="px-4 sm:px-6 py-3 bg-[#101118] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#9AA1B2] font-mono-tabular">
            <span>Code: {roomState.code}</span>
            <span aria-hidden="true">·</span>
            <span>{roomState.movieTitle}</span>
            {roomStreamType === 'hls' && (
              <span className="px-1.5 py-0.5 rounded bg-[#E50914]/20 text-[#E50914] text-[10px] font-bold">
                {roomState.isLiveChannel ? 'LIVE .M3U8' : 'HLS .M3U8'}
              </span>
            )}
            {(roomStreamType === 'mp4' || roomStreamType === 'embed') && (
              <span className="px-1.5 py-0.5 rounded bg-[#F59E0B]/20 text-[#F59E0B] text-[10px] font-bold">
                FULL MOVIE
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span>{roomState.participants.length} in hall</span>
          </div>
          <h1 className="font-display text-base sm:text-lg font-bold truncate">{roomState.name}</h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* View Mode Switcher */}
          <div className="flex items-center bg-[#181A24] rounded-lg p-1 border border-white/10">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                viewMode === '3d' ? 'bg-[#E50914] text-white' : 'text-[#9AA1B2] hover:text-white'
              }`}
            >
              3D Hall
            </button>
            <button
              type="button"
              onClick={() => setViewMode('theater')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                viewMode === 'theater' ? 'bg-[#E50914] text-white' : 'text-[#9AA1B2] hover:text-white'
              }`}
            >
              Screen
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                viewMode === '2d' ? 'bg-[#E50914] text-white' : 'text-[#9AA1B2] hover:text-white'
              }`}
            >
              2D Seats
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181A24] hover:bg-[#222534] border border-white/10 text-xs font-medium whitespace-nowrap"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
            Invite
          </button>

          <button
            type="button"
            onClick={() => {
              setSidebarOpen((o) => !o);
              setUnreadCount(0);
            }}
            aria-label={sidebarOpen ? 'Collapse room sidebar' : 'Open room sidebar'}
            className="relative min-w-[40px] min-h-[40px] rounded-lg bg-[#181A24] hover:bg-[#222534] border border-white/10 flex items-center justify-center"
          >
            {sidebarOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
            {!sidebarOpen && unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-[#E50914] text-[10px] font-bold">
                {unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate('/watch-together')}
            aria-label="Leave theater room"
            className="min-w-[40px] min-h-[40px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Theater Split */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 relative">
        {/* Stage Viewport (3D Cinema / Synced Screen / 2D Seat Map) */}
        <div className="flex-1 relative min-h-[420px] lg:min-h-[600px] overflow-hidden bg-[#07070C]">
          {/* Photorealistic 3D Cinema Hall Layer */}
          <div className={`absolute inset-0 ${viewMode === '3d' ? 'block' : 'hidden'}`}>
            <CinemaScene
              seats={roomState.seats}
              occupiedSeats={roomState.occupiedSeats}
              myUserId={myUserId}
              mySeatId={mySeatId}
              movieTitle={roomState.movieTitle}
              youtubeId={roomState.youtubeId}
              ytBlocked={ytBlocked}
              lighting={roomState.lighting}
              lightBrightness={roomState.lightBrightness ?? LIGHTING_PRESET_BRIGHTNESS[roomState.lighting]}
              isPlaying={roomState.playback.isPlaying}
              showYoutubeOnScreen={showYoutubeIn3D}
              youtubeMountNode={youtube3dMountNode}
              reactions={reactions}
              onSelectSeat={handleSelectSeat}
              onFallbackTo2D={handleFallbackTo2D}
            />
          </div>

          {/* Dedicated Fullscreen Stage Screen Mode */}
          {viewMode === 'theater' && (
            <div className="absolute inset-0 p-4 sm:p-8 flex items-center justify-center bg-[#07070C]">
              {ytBlocked ? (
                <div className="w-full h-full max-w-5xl aspect-video rounded-xl bg-[#14151C] border border-white/10 flex flex-col items-center justify-center p-6 text-center gap-3">
                  <p className="font-display font-bold text-lg">
                    {roomStreamType === 'hls'
                      ? 'Live .m3u8 feed temporarily unreachable'
                      : roomStreamType === 'mp4' || roomStreamType === 'embed'
                        ? 'Archive.org stream temporarily unavailable'
                        : 'Embed blocked by rights holder'}
                  </p>
                  <a
                    href={
                      roomStreamType === 'hls' && roomState.hlsUrl
                        ? roomState.hlsUrl
                        : (roomStreamType === 'mp4' || roomStreamType === 'embed') &&
                            (roomState.embedUrl || roomState.mp4Url)
                          ? (roomState.embedUrl || roomState.mp4Url)!
                          : `https://www.youtube.com/watch?v=${roomState.youtubeId}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E50914] text-sm font-semibold"
                  >
                    {roomStreamType === 'hls'
                      ? 'Open .M3U8 Source'
                      : roomStreamType === 'mp4' || roomStreamType === 'embed'
                        ? 'Open Archive.org'
                        : 'Watch on YouTube'}
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              ) : (
                <div className="w-full h-full max-w-5xl aspect-video rounded-xl overflow-hidden bg-black ring-1 ring-white/15">
                  <div ref={setYtTheaterMountEl} className="w-full h-full" />
                </div>
              )}
            </div>
          )}

          {/* 2D Accessible Seat Map Fallback */}
          {viewMode === '2d' && (
            <div className="absolute inset-0 overflow-y-auto p-6 sm:p-10 flex flex-col items-center justify-center gap-6 bg-[#0B0B0F]">
              <div className="w-full max-w-xl h-3 rounded-full bg-gradient-to-r from-transparent via-[#F59E0B] to-transparent opacity-80" />
              <p className="text-xs font-mono-tabular text-[#9AA1B2] tracking-widest">CINEMA SCREEN</p>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5 max-w-2xl w-full">
                {roomState.seats.map((seat) => {
                  const occ = roomState.occupiedSeats[seat.seatId];
                  const isMine = occ?.userId === myUserId;
                  const isTaken = Boolean(occ && !isMine);
                  return (
                    <button
                      key={seat.seatId}
                      type="button"
                      disabled={isTaken}
                      onClick={() => handleSelectSeat(seat.seatId)}
                      title={
                        isTaken
                          ? `Taken by ${occ.username}`
                          : isMine
                            ? 'Your current seat'
                            : `Select seat ${seat.seatId}`
                      }
                      className={`min-h-[46px] rounded-xl border text-xs font-mono-tabular font-semibold flex flex-col items-center justify-center gap-0.5 transition-colors ${
                        isMine
                          ? 'bg-[#F59E0B] text-black border-[#F59E0B]'
                          : isTaken
                            ? 'bg-[#E50914]/30 text-white/60 border-[#E50914] cursor-not-allowed'
                            : 'bg-[#181A24] hover:bg-[#10B981]/25 hover:border-[#10B981] border-white/10 text-white'
                      }`}
                    >
                      <span>{seat.seatId}</span>
                      {occ && <span className="text-[9px] truncate max-w-[54px]">{occ.username}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Top-Left Seat Prompt & Camera Action Badge (Solid dark surface, no backdrop-blur over WebGL) */}
          <div className="absolute top-3 left-3 z-20 px-3.5 py-2 rounded-xl bg-[#101118]/92 border border-white/12 text-xs flex flex-wrap items-center gap-2.5">
            <Armchair className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>
              {mySeatId
                ? `Seated at ${mySeatId}`
                : 'Click an open seat in the 3D hall to take your spot'}
            </span>
            {viewMode === '3d' && cameraMode !== 'seated' && (
              <button
                type="button"
                disabled={cameraMode === 'transitioning'}
                onClick={() => triggerResetView()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 disabled:opacity-45 text-[11px] font-semibold"
              >
                <RotateCcw className="w-3 h-3" />
                Reset View
              </button>
            )}
            {mySeatId && viewMode === '3d' && (
              <button
                type="button"
                onClick={() => {
                  if (cameraMode === 'seated' || (cameraMode === 'transitioning' && transitionTarget === 'seated')) {
                    handleStandUp();
                  } else {
                    startSeatTransition(mySeatId);
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#E50914]/90 hover:bg-[#E50914] text-white text-[11px] font-semibold"
              >
                <Eye className="w-3 h-3" />
                {cameraMode === 'seated' || (cameraMode === 'transitioning' && transitionTarget === 'seated')
                  ? 'Stand Up / Change Seat'
                  : 'Seat View'}
              </button>
            )}
          </div>

          {/* Floating Group Video Call Mini Tiles */}
          {Object.keys(voice.remoteStreams).length > 0 && (
            <div className="absolute top-14 right-3 z-20 flex flex-col gap-2">
              {Object.entries(voice.remoteStreams).map(([sid, stream]) => {
                const peer = roomState.participants.find((p) => p.socketId === sid);
                if (!stream.getVideoTracks().length) return null;
                return (
                  <VideoTile key={sid} stream={stream} label={peer?.username || 'Viewer'} />
                );
              })}
            </div>
          )}

          {/* Floating Emoji Reactions */}
          <div className="pointer-events-none absolute bottom-28 right-8 left-8 z-20 flex justify-around overflow-visible">
            {reactions.map((rx) => (
              <div
                key={rx.id}
                className="af-reaction-float flex flex-col items-center gap-0.5 text-center"
              >
                <span className="text-3xl">{rx.emoji}</span>
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-black/75 text-white">
                  {rx.username}
                </span>
              </div>
            ))}
          </div>

          {/* Unified Bottom Cinema Control Dock */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(920px,96%)] flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDockCollapsed((c) => !c)}
              className="px-3 py-1 rounded-t-lg bg-[#14151C]/95 border border-b-0 border-white/12 text-[11px] font-medium text-[#9AA1B2] hover:text-white"
            >
              {dockCollapsed ? 'Show Controls' : 'Hide Controls'}
            </button>

            {!dockCollapsed && (
              <div className="w-full rounded-2xl bg-[#14151C]/95 border border-white/12 p-3 space-y-2.5 shadow-2xl">
                {/* Timeline Row */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={!canControlPlayback}
                    onClick={handlePlaybackToggle}
                    aria-label={roomState.playback.isPlaying ? 'Pause room video' : 'Play room video'}
                    className="min-w-[38px] min-h-[38px] rounded-lg bg-[#E50914] hover:bg-[#c80812] disabled:opacity-45 text-white flex items-center justify-center"
                  >
                    {roomState.playback.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  {roomState.isLiveChannel ? (
                    <div className="flex-1 flex items-center gap-2 text-xs text-white/85 px-1">
                      <Radio className="w-3.5 h-3.5 text-[#E50914]" />
                      <span className="font-semibold">Live 24/7 .M3U8 Channel</span>
                    </div>
                  ) : roomStreamType === 'embed' || mp4FallbackEmbed ? (
                    <div className="flex-1 text-xs text-[#9AA1B2] px-1">
                      Use the Archive.org screen player controls directly when seated or in Screen view.
                    </div>
                  ) : (
                    <>
                      <span className="text-[11px] font-mono-tabular text-[#9AA1B2] w-11 text-right">
                        {formatSec(localTime)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, duration)}
                        value={Math.min(duration, localTime)}
                        disabled={!canControlPlayback}
                        aria-label="Room playback timeline"
                        onChange={(e) => handleSeek(Number(e.target.value))}
                        className="flex-1 accent-[#E50914] cursor-pointer"
                      />
                      <span className="text-[11px] font-mono-tabular text-[#9AA1B2] w-11">
                        {formatSec(duration)}
                      </span>
                    </>
                  )}
                </div>

                {/* Lighting, Brightness, Reactions, Audio, Voice & Quality Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                  {/* Lighting Presets & Custom Brightness Slider */}
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Room lighting presets">
                    <Lightbulb className="w-3.5 h-3.5 text-[#F59E0B] mr-0.5" />
                    {(['on', 'dim', 'cinema', 'off'] as LightingPreset[]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={!canControlPlayback}
                        onClick={() => handleLightingChange(preset)}
                        className={`px-2 py-1 rounded text-[11px] font-medium capitalize transition-colors ${
                          roomState.lighting === preset
                            ? 'bg-[#F59E0B] text-black'
                            : 'bg-white/10 hover:bg-white/15 text-white/80'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                    <label htmlFor="room-brightness-slider" className="sr-only">
                      Hall Light Brightness
                    </label>
                    <input
                      id="room-brightness-slider"
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(
                        (roomState.lightBrightness ?? LIGHTING_PRESET_BRIGHTNESS[roomState.lighting]) * 100,
                      )}
                      disabled={!canControlPlayback}
                      onChange={(e) => {
                        const b = Number(e.target.value) / 100;
                        const closestPreset: LightingPreset =
                          b > 0.72 ? 'on' : b > 0.3 ? 'dim' : b > 0.04 ? 'cinema' : 'off';
                        handleLightingChange(closestPreset, b);
                      }}
                      title="Custom hall brightness"
                      className="w-16 accent-[#F59E0B] cursor-pointer"
                    />
                  </div>

                  {/* Emoji Reactions */}
                  <div className="flex items-center gap-1">
                    {REACTION_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        aria-label={`Send ${emoji} reaction`}
                        onClick={() => socketRef.current?.emit('reaction:send', { roomId: roomState.id, emoji })}
                        className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/20 text-sm flex items-center justify-center transition-transform active:scale-110"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>

                  {/* Spatial Audio, Voice & Quality */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        cinemaAudioEngine.unlockAndStartAmbient(roomState.playback.isPlaying);
                        setAudioMuted(!audioMuted);
                      }}
                      aria-label={audioMuted ? 'Unmute hall audio' : 'Mute hall audio'}
                      title={audioMuted ? 'Unmute hall audio' : 'Mute hall audio'}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                    >
                      {audioMuted ? <VolumeX className="w-3.5 h-3.5 text-[#E50914]" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        cinemaAudioEngine.unlockAndStartAmbient(roomState.playback.isPlaying);
                        setAmbientSoundEnabled(!ambientSoundEnabled);
                      }}
                      title="Toggle cinema room tone"
                      className={`px-2 py-1 rounded text-[11px] font-medium ${
                        ambientSoundEnabled ? 'bg-white/15 text-white' : 'bg-white/5 text-white/50'
                      }`}
                    >
                      Ambient
                    </button>

                    {!voice.voiceActive ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void voice.startVoice(false)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#10B981]/20 hover:bg-[#10B981]/30 border border-[#10B981]/40 text-xs font-medium text-[#10B981]"
                        >
                          <Mic className="w-3.5 h-3.5" />
                          Join Voice
                        </button>
                        <button
                          type="button"
                          onClick={() => void voice.startVoice(true)}
                          aria-label="Join with camera and voice"
                          className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                        >
                          <Video className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={voice.toggleMute}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium ${
                            voice.isMuted ? 'bg-[#E50914] text-white' : 'bg-[#10B981] text-black'
                          }`}
                        >
                          {voice.isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                          {voice.isMuted ? 'Muted' : 'Live'}
                        </button>
                        <button
                          type="button"
                          onClick={() => voice.setPushToTalk(!voice.pushToTalk)}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-medium ${
                            voice.pushToTalk ? 'bg-[#F59E0B] text-black' : 'bg-white/10 text-white/80'
                          }`}
                        >
                          PTT
                        </button>
                        <button
                          type="button"
                          onClick={voice.stopVoice}
                          aria-label="Leave voice call"
                          className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                        >
                          <VideoOff className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}

                    <label htmlFor="quality-select" className="sr-only">3D Quality</label>
                    <select
                      id="quality-select"
                      value={qualityTier}
                      onChange={(e) => setQualityTier(e.target.value as CinemaQualityOption)}
                      className="px-2 py-1.5 rounded-lg bg-white/10 text-[11px] text-white border border-white/10"
                    >
                      <option value="auto" className="bg-[#14151C]">3D: Auto</option>
                      <option value="low" className="bg-[#14151C]">3D: Low</option>
                      <option value="medium" className="bg-[#14151C]">3D: Med</option>
                      <option value="high" className="bg-[#14151C]">3D: High</option>
                      <option value="ultra" className="bg-[#14151C]">3D: Ultra</option>
                    </select>
                  </div>
                </div>

                {voice.voiceError && (
                  <p className="text-[11px] text-[#F59E0B]">{voice.voiceError}</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Collapsible Right Social & Moderation Panel */}
        {sidebarOpen && (
          <aside className="w-full lg:w-80 xl:w-96 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#101118] flex flex-col max-h-[480px] lg:max-h-none">
            {/* Tabs */}
            <div className="grid grid-cols-3 border-b border-white/10">
              <button
                type="button"
                onClick={() => {
                  setSidebarTab('chat');
                  setUnreadCount(0);
                }}
                className={`py-3 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 ${
                  sidebarTab === 'chat' ? 'border-[#E50914] text-white' : 'border-transparent text-[#9AA1B2]'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Chat
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('people')}
                className={`py-3 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 ${
                  sidebarTab === 'people' ? 'border-[#E50914] text-white' : 'border-transparent text-[#9AA1B2]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                People ({roomState.participants.length})
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('seats')}
                className={`py-3 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 ${
                  sidebarTab === 'seats' ? 'border-[#E50914] text-white' : 'border-transparent text-[#9AA1B2]'
                }`}
              >
                <Armchair className="w-3.5 h-3.5" />
                Seats
              </button>
            </div>

            {sidebarTab === 'chat' && (
              <>
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {visibleMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`text-xs space-y-1 ${
                        msg.system ? 'text-[#F59E0B] bg-[#F59E0B]/10 rounded-lg p-2.5' : ''
                      }`}
                    >
                      {!msg.system && (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <AvatarBadge name={msg.username} avatarKey={msg.avatarKey} size="xs" />
                            <span className="font-semibold text-white truncate">{msg.username}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 text-[10px] text-[#9AA1B2]">
                            <span className="font-mono-tabular">{formatClock(msg.timestamp)}</span>
                            {msg.userId !== myUserId && (
                              <>
                                <button
                                  type="button"
                                  title="Block user"
                                  aria-label={`Block ${msg.username}`}
                                  onClick={() => void blockUser(msg.userId)}
                                  className="hover:text-white"
                                >
                                  <ShieldBan className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Report message"
                                  aria-label={`Report ${msg.username}`}
                                  onClick={() => void reportUser(msg.userId, roomState.id, `Reported chat: ${msg.text}`)}
                                  className="hover:text-[#E50914]"
                                >
                                  <Flag className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                      <p className="text-white/90 leading-relaxed break-words pl-0.5">{msg.text}</p>
                    </div>
                  ))}
                  {typingNames.length > 0 && (
                    <p className="text-[11px] italic text-[#9AA1B2]">
                      {typingNames.join(', ')} typing...
                    </p>
                  )}
                </div>

                <form onSubmit={handleSendChat} className="p-3 border-t border-white/10 space-y-2">
                  <div className="flex items-center gap-1">
                    {['👏', '😂', '❤️', '🔥'].map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setChatText((t) => `${t}${em}`)}
                        className="px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-xs"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <label htmlFor="room-chat-input" className="sr-only">Chat message</label>
                    <input
                      id="room-chat-input"
                      type="text"
                      maxLength={320}
                      value={chatText}
                      onChange={(e) => {
                        setChatText(e.target.value);
                        socketRef.current?.emit('chat:typing', { roomId: roomState.id, isTyping: true });
                        if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
                        typingTimeoutRef.current = window.setTimeout(() => {
                          socketRef.current?.emit('chat:typing', { roomId: roomState.id, isTyping: false });
                        }, 1500);
                      }}
                      placeholder="Say something (@mention)..."
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#181A24] border border-white/10 text-xs text-white focus:outline-none focus:border-[#E50914]"
                    />
                    <button
                      type="submit"
                      aria-label="Send chat message"
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-[#E50914] hover:bg-[#c80812] text-white flex items-center justify-center"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              </>
            )}

            {sidebarTab === 'people' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {roomState.participants.map((p) => (
                  <div
                    key={p.socketId}
                    className="rounded-xl bg-[#181A24] border border-white/8 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBadge name={p.username} avatarKey={p.avatarKey} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate flex items-center gap-1">
                            {p.username}
                            {p.isHost && <Crown className="w-3.5 h-3.5 text-[#F59E0B]" />}
                          </p>
                          <p className="text-[11px] text-[#9AA1B2]">
                            {p.seatId ? `Seat ${p.seatId}` : 'Selecting seat'}
                            {p.isSpeaking ? ' · Speaking' : p.isMuted ? ' · Muted' : ''}
                          </p>
                        </div>
                      </div>
                    </div>

                    {p.userId !== myUserId && (
                      <div className="flex items-center gap-2 pt-1">
                        <Volume2 className="w-3.5 h-3.5 text-[#9AA1B2]" />
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={voice.peerVolumes[p.socketId] ?? 1}
                          aria-label={`Volume for ${p.username}`}
                          onChange={(e) => voice.setPeerVolume(p.socketId, Number(e.target.value))}
                          className="flex-1 accent-[#E50914]"
                        />
                      </div>
                    )}

                    {myParticipant?.isHost && p.userId !== myUserId && (
                      <div className="flex items-center gap-2 pt-1 border-t border-white/8">
                        <button
                          type="button"
                          onClick={() =>
                            socketRef.current?.emit('host:mute', { roomId: roomState.id, targetUserId: p.userId })
                          }
                          className="px-2 py-1 rounded bg-white/10 hover:bg-white/15 text-[11px]"
                        >
                          Mute
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            socketRef.current?.emit('host:transfer', { roomId: roomState.id, targetUserId: p.userId })
                          }
                          className="px-2 py-1 rounded bg-white/10 hover:bg-white/15 text-[11px]"
                        >
                          Make Host
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            socketRef.current?.emit('host:kick', { roomId: roomState.id, targetUserId: p.userId })
                          }
                          className="px-2 py-1 rounded bg-[#E50914]/25 hover:bg-[#E50914]/40 text-[#E50914] text-[11px]"
                        >
                          Kick
                        </button>
                      </div>
                    )}
                  </div>
                ))}

                {myParticipant?.isHost && (
                  <button
                    type="button"
                    onClick={() => socketRef.current?.emit('host:end', { roomId: roomState.id })}
                    className="w-full py-2.5 rounded-xl bg-[#E50914]/20 hover:bg-[#E50914]/35 border border-[#E50914]/40 text-xs font-semibold text-[#E50914]"
                  >
                    End Room for Everyone
                  </button>
                )}
              </div>
            )}

            {sidebarTab === 'seats' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#9AA1B2]">
                  <span>Quick Seat Selector</span>
                  <span>
                    {roomState.maxSeats - roomState.occupiedCount} / {roomState.maxSeats} open
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {roomState.seats.map((seat) => {
                    const occ = roomState.occupiedSeats[seat.seatId];
                    const isMine = occ?.userId === myUserId;
                    const isTaken = Boolean(occ && !isMine);
                    return (
                      <button
                        key={seat.seatId}
                        type="button"
                        disabled={isTaken}
                        onClick={() => handleSelectSeat(seat.seatId)}
                        title={isTaken ? `Taken by ${occ.username}` : `Seat ${seat.seatId}`}
                        className={`min-h-[42px] rounded-lg border text-xs font-mono-tabular font-semibold transition-colors ${
                          isMine
                            ? 'bg-[#F59E0B] text-black border-[#F59E0B]'
                            : isTaken
                              ? 'bg-[#E50914]/25 text-white/50 border-[#E50914] cursor-not-allowed'
                              : 'bg-[#181A24] hover:border-[#10B981] border-white/10 text-white'
                        }`}
                      >
                        {seat.seatId}
                      </button>
                    );
                  })}
                </div>
                {mySeatId && (
                  <button
                    type="button"
                    disabled={cameraMode === 'transitioning'}
                    onClick={handleStandUp}
                    className="w-full py-2 rounded-lg border border-white/15 text-xs font-medium text-[#9AA1B2] hover:text-white disabled:opacity-45"
                  >
                    Stand Up / Change Seat ({mySeatId})
                  </button>
                )}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};

const VideoTile: React.FC<{ stream: MediaStream; label: string }> = ({ stream, label }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <div className="w-28 h-20 rounded-xl overflow-hidden bg-black border border-white/20 relative shadow-lg">
      <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
      <span className="absolute bottom-1 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] text-white">
        {label}
      </span>
    </div>
  );
};
