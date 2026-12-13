import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createCinemaTextureSet } from '../utils/proceduralTextures';
import { DualLightmapUniforms, applyDualLightmapShader } from '../shaders/cinemaShaders';

export function useCinemaAssets(movieTitle: string, isSoftwareGl = false) {
  const gl = useThree((s) => s.gl);

  const bundle = useMemo(() => {
    const maxAniso = isSoftwareGl ? 1 : gl.capabilities.getMaxAnisotropy();
    const textures = createCinemaTextureSet(maxAniso, movieTitle);

    const lightUniforms: DualLightmapUniforms = {
      uLightBlend: { value: 0 },
      uScreenColor: { value: new THREE.Color('#ffbd70') },
      uScreenGlow: { value: 0.05 },
    };

    const carpetMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.carpetAlbedo,
      normalMap: textures.carpetNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: textures.carpetRoughness,
      roughness: 0.92,
      metalness: 0.04,
    });
    applyDualLightmapShader(carpetMat, textures.lightmapOn, textures.lightmapOff, lightUniforms, 'carpet');

    const riserMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.carpetAlbedo,
      normalMap: textures.carpetNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.88,
      metalness: 0.06,
    });
    applyDualLightmapShader(riserMat, textures.lightmapOn, textures.lightmapOff, lightUniforms, 'riser');

    const glossyAisleTrimMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0x161822,
          roughness: 0.2,
          metalness: 0.35,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x161822,
          roughness: 0.14,
          metalness: 0.35,
          clearcoat: 0.9,
          clearcoatRoughness: 0.1,
          envMapIntensity: 1.1,
        });

    const wallAcousticMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.wallSlatAlbedo,
      normalMap: textures.wallSlatNormal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: textures.wallSlatRoughness,
      roughness: 0.85,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    applyDualLightmapShader(wallAcousticMat, textures.lightmapOn, textures.lightmapOff, lightUniforms, 'wall');

    const curtainMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: textures.velvetAlbedo,
          normalMap: textures.velvetNormal,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: textures.velvetRoughness,
          roughness: 0.88,
          metalness: 0.04,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          map: textures.velvetAlbedo,
          normalMap: textures.velvetNormal,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: textures.velvetRoughness,
          roughness: 0.9,
          metalness: 0.02,
          sheen: 1.0,
          sheenRoughness: 0.55,
          sheenColor: new THREE.Color('#991b1b'),
        });

    const brushedMetalMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0x262934,
          normalMap: textures.brushedMetalNormal,
          normalScale: new THREE.Vector2(0.35, 0.35),
          roughness: 0.38,
          metalness: 0.72,
          envMapIntensity: 0.45,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x262934,
          normalMap: textures.brushedMetalNormal,
          normalScale: new THREE.Vector2(0.35, 0.35),
          roughness: 0.36,
          metalness: 0.72,
          anisotropy: 0.65,
          anisotropyRotation: Math.PI / 2,
          envMapIntensity: 0.45,
        });

    const matteBlackMaskMat = new THREE.MeshStandardMaterial({
      color: 0x060609,
      roughness: 0.95,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    const ceilingSteelMat = new THREE.MeshStandardMaterial({
      color: 0x14161e,
      roughness: 0.62,
      metalness: 0.55,
      side: THREE.DoubleSide,
    });
    applyDualLightmapShader(ceilingSteelMat, textures.lightmapOn, textures.lightmapOff, lightUniforms, 'ceiling');

    const aisleLedMat = new THREE.MeshStandardMaterial({
      color: 0x16120c,
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 0,
      roughness: 0.25,
    });

    const sconceMat = new THREE.MeshStandardMaterial({
      color: 0x1a1714,
      emissive: new THREE.Color('#ffb86c'),
      emissiveIntensity: 0,
      roughness: 0.2,
    });

    const ceilingRailMat = new THREE.MeshStandardMaterial({
      color: 0x1a1815,
      emissive: new THREE.Color('#ffd089'),
      emissiveIntensity: 0,
      roughness: 0.2,
    });

    const exitSignMat = new THREE.MeshStandardMaterial({
      color: 0x1f2b25,
      map: textures.exitSignMap,
      emissive: new THREE.Color('#10b981'),
      emissiveMap: textures.exitSignMap,
      emissiveIntensity: 0,
      roughness: 0.3,
    });

    const posterMat = new THREE.MeshStandardMaterial({
      color: 0x2a2a32,
      map: textures.posterMap,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: textures.posterMap,
      emissiveIntensity: 0,
      roughness: 0.22,
    });

    const projectorLensMat = new THREE.MeshStandardMaterial({
      color: 0x2d2924,
      emissive: new THREE.Color('#ffdca8'),
      emissiveIntensity: 0.08,
      roughness: 0.1,
    });

    const rowLetterMats: Record<string, THREE.MeshStandardMaterial> = {};
    for (const [label, tex] of Object.entries(textures.rowLetterTextures)) {
      rowLetterMats[label] = new THREE.MeshStandardMaterial({
        color: 0x1a1610,
        map: tex,
        emissive: new THREE.Color('#f59e0b'),
        emissiveMap: tex,
        emissiveIntensity: 0,
        roughness: 0.3,
      });
    }

    const materials: THREE.Material[] = [
      carpetMat,
      riserMat,
      glossyAisleTrimMat,
      wallAcousticMat,
      curtainMat,
      brushedMetalMat,
      matteBlackMaskMat,
      ceilingSteelMat,
      aisleLedMat,
      sconceMat,
      ceilingRailMat,
      exitSignMat,
      posterMat,
      projectorLensMat,
      ...Object.values(rowLetterMats),
    ];

    return {
      textures,
      lightUniforms,
      carpetMat,
      riserMat,
      glossyAisleTrimMat,
      wallAcousticMat,
      curtainMat,
      brushedMetalMat,
      matteBlackMaskMat,
      ceilingSteelMat,
      aisleLedMat,
      sconceMat,
      ceilingRailMat,
      exitSignMat,
      posterMat,
      projectorLensMat,
      rowLetterMats,
      dispose: () => {
        textures.dispose();
        for (const m of materials) m.dispose();
      },
    };
  }, [gl, movieTitle, isSoftwareGl]);

  useEffect(() => {
    return () => {
      bundle.dispose();
    };
  }, [bundle]);

  return bundle;
}
