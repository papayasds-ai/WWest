import * as THREE from 'three';
import { FARM } from './landscape';
import { heightAt } from './terrain';

export const crops = ['corn', 'pumpkin', 'wheat'] as const;
export type Crop = typeof crops[number];
export const gardenItems = ['cornSeed','pumpkinSeed','wheatSeed','corn','pumpkin','wheat','fiber','wood'] as const;
export type GardenItem = typeof gardenItems[number];
export const itemNames: Record<GardenItem, string> = {
  cornSeed: 'Corn seeds', pumpkinSeed: 'Pumpkin seeds', wheatSeed: 'Wheat seeds',
  corn: 'Corn', pumpkin: 'Pumpkin', wheat: 'Wheat', fiber: 'Plant fiber', wood: 'Wood',
};
export const seedFor: Record<Crop, GardenItem> = { corn: 'cornSeed', pumpkin: 'pumpkinSeed', wheat: 'wheatSeed' };
type Plot = { crop: Crop | null; growth: number; water: number };
export type GardenSave = { plots: Plot[]; items: Record<GardenItem, number> };
export type GardenInteraction = { kind: 'plot'; index: number } | { kind: 'bench' };
export const recipes: Array<{ name: string; costs: Partial<Record<GardenItem, number>>; output?: Partial<Record<GardenItem, number>>; supply?: 'provisions' | 'tonics' }> = [
  ...crops.map(crop => ({ name: crop[0]!.toUpperCase() + crop.slice(1) + ' seeds', costs: { [crop]: 1 }, output: { [seedFor[crop]]: 2 } })),
  { name: 'Trail provisions', costs: { corn: 2, pumpkin: 1 }, supply: 'provisions' },
  { name: 'Stamina tonic', costs: { wheat: 2, fiber: 1 }, supply: 'tonics' },
];
const plotPosition = (i: number): { x: number; z: number } => i < 9
  ? { x: FARM.x - 5 + (i % 3 - 1) * 5, z: FARM.z + (Math.floor(i / 3) - 1) * 6 }
  : { x: FARM.x + 6, z: FARM.z + (i - 10) * 6 };
const bench = { x: FARM.x + 13, z: FARM.z };
const growthTime = 90;

