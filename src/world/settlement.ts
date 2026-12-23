import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SeatSpot, WorldRefs } from '../types';
import { createPlasterMaps, createRockMaps, createRustMaps, createShingleMaps, createWoodMaps } from './materials';
import { heightAt } from './terrain';
import type { InteriorDesign } from './interiors';
import { WILLOW_CAMP_TENTS } from './landscape';

export interface GroundCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  /** Runtime toggle for doors and other articulated collision. */
  enabled?: boolean;
}

export interface WalkSurface {
  minX: number; maxX: number; minZ: number; maxZ: number;
  height: (x: number, z: number) => number;
}

export interface BuildingInterior {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  door: THREE.Vector3;
}

export interface WorkerSpawn {
  position: THREE.Vector3;
  coat: string;
  role: string;
  greeting: string;
  deputy?: boolean;
}

export interface SettlementCollisionData {
  walls: GroundCollider[];
  interiors: BuildingInterior[];
  workers: WorkerSpawn[];
  seats: SeatSpot[];
  surfaces: WalkSurface[];
}

// Components of one building share a level floor, even on sloping terrain.
let structureBase: number | undefined;
const localGround = (x: number, z: number): number => structureBase ?? heightAt(x, z);

function addChair(scene: THREE.Scene, seats: SeatSpot[], x: number, z: number, yaw: number): void {
  const ground = localGround(x, z);
  box(scene, x, 0.49, z, 0.54, 0.12, 0.54, wood, yaw);
  const backX = x - Math.sin(yaw) * 0.24;
  const backZ = z - Math.cos(yaw) * 0.24;
  box(scene, backX, 0.82, backZ, 0.54, 0.6, 0.09, darkWood, yaw);
  for (const dx of [-0.19, 0.19]) for (const dz of [-0.19, 0.19]) {
    box(scene, x + dx * Math.cos(yaw) + dz * Math.sin(yaw), 0.24, z - dx * Math.sin(yaw) + dz * Math.cos(yaw), 0.075, 0.48, 0.075, darkWood);
  }
  seats.push({ position: new THREE.Vector3(x, ground, z), yaw });
}

const woodMaps = createWoodMaps();
const roofMaps = createShingleMaps();
const plasterMaps = createPlasterMaps();
const stoneMaps = createRockMaps(384);
const rustMaps = createRustMaps(256);
const wood = new THREE.MeshStandardMaterial({ map: woodMaps.map, normalMap: woodMaps.normalMap, normalScale: new THREE.Vector2(0.45, 0.45), roughnessMap: woodMaps.roughnessMap, color: '#a37a52', roughness: 0.84 });
const darkWood = new THREE.MeshStandardMaterial({ map: woodMaps.map, normalMap: woodMaps.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), roughnessMap: woodMaps.roughnessMap, color: '#604631', roughness: 0.9 });
const roof = new THREE.MeshStandardMaterial({ map: roofMaps.map, normalMap: roofMaps.normalMap, normalScale: new THREE.Vector2(0.28, 0.28), roughnessMap: roofMaps.roughnessMap, roughness: 0.9, side: THREE.DoubleSide });
const plaster = new THREE.MeshStandardMaterial({ map: plasterMaps.map, normalMap: plasterMaps.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: plasterMaps.roughnessMap, color: '#e2d1b5', roughness: 0.98 });
const stone = new THREE.MeshStandardMaterial({ map: stoneMaps.map, normalMap: stoneMaps.normalMap, normalScale: new THREE.Vector2(0.42, 0.42), roughnessMap: stoneMaps.roughnessMap, color: '#bda58d', roughness: 0.96 });
const ironwork = new THREE.MeshStandardMaterial({ map: rustMaps.map, normalMap: rustMaps.normalMap, normalScale: new THREE.Vector2(0.28, 0.28), roughnessMap: rustMaps.roughnessMap, color: '#aa9d8d', metalness: 0.36, roughness: 0.78 });
const awningCanvas = new THREE.MeshStandardMaterial({ color: '#d7c7a7', roughness: 0.98, side: THREE.DoubleSide });
const awningRust = new THREE.MeshStandardMaterial({ color: '#8f4836', roughness: 0.98, side: THREE.DoubleSide });
const glass = new THREE.MeshStandardMaterial({ color: '#8a7860', emissive: '#b96d2d', emissiveIntensity: 0.14, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
const outdoorBulb = new THREE.MeshBasicMaterial({ color: '#ffd58e', toneMapped: false });
const outdoorBulbGeometry = new THREE.SphereGeometry(0.14, 12, 10);

function outdoorLantern(parent: THREE.Object3D, x: number, y: number, z: number, intensity = 6, distance = 23): void {
  const bulb = new THREE.Mesh(outdoorBulbGeometry, outdoorBulb);
  bulb.position.set(x, y, z);
  parent.add(bulb);
  const light = new THREE.PointLight('#ffc77f', intensity, distance, 2);
  light.position.set(x, y, z);
  light.userData.performanceBudgeted = true;
  parent.add(light);
}

function box(scene: THREE.Scene, x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material, rotationY = 0): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const worldY = y + localGround(x, z);
  // Project in metres so large walls and narrow trim retain the same detail.
  // Account for the repeats already set on each material's textures.
  const tile = material === plaster ? [3, 3, 1, 1] : material === wood || material === darkWood ? [3.2, 2.4, 2, 1.4]
    : material === stone ? [3.5, 3.5, 2, 2] : material === ironwork ? [1.5, 1.5, 1, 1] : undefined;
  if (tile) {
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < positions.count; i++) {
      const px = positions.getX(i) + x, py = positions.getY(i) + worldY, pz = positions.getZ(i) + z;
      const nx = Math.abs(normals.getX(i)), ny = Math.abs(normals.getY(i));
      const u = nx > 0.5 ? pz : px;
      const v = ny > 0.5 ? pz : py;
      uv.setXY(i, u / (tile[0]! * tile[2]!), v / (tile[1]! * tile[3]!));
    }
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, worldY, z);
  mesh.rotation.y = rotationY;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function signTexture(text: string, aspect: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.height = 160;
  canvas.width = Math.min(2048, Math.round(canvas.height * aspect));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#473424';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#d2ad76';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  ctx.fillStyle = '#f3e2bd';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let fontSize = 104;
  ctx.font = `bold ${fontSize}px Georgia`;
  while (ctx.measureText(text).width > canvas.width - 32 && fontSize > 16) {
    ctx.font = `bold ${--fontSize}px Georgia`;
  }
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function quad(scene: THREE.Scene, points: Array<[number, number, number]>, material: THREE.Material, groundY = 0): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(([x, y, z]) => [x, y + groundY, z]), 3));
  const edgeLength = (a: number, b: number): number => Math.hypot(...points[a]!.map((v, i) => v - points[b]![i]!) as [number, number, number]);
  const slope = edgeLength(0, 1) / 3;
  const span = edgeLength(0, 3) / 8;
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, slope, span, slope, span, 0], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function triangle(scene: THREE.Scene, points: Array<[number, number, number]>, material: THREE.Material, groundY = 0): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(([x, y, z]) => [x, y + groundY, z]), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(points.flatMap(([x, y]) => [x / 6.4, y / 3.36]), 2));
  geometry.setIndex([0, 1, 2]);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function addPitchedRoof(scene: THREE.Scene, x: number, z: number, width: number, depth: number, eaveY: number, rise: number, groundY: number): void {
  const lx = x - width / 2 - 0.6;
  const rx = x + width / 2 + 0.6;
  const fz = z - depth / 2 - 0.35;
  const bz = z + depth / 2 + 0.35;
  const ridgeY = eaveY + rise;
  quad(scene, [[lx, eaveY, fz], [x, ridgeY, fz], [x, ridgeY, bz], [lx, eaveY, bz]], roof, groundY);
  quad(scene, [[x, ridgeY, fz], [rx, eaveY, fz], [rx, eaveY, bz], [x, ridgeY, bz]], roof, groundY);
  triangle(scene, [[lx, eaveY, fz], [x, ridgeY, fz], [rx, eaveY, fz]], darkWood, groundY);
  triangle(scene, [[rx, eaveY, bz], [x, ridgeY, bz], [lx, eaveY, bz]], darkWood, groundY);
  // Exposed rake boards and fascia give the roof a readable edge in silhouette.
  for (const zz of [fz, bz]) {
    for (const edge of [lx, rx]) {
      const dx = x - edge, dy = rise;
      const trim = box(scene, (edge + x) / 2, eaveY + rise / 2, zz,
        Math.hypot(dx, dy) + .14, .19, .19, wood);
      trim.rotation.z = Math.atan2(dy, dx);
    }
    box(scene, x, eaveY - .08, zz, rx - lx + .12, .21, .2, wood);
    box(scene, x, eaveY + rise * .43, zz, .16, rise * .87, .19, wood);
  }
  for (const xx of [lx, rx]) box(scene, xx, eaveY - .08, z, .2, .2, bz - fz, wood);
  box(scene, x, ridgeY + 0.07, z, 0.18, 0.18, depth + 0.95, darkWood);
}

