import * as THREE from 'three';
import { LightingPreset } from '../../../types/allflix';
import {
  INTRO_START_POSITION,
  OVERVIEW_POSITION,
  OVERVIEW_TARGET,
  ROOM_DIMENSIONS,
} from '../config/roomConfig';

/**
 * Commercial IMAX / Dolby Cinema hall proportions in meters (~20m W x 25m L x 9.2m H)
 * derived from roomConfig.ts.
 */
export const HALL_DIMENSIONS = {
  width: ROOM_DIMENSIONS.width,
  length: ROOM_DIMENSIONS.length,
  height: ROOM_DIMENSIONS.height,
  halfWidth: ROOM_DIMENSIONS.width / 2,
  frontZ: -(ROOM_DIMENSIONS.length / 2),
  backZ: ROOM_DIMENSIONS.length / 2,
  screenZ: ROOM_DIMENSIONS.screenZ,
  screenY: ROOM_DIMENSIONS.screenY,
  screenWidth: ROOM_DIMENSIONS.screenWidth,
  screenHeight: ROOM_DIMENSIONS.screenHeight,
  screenCurveRadius: ROOM_DIMENSIONS.screenCurveRadius,
  projectorZ: ROOM_DIMENSIONS.projectorZ,
  projectorY: ROOM_DIMENSIONS.projectorY,
} as const;

export const CAMERA_PRESETS = {
  entrancePos: INTRO_START_POSITION,
  entranceLook: OVERVIEW_TARGET,
  overviewPos: OVERVIEW_POSITION,
  overviewLook: OVERVIEW_TARGET,
} as const;

export interface LightingTargetProfile {
  lightBlend: number;
  houseKey: number;
  hemi: number;
  sconceEmissive: number;
  ceilingRailEmissive: number;
  aisleStripEmissive: number;
  rowLetterEmissive: number;
  posterEmissive: number;
  exitSignEmissive: number;
  projectorLensEmissive: number;
  envIntensity: number;
}

export const LIGHTING_TARGETS: Record<LightingPreset, LightingTargetProfile> = {
  on: {
    lightBlend: 1.0,
    houseKey: 1.95,
    hemi: 0.72,
    sconceEmissive: 1.65,
    ceilingRailEmissive: 1.5,
    aisleStripEmissive: 1.3,
    rowLetterEmissive: 0.95,
    posterEmissive: 0.45,
    exitSignEmissive: 1.6,
    projectorLensEmissive: 2.0,
    envIntensity: 0.95,
  },
  dim: {
    lightBlend: 0.45,
    houseKey: 0.68,
    hemi: 0.34,
    sconceEmissive: 0.85,
    ceilingRailEmissive: 0.55,
    aisleStripEmissive: 1.5,
    rowLetterEmissive: 0.85,
    posterEmissive: 0.28,
    exitSignEmissive: 1.4,
    projectorLensEmissive: 1.4,
    envIntensity: 0.55,
  },
  cinema: {
    lightBlend: 0.16,
    houseKey: 0.14,
    hemi: 0.14,
    sconceEmissive: 0.32,
    ceilingRailEmissive: 0.12,
    aisleStripEmissive: 1.65,
    rowLetterEmissive: 0.55,
    posterEmissive: 0.12,
    exitSignEmissive: 0.95,
    projectorLensEmissive: 1.1,
    envIntensity: 0.3,
  },
  off: {
    lightBlend: 0,
    houseKey: 0,
    hemi: 0.032,
    sconceEmissive: 0,
    ceilingRailEmissive: 0,
    aisleStripEmissive: 0,
    rowLetterEmissive: 0,
    posterEmissive: 0,
    exitSignEmissive: 0,
    projectorLensEmissive: 0.08,
    envIntensity: 0.065,
  },
};

export function interpolateLightingFromBrightness(brightness: number): LightingTargetProfile {
  const b = Math.max(0, Math.min(1, brightness));
  if (b <= 0.02) {
    return LIGHTING_TARGETS.off;
  }
  const on = LIGHTING_TARGETS.on;
  const off = LIGHTING_TARGETS.off;
  return {
    lightBlend: b,
    houseKey: off.houseKey + b * (on.houseKey - off.houseKey),
    hemi: off.hemi + b * (on.hemi - off.hemi),
    sconceEmissive: off.sconceEmissive + b * (on.sconceEmissive - off.sconceEmissive),
    ceilingRailEmissive: off.ceilingRailEmissive + b * (on.ceilingRailEmissive - off.ceilingRailEmissive),
    aisleStripEmissive: b > 0.65 ? 1.3 : b > 0.08 ? 1.65 : 0.45,
    rowLetterEmissive: b > 0.65 ? 0.95 : b > 0.08 ? 0.65 : 0.2,
    posterEmissive: b * on.posterEmissive,
    exitSignEmissive: b > 0.65 ? 1.6 : b > 0.08 ? 1.1 : 0.35,
    projectorLensEmissive: off.projectorLensEmissive + b * (on.projectorLensEmissive - off.projectorLensEmissive),
    envIntensity: off.envIntensity + b * (on.envIntensity - off.envIntensity),
  };
}

export function detectWebGLCapabilities(): {
  webgl2Supported: boolean;
  isSoftwareGl: boolean;
  rendererName: string;
} {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) {
      return { webgl2Supported: false, isSoftwareGl: true, rendererName: 'none' };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || 'unknown');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { webgl2Supported: true, isSoftwareGl, rendererName: gpu };
  } catch {
    return { webgl2Supported: false, isSoftwareGl: true, rendererName: 'error' };
  }
}
