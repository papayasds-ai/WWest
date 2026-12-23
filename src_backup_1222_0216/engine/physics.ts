import * as CANNON from 'cannon-es';
import * as THREE from 'three';

export interface BulletBody {
  body: CANNON.Body;
  visual: THREE.Mesh;
  age: number;
}

export class PhysicsWorld {
  readonly world: CANNON.World;
  private readonly ground: CANNON.Body;
  readonly bullets: BulletBody[] = [];

  constructor() {
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -16, 0) });
    this.world.broadphase = new CANNON.NaiveBroadphase();
    const solver = new CANNON.GSSolver();
    solver.iterations = 8;
    this.world.solver = solver;
    this.world.defaultContactMaterial.friction = 0.72;
    this.ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane(), material: new CANNON.Material('frontier-ground') });
    this.ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.ground);
  }

  fire(start: THREE.Vector3, direction: THREE.Vector3, color: string): void {
    const body = new CANNON.Body({ mass: 0.015, shape: new CANNON.Sphere(0.055), linearDamping: 0.01 });
    body.position.set(start.x, start.y, start.z);
    body.velocity.set(direction.x * 125, direction.y * 125, direction.z * 125);
    body.collisionFilterGroup = 2;
    body.collisionFilterMask = 1;
    this.world.addBody(body);
    const visual = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), new THREE.MeshBasicMaterial({ color }));
    visual.position.copy(start);
    this.bullets.push({ body, visual, age: 0 });
    this.scene?.add(visual);
  }

  private scene?: THREE.Scene;

  attach(scene: THREE.Scene): void {
    this.scene = scene;
  }

  step(delta: number): void {
    const fixed = 1 / 60;
    this.world.step(fixed, Math.min(delta, 0.05), 3);
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const bullet = this.bullets[i]!;
      bullet.age += delta;
      bullet.visual.position.set(bullet.body.position.x, bullet.body.position.y, bullet.body.position.z);
      if (bullet.age > 0.55 || bullet.body.position.y < -2) {
        this.world.removeBody(bullet.body);
        this.scene?.remove(bullet.visual);
        bullet.visual.geometry.dispose();
        (bullet.visual.material as THREE.Material).dispose();
        this.bullets.splice(i, 1);
      }
    }
  }
}
