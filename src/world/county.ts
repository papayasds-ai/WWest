import { leafCluster } from './leaves';
import * as THREE from 'three';
import { canExitRect } from '../engine/groundCollision';
import { advanceActor, createTownsperson, type Actor, type ActorModel } from '../entities/characters';
import type { SeatSpot, WorldRefs } from '../types';
import { COUNTY_PLACES as P, tributaryX } from './landscape';
import { createRockMaps, createWoodMaps } from './materials';
import type { InteriorDesign } from './interiors';
import { createWaterSurface } from '../graphics/waterSurface';

export type CountySave = {
  river: number; riverItems: number; cable: number; mine: number; bank: number;
  deposits: number; room: number; roomSeconds: number; order: number; orderSeconds: number;
};
export type CountyAction = { kind: 'mission' | 'collect' | 'cable' | 'cart' | 'bank' | 'hotel'; label: string; id: string; index?: number };
type Result = { message: string; cash?: number; provisions?: number; rested?: boolean; menu?: 'bank' | 'hotel'; room?: number };
type Barrier = { x: number; z: number; w: number; d: number; y: number; h: number };
const cube = new THREE.BoxGeometry(1, 1, 1);
const woodMaps = createWoodMaps(128);
const rockMaps = createRockMaps(384);
const material = (color: string, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness });
const wood = new THREE.MeshStandardMaterial({ color: '#b19068', map: woodMaps.map, normalMap: woodMaps.normalMap, roughness: 0.88 });
const dark = material('#503a2a'), iron = material('#565952', 0.6), stone = new THREE.MeshStandardMaterial({ color: '#c0a58a', roughness: 0.96, map: rockMaps.map, normalMap: rockMaps.normalMap, normalScale: new THREE.Vector2(0.38, 0.38), roughnessMap: rockMaps.roughnessMap });
const brass = material('#b18b4e', 0.65), cream = material('#c8b68d'), coal = material('#282a2a');
const green = material('#546b4a'), leaf = material('#647d48'), red = material('#94513d');
const glass = new THREE.MeshStandardMaterial({ color: '#8aa7a0', transparent: true, opacity: 0.28, roughness: 0.18, depthWrite: false, side: THREE.DoubleSide });
const outdoorBulbGeometry = new THREE.SphereGeometry(0.14, 12, 10);
const outdoorBulbMaterial = new THREE.MeshBasicMaterial({ color: '#ffda98', toneMapped: false });
const smoothStep = (value: number): number => value * value * (3 - 2 * value);

function addOutdoorLamp(parent: THREE.Object3D, x: number, y: number, z: number, intensity = 6, distance = 23): void {
  const bulb = new THREE.Mesh(outdoorBulbGeometry, outdoorBulbMaterial);
  bulb.position.set(x, y, z); parent.add(bulb);
  const light = new THREE.PointLight('#ffc777', intensity, distance, 2);
  light.position.set(x, y, z); light.userData.performanceBudgeted = true; parent.add(light);
}

function box(parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(cube, mat);
  mesh.position.set(x, y, z); mesh.scale.set(w, h, d); mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh); return mesh;
}
function beam(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, width: number, mat: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(cube, mat), direction = b.clone().sub(a);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.scale.set(width, direction.length(), width);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true; parent.add(mesh); return mesh;
}
function label(parent: THREE.Object3D, text: string, x: number, y: number, z: number, width: number, yaw = 0): void {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#48392a'; ctx.fillRect(0, 0, 512, 112);
  ctx.strokeStyle = '#c6a471'; ctx.lineWidth = 5; ctx.strokeRect(5, 5, 502, 102);
  ctx.fillStyle = '#eed8ad'; ctx.font = 'bold 35px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 56, 486);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 112 / 512), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }));
  mesh.position.set(x, y, z); mesh.rotation.y = yaw; parent.add(mesh);
}
function marker(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const group = new THREE.Group(); group.position.set(x, y, z);
  const material = new THREE.MeshBasicMaterial({ color: '#a6d8ad' });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), material); gem.position.y = 3.15; group.add(gem);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.035, 6, 24), material); ring.rotation.x = Math.PI / 2; ring.position.y = 0.09; group.add(ring);
  parent.add(group); return group;
}

export class CountyLife {
  readonly root = new THREE.Group();
  readonly progress: CountySave;
  readonly seats: SeatSpot[] = [];
  riding = false;
  private readonly world: WorldRefs;
  private readonly barriers: Barrier[] = [];
  private readonly markers = new Map<string, THREE.Group>();
  private readonly staff = new THREE.Group();
  private readonly cabin = new THREE.Group();
  private readonly otherCabin = new THREE.Group();
  private readonly cart = new THREE.Group();
  private readonly cartLoad = new THREE.Group();
  private readonly trays: THREE.Group[] = [];
  private readonly debris: THREE.Group[] = [];
  private readonly actors: Array<{ actor: Actor; x: number; z: number; phase: number; radius: number }> = [];
  private readonly cabinStart: THREE.Vector3;
  private readonly cabinEnd: THREE.Vector3;
  private time = 0;
  private cartTime = 0;
  private attendant?: Actor;
  private returnTime = 0;
  private returnRoom = 1;
  private readonly previousCabinPosition = new THREE.Vector3();
  private readonly cabinDelta = new THREE.Vector3();
  private readonly serviceDirection = new THREE.Vector3();
  private readonly servicePathResult = new THREE.Vector3();
  private readonly serviceLengths = new Float32Array(9);
  private readonly servicePoints = [
    new THREE.Vector3(-19.8, 0, -22.7), new THREE.Vector3(-18, 0, -19.6),
    new THREE.Vector3(-7.3, 0, -19.6), new THREE.Vector3(-7.3, 0, -33.5),
    new THREE.Vector3(-9, 0.25, -33), new THREE.Vector3(-9, 7.75, -20.5),
    new THREE.Vector3(-18, 7.75, -20.9), new THREE.Vector3(-18, 7.75, -22.7),
    new THREE.Vector3(-18, 7.75, -22.7), new THREE.Vector3(-18, 7.75, -26.8),
  ];
  private readonly cableStateResult = { t: 0, docked: true };
  private readonly water: THREE.Mesh;
  private readonly waterMat: THREE.MeshStandardMaterial;
  private mapEnabled = true;

