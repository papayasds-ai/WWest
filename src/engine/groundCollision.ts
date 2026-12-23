import * as THREE from 'three';
import type { GroundCollider } from '../world/settlement';

/** Signed distance from a point to an axis-aligned rectangle. */
function rectDistance(x: number, z: number, minX: number, maxX: number, minZ: number, maxZ: number): number {
  const dx = Math.max(minX - x, 0, x - maxX), dz = Math.max(minZ - z, 0, z - maxZ);
  if (dx || dz) return Math.hypot(dx, dz);
  return -Math.min(x - minX, maxX - x, z - minZ, maxZ - z);
}

/** Permit an actor already touching a solid to move out of it. */
export function canExitRect(x: number, z: number, nx: number, nz: number, radius: number, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  const end = rectDistance(nx, nz, minX, maxX, minZ, maxZ);
  if (end >= radius) return true;
  const start = rectDistance(x, z, minX, maxX, minZ, maxZ);
  return start < radius && end > start + 0.00001;
}

/** Spatially indexed, swept circle collision with sliding and overlap recovery. */
export class GroundCollision {
  private readonly cells = new Map<number, GroundCollider[]>();
  private readonly point = new THREE.Vector2();
  private static readonly cellSize = 16;
  private key(x: number, z: number): number { return (Math.floor(x / 16) + 8192) * 16384 + Math.floor(z / 16) + 8192; }

  constructor(walls: readonly GroundCollider[]) {
    for (const wall of walls) this.add(wall);
  }

  /** Register a building collider that was streamed into the world later. */
  add(wall: GroundCollider): void {
    const size = GroundCollision.cellSize;
    for (let x = Math.floor((wall.minX - 1.1) / size); x <= Math.floor((wall.maxX + 1.1) / size); x++) {
      for (let z = Math.floor((wall.minZ - 1.1) / size); z <= Math.floor((wall.maxZ + 1.1) / size); z++) {
        const key = (x + 8192) * 16384 + z + 8192;
        const cell = this.cells.get(key);
        if (cell) cell.push(wall); else this.cells.set(key, [wall]);
      }
    }
  }

  private overlaps(wall: GroundCollider, y: number): boolean {
    return wall.enabled !== false
      && (wall.minY === undefined || y >= wall.minY)
      && (wall.maxY === undefined || y <= wall.maxY + 0.05);
  }

  private separate(x: number, z: number, radius: number, y: number, out: THREE.Vector2): boolean {
    for (let pass = 0; pass < 8; pass++) {
      const walls = this.cells.get(this.key(x, z));
      let moved = false;
      if (walls) for (const wall of walls) {
        if (!this.overlaps(wall, y)) continue;
        const cx = THREE.MathUtils.clamp(x, wall.minX, wall.maxX), cz = THREE.MathUtils.clamp(z, wall.minZ, wall.maxZ);
        const dx = x - cx, dz = z - cz, distance = Math.hypot(dx, dz);
        if (distance >= radius) continue;
        if (distance > 0.00001) {
          const push = (radius + 0.001 - distance) / distance;
          x += dx * push; z += dz * push;
        } else {
          const left = x - wall.minX, right = wall.maxX - x, back = z - wall.minZ, front = wall.maxZ - z;
          const nearest = Math.min(left, right, back, front);
          if (nearest === left) x = wall.minX - radius - 0.001;
          else if (nearest === right) x = wall.maxX + radius + 0.001;
          else if (nearest === back) z = wall.minZ - radius - 0.001;
          else z = wall.maxZ + radius + 0.001;
        }
        moved = true;
      }
      if (!moved) { out.set(x, z); return true; }
    }
    out.set(x, z);
    return false;
  }

  resolve(x: number, z: number, nx: number, nz: number, radius: number, y: number, out: THREE.Vector2): THREE.Vector2 {
    const dx = nx - x, dz = nz - z;
    if (!this.separate(x, z, radius, y, this.point)) {
      // Recover from a spawn or teleport inside overlapping walls.
      let found = false;
      for (let r = 0.25; r <= 4 && !found; r += 0.25) for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const tx = x + Math.cos(angle) * r, tz = z + Math.sin(angle) * r;
        if (this.separate(tx, tz, radius, y, this.point) && Math.hypot(this.point.x - tx, this.point.y - tz) < 0.01) { found = true; break; }
      }
      if (!found) return out.set(x, z);
    }
    x = this.point.x; z = this.point.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (radius * 0.45)));
    for (let i = 0; i < steps; i++) {
      if (!this.separate(x + dx / steps, z + dz / steps, radius, y, this.point)) break;
      x = this.point.x; z = this.point.y;
    }
    return out.set(x, z);
  }
}
