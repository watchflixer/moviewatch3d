import * as THREE from 'three';
import { SeatPosition3D } from '../../../types/allflix';

export interface BoundsBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface NamedObstacleBox extends BoundsBox {
  id: string;
}

/**
 * Single source of truth for commercial cinema hall dimensions (meters).
 * All bounds, camera presets, and collision proxies derive from these constants.
 */
export const ROOM_DIMENSIONS = {
  width: 20,
  length: 25,
  height: 9.2,
  wallThickness: 0.4,
  wallPadding: 0.55, // >= 0.5m clearance from walls, floor, ceiling
  ceilingClearPadding: 0.9, // stays below ceiling slab (9.15m) and truss/HVAC soffits (~8.33m)
  floorY: 0,
  screenZ: -10.35,
  screenY: 4.55,
  screenWidth: 14.2,
  screenHeight: 6.3,
  screenCurveRadius: 34,
  projectorZ: 12.1,
  projectorY: 7.45,
  firstRowZ: -3.6,
} as const;

const HALF_W = ROOM_DIMENSIONS.width / 2 - ROOM_DIMENSIONS.wallThickness / 2;
const HALF_L = ROOM_DIMENSIONS.length / 2 - ROOM_DIMENSIONS.wallThickness / 2;

/**
 * Inner safe bounds box derived directly from ROOM_DIMENSIONS with >= 0.55m wall/floor/ceiling padding.
 */
export const ROOM_INNER_BOUNDS: BoundsBox = {
  minX: -HALF_W + ROOM_DIMENSIONS.wallPadding,
  maxX: HALF_W - ROOM_DIMENSIONS.wallPadding,
  minY: ROOM_DIMENSIONS.floorY + ROOM_DIMENSIONS.wallPadding,
  maxY: ROOM_DIMENSIONS.height - ROOM_DIMENSIONS.ceilingClearPadding,
  minZ: -HALF_L + ROOM_DIMENSIONS.wallPadding,
  maxZ: HALF_L - ROOM_DIMENSIONS.wallPadding,
};

/**
 * Front-of-hall overview camera spawn & target:
 * Positioned at the front of the hall (~4.85m in front of Row A, 3.15m high, in front of the screen)
 * looking back toward the center of the seating area with ~11.3 deg downward tilt.
 */
export const OVERVIEW_POSITION = new THREE.Vector3(0, 3.15, -8.45);
export const OVERVIEW_TARGET = new THREE.Vector3(0, 1.15, 1.6);
export const OVERVIEW_FOV = 68;

/**
 * Short 1.5s ease-out intro start point slightly farther back toward the screen & higher,
 * strictly inside ROOM_INNER_BOUNDS and clear of the screen collision proxy.
 */
export const INTRO_START_POSITION = new THREE.Vector3(0, 4.05, -9.2);
export const INTRO_DURATION_SEC = 1.5;

export const SEAT_TRANSITION_DURATION_SEC = 1.8;
export const RESET_TRANSITION_DURATION_SEC = 1.15;
export const SEATED_FOV = 55;
export const SEATED_EYE_HEIGHT = 1.1;
export const SEATED_EYE_Z_OFFSET = 0.14;

export const SCREEN_CENTER = new THREE.Vector3(0, ROOM_DIMENSIONS.screenY, ROOM_DIMENSIONS.screenZ);

export const SEATED_FREE_LOOK_LIMITS = {
  maxYawDeg: 50,
  maxPitchDeg: 20,
} as const;

export const ORBIT_LIMITS = {
  minDistance: 3.5,
  maxDistance: 15.0,
  minPolarAngle: 0.42,
  maxPolarAngle: Math.PI * 0.485,
  dampingFactor: 0.06,
} as const;

/**
 * Solid architectural obstacle boxes (screen wall, recessed stage, seating blocks)
 * derived from ROOM_DIMENSIONS so OrbitControls never clips through seats, steps, or the screen.
 */
export const OBSTACLE_BOXES: NamedObstacleBox[] = [
  {
    id: 'screen-wall',
    minX: -(ROOM_DIMENSIONS.screenWidth / 2 + 0.6),
    maxX: ROOM_DIMENSIONS.screenWidth / 2 + 0.6,
    minY: 0,
    maxY: ROOM_DIMENSIONS.screenY + ROOM_DIMENSIONS.screenHeight / 2 + 0.35,
    minZ: ROOM_DIMENSIONS.screenZ - 1.8,
    maxZ: ROOM_DIMENSIONS.screenZ + 0.55,
  },
  {
    id: 'stage-platform',
    minX: -(ROOM_DIMENSIONS.screenWidth / 2 + 1.1),
    maxX: ROOM_DIMENSIONS.screenWidth / 2 + 1.1,
    minY: 0,
    maxY: 1.15,
    minZ: ROOM_DIMENSIONS.screenZ - 1.4,
    maxZ: ROOM_DIMENSIONS.screenZ + 1.35,
  },
  {
    id: 'seats-left',
    minX: -6.55,
    maxX: -0.95,
    minY: 0,
    maxY: 4.35,
    minZ: ROOM_DIMENSIONS.firstRowZ - 0.75,
    maxZ: 10.55,
  },
  {
    id: 'seats-right',
    minX: 0.95,
    maxX: 6.55,
    minY: 0,
    maxY: 4.35,
    minZ: ROOM_DIMENSIONS.firstRowZ - 0.75,
    maxZ: 10.55,
  },
];

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/**
 * Clamps any 3D point inside the given inner bounds box.
 */