/** Curved leaves, stems and produce share a single colored mesh per crop. */
function cropGeometry(crop: Crop): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [];
  const green = new THREE.Color('#637c35'), tip = new THREE.Color('#9aab50'), stem = new THREE.Color('#839044');
  const gold = new THREE.Color('#c4a348'), orange = new THREE.Color('#c47426');
  const vertex = (x: number, y: number, z: number, c: THREE.Color): void => { positions.push(x,y,z); colors.push(c.r,c.g,c.b); };
  const blob = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: THREE.Color, grooves = false): void => {
    const g = new THREE.SphereGeometry(1, 9, 6).toNonIndexed(), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
      const r = grooves ? 1 + .10 * Math.cos(Math.atan2(pz,px) * 8) : 1;
      vertex(x + px * sx * r, y + py * sy, z + pz * sz * r, c);
    }
    g.dispose();
  };
  const leaf = (x: number, y: number, z: number, angle: number, length: number, rise: number, width: number): void => {
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const point = (t: number, side: number): [number,number,number] => {
      const w = Math.sin(Math.PI * t) * width * side;
      return [x + dx * length * t - dz * w, y + rise * Math.sin(t * Math.PI * .72), z + dz * length * t + dx * w];
    };
    for (let i = 0; i < 4; i++) {
      const a = i / 4, b = (i + 1) / 4;
      for (const side of [-1, 1]) for (const [t,s] of [[a,0],[a,side],[b,side],[a,0],[b,side],[b,0]]) {
        const [px,py,pz] = point(t!,s!); vertex(px,py,pz, t! > .7 ? tip : green);
      }
    }
  };
  if (crop === 'corn') {
    blob(0,.57,0,.035,.59,.035,stem);
    for (let i = 0; i < 6; i++) leaf(0,.19+i*.13,0,i*2.4,.40,.22,.065);
    blob(.09,.75,0,.065,.18,.065,gold); blob(0,1.18,0,.07,.13,.07,gold);
  } else if (crop === 'pumpkin') {
    for (let i = 0; i < 6; i++) leaf(0,.06,0,i*2.4,.37,.24,.15);
    blob(.12,.18,.10,.20,.16,.20,orange,true); blob(.12,.34,.10,.035,.065,.035,stem);
  } else {
    for (let i = 0; i < 5; i++) {
      const x = Math.cos(i*2.4)*.12, z = Math.sin(i*2.4)*.12, h = .56 + (i%3)*.09;
      blob(x,h/2,z,.014,h/2,.014,stem); blob(x,h+.04,z,.047,.13,.047,gold);
      leaf(x,h*.3,z,i*2.4,.14,.12,.025);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals(); return geometry;
}

export class Garden {
  readonly progress: GardenSave;
  private readonly soil: THREE.Mesh[] = [];
  private readonly plants = new Map<Crop, THREE.InstancedMesh>();
  private readonly dummy = new THREE.Object3D();
  private elapsed = 0;
  private dirty = true;
  constructor(scene: THREE.Scene, saved?: Partial<GardenSave>) {
    const plots: Plot[] = Array.from({ length: 12 }, (_, i) => {
      const p = saved?.plots?.[i];
      if (!p && i >= 9) return { crop: crops[i-9]!, growth: growthTime, water: 0 };
      return { crop: p?.crop && crops.includes(p.crop) ? p.crop : null,
        growth: Math.max(0, Math.min(growthTime, Number(p?.growth) || 0)),
        water: Math.max(0, Math.min(180, Number(p?.water) || 0)) };
    });
    const items: GardenSave['items'] = { cornSeed: 3, pumpkinSeed: 3, wheatSeed: 3, corn: 0, pumpkin: 0, wheat: 0, fiber: 4, wood: 3 };
    for (const key of gardenItems) if (Number.isFinite(saved?.items?.[key])) items[key] = Math.max(0,Math.min(99,Math.floor(saved!.items![key])));
    this.progress = { plots, items };
    const wood = new THREE.MeshStandardMaterial({ color: '#745136', roughness: .95 });
    const earth = new THREE.MeshStandardMaterial({ color: '#60452e', roughness: 1 });
    const group = new THREE.Group(); group.name = FARM.name; scene.add(group);
    const box = (x: number,y: number,z: number,w: number,h: number,d: number,mat: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat); mesh.position.set(x,y,z);
      mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return mesh;
    };
    for (let i = 0; i < plots.length; i++) {
      const {x,z} = plotPosition(i), y = heightAt(x,z);
      this.soil.push(box(x,y+.08,z,3.25,.16,4.6,earth.clone()));
      for (const side of [-1,1]) {
        box(x+side*1.68,y+.16,z,.13,.32,4.85,wood);
        box(x,y+.16,z+side*2.37,3.45,.32,.13,wood);
      }
    }
    // Fence the garden, leaving the east side open by the workbench.
    for (const z of [FARM.z-10,FARM.z+10]) {
      for (let x = FARM.x-10; x <= FARM.x+3; x+=2.5) box(x,heightAt(x,z)+.58,z,.17,1.16,.17,wood);
      for (const h of [.4,.88]) box(FARM.x-3.75,heightAt(FARM.x-3.75,z)+h,z,12.8,.13,.13,wood);
    }
    for (let z = FARM.z-10; z <= FARM.z+10; z+=2.5) box(FARM.x-10,heightAt(FARM.x-10,z)+.58,z,.17,1.16,.17,wood);
    for (const h of [.4,.88]) box(FARM.x-10,heightAt(FARM.x-10,FARM.z)+h,FARM.z,.13,.13,20,wood);
    const by = heightAt(bench.x,bench.z);
    box(bench.x,by+.94,bench.z,2.6,.19,1.25,wood);
    for (const dx of [-1,1]) for (const dz of [-.44,.44]) box(bench.x+dx,by+.45,bench.z+dz,.15,.9,.15,wood);
    box(bench.x,by+.31,bench.z,2.2,.12,1,wood);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.5,.65,.13),wood);
    sign.position.set(bench.x,by+1.65,bench.z); group.add(sign);
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 128;
    const ctx = canvas.getContext('2d')!; ctx.fillStyle='#563a27'; ctx.fillRect(0,0,512,128);
    ctx.strokeStyle='#c4a471'; ctx.lineWidth=5; ctx.strokeRect(5,5,502,118);
    ctx.fillStyle='#f1ddb2'; ctx.font='bold 38px Georgia'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText('GARDEN WORKBENCH',256,64);
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.46,.61),new THREE.MeshBasicMaterial({map}));
    face.position.set(bench.x,by+1.65,bench.z+.071); group.add(face);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .93 });
    for (const crop of crops) {
      const mesh = new THREE.InstancedMesh(cropGeometry(crop),material,144);
      mesh.count = 0; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      group.add(mesh); this.plants.set(crop,mesh);
    }
    this.refresh();
  }
  nearby(p: THREE.Vector3): GardenInteraction | undefined {
    if (Math.hypot(p.x-bench.x,p.z-bench.z) < 2.8 && Math.abs(p.y-heightAt(bench.x,bench.z)) < 2.5) return { kind: 'bench' };
    let index = -1, best = Infinity;
    for (let i = 0; i < this.progress.plots.length; i++) {
      const {x,z} = plotPosition(i), d = Math.hypot(p.x-x,p.z-z);
      if (d < 3.7 && d < best && Math.abs(p.y-heightAt(x,z)) < 2.5) { best=d; index=i; }
    }
    return index < 0 ? undefined : { kind: 'plot', index };
  }
  plot(i: number): Plot { return this.progress.plots[i]!; }
  plant(i: number, crop: Crop): string {
    const p = this.plot(i), seed = seedFor[crop];
    if (p.crop || this.progress.items[seed] < 1) return 'You need an empty bed and seeds.';
    this.progress.items[seed]--; p.crop=crop; p.growth=0; p.water=0; this.dirty=true;
    return 'Seeds planted. Water the bed to begin growth.';
  }
  water(i: number): string {
    const p=this.plot(i); if (!p.crop) return 'Plant this bed first.';
    p.water=180; this.dirty=true; return 'The bed is watered.';
  }
  harvest(i: number): string {
    const p=this.plot(i); if (!p.crop || p.growth < growthTime) return 'This crop is still growing.';
    const crop=p.crop; this.progress.items[crop]=Math.min(99,this.progress.items[crop]+3);
    if (crop === 'wheat') this.progress.items.fiber=Math.min(99,this.progress.items.fiber+2);
    p.crop=null; p.growth=0; p.water=0; this.dirty=true; return 'Harvested ' + crop + '.';
  }
  canCraft(index: number): boolean {
    const r=recipes[index]; return !!r && gardenItems.every(k => this.progress.items[k] >= (r.costs[k] ?? 0));
  }
  craft(index: number): boolean {
    const r=recipes[index]; if (!r || !this.canCraft(index)) return false;
    for (const k of gardenItems) this.progress.items[k]=Math.min(99,this.progress.items[k]-(r.costs[k] ?? 0)+(r.output?.[k] ?? 0));
    return true;
  }
  tick(dt: number): void {
    this.elapsed += dt;
    if (this.elapsed >= 1) {
      const step=this.elapsed; this.elapsed=0;
      for (const p of this.progress.plots) if (p.crop && p.water > 0 && p.growth < growthTime) {
        p.growth=Math.min(growthTime,p.growth+Math.min(step,p.water)); p.water=Math.max(0,p.water-step); this.dirty=true;
      }
    }
    if (this.dirty) this.refresh();
  }
  private refresh(): void {
    for (const mesh of this.plants.values()) mesh.count=0;
    for (let i=0;i<this.progress.plots.length;i++) {
      const p=this.plot(i), soil=this.soil[i]!.material as THREE.MeshStandardMaterial;
      soil.color.set(p.water > 0 ? '#493725' : '#60452e');
      if (!p.crop) continue;
      const mesh=this.plants.get(p.crop)!, {x,z}=plotPosition(i), y=heightAt(x,z)+.16;
      const size=.15+.85*Math.min(1,p.growth/growthTime);
      for (let row=0;row<4;row++) for (let col=0;col<3;col++) {
        this.dummy.position.set(x+(col-1)*.91,y,z+(row-1.5)*1.05);
        this.dummy.rotation.y=(row*3+col)*2.4; this.dummy.scale.setScalar(size); this.dummy.updateMatrix();
        mesh.setMatrixAt(mesh.count++,this.dummy.matrix);
      }
    }
    for (const mesh of this.plants.values()) mesh.instanceMatrix.needsUpdate=true;
    this.dirty=false;
  }
}
