import * as THREE from 'three/webgpu';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Woven pro-wrestling canvas mat in authentic broadcast matte slate-canvas grey
 * with center championship medallion, stitched seams, rosin dust, and boot scuffs.
 */
export function createRingMatTextures(): PBRTextureSet {
  const size = 1024;
  const [albedoC, ctx] = makeCanvas(size, size);
  const [bumpC, bctx] = makeCanvas(size, size);
  const [roughC, rctx] = makeCanvas(size, size);
  const rand = seededRand(4207);

  // Realistic broadcast matte canvas grey (doesn't blow out under strong stadium spotlights)
  ctx.fillStyle = '#8b8e92';
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  rctx.fillStyle = '#d8d8d8';
  rctx.fillRect(0, 0, size, size);

  // Heavy canvas duck-cloth weave micro-texture
  for (let y = 0; y < size; y += 3) {
    const v = Math.floor(136 + (rand() - 0.5) * 16);
    ctx.fillStyle = `rgba(${v},${v},${v + 2},0.28)`;
    ctx.fillRect(0, y, size, 1);

    const bv = Math.floor(128 + (rand() - 0.5) * 44);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 3) {
    const v = Math.floor(140 + (rand() - 0.5) * 14);
    ctx.fillStyle = `rgba(${v},${v},${v + 2},0.22)`;
    ctx.fillRect(x, 0, 1, size);

    const bv = Math.floor(128 + (rand() - 0.5) * 38);
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.5)`;
    bctx.fillRect(x, 0, 1, size);
  }

  // Subtle stitched canvas panel seams & wrinkle lines
  ctx.strokeStyle = 'rgba(42,44,48,0.28)';
  ctx.lineWidth = 3;
  bctx.strokeStyle = '#383838';
  bctx.lineWidth = 4;
  for (const offset of [size * 0.25, size * 0.5, size * 0.75]) {
    ctx.beginPath();
    ctx.moveTo(0, offset);
    ctx.lineTo(size, offset);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(0, offset);
    bctx.lineTo(size, offset);
    bctx.stroke();
  }

  // Outer perimeter ring border stripes
  const pad = 40;
  ctx.strokeStyle = '#14151a';
  ctx.lineWidth = 22;
  ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 7;
  ctx.strokeRect(pad + 20, pad + 20, size - (pad + 20) * 2, size - (pad + 20) * 2);

  // Center Championship Logo Medallion
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);

  ctx.beginPath();
  ctx.arc(0, 0, 182, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(18, 20, 25, 0.9)';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#c89b3c';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 148, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#b91c1c';
  ctx.stroke();

  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = (i * Math.PI) / 5 - Math.PI / 2;
    const rad = i % 2 === 0 ? 74 : 32;
    const px = Math.cos(ang) * rad;
    const py = Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#c89b3c';
  ctx.fill();

  ctx.fillStyle = '#eceae4';
  ctx.font = '900 44px Impact, "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('IRON RING', 0, -96);
  ctx.font = '700 25px Impact, "Arial Black", sans-serif';
  ctx.fillStyle = '#e5b84b';
  ctx.fillText('WORLD CHAMPIONSHIP', 0, 102);

  // Subtle satin print on logo
  rctx.beginPath();
  rctx.arc(cx, cy, 182, 0, Math.PI * 2);
  rctx.fillStyle = '#929292';
  rctx.fill();
  ctx.restore();

  // Heavy lived-in boot scuffs, chalk marks, and sweat blotches
  for (let i = 0; i < 260; i++) {
    const x = 80 + rand() * (size - 160);
    const y = 80 + rand() * (size - 160);
    const rx = 8 + rand() * 38;
    const ry = 2 + rand() * 9;
    const rot = rand() * Math.PI;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle =
      rand() > 0.38
        ? `rgba(28, 28, 32, ${0.06 + rand() * 0.1})`
        : `rgba(215, 218, 222, ${0.05 + rand() * 0.08})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (rand() > 0.7) {
      rctx.fillStyle = `rgba(115, 115, 115, ${0.28 + rand() * 0.35})`;
      rctx.beginPath();
      rctx.arc(x, y, 8 + rand() * 22, 0, Math.PI * 2);
      rctx.fill();
    }
  }

  // Edge vignette under ring ropes
  const grad = ctx.createRadialGradient(cx, cy, size * 0.24, cx, cy, size * 0.7);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.anisotropy = 4;

  return { map, bumpMap, roughnessMap };
}