function addWindow(scene: THREE.Scene, x: number, y: number, z: number, width = 0.9, height = 1.18): void {
  box(scene, x, y, z, width - 0.16, height - 0.16, 0.07, glass);
  for (const side of [-1, 1]) box(scene, x + side * width / 2, y, z + 0.08, 0.11, height, 0.18, darkWood);
  box(scene, x, y - height / 2, z + 0.08, width + 0.11, 0.12, 0.2, darkWood);
  box(scene, x, y + height / 2, z + 0.08, width + 0.11, 0.12, 0.2, darkWood);
  box(scene, x, y, z + 0.11, 0.08, height - 0.12, 0.11, darkWood);
  box(scene, x, y, z + 0.11, width - 0.12, 0.08, 0.11, darkWood);
}

function addBed(scene: THREE.Scene, x: number, z: number, baseY = 0): void {
  const mattress = new THREE.MeshStandardMaterial({ color: '#b7a98b', roughness: 0.98 });
  box(scene, x, baseY + 0.2, z, 0.98, 0.34, 2.08, darkWood);
  box(scene, x, baseY + 0.42, z, 0.88, 0.24, 1.94, mattress);
  box(scene, x, baseY + 0.78, z - 0.92, 0.98, 0.88, 0.12, wood);
  box(scene, x, baseY + 0.57, z - 0.65, 0.64, 0.1, 0.38, plaster);
}

function addShelf(scene: THREE.Scene, x: number, z: number, levels = 3, goods = true): void {
  for (const side of [-1, 1]) box(scene, x + side * 0.78, 1.25, z, 0.09, 2.5, 0.12, darkWood);
  for (let level = 0; level < levels; level++) {
    const y = 0.45 + level * 0.77;
    box(scene, x, y, z, 1.65, 0.09, 0.48, wood);
    for (let item = -1; goods && item <= 1; item++) {
      box(scene, x + item * 0.48, y + 0.24, z, 0.34, 0.38, 0.33, level % 2 ? plaster : darkWood);
    }
  }
}

function addMedicalKit(scene: THREE.Scene, x: number, z: number, y = 0.65): void {
  const canvas = new THREE.MeshStandardMaterial({ color: '#d9d0bd', roughness: 0.92 });
  const red = new THREE.MeshStandardMaterial({ color: '#a54235', roughness: 0.84 });
  box(scene, x, y, z, 0.45, 0.32, 0.34, canvas);
  box(scene, x, y, z + 0.18, 0.09, 0.22, 0.025, red);
  box(scene, x, y, z + 0.18, 0.24, 0.075, 0.025, red);
}

function addBankSafe(scene: THREE.Scene, x: number, z: number): void {
  const iron = new THREE.MeshStandardMaterial({ color: '#44433d', metalness: 0.62, roughness: 0.42 });
  const brass = new THREE.MeshStandardMaterial({ color: '#aa8348', metalness: 0.66, roughness: 0.38 });
  box(scene, x, 1.15, z, 1.65, 2.3, 1.0, iron);
  const door = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.09, 28), brass);
  door.rotation.x = Math.PI / 2;
  door.position.set(x, 1.25 + localGround(x, z), z + 0.55);
  door.castShadow = true;
  scene.add(door);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 8, 20), brass);
  wheel.position.set(x, 1.25 + localGround(x, z), z + 0.62);
  scene.add(wheel);
  box(scene, x - 1.35, 0.85, z + 1.0, 1.15, 0.28, 0.7, darkWood);
  const notes = new THREE.MeshStandardMaterial({ color: '#81946d', roughness: 0.95 });
  for (let deposit = 0; deposit < 3; deposit++) {
    const bx = x - 1.72 + deposit * 0.37;
    box(scene, bx, 1.09, z + 1.02, 0.28, 0.18, 0.4, notes);
    box(scene, bx, 1.1, z + 1.02, 0.075, 0.19, 0.41, plaster);
  }
}

function addHotelRooms(scene: THREE.Scene, x: number, z: number, width: number, depth: number, height: number): void {
  const upperWidth = width * 0.88;
  const upperDepth = depth * 0.83;
  const floorY = height + 0.16;
  const wallHeight = 2.7;
  const frontZ = z + upperDepth / 2;
  const wallThickness = 0.24;
  box(scene, x, floorY, z, upperWidth, 0.18, upperDepth, darkWood);
  box(scene, x - upperWidth / 2 + wallThickness / 2, floorY + wallHeight / 2, z, wallThickness, wallHeight, upperDepth, plaster);
  box(scene, x + upperWidth / 2 - wallThickness / 2, floorY + wallHeight / 2, z, wallThickness, wallHeight, upperDepth, plaster);
  box(scene, x, floorY + wallHeight / 2, z - upperDepth / 2 + wallThickness / 2, upperWidth, wallHeight, wallThickness, plaster);
  const windowCenters = [-1, 0, 1].map((side) => x + side * width * 0.28);
  const windowWidth = 0.78;
  const windowY = floorY + 1.55;
  let cursor = x - upperWidth / 2;
  for (const center of windowCenters) {
    const isDoor = Math.abs(center - x) < 0.01;
    const openingWidth = isDoor ? 1.45 : windowWidth;
    const openingMin = center - openingWidth / 2;
    if (openingMin > cursor) box(scene, cursor + (openingMin - cursor) / 2, floorY + wallHeight / 2, frontZ, openingMin - cursor, wallHeight, wallThickness, plaster);
    const sillHeight = isDoor ? 0 : windowY - floorY - 0.5;
    const lintelBottom = isDoor ? 2.25 : windowY - floorY + 0.5;
    if (sillHeight > 0) box(scene, center, floorY + sillHeight / 2, frontZ, openingWidth, sillHeight, wallThickness, plaster);
    box(scene, center, floorY + lintelBottom + (wallHeight - lintelBottom) / 2, frontZ, openingWidth, wallHeight - lintelBottom, wallThickness, plaster);
    if (!isDoor) addWindow(scene, center, windowY, frontZ + 0.16, windowWidth, 1.0);
    else for (const side of [-1, 1]) box(scene, center + side * 0.77, floorY + 1.12, frontZ + 0.14, 0.12, 2.24, 0.14, darkWood);
    cursor = center + openingWidth / 2;
  }
  if (cursor < x + upperWidth / 2) box(scene, cursor + (x + upperWidth / 2 - cursor) / 2, floorY + wallHeight / 2, frontZ, x + upperWidth / 2 - cursor, wallHeight, wallThickness, plaster);
  for (const dividerX of [x - width * 0.17, x + width * 0.17]) {
    box(scene, dividerX, floorY + 1.15, z - 0.65, 0.14, 2.3, upperDepth - 1.4, plaster);
  }
  const roomFront = z - 0.65 + (upperDepth - 1.4) / 2;
  let roomCursor = x - upperWidth / 2;
  for (const roomX of [x - width * 0.29, x, x + width * 0.29]) {
    const left = roomX - 0.65;
    if (left > roomCursor) box(scene, (roomCursor + left) / 2, floorY + 1.15, roomFront, left - roomCursor, 2.3, 0.14, plaster);
    box(scene, roomX, floorY + 2.22, roomFront, 1.3, 0.16, 0.14, darkWood);
    roomCursor = roomX + 0.65;
  }
  if (roomCursor < x + upperWidth / 2) box(scene, (roomCursor + x + upperWidth / 2) / 2, floorY + 1.15, roomFront, x + upperWidth / 2 - roomCursor, 2.3, 0.14, plaster);
  for (const bedX of [x - width * 0.29, x, x + width * 0.29]) {
    addBed(scene, bedX, z - 1.65, floorY);
    box(scene, bedX + 0.72, floorY + 0.38, z - 1.55, 0.42, 0.7, 0.42, darkWood);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffc576' }));
    lamp.position.set(bedX + 0.72, floorY + 0.78 + localGround(bedX + 0.72, z - 1.55), z - 1.55);
    scene.add(lamp);
  }
}

