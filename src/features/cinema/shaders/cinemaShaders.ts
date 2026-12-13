import * as THREE from 'three';

export interface DualLightmapUniforms {
  uLightBlend: { value: number };
  uScreenColor: { value: THREE.Color };
  uScreenGlow: { value: number };
}

/**
 * Extends a PBR MeshStandardMaterial with dual baked-style lightmap blending
 * plus subtle dynamic screen-bounce GI tinting, preserving normal/roughness/shadows.
 */
export function applyDualLightmapShader(
  material: THREE.MeshStandardMaterial,
  lightmapOn: THREE.Texture,
  lightmapOff: THREE.Texture,
  sharedUniforms: DualLightmapUniforms,
  cacheKey: string,
): void {
  material.customProgramCacheKey = () => `dual-lightmap-${cacheKey}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLightmapOn = { value: lightmapOn };
    shader.uniforms.uLightmapOff = { value: lightmapOff };
    shader.uniforms.uLightBlend = sharedUniforms.uLightBlend;
    shader.uniforms.uScreenColor = sharedUniforms.uScreenColor;
    shader.uniforms.uScreenGlow = sharedUniforms.uScreenGlow;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vHallUv;
        varying float vScreenProximity;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vHallUv = uv;
        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        vScreenProximity = clamp(1.0 - (wp.z + 10.5) / 22.0, 0.0, 1.0);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uLightmapOn;
        uniform sampler2D uLightmapOff;
        uniform float uLightBlend;
        uniform vec3 uScreenColor;
        uniform float uScreenGlow;
        varying vec2 vHallUv;
        varying float vScreenProximity;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 bakedOn = texture2D(uLightmapOn, vHallUv).rgb;
        vec3 bakedOff = texture2D(uLightmapOff, vHallUv).rgb;
        float blend = clamp(uLightBlend, 0.0, 1.0);
        vec3 bakedMix = mix(bakedOff, bakedOn, blend);
        float baseFloor = mix(0.05, 0.45, blend);
        diffuseColor.rgb *= mix(vec3(baseFloor), bakedMix * 1.15, 0.78);
        diffuseColor.rgb += uScreenColor * (uScreenGlow * 0.08 * vScreenProximity);`,
      );
  };
  material.needsUpdate = true;
}

/**
 * Volumetric additive GLSL shader for the projection booth light cone
 * with animated turbulence rays and soft Fresnel edge attenuation.
 */
export function createProjectorBeamShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.42 },
      uTint: { value: new THREE.Color('#ffdca8') },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uTint;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 viewDir = normalize(-vViewPos);
        float fresnel = pow(abs(dot(normalize(vNormalView), viewDir)), 1.75);

        // vUv.y = 1 near projector booth, 0 near screen
        float lengthFade = smoothstep(0.02, 0.25, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float theta = vUv.x * 6.2831853;
        vec2 ring = vec2(cos(theta), sin(theta));
        float rays = noise2D(vec2(ring.x * 3.2 + ring.y * 1.4 + uTime * 0.14, vUv.y * 4.5 - uTime * 0.28));
        float shimmer = 0.72 + 0.28 * noise2D(vec2(ring.y * 5.5 - ring.x * 2.2 - uTime * 0.08, vUv.y * 10.0 + uTime * 0.22));

        float alpha = fresnel * lengthFade * (0.45 + 0.55 * rays) * shimmer * uIntensity;
        gl_FragColor = vec4(uTint, clamp(alpha, 0.0, 0.55));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
