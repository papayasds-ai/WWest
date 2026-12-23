import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { REGIONS, OASIS, LAND_PADS, biomeAt } from './landscape';
import { heightAt, oasisWaterLevel } from './terrain';
import type { GroundCollider, BuildingInterior } from './settlement';
import type { InteriorDesign } from './interiors';
import { createWaterSurface } from '../graphics/waterSurface';

export const WORLD_LIMIT = 230;
export const REGION_SITES = {
  blackwood: ['Jonah’s Timber Lodge', 'Blackwood Mine Office', 'Waterfall Camp', 'Timber Station'],
  frost: ['Frostfang Homestead', 'Logging Office', 'Frozen Lake Camp', 'Northern Station'],
  pinecreek: ['Pinecreek Ranger Post', 'Pine Creek Mill', 'Lookout Camp', 'Pinecreek Station'],
  desert: ['Red Dune Camp', 'Abandoned Survey Office', 'Canyon Settlement', 'Desert Station'],
  raven: ['Raven Ridge Outpost', 'Highlands Mine', 'Eagle Pass Camp', 'Ridge Lookout'],
  bayou: ['Marsh Lord City', 'Marsh Trading Post', 'Cypress Camp', 'Bayou Ferry House'],
  saint: ['Denis Grand Hotel', 'Whitmore Company Office', 'Territory Hall', 'Denis Freight House'],
} as const;
const offsets: Array<[number, number]> = [[-70, -54], [-24, 28], [34, -18], [82, 64]];
export function regionalSite(id: keyof typeof REGION_SITES, index: number): THREE.Vector3 {
  const region = REGIONS.find(r => r.id === id)!;
  if (id === 'bayou') {
    const bayouOffsets: Array<[number, number]> = [[0, 84], [-205, 20], [205, -12], [0, -186]];
    const [dx, dz] = bayouOffsets[index]!;
    const x = region.x + dx, z = region.z + dz;
    return new THREE.Vector3(x, heightAt(x, z), z + (index === 0 ? 0 : 6));
  }
  const cityOffsets: Array<[number, number]> = [[-34, -24], [22, -28], [-16, 22], [38, 30]];
  const [dx, dz] = (id === 'saint' ? cityOffsets : offsets)[index]!;
  const x = region.x + dx, z = region.z + dz;
  return new THREE.Vector3(x, heightAt(x, z), z + 6);
}
const tileSize = 240;
const central = (x: number, z: number): boolean => Math.abs(x) <= 1 && Math.abs(z) <= 1;
function random(seed: number): () => number {
  let n = seed >>> 0;
  return () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
}
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const coneGeo = new THREE.ConeGeometry(1, 1, 7);
const triangleGeo = (() => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, 0, .5, 0], 3));
  geometry.setIndex([0, 1, 2]); geometry.computeVertexNormals();
  return geometry;
})();
function makeLayeredPine(): THREE.BufferGeometry {
  const positions: number[] = [];
  const cone = new THREE.ConeGeometry(1, 1, 9, 1).toNonIndexed();
  const source = cone.getAttribute('position');
  for (const [centerY, height, radius] of [[-0.18, 0.65, 0.52], [0.02, 0.59, 0.40], [0.21, 0.56, 0.29]]) {
    for (let i = 0; i < source.count; i++) positions.push(source.getX(i) * radius, centerY + source.getY(i) * height, source.getZ(i) * radius);
  }
  cone.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}