function addJailCells(scene: THREE.Scene, x: number, z: number, depth: number): void {
  const cellFront = z + depth * 0.04;
  const cellBack = z - depth / 2 + 1.1;
  const cellWidth = 4.2;
  for (const centerX of [x - 2.55, x + 2.55]) {
    const left = centerX - cellWidth / 2;
    const right = centerX + cellWidth / 2;
    for (let bar = 0; bar <= 8; bar++) {
      const barX = left + (right - left) * bar / 8;
      if (bar < 3 || bar > 5) box(scene, barX, 1.62, cellFront, 0.07, 3.24, 0.07, ironwork);
      box(scene, barX, 1.62, cellBack, 0.07, 3.24, 0.07, ironwork);
    }
    box(scene, centerX, 2.85, cellFront, 2.1, 0.12, 0.12, ironwork);
    for (const side of [-1, 1]) {
      const sideX = centerX + side * cellWidth / 2;
      for (let bar = 0; bar <= 4; bar++) {
        const barZ = cellBack + (cellFront - cellBack) * bar / 4;
        box(scene, sideX, 1.62, barZ, 0.07, 3.24, 0.07, ironwork);
      }
    }
    box(scene, centerX, 3.28, (cellFront + cellBack) / 2, cellWidth, 0.1, cellFront - cellBack, ironwork);
    addBed(scene, centerX, cellBack + 1.5);
  }
}

function addBuilding(scene: THREE.Scene, x: number, z: number, width: number, depth: number, title: string, seats: SeatSpot[], surfaces: WalkSurface[], height = 5.5, twoFloor = false): { walls: GroundCollider[]; interior: BuildingInterior } {
  const previous = structureBase;
  structureBase = heightAt(x, z);
  try {
    // Keep the procedural Western town as the guaranteed visual fallback.
    // Imported town scans may add detail later, but are never required to play.
    return buildBuilding(scene, x, z, width, depth, title, seats, surfaces, height, twoFloor);
  } finally {
    structureBase = previous;
  }
}

