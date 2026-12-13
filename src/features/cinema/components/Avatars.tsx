import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CinemaHtml } from './CinemaHtml';
import * as THREE from 'three';
import { AvatarKey, FloatingReaction, SeatOccupant, SeatPosition3D } from '../../../types/allflix';
import { CinemaCameraMode } from '../store/useCinemaStore';

interface AvatarsProps {
  seats: SeatPosition3D[];
  occupiedSeats: Record<string, SeatOccupant>;
  myUserId: string;
  cameraMode: CinemaCameraMode;
  reactions: FloatingReaction[];
}

const AVATAR_COLORS: Record<AvatarKey, string> = {
  obsidian: '#94a3b8',
  crimson: '#f87171',
  amber: '#fbbf24',
  slate: '#cbd5e1',
  emerald: '#34d399',
  cobalt: '#60a5fa',
};

const SeatedAvatar: React.FC<{
  seat: SeatPosition3D;
  occupant: SeatOccupant;
  isMine: boolean;
  hideHeadForFirstPerson: boolean;
}> = ({ seat, occupant, isMine, hideHeadForFirstPerson }) => {
  const groupRef = useRef<THREE.Group | null>(null);
  const ringRef = useRef<THREE.Mesh | null>(null);

  const phase = useMemo(
    () => (seat.rowIndex * 1.7 + seat.colIndex * 0.9),
    [seat.rowIndex, seat.colIndex],
  );
  const accentHex = AVATAR_COLORS[occupant.avatarKey] ?? '#94a3b8';

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      // Subtle organic idle shifting / breathing
      groupRef.current.position.y = seat.y + 0.45 + Math.sin(t * 1.4 + phase) * 0.012;
      groupRef.current.rotation.z = Math.sin(t * 0.65 + phase) * 0.025;
    }
    if (ringRef.current) {
      const s = occupant.isSpeaking ? 1 + Math.sin(t * 9) * 0.14 : 1;
      ringRef.current.scale.setScalar(s);
    }
  });

  if (hideHeadForFirstPerson) return null;

  return (
    <group ref={groupRef} position={[seat.x, seat.y + 0.45, seat.z + 0.06]}>
      {/* Torso */}
      <mesh position={[0, 0.25, 0]} castShadow>
        <capsuleGeometry args={[0.19, 0.26, 6, 12]} />
        <meshStandardMaterial color={accentHex} roughness={0.55} metalness={0.18} />
      </mesh>
      {/* Shoulders Jacket Trim */}
      <mesh position={[0, 0.39, 0]} scale={[1.22, 0.46, 0.8]}>
        <sphereGeometry args={[0.21, 12, 10]} />
        <meshStandardMaterial color="#1e2230" roughness={0.72} metalness={0.12} />
      </mesh>
      {/* Head */}
      <mesh position={[0, 0.68, -0.02]} castShadow>
        <sphereGeometry args={[0.155, 14, 14]} />
        <meshStandardMaterial color={isMine ? '#fde68a' : '#e2e8f0'} roughness={0.48} metalness={0.08} />
      </mesh>
      {/* Voice Speaking Indicator Halo */}
      <mesh ref={ringRef} position={[0, 0.92, -0.02]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.21, 0.024, 8, 24]} />
        <meshStandardMaterial
          color={occupant.isSpeaking ? '#10b981' : isMine ? '#f59e0b' : '#334155'}
          emissive={new THREE.Color(occupant.isSpeaking ? '#10b981' : isMine ? '#38bdf8' : '#000000')}
          emissiveIntensity={occupant.isSpeaking ? 2.2 : isMine ? 0.65 : 0}
          roughness={0.3}
        />
      </mesh>

      {/* Floating Name Tag */}
      <CinemaHtml
        position={[0, 1.15, 0]}
        center
        distanceFactor={12}
        zIndexRange={[1, 0]}
        style={{ pointerEvents: 'none' }}
      >
        <div
          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap border shadow ${
            occupant.isSpeaking
              ? 'bg-[#064e3b] border-[#10b981] text-[#6ee7b7]'
              : isMine
                ? 'bg-[#1e1b2e] border-[#f59e0b] text-[#fde68a]'
                : 'bg-[#101118]/92 border-white/15 text-white'
          }`}
        >
          {occupant.username}
          {occupant.isSpeaking ? ' · Speaking' : occupant.isMuted ? ' (Muted)' : ''}
        </div>
      </CinemaHtml>
    </group>
  );
};

const SeatReactionSprite: React.FC<{ seat: SeatPosition3D; reaction: FloatingReaction }> = ({
  seat,
  reaction,
}) => {
  const ageSec = (Date.now() - reaction.createdAt) / 1000;
  const yOffset = Math.min(2.8, Math.max(0, ageSec) * 1.1);
  return (
    <CinemaHtml
      position={[seat.x, seat.y + 1.45 + yOffset, seat.z]}
      center
      distanceFactor={10}
      zIndexRange={[4, 0]}
      style={{ pointerEvents: 'none' }}
    >
      <div className="flex flex-col items-center animate-bounce">
        <span className="text-2xl drop-shadow">{reaction.emoji}</span>
      </div>
    </CinemaHtml>
  );
};

export const Avatars: React.FC<AvatarsProps> = ({
  seats,
  occupiedSeats,
  myUserId,
  cameraMode,
  reactions,
}) => {
  const seatMap = useMemo(() => {
    const m = new Map<string, SeatPosition3D>();
    for (const s of seats) m.set(s.seatId, s);
    return m;
  }, [seats]);

  return (
    <group name="cinema-avatars">
      {Object.values(occupiedSeats).map((occ) => {
        const seat = seatMap.get(occ.seatId);
        if (!seat) return null;
        const isMine = occ.userId === myUserId;
        return (
          <SeatedAvatar
            key={`${occ.seatId}-${occ.userId}`}
            seat={seat}
            occupant={occ}
            isMine={isMine}
            hideHeadForFirstPerson={isMine && cameraMode === 'seated'}
          />
        );
      })}

      {reactions.map((rx) => {
        if (!rx.seatId) return null;
        const seat = seatMap.get(rx.seatId);
        if (!seat) return null;
        return <SeatReactionSprite key={rx.id} seat={seat} reaction={rx} />;
      })}
    </group>
  );
};
