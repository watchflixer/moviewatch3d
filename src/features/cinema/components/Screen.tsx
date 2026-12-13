import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CinemaHtml } from './CinemaHtml';
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { HALL_DIMENSIONS } from '../utils/cinemaConstants';
import { useCinemaAssets } from '../hooks/useCinemaAssets';

interface ScreenProps {
  assets: ReturnType<typeof useCinemaAssets>;
  isPlaying: boolean;
  isSoftwareGl: boolean;
  qualityTier: 'low' | 'medium' | 'high' | 'ultra';
  showYoutubeOnScreen: boolean;
  youtubeId: string;
  ytBlocked: boolean;
  youtubeMountNode: React.ReactNode;
}

const GLOW_PALETTE = [
  new THREE.Color('#ffb86b'),
  new THREE.Color('#7aa2ff'),
  new THREE.Color('#f472b6'),
  new THREE.Color('#5eead4'),
];

export const Screen: React.FC<ScreenProps> = ({
  assets,
  isPlaying,
  isSoftwareGl,
  qualityTier,
  showYoutubeOnScreen,
  youtubeId,
  ytBlocked,
  youtubeMountNode,
}) => {
  const screenMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const bounceLightRef = useRef<THREE.PointLight | null>(null);
  const rectLightRef = useRef<THREE.RectAreaLight | null>(null);

  useEffect(() => {
    if (!isSoftwareGl && qualityTier !== 'low') {
      RectAreaLightUniformsLib.init();
    }
  }, [isSoftwareGl, qualityTier]);

  // Curved commercial IMAX screen mesh (gentle cylindrical arc facing +Z)
  const curvedScreenGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(
      HALL_DIMENSIONS.screenWidth,
      HALL_DIMENSIONS.screenHeight,
      36,
      1,
    );
    const pos = geo.attributes.position;
    const R = HALL_DIMENSIONS.screenCurveRadius;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const bend = R - Math.sqrt(Math.max(0, R * R - x * x));
      pos.setZ(i, bend);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }, []);

  const curvedBorderGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(
      HALL_DIMENSIONS.screenWidth + 0.52,
      HALL_DIMENSIONS.screenHeight + 0.44,
      36,
      1,
    );
    const pos = geo.attributes.position;
    const R = HALL_DIMENSIONS.screenCurveRadius;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const bend = R - Math.sqrt(Math.max(0, R * R - x * x));
      pos.setZ(i, bend - 0.06);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      curvedScreenGeo.dispose();
      curvedBorderGeo.dispose();
    };
  }, [curvedScreenGeo, curvedBorderGeo]);

  // Animate gentle ambient screen color-shifting glow pulse tied to playback state
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const colorPhase = (t * 0.12) % GLOW_PALETTE.length;
    const idxA = Math.floor(colorPhase);
    const idxB = (idxA + 1) % GLOW_PALETTE.length;
    const alpha = colorPhase - idxA;

    const targetColor = assets.lightUniforms.uScreenColor.value;
    if (isPlaying) {
      targetColor.copy(GLOW_PALETTE[idxA]).lerp(GLOW_PALETTE[idxB], alpha);
    } else {
      targetColor.set('#ffb86b');
    }

    const pulse = isPlaying ? 0.85 + Math.sin(t * 1.4) * 0.14 : 0.06;
    assets.lightUniforms.uScreenGlow.value = pulse;

    if (screenMatRef.current) {
      screenMatRef.current.emissiveIntensity = isPlaying ? 0.92 + Math.sin(t * 1.4) * 0.12 : 0.16;
    }
    if (bounceLightRef.current) {
      bounceLightRef.current.color.copy(targetColor);
      bounceLightRef.current.intensity = isPlaying ? 2.4 * pulse : 0.08;
    }
    if (rectLightRef.current) {
      rectLightRef.current.color.copy(targetColor);
      rectLightRef.current.intensity = isPlaying ? 3.8 * pulse : 0.12;
    }
  });

  const useRectLight = !isSoftwareGl && qualityTier !== 'low';

  return (
    <group name="cinema-screen-stage">
      {/* Recessed Stage Platform with Shadow Gap Underneath */}
      <mesh position={[0, 0.56, HALL_DIMENSIONS.screenZ - 0.2]} material={assets.matteBlackMaskMat}>
        <boxGeometry args={[16.2, 0.72, 2.2]} />
      </mesh>
      <mesh position={[0, 0.1, HALL_DIMENSIONS.screenZ + 0.1]} material={assets.matteBlackMaskMat}>
        <boxGeometry args={[14.8, 0.2, 1.5]} />
      </mesh>

      {/* Subtle Warm Recessed Stage Floor Strip */}
      <mesh position={[0, 0.93, HALL_DIMENSIONS.screenZ + 0.88]} material={assets.aisleLedMat}>
        <boxGeometry args={[14.2, 0.025, 0.04]} />
      </mesh>

      {/* Curved Thin Matte Black Masking Border */}
      <mesh
        geometry={curvedBorderGeo}
        position={[0, HALL_DIMENSIONS.screenY, HALL_DIMENSIONS.screenZ]}
        material={assets.matteBlackMaskMat}
      />

      {/* Curved Screen Surface */}
      <mesh
        geometry={curvedScreenGeo}
        position={[0, HALL_DIMENSIONS.screenY, HALL_DIMENSIONS.screenZ]}
      >
        <meshStandardMaterial
          ref={screenMatRef}
          color={0xffffff}
          map={assets.textures.screenStandbyMap}
          emissive={new THREE.Color('#ffffff')}
          emissiveMap={assets.textures.screenStandbyMap}
          emissiveIntensity={0.55}
          roughness={0.32}
          metalness={0.04}
        />
      </mesh>

      {/* CSS3D / Drei Transform HTML Layer for Live YouTube IFrame inside 3D World */}
      {showYoutubeOnScreen && (
        <CinemaHtml
          transform
          position={[0, HALL_DIMENSIONS.screenY, HALL_DIMENSIONS.screenZ + 0.12]}
          distanceFactor={8.2}
          zIndexRange={[4, 0]}
          style={{
            width: '680px',
            height: '302px',
            pointerEvents: 'auto',
          }}
        >
          <div className="w-[680px] h-[302px] bg-black rounded overflow-hidden ring-1 ring-white/15 shadow-2xl">
            {ytBlocked ? (
              <div className="w-full h-full flex flex-col items-center justify-center bg-[#101118] text-white p-6 text-center gap-3">
                <p className="font-display text-lg font-bold">Embed blocked by rights holder</p>
                <a
                  href={`https://www.youtube.com/watch?v=${youtubeId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-lg bg-[#E50914] text-white text-xs font-semibold"
                >
                  Watch on YouTube
                </a>
              </div>
            ) : (
              youtubeMountNode
            )}
          </div>
        </CinemaHtml>
      )}

      {/* Dynamic Screen Glow Bounce Light on Front Rows & Ceiling */}
      <pointLight
        ref={bounceLightRef}
        position={[0, HALL_DIMENSIONS.screenY - 0.3, HALL_DIMENSIONS.screenZ + 2.4]}
        color="#ffb86b"
        intensity={1.5}
        distance={22}
        decay={1.4}
      />

      {useRectLight && (
        <rectAreaLight
          ref={rectLightRef}
          position={[0, HALL_DIMENSIONS.screenY, HALL_DIMENSIONS.screenZ + 0.35]}
          rotation={[0, Math.PI, 0]}
          width={HALL_DIMENSIONS.screenWidth * 0.85}
          height={HALL_DIMENSIONS.screenHeight * 0.85}
          intensity={2.4}
          color="#ffb86b"
        />
      )}
    </group>
  );
};