function buildBuilding(scene: THREE.Scene, x: number, z: number, width: number, depth: number, title: string, seats: SeatSpot[], surfaces: WalkSurface[], height: number, twoFloor: boolean): { walls: GroundCollider[]; interior: BuildingInterior } {
  const groundY = localGround(x, z);
  const fixtures: GroundCollider[] = [];
  const elevated: GroundCollider[] = [];
  const fixture = (cx: number, cz: number, w: number, d: number, top = 1.25): void => {
    fixtures.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxY: groundY + top });
  };
  const wall = 0.52;
  const doorWidth = title === 'STABLES' ? 2.6 : 2.0;
  const doorHeight = 2.4;
  const frontZ = z + depth / 2;
  const facade = title === 'HOTEL' || title === 'CAFE' || title === 'RESTAURANT' || title === 'HOSPITAL' ? plaster : title === 'BANK' || title === 'JAIL' ? stone : wood;
  const wallThickness = wall;

  // Build a shell from separate walls and foundation blocks so the doorway stays open at floor level.
  const footingWidth = wall + 0.22;
  box(scene, x - width / 2 + footingWidth / 2, 0.28, z, footingWidth, 0.56, depth + 0.22, stone);
  box(scene, x + width / 2 - footingWidth / 2, 0.28, z, footingWidth, 0.56, depth + 0.22, stone);
  box(scene, x, 0.28, z - depth / 2, width, 0.56, footingWidth, stone);
  const footingFrontWidth = (width - doorWidth) / 2;
  for (const side of [-1, 1]) {
    box(scene, x + side * (doorWidth / 2 + footingFrontWidth / 2), 0.28, frontZ, footingFrontWidth, 0.56, footingWidth, stone);
  }
  box(scene, x - width / 2 + wall / 2, height / 2, z, wall, height, depth, facade);
  box(scene, x + width / 2 - wall / 2, height / 2, z, wall, height, depth, facade);
  box(scene, x, height / 2, z - depth / 2 + wall / 2, width, height, wall, facade);
  const windowWidth = title === 'JAIL' ? 1.08 : 1.14;
  const windowHeight = 1.48;
  const windowY = 2.65;
  const doorHalf = doorWidth / 2;
  for (const side of [-1, 1]) {
    const windowX = x + side * width * 0.29;
    const regionMin = side < 0 ? x - width / 2 : x + doorHalf;
    const regionMax = side < 0 ? x - doorHalf : x + width / 2;
    const openingMin = windowX - windowWidth / 2;
    const openingMax = windowX + windowWidth / 2;
    const leftWidth = openingMin - regionMin;
    const rightWidth = regionMax - openingMax;
    if (leftWidth > 0.08) box(scene, regionMin + leftWidth / 2, height / 2, frontZ - wall / 2, leftWidth, height, wall, facade);
    if (rightWidth > 0.08) box(scene, openingMax + rightWidth / 2, height / 2, frontZ - wall / 2, rightWidth, height, wall, facade);
    const windowBottom = windowY - windowHeight / 2;
    const windowTop = windowY + windowHeight / 2;
    box(scene, windowX, windowBottom / 2, frontZ - wall / 2, windowWidth, windowBottom, wall, facade);
    box(scene, windowX, windowTop + (height - windowTop) / 2, frontZ - wall / 2, windowWidth, height - windowTop, wall, facade);
  }
  box(scene, x, doorHeight + (height - doorHeight) / 2, frontZ - wall / 2, doorWidth, height - doorHeight, wall, facade);
  box(scene, x, 0.025, z, width - wall, 0.05, depth - wall, darkWood);

  for (const side of [-1, 1]) {
    box(scene, x + side * (width / 2 - 0.18), height / 2, frontZ + 0.04, 0.22, height, 0.2, darkWood);
    box(scene, x + side * (doorWidth / 2 + 0.1), doorHeight / 2, frontZ + 0.1, 0.14, doorHeight, 0.18, darkWood);
  }
  box(scene, x, doorHeight + 0.08, frontZ + 0.1, doorWidth + 0.25, 0.17, 0.18, darkWood);
  // A partly open plank door leaves a clear, traversable entrance.
  box(scene, x + doorWidth * 0.55, 1.14, frontZ + 0.13, doorWidth * 0.54, 2.26, 0.11, wood, -0.85);

  for (const i of [-1, 1]) addWindow(scene, x + i * width * 0.29, windowY, frontZ + 0.08, windowWidth, windowHeight);
  if (title === 'JAIL' || title === 'SHERIFF') {
    for (const wx of [-1, 1]) {
      const center = x + wx * width * 0.29;
      for (const bar of [-2, -1, 0, 1, 2]) box(scene, center + bar * 0.17, 2.65, frontZ + 0.2, 0.055, 1.42, 0.06, darkWood);
    }
  }
  if (title === 'BANK') {
    for (const side of [-1, 1]) box(scene, x + side * 2.35, 2.55, frontZ + 0.12, 0.32, 4.2, 0.32, stone);
    box(scene, x, 4.8, frontZ + 0.1, width + 0.6, 0.48, 0.34, stone);
    addBankSafe(scene, x + width * 0.2, z - depth * 0.34);
    fixture(x + width * 0.2, z - depth * 0.34, 1.7, 1.05);
    for (const side of [-1, 1]) addChair(scene, seats, x + side * width * 0.32, z + depth * 0.28, Math.PI);
  }
  if (title === 'BANK' || title === 'SHERIFF') {
    box(scene, x, 1.12, z - depth * 0.1, width * 0.62, 1.1, 0.38, darkWood);
    box(scene, x, 1.72, z - depth * 0.1, width * 0.67, 0.12, 0.48, wood);
    fixture(x, z - depth * 0.1, width * 0.62, 0.48);
  }
  if (title === 'SHERIFF') {
    fixture(x - width * 0.41, z + depth * 0.18, 0.55, 1.9);
    fixture(x + width * 0.37, z + depth * 0.16, 0.7, 0.7);
  }
  if (title === 'DRY GOODS') for (const side of [-1, 1]) {
    fixture(x + side * width * 0.4, z + depth * 0.02, 0.75, 0.75);
    fixture(x + side * width * 0.4, z + depth * 0.2 + 0.25, 0.6, 0.9);
  }
  if (title === 'HOTEL') fixture(x - width * 0.14, z + depth * 0.3, 0.95, 0.55);
  if (title === 'SALOON') {
    fixture(x - width * 0.28, z + depth * 0.12 - 0.25, 2.3, 0.9);
    fixture(x + width * 0.28, z + depth * 0.18, 1.5, 1.5);
    for (const [bx, bz] of [[-0.43, -0.2], [-0.43, -0.09], [0.43, -0.2]] as const) fixture(x + width * bx, z + depth * bz, 0.85, 0.85);
  }
  if (title === 'CAFE' || title === 'RESTAURANT' || title === 'SALOON') {
    for (const side of [-1, 1]) {
      const tableX = x + side * width * 0.22;
      const tableZ = z - depth * 0.12;
      box(scene, tableX, 0.92, tableZ, 1.45, 0.14, 0.9, darkWood);
      fixture(tableX, tableZ, 1.45, 0.9);
      for (const dx of [-0.56, 0.56]) for (const dz of [-0.3, 0.3]) box(scene, tableX + dx, 0.47, tableZ + dz, 0.12, 0.8, 0.12, wood);
      for (const sign of [-1, 1]) addChair(scene, seats, tableX + sign * 1.0, tableZ, -sign * Math.PI / 2);
    }
  }
  if (title === 'JAIL') {
    addJailCells(scene, x, z, depth);
    const front = z + depth * 0.04, back = z - depth / 2 + 1.1;
    for (const center of [x - 2.55, x + 2.55]) {
      for (const side of [-1, 1]) {
        fixture(center + side * 1.55, front, 1.1, 0.12);
        fixture(center + side * 2.1, (front + back) / 2, 0.12, front - back);
      }
      fixture(center, back + 1.5, 1.0, 2.08);
    }
    addChair(scene, seats, x - width * 0.34, z + depth * 0.3, 0);
  }
  if (title === 'HOSPITAL') {
    addBed(scene, x - 3.45, z - 0.5);
    addBed(scene, x + 3.45, z - 0.5);
    for (const side of [-1, 1]) fixture(x + side * 3.45, z - 0.5, 1.0, 2.1);
    for (const side of [-1, 1]) addChair(scene, seats, x + side * width * 0.37, z + depth * 0.29, Math.PI);
    box(scene, x, 0.95, z + depth * 0.29, 3.6, 1.7, 0.62, darkWood);
    box(scene, x, 1.86, z + depth * 0.29, 3.8, 0.14, 0.72, plaster);
    fixture(x, z + depth * 0.29, 3.6, 0.72);
    addShelf(scene, x - width * 0.33, z - depth * 0.3, 3);
    addMedicalKit(scene, x - width * 0.33, z - depth * 0.3, 1.12);
    addMedicalKit(scene, x - width * 0.33 + 0.48, z - depth * 0.3, 1.12);
    const crossMaterial = new THREE.MeshStandardMaterial({ color: '#a54235', roughness: 0.82 });
    box(scene, x + width * 0.32, 3.55, frontZ + 0.22, 0.22, 1.1, 0.1, crossMaterial);
    box(scene, x + width * 0.32, 3.55, frontZ + 0.22, 0.85, 0.22, 0.1, crossMaterial);
  }
  if (title === 'HOTEL') {
    addChair(scene, seats, x - width * 0.31, z + depth * 0.25, 0);
    addChair(scene, seats, x + width * 0.31, z + depth * 0.25, 0);
    for (const side of [-1, 1]) {
      const roomX = x + side * width * 0.28;
      const dividerX = x + side * width * 0.12;
      const roomFront = z - depth * 0.02;
      const roomDepth = depth * 0.46;
      box(scene, dividerX, 1.25, roomFront - roomDepth / 2, 0.15, 2.5, roomDepth, plaster);
      fixture(dividerX, roomFront - roomDepth / 2, 0.15, roomDepth, 2.5);
      const roomLeft = side < 0 ? x - width / 2 + wall : dividerX;
      const roomRight = side < 0 ? dividerX : x + width / 2 - wall;
      for (const [left, right] of [[roomLeft, roomX - 0.65], [roomX + 0.65, roomRight]]) {
        if (right! <= left!) continue;
        box(scene, (left! + right!) / 2, 1.25, roomFront, right! - left!, 2.5, 0.15, plaster);
        fixture((left! + right!) / 2, roomFront, right! - left!, 0.15, 2.5);
      }
      box(scene, roomX, 2.35, roomFront, 1.3, 0.3, 0.15, darkWood);
      addBed(scene, roomX - side * 0.85, z - depth * 0.22);
      fixture(roomX - side * 0.85, z - depth * 0.22, 0.98, 2.08);
      box(scene, roomX + side * 1.35, 0.52, z - depth * 0.2, 0.55, 1.0, 0.55, darkWood);
    }
    box(scene, x, 0.62, z - depth * 0.26, 1.45, 1.24, 0.55, darkWood);
    box(scene, x, 1.28, z - depth * 0.26, 1.55, 0.1, 0.65, wood);
    fixture(x, z - depth * 0.26, 1.45, 0.65);
  }
  if (title === 'STABLES') {
    for (const side of [-1, 1]) {
      const stallX = x + side * width * 0.25;
      box(scene, stallX, 1.05, z - depth * 0.2, 0.12, 2.1, depth * 0.55, wood);
      box(scene, stallX - side * 1.0, 0.28, z - depth * 0.42, 1.6, 0.55, 0.95, darkWood);
      box(scene, stallX, 0.8, z - depth * 0.43, 2.5, 0.12, 0.12, darkWood);
    }
    box(scene, x, 0.34, z + depth * 0.12, width * 0.48, 0.54, 0.52, wood);
  }
  if (title === 'DRY GOODS' || title === 'TALLOW & TIN') {
    addShelf(scene, x - width * 0.3, z - depth * 0.22, 3, false);
    addShelf(scene, x + width * 0.3, z - depth * 0.22, 3, false);
    box(scene, x, 0.85, z + depth * 0.18, width * 0.55, 1.3, 0.55, darkWood);
    box(scene, x, 1.54, z + depth * 0.18, width * 0.58, 0.12, 0.64, wood);
  }
  if (title === 'TELEGRAPH') {
    box(scene, x, 0.88, z - depth * 0.24, width * 0.56, 0.16, 1.1, darkWood);
    box(scene, x, 1.25, z - depth * 0.24, 0.52, 0.65, 0.5, wood);
    for (let key = -2; key <= 2; key++) box(scene, x + key * 0.12, 1.62, z - depth * 0.24, 0.055, 0.08, 0.055, stone);
    for (const side of [-1, 1]) addShelf(scene, x + side * width * 0.33, z - depth * 0.28, 2);
  }
  if (title === 'SHERIFF') {
    box(scene, x - width * 0.28, 0.8, z - depth * 0.25, 1.1, 1.4, 0.8, darkWood);
    box(scene, x - width * 0.28, 1.56, z - depth * 0.25, 1.2, 0.12, 0.88, wood);
    box(scene, x + width * 0.29, 1.3, z - depth * 0.28, 1.2, 2.5, 0.2, wood);
    addChair(scene, seats, x - width * 0.31, z + depth * 0.28, 0);
  }
  if (title === 'CAFE' || title === 'RESTAURANT') {
    box(scene, x, 0.72, z - depth * 0.3, width * 0.56, 1.2, 0.7, darkWood);
    box(scene, x, 1.35, z - depth * 0.3, width * 0.58, 0.12, 0.78, wood);
    box(scene, x - width * 0.31, 1.45, z - depth * 0.31, 0.28, 1.3, 0.32, stone);
  }
  // Street porch: low deck, posts, and an awning at a believable height.
  box(scene, x, 0.025, frontZ + 1.48, width + 1.3, 0.05, 3.05, darkWood);
  box(scene, x, 3.16, frontZ + 1.48, width + 1.5, 0.28, 3.2, darkWood);
  for (let p = -1; p <= 1; p++) {
    const postX = x + p * (width * 0.42);
    box(scene, postX, 1.56, frontZ + 2.8, 0.18, 2.8, 0.18, wood);
    box(scene, postX, .24, frontZ + 2.8, .3, .38, .3, darkWood);
    box(scene, postX, 2.88, frontZ + 2.8, .34, .18, .34, wood);
    for (const side of [-1, 1]) {
      const bracket = box(scene, postX + side * .32, 2.7, frontZ + 2.8, .9, .13, .14, wood);
      bracket.rotation.z = side * Math.PI / 4;
    }
  }
  if (title === 'CAFE' || title === 'RESTAURANT') {
    for (let i = -3; i <= 3; i++) {
      const awning = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.54), i % 2 === 0 ? awningRust : awningCanvas);
      awning.position.set(x + i * 1.1, 3.02 + groundY, frontZ + 0.42);
      awning.castShadow = true;
      scene.add(awning);
    }
  }

  const signWidth = width * 0.82;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(signWidth, 0.72), new THREE.MeshBasicMaterial({ map: signTexture(title, signWidth / 0.72), toneMapped: false }));
  sign.position.set(x, height - 0.86 + groundY, frontZ + 0.12);
  scene.add(sign);
  outdoorLantern(scene, x, groundY + 3.2, frontZ + 0.62, 5.2, 22);
  const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.28), new THREE.MeshBasicMaterial({ map: signTexture('EXIT', 0.78 / 0.28), toneMapped: false, side: THREE.DoubleSide }));
  exitSign.position.set(x, 3.0 + groundY, frontZ - wall - 0.02);
  scene.add(exitSign);
  if (twoFloor) {
    const upperDepth = depth * 0.83;
    box(scene, x, height + 0.22, frontZ + 0.42, width * 0.76, 0.16, 0.8, darkWood);
    for (const p of [-1, 1]) box(scene, x + p * width * 0.37, height + 0.62, frontZ + 0.72, 0.14, 0.9, 0.14, darkWood);
    addHotelRooms(scene, x, z, width, depth, height);
    const upperY = groundY + height + 0.25;
    const stairX = x + width / 2 + 1.5;
    const startZ = z - depth / 2;
    const endZ = frontZ + 0.5;
    const count = 44, run = (endZ - startZ) / count;
    const surface = (minX: number, maxX: number, minZ: number, maxZ: number, fn: WalkSurface['height']): void => {
      surfaces.push({ minX, maxX, minZ, maxZ, height: fn });
    };
    for (let i = 0; i < count; i++) {
      const t = (i + 1) / count, zz = startZ + (i + 0.5) * run;
      box(scene, stairX, height * t + 0.15, zz, 2.25, 0.2, run + 0.025, wood);
      if (i % 5 === 0) {
        for (const side of [-1, 1]) box(scene, stairX + side * 1.06, height * t + 0.65, zz, 0.1, 1.0, 0.1, darkWood);
        box(scene, stairX, (height * t + 0.05) / 2, zz, 0.4, height * t + 0.05, 0.4, darkWood);
      }
    }
    for (const index of [2, 15, 28, 41]) {
      const t = (index + 0.5) / count;
      const zz = startZ + (index + 0.5) * run;
      outdoorLantern(scene, stairX + 1.38, groundY + 1.4 + height * t, zz, 6.2, 21);
    }
    surface(stairX - 1.12, stairX + 1.12, startZ, endZ, (_xx, zz) =>
      groundY + 0.25 + height * THREE.MathUtils.clamp((zz - startZ) / (endZ - startZ), 0, 1));
    const landingLeft = x - width * 0.38, landingRight = stairX + 1.12;
    const upperFront = z + depth * 0.83 / 2;
    box(scene, (landingLeft + landingRight) / 2, height + 0.16, (upperFront + endZ) / 2,
      landingRight - landingLeft, 0.18, endZ - upperFront + 0.05, darkWood);
    surface(landingLeft, landingRight, upperFront, endZ + 0.03, () => upperY);
    surface(x - width * 0.44, x + width * 0.44, z - depth * 0.415, upperFront, () => upperY);
    const upperWall = (cx: number, cz: number, w: number, d: number): void => {
      elevated.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, minY: upperY - 0.2, maxY: upperY + 2.7 });
    };
    for (const side of [-1, 1]) {
      upperWall(x + side * width * 0.44, z, 0.25, depth * 0.83);
      upperWall(x + side * width * 0.22 + side * 0.37, upperFront, width * 0.44 - 0.74, 0.24);
      upperWall(x + side * width * 0.17, z - 0.65, 0.14, depth * 0.83 - 1.4);
    }
    upperWall(x, z - depth * 0.415, width * 0.88, 0.24);
    const roomFront = z - 0.65 + (depth * 0.83 - 1.4) / 2;
    let cursor = x - width * 0.44;
    for (const roomX of [x - width * 0.29, x, x + width * 0.29]) {
      upperWall((cursor + roomX - 0.65) / 2, roomFront, roomX - 0.65 - cursor, 0.14);
      upperWall(roomX, z - 1.65, 0.98, 2.08);
      cursor = roomX + 0.65;
    }
    upperWall((cursor + x + width * 0.44) / 2, roomFront, x + width * 0.44 - cursor, 0.14);
    addPitchedRoof(scene, x, z, width * 0.9, upperDepth, height + 3.06, Math.max(0.95, width * 0.12), groundY);
  } else addPitchedRoof(scene, x, z, width, depth, height + 0.18, Math.max(1.15, width * 0.17), groundY);

  for (const side of [-1, 1]) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.35, 0.22), new THREE.MeshStandardMaterial({ color: '#332318', emissive: '#b95f26', emissiveIntensity: 0.9 }));
    body.position.set(x + side * width * 0.4, 3.3 + groundY, frontZ + 0.55);
    scene.add(body);
  }

  const minX = x - width / 2;
  const maxX = x + width / 2;
  const minZ = z - depth / 2;
  const maxZ = z + depth / 2;
  const thickness = wallThickness * 0.72;
  return {
    walls: [
    { minX: minX - thickness / 2, maxX: minX + thickness / 2, minZ, maxZ },
    { minX: maxX - thickness / 2, maxX: maxX + thickness / 2, minZ, maxZ },
    { minX, maxX, minZ: minZ - thickness / 2, maxZ: minZ + thickness / 2 },
    { minX, maxX: x - doorHalf, minZ: maxZ - thickness / 2, maxZ: maxZ + thickness / 2 },
    { minX: x + doorHalf, maxX, minZ: maxZ - thickness / 2, maxZ: maxZ + thickness / 2 },
    ...fixtures,
    ...elevated,
    ].map((wall) => ({ ...wall, maxY: wall.maxY ?? groundY + height })),
    interior: {
      minX: minX + wall,
      maxX: maxX - wall,
      minZ: minZ + wall,
      maxZ: maxZ - wall,
      door: new THREE.Vector3(x, groundY + 3.0, frontZ + 0.5),
    },
  };
}

