import * as THREE from 'three';
import { createWoodMaps } from './materials';

const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const roundGeometry = new THREE.CylinderGeometry(1, 1, 1, 16);
const ballGeometry = new THREE.SphereGeometry(1, 12, 8);
const maps = createWoodMaps(128);
const material = (color: string, metalness = 0, roughness = 0.85): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });
const M = {
  walnut: new THREE.MeshStandardMaterial({ color: '#755137', map: maps.map, normalMap: maps.normalMap, normalScale: new THREE.Vector2(0.3, 0.3), roughness: 0.85 }),
  oak: new THREE.MeshStandardMaterial({ color: '#bc8d59', map: maps.map, normalMap: maps.normalMap, normalScale: new THREE.Vector2(0.3, 0.3), roughness: 0.85 }),
  dark: material('#483429'), stone: material('#a3967e'), brass: material('#b48c4f', 0.65, 0.38),
  iron: material('#454b48', 0.65, 0.42), cream: material('#d9c9a7'), linen: material('#bcb39b'),
  red: material('#79483b'), green: material('#46695b'), blue: material('#54717b'), paper: material('#d6c39b'),
  glass: material('#71948c', 0.25, 0.24), hay: material('#aa8a46'), copper: material('#ad6843', 0.65, 0.4),
  glow: new THREE.MeshStandardMaterial({ color: '#ffe4aa', emissive: '#ffb95f', emissiveIntensity: 2.3 }),
};
type Batch = { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[] };
type Lamp = { position: THREE.Vector3; power: number };

export class InteriorDesign {
  private readonly batches = new Map<string, Batch>();
  private readonly lamps: Lamp[] = [];
  private readonly lights: THREE.PointLight[] = [];
  private readonly lastLightPosition = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  private readonly dummy = new THREE.Object3D();
  constructor(private readonly scene: THREE.Scene) {}

  private shape(kind: 'box' | 'round' | 'ball', mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0): void {
    const key = kind + mat.uuid;
    let batch = this.batches.get(key);
    if (!batch) {
      batch = { geometry: kind === 'box' ? boxGeometry : kind === 'round' ? roundGeometry : ballGeometry, material: mat, matrices: [] };
      this.batches.set(key, batch);
    }
    this.dummy.position.set(x, y, z); this.dummy.rotation.set(0, yaw, 0); this.dummy.scale.set(w, h, d);
    this.dummy.updateMatrix(); batch.matrices.push(this.dummy.matrix.clone());
  }
  private box(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0): void {
    this.shape('box', mat, x, y, z, w, h, d, yaw);
  }
  private round(mat: THREE.Material, x: number, y: number, z: number, r: number, h: number): void {
    this.shape('round', mat, x, y, z, r, h, r);
  }

  lamp(x: number, ceiling: number, z: number, drop = 0.48, power = 42): void {
    this.round(M.brass, x, ceiling - 0.025, z, 0.14, 0.05);
    this.round(M.iron, x, ceiling - drop / 2, z, 0.027, drop);
    const y = ceiling - drop;
    this.round(M.brass, x, y + 0.06, z, 0.22, 0.09);
    this.shape('ball', M.glow, x, y - 0.06, z, 0.15, 0.18, 0.15);
    this.round(M.brass, x, y - 0.22, z, 0.12, 0.045);
    this.lamps.push({ position: new THREE.Vector3(x, y - 0.28, z), power });
  }
  private frame(x: number, y: number, z: number, w: number, h: number, fill: THREE.Material): void {
    this.box(M.dark, x, y, z, w + 0.13, h + 0.13, 0.09);
    this.box(M.brass, x, y, z + 0.052, w + 0.035, h + 0.035, 0.025);
    this.box(fill, x, y, z + 0.072, w - 0.04, h - 0.04, 0.025);
  }
  private cup(x: number, y: number, z: number): void {
    this.round(M.cream, x, y + 0.015, z, 0.14, 0.03);
    this.round(M.cream, x, y + 0.10, z, 0.085, 0.15);
    this.round(M.dark, x, y + 0.179, z, 0.067, 0.008);
    this.box(M.cream, x + 0.09, y + 0.105, z, 0.075, 0.065, 0.045);
  }
  private cabinet(x: number, y: number, z: number, w: number): void {
    this.box(M.walnut, x, y + 0.65, z, w, 1.3, 0.48);
    this.box(M.oak, x, y + 1.32, z, w + 0.08, 0.1, 0.55);
    for (let i = 0; i < 3; i++) {
      this.box(M.oak, x, y + 0.26 + i * 0.38, z + 0.25, w - 0.1, 0.32, 0.055);
      this.shape('ball', M.brass, x, y + 0.26 + i * 0.38, z + 0.30, 0.055, 0.055, 0.04);
    }
  }

