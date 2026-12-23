import * as THREE from 'three';
import { Rng } from '../core/rng';

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas is not available');
  }
  return [c, ctx];
}

function finish(c: HTMLCanvasElement, repeat = true): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  texture.anisotropy = 8;
  return texture;
}

/** Asphalt with grain, a few patches and dashed white side lines. u runs across, v along the road. */
export function asphaltTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 512);
  const rng = new Rng(17);
  ctx.fillStyle = '#4b4f58';
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 9000; i++) {
    const shade = Math.floor(rng.range(55, 105));
    ctx.fillStyle = `rgba(${shade},${shade + 2},${shade + 8},${rng.range(0.25, 0.6)})`;
    ctx.fillRect(rng.range(0, 256), rng.range(0, 512), rng.range(1, 3), rng.range(1, 3));
  }
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = `rgba(30,32,38,${rng.range(0.08, 0.16)})`;
    ctx.beginPath();
    ctx.ellipse(rng.range(0, 256), rng.range(0, 512), rng.range(10, 40), rng.range(20, 70), rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
  // Side lines just inside the curbs, and a dashed centre line.
  ctx.fillStyle = 'rgba(245,245,240,0.85)';
  ctx.fillRect(10, 0, 5, 512);
  ctx.fillRect(241, 0, 5, 512);
  ctx.fillStyle = 'rgba(255,214,90,0.75)';
  for (let y = 0; y < 512; y += 128) {
    ctx.fillRect(126, y + 20, 4, 64);
  }
  return finish(c);
}

/** Black and white checkers for the start line. */
export function checkerTexture(columns = 12, rows = 2): THREE.CanvasTexture {
  const size = 32;
  const [c, ctx] = canvas(columns * size, rows * size);
  for (let x = 0; x < columns; x++) {
    for (let y = 0; y < rows; y++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#f5f5f5' : '#151515';
      ctx.fillRect(x * size, y * size, size, size);
    }
  }
  const texture = finish(c, false);
  texture.magFilter = THREE.NearestFilter;
  return texture;
}

/** Glowing chevrons for the boost pads, they scroll along v in the shader. */
export function chevronTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 256);
  const gradient = ctx.createLinearGradient(0, 0, 128, 0);
  gradient.addColorStop(0, '#0b3d91');
  gradient.addColorStop(0.5, '#1e6bff');
  gradient.addColorStop(1, '#0b3d91');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 256);
  ctx.lineWidth = 18;
  ctx.lineJoin = 'round';
  for (let i = 0; i < 2; i++) {
    const y = i * 128 + 24;
    ctx.strokeStyle = i === 0 ? '#ffe45c' : '#ff9e2c';
    ctx.beginPath();
    ctx.moveTo(16, y + 80);
    ctx.lineTo(64, y + 20);
    ctx.lineTo(112, y + 80);
    ctx.stroke();
  }
  return finish(c);
}

/** Wooden planks for the bridge deck, planks run across the road. */
export function planksTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 256);
  const rng = new Rng(5);
  const plank = 32;
  for (let y = 0; y < 256; y += plank) {
    const base = rng.range(0, 1);
    const r = Math.floor(150 + base * 40);
    const g = Math.floor(102 + base * 30);
    const b = Math.floor(62 + base * 20);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, 256, plank);
    for (let i = 0; i < 40; i++) {
      ctx.strokeStyle = `rgba(80,50,30,${rng.range(0.08, 0.2)})`;
      ctx.lineWidth = 1;
      const gy = y + rng.range(2, plank - 2);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(80, gy + rng.range(-2, 2), 170, gy + rng.range(-2, 2), 256, gy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(40,24,14,0.7)';
    ctx.fillRect(0, y, 256, 2);
    ctx.fillStyle = 'rgba(30,30,30,0.6)';
    ctx.fillRect(20, y + plank / 2 - 2, 4, 4);
    ctx.fillRect(232, y + plank / 2 - 2, 4, 4);
  }
  return finish(c);
}

/** The banner text over the start gate. */
export function bannerTexture(text: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(1024, 160);
  const gradient = ctx.createLinearGradient(0, 0, 1024, 0);
  gradient.addColorStop(0, '#ff7a00');
  gradient.addColorStop(0.5, '#ffcc00');
  gradient.addColorStop(1, '#ff7a00');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1024, 160);
  ctx.fillStyle = '#1b1b2f';
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillRect(0, 146, 1024, 14);
  ctx.font = 'italic 900 100px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#1b1b2f';
  ctx.strokeText(text, 512, 84);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 512, 84);
  return finish(c, false);
}

/** A soft round sprite used for glows. */
export function glowTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 128);
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.3, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return finish(c, false);
}
