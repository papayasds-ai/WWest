import * as THREE from 'three';

type BudgetedLight = { light: THREE.PointLight; range: number };

/** Render nearby lights through a fixed pool to keep shader variants stable. */
export class PointLightBudget {
  private readonly lights: BudgetedLight[] = [];
  private readonly pool: THREE.PointLight[] = [];
  private readonly lightPosition = new THREE.Vector3();
  private readonly lastPlayerPosition = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  private readonly nearest: BudgetedLight[] = [];
  private readonly scores: number[] = [];
  private elapsed = 1;

  constructor(scene: THREE.Scene, private readonly maximum = 4) {
    scene.traverse((object) => {
      if (!(object instanceof THREE.PointLight)) return;
      this.lights.push({ light: object, range: Math.max(1, object.distance) });
      object.visible = false;
    });
    for (let i = 0; i < maximum; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 1, 2);
      scene.add(light);
      this.pool.push(light);
    }
  }

  update(position: THREE.Vector3, delta: number): void {
    this.elapsed += delta;
    if (this.elapsed < 0.2 && position.distanceToSquared(this.lastPlayerPosition) < 9) return;
    this.elapsed = 0;
    this.lastPlayerPosition.copy(position);

    this.nearest.length = 0;
    this.scores.length = 0;
    for (const entry of this.lights) {
      const { light, range } = entry;
      if (light.intensity <= 0) continue;
      light.getWorldPosition(this.lightPosition);
      const distanceSq = this.lightPosition.distanceToSquared(position);
      if (distanceSq > range * range) continue;
      const score = distanceSq / (range * range);
      let i = 0;
      while (i < this.scores.length && this.scores[i]! <= score) i++;
      if (i >= this.maximum) continue;
      this.scores.splice(i, 0, score);
      this.nearest.splice(i, 0, entry);
      if (this.nearest.length > this.maximum) { this.nearest.pop(); this.scores.pop(); }
    }
    for (let i = 0; i < this.pool.length; i++) {
      const light = this.pool[i]!, source = this.nearest[i]?.light;
      if (!source) { light.intensity = 0; continue; }
      source.getWorldPosition(light.position);
      light.color.copy(source.color);
      light.intensity = source.intensity;
      light.distance = source.distance;
      light.decay = source.decay;
    }
  }
}
