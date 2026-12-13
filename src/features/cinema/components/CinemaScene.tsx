import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import {
  FloatingReaction,
  LightingPreset,
  SeatOccupant,
  SeatPosition3D,
} from '../../../types/allflix';
import {
  CinemaQualityOption,
  ResolvedCinemaQuality,
  useCinemaStore,
} from '../store/useCinemaStore';
import { detectWebGLCapabilities } from '../utils/cinemaConstants';
import { INTRO_START_POSITION, OVERVIEW_FOV } from '../config/roomConfig';
import { useCinemaAssets } from '../hooks/useCinemaAssets';
import { HallArchitecture } from './HallArchitecture';
import { Screen } from './Screen';
import { ProjectorBeam } from './ProjectorBeam';
import { LightingRig } from './LightingRig';
import { Seats } from './Seats';
import { Avatars } from './Avatars';
import { CameraController } from './CameraController';
import { PostFX } from './PostFX';
import { cinemaAudioEngine } from '../utils/spatialAudio';

export interface CinemaSceneProps {
  seats: SeatPosition3D[];
  occupiedSeats: Record<string, SeatOccupant>;
  myUserId: string;
  mySeatId: string | null;
  movieTitle: string;
  youtubeId: string;
  ytBlocked: boolean;
  lighting: LightingPreset;
  lightBrightness: number;
  isPlaying: boolean;
  showYoutubeOnScreen: boolean;
  youtubeMountNode: React.ReactNode;
  reactions: FloatingReaction[];
  onSelectSeat: (seatId: string) => void;
  onFallbackTo2D: () => void;
}

/**
 * Software-WebGL frame pacer (demand frameloop + fenceSync + rest interval) and document visibility pause.
 */
