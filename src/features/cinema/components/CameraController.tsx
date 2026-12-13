import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { SeatPosition3D } from '../../../types/allflix';
import {
  INTRO_DURATION_SEC,
  INTRO_START_POSITION,
  OBSTACLE_BOXES,
  ORBIT_LIMITS,
  OVERVIEW_FOV,
  OVERVIEW_POSITION,
  OVERVIEW_TARGET,
  RESET_TRANSITION_DURATION_SEC,
  ROOM_DIMENSIONS,
  ROOM_INNER_BOUNDS,
  SCREEN_CENTER,
  SEATED_EYE_HEIGHT,
  SEATED_EYE_Z_OFFSET,
  SEATED_FOV,
  SEATED_FREE_LOOK_LIMITS,
  SEAT_TRANSITION_DURATION_SEC,
  clampPointToBounds,
  computeBoundedFreeLookTarget,
  computeSeatEyePosition,
  resolveCameraBoundsAndObstacles,
} from '../config/roomConfig';
import { CinemaCameraMode, useCinemaStore } from '../store/useCinemaStore';

interface CameraControllerProps {
  seats: SeatPosition3D[];
  mySeatId: string | null;
  cameraMode: CinemaCameraMode;
  isSoftwareGl: boolean;
  onCameraWhoosh?: () => void;
}

