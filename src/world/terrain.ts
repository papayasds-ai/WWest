import { makeCottonwood } from './leaves';
import * as THREE from 'three';
import type { WorldRefs } from '../types';
import { createBedrockMaps, createSandMaps } from './materials';
import { biomeAt, FARM, LAND_PADS, OASIS, WILLOW_CAMP } from './landscape';
import { addSandstoneFormations } from './sandstone';
import { updateWaterSurfaces } from '../graphics/waterSurface';

function hashNoise(x: number, z: number): number {
  const value = Math.sin(x * 127.1 + z * 311.7 + 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function valueNoise(x: number, z: number, scale: number): number {
  const fx = x / scale;
  const fz = z / scale;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const tz = fz - z0;
  const sx = tx * tx * (3 - 2 * tx);
  const sz = tz * tz * (3 - 2 * tz);
  const a = THREE.MathUtils.lerp(hashNoise(x0, z0), hashNoise(x0 + 1, z0), sx);
  const b = THREE.MathUtils.lerp(hashNoise(x0, z0 + 1), hashNoise(x0 + 1, z0 + 1), sx);
  return THREE.MathUtils.lerp(a, b, sz) * 2 - 1;
}

function forestCorridorX(z: number): number {
  const along = z + 215;
  return 188 + Math.sin(along * 0.020) * 12 + Math.sin(along * 0.0063) * 17
    + Math.sin(along * 0.044 + 0.7) * 2.8 + valueNoise(127, z, 86) * 2.2;
}

function naturalHeightAt(x: number, z: number): number {
  const broad = valueNoise(x, z, 118) * 18;
  const rolling = valueNoise(x + 53, z - 17, 54) * 7.2;
  const detail = valueNoise(x - 9, z + 21, 19) * 2.1 + valueNoise(x + 23, z - 14, 8.5) * 0.62;
  const erosion = Math.sin(x * 0.043 + z * 0.019) * 0.38;
  const northFold = -247 + Math.sin(x * 0.017) * 26 + valueNoise(x, z + 290, 48) * 23;
  const eastFold = 264 + Math.sin(z * 0.015) * 31 + valueNoise(x + 260, z, 54) * 25;
  const westFold = -282 + Math.sin(z * 0.02) * 21 + valueNoise(x - 270, z, 46) * 20;
  const northRidge = 55 * Math.exp(-((z - northFold) ** 2) / (2 * 44 ** 2)) * (0.74 + Math.abs(valueNoise(x + 19, z, 38)) * 0.42);
  const eastRidge = 43 * Math.exp(-((x - eastFold) ** 2) / (2 * 51 ** 2)) * (0.70 + Math.abs(valueNoise(x, z + 21, 34)) * 0.46);
  const westRidge = 34 * Math.exp(-((x - westFold) ** 2) / (2 * 39 ** 2)) * (0.72 + Math.abs(valueNoise(x, z - 24, 32)) * 0.38);
  // A broad alpine wall encloses the playable frontier. The rail pass stays
  // open through it, leading into the wider mountain world.
  const valleyRadius = Math.hypot(x + 8, z + 8);
  const valleyAngle = Math.atan2(z + 8, x + 8);
  const mountainBelt = THREE.MathUtils.smoothstep(valleyRadius, 270, 500)
    * (1 - THREE.MathUtils.smoothstep(valleyRadius, 650, 980));
  const railPass = THREE.MathUtils.smoothstep(Math.abs(x + 112), 26, 112);
  const alpineRelief = mountainBelt * railPass * (122 + Math.sin(valleyAngle * 5 + 0.8) * 31
    + Math.sin(valleyAngle * 9 - 0.4) * 14 + valueNoise(x + 820, z - 370, 82) * 22);
  const mountainTerrain = broad + rolling + detail + erosion + northRidge + eastRidge + westRidge + alpineRelief;
  const townFlat = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z + 5), 145, 190);
  const pineCreekFlat = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - 120, z + 150), 42, 70);
  const campFlat = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - WILLOW_CAMP.x, z - WILLOW_CAMP.z), 20, 42);
  const local = mountainTerrain * (1 - Math.max(townFlat, pineCreekFlat, campFlat));
  const regional = THREE.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(z)), 380, 700);
  const broadLand = valueNoise(x + 410, z - 280, 240) * 18 + valueNoise(x, z, 75) * 6 + detail + alpineRelief;
  const biome = biomeAt(x, z);
  const ridgeNoise = Math.abs(valueNoise(x + 50, z, 155));
  const mountainNoise = Math.abs(valueNoise(x, z, 48));
  const duneBands = biomeAt(x, z) === 'desert'
    ? Math.sin((x * 0.76 + z * 0.65) / 72) * 9 + Math.sin((x * 0.19 - z * 0.31) / 47) * 4.5
      + valueNoise(x + 180, z - 70, 110) * 5
    : 0;
  const relief = biome === 'snow' ? ridgeNoise * 78 + mountainNoise * 20
    : biome === 'mountain' || biome === 'mountain-forest' ? ridgeNoise * 68 + mountainNoise * 18
    : biome === 'forest' ? ridgeNoise * 24 + mountainNoise * 6
    : biome === 'desert' ? ridgeNoise * 14 + mountainNoise * 4
    : biome === 'plains' ? ridgeNoise * 10
    : biome === 'marsh' ? ridgeNoise * 3
    : ridgeNoise * 5;
  return THREE.MathUtils.lerp(local, broadLand + relief + duneBands, regional);
}

const padHeights = LAND_PADS.map((pad) => naturalHeightAt(pad.x, pad.z));
export const oasisWaterLevel = naturalHeightAt(OASIS.x, OASIS.z) - 0.3;

function terrainProfile(x: number, z: number): number {
  let height = naturalHeightAt(x, z);
  LAND_PADS.forEach((pad, i) => {
    const d = Math.max(Math.abs(x - pad.x) / pad.rx, Math.abs(z - pad.z) / pad.rz);
    // Grade the approaches to both cable terminals over a walkable distance.
    // A narrow blend creates a steep berm at the edge of the station pad.
    const station = (pad.x === 5 && pad.z === -125) || (pad.x === 37 && pad.z === -187);
    const outside = station ? Math.hypot(Math.max(0, Math.abs(x - pad.x) - pad.rx), Math.max(0, Math.abs(z - pad.z) - pad.rz)) : 0;
    const blend = station ? 1 - THREE.MathUtils.smoothstep(outside, 0, pad.x === 37 ? 48 : 32)
      : 1 - THREE.MathUtils.smoothstep(d, 1, 1.65);
    height = THREE.MathUtils.lerp(height, padHeights[i]!, blend);
  });
  // Carve a real basin beneath the oasis water, with a raised, walkable rim.
  const oasisRadius = Math.hypot((x - OASIS.x) / 13, (z - OASIS.z - 4) / 10);
  if (oasisRadius < 1.4) {
    const basin = THREE.MathUtils.lerp(oasisWaterLevel - 2, oasisWaterLevel + 0.45,
      THREE.MathUtils.smoothstep(oasisRadius, 0.38, 1));
    height = THREE.MathUtils.lerp(basin, height, THREE.MathUtils.smoothstep(oasisRadius, 1, 1.4));
  }
  return height;
}

// Match the triangles used by the rendered terrain. Sampling the continuous
// profile directly can place feet, hooves and plants above or below the mesh.
const terrainSize = 460;
const terrainSegments = 160;
const terrainMin = -terrainSize / 2;
const terrainSpacing = terrainSize / terrainSegments;
const terrainSamples = new Float32Array((terrainSegments + 1) * (terrainSegments + 1)).fill(NaN);
function centralSample(ix: number, iz: number): number {
  const index = iz * (terrainSegments + 1) + ix;
  let height = terrainSamples[index]!;
  if (Number.isNaN(height)) {
    height = terrainProfile(terrainMin + ix * terrainSpacing, terrainMin + iz * terrainSpacing);
    terrainSamples[index] = height;
  }
  return height;
}