/**
 * Photorealistic cylindrical torso skin PBR map with anatomical ambient occlusion
 * for pectorals, clavicles, sternum cleft, 6-pack abs, serratus ribs, pores, and subtle chest hair.
 */
export function createTorsoSkinTextures(options: {
  baseHex: string;
  shadowHex: string;
  seed: number;
  withChestHair?: boolean;
  withTattoo?: boolean;
}): PBRTextureSet {
  const size = 512;
  const [albedoC, ctx] = makeCanvas(size, size);
  const [bumpC, bctx] = makeCanvas(size, size);
  const [roughC, rctx] = makeCanvas(size, size);
  const rand = seededRand(options.seed);

  ctx.fillStyle = options.baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#a8a8a8';
  rctx.fillRect(0, 0, size, size);

  // Subtle subsurface mottling & realistic skin pores
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 3 + rand() * 20;
    ctx.fillStyle =
      rand() > 0.5
        ? `rgba(175, 82, 62, ${0.025 + rand() * 0.04})`
        : `rgba(74, 46, 34, ${0.025 + rand() * 0.045})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 8500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(105 + rand() * 46);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, 2, 2);
    const rv = Math.floor(130 + rand() * 65);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, 2, 2);
  }

  // CylinderGeometry UV: u=0.5 is front (+Z), v=0 is top (collar), v=1 is bottom (waist)
  const frontX = size * 0.5;

  const paintShadowEllipse = (cx: number, cy: number, rx: number, ry: number, alpha: number, rot = 0) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
    g.addColorStop(0, `rgba(68, 34, 22, ${alpha})`);
    g.addColorStop(1, 'rgba(68, 34, 22, 0)');
    ctx.fillStyle = g;
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Clavicle / collarbone shading
  paintShadowEllipse(frontX - 44, size * 0.11, 38, 8, 0.24, -0.15);
  paintShadowEllipse(frontX + 44, size * 0.11, 38, 8, 0.24, 0.15);

  // Under-pectoral muscular shadow folds + central sternum cleft
  paintShadowEllipse(frontX - 48, size * 0.38, 44, 14, 0.34, 0.08);
  paintShadowEllipse(frontX + 48, size * 0.38, 44, 14, 0.34, -0.08);
  paintShadowEllipse(frontX, size * 0.28, 12, 48, 0.28);

  // Subtle realistic nipples / areolae placement on lower outer pecs
  for (const side of [-1, 1]) {
    const nx = frontX + side * 54;
    const ny = size * 0.335;
    const ng = ctx.createRadialGradient(nx, ny, 1, nx, ny, 7);
    ng.addColorStop(0, 'rgba(110, 62, 50, 0.55)');
    ng.addColorStop(1, 'rgba(110, 62, 50, 0)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(nx, ny, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sculpted Abdominal Linea Alba & 6-pack horizontal shadow lines
  paintShadowEllipse(frontX, size * 0.68, 8, 95, 0.26);
  for (const rowY of [0.49, 0.62, 0.75]) {
    paintShadowEllipse(frontX - 24, size * rowY, 22, 7, 0.22);
    paintShadowEllipse(frontX + 24, size * rowY, 22, 7, 0.22);
  }
  // Oblique V-lines & rib serratus shadows
  paintShadowEllipse(frontX - 66, size * 0.62, 20, 62, 0.24, 0.15);
  paintShadowEllipse(frontX + 66, size * 0.62, 20, 62, 0.24, -0.15);

  // Subtle athletic chest hair for Heavyweight Powerhouse
  if (options.withChestHair) {
    ctx.strokeStyle = 'rgba(32, 24, 18, 0.28)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 420; i++) {
      const spreadX = (rand() - 0.5) * 125;
      const y = size * (0.2 + rand() * 0.34);
      if (Math.abs(spreadX) > 48 && y > size * 0.38) continue;
      const hx = frontX + spreadX;
      ctx.beginPath();
      ctx.moveTo(hx, y);
      ctx.lineTo(hx + (rand() - 0.5) * 5, y + 3 + rand() * 5);
      ctx.stroke();
    }
  }

  // Optional chest/shoulder tribal ink
  if (options.withTattoo) {
    ctx.save();
    ctx.strokeStyle = 'rgba(20, 24, 28, 0.68)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(frontX + 22, size * 0.22);
    ctx.quadraticCurveTo(frontX + 75, size * 0.16, frontX + 125, size * 0.3);
    ctx.moveTo(frontX + 32, size * 0.29);
    ctx.quadraticCurveTo(frontX + 82, size * 0.24, frontX + 132, size * 0.38);
    ctx.stroke();
    ctx.restore();
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bumpC);
  const roughnessMap = new THREE.CanvasTexture(roughC);
  return { map, bumpMap, roughnessMap };
}

/**
 * Photorealistic UV-mapped Human Wrestler Face Texture (for SphereGeometry rotated -PI/2 so U=0.5 faces +Z).
 * Draws shaded eye sockets, realistic eyebrows, dark-lashed irises, nose bridge shadow,
 * cheekbones, stern mouth/lips, natural 5-o'clock beard stubble, and cropped hairline fade!
 */
export function createFaceTextures(options: {
  baseHex: string;
  shadowHex: string;
  hairHex: string;
  eyeHex: string;
  beardStyle: 'stubble' | 'full_trim' | 'clean';
  seed: number;
}): PBRTextureSet {
  const size = 512;
  const [albedoC, ctx] = makeCanvas(size, size);
  const [bumpC, bctx] = makeCanvas(size, size);
  const [roughC, rctx] = makeCanvas(size, size);
  const rand = seededRand(options.seed);

  // Base warm human complexion
  ctx.fillStyle = options.baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#b4b4b4';
  rctx.fillRect(0, 0, size, size);

  // Skin pores & natural tonal warmth
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle =
      rand() > 0.5
        ? `rgba(178, 86, 66, ${0.025 + rand() * 0.035})`
        : `rgba(82, 52, 38, ${0.025 + rand() * 0.035})`;
    ctx.beginPath();
    ctx.arc(x, y, 4 + rand() * 18, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 6000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(112 + rand() * 34);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, 2, 2);
  }

  const cx = size * 0.5; // Front center of face (SphereGeometry rotated Y by -PI/2 maps u=0.5 to +Z!)

  // 1. Hair crown & sideburns (top of sphere v=0..0.32, back of head u < 0.25 or u > 0.75)
  ctx.fillStyle = options.hairHex;
  // Back & top scalp coverage
  ctx.fillRect(0, 0, size, size * 0.24);
  ctx.fillRect(0, size * 0.24, size * 0.3, size * 0.44);
  ctx.fillRect(size * 0.7, size * 0.24, size * 0.3, size * 0.44);

  // Natural jagged masculine hairline across forehead (u = 0.30..0.70)
  ctx.beginPath();
  ctx.moveTo(size * 0.28, size * 0.33);
  ctx.quadraticCurveTo(cx, size * 0.23, size * 0.72, size * 0.33);
  ctx.lineTo(size * 0.72, 0);
  ctx.lineTo(size * 0.28, 0);
  ctx.closePath();
  ctx.fill();

  // Hair texture strands & matte hair roughness
  rctx.fillStyle = '#e5e5e5';
  rctx.fillRect(0, 0, size, size * 0.25);

  // 2. Forehead tension creases & brow shadow
  ctx.strokeStyle = 'rgba(68, 38, 26, 0.24)';
  ctx.lineWidth = 2;
  for (const fy of [0.34, 0.365]) {
    ctx.beginPath();
    ctx.moveTo(cx - 32, size * fy);
    ctx.quadraticCurveTo(cx, size * (fy + 0.01), cx + 32, size * fy);
    ctx.stroke();
  }

  // 3. Deep shaded eye sockets (creates intense gritty realism under overhead stadium light!)
  for (const side of [-1, 1]) {
    const ex = cx + side * 34;
    const ey = size * 0.485;
    const sockGrad = ctx.createRadialGradient(ex, ey, 4, ex, ey, 28);
    sockGrad.addColorStop(0, 'rgba(42, 22, 16, 0.56)');
    sockGrad.addColorStop(0.65, 'rgba(65, 35, 24, 0.24)');
    sockGrad.addColorStop(1, 'rgba(65, 35, 24, 0)');
    ctx.fillStyle = sockGrad;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 26, 17, 0, 0, Math.PI * 2);
    ctx.fill();

    // Realistic almond eye shape (dark upper eyelid crease + muted natural sclera + detailed iris!)
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ex, ey + 2, 13, 6.2, side * -0.08, 0, Math.PI * 2);
    ctx.fillStyle = '#ddd7ce'; // Natural muted sclera (never neon white!)
    ctx.fill();
    ctx.clip();

    // Iris
    ctx.beginPath();
    ctx.arc(ex, ey + 1.5, 5.4, 0, Math.PI * 2);
    ctx.fillStyle = options.eyeHex;
    ctx.fill();

    // Pupil
    ctx.beginPath();
    ctx.arc(ex, ey + 1.5, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#09090b';
    ctx.fill();

    // Tiny crisp stadium spotlight catchlight in eye!
    ctx.beginPath();
    ctx.arc(ex + 1.8, ey - 0.5, 1.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
    ctx.restore();

    // Dark upper lash line & eyelid shadow
    ctx.strokeStyle = 'rgba(22, 14, 12, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ex - 14, ey + 2);
    ctx.quadraticCurveTo(ex, ey - 5.5, ex + 14, ey + 2);
    ctx.stroke();

    // Fierce furrowed dark eyebrows
    ctx.strokeStyle = options.hairHex;
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - side * 16, ey - 9);
    ctx.quadraticCurveTo(ex, ey - 15, ex + side * 17, ey - 12);
    ctx.stroke();
  }

  // 4. Nose bridge highlight, side shadows & nostrils
  const noseShadowL = ctx.createLinearGradient(cx - 18, 0, cx, 0);
  noseShadowL.addColorStop(0, 'rgba(65,35,24,0)');
  noseShadowL.addColorStop(0.7, 'rgba(65,35,24,0.22)');
  noseShadowL.addColorStop(1, 'rgba(255,220,195,0.12)');
  ctx.fillStyle = noseShadowL;
  ctx.fillRect(cx - 18, size * 0.48, 18, size * 0.12);

  const noseShadowR = ctx.createLinearGradient(cx, 0, cx + 18, 0);
  noseShadowR.addColorStop(0, 'rgba(255,220,195,0.12)');
  noseShadowR.addColorStop(0.3, 'rgba(65,35,24,0.22)');
  noseShadowR.addColorStop(1, 'rgba(65,35,24,0)');
  ctx.fillStyle = noseShadowR;
  ctx.fillRect(cx, size * 0.48, 18, size * 0.12);

  // Subtle nostrils under nose tip
  ctx.fillStyle = 'rgba(42, 20, 16, 0.58)';
  ctx.beginPath();
  ctx.ellipse(cx - 7, size * 0.605, 4.5, 2.5, 0.2, 0, Math.PI * 2);
  ctx.ellipse(cx + 7, size * 0.605, 4.5, 2.5, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // 5. Cheekbone & nasolabial fold contour shadows
  for (const side of [-1, 1]) {
    ctx.strokeStyle = 'rgba(66, 36, 26, 0.25)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + side * 18, size * 0.59);
    ctx.quadraticCurveTo(cx + side * 32, size * 0.66, cx + side * 26, size * 0.74);
    ctx.stroke();
  }

  // 6. Natural trimmed beard / heavy 5-o'clock stubble painted seamlessly onto jawline
  if (options.beardStyle !== 'clean') {
    const beardDensity = options.beardStyle === 'full_trim' ? 0.62 : 0.3;
    const jawGrad = ctx.createRadialGradient(cx, size * 0.74, 16, cx, size * 0.74, 86);
    jawGrad.addColorStop(0, `rgba(26, 20, 17, ${beardDensity})`);
    jawGrad.addColorStop(0.75, `rgba(26, 20, 17, ${beardDensity * 0.65})`);
    jawGrad.addColorStop(1, 'rgba(26, 20, 17, 0)');
    ctx.fillStyle = jawGrad;
    ctx.beginPath();
    ctx.ellipse(cx, size * 0.74, 84, 58, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fine stubble hair grain in albedo & bump
    for (let i = 0; i < (options.beardStyle === 'full_trim' ? 2800 : 1200); i++) {
      const angle = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand());
      const bx = cx + Math.cos(angle) * dist * 76;
      const by = size * 0.735 + Math.sin(angle) * dist * 46;
      // Leave small mouth lip zone clear
      if (Math.abs(bx - cx) < 22 && Math.abs(by - size * 0.685) < 9) continue;
      ctx.fillStyle = `rgba(20, 15, 12, ${0.22 + rand() * 0.42})`;
      ctx.fillRect(bx, by, 1.8, 3);
      bctx.fillStyle = 'rgb(168,168,168)';
      bctx.fillRect(bx, by, 2, 2);
    }
  }

  // 7. Stern realistic wrestler mouth & lips
  ctx.fillStyle = 'rgba(138, 72, 64, 0.72)';
  ctx.beginPath();
  ctx.ellipse(cx, size * 0.685, 22, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(34, 14, 12, 0.85)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - 21, size * 0.686);
  ctx.quadraticCurveTo(cx, size * 0.678, cx + 21, size * 0.686);
  ctx.stroke();

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bumpC);
  const roughnessMap = new THREE.CanvasTexture(roughC);
  return { map, bumpMap, roughnessMap };
}

/**
 * Realistic human limb skin PBR maps with micro-pores, subtle vasculature,
 * warm tonal variation, fine arm hair, and optional tribal ink.
 */
export function createSkinTextures(options: {
  baseHex: string;
  shadowHex: string;
  seed: number;
  withTattoo?: boolean;
}): PBRTextureSet {
  const size = 512;
  const [albedoC, ctx] = makeCanvas(size, size);
  const [bumpC, bctx] = makeCanvas(size, size);
  const [roughC, rctx] = makeCanvas(size, size);
  const rand = seededRand(options.seed);

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, options.baseHex);
  grad.addColorStop(0.5, options.shadowHex);
  grad.addColorStop(1, options.baseHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  rctx.fillStyle = '#b0b0b0';
  rctx.fillRect(0, 0, size, size);

  // Subtle mottled skin melanin / hemoglobin patches
  for (let i = 0; i < 480; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 24;
    const warm = rand() > 0.5;
    ctx.fillStyle = warm
      ? `rgba(182, 88, 68, ${0.025 + rand() * 0.045})`
      : `rgba(78, 50, 38, ${0.025 + rand() * 0.045})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine skin pores & subtle muscle striation shading
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(108 + rand() * 40);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, 2, 2);

    const rv = Math.floor(135 + rand() * 65);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, 2, 2);
  }

  // Subtle anatomical forearm/bicep veins
  ctx.strokeStyle = 'rgba(66, 92, 114, 0.17)';
  bctx.strokeStyle = 'rgba(185, 185, 185, 0.4)';
  for (let v = 0; v < 14; v++) {
    let vx = rand() * size;
    let vy = rand() * size;
    ctx.lineWidth = 1.6 + rand() * 1.9;
    bctx.lineWidth = ctx.lineWidth + 1.2;
    ctx.beginPath();
    bctx.beginPath();
    ctx.moveTo(vx, vy);
    bctx.moveTo(vx, vy);
    for (let s = 0; s < 7; s++) {
      vx += (rand() - 0.5) * 40;
      vy += 20 + rand() * 35;
      ctx.lineTo(vx, vy);
      bctx.lineTo(vx, vy);
    }
    ctx.stroke();
    bctx.stroke();
  }

  // Optional tribal tattoo sleeve
  if (options.withTattoo) {
    ctx.save();
    ctx.strokeStyle = 'rgba(18, 22, 26, 0.72)';
    ctx.fillStyle = 'rgba(18, 22, 26, 0.65)';
    ctx.lineWidth = 7;
    for (let b = 0; b < 3; b++) {
      const by = size * (0.28 + b * 0.18);
      ctx.beginPath();
      for (let x = 0; x <= size; x += 32) {
        const wave = Math.sin((x / size) * Math.PI * 8 + b) * 18;
        if (x === 0) ctx.moveTo(x, by + wave);
        else ctx.lineTo(x, by + wave);
      }
      ctx.stroke();
    }
    for (let x = 24; x < size; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, size * 0.25);
      ctx.lineTo(x + 22, size * 0.42);
      ctx.lineTo(x - 10, size * 0.44);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap, roughnessMap };
}

