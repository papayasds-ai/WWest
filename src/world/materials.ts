import * as THREE from 'three';
import { loadPbrTextureSet } from '../graphics/assetLoader';

export interface SurfaceMaps {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

function periodicNoise(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells;
  const y = v * cells;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const wrap = (value: number): number => ((value % cells) + cells) % cells;
  const hash = (ix: number, iy: number): number => {
    const n = Math.sin(wrap(ix) * 127.1 + wrap(iy) * 311.7 + seed * 73.91) * 43758.5453;
    return n - Math.floor(n);
  };
  const a = THREE.MathUtils.lerp(hash(x0, y0), hash(x0 + 1, y0), sx);
  const b = THREE.MathUtils.lerp(hash(x0, y0 + 1), hash(x0 + 1, y0 + 1), sx);
  return THREE.MathUtils.lerp(a, b, sy);
}

function fractal(u: number, v: number, seed: number): number {
  return periodicNoise(u, v, 4, seed) * 0.42
    + periodicNoise(u, v, 13, seed + 1) * 0.29
    + periodicNoise(u, v, 39, seed + 2) * 0.19
    + periodicNoise(u, v, 117, seed + 3) * 0.1;
}

function finishTexture(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = colorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function normalFromHeight(height: Float32Array, size: number, strength: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const left = height[y * size + (x + size - 1) % size]!;
      const right = height[y * size + (x + 1) % size]!;
      const up = height[((y + size - 1) % size) * size + x]!;
      const down = height[((y + 1) % size) * size + x]!;
      const nx = (left - right) * strength;
      const ny = (up - down) * strength;
      const inv = 1 / Math.hypot(nx, ny, 1);
      data[i * 4] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      data[i * 4 + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      data[i * 4 + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      data[i * 4 + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.repeat.set(1, 1);
  texture.needsUpdate = true;
  return texture;
}

/** A neutral, finely grained plaster surface for painted building walls. */
export function createPlasterMaps(size = 512): SurfaceMaps {
  const canvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  canvas.width = canvas.height = roughCanvas.width = roughCanvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const roughCtx = roughCanvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  const rough = roughCtx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    let hash = Math.imul(x + 17, 374761393) + Math.imul(y + 31, 668265263);
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
    const grain = ((hash ^ (hash >>> 16)) >>> 0) / 4294967295 - 0.5;
    const cloud = periodicNoise(x / size, y / size, 13, 71) - 0.5;
    const fine = periodicNoise(x / size, y / size, 83, 72) - 0.5;
    const shade = cloud * 13 + fine * 9 + grain * 12;
    height[i] = cloud * 0.15 + fine * 0.16 + grain * 0.09;
    image.data.set([211 + shade, 198 + shade, 174 + shade, 255], i * 4);
    const r = Math.round(233 + grain * 12);
    rough.data.set([r, r, r, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
  roughCtx.putImageData(rough, 0, 0);
  const roughnessMap = finishTexture(roughCanvas, 1, 1);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  return { map: finishTexture(canvas, 1, 1), roughnessMap, normalMap: normalFromHeight(height, size, 5) };
}

export function createSandMaps(size = 512): SurfaceMaps {
  const mapCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  mapCanvas.width = mapCanvas.height = roughCanvas.width = roughCanvas.height = size;
  const mapContext = mapCanvas.getContext('2d', { willReadFrequently: true })!;
  const roughContext = roughCanvas.getContext('2d', { willReadFrequently: true })!;
  const image = mapContext.createImageData(size, size);
  const rough = roughContext.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fractal(u, v, 17);
      const grain = Math.sin((u * 512 + Math.sin(v * 87) * 4) * 0.72) * 0.035;
      const pebble = Math.pow(Math.max(0, periodicNoise(u, v, 74, 89) - 0.73), 2) * 1.7;
      const h = n * 0.72 + grain * 0.14 + pebble;
      const i = y * size + x;
      height[i] = h;
      const erosion = Math.sin(v * 33 + n * 12) * 2.4 + Math.sin(u * 24 + n * 8) * 1.7;
      const value = (h - 0.34) * 64 + erosion + (periodicNoise(u, v, 191, 23) - 0.5) * 8;
      image.data[i * 4] = Math.max(86, Math.min(222, Math.round(169 + value * 1.13)));
      image.data[i * 4 + 1] = Math.max(69, Math.min(196, Math.round(137 + value * 0.95)));
      image.data[i * 4 + 2] = Math.max(45, Math.min(155, Math.round(95 + value * 0.72)));
      image.data[i * 4 + 3] = 255;
      const roughness = Math.round(222 + n * 24 + periodicNoise(u, v, 117, 29) * 8);
      rough.data[i * 4] = rough.data[i * 4 + 1] = rough.data[i * 4 + 2] = Math.min(255, roughness);
      rough.data[i * 4 + 3] = 255;
    }
  }
  mapContext.putImageData(image, 0, 0);
  roughContext.putImageData(rough, 0, 0);
  const map = finishTexture(mapCanvas, 72, 72);
  const roughnessMap = finishTexture(roughCanvas, 72, 72, THREE.NoColorSpace);
  return loadPbrTextureSet('sand_01', 72, 72, size, { base: '#a98960', light: '#c8aa7b', dark: '#6d5338', roughness: 0.93, normalStrength: 7.5 }, {
    map, roughnessMap, normalMap: normalFromHeight(height, size, 7.5),
  });
}

export function createWoodMaps(size = 512): SurfaceMaps {
  const mapCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  mapCanvas.width = mapCanvas.height = roughCanvas.width = roughCanvas.height = size;
  const mapContext = mapCanvas.getContext('2d', { willReadFrequently: true })!;
  const roughContext = roughCanvas.getContext('2d', { willReadFrequently: true })!;
  const image = mapContext.createImageData(size, size);
  const rough = roughContext.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fractal(u, v, 39);
      const grain = Math.sin(u * 380 + Math.sin(v * 16) * 3 + n * 9) * 0.08;
      const seam = Math.pow(Math.max(0, Math.cos(v * Math.PI * 16)), 18) * 0.16;
      const knot = Math.exp(-Math.pow((u - 0.29 - Math.sin(v * 10) * 0.012) * 50, 2) - Math.pow((v - 0.34) * 72, 2)) * 0.23;
      const h = n * 0.47 + grain * 0.18 - seam - knot;
      const i = y * size + x;
      height[i] = h;
      const value = (h - 0.25) * 70;
      image.data[i * 4] = Math.max(36, Math.min(169, Math.round(103 + value * 1.12)));
      image.data[i * 4 + 1] = Math.max(26, Math.min(124, Math.round(70 + value * 0.96)));
      image.data[i * 4 + 2] = Math.max(19, Math.min(89, Math.round(43 + value * 0.78)));
      image.data[i * 4 + 3] = 255;
      const roughness = Math.round(185 + n * 52 + periodicNoise(u, v, 93, 55) * 16);
      rough.data[i * 4] = rough.data[i * 4 + 1] = rough.data[i * 4 + 2] = Math.min(255, roughness);
      rough.data[i * 4 + 3] = 255;
    }
  }
  mapContext.putImageData(image, 0, 0);
  roughContext.putImageData(rough, 0, 0);
  const normalMap = normalFromHeight(height, size, 12);
  normalMap.repeat.set(2, 1.4);
  return loadPbrTextureSet('weathered_brown_planks', 2, 1.4, size, { base: '#765236', light: '#a67b51', dark: '#382718', roughness: 0.82, normalStrength: 12 }, {
    map: finishTexture(mapCanvas, 2, 1.4), roughnessMap: finishTexture(roughCanvas, 2, 1.4, THREE.NoColorSpace), normalMap,
  });
}

export function createShingleMaps(size = 512): SurfaceMaps {
  const canvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  canvas.width = canvas.height = roughCanvas.width = roughCanvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const roughCtx = roughCanvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  ctx.fillStyle = '#38302b';
  ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < 12; row++) {
    const y = row * 44;
    const shift = row % 2 ? -32 : 0;
    for (let x = shift; x < size + 42; x += 64) {
      const shade = 39 + Math.floor(periodicNoise((x + size) / size, row / 12, 19, 11) * 22);
      ctx.fillStyle = `rgb(${shade + 11},${shade + 6},${shade})`;
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 2);
      ctx.lineTo(x + 61, y + 2);
      ctx.lineTo(x + 61, y + 38);
      ctx.lineTo(x + 32, y + 43);
      ctx.lineTo(x + 2, y + 38);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(13,11,10,.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  const roughData = roughCtx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const n = periodicNoise(x / size, y / size, 112, 73);
      height[i] = n * 0.18 + (y % 44 < 3 ? -0.15 : 0);
      const r = Math.round(206 + n * 35);
      roughData.data.set([r, r, r, 255], i * 4);
    }
  }
  roughCtx.putImageData(roughData, 0, 0);
  const normalMap = normalFromHeight(height, size, 9);
  normalMap.repeat.set(2, 1);
  return {
    map: finishTexture(canvas, 2, 1),
    roughnessMap: finishTexture(roughCanvas, 2, 1, THREE.NoColorSpace),
    normalMap,
  };
}

export function createRockMaps(size = 512): SurfaceMaps {
  return loadPbrTextureSet('red_sandstone_wall', 2, 2, size, { base: '#94624c', light: '#bb8d70', dark: '#523c34', roughness: 0.94, normalStrength: 10 });
}

/** Natural fractured bedrock, distinct from the cut masonry used on buildings. */
export function createBedrockMaps(): SurfaceMaps {
  return loadPbrTextureSet('rock_face_03', 2, 2, 256, {
    base: '#896349', light: '#aa8263', dark: '#523b30', roughness: .95, normalStrength: 10,
  });
}

export function createSoilMaps(size = 512): SurfaceMaps {
  return loadPbrTextureSet('brown_mud_leaves_01', 8, 8, size, { base: '#6d553d', light: '#89734f', dark: '#3f3829', roughness: 0.95, normalStrength: 8 });
}

export function createLeatherMaps(size = 512): SurfaceMaps {
  return loadPbrTextureSet('brown_leather', 1, 1, size, { base: '#704828', light: '#98653b', dark: '#3b281b', roughness: 0.72, normalStrength: 7 });
}

export function createRustMaps(size = 512): SurfaceMaps {
  return loadPbrTextureSet('rusty_metal_02', 1, 1, size, { base: '#594337', light: '#976444', dark: '#322821', roughness: 0.78, normalStrength: 8 });
}

