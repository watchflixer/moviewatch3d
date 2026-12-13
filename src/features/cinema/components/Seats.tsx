import React, { useEffect, useMemo, useRef } from 'react';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SeatOccupant, SeatPosition3D } from '../../../types/allflix';
import { useCinemaAssets } from '../hooks/useCinemaAssets';
import { useCinemaStore } from '../store/useCinemaStore';

interface SeatsProps {
  seats: SeatPosition3D[];
  occupiedSeats: Record<string, SeatOccupant>;
  myUserId: string;
  mySeatId: string | null;
  assets: ReturnType<typeof useCinemaAssets>;
  isSoftwareGl: boolean;
  onSelectSeat: (seatId: string) => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

const COL_AVAILABLE = new THREE.Color('#272b3d');
const COL_HOVER = new THREE.Color('#10b981');
const COL_OCCUPIED = new THREE.Color('#dc2626');
const COL_MINE = new THREE.Color('#f59e0b');
const COL_PENDING = new THREE.Color('#eab308');

const RING_OFF = new THREE.Color('#090a0f');
const RING_HOVER = new THREE.Color('#34d399');
const RING_OCCUPIED = new THREE.Color('#ef4444');
const RING_MINE = new THREE.Color('#38bdf8');
const RING_PENDING = new THREE.Color('#facc15');

export const Seats: React.FC<SeatsProps> = ({
  seats,
  occupiedSeats,
  myUserId,
  mySeatId,
  assets,
  isSoftwareGl,
  onSelectSeat,
}) => {
  const { gl, invalidate } = useThree();
  const hoveredSeat = useCinemaStore((s) => s.hoveredSeat);
  const pendingSeatId = useCinemaStore((s) => s.pendingSeatId);
  const setHoveredSeat = useCinemaStore((s) => s.setHoveredSeat);

  useEffect(() => {
    invalidate();
  }, [seats, occupiedSeats, mySeatId, hoveredSeat, pendingSeatId, invalidate]);

  const count = seats.length;
  const pedestalRef = useRef<THREE.InstancedMesh | null>(null);
  const cushionRef = useRef<THREE.InstancedMesh | null>(null);
  const backrestRef = useRef<THREE.InstancedMesh | null>(null);
  const headrestRef = useRef<THREE.InstancedMesh | null>(null);
  const armLeftRef = useRef<THREE.InstancedMesh | null>(null);
  const armRightRef = useRef<THREE.InstancedMesh | null>(null);
  const cupHolderRef = useRef<THREE.InstancedMesh | null>(null);
  const statusHaloRef = useRef<THREE.InstancedMesh | null>(null);
  const contactShadowRef = useRef<THREE.InstancedMesh | null>(null);
  const hitProxyRef = useRef<THREE.InstancedMesh | null>(null);

  // Shared geometries & materials (disposed on unmount)
  const resources = useMemo(() => {
    const pedestalGeo = new THREE.CylinderGeometry(0.11, 0.21, 0.34, 12);
    const cushionGeo = new THREE.BoxGeometry(0.78, 0.17, 0.68);
    const backrestGeo = new THREE.BoxGeometry(0.76, 0.84, 0.16);
    const headrestGeo = new THREE.BoxGeometry(0.56, 0.24, 0.14);
    const armGeo = new THREE.BoxGeometry(0.11, 0.13, 0.64);
    const cupGeo = new THREE.CylinderGeometry(0.048, 0.042, 0.08, 12);
    const statusHaloGeo = new THREE.BoxGeometry(0.84, 0.045, 0.74);
    const contactShadowGeo = new THREE.CircleGeometry(0.56, 16);
    const hitProxyGeo = new THREE.BoxGeometry(1.04, 1.32, 0.96);

    const leatherMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: assets.textures.leatherAlbedo,
          normalMap: assets.textures.leatherNormal,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: assets.textures.leatherRoughness,
          roughness: 0.58,
          metalness: 0.08,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          map: assets.textures.leatherAlbedo,
          normalMap: assets.textures.leatherNormal,
          normalScale: new THREE.Vector2(0.95, 0.95),
          roughnessMap: assets.textures.leatherRoughness,
          roughness: 0.58,
          metalness: 0.06,
          clearcoat: 0.45,
          clearcoatRoughness: 0.32,
          sheen: 0.35,
          sheenRoughness: 0.6,
        });

    const statusHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });

    const contactMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });

    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    return {
      pedestalGeo,
      cushionGeo,
      backrestGeo,
      headrestGeo,
      armGeo,
      cupGeo,
      statusHaloGeo,
      contactShadowGeo,
      hitProxyGeo,
      leatherMat,
      statusHaloMat,
      contactMat,
      hitMat,
    };
  }, [assets.textures, isSoftwareGl]);

  useEffect(() => {
    return () => {
      resources.pedestalGeo.dispose();
      resources.cushionGeo.dispose();
      resources.backrestGeo.dispose();
      resources.headrestGeo.dispose();
      resources.armGeo.dispose();
      resources.cupGeo.dispose();
      resources.statusHaloGeo.dispose();
      resources.contactShadowGeo.dispose();
      resources.hitProxyGeo.dispose();
      resources.leatherMat.dispose();
      resources.statusHaloMat.dispose();
      resources.contactMat.dispose();
      resources.hitMat.dispose();
    };
  }, [resources]);

  // Populate static instance matrices for all recliner parts
  useEffect(() => {
    if (!count) return;
    seats.forEach((seat, i) => {
      // Subtle organic seat orientation slightly converging toward curved screen center
      const yawToScreen = Math.atan2(-seat.x * 0.25, Math.abs(seat.z + 10.35));

      const applyPart = (
        mesh: THREE.InstancedMesh | null,
        ox: number,
        oy: number,
        oz: number,
        rx = 0,
        ry = yawToScreen,
        scale = 1,
      ) => {
        if (!mesh) return;
        _dummy.position.set(seat.x + ox, seat.y + oy, seat.z + oz);
        _dummy.rotation.set(rx, ry, 0);
        _dummy.scale.setScalar(scale);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
      };

      applyPart(pedestalRef.current, 0, 0.17, 0);
      applyPart(cushionRef.current, 0, 0.38, -0.02);
      applyPart(backrestRef.current, 0, 0.77, 0.28, 0.14);
      applyPart(headrestRef.current, 0, 1.24, 0.34, 0.08);
      applyPart(armLeftRef.current, -0.44, 0.54, 0.02);
      applyPart(armRightRef.current, 0.44, 0.54, 0.02);
      applyPart(cupHolderRef.current, 0.44, 0.59, -0.22);
      applyPart(statusHaloRef.current, 0, 0.03, 0);
      applyPart(contactShadowRef.current, 0, 0.015, 0, -Math.PI / 2, 0);
      applyPart(hitProxyRef.current, 0, 0.68, 0);
    });

    const meshes = [
      pedestalRef.current,
      cushionRef.current,
      backrestRef.current,
      headrestRef.current,
      armLeftRef.current,
      armRightRef.current,
      cupHolderRef.current,
      statusHaloRef.current,
      contactShadowRef.current,
      hitProxyRef.current,
    ];
    for (const m of meshes) {
      if (m) {
        m.instanceMatrix.needsUpdate = true;
        m.computeBoundingSphere();
      }
    }
  }, [seats, count]);

  // Update per-instance leather & glowing status trim colors (plus subtle pulse on selected/pending)
  useFrame(({ clock }) => {
    const cushion = cushionRef.current;
    const backrest = backrestRef.current;
    const headrest = headrestRef.current;
    const halo = statusHaloRef.current;
    if (!cushion || !backrest || !headrest || !halo) return;

    const pulse = 0.78 + Math.sin(clock.getElapsedTime() * 3.2) * 0.22;
    let needsHaloUpdate = false;
    let needsLeatherUpdate = false;

    for (let i = 0; i < count; i++) {
      const seat = seats[i];
      const occ = occupiedSeats[seat.seatId];
      const isMine = seat.seatId === mySeatId || occ?.userId === myUserId;
      const isTaken = Boolean(occ && !isMine);
      const isPending = pendingSeatId === seat.seatId && !isMine;
      const isHover = hoveredSeat?.seatId === seat.seatId;

      if (isPending) {
        _color.copy(COL_PENDING);
        cushion.setColorAt(i, _color);
        backrest.setColorAt(i, _color);
        headrest.setColorAt(i, _color);
        _color.copy(RING_PENDING).multiplyScalar(pulse);
        halo.setColorAt(i, _color);
        needsLeatherUpdate = true;
        needsHaloUpdate = true;
      } else if (isMine) {
        _color.copy(COL_MINE);
        cushion.setColorAt(i, _color);
        backrest.setColorAt(i, _color);
        headrest.setColorAt(i, _color);
        _color.copy(RING_MINE).multiplyScalar(pulse);
        halo.setColorAt(i, _color);
        needsLeatherUpdate = true;
        needsHaloUpdate = true;
      } else if (isTaken) {
        _color.copy(COL_OCCUPIED);
        cushion.setColorAt(i, _color);
        backrest.setColorAt(i, _color);
        headrest.setColorAt(i, _color);
        halo.setColorAt(i, RING_OCCUPIED);
        needsLeatherUpdate = true;
        needsHaloUpdate = true;
      } else if (isHover) {
        _color.copy(COL_HOVER);
        cushion.setColorAt(i, _color);
        backrest.setColorAt(i, _color);
        headrest.setColorAt(i, _color);
        halo.setColorAt(i, RING_HOVER);
        needsLeatherUpdate = true;
        needsHaloUpdate = true;
      } else {
        cushion.setColorAt(i, COL_AVAILABLE);
        backrest.setColorAt(i, COL_AVAILABLE);
        headrest.setColorAt(i, COL_AVAILABLE);
        halo.setColorAt(i, RING_OFF);
        needsLeatherUpdate = true;
        needsHaloUpdate = true;
      }
    }

    if (needsLeatherUpdate) {
      if (cushion.instanceColor) cushion.instanceColor.needsUpdate = true;
      if (backrest.instanceColor) backrest.instanceColor.needsUpdate = true;
      if (headrest.instanceColor) headrest.instanceColor.needsUpdate = true;
    }
    if (needsHaloUpdate && halo.instanceColor) {
      halo.instanceColor.needsUpdate = true;
    }
  });

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const id = e.instanceId;
    if (typeof id !== 'number' || !seats[id]) return;
    const seat = seats[id];
    const occ = occupiedSeats[seat.seatId];
    const isMine = seat.seatId === mySeatId || occ?.userId === myUserId;
    const isTaken = Boolean(occ && !isMine);
    const isPending = pendingSeatId === seat.seatId;

    gl.domElement.style.cursor = isTaken ? 'not-allowed' : 'pointer';
    setHoveredSeat({
      seatId: seat.seatId,
      status: isPending ? 'pending' : isMine ? 'mine' : isTaken ? 'occupied' : 'available',
      label: isTaken
        ? `Seat ${seat.seatId} · Taken by ${occ.username}`
        : isMine
          ? `Seat ${seat.seatId} · Your Seat`
          : isPending
            ? `Seat ${seat.seatId} · Locking...`
            : `Row ${seat.rowLabel} · Seat ${seat.seatNumber} · Available`,
      x: e.nativeEvent.clientX,
      y: e.nativeEvent.clientY,
    });
  };

  const handlePointerOut = () => {
    gl.domElement.style.cursor = 'grab';
    setHoveredSeat(null);
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const id = e.instanceId;
    if (typeof id !== 'number' || !seats[id]) return;
    const seat = seats[id];
    const occ = occupiedSeats[seat.seatId];
    if (occ && occ.userId !== myUserId) return;
    onSelectSeat(seat.seatId);
  };

  if (!count) return null;

  return (
    <group name="instanced-recliner-seats">
      <instancedMesh
        ref={pedestalRef}
        args={[resources.pedestalGeo, assets.brushedMetalMat, count]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={cushionRef}
        args={[resources.cushionGeo, resources.leatherMat, count]}
        castShadow={!isSoftwareGl}
        receiveShadow={!isSoftwareGl}
        frustumCulled={false}
      />
      <instancedMesh
        ref={backrestRef}
        args={[resources.backrestGeo, resources.leatherMat, count]}
        castShadow={!isSoftwareGl}
        receiveShadow={!isSoftwareGl}
        frustumCulled={false}
      />
      <instancedMesh
        ref={headrestRef}
        args={[resources.headrestGeo, resources.leatherMat, count]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={armLeftRef}
        args={[resources.armGeo, assets.brushedMetalMat, count]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={armRightRef}
        args={[resources.armGeo, assets.brushedMetalMat, count]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={cupHolderRef}
        args={[resources.cupGeo, assets.matteBlackMaskMat, count]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={statusHaloRef}
        args={[resources.statusHaloGeo, resources.statusHaloMat, count]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={contactShadowRef}
        args={[resources.contactShadowGeo, resources.contactMat, count]}
        frustumCulled={false}
      />
      {/* Invisible Raycast Hit Proxy */}
      <instancedMesh
        ref={hitProxyRef}
        args={[resources.hitProxyGeo, resources.hitMat, count]}
        frustumCulled={false}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      />
    </group>
  );
};