/**
 * Athletic white wrist tape with overlapping diagonal cloth strips.
 */
export function createWristTapeTextures(): PBRTextureSet {
  const size = 256;
  const [albedoC, ctx] = makeCanvas(size, size);
  const [bumpC, bctx] = makeCanvas(size, size);
  const [roughC, rctx] = makeCanvas(size, size);
  const rand = seededRand(881);

  ctx.fillStyle = '#dcd9d0';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#e0e0e0';
  rctx.fillRect(0, 0, size, size);

  for (let i = -size; i < size * 2; i += 28) {
    ctx.strokeStyle = 'rgba(95, 88, 78, 0.42)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i + 46);
    ctx.stroke();

    bctx.strokeStyle = '#383838';
    bctx.lineWidth = 4;
    bctx.beginPath();
    ctx.moveTo(0, i);
    bctx.lineTo(size, i + 46);
    bctx.stroke();

    bctx.strokeStyle = '#bcbcbc';
    bctx.lineWidth = 3;
    bctx.beginPath();
    bctx.moveTo(0, i + 4);
    bctx.lineTo(size, i + 50);
    bctx.stroke();
  }

  for (let i = 0; i < 1800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = `rgba(80, 74, 65, ${rand() * 0.1})`;
    ctx.fillRect(x, y, 2, 1);
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap, roughnessMap };
}

