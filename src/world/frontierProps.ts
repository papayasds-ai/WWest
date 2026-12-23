import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadStaticHorseVisual } from '../entities/horse';
import { CINDERWASH_STABLES } from './landscape';

const mat = (color: string, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: metal ? 0.55 : 0.95, metalness: metal });
const wood = mat('#6b472b'), dark = mat('#3f2a1a'), iron = mat('#38332e', 0.7), canvas = mat('#cbbd9b'), straw = mat('#b59a52');
canvas.side = THREE.DoubleSide;

function add(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

export interface WagonHorse {
  scene: THREE.Scene;
  cart: THREE.Group;
  homePosition: THREE.Vector3;
  homeHeading: number;
  wheels: Array<{ root: THREE.Group; radius: number }>;
  model: THREE.Group | undefined;
  worldPosition: () => THREE.Vector3;
  heading: () => number;
}

function wheel(g: THREE.Group, x: number, z: number, r: number): THREE.Group {
  const assembly = new THREE.Group(); assembly.position.set(x, r, z); g.add(assembly);
  add(assembly, new THREE.TorusGeometry(r, 0.055, 6, 28), iron, 0, 0, 0).rotation.y = Math.PI / 2;
  add(assembly, new THREE.TorusGeometry(r - 0.08, 0.05, 6, 28), wood, 0, 0, 0).rotation.y = Math.PI / 2;
  add(assembly, new THREE.CylinderGeometry(0.11, 0.11, 0.24, 10), dark, 0, 0, 0).rotation.z = Math.PI / 2;
  for (let i = 0; i < 6; i++) add(assembly, box(0.05, r * 1.85, 0.06), wood, 0, 0, 0).rotation.x = i * Math.PI / 6;
  return assembly;
}

function wagon(covered: boolean): { root: THREE.Group; wheels: Array<{ root: THREE.Group; radius: number }> } {
  const g = new THREE.Group();
  const wheels: Array<{ root: THREE.Group; radius: number }> = [];
  for (const side of [-1, 1]) {
    wheels.push({ root: wheel(g, side * 0.92, -1, 0.72), radius: 0.72 });
    wheels.push({ root: wheel(g, side * 0.92, 1, 0.56), radius: 0.56 });
    for (let i = 0; i < 3; i++) add(g, box(0.07, 0.15, 2.8), i % 2 ? dark : wood, side * 0.72, 0.95 + i * 0.17, 0);
    add(g, box(0.08, 0.08, 2.4), dark, side * 0.45, 0.75, 2.5);
  }
  for (let i = 0; i < 7; i++) add(g, box(0.2, 0.08, 2.8), i % 2 ? wood : dark, -0.63 + i * 0.21, 0.86, 0);
  for (const z of [-1.4, 1.4]) add(g, box(1.45, 0.45, 0.07), wood, 0, 1.1, z);
  add(g, box(1.4, 0.1, 0.4), dark, 0, 1.45, 1.15);
  if (covered) {
    add(g, new THREE.CylinderGeometry(0.8, 0.8, 2.3, 18, 1, true, Math.PI / 2, Math.PI), canvas, 0, 1.4, -0.2).rotation.x = Math.PI / 2;
  } else for (let i = 0; i < 3; i++) add(g, box(1.1, 0.4, 0.6), straw, 0, 1.15, -0.9 + i * 0.7);
  return { root: g, wheels };
}

function barrel(): THREE.Group {
  const g = new THREE.Group();
  const profile = [[0, 0], [0.3, 0], [0.38, 0.25], [0.4, 0.5], [0.38, 0.75], [0.3, 1], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y));
  add(g, new THREE.LatheGeometry(profile, 18), wood, 0, 0, 0);
  for (const y of [0.14, 0.36, 0.64, 0.86]) add(g, new THREE.TorusGeometry(y > 0.2 && y < 0.8 ? 0.395 : 0.355, 0.018, 4, 24), iron, 0, y, 0).rotation.x = Math.PI / 2;
  return g;
}

function trough(): THREE.Group {
  const g = new THREE.Group();
  add(g, box(1.8, 0.1, 0.6), dark, 0, 0.3, 0);
  for (const z of [-0.3, 0.3]) add(g, box(1.8, 0.35, 0.07), wood, 0, 0.5, z);
  for (const x of [-0.9, 0.9]) add(g, box(0.09, 0.7, 0.66), dark, x, 0.35, 0);
  add(g, box(1.7, 0.02, 0.52), mat('#3b5a63', 0.4), 0, 0.57, 0);
  return g;
}