export function heightAt(x: number, z: number): number {
  if (x >= terrainMin && x <= -terrainMin && z >= terrainMin && z <= -terrainMin) {
    const gx = (x - terrainMin) / terrainSpacing, gz = (z - terrainMin) / terrainSpacing;
    const ix = Math.min(terrainSegments - 1, Math.floor(gx)), iz = Math.min(terrainSegments - 1, Math.floor(gz));
    const u = gx - ix, v = gz - iz;
    const a = centralSample(ix, iz), b = centralSample(ix + 1, iz), c = centralSample(ix, iz + 1), d = centralSample(ix + 1, iz + 1);
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  const gx = x / 5, gz = z / 5, ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz;
  const a = terrainProfile(ix * 5, iz * 5);
  if (u === 0 && v === 0) return a;
  const b = terrainProfile((ix + 1) * 5, iz * 5), c = terrainProfile(ix * 5, (iz + 1) * 5);
  if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
  const d = terrainProfile((ix + 1) * 5, (iz + 1) * 5);
  return d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

/** A rectangular surface cut from the central terrain triangles.
 * Keeping the same triangles prevents roads from bridging dips above actors.
 */
export function terrainPatch(minX: number, maxX: number, minZ: number, maxZ: number, lift: number): THREE.BufferGeometry {
  type Point = { x: number; z: number };
  const clip = (points: Point[], axis: 'x' | 'z', limit: number, keepAbove: boolean): Point[] => {
    const result: Point[] = [];
    if (!points.length) return result;
    let previous = points[points.length - 1]!;
    let previousInside = keepAbove ? previous[axis] >= limit : previous[axis] <= limit;
    for (const current of points) {
      const inside = keepAbove ? current[axis] >= limit : current[axis] <= limit;
      if (inside !== previousInside) {
        const t = (limit - previous[axis]) / (current[axis] - previous[axis]);
        result.push({ x: previous.x + (current.x - previous.x) * t, z: previous.z + (current.z - previous.z) * t });
      }
      if (inside) result.push(current);
      previous = current;
      previousInside = inside;
    }
    return result;
  };
  const positions: number[] = [], uv: number[] = [];
  const emit = (p: Point): void => {
    positions.push(p.x, heightAt(p.x, p.z) + lift, p.z);
    uv.push((p.x - terrainMin) / terrainSize, (-terrainMin - p.z) / terrainSize);
  };
  const startX = Math.floor((minX - terrainMin) / terrainSpacing), endX = Math.ceil((maxX - terrainMin) / terrainSpacing);
  const startZ = Math.floor((minZ - terrainMin) / terrainSpacing), endZ = Math.ceil((maxZ - terrainMin) / terrainSpacing);
  for (let iz = startZ; iz < endZ; iz++) for (let ix = startX; ix < endX; ix++) {
    const x = terrainMin + ix * terrainSpacing, z = terrainMin + iz * terrainSpacing;
    const a = { x, z }, b = { x, z: z + terrainSpacing }, c = { x: x + terrainSpacing, z }, d = { x: x + terrainSpacing, z: z + terrainSpacing };
    for (const triangle of [[a, b, c], [b, d, c]]) {
      let polygon = clip(triangle, 'x', minX, true);
      polygon = clip(polygon, 'x', maxX, false);
      polygon = clip(polygon, 'z', minZ, true);
      polygon = clip(polygon, 'z', maxZ, false);
      for (let i = 1; i + 1 < polygon.length; i++) {
        emit(polygon[0]!); emit(polygon[i]!); emit(polygon[i + 1]!);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** Surface elevation of the remaining oasis pond. */
export function waterLevelAt(x: number, z: number): number | undefined {
  if (Math.hypot((x - OASIS.x) / 13, (z - OASIS.z - 4) / 10) <= 1.35) return oasisWaterLevel;
  return undefined;
}

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

const terrainLow = new THREE.Color('#87945d');
const terrainMid = new THREE.Color('#71834f');
const terrainHigh = new THREE.Color('#746e58');
const terrainAlpineRock = new THREE.Color('#686d6a');
const terrainSnow = new THREE.Color('#dce5e5');
function terrainVertexColor(x: number, z: number, tint: THREE.Color): void {
  const h = heightAt(x, z);
  if (h > 7) tint.copy(terrainMid).lerp(terrainHigh, Math.min(1, (h - 7) / 15));
  else tint.copy(terrainLow).lerp(terrainMid, Math.max(0, (h + 7) / 14));
  tint.lerp(terrainAlpineRock, THREE.MathUtils.smoothstep(h, 30, 86) * 0.72);
  const northSnow = (1 - THREE.MathUtils.smoothstep(z, -350, -205)) * THREE.MathUtils.smoothstep(h, -3, 24) * 0.9;
  const summitSnow = THREE.MathUtils.smoothstep(h, 76, 145);
  tint.lerp(terrainSnow, Math.max(northSnow, summitSnow));
  const canyon = THREE.MathUtils.smoothstep(x, 68, 145) * (1 - THREE.MathUtils.smoothstep(z, -95, -30));
  tint.r *= 1 + canyon * .22;
  tint.g *= 1 - canyon * .12;
  tint.b *= 1 - canyon * .20;
  const grain = (valueNoise(x, z, 4.1) + Math.sin(x * 1.9 + z * 2.3) * 0.16) * 0.025;
  tint.r += grain; tint.g += grain; tint.b += grain;
}

function makeDistantTerrainStrip(
  minX: number, maxX: number, minZ: number, maxZ: number,
  segmentsX: number, segmentsZ: number, material: THREE.Material,
): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  const tint = new THREE.Color();
  for (let iz = 0; iz <= segmentsZ; iz++) {
    const z = THREE.MathUtils.lerp(minZ, maxZ, iz / segmentsZ);
    for (let ix = 0; ix <= segmentsX; ix++) {
      const x = THREE.MathUtils.lerp(minX, maxX, ix / segmentsX);
      positions.push(x, heightAt(x, z), z);
      terrainVertexColor(x, z, tint);
      colors.push(tint.r, tint.g, tint.b);
      uvs.push((x + 230) / 460, (z + 230) / 460);
      if (ix < segmentsX && iz < segmentsZ) {
        const a = iz * (segmentsX + 1) + ix;
        const b = a + 1, c = a + segmentsX + 1, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

type TerrainObstacle = { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number };

export function createTerrain(scene: THREE.Scene): TerrainObstacle[] {
  const geometry = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegments, terrainSegments);
  const positions = geometry.attributes.position as THREE.BufferAttribute;
  const colors: number[] = [];
  const tint = new THREE.Color();
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = -positions.getY(i);
    const h = heightAt(x, z);
    positions.setZ(i, h);
    terrainVertexColor(x, z, tint);
    colors.push(tint.r, tint.g, tint.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.rotateX(-Math.PI / 2);
  const sand = createSandMaps(1024);
  const exposedRock = createBedrockMaps();
  const groundMaterial = new THREE.MeshStandardMaterial({
    map: sand.map,
    normalMap: sand.normalMap,
    normalScale: new THREE.Vector2(0.38, 0.38),
    roughnessMap: sand.roughnessMap,
    roughness: 0.96,
    vertexColors: true,
  });
  // Blend broad mineral variation and exposed bedrock into the terrain in world
  // space. The same projection continues across the independently culled tiles.
  groundMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uRockMap = { value: exposedRock.map };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      varying vec3 vTerrainPosition;
      varying vec3 vTerrainNormal;
    `).replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vTerrainPosition = position;
      vTerrainNormal = normal;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 vTerrainPosition;
      varying vec3 vTerrainNormal;
      uniform sampler2D uRockMap;
    `).replace('#include <map_fragment>', `
      #include <map_fragment>
      vec3 p = vTerrainPosition;
      vec3 terrainN = normalize(vTerrainNormal);
      float macro = dot(texture2D(map, p.xz * 0.019 + vec2(0.21, 0.43)).rgb, vec3(0.3333));
      diffuseColor.rgb *= clamp(0.72 + macro * 0.8, 0.80, 1.18);
      // Close-range scanned detail: two world-space scales so the ground stays crisp underfoot and tiling is broken up.
      float groundDist = length(vViewPosition);
      float nearDetail = 1.0 - smoothstep(14.0, 85.0, groundDist);
      float detailA = dot(texture2D(map, p.xz * 0.42).rgb, vec3(0.3333));
      float detailB = dot(texture2D(map, p.xz * 0.173 + vec2(0.37, 0.11)).rgb, vec3(0.3333));
      float detailL = mix(detailA, detailB, 0.5);
      diffuseColor.rgb *= mix(1.0, clamp(0.50 + detailL * 1.25, 0.55, 1.42), nearDetail);
      float canyon = smoothstep(65.0, 145.0, p.x) * (1.0 - smoothstep(-95.0, -30.0, p.z));
      float exposed = smoothstep(0.035, 0.24, 1.0 - terrainN.y) * (0.36 + 0.58 * canyon);
      if (exposed > 0.005) {
        vec3 rockX = texture2D(uRockMap, p.zy / vec2(8.0, 5.0)).rgb;
        vec3 rockZ = texture2D(uRockMap, p.xy / vec2(8.0, 5.0)).rgb;
        float side = abs(terrainN.x) / max(0.001, abs(terrainN.x) + abs(terrainN.z));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(rockZ, rockX, side) * vec3(1.0, 0.76, 0.60), exposed);
      }
    `);
  };
  groundMaterial.customProgramCacheKey = () => 'frontier-terrain-surface-v2';
  // Preserve the shared normals and UVs at tile boundaries while allowing
  // Three to cull terrain behind the camera and outside the view.
  const tileSegments = 20;
  const attributes = ['position', 'normal', 'uv', 'color'] as const;
  for (let row = 0; row < terrainSegments; row += tileSegments) {
    for (let col = 0; col < terrainSegments; col += tileSegments) {
      const tile = new THREE.BufferGeometry();
      for (const name of attributes) {
        const source = geometry.getAttribute(name);
        const values = new Float32Array((tileSegments + 1) ** 2 * source.itemSize);
        let offset = 0;
        for (let y = 0; y <= tileSegments; y++) {
          for (let x = 0; x <= tileSegments; x++) {
            const index = (row + y) * (terrainSegments + 1) + col + x;
            for (let k = 0; k < source.itemSize; k++) values[offset++] = source.getComponent(index, k);
          }
        }
        tile.setAttribute(name, new THREE.BufferAttribute(values, source.itemSize));
      }
      const indices: number[] = [];
      for (let y = 0; y < tileSegments; y++) for (let x = 0; x < tileSegments; x++) {
        const a = y * (tileSegments + 1) + x, b = a + tileSegments + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
      tile.setIndex(indices);
      const ground = new THREE.Mesh(tile, groundMaterial);
      ground.receiveShadow = true;
      scene.add(ground);
    }
  }
  geometry.dispose();
  // Keep the 230 m playable area at its original detail. Four coarse outer
  // strips continue the same height field to the surrounding mountain belt,
  // hiding the abrupt edge of the central tile without a dense second grid.
  // End well beyond the 450 m camera range, after the alpine relief has faded
  // back into the distant landscape, so even the map boundary cannot silhouette.
  const edge = terrainSize / 2, extent = 1000, step = 10;
  const outer = [
    makeDistantTerrainStrip(-extent, -edge, -extent, extent, (extent - edge) / step, (extent * 2) / step, groundMaterial),
    makeDistantTerrainStrip(edge, extent, -extent, extent, (extent - edge) / step, (extent * 2) / step, groundMaterial),
    makeDistantTerrainStrip(-edge, edge, -extent, -edge, (edge * 2) / step, (extent - edge) / step, groundMaterial),
    makeDistantTerrainStrip(-edge, edge, edge, extent, (edge * 2) / step, (extent - edge) / step, groundMaterial),
  ];
  for (const strip of outer) scene.add(strip);
  addFoliage(scene);
  addAlpineForest(scene);
  const sceneryObstacles = addFrontierScenery(scene, sand.map);
  sceneryObstacles.push(...addSandstoneFormations(scene, heightAt, exposedRock));
  addRailwayVerge(scene);
  addSkyClouds(scene);
  return sceneryObstacles;
}

/** Ground-following tracks, bunchgrass and layered sandstone around the county. */
function addFrontierScenery(scene: THREE.Scene, sandMap: THREE.Texture): TerrainObstacle[] {
  const random = seededRandom(18041), obstacles: TerrainObstacle[] = [];
  const paths = [
    [[-86,47],[-102,53],[FARM.x+13,FARM.z]],
    [[38,-79],[60,-98],[86,-117],[107,-137],[123,-151]],
    [[-2,-105],[-2,-50],[0,0],[-1,45],[-2,89]],
    [[-55,-3],[-20,-3],[15,-3],[55,-3]],
  ];
  const trailMat = new THREE.MeshStandardMaterial({
    map: sandMap, vertexColors: true, roughness: .98, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1,
  });
  const gravelPoints: Array<[number,number]> = [];
  const grassPoints: Array<[number,number]> = [];
  for (const [pathIndex, path] of paths.entries()) {
    const curve = new THREE.CatmullRomCurve3(path.map(([x,z]) => new THREE.Vector3(x!,0,z!)));
    const count = Math.ceil(curve.getLength() * 1.5), pos: number[] = [], uv: number[] = [], color: number[] = [], idx: number[] = [];
    const across = [-1,-.8,-.52,-.32,0,.32,.52,.8,1];
    for (let i=0;i<=count;i++) {
      const p=curve.getPoint(i/count), tangent=curve.getTangent(i/count);
      const width=(pathIndex >= 2 ? 3.4 : 2.05) + Math.sin(i*.13)*.18;
      for (let j=0;j<across.length;j++) {
        const s=across[j]!, x=p.x+tangent.z*s*width, z=p.z-tangent.x*s*width;
        pos.push(x,heightAt(x,z)+.085,z); uv.push((x+360)/720,(360-z)/720);
        const alpha=(1-THREE.MathUtils.smoothstep(Math.abs(s),.68,1))*.92;
        const rut = Math.abs(Math.abs(s)-.42)<.12 ? .83 : 1;
        color.push(1.12*rut,.96*rut,.78*rut,alpha);
        if (i<count && j<across.length-1) { const k=i*across.length+j, n=k+across.length; idx.push(k,n,k+1,k+1,n,n+1); }
      }
      if (i%2===0) {
        for (const side of [-1,1]) {
          const off=side*(1.1+random()*2.1);
          gravelPoints.push([p.x+tangent.z*off,p.z-tangent.x*off]);
          const edge=side*(3+random()*8);
          if (pathIndex < 2) for(let j=0;j<4;j++) grassPoints.push([p.x+tangent.z*edge+(random()-.5)*2,p.z-tangent.x*edge+(random()-.5)*2]);
        }
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(color,4)); geo.setIndex(idx); geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,trailMat); mesh.receiveShadow=true; scene.add(mesh);
  }
  // Tufts collect along the street margins, leaving the travelled lane clear.
  for (let patch=0; patch<115; patch++) {
    const side=random()<.5 ? -1 : 1, cx=side*(9+random()*4), cz=-101+random()*190;
    if (Math.abs(cz+3)<9 || (side<0 && cz>23 && cz<40)) continue;
    for(let i=0;i<5;i++) grassPoints.push([cx+(random()-.5)*1.6,cz+(random()-.5)*2.8]);
  }
  const dummy=new THREE.Object3D(), tint=new THREE.Color();
  const gravel=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
    new THREE.MeshStandardMaterial({color:'#a28a70',roughness:1}),gravelPoints.length);
  gravelPoints.forEach(([x,z],i) => {
    const size=.035+random()*.13;
    dummy.position.set(x,heightAt(x,z)+size*.12,z); dummy.rotation.set(0,random()*Math.PI*2,0);
    dummy.scale.set(size*(.7+random()),size*.34,size*(.7+random())); dummy.updateMatrix(); gravel.setMatrixAt(i,dummy.matrix);
  });
  gravel.receiveShadow=true; addSpatialInstances(scene,gravel);
  const grass=new THREE.InstancedMesh(createGrassTuft(),
    new THREE.MeshStandardMaterial({color:'#e1d4a2',vertexColors:true,roughness:1,side:THREE.DoubleSide}),grassPoints.length);
  grassPoints.forEach(([x,z],i) => {
    dummy.position.set(x,heightAt(x,z)-.025,z); dummy.rotation.set(0,random()*Math.PI*2,0);
    dummy.scale.setScalar(.45+random()*.75); dummy.updateMatrix(); grass.setMatrixAt(i,dummy.matrix);
    tint.setHSL(.12+random()*.07,.22+random()*.17,.42+random()*.20); grass.setColorAt(i,tint);
  });
  grass.receiveShadow=true; addSpatialInstances(scene,grass);
  const rockGeo=new THREE.IcosahedronGeometry(1,3), points=rockGeo.getAttribute('position'), colors: number[]=[];
  const dark=new THREE.Color('#775344'), light=new THREE.Color('#a67958'), c=new THREE.Color();
  for(let i=0;i<points.count;i++) {
    const x=points.getX(i), y=points.getY(i), z=points.getZ(i);
    const rough=1+.10*Math.sin(x*11+z*7)*Math.cos(y*9-z*3);
    points.setXYZ(i,x*rough,y*(.95+.04*Math.sin(x*8)),z*rough);
    const band=.50+.24*Math.sin(y*31+x*2)+.12*Math.sin(y*67+z*3);
    c.copy(dark).lerp(light,THREE.MathUtils.clamp(band,0,1)); colors.push(c.r,c.g,c.b);
  }
  rockGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); rockGeo.computeVertexNormals();
  const rocks: Array<{x:number;z:number;rx:number;ry:number;rz:number}>=[];
  for(let cluster=0;cluster<22;cluster++) {
    const cx=75+random()*130, cz=-245+random()*125;
    for(let j=0;j<4;j++) {
      const x=cx+(random()-.5)*13,z=cz+(random()-.5)*13;
      if(waterLevelAt(x,z)!==undefined || LAND_PADS.some(p=>Math.abs(x-p.x)<p.rx+5 && Math.abs(z-p.z)<p.rz+5)) continue;
      const rx=1.2+random()*3.5, ry=rx*(.5+random()*.55), rz=rx*(.7+random()*.55);
      rocks.push({x,z,rx,ry,rz});
    }
  }
  const rockMesh=new THREE.InstancedMesh(rockGeo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.97}),rocks.length);
  rocks.forEach(({x,z,rx,ry,rz},i) => {
    const ground=heightAt(x,z);
    dummy.position.set(x,ground+ry*.20,z); dummy.rotation.set(0,0,0); dummy.scale.set(rx,ry,rz); dummy.updateMatrix();
    rockMesh.setMatrixAt(i,dummy.matrix);
    obstacles.push({minX:x-rx*.78,maxX:x+rx*.78,minZ:z-rz*.78,maxZ:z+rz*.78,minY:ground-.4,maxY:ground+ry});
  });
  rockMesh.castShadow=true; rockMesh.receiveShadow=true; addSpatialInstances(scene,rockMesh);
  return obstacles;
}

function addSkyClouds(scene: THREE.Scene): void {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: {
      uHorizon: { value: new THREE.Color('#aebdc0') }, uZenith: { value: new THREE.Color('#5582a1') },
      uSun: { value: new THREE.Vector3(0,1,0) }, uMoon: { value: new THREE.Vector3(0,1,0) }, uNight: { value: 0 }, uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDirection;
      void main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      varying vec3 vDirection;
      uniform vec3 uHorizon, uZenith, uSun, uMoon;
      uniform float uNight, uTime;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      void main() {
        vec3 dir=normalize(vDirection);
        float elevation=max(dir.y,0.0);
        vec3 color=mix(uHorizon,uZenith,smoothstep(0.0,0.78,elevation));
        float sunDot=max(dot(dir,normalize(uSun)),0.0);
        color+=vec3(1.0,0.87,0.66)*pow(sunDot,18.0)*0.24*(1.0-uNight);
        color+=vec3(1.0,0.96,0.82)*smoothstep(0.9994,0.9998,sunDot)*(1.0-uNight);
        float moonDot=max(dot(dir,normalize(uMoon)),0.0);
        color+=vec3(0.24,0.31,0.49)*pow(moonDot,20.0)*0.16*uNight;
        vec2 drift=vec2(uTime*0.014,uTime*0.003);
        vec2 p=dir.xz/(elevation+0.16)*2.25+drift;
        float broad=noise(p*1.32);
        float billow=noise(p*3.05+vec2(8.2,-3.7));
        float detail=noise(p*7.2+vec2(-5.1,12.4));
        float wisps=noise(p*16.0+vec2(3.8,19.1));
        float density=broad*0.36+billow*0.25+detail*0.24+wisps*0.15;
        float edgeBreakup=(detail-0.5)*0.055+(wisps-0.5)*0.06;
        float cloudEdge=smoothstep(0.52,0.61,density+edgeBreakup);
        float cloudCover=cloudEdge*smoothstep(0.035,0.21,elevation)*(1.0-uNight*0.84);
        float softDetail=smoothstep(0.32,0.72,detail*0.58+wisps*0.42);
        float sunlit=pow(max(sunDot,0.0),1.8)*(1.0-uNight);
        float horizonWarm=1.0-smoothstep(0.03,0.4,abs(uSun.y));
        vec3 cloudWhite=mix(vec3(0.91,0.95,0.98),vec3(1.0,0.75,0.54),horizonWarm*(1.0-uNight));
        vec3 cloudShadow=mix(vec3(0.055,0.075,0.12),vec3(0.58,0.64,0.70),1.0-uNight);
        float moonlit=pow(moonDot,1.7)*uNight;
        float cloudLight=clamp(0.25+elevation*0.16+sunlit*0.5+moonlit*0.2+softDetail*0.14,0.0,1.0);
        float cloudSelfShadow=0.86+0.14*smoothstep(0.34,0.7,billow*0.65+detail*0.35);
        vec3 cloudColor=mix(cloudShadow,cloudWhite,cloudLight)*cloudSelfShadow;
        color=mix(color,cloudColor,cloudCover*0.96);
        gl_FragColor=vec4(color,1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(370, 96, 48), material);
  dome.name = 'Frontier sky'; dome.renderOrder = -1000; dome.frustumCulled = false;
  scene.add(dome);

  const random=seededRandom(48291);

  const sunCanvas=document.createElement('canvas');sunCanvas.width=sunCanvas.height=512;
  const sunContext=sunCanvas.getContext('2d')!,sunGradient=sunContext.createRadialGradient(256,256,4,256,256,252);
  sunGradient.addColorStop(0,'rgba(255,255,247,1)');sunGradient.addColorStop(.68,'rgba(255,253,232,1)');sunGradient.addColorStop(.9,'rgba(255,241,194,.98)');sunGradient.addColorStop(1,'rgba(255,218,139,0)');
  sunContext.fillStyle=sunGradient;sunContext.fillRect(0,0,512,512);
  const sunTexture=new THREE.CanvasTexture(sunCanvas);sunTexture.colorSpace=THREE.SRGBColorSpace;
  const sunDisc=new THREE.Mesh(new THREE.SphereGeometry(8.4,48,32),new THREE.MeshBasicMaterial({map:sunTexture,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
  sunDisc.name='Frontier sun disc';sunDisc.renderOrder=-996;sunDisc.frustumCulled=false;scene.add(sunDisc);

  const moonCanvas=document.createElement('canvas');moonCanvas.width=moonCanvas.height=512;
  const moonContext=moonCanvas.getContext('2d')!,moonBase=moonContext.createRadialGradient(210,190,20,260,260,330);
  moonBase.addColorStop(0,'#f0f0e9');moonBase.addColorStop(.7,'#c3c8c8');moonBase.addColorStop(1,'#727b82');
  moonContext.fillStyle=moonBase;moonContext.fillRect(0,0,512,512);
  for(let i=0;i<115;i++) {
    const x=(i*197+71)%512,y=(i*311+29)%512,r=4+(i*17)%25;
    const crater=moonContext.createRadialGradient(x-r*.3,y-r*.35,1,x,y,r);
    crater.addColorStop(0,'rgba(247,247,238,.32)');crater.addColorStop(.62,'rgba(116,126,132,.15)');crater.addColorStop(1,'rgba(70,79,86,.24)');
    moonContext.fillStyle=crater;moonContext.beginPath();moonContext.arc(x,y,r,0,Math.PI*2);moonContext.fill();
  }
  const moonTexture=new THREE.CanvasTexture(moonCanvas);moonTexture.colorSpace=THREE.SRGBColorSpace;
  const moonDisc=new THREE.Mesh(new THREE.SphereGeometry(5.7,40,28),new THREE.MeshBasicMaterial({map:moonTexture,toneMapped:false}));
  moonDisc.name='Frontier moon disc';moonDisc.renderOrder=-996;moonDisc.frustumCulled=false;scene.add(moonDisc);

  const glowCanvas=document.createElement('canvas');glowCanvas.width=glowCanvas.height=256;
  const glowContext=glowCanvas.getContext('2d')!,glowGradient=glowContext.createRadialGradient(128,128,3,128,128,128);
  glowGradient.addColorStop(0,'rgba(255,255,243,.95)');glowGradient.addColorStop(.18,'rgba(255,239,190,.46)');glowGradient.addColorStop(.48,'rgba(255,208,129,.13)');glowGradient.addColorStop(1,'rgba(255,190,110,0)');
  glowContext.fillStyle=glowGradient;glowContext.fillRect(0,0,256,256);
  const glowTexture=new THREE.CanvasTexture(glowCanvas);glowTexture.colorSpace=THREE.SRGBColorSpace;
  const sunGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture,color:'#fff0c8',transparent:true,opacity:.9,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending}));
  sunGlow.scale.set(82,82,1);sunGlow.renderOrder=-995;scene.add(sunGlow);
  const moonGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture,color:'#bfd2ef',transparent:true,opacity:.42,depthWrite:false,toneMapped:false}));
  moonGlow.scale.set(34,34,1);moonGlow.renderOrder=-995;scene.add(moonGlow);

  const starPositions:number[]=[];
  for(let i=0;i<1600;i++) {
    const y=.025+random()*.975,angle=random()*Math.PI*2,radius=360,ring=Math.sqrt(1-y*y);
    starPositions.push(Math.cos(angle)*ring*radius,y*radius,Math.sin(angle)*ring*radius);
  }
  const starGeometry=new THREE.BufferGeometry();starGeometry.setAttribute('position',new THREE.Float32BufferAttribute(starPositions,3));
  const starMaterial=new THREE.PointsMaterial({color:'#e2eaff',size:1.5,sizeAttenuation:false,transparent:true,opacity:0,depthWrite:false,toneMapped:false});
  const stars=new THREE.Points(starGeometry,starMaterial);stars.renderOrder=-998;scene.add(stars);
  scene.userData.frontierSkyVisuals={sunDisc,moonDisc,sunGlow,moonGlow,stars};
}

export async function addNaturalTrees(scene: THREE.Scene): Promise<(focus: THREE.Vector3) => void> {
  
  const template = makeCottonwood();
  const bounds = new THREE.Box3().setFromObject(template);
  const sourceHeight = Math.max(0.01, bounds.max.y - bounds.min.y);
  const center = bounds.getCenter(new THREE.Vector3());
  template.updateMatrixWorld(true);
  const sourceMeshes: THREE.Mesh[] = [];
  const leafTint = new THREE.Color('#aab98a');
  template.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const soften = (source: THREE.Material): THREE.Material => {
      if (!(source instanceof THREE.MeshStandardMaterial)) return source;
      const material = source.clone(); material.color.multiply(leafTint); return material;
    };
    object.material = Array.isArray(object.material) ? object.material.map(soften) : soften(object.material);
    sourceMeshes.push(object);
  });
  const placements: Array<{ x: number; z: number; ground: number; height: number; yaw: number; transforms: THREE.Matrix4[] }> = [];
  const detailedCapacity = 12;
  const instances = sourceMeshes.map((source) => {
    const mesh = new THREE.InstancedMesh(source.geometry, source.material, detailedCapacity);
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    scene.add(mesh);
    return mesh;
  });
  const lowTree = new THREE.IcosahedronGeometry(1, 1);
  const lowCanopy = new THREE.InstancedMesh(lowTree, new THREE.MeshStandardMaterial({ color: '#687a4e', roughness: 1 }), 38);
  const lowTrunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.25, 1, 6), new THREE.MeshStandardMaterial({ color: '#594333', roughness: 1 }), 38);
  lowCanopy.castShadow = false;
  lowTrunks.castShadow = false;
  lowCanopy.receiveShadow = false;
  lowTrunks.receiveShadow = false;
  scene.add(lowCanopy, lowTrunks);
  const random = seededRandom(18191);
  const rootMatrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scaleVector = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const addTree = (x: number, z: number, targetHeight: number): void => {
    const scale = targetHeight / sourceHeight, ground = heightAt(x, z);
    position.set(x - center.x * scale, ground - bounds.min.y * scale, z - center.z * scale);
    scaleVector.setScalar(scale);
    const yaw = random() * Math.PI * 2;
    rotation.setFromAxisAngle(up, yaw);
    rootMatrix.compose(position, rotation, scaleVector);
    const transforms = sourceMeshes.map((source) => new THREE.Matrix4().multiplyMatrices(rootMatrix, source.matrixWorld));
    placements.push({ x, z, ground, height: targetHeight, yaw, transforms });
  };
  // Shade trees in the open yards, clear of the street and building footprints.
  for (const [x,z] of [[-34,22],[9,43],[34,44],[-36,-19],[13,-49],[-42,-59],[35,-11],[-35,49]]) {
    addTree(x!, z!, 5.2 + random() * 2.1);
  }
  let placed = 0;
  for (let attempt = 0; attempt < 500 && placed < 30; attempt++) {
    const x = (random() - 0.5) * 410;
    const z = (random() - 0.5) * 410;
    if (!foliageClear(x, z) || Math.abs(heightAt(x + 2, z) - heightAt(x - 2, z)) > 7) continue;
    addTree(x, z, 5.5 + random() * 4.6);
    placed++;
  }
  const liveFoliageDensity = (): number => THREE.MathUtils.clamp(Number(scene.userData.foliageDensity ?? 1), 0.25, 1);
  const dummy = new THREE.Object3D();
  let lastFocusX = Number.POSITIVE_INFINITY;
  let lastFocusZ = Number.POSITIVE_INFINITY;
  let lastFoliageDensity = -1;
  const updateLod = (focus: THREE.Vector3): void => {
    const density = liveFoliageDensity();
    if ((focus.x - lastFocusX) ** 2 + (focus.z - lastFocusZ) ** 2 < 400 && density === lastFoliageDensity) return;
    lastFocusX = focus.x;
    lastFocusZ = focus.z;
    lastFoliageDensity = density;
    placements.sort((a, b) => ((a.x - focus.x) ** 2 + (a.z - focus.z) ** 2) - ((b.x - focus.x) ** 2 + (b.z - focus.z) ** 2));
    const activeCount = Math.max(Math.min(detailedCapacity, placements.length), Math.floor(placements.length * density));
    const detailCount = Math.min(detailedCapacity, activeCount);
    for (let i = 0; i < activeCount; i++) {
      const placement = placements[i]!;
      if (i < detailCount) {
        sourceMeshes.forEach((_, meshIndex) => instances[meshIndex]!.setMatrixAt(i, placement.transforms[meshIndex]!));
        continue;
      }
      dummy.rotation.set(0, placement.yaw, 0);
      dummy.position.set(placement.x, placement.ground + placement.height * 0.62, placement.z);
      dummy.scale.set(placement.height * 0.27, placement.height * 0.36, placement.height * 0.27);
      dummy.updateMatrix();
      lowCanopy.setMatrixAt(i - detailCount, dummy.matrix);
      dummy.position.y = placement.ground + placement.height * 0.17;
      dummy.scale.set(placement.height * 0.035, placement.height * 0.28, placement.height * 0.035);
      dummy.updateMatrix();
      lowTrunks.setMatrixAt(i - detailCount, dummy.matrix);
    }
    instances.forEach((mesh) => { mesh.count = detailCount; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); });
    lowCanopy.count = lowTrunks.count = activeCount - detailCount;
    lowCanopy.instanceMatrix.needsUpdate = lowTrunks.instanceMatrix.needsUpdate = true;
    lowCanopy.computeBoundingSphere(); lowTrunks.computeBoundingSphere();
  };
  updateLod(new THREE.Vector3(0, 0, 0));
  return updateLod;
}

