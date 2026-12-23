import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

type UploadedAssetSpec = {
  url: string;
  name: string;
  x: number;
  z: number;
  height: number;
  radius: number;
  yaw?: number;
  includeMeshPrefixes?: string[];
  removeMeshPrefixes?: string[];
  animation?: 'all' | string;
};

const uploadedAssets: UploadedAssetSpec[] = [
  { url: '/models/new-things/old-tower.glb', name: 'Pine Creek lookout tower', x: 120, z: -145, height: 6.4, radius: 100 },
  { url: '/models/new-things/desert_western_village_town_modular_wall_pieces.glb', name: 'Desert windmill and well', x: 283, z: 140, height: 6.2, radius: 115,
    includeMeshPrefixes: ['Windmill', 'Well'] },
  { url: '/models/new-things/animated_camels.glb', name: 'Desert camel pair', x: 294, z: 172, height: 1.65, radius: 165, animation: 'all' },
  { url: '/models/new-things/fennec_fox_-_97-bone_rig_fur_teeth__anims.glb', name: 'Fennec fox', x: 329, z: 210, height: 0.48, radius: 105, animation: '01_Idle' },
  { url: '/models/new-things/low_poly_mountain_lion_puma_concolor.glb', name: 'Pine Creek mountain lion', x: 142, z: -100, height: 1.25, radius: 95, animation: 'Idle_Standing' },
  { url: '/models/new-things/snake_attack_animations_multiple.glb', name: 'Canyon rattlesnake', x: 158, z: 38, height: 0.34, radius: 75, animation: 'Animation' },
  { url: '/models/new-things/black_widow_animated_downloadable.glb', name: 'Canyon black widow', x: 203, z: -72, height: 0.7, radius: 55, animation: 'Play' },
  { url: '/models/new-things/steam_train.glb', name: 'Pine Creek steam locomotive', x: -168, z: 128, height: 3.25, radius: 95 },
  { url: '/models/new-things/central_pacific_combine_car.glb', name: 'Pine Creek passenger car', x: -168, z: 154, height: 3.25, radius: 95 },
];

/** Loads the uploaded wildlife and rail props only when their part of the map is approached. */
export class UploadedFrontierAssets {
  private readonly loader = new GLTFLoader();
  private readonly requested = new Set<string>();
  private readonly mixers: Array<{ mixer: THREE.AnimationMixer; radius: number; root: THREE.Group }> = [];
  private readonly railSidings = new Set<string>();

  constructor(private readonly scene: THREE.Scene, private readonly ground: (x: number, z: number) => number) {}

  update(position: THREE.Vector3, delta: number): void {
    for (const asset of uploadedAssets) {
      const distance = Math.hypot(position.x - asset.x, position.z - asset.z);
      if (distance <= asset.radius && !this.requested.has(asset.url)) {
        this.requested.add(asset.url);
        void this.load(asset).catch((error: unknown) => {
          console.warn(`Uploaded frontier asset ${asset.name} could not be loaded.`, error);
        });
      }
    }
    for (const entry of this.mixers) {
      entry.mixer.update(delta * THREE.MathUtils.clamp(1.25 - position.distanceTo(entry.root.position) / (entry.radius + 35), 0, 1));
    }
  }

  private async load(asset: UploadedAssetSpec): Promise<void> {
    const gltf = await this.loader.loadAsync(asset.url);
    const model = gltf.scene;
    this.filterMeshes(model, asset.includeMeshPrefixes, asset.removeMeshPrefixes);
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    if (!Number.isFinite(size.y) || size.y < 0.001) throw new Error('Model has no usable vertical extent.');
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = asset.height / size.y;
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = false;
      object.receiveShadow = false;
      object.frustumCulled = true;
    });
    const root = new THREE.Group();
    root.name = asset.name;
    root.position.set(asset.x, 0, asset.z);
    root.rotation.y = asset.yaw ?? 0;
    root.add(model);
    this.scene.add(root);
    this.scene.updateMatrixWorld(true);
    const groundedBounds = new THREE.Box3().setFromObject(root);
    root.position.y += this.ground(asset.x, asset.z) - groundedBounds.min.y + 0.015;
    root.updateMatrixWorld(true);

    if (asset.name.includes('locomotive')) this.addRailSiding(asset.x, asset.z + 14, 32);
    if (gltf.animations.length && asset.animation) {
      const mixer = new THREE.AnimationMixer(model);
      const selected = asset.animation === 'all'
        ? gltf.animations
        : gltf.animations.filter((clip) => clip.name.includes(asset.animation!)).slice(0, 1);
      for (const clip of selected) mixer.clipAction(clip).play();
      if (selected.length) this.mixers.push({ mixer, radius: asset.radius, root });
    }
  }

  private filterMeshes(root: THREE.Object3D, include?: string[], remove?: string[]): void {
    const discard: THREE.Object3D[] = [];
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (remove?.some((prefix) => object.name.startsWith(prefix))) discard.push(object);
      else if (include && !include.some((prefix) => object.name.startsWith(prefix))) discard.push(object);
    });
    discard.forEach((object) => object.removeFromParent());
  }

  private addRailSiding(x: number, z: number, halfLength: number): void {
    const id = `${Math.round(x)}:pine-creek-yard`;
    if (this.railSidings.has(id)) return;
    this.railSidings.add(id);
    const group = new THREE.Group();
    group.name = 'Grounded timber rail siding';
    const timber = new THREE.MeshStandardMaterial({ color: '#4d3a29', roughness: 0.92 });
    const iron = new THREE.MeshStandardMaterial({ color: '#343737', metalness: 0.56, roughness: 0.72 });
    const sleeperGeometry = new THREE.BoxGeometry(3.1, 0.16, 0.24);
    const railGeometry = new THREE.BoxGeometry(0.15, 0.18, halfLength * 2 + 1.5);
    const sleeperCount = Math.ceil((halfLength * 2 + 1.5) / 1.45);
    for (let i = 0; i < sleeperCount; i++) {
      const pz = z - halfLength + i * 1.45;
      const sleeper = new THREE.Mesh(sleeperGeometry, timber);
      sleeper.position.set(x, this.ground(x, pz) + 0.06, pz);
      group.add(sleeper);
    }
    for (const dx of [-0.92, 0.92]) {
      const rail = new THREE.Mesh(railGeometry, iron);
      rail.position.set(x + dx, this.ground(x + dx, z) + 0.19, z);
      group.add(rail);
    }
    this.scene.add(group);
  }
}
