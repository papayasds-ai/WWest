import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { REGIONS } from './landscape';

type PlacedAsset = {
  url: string;
  name: string;
  height: number;
  position: THREE.Vector2;
  heading: number;
  axisYaw?: number;
  /** Authored walkable street elevation before normalization. */
  groundLevel?: number;
  /** Hide broad imported ground covers; the game terrain provides this surface. */
  hideMaterials?: string[];
  /** Remove source parts by exact mesh name prefix before measuring the asset. */
  removeMeshPrefixes?: string[];
  /** Drop source triangles below the authored street plane before measuring. */
  trimBelowGround?: number;
  /** Named model groups that are separate, enterable buildings in a town scene. */
  buildingGroups?: string[];
  /** Remove oversized source ground planes while keeping building floors. */
  removeGroundPlanes?: Array<{ material: string; elevation: number; minArea: number }>;
  building?: boolean;
};

const sourceCache = new Map<string, Promise<THREE.Group>>();
const loader = new GLTFLoader();
function importedSource(url: string): Promise<THREE.Group> {
  let source = sourceCache.get(url);
  if (!source) {
    source = loader.loadAsync(url).then((gltf) => gltf.scene);
    sourceCache.set(url, source);
  }
  return source;
}
const requestedRegions = new Set<string>();
const requestedStations = new Set<string>();

// Put the scanned people around the actual Cinderwash landmarks. These are
// deliberately separate from the animated story cast: the supplied scans do
// not contain character rigs, but make convincing static town residents.
const cinderwashAssets: PlacedAsset[] = [
  // The old street scene carried an extra floating sheet and a static riverside
  // person. Use the uploaded town model, but strip its diorama disks: two are
  // the river surface and the rest are the display island/base.
  { url: '/models/new-things/wild_west_old_town_scene.glb', name: 'Cinderwash · Old West Town', height: 15,
    removeMeshPrefixes: ['pDisc'],
    buildingGroups: ['log74', 'pCube1000', 'stonewallquarter140', 'RoofBeam162', 'RoofBeam182'],
    position: new THREE.Vector2(0, 0), heading: 0, building: true },
  { url: '/models/imported/pinecreek-ranch-house.glb', name: 'Willowwater · Imported Lodge', height: 6.2, position: new THREE.Vector2(-132, -74), heading: 0, building: true },
  { url: '/models/imported/dusty-cowboy.glb', name: 'Saloon Traveller', height: 1.82, position: new THREE.Vector2(-8, 1), heading: 0.15 },
  { url: '/models/imported/trail-cowboy.glb', name: 'Coach Driver', height: 1.82, position: new THREE.Vector2(11, 1), heading: -0.12 },
  { url: '/models/imported/rugged-cowboy.glb', name: 'Saloon Regular', height: 1.82, position: new THREE.Vector2(13, -19), heading: -0.5 },
];

// This compact second settlement uses the supplied miners row and ranch house.
const pineCreekAssets: PlacedAsset[] = [
  { url: '/models/imported/pinecreek-miners-row.glb', name: 'Pine Creek · Miners’ Row', height: 6.6,
    position: new THREE.Vector2(120, -150), heading: Math.PI / 2, trimBelowGround: 0,
    removeMeshPrefixes: ['CHS_water', 'CHS_WATER', 'CHS_floor_WATER'], groundLevel: 0, building: true },
  { url: '/models/imported/pinecreek-ranch-house.glb', name: 'Pine Creek · Ranch House', height: 6.2, position: new THREE.Vector2(77, -150), heading: 0, building: true },
];

const regionalAssets: Record<string, PlacedAsset[]> = {};

const railStationAssets: PlacedAsset[] = [];

const normalizeAsset = (root: THREE.Group, height: number, axisYaw = 0, groundLevel?: number, hideMaterials: string[] = []): void => {
  root.position.set(0, 0, 0);
  root.scale.setScalar(1);
  // `root` is an outer placement group. Keep the source GLTF scene's own
  // orientation; SketchUp exports rely on its root axis-conversion rotation.
  root.rotation.set(0, axisYaw, 0);
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const size = bounds.getSize(new THREE.Vector3());
  const scale = height / Math.max(0.01, size.y);
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  const scaledBounds = new THREE.Box3().setFromObject(root);
  const center = scaledBounds.getCenter(new THREE.Vector3());
  // Imported Sketchfab scenes can contain roof plates and decorative decks.
  // Align from the lowest actual vertex so those surfaces cannot float the
  // whole building above the terrain.
  // Composite town GLBs may contain loose vertices well below the street.
  // Ground the authored street when provided, rather than letting those
  // outliers lift the entire town into the player's space.
  root.position.set(-center.x, groundLevel === undefined ? -scaledBounds.min.y : -groundLevel * scale, -center.z);
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (materials.some((material) => hideMaterials.includes(material.name))) object.visible = false;
    // These high polygon scans are static. Keeping them out of the shadow map
    // avoids a large per-frame cost on the town and carriage scenes.
    object.castShadow = false;
    object.receiveShadow = false;
  });
};