const pineGeo = makeLayeredPine();
const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
const rockGeo = new THREE.DodecahedronGeometry(1, 1);
const marshWater = new THREE.MeshStandardMaterial({ color: '#477d76', roughness: .3, metalness: .06, transparent: true, opacity: .82, depthWrite: false, side: THREE.DoubleSide });
const standard = (color: string): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: 0.91 });
const mats = {
  timber: standard('#795639'), dark: standard('#49392b'), stone: standard('#a4967b'), plaster: standard('#c8ac7b'),
  brick: standard('#9d654d'), green: standard('#486b50'), snow: standard('#d7e0df'), gold: standard('#b99858'),
  roof: standard('#59544a'), glass: new THREE.MeshStandardMaterial({ color: '#89afb1', roughness: 0.24, emissive: '#76512d', emissiveIntensity: 0.22 }),
  cloth: standard('#8d6550'), sand: standard('#c6a46c'), leaf: standard('#668746'), pine: standard('#45624d'),
  cactus: standard('#738956'), water: new THREE.MeshStandardMaterial({ color: '#388e91', roughness: 0.22, metalness: 0.22 }),
  marshWood: standard('#604632'), marshPlank: standard('#916a46'), marshTrim: standard('#392d25'),
  marshRed: standard('#71352d'), marshCream: standard('#d9c8a7'), marshBlue: standard('#526e75'),
  marshIron: standard('#2e302e'), marshRoof: standard('#353634'), marshCopper: standard('#76523b'),
};
const marshFencePeak = mats.marshPlank.clone(); marshFencePeak.side = THREE.DoubleSide;
const regionBulbGeo = new THREE.SphereGeometry(0.14, 12, 10);
const regionBulbMat = new THREE.MeshBasicMaterial({ color: '#ffdb9b', toneMapped: false });
type Batch = { geometry: THREE.BufferGeometry; material: THREE.Material; transforms: THREE.Matrix4[] };
export class FrontierRegions {
  readonly walls: GroundCollider[] = [];
  readonly interiors: BuildingInterior[] = [];
  private readonly tiles = new Map<string, THREE.Group>();
  private readonly batches = new Map<string, Batch>();
  private readonly dummy = new THREE.Object3D();
  private readonly leafGeo: THREE.BufferGeometry;
  private lastX = Infinity;
  private lastZ = Infinity;
  constructor(private readonly scene: THREE.Scene, private readonly design: InteriorDesign) {
    this.leafGeo = this.makeFrond();
    // Keep the authored generators available for reference while the imported
    // GLB scenes own all town-building visuals.
    void this.buildPinecreekTown;
    void this.buildHouse;
    void this.buildMarshLordCity;
    void this.landmark;
    // Town buildings now stream from the imported GLB scenes. Keep the local
    // oasis water and palms, but do not generate procedural town or homestead
    // shells anywhere in the regional map.
    this.buildOasis();
    for (const batch of this.batches.values()) {
      const mesh = new THREE.InstancedMesh(batch.geometry, batch.material, batch.transforms.length);
      batch.transforms.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = true; mesh.receiveShadow = true; this.scene.add(mesh);
    }
  }
  private put(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, pitch = 0): void {
    const key = geo.uuid + mat.uuid;
    let batch = this.batches.get(key);
    if (!batch) { batch = { geometry: geo, material: mat, transforms: [] }; this.batches.set(key, batch); }
    this.dummy.position.set(x, y, z); this.dummy.rotation.set(0, yaw, pitch, 'YXZ'); this.dummy.scale.set(w, h, d);
    this.dummy.updateMatrix(); batch.transforms.push(this.dummy.matrix.clone());
  }
  private box(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, pitch = 0): void {
    this.put(boxGeo, mat, x, y, z, w, h, d, yaw, pitch);
  }
  private sign(text: string, x: number, y: number, z: number, width: number, yaw = 0, aspect = 512 / 96): void {
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 96;
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#483629'; ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = '#c9ab72'; ctx.lineWidth = 4; ctx.strokeRect(5, 5, 502, 86);
    ctx.fillStyle = '#f2dfb5'; ctx.font = 'bold 32px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text.toUpperCase(), 256, 48, 480);
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width / aspect), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
    mesh.position.set(x, y, z); mesh.rotation.y = yaw; this.scene.add(mesh);
  }
  private wall(x: number, z: number, w: number, d: number, floor: number, height: number): void {
    this.walls.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: floor - 0.25, maxY: floor + height });
  }
  private buildHouse(x: number, z: number, title: string, style: string, index: number): void {
    const w = style === 'city' ? 12 : 10, d = 8, h = style === 'city' ? 4.8 : 3.6;
    let highest = -Infinity, lowest = Infinity;
    for (let ix = 0; ix <= 6; ix++) for (let iz = 0; iz <= 4; iz++) {
      const ground = heightAt(x - w / 2 + w * ix / 6, z - d / 2 + d * iz / 4);
      highest = Math.max(highest, ground); lowest = Math.min(lowest, ground);
    }
    const y = highest + 0.03;
    const footingBottom = lowest - 0.35;
    const wall = style === 'city' ? mats.brick : style === 'desert' ? mats.plaster : style === 'marsh' ? mats.green : mats.timber;
    this.box(mats.stone, x, (footingBottom + y) / 2, z, w + 0.4, y - footingBottom, d + 0.4);
    this.box(mats.stone, x, y + 0.03, z, w + 0.4, 0.18, d + 0.4);
    this.box(mats.dark, x, y + 0.12, z, w - 0.2, 0.12, d - 0.2);
    this.box(wall, x - w / 2, y + h / 2, z, 0.25, h, d);
    this.box(wall, x + w / 2, y + h / 2, z, 0.25, h, d);
    this.box(wall, x, y + h / 2, z - d / 2, w, h, 0.25);
    for (const side of [-1, 1]) {
      this.box(wall, x + side * (w / 4 + 0.55), y + h / 2, z + d / 2, w / 2 - 1.1, h, 0.25);
      this.box(mats.dark, x + side * w * 0.31, y + 2.12, z + d / 2 + 0.14, 1.55, 1.48, 0.12);
      this.box(mats.glass, x + side * w * 0.31, y + 2.12, z + d / 2 + 0.21, 1.32, 1.24, 0.06);
      this.box(mats.gold, x + side * w * 0.31, y + 2.12, z + d / 2 + 0.25, 0.055, 1.3, 0.045);
      this.box(mats.dark, x + side * 1.1, y + 1.23, z + d / 2 + 0.13, 0.15, 2.46, 0.22);
      this.wall(x + side * (w / 4 + 0.55), z + d / 2, w / 2 - 1.1, 0.25, y, h);
    }
    this.box(wall, x, y + (h + 2.45) / 2, z + d / 2, 2.2, h - 2.45, 0.25);
    this.box(mats.dark, x, y + h, z, w + 0.5, 0.22, d + 0.5);
    if (style !== 'city' && style !== 'desert') {
      const rise = style === 'snow' ? 1.7 : 1.3;
      for (const side of [-1, 1]) {
        this.box(style === 'snow' ? mats.snow : mats.roof, x + side * w / 4, y + h + rise / 2, z, Math.hypot(w / 2, rise) + 0.4, 0.18, d + 0.7, 0, side * Math.atan2(rise, w / 2));
      }
    } else {
      this.box(mats.stone, x, y + h + 0.22, z + d / 2, w + 0.6, 0.3, 0.35);
    }
    this.box(mats.timber, x - w * 0.28, y + 0.7, z - 1.8, 1.8, 1.2, 0.7);
    this.box(mats.gold, x - w * 0.28, y + 1.34, z - 1.8, 1.9, 0.1, 0.8);
    this.box(mats.timber, x + w * 0.28, y + 0.44, z - 1.2, 1.2, 0.8, 1.7);
    this.box(mats.cloth, x + w * 0.28, y + 0.89, z - 1.2, 1.12, 0.16, 1.6);
    this.wall(x - w / 2, z, 0.25, d, y, h); this.wall(x + w / 2, z, 0.25, d, y, h);
    this.wall(x, z - d / 2, w, 0.25, y, h);
    this.interiors.push({ minX: x - w / 2 + 0.2, maxX: x + w / 2 - 0.2, minZ: z - d / 2 + 0.2, maxZ: z + d / 2 - 0.2, door: new THREE.Vector3(x, y + 1.5, z + d / 2 + 0.5) });
    this.design.lamp(x, y + h - 0.15, z, 0.4, 40);
    const porchLamp = new THREE.Mesh(regionBulbGeo, regionBulbMat);
    porchLamp.position.set(x, y + 2.85, z + d / 2 + 0.46);
    this.scene.add(porchLamp);
    const porchLight = new THREE.PointLight('#ffd18a', 5.2, 23, 2);
    porchLight.position.copy(porchLamp.position);
    porchLight.userData.performanceBudgeted = true;
    this.scene.add(porchLight);
    this.sign(title, x, y + h - 0.44, z + d / 2 + 0.2, Math.min(w * 0.72, 5.6));
    if (index % 2 === 0) this.box(mats.stone, x + w * 0.32, y + h + 0.65, z - 2, 0.55, 1.2, 0.55);
  }
  private buildMarshLordCity(cx: number, cz: number): void {
    const halfWidth = 112, halfDepth = 84, gateHalf = 13;
    const north = cz - halfDepth, south = cz + halfDepth, west = cx - halfWidth, east = cx + halfWidth;
    const buildEdge = (x1: number, z1: number, x2: number, z2: number, horizontal: boolean, skipGate = false): void => {
      const length = Math.hypot(x2 - x1, z2 - z1), count = Math.ceil(length / 1.15);
      for (let i = 0; i <= count; i++) {
        const t = i / count, x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
        if (skipGate && Math.abs(x - cx) < gateHalf - .2) continue;
        const ground = heightAt(x, z), plankW = 1.03, fenceH = 4.7;
        this.box(mats.marshPlank, x, ground + fenceH / 2, z, horizontal ? plankW : .34, fenceH, horizontal ? .34 : plankW);
        this.put(triangleGeo, marshFencePeak, x, ground + fenceH + .3, z, horizontal ? plankW : .34, .62, horizontal ? .34 : plankW, horizontal ? 0 : Math.PI / 2);
      }
      const railSegments = Math.ceil(length / 7.5);
      for (let i = 0; i < railSegments; i++) {
        const t0 = i / railSegments, t1 = (i + 1) / railSegments, tm = (t0 + t1) / 2;
        const x = x1 + (x2 - x1) * tm, z = z1 + (z2 - z1) * tm;
        if (skipGate && Math.abs(x - cx) < gateHalf + 3) continue;
        const seg = length / railSegments, ground = (heightAt(x1 + (x2 - x1) * t0, z1 + (z2 - z1) * t0) + heightAt(x1 + (x2 - x1) * t1, z1 + (z2 - z1) * t1)) / 2;
        for (const level of [1.2, 2.65, 4.05]) this.box(mats.marshWood, x, ground + level, z, horizontal ? seg + .15 : .42, .25, horizontal ? .42 : seg + .15);
        if (i % Math.max(1, Math.floor(7.5 / 5.5)) === 0) this.box(mats.marshWood, x, ground + 2.8, z, .72, 5.6, .72);
      }
      const midX = (x1 + x2) / 2, midZ = (z1 + z2) / 2;
      const floor = Math.min(heightAt(x1, z1), heightAt(x2, z2));
      if (horizontal) {
        if (skipGate) {
          this.wall(cx - (halfWidth + gateHalf) / 2, z1, halfWidth - gateHalf, .55, floor, 5.6);
          this.wall(cx + (halfWidth + gateHalf) / 2, z1, halfWidth - gateHalf, .55, floor, 5.6);
        } else this.wall(midX, midZ, length, .55, floor, 5.6);
      } else this.wall(midX, midZ, .55, length, floor, 5.6);
    };
    buildEdge(west, north, east, north, true);
    buildEdge(west, south, east, south, true, true);
    buildEdge(west, north, west, south, false);
    buildEdge(east, north, east, south, false);

    const gateY = heightAt(cx, south) + 6.25;
    for (const side of [-1, 1]) {
      const gx = cx + side * gateHalf;
      this.box(mats.marshWood, gx, heightAt(gx, south) + 3.15, south, 1.5, 6.3, 1.5);
      this.box(mats.marshTrim, gx - side * 2.4, heightAt(gx, south) + 2.2, south - 5.5, .42, 4.2, 10.5);
      for (const level of [1.15, 2.55, 3.9]) this.box(mats.marshPlank, gx - side * 2.4, heightAt(gx, south) + level, south - 5.5, .28, .22, 10.5);
    }
    this.box(mats.marshWood, cx, gateY, south, gateHalf * 2 + 2.5, .9, 1.3);
    this.sign('Marsh Lord City', cx, gateY - .25, south + .76, 22, 0, 9);
    this.sign('Marsh Lord City', cx, gateY - .25, south - .76, 22, Math.PI, 9);

    // A raised plank street connects the gate to the square and keeps the town walkable over the marsh.
    for (let z = south - 6; z >= cz - 71; z -= 10) {
      const ground = heightAt(cx, z);
      this.box(mats.marshPlank, cx, ground + .22, z - 4.5, 12, .35, 10.5);
      for (let x = cx - 5.4; x <= cx + 5.4; x += 1.8) this.box(mats.marshWood, x, ground + .405, z - 4.5, .09, .035, 9.8);
    }
    for (let z = south + 5; z <= south + 20; z += 10) {
      const ground = heightAt(cx, z);
      this.box(mats.marshPlank, cx, ground + .22, z, 12, .35, 10.5);
      for (let x = cx - 5.4; x <= cx + 5.4; x += 1.8) this.box(mats.marshWood, x, ground + .405, z, .09, .035, 9.8);
    }
    for (let x = cx - 51; x <= cx + 51; x += 10) {
      const ground = heightAt(x, cz + 8);
      this.box(mats.marshPlank, x, ground + .2, cz + 8, 10.5, .32, 9.5);
      for (let z = cz + 4; z <= cz + 12; z += 1.7) this.box(mats.marshWood, x, ground + .37, z, 10, .035, .08);
    }

    // Low street lamps lead from the gate into the imported town layout.
    for (const z of [-54, -31, -6, 20, 46, 68]) for (const side of [-1, 1]) {
      const x = cx + side * 10, zz = cz + z, ground = heightAt(x, zz);
      this.box(mats.marshIron, x, ground + 2, zz, .19, 4, .19);
      this.box(mats.marshIron, x, ground + 4.1, zz, 1.1, .16, .16);
      const bulb = new THREE.Mesh(regionBulbGeo, regionBulbMat); bulb.position.set(x - side * .42, ground + 3.95, zz); this.scene.add(bulb);
    }

    const storefronts = [
      { x: -78, z: -61, yaw: 0, title: 'CYPRESS HOTEL' },
      { x: -26, z: -61, yaw: 0, title: 'MARSH TELEGRAPH' },
      { x: 26, z: -61, yaw: 0, title: 'RIVER EXCHANGE' },
      { x: 78, z: -61, yaw: 0, title: 'DRY GOODS' },
      { x: -78, z: 61, yaw: Math.PI, title: 'FERRY OFFICE' },
      { x: -26, z: 61, yaw: Math.PI, title: 'CYPRESS MERCANTILE' },
      { x: 26, z: 61, yaw: Math.PI, title: 'TALLOW & TIN' },
      { x: 78, z: 61, yaw: Math.PI, title: 'BAYOU CAFE' },
    ];
    storefronts.forEach((store, index) => this.buildMarshStorefront(cx + store.x, cz + store.z, store.title, index, store.yaw));
  }
  private buildPinecreekTown(cx: number, cz: number): void {
    const ground = heightAt(cx, cz);
    // A broad dirt high street and boardwalks give the storefront row a clear centre.
    this.box(mats.sand, cx, ground + .1, cz, 18, .2, 190);
    this.box(mats.sand, cx, ground + .11, cz, 160, .22, 16);
    for (const side of [-1, 1]) {
      this.box(mats.timber, cx + side * 16.5, ground + .24, cz, 5, .28, 176);
      this.box(mats.dark, cx + side * 16.5, ground + .4, cz, 5, .1, 176);
    }

    const stores = [
      { x: -35, z: -55, title: 'Pine Creek Hotel' },
      { x: -35, z: -18, title: 'Telegraph & Post' },
      { x: -35, z: 19, title: 'Golden Pine Saloon' },
      { x: -35, z: 56, title: 'General Store' },
      { x: 35, z: -55, title: 'Pine Creek Depot' },
      { x: 35, z: -18, title: 'Sheriff’s Office' },
      { x: 35, z: 19, title: 'Blacksmith & Livery' },
      { x: 35, z: 56, title: 'Territory Bank' },
    ];
    stores.forEach((store, index) => this.buildPinecreekStorefront(
      cx + store.x, cz + store.z, store.title, index, store.x < 0 ? Math.PI / 2 : -Math.PI / 2,
    ));

    // Timber entrance, street lamps and hitch rails establish a readable town edge.
    const gateZ = cz + 103, gateY = heightAt(cx, gateZ) + 6.2;
    for (const side of [-1, 1]) {
      this.box(mats.dark, cx + side * 10.5, gateY - 3.1, gateZ, .8, 6.2, .8);
      this.box(mats.timber, cx + side * 10.5, gateY - 4.1, gateZ, 2.1, .5, 2.1);
    }
    this.box(mats.dark, cx, gateY, gateZ, 22, .85, .9);
    this.sign('Pine Creek', cx, gateY - .2, gateZ + .55, 16, 0, 7.5);
    for (const zOffset of [-78, -39, 0, 39, 78]) for (const side of [-1, 1]) {
      const x = cx + side * 12.6, z = cz + zOffset, y = heightAt(x, z);
      this.box(mats.dark, x, y + 2.2, z, .22, 4.4, .22);
      this.box(mats.dark, x - side * .55, y + 4.2, z, 1.25, .18, .18);
      const bulb = new THREE.Mesh(regionBulbGeo, regionBulbMat);
      bulb.position.set(x - side * 1.0, y + 4.05, z); this.scene.add(bulb);
      if (Math.abs(zOffset) > 30) {
        this.box(mats.dark, cx + side * 23, y + .75, z, .22, 1.5, .22);
        this.box(mats.timber, cx + side * 23, y + 1.15, z, 1.7, .16, .16);
      }
    }

    // A raised wooden water tower and windmill make Pine Creek visible through the pines.
    const towerX = cx - 83, towerZ = cz - 79, towerGround = heightAt(towerX, towerZ);
    for (const dx of [-2.7, 2.7]) for (const dz of [-2.7, 2.7]) {
      this.put(cylGeo, mats.dark, towerX + dx, towerGround + 6.2, towerZ + dz, .34, 12.4, .34);
      this.box(mats.timber, towerX + dx / 2, towerGround + 3.2, towerZ + dz / 2, 5.4, .2, .2);
    }
    this.put(cylGeo, mats.marshPlank, towerX, towerGround + 12.4, towerZ, 5.9, 6.2, 5.9);
    this.put(cylGeo, mats.dark, towerX, towerGround + 9.5, towerZ, 6.2, .34, 6.2);
    this.put(cylGeo, mats.dark, towerX, towerGround + 15.1, towerZ, 6.2, .34, 6.2);
    this.put(coneGeo, mats.roof, towerX, towerGround + 16.5, towerZ, 6.6, 2.5, 6.6);
    const millX = cx + 84, millZ = cz - 82, millGround = heightAt(millX, millZ);
    for (const dx of [-2.3, 2.3]) for (const dz of [-2.3, 2.3]) {
      this.put(cylGeo, mats.dark, millX + dx, millGround + 5.8, millZ + dz, .28, 11.6, .28);
      this.box(mats.timber, millX + dx / 2, millGround + 3.3, millZ + dz / 2, 4.6, .18, .18);
    }
    const wheelY = millGround + 13.4;
    for (let blade = 0; blade < 8; blade++) {
      this.box(mats.dark, millX, wheelY, millZ + 2.8, .34, 5.8, .22, 0, blade * Math.PI / 4);
    }
    this.put(cylGeo, mats.gold, millX, wheelY, millZ + 2.95, .42, .5, .42);
  }
  private buildPinecreekStorefront(x: number, z: number, title: string, index: number, yaw: number): void {
    const width = index % 3 === 0 ? 20 : 18;
    const depth = 14;
    const wallHeight = index === 0 || index === 7 ? 8.1 : 6.6;
    const roofRise = 2.25;
    const facade = [mats.timber, mats.green, mats.brick, mats.plaster][index % 4]!;
    const trim = index % 2 === 0 ? mats.dark : mats.timber;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const point = (lx: number, lz: number): [number, number] => [x + c * lx + s * lz, z - s * lx + c * lz];
    const place = (material: THREE.Material, lx: number, y: number, lz: number, w: number, h: number, d: number, localYaw = 0, pitch = 0): void => {
      const [px, pz] = point(lx, lz); this.box(material, px, y, pz, w, h, d, yaw + localYaw, pitch);
    };
    const floor = heightAt(x, z) + .36;
    place(mats.dark, 0, floor - .1, 0, width + .4, .3, depth + .4);
    for (const lx of [-width / 2 + .5, width / 2 - .5]) for (const lz of [-depth / 2 + .5, depth / 2 - .5]) {
      const [px, pz] = point(lx, lz), postHeight = Math.max(.55, floor - heightAt(px, pz) + .35);
      this.box(trim, px, heightAt(px, pz) + postHeight / 2, pz, .42, postHeight, .42, yaw);
    }
    place(facade, -width / 4 - .55, floor + wallHeight / 2, depth / 2, width / 2 - 1.1, wallHeight, .3);
    place(facade, width / 4 + .55, floor + wallHeight / 2, depth / 2, width / 2 - 1.1, wallHeight, .3);
    place(facade, 0, floor + wallHeight - .48, depth / 2, 2.2, .96, .3);
    place(facade, 0, floor + wallHeight / 2, -depth / 2, width, wallHeight, .3);
    for (const side of [-1, 1]) place(facade, side * width / 2, floor + wallHeight / 2, 0, .3, wallHeight, depth);
    place(trim, 0, floor + wallHeight + .18, 0, width + .35, .28, depth + .35);

    const front = depth / 2 + .2;
    for (const side of [-1, 1]) {
      const wx = side * width * .29;
      place(trim, wx, floor + 2.85, front, 2.35, 2.3, .18);
      place(mats.glass, wx, floor + 2.85, front + .12, 1.95, 1.9, .07);
      place(trim, wx, floor + 2.85, front + .18, .08, 1.94, .07);
      place(trim, wx, floor + 2.85, front + .18, 1.98, .08, .07);
      if (wallHeight > 7.5) {
        place(trim, wx, floor + 5.7, front, 1.9, 1.9, .18);
        place(mats.glass, wx, floor + 5.7, front + .12, 1.55, 1.55, .07);
      }
    }
    place(trim, 0, floor + 1.65, front + .08, 2.4, 3.3, .2);
    place(facade, 0, floor + 1.65, front + .22, 1.95, 3.0, .12);
    place(trim, .66, floor + 1.65, front + .31, .08, 2.8, .06);
    place(mats.gold, .66, floor + 1.65, front + .36, .08, .12, .05);
    place(trim, 0, floor + wallHeight - .42, front + .43, Math.min(width * .7, 12), .82, .2);
    const [signX, signZ] = point(0, front + .54);
    this.sign(title, signX, floor + wallHeight - .42, signZ, Math.min(width * .64, 10.5), yaw, 8.5);

    // Deep boardwalk, porch roof and stairs face inward to the main street.
    place(mats.timber, 0, floor - .08, depth / 2 + 2.0, width * .86, .27, 4.0);
    for (const side of [-1, 1]) place(trim, side * width * .36, floor + 2.05, depth / 2 + 3.55, .34, 4.1, .34);
    place(mats.roof, 0, floor + 4.1, depth / 2 + 2.0, width * .92, .28, 4.4);
    place(trim, 0, floor + 3.9, depth / 2 + 4.08, width * .94, .24, .24);
    place(mats.timber, 0, floor + .16, depth / 2 + 4.25, 4.8, .3, 1.15);
    place(mats.timber, 0, floor + .4, depth / 2 + 3.42, 4.0, .2, .7);

    const angle = Math.atan2(roofRise, width / 2);
    const roofLength = Math.hypot(width / 2 + .65, roofRise) + .4;
    place(mats.roof, -width / 4, floor + wallHeight + roofRise / 2, 0, roofLength, .3, depth + .8, 0, angle);
    place(mats.roof, width / 4, floor + wallHeight + roofRise / 2, 0, roofLength, .3, depth + .8, 0, -angle);
    for (const side of [-1, 1]) {
      const [gx, gz] = point(0, side * (depth / 2 + .18));
      this.put(triangleGeo, facade, gx, floor + wallHeight + roofRise / 2, gz, width, roofRise, .12, yaw + (side < 0 ? Math.PI : 0));
    }
    for (const side of [-1, 1]) for (const offset of [-1, 1]) {
      const lx = side * (width / 2 + .2), lz = offset * depth * .22;
      place(trim, lx, floor + 2.8, lz, 1.85, 2.05, .18, side * Math.PI / 2);
      place(mats.glass, lx + side * .12, floor + 2.8, lz, 1.52, 1.7, .07, side * Math.PI / 2);
    }

    const collider = (lx: number, lz: number, w: number, d: number): void => {
      const [px, pz] = point(lx, lz);
      const halfX = Math.abs(c) * w / 2 + Math.abs(s) * d / 2;
      const halfZ = Math.abs(s) * w / 2 + Math.abs(c) * d / 2;
      this.walls.push({ minX: px - halfX, maxX: px + halfX, minZ: pz - halfZ, maxZ: pz + halfZ, minY: floor, maxY: floor + wallHeight + roofRise });
    };
    collider(-width / 4 - .55, depth / 2, width / 2 - 1.1, .3);
    collider(width / 4 + .55, depth / 2, width / 2 - 1.1, .3);
    collider(0, -depth / 2, width, .3); collider(-width / 2, 0, .3, depth); collider(width / 2, 0, .3, depth);
    const halfX = Math.abs(c) * width / 2 + Math.abs(s) * depth / 2;
    const halfZ = Math.abs(s) * width / 2 + Math.abs(c) * depth / 2;
    const [doorX, doorZ] = point(0, depth / 2 + 3.45);
    this.interiors.push({ minX: x - halfX + .35, maxX: x + halfX - .35, minZ: z - halfZ + .35, maxZ: z + halfZ - .35, door: new THREE.Vector3(doorX, floor + 1.55, doorZ) });
  }
  private buildMarshStorefront(x: number, z: number, title: string, index: number, yaw: number): void {
    const width = index % 3 === 0 ? 19 : 17;
    const depth = index % 2 === 0 ? 14 : 12;
    const wallHeight = index % 3 === 0 ? 7.2 : 6.3;
    const roofRise = 2.15;
    const facade = [mats.marshWood, mats.marshRed, mats.marshBlue, mats.marshCream][index % 4]!;
    const trim = index % 2 === 0 ? mats.marshTrim : mats.marshWood;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const worldPoint = (lx: number, lz: number): [number, number] => [x + c * lx + s * lz, z - s * lx + c * lz];
    const place = (material: THREE.Material, lx: number, y: number, lz: number, w: number, h: number, d: number, localYaw = 0, pitch = 0): void => {
      const [px, pz] = worldPoint(lx, lz);
      this.box(material, px, y, pz, w, h, d, yaw + localYaw, pitch);
    };
    const terrain: number[] = [];
    for (const lx of [-width / 2, 0, width / 2]) for (const lz of [-depth / 2, 0, depth / 2]) {
      const [px, pz] = worldPoint(lx, lz); terrain.push(heightAt(px, pz));
    }
    const floor = Math.max(...terrain) + .28;
    const groundY = (lx: number, lz: number): number => {
      const [px, pz] = worldPoint(lx, lz); return heightAt(px, pz);
    };

    // Lift each clapboard shop onto timber posts and a shallow boardwalk deck.
    for (const lx of [-width / 2 + .55, width / 2 - .55]) for (const lz of [-depth / 2 + .55, depth / 2 - .55]) {
      const ground = groundY(lx, lz), postHeight = Math.max(.45, floor - ground + .25);
      place(mats.marshTrim, lx, ground + postHeight / 2, lz, .42, postHeight, .42);
    }
    place(mats.marshPlank, 0, floor + .08, 0, width + .45, .26, depth + .45);
    place(trim, 0, floor + .27, 0, width, .18, depth);

    // Wall panels leave a real doorway in each facade; the collision bounds match the walls.
    place(facade, -width / 4 - .55, floor + wallHeight / 2 + .25, 0, width / 2 - 1.1, wallHeight, .32);
    place(facade, width / 4 + .55, floor + wallHeight / 2 + .25, 0, width / 2 - 1.1, wallHeight, .32);
    place(facade, 0, floor + wallHeight - .48, 0, 2.2, .96, .32);
    place(facade, 0, floor + wallHeight / 2 + .25, -depth / 2, width, wallHeight, .32);
    for (const side of [-1, 1]) place(facade, side * width / 2, floor + wallHeight / 2 + .25, 0, .32, wallHeight, depth);
    for (const side of [-1, 1]) {
      place(trim, side * (width / 2 - .22), floor + wallHeight / 2 + .25, 0, .36, wallHeight + .18, .4);
      place(trim, 0, floor + wallHeight + .18, -depth / 2, width + .3, .28, .42);
    }

    // Paired front windows, framed door and the hanging shop board face the town square.
    const front = depth / 2 + .2;
    for (const side of [-1, 1]) {
      const wx = side * width * .29;
      place(trim, wx, floor + 2.85, front, 2.2, 2.2, .18);
      place(mats.glass, wx, floor + 2.85, front + .11, 1.82, 1.82, .07);
      place(trim, wx, floor + 2.85, front + .16, .08, 1.86, .07);
      place(trim, wx, floor + 2.85, front + .16, 1.86, .08, .07);
      place(trim, wx, floor + 1.55, front + .12, 2.28, .14, .22);
      place(trim, wx, floor + 4.15, front + .12, 2.28, .14, .22);
    }
    place(trim, 0, floor + 1.72, front + .08, 2.25, 3.44, .22);
    place(facade, 0, floor + 1.72, front + .22, 1.82, 3.08, .12);
    place(trim, .62, floor + 1.72, front + .31, .08, 2.8, .05);
    place(mats.gold, .62, floor + 1.72, front + .36, .07, .12, .05);
    place(mats.marshWood, 0, floor + wallHeight - .45, front + .4, Math.min(width * .7, 11), .85, .2);
    const [signX, signZ] = worldPoint(0, front + .52);
    this.sign(title, signX, floor + wallHeight - .45, signZ, Math.min(width * .64, 10.5), yaw, 8.5);

    // The deep porch and small stair give each shop a clear western main street frontage.
    place(mats.marshPlank, 0, floor + .08, depth / 2 + 1.9, width * .78, .25, 3.8);
    for (const side of [-1, 1]) place(trim, side * width * .34, floor + 2.05, depth / 2 + 3.45, .34, 4.1, .34);
    place(mats.marshRoof, 0, floor + 4.12, depth / 2 + 1.9, width * .84, .28, 4.25);
    place(trim, 0, floor + 3.92, depth / 2 + 3.93, width * .86, .24, .24);
    place(mats.marshPlank, 0, floor + .18, depth / 2 + 4.15, 4.6, .3, 1.15);
    place(mats.marshPlank, 0, floor + .43, depth / 2 + 3.35, 3.8, .2, .7);
    for (const side of [-1, 1]) {
      place(mats.marshIron, side * 1.75, floor + 3.2, depth / 2 + .72, .12, .78, .12);
      const [lampX, lampZ] = worldPoint(side * 1.75, depth / 2 + .72);
      const bulb = new THREE.Mesh(regionBulbGeo, regionBulbMat);
      bulb.position.set(lampX, floor + 3.2, lampZ); this.scene.add(bulb);
    }

    // A steep shingle roof and timber gable make the row read as a frontier town.
    const roofAngle = Math.atan2(roofRise, width / 2);
    const roofLength = Math.hypot(width / 2 + .6, roofRise) + .5;
    place(mats.marshRoof, -width / 4, floor + wallHeight + roofRise / 2, 0, roofLength, .3, depth + .8, 0, roofAngle);
    place(mats.marshRoof, width / 4, floor + wallHeight + roofRise / 2, 0, roofLength, .3, depth + .8, 0, -roofAngle);
    for (const side of [-1, 1]) {
      const [gableX, gableZ] = worldPoint(0, side * (depth / 2 + .19));
      this.put(triangleGeo, facade, gableX, floor + wallHeight + roofRise / 2, gableZ, width, roofRise, .12, yaw + (side < 0 ? Math.PI : 0));
    }

    // Side lights and outer walls finish the building faces.
    for (const side of [-1, 1]) for (const offset of [-1, 1]) {
      const lx = side * (width / 2 + .2), lz = offset * depth * .22;
      place(trim, lx, floor + 2.75, lz, 1.75, 2.0, .18, side * Math.PI / 2);
      place(mats.glass, lx + side * .11, floor + 2.75, lz, 1.43, 1.68, .07, side * Math.PI / 2);
      place(trim, lx + side * .16, floor + 2.75, lz, .08, 1.7, .07, side * Math.PI / 2);
    }

    const collider = (lx: number, lz: number, w: number, d: number): void => {
      const [px, pz] = worldPoint(lx, lz);
      const halfX = Math.abs(c) * w / 2 + Math.abs(s) * d / 2;
      const halfZ = Math.abs(s) * w / 2 + Math.abs(c) * d / 2;
      this.walls.push({ minX: px - halfX, maxX: px + halfX, minZ: pz - halfZ, maxZ: pz + halfZ, minY: floor, maxY: floor + wallHeight + roofRise });
    };
    const frontWidth = width / 2 - 1.1;
    collider(-width / 4 - .55, depth / 2, frontWidth, .32);
    collider(width / 4 + .55, depth / 2, frontWidth, .32);
    collider(0, -depth / 2, width, .32);
    collider(-width / 2, 0, .32, depth);
    collider(width / 2, 0, .32, depth);
    const halfX = Math.abs(c) * width / 2 + Math.abs(s) * depth / 2;
    const halfZ = Math.abs(s) * width / 2 + Math.abs(c) * depth / 2;
    const [doorX, doorZ] = worldPoint(0, depth / 2 + 3.4);
    this.interiors.push({
      minX: x - halfX + .35, maxX: x + halfX - .35,
      minZ: z - halfZ + .35, maxZ: z + halfZ - .35,
      door: new THREE.Vector3(doorX, floor + 1.55, doorZ),
    });
  }
  async loadMarshTown(): Promise<GroundCollider[]> {
    const region = REGIONS.find(item => item.id === 'bayou')!;
    const root = (await new GLTFLoader().loadAsync('/models/marsh-lord-town.glb')).scene;
    root.name = 'Marsh Lord City · Imported Town';
    root.rotation.y = Math.PI / 2;
    root.scale.set(5.2, 2.4, 5.2);
    root.updateMatrixWorld(true);

    const bounds = new THREE.Box3().setFromObject(root);
    const center = bounds.getCenter(new THREE.Vector3());
    root.position.set(
      region.x - center.x,
      heightAt(region.x, region.z) - bounds.min.y,
      region.z - center.z,
    );
    root.updateMatrixWorld(true);
    const colliders: GroundCollider[] = [];
    root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      object.receiveShadow = true;
      const objectBounds = new THREE.Box3().setFromObject(object);
      const size = objectBounds.getSize(new THREE.Vector3());
      if (size.y < 1.9 || Math.max(size.x, size.z) < 1.1) return;
      const collider: GroundCollider = {
        minX: objectBounds.min.x, maxX: objectBounds.max.x,
        minZ: objectBounds.min.z, maxZ: objectBounds.max.z,
        minY: objectBounds.min.y, maxY: objectBounds.max.y,
      };
      colliders.push(collider);
    });
    this.scene.add(root);
    this.walls.push(...colliders);
    return colliders;
  }
  private makeFrond(): THREE.BufferGeometry {
    const v: number[] = [], indices: number[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, width = Math.sin(Math.PI * t) * 0.34 + 0.015;
      const y = Math.sin(t * Math.PI) * 0.4 - t * t * 0.65;
      v.push(t * 2.6, y, -width, t * 2.6, y + 0.08, 0, t * 2.6, y, width);
      if (i < 8) { const k = i * 3; indices.push(k, k + 3, k + 1, k + 1, k + 3, k + 4, k + 1, k + 4, k + 2, k + 2, k + 4, k + 5); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setIndex(indices); geo.computeVertexNormals();
    mats.leaf.side = THREE.DoubleSide; return geo;
  }
  private landmark(style: string, index: number, x: number, y: number, z: number): void {
    const side = x + 12;
    if ((style === 'forest' || style === 'mountain-forest') && index === 2) {
      for (let i = 0; i < 6; i++) this.put(rockGeo, mats.roof, side + (i % 2) * 1.3, y + 1 + Math.floor(i / 2) * 2.1, z - 3 + (i % 3) * 2, 2.6, 2.8, 2.5, i);
      this.box(mats.water, side - 2.1, y + 3.2, z - 1, 0.45, 6.4, 2.4);
      this.put(cylGeo, mats.water, side - 2, y + 0.08, z + 1, 3.1, 0.1, 4.2);
    } else if (style === 'snow' && index === 2) {
      this.put(cylGeo, mats.snow, side, y + 0.06, z, 6.5, 0.12, 5.3);
      this.put(cylGeo, mats.glass, side, y + 0.13, z, 5.7, 0.07, 4.5);
    } else if (style === 'desert' && index === 2) {
      for (let i = 0; i < 8; i++) this.put(rockGeo, mats.brick, side + (i % 2) * 1.5, y + 0.8 + Math.floor(i / 2) * 1.5, z - 3 + (i % 3) * 2, 2.4, 1.6, 2.6, i);
      for (let i = 0; i < 5; i++) this.put(cylGeo, mats.cactus, x - 8 - i * 0.7, y + 0.8, z - 2 + i * 1.2, 0.18, 1.6, 0.18);
    } else if (style === 'city' && index === 1) {
      for (const dz of [-2, 2]) {
        this.put(cylGeo, mats.brick, side, y + 4.2, z + dz, 0.7, 8.4, 0.7);
        this.put(cylGeo, mats.stone, side, y + 8.3, z + dz, 0.9, 0.35, 0.9);
      }
    } else if (style === 'city' && index === 2) {
      for (const dx of [-3.2, -1.9, 1.9, 3.2]) {
        this.put(cylGeo, mats.stone, x + dx, y + 1.9, z + 4.35, 0.19, 3.8, 0.19);
        this.box(mats.stone, x + dx, y + 0.22, z + 4.35, 0.55, 0.4, 0.55);
      }
    } else if (style === 'mountain' && index === 2) {
      for (let i = 0; i < 9; i++) {
        const dx = (i % 3 - 1) * 3.2, dz = Math.floor(i / 3) * 2.6 - 3;
        this.put(rockGeo, mats.roof, side + dx, y + 1.4 + (i % 3) * .7, z + dz, 3.2, 2.8 + (i % 3), 2.8, i * .3);
      }
    } else if (style === 'marsh' && index === 2) {
      this.put(cylGeo, mats.water, side, y + .12, z, 12, .18, 8);
      for (let i = 0; i < 7; i++) {
        const dx = side + (i % 3 - 1) * 2.4, dz = z + Math.floor(i / 3) * 2.1 - 2;
        this.put(cylGeo, mats.dark, dx, y + 1.8, dz, .3, 3.6 + (i % 2), .3);
        for (let j = 0; j < 4; j++) this.put(this.leafGeo, mats.leaf, dx + .25, y + 3.2 + j * .16, dz, 1.1, 1.1, 1.1, j * 1.7);
      }
    }
    if (style === 'forest' || style === 'mountain-forest' || style === 'snow' || style === 'mountain') {
      for (const dx of [-8, 8]) {
        this.put(cylGeo, mats.dark, x + dx, y + 1.2, z - 3, 0.22, 2.4, 0.22);
        for (let j = 0; j < 3; j++) this.put(coneGeo, style === 'snow' && j === 2 ? mats.snow : mats.pine, x + dx, y + 2.3 + j * 1.25, z - 3, 1.6 - j * 0.33, 2.6, 1.6 - j * 0.33);
      }
    }
  }
  private buildOasis(): void {
    const { x, z } = OASIS;
    // The terrain forms the shore and basin. The disk edges sit beneath its rim.
    const water = new THREE.Mesh(new THREE.CircleGeometry(1,64), createWaterSurface());
    water.rotation.x = -Math.PI / 2;
    water.scale.set(17.55,13.5,1);
    water.position.set(x,oasisWaterLevel-.015,z+4);
    this.scene.add(water);
    const rng = random(9301);
    for (let i = 0; i < 15; i++) {
      const angle = i * Math.PI * 2 / 15, xx = x + Math.cos(angle) * (13 + rng() * 5), zz = z + 4 + Math.sin(angle) * (10 + rng() * 3);
      const h = 3.8 + rng() * 2.4;
      const y = heightAt(xx, zz);
      for (let s = 0; s < 5; s++) {
        this.put(cylGeo, mats.timber, xx + s * s * 0.018, y + (s + 0.5) * h / 5, zz, 0.23 - s * 0.018, h / 5 + 0.04, 0.23 - s * 0.018);
      }
      for (let f = 0; f < 9; f++) this.put(this.leafGeo, mats.leaf, xx + 0.29, y + h, zz, 1, 1, 1, f * Math.PI * 2 / 9);
    }
    for (let i = 0; i < 22; i++) {
      const a = rng() * Math.PI * 2;
      const xx = x + Math.cos(a) * 11, zz = z + 4 + Math.sin(a) * 8;
      this.put(cylGeo, mats.leaf, xx, heightAt(xx, zz) + 0.25, zz, 0.045, 0.5, 0.045);
    }
  }
  update(position: THREE.Vector3): void {
    const tx = Math.floor((position.x + tileSize / 2) / tileSize), tz = Math.floor((position.z + tileSize / 2) / tileSize);
    if (tx === this.lastX && tz === this.lastZ) return;
    this.lastX = tx; this.lastZ = tz;
    const wanted = new Set<string>();
    for (let iz = tz - 2; iz <= tz + 2; iz++) for (let ix = tx - 2; ix <= tx + 2; ix++) {
      if (central(ix, iz) || Math.abs(ix * tileSize) > WORLD_LIMIT + tileSize || Math.abs(iz * tileSize) > WORLD_LIMIT + tileSize) continue;
      const key = ix + ',' + iz; wanted.add(key);
      if (!this.tiles.has(key)) { const tile = this.makeTile(ix, iz); this.tiles.set(key, tile); this.scene.add(tile); }
    }
    for (const [key, tile] of this.tiles) if (!wanted.has(key)) {
      this.scene.remove(tile); tile.traverse(o => { if (o instanceof THREE.Mesh && o.userData.ownedGeometry) o.geometry.dispose(); }); this.tiles.delete(key);
    }
  }
  private makeTile(ix: number, iz: number): THREE.Group {
    const group = new THREE.Group(), cx = ix * tileSize, cz = iz * tileSize;
    const geo = new THREE.PlaneGeometry(tileSize, tileSize, 48, 48); geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position'), colors: number[] = [];
    const base = new THREE.Color(), colorsByBiome: Record<string, THREE.Color> = {
      snow: new THREE.Color('#e2e9e8'), forest: new THREE.Color('#425e3c'), 'mountain-forest': new THREE.Color('#385739'), plains: new THREE.Color('#7c9147'),
      desert: new THREE.Color('#c96f32'), mountain: new THREE.Color('#82745c'), marsh: new THREE.Color('#4f704b'),
      city: new THREE.Color('#94836a'),
    };
    for (let i = 0; i < pos.count; i++) {
      const x = cx + pos.getX(i), z = cz + pos.getZ(i), y = heightAt(x, z);
      pos.setY(i, y);
      base.copy(colorsByBiome[biomeAt(x, z)] ?? colorsByBiome.plains!);
      base.lerp(new THREE.Color('#686e6e'), THREE.MathUtils.smoothstep(y, 32, 90) * 0.62);
      const northSnow = (1 - THREE.MathUtils.smoothstep(z, -360, -205)) * THREE.MathUtils.smoothstep(y, -3, 28) * 0.9;
      base.lerp(new THREE.Color('#dce5e6'), Math.max(northSnow, THREE.MathUtils.smoothstep(y, 74, 142)));
      const grain = Math.sin(x * 0.73 + z * 0.41) * 0.012;
      colors.push(base.r + grain, base.g + grain, base.b + grain);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geo.computeVertexNormals();
    const terrain = new THREE.Mesh(geo, regionalGround); terrain.position.set(cx, 0, cz); terrain.receiveShadow = true; terrain.userData.ownedGeometry = true; group.add(terrain);
    const rng = random((ix * 73856093) ^ (iz * 19349663));
    const trees: THREE.Matrix4[] = [], snowyPines: THREE.Matrix4[] = [], snowCaps: THREE.Matrix4[] = [], trunks: THREE.Matrix4[] = [], plants: THREE.Matrix4[] = [], reeds: THREE.Matrix4[] = [], shrubs: THREE.Matrix4[] = [], desertRocks: THREE.Matrix4[] = [];
    const tileBiome = biomeAt(cx, cz);
    const vegetationCount = tileBiome === 'forest' || tileBiome === 'mountain-forest' ? 315 : tileBiome === 'snow' || tileBiome === 'mountain' ? 235 : 150;
    for (let i = 0; i < vegetationCount; i++) {
      const x = cx + (rng() - 0.5) * tileSize, z = cz + (rng() - 0.5) * tileSize;
      if (Math.abs(x + 112) < 10 || LAND_PADS.some(p => Math.abs(x - p.x) < p.rx * 1.25 && Math.abs(z - p.z) < p.rz * 1.25)) continue;
      const y = heightAt(x, z), h = 3 + rng() * 5, biome = biomeAt(x, z);
      if (biome === 'desert' && rng() < .12) {
        this.dummy.rotation.set(0, rng() * 6.28, rng() * .12); this.dummy.position.set(x, y + h * .25, z); this.dummy.scale.set(h * 1.25, h * .55, h * 1.05); this.dummy.updateMatrix(); desertRocks.push(this.dummy.matrix.clone());
      }
      if (biome === 'forest' || biome === 'mountain-forest' || biome === 'snow' || biome === 'mountain') {
        this.dummy.rotation.set(0, rng() * 6.28, 0); this.dummy.position.set(x, y + h * 0.23, z); this.dummy.scale.set(0.2, h * 0.46, 0.2); this.dummy.updateMatrix(); trunks.push(this.dummy.matrix.clone());
        this.dummy.position.y = y + h * 0.67; this.dummy.scale.set(h * 0.23, h * 0.72, h * 0.23); this.dummy.updateMatrix();
        trees.push(this.dummy.matrix.clone());
        if (biome === 'snow') {
          for (const tier of [0, 1]) {
            const tierHeight = h * (tier === 0 ? .43 : .29), tierWidth = h * (tier === 0 ? .20 : .14);
            this.dummy.position.set(x, y + h * (tier === 0 ? .51 : .73), z);
            this.dummy.scale.set(tierWidth, tierHeight, tierWidth); this.dummy.updateMatrix(); snowyPines.push(this.dummy.matrix.clone());
            this.dummy.position.y += tierHeight * .11; this.dummy.scale.set(tierWidth * .72, tierHeight * .82, tierWidth * .72); this.dummy.updateMatrix(); snowCaps.push(this.dummy.matrix.clone());
          }
        }
      } else if (biome === 'desert' && rng() < .32) {
        this.dummy.rotation.set(0, rng() * 6.28, 0); this.dummy.position.set(x, y + h * .34, z); this.dummy.scale.set(.34, h * .7, .34); this.dummy.updateMatrix(); plants.push(this.dummy.matrix.clone());
      } else if (biome === 'marsh' && rng() < .48) {
        this.dummy.rotation.set(0, rng() * 6.28, 0); this.dummy.position.set(x, y + .6, z); this.dummy.scale.set(.035, 1.2 + rng(), .035); this.dummy.updateMatrix(); reeds.push(this.dummy.matrix.clone());
      } else if (biome === 'marsh' && rng() < .13) {
        this.dummy.rotation.set(0, rng() * 6.28, 0); this.dummy.position.set(x, y + 1.2, z); this.dummy.scale.set(.16, 2.4, .16); this.dummy.updateMatrix(); trunks.push(this.dummy.matrix.clone());
        this.dummy.position.y = y + 4.1; this.dummy.scale.set(1.5 + rng(), 3.5, 1.5 + rng()); this.dummy.updateMatrix(); trees.push(this.dummy.matrix.clone());
      } else if (biome === 'plains' && rng() < .20) {
        this.dummy.rotation.set(0, rng() * 6.28, 0); this.dummy.position.set(x, y + .42, z); this.dummy.scale.set(.32, .85, .32); this.dummy.updateMatrix(); shrubs.push(this.dummy.matrix.clone());
      }
    }
    for (const [geometry, material, matrices] of [[cylGeo, mats.dark, trunks], [pineGeo, mats.pine, trees], [coneGeo, mats.pine, snowyPines], [coneGeo, mats.snow, snowCaps], [coneGeo, mats.cactus, plants], [cylGeo, mats.leaf, reeds], [coneGeo, mats.leaf, shrubs], [rockGeo, mats.brick, desertRocks]] as const) {
      if (!matrices.length) continue;
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length); matrices.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.castShadow = true;
      if (geometry !== rockGeo) {
        mesh.userData.frontierFoliage = true;
        mesh.userData.fullFoliageCount = matrices.length;
        mesh.count = Math.floor(matrices.length * THREE.MathUtils.clamp(Number(this.scene.userData.foliageDensity ?? 1), 0.25, 1));
      }
      group.add(mesh);
    }
    if (biomeAt(cx, cz) === 'marsh') {
      for (let i = 0; i < 2; i++) {
        const x = cx + (rng() - .5) * tileSize * .72, z = cz + (rng() - .5) * tileSize * .72;
        if (biomeAt(x, z) !== 'marsh' || LAND_PADS.some(p => Math.abs(x - p.x) < p.rx && Math.abs(z - p.z) < p.rz)) continue;
        const radius = 5 + rng() * 8, centerY = heightAt(x, z), waterGeo = new THREE.CircleGeometry(radius, 20);
        const waterPos = waterGeo.getAttribute('position');
        for (let vertex = 0; vertex < waterPos.count; vertex++) {
          const localX = waterPos.getX(vertex), localY = waterPos.getY(vertex);
          waterPos.setZ(vertex, heightAt(x + localX, z - localY) - centerY + .10);
        }
        waterGeo.computeVertexNormals(); waterGeo.rotateX(-Math.PI / 2);
        const pond = new THREE.Mesh(waterGeo, marshWater); pond.position.set(x, centerY, z); pond.receiveShadow = true; pond.userData.ownedGeometry = true; group.add(pond);
      }
    }
    return group;
  }
}
const regionalGround = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
