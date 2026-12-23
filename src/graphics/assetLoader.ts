import * as THREE from 'three';
import { createProceduralPbrTextures, type PbrFallbackPalette, type PbrTextureSet } from './pbrTextures';

const loader = new THREE.TextureLoader();
const sourceCache = new Map<string, Promise<THREE.Texture | undefined>>();
const managedTextures = new Set<THREE.Texture>();
const dataImages = new WeakMap<THREE.Texture, { data: Uint8Array; width: number; height: number }>();
let maxAnisotropy = 8;

export function configureAssetLoader(renderer: THREE.WebGLRenderer): void {
  maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  for (const texture of managedTextures) texture.anisotropy = maxAnisotropy;
}

function loadSource(url: string): Promise<THREE.Texture | undefined> {
  const cached = sourceCache.get(url);
  if (cached) return cached;
  const pending = loader.loadAsync(url).then(texture => texture).catch(() => undefined);
  sourceCache.set(url, pending);
  return pending;
}

function applyImage(target: THREE.Texture, source: THREE.Texture, colorSpace: THREE.ColorSpace, repeatX: number, repeatY: number): void {
  if (target instanceof THREE.DataTexture) {
    // DataTexture uploads require typed pixels. Loaded JPEGs are DOM images.
    // Flip rows here because the fallback data texture uses flipY=false.
    let pixels = dataImages.get(source);
    if (!pixels) {
      const image = source.image as HTMLImageElement;
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(image, 0, 0);
      const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const stride = canvas.width * 4, data = new Uint8Array(rgba.length);
      for (let y = 0; y < canvas.height; y++) {
        data.set(rgba.subarray(y * stride, (y + 1) * stride), (canvas.height - 1 - y) * stride);
      }
      pixels = { data, width: canvas.width, height: canvas.height };
      dataImages.set(source, pixels);
    }
    target.image = pixels;
    target.generateMipmaps = true;
  } else target.image = source.image;
  target.colorSpace = colorSpace;
  target.wrapS = target.wrapT = THREE.RepeatWrapping;
  target.repeat.set(repeatX, repeatY);
  target.anisotropy = maxAnisotropy;
  target.needsUpdate = true;
}

/**
 * Return usable procedural maps immediately, then replace each map independently
 * with its bundled CC0 Poly Haven counterpart when that file is available.
 */
export function loadPbrTextureSet(
  assetId: string,
  repeatX: number,
  repeatY: number,
  size: number,
  palette: PbrFallbackPalette,
  proceduralFallback?: PbrTextureSet,
): PbrTextureSet {
  const maps = proceduralFallback ?? createProceduralPbrTextures(size, repeatX, repeatY, palette);
  const files: Array<[THREE.Texture, string, THREE.ColorSpace]> = [
    [maps.map, 'diffuse.jpg', THREE.SRGBColorSpace],
    [maps.normalMap, 'normal.jpg', THREE.NoColorSpace],
    [maps.roughnessMap, 'roughness.jpg', THREE.NoColorSpace],
  ];
  for (const [target, filename, colorSpace] of files) {
    managedTextures.add(target);
    void loadSource(`/textures/polyhaven/${assetId}/${filename}`).then(source => {
      if (source) applyImage(target, source, colorSpace, repeatX, repeatY);
    });
  }
  return maps;
}