function removeImportedGroundPlanes(root: THREE.Group, planes: NonNullable<PlacedAsset['removeGroundPlanes']>): void {
  if (!planes.length) return;
  root.updateMatrixWorld(true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !object.geometry.index) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const rules = planes.filter((plane) => materials.some((material) => material.name === plane.material));
    if (!rules.length) return;
    const geometry = object.geometry;
    const positions = geometry.getAttribute('position');
    const indices = geometry.index;
    const kept: number[] = [];
    for (let i = 0; i + 2 < indices.count; i += 3) {
      const ia = indices.getX(i), ib = indices.getX(i + 1), ic = indices.getX(i + 2);
      a.fromBufferAttribute(positions, ia); b.fromBufferAttribute(positions, ib); c.fromBufferAttribute(positions, ic);
      object.localToWorld(a); object.localToWorld(b); object.localToWorld(c);
      const minY = Math.min(a.y, b.y, c.y), maxY = Math.max(a.y, b.y, c.y);
      const area = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) * 0.5;
      const isGroundSheet = rules.some((plane) => maxY - minY < 0.025
        && Math.abs((a.y + b.y + c.y) / 3 - plane.elevation) < 0.05
        && area >= plane.minArea);
      if (!isGroundSheet) kept.push(ia, ib, ic);
    }
    if (kept.length !== indices.count) {
      geometry.setIndex(kept);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    }
  });
}

function removeImportedMeshPrefixes(root: THREE.Group, prefixes: string[]): void {
  if (!prefixes.length) return;
  const remove: THREE.Object3D[] = [];
  root.traverse((object) => {
    if (object instanceof THREE.Mesh && prefixes.some((prefix) => object.name.startsWith(prefix))) remove.push(object);
  });
  remove.forEach((object) => object.removeFromParent());
}

/** Remove underground source geometry that makes the authored street float. */
function trimImportedBelowGround(root: THREE.Group, groundLevel: number): void {
  root.updateMatrixWorld(true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const original = object.geometry;
    const geometry = original.clone();
    const positions = geometry.getAttribute('position');
    if (!positions) return;
    const sourceIndex = geometry.index;
    const indexCount = sourceIndex?.count ?? positions.count;
    const getIndex = (i: number) => sourceIndex ? sourceIndex.getX(i) : i;
    const sourceGroups: Array<{ start: number; count: number; materialIndex: number }> = geometry.groups.length
      ? geometry.groups.map((group: { start: number; count: number; materialIndex: number }) => ({ start: group.start, count: group.count, materialIndex: group.materialIndex }))
      : [{ start: 0, count: indexCount, materialIndex: 0 }];
    const kept: number[] = [];
    const keptGroups: Array<{ start: number; count: number; materialIndex: number }> = [];
    for (const group of sourceGroups) {
      const start = kept.length;
      const end = Math.min(indexCount, group.start + group.count);
      for (let i = group.start; i + 2 < end; i += 3) {
        const ia = getIndex(i), ib = getIndex(i + 1), ic = getIndex(i + 2);
        a.fromBufferAttribute(positions, ia); b.fromBufferAttribute(positions, ib); c.fromBufferAttribute(positions, ic);
        object.localToWorld(a); object.localToWorld(b); object.localToWorld(c);
        if (Math.min(a.y, b.y, c.y) >= groundLevel - 1e-4) kept.push(ia, ib, ic);
      }
      const count = kept.length - start;
      if (count > 0) keptGroups.push({ start, count, materialIndex: group.materialIndex });
    }
    if (kept.length === indexCount) {
      geometry.dispose();
      return;
    }
    geometry.setIndex(kept);
    geometry.clearGroups();
    keptGroups.forEach((group) => geometry.addGroup(group.start, group.count, group.materialIndex));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    object.geometry = geometry;
  });
}

/** Move the object's transformed lowest point onto the real terrain at its center. */
function groundImportedObject(root: THREE.Object3D, terrainHeight: (x: number, z: number) => number): void {
  root.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(root);
  const center = bounds.getCenter(new THREE.Vector3());
  const targetOrigin = root.getWorldPosition(new THREE.Vector3());
  targetOrigin.y += terrainHeight(center.x, center.z) - bounds.min.y + 0.015;
  if (root.parent) root.parent.worldToLocal(targetOrigin);
  root.position.copy(targetOrigin);
  root.updateWorldMatrix(true, true);
}

/** Load user-supplied Western characters, horses, and Pine Creek buildings. */
export interface ImportedBuildingPlacement {
  name: string;
  root: THREE.Object3D;
  placementRoot: THREE.Group;
  heading: number;
}