  setMapEnabled(enabled: boolean): void {
    this.mapEnabled = enabled;
    this.root.visible = enabled;
  }
  
  constructor(scene: THREE.Scene, world: WorldRefs, saved: Partial<CountySave> | undefined, private readonly design: InteriorDesign) {
    this.world = world;
    const number = (n: unknown, max: number): number => Number.isFinite(n) && Number(n) >= 0 ? Math.min(max, Math.floor(Number(n))) : 0;
    this.progress = {
      river: number(saved?.river, 3), riverItems: number(saved?.riverItems, 7), cable: number(saved?.cable, 3),
      mine: number(saved?.mine, 5), bank: number(saved?.bank, 3), deposits: number(saved?.deposits, 99999),
      room: saved?.room === undefined ? -1 : Math.max(-1, Math.min(2, Math.floor(Number(saved.room) || 0))),
      roomSeconds: number(saved?.roomSeconds, 3600), order: number(saved?.order, 2), orderSeconds: number(saved?.orderSeconds, 30),
    };
      if (this.progress.roomSeconds === 0) { this.progress.room = -1; this.progress.order = 0; }
    if (this.progress.mine === 3) this.progress.mine = 2;
    scene.add(this.root); this.root.name = 'County Valley and Ridge';
    this.root.add(this.staff, this.cabin, this.otherCabin, this.cart);
    this.buildValley();
    // The lodge and freight depot now use imported Western building models.
    // Keep the old generators referenced but out of the rendered scene.
    void this.buildLodge;
    void this.buildDepot;
    void this.buildHotelService;
    this.buildCableTrails();
    this.cabinStart = this.ground(P.lower.x, P.lower.z).add(new THREE.Vector3(0, 0.22, 0));
    this.cabinEnd = this.ground(P.upper.x, P.upper.z).add(new THREE.Vector3(0, 0.22, 0));
    this.buildCableway();
    this.buildMine();
    this.waterMat = createWaterSurface(true);
    const vertices: number[] = [], indices: number[] = [], uv: number[] = [];
    for (let i = 0; i <= 96; i++) {
      const z = -183 + i * 99 / 96, x = tributaryX(z);
      const width = 6.1 * Math.min(1, i / 8, (96 - i) / 8);
      vertices.push(x - width, -1.12, z, x + width, -1.12, z);
      uv.push(0,i/96,1,i/96);
      if (i < 96) { const k = i * 2; indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); geo.setIndex(indices); geo.computeVertexNormals();
    this.water = new THREE.Mesh(geo, this.waterMat); this.root.add(this.water);
    for (let i = 0; i < 3; i++) {
      const tray = new THREE.Group(); const x = -18 + (i - 1) * 15 * 0.29;
      tray.position.set(x + 0.72, 8.45, -28.55);
      box(tray, 0, 0, 0, 0.42, 0.06, 0.4, brass);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.035, 16), cream); plate.position.y = 0.06; tray.add(plate);
      box(tray, 0, 0.12, 0, 0.12, 0.1, 0.13, wood);
      this.root.add(tray); this.trays.push(tray);
    }
    const locations: Array<[string, number, number]> = [
      ['river', P.ranger.x, P.ranger.z + 3], ['lower', P.lower.x + 3, P.lower.z],
      ['upper', P.upper.x + 3, P.upper.z], ['mine', P.mine.x + 5, P.mine.z + 5],
      ['cart', P.mine.x, P.mine.z - 10], ['cache', P.cache.x, P.cache.z + 1],
      ['river0', tributaryX(-102) + 8, -102], ['river1', tributaryX(-140) - 8, -140],
      ['river2', tributaryX(-161) + 8, -161], ['bank', -31, -52],
    ];
    locations.forEach(([id, x, z]) => this.markers.set(id, marker(this.root, x, world.terrainHeight(x, z), z)));
    this.refresh();
  }

  private ground(x: number, z: number): THREE.Vector3 { return new THREE.Vector3(x, this.world.terrainHeight(x, z), z); }
  hotelBed(room: number): THREE.Vector3 {
    return new THREE.Vector3(-18 + (room - 1) * 15 * 0.29, this.world.terrainHeight(-18, -27) + 7.75, -28.65);
  }
  private barrier(x: number, z: number, w: number, d: number, y: number, h: number): void { this.barriers.push({ x, z, w, d, y, h }); }
  private buildValley(): void {
    const random = (() => { let seed = 73911; return (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; })();
    const foliage = leafCluster(140, 0.2);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.65, 1, 7), dark, 80);
    const crowns = new THREE.InstancedMesh(foliage, leaf, 240);
    const blades: number[] = [];
    for (let j = 0; j < 7; j++) {
      const a = j * Math.PI * 2 / 7, dx = Math.cos(a), dz = Math.sin(a);
      const bx = dx * 0.08, bz = dz * 0.08, sx = -dz * 0.028, sz = dx * 0.028;
      blades.push(bx - sx, -0.5, bz - sz, bx + sx, -0.5, bz + sz, dx * 0.19, 0.5 - j % 3 * 0.1, dz * 0.19);
    }
    const grassGeo = new THREE.BufferGeometry();
    grassGeo.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3)); grassGeo.computeVertexNormals();
    const grassMat = green.clone(); grassMat.side = THREE.DoubleSide;
    const reeds = new THREE.InstancedMesh(grassGeo, grassMat, 1500);
    const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), material('#cdb377'), 360);
    const dummy = new THREE.Object3D();
    const put = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number): void => {
      dummy.position.set(x, y, z); dummy.rotation.set(0, yaw, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
    };
    for (let i = 0; i < 80; i++) {
      const z = -177 + random() * 89, x = tributaryX(z) + (random() < 0.5 ? -1 : 1) * (12 + random() * 12);
      const y = this.world.terrainHeight(x, z), h = 3.5 + random() * 3.8;
      put(trunks, i, x, y + h * 0.38, z, 0.27, h * 0.76, 0.27, random());
      for (let j = 0; j < 3; j++) {
        put(crowns, i * 3 + j, x + Math.cos(j * 2.1) * h * 0.18, y + h * (0.69 + j * 0.09), z + Math.sin(j * 2.1) * h * 0.18, h * 0.34, h * 0.32, h * 0.34, random() * 6);
        crowns.setColorAt(i * 3 + j, new THREE.Color().setHSL(0.23 + random() * 0.06, 0.23 + random() * 0.13, 0.55 + random() * 0.15));
      }
    }
    for (let i = 0; i < 1500; i++) {
      const z = -180 + random() * 94, x = tributaryX(z) + (random() < 0.5 ? -1 : 1) * (5.5 + random() * 8);
      const h = 0.25 + random() * 0.85;
      put(reeds, i, x, this.world.terrainHeight(x, z) + h / 2, z, 1, h, 1, random() * 6);
    }
    for (let i = 0; i < 360; i++) {
      const z = -178 + random() * 90, x = tributaryX(z) + (random() < 0.5 ? -1 : 1) * (9 + random() * 8);
      put(flowers, i, x, this.world.terrainHeight(x, z) + 0.23, z, 1, 1, 1, random() * 6);
    }
    for (const mesh of [trunks, crowns, reeds, flowers]) { mesh.receiveShadow = true; this.root.add(mesh); }
    trunks.castShadow = true; crowns.castShadow = true;
    const z = -130, x = tributaryX(z);
    box(this.root, x, 0.35, z, 21, 0.3, 2.1, wood);
    for (let p = -9; p <= 9; p += 3) {
      box(this.root, x + p, -0.7, z, 0.28, 2.1, 1.8, dark);
      for (const side of [-1, 1]) box(this.root, x + p, 0.95, z + side * 0.95, 0.12, 1.2, 0.12, dark);
    }
    for (const side of [-1, 1]) box(this.root, x, 1.5, z + side * 0.95, 21, 0.12, 0.12, dark);
    for (const side of [-1, 1]) this.barrier(x, z + side * 0.95, 21, 0.12, 0.5, 1.2);
    for (const [px, pz] of [[-26, -109], [43, -181]]) {
      const base = this.ground(px!, pz!), table = new THREE.Group(); table.position.copy(base); this.root.add(table);
      box(table, 0, 0.88, 0, 1.9, 0.14, 0.85, wood);
      for (const xx of [-0.65, 0.65]) box(table, xx, 0.42, 0, 0.15, 0.84, 0.75, dark);
      for (const side of [-1, 1]) {
        box(table, 0, 0.46, side * 0.85, 1.9, 0.13, 0.38, wood);
        for (const xx of [-0.65, 0.65]) box(table, xx, 0.23, side * 0.85, 0.12, 0.46, 0.2, dark);
        this.seats.push({ position: new THREE.Vector3(base.x, base.y, base.z + side * 0.85), yaw: side > 0 ? Math.PI : 0 });
      }
    }
    for (let i = 0; i < 3; i++) {
      const zz = [-102, -140, -161][i]!, xx = tributaryX(zz) + (i === 1 ? -8 : 8);
      const pile = new THREE.Group(); pile.position.copy(this.ground(xx, zz)); this.root.add(pile); this.debris.push(pile);
      for (let j = 0; j < 3; j++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 1.5, 8), wood);
        log.rotation.z = Math.PI / 2; log.rotation.y = j * 0.45; log.position.set(0, 0.16 + j * 0.17, j * 0.17); log.castShadow = true; pile.add(log);
      }
      box(pile, 0.4, 0.32, -0.3, 0.45, 0.6, 0.48, dark);
    }
  }
  private buildLodge(): void {
    const p = this.ground(P.ranger.x, P.ranger.z), g = new THREE.Group(); g.position.copy(p); this.root.add(g);
    this.design.outpost('lodge', p.x, p.y, p.z);
    box(g, 0, 0.05, 0, 7, 0.15, 5.4, dark);
    box(g, -3.4, 1.6, 0, 0.22, 3.2, 5.4, wood); box(g, 3.4, 1.6, 0, 0.22, 3.2, 5.4, wood);
    box(g, 0, 1.6, -2.6, 7, 3.2, 0.22, wood);
    for (const side of [-1, 1]) box(g, side * 2.15, 1.6, 2.6, 2.7, 3.2, 0.22, wood);
    box(g, 0, 3.25, 0, 7.7, 0.24, 6.1, green);
    addOutdoorLamp(g, 0, 2.9, 3.05, 6, 23);
    box(g, -1.6, 0.83, -1.6, 1.7, 0.15, 0.8, dark);
    for (const dx of [-0.6, 0.6]) box(g, -1.6 + dx, 0.4, -1.6, 0.12, 0.8, 0.6, wood);
    box(g, 1.8, 0.4, -1.6, 1.1, 0.8, 1.8, wood);
    box(g, 1.8, 0.85, -1.6, 1.0, 0.2, 1.7, cream);
    label(g, 'WILLOWWATER LODGE', 0, 2.9, 2.75, 4.5);
    this.barrier(p.x - 3.4, p.z, 0.24, 5.4, p.y, 3.2); this.barrier(p.x + 3.4, p.z, 0.24, 5.4, p.y, 3.2);
    this.barrier(p.x, p.z - 2.6, 7, 0.24, p.y, 3.2);
    for (const side of [-1, 1]) this.barrier(p.x + side * 2.15, p.z + 2.6, 2.7, 0.24, p.y, 3.2);
  }
  private cablePoint(t: number): THREE.Vector3 {
    const base = this.cabinStart.clone().lerp(this.cabinEnd, t);
    const clearance = Math.max(0, this.world.terrainHeight(base.x, base.z) + 7 - base.y);
    base.y += Math.sin(Math.PI * t) * Math.max(12, clearance + 5);
    return base;
  }
  private buildCableTrails(): void {
    const trailMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });
    const centerColor = new THREE.Color('#aa9069'), edgeColor = new THREE.Color('#82765b');
    const routes = [
      [[0, -76], [3, -94], [8, -109], [5, -121]],
      [[8, -127], [24, -140], [46, -151], [51, -162], [34, -174], [37, -183]],
    ];
    for (const route of routes) {
      const curve = new THREE.CatmullRomCurve3(route.map(([x, z]) => new THREE.Vector3(x!, 0, z!)));
      const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
      const count = Math.ceil(curve.getLength());
      for (let i = 0; i <= count; i++) {
        const p = curve.getPoint(i / count), tangent = curve.getTangent(i / count);
        for (const side of [-1, 0, 1]) {
          const x = p.x + tangent.z * side * 1.35, z = p.z - tangent.x * side * 1.35;
          vertices.push(x, this.world.terrainHeight(x, z) + 0.12, z);
          const color = side === 0 ? centerColor : edgeColor;
          colors.push(color.r, color.g, color.b);
        }
        if (i < count) for (let j = 0; j < 2; j++) {
          const k = i * 3 + j;
          indices.push(k, k + 3, k + 1, k + 1, k + 3, k + 4);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex(indices); geometry.computeVertexNormals();
      const trail = new THREE.Mesh(geometry, trailMaterial);
      trail.receiveShadow = true; this.root.add(trail);
    }
    for (const [x, z, text] of [[4, -99, 'VALLEY CABLE STATION'], [26, -143, 'RIDGE CABLE STATION']] as const) {
      const sign = new THREE.Group(); sign.position.set(x, this.world.terrainHeight(x, z), z);
      box(sign, 0, 0.95, 0, 0.14, 1.9, 0.14, dark);
      box(sign, 0, 1.75, 0, 2.65, 0.62, 0.12, wood);
      label(sign, text, 0, 1.75, 0.07, 2.6);
      this.root.add(sign);
    }
  }
  private buildCableway(): void {
    // Cableway terminals are now supplied as imported ranch buildings.
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= 64; i++) points.push(this.cablePoint(i / 64).add(new THREE.Vector3(0, 3.35, 0)));
    const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 96, 0.045, 6, false), iron); this.root.add(cable);
    for (const t of [0.3, 0.65]) {
      const top = this.cablePoint(t).add(new THREE.Vector3(0, 3.35, 0));
      const bottom = this.ground(top.x, top.z);
      for (const side of [-1, 1]) beam(this.root, bottom.clone().add(new THREE.Vector3(side * 1.4, 0, 0)), top.clone().add(new THREE.Vector3(side * 0.45, 0, 0)), 0.27, iron);
      beam(this.root, bottom.clone().add(new THREE.Vector3(-1.4, 1, 0)), top.clone().add(new THREE.Vector3(0.45, -1, 0)), 0.14, iron);
      box(this.root, top.x, top.y, top.z, 2, 0.24, 0.3, iron);
    }
    for (const cabin of [this.cabin, this.otherCabin]) {
      box(cabin, 0, 0, 0, 2.35, 0.2, 2.4, dark);
      box(cabin, 0, 2.45, 0, 2.5, 0.18, 2.5, green);
      box(cabin, 0, 2.9, 0, 0.18, 0.9, 0.18, iron);
      for (const x of [-1.08, 1.08]) for (const z of [-1.1, 1.1]) box(cabin, x, 1.2, z, 0.12, 2.4, 0.12, brass);
      box(cabin, 0, 0.45, -1.1, 2.1, 0.8, 0.13, green);
      box(cabin, 0, 1.6, -1.1, 2.0, 1.4, 0.04, glass);
      box(cabin, 0, 0.5, -0.7, 1.8, 0.14, 0.55, wood);
    }
  }
  private buildMine(): void {
    const p = this.ground(P.mine.x, P.mine.z), g = new THREE.Group(); g.position.copy(p); this.root.add(g);
    this.design.outpost('mine', p.x, p.y, p.z);
    // The tunnel is a traversable timber gallery built into a graded cutting.
    for (const side of [-1, 1]) {
      box(g, side * 3.5, 2.1, -7, 0.55, 4.2, 28, stone);
      box(g, side * 0.66, 0.15, -5, 0.13, 0.16, 34, iron);
    }
    box(g, 0, 4.4, -7, 7.6, 0.5, 28, stone);
    box(g, 0, 2.1, -21, 7.4, 4.2, 0.5, stone);
    for (let z = -20; z <= 11; z += 1.1) box(g, 0, 0.04, z, 2.3, 0.15, 0.25, dark);
    for (let z = -20; z <= 7; z += 4.5) {
      for (const side of [-1, 1]) box(g, side * 3.05, 2.05, z, 0.35, 4.1, 0.4, wood);
      box(g, 0, 4.0, z, 6.6, 0.35, 0.4, wood);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffbe65' }));
      lamp.position.set(2.8, 2.6, z); g.add(lamp);
      if (Math.round((z + 20) / 4.5) % 2 === 0) {
        const light = new THREE.PointLight('#ffba65', 5.4, 16, 2);
        light.position.set(2.6, 2.7, z); light.userData.performanceBudgeted = true; g.add(light);
      }
    }
    addOutdoorLamp(g, 0, 4, 8.4, 6, 24);
    const rockMat = material('#766a55');
    const outcropGeometry = new THREE.DodecahedronGeometry(1, 1);
    for (let i = 0; i < 36; i++) {
      const side = i % 2 ? -1 : 1, row = Math.floor(i / 2);
      const rock = new THREE.Mesh(outcropGeometry, rockMat);
      rock.position.set(side * (4.1 + (row % 4) * 0.65), 0.6 + Math.floor(row / 4) * 0.85, 6.2 - (row % 3) * 0.4);
      rock.scale.set(1.15, 1.1, 1.3); rock.rotation.set(row * 0.4, i * 1.3, 0.2);
      rock.castShadow = true; rock.receiveShadow = true; g.add(rock);
    }
    for (let i = 0; i < 54; i++) {
      const side = i % 2 ? -1 : 1, row = Math.floor(i / 2), z = 3 - (row % 9) * 2.9;
      const rock = new THREE.Mesh(outcropGeometry, rockMat);
      rock.position.set(side * (4.1 + Math.floor(row / 9) * 0.65), 0.7 + Math.floor(row / 9) * 1.7, z);
      rock.scale.set(1.25 + i % 3 * 0.2, 1.5, 2.0); rock.rotation.y = i * 1.73;
      rock.castShadow = true; rock.receiveShadow = true; g.add(rock);
    }
    label(g, 'BLACKSTONE COAL MINE', 0, 4.5, 7.1, 5.6);
    box(g, 5, 0.55, 5, 1.6, 1.1, 0.9, wood); label(g, 'FOREMAN', 5, 1.55, 5.48, 1.7);
    box(g, -4.8, 1.25, 7.1, 0.2, 2.5, 0.2, iron);
    box(g, -4.8, 2.45, 7.1, 0.55, 0.6, 0.42, red);
    for (let i = 0; i < 16; i++) {
      const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + (i % 3) * 0.13), coal);
      lump.position.set(-6.5 - (i % 4) * 0.65, 0.35 + Math.floor(i / 8) * 0.42, 2 + Math.floor(i / 4) * 0.9);
      lump.castShadow = true; g.add(lump);
    }
    for (const side of [-1, 1]) this.barrier(p.x + side * 3.5, p.z - 7, 0.55, 28, p.y, 4.5);
    this.barrier(p.x, p.z - 21, 7.4, 0.5, p.y, 4.5);
    box(this.cart, 0, 0.35, 0, 1.65, 0.24, 2.25, iron);
    for (const side of [-1, 1]) {
      box(this.cart, side * 0.77, 0.8, 0, 0.12, 0.8, 2.15, iron);
      box(this.cart, 0, 0.8, side * 1.02, 1.55, 0.8, 0.12, iron);
    }
    for (const x of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.16, 12), iron);
      wheel.rotation.z = Math.PI / 2; wheel.position.set(x, 0.24, z); this.cart.add(wheel);
    }
    this.cart.add(this.cartLoad);
    for (let i = 0; i < 7; i++) {
      const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38), coal);
      lump.position.set((i % 3 - 1) * 0.42, 0.93 + (i % 2) * 0.13, (Math.floor(i / 3) - 1) * 0.56); this.cartLoad.add(lump);
    }
  }
  private buildDepot(): void {
    const p = this.ground(P.cache.x, P.cache.z), g = new THREE.Group(); g.position.copy(p); this.root.add(g);
    this.design.outpost('depot', p.x, p.y, p.z);
    box(g, 0, 0.12, 0, 5.4, 0.24, 4.8, dark);
    box(g, 0, 1.5, -2.25, 5.4, 3, 0.22, wood);
    for (const side of [-1, 1]) box(g, side * 2.55, 1.5, 0, 0.22, 3, 4.8, wood);
    box(g, 0, 3.05, 0, 5.8, 0.22, 5.2, green);
    addOutdoorLamp(g, 0, 2.8, 2.9, 6.2, 24);
    label(g, 'OLD FREIGHT DEPOT', 0, 2.65, 2.45, 3.8);
    box(g, 0, 0.63, 0.9, 1.1, 1, 0.9, wood);
    for (const x of [-0.38, 0.38]) box(g, x, 0.65, 1.36, 0.12, 1.05, 0.08, iron);
    for (let i = 0; i < 4; i++) box(g, -0.3 + (i % 2) * 0.4, 1.18 + Math.floor(i / 2) * 0.09, 0.9, 0.34, 0.08, 0.42, green);
    for (const side of [-1, 1]) this.barrier(p.x + side * 2.55, p.z, 0.22, 4.8, p.y, 3);
    this.barrier(p.x, p.z - 2.25, 5.4, 0.22, p.y, 3);
  }
  private buildHotelService(): void {
    for (let i = 0; i < 3; i++) {
      const x = -18 + (i - 1) * 15 * 0.29;
      label(this.root, 'ROOM ' + (i + 1), x, 9.3, -23.2, 0.9);
    }
  }

  spawnPeople(model: ActorModel): void {
    if (!this.mapEnabled) return;
    const posts = [
      { x: P.ranger.x, z: P.ranger.z + 3.8, r: 0.5, color: '#63714d' },
      { x: P.lower.x + 2.3, z: P.lower.z - 1.8, r: 0.5, color: '#746044' },
      { x: P.upper.x + 2.3, z: P.upper.z - 1.8, r: 0.5, color: '#655447' },
      { x: P.mine.x + 6.5, z: P.mine.z + 5, r: 0.8, color: '#655345' },
    ];
    posts.forEach((post, i) => {
      const actor = createTownsperson(model, this.ground(post.x, post.z), post.color, 0.17 + i * 0.17);
      this.staff.add(actor.root); this.actors.push({ actor, x: post.x, z: post.z, phase: i * 1.7, radius: post.r });
    });
    this.attendant = createTownsperson(model, this.ground(-19.8, -22.7), '#77634e', 0.43);
    this.staff.add(this.attendant.root);
  }

  private servicePath(room: number, fraction: number): THREE.Vector3 {
    const x = -18 + (room - 1) * 15 * 0.29;
    const points = this.servicePoints;
    points[8]!.x = x;
    points[9]!.x = x;
    let total = 0;
    for (let i = 0; i < this.serviceLengths.length; i++) {
      const length = points[i]!.distanceTo(points[i + 1]!);
      this.serviceLengths[i] = length;
      total += length;
    }
    let remaining = THREE.MathUtils.clamp(fraction, 0, 1) * total;
    for (let i = 0; i < this.serviceLengths.length; i++) {
      const length = this.serviceLengths[i]!;
      if (remaining <= length) return this.servicePathResult.copy(points[i]!).lerp(points[i + 1]!, remaining / length);
      remaining -= length;
    }
    return this.servicePathResult.copy(points[points.length - 1]!);
  }

  private cableState(): { t: number; docked: boolean } {
    const phase = this.time % 120;
    if (phase < 8) { this.cableStateResult.t = 0; this.cableStateResult.docked = true; }
    else if (phase < 60) { this.cableStateResult.t = smoothStep((phase - 8) / 52); this.cableStateResult.docked = false; }
    else if (phase < 68) { this.cableStateResult.t = 1; this.cableStateResult.docked = true; }
    else { this.cableStateResult.t = 1 - smoothStep((phase - 68) / 52); this.cableStateResult.docked = false; }
    return this.cableStateResult;
  }

  floorAt(x: number, z: number, y: number, tolerance = 1.1): number | undefined {
    if (!this.mapEnabled) return undefined;
    const bx = tributaryX(-130);
    if (Math.abs(x - bx) <= 10.5 && Math.abs(z + 130) <= 1.05 && Math.abs(y - 0.5) < tolerance) return 0.5;
    return undefined;
  }

  guideTarget(kind: 'river' | 'cable' | 'mine'): { position: THREE.Vector3; name: string } | undefined {
    const p = this.progress;
    let x: number, z: number, name: string;
    if (kind === 'river') {
      if (p.river === 3) return undefined;
      if (p.river === 1) {
        const i = [0, 1, 2].find(index => !(p.riverItems & (1 << index))) ?? 0;
        z = [-102, -140, -161][i]!; x = tributaryX(z) + (i === 1 ? -8 : 8); name = 'River debris';
      } else { x = P.ranger.x; z = P.ranger.z + 3; name = P.ranger.name; }
    } else if (kind === 'cable') {
      if (p.cable === 3) return undefined;
      const place = p.cable === 1 ? P.upper : P.lower;
      x = place.x + 2.6; z = place.z - 1.9; name = place.name;
    } else {
      if (p.mine === 5) return undefined;
      const cart = p.mine === 1 || p.mine === 2;
      x = P.mine.x + (cart ? 1.8 : 5.8); z = P.mine.z + (cart ? -10 : 5); name = cart ? 'Coal cart' : P.mine.name;
    }
    return { position: this.ground(x, z), name };
  }

  canMove(x: number, z: number, nx: number, nz: number, y: number, radius: number, allowDrop = false): boolean {
    if (!this.mapEnabled) return true;
    if (!allowDrop && this.floorAt(x, z, y) !== undefined && this.floorAt(nx, nz, y) === undefined && y - this.world.terrainHeight(nx, nz) > 1.35) return false;
    if (Math.abs(nx - tributaryX(-130)) < 10.5 && Math.abs(nz + 130) < 1.05 && y < -0.7) return false;
    if (Math.abs(y - this.cart.position.y) < 1.4 && !canExitRect(x, z, nx, nz, radius,
      this.cart.position.x - 0.85, this.cart.position.x + 0.85, this.cart.position.z - 1.1, this.cart.position.z + 1.1)) return false;
    return !this.barriers.some((b) => {
      if (y < b.y - 0.6 || y > b.y + b.h) return false;
      return !canExitRect(x, z, nx, nz, radius, b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2);
    });
  }

  interaction(p: THREE.Vector3): CountyAction | undefined {
    if (!this.mapEnabled) return undefined;
    const near = (x: number, z: number, r: number, y = this.world.terrainHeight(x, z)): boolean =>
      Math.abs(p.y - y) < 1.55 && Math.hypot(p.x - x, p.z - z) < r;
    const a = (kind: CountyAction['kind'], id: string, label: string, index?: number): CountyAction => ({ kind, id, label, index });
    if (this.riding) return this.cableState().docked ? a('cable', 'exit', 'Leave cable car') : undefined;
    const state = this.cableState();
    if (state.docked) {
      const pos = this.cablePoint(state.t);
      if (near(pos.x, pos.z, 2.3, pos.y)) return a('cable', 'board', 'Board cable car');
    }
    if (near(P.ranger.x, P.ranger.z + 3, 2.2)) return a('mission', 'river', this.progress.river === 0 ? 'Accept river cleanup' : this.progress.river === 2 ? 'Report river cleanup' : 'Talk to river ranger');
    for (let i = 0; i < 3; i++) {
      const z = [-102, -140, -161][i]!, x = tributaryX(z) + (i === 1 ? -8 : 8);
      if (this.progress.river === 1 && !(this.progress.riverItems & (1 << i)) && near(x, z, 2.1)) return a('collect', 'river', 'Clear river debris', i);
    }
    if (near(P.lower.x + 2.6, P.lower.z - 1.9, 2)) return a('mission', 'cable', this.progress.cable === 0 ? 'Accept cableway inspection' : this.progress.cable === 2 ? 'Report cableway inspection' : 'Talk to cable attendant');
    if (near(P.upper.x + 2.6, P.upper.z - 1.9, 2)) return a('mission', 'upper', this.progress.cable === 1 ? 'Inspect ridge terminal' : 'Talk to ridge attendant');
    if (near(P.mine.x + 5.8, P.mine.z + 5, 2.4)) return a('mission', 'mine', this.progress.mine === 0 ? 'Accept coal haul' : this.progress.mine === 4 ? 'Report coal delivery' : 'Talk to mine foreman');
    const cartZ = this.progress.mine >= 4 ? P.mine.z + 8 : P.mine.z - 10;
    if (near(P.mine.x + 1.8, cartZ, 2.4) && (this.progress.mine === 1 || this.progress.mine === 2)) return a('cart', 'cart', this.progress.mine === 1 ? 'Load coal cart' : 'Start coal haul');
    if (this.progress.bank === 1 && near(P.cache.x, P.cache.z + 1, 2.2)) return a('collect', 'bank', 'Recover stolen bank funds');
    if (near(-31, -52, 2.3) || near(-28.4, -54.7, 2.0)) return a('bank', 'bank', 'Open bank services');
    if (near(-18, -23.8, 2.1)) return a('hotel', 'clerk', 'Talk to hotel clerk');
    for (let i = 0; i < 3; i++) {
      const x = -18 + (i - 1) * 15 * 0.29;
      if (near(x, -28.65, 1.65, this.world.terrainHeight(-18, -27) + 7.75)) return a('hotel', 'bed', 'Open room ' + (i + 1) + ' bed', i);
      if (near(x, -28.65, 2.5, 7.75)) return a('hotel', 'room', 'Open room ' + (i + 1) + ' services', i);
    }
    return undefined;
  }

  perform(action: CountyAction, player: Actor): Result {
    const p = this.progress;
    if (action.kind === 'cable') {
      const point = this.cablePoint(this.cableState().t);
      if (action.id === 'exit') {
        this.riding = false;
        player.root.position.copy(this.ground(point.x + 2.8, point.z));
        return { message: 'You have arrived at the cable station.' };
      }
      this.riding = true; player.root.position.copy(point); player.root.position.y += 0.1;
      return { message: 'Cable car boarded. Press E at the next terminal to exit.' };
    }
    if (action.kind === 'bank') return { message: '', menu: 'bank' };
    if (action.kind === 'hotel') return { message: '', menu: 'hotel', room: action.id === 'clerk' ? -1 : action.index ?? 1 };
    if (action.kind === 'collect') {
      if (action.id === 'river' && action.index !== undefined && p.river === 1) {
        p.riverItems |= 1 << action.index;
        if (p.riverItems === 7) p.river = 2;
        this.refresh(); return { message: p.river === 2 ? 'River cleared. Return to Willowwater Lodge.' : 'Debris cleared from the riverbank.' };
      }
      if (action.id === 'bank' && p.bank === 1) { p.bank = 2; this.refresh(); return { message: 'Stolen funds recovered. Return them to the bank.' }; }
    }
    if (action.kind === 'cart') {
      if (p.mine === 1) { p.mine = 2; this.refresh(); return { message: 'Coal loaded. Start the cart when ready.' }; }
      if (p.mine === 2) { p.mine = 3; this.cartTime = 0; this.refresh(); return { message: 'The coal cart is rolling to the loading platform.' }; }
    }
    if (action.kind === 'mission') {
      if (action.id === 'river') {
        if (p.river === 0) { p.river = 1; this.refresh(); return { message: 'Clear the three debris piles along Willowwater River.' }; }
        if (p.river === 2) { p.river = 3; this.refresh(); return { message: 'The river is clear. Ranger reward received.', cash: 35 }; }
        return { message: p.river === 3 ? 'Willowwater cleanup complete.' : 'Follow the green markers along the river.' };
      }
      if (action.id === 'cable') {
        if (p.cable === 0) { p.cable = 1; this.refresh(); return { message: 'Ride to the ridge terminal and inspect the cableway.' }; }
        if (p.cable === 2) { p.cable = 3; this.refresh(); return { message: 'Cableway inspection complete.', cash: 40 }; }
        return { message: p.cable === 3 ? 'Cableway inspection complete.' : 'Inspect the upper terminal.' };
      }
      if (action.id === 'upper') {
        if (p.cable === 1) { p.cable = 2; this.refresh(); return { message: 'Ridge terminal inspected. Report at the valley station.' }; }
        return { message: 'The cableway is operating on its regular schedule.' };
      }
      if (action.id === 'mine') {
        if (p.mine === 0) { p.mine = 1; this.refresh(); return { message: 'Enter the mine gallery and load the coal cart.' }; }
        if (p.mine === 4) { p.mine = 5; this.refresh(); return { message: 'Coal delivered to the loading platform.', cash: 45 }; }
        return { message: p.mine === 5 ? 'Coal haul complete.' : 'Follow the narrow-gauge track to the cart.' };
      }
    }
    return { message: 'There is no new work here right now.' };
  }

  service(action: string, cash: number, room = 1, amount = 5): Result {
    const p = this.progress;
    const sum = Number.isInteger(amount) && amount > 0 && amount <= 99999 ? amount : 0;
    if (action === 'deposit') {
      if (!sum || cash < sum || p.deposits + sum > 99999) return { message: 'Enter an affordable whole-dollar deposit.' };
      p.deposits += sum; return { message: 'Deposited $' + sum + ' in the bank safe.', cash: -sum };
    }
    if (action === 'withdraw') {
      if (!sum || p.deposits < sum) return { message: 'Enter a whole-dollar amount within your balance.' };
      p.deposits -= sum; return { message: 'Withdrew $' + sum + ' from the bank safe.', cash: sum };
    }
    if (action === 'bankMission') {
      if (p.bank === 0) { p.bank = 1; this.refresh(); return { message: 'The bank reports missing funds. Search the Old Freight Depot.' }; }
      if (p.bank === 2) { p.bank = 3; this.refresh(); return { message: 'Stolen funds returned to the vault. Recovery reward paid.', cash: 60 }; }
      return { message: p.bank === 1 ? 'Recover the funds at the Old Freight Depot.' : 'The bank recovery is complete.' };
    }
    if (action === 'rent') {
      if (cash < 8) return { message: 'A room costs $8.' };
      p.room = room; p.roomSeconds = 600; p.order = 0; p.orderSeconds = 0; this.refresh();
      return { message: 'Room ' + (room + 1) + ' rented for ten minutes.', cash: -8 };
    }
    if (action === 'order') {
      if (p.room !== room || p.roomSeconds <= 0) return { message: 'Rent this room first.' };
      if (p.order !== 0) return { message: 'A room service order is already open.' };
      if (cash < 3) return { message: 'Room service costs $3.' };
      p.order = 1; p.orderSeconds = 30; this.returnTime = 0;
      return { message: 'The attendant is bringing your meal.', cash: -3 };
    }
    if (action === 'meal') {
      if (p.room !== room || p.order !== 2) return { message: 'No delivered meal is ready in this room.' };
      p.order = 0; this.returnTime = 30; this.returnRoom = room;
      this.refresh(); return { message: 'Meal collected into your provisions.', provisions: 1 };
    }
    if (action === 'rest') {
      if (p.room !== room) return { message: 'Rent this room first.' };
      return { message: 'You rest in the hotel room.', rested: true };
    }
    return { message: 'Service unavailable.' };
  }

  private refresh(): void {
    const p = this.progress;
    const show = (id: string, value: boolean): void => { const m = this.markers.get(id); if (m) m.visible = value; };
    show('river', p.river === 0 || p.river === 2);
    for (let i = 0; i < 3; i++) show('river' + i, p.river === 1 && !(p.riverItems & (1 << i)));
    this.debris.forEach((pile, i) => { pile.visible = !(p.riverItems & (1 << i)); });
    show('lower', p.cable === 0 || p.cable === 2); show('upper', p.cable === 1);
    show('mine', p.mine === 0 || p.mine === 4); show('cart', p.mine === 1 || p.mine === 2);
    show('bank', p.bank === 0 || p.bank === 2); show('cache', p.bank === 1);
    this.cartLoad.visible = p.mine >= 2;
    this.trays.forEach((tray, i) => { tray.visible = p.room === i && p.order === 2; });
  }

  tick(delta: number, player?: Actor): void {
    if (!this.mapEnabled || delta <= 0) return;
    const previous = this.previousCabinPosition.copy(this.cabin.position);
    this.time += delta;
    const state = this.cableState();
    this.cabin.position.copy(this.cablePoint(state.t));
    this.otherCabin.position.copy(this.cablePoint(1 - state.t));
    if (this.riding && player) player.root.position.add(this.cabinDelta.copy(this.cabin.position).sub(previous));
    const p = this.progress;
    if (p.mine === 3) {
      this.cartTime += delta;
      if (this.cartTime >= 12) { p.mine = 4; this.refresh(); }
    }
    const t = p.mine >= 4 ? 1 : p.mine === 3 ? Math.min(1, this.cartTime / 12) : 0;
    this.cart.position.set(P.mine.x, this.world.terrainHeight(P.mine.x, P.mine.z) + 0.15, P.mine.z - 10 + t * 18);
    if (p.roomSeconds > 0) {
      p.roomSeconds = Math.max(0, p.roomSeconds - delta);
      if (p.roomSeconds === 0) { p.room = -1; p.order = 0; this.refresh(); }
    }
    if (p.order === 1) {
      p.orderSeconds = Math.max(0, p.orderSeconds - delta);
      if (p.orderSeconds === 0) { p.order = 2; this.refresh(); }
    }
    this.actors.forEach(({ actor, x, z, phase, radius }) => {
      const angle = this.time * 0.38 + phase;
      const nx = x + Math.sin(angle) * radius, nz = z + Math.cos(angle) * radius;
      const dx = nx - actor.root.position.x, dz = nz - actor.root.position.z;
      actor.root.position.set(nx, this.world.terrainHeight(nx, nz), nz);
      if (Math.hypot(dx, dz) > 0.0001) actor.root.rotation.y = Math.atan2(dx, dz);
      advanceActor(actor, delta, true, false, 0.3);
    });
    if (this.attendant) {
      const actor = this.attendant;
      let fraction = 0, moving = false, returning = false, room = p.room;
      if (p.order === 1 && room >= 0) { fraction = 1 - p.orderSeconds / 30; moving = true; }
      else if (p.order === 2 && room >= 0) fraction = 1;
      else if (this.returnTime > 0) {
        this.returnTime = Math.max(0, this.returnTime - delta);
        fraction = this.returnTime / 30; moving = true; returning = true; room = this.returnRoom;
      }
      if (room < 0) room = 1;
      const pos = this.servicePath(room, fraction);
      const direction = this.serviceDirection.copy(pos).sub(actor.root.position);
      actor.root.position.copy(pos);
      if (moving && direction.lengthSq() > 0.00001) actor.root.rotation.y = Math.atan2(direction.x, direction.z);
      else if (!returning) actor.root.rotation.y = Math.PI;
      advanceActor(actor, delta, moving, false, 0.72);
    }
  }

  journal(): Array<{ title: string; status: string }> {
    const p = this.progress;
    return [
      { title: 'Willowwater Cleanup', status: p.river === 0 ? 'AT THE LODGE' : p.river === 1 ? 'CLEAR THE RIVER' : p.river === 2 ? 'REPORT TO RANGER' : 'COMPLETE' },
      { title: 'Ridge Cableway Inspection', status: p.cable === 0 ? 'AT VALLEY STATION' : p.cable === 1 ? 'INSPECT RIDGE' : p.cable === 2 ? 'REPORT TO VALLEY' : 'COMPLETE' },
      { title: 'Blackstone Coal Haul', status: p.mine === 0 ? 'AT THE MINE' : p.mine === 1 ? 'LOAD CART' : p.mine === 2 ? 'START CART' : p.mine === 3 ? 'HAULING' : p.mine === 4 ? 'REPORT TO FOREMAN' : 'COMPLETE' },
      { title: 'Bank Funds Recovery', status: p.bank === 0 ? 'AT THE BANK' : p.bank === 1 ? 'SEARCH DEPOT' : p.bank === 2 ? 'RETURN TO BANK' : 'COMPLETE' },
    ];
  }
}