/**
 * Pebbled leather texture for boots, knee pads, turnbuckles, and MMA gloves.
 */
export function createLeatherTextures(baseHex = '#191a1f', accentHex = '#c89b3c'): PBRTextureSet {
  const size = 256;
  const [albedoC, ctx] = makeCanvas(size, size);
  const [bumpC, bctx] = makeCanvas(size, size);
  const [roughC, rctx] = makeCanvas(size, size);
  const rand = seededRand(1337);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#7c7c7c';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#888888';
  rctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.5 + rand() * 3.5;
    const shade = Math.floor(90 + rand() * 80);
    bctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();

    const rShade = Math.floor(95 + rand() * 75);
    rctx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
    rctx.beginPath();
    rctx.arc(x, y, r, 0, Math.PI * 2);
    rctx.fill();
  }

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3.5;
  ctx.setLineDash([7, 5]);
  ctx.strokeRect(10, 10, size - 20, size - 20);

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap, roughnessMap };
}

/**
 * Stitched Mexican Luchador mask texture with golden lightning trims and recessed realistic eyes.
 */
export function createLuchadorMaskTexture(): THREE.CanvasTexture {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#92141a';
  ctx.fillRect(0, 0, size, size);

  // Fine athletic satin weave
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  for (let y = 0; y < size; y += 4) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Gold embroidered forehead lightning crest
  ctx.fillStyle = '#e5b84b';
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.17);
  ctx.lineTo(size * 0.58, size * 0.34);
  ctx.lineTo(size * 0.52, size * 0.34);
  ctx.lineTo(size * 0.56, size * 0.47);
  ctx.lineTo(size * 0.44, size * 0.32);
  ctx.lineTo(size * 0.49, size * 0.32);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Eye cutouts with realistic shadowed human eyes inside
  for (const side of [-1, 1]) {
    const ex = size * 0.5 + side * 36;
    const ey = size * 0.49;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 22, 13, side * -0.1, 0, Math.PI * 2);
    ctx.fillStyle = '#8b573b';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#e5b84b';
    ctx.stroke();

    // Natural eye inside cutout
    ctx.beginPath();
    ctx.ellipse(ex, ey, 11, 5.5, side * -0.06, 0, Math.PI * 2);
    ctx.fillStyle = '#d8d2ca';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#1e1410';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 1.5, ey - 1, 1.2, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
  }

  // Mouth cutout with chin skin & stern lips
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.685, 34, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#b47a56';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#e5b84b';
  ctx.stroke();

  ctx.strokeStyle = 'rgba(42,16,14,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(size * 0.5 - 18, size * 0.686);
  ctx.lineTo(size * 0.5 + 18, size * 0.686);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dynamic LED Titantron & Ring Apron broadcast display controller.
 */