function createGrassTuft(): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [];
  const root = new THREE.Color('#665934'), middle = new THREE.Color('#a99b5c'), tip = new THREE.Color('#b6a975');
  const vertex = (x: number,y: number,z: number,c: THREE.Color): void => { positions.push(x,y,z); colors.push(c.r,c.g,c.b); };
  for (let i=0;i<9;i++) {
    const a=i*2.39996, dx=Math.cos(a), dz=Math.sin(a), h=.24+(i%4)*.055;
    const x=dx*.045, z=dz*.045, w=.014+(i%3)*.003, bx=x+dx*.04, bz=z+dz*.04;
    vertex(x-dz*w,0,z+dx*w,root); vertex(x+dz*w,0,z-dx*w,root); vertex(bx-dz*w*.6,h*.64,bz+dx*w*.6,middle);
    vertex(x+dz*w,0,z-dx*w,root); vertex(bx+dz*w*.6,h*.64,bz-dx*w*.6,middle); vertex(bx-dz*w*.6,h*.64,bz+dx*w*.6,middle);
    vertex(bx-dz*w*.6,h*.64,bz+dx*w*.6,middle); vertex(bx+dz*w*.6,h*.64,bz-dx*w*.6,middle); vertex(x+dx*.12,h,z+dz*.12,tip);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function foliageClear(x: number, z: number): boolean {
  return !LAND_PADS.some((pad) => Math.abs(x - pad.x) < pad.rx * 1.5 && Math.abs(z - pad.z) < pad.rz * 1.5)
    && !(Math.abs(x + 112) < 5 && z > -195 && z < 150)
    && !(x > -120 && x < -91 && [-170, 55, 25, 105].some((stop) => z > stop - 39 && z < stop + 59))
    && Math.hypot(x, z + 5) > 68
    && Math.abs(x - forestCorridorX(z)) > 25
    && Math.hypot(x - WILLOW_CAMP.x, z - WILLOW_CAMP.z) > 27
    && Math.hypot(x + 6, z - 43) > 12
    && Math.hypot(x - 12, z + 7) > 7;
}

function addSpatialInstances(scene: THREE.Scene, source: THREE.InstancedMesh): THREE.InstancedMesh[] {
  const cells = new Map<string, number[]>();
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  for (let i = 0; i < source.count; i++) {
    source.getMatrixAt(i, matrix);
    const key = `${Math.floor(matrix.elements[12]! / 64)},${Math.floor(matrix.elements[14]! / 64)}`;
    const cell = cells.get(key);
    if (cell) cell.push(i);
    else cells.set(key, [i]);
  }
  const meshes: THREE.InstancedMesh[] = [];
  for (const indices of cells.values()) {
    const mesh = new THREE.InstancedMesh(source.geometry, source.material, indices.length);
    mesh.castShadow = source.castShadow;
    mesh.receiveShadow = source.receiveShadow;
    for (let i = 0; i < indices.length; i++) {
      source.getMatrixAt(indices[i]!, matrix);
      mesh.setMatrixAt(i, matrix);
      if (source.instanceColor) { source.getColorAt(indices[i]!, color); mesh.setColorAt(i, color); }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.userData.frontierFoliage = true;
    mesh.userData.fullFoliageCount = indices.length;
    mesh.count = Math.floor(indices.length * THREE.MathUtils.clamp(Number(scene.userData.foliageDensity ?? 1), 0.25, 1));
    scene.add(mesh);
    meshes.push(mesh);
  }
  source.dispose();
  return meshes;
}

function addFoliage(scene: THREE.Scene): void {
  const random = seededRandom(7719);
  const dummy = new THREE.Object3D();
  const scrubGeometry = new THREE.IcosahedronGeometry(1, 1);
  const scrubMaterial = new THREE.MeshStandardMaterial({ color: '#74694a', roughness: 1, flatShading: false });
  const scrub = new THREE.InstancedMesh(scrubGeometry, scrubMaterial, 500);
  const scrubTint = new THREE.Color();
  for (let i = 0; i < scrub.count; i++) {
    let x = (random() - 0.5) * 420;
    let z = (random() - 0.5) * 420;
    let tries = 0;
    while (tries++ < 14 && !foliageClear(x, z)) {
      x = (random() - 0.5) * 420;
      z = (random() - 0.5) * 420;
    }
    const scale = 0.22 + random() * 0.62;
    dummy.position.set(x, heightAt(x, z) + scale * 0.26, z);
    dummy.scale.set(scale * (0.8 + random() * 0.6), scale * 0.52, scale * 0.7);
    dummy.rotation.y = random() * Math.PI;
    dummy.updateMatrix();
    scrub.setMatrixAt(i, dummy.matrix);
    scrubTint.setHSL(0.10 + random() * 0.08, 0.2 + random() * 0.12, 0.29 + random() * 0.13);
    scrub.setColorAt(i, scrubTint);
  }
  scrub.instanceMatrix.needsUpdate = true;
  if (scrub.instanceColor) scrub.instanceColor.needsUpdate = true;
  addSpatialInstances(scene, scrub);

  const grassGeometry = createGrassTuft();
  const grassMaterial = new THREE.MeshStandardMaterial({ color: '#d6cba4', roughness: 1, side: THREE.DoubleSide, vertexColors: true });
  grassMaterial.onBeforeCompile = (shader): void => {
    shader.uniforms.uWindTime = { value: 0 };
    grassMaterial.userData.shader = shader;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWindTime;');
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(uWindTime + position.x * 2.0) * position.y * 0.045;');
  };
  const grass = new THREE.InstancedMesh(grassGeometry, grassMaterial, 3000);
  for (let i = 0; i < grass.count; i++) {
    let x = (random() - 0.5) * 430;
    let z = (random() - 0.5) * 430;
    let tries = 0;
    while (tries++ < 14 && !foliageClear(x, z)) {
      x = (random() - 0.5) * 430;
      z = (random() - 0.5) * 430;
    }
    const scale = 0.35 + random() * 1.05;
    dummy.position.set(x, heightAt(x, z), z);
    dummy.scale.setScalar(scale);
    dummy.rotation.y = random() * Math.PI;
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
  }
  grass.instanceMatrix.needsUpdate = true;
  const grassTiles = addSpatialInstances(scene, grass);
  if (grassTiles[0]) grassTiles[0].userData.shaderTick = (time: number): void => {
    const shader = grassMaterial.userData.shader as { uniforms?: Record<string, { value: unknown }> } | undefined;
    if (shader?.uniforms?.uWindTime) shader.uniforms.uWindTime.value = time;
  };
}

function makeFirGeometry(): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [];
  const add = (source: THREE.BufferGeometry, center: THREE.Vector3, scale: THREE.Vector3, color: THREE.Color): void => {
    const geometry = source.toNonIndexed();
    const attribute = geometry.getAttribute('position');
    for (let i = 0; i < attribute.count; i++) {
      positions.push(center.x + attribute.getX(i) * scale.x, center.y + attribute.getY(i) * scale.y, center.z + attribute.getZ(i) * scale.z);
      colors.push(color.r, color.g, color.b);
    }
    geometry.dispose();
  };
  const trunk = new THREE.CylinderGeometry(0.055, 0.085, 0.34, 6, 1);
  const branch = new THREE.ConeGeometry(1, 1, 9, 1);
  add(trunk, new THREE.Vector3(0, 0.16, 0), new THREE.Vector3(1, 1, 1), new THREE.Color('#554436'));
  add(branch, new THREE.Vector3(0, 0.39, 0), new THREE.Vector3(0.49, 0.62, 0.49), new THREE.Color('#263f35'));
  add(branch, new THREE.Vector3(0, 0.57, 0), new THREE.Vector3(0.38, 0.55, 0.38), new THREE.Color('#315044'));
  add(branch, new THREE.Vector3(0, 0.76, 0), new THREE.Vector3(0.27, 0.48, 0.27), new THREE.Color('#45634f'));
  trunk.dispose(); branch.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function makeFirSnowGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const branch = new THREE.ConeGeometry(1, 1, 9, 1).toNonIndexed();
  const attribute = branch.getAttribute('position');
  for (const [centerY, height, radius] of [[0.53, 0.24, 0.29], [0.69, 0.22, 0.22], [0.83, 0.19, 0.15]]) {
    for (let i = 0; i < attribute.count; i++) {
      positions.push(attribute.getX(i) * radius, centerY + attribute.getY(i) * height, attribute.getZ(i) * radius);
    }
  }
  branch.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Layered conifers follow the alpine forest corridor, with frosted crowns on the north slopes. */
function addAlpineForest(scene: THREE.Scene): void {
  const random = seededRandom(411209), dummy = new THREE.Object3D();
  const placements: Array<{ x: number; z: number; scale: number; snow: boolean }> = [];
  for (let attempt = 0; attempt < 3000 && placements.length < 300; attempt++) {
    const z = -205 + random() * 410;
    const center = forestCorridorX(z);
    const side = random() < 0.5 ? -1 : 1;
    const x = center + side * (28 + random() * 92);
    if (Math.abs(x) > 215) continue;
    if (!foliageClear(x, z) || Math.abs(heightAt(x + 2, z) - heightAt(x - 2, z)) > 7) continue;
    // A small meadow around the deer herd keeps the animals visible between pines.
    if (Math.hypot(x - 197, z + 230) < 31) continue;
    placements.push({ x, z, scale: 8.5 + random() * 6.8, snow: z < -185 && random() < 0.62 });
  }
  const trees = new THREE.InstancedMesh(makeFirGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 }), placements.length);
  const caps = new THREE.InstancedMesh(makeFirSnowGeometry(), new THREE.MeshStandardMaterial({ color: '#e2e9e8', roughness: 0.88 }), placements.filter(p => p.snow).length);
  trees.castShadow = false; trees.receiveShadow = true;
  caps.castShadow = false; caps.receiveShadow = true;
  let capIndex = 0;
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i]!;
    dummy.position.set(p.x, heightAt(p.x, p.z), p.z);
    dummy.scale.set(p.scale * 0.31, p.scale, p.scale * 0.31);
    dummy.rotation.y = random() * Math.PI * 2;
    dummy.updateMatrix(); trees.setMatrixAt(i, dummy.matrix);
    if (p.snow) caps.setMatrixAt(capIndex++, dummy.matrix);
  }
  trees.instanceMatrix.needsUpdate = true; trees.computeBoundingSphere();
  caps.count = capIndex; caps.instanceMatrix.needsUpdate = true; caps.computeBoundingSphere();
  trees.name = 'Pine forest along the alpine corridor';
  caps.name = 'Snow on the north-facing pines';
  for (const foliage of [trees, caps]) { foliage.userData.frontierFoliage = true; foliage.userData.fullFoliageCount = foliage.count; }
  scene.add(trees, caps);
}

