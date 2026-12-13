import React, { useMemo } from 'react';
import * as THREE from 'three';
import {
  Bloom,
  ChromaticAberration,
  DepthOfField,
  EffectComposer,
  FXAA,
  N8AO,
  Noise,
  SMAA,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { CinemaCameraMode, ResolvedCinemaQuality } from '../store/useCinemaStore';

interface PostFXProps {
  qualityTier: ResolvedCinemaQuality;
  isSoftwareGl: boolean;
  cameraMode: CinemaCameraMode;
}

export const PostFX: React.FC<PostFXProps> = ({
  qualityTier,
  isSoftwareGl,
  cameraMode,
}) => {
  const chromaOffset = useMemo(() => new THREE.Vector2(0.0007, 0.0007), []);

  // Skip multi-pass post-processing on software WebGL or Low quality tier
  if (isSoftwareGl || qualityTier === 'low') {
    return null;
  }

  if (qualityTier === 'medium') {
    return (
      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur luminanceThreshold={0.92} intensity={0.45} radius={0.6} />
        <FXAA />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    );
  }

  if (qualityTier === 'high') {
    return (
      <EffectComposer multisampling={0}>
        <N8AO aoRadius={0.85} intensity={1.7} quality="medium" halfRes />
        <Bloom mipmapBlur luminanceThreshold={0.86} intensity={0.62} radius={0.72} />
        <DepthOfField
          target={[0, 1.5, 1.5]}
          focalLength={0.04}
          bokehScale={cameraMode === 'overview' ? 1.5 : 0}
        />
        <Vignette eskil={false} offset={0.22} darkness={0.42} />
        <SMAA />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    );
  }

  // Ultra quality tier
  return (
    <EffectComposer multisampling={4}>
      <N8AO aoRadius={0.95} intensity={2.0} quality="high" />
      <Bloom mipmapBlur luminanceThreshold={0.82} intensity={0.72} radius={0.78} />
      <DepthOfField
        target={[0, 1.5, 1.5]}
        focalLength={0.045}
        bokehScale={cameraMode === 'overview' ? 2.0 : 0}
      />
      <Vignette eskil={false} offset={0.2} darkness={0.46} />
      <Noise opacity={0.02} />
      <ChromaticAberration
        offset={chromaOffset}
        radialModulation
        modulationOffset={0.68}
      />
      <SMAA />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
};
