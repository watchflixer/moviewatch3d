import * as THREE from 'three';

export interface CinemaTextureSet {
  carpetAlbedo: THREE.CanvasTexture;
  carpetNormal: THREE.CanvasTexture;
  carpetRoughness: THREE.CanvasTexture;

  wallSlatAlbedo: THREE.CanvasTexture;
  wallSlatNormal: THREE.CanvasTexture;
  wallSlatRoughness: THREE.CanvasTexture;

  leatherAlbedo: THREE.CanvasTexture;
  leatherNormal: THREE.CanvasTexture;
  leatherRoughness: THREE.CanvasTexture;

  velvetAlbedo: THREE.CanvasTexture;
  velvetNormal: THREE.CanvasTexture;
  velvetRoughness: THREE.CanvasTexture;

  brushedMetalNormal: THREE.CanvasTexture;
  lightmapOn: THREE.CanvasTexture;
  lightmapOff: THREE.CanvasTexture;

  exitSignMap: THREE.CanvasTexture;
  screenStandbyMap: THREE.CanvasTexture;
  posterMap: THREE.CanvasTexture;
  rowLetterTextures: Record<string, THREE.CanvasTexture>;

  dispose: () => void;
}

function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const oCtx = outCanvas.getContext('2d')!;
  const dst = oCtx.createImageData(w, h);

  const sample = (x: number, y: number) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      dst.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst.data[idx + 3] = 255;
    }
  }
  oCtx.putImageData(dst, 0, 0);
  return outCanvas;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function configureRepeat(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createCinemaTextureSet(maxAnisotropy: number, movieTitle = 'Eclipse Horizon'): CinemaTextureSet {
  const allTextures: THREE.Texture[] = [];
  const aniso = Math.max(1, Math.min(8, maxAnisotropy));

  // 1. Patterned Cinema Carpet (dark luxury geometric motif + woven pile normal)
  const [carpetC, carpetCtx] = makeCanvas(256, 256);
  const [carpetH, carpetHCtx] = makeCanvas(256, 256);
  const [carpetR, carpetRCtx] = makeCanvas(256, 256);

  carpetCtx.fillStyle = '#120f17';
  carpetCtx.fillRect(0, 0, 256, 256);
  carpetHCtx.fillStyle = '#808080';
  carpetHCtx.fillRect(0, 0, 256, 256);
  carpetRCtx.fillStyle = '#e5e5e5';
  carpetRCtx.fillRect(0, 0, 256, 256);

  // Geometric Art-Deco cinema weave
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      carpetCtx.strokeStyle = (x + y) % 64 === 0 ? 'rgba(196, 28, 36, 0.22)' : 'rgba(245, 158, 11, 0.14)';
      carpetCtx.lineWidth = 2;
      carpetCtx.strokeRect(x + 4, y + 4, 24, 24);

      carpetCtx.fillStyle = 'rgba(255,255,255,0.03)';
      carpetCtx.beginPath();
      carpetCtx.arc(x + 16, y + 16, 4, 0, Math.PI * 2);
      carpetCtx.fill();

      carpetHCtx.fillStyle = '#b4b4b4';
      carpetHCtx.fillRect(x + 5, y + 5, 22, 22);
      carpetHCtx.fillStyle = '#686868';
      carpetHCtx.fillRect(x + 10, y + 10, 12, 12);

      carpetRCtx.fillStyle = '#cccccc';
      carpetRCtx.fillRect(x + 4, y + 4, 24, 24);
    }
  }
  // Micro pile speckle
  for (let i = 0; i < 2400; i++) {
    const px = (i * 73) % 256;
    const py = (i * 137) % 256;
    const v = 100 + ((i * 29) % 70);
    carpetHCtx.fillStyle = `rgb(${v},${v},${v})`;
    carpetHCtx.fillRect(px, py, 2, 2);
  }

  const carpetAlbedo = configureRepeat(carpetC, 12, 14, true, aniso);
  const carpetNormal = configureRepeat(heightToNormalCanvas(carpetH, 2.2), 12, 14, false, aniso);
  const carpetRoughness = configureRepeat(carpetR, 12, 14, false, aniso);
  allTextures.push(carpetAlbedo, carpetNormal, carpetRoughness);

  // 2. Acoustic Fabric + Walnut Wood Slat Wall Panels
  const [wallC, wallCtx] = makeCanvas(256, 256);
  const [wallH, wallHCtx] = makeCanvas(256, 256);
  const [wallR, wallRCtx] = makeCanvas(256, 256);

  wallCtx.fillStyle = '#111218';
  wallCtx.fillRect(0, 0, 256, 256);
  wallHCtx.fillStyle = '#383838';
  wallHCtx.fillRect(0, 0, 256, 256);
  wallRCtx.fillStyle = '#ebebeb';
  wallRCtx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 32) {
    // Vertical walnut wood slat on dark acoustic felt backing
    const grad = wallCtx.createLinearGradient(x, 0, x + 20, 0);
    grad.addColorStop(0, '#2a1c14');
    grad.addColorStop(0.5, '#3b261b');
    grad.addColorStop(1, '#231710');
    wallCtx.fillStyle = grad;
    wallCtx.fillRect(x + 2, 0, 18, 256);

    // Wood grain lines
    wallCtx.strokeStyle = 'rgba(18, 10, 6, 0.35)';
    wallCtx.lineWidth = 1;
    for (let g = 4; g < 18; g += 4) {
      wallCtx.beginPath();
      wallCtx.moveTo(x + g, 0);
      wallCtx.lineTo(x + g + 1, 256);
      wallCtx.stroke();
    }

    wallHCtx.fillStyle = '#e0e0e0';
    wallHCtx.fillRect(x + 2, 0, 18, 256);
    wallRCtx.fillStyle = '#8a8a8a'; // Wood slightly satin compared to matte acoustic felt
    wallRCtx.fillRect(x + 2, 0, 18, 256);
  }

  const wallSlatAlbedo = configureRepeat(wallC, 14, 3, true, aniso);
  const wallSlatNormal = configureRepeat(heightToNormalCanvas(wallH, 3.2), 14, 3, false, aniso);
  const wallSlatRoughness = configureRepeat(wallR, 14, 3, false, aniso);
  allTextures.push(wallSlatAlbedo, wallSlatNormal, wallSlatRoughness);

  // 3. Recliner Leather & Diamond Stitching
  const [leathC, leathCtx] = makeCanvas(256, 256);
  const [leathH, leathHCtx] = makeCanvas(256, 256);
  const [leathR, leathRCtx] = makeCanvas(256, 256);

  leathCtx.fillStyle = '#c8cad4'; // Neutral tintable base for instanced colors
  leathCtx.fillRect(0, 0, 256, 256);
  leathHCtx.fillStyle = '#9e9e9e';
  leathHCtx.fillRect(0, 0, 256, 256);
  leathRCtx.fillStyle = '#7c7c7c';
  leathRCtx.fillRect(0, 0, 256, 256);

  // Leather grain & diamond quilting
  for (let i = 0; i < 3200; i++) {
    const px = (i * 53) % 256;
    const py = (i * 97) % 256;
    const v = 135 + ((i * 19) % 45);
    leathHCtx.fillStyle = `rgb(${v},${v},${v})`;
    leathHCtx.fillRect(px, py, 2, 2);
  }
  leathCtx.strokeStyle = 'rgba(0,0,0,0.22)';
  leathCtx.lineWidth = 2;
  leathHCtx.strokeStyle = '#3c3c3c';
  leathHCtx.lineWidth = 3;
  leathRCtx.strokeStyle = '#b4b4b4';
  leathRCtx.lineWidth = 3;

  for (let i = -256; i < 512; i += 64) {
    for (const ctx of [leathCtx, leathHCtx, leathRCtx]) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 256, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + 256, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
    }
  }

  const leatherAlbedo = configureRepeat(leathC, 2, 2, true, aniso);
  const leatherNormal = configureRepeat(heightToNormalCanvas(leathH, 2.0), 2, 2, false, aniso);
  const leatherRoughness = configureRepeat(leathR, 2, 2, false, aniso);
  allTextures.push(leatherAlbedo, leatherNormal, leatherRoughness);

  // 4. Heavy Pleated Velvet Curtains
  const [velC, velCtx] = makeCanvas(256, 256);
  const [velH, velHCtx] = makeCanvas(256, 256);
  const [velR, velRCtx] = makeCanvas(256, 256);

  for (let x = 0; x < 256; x++) {
    const fold = Math.sin((x / 256) * Math.PI * 12) * 0.5 + 0.5;
    const r = Math.round(62 + fold * 48);
    const g = Math.round(10 + fold * 10);
    const b = Math.round(16 + fold * 14);
    velCtx.fillStyle = `rgb(${r},${g},${b})`;
    velCtx.fillRect(x, 0, 1, 256);

    const hv = Math.round(60 + fold * 165);
    velHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    velHCtx.fillRect(x, 0, 1, 256);

    const rv = Math.round(150 + (1 - fold) * 60);
    velRCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    velRCtx.fillRect(x, 0, 1, 256);
  }

  const velvetAlbedo = configureRepeat(velC, 4, 1, true, aniso);
  const velvetNormal = configureRepeat(heightToNormalCanvas(velH, 3.0), 4, 1, false, aniso);
  const velvetRoughness = configureRepeat(velR, 4, 1, false, aniso);
  allTextures.push(velvetAlbedo, velvetNormal, velvetRoughness);

  // 5. Anisotropic Brushed Metal Normal Map
  const [metalH, metalHCtx] = makeCanvas(128, 128);
  metalHCtx.fillStyle = '#808080';
  metalHCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y++) {
    const v = 110 + ((y * 37) % 36);
    metalHCtx.fillStyle = `rgb(${v},${v},${v})`;
    metalHCtx.fillRect(0, y, 128, 1);
  }
  const brushedMetalNormal = configureRepeat(heightToNormalCanvas(metalH, 1.4), 3, 3, false, aniso);
  allTextures.push(brushedMetalNormal);

  // 6. Dual Baked-Style Architectural Lightmaps (Lights-On warm GI vs Lights-Off cinema spill)
  const [lmOnC, lmOnCtx] = makeCanvas(256, 256);
  const gradOn = lmOnCtx.createRadialGradient(128, 110, 12, 128, 128, 150);
  gradOn.addColorStop(0, '#fff2dc');
  gradOn.addColorStop(0.55, '#c7a47b');
  gradOn.addColorStop(1, '#584b44');
  lmOnCtx.fillStyle = gradOn;
  lmOnCtx.fillRect(0, 0, 256, 256);
  const lightmapOn = configureRepeat(lmOnC, 1, 1, true, aniso);

  const [lmOffC, lmOffCtx] = makeCanvas(256, 256);
  const gradOff = lmOffCtx.createLinearGradient(0, 0, 0, 256);
  gradOff.addColorStop(0, '#0a0d14');
  gradOff.addColorStop(0.55, '#040508');
  gradOff.addColorStop(1, '#010102');
  lmOffCtx.fillStyle = gradOff;
  lmOffCtx.fillRect(0, 0, 256, 256);
  const lightmapOff = configureRepeat(lmOffC, 1, 1, true, aniso);
  allTextures.push(lightmapOn, lightmapOff);

  // 7. Emissive EXIT Sign Texture
  const [exitC, exitCtx] = makeCanvas(256, 96);
  exitCtx.fillStyle = '#041c11';
  exitCtx.fillRect(0, 0, 256, 96);
  exitCtx.strokeStyle = '#10b981';
  exitCtx.lineWidth = 6;
  exitCtx.strokeRect(6, 6, 244, 84);
  exitCtx.fillStyle = '#34d399';
  exitCtx.font = 'bold 54px sans-serif';
  exitCtx.textAlign = 'center';
  exitCtx.textBaseline = 'middle';
  exitCtx.fillText('EXIT', 128, 50);
  const exitSignMap = configureRepeat(exitC, 1, 1, true, aniso);
  exitSignMap.wrapS = THREE.ClampToEdgeWrapping;
  exitSignMap.wrapT = THREE.ClampToEdgeWrapping;
  allTextures.push(exitSignMap);

  // 8. Screen Standby Slate
  const [scrC, scrCtx] = makeCanvas(1024, 512);
  const scrGrad = scrCtx.createLinearGradient(0, 0, 1024, 512);
  scrGrad.addColorStop(0, '#090d16');
  scrGrad.addColorStop(0.5, '#131629');
  scrGrad.addColorStop(1, '#260b12');
  scrCtx.fillStyle = scrGrad;
  scrCtx.fillRect(0, 0, 1024, 512);

  scrCtx.fillStyle = 'rgba(229, 9, 20, 0.14)';
  scrCtx.beginPath();
  scrCtx.arc(512, 240, 190, 0, Math.PI * 2);
  scrCtx.fill();

  scrCtx.fillStyle = '#f5f5f7';
  scrCtx.font = 'bold 56px sans-serif';
  scrCtx.textAlign = 'center';
  scrCtx.fillText(movieTitle.toUpperCase(), 512, 236);
  scrCtx.fillStyle = '#f59e0b';
  scrCtx.font = 'bold 20px sans-serif';
  scrCtx.fillText('ALLFLIX DOLBY VISION · SPATIAL CINEMA', 512, 286);
  scrCtx.fillStyle = '#9aa1b2';
  scrCtx.font = '18px sans-serif';
  scrCtx.fillText('Select any seat in the hall to take your spot', 512, 330);
  const screenStandbyMap = configureRepeat(scrC, 1, 1, true, aniso);
  screenStandbyMap.wrapS = THREE.ClampToEdgeWrapping;
  screenStandbyMap.wrapT = THREE.ClampToEdgeWrapping;
  allTextures.push(screenStandbyMap);

  // 9. Lobby Movie Poster Frame
  const [posC, posCtx] = makeCanvas(256, 384);
  const posGrad = posCtx.createLinearGradient(0, 0, 256, 384);
  posGrad.addColorStop(0, '#1e1b4b');
  posGrad.addColorStop(0.55, '#7f1d1d');
  posGrad.addColorStop(1, '#09090b');
  posCtx.fillStyle = posGrad;
  posCtx.fillRect(0, 0, 256, 384);
  posCtx.fillStyle = '#f59e0b';
  posCtx.beginPath();
  posCtx.arc(128, 150, 56, 0, Math.PI * 2);
  posCtx.fill();
  posCtx.fillStyle = '#09090b';
  posCtx.beginPath();
  posCtx.arc(118, 144, 48, 0, Math.PI * 2);
  posCtx.fill();
  posCtx.fillStyle = '#ffffff';
  posCtx.font = 'bold 20px sans-serif';
  posCtx.textAlign = 'center';
  posCtx.fillText('NOW SHOWING', 128, 256);
  posCtx.fillStyle = '#e5e7eb';
  posCtx.font = 'bold 16px sans-serif';
  posCtx.fillText(movieTitle.slice(0, 20), 128, 288);
  posCtx.fillStyle = '#f59e0b';
  posCtx.font = '12px sans-serif';
  posCtx.fillText('ALLFLIX PREMIERE', 128, 326);
  const posterMap = configureRepeat(posC, 1, 1, true, aniso);
  posterMap.wrapS = THREE.ClampToEdgeWrapping;
  posterMap.wrapT = THREE.ClampToEdgeWrapping;
  allTextures.push(posterMap);

  // 10. Row Letter Step Markers (A - J)
  const rowLetterTextures: Record<string, THREE.CanvasTexture> = {};
  for (const letter of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']) {
    const [rc, rctx] = makeCanvas(64, 64);
    rctx.fillStyle = '#0c0d13';
    rctx.fillRect(0, 0, 64, 64);
    rctx.strokeStyle = '#f59e0b';
    rctx.lineWidth = 4;
    rctx.strokeRect(4, 4, 56, 56);
    rctx.fillStyle = '#fbbf24';
    rctx.font = 'bold 38px sans-serif';
    rctx.textAlign = 'center';
    rctx.textBaseline = 'middle';
    rctx.fillText(letter, 32, 34);
    const rTex = configureRepeat(rc, 1, 1, true, aniso);
    rTex.wrapS = THREE.ClampToEdgeWrapping;
    rTex.wrapT = THREE.ClampToEdgeWrapping;
    rowLetterTextures[letter] = rTex;
    allTextures.push(rTex);
  }

  return {
    carpetAlbedo,
    carpetNormal,
    carpetRoughness,
    wallSlatAlbedo,
    wallSlatNormal,
    wallSlatRoughness,
    leatherAlbedo,
    leatherNormal,
    leatherRoughness,
    velvetAlbedo,
    velvetNormal,
    velvetRoughness,
    brushedMetalNormal,
    lightmapOn,
    lightmapOff,
    exitSignMap,
    screenStandbyMap,
    posterMap,
    rowLetterTextures,
    dispose: () => {
      for (const tex of allTextures) {
        tex.dispose();
      }
    },
  };
}
