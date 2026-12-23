import * as THREE from 'three';
import { advanceActor, createTownsperson, type Actor, type ActorModel } from '../entities/characters';
import { setSeatedPose } from '../entities/seating';
import type { SeatSpot, WorldRefs } from '../types';
import { createWoodMaps } from './materials';
import { countyRailHeight, REGIONS } from './landscape';
import { canExitRect } from '../engine/groundCollision';

const TRACK_X = -112;
const OPPOSING_TRACK_X = TRACK_X - 4.5;
const MIN_Z = -2700;
const MAX_Z = 2700;
const DWELL = 18;
const PLATFORM_RISE = 0.15;
const TRAIN_FLOOR_RISE = 1.15;
const OFFSETS = [-30, -18, -6, 6, 18];
export const RAIL_STOPS = [
  { z: -170, name: 'Red Wash Canyon' },
  { z: 55, name: 'North Fork Depot' },
  { z: 25, name: 'Cinderwash Junction' },
  { z: 105, name: 'South Mesa' },
  ...[...REGIONS].sort((a, b) => a.z < 0 && b.z < 0 ? b.z - a.z : a.z - b.z).map(region => ({ z: region.z, name: region.station })),
];
const STOPS = RAIL_STOPS;
const CINDERWASH_STOP = STOPS.findIndex(stop => stop.name === 'Cinderwash Junction');
const TRAIN_COUNT = 5;
const REAR = -35.55, FRONT = 23.55;
const LINE = MAX_Z - MIN_Z;
const MID_X = (TRACK_X + OPPOSING_TRACK_X) / 2, GAP = (TRACK_X - OPPOSING_TRACK_X) / 2;
// balloon loop beyond each end of the line: x is sideways from the middle, z is distance past the end
const BULB = new THREE.CatmullRomCurve3([[GAP, 0], [GAP + 1, 10], [14, 30], [34, 62], [25, 94], [0, 106], [-25, 94], [-34, 62], [-14, 30], [-GAP - 1, 10], [-GAP, 0]]
  .map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
const TURN = BULB.getLength();
const LOOP = 2 * (LINE + TURN);
type Pose = { x: number; z: number; yaw: number };
function loopPose(distance: number): Pose {
  let d = ((distance % LOOP) + LOOP) % LOOP;
  if (d < LINE) return { x: TRACK_X, z: MIN_Z + d, yaw: 0 };
  d -= LINE;
  const south = d >= TURN + LINE;
  if (!south && d >= TURN) return { x: OPPOSING_TRACK_X, z: MAX_Z - (d - TURN), yaw: Math.PI };
  const t = (south ? d - TURN - LINE : d) / TURN, p = BULB.getPointAt(t), v = BULB.getTangentAt(t), side = south ? -1 : 1;
  return { x: MID_X + side * p.x, z: (south ? MIN_Z : MAX_Z) + side * p.z, yaw: Math.atan2(side * v.x, side * v.z) };
}
type Train = { group: THREE.Group; cars: THREE.Group[]; connectors: THREE.Mesh[]; doors: THREE.Mesh[]; shift: number; s: number; stopped: boolean; stop: number; phase: number };
type Leg = { stop: number; s: number; start: number; dwell: number; duration: number };
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const cylinder = new THREE.CylinderGeometry(1, 1, 1, 16);
const coalLumpGeometry = new THREE.DodecahedronGeometry(0.5, 0);
const stationBulbGeometry = new THREE.SphereGeometry(0.16, 12, 10);
const stationBulbMaterial = new THREE.MeshBasicMaterial({ color: '#ffdc9f', toneMapped: false });
const coachGlassGeometry = new THREE.CircleGeometry(1, 48);
const coachOuterFrameGeometry = new THREE.RingGeometry(0.84, 1, 48);
const coachInnerFrameGeometry = new THREE.RingGeometry(0.88, 0.92, 48);
const mat = (color: string, metalness = 0, roughness = 0.85): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, metalness, roughness });
function coachVelvetTexture(base: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 256);
  for (let y = 16; y < 256; y += 48) for (let x = 16; x < 256; x += 48) {
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(225,190,123,.82)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(12, -2, 0, 12); ctx.quadraticCurveTo(-12, -2, 0, -12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-13, 0); ctx.quadraticCurveTo(-3, -11, 0, 0); ctx.quadraticCurveTo(3, 11, 13, 0); ctx.stroke();
    for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      ctx.save(); ctx.rotate(angle); ctx.fillStyle = 'rgba(185,206,208,.8)';
      ctx.beginPath(); ctx.ellipse(0, -7, 3.2, 5.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#dfbd79'; ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = 4; return texture;
}
const coachVelvet = coachVelvetTexture('#244969');
const coachVelvetTeal = coachVelvetTexture('#28665b');
const coachVelvetRose = coachVelvetTexture('#79465c');
const M = {
  iron: mat('#474b46', 0.68, 0.42), brass: mat('#b38a46', 0.6, 0.38),
  wood: mat('#75543a'), stairWood: mat('#a07852'), dark: mat('#463529'), paint: mat('#3b625b', 0.25, 0.55),
  livery: mat('#6b302c', 0.28, 0.46), ivory: mat('#ddcfad', 0.12, 0.48),
  chrome: mat('#aab2b2', 0.82, 0.28),
  cream: mat('#c9b68f'), coachPaint: mat('#c28a35', 0.08, 0.62),
  seat: new THREE.MeshStandardMaterial({ color: '#f0f3ec', map: coachVelvet, roughness: 0.96 }),
  seatTeal: new THREE.MeshStandardMaterial({ color: '#d2e6d8', map: coachVelvetTeal, roughness: 0.96 }),
  seatRose: new THREE.MeshStandardMaterial({ color: '#f0dce3', map: coachVelvetRose, roughness: 0.96 }),
  carpet: mat('#6a6258'), flower: mat('#d78ea8', 0, 0.8), leaf: mat('#42664b'),
  glow: new THREE.MeshStandardMaterial({ color: '#ffe4aa', emissive: '#ffb95f', emissiveIntensity: 2.3 }), coal: mat('#282b2b'),
  gold: mat('#d3a63d', 0.75, 0.3), silver: mat('#b5c0c4', 0.8, 0.3),
  stone: mat('#857c69'), canvas: mat('#a28a64'),
  glass: new THREE.MeshStandardMaterial({ color: '#91b0af', transparent: true, opacity: 0.23, roughness: 0.16, depthWrite: false, side: THREE.DoubleSide }),
};
const coachFrameDark = new THREE.MeshStandardMaterial({ color: '#38271e', roughness: 0.72, side: THREE.DoubleSide });
const coachFrameBrass = new THREE.MeshStandardMaterial({ color: '#b48c4f', metalness: 0.65, roughness: 0.38, side: THREE.DoubleSide });
function coachOvalWindow(parent: THREE.Object3D, x: number, y: number, z: number): void {
  const towardCenter = Math.sign(x);
  const pane = new THREE.Mesh(coachGlassGeometry, M.glass);
  pane.scale.set(0.66, 0.79, 1); pane.rotation.y = Math.PI / 2;
  pane.position.set(x - towardCenter * 0.105, y, z); parent.add(pane);
  const rim = new THREE.Mesh(coachOuterFrameGeometry, coachFrameDark);
  rim.scale.set(0.76, 0.88, 1); rim.rotation.y = Math.PI / 2;
  rim.position.set(x - towardCenter * 0.13, y, z); rim.castShadow = true; parent.add(rim);
  const brass = new THREE.Mesh(coachInnerFrameGeometry, coachFrameBrass);
  brass.scale.set(0.76, 0.88, 1); brass.rotation.y = Math.PI / 2;
  brass.position.set(x - towardCenter * 0.151, y, z); parent.add(brass);
}

function coachFlower(parent: THREE.Object3D, x: number, y: number, z: number): void {
  round(parent, x, y + 0.065, z, 0.085, 0.13, M.brass);
  round(parent, x, y + 0.19, z, 0.014, 0.18, M.leaf);
  const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), M.flower);
  bloom.position.set(x, y + 0.31, z); bloom.scale.set(1, 0.8, 1); parent.add(bloom);
  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), M.flower);
    petal.position.set(x + Math.cos(angle) * 0.038, y + 0.31, z + Math.sin(angle) * 0.038); parent.add(petal);
  }
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), M.leaf);
  leaf.position.set(x + 0.045, y + 0.22, z); leaf.scale.set(1.6, 0.45, 0.7); parent.add(leaf);
}
const timber = createWoodMaps(128);
for (const material of [M.wood, M.stairWood, M.dark]) {
  material.map = timber.map;
  material.normalMap = timber.normalMap;
  material.normalScale.set(0.32, 0.32);
  material.roughnessMap = timber.roughnessMap;
}

export type RailProgress = { heist: number; cargo: number; rescue: number; assisted: number };
export type RailAction = { kind: 'board' | 'leave' | 'sit' | 'stand' | 'heist' | 'rescue' | 'cargo' | 'assist' | 'staff'; label: string; index?: number; z?: number; seat?: SeatSpot; train?: 'public' | 'opposing' };
type Rect = { x: number; z: number; w: number; d: number; y: number; minY?: number; maxY?: number };
type Walkway = { minX: number; maxX: number; minZ: number; maxZ: number; height: (x: number, z: number) => number };
type Rider = { actor: Actor; stop: number; state: 'waiting' | 'riding' | 'alighting' | 'spent'; timer: number; seat: THREE.Vector2 };

