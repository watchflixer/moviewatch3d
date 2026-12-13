# AllFlix 3D Cinema Asset & Blender Lightmap Pipeline Guide

AllFlix ships with a zero-404 procedural PBR texture, dual-lightmap shader, and instanced recliner pipeline so the 3D theater runs immediately out of the box without external asset failures. When upgrading to bespoke Cycles-baked GLB architecture, follow this exact production pipeline.

---

## 1. Real-World Hall Modeling (Blender)
- **Dimensions**: `20m` width (`X: -10..+10`), `25m` length (`Z: -12.5..+12.5`), `9.2m` ceiling height.
- **Stadium Tiers**: 8–10 rows (`A`–`J`), `0.42m` step riser height, `1.48m` tread depth, center walking aisle (`~3.1m` clear gap) + left/right side stairs (`2.2m`) with brushed stainless handrails.
- **Screen**: Curved cylindrical arc (`14.2m × 6.3m`, `R = 34m`) at `Z = -10.35, Y = 4.55`, bordered by matte black velvet masking (`roughness: 0.95`) over a recessed stage shadow gap.
- **Architectural Details**: Walnut wood slats over dark acoustic fabric walls, pleated proscenium velvet curtains, exposed HVAC ducts & truss ribs, ceiling linear light rails, wall sconces, Dolby surround speakers, rear projection booth window, exit doors with emissive EXIT signage.

---

## 2. UV Unwrapping & Cycles Dual-Lightmap Baking
1. **Secondary UV Map (`UVMap_Light`)**: Select static architectural meshes (floor, risers, acoustic walls, ceiling) and run **Smart UV Project** (`Island Margin: 0.02`) so islands never bleed.
2. **Bake Set A (`lightmap_on.png` — 2048×2048)**:
   - Turn on ceiling linear area lights, warm wall sconces (`2800K`), and recessed step LEDs.
   - Bake `Combined` or `Diffuse (Direct + Indirect)` in Cycles (`128 samples`, OpenImageDenoise).
3. **Bake Set B (`lightmap_off.png` — 2048×2048)**:
   - Turn off house lights; keep only subtle aisle LEDs + cyan/amber screen bounce `RectAreaLight`.
   - Bake `Diffuse (Direct + Indirect)` to capture authentic global illumination bounce in Cinema/Off modes.
4. **Runtime Uniform Blending**: The `applyDualLightmapShader` (`onBeforeCompile` in `src/features/cinema/shaders/cinemaShaders.ts`) samples both lightmaps and blends them smoothly via `uLightBlend` (`0.0 -> 1.0`).

---

## 3. GLB Optimization (`gltf-transform`)
Compress geometry with Draco and textures with KTX2 (UASTC/ETC1S Basis Universal) to keep total scene payload under ~25 MB:

```bash
npm install -g @gltf-transform/cli

# 1. Deduplicate and prune unused nodes/materials
gltf-transform dedup hall_raw.glb hall_clean.glb
gltf-transform prune hall_clean.glb hall_pruned.glb

# 2. Compress textures to KTX2 (ETC1S for albedo/lightmaps, UASTC for normal maps)
gltf-transform etc1s hall_pruned.glb hall_tex.glb --quality 160
gltf-transform uastc hall_tex.glb hall_norm.glb --slots "{normalTexture,occlusionTexture}"

# 3. Apply Draco mesh compression
gltf-transform draco hall_norm.glb public/assets/cinema/hall_optimized.glb --method edgebreaker
```

---

## 4. Recommended CC0 / Free PBR Asset Sources & Credits
If adding downloaded photorealistic textures alongside the procedural generators:
- **Carpet / Acoustic Fabric / Walnut Wood Slats / Brushed Metal**: [Poly Haven](https://polyhaven.com/textures) & [ambientCG](https://ambientcg.com/) — **CC0 1.0 Universal (Public Domain)**.
- **Indoor Studio HDRI**: [Poly Haven HDRIs](https://polyhaven.com/hdris) (dark studio / hall IBL) — **CC0 1.0 Universal**.
- **Cinema Props (Recliners, Exit Signs, Trash Bin, Speakers)**: [Sketchfab CC0](https://sketchfab.com/) / custom Blender subdivision modeling (`InstancedMesh` recommended for all repeated seats).
