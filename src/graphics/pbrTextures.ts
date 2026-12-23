import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

export interface PbrFallbackPalette {
  base: string;
  light: string;
  dark: string;
  roughness?: number;
  normalStrength?: number;
}

function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function periodicNoise(u: number, v: number, cells: number, seed: number): number {
  const hash = (x: number, y: number): number => {
    const a = Math.sin((x % cells) * 127.1 + (y % cells) * 311.7 + seed * 73.91) * 43758.5453;
    return a - Math.floor(a);
  };
  const px = u * cells, py = v * cells;
  const x = Math.floor(px), y = Math.floor(py), fx = px - x, fy = py - y;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = THREE.MathUtils.lerp(hash(x, y), hash(x + 1, y), sx);
  const bottom = THREE.MathUtils.lerp(hash(x, y + 1), hash(x + 1, y + 1), sx);
  return THREE.MathUtils.lerp(top, bottom, sy);
}

export function createProceduralPbrTextures(
  size = 512,
  repeatX = 1,
  repeatY = 1,
  palette: PbrFallbackPalette = { base: '#9b805f', light: '#b99d78', dark: '#624d38', roughness: 0.84 },
): PbrTextureSet {
  const colorCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  colorCanvas.width = colorCanvas.height = roughCanvas.width = roughCanvas.height = size;
  const colorContext = colorCanvas.getContext('2d', { willReadFrequently: true })!;
  const roughContext = roughCanvas.getContext('2d', { willReadFrequently: true })!;
  const colorData = colorContext.createImageData(size, size);
  const roughData = roughContext.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const base = rgb(palette.base), light = rgb(palette.light), dark = rgb(palette.dark);
  const roughness = palette.roughness ?? 0.84;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const broad = periodicNoise(u, v, 5, 19) * 0.48 + periodicNoise(u, v, 17, 31) * 0.34 + periodicNoise(u, v, 53, 47) * 0.18;
      const grain = Math.sin((u * 320 + Math.sin(v * 28) * 3 + broad * 11) * Math.PI * 2) * 0.035;
      const n = THREE.MathUtils.clamp(broad + grain, 0, 1);
      const height = n * 0.82 + periodicNoise(u, v, 89, 61) * 0.18;
      const i = y * size + x;
      heights[i] = height;
      const lowMix = Math.max(0, (0.5 - n) * 0.72);
      const highMix = Math.max(0, (n - 0.55) * 0.88);
      for (let c = 0; c < 3; c++) {
        const value = base[c]! + (light[c]! - base[c]!) * highMix - (base[c]! - dark[c]!) * lowMix;
        colorData.data[i * 4 + c] = Math.round(THREE.MathUtils.clamp(value, 0, 255));
      }
      colorData.data[i * 4 + 3] = 255;
      const r = Math.round(THREE.MathUtils.clamp(roughness * 255 + (broad - 0.5) * 22 + grain * 90, 0, 255));
      roughData.data.set([r, r, r, 255], i * 4);
    }
  }
  colorContext.putImageData(colorData, 0, 0);
  roughContext.putImageData(roughData, 0, 0);
  const normalData = new Uint8Array(size * size * 4);
  const strength = palette.normalStrength ?? 9;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const left = heights[y * size + (x + size - 1) % size]!;
      const right = heights[y * size + (x + 1) % size]!;
      const up = heights[((y + size - 1) % size) * size + x]!;
      const down = heights[((y + 1) % size) * size + x]!;
      const nx = (left - right) * strength, ny = (up - down) * strength;
      const inv = 1 / Math.hypot(nx, ny, 1);
      normalData.set([
        Math.round((nx * inv * 0.5 + 0.5) * 255),
        Math.round((ny * inv * 0.5 + 0.5) * 255),
        Math.round((inv * 0.5 + 0.5) * 255), 255,
      ], i * 4);
    }
  }
  const wrap = (texture: THREE.Texture): THREE.Texture => {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
  };
  const map = wrap(new THREE.CanvasTexture(colorCanvas));
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = wrap(new THREE.CanvasTexture(roughCanvas));
  const normalMap = wrap(new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat));
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.generateMipmaps = true;
  return { map, normalMap, roughnessMap };
}