function addRailwayVerge(scene: THREE.Scene): void {
  const random = seededRandom(84732);
  const stations = [-170, 25, 55, 105];
  const clear = (x: number, z: number): boolean => {
    if (x < -158 || x > -68 || z < -225 || z > 160) return false;
    if (x > -116 && x < -102) return false; // Rails and connecting walkway.
    if (x >= -105 && x <= -88 && stations.some(s => z > s + 8 && z < s + 49)) return false;
    // Leave the approaches from the town side open.
    if (x > -91 && stations.some(s => Math.abs(z - (s + 45 - (x + 90) * 1.1)) < 2.8)) return false;
    return waterLevelAt(x, z) === undefined && !LAND_PADS.some(p => Math.abs(x - p.x) < p.rx + 2 && Math.abs(z - p.z) < p.rz + 2);
  };
  const grassPositions: number[] = [], grassColors: number[] = [];
  const vertex = (x: number, y: number, z: number, shade: number): void => {
    grassPositions.push(x, y, z); grassColors.push(shade, shade, shade);
  };
  for (let blade = 0; blade < 7; blade++) {
    const angle = blade * 2.39996, dx = Math.cos(angle), dz = Math.sin(angle);
    const h = 0.32 + random() * 0.34, reach = 0.10 + random() * 0.17;
    const sx = -dz * 0.027, sz = dx * 0.027;
    vertex(-sx, 0, -sz, 0.50); vertex(sx, 0, sz, 0.50);
    vertex(dx * reach * 0.45 + sx * 0.5, h * 0.62, dz * reach * 0.45 + sz * 0.5, 0.90);
    vertex(-sx, 0, -sz, 0.50);
    vertex(dx * reach * 0.45 + sx * 0.5, h * 0.62, dz * reach * 0.45 + sz * 0.5, 0.90);
    vertex(dx * reach * 0.45 - sx * 0.5, h * 0.62, dz * reach * 0.45 - sz * 0.5, 0.90);
    vertex(dx * reach * 0.45 - sx * 0.5, h * 0.62, dz * reach * 0.45 - sz * 0.5, 0.90);
    vertex(dx * reach * 0.45 + sx * 0.5, h * 0.62, dz * reach * 0.45 + sz * 0.5, 0.90);
    vertex(dx * reach, h, dz * reach, 1);
  }
  const grassGeometry = new THREE.BufferGeometry();
  grassGeometry.setAttribute('position', new THREE.Float32BufferAttribute(grassPositions, 3));
  grassGeometry.setAttribute('color', new THREE.Float32BufferAttribute(grassColors, 3));
  grassGeometry.computeVertexNormals();

  // Bake a small cluster of leafy branches into one reusable shrub geometry.
  const shrubPositions: number[] = [], shrubColors: number[] = [];
  const leaf = new THREE.IcosahedronGeometry(1, 0);
  const stem = new THREE.CylinderGeometry(0.035, 0.055, 1, 4).toNonIndexed();
  const append = (geometry: THREE.BufferGeometry, center: THREE.Vector3, scale: THREE.Vector3, tint: THREE.Color): void => {
    const pos = geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      shrubPositions.push(center.x + pos.getX(i) * scale.x, center.y + pos.getY(i) * scale.y, center.z + pos.getZ(i) * scale.z);
      shrubColors.push(tint.r, tint.g, tint.b);
    }
  };
  const stemColor = new THREE.Color('#786047'), leafColor = new THREE.Color('#bac39a');
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5, x = Math.cos(angle) * 0.25, z = Math.sin(angle) * 0.25;
    const h = 0.38 + random() * 0.25;
    append(stem, new THREE.Vector3(x * 0.5, h * 0.42, z * 0.5), new THREE.Vector3(1, h * 0.8, 1), stemColor);
    append(leaf, new THREE.Vector3(x, h, z), new THREE.Vector3(0.25, 0.21, 0.25), leafColor);
  }
  const shrubGeometry = new THREE.BufferGeometry();
  shrubGeometry.setAttribute('position', new THREE.Float32BufferAttribute(shrubPositions, 3));
  shrubGeometry.setAttribute('color', new THREE.Float32BufferAttribute(shrubColors, 3));
  shrubGeometry.computeVertexNormals();
  leaf.dispose(); stem.dispose();

  const flowerPositions: number[] = [], flowerColors: number[] = [];
  const flowerVertex = (x: number, y: number, z: number, color: THREE.Color): void => {
    flowerPositions.push(x, y, z); flowerColors.push(color.r, color.g, color.b);
  };
  const stemTint = new THREE.Color('#6b8146'), petalTint = new THREE.Color('#e0b75b');
  for (let i = 0; i < 3; i++) {
    const x = Math.cos(i * 2.1) * 0.16, z = Math.sin(i * 2.1) * 0.16, y = 0.35 + random() * 0.24;
    flowerVertex(x - 0.014, 0, z, stemTint); flowerVertex(x + 0.014, 0, z, stemTint); flowerVertex(x, y, z, stemTint);
    for (let p = 0; p < 5; p++) {
      const a = p * Math.PI * 2 / 5, b = a + 0.7;
      flowerVertex(x, y - 0.015, z, petalTint);
      flowerVertex(x + Math.cos(a) * 0.075, y + 0.025, z + Math.sin(a) * 0.075, petalTint);
      flowerVertex(x + Math.cos(b) * 0.075, y + 0.025, z + Math.sin(b) * 0.075, petalTint);
    }
  }
  const flowerGeometry = new THREE.BufferGeometry();
  flowerGeometry.setAttribute('position', new THREE.Float32BufferAttribute(flowerPositions, 3));
  flowerGeometry.setAttribute('color', new THREE.Float32BufferAttribute(flowerColors, 3));
  flowerGeometry.computeVertexNormals();

  type Placement = { x: number; z: number; scale: number; color: THREE.Color };
  const grasses: Placement[] = [], shrubs: Placement[] = [], stones: Placement[] = [], flowers: Placement[] = [];
  const grassPalette = ['#aa9d66', '#89965e', '#9b955e', '#758354'].map(c => new THREE.Color(c));
  const shrubPalette = ['#819568', '#87906a', '#708455'].map(c => new THREE.Color(c));
  const rockPalette = ['#927456', '#a18a69', '#796653'].map(c => new THREE.Color(c));
  const pick = (palette: THREE.Color[]): THREE.Color => palette[Math.floor(random() * palette.length)]!;
  for (let patch = 0; patch < 76; patch++) {
    const cx = -158 + random() * 90, cz = -225 + random() * 385;
    const spread = 1.8 + random() * 4.2;
    for (let j = 0; j < 24; j++) {
      const angle = random() * Math.PI * 2, radius = Math.sqrt(random()) * spread;
      const x = cx + Math.cos(angle) * radius, z = cz + Math.sin(angle) * radius;
      if (clear(x, z)) grasses.push({ x, z, scale: 0.55 + random() * 0.85, color: pick(grassPalette) });
    }
    if (clear(cx, cz)) {
      shrubs.push({ x: cx, z: cz, scale: 0.65 + random() * 1.1, color: pick(shrubPalette) });
      if (random() < 0.65) for (let j = 0; j < 3; j++) {
        const x = cx + (random() - 0.5) * 4, z = cz + (random() - 0.5) * 4;
        if (clear(x, z)) flowers.push({ x, z, scale: 0.65 + random() * 0.7, color: new THREE.Color(1, 1, 1) });
      }
      for (let j = 0; j < 2; j++) {
        const x = cx + (random() - 0.5) * 4, z = cz + (random() - 0.5) * 4;
        if (clear(x, z)) stones.push({ x, z, scale: 0.16 + random() ** 2 * 1.05, color: pick(rockPalette) });
      }
    }
  }
  const dummy = new THREE.Object3D();
  const populate = (geometry: THREE.BufferGeometry, material: THREE.Material, placements: Placement[], rock: boolean): void => {
    const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
    mesh.receiveShadow = true; mesh.castShadow = rock;
    placements.forEach(({ x, z, scale, color }, i) => {
      dummy.position.set(x, heightAt(x, z) + (rock ? scale * 0.09 : -0.035), z);
      dummy.rotation.set(0, random() * Math.PI * 2, 0);
      dummy.scale.set(scale * (rock ? 1.2 : 1), scale * (rock ? 0.58 : 1), scale);
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, color);
    });
    addSpatialInstances(scene, mesh);
  };
  populate(grassGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), grasses, false);
  populate(shrubGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }), shrubs, false);
  populate(flowerGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), flowers, false);
  populate(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), stones, true);
}