function addBoard(scene: THREE.Scene, refs: WorldRefs): void {
  const x = refs.boardPosition.x;
  const z = refs.boardPosition.z;
  const groundY = heightAt(x, z);
  for (const side of [-1, 1]) box(scene, x + side * 1.25, 1.45, z, 0.18, 2.9, 0.18, darkWood);
  box(scene, x, 2.55, z, 2.75, 1.45, 0.16, wood);
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.05), new THREE.MeshStandardMaterial({ color: '#e4d0a6', roughness: 1 }));
  paper.position.set(x, 2.55 + groundY, z + 0.1);
  scene.add(paper);
  const title = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.42), new THREE.MeshBasicMaterial({ map: signTexture('BOUNTIES', 1.8 / 0.42), toneMapped: false }));
  title.position.set(x, 2.82 + groundY, z + 0.12);
  scene.add(title);
  for (let i = 0; i < 3; i++) {
    const note = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.43), new THREE.MeshStandardMaterial({ color: ['#cfb98d', '#d6c7a3', '#bcaa86'][i]!, side: THREE.DoubleSide }));
    note.position.set(x - 0.56 + i * 0.56, 2.22 + (i % 2) * 0.04 + groundY, z + 0.14);
    scene.add(note);
  }
}

let tentClothTexture: THREE.CanvasTexture | undefined;
function makeTentClothTexture(): THREE.CanvasTexture {
  if(tentClothTexture) return tentClothTexture;
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d')!; ctx.fillStyle='#c7b18d'; ctx.fillRect(0,0,256,256);
  for(let i=0;i<256;i+=4) {
    ctx.strokeStyle=i%16===0?'rgba(88,66,45,.11)':'rgba(250,237,208,.16)'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(i,0); ctx.lineTo(i,256); ctx.stroke();
    if(i%8===0) {ctx.beginPath();ctx.moveTo(0,i);ctx.lineTo(256,i);ctx.stroke();}
  }
  for(let i=0;i<180;i++) {
    const x=(i*83)%256,y=(i*137)%256;
    ctx.fillStyle=i%2?'rgba(66,50,35,.09)':'rgba(255,245,224,.18)'; ctx.fillRect(x,y,1+i%3,1);
  }
  tentClothTexture=new THREE.CanvasTexture(canvas); tentClothTexture.colorSpace=THREE.SRGBColorSpace;
  tentClothTexture.wrapS=tentClothTexture.wrapT=THREE.RepeatWrapping; tentClothTexture.anisotropy=4;
  return tentClothTexture;
}