const SoftwareGlPacer: React.FC<{
  isSoftwareGl: boolean;
  isPlaying: boolean;
  hasReactions: boolean;
  isAnimating: boolean;
  activitySignature: string;
}> = ({ isSoftwareGl, isPlaying, hasReactions, isAnimating, activitySignature }) => {
  const { gl, invalidate } = useThree();
  const busyRef = useRef(false);
  const transitionUntilRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const isAnimatingRef = useRef(isAnimating);
  const isPlayingRef = useRef(isPlaying);
  const hasReactionsRef = useRef(hasReactions);
  isAnimatingRef.current = isAnimating;
  isPlayingRef.current = isPlaying;
  hasReactionsRef.current = hasReactions;

  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) invalidate();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [invalidate]);

  useEffect(() => {
    if (!isSoftwareGl) return;
    transitionUntilRef.current = performance.now() + 2300;
    invalidate();
  }, [isSoftwareGl, activitySignature, isPlaying, hasReactions, isAnimating, invalidate]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useFrame(() => {
    if (!isSoftwareGl || document.hidden || busyRef.current) return;
    const inTransition = isAnimatingRef.current || performance.now() < transitionUntilRef.current;
    const shouldContinue = inTransition || isPlayingRef.current || hasReactionsRef.current;
    if (!shouldContinue) return;

    busyRef.current = true;
    const restMs = inTransition ? 90 : 2500;

    // Defer fenceSync until right after R3F submits gl.render() for this frame
    timerRef.current = window.setTimeout(() => {
      const webgl = gl.getContext() as WebGL2RenderingContext;
      const sync = webgl?.fenceSync ? webgl.fenceSync(webgl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (webgl?.flush) webgl.flush();

      const finishRest = () => {
        timerRef.current = window.setTimeout(() => {
          busyRef.current = false;
          if (
            !document.hidden &&
            (isAnimatingRef.current ||
              performance.now() < transitionUntilRef.current ||
              isPlayingRef.current ||
              hasReactionsRef.current)
          ) {
            invalidate();
          }
        }, restMs);
      };

      const poll = () => {
        if (!sync || !webgl) {
          finishRest();
          return;
        }
        const state = webgl.getSyncParameter(sync, webgl.SYNC_STATUS);
        if (state === webgl.UNSIGNALED) {
          timerRef.current = window.setTimeout(poll, 10);
        } else {
          webgl.deleteSync(sync);
          finishRest();
        }
      };
      timerRef.current = window.setTimeout(poll, 10);
    }, 0);
  });

  return null;
};

const CinemaStageContent: React.FC<{
  seats: SeatPosition3D[];
  occupiedSeats: Record<string, SeatOccupant>;
  myUserId: string;
  mySeatId: string | null;
  movieTitle: string;
  youtubeId: string;
  ytBlocked: boolean;
  lighting: LightingPreset;
  lightBrightness: number;
  isPlaying: boolean;
  showYoutubeOnScreen: boolean;
  youtubeMountNode: React.ReactNode;
  reactions: FloatingReaction[];
  resolvedTier: ResolvedCinemaQuality;
  isSoftwareGl: boolean;
  onSelectSeat: (seatId: string) => void;
}> = ({
  seats,
  occupiedSeats,
  myUserId,
  mySeatId,
  movieTitle,
  youtubeId,
  ytBlocked,
  lighting,
  lightBrightness,
  isPlaying,
  showYoutubeOnScreen,
  youtubeMountNode,
  reactions,
  resolvedTier,
  isSoftwareGl,
  onSelectSeat,
}) => {
  const assets = useCinemaAssets(movieTitle, isSoftwareGl);
  const cameraMode = useCinemaStore((s) => s.cameraMode);
  const transitionTarget = useCinemaStore((s) => s.transitionTarget);
  const activeSeatId = useCinemaStore((s) => s.activeSeatId);
  const standUpTick = useCinemaStore((s) => s.standUpTick);
  const resetViewTick = useCinemaStore((s) => s.resetViewTick);
  const debugBoundsVisible = useCinemaStore((s) => s.debugBoundsVisible);
  const setSceneReady = useCinemaStore((s) => s.setSceneReady);
  const setLoadProgress = useCinemaStore((s) => s.setLoadProgress);

  useEffect(() => {
    setLoadProgress(100);
    setSceneReady(true);
  }, [setLoadProgress, setSceneReady]);

  return (
    <>
      <color attach="background" args={['#06060b']} />
      <fogExp2 attach="fog" args={['#06060b', 0.018]} />

      <LightingRig
        lighting={lighting}
        lightBrightness={lightBrightness}
        assets={assets}
        isSoftwareGl={isSoftwareGl}
      />

      <HallArchitecture
        seats={seats}
        assets={assets}
        isSoftwareGl={isSoftwareGl}
      />

      <Screen
        assets={assets}
        isPlaying={isPlaying}
        isSoftwareGl={isSoftwareGl}
        qualityTier={resolvedTier}
        showYoutubeOnScreen={showYoutubeOnScreen}
        youtubeId={youtubeId}
        ytBlocked={ytBlocked}
        youtubeMountNode={youtubeMountNode}
      />

      <ProjectorBeam
        isPlaying={isPlaying}
        lightBlend={lightBrightness}
        isSoftwareGl={isSoftwareGl}
      />

      <Seats
        seats={seats}
        occupiedSeats={occupiedSeats}
        myUserId={myUserId}
        mySeatId={mySeatId}
        assets={assets}
        isSoftwareGl={isSoftwareGl}
        onSelectSeat={onSelectSeat}
      />

      <Avatars
        seats={seats}
        occupiedSeats={occupiedSeats}
        myUserId={myUserId}
        cameraMode={cameraMode}
        reactions={reactions}
      />

      <CameraController
        seats={seats}
        mySeatId={mySeatId}
        cameraMode={cameraMode}
        isSoftwareGl={isSoftwareGl}
        onCameraWhoosh={() => cinemaAudioEngine.playCameraWhoosh()}
      />

      <PostFX
        qualityTier={resolvedTier}
        isSoftwareGl={isSoftwareGl}
        cameraMode={cameraMode}
      />

      <SoftwareGlPacer
        isSoftwareGl={isSoftwareGl}
        isPlaying={isPlaying}
        hasReactions={reactions.length > 0}
        isAnimating={cameraMode === 'intro' || cameraMode === 'transitioning'}
        activitySignature={`${lighting}:${lightBrightness.toFixed(2)}:${cameraMode}:${transitionTarget}:${activeSeatId ?? mySeatId ?? ''}:${standUpTick}:${resetViewTick}:${debugBoundsVisible}:${Object.keys(occupiedSeats).length}`}
      />
    </>
  );
};

export const CinemaScene: React.FC<CinemaSceneProps> = ({
  seats,
  occupiedSeats,
  myUserId,
  mySeatId,
  movieTitle,
  youtubeId,
  ytBlocked,
  lighting,
  lightBrightness,
  isPlaying,
  showYoutubeOnScreen,
  youtubeMountNode,
  reactions,
  onSelectSeat,
  onFallbackTo2D,
}) => {
  const qualityTier = useCinemaStore((s) => s.qualityTier);
  const resolvedTier = useCinemaStore((s) => s.resolvedTier);
  const isSoftwareGl = useCinemaStore((s) => s.isSoftwareGl);
  const webgl2Supported = useCinemaStore((s) => s.webgl2Supported);
  const hoveredSeat = useCinemaStore((s) => s.hoveredSeat);
  const cameraMode = useCinemaStore((s) => s.cameraMode);
  const debugBoundsVisible = useCinemaStore((s) => s.debugBoundsVisible);
  const sceneReady = useCinemaStore((s) => s.sceneReady);
  const loadProgress = useCinemaStore((s) => s.loadProgress);
  const setCapabilities = useCinemaStore((s) => s.setCapabilities);
  const setResolvedTier = useCinemaStore((s) => s.setResolvedTier);

  const [tabHidden, setTabHidden] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const onFallbackRef = useRef(onFallbackTo2D);
  onFallbackRef.current = onFallbackTo2D;

  // Probe WebGL2 & software renderer once on mount
  useEffect(() => {
    const caps = detectWebGLCapabilities();
    setCapabilities(caps.isSoftwareGl, caps.webgl2Supported);
    if (!caps.webgl2Supported) {
      onFallbackRef.current();
    }
  }, [setCapabilities]);

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const dpr = useMemo(() => {
    if (isSoftwareGl) return 0.75;
    if (resolvedTier === 'low') return 1;
    if (resolvedTier === 'medium') return Math.min(window.devicePixelRatio || 1, 1.35);
    return Math.min(window.devicePixelRatio || 1, 2);
  }, [isSoftwareGl, resolvedTier]);

  if (!webgl2Supported || contextLost) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#07070C] text-white p-6 text-center gap-3">
        <p className="font-display text-lg font-bold">2D Theater Seat Map Active</p>
        <p className="text-xs text-[#9AA1B2] max-w-md">
          WebGL2 hardware acceleration is unavailable or paused. Use the 2D Seats mode to select your spot and watch in sync.
        </p>
        <button
          type="button"
          onClick={onFallbackTo2D}
          className="px-4 py-2 rounded-xl bg-[#E50914] text-xs font-semibold"
        >
          Switch to 2D Seats
        </button>
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-full bg-[#06060b] touch-none overscroll-contain"
      data-testid="cinema-canvas"
      data-camera-state={cameraMode}
      data-debug-bounds={debugBoundsVisible ? 'on' : 'off'}
      data-lighting={lighting}
      onPointerDown={() => cinemaAudioEngine.unlockAndStartAmbient(isPlaying)}
    >
      {/* AllFlix Branded Progress Loader */}
      {!sceneReady && (
        <div className="absolute inset-0 z-30 bg-[#06060b] flex flex-col items-center justify-center gap-4 p-6">
          <p className="font-display text-2xl font-black tracking-tight text-white">
            ALL<span className="text-[#E50914]">FLIX</span> CINEMA
          </p>
          <div className="w-56 h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#E50914] transition-all duration-300"
              style={{ width: `${Math.max(18, loadProgress)}%` }}
            />
          </div>
          <p className="text-xs text-[#9AA1B2]">Preparing auditorium lighting &amp; PBR materials...</p>
        </div>
      )}

      <Canvas
        shadows={!isSoftwareGl && resolvedTier !== 'low'}
        dpr={dpr}
        frameloop={tabHidden ? 'never' : isSoftwareGl ? 'demand' : 'always'}
        camera={{
          fov: OVERVIEW_FOV,
          near: 0.1,
          far: 90,
          position: [INTRO_START_POSITION.x, INTRO_START_POSITION.y, INTRO_START_POSITION.z],
        }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          gl.domElement.addEventListener('webglcontextrestored', () => setContextLost(false));
        }}
      >
        <Suspense fallback={null}>
          {qualityTier === 'auto' && !isSoftwareGl && (
            <PerformanceMonitor
              onDecline={() => {
                setResolvedTier('medium');
              }}
              onIncline={() => {
                setResolvedTier('high');
              }}
            />
          )}
          <CinemaStageContent
            seats={seats}
            occupiedSeats={occupiedSeats}
            myUserId={myUserId}
            mySeatId={mySeatId}
            movieTitle={movieTitle}
            youtubeId={youtubeId}
            ytBlocked={ytBlocked}
            lighting={lighting}
            lightBrightness={lightBrightness}
            isPlaying={isPlaying}
            showYoutubeOnScreen={showYoutubeOnScreen}
            youtubeMountNode={youtubeMountNode}
            reactions={reactions}
            resolvedTier={resolvedTier}
            isSoftwareGl={isSoftwareGl}
            onSelectSeat={onSelectSeat}
          />
        </Suspense>
      </Canvas>

      {/* Hover Tooltip */}
      {hoveredSeat && (
        <div
          className="fixed z-40 pointer-events-none px-3 py-1.5 rounded-lg bg-[#0B0B0F] border border-white/15 text-xs font-medium text-white shadow-xl"
          style={{ left: hoveredSeat.x + 14, top: hoveredSeat.y - 34 }}
        >
          {hoveredSeat.label}
        </div>
      )}
    </div>
  );
};

export type QualityTier = CinemaQualityOption;