const shaderTicks = new WeakMap<THREE.Scene, Array<(time: number) => void>>();
export function setWaterTime(scene: THREE.Scene, time: number): void {
  updateWaterSurfaces(time);
  let ticks = shaderTicks.get(scene);
  if (!ticks) {
    ticks = [];
    for (const object of scene.children) {
      const tick = object.userData.shaderTick as ((value: number) => void) | undefined;
      if (tick) ticks.push(tick);
    }
    shaderTicks.set(scene, ticks);
  }
  for (const tick of ticks) tick(time);
}

export function setupLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer): { sun: THREE.DirectionalLight; ambient: THREE.HemisphereLight; update(time: number, focus?: THREE.Vector3): void } {
  const ambient = new THREE.HemisphereLight('#dce9ee', '#594638', 2.1);
  scene.add(ambient);
  const fill = new THREE.AmbientLight('#e6edfc', 0.38);
  scene.add(fill);
  const sun = new THREE.DirectionalLight('#ffe0b0', 3.5);
  sun.position.set(-110, 130, 75);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -60;
  sun.shadow.camera.right = 60;
  sun.shadow.camera.top = 60;
  sun.shadow.camera.bottom = -60;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 230;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00025;
  scene.add(sun);
  sun.target.position.set(0, 0, 0);
  scene.add(sun.target);
  const moon = new THREE.DirectionalLight('#b9cbed', 0);
  moon.position.set(130, 95, -70);
  scene.add(moon);
  scene.add(moon.target);
  const dayAmbient = new THREE.Color('#dce9ee');
  const nightAmbient = new THREE.Color('#9aaed0');
  const dayGround = new THREE.Color('#594638');
  const nightGround = new THREE.Color('#252d3d');
  const nightSky = new THREE.Color('#080d18');
  const nightZenith = new THREE.Color('#02040a');
  const sky = new THREE.Color();
  const sunWarm = new THREE.Color('#fff5df');
  const daySky = new THREE.Color('#a7c2d0');
  const sunsetSky = new THREE.Color('#d6a07a');
  const shadowFocus = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  const skyDome = scene.getObjectByName('Frontier sky') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined;
  const skyVisuals=scene.userData.frontierSkyVisuals as {sunDisc:THREE.Mesh;moonDisc:THREE.Mesh;sunGlow:THREE.Sprite;moonGlow:THREE.Sprite;stars:THREE.Points}|undefined;
  const sunDirection=new THREE.Vector3(),moonDirection=new THREE.Vector3(),skyCenter=new THREE.Vector3();
  const sunOrbit=new THREE.Vector3(),moonOrbit=new THREE.Vector3();
  let lastShadowRefresh = Number.NEGATIVE_INFINITY;
  scene.background = sky;
  // A coarse sky gradient feeds image-based lighting so PBR materials (cloth,
  // metal buckles, horse coats, wet rock) pick up real reflections and ambient
  // specular highlights instead of rendering as flat, plasticky matte surfaces.
  const envMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, fog: false, toneMapped: false,
    uniforms: {
      uHorizon: { value: new THREE.Color('#aebdc0') },
      uZenith: { value: new THREE.Color('#5582a1') },
      uSun: { value: new THREE.Vector3(0, 1, 0) },
      uWarmth: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uHorizon, uZenith, uSun; uniform float uWarmth;
      void main(){
        vec3 dir=normalize(vDir);
        float elevation=max(dir.y,0.0);
        vec3 color=mix(uHorizon,uZenith,smoothstep(0.0,0.78,elevation));
        float sunDot=max(dot(dir,normalize(uSun)),0.0);
        color+=vec3(1.0,0.85,0.6)*pow(sunDot,8.0)*0.5*uWarmth;
        gl_FragColor=vec4(color,1.0);
      }
    `,
  });
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), envMaterial));
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  let envRenderTarget: THREE.WebGLRenderTarget | null = null;
  let lastEnvRefresh = Number.NEGATIVE_INFINITY;
  return {
    sun,
    ambient,
    update(time: number, focus?: THREE.Vector3): void {
      // A complete orbit lasts ten real-time minutes: five minutes of daylight and five of night.
      const dayCycleSeconds = 600;
      const phase = (time % dayCycleSeconds) / dayCycleSeconds;
      const angle = phase * Math.PI * 2;
      const focusX = focus?.x ?? 0, focusY = focus?.y ?? 0, focusZ = focus?.z ?? 0;
      sunOrbit.set(Math.cos(angle),Math.sin(angle),0.16).normalize();
      moonOrbit.copy(sunOrbit).negate();
      const focusDx = focusX - shadowFocus.x, focusDy = focusY - shadowFocus.y, focusDz = focusZ - shadowFocus.z;
      if (time - lastShadowRefresh >= 0.8 || focusDx * focusDx + focusDy * focusDy + focusDz * focusDz > 36) {
        renderer.shadowMap.needsUpdate = true;
        lastShadowRefresh = time;
        shadowFocus.set(focusX, focusY, focusZ);
      }
      sun.position.set(focusX + sunOrbit.x * 150, focusY + sunOrbit.y * 150, focusZ + sunOrbit.z * 150);
      sun.target.position.set(focusX, focusY, focusZ);
      const warmth = THREE.MathUtils.smoothstep(Math.sin(angle), -0.1, 0.45);
      sun.color.set('#ffe5bf').lerp(sunWarm, warmth);
      const daylight = THREE.MathUtils.smoothstep(sunOrbit.y, -0.08, 0.16);
      sun.intensity = daylight * (0.25 + warmth * 2.95);
      const night = 1 - daylight;
      renderer.toneMappingExposure = 0.96 + daylight * 0.07 + night * 0.45;
      fill.intensity = 0.22 + night * 0.18;
      moon.position.set(focusX + moonOrbit.x * 170, focusY + moonOrbit.y * 170, focusZ + moonOrbit.z * 170);
      moon.target.position.set(focusX, focusY, focusZ);
      moon.intensity = night * 2.3;
      ambient.intensity = 1.45 + warmth * 0.15 - night * 0.3;
      ambient.color.copy(dayAmbient).lerp(nightAmbient, night * 0.96);
      ambient.groundColor.copy(dayGround).lerp(nightGround, night * 0.92);
      sky.copy(daySky).lerp(sunsetSky, (1 - warmth) * daylight * 0.55).lerp(nightSky, night);
      if (time - lastEnvRefresh >= 4) {
        lastEnvRefresh = time;
        (envMaterial.uniforms.uHorizon!.value as THREE.Color).copy(sky);
        (envMaterial.uniforms.uZenith!.value as THREE.Color).set('#477ba4').lerp(nightZenith, night);
        (envMaterial.uniforms.uSun!.value as THREE.Vector3).copy(sun.position).sub(sun.target.position).normalize();
        envMaterial.uniforms.uWarmth!.value = warmth * daylight;
        const previousEnv = envRenderTarget;
        envRenderTarget = pmremGenerator.fromScene(envScene, 0, 0.1, 100);
        scene.environment = envRenderTarget.texture;
        previousEnv?.dispose();
      }
      if (skyDome) {
        skyDome.position.set(focusX, focusY, focusZ);
        const uniforms = skyDome.material.uniforms;
        (uniforms.uHorizon!.value as THREE.Color).copy(sky);
        (uniforms.uZenith!.value as THREE.Color).set('#477ba4').lerp(nightZenith, night);
        (uniforms.uSun!.value as THREE.Vector3).copy(sun.position).sub(sun.target.position).normalize();
        (uniforms.uMoon!.value as THREE.Vector3).copy(moon.position).sub(moon.target.position).normalize();
        uniforms.uNight!.value = night; uniforms.uTime!.value = time;
      }
      if(skyVisuals) {
        sunDirection.copy(sun.position).sub(sun.target.position).normalize();
        moonDirection.copy(moon.position).sub(moon.target.position).normalize();
        skyCenter.set(focusX,focusY,focusZ);
        skyVisuals.sunDisc.position.copy(skyCenter).addScaledVector(sunDirection,338);
        skyVisuals.sunDisc.visible=sunDirection.y>0;
        skyVisuals.sunGlow.position.copy(skyVisuals.sunDisc.position);
        skyVisuals.sunGlow.visible=skyVisuals.sunDisc.visible;
        (skyVisuals.sunGlow.material as THREE.SpriteMaterial).opacity = skyVisuals.sunDisc.visible ? .55 + warmth * .28 : 0;
        skyVisuals.moonDisc.position.copy(skyCenter).addScaledVector(moonDirection,338);
        skyVisuals.moonDisc.visible=moonDirection.y>0;
        skyVisuals.moonGlow.position.copy(skyVisuals.moonDisc.position);
        skyVisuals.moonGlow.visible=skyVisuals.moonDisc.visible;
        (skyVisuals.moonGlow.material as THREE.SpriteMaterial).opacity = skyVisuals.moonDisc.visible ? .68 : 0;
        skyVisuals.stars.position.copy(skyCenter);
        skyVisuals.stars.visible=night>.06;
        (skyVisuals.stars.material as THREE.PointsMaterial).opacity=night*(.82+Math.sin(time*2.4)*.08);
      }
      (scene.fog as THREE.FogExp2).color.copy(scene.background as THREE.Color);
    },
  };
}

export function createWorldRefs(scene: THREE.Scene): WorldRefs {
  return {
    scene,
    terrainHeight: heightAt,
    boardPosition: new THREE.Vector3(12, heightAt(12, -7), -7),
    // Start the rideable imported black horse beside the Cinderwash sale pens.
    horsePosition: new THREE.Vector3(62, heightAt(62, 7), 7),
    campPosition: new THREE.Vector3(WILLOW_CAMP.x, heightAt(WILLOW_CAMP.x, WILLOW_CAMP.z), WILLOW_CAMP.z),
    canyonPosition: new THREE.Vector3(128, heightAt(128, -166), -166),
    clockTime: 30,
  };
}