export function addFrontierProps(scene: THREE.Scene, height: (x: number, z: number) => number): WagonHorse[] {
  const wagonHorses: WagonHorse[] = [];
  const place = (object: THREE.Group, x: number, z: number, yaw = 0): void => {
    object.position.set(x, height(x, z), z); object.rotation.y = yaw; scene.add(object);
  };
  for (const [x, z, yaw, covered] of [[10, 4, 1.57, true], [-12, -9, 1.2, false]] as const) {
    const wagonBuild = wagon(covered), cart = wagonBuild.root; place(cart, x, z, yaw);
    const horseRef: WagonHorse = {
      scene,
      cart,
      homePosition: cart.position.clone(),
      homeHeading: yaw,
      wheels: wagonBuild.wheels,
      model: undefined,
      worldPosition: () => cart.localToWorld(new THREE.Vector3(0, 0, 3)),
      heading: () => cart.rotation.y,
    };
    wagonHorses.push(horseRef);
    loadStaticHorseVisual().then((horse) => {
      if (horse.userData.frontierHorse !== true) {
        const size = new THREE.Box3().setFromObject(horse).getSize(new THREE.Vector3());
        horse.scale.multiplyScalar(2.1 / Math.max(0.01, size.y));
      }
      horse.scale.x *= 0.9; horse.scale.y *= 0.96; horse.scale.z *= 0.9;
      const bounds = new THREE.Box3().setFromObject(horse);
      horse.position.set(0, -bounds.min.y, 3);
      horse.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const warmChestnut = (source: THREE.Material): THREE.Material => {
          const material = source.clone();
          if (material instanceof THREE.MeshStandardMaterial) {
            material.color.multiply(new THREE.Color('#b97850'));
            material.roughness = 0.88;
            material.metalness = 0;
          }
          return material;
        };
        o.material = Array.isArray(o.material) ? o.material.map(warmChestnut) : warmChestnut(o.material);
        o.castShadow = o.receiveShadow = true;
      });
      cart.add(horse);
      horseRef.model = horse;
    }).catch((error) => console.warn('Cart horse failed to load', error));
  }
  for (const [x, z] of [[5.5, -2.8], [6.3, -2.5], [-15, -17], [-28, -41], [34, 16]] as const) place(barrel(), x, z);
  place(trough(), -2.5, -0.5); place(trough(), CINDERWASH_STABLES.x + 7.5, CINDERWASH_STABLES.z + 8, 0.3);
  return wagonHorses;
}

/** Load the supplied Sketchfab stagecoach as a real, boardable carriage. */
export async function addImportedStagecoach(
  scene: THREE.Scene,
  terrainHeight: (x: number, z: number) => number,
): Promise<WagonHorse> {
  const gltf = await new GLTFLoader().loadAsync('/models/imported/stagecoach.glb');
  const cart = new THREE.Group();
  cart.name = 'Boardable Sketchfab stagecoach';
  cart.position.set(50, terrainHeight(50, -92), -92);
  const model = gltf.scene.clone(true);
  model.rotation.y = Math.PI / 2;
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const scale = 2.55 / Math.max(0.01, size.y);
  model.scale.setScalar(scale);
  model.updateMatrixWorld(true);
  const normalized = new THREE.Box3().setFromObject(model);
  const center = normalized.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -normalized.min.y, -center.z);
  model.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = false;
      object.receiveShadow = false;
    }
  });
  cart.add(model);
  scene.add(cart);

  const horse = await loadStaticHorseVisual();
  if (horse.userData.frontierHorse !== true) {
    const horseBounds = new THREE.Box3().setFromObject(horse);
    horse.scale.multiplyScalar(2.0 / Math.max(0.01, horseBounds.getSize(new THREE.Vector3()).y));
  }
  horse.scale.x *= 0.9; horse.scale.y *= 0.96; horse.scale.z *= 0.9;
  const horseBounds = new THREE.Box3().setFromObject(horse);
  horse.position.set(0, -horseBounds.min.y, 3.25);
  horse.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = false;
    object.receiveShadow = false;
  });
  cart.add(horse);
  const heading = 0;
  return {
    scene,
    cart,
    homePosition: cart.position.clone(),
    homeHeading: heading,
    wheels: [],
    model: horse,
    worldPosition: () => cart.localToWorld(new THREE.Vector3(0, 0, 3.25)),
    heading: () => cart.rotation.y,
  };
}

export function rollWagonCart(wagonHorse: WagonHorse, distanceAlongTrack: number): void {
  for (const wheel of wagonHorse.wheels) wheel.root.rotation.x += distanceAlongTrack / wheel.radius;
}
