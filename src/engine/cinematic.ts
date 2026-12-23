import * as THREE from 'three';

export class Cinematic {
  private readonly overlay = document.createElement('div');
  private readonly title = document.createElement('strong');
  private readonly caption = document.createElement('span');
  private readonly anchor = new THREE.Vector3();
  private readonly initial = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private orbitAngle = 0;
  private orbitRadius = 3;
  private lines: string[] = [];
  private secondShot = false;
  private elapsed = 0;
  active = false;

  constructor() {
    this.overlay.className = 'cinematic';
    const top = document.createElement('div'); top.className = 'cinematic-bar top';
    const bottom = document.createElement('div'); bottom.className = 'cinematic-bar bottom';
    const text = document.createElement('div'); text.className = 'cinematic-text';
    const skip = document.createElement('small'); skip.textContent = 'SPACE / ESC · SKIP';
    text.append(this.title, this.caption, skip);
    this.overlay.append(top, bottom, text);
    document.body.appendChild(this.overlay);
  }

  play(title: string, caption: string, position: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
    this.title.textContent = title; this.caption.textContent = caption;
    this.lines = caption.split(/(?<=[.!?])\s+/).filter(Boolean);
    this.secondShot = false;
    this.anchor.copy(position); this.initial.copy(camera.position);
    const dx = camera.position.x - position.x, dz = camera.position.z - position.z;
    this.orbitAngle = Math.atan2(dz, dx);
    this.orbitRadius = THREE.MathUtils.clamp(Math.hypot(dx, dz), 2.1, 4.8);
    this.elapsed = 0; this.active = true;
    this.overlay.classList.add('active');
  }

  skip(): void { this.active = false; this.overlay.classList.remove('active'); }

  tick(delta: number, camera: THREE.PerspectiveCamera): void {
    this.elapsed += delta;
    const t = Math.min(1, this.elapsed / 5.2);
    const second = t >= 0.5;
    const shot = second ? (t - 0.5) * 2 : t * 2;
    const ease = shot * shot * (3 - 2 * shot);
    const angle = this.orbitAngle + (second ? 0.9 + ease * 0.38 : ease * 0.55);
    const radius = second ? 2.2 + (1 - ease) * 0.55 : this.orbitRadius + 0.35 * Math.sin(Math.PI * shot);
    this.desired.set(Math.cos(angle) * radius, second ? 1.5 : 1.7, Math.sin(angle) * radius).add(this.anchor);
    if (second) camera.position.copy(this.desired);
    else {
      const blend = Math.min(1, shot * 4);
      camera.position.copy(this.initial).lerp(this.desired, blend * blend * (3 - 2 * blend));
    }
    if (second && !this.secondShot) {
      this.secondShot = true;
      this.caption.textContent = this.lines.slice(1).join(' ') || this.lines[0] || '';
    } else if (!second && this.lines.length) this.caption.textContent = this.lines[0]!;
    this.look.copy(this.anchor); this.look.y += second ? 1.35 : 1.12;
    camera.lookAt(this.look);
    if (t >= 1) this.skip();
  }
}