async function placeAssets(
  world: THREE.Scene,
  terrainHeight: (x: number, z: number) => number,
  assets: PlacedAsset[],
): Promise<Array<{ asset: PlacedAsset; root: THREE.Group; buildingRoots: THREE.Object3D[] }>> {
  const placedAssets: Array<{ asset: PlacedAsset; root: THREE.Group; buildingRoots: THREE.Object3D[] }> = [];
  const place = async (asset: PlacedAsset): Promise<void> => {
    try {
      // All these are static props, so sharing model geometry keeps the second
      // horse instance inexpensive while each placed root remains independent.
      const source = await importedSource(asset.url);
      const model = new THREE.Group();
      model.add(source.clone(true));
      removeImportedMeshPrefixes(model, asset.removeMeshPrefixes ?? []);
      if (asset.trimBelowGround !== undefined) trimImportedBelowGround(model, asset.trimBelowGround);
      removeImportedGroundPlanes(model, asset.removeGroundPlanes ?? []);
      normalizeAsset(model, asset.height, asset.axisYaw, asset.groundLevel, asset.hideMaterials);
      const placed = new THREE.Group();
      placed.name = asset.name;
      placed.position.set(asset.position.x, 0, asset.position.y);
      placed.rotation.y = asset.heading;
      placed.add(model);
      world.add(placed);
      groundImportedObject(placed, terrainHeight);
      const buildingRoots: THREE.Object3D[] = [];
      if (asset.building) {
        if (asset.buildingGroups?.length) {
          for (const name of asset.buildingGroups) {
            const group = model.getObjectByName(name);
            if (group) buildingRoots.push(group);
            else console.warn(`Building group ${name} was not found in ${asset.url}.`);
          }
        } else buildingRoots.push(placed);
      }
      // Composite town groups can have different authored base heights. Snap
      // each actual building group independently instead of letting the lowest
      // loose mesh lift every other building above the street.
      if (asset.buildingGroups?.length) buildingRoots.forEach((buildingRoot) => groundImportedObject(buildingRoot, terrainHeight));
      placedAssets.push({ asset, root: placed, buildingRoots });
    } catch (error) {
      console.warn(`Imported frontier model ${asset.url} could not be loaded.`, error);
    }
  };

  await Promise.all(assets.map(place));
  return placedAssets;
}

/** Create distinct, male story cast from the supplied scans, grounded to the
 * live terrain whenever each actor is shown by the story system. */
export async function createImportedStoryCharacters(): Promise<THREE.Group[]> {
  const urls = [
    '/models/imported/dusty-cowboy.glb',
    '/models/imported/trail-cowboy.glb',
    '/models/imported/rugged-cowboy.glb',
  ];
  const fallbackSource = await importedSource('/models/crowd/man_rigged.glb').catch(() => undefined);
  return Promise.all(urls.map(async (url, index) => {
    const model = new THREE.Group();
    let source: THREE.Group | undefined;
    try {
      source = await importedSource(url);
    } catch (error) {
      console.warn(`Optional story character ${url} is unavailable; using the bundled cowboy.`, error);
      source = fallbackSource;
    }
    if (source) model.add(source.clone(true));
    normalizeAsset(model, 1.74);
    model.name = `Story character ${index + 1}`;
    const root = new THREE.Group();
    root.add(model);
    root.visible = false;
    return root;
  }));
}

/** Add the nearby Cinderwash people, stagecoach, and stable stallion. */
export async function addImportedFrontierAssets(
  world: THREE.Scene,
  terrainHeight: (x: number, z: number) => number,
): Promise<ImportedBuildingPlacement[]> {
  const placed = await placeAssets(world, terrainHeight, cinderwashAssets);
  return placed.flatMap(({ asset, root, buildingRoots }) => buildingRoots.map((buildingRoot, index) => ({
    name: buildingRoots.length > 1 ? `${asset.name} · ${index + 1}` : asset.name,
    root: buildingRoot,
    placementRoot: root,
    heading: asset.heading,
  })));
}

/** Stream the supplied streets and houses in when Pine Creek is approached. */
export async function addImportedPineCreekAssets(
  world: THREE.Scene,
  terrainHeight: (x: number, z: number) => number,
): Promise<ImportedBuildingPlacement[]> {
  const placed = await placeAssets(world, terrainHeight, pineCreekAssets);
  return placed.flatMap(({ asset, root, buildingRoots }) => buildingRoots.map((buildingRoot, index) => ({
    name: buildingRoots.length > 1 ? `${asset.name} · ${index + 1}` : asset.name,
    root: buildingRoot,
    placementRoot: root,
    heading: asset.heading,
  })));
}

/** Stream each user-supplied town scene when its region is entered. */
export function streamImportedRegionalAssets(
  world: THREE.Scene,
  terrainHeight: (x: number, z: number) => number,
  position: THREE.Vector3,
): void {
  for (const region of REGIONS) {
    const assets = regionalAssets[region.id];
    if (!assets || requestedRegions.has(region.id) || Math.hypot(position.x - region.x, position.z - region.z) > 430) continue;
    requestedRegions.add(region.id);
    void placeAssets(world, terrainHeight, assets);
  }
  for (const station of railStationAssets) {
    if (requestedStations.has(station.name) || Math.hypot(position.x - station.position.x, position.z - station.position.y) > 180) continue;
    requestedStations.add(station.name);
    void placeAssets(world, terrainHeight, [station]);
  }
}