export class ArenaLEDController {
  public readonly titantronTexture: THREE.CanvasTexture;
  public readonly apronTexture: THREE.CanvasTexture;

  private readonly tCanvas: HTMLCanvasElement;
  private readonly tCtx: CanvasRenderingContext2D;
  private readonly aCanvas: HTMLCanvasElement;
  private readonly aCtx: CanvasRenderingContext2D;

  private headline = 'IRON RING';
  private subline = 'WORLD HEAVYWEIGHT MAIN EVENT';
  private accent = '#dc2626';
  private secondary = '#e5b84b';
  private pulseTime = 0;
  private lastDraw = 0;

  constructor() {
    [this.tCanvas, this.tCtx] = makeCanvas(1024, 512);
    [this.aCanvas, this.aCtx] = makeCanvas(1024, 256);

    this.titantronTexture = new THREE.CanvasTexture(this.tCanvas);
    this.titantronTexture.colorSpace = THREE.SRGBColorSpace;

    this.apronTexture = new THREE.CanvasTexture(this.aCanvas);
    this.apronTexture.colorSpace = THREE.SRGBColorSpace;

    this.redraw(0);
  }

  public setBanner(headline: string, subline: string, accent = '#dc2626', secondary = '#e5b84b'): void {
    this.headline = headline;
    this.subline = subline;
    this.accent = accent;
    this.secondary = secondary;
    this.redraw(this.pulseTime);
  }

