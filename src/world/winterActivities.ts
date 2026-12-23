import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { heightAt } from './terrain';
import { biomeAt } from './landscape';
import { configureWolfSledGait } from './wildlife';

export type WinterRide = 'snowboard' | 'wolf-sled';
export type WinterPrompt = { kind: WinterRide | 'winter-dismount'; label: string; distance: number };

const snowMat = new THREE.MeshStandardMaterial({ color: '#dce8e9', roughness: .94 });
const darkWood = new THREE.MeshStandardMaterial({ color: '#493629', roughness: .9 });
const leather = new THREE.MeshStandardMaterial({ color: '#6c4631', roughness: .85 });
const brass = new THREE.MeshStandardMaterial({ color: '#b59457', metalness: .45, roughness: .45 });
const redCloth = new THREE.MeshStandardMaterial({ color: '#9d3f35', roughness: .9, side: THREE.DoubleSide });
const blueCloth = new THREE.MeshStandardMaterial({ color: '#456679', roughness: .9, side: THREE.DoubleSide });

export class WinterActivities {
  readonly snowboardStation = new THREE.Vector3(169, heightAt(169, -186), -186);
  readonly sledStation = new THREE.Vector3(198, heightAt(198, -194), -194);
  private readonly board = new THREE.Group();
  private readonly sled = new THREE.Group();
  private readonly snowflakes: THREE.Points;
  private readonly flakes: Float32Array;
  private readonly flakeVelocities: Float32Array;
  private readonly wolfMixers: THREE.AnimationMixer[] = [];
  private readonly wolfMotion: Array<{ value: number }> = [];
  private readonly wolfPhase: Array<{ value: number }> = [];
  private readonly sledTeam: THREE.Object3D[] = [];
  private readonly gaitTime = { value: 0 };
  private ride: WinterRide | null = null;
  private heading = Math.PI;
  private speed = 0;
  private jumpHeight = 0;
  private jumpVelocity = 0;
  private jumpReady = true;
  private turnLean = 0;
  private teamSize = 6;