function block(parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(unitBox, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function stationLamp(parent: THREE.Object3D, x: number, y: number, z: number, intensity = 6.5, distance = 24): void {
  const bulb = new THREE.Mesh(stationBulbGeometry, stationBulbMaterial);
  bulb.position.set(x, y, z); parent.add(bulb);
  const light = new THREE.PointLight('#ffd08a', intensity, distance, 2);
  light.position.set(x, y, z); parent.add(light);
  light.userData.performanceBudgeted = true;
}

function round(parent: THREE.Object3D, x: number, y: number, z: number, radius: number, height: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(cylinder, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(radius, height, radius);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function strut(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, width: number, material: THREE.Material): void {
  const direction = b.clone().sub(a);
  const mesh = new THREE.Mesh(unitBox, material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.scale.set(width, direction.length(), width);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true; parent.add(mesh);
}

function sign(parent: THREE.Object3D, text: string, x: number, y: number, z: number, width: number, yaw = 0): void {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#44352a'; ctx.fillRect(0, 0, 512, 112);
  ctx.strokeStyle = '#c7a66c'; ctx.lineWidth = 5; ctx.strokeRect(6, 6, 500, 100);
  ctx.fillStyle = '#f0d9a9'; ctx.font = 'bold 38px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 56, 482);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 112 / 512), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }));
  mesh.position.set(x, y, z); mesh.rotation.y = yaw; parent.add(mesh);
}

export class Railway {
  readonly root = new THREE.Group();
  readonly train = new THREE.Group();
  readonly progress: RailProgress;
  readonly seats: SeatSpot[] = [];
  aboard = false;
  seated = false;
  private readonly world: WorldRefs;
  private readonly heights: number[] = [];
  private readonly trains: Train[] = [];
  private readonly legs: Leg[] = [];
  private period = 0;
  private active = 0;
  private readonly cars: THREE.Group[] = [];
  private readonly connectors: THREE.Mesh[] = [];
  private readonly doors: THREE.Mesh[] = [];
  private readonly cargo: THREE.Group[] = [];
  private readonly locomotiveSmoke: THREE.Mesh[] = [];
  private readonly solids: Rect[] = [];
  private readonly pedestrianSurfaces: Walkway[] = [];
  private readonly people = new THREE.Group();
  private readonly riders: Rider[] = [];
  private readonly passengers: Actor[] = [];
  private readonly passengerHome: THREE.Vector3[] = [];
  private readonly staff: Actor[] = [];
  private time = 0;
  private standPosition = new THREE.Vector3();
  private seatedOnTrain = false;
  private seatLocal = { x: 0, z: 0 };
  private readonly trainSeats: Array<{ x: number; z: number }> = [];
  private readonly evacuation = [0, 0, 0];
  private mapEnabled = true;

  setMapEnabled(enabled: boolean): void {
    this.mapEnabled = enabled;
    this.root.visible = enabled;
  }

  get banditStationTime(): number { const t = this.trains[0]!; return t.stopped && t.stop === CINDERWASH_STOP && t.s < LINE ? t.phase : -1; }
  get banditPlatformY(): number { return this.platformY(STOPS[CINDERWASH_STOP]!.z); }
  get wildlifeTrainPosition(): THREE.Vector3 { return this.train.position; }
  get wildlifeTrainMoving(): boolean { return !this.trains[0]!.stopped; }

  constructor(scene: THREE.Scene, world: WorldRefs, saved: Partial<RailProgress> | undefined) {
    this.world = world;
    const valid = (n: unknown, max: number): number => Number.isInteger(n) && Number(n) >= 0 && Number(n) <= max ? Number(n) : 0;
    this.progress = { heist: valid(saved?.heist, 3), cargo: valid(saved?.cargo, 3), rescue: valid(saved?.rescue, 3), assisted: valid(saved?.assisted, 7) };
    this.root.name = 'Cinderwash County Railway';
    scene.add(this.root);
    this.makeProfile();
    this.buildTrack();
    STOPS.forEach((stop) => this.buildStation(stop.z, stop.name));
    this.buildConnectingWalkways();
    this.root.add(this.train, this.people);
    OFFSETS.forEach((offset) => {
      const car = new THREE.Group();
      car.name = `Train car ${offset}`;
      this.train.add(car); this.cars.push(car);
      this.buildCar(car, offset);
    });
    for (let i = 0; i < OFFSETS.length - 1; i++) {
      const connector = new THREE.Mesh(unitBox, M.iron);
      connector.name = `Train connector ${i}`;
      connector.castShadow = true; connector.userData.staticBatchable = false; this.train.add(connector); this.connectors.push(connector);
    }
    this.makeSchedule();
    for (let k = 0; k < TRAIN_COUNT; k++) {
      const group = k === 0 ? this.train : this.train.clone(true);
      const train: Train = { group, cars: [], connectors: [], doors: [], shift: 0, s: 0, stopped: true, stop: 0, phase: 0 };
      group.traverse((o) => {
        if (o instanceof THREE.Group && o.name.startsWith('Train car ')) train.cars.push(o);
        if (o instanceof THREE.Mesh && o.name.startsWith('Train connector ')) train.connectors.push(o);
        if (o instanceof THREE.Mesh && o.name.startsWith('Train door ')) train.doors.push(o);
        if (k > 0 && o instanceof THREE.Mesh && o.name === 'Locomotive smoke puff') {
          o.material = (o.material as THREE.Material).clone(); this.locomotiveSmoke.push(o);
        }
      });
      this.trains.push(train);
    }
    const first = this.legs.find((l) => l.stop === CINDERWASH_STOP && l.s < LINE)!;
    this.trains.forEach((t, k) => { t.shift = first.start + k * this.period / TRAIN_COUNT; if (k) this.root.add(t.group); });
    this.trains.forEach((t) => this.placeTrain(t));
    this.updateCargo();
  }

  private makeProfile(): void {
    for (let z = MIN_Z; z <= MAX_Z; z++) this.heights.push(this.world.terrainHeight(TRACK_X, z) + 0.7);
    // Flatten each station approach and limit the grade to six percent.
    for (let pass = 0; pass < 24; pass++) {
      for (let i = 1; i < this.heights.length; i++) this.heights[i] = Math.max(this.heights[i]!, this.heights[i - 1]! - 0.06);
      for (let i = this.heights.length - 2; i >= 0; i--) this.heights[i] = Math.max(this.heights[i]!, this.heights[i + 1]! - 0.06);
      for (const stop of STOPS) {
        const lo = Math.max(0, stop.z - 37 - MIN_Z);
        const hi = Math.min(this.heights.length - 1, stop.z + 25 - MIN_Z);
        let top = -Infinity;
        for (let i = lo; i <= hi; i++) top = Math.max(top, this.heights[i]!);
        for (let x = TRACK_X; x <= TRACK_X + 18; x += 3) for (let z = stop.z + 10; z <= stop.z + 25; z += 3) {
          top = Math.max(top, this.world.terrainHeight(x, z) + 0.35);
        }
        for (let i = lo; i <= hi; i++) this.heights[i] = top;
      }
    }
    // The local line is cut through the hills. A distant mountain must not
    // raise every town platform onto a viaduct through the grade constraint.
    for (let z = -340; z <= 340; z++) this.heights[z - MIN_Z] = countyRailHeight(z);
    // Keep the track above the terrain after smoothing. The prior downhill
    // clamps could bury the line under the desert and surrounding terrain.
    for (let i = 0; i < this.heights.length; i++) {
      const z = i + MIN_Z;
      const inStationApproach = z >= -340 && z <= 340 && STOPS.some(stop => z >= stop.z - 38 && z <= stop.z + 49);
      this.heights[i] = Math.max(this.heights[i]!, this.world.terrainHeight(TRACK_X, z), this.world.terrainHeight(OPPOSING_TRACK_X, z)) + (inStationApproach ? 0.1 : 0.58);
    }
    for (const [end, side] of [[MAX_Z, 1], [MIN_Z, -1]] as const) {
      let top = this.heights[end - MIN_Z]!;
      for (const p of BULB.getSpacedPoints(60)) top = Math.max(top, this.world.terrainHeight(MID_X + side * p.x, end + side * p.z) + 0.6);
      this.heights[end - MIN_Z] = top;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < this.heights.length; i++) this.heights[i] = Math.max(this.heights[i]!, this.heights[i - 1]! - .06);
      for (let i = this.heights.length - 2; i >= 0; i--) this.heights[i] = Math.max(this.heights[i]!, this.heights[i + 1]! - .06);
    }

    // The closely spaced county depots share one continuous platform grade.
    // Previously each stop inherited a slightly different terrain sample,
    // leaving visible steps where their concrete decks joined.
    const countyStops = this.orderedStops().filter(stop => stop.z >= 0 && stop.z <= 155);
    if (countyStops.length > 1) {
      const start = Math.min(...countyStops.map(stop => stop.z + this.platformBounds(stop.z).min));
      const end = Math.max(...countyStops.map(stop => stop.z + this.platformBounds(stop.z).max));
      let level = -Infinity;
      for (let z = start; z <= end; z++) level = Math.max(level, this.railY(z));
      const old = this.heights.slice();
      const startGrade = old[Math.round(start - MIN_Z)]!;
      const endGrade = old[Math.round(end - MIN_Z)]!;
      const startRamp = Math.max(18, Math.ceil(Math.max(0, level - startGrade) * 25));
      const endRamp = Math.max(18, Math.ceil(Math.max(0, level - endGrade) * 25));
      for (let z = Math.max(MIN_Z, start - startRamp); z <= Math.min(MAX_Z, end + endRamp); z++) {
        const ramp = z < start
          ? THREE.MathUtils.smoothstep(z, start - startRamp, start)
          : z > end ? 1 - THREE.MathUtils.smoothstep(z, end, end + endRamp) : 1;
        const index = z - MIN_Z;
        this.heights[index] = Math.max(old[index]!, THREE.MathUtils.lerp(old[index]!, level, ramp));
      }
    }
  }

  private railY(z: number): number {
    const n = THREE.MathUtils.clamp(z - MIN_Z, 0, this.heights.length - 1);
    const i = Math.floor(n);
    return THREE.MathUtils.lerp(this.heights[i]!, this.heights[Math.min(i + 1, this.heights.length - 1)]!, n - i);
  }

  private platformY(z: number): number { return this.railY(z) + PLATFORM_RISE; }

  private orderedStops(): typeof STOPS[number][] { return [...STOPS].sort((a, b) => a.z - b.z); }

  private platformBounds(z: number): { min: number; max: number } {
    const ordered = this.orderedStops();
    const index = ordered.findIndex(stop => stop.z === z);
    const previous = ordered[index - 1], next = ordered[index + 1];
    return {
      min: Math.max(-37, previous ? (previous.z + z) / 2 - z : -37),
      max: Math.min(25, next ? (z + next.z) / 2 - z : 25),
    };
  }

  private buildTrack(): void {
    const rails: THREE.Matrix4[] = [], ties: THREE.Matrix4[] = [], piers: THREE.Matrix4[] = [], ballast: THREE.Matrix4[] = [];
    for(const trackX of [TRACK_X,OPPOSING_TRACK_X]) this.pedestrianSurfaces.push({
      minX: trackX - 1.6, maxX: trackX + 1.6, minZ: MIN_Z, maxZ: MAX_Z,
      height: (_x, z) => this.railY(z) - 0.08,
    });
    const dummy = new THREE.Object3D();
    const matrix = (x: number, y: number, z: number, w: number, h: number, d: number, pitch = 0): THREE.Matrix4 => {
      dummy.position.set(x, y, z); dummy.rotation.set(pitch, 0, 0); dummy.scale.set(w, h, d); dummy.updateMatrix(); return dummy.matrix.clone();
    };
    for (let z = MIN_Z; z < MAX_Z; z += 2) {
      const y0 = this.railY(z), y1 = this.railY(z + 2);
      const pitch = -Math.atan2(y1 - y0, 2);
      for(const trackX of [TRACK_X,OPPOSING_TRACK_X]) {
        for (const x of [-0.72, 0.72]) rails.push(matrix(trackX + x, (y0 + y1) / 2 - 0.07, z + 1, 0.13, 0.14, Math.hypot(2, y1 - y0) + 0.025, pitch));
        ballast.push(matrix(trackX, (y0 + y1) / 2 - 0.27, z + 1, 3.2, 0.2, Math.hypot(2, y1 - y0) + 0.04, pitch));
        ties.push(matrix(trackX, y0 - 0.19, z, 2.5, 0.18, 0.28));
      }
      if ((z - MIN_Z) % 12 === 0) {
        for(const trackX of [TRACK_X,OPPOSING_TRACK_X]) {
          const ground = this.world.terrainHeight(trackX, z) - 0.5;
          const height = y0 - 0.3 - ground;
          if (height > 0.3) piers.push(matrix(trackX, ground + height / 2, z, 1.65, height, 1.5));
        }
      }
    }
    for (const [matl, transforms] of [[M.iron, rails], [M.dark, ties], [M.stone, piers], [M.cream, ballast]] as const) {
      const mesh = new THREE.InstancedMesh(unitBox, matl, transforms.length);
      transforms.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = true; mesh.receiveShadow = true; this.root.add(mesh);
    }
    this.buildTurnLoops();
  }

  private buildTurnLoops(): void {
    const group = new THREE.Group(); this.root.add(group);
    for (const start of [LINE, 2 * LINE + TURN]) for (let d = 0; d < TURN; d += 2) {
      const p = loopPose(start + d + 1), y = this.railY(p.z), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      for (const [off, h, w, height, length, material] of [[-0.72, -0.07, 0.13, 0.14, 2.15, M.iron], [0.72, -0.07, 0.13, 0.14, 2.15, M.iron], [0, -0.27, 3.2, 0.2, 2.15, M.cream], [0, -0.19, 2.5, 0.18, 0.28, M.dark]] as const) {
        block(group, p.x + rx * off, y + h, p.z + rz * off, w, height, length, material).rotation.y = p.yaw;
      }
      const ground = this.world.terrainHeight(p.x, p.z) - 0.5;
      if (d % 12 === 0 && y - 0.3 - ground > 0.3) block(group, p.x, (ground + y - 0.3) / 2, p.z, 1.6, y - 0.3 - ground, 1.6, M.stone);
    }
    this.batchBoxes(group);
  }

  private solid(x: number, y: number, z: number, w: number, d: number): void {
    this.solids.push({ x, y, z, w, d });
  }

  private verticalSolid(x: number, z: number, w: number, d: number, minY: number, maxY: number): void {
    this.solids.push({ x, z, w, d, y: (minY + maxY) * 0.5, minY, maxY });
  }

  private buildConnectingWalkways(): void {
    const x = TRACK_X + 4.8;
    const localStops = this.orderedStops().filter(stop => stop.z >= -340 && stop.z <= 340);
    for (let i = 0; i < localStops.length - 1; i++) {
      const current = localStops[i]!, next = localStops[i + 1]!;
      const start = current.z + this.platformBounds(current.z).max;
      const end = next.z + this.platformBounds(next.z).min;
      if (end - start < 3) continue;
      const top = (z: number): number => this.platformY(z);
      this.pedestrianSurfaces.push({ minX: x - 1.8, maxX: x + 1.8, minZ: start - 0.05, maxZ: end + 0.05, height: (_x, z) => top(z) });
      const group = new THREE.Group(); this.root.add(group);
      for (let z = start; z < end; z += 2) {
        const next = Math.min(z + 2, end), a = top(z), b = top(next);
        const deck = block(group, x, (a + b) / 2 - 0.14, (z + next) / 2, 3.6, 0.28, Math.hypot(next - z, b - a) + 0.03, M.stone);
        deck.rotation.x = -Math.atan2(b - a, next - z);
        for (const side of [-1, 1]) {
          const xx = x + side * 1.72;
          block(group, xx, a + 0.52, z, 0.09, 1.04, 0.09, M.iron);
          for (const h of [0.5, 1.03]) strut(group, new THREE.Vector3(xx, a + h, z), new THREE.Vector3(xx, b + h, next), 0.075, M.iron);
          if (Math.round((z - start) / 2) % 3 === 0) {
            const ground = this.world.terrainHeight(xx, z) - 0.4;
            if (a > ground + 0.3) {
              block(group, xx, (ground + a - 0.25) / 2, z, 0.42, a - 0.25 - ground, 0.42, M.stone);
              this.verticalSolid(xx, z, 0.42, 0.42, ground, a - 0.25);
              const braceY = Math.max(ground, a - 3.4);
              strut(group, new THREE.Vector3(xx, braceY, z), new THREE.Vector3(x - side * 1.72, a - 0.3, z), 0.16, M.iron);
            }
          }
        }
      }
      for (const side of [-1, 1]) block(group, x + side * 1.72, top(end) + 0.52, end, 0.09, 1.04, 0.09, M.iron);
      this.batchBoxes(group);
    }
  }

  private buildStationStairs(z: number, floor: number, platformEnd: number, side: -1 | 1, outward: -1 | 1): void {
    const group = new THREE.Group(); this.root.add(group);
    // The former flight began inside the station office and ran sideways
    // underneath its roof. Start on the open platform end and run out from
    // that edge, so the top landing is reachable and the bottom meets ground.
    const startX = TRACK_X + (side === 1 ? 4.8 : -12.7);
    const startZ = z + platformEnd - outward * .55;
    let count = 4;
    let run = count * .36;
    let bottom = floor - .08;
    for (let attempt = 0; attempt < 8; attempt++) {
      const endZ = startZ + outward * run;
      bottom = Math.min(floor - .08, this.world.terrainHeight(startX, endZ) + .035);
      const nextCount = Math.max(3, Math.ceil((floor - bottom) / .16));
      if (nextCount === count) break;
      count = Math.min(56, nextCount);
      run = count * .36;
    }
    run = count * .36;
    const endZ = startZ + outward * run;
    bottom = Math.min(floor - .08, this.world.terrainHeight(startX, endZ) + .035);
    const rise = Math.max(.08, floor - bottom);
    const topLandingZ = startZ - outward * .92;
    block(group, startX, floor - .15, topLandingZ, 2.9, .3, 2.25, M.stairWood);
    this.pedestrianSurfaces.push({
      minX: startX - 1.5, maxX: startX + 1.5, minZ: topLandingZ - 1.13, maxZ: topLandingZ + 1.13, height: () => floor,
    });
    const heightAt = (zz: number): number => THREE.MathUtils.lerp(floor, bottom,
      THREE.MathUtils.clamp((zz - startZ) / (endZ - startZ), 0, 1));
    this.pedestrianSurfaces.push({
      minX: startX - 1.45, maxX: startX + 1.45,
      minZ: Math.min(startZ, endZ) - .03, maxZ: Math.max(startZ, endZ) + .03, height: (_x, zz) => heightAt(zz),
    });
    for (let i = 0; i < count; i++) {
      const t = (i + .5) / count;
      const zz = THREE.MathUtils.lerp(startZ, endZ, t);
      const y = floor - rise * (i + 1) / count;
      block(group, startX, y - .09, zz, 2.9, .18, .395, M.stairWood);
    }
    for (const railSide of [-1, 1]) {
      const railX = startX + railSide * 1.34;
      strut(group, new THREE.Vector3(railX, floor - .2, startZ), new THREE.Vector3(railX, bottom - .2, endZ), .16, M.dark);
      strut(group, new THREE.Vector3(railX, floor + .96, startZ), new THREE.Vector3(railX, bottom + .96, endZ), .085, M.iron);
      const posts = Math.max(3, Math.ceil(count / 7));
      for (let i = 0; i <= posts; i++) {
        const t = i / posts, zz = THREE.MathUtils.lerp(startZ, endZ, t), y = heightAt(zz);
        block(group, railX, y + .46, zz, .075, .92, .075, M.iron);
      }
    }
    // A compact ground apron is sampled at the same elevation as the terrain;
    // it closes the visible gap without leaving an elevated slab or a pit.
    const lowerPadZ = endZ + outward * 1.05;
    const groundAt = (x: number, zz: number): number => this.world.terrainHeight(x, zz) + .035;
    const lowerY = groundAt(startX, lowerPadZ);
    block(group, startX, lowerY - .1, lowerPadZ, 2.9, .2, 2.25, M.stairWood);
    this.pedestrianSurfaces.push({
      minX: startX - 1.48, maxX: startX + 1.48,
      minZ: lowerPadZ - 1.13, maxZ: lowerPadZ + 1.13, height: (x, zz) => groundAt(x, zz),
    });
    this.batchBoxes(group);
  }

  private batchBoxes(group: THREE.Group): void {
    const batches = new Map<THREE.Material, THREE.Matrix4[]>();
    for (const child of [...group.children]) {
      if (!(child instanceof THREE.Mesh) || child.geometry !== unitBox || Array.isArray(child.material)) continue;
      child.updateMatrix();
      const list = batches.get(child.material) ?? [];
      list.push(child.matrix.clone()); batches.set(child.material, list); group.remove(child);
    }
    for (const [material, matrices] of batches) {
      const mesh = new THREE.InstancedMesh(unitBox, material, matrices.length);
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
    }
  }

  private buildStation(z: number, name: string): void {
    const floor = this.platformY(z);
    const bounds = this.platformBounds(z), platformLength = bounds.max - bounds.min;
    const platformCenter = (bounds.min + bounds.max) / 2;
    // These decks are visible concrete/wood geometry. Register their tops as
    // pedestrian floors too, so a player can cross the station without being
    // left to the terrain below it.
    this.pedestrianSurfaces.push(
      { minX: TRACK_X + 1.9, maxX: TRACK_X + 7.7, minZ: z + bounds.min, maxZ: z + bounds.max, height: () => floor },
      { minX: TRACK_X + 7.6, maxX: TRACK_X + 17.8, minZ: z + 10, maxZ: z + 25, height: () => floor },
      { minX: TRACK_X - 17.8, maxX: TRACK_X - 6.4, minZ: z + bounds.min, maxZ: z + bounds.max, height: () => floor },
    );
    for (const dz of [-4.5, -2.5, 2.5]) this.solid(TRACK_X + 16.2, floor, z + 17.5 + dz, 1.1, 1.4);
    const g = new THREE.Group(); g.position.set(TRACK_X, floor, z); this.root.add(g);
    block(g, 4.8, -0.2, platformCenter, 5.8, 0.4, platformLength, M.stone);
    block(g, 2.1, 0.012, platformCenter, 0.15, 0.025, platformLength, M.brass);
    // A second boarding deck and stair access serve the opposing train on the
    // far side of the paired tracks, mirroring the main platform's grade.
    block(g, -12.1, -0.2, platformCenter, 11.4, 0.4, platformLength, M.stone);
    block(g, -6.75, 0.012, platformCenter, 0.15, 0.025, platformLength, M.brass);
    for (let p = bounds.min + 3.625; p <= bounds.max - 3.625; p += 7.25) {
      block(g, -7.35, 1.65, p, 0.18, 3.3, 0.18, M.dark);
      block(g, -17.45, 1.6, p, 0.18, 3.2, 0.18, M.dark);
    }
    block(g, -12.7, 3.35, platformCenter, 10.5, 0.28, platformLength, M.paint);
    sign(g, 'OPPOSING PLATFORM', -17.45, 2.55, platformCenter, 4.7, Math.PI / 2);
    stationLamp(g, -7.45, 4.25, platformCenter, 5.2, 24);
    for (const p of [-26, -14, -2].filter(p => p >= bounds.min + 1.5 && p <= bounds.max - 1.5)) {
      block(g, -13.5, 0.47, p, 0.58, 0.12, 2.65, M.wood);
      block(g, -13.78, 0.83, p, 0.1, 0.65, 2.65, M.dark);
      for (const dz of [-1, 1]) block(g, -13.5, 0.23, p + dz, 0.15, 0.46, 0.15, M.iron);
    }
    block(g, 12.7, -0.2, 17.5, 10.2, 0.4, 15, M.wood);
    for (const x of [9, 16.5]) for (const zz of [11, 24]) {
      const ground = this.world.terrainHeight(TRACK_X + x, z + zz) - floor - 0.4;
      if (ground < -0.4) {
        block(g, x, ground / 2, zz, 0.9, -ground, 0.9, M.stone);
        this.verticalSolid(TRACK_X + x, z + zz, 0.9, 0.9, floor + ground, floor);
      }
    }
    for (let p = bounds.min + 3.625; p <= bounds.max - 3.625; p += 7.25) {
      block(g, 7.35, 1.65, p, 0.18, 3.3, 0.18, M.dark);
      const ground = this.world.terrainHeight(TRACK_X + 5, z + p) - floor - 0.4;
      if (ground < -0.4) {
        block(g, 5.2, ground / 2, p, 0.65, -ground, 0.65, M.stone);
        this.verticalSolid(TRACK_X + 5.2, z + p, 0.65, 0.65, floor + ground, floor);
      }
    }
    block(g, 5.8, 3.35, platformCenter, 4.1, 0.2, platformLength, M.paint);
    sign(g, name.toUpperCase(), 5.8, 3.75, platformCenter, 5.8, Math.PI / 2);
    if (name === 'Frostfang Station' || name === 'Denis Central') {
      sign(g, 'END OF THE LINE · ' + name.toUpperCase(), 6.7, 2.85, 24.4, 4.4, Math.PI);
    }
    const ordered = this.orderedStops(), stopIndex = ordered.findIndex(stop => stop.z === z);
    if (stopIndex > 0) sign(g, 'WALKWAY · ' + ordered[stopIndex - 1]!.name.toUpperCase(), 6.9, 2.35, bounds.min + 2, 2.8);
    if (stopIndex < ordered.length - 1) sign(g, 'WALKWAY · ' + ordered[stopIndex + 1]!.name.toUpperCase(), 6.9, 2.35, bounds.max - 2, 2.8, Math.PI);
    const benchPositions = [-26, -14, -2].filter(p => p >= bounds.min + 1.5 && p <= bounds.max - 1.5);
    if (!benchPositions.length) benchPositions.push(platformCenter);
    for (const p of benchPositions) {
      block(g, 6.5, 0.47, p, 0.58, 0.12, 2.65, M.wood);
      block(g, 6.78, 0.83, p, 0.1, 0.65, 2.65, M.dark);
      for (const dz of [-1.0, 1.0]) block(g, 6.5, 0.23, p + dz, 0.15, 0.46, 0.15, M.iron);
      for (const dz of [-0.85, 0, 0.85]) this.seats.push({ position: new THREE.Vector3(TRACK_X + 6.5, floor, z + p + dz), yaw: -Math.PI / 2 });
    }
    // Station office shells are provided by imported ranch-house models.
    // Keep the public job boards as open platform kiosks.
    for (const [zz, title] of [[13.5, 'FREIGHT JOBS'], [20.5, 'PASSENGER AID']] as const) {
      block(g, 12, 0.55, zz, 2.0, 1.1, 1.0, M.dark);
      block(g, 12, 1.12, zz, 2.15, 0.12, 1.12, M.wood);
      block(g, 12.25, 1.23, zz, 0.48, 0.09, 0.63, M.cream);
      block(g, 12.25, 1.285, zz, 0.035, 0.025, 0.6, M.dark);
      sign(g, title, 11, 1.9, zz, 2.6, -Math.PI / 2);
      this.solid(TRACK_X + 12, floor, z + zz, 2, 1);
    }
    const orderedStops = this.orderedStops();
    const stationIndex = orderedStops.findIndex(stop => stop.z === z);
    const beforeGap = stationIndex > 0 ? z - orderedStops[stationIndex - 1]!.z : Infinity;
    const afterGap = stationIndex + 1 < orderedStops.length ? orderedStops[stationIndex + 1]!.z - z : Infinity;
    const outward: -1 | 1 = beforeGap >= afterGap ? -1 : 1;
    const stairEnd = outward < 0 ? bounds.min : bounds.max;
    if (Math.max(beforeGap, afterGap) > 62) {
      this.buildStationStairs(z, floor, stairEnd, 1, outward);
      sign(g, 'STATION STAIRS', 9.15, 2.1, stairEnd - outward * 0.75, 2.3);
      this.buildStationStairs(z, floor, stairEnd, -1, outward);
      sign(g, 'STATION STAIRS', -9.15, 2.1, stairEnd - outward * 0.75, 2.3, Math.PI);
    }
  }

  private buildCar(car: THREE.Group, offset: number): void {
    block(car, 0, -0.15, 0, 3.05, 0.3, 11.1, M.wood);
    block(car, 0, -0.39, 0, 2.8, 0.22, 10.7, M.iron);
    if (offset !== 18) for (const x of [-1.2, 1.2]) for (const z of [-4, -2.8, 2.8, 4]) {
      const wheel = round(car, x, -0.75, z, 0.4, 0.18, M.iron);
      wheel.rotation.z = Math.PI / 2;
    }
    if (offset === 18) {
      // Early 20th-century coal-fired steam locomotive, matching the historic
      // black engine and yellow passenger coaches in the reference.
      block(car, 0, 0.38, 0.1, 2.9, 0.72, 10.5, M.dark);
      block(car, 0, 0.88, 0.35, 2.55, 0.58, 6.6, M.iron);
      for (const x of [-1.41, 1.41]) {
        for (const z of [-2.05, -0.15, 1.75]) {
          const wheel = round(car, x, -0.54, z, 0.55, 0.2, M.iron);
          wheel.rotation.z = Math.PI / 2;
          const hub = round(car, x * 1.04, -0.54, z, 0.17, 0.23, M.brass);
          hub.rotation.z = Math.PI / 2;
        }
        block(car, x * 1.02, -0.54, -0.15, 0.075, 0.095, 4.0, M.chrome);
      }
      const boiler = round(car, 0, 1.5, 0.8, 0.82, 5.7, M.iron);
      boiler.rotation.x = Math.PI / 2;
      for (const z of [-1.45, 0.15, 2.2]) {
        const band = round(car, 0, 1.5, z, 0.845, 0.09, M.dark);
        band.rotation.x = Math.PI / 2;
      }
      const smokeBox = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), M.dark);
      smokeBox.scale.set(0.87, 0.82, 0.48); smokeBox.position.set(0, 1.48, 3.55); smokeBox.castShadow = true; smokeBox.receiveShadow = true; car.add(smokeBox);
      const face = round(car, 0, 1.48, 4.03, 0.74, 0.16, M.iron);
      face.rotation.x = Math.PI / 2;
      const faceInset = round(car, 0, 1.48, 4.13, 0.55, 0.07, M.dark);
      faceInset.rotation.x = Math.PI / 2;
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI * 2 / 12;
        const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), M.brass);
        bolt.position.set(Math.cos(angle) * 0.65, 1.48 + Math.sin(angle) * 0.65, 4.15); car.add(bolt);
      }
      round(car, 0, 2.62, 2.3, 0.27, 1.0, M.dark);
      round(car, 0, 3.13, 2.3, 0.43, 0.16, M.iron);
      round(car, 0, 2.28, 2.3, 0.35, 0.14, M.brass);
      for (const z of [-0.55, 1.0]) {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 10), M.iron);
        dome.scale.y = 0.72; dome.position.set(0, 2.13, z); dome.castShadow = true; car.add(dome);
        round(car, 0, 2.03, z, 0.34, 0.08, M.brass);
      }
      for (const x of [-0.89, 0.89]) {
        const pipe = round(car, x, 1.22, 0.55, 0.055, 4.8, M.chrome); pipe.rotation.x = Math.PI / 2;
        const sideTank = block(car, x * 1.08, 0.9, -0.45, 0.3, 0.8, 2.5, M.dark);
        sideTank.castShadow = true;
      }
      // Open, glazed cab at the rear of the boiler.
      block(car, 0, 0.45, -3.53, 2.48, 0.16, 2.55, M.dark);
      block(car, 0, 2.72, -3.53, 2.98, 0.18, 2.86, M.iron);
      for (const x of [-1.24, 1.24]) {
        for (const z of [-4.68, -3.53, -2.38]) block(car, x, 1.95, z, 0.12, 1.95, 0.12, M.iron);
        block(car, x, 1.14, -3.53, 0.13, 0.16, 2.38, M.iron);
        block(car, x, 2.63, -3.53, 0.13, 0.14, 2.38, M.iron);
        block(car, x * 1.008, 2.1, -3.53, 0.035, 0.72, 1.35, M.glass);
      }
      for (const x of [-1.16, 1.16]) block(car, x, 1.95, -4.72, 0.12, 1.95, 0.12, M.iron);
      block(car, 0, 1.14, -4.72, 2.3, 0.16, 0.12, M.iron);
      block(car, 0, 2.63, -4.72, 2.3, 0.14, 0.12, M.iron);
      block(car, 0, 2.08, -4.79, 1.48, 0.72, 0.035, M.glass);
      // Front lamp and slatted cowcatcher.
      block(car, 0, 0.63, 4.87, 2.7, 0.28, 0.24, M.dark);
      for (let x = -1.05; x <= 1.051; x += 0.3) block(car, x, 0.33, 5.04, 0.07, 0.54, 0.1, M.iron);
      const headlamp = round(car, 0, 2.44, 4.55, 0.27, 0.16, M.brass);
      headlamp.rotation.x = Math.PI / 2;
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), stationBulbMaterial);
      lens.position.set(0, 2.44, 4.66); car.add(lens);
      for (const x of [-0.98, 0.98]) {
        const marker = round(car, x, 1.02, 4.68, 0.11, 0.1, M.brass); marker.rotation.x = Math.PI / 2;
      }
      for (let i = 0; i < 5; i++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: '#4a4a47', transparent: true, opacity: 0.18, depthWrite: false }));
        puff.name = 'Locomotive smoke puff'; puff.position.set(0, 3.3 + i * 0.2, 2.3); puff.scale.setScalar(0.2 + i * 0.05); car.add(puff); this.locomotiveSmoke.push(puff);
      }
      return;
    }
    if (offset === -18) {
      // Coal tender immediately behind the locomotive.
      block(car, 0, 0.35, 0, 2.75, 0.8, 10.55, M.dark);
      for (const x of [-1.31, 1.31]) {
        block(car, x, 0.68, 0, 0.14, 1.15, 10.65, M.iron);
        block(car, x, 1.28, 0, 0.18, 0.09, 10.7, M.chrome);
        for (let z = -4.5; z <= 4.51; z += 1.5) {
          const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), M.brass);
          rivet.position.set(x * 1.06, 0.83, z); car.add(rivet);
        }
      }
      for (const z of [-5.2, 5.2]) block(car, 0, 0.7, z, 2.7, 1.08, 0.15, M.iron);
      const coal = new THREE.Group(); car.add(coal);
      for (let z = -4.35; z <= 4.36; z += 1.45) for (let x = -0.8; x <= 0.81; x += 0.48) {
        const lump = new THREE.Mesh(coalLumpGeometry, M.coal);
        lump.position.set(x, 1.13 + Math.random() * 0.16, z + (Math.random() - 0.5) * 0.25);
        lump.scale.set(0.72 + Math.random() * 0.38, 0.55 + Math.random() * 0.4, 0.86 + Math.random() * 0.36);
        lump.rotation.set(Math.random(), Math.random() * Math.PI, Math.random()); lump.castShadow = true; coal.add(lump);
      }
      this.cargo[1] = coal;
      return;
    }
    if (offset < -6) {
      for (const x of [-1.46, 1.46]) {
        block(car, x, 0.35, 0, 0.13, 0.7, 10.9, M.paint);
        block(car, x, 0.75, 0, 0.17, 0.09, 10.9, M.brass);
      }
      const load = new THREE.Group(); car.add(load);
      for (let z = -4.2; z <= 4.3; z += 1.4) {
        block(car, -0.55, 0.5, z, 1.5, 1, 1.2, M.wood);
        block(car, -0.55, 0.96, z, 1.55, 0.1, 1.24, M.dark);
      }
      for (let z = -2.8; z <= 2.9; z += 1.4) {
        const bar = block(load, -0.5, 1.19, z, 0.72, 0.32, 0.95, M.silver);
        bar.rotation.y = 0.02;
      }
      this.cargo[0] = load;
      return;
    }
    block(car, 0, 3.15, 0, 3.22, 0.22, 11.35, M.dark);
    block(car, 0, 0.014, 0, 2.78, 0.028, 10.78, M.carpet);
    for (const x of [-1.48, 1.48]) {
      if (x < 0) block(car, x, 0.49, 0, 0.13, 0.98, 11.0, M.dark);
      else for (const z of [-3.23, 3.23]) block(car, x, 0.49, z, 0.13, 0.98, 4.3, M.dark);
      block(car, x, 2.84, 0, 0.13, 0.48, 11.0, M.dark);
      for (const z of [-5.42, -3.6, -1.03, 1.03, 3.6, 5.42]) block(car, x, 1.86, z, 0.15, 1.8, 0.14, M.wood);
      const interiorX = x - Math.sign(x) * 0.085;
      block(car, interiorX, 0.51, 0, 0.045, 0.94, 10.78, M.wood);
      block(car, interiorX, 2.82, 0, 0.045, 0.4, 10.78, M.wood);
      block(car, interiorX, 1.005, 0, 0.055, 0.045, 10.78, M.brass);
      block(car, interiorX, 2.615, 0, 0.055, 0.045, 10.78, M.brass);
      for (const z of [-4.5, -2.3, 2.3, 4.5]) coachOvalWindow(car, x, 1.86, z);
      block(car, interiorX, 2.27, 0, 0.1, 0.22, 0.12, M.brass);
      const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), M.glow);
      sconce.position.set(interiorX - Math.sign(x) * 0.06, 2.27, 0); car.add(sconce);
      const outside = Math.sign(x) * 1.557;
      const panelSpans = x < 0 ? [[0, 10.7]] : [[-4.15, 2.15], [4.15, 2.15]];
      for (const [z, length] of panelSpans) {
        block(car, outside, 0.55, z!, 0.025, 0.7, length!, M.coachPaint);
        block(car, outside * 1.008, 0.94, z!, 0.03, 0.075, length!, M.ivory);
        block(car, outside * 1.012, 1.015, z!, 0.028, 0.035, length!, M.chrome);
        block(car, outside * 1.008, 2.75, z!, 0.03, 0.22, length!, M.coachPaint);
      }
      for (const z of [-4.5, -2.3, 2.3, 4.5]) {
        block(car, outside * 1.01, 1.04, z, 0.035, 0.045, 0.12, M.brass);
        block(car, outside * 1.01, 2.72, z, 0.035, 0.045, 0.12, M.brass);
      }
    }
    for (const z of [-5.45, 5.45]) {
      for (const x of [-1.04, 1.04]) block(car, x, 1.48, z, 0.88, 2.96, 0.14, M.dark);
      block(car, 0, 2.82, z, 1.25, 0.35, 0.14, M.wood);
    }
    for(const side of [-1,1]) {
      const door = block(car, side*1.48, 1.45, 0, 0.13, 2.9, 1.85, M.wood);
      door.name=`Train door ${offset} ${side}`; door.userData.staticBatchable = false;
      block(car, side*1.56, 1.44, 0, 0.035, 0.09, 1.92, M.ivory);
      block(car, side*1.565, 1.4, 0.73, 0.045, 0.25, 0.06, M.brass);
      this.doors.push(door);
    }
    for (const x of [-0.98, 0.98]) for (const z of [-3.65, -1.75, 1.75, 3.65]) {
      const upholstery = x < 0 ? M.seat : Math.abs(z) > 3 ? M.seatTeal : z < 0 ? M.seatRose : M.seat;
      block(car, x, 0.36, z, 0.84, 0.12, 0.9, M.dark);
      block(car, x, 0.49, z, 0.78, 0.16, 0.84, upholstery);
      block(car, x, 0.83, z - 0.32, 0.78, 0.76, 0.2, upholstery);
      block(car, x, 1.19, z - 0.32, 0.56, 0.1, 0.23, M.brass);
      for (const side of [-1, 1]) {
        block(car, x + side * 0.35, 0.62, z + 0.015, 0.12, 0.34, 0.84, M.wood);
        block(car, x + side * 0.35, 0.79, z + 0.015, 0.13, 0.12, 0.8, upholstery);
        block(car, x + side * 0.35, 0.86, z + 0.015, 0.14, 0.025, 0.76, M.brass);
      }
      block(car, x, 0.23, z, 0.16, 0.38, 0.52, M.iron);
      for (const dx of [-0.25, 0, 0.25]) block(car, x + dx, 0.55, z - 0.245, 0.027, 0.02, 0.014, M.brass);
      this.trainSeats.push({ x, z: offset + z });
    }
    // Small salon tables sit between paired seats, leaving the central aisle open.
    for (const z of [-2.7, 0, 2.7]) {
      block(car, 0, 0.55, z, 0.12, 0.95, 0.12, M.dark);
      block(car, 0, 1.035, z, 0.96, 0.07, 0.72, M.dark);
      block(car, 0, 1.079, z, 0.9, 0.018, 0.66, M.brass);
      block(car, 0, 1.094, z, 0.84, 0.03, 0.6, M.wood);
      for (const side of [-1, 1]) block(car, side * 0.3, 0.59, z, 0.06, 0.9, 0.06, M.wood);
      coachFlower(car, -0.15, 1.11, z);
      round(car, 0.2, 1.17, z + 0.06, 0.045, 0.11, M.cream);
    }
    const cabinLight = new THREE.PointLight('#ffd99c', 2.0, 18, 2);
    cabinLight.position.set(0, 2.68, 0); cabinLight.userData.performanceBudgeted = true; car.add(cabinLight);
    for (const z of [-4.2, -1.4, 1.4, 4.2]) {
      round(car, 0, 3.0, z, 0.2, 0.05, M.brass);
      const shade = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), stationBulbMaterial);
      shade.scale.set(1.15, 0.6, 1.15); shade.position.set(0, 2.84, z); car.add(shade);
      if (z !== 1.4) {
        const lamp = new THREE.PointLight('#ffd39a', 0.55, 7, 2);
        lamp.position.set(0, 2.65, z); lamp.userData.performanceBudgeted = true; car.add(lamp);
      }
    }
    for (const x of [-1.12, 1.12]) {
      block(car, x, 2.38, 0, 0.48, 0.07, 9.2, M.wood);
      for (const z of [-4.2, -1.4, 1.4, 4.2]) block(car, x, 2.22, z, 0.06, 0.36, 0.06, M.brass);
    }
  }

  private makeSchedule(): void {
    STOPS.forEach((stop, i) => {
      this.legs.push({ stop: i, s: stop.z - MIN_Z, start: 0, dwell: 0, duration: 0 });
      this.legs.push({ stop: i, s: LINE + TURN + MAX_Z - stop.z, start: 0, dwell: 0, duration: 0 });
    });
    this.legs.sort((a, b) => a.s - b.s);
    this.legs.forEach((leg, i) => {
      const distance = (this.legs[(i + 1) % this.legs.length]!.s - leg.s + LOOP) % LOOP;
      leg.start = this.period;
      leg.dwell = leg.stop === CINDERWASH_STOP ? 45 : DWELL;
      leg.duration = leg.dwell + distance / (distance > 400 ? 24 : 8) + 5;
      this.period += leg.duration;
    });
  }

  private moveTrain(train: Train): void {
    const time = (this.time + train.shift) % this.period;
    let i = this.legs.length - 1;
    while (i > 0 && this.legs[i]!.start > time) i--;
    const leg = this.legs[i]!, next = this.legs[(i + 1) % this.legs.length]!;
    train.phase = time - leg.start;
    train.stopped = train.phase < leg.dwell;
    train.stop = leg.stop;
    const t = THREE.MathUtils.clamp((train.phase - leg.dwell) / (leg.duration - leg.dwell), 0, 1);
    train.s = leg.s + ((next.s - leg.s + LOOP) % LOOP) * t * t * (3 - 2 * t);
  }

  private carPose(train: Train, offset: number): Pose & { y: number } {
    const p = loopPose(train.s + offset);
    return { ...p, y: this.railY(p.z) + TRAIN_FLOOR_RISE };
  }

  // Train coordinates: x is toward the platform side, z is toward the locomotive.
  private toWorld(k: number, x: number, z: number): THREE.Vector3 {
    const offset = OFFSETS.reduce((a, b) => Math.abs(z - b) < Math.abs(z - a) ? b : a);
    const p = this.carPose(this.trains[k]!, offset), c = Math.cos(p.yaw), n = Math.sin(p.yaw), along = z - offset;
    return new THREE.Vector3(p.x + c * x + n * along, this.trainFloor(z, k), p.z - n * x + c * along);
  }

  private toLocal(k: number, x: number, z: number): { x: number; z: number } {
    let best = { x: 999, z: 999 }, nearest = Infinity;
    for (const offset of OFFSETS) {
      const p = this.carPose(this.trains[k]!, offset), dx = x - p.x, dz = z - p.z, d = dx * dx + dz * dz;
      if (d >= nearest) continue;
      nearest = d;
      best = { x: Math.cos(p.yaw) * dx - Math.sin(p.yaw) * dz, z: offset + Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz };
    }
    return best;
  }

  private trainFloor(z: number, k: number): number {
    return this.carPose(this.trains[k]!, THREE.MathUtils.clamp(z, REAR, FRONT)).y;
  }

  private placeTrain(train: Train): void {
    this.moveTrain(train);
    const center = loopPose(train.s), c = Math.cos(center.yaw), n = Math.sin(center.yaw);
    train.group.position.set(center.x, 0, center.z);
    train.group.rotation.y = center.yaw;
    train.cars.forEach((car, i) => {
      const p = this.carPose(train, OFFSETS[i]!), dx = p.x - center.x, dz = p.z - center.z;
      car.position.set(c * dx - n * dz, p.y, n * dx + c * dz);
      car.rotation.y = p.yaw - center.yaw;
    });
    train.connectors.forEach((mesh, i) => {
      const a = train.cars[i]!.position, b = train.cars[i + 1]!.position;
      mesh.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 - 0.14, (a.z + b.z) / 2);
      mesh.scale.set(2.1, 0.22, 1.05);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(-Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)), Math.atan2(b.x - a.x, b.z - a.z), 0);
    });
    train.doors.forEach((door) => { door.visible = !train.stopped; });
  }

  private updateCargo(): void {
    this.cargo.forEach((group, i) => { group.visible = (this.progress.cargo & (1 << i)) === 0; });
  }

  private animateLocomotiveSmoke(): void {
    this.locomotiveSmoke.forEach((puff, index) => {
      const phase = (this.time * 0.38 + index * 0.2) % 1;
      puff.position.set(Math.sin(this.time * 0.8 + index) * 0.1, 3.25 + phase * 1.45, 2.3 + phase * 0.22);
      puff.scale.setScalar(0.16 + phase * 0.46);
      (puff.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * 0.22;
    });
  }

  spawnPeople(model: ActorModel): void {
    if (!this.mapEnabled) return;
    const colors = ['#5a5144', '#69705b', '#805b46', '#514c42', '#586878', '#87634c'];
    const add = (position: THREE.Vector3, i: number): Actor => {
      const actor = createTownsperson(model, position, colors[i % colors.length]!, 0.13 + (i * 0.067) % 0.7);
      this.people.add(actor.root);
      return actor;
    };
    STOPS.forEach((stop, i) => {
      const floor = this.platformY(stop.z);
      const staff = add(new THREE.Vector3(TRACK_X + 14, floor, stop.z + 17), i);
      staff.root.rotation.y = -Math.PI / 2; this.staff.push(staff);
      const rider = add(new THREE.Vector3(TRACK_X + 4.9, floor, stop.z + 4), i + 4);
      this.riders.push({ actor: rider, stop: i, state: 'waiting', timer: 0, seat: new THREE.Vector2(i % 2 ? 0.98 : -0.98, i < 2 ? 6 + 3.65 : -6 + 3.65) });
    });
    const homes = [new THREE.Vector2(-0.98, -6 + 1.75), new THREE.Vector2(-0.98, 6 + 1.75), new THREE.Vector2(0.98, -6 - 3.65)];
    homes.forEach((home, i) => {
      this.passengerHome.push(new THREE.Vector3(home.x, 0, home.y));
      const seatAt = this.toWorld(0, home.x, home.y); seatAt.y -= 0.3;
      const actor = add(seatAt, i + 2);
      if (!(this.progress.assisted & (1 << i))) setSeatedPose(actor, true);
      this.passengers.push(actor);
    });
  }

  mapZ(): number { return this.train.position.z; }

  private secondsUntil(k: number, stop: number): number {
    const time = (this.time + this.trains[k]!.shift) % this.period;
    return Math.min(...this.legs.filter((l) => l.stop === stop).map((l) => (l.start - time + this.period) % this.period));
  }

  timetable(): Array<{ name: string; seconds: number; boarding: boolean }> {
    return STOPS.map((stop, index) => {
      const boarding = this.trains.find((t) => t.stopped && t.stop === index);
      const seconds = boarding ? (boarding.stop === CINDERWASH_STOP ? 45 : DWELL) - boarding.phase : Math.min(...this.trains.map((_t, k) => this.secondsUntil(k, index)));
      return { name: stop.name, seconds: Math.max(0, Math.ceil(seconds)), boarding: Boolean(boarding) };
    });
  }

  status(): string {
    const train = this.trains[this.active]!, time = (this.time + train.shift) % this.period;
    if (train.stopped) return 'Railway · ' + STOPS[train.stop]!.name + ' · departs in ' + Math.max(0, Math.ceil((train.stop === CINDERWASH_STOP ? 45 : DWELL) - train.phase)) + 's';
    const next = this.legs.find((l) => l.start > time) ?? this.legs[0]!;
    return 'Railway · ' + STOPS[next.stop]!.name + ' · arrives in ' + Math.ceil((next.start - time + this.period) % this.period) + 's';
  }

  floorAt(x: number, z: number, y: number, tolerance = 1.35): number | undefined {
    if (!this.mapEnabled) return undefined;
    if (this.aboard) {
      const local = this.toLocal(this.active, x, z);
      if (Math.abs(local.x) < 1.65 && local.z >= REAR && local.z <= FRONT) return this.trainFloor(local.z, this.active);
    }
    let best: number | undefined;
    let bestDistance = Infinity;
    for (const s of this.pedestrianSurfaces) {
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      const top = s.height(x, z);
      // Feet can be a little above a deck while jumping, and this recovery
      // lets a player who slipped below a station floor land back on it.
      const distance = Math.abs(top - y);
      if (y <= top + tolerance && y >= top - 4.5 && distance < bestDistance) {
        best = top;
        bestDistance = distance;
      }
    }
    return best;
  }

  canMove(x: number, z: number, nx: number, nz: number, y: number, radius: number, allowDrop = false): boolean {
    if (!this.mapEnabled) return true;
    const surface = this.floorAt(x, z, y);
    const next = this.floorAt(nx, nz, y);
    if (!allowDrop && surface !== undefined && next === undefined && y - this.world.terrainHeight(nx, nz) > 1.35) return false;
    if (this.aboard) {
      const { x: dx, z: dz } = this.toLocal(this.active, nx, nz), stopped = this.trains[this.active]!.stopped;
      if (Math.abs(dx) > 1.5 - radius * 0.35 || dz < REAR + .1 || dz > FRONT - .1) return false;
      for (const offset of [-6, 6]) {
        const local = dz - offset;
        if (Math.abs(dx) > 1.28 && (dx < 0 || Math.abs(local) > 0.92 || !stopped)) return false;
        if (Math.abs(dx) > 0.57 && Math.abs(local) > 1.22 && Math.abs(local) < 4.16) return false;
        if (Math.abs(Math.abs(local) - 5.45) < 0.18 && Math.abs(dx) > 0.53) return false;
      }
      if (dz < -12 && dx < 0.35) return false;
      if (dz > 12) return false;
    } else {
      for (let k = 0; k < this.trains.length; k++) {
        const g = this.trains[k]!.group.position;
        if (Math.hypot(nx - g.x, nz - g.z) > 60) continue;
        const next = this.toLocal(k, nx, nz);
        if (Math.abs(next.x) >= 1.9 || next.z <= REAR || next.z >= FRONT || Math.abs(y - this.trainFloor(next.z, k)) >= 1.35) continue;
        const now = this.toLocal(k, x, z);
        if (!(Math.abs(now.x) < 1.9 && Math.abs(next.x) > Math.abs(now.x))) return false;
      }
    }
    return !this.solids.some((r) => {
      if (r.minY !== undefined && r.maxY !== undefined) {
        const actorHeight = radius > 0.6 ? 2.8 : 1.9;
        if (y >= r.maxY - 0.04 || y + actorHeight <= r.minY) return false;
      } else if (Math.abs(y - r.y) > 1.35) return false;
      return !canExitRect(x, z, nx, nz, radius, r.x - r.w / 2, r.x + r.w / 2, r.z - r.d / 2, r.z + r.d / 2);
    });
  }

  interaction(p: THREE.Vector3, townSeats: SeatSpot[]): RailAction | undefined {
    if (!this.mapEnabled) return undefined;
    if (this.seated) return { kind: 'stand', label: 'Stand up' };
    const near = (x: number, y: number, z: number, r: number): boolean => Math.abs(p.y - y) < 1.3 && Math.hypot(p.x - x, p.z - z) < r;
    if (this.aboard) {
      const k = this.active, train = this.trains[k]!;
      const close = (x: number, z: number, r: number): boolean => { const w = this.toWorld(k, x, z); return near(w.x, w.y, w.z, r); };
      if (k === 0) {
        for (let i = 0; i < this.passengers.length; i++) {
          const pos = this.passengers[i]!.root.position;
          if (train.stopped && train.stop === CINDERWASH_STOP && this.progress.rescue === 1 && !(this.progress.assisted & (1 << i)) && near(pos.x, pos.y, pos.z, 1.5)) return { kind: 'assist', index: i, label: 'Evacuate passenger ' + (i + 1) };
        }
        for (let i = 0; i < 2; i++) {
          if (this.progress.heist === 1 && !(this.progress.cargo & (1 << i)) && close(0.75, OFFSETS[i]!, 2.0)) return { kind: 'cargo', index: i, label: 'Collect ' + (i === 0 ? 'silver' : 'gold') + ' shipment' };
        }
      }
      for (const seat of this.trainSeats) {
        if (k === 0 && this.passengerHome.some((h) => Math.abs(h.x - seat.x) < 0.1 && Math.abs(h.z - seat.z) < 0.1)) continue;
        if (k === 0 && this.riders.some((r) => (r.state === 'riding' || r.state === 'alighting') && Math.abs(r.seat.x - seat.x) < 0.1 && Math.abs(r.seat.y - seat.z) < 0.1)) continue;
        if (close(seat.x, seat.z, 1.05)) return { kind: 'sit', label: 'Sit in seat', seat: { position: this.toWorld(k, seat.x, seat.z), yaw: train.group.rotation.y } };
      }
      if (train.stopped && [-6, 6].some((z) => close(1.25, z, 1.45))) return { kind: 'leave', label: 'Leave train' };
      return undefined;
    }
    for (let k = 0; k < this.trains.length; k++) if (this.trains[k]!.stopped) for (const z of [-6, 6]) {
      const w = this.toWorld(k, 2.7, z);
      if (near(w.x, w.y, w.z, 1.8)) return { kind: 'board', index: k, z, label: 'Board train' };
    }
    for (const seat of [...this.seats, ...townSeats]) {
      if (near(seat.position.x, seat.position.y, seat.position.z, 1.1)) return { kind: 'sit', label: 'Sit down', seat };
    }
    for (let i = 0; i < STOPS.length; i++) {
      const stop = STOPS[i]!, floor = this.platformY(stop.z);
      if (near(TRACK_X + 10.4, floor, stop.z + 13.5, 1.8)) return {
        kind: 'heist', label: this.progress.heist === 0 ? 'Accept freight heist' : this.progress.heist === 1 && this.progress.cargo === 3 ? 'Deliver stolen shipment' : this.progress.heist === 2 ? 'Freight job complete' : 'Review freight job',
      };
      if (near(TRACK_X + 10.4, floor, stop.z + 20.5, 1.8)) return {
        kind: 'rescue', label: this.progress.rescue === 0 ? 'Accept passenger rescue' : this.progress.rescue === 1 && this.progress.assisted === 7 ? 'Report passenger rescue' : this.progress.rescue === 2 ? 'Rescue complete' : 'Review rescue assignment',
      };
      const staff = this.staff[i]?.root.position;
      if (staff && near(staff.x, staff.y, staff.z, 2.1)) return { kind: 'staff', label: 'Talk to station agent' };
    }
    return undefined;
  }

  perform(action: RailAction, player: Actor): { message: string; cash?: number; honor?: number; wanted?: number } {
    const p = player.root.position;
    switch (action.kind) {
      case 'board':
        this.aboard = true; this.active = action.index!;
        p.copy(this.toWorld(this.active, 0.85, action.z!));
        return { message: 'Aboard the public train. Use E to sit or leave at a station.' };
      case 'leave':
        this.aboard = false;
        p.copy(this.toWorld(this.active, 2.8, this.toLocal(this.active, p.x, p.z).z));
        p.y = this.platformY(p.z);
        return { message: 'Back on the platform.' };
      case 'sit': {
        const seat = action.seat!;
        this.standPosition.copy(p);
        this.seatedOnTrain = this.aboard;
        if (this.aboard) this.seatLocal = this.toLocal(this.active, seat.position.x, seat.position.z);
        p.copy(seat.position); p.y -= 0.3;
        player.root.rotation.y = seat.yaw;
        this.seated = true; setSeatedPose(player, true);
        return { message: 'Seated. Press E again to stand.' };
      }
      case 'stand':
        this.seated = false; setSeatedPose(player, false);
        if (this.seatedOnTrain) {
          p.copy(this.toWorld(this.active, 0, this.seatLocal.z));
        } else p.copy(this.standPosition);
        return { message: 'Standing.' };
      case 'heist':
        if (this.progress.heist === 0) { this.progress.heist = 1; return { message: 'Freight heist accepted. Collect gold and silver from the two rear cars.' }; }
        if (this.progress.heist === 1 && this.progress.cargo === 3) { this.progress.heist = 2; return { message: 'Shipment delivered. Freight heist complete.', cash: 90, wanted: 1 }; }
        return { message: this.progress.heist === 2 ? 'This freight job is complete.' : 'Collect both precious metal shipments aboard the train.' };
      case 'cargo':
        this.progress.cargo |= 1 << action.index!; this.updateCargo();
        return { message: 'Shipment collected. Return to a station freight desk.' };
      case 'rescue':
        if (this.progress.rescue === 0) { this.progress.rescue = 1; return { message: 'Three passengers need help stepping down. Escort them to the platform at Cinderwash Junction.' }; }
        if (this.progress.rescue === 1 && this.progress.assisted === 7) { this.progress.rescue = 2; return { message: 'All passengers accounted for. Rescue complete.', cash: 55, honor: 15 }; }
        return { message: this.progress.rescue === 2 ? 'The rescue is complete.' : 'Help all three passengers aboard the train.' };
      case 'assist':
        if (this.progress.rescue !== 1) return { message: 'Visit a station passenger aid desk to register for the rescue.' };
        this.progress.assisted |= 1 << action.index!;
        this.evacuation[action.index!] = 0.001;
        setSeatedPose(this.passengers[action.index!]!, false);
        return { message: 'Passenger escorted to the platform. Check the remaining seats.' };
      case 'staff':
        return { message: 'Station agent: Tickets are public. Freight jobs and passenger aid are handled at the office desks.' };
    }
  }

  tick(delta: number, player?: Actor): void {
    if (!this.mapEnabled || delta <= 0) return;
    this.time += delta;
    this.animateLocomotiveSmoke();
    const ride = this.aboard && player ? this.toLocal(this.active, player.root.position.x, player.root.position.z) : undefined;
    let lift = 0, yaw = 0;
    if (ride && player) { lift = player.root.position.y - this.trainFloor(ride.z, this.active); yaw = loopPose(this.trains[this.active]!.s + ride.z).yaw; }
    this.trains.forEach((t) => this.placeTrain(t));
    if (ride && player) {
      player.root.position.copy(this.toWorld(this.active, ride.x, ride.z));
      player.root.position.y += lift;
      player.root.rotation.y += loopPose(this.trains[this.active]!.s + ride.z).yaw - yaw;
    }
    const train = this.trains[0]!, heading = train.group.rotation.y;
    this.passengers.forEach((actor, i) => {
      const home = this.passengerHome[i]!, helped = Boolean(this.progress.assisted & (1 << i));
      if (!helped) {
        actor.root.position.copy(this.toWorld(0, home.x, home.z)); actor.root.position.y -= 0.3;
        actor.root.rotation.y = heading;
        setSeatedPose(actor, true);
        return;
      }
      const elapsed = this.evacuation[i]! > 0 ? Math.min(5, this.evacuation[i]! + delta) : 5;
      this.evacuation[i] = elapsed;
      const stop = STOPS[2]!, floor = this.platformY(stop.z);
      const door = home.z < 0 ? -6 : 6;
      const point = actor.root.position;
      const lerp = THREE.MathUtils.lerp;
      if (elapsed < 1.5) point.set(TRACK_X + lerp(home.x, 0, elapsed / 1.5), floor, stop.z + lerp(home.z, door, elapsed / 1.5));
      else if (elapsed < 3.5) point.set(TRACK_X + lerp(0, 3.8, (elapsed - 1.5) / 2), floor, stop.z + door);
      else point.set(TRACK_X + 4.3, floor, stop.z + door + (i - 1) * 2);
      actor.root.rotation.y = Math.PI / 2;
      if (elapsed < 5) advanceActor(actor, delta, elapsed < 3.5, false);
    });
    this.riders.forEach((rider) => {
      const stop = STOPS[rider.stop]!, floor = this.platformY(stop.z);
      const atStop = train.stopped && train.stop === rider.stop && train.s < LINE;
      const seat = rider.seat, mix = THREE.MathUtils.lerp;
      const go = (x: number, z: number): THREE.Vector3 => rider.actor.root.position.copy(this.toWorld(0, x, z));
      if (rider.state === 'waiting' && atStop && train.phase > 4 && train.phase < 14) {
        const t = THREE.MathUtils.clamp((train.phase - 4) / 8, 0, 1);
        if (t < 0.4) rider.actor.root.position.set(TRACK_X + mix(4.9, 0, t / 0.4), floor, stop.z + mix(4, 6, t / 0.4));
        else if (t < 0.8) go(0, mix(6, seat.y, (t - 0.4) / 0.4));
        else go(mix(0, seat.x, (t - 0.8) / 0.2), seat.y);
        rider.actor.root.rotation.y = t < 0.4 ? -Math.PI / 2 : heading;
        advanceActor(rider.actor, delta, true, false);
        if (t >= 1) { rider.state = 'riding'; rider.timer = train.stop; rider.actor.root.position.y -= 0.3; setSeatedPose(rider.actor, true); }
      } else if (rider.state === 'riding') {
        go(seat.x, seat.y).y -= 0.3;
        rider.actor.root.rotation.y = heading;
        setSeatedPose(rider.actor, true);
        if (train.stopped && train.stop !== rider.timer) {
          rider.state = 'alighting'; rider.timer = 0;
          setSeatedPose(rider.actor, false);
        }
      } else if (rider.state === 'alighting') {
        rider.timer += delta;
        const t = Math.min(1, rider.timer / 4);
        if (t < 0.45) go(mix(seat.x, 0, t / 0.45), mix(seat.y, 6, t / 0.45));
        else go(mix(0, 4.9, (t - 0.45) / 0.55), 6);
        rider.actor.root.rotation.y = heading + Math.PI / 2;
        advanceActor(rider.actor, delta, true, false);
        if (t >= 1) { rider.state = 'spent'; rider.timer = 0; }
      } else if (rider.state === 'spent') {
        rider.timer += delta;
        if (rider.timer > 50) {
          rider.state = 'waiting'; rider.timer = 0;
          rider.actor.root.position.set(TRACK_X + 4.9, floor, stop.z + 4);
        }
      }
    });
  }
}