  private chair(x:number,y:number,z:number): void {
    this.box(M.oak,x,y+.48,z,.52,.09,.52);
    this.box(M.walnut,x,y+.82,z-.23,.52,.62,.08);
    for(const dx of [-.19,.19]) for(const dz of [-.19,.19]) this.box(M.walnut,x+dx,y+.23,z+dz,.07,.46,.07);
  }
  private shelf(x:number,y:number,z:number): void {
    for(const dx of [-.9,.9]) this.box(M.walnut,x+dx,y+1.05,z,.11,2.1,.48);
    for(let i=0;i<4;i++) this.box(M.oak,x,y+.15+i*.62,z,1.9,.09,.5);
  }

  station(x: number, floor: number, z: number): void {
    this.lamp(x, floor + 3.2, z, 0.4, 42);
    this.lamp(x - 6.9, floor + 3.25, z - 10, 0.4, 32);
    this.lamp(x - 6.9, floor + 3.25, z + 5, 0.4, 32);
    // Wall-mounted timetable, ticket shelves and a framed station clock.
    this.box(M.walnut, x + 4.65, floor + 1.65, z, 0.13, 2.2, 3.2);
    this.box(M.paper, x + 4.55, floor + 1.75, z, 0.045, 1.55, 2.85);
    for (let i = 0; i < 6; i++) this.box(M.dark, x + 4.51, floor + 1.15 + i * 0.23, z, 0.02, 0.035, 2.45);
    this.box(M.brass, x + 4.59, floor + 2.58, z + 4.3, 0.18, 0.75, 0.75);
    this.box(M.cream, x + 4.48, floor + 2.58, z + 4.3, 0.045, 0.59, 0.59);
    this.box(M.dark, x + 4.44, floor + 2.7, z + 4.3, 0.025, 0.23, 0.045);
    this.box(M.dark, x + 4.43, floor + 2.58, z + 4.41, 0.025, 0.04, 0.23);
    for (const dz of [-4.5, -2.5, 2.5]) {
      this.box(M.oak, x + 3.5, floor + 0.55, z + dz, 1.1, 0.12, 1.4);
      this.box(M.iron, x + 3.5, floor + 0.27, z + dz, 0.19, 0.54, 0.8);
    }
  }

  outpost(kind: 'lodge' | 'cable' | 'mine' | 'depot', x: number, floor: number, z: number): void {
    const ceiling = kind === 'cable' ? 5.15 : kind === 'mine' ? 4 : 3;
    this.lamp(x, floor + ceiling, z - 0.6, 0.4, 40);
    if (kind === 'lodge') {
      this.frame(x, floor + 2.0, z - 2.42, 1.05, 0.65, M.green);
      this.box(M.red, x, floor + 0.14, z + 0.7, 1.35, 0.025, 1.5);
      this.box(M.paper, x - 1.6, floor + 0.93, z - 1.6, 0.5, 0.04, 0.35);
    } else if (kind === 'cable') {
      this.box(M.iron, x + 2.6, floor + 1.15, z - 1.9, 0.72, 0.12, 0.9);
      for (const dz of [-0.25, 0.25]) this.round(M.brass, x + 2.6, floor + 1.27, z - 1.9 + dz, 0.11, 0.16);
    } else if (kind === 'mine') {
      this.lamp(x + 2.5, floor + 4, z - 8, 0.5, 45);
      this.lamp(x + 2.5, floor + 4, z - 17, 0.5, 45);
    } else {
      this.box(M.paper, x, floor + 1.26, z + 0.9, 0.42, 0.04, 0.32);
      this.box(M.oak, x - 1.6, floor + 0.55, z - 1.3, 1.05, 1.1, 0.9);
    }
  }