function addTent(scene: THREE.Scene, x: number, z: number, color: string, scale=1): void {
  const groundY=heightAt(x,z), group=new THREE.Group(); group.position.set(x,groundY,z); scene.add(group);
  const clothTexture=makeTentClothTexture(), fabric=new THREE.MeshStandardMaterial({map:clothTexture,color,roughness:.96,side:THREE.DoubleSide});
  const inner=new THREE.MeshStandardMaterial({color:'#30251b',roughness:1,side:THREE.DoubleSide});
  const wood=new THREE.MeshStandardMaterial({color:'#654a32',roughness:.92});
  const ropeMat=new THREE.MeshStandardMaterial({color:'#a08b69',roughness:1});
  const halfWidth=2.2*scale, halfLength=2.25*scale, peak=2.78*scale, eave=.16*scale;
  const makeRoof=(side:number):THREE.BufferGeometry=>{
    const rows=12,cols=8,positions:number[]=[],uv:number[]=[],indices:number[]=[];
    for(let row=0;row<=rows;row++) for(let col=0;col<=cols;col++) {
      const u=row/rows,v=col/cols,zp=-halfLength+u*halfLength*2,xp=side*halfWidth*v;
      const sag=Math.sin(u*Math.PI)*Math.sin(v*Math.PI)*.12*scale;
      const fold=(Math.sin(u*31+v*7)+Math.sin(u*17-v*13))*.012*scale;
      positions.push(xp,THREE.MathUtils.lerp(peak,eave,v)+sag+fold,zp);
      uv.push(u*2,v*1.8);
      if(row<rows&&col<cols){const a=row*(cols+1)+col,b=a+cols+1;indices.push(a,b,a+1,b,b+1,a+1);}
    }
    const geometry=new THREE.BufferGeometry(); geometry.setIndex(indices);
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3)); geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.computeVertexNormals(); return geometry;
  };
  const roofLeft=new THREE.Mesh(makeRoof(-1),fabric), roofRight=new THREE.Mesh(makeRoof(1),fabric);
  roofLeft.castShadow=roofRight.castShadow=true; roofLeft.receiveShadow=roofRight.receiveShadow=true;
  const backShape=new THREE.Shape(); backShape.moveTo(-halfWidth,eave); backShape.lineTo(0,peak); backShape.lineTo(halfWidth,eave); backShape.closePath();
  const back=new THREE.Mesh(new THREE.ShapeGeometry(backShape),fabric); back.position.z=halfLength; back.castShadow=true;
  const frontLeft=new THREE.Shape(); frontLeft.moveTo(-halfWidth,eave); frontLeft.lineTo(0,peak); frontLeft.lineTo(-.34*scale,eave); frontLeft.closePath();
  const frontRight=new THREE.Shape(); frontRight.moveTo(.34*scale,eave); frontRight.lineTo(0,peak); frontRight.lineTo(halfWidth,eave); frontRight.closePath();
  const entrance=new THREE.Mesh(new THREE.ShapeGeometry(frontLeft),fabric); entrance.position.z=-halfLength-.012; entrance.castShadow=true;
  const entranceRight=new THREE.Mesh(new THREE.ShapeGeometry(frontRight),fabric); entranceRight.position.z=-halfLength-.014; entranceRight.castShadow=true;
  const darkInterior=new THREE.Mesh(new THREE.ShapeGeometry(backShape),inner); darkInterior.position.z=-halfLength+.04; group.add(darkInterior);
  const fabricMeshes=[roofLeft,roofRight,back,entrance,entranceRight];
  const fabricGeometries=fabricMeshes.map(mesh=>{mesh.updateMatrix();const geometry=mesh.geometry;geometry.applyMatrix4(mesh.matrix);geometry.computeVertexNormals();return geometry;});
  const joinedFabric=mergeGeometries(fabricGeometries,false)!;fabricGeometries.forEach(geometry=>geometry.dispose());
  const canopy=new THREE.Mesh(joinedFabric,fabric);canopy.castShadow=true;canopy.receiveShadow=true;group.add(canopy);
  const bedding=new THREE.Mesh(new THREE.PlaneGeometry(halfWidth*1.72,halfLength*1.82),new THREE.MeshStandardMaterial({color:'#70593f',roughness:1,side:THREE.DoubleSide}));
  bedding.rotation.x=-Math.PI/2; bedding.position.set(0,.025,0); group.add(bedding);
  const poleGeometry=new THREE.CylinderGeometry(1,1,1,7), poles=new THREE.InstancedMesh(poleGeometry,wood,7), ropes=new THREE.InstancedMesh(poleGeometry,ropeMat,6);
  const up=new THREE.Vector3(0,1,0),direction=new THREE.Vector3(),dummy=new THREE.Object3D();let poleCount=0,ropeCount=0;
  const stick=(a:THREE.Vector3,b:THREE.Vector3,r:number,kind:'pole'|'rope'):void=>{
    direction.copy(b).sub(a);const length=direction.length();dummy.position.copy(a).add(b).multiplyScalar(.5);
    dummy.quaternion.setFromUnitVectors(up,direction.normalize());dummy.scale.set(r,length,r);dummy.updateMatrix();
    if(kind==='pole')poles.setMatrixAt(poleCount++,dummy.matrix);else ropes.setMatrixAt(ropeCount++,dummy.matrix);
  };
  stick(new THREE.Vector3(0,peak-.04,-halfLength),new THREE.Vector3(0,peak-.04,halfLength),.035*scale,'pole');
  for(const end of [-1,1]) stick(new THREE.Vector3(0,.08,end*halfLength),new THREE.Vector3(0,peak,end*halfLength),.045*scale,'pole');
  for(const side of [-1,1]) for(const end of [-1,1]) {
    const anchor=new THREE.Vector3(side*halfWidth,eave,end*halfLength*.87);
    const pegX=side*(halfWidth+1.15*scale),pegY=.11*scale,pegZ=end*(halfLength+1.05*scale);
    const pegA=new THREE.Vector3(pegX+side*.06*scale,-.05*scale,pegZ),pegB=new THREE.Vector3(pegX-side*.06*scale,.27*scale,pegZ);
    stick(pegA,pegB,.028*scale,'pole');
    const foot=new THREE.Vector3(pegX,pegY+.15*scale,pegZ); stick(anchor,foot,.012*scale,'rope');
  }
  // Reinforced canvas edges and tie loops make the shelter read as a working frontier tent.
  for(const side of [-1,1]) {
    stick(new THREE.Vector3(side*halfWidth,eave,-halfLength),new THREE.Vector3(side*halfWidth,eave,halfLength),.022*scale,'rope');
  }
  poles.count=poleCount;ropes.count=ropeCount;poles.instanceMatrix.needsUpdate=true;ropes.instanceMatrix.needsUpdate=true;
  poles.castShadow=true;poles.receiveShadow=true;ropes.frustumCulled=false;group.add(poles,ropes);
  group.traverse(object=>{if(object instanceof THREE.Mesh){object.receiveShadow=true;}});
}

