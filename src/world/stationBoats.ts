import * as THREE from 'three';
import type { WorldRefs } from '../types';
import { setSeatedPose } from '../entities/seating';
import type { Actor } from '../entities/characters';
import { stationCreekX, STATION_CREEK } from './landscape';

type BoatCraft = { root: THREE.Group; oars: THREE.Group[]; speed: number; heading: number; dockZ: number };
export type BoatPrompt = { kind: 'boat' | 'boat-dismount'; label: string; distance: number; id?: number };

const wood = new THREE.MeshStandardMaterial({ color: '#68462c', roughness: .78, metalness: .04 });
const darkWood = new THREE.MeshStandardMaterial({ color: '#3b2a20', roughness: .82 });
const brass = new THREE.MeshStandardMaterial({ color: '#a88952', metalness: .58, roughness: .39 });
const box = new THREE.BoxGeometry(1, 1, 1);
const unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 10);

function beam(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, width: number, material: THREE.Material): THREE.Mesh {
  const direction = b.clone().sub(a);
  const mesh = new THREE.Mesh(box, material);
  mesh.position.copy(a).add(b).multiplyScalar(.5);
  mesh.scale.set(width, direction.length(), width);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}

function buildRowboat(): { root: THREE.Group; oars: THREE.Group[] } {
  const root = new THREE.Group();
  root.name = 'Hand-built cedar river rowboat';
  const sections = [
    [-2.45, .06], [-1.85, .45], [-1.15, .68], [0, .73], [1.15, .68], [1.85, .45], [2.45, .06],
  ];
  const positions: number[] = [], indices: number[] = [];
  for (const [z, width] of sections) positions.push(-width!, .16, z!, 0, -.26, z!, width!, .16, z!);
  for (let i = 0; i < sections.length - 1; i++) {
    const a = i * 3;
    indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4);
  }
  const hullGeometry = new THREE.BufferGeometry();
  hullGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  hullGeometry.setIndex(indices); hullGeometry.computeVertexNormals();
  const hull = new THREE.Mesh(hullGeometry, wood); hull.material.side = THREE.DoubleSide;
  hull.castShadow = true; hull.receiveShadow = true; root.add(hull);
  for (const side of [-1, 1]) {
    for (let i = 0; i < sections.length - 1; i++) {
      const [z0, w0] = sections[i]!, [z1, w1] = sections[i + 1]!;
      beam(root, new THREE.Vector3(side * w0!, .18, z0!), new THREE.Vector3(side * w1!, .18, z1!), .075, darkWood);
    }
  }
  for (const z of [-1.15, 0.95]) {
    const bench = new THREE.Mesh(box, darkWood); bench.position.set(0, .19, z); bench.scale.set(1.14, .11, .18); bench.castShadow = true; root.add(bench);
    for (const x of [-.45, .45]) {
      const rib = new THREE.Mesh(box, brass); rib.position.set(x, -.005, z); rib.scale.set(.04, .28, .07); root.add(rib);
    }
  }
  const oars: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(side * .58, .24, .12); root.add(pivot);
    const shaft = new THREE.Mesh(unitCylinder, wood); shaft.position.set(side * .64, -.015, .18); shaft.rotation.z = Math.PI / 2; shaft.scale.set(.045, 1.45, .045); shaft.castShadow = true; pivot.add(shaft);
    const blade = new THREE.Mesh(box, wood); blade.position.set(side * 1.32, -.02, .18); blade.scale.set(.24, .075, .48); blade.castShadow = true; pivot.add(blade);
    oars.push(pivot);
  }
  return { root, oars };
}

export class StationBoats {
  private readonly crafts: BoatCraft[] = [];
  private activeId: number | null = null;
  private time = 0;

  constructor(private readonly scene: THREE.Scene, private readonly world: WorldRefs, enabled = false) {
    if (!enabled) return;
    // Two small, hand-rowed skiffs share the creek beside the station approach.
    for (const dockZ of [31, 86]) {
      const dock = this.buildDock(dockZ); this.scene.add(dock);
      const craft = buildRowboat();
      craft.root.userData.staticBatchable = false;
      craft.root.position.set(stationCreekX(dockZ) - 4.6, STATION_CREEK.level + .01, dockZ);
      craft.root.rotation.y = 0;
      this.scene.add(craft.root);
      this.crafts.push({ ...craft, speed: 0, heading: 0, dockZ });
    }
  }

  get active(): boolean { return this.activeId !== null; }

