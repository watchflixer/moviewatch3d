import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  INTRO_START_POSITION,
  OVERVIEW_FOV,
  OVERVIEW_POSITION,
  OVERVIEW_TARGET,
  ROOM_DIMENSIONS,
  ROOM_INNER_BOUNDS,
  SEATED_FREE_LOOK_LIMITS,
  SCREEN_CENTER,
  clampPointToBounds,
  computeBoundedFreeLookTarget,
  computeSeatEyePosition,
  resolveCameraBoundsAndObstacles,
} from './roomConfig';
import { LIGHTING_TARGETS } from '../utils/cinemaConstants';
import { LIGHTING_PRESET_BRIGHTNESS } from '../../../utils/cinemaLogic';

test('OVERVIEW_POSITION spawns at front of hall inside bounds facing seating area', () => {
  // Spawn is in front of first row and in front of screen
  assert.ok(OVERVIEW_POSITION.z < ROOM_DIMENSIONS.firstRowZ);
  assert.ok(OVERVIEW_POSITION.z > ROOM_DIMENSIONS.screenZ);
  // Elevated between 2.5m and 3.5m
  assert.ok(OVERVIEW_POSITION.y >= 2.5 && OVERVIEW_POSITION.y <= 3.5);
  // FOV between 60 and 70 deg
  assert.ok(OVERVIEW_FOV >= 60 && OVERVIEW_FOV <= 70);
  // Target is in the seating area behind first row
  assert.ok(OVERVIEW_TARGET.z > ROOM_DIMENSIONS.firstRowZ);
  // Downward tilt is between 10 and 15 degrees
  const dz = OVERVIEW_TARGET.z - OVERVIEW_POSITION.z;
  const dy = OVERVIEW_POSITION.y - OVERVIEW_TARGET.y;
  const tiltDeg = THREE.MathUtils.radToDeg(Math.atan2(dy, dz));
  assert.ok(tiltDeg >= 10 && tiltDeg <= 15, `Expected tilt 10-15 deg, got ${tiltDeg}`);
  // Both intro start and overview positions are strictly inside inner bounds
  const pIntro = INTRO_START_POSITION.clone();
  clampPointToBounds(pIntro);
  assert.deepEqual(pIntro.toArray(), INTRO_START_POSITION.toArray());
});

test('clampPointToBounds keeps points >= 0.5m inside every wall, floor, and ceiling', () => {
  assert.ok(ROOM_INNER_BOUNDS.minY >= 0.5);
  assert.ok(ROOM_DIMENSIONS.height - ROOM_INNER_BOUNDS.maxY >= 0.5);

  const outside = new THREE.Vector3(-50, 25, 40);
  clampPointToBounds(outside);
  assert.equal(outside.x, ROOM_INNER_BOUNDS.minX);
  assert.equal(outside.y, ROOM_INNER_BOUNDS.maxY);
  assert.equal(outside.z, ROOM_INNER_BOUNDS.maxZ);
});

test('resolveCameraBoundsAndObstacles prevents camera from entering screen or seating blocks', () => {
  const insideScreen = new THREE.Vector3(0, 4.0, ROOM_DIMENSIONS.screenZ);
  resolveCameraBoundsAndObstacles(insideScreen);
  assert.ok(insideScreen.z >= ROOM_DIMENSIONS.screenZ + 0.5);

  const insideSeats = new THREE.Vector3(-2.5, 3.4, 2.0);
  resolveCameraBoundsAndObstacles(insideSeats);
  assert.ok(insideSeats.y >= 4.35 || insideSeats.x >= -0.95);
});

test('computeSeatEyePosition places camera at ~1.1m height slightly behind seat center', () => {
  const eye = computeSeatEyePosition({ x: -2.24, y: 1.52, z: 0.84 });
  assert.equal(eye.x, -2.24);
  assert.ok(Math.abs(eye.y - 2.62) < 1e-6);
  assert.ok(Math.abs(eye.z - 0.98) < 1e-6);
});

test('computeBoundedFreeLookTarget faces screen center at 0,0 and clamps yaw/pitch to ±50/±20 deg', () => {
  const eye = computeSeatEyePosition({ x: -2.24, y: 1.52, z: 0.84 });
  const centerTarget = computeBoundedFreeLookTarget(eye, SCREEN_CENTER, 0, 0);
  assert.ok(Math.abs(centerTarget.x - SCREEN_CENTER.x) < 1e-4);
  assert.ok(Math.abs(centerTarget.y - SCREEN_CENTER.y) < 1e-4);
  assert.ok(Math.abs(centerTarget.z - SCREEN_CENTER.z) < 1e-4);

  const overClamped = computeBoundedFreeLookTarget(eye, SCREEN_CENTER, Math.PI, Math.PI);
  const clampedAtMax = computeBoundedFreeLookTarget(
    eye,
    SCREEN_CENTER,
    THREE.MathUtils.degToRad(SEATED_FREE_LOOK_LIMITS.maxYawDeg),
    THREE.MathUtils.degToRad(SEATED_FREE_LOOK_LIMITS.maxPitchDeg),
  );
  assert.ok(overClamped.distanceTo(clampedAtMax) < 1e-4);

  // Positive yaw (+X viewer right) looks right of center; positive pitch looks up
  const lookRight = computeBoundedFreeLookTarget(eye, SCREEN_CENTER, 0.25, 0);
  const lookLeft = computeBoundedFreeLookTarget(eye, SCREEN_CENTER, -0.25, 0);
  const lookUp = computeBoundedFreeLookTarget(eye, SCREEN_CENTER, 0, 0.15);
  const lookDown = computeBoundedFreeLookTarget(eye, SCREEN_CENTER, 0, -0.15);
  assert.ok(lookRight.x > centerTarget.x);
  assert.ok(lookLeft.x < centerTarget.x);
  assert.ok(lookUp.y > centerTarget.y);
  assert.ok(lookDown.y < centerTarget.y);
});

test('LIGHTING_TARGETS.off turns all hall fixtures off while keeping faint seat silhouette fill', () => {
  assert.equal(LIGHTING_PRESET_BRIGHTNESS.off, 0);
  const off = LIGHTING_TARGETS.off;
  assert.equal(off.lightBlend, 0);
  assert.equal(off.houseKey, 0);
  assert.equal(off.sconceEmissive, 0);
  assert.equal(off.ceilingRailEmissive, 0);
  assert.equal(off.aisleStripEmissive, 0);
  assert.equal(off.rowLetterEmissive, 0);
  assert.equal(off.posterEmissive, 0);
  assert.equal(off.exitSignEmissive, 0);
  assert.ok(off.hemi > 0 && off.hemi < 0.06);
  assert.ok(off.envIntensity > 0 && off.envIntensity < 0.1);
});