export function buildSettlement(scene: THREE.Scene, refs: WorldRefs, _design: InteriorDesign): SettlementCollisionData {
  const colliders: SettlementCollisionData = {
    seats: [],
    surfaces: [],
    walls: [],
    interiors: [],
    workers: [],
  };

  // Cinderwash is built from native Three.js geometry so the town is complete
  // even when optional downloaded GLB scenes are unavailable.
  // Keep the hotel first: main.ts uses its interior for the upstairs room.
  const town = [
    { x: -18, z: -27, width: 18, depth: 14, title: 'HOTEL', height: 6.2, twoFloor: true },
    { x: -43, z: -27, width: 16, depth: 13, title: 'BANK', height: 5.8 },
    { x: 8, z: -27, width: 17, depth: 14, title: 'SALOON', height: 6.0 },
    { x: 34, z: -27, width: 15, depth: 13, title: 'SHERIFF', height: 5.6 },
    { x: 59, z: -27, width: 16, depth: 14, title: 'DRY GOODS', height: 5.5 },
    { x: 86, z: -27, width: 18, depth: 16, title: 'STABLES', height: 5.5 },
    { x: 112, z: -27, width: 15, depth: 13, title: 'TELEGRAPH', height: 5.4 },
  ] as const;
  for (const building of town) {
    const result = addBuilding(scene, building.x, building.z, building.width, building.depth,
      building.title, colliders.seats, colliders.surfaces, building.height, 'twoFloor' in building && building.twoFloor);
    colliders.walls.push(...result.walls);
    colliders.interiors.push(result.interior);
  }

  addBoard(scene, refs);
  const boardLamp = new THREE.PointLight('#ffc777', 7.5, 28, 2);
  boardLamp.position.set(refs.boardPosition.x, 4.1 + heightAt(refs.boardPosition.x, refs.boardPosition.z + 2), refs.boardPosition.z + 2);
  boardLamp.userData.performanceBudgeted = true;
  scene.add(boardLamp);

  const campX = refs.campPosition.x;
  const campZ = refs.campPosition.z;
  for (const tent of WILLOW_CAMP_TENTS) {
    addTent(scene, campX + tent.offsetX, campZ + tent.offsetZ, tent.color, tent.scale);
  }
  outdoorLantern(scene, campX - 9, heightAt(campX - 9, campZ + 1) + 2.7, campZ + 1, 5.8, 22);
  outdoorLantern(scene, campX + 12, heightAt(campX + 12, campZ + 5) + 2.7, campZ + 5, 5.8, 22);
  const fire = new THREE.Group();
  fire.position.set(campX + 4, 0.25 + heightAt(campX + 4, campZ - 10), campZ - 10);
  const fireStones=new THREE.DodecahedronGeometry(1,0), stoneMaterial=new THREE.MeshStandardMaterial({color:'#5f554b',roughness:1,flatShading:true});
  const stoneRing=new THREE.InstancedMesh(fireStones,stoneMaterial,18),stoneDummy=new THREE.Object3D();
  for(let i=0;i<18;i++) {
    const angle=i/18*Math.PI*2, radius=1.13+Math.sin(i*2.7)*.08;
    stoneDummy.position.set(Math.cos(angle)*radius,.13+(i%3)*.018,Math.sin(angle)*radius);
    stoneDummy.scale.set(.17+(i%4)*.022,.12+(i%3)*.02,.15+(i%2)*.035); stoneDummy.rotation.set(i*.31,i*.7,i*.18);stoneDummy.updateMatrix();stoneRing.setMatrixAt(i,stoneDummy.matrix);
  }
  stoneRing.castShadow=true;stoneRing.receiveShadow=true;stoneRing.instanceMatrix.needsUpdate=true;fire.add(stoneRing);
  const charredLog = new THREE.MeshStandardMaterial({ color: '#30241c', roughness: 0.94 });
  const logWood=new THREE.MeshStandardMaterial({color:'#493322',roughness:1});
  const logGeometry=new THREE.CylinderGeometry(.115,.15,1.82,9,3),logs=new THREE.InstancedMesh(logGeometry,charredLog,3);
  const logEnds=new THREE.InstancedMesh(new THREE.CylinderGeometry(.10,.12,.015,9),logWood,3);
  for (const [i,yaw] of [-.78,.78,Math.PI/2].entries()) {
    stoneDummy.position.set(i===2?.16:0,.28,i===2?-.16:0);stoneDummy.rotation.set(.05,yaw,Math.PI/2);stoneDummy.scale.setScalar(1);stoneDummy.updateMatrix();logs.setMatrixAt(i,stoneDummy.matrix);
    stoneDummy.position.x+=.91;stoneDummy.updateMatrix();logEnds.setMatrixAt(i,stoneDummy.matrix);
  }
  logs.castShadow=true;logs.receiveShadow=true;logs.instanceMatrix.needsUpdate=true;logEnds.instanceMatrix.needsUpdate=true;fire.add(logs,logEnds);
  const flameGeometry=(width:number,height:number):THREE.BufferGeometry=>{
    const radii=[.12,.38,.68,.9,1,.87,.68,.42,.19,0], sides=10,positions:number[]=[],indices:number[]=[];
    for(let ring=0;ring<radii.length;ring++) for(let side=0;side<sides;side++) {
      const angle=side/sides*Math.PI*2,t=ring/(radii.length-1),radius=radii[ring]!*width;
      positions.push(Math.cos(angle)*radius+Math.sin(t*5.7)*width*.2,t*height,Math.sin(angle)*radius+Math.cos(t*4.2)*width*.12);
      if(ring<radii.length-1){const a=ring*sides+side,b=ring*sides+(side+1)%sides;indices.push(a,b,a+sides,b,b+sides,a+sides);}
    }
    const geometry=new THREE.BufferGeometry();geometry.setIndex(indices);geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.computeVertexNormals();return geometry;
  };
  const flameMats=['#e33e18','#ff6b18','#ff9d22','#ffd34d'].map(color=>new THREE.MeshBasicMaterial({color,transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,toneMapped:false}));
  const flames:THREE.Mesh[]=[];
  for(let i=0;i<9;i++) {
    const size=.29+(i%4)*.055,height=.9+(i%5)*.18,material=flameMats[i%flameMats.length]!;
    const tongue=new THREE.Mesh(flameGeometry(size,height),material);
    tongue.position.set(Math.sin(i*4.2)*.22,.42+(i%3)*.06,Math.cos(i*3.4)*.20);
    tongue.userData.baseX=tongue.position.x;tongue.userData.seed=i*1.71;tongue.scale.set(.8,1,.75);fire.add(tongue);flames.push(tongue);
  }
  const smokeCanvas=document.createElement('canvas');smokeCanvas.width=smokeCanvas.height=128;
  const smokeCtx=smokeCanvas.getContext('2d')!,smokeGradient=smokeCtx.createRadialGradient(64,64,3,64,64,62);
  smokeGradient.addColorStop(0,'rgba(220,207,188,.34)');smokeGradient.addColorStop(.35,'rgba(160,149,138,.22)');smokeGradient.addColorStop(1,'rgba(95,88,82,0)');
  smokeCtx.fillStyle=smokeGradient;smokeCtx.fillRect(0,0,128,128);
  const smokeTexture=new THREE.CanvasTexture(smokeCanvas);smokeTexture.colorSpace=THREE.SRGBColorSpace;
  const smokeSprites:THREE.Sprite[]=[];
  for(let i=0;i<7;i++) {
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:smokeTexture,color:'#72665d',transparent:true,opacity:.24,depthWrite:false,rotation:(i%3-1)*.2}));
    sprite.userData.seed=i/7;sprite.scale.set(.7,.9,1);fire.add(sprite);smokeSprites.push(sprite);
  }
  const emberCount=32, emberPositions=new Float32Array(emberCount*3), emberGeometry=new THREE.BufferGeometry();
  emberGeometry.setAttribute('position',new THREE.BufferAttribute(emberPositions,3).setUsage(THREE.DynamicDrawUsage));
  const sparks=new THREE.Points(emberGeometry,new THREE.PointsMaterial({color:'#ffbf58',size:.052,transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false,sizeAttenuation:true,toneMapped:false}));
  fire.add(sparks);
  scene.add(fire);
  const firelight = new THREE.PointLight('#ff8b36', 8.2, 25, 2);
  firelight.position.set(campX + 4, 1.7 + heightAt(campX + 4, campZ - 10), campZ - 10);
  scene.add(firelight);
  fire.userData.flicker = (time: number): void => {
    const pulse = 0.86 + Math.sin(time * 8) * 0.075 + Math.sin(time * 13) * 0.055;
    firelight.intensity = 8.2 * pulse;
    flames.forEach(flame => {
      const seed=flame.userData.seed as number;
      flame.scale.y=pulse*(.91+Math.sin(time*7.4+seed)*.14);
      flame.scale.x=.82+Math.sin(time*6.1+seed)*.1; flame.scale.z=.78+Math.cos(time*5.7+seed)*.09;
      flame.position.x=(flame.userData.baseX as number)+Math.sin(time*3.3+seed)*.055;
      flame.rotation.z=Math.sin(time*5+seed)*.12;
    });
    smokeSprites.forEach(sprite=>{
      const seed=sprite.userData.seed as number,travel=(time*.105+seed)%1;
      sprite.position.set(Math.sin(time*.65+seed*17)*(.12+travel*.48),1.12+travel*3.05,Math.cos(time*.58+seed*19)*(.12+travel*.4));
      sprite.scale.setScalar(.45+travel*1.8); (sprite.material as THREE.SpriteMaterial).opacity=.25*(1-travel*.8); sprite.visible=travel<.96;
    });
    const attribute=emberGeometry.getAttribute('position') as THREE.BufferAttribute;
    for(let i=0;i<emberCount;i++) {
      const seed=i/emberCount,travel=(time*.42+seed)%1;
      attribute.setXYZ(i,Math.sin(time*3.2+i*8.1)*(.16+travel*.42),.48+travel*2.35,Math.cos(time*2.7+i*5.3)*(.15+travel*.38));
    }
    attribute.needsUpdate=true; sparks.visible=Math.sin(time*13)>.08;
  };
  const campSign = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.5), new THREE.MeshBasicMaterial({ map: signTexture('WILLOW CAMP', 8 / 1.5), toneMapped: false }));
  campSign.position.set(campX + 3, 4.2 + heightAt(campX + 3, campZ + 9), campZ + 9);
  campSign.rotation.y = -0.3;
  scene.add(campSign);

  return colliders;
}

const settlementTicks = new WeakMap<THREE.Scene, Array<(time: number) => void>>();
export function tickSettlement(scene: THREE.Scene, time: number): void {
  let ticks = settlementTicks.get(scene);
  if (!ticks) {
    ticks = [];
    for (const child of scene.children) {
      const flicker = child.userData.flicker as ((value: number) => void) | undefined;
      if (flicker) ticks.push(flicker);
    }
    settlementTicks.set(scene, ticks);
  }
  for (const tick of ticks) tick(time);
}

