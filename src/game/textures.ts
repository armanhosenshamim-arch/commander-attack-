import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random helper for crisp procedural grain
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export interface TacticalTextureBank {
  terrain: THREE.CanvasTexture;
  terrainRoughness: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  concreteDark: THREE.CanvasTexture;
  corrugatedSteel: THREE.CanvasTexture;
  sandbag: THREE.CanvasTexture;
  camoUniform: THREE.CanvasTexture;
  enemyCamo: THREE.CanvasTexture;
  helipad: THREE.CanvasTexture;
  crateWood: THREE.CanvasTexture;
  chainLink: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createTacticalTextures(maxAnisotropy: number): TacticalTextureBank {
  const aniso = Math.min(maxAnisotropy || 2, 4);
  const created: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    created.push(t);
    return t;
  };

  // 1. Natural dry-alpine / scrubland terrain texture
  const [tCanvas, tCtx] = createCanvas(512, 512);
  tCtx.fillStyle = '#474c39';
  tCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    const x = hash2(i, 1) * 512;
    const y = hash2(i, 2) * 512;
    const r = 2 + hash2(i, 3) * 10;
    const v = hash2(i, 4);
    tCtx.fillStyle =
      v > 0.65
        ? 'rgba(89, 86, 62, 0.28)'
        : v > 0.3
          ? 'rgba(55, 63, 41, 0.32)'
          : 'rgba(34, 38, 27, 0.25)';
    tCtx.beginPath();
    tCtx.arc(x, y, r, 0, Math.PI * 2);
    tCtx.fill();
  }
  // Fine grass & pebble flecks
  for (let i = 0; i < 3500; i++) {
    const x = hash2(i + 900, 5) * 512;
    const y = hash2(i + 900, 6) * 512;
    tCtx.fillStyle = hash2(i, 7) > 0.5 ? 'rgba(115, 108, 78, 0.25)' : 'rgba(28, 32, 22, 0.3)';
    tCtx.fillRect(x, y, 2, 2);
  }
  const terrain = track(finalizeColorTexture(tCanvas, aniso, 32, 32));

  // Terrain roughness variation
  const [trCanvas, trCtx] = createCanvas(256, 256);
  trCtx.fillStyle = '#d8d8d8';
  trCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const g = 185 + Math.floor(hash2(i, 11) * 65);
    trCtx.fillStyle = `rgb(${g},${g},${g})`;
    trCtx.fillRect(hash2(i, 12) * 256, hash2(i, 13) * 256, 4, 4);
  }
  const terrainRoughness = track(finalizeDataTexture(trCanvas, aniso, 28, 28));

  // 2. Worn Asphalt Road Texture
  const [aCanvas, aCtx] = createCanvas(512, 512);
  aCtx.fillStyle = '#2d3033';
  aCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 7000; i++) {
    const shade = 34 + Math.floor(hash2(i, 21) * 28);
    aCtx.fillStyle = `rgba(${shade},${shade + 1},${shade + 2},0.45)`;
    aCtx.fillRect(hash2(i, 22) * 512, hash2(i, 23) * 512, 2, 2);
  }
  // Tire tracks
  aCtx.fillStyle = 'rgba(20, 22, 24, 0.22)';
  aCtx.fillRect(120, 0, 56, 512);
  aCtx.fillRect(336, 0, 56, 512);
  // Subtle dashed center line
  aCtx.fillStyle = 'rgba(186, 168, 108, 0.55)';
  for (let y = 20; y < 512; y += 96) {
    aCtx.fillRect(251, y, 10, 48);
  }
  const asphalt = track(finalizeColorTexture(aCanvas, aniso, 1, 14));

  // 3. Weathered Reinforced Concrete
  const [cCanvas, cCtx] = createCanvas(512, 512);
  cCtx.fillStyle = '#7c7e78';
  cCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4500; i++) {
    const v = 96 + Math.floor(hash2(i, 31) * 48);
    cCtx.fillStyle = `rgba(${v},${v},${v - 3},0.22)`;
    cCtx.fillRect(hash2(i, 32) * 512, hash2(i, 33) * 512, 4, 4);
  }
  // Panel seam lines & tie-rod holes
  cCtx.strokeStyle = 'rgba(42, 44, 41, 0.5)';
  cCtx.lineWidth = 2;
  for (let y = 0; y < 512; y += 128) {
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.lineTo(512, y);
    cCtx.stroke();
  }
  for (let x = 0; x < 512; x += 256) {
    cCtx.beginPath();
    cCtx.moveTo(x, 0);
    cCtx.lineTo(x, 512);
    cCtx.stroke();
  }
  // Weathering streaks near seams
  const grad = cCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, 'rgba(30,32,28,0.22)');
  grad.addColorStop(0.2, 'rgba(30,32,28,0.0)');
  grad.addColorStop(0.85, 'rgba(28,30,24,0.0)');
  grad.addColorStop(1, 'rgba(26,28,22,0.32)');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, 512, 512);
  const concrete = track(finalizeColorTexture(cCanvas, aniso, 2, 2));

  // 4. Darker Bunker Concrete
  const [cdCanvas, cdCtx] = createCanvas(512, 512);
  cdCtx.drawImage(cCanvas, 0, 0);
  cdCtx.fillStyle = 'rgba(22, 26, 24, 0.36)';
  cdCtx.fillRect(0, 0, 512, 512);
  const concreteDark = track(finalizeColorTexture(cdCanvas, aniso, 2, 2));

  // 5. Corrugated Military Steel (Warehouses / Hangars)
  const [sCanvas, sCtx] = createCanvas(512, 512);
  sCtx.fillStyle = '#505852';
  sCtx.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 16) {
    sCtx.fillStyle = 'rgba(255,255,255,0.07)';
    sCtx.fillRect(x, 0, 6, 512);
    sCtx.fillStyle = 'rgba(12,15,14,0.25)';
    sCtx.fillRect(x + 8, 0, 6, 512);
  }
  // Horizontal sheet seams & rust spots
  sCtx.fillStyle = 'rgba(25, 28, 25, 0.45)';
  sCtx.fillRect(0, 254, 512, 4);
  for (let i = 0; i < 60; i++) {
    sCtx.fillStyle = 'rgba(98, 62, 38, 0.16)';
    sCtx.fillRect(hash2(i, 41) * 512, hash2(i, 42) * 512, 12, 24);
  }
  const corrugatedSteel = track(finalizeColorTexture(sCanvas, aniso, 4, 2));

  // 6. Burlap Sandbag Texture
  const [sbCanvas, sbCtx] = createCanvas(256, 256);
  sbCtx.fillStyle = '#8d7d5e';
  sbCtx.fillRect(0, 0, 256, 256);
  sbCtx.strokeStyle = 'rgba(58, 49, 34, 0.32)';
  sbCtx.lineWidth = 1;
  for (let i = 0; i < 256; i += 4) {
    sbCtx.beginPath();
    sbCtx.moveTo(i, 0);
    sbCtx.lineTo(i, 256);
    sbCtx.stroke();
    sbCtx.beginPath();
    sbCtx.moveTo(0, i);
    sbCtx.lineTo(256, i);
    sbCtx.stroke();
  }
  const sandbag = track(finalizeColorTexture(sbCanvas, aniso, 2, 2));

  // 7. Player Special-Ops Multicam Uniform Texture
  const [cuCanvas, cuCtx] = createCanvas(256, 256);
  cuCtx.fillStyle = '#3d4534';
  cuCtx.fillRect(0, 0, 256, 256);
  const camoPalette = ['#2b3124', '#585f46', '#6c6650', '#23261f', '#4a523e'];
  for (let i = 0; i < 280; i++) {
    cuCtx.fillStyle = camoPalette[i % camoPalette.length];
    const x = hash2(i, 61) * 256;
    const y = hash2(i, 62) * 256;
    const w = 8 + hash2(i, 63) * 24;
    const h = 6 + hash2(i, 64) * 16;
    cuCtx.beginPath();
    cuCtx.ellipse(x, y, w * 0.5, h * 0.5, hash2(i, 65) * Math.PI, 0, Math.PI * 2);
    cuCtx.fill();
  }
  const camoUniform = track(finalizeColorTexture(cuCanvas, aniso, 2, 2));

  // 8. Enemy Garrison Tactical Olive/Slate Camo
  const [ecCanvas, ecCtx] = createCanvas(256, 256);
  ecCtx.fillStyle = '#353937';
  ecCtx.fillRect(0, 0, 256, 256);
  const enemyPalette = ['#242826', '#4a4f49', '#5a5548', '#1d201f'];
  for (let i = 0; i < 240; i++) {
    ecCtx.fillStyle = enemyPalette[i % enemyPalette.length];
    const x = hash2(i + 500, 71) * 256;
    const y = hash2(i + 500, 72) * 256;
    ecCtx.fillRect(x, y, 10 + hash2(i, 73) * 18, 6 + hash2(i, 74) * 12);
  }
  const enemyCamo = track(finalizeColorTexture(ecCanvas, aniso, 2, 2));

  // 9. Helipad Tarmac Texture
  const [hCanvas, hCtx] = createCanvas(512, 512);
  hCtx.fillStyle = '#3a3e40';
  hCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4000; i++) {
    const shade = 45 + Math.floor(hash2(i, 81) * 32);
    hCtx.fillStyle = `rgba(${shade},${shade},${shade + 2},0.35)`;
    hCtx.fillRect(hash2(i, 82) * 512, hash2(i, 83) * 512, 3, 3);
  }
  // Outer yellow circle
  hCtx.strokeStyle = '#d4a72c';
  hCtx.lineWidth = 18;
  hCtx.beginPath();
  hCtx.arc(256, 256, 210, 0, Math.PI * 2);
  hCtx.stroke();
  // Dashed inner ring
  hCtx.setLineDash([22, 16]);
  hCtx.strokeStyle = '#d4d4d0';
  hCtx.lineWidth = 8;
  hCtx.beginPath();
  hCtx.arc(256, 256, 170, 0, Math.PI * 2);
  hCtx.stroke();
  hCtx.setLineDash([]);
  // Bold H marking
  hCtx.fillStyle = '#e5b836';
  hCtx.fillRect(174, 152, 34, 208);
  hCtx.fillRect(304, 152, 34, 208);
  hCtx.fillRect(174, 238, 164, 36);
  const helipad = track(finalizeColorTexture(hCanvas, aniso, 1, 1));

  // 10. Military Supply Crate Wood
  const [cwCanvas, cwCtx] = createCanvas(256, 256);
  cwCtx.fillStyle = '#535b3c';
  cwCtx.fillRect(0, 0, 256, 256);
  cwCtx.strokeStyle = '#2d3320';
  cwCtx.lineWidth = 14;
  cwCtx.strokeRect(7, 7, 242, 242);
  cwCtx.beginPath();
  cwCtx.moveTo(14, 14);
  cwCtx.lineTo(242, 242);
  cwCtx.stroke();
  cwCtx.fillStyle = 'rgba(220, 210, 170, 0.45)';
  cwCtx.fillRect(42, 112, 72, 14);
  cwCtx.fillRect(42, 134, 48, 8);
  const crateWood = track(finalizeColorTexture(cwCanvas, aniso, 1, 1));

  // 11. Chain-link Perimeter Fence Texture (Alpha)
  const [clCanvas, clCtx] = createCanvas(128, 128);
  clCtx.clearRect(0, 0, 128, 128);
  clCtx.strokeStyle = '#8b9396';
  clCtx.lineWidth = 3;
  for (let i = -128; i < 256; i += 16) {
    clCtx.beginPath();
    clCtx.moveTo(i, 0);
    clCtx.lineTo(i + 128, 128);
    clCtx.stroke();
    clCtx.beginPath();
    clCtx.moveTo(i + 128, 0);
    clCtx.lineTo(i, 128);
    clCtx.stroke();
  }
  const chainLink = track(finalizeColorTexture(clCanvas, aniso, 16, 2));

  // 12. Soft Radial Contact Shadow
  const [csCanvas, csCtx] = createCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  csGrad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  csGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
  csGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = track(finalizeColorTexture(csCanvas, 1, 1, 1));

  return {
    terrain,
    terrainRoughness,
    asphalt,
    concrete,
    concreteDark,
    corrugatedSteel,
    sandbag,
    camoUniform,
    enemyCamo,
    helipad,
    crateWood,
    chainLink,
    contactShadow,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}
