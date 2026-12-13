import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { HALL_DIMENSIONS } from '../utils/cinemaConstants';
import { createProjectorBeamShaderMaterial } from '../shaders/cinemaShaders';

interface ProjectorBeamProps {
  isPlaying: boolean;
  lightBlend: number;
  isSoftwareGl: boolean;
}

export const ProjectorBeam: React.FC<ProjectorBeamProps> = ({
  isPlaying,
  lightBlend,
  isSoftwareGl,
}) => {
  const beamMat = useMemo(() => createProjectorBeamShaderMaterial(), []);
  const dustMatRef = useRef<THREE.PointsMaterial | null>(null);
  const dustRef = useRef<THREE.Points | null>(null);

  const beamTransform = useMemo(() => {
    const start = new THREE.Vector3(0, HALL_DIMENSIONS.projectorY - 0.05, HALL_DIMENSIONS.projectorZ - 0.25);
    const end = new THREE.Vector3(0, HALL_DIMENSIONS.screenY, HALL_DIMENSIONS.screenZ + 0.4);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const length = start.distanceTo(end);
    const dir = end.clone().sub(start).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    return { mid, length, quat, start, end };
  }, []);

  // Floating dust motes drifting inside the volumetric light cone
  const dustGeo = useMemo(() => {
    const count = isSoftwareGl ? 90 : 220;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const t = (i * 0.6180339887) % 1; // deterministic golden distribution
      const radius = 0.25 + t * 4.4;
      const angle = i * 2.39996;
      const z = THREE.MathUtils.lerp(beamTransform.start.z, beamTransform.end.z, t);
      const yCenter = THREE.MathUtils.lerp(beamTransform.start.y, beamTransform.end.y, t);
      positions[i * 3] = Math.cos(angle) * radius * ((i % 7) / 7);
      positions[i * 3 + 1] = yCenter + Math.sin(angle) * radius * 0.45 * ((i % 5) / 5);
      positions[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [beamTransform, isSoftwareGl]);

  useEffect(() => {
    return () => {
      beamMat.dispose();
      dustGeo.dispose();
    };
  }, [beamMat, dustGeo]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    beamMat.uniforms.uTime.value = t;
    const visibilityBoost = isPlaying ? 0.46 : 0.04;
    const darkFactor = 1.0 - lightBlend * 0.52;
    beamMat.uniforms.uIntensity.value = visibilityBoost * darkFactor;

    if (dustMatRef.current) {
      dustMatRef.current.opacity = (isPlaying ? 0.42 : 0.04) * darkFactor;
    }
    if (dustRef.current) {
      dustRef.current.rotation.z = Math.sin(t * 0.12) * 0.03;
    }
  });

  return (
    <group name="projector-beam-system">
      {/* Additive Noise-Modulated Volumetric Light Cone */}
      <mesh
        position={beamTransform.mid}
        quaternion={beamTransform.quat}
        material={beamMat}
        renderOrder={6}
      >
        <cylinderGeometry args={[0.24, 5.2, beamTransform.length, 28, 1, true]} />
      </mesh>

      {/* Drifting Illuminated Dust Particles inside Cone */}
      <points ref={dustRef} geometry={dustGeo} renderOrder={7}>
        <pointsMaterial
          ref={dustMatRef}
          color="#ffe6ba"
          size={0.055}
          transparent
          opacity={0.3}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
};