  public update(elapsed: number): void {
    this.pulseTime = elapsed;
    if (elapsed - this.lastDraw > 0.066) {
      this.lastDraw = elapsed;
      this.redraw(elapsed);
    }
  }

  private redraw(t: number): void {
    this.drawTitantron(t);
    this.drawApron(t);
    this.titantronTexture.needsUpdate = true;
    this.apronTexture.needsUpdate = true;
  }

  private drawTitantron(t: number): void {
    const ctx = this.tCtx;
    const w = this.tCanvas.width;
    const h = this.tCanvas.height;

    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#09090d');
    bg.addColorStop(0.5, '#171115');
    bg.addColorStop(1, '#09090d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (let i = -2; i < 8; i++) {
      const offset = ((t * 140 + i * 190) % (w + 300)) - 150;
      const g = ctx.createLinearGradient(offset, 0, offset + 120, h);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, `${this.accent}66`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + 110, 0);
      ctx.lineTo(offset - 70, h);
      ctx.lineTo(offset - 180, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.fillStyle = this.accent;
    ctx.fillRect(0, 0, w, 16);
    ctx.fillRect(0, h - 16, w, 16);
    ctx.fillStyle = this.secondary;
    ctx.fillRect(0, 18, w, 5);
    ctx.fillRect(0, h - 23, w, 5);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.shadowColor = this.accent;
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 128px Impact, "Arial Black", sans-serif';
    ctx.fillText(this.headline, w / 2, h * 0.45);

    ctx.shadowBlur = 10;
    ctx.fillStyle = this.secondary;
    ctx.font = '700 40px Impact, "Arial Black", sans-serif';
    ctx.fillText(this.subline, w / 2, h * 0.72);
    ctx.shadowBlur = 0;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    for (let y = 0; y < h; y += 6) {
      ctx.fillRect(0, y, w, 2);
    }
  }

  private drawApron(t: number): void {
    const ctx = this.aCtx;
    const w = this.aCanvas.width;
    const h = this.aCanvas.height;

    ctx.fillStyle = '#0d0d11';
    ctx.fillRect(0, 0, w, h);

    const shift = (t * 160) % 128;
    ctx.fillStyle = `${this.accent}55`;
    for (let x = -128; x < w + 128; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x + shift, 0);
      ctx.lineTo(x + shift + 52, 0);
      ctx.lineTo(x + shift + 16, h);
      ctx.lineTo(x + shift - 36, h);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = this.accent;
    ctx.fillRect(0, 0, w, 14);
    ctx.fillStyle = this.secondary;
    ctx.fillRect(0, h - 12, w, 12);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8f8f8';
    ctx.font = '900 84px Impact, "Arial Black", sans-serif';
    ctx.fillText(this.headline, w / 2, h * 0.48);

    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < h; y += 5) {
      ctx.fillRect(0, y, w, 2);
    }
  }
}