export function clampPointToBounds<T extends Vec3Like>(point: T, bounds: BoundsBox = ROOM_INNER_BOUNDS): T {
  point.x = THREE.MathUtils.clamp(point.x, bounds.minX, bounds.maxX);
  point.y = THREE.MathUtils.clamp(point.y, bounds.minY, bounds.maxY);
  point.z = THREE.MathUtils.clamp(point.z, bounds.minZ, bounds.maxZ);
  return point;
}

/**
 * If `point` lies inside an obstacle box (expanded by `margin`), pushes it out along the
 * shallowest penetration axis so the camera slides smoothly along the obstacle surface.
 */
export function pushPointOutOfBox<T extends Vec3Like>(point: T, box: BoundsBox, margin = 0.25): T {
  const minX = box.minX - margin;
  const maxX = box.maxX + margin;
  const minY = box.minY - margin;
  const maxY = box.maxY + margin;
  const minZ = box.minZ - margin;
  const maxZ = box.maxZ + margin;

  if (
    point.x <= minX ||
    point.x >= maxX ||
    point.y <= minY ||
    point.y >= maxY ||
    point.z <= minZ ||
    point.z >= maxZ
  ) {
    return point;
  }

  const dxMin = point.x - minX;
  const dxMax = maxX - point.x;
  const dyMin = point.y - minY;
  const dyMax = maxY - point.y;
  const dzMin = point.z - minZ;
  const dzMax = maxZ - point.z;

  // Bias upward (+Y) slightly when over seating tiers so orbiting above seats lifts smoothly
  const candidates = [
    { axis: 'x' as const, dist: dxMin, val: minX },
    { axis: 'x' as const, dist: dxMax, val: maxX },
    { axis: 'y' as const, dist: dyMin + 0.5, val: minY },
    { axis: 'y' as const, dist: dyMax, val: maxY },
    { axis: 'z' as const, dist: dzMin, val: minZ },
    { axis: 'z' as const, dist: dzMax, val: maxZ },
  ];

  let best = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    if (candidates[i].dist < best.dist) {
      best = candidates[i];
    }
  }
  point[best.axis] = best.val;
  return point;
}

/**
 * Enforces both room inner bounds and obstacle exclusions (screen, stage, seating blocks).
 */
export function resolveCameraBoundsAndObstacles<T extends Vec3Like>(
  point: T,
  bounds: BoundsBox = ROOM_INNER_BOUNDS,
  obstacles: BoundsBox[] = OBSTACLE_BOXES,
  margin = 0.25,
): T {
  clampPointToBounds(point, bounds);
  for (let i = 0; i < obstacles.length; i++) {
    pushPointOutOfBox(point, obstacles[i], margin);
  }
  clampPointToBounds(point, bounds);
  return point;
}

/**
 * Exact first-person seated eye position (~1.1m above seat base, slightly behind seat center).
 */
export function computeSeatEyePosition(seat: Pick<SeatPosition3D, 'x' | 'y' | 'z'>): THREE.Vector3 {
  return new THREE.Vector3(seat.x, seat.y + SEATED_EYE_HEIGHT, seat.z + SEATED_EYE_Z_OFFSET);
}

/**
 * Computes a bounded look target relative to the screen center direction from a seat's eye position.
 * Yaw is clamped to ±50 deg, pitch to ±20 deg.
 */
export function computeBoundedFreeLookTarget(
  eyePos: Vec3Like,
  screenCenter: Vec3Like,
  yawRad: number,
  pitchRad: number,
  out: THREE.Vector3 = new THREE.Vector3(),
): THREE.Vector3 {
  const maxYaw = THREE.MathUtils.degToRad(SEATED_FREE_LOOK_LIMITS.maxYawDeg);
  const maxPitch = THREE.MathUtils.degToRad(SEATED_FREE_LOOK_LIMITS.maxPitchDeg);
  const clampedYaw = THREE.MathUtils.clamp(yawRad, -maxYaw, maxYaw);
  const clampedPitch = THREE.MathUtils.clamp(pitchRad, -maxPitch, maxPitch);

  const dx = screenCenter.x - eyePos.x;
  const dy = screenCenter.y - eyePos.y;
  const dz = screenCenter.z - eyePos.z;
  const dist = Math.hypot(dx, dy, dz) || 1;

  const baseYaw = Math.atan2(dx, dz); // relative to +Z, facing screen (~PI)
  const basePitch = Math.asin(THREE.MathUtils.clamp(dy / dist, -0.95, 0.95));

  const finalYaw = baseYaw - clampedYaw;
  const finalPitch = THREE.MathUtils.clamp(basePitch + clampedPitch, -Math.PI * 0.4, Math.PI * 0.4);
  const cosPitch = Math.cos(finalPitch);

  out.set(
    eyePos.x + Math.sin(finalYaw) * cosPitch * dist,
    eyePos.y + Math.sin(finalPitch) * dist,
    eyePos.z + Math.cos(finalYaw) * cosPitch * dist,
  );
  return out;
}
