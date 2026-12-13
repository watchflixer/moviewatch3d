import { create } from 'zustand';
import { detectWebGLCapabilities } from '../utils/cinemaConstants';

export type CinemaQualityOption = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type ResolvedCinemaQuality = 'low' | 'medium' | 'high' | 'ultra';
export type CinemaCameraMode = 'intro' | 'overview' | 'transitioning' | 'seated';
export type CameraTransitionTarget = 'overview' | 'seated';

const INITIAL_WEBGL_CAPS =
  typeof document !== 'undefined'
    ? detectWebGLCapabilities()
    : { webgl2Supported: true, isSoftwareGl: false, rendererName: 'ssr' };

export interface HoveredSeatMeta {
  seatId: string;
  label: string;
  status: 'available' | 'occupied' | 'mine' | 'pending';
  x: number;
  y: number;
}

interface CinemaStoreState {
  qualityTier: CinemaQualityOption;
  resolvedTier: ResolvedCinemaQuality;
  isSoftwareGl: boolean;
  webgl2Supported: boolean;
  cameraMode: CinemaCameraMode;
  transitionTarget: CameraTransitionTarget;
  activeSeatId: string | null;
  pendingSeatId: string | null;
  hoveredSeat: HoveredSeatMeta | null;
  audioMuted: boolean;
  masterVolume: number;
  ambientSoundEnabled: boolean;
  loadProgress: number;
  sceneReady: boolean;
  standUpTick: number;
  resetViewTick: number;
  debugBoundsVisible: boolean;

  setQualityTier: (tier: CinemaQualityOption) => void;
  setResolvedTier: (tier: ResolvedCinemaQuality) => void;
  setCapabilities: (isSoftwareGl: boolean, webgl2Supported: boolean) => void;
  setCameraMode: (mode: CinemaCameraMode) => void;
  startSeatTransition: (seatId: string) => void;
  completeTransition: () => void;
  setPendingSeatId: (seatId: string | null) => void;
  setHoveredSeat: (seat: HoveredSeatMeta | null) => void;
  setAudioMuted: (muted: boolean) => void;
  setMasterVolume: (vol: number) => void;
  setAmbientSoundEnabled: (enabled: boolean) => void;
  setLoadProgress: (progress: number) => void;
  setSceneReady: (ready: boolean) => void;
  triggerStandUp: () => void;
  triggerResetView: () => void;
  toggleDebugBounds: () => void;
}

export const useCinemaStore = create<CinemaStoreState>((set) => ({
  qualityTier: 'auto',
  resolvedTier: INITIAL_WEBGL_CAPS.isSoftwareGl ? 'low' : 'high',
  isSoftwareGl: INITIAL_WEBGL_CAPS.isSoftwareGl,
  webgl2Supported: INITIAL_WEBGL_CAPS.webgl2Supported,
  cameraMode: 'intro',
  transitionTarget: 'overview',
  activeSeatId: null,
  pendingSeatId: null,
  hoveredSeat: null,
  audioMuted: false,
  masterVolume: 0.72,
  ambientSoundEnabled: true,
  loadProgress: 0,
  sceneReady: false,
  standUpTick: 0,
  resetViewTick: 0,
  debugBoundsVisible: false,

  setQualityTier: (qualityTier) =>
    set((state) => ({
      qualityTier,
      resolvedTier:
        qualityTier === 'auto'
          ? state.isSoftwareGl
            ? 'low'
            : 'high'
          : qualityTier,
    })),
  setResolvedTier: (resolvedTier) => set({ resolvedTier }),
  setCapabilities: (isSoftwareGl, webgl2Supported) =>
    set((state) => ({
      isSoftwareGl,
      webgl2Supported,
      resolvedTier:
        state.qualityTier === 'auto'
          ? isSoftwareGl
            ? 'low'
            : 'high'
          : state.qualityTier,
    })),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  startSeatTransition: (seatId) =>
    set({
      cameraMode: 'transitioning',
      transitionTarget: 'seated',
      activeSeatId: seatId,
    }),
  completeTransition: () =>
    set((state) => ({
      cameraMode: state.transitionTarget === 'seated' ? 'seated' : 'overview',
    })),
  setPendingSeatId: (pendingSeatId) => set({ pendingSeatId }),
  setHoveredSeat: (hoveredSeat) => set({ hoveredSeat }),
  setAudioMuted: (audioMuted) => set({ audioMuted }),
  setMasterVolume: (masterVolume) => set({ masterVolume: Math.max(0, Math.min(1, masterVolume)) }),
  setAmbientSoundEnabled: (ambientSoundEnabled) => set({ ambientSoundEnabled }),
  setLoadProgress: (loadProgress) => set({ loadProgress }),
  setSceneReady: (sceneReady) => set({ sceneReady }),
  triggerStandUp: () =>
    set((state) => ({
      cameraMode: 'transitioning',
      transitionTarget: 'overview',
      activeSeatId: null,
      standUpTick: state.standUpTick + 1,
    })),
  triggerResetView: () =>
    set((state) => ({
      cameraMode: 'transitioning',
      transitionTarget: 'overview',
      resetViewTick: state.resetViewTick + 1,
    })),
  toggleDebugBounds: () =>
    set((state) => ({ debugBoundsVisible: !state.debugBoundsVisible })),
}));
