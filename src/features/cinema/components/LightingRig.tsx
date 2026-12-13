import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LightingPreset } from '../../../types/allflix';
import { LIGHTING_TARGETS, interpolateLightingFromBrightness } from '../utils/cinemaConstants';
import { useCinemaAssets } from '../hooks/useCinemaAssets';

interface LightingRigProps {
  lighting: LightingPreset;
  lightBrightness: number;
  assets: ReturnType<typeof useCinemaAssets>;
  isSoftwareGl: boolean;
}

export const LightingRig: React.FC<LightingRigProps> = ({
  lighting,
  lightBrightness,
  assets,
  isSoftwareGl,
}) => {
  const { gl, scene, invalidate } = useThree();
  const hemiRef = useRef<THREE.HemisphereLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const sconceLightARef = useRef<THREE.PointLight | null>(null);
  const sconceLightBRef = useRef<THREE.PointLight | null>(null);

  // Generate zero-dependency procedural studio RoomEnvironment IBL on every device
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();
    return () => {
      scene.environment = null;
      envRT.dispose();
    };
  }, [gl, scene]);

  useEffect(() => {
    invalidate();
  }, [lighting, lightBrightness, invalidate]);

  // Smooth animated transition across baked lightmaps + dynamic lights + all architectural emissives
  useFrame((_, rawDelta) => {
    const dt = Math.min(isSoftwareGl ? 0.35 : 0.08, rawDelta);
    const target =
      typeof lightBrightness === 'number'
        ? interpolateLightingFromBrightness(lightBrightness)
        : LIGHTING_TARGETS[lighting];

    const u = assets.lightUniforms.uLightBlend;
    const prevBlend = u.value;
    u.value = THREE.MathUtils.damp(u.value, target.lightBlend, 3.6, dt);

    if (hemiRef.current) {
      hemiRef.current.intensity = THREE.MathUtils.damp(hemiRef.current.intensity, target.hemi, 3.6, dt);
    }
    if (keyLightRef.current) {
      keyLightRef.current.intensity = THREE.MathUtils.damp(keyLightRef.current.intensity, target.houseKey, 3.6, dt);
    }
    if (sconceLightARef.current) {
      sconceLightARef.current.intensity = THREE.MathUtils.damp(
        sconceLightARef.current.intensity,
        target.sconceEmissive * 1.1,
        3.6,
        dt,
      );
    }
    if (sconceLightBRef.current) {
      sconceLightBRef.current.intensity = THREE.MathUtils.damp(
        sconceLightBRef.current.intensity,
        target.sconceEmissive * 1.1,
        3.6,
        dt,
      );
    }

    assets.sconceMat.emissiveIntensity = THREE.MathUtils.damp(
      assets.sconceMat.emissiveIntensity,
      target.sconceEmissive,
      3.6,
      dt,
    );
    assets.ceilingRailMat.emissiveIntensity = THREE.MathUtils.damp(
      assets.ceilingRailMat.emissiveIntensity,
      target.ceilingRailEmissive,
      3.6,
      dt,
    );
    assets.aisleLedMat.emissiveIntensity = THREE.MathUtils.damp(
      assets.aisleLedMat.emissiveIntensity,
      target.aisleStripEmissive,
      3.6,
      dt,
    );
    assets.exitSignMat.emissiveIntensity = THREE.MathUtils.damp(
      assets.exitSignMat.emissiveIntensity,
      target.exitSignEmissive,
      3.6,
      dt,
    );
    assets.posterMat.emissiveIntensity = THREE.MathUtils.damp(
      assets.posterMat.emissiveIntensity,
      target.posterEmissive,
      3.6,
      dt,
    );
    assets.projectorLensMat.emissiveIntensity = THREE.MathUtils.damp(
      assets.projectorLensMat.emissiveIntensity,
      target.projectorLensEmissive,
      3.6,
      dt,
    );
    for (const mat of Object.values(assets.rowLetterMats)) {
      mat.emissiveIntensity = THREE.MathUtils.damp(
        mat.emissiveIntensity,
        target.rowLetterEmissive,
        3.6,
        dt,
      );
    }
    scene.environmentIntensity = THREE.MathUtils.damp(
      scene.environmentIntensity ?? 0.065,
      target.envIntensity,
      3.6,
      dt,
    );

    if (!isSoftwareGl && Math.abs(u.value - prevBlend) > 0.001) {
      invalidate();
    }
  });

  return (
    <group name="cinema-lighting-rig">
      {/* Subtle Cool Overhead Fill so seat silhouettes remain faintly readable even in dark theater */}
      <hemisphereLight ref={hemiRef} args={['#6c86cc', '#050508', 0.032]} />

      {/* Warm Overhead House Key Light (Single Shadow Caster with Tight Frustum) */}
      <directionalLight
        ref={keyLightRef}
        position={[0, 8.8, 3.5]}
        color="#ffe4bf"
        intensity={0}
        castShadow={!isSoftwareGl}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
        shadow-camera-left={-11}
        shadow-camera-right={11}
        shadow-camera-top={13}
        shadow-camera-bottom={-12}
        shadow-camera-near={0.5}
        shadow-camera-far={24}
      />

      {/* Sconce Accent Point Lights (within 4-6 point light budget) */}
      <pointLight
        ref={sconceLightARef}
        position={[-8.4, 4.4, 2.0]}
        color="#ffb86b"
        intensity={0}
        distance={14}
        decay={1.8}
      />
      <pointLight
        ref={sconceLightBRef}
        position={[8.4, 4.4, 2.0]}
        color="#ffb86b"
        intensity={0}
        distance={14}
        decay={1.8}
      />
    </group>
  );
};