  private buildDock(z: number): THREE.Group {
    const group = new THREE.Group();
    group.name = 'Creekside cedar boat landing';
    const x = stationCreekX(z) - 7.6;
    const top = STATION_CREEK.level + .14;
    const deck = new THREE.Mesh(box, wood); deck.position.set(x, top - .12, z); deck.scale.set(8.6, .24, 4.4); deck.castShadow = true; deck.receiveShadow = true; group.add(deck);
    for (let i = 0; i < 9; i++) {
      const plank = new THREE.Mesh(box, i % 2 ? darkWood : wood);
      plank.position.set(x - 3.8 + i * .95, top + .012, z); plank.scale.set(.88, .035, 4.25); group.add(plank);
    }
    for (const dx of [-3.6, 0, 3.6]) for (const dz of [-1.7, 1.7]) {
      const post = new THREE.Mesh(box, darkWood); post.position.set(x + dx, top - .68, z + dz); post.scale.set(.16, 1.25, .16); post.castShadow = true; group.add(post);
      const cap = new THREE.Mesh(unitCylinder, brass); cap.position.set(x + dx, top + .15, z + dz); cap.scale.set(.13, .08, .13); group.add(cap);
    }
    for (const side of [-1, 1]) {
      const cleat = new THREE.Mesh(box, brass); cleat.position.set(x + side * 3.5, top + .08, z); cleat.scale.set(.32, .12, .15); group.add(cleat);
    }
    return group;
  }

  floorAt(x: number, z: number, y: number): number | undefined {
    for (const craft of this.crafts) {
      const dockX = stationCreekX(craft.dockZ) - 7.6;
      if (Math.abs(x - dockX) > 4.35 || Math.abs(z - craft.dockZ) > 2.25) continue;
      const top = STATION_CREEK.level + .14;
      if (y <= top + 1.1 && y >= top - 1.5) return top;
    }
    return undefined;
  }

  nearby(position: THREE.Vector3): BoatPrompt | undefined {
    if (this.activeId !== null) return { kind: 'boat-dismount', label: 'Step ashore · E', distance: 0 };
    let best: BoatPrompt | undefined;
    this.crafts.forEach((craft, id) => {
      const distance = Math.hypot(position.x - craft.root.position.x, position.z - craft.root.position.z);
      if (distance <= 4.2 && Math.abs(position.y - STATION_CREEK.level) < 2.2 && (!best || distance < best.distance)) {
        best = { kind: 'boat', label: 'Board rowboat · W/S row · A/D steer', distance, id };
      }
    });
    return best;
  }

  interact(kind: 'boat' | 'boat-dismount', id: number | undefined, player: Actor): boolean {
    if (kind === 'boat-dismount') {
      if (this.activeId === null) return false;
      const craft = this.crafts[this.activeId]!;
      const creekX = stationCreekX(craft.root.position.z);
      const shoreX = creekX - STATION_CREEK.width - 5.8;
      player.root.position.set(shoreX, this.world.terrainHeight(shoreX, craft.root.position.z) + .03, craft.root.position.z);
      player.root.rotation.set(0, craft.heading, 0);
      setSeatedPose(player, false);
      this.activeId = null;
      craft.speed = 0;
      return true;
    }
    if (this.activeId !== null || id === undefined || !this.crafts[id]) return false;
    const craft = this.crafts[id]!;
    this.activeId = id;
    craft.speed = 0;
    player.root.position.set(craft.root.position.x, STATION_CREEK.level + .02, craft.root.position.z);
    player.root.rotation.set(0, craft.heading, 0);
    setSeatedPose(player, true);
    return true;
  }

  tick(delta: number, player: Actor, keys: Set<string>, cameraYaw: { value: number }): void {
    if (this.activeId === null) return;
    const dt = Math.min(delta, .05), craft = this.crafts[this.activeId]!;
    const steer = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
    const forward = Number(keys.has('w') || keys.has('arrowup')) - Number(keys.has('s') || keys.has('arrowdown'));
    craft.heading += steer * dt * (.48 + craft.speed * .11);
    craft.speed = forward
      ? THREE.MathUtils.clamp(craft.speed + forward * dt * 3.2, -2.4, 4.5)
      : Math.sign(craft.speed) * Math.max(0, Math.abs(craft.speed) - dt * 1.15);
    const currentZ = craft.root.position.z;
    let nextZ = currentZ + Math.cos(craft.heading) * craft.speed * dt;
    nextZ = THREE.MathUtils.clamp(nextZ, STATION_CREEK.startZ + 3, STATION_CREEK.endZ - 3);
    let nextX = craft.root.position.x + Math.sin(craft.heading) * craft.speed * dt;
    const center = stationCreekX(nextZ);
    nextX = center + THREE.MathUtils.clamp(nextX - center, -4.1, 4.1);
    craft.root.position.set(nextX, STATION_CREEK.level + .01 + Math.sin(this.time * 2.8) * .025, nextZ);
    craft.root.rotation.y = craft.heading;
    this.time += dt;
    craft.oars.forEach((oar, index) => { oar.rotation.z = Math.sin(this.time * 5.5 + index * Math.PI) * Math.min(.5, .12 + Math.abs(craft.speed) * .06); });
    player.root.position.set(nextX, STATION_CREEK.level + .02 + Math.sin(this.time * 2.8) * .025, nextZ);
    player.root.rotation.set(0, craft.heading, 0);
    cameraYaw.value = craft.heading - Math.PI;
  }
}