// Pre-allocated scratch math helpers (zero GC inside useFrame)
const _splinePoint = new THREE.Vector3();
const _lookVec = new THREE.Vector3();
const _safePos = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _seatEye = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _lookMat = new THREE.Matrix4();
const _raycaster = new THREE.Raycaster();

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export const CameraController: React.FC<CameraControllerProps> = ({
  seats,
  mySeatId,
  cameraMode,
  isSoftwareGl,
  onCameraWhoosh,
}) => {
  const { camera, gl, invalidate } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const proxyMeshesRef = useRef<THREE.Mesh[]>([]);

  const transitionTarget = useCinemaStore((s) => s.transitionTarget);
  const activeSeatId = useCinemaStore((s) => s.activeSeatId);
  const standUpTick = useCinemaStore((s) => s.standUpTick);
  const resetViewTick = useCinemaStore((s) => s.resetViewTick);
  const debugBoundsVisible = useCinemaStore((s) => s.debugBoundsVisible);
  const setCameraMode = useCinemaStore((s) => s.setCameraMode);
  const completeTransition = useCinemaStore((s) => s.completeTransition);
  const toggleDebugBounds = useCinemaStore((s) => s.toggleDebugBounds);

  // Active spline animation descriptor
  const animRef = useRef<{
    active: boolean;
    kind: 'intro' | 'to-seat' | 'to-overview';
    startTimeMs: number;
    duration: number;
    curve: THREE.CatmullRomCurve3 | null;
    startQuat: THREE.Quaternion;
    endQuat: THREE.Quaternion;
    startFov: number;
    endFov: number;
    fovDip: number;
    endPos: THREE.Vector3;
    endTarget: THREE.Vector3;
  }>({
    active: false,
    kind: 'intro',
    startTimeMs: 0,
    duration: INTRO_DURATION_SEC,
    curve: null,
    startQuat: new THREE.Quaternion(),
    endQuat: new THREE.Quaternion(),
    startFov: OVERVIEW_FOV,
    endFov: OVERVIEW_FOV,
    fovDip: 0,
    endPos: OVERVIEW_POSITION.clone(),
    endTarget: OVERVIEW_TARGET.clone(),
  });

  // First-person free-look state (±50 deg yaw, ±20 deg pitch)
  const lookAnglesRef = useRef({
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  // Build invisible collision proxies (6 room boundary walls + screen wall) for fast raycast checks
  const collisionProxies = useMemo(() => {
    const { width, length, height, wallThickness, screenWidth, screenHeight, screenY, screenZ } = ROOM_DIMENSIONS;
    const halfW = width / 2;
    const halfL = length / 2;
    const specs = [
      { id: 'proxy-wall-left', pos: [-halfW, height / 2, 0] as [number, number, number], size: [wallThickness, height, length] as [number, number, number] },
      { id: 'proxy-wall-right', pos: [halfW, height / 2, 0] as [number, number, number], size: [wallThickness, height, length] as [number, number, number] },
      { id: 'proxy-wall-front', pos: [0, height / 2, -halfL] as [number, number, number], size: [width, height, wallThickness] as [number, number, number] },
      { id: 'proxy-wall-back', pos: [0, height / 2, halfL] as [number, number, number], size: [width, height, wallThickness] as [number, number, number] },
      { id: 'proxy-floor', pos: [0, -0.1, 0] as [number, number, number], size: [width, 0.2, length] as [number, number, number] },
      { id: 'proxy-ceiling', pos: [0, height - 0.15, 0] as [number, number, number], size: [width, 0.4, length] as [number, number, number] },
      { id: 'proxy-screen', pos: [0, screenY, screenZ - 0.3] as [number, number, number], size: [screenWidth + 1.0, screenHeight + 0.8, 0.7] as [number, number, number] },
    ];
    return specs;
  }, []);

  // "B" key toggles bounds & collision proxy wireframe visualization
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'b' || e.key === 'B') {
        toggleDebugBounds();
        invalidate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleDebugBounds, invalidate]);

  // Initial 1.5s cinematic ease-out intro at front of hall facing the seats
  useEffect(() => {
    const reduced = prefersReducedMotion();
    camera.position.copy(INTRO_START_POSITION);
    camera.lookAt(OVERVIEW_TARGET);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.near = 0.1;
      camera.fov = OVERVIEW_FOV;
      camera.updateProjectionMatrix();
    }
    if (controlsRef.current) {
      controlsRef.current.target.copy(OVERVIEW_TARGET);
      controlsRef.current.update();
    }

    _lookMat.lookAt(INTRO_START_POSITION, OVERVIEW_TARGET, _up);
    const startQuat = new THREE.Quaternion().setFromRotationMatrix(_lookMat);
    _lookMat.lookAt(OVERVIEW_POSITION, OVERVIEW_TARGET, _up);
    const endQuat = new THREE.Quaternion().setFromRotationMatrix(_lookMat);

    animRef.current = {
      active: true,
      kind: 'intro',
      startTimeMs: performance.now(),
      duration: reduced ? 0.25 : INTRO_DURATION_SEC,
      curve: new THREE.CatmullRomCurve3([
        INTRO_START_POSITION.clone(),
        INTRO_START_POSITION.clone().lerp(OVERVIEW_POSITION, 0.5),
        OVERVIEW_POSITION.clone(),
      ]),
      startQuat,
      endQuat,
      startFov: OVERVIEW_FOV,
      endFov: OVERVIEW_FOV,
      fovDip: 0,
      endPos: OVERVIEW_POSITION.clone(),
      endTarget: OVERVIEW_TARGET.clone(),
    };
    setCameraMode('intro');
    invalidate();

    return () => {
      animRef.current.active = false;
    };
  }, [camera, invalidate, setCameraMode]);

  // Respond to seat transition, stand-up, or reset-view triggers
  const transitionSignatureRef = useRef('');
  useEffect(() => {
    const sig = `${cameraMode}:${transitionTarget}:${activeSeatId ?? ''}:${standUpTick}:${resetViewTick}`;
    if (cameraMode !== 'transitioning' || sig === transitionSignatureRef.current) return;
    transitionSignatureRef.current = sig;

    const reduced = prefersReducedMotion();
    const startPos = camera.position.clone();
    const startQuat = camera.quaternion.clone();
    const startFov = camera instanceof THREE.PerspectiveCamera ? camera.fov : OVERVIEW_FOV;

    if (transitionTarget === 'seated' && activeSeatId) {
      const seat = seats.find((s) => s.seatId === activeSeatId);
      if (!seat) {
        setCameraMode('overview');
        return;
      }

      const eyeDest = computeSeatEyePosition(seat);
      clampPointToBounds(eyeDest, ROOM_INNER_BOUNDS);

      const midX = THREE.MathUtils.lerp(startPos.x, eyeDest.x, 0.48);
      const midY = Math.min(
        ROOM_INNER_BOUNDS.maxY - 0.35,
        Math.max(startPos.y, eyeDest.y) + 1.05,
      );
      const midZ = THREE.MathUtils.lerp(startPos.z, eyeDest.z, 0.5);
      const midPoint = new THREE.Vector3(midX, midY, midZ);
      clampPointToBounds(midPoint, ROOM_INNER_BOUNDS);

      _lookMat.lookAt(eyeDest, SCREEN_CENTER, _up);
      const endQuat = new THREE.Quaternion().setFromRotationMatrix(_lookMat);

      animRef.current = {
        active: true,
        kind: 'to-seat',
        startTimeMs: performance.now(),
        duration: reduced ? 0.25 : SEAT_TRANSITION_DURATION_SEC,
        curve: new THREE.CatmullRomCurve3([startPos, midPoint, eyeDest]),
        startQuat,
        endQuat,
        startFov,
        endFov: SEATED_FOV,
        fovDip: 4.0,
        endPos: eyeDest,
        endTarget: SCREEN_CENTER.clone(),
      };
      lookAnglesRef.current = {
        yaw: 0,
        pitch: 0,
        targetYaw: 0,
        targetPitch: 0,
        dragging: false,
        lastX: 0,
        lastY: 0,
      };
      onCameraWhoosh?.();
      invalidate();
    } else {
      const midX = THREE.MathUtils.lerp(startPos.x, OVERVIEW_POSITION.x, 0.5);
      const midY = Math.min(
        ROOM_INNER_BOUNDS.maxY - 0.35,
        Math.max(startPos.y + 1.1, OVERVIEW_POSITION.y + 0.65),
      );
      const midZ = THREE.MathUtils.lerp(startPos.z, OVERVIEW_POSITION.z, 0.5);
      const midPoint = new THREE.Vector3(midX, midY, midZ);
      clampPointToBounds(midPoint, ROOM_INNER_BOUNDS);

      _lookMat.lookAt(OVERVIEW_POSITION, OVERVIEW_TARGET, _up);
      const endQuat = new THREE.Quaternion().setFromRotationMatrix(_lookMat);

      animRef.current = {
        active: true,
        kind: 'to-overview',
        startTimeMs: performance.now(),
        duration: reduced ? 0.25 : RESET_TRANSITION_DURATION_SEC,
        curve: new THREE.CatmullRomCurve3([startPos, midPoint, OVERVIEW_POSITION.clone()]),
        startQuat,
        endQuat,
        startFov,
        endFov: OVERVIEW_FOV,
        fovDip: 0,
        endPos: OVERVIEW_POSITION.clone(),
        endTarget: OVERVIEW_TARGET.clone(),
      };
      onCameraWhoosh?.();
      invalidate();
    }
  }, [
    camera,
    cameraMode,
    transitionTarget,
    activeSeatId,
    standUpTick,
    resetViewTick,
    seats,
    invalidate,
    onCameraWhoosh,
    setCameraMode,
  ]);

  // First-person seated drag free-look (±50 deg yaw, ±20 deg pitch) for desktop mouse & mobile touch
  useEffect(() => {
    const dom = gl.domElement;
    const maxYaw = THREE.MathUtils.degToRad(SEATED_FREE_LOOK_LIMITS.maxYawDeg);
    const maxPitch = THREE.MathUtils.degToRad(SEATED_FREE_LOOK_LIMITS.maxPitchDeg);

    const onDown = (e: PointerEvent) => {
      if (cameraMode !== 'seated') return;
      lookAnglesRef.current.dragging = true;
      lookAnglesRef.current.lastX = e.clientX;
      lookAnglesRef.current.lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (cameraMode !== 'seated' || !lookAnglesRef.current.dragging) return;
      const dx = e.clientX - lookAnglesRef.current.lastX;
      const dy = e.clientY - lookAnglesRef.current.lastY;
      lookAnglesRef.current.lastX = e.clientX;
      lookAnglesRef.current.lastY = e.clientY;

      lookAnglesRef.current.targetYaw = THREE.MathUtils.clamp(
        lookAnglesRef.current.targetYaw + dx * 0.0038,
        -maxYaw,
        maxYaw,
      );
      lookAnglesRef.current.targetPitch = THREE.MathUtils.clamp(
        lookAnglesRef.current.targetPitch - dy * 0.0028,
        -maxPitch,
        maxPitch,
      );
      invalidate();
    };
    const onUp = () => {
      lookAnglesRef.current.dragging = false;
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [gl, cameraMode, invalidate]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(isSoftwareGl ? 0.5 : 0.08, rawDelta);
    const anim = animRef.current;

    // 1. Intro & Transitioning spline animations
    if (anim.active && anim.curve) {
      const elapsedSec = Math.max(0, (performance.now() - anim.startTimeMs) / 1000);
      const rawT = Math.min(1, elapsedSec / Math.max(0.05, anim.duration));
      const t = anim.kind === 'intro' ? easeOutCubic(rawT) : easeInOutCubic(rawT);

      anim.curve.getPointAt(t, _splinePoint);
      clampPointToBounds(_splinePoint, ROOM_INNER_BOUNDS);
      camera.position.copy(_splinePoint);
      camera.quaternion.slerpQuaternions(anim.startQuat, anim.endQuat, t);

      if (camera instanceof THREE.PerspectiveCamera) {
        const dip = anim.fovDip > 0 ? Math.sin(rawT * Math.PI) * anim.fovDip : 0;
        camera.fov = THREE.MathUtils.lerp(anim.startFov, anim.endFov, t) - dip;
        camera.updateProjectionMatrix();
      }

      if (rawT >= 1) {
        anim.active = false;
        camera.position.copy(anim.endPos);
        camera.quaternion.copy(anim.endQuat);
        if (camera instanceof THREE.PerspectiveCamera) {
          camera.fov = anim.endFov;
          camera.updateProjectionMatrix();
        }
        if (controlsRef.current && (anim.kind === 'intro' || anim.kind === 'to-overview')) {
          controlsRef.current.target.copy(anim.endTarget);
          controlsRef.current.update();
        }
        if (anim.kind === 'intro') {
          setCameraMode('overview');
        } else {
          completeTransition();
        }
      } else if (!isSoftwareGl) {
        invalidate();
      }
      return;
    }

    // 2. Overview OrbitControls clamping + raycast wall/ceiling/floor collision pull-in
    if (cameraMode === 'overview') {
      const controls = controlsRef.current;
      if (controls) {
        // Keep orbit target strictly inside safe inner auditorium zone (away from walls/screen)
        controls.target.x = THREE.MathUtils.clamp(
          controls.target.x,
          ROOM_INNER_BOUNDS.minX + 1.2,
          ROOM_INNER_BOUNDS.maxX - 1.2,
        );
        controls.target.y = THREE.MathUtils.clamp(
          controls.target.y,
          ROOM_INNER_BOUNDS.minY + 0.15,
          ROOM_INNER_BOUNDS.maxY - 1.5,
        );
        controls.target.z = THREE.MathUtils.clamp(
          controls.target.z,
          ROOM_DIMENSIONS.screenZ + 1.5,
          ROOM_INNER_BOUNDS.maxZ - 1.5,
        );
        controls.update();

        _safePos.copy(camera.position);

        // Raycast from target toward camera against lightweight invisible wall/ceiling/floor/screen proxies
        _rayDir.copy(_safePos).sub(controls.target);
        const targetDist = _rayDir.length();
        if (targetDist > 0.05 && proxyMeshesRef.current.length > 0) {
          _rayDir.divideScalar(targetDist);
          _raycaster.set(controls.target, _rayDir);
          _raycaster.near = 0.05;
          _raycaster.far = targetDist;
          const hits = _raycaster.intersectObjects(proxyMeshesRef.current, false);
          if (hits.length > 0 && hits[0].distance < targetDist) {
            const safeDist = Math.max(1.0, hits[0].distance - 0.3);
            _safePos.copy(controls.target).addScaledVector(_rayDir, safeDist);
          }
        }

        // Enforce inner room bounds (>= 0.55m wall/floor/ceiling clearance) & seating/stage boxes
        resolveCameraBoundsAndObstacles(_safePos, ROOM_INNER_BOUNDS, OBSTACLE_BOXES, 0.25);

        const diff = _safePos.distanceTo(camera.position);
        if (diff > 0.002) {
          const smoothAlpha = isSoftwareGl ? 1.0 : 1 - Math.exp(-20 * dt);
          camera.position.lerp(_safePos, smoothAlpha);
        }
      }
      return;
    }

    // 3. Seated First-Person Mode: locked to seat eye (~1.1m height), subtle breathing, bounded ±50°/±20° free-look
    if (cameraMode === 'seated') {
      const seatIdToUse = activeSeatId ?? mySeatId;
      const seat = seats.find((s) => s.seatId === seatIdToUse);
      if (seat) {
        const l = lookAnglesRef.current;
        l.yaw = THREE.MathUtils.damp(l.yaw, l.targetYaw, 8, dt);
        l.pitch = THREE.MathUtils.damp(l.pitch, l.targetPitch, 8, dt);

        const breath = Math.sin(clock.getElapsedTime() * 1.45) * 0.008;
        _seatEye.set(seat.x, seat.y + SEATED_EYE_HEIGHT + breath, seat.z + SEATED_EYE_Z_OFFSET);
        clampPointToBounds(_seatEye, ROOM_INNER_BOUNDS);
        camera.position.copy(_seatEye);

        computeBoundedFreeLookTarget(_seatEye, SCREEN_CENTER, l.yaw, l.pitch, _lookVec);
        camera.lookAt(_lookVec);
      }
    }
  });

  const boundsCenter = useMemo(
    () => [
      (ROOM_INNER_BOUNDS.minX + ROOM_INNER_BOUNDS.maxX) / 2,
      (ROOM_INNER_BOUNDS.minY + ROOM_INNER_BOUNDS.maxY) / 2,
      (ROOM_INNER_BOUNDS.minZ + ROOM_INNER_BOUNDS.maxZ) / 2,
    ] as [number, number, number],
    [],
  );
  const boundsSize = useMemo(
    () => [
      ROOM_INNER_BOUNDS.maxX - ROOM_INNER_BOUNDS.minX,
      ROOM_INNER_BOUNDS.maxY - ROOM_INNER_BOUNDS.minY,
      ROOM_INNER_BOUNDS.maxZ - ROOM_INNER_BOUNDS.minZ,
    ] as [number, number, number],
    [],
  );

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enabled={cameraMode === 'overview'}
        enableRotate
        enableZoom
        enablePan
        screenSpacePanning={false}
        panSpeed={0.65}
        enableDamping={!isSoftwareGl}
        dampingFactor={ORBIT_LIMITS.dampingFactor}
        minPolarAngle={ORBIT_LIMITS.minPolarAngle}
        maxPolarAngle={ORBIT_LIMITS.maxPolarAngle}
        minDistance={ORBIT_LIMITS.minDistance}
        maxDistance={ORBIT_LIMITS.maxDistance}
        onChange={() => invalidate()}
      />

      {/* Lightweight Double-Sided Invisible BoxGeometry Collision Proxies for Raycast Wall Pull-In */}
      <group name="camera-collision-proxies">
        {collisionProxies.map((proxy, idx) => (
          <mesh
            key={proxy.id}
            ref={(el) => {
              if (el) proxyMeshesRef.current[idx] = el;
            }}
            position={proxy.pos}
          >
            <boxGeometry args={proxy.size} />
            <meshBasicMaterial
              visible={debugBoundsVisible}
              wireframe
              color="#f59e0b"
              side={THREE.DoubleSide}
              transparent
              opacity={0.45}
            />
          </mesh>
        ))}

        {/* Debug Wireframe Visualization (Press "B" to toggle) */}
        {debugBoundsVisible && (
          <>
            <mesh position={boundsCenter}>
              <boxGeometry args={boundsSize} />
              <meshBasicMaterial wireframe color="#10b981" transparent opacity={0.85} />
            </mesh>
            {OBSTACLE_BOXES.map((box) => (
              <mesh
                key={`debug-${box.id}`}
                position={[
                  (box.minX + box.maxX) / 2,
                  (box.minY + box.maxY) / 2,
                  (box.minZ + box.maxZ) / 2,
                ]}
              >
                <boxGeometry
                  args={[box.maxX - box.minX, box.maxY - box.minY, box.maxZ - box.minZ]}
                />
                <meshBasicMaterial wireframe color="#ef4444" transparent opacity={0.75} />
              </mesh>
            ))}
          </>
        )}
      </group>
    </>
  );
};