  constructor(private readonly scene: THREE.Scene) {
    this.buildStations();
    this.buildBoard();
    this.buildSled();
    this.sled.position.set(this.sledStation.x, this.sledStation.y, this.sledStation.z);
    this.flakes = new Float32Array(260 * 3);
    this.flakeVelocities = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) {
      this.flakes[i * 3] = (Math.random() - .5) * 48;
      this.flakes[i * 3 + 1] = Math.random() * 22;
      this.flakes[i * 3 + 2] = (Math.random() - .5) * 48;
      this.flakeVelocities[i * 3] = .2 + Math.random() * .55;
      this.flakeVelocities[i * 3 + 1] = 1.2 + Math.random() * 1.4;
      this.flakeVelocities[i * 3 + 2] = .2 + Math.random() * .55;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.flakes, 3));
    const material = new THREE.PointsMaterial({ color: '#f4fbff', size: .09, transparent: true, opacity: .68, depthWrite: false, sizeAttenuation: true });
    this.snowflakes = new THREE.Points(geometry, material);
    this.snowflakes.frustumCulled = false;
    this.snowflakes.visible = false;
    this.scene.add(this.snowflakes);
    void this.loadSledWolves();
  }

  get active(): boolean { return this.ride !== null; }
  get currentRide(): WinterRide | null { return this.ride; }
  get currentSpeed(): number { return this.speed; }

  nearby(position: THREE.Vector3): WinterPrompt | undefined {
    if (this.ride) return { kind: 'winter-dismount', label: this.ride === 'snowboard' ? 'Step off the snowboard' : 'Dismount the wolf sled', distance: 0 };
    const boardDistance = Math.hypot(position.x - this.snowboardStation.x, position.z - this.snowboardStation.z);
    const sledDistance = Math.hypot(position.x - this.sledStation.x, position.z - this.sledStation.z);
    if (boardDistance < 4.6 && boardDistance < sledDistance) return { kind: 'snowboard', label: 'Take the snowboard · W downhill · A/D steer · Space jump', distance: boardDistance };
    if (sledDistance < 4.8) return { kind: 'wolf-sled', label: 'Ride the wolf sled · W accelerate · A/D steer · Space jump · T team size', distance: sledDistance };
    return undefined;
  }

  toggleSledTeam(): number {
    this.teamSize = this.teamSize === 6 ? 8 : 6;
    for (let i = 0; i < this.sledTeam.length; i++) this.sledTeam[i]!.visible = i < this.teamSize;
    return this.teamSize;
  }

  interact(kind: WinterRide | 'winter-dismount', player: THREE.Object3D): boolean {
    if (kind === 'winter-dismount') {
      if (!this.ride) return false;
      const direction = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
      player.position.x += direction.x * 1.4;
      player.position.z += direction.z * 1.4;
      player.position.y = heightAt(player.position.x, player.position.z);
      this.ride = null;
      this.speed = 0;
      this.jumpHeight = this.jumpVelocity = 0;
      this.board.visible = false;
      this.sled.position.set(this.sledStation.x, this.sledStation.y, this.sledStation.z);
      this.sled.rotation.set(0, Math.PI, 0);
      this.sled.visible = true;
      player.rotation.x = 0;
      player.rotation.z = 0;
      return true;
    }
    if (this.ride) return false;
    this.ride = kind;
    const station = kind === 'snowboard' ? this.snowboardStation : this.sledStation;
    player.position.set(station.x, heightAt(station.x, station.z) + (kind === 'wolf-sled' ? .65 : 0), station.z);
    this.heading = Math.PI;
    this.speed = 0;
    this.jumpHeight = this.jumpVelocity = 0;
    this.board.visible = kind === 'snowboard';
    this.sled.position.set(player.position.x, player.position.y, player.position.z);
    this.sled.visible = kind === 'wolf-sled';
    return true;
  }

  tick(delta: number, player: THREE.Object3D, keys: Set<string>, cameraYaw: { value: number }, time: number): boolean {
    if (!this.ride) return false;
    if (delta <= 0) return true;
    const dt = Math.min(delta, .05);
    const steering = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
    const braking = keys.has('s') || keys.has('arrowdown');
    const accelerating = keys.has('w') || keys.has('arrowup');
    const sledFactor = this.ride === 'wolf-sled' ? .76 : 1;
    this.heading += steering * dt * (.55 + Math.min(1, this.speed / 13)) * sledFactor;
    const downhill = this.ride === 'snowboard' ? 2.4 : 1.1;
    const push = accelerating ? (this.ride === 'snowboard' ? 8.5 : 5.8) : downhill;
    this.speed += push * dt;
    if (braking) this.speed -= dt * (this.ride === 'snowboard' ? 12 : 8);
    if (!accelerating && !braking) this.speed -= dt * (this.ride === 'snowboard' ? 1.4 : .85);
    this.speed = THREE.MathUtils.clamp(this.speed, 0, this.ride === 'snowboard' ? 23 : 14);

    const forwardX = Math.sin(this.heading), forwardZ = Math.cos(this.heading);
    const oldX = player.position.x, oldZ = player.position.z;
    let nextX = oldX + forwardX * this.speed * dt;
    let nextZ = oldZ + forwardZ * this.speed * dt;
    // Keep the activity on the compact marked alpine run and inside the map.
    if (nextZ < -225 || nextZ > -150 || Math.abs(nextX) > 220) {
      this.heading += Math.PI * .65;
      nextX = oldX;
      nextZ = oldZ;
      this.speed *= .45;
    }
    const ground = heightAt(nextX, nextZ);
    const oldGround = heightAt(oldX, oldZ);
    const slope = THREE.MathUtils.clamp((oldGround - ground) / Math.max(.1, this.speed * dt), -.4, .7);
    this.speed = THREE.MathUtils.clamp(this.speed + Math.max(0, slope) * dt * 7, 0, this.ride === 'snowboard' ? 23 : 14);

    const jumping = keys.has(' ');
    if (!jumping) this.jumpReady = true;
    else if (this.jumpReady && this.jumpHeight <= 0.015) {
      this.jumpVelocity = this.ride === 'snowboard' ? 5.4 : 3.8;
      this.jumpReady = false;
    }
    this.jumpVelocity -= 13.5 * dt;
    this.jumpHeight = Math.max(0, this.jumpHeight + this.jumpVelocity * dt);
    if (this.jumpHeight === 0) this.jumpVelocity = 0;

    player.position.set(nextX, ground + this.jumpHeight + (this.ride === 'wolf-sled' ? .65 : 0), nextZ);
    player.rotation.y = this.heading;
    cameraYaw.value = this.heading - Math.PI;
    this.turnLean = THREE.MathUtils.damp(this.turnLean, -steering * Math.min(.32, this.speed * .018), 8, dt);
    player.rotation.z = this.turnLean;
    player.rotation.x = this.ride === 'snowboard' ? .16 + Math.min(.16, this.speed * .008) : 0;
    this.board.rotation.set(0, 0, this.turnLean * .45);
    if (this.ride === 'wolf-sled') this.animateSled(time, accelerating, braking);
    return true;
  }

  updateEnvironment(delta: number, focus: THREE.Vector3): void {
    const inSnow = biomeAt(focus.x, focus.z) === 'snow';
    this.snowflakes.visible = inSnow;
    if (!inSnow) return;
    this.snowflakes.position.set(focus.x, heightAt(focus.x, focus.z) - 1, focus.z);
    const position = this.snowflakes.geometry.getAttribute('position') as THREE.BufferAttribute;
    const dt = Math.min(delta, .05);
    for (let i = 0; i < this.flakes.length; i += 3) {
      this.flakes[i] = (this.flakes[i]! + this.flakeVelocities[i]! * dt + 24) % 48 - 24;
      this.flakes[i + 1] = this.flakes[i + 1]! - this.flakeVelocities[i + 1]! * dt;
      this.flakes[i + 2] = (this.flakes[i + 2]! + this.flakeVelocities[i + 2]! * dt + 24) % 48 - 24;
      if (this.flakes[i + 1]! < 0) this.flakes[i + 1] = 18 + Math.random() * 5;
    }
    position.needsUpdate = true;
  }

  private buildStations(): void {
    const makePost = (x: number, z: number): void => {
      const base = heightAt(x, z);
      const pole = new THREE.Mesh(new THREE.BoxGeometry(.12, 2.1, .12), darkWood);
      pole.position.set(x, base + 1.05, z); pole.castShadow = true; this.scene.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(.68, .44), redCloth);
      flag.position.set(x + .39, base + 1.8, z); flag.rotation.y = -.25; this.scene.add(flag);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(.32, .12, .32), snowMat);
      foot.position.set(x, base + .06, z); this.scene.add(foot);
    };
    // Alternating markers make the run visible from the upper ridge and at ground level.
    for (let i = 0; i < 8; i++) makePost(169 + (i % 2) * 3, -181 - i * 5);
    this.buildBoardRack(this.snowboardStation);
    this.buildTrailheadSign(this.sledStation);
  }

  private buildBoardRack(origin: THREE.Vector3): void {
    const group = new THREE.Group();
    const wood = new THREE.Mesh(new THREE.BoxGeometry(1.8, .12, .12), darkWood); wood.position.y = .82; group.add(wood);
    for (const x of [-.78, .78]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(.12, .85, .12), darkWood); leg.position.set(x, .43, 0); group.add(leg); }
    for (let i = 0; i < 3; i++) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(.22, 1.55, .055), i === 1 ? redCloth : blueCloth);
      board.position.set(-.48 + i * .48, 1.58, 0); board.rotation.x = -.05; group.add(board);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6), brass); tip.position.set(-.48 + i * .48, 2.36, 0); group.add(tip);
    }
    group.position.set(origin.x, origin.y, origin.z - 2.2);
    group.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.scene.add(group);
    this.addLabel('SNOWBOARD RUN', origin.x, origin.y + 2.5, origin.z - 2.2, '#6d3f31');
  }

  private buildTrailheadSign(origin: THREE.Vector3): void {
    const post = new THREE.Mesh(new THREE.BoxGeometry(.16, 2.4, .16), darkWood);
    post.position.set(origin.x - 2.2, origin.y + 1.2, origin.z - 1.3); post.castShadow = true; this.scene.add(post);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.8, .72, .16), leather);
    plank.position.set(origin.x - 1.15, origin.y + 2.1, origin.z - 1.3); plank.castShadow = true; this.scene.add(plank);
    this.addLabel('FROSTFANG WOLF SLED', origin.x - 1.15, origin.y + 2.1, origin.z - 1.2, '#f3e9d4');
  }

  private addLabel(text: string, x: number, y: number, z: number, color: string): void {
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 96;
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#453528'; ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = '#c7a86b'; ctx.lineWidth = 5; ctx.strokeRect(4, 4, 504, 88);
    ctx.fillStyle = color; ctx.font = 'bold 32px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 49, 476);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, .6), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }));
    sign.position.set(x, y, z); this.scene.add(sign);
  }

  private buildBoard(): void {
    const shape = new THREE.Shape();
    shape.moveTo(-.22, -1.08); shape.quadraticCurveTo(-.37, -1.04, -.36, -.82); shape.lineTo(-.36, .78);
    shape.quadraticCurveTo(-.34, 1.1, 0, 1.16); shape.quadraticCurveTo(.34, 1.1, .36, .78); shape.lineTo(.36, -.82);
    shape.quadraticCurveTo(.37, -1.04, .22, -1.08); shape.quadraticCurveTo(0, -1.13, -.22, -1.08);
    const board = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: .055, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: .035, bevelThickness: .025 }), redCloth);
    board.rotation.x = -Math.PI / 2; board.position.y = .06; board.position.z = .12; this.board.add(board);
    for (const z of [-.35, .42]) {
      const binding = new THREE.Mesh(new THREE.BoxGeometry(.42, .12, .26), leather); binding.position.set(0, .13, z); this.board.add(binding);
    }
    this.board.visible = false;
    this.board.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
    // It is kept in world space and follows the player in the main loop.
    this.scene.add(this.board);
  }

  private buildSled(): void {
    const runner = (x: number): void => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(.12, .16, 3.1), brass); rail.position.set(x, .18, -1.15); this.sled.add(rail);
      const upturn = new THREE.Mesh(new THREE.TorusGeometry(.18, .06, 6, 10, Math.PI), brass);
      upturn.position.set(x, .35, .44); upturn.rotation.x = Math.PI / 2; this.sled.add(upturn);
    };
    runner(-.52); runner(.52);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.35, .16, 1.7), darkWood); bed.position.set(0, .72, -1.18); this.sled.add(bed);
    for (const x of [-.59, .59]) for (const z of [-1.88, -.48]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(.09, .76, .09), leather); post.position.set(x, 1.08, z); this.sled.add(post);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.06, .14, .5), leather); seat.position.set(0, .84, -.25); this.sled.add(seat);
    for (const x of [-.52, .52]) {
      const trace = new THREE.Mesh(new THREE.BoxGeometry(.07, .07, 2.8), leather); trace.position.set(x, .55, 1.55); this.sled.add(trace);
    }
    this.sled.visible = true;
    this.sled.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.scene.add(this.sled);
  }

  private async loadSledWolves(): Promise<void> {
    try {
      const gltf = await new GLTFLoader().loadAsync('/models/wildlife/wolf.glb');
      const bounds = new THREE.Box3().setFromObject(gltf.scene), size = bounds.getSize(new THREE.Vector3());
      const scale = .92 / Math.max(.01, size.y);
      const points = [
        [-.67, 1.45], [.67, 1.45], [-.67, 2.5], [.67, 2.5], [-.67, 3.55], [.67, 3.55],
        [-.67, 4.6], [.67, 4.6],
      ];
      for (const [index, point] of points.entries()) {
        const root = new THREE.Group();
        const wolf = clone(gltf.scene);
        wolf.position.set(-bounds.getCenter(new THREE.Vector3()).x * scale, -bounds.min.y * scale, -bounds.getCenter(new THREE.Vector3()).z * scale);
        wolf.scale.setScalar(scale); wolf.rotation.y = 0;
        const motion = { value: 0 }, phase = { value: index * Math.PI * .72 };
        configureWolfSledGait(wolf, this.gaitTime, motion, phase);
        this.wolfMotion.push(motion); this.wolfPhase.push(phase);
        root.add(wolf); root.position.set(point[0]!, .04, point[1]!);
        root.rotation.y = (index % 2 ? .025 : -.025);
        root.visible = index < this.teamSize;
        this.sledTeam.push(root);
        root.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = false; o.receiveShadow = true; } });
        this.sled.add(root);
        if (gltf.animations.length) {
          const mixer = new THREE.AnimationMixer(wolf);
          const clip = gltf.animations.find(a => /walk|run|trot|move/i.test(a.name)) ?? gltf.animations[0]!;
          mixer.clipAction(clip).play();
          this.wolfMixers.push(mixer);
        }
      }
    } catch (error) {
      console.error('The bundled wolf model could not be loaded for the Frostfang sled.', error);
    }
  }

  private animateSled(time: number, accelerating: boolean, braking: boolean): void {
    this.gaitTime.value = time;
    for (const motion of this.wolfMotion) motion.value = this.speed > .35 ? THREE.MathUtils.clamp(this.speed / 5, .35, 2.2) : .05;
    for (const mixer of this.wolfMixers) mixer.update(.016 * (this.speed > .3 ? 1.15 : .12));
    this.sled.position.y = heightAt(this.sled.position.x, this.sled.position.z) + Math.sin(time * (accelerating ? 13 : 5)) * (braking ? .018 : .035);
    this.sled.rotation.x = braking ? -.04 : this.speed > 5 ? .025 : 0;
  }

  syncPlayer(player: THREE.Object3D): void {
    if (this.ride === 'snowboard') {
      this.board.position.set(player.position.x, heightAt(player.position.x, player.position.z) + this.jumpHeight, player.position.z);
      this.board.rotation.y = player.rotation.y;
    } else if (this.ride === 'wolf-sled') {
      this.sled.position.x = player.position.x;
      this.sled.position.y = player.position.y - .65;
      this.sled.position.z = player.position.z;
      this.sled.rotation.y = player.rotation.y;
    }
  }
}