  decorate(title: string, x: number, z: number, w: number, d: number, h: number, floor: number): void {
    const front = z + d / 2, back = z - d / 2 + 0.6;
    const trim = title === 'BANK' || title === 'JAIL' ? M.stone : M.walnut;
    const ceiling = floor + Math.min(h - 0.25, 3.7);
    this.box(title === 'HOSPITAL' ? M.cream : M.oak, x, ceiling + 0.12, z, w - 0.9, 0.16, d - 0.9);
    if (title !== 'HOSPITAL') {
      for (let i = -2; i <= 2; i++) this.box(M.walnut, x + i * w * 0.17, ceiling + 0.015, z, 0.14, 0.14, d - 0.95);
    }
    // Layered eaves, pilasters and a cornice give each facade a finished edge.
    this.box(trim, x, floor + h - 0.18, front + 0.12, w + 0.42, 0.19, 0.34);
    this.box(trim, x, floor + h - 0.39, front + 0.09, w + 0.22, 0.12, 0.24);
    for (const side of [-1, 1]) {
      this.box(trim, x + side * (w / 2 - 0.3), floor + 1.56, front + 0.16, 0.3, 3.12, 0.3);
      this.box(trim, x + side * (w / 2 - 0.3), floor + 0.18, front + 0.18, 0.48, 0.36, 0.4);
      this.box(trim, x + side * (w / 2 - 0.3), floor + 3.0, front + 0.18, 0.48, 0.2, 0.4);
      const windowX = x + side * w * 0.29;
      this.box(trim, windowX, floor + 1.87, front + 0.2, 1.4, 0.13, 0.34);
      this.box(trim, windowX, floor + 3.46, front + 0.16, 1.42, 0.16, 0.28);
    }
    if (title === 'HOSPITAL') {
      this.box(M.cream, x, floor + h + 0.17, front, w * 0.7, 0.4, 0.42);
      this.box(M.red, x, floor + h + 0.45, front + 0.02, w * 0.7, 0.08, 0.44);
    }
    if (title === 'DRY GOODS' || title === 'TALLOW & TIN' || title === 'TELEGRAPH' || title === 'SHERIFF') {
      this.box(M.walnut, x, floor + h + 0.12, front, w * 0.8, 0.32, 0.38);
      this.box(M.oak, x, floor + h + 0.32, front, w * 0.84, 0.12, 0.46);
      for (let i = -2; i <= 2; i++) this.box(M.walnut, x + i * w * 0.17, floor + h - 0.55, front + 0.23, 0.15, 0.28, 0.28);
    }
    // Suspended lamps are visible from the doorway and illuminate the occupied floor.
    this.lamp(x, floor + Math.min(h - 0.25, 3.7), z + d * 0.18);
    for (const side of [-1, 1]) this.lamp(x + side * w * 0.28, floor + Math.min(h - 0.25, 3.7), z - d * 0.25, 0.38, 32);

    switch (title) {
      case 'RANCH HOUSE':
        this.box(M.red,x,floor+.045,z,2.4,.025,2.8);
        this.cabinet(x-w*.32,floor,back+.4,1.15);
        this.box(M.oak,x+w*.26,floor+.79,z-d*.12,1.4,.12,.85);
        for(const dx of [-.55,.55]) this.box(M.walnut,x+w*.26+dx,floor+.39,z-d*.12,.10,.78,.65);
        this.chair(x+w*.26,floor,z-d*.12+.82); this.chair(x+w*.26,floor,z-d*.12-.82);
        this.cup(x+w*.26,floor+.86,z-d*.12);
        this.frame(x,floor+2.3,back+.1,1.0,.68,M.green);
        break;
      case 'SCHOOLHOUSE':
        this.box(M.dark,x,floor+2.1,back+.08,w*.48,1.35,.12);
        for(const dx of [-.28,.28]) for(const dz of [-.14,.18]) {
          const xx=x+dx*w, zz=z+dz*d;
          this.box(M.oak,xx,floor+.78,zz,1.05,.10,.67);
          for(const sx of [-.4,.4]) this.box(M.walnut,xx+sx,floor+.38,zz,.09,.76,.52);
          this.box(M.paper,xx,floor+.85,zz,.34,.025,.24); this.chair(xx,floor,zz+.67);
        }
        this.shelf(x-w*.38,floor,back+.4);
        break;
      case 'CLOTHIER':
        for(const side of [-1,1]) {
          const xx=x+side*w*.29; this.shelf(xx,floor,back+.4);
          for(let row=0;row<3;row++) for(let col=0;col<3;col++)
            this.round([M.red,M.green,M.blue][(row+col)%3]!,xx+(col-1)*.48,floor+.32+row*.62,back+.4,.15,.36);
        }
        this.box(M.oak,x,floor+.93,z-d*.17,1.7,.13,.78);
        this.box(M.linen,x,floor+1.02,z-d*.17,.86,.045,.62);
        break;
      case 'BLACKSMITH':
        this.box(M.walnut,x-w*.28,floor+.83,back+.55,2.4,.18,.8);
        for(const dx of [-.95,.95]) this.box(M.dark,x-w*.28+dx,floor+.4,back+.55,.15,.8,.66);
        this.box(M.iron,x-w*.28,floor+1.02,back+.55,1.0,.23,.4);
        this.box(M.stone,x+w*.28,floor+.65,back+.68,1.7,1.3,1.2);
        this.box(M.dark,x+w*.28,floor+.75,back+1.3,1.0,.65,.12);
        this.round(M.copper,x+w*.28,floor+.39,back+1.4,.31,.09);
        break;
      case 'SALOON':
        this.box(M.walnut, x, floor + 1.0, z - d * 0.29, w * 0.75, 1.7, 0.72);
        this.box(M.oak, x, floor + 1.9, z - d * 0.29, w * 0.8, 0.14, 0.84);
        for (let i = -2; i <= 2; i++) {
          this.round(i % 2 ? M.glass : M.copper, x + i * 1.08, floor + 2.14, z - d * 0.29, 0.11, 0.42 + (i % 2 ? 0.1 : 0));
          this.box(M.brass, x + i * 1.08, floor + 2.0, z - d * 0.29, 0.14, 0.035, 0.14);
        }
        this.frame(x, floor + 2.62, z - d / 2 + 0.12, 1.65, 0.86, M.red);
        this.box(M.cream, x - w * 0.28, floor + 0.75, z + d * 0.12, 2.1, 0.1, 0.72);
        {
          const barZ = z - d * 0.29, wall = z - d / 2 + 0.34;
          // plank floor
          for (let i = 0, px = x - w / 2 + 0.6; px < x + w / 2 - 0.5; i++, px += 0.5) this.box(i % 3 ? M.oak : M.walnut, px, floor + 0.045, z, 0.485, 0.02, d - 1);
          // back bar: shelves of bottles under a long mirror frame
          for (const sy of [0.95, 1.45, 1.95]) {
            this.box(M.walnut, x, floor + sy, wall, w * 0.66, 0.07, 0.3);
            for (let px = -w * 0.31, i = 0; px <= w * 0.31; px += 0.23, i++) {
              const glass = [M.glass, M.copper, M.green, M.red][(i * 7 + Math.round(sy * 4)) % 4]!;
              this.round(glass, x + px, floor + sy + 0.17, wall, 0.065, 0.27);
              this.round(glass, x + px, floor + sy + 0.36, wall, 0.025, 0.12);
            }
          }
          // panelled bar front, brass foot rail and stools
          for (let px = -w * 0.35; px <= w * 0.35; px += 1.1) this.box(M.oak, x + px, floor + 1.0, barZ + 0.38, 0.86, 1.25, 0.05);
          this.box(M.brass, x, floor + 0.28, barZ + 0.62, w * 0.75, 0.06, 0.06);
          for (let px = -w * 0.32; px <= w * 0.32; px += 1.35) {
            this.round(M.iron, x + px, floor + 0.36, barZ + 0.95, 0.045, 0.72);
            this.round(M.red, x + px, floor + 0.75, barZ + 0.95, 0.22, 0.09);
            this.cup(x + px + 0.3, floor + 1.97, barZ + 0.2);
          }
          // upright piano and stool behind the keyboard
          const px = x - w * 0.28, pz = z + d * 0.12;
          this.box(M.walnut, px, floor + 0.75, pz - 0.5, 2.2, 1.5, 0.42);
          this.box(M.oak, px, floor + 1.53, pz - 0.5, 2.32, 0.09, 0.52);
          this.box(M.paper, px, floor + 1.18, pz - 0.27, 0.6, 0.38, 0.03);
          for (let i = 0; i < 18; i++) if (i % 7 !== 2 && i % 7 !== 6) this.box(M.dark, px - 0.96 + i * 0.11, floor + 0.81, pz - 0.08, 0.055, 0.035, 0.34);
          this.round(M.walnut, px, floor + 0.28, pz + 0.75, 0.05, 0.56);
          this.round(M.red, px, floor + 0.58, pz + 0.75, 0.25, 0.09);
          // card table with chairs, cards and chips
          const tx = x + w * 0.28, tz = z + d * 0.18;
          this.round(M.walnut, tx, floor + 0.4, tz, 0.09, 0.8);
          this.round(M.green, tx, floor + 0.82, tz, 0.75, 0.07);
          this.chair(tx, floor, tz - 1.0);
          for (let i = 0; i < 5; i++) this.box(M.paper, tx - 0.36 + i * 0.18, floor + 0.86, tz + 0.2, 0.12, 0.008, 0.18, i * 0.2 - 0.4);
          for (let i = 0; i < 4; i++) this.round(i % 2 ? M.red : M.cream, tx - 0.2 + i * 0.13, floor + 0.89, tz - 0.15, 0.045, 0.07);
          // whisky barrels and framed pictures
          for (const [bx, bz] of [[-0.43, -0.2], [-0.43, -0.09], [0.43, -0.2]] as const) {
            this.round(M.oak, x + w * bx, floor + 0.52, z + d * bz, 0.42, 1.04);
            for (const hy of [0.22, 0.82]) this.round(M.iron, x + w * bx, floor + hy, z + d * bz, 0.435, 0.06);
          }
          for (const sx of [-1, 1]) this.frame(x + sx * w * 0.36, floor + 2.55, z - d / 2 + 0.16, 1.1, 0.75, M.green);
          this.lamp(x - w * 0.22, ceiling, z + d * 0.12, 0.7, 36);
          this.lamp(x + w * 0.28, ceiling, z + d * 0.18, 0.7, 36);
        }
        break;
      case 'HOTEL': {
        const wall = z - d / 2 + 0.32;
        // key rack with pigeonholes, keys and letters behind reception
        this.box(M.walnut, x, floor + 1.75, wall, 2.3, 1.3, 0.12);
        for (let row = 0; row < 3; row++) for (let col = 0; col < 6; col++) {
          const px = x - 0.9 + col * 0.36, py = floor + 1.36 + row * 0.39;
          this.box(M.dark, px, py, wall + 0.07, 0.3, 0.3, 0.02);
          this.box((row + col) % 3 ? M.brass : M.paper, px, py - 0.04, wall + 0.09, 0.07, 0.14, 0.015);
        }
        // stacked luggage by the lobby
        for (const [dy, tw] of [[0.24, 0.95], [0.68, 0.75]] as const) {
          this.box(M.walnut, x - w * 0.14, floor + dy, z + d * 0.3, tw, 0.42, 0.55);
          for (const s of [-0.25, 0.25]) this.box(M.brass, x - w * 0.14 + s, floor + dy, z + d * 0.3, 0.06, 0.44, 0.57);
        }
        this.lamp(x, ceiling, z + d * 0.18, 0.65, 38);
      }
        this.box(M.red, x, floor + 0.061, z + d * 0.2, w * 0.29, 0.018, d * 0.38);
        this.box(M.brass, x, floor + 0.072, z + d * 0.36, w * 0.27, 0.012, 0.045);
        this.box(M.paper, x + 0.28, floor + 1.36, z - d * 0.26, 0.35, 0.055, 0.46);
        this.frame(x - w * 0.28, floor + 2.05, back + 0.09, 0.65, 0.46, M.green);
        this.frame(x + w * 0.28, floor + 2.05, back + 0.09, 0.65, 0.46, M.blue);
        for (const dx of [-w * 0.29, 0, w * 0.29]) {
          this.lamp(x + dx, floor + h + 2.9, z - d * 0.22, 0.45, 30);
          this.box(M.red, x + dx, floor + h + 0.29, z + d * 0.16, 1.0, 0.015, 1.2);
        }
        break;
      case 'BANK': {
        const wall = z - d / 2 + 0.34, counterZ = z - d * 0.1;
        // brass teller bars along the counter
        for (let px = -w * 0.3; px <= w * 0.3; px += 0.16) this.round(M.brass, x + px, floor + 2.16, counterZ, 0.016, 0.76);
        this.box(M.walnut, x, floor + 2.58, counterZ, w * 0.64, 0.09, 0.14);
        // safe deposit boxes
        for (let row = 0; row < 5; row++) for (let col = 0; col < 8; col++) {
          const px = x - w * 0.4 + col * 0.36, py = floor + 0.6 + row * 0.34;
          this.box(M.iron, px, py, wall, 0.33, 0.31, 0.2);
          this.shape('ball', M.brass, px, py, wall + 0.12, 0.035, 0.035, 0.03);
        }
        // coin stacks on the counter
        for (let i = 0; i < 5; i++) this.round(M.brass, x + w * 0.16 + i * 0.09, floor + 1.8 + (i % 3) * 0.015, counterZ + 0.17, 0.04, 0.04 + (i % 3) * 0.03);
        this.lamp(x, ceiling, z + d * 0.18, 0.65, 38);
      }
        for (const side of [-1, 1]) {
          const xx = x + side * 2.35;
          this.round(M.stone, xx, floor + 2.25, front + 0.35, 0.23, 3.9);
          this.box(M.stone, xx, floor + 0.34, front + 0.35, 0.6, 0.5, 0.6);
          this.box(M.stone, xx, floor + 4.22, front + 0.35, 0.65, 0.25, 0.6);
        }
        this.box(M.stone, x, floor + h + 0.12, front, w * 0.7, 0.28, 0.45);
        this.box(M.stone, x, floor + h + 0.36, front, w * 0.45, 0.22, 0.45);
        this.box(M.paper, x - w * 0.18, floor + 1.81, z - d * 0.1, 0.6, 0.045, 0.36);
        this.frame(x - w * 0.25, floor + 2.4, back + 0.1, 0.9, 0.65, M.paper);
        break;
      case 'CAFE':
      case 'RESTAURANT':
        for (const side of [-1, 1]) {
          const xx = x + side * w * 0.22, zz = z - d * 0.12;
          if (title === 'RESTAURANT') this.box(M.linen, xx, floor + 1.0, zz, 1.5, 0.035, 0.95);
          this.cup(xx - 0.35, floor + 1.03, zz);
          this.round(M.cream, xx + 0.35, floor + 1.04, zz, 0.2, 0.035);
          this.box(M.brass, xx + 0.59, floor + 1.05, zz, 0.035, 0.025, 0.28);
        }
        this.round(M.copper, x, floor + 1.77, z - d * 0.3, 0.28, 0.65);
        this.round(M.brass, x, floor + 2.11, z - d * 0.3, 0.31, 0.07);
        this.frame(x, floor + 2.6, back + 0.1, 1.3, 0.72, M.green);
        break;
      case 'HOSPITAL':
        for (const side of [-1, 1]) {
          const xx = x + side * 3.45;
          this.cabinet(xx + side * 0.9, floor, z - 0.9, 0.6);
          this.round(M.glass, xx + side * 0.9, floor + 1.53, z - 0.9, 0.075, 0.25);
          this.round(M.brass, xx + side * 0.9, floor + 1.67, z - 0.9, 0.06, 0.04);
          this.box(M.linen, xx + side * 0.75, floor + 1.45, z - 2, 0.05, 1.95, 1.5);
        }
        this.frame(x, floor + 2.6, back + 0.1, 0.8, 0.6, M.cream);
        break;
      case 'JAIL':
        for (const side of [-1, 1]) {
          this.round(M.iron, x + side * 2.55, floor + 0.47, z - d * 0.33, 0.23, 0.12);
          this.round(M.stone, x + side * 2.55, floor + 0.55, z - d * 0.33, 0.19, 0.06);
          this.frame(x + side * 2.55, floor + 2.2, back + 0.1, 0.46, 0.32, M.paper);
        }
        break;
      case 'SHERIFF': {
        const wall = z - d / 2 + 0.3;
        for (let px = x - w / 2 + 0.6; px < x + w / 2 - 0.5; px += 0.5) this.box(M.oak, px, floor + 0.045, z, 0.485, 0.02, d - 1);
        // rifle rack
        for (const sy of [1.05, 2.0]) this.box(M.walnut, x - w * 0.08, floor + sy, wall, 2.3, 0.14, 0.14);
        for (let i = 0; i < 6; i++) {
          const gx = x - w * 0.08 - 0.9 + i * 0.36;
          this.box(M.oak, gx, floor + 0.98, wall + 0.1, 0.11, 0.55, 0.08);
          this.box(M.iron, gx, floor + 1.72, wall + 0.1, 0.05, 0.95, 0.05);
        }
        // wanted posters
        for (let i = 0; i < 3; i++) { const px = x - w * 0.36 + i * 0.52; this.box(M.paper, px, floor + 2.3, wall - 0.08, 0.42, 0.58, 0.02); this.box(M.dark, px, floor + 2.36, wall - 0.06, 0.2, 0.22, 0.01); }
        this.chair(x + w * 0.1, floor, z - d * 0.21);
        // waiting bench and pot stove
        this.box(M.oak, x - w * 0.41, floor + 0.48, z + d * 0.18, 0.5, 0.09, 1.9);
        for (const dz of [-0.8, 0.8]) this.box(M.walnut, x - w * 0.41, floor + 0.23, z + d * 0.18 + dz, 0.42, 0.46, 0.09);
        this.round(M.iron, x + w * 0.37, floor + 0.55, z + d * 0.16, 0.34, 0.85);
        this.round(M.iron, x + w * 0.37, floor + 2.1, z + d * 0.16, 0.09, 2.3);
        this.lamp(x, ceiling, z + d * 0.14, 0.6, 34);
      }
        this.cabinet(x - w * 0.28, floor, z - d * 0.25, 1.0);
        this.box(M.paper, x + w * 0.13, floor + 1.8, z - d * 0.1, 0.5, 0.04, 0.35);
        this.frame(x + w * 0.25, floor + 2.3, back + 0.1, 1.1, 0.8, M.paper);
        break;
      case 'STABLES':
        for (const side of [-1, 1]) {
          const xx = x + side * w * 0.25;
          this.box(M.hay, xx - side, floor + 0.7, z - d * 0.42, 1.4, 0.45, 0.8);
          this.round(M.iron, xx, floor + 0.24, z + d * 0.02, 0.23, 0.46);
          this.round(M.blue, xx, floor + 0.48, z + d * 0.02, 0.19, 0.02);
        }
        break;
      case 'DRY GOODS':
        for (let px = x - w / 2 + 0.6; px < x + w / 2 - 0.5; px += 0.5) this.box(M.oak, px, floor + 0.045, z, 0.485, 0.02, d - 1);
        for (const side of [-1, 1]) for (let level = 0; level < 3; level++) for (let i = 0; i < 7; i++) {
          const gx = x + side * w * 0.3 - 0.63 + i * 0.21, gy = floor + 0.5 + level * 0.77, gz = z - d * 0.22;
          const tint = [M.copper, M.green, M.red, M.cream, M.glass][(i + level * 2 + side + 1) % 5]!;
          this.round(tint, gx, gy + 0.13, gz, 0.085, 0.26);
          this.round(level === 1 ? M.brass : M.walnut, gx, gy + 0.28, gz, 0.06, 0.05);
        }
        // cash register, scales, barrels and flour sacks
        this.box(M.brass, x - w * 0.16, floor + 1.77, z + d * 0.18, 0.46, 0.34, 0.36);
        this.box(M.dark, x - w * 0.16, floor + 1.98, z + d * 0.18, 0.34, 0.1, 0.2);
        this.round(M.brass, x + w * 0.15, floor + 1.66, z + d * 0.18, 0.2, 0.06);
        for (const side of [-1, 1]) {
          const bx = x + side * w * 0.4;
          this.round(M.oak, bx, floor + 0.45, z + d * 0.02, 0.36, 0.9);
          for (const hy of [0.2, 0.72]) this.round(M.iron, bx, floor + hy, z + d * 0.02, 0.375, 0.05);
          for (let i = 0; i < 3; i++) this.shape('ball', M.cream, bx, floor + 0.26 + (i === 2 ? 0.34 : 0), z + d * 0.2 + (i === 2 ? 0.25 : i * 0.5), 0.3, 0.26, 0.28);
        }
        this.lamp(x, ceiling, z + d * 0.06, 0.6, 36);
      case 'TALLOW & TIN':
        for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
          const xx = x + side * w * 0.3 + (i - 1.5) * 0.32;
          this.round(title === 'TALLOW & TIN' ? M.iron : M.glass, xx, floor + 1.42, z - d * 0.22 + 0.23, 0.1, 0.25);
          this.round(M.brass, xx, floor + 1.56, z - d * 0.22 + 0.23, 0.105, 0.035);
        }
        this.box(M.paper, x, floor + 1.64, z + d * 0.18, 0.47, 0.045, 0.32);
        break;
      case 'TELEGRAPH':
        this.box(M.paper, x + 0.95, floor + 0.99, z - d * 0.24, 0.5, 0.04, 0.4);
        for (const dx of [-0.19, 0.19]) this.round(M.copper, x + dx, floor + 1.63, z - d * 0.24, 0.09, 0.2);
        this.frame(x, floor + 2.4, back + 0.1, 1.2, 0.7, M.paper);
        break;
    }
  }

  build(): void {
    for (const batch of this.batches.values()) {
      const mesh = new THREE.InstancedMesh(batch.geometry, batch.material, batch.matrices.length);
      batch.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = true; mesh.receiveShadow = true; this.scene.add(mesh);
    }
    for (let i = 0; i < 6; i++) {
      const light = new THREE.PointLight('#ffd3a0', 0, 11, 2);
      this.scene.add(light); this.lights.push(light);
    }
  }
  tick(position?: THREE.Vector3): void {
    if (!position) return;
    if (this.lastLightPosition.distanceToSquared(position) < 1) return;
    this.lastLightPosition.copy(position);
    const nearest = this.lamps.map(l => ({ l, distance: l.position.distanceToSquared(position) }))
      .sort((a, b) => a.distance - b.distance);
    this.lights.forEach((light, i) => {
      const lamp = nearest[i];
      if (!lamp || lamp.distance > 32 * 32) { light.intensity = 0; return; }
      light.position.copy(lamp.l.position); light.intensity = lamp.l.power;
    });
  }
}
