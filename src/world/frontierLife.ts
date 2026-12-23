import * as THREE from 'three';
import { advanceActor, createTownsperson, type Actor, type ActorModel } from '../entities/characters';
import type { WorldRefs } from '../types';

export type Allegiance = 'neutral' | 'law' | 'outlaw';
export type FrontierProgress = { allegiance: Allegiance; bankJob: number };

export class FrontierLife {
  readonly progress: FrontierProgress;
  private readonly contacts: THREE.Vector3[];
  private readonly bankTarget: THREE.Vector3;
  private readonly bankMarker: THREE.Group;
  private readonly crews: Array<{ actors: Actor[]; bags: THREE.Mesh[]; start: THREE.Vector3; end: THREE.Vector3; via?: THREE.Vector3; train: boolean }> = [];
  private time = 0;

  constructor(private readonly scene: THREE.Scene, private readonly world: WorldRefs, saved?: Partial<FrontierProgress>) {
    this.progress = {
      allegiance: saved?.allegiance === 'law' || saved?.allegiance === 'outlaw' ? saved.allegiance : 'neutral',
      bankJob: Number.isInteger(saved?.bankJob) && Number(saved?.bankJob) >= 0 && Number(saved?.bankJob) <= 3 ? Number(saved?.bankJob) : 0,
    };
    const point = (x: number, z: number, y = world.terrainHeight(x, z)): THREE.Vector3 => new THREE.Vector3(x, y, z);
    this.contacts = [point(27, -23), point(-77, 49)];
    this.bankTarget = point(-34, -53.5);
    this.contacts.forEach(p => this.marker(p, '#d4ae69'));
    this.bankMarker = this.marker(this.bankTarget, '#90c6a0');
    this.bankMarker.visible = this.progress.bankJob === 1;
  }

  private marker(position: THREE.Vector3, color: string): THREE.Group {
    const group = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.78 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.025, 5, 20), material);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.08;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), material); gem.position.y = 2.15;
    group.position.copy(position); group.add(ring, gem); this.scene.add(group);
    return group;
  }

  spawn(model: ActorModel): void {
    for (let i = 0; i < this.contacts.length; i++) {
      const contact = createTownsperson(model, this.contacts[i]!, i === 0 ? '#394e61' : '#694031', 0.32 + i * 0.4);
      contact.root.position.z -= 0.75;
      contact.root.rotation.y = i === 0 ? 0.3 : -0.4;
      advanceActor(contact, 0.3, false, false);
      this.scene.add(contact.root);
    }
    const ground = (x: number, z: number, lift = 0): THREE.Vector3 => new THREE.Vector3(x, this.world.terrainHeight(x, z) + lift, z);
    const routes: Array<[THREE.Vector3, THREE.Vector3, boolean, THREE.Vector3?]> = [
      [ground(-39, -43), ground(-34, -53.5), false, ground(-31, -46.1)],
      [ground(-106.5, 10), ground(-111.2, 7), true],
    ];
    for (const [start, end, train, via] of routes) {
      const actors: Actor[] = [];
      const bags: THREE.Mesh[] = [];
      for (let i = 0; i < 3; i++) {
        const actor = createTownsperson(model, start, ['#553b32', '#453e38', '#674a39'][i]!, 0.21 + i * 0.23);
        actor.root.visible = false; this.scene.add(actor.root); actors.push(actor);
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.3, 0.13), new THREE.MeshStandardMaterial({ color: '#73503a', roughness: 0.9 }));
        bag.position.set(0.29, 0.84, -0.12); bag.visible = false; actor.root.add(bag); bags.push(bag);
      }
      this.crews.push({ actors, bags, start, end, train, via });
    }
  }

  nearby(p: THREE.Vector3): 'contact' | 'bank' | undefined {
    const near = (v: THREE.Vector3, radius: number): boolean => Math.abs(p.y - v.y) < 1.6 && Math.hypot(p.x - v.x, p.z - v.z) < radius;
    if (this.progress.bankJob === 1 && near(this.bankTarget, 1.8)) return 'bank';
    if (this.contacts.some(c => near(c, 1.65))) return 'contact';
    for (const crew of this.crews) for (const actor of crew.actors) {
      if (actor.root.visible && near(actor.root.position, 1.6)) return 'contact';
    }
    return undefined;
  }

  choose(allegiance: Allegiance): void { this.progress.allegiance = allegiance; }
  startBankJob(): void { if (this.progress.allegiance !== 'neutral' && this.progress.bankJob === 0) this.progress.bankJob = 1; this.bankMarker.visible = this.progress.bankJob === 1; }
  collectBankJob(): void { if (this.progress.bankJob === 1) this.progress.bankJob = 2; this.bankMarker.visible = false; }
  finishBankJob(): boolean {
    if (this.progress.bankJob !== 2) return false;
    this.progress.bankJob = 3; return true;
  }

  tick(delta: number, stationTime: number, platformY: number): void {
    if (delta <= 0) return;
    this.time += delta;
    for (const crew of this.crews) {
      const phase = crew.train ? (stationTime < 0 ? -1 : stationTime % 21) : this.time % 180;
      const active = crew.train ? phase >= 0 && phase < 18 : phase < 55;
      const travel = !active ? 0 : crew.train ? Math.min(1, phase / 6, (18 - phase) / 6) : Math.min(1, phase / 18, (55 - phase) / 18);
      const t = travel * travel * (3 - 2 * travel);
      for (let i = 0; i < crew.actors.length; i++) {
        const actor = crew.actors[i]!;
        actor.root.visible = active;
        crew.bags[i]!.visible = active && phase >= (crew.train ? 9 : 30);
        if (!active) continue;
        if (crew.via) {
          if (t < 0.5) actor.root.position.copy(crew.start).lerp(crew.via, t * 2);
          else actor.root.position.copy(crew.via).lerp(crew.end, (t - 0.5) * 2);
        } else actor.root.position.copy(crew.start).lerp(crew.end, t);
        if (crew.train) actor.root.position.y = platformY;
        actor.root.position.x += (i - 1) * 0.7;
        actor.root.position.z += (i - 1) * 0.85;
        const from = crew.via && t >= 0.5 ? crew.via : crew.start;
        const to = crew.via && t < 0.5 ? crew.via : crew.end;
        actor.root.rotation.y = Math.atan2(to.x - from.x, to.z - from.z) + (phase > (crew.train ? 9 : 27.5) ? Math.PI : 0);
        advanceActor(actor, delta, travel > 0 && travel < 1, false, 0.65);
      }
    }
  }
}
