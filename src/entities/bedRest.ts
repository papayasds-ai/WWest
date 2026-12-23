import * as THREE from 'three';
import type { Actor } from './characters';
import { advanceActor } from './characters';
import { setSeatedPose } from './seating';

const ease = (t: number): number => { const x = THREE.MathUtils.clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const rotation = new THREE.Euler(0, 0, 0, 'YXZ');
const up = new THREE.Vector3(0, 1, 0);
const lyingRotation = new THREE.Quaternion().setFromEuler(rotation.set(-Math.PI / 2, 0, 0, 'YXZ'));
const sittingRotation = new THREE.Quaternion().setFromEuler(rotation.set(0, Math.PI / 2, 0, 'YXZ'));

export class BedRest {
  private readonly bed = new THREE.Vector3();
  private readonly start = new THREE.Vector3();
  private readonly startRotation = new THREE.Quaternion();
  private readonly entry = new THREE.Vector3();
  private readonly exit = new THREE.Vector3();
  private readonly restStart = new THREE.Vector3();
  private readonly restStartRotation = new THREE.Quaternion();
  private readonly entryRotation = new THREE.Quaternion();
  private readonly targetLyingRotation = new THREE.Quaternion();
  private readonly targetSittingRotation = new THREE.Quaternion();
  private readonly standingRotation = new THREE.Quaternion();
  private readonly exitRotation = new THREE.Quaternion();
  private readonly yawRotation = new THREE.Quaternion();
  private readonly lying = new THREE.Vector3();
  private readonly sitting = new THREE.Vector3();
  private readonly standing = new THREE.Vector3();
  private readonly cameraPosition = new THREE.Vector3();
  private readonly cameraTarget = new THREE.Vector3();
  private readonly cameraOffset = new THREE.Vector3();
  private readonly exitCameraOffset = new THREE.Vector3();
  private readonly cameraDesired = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly overlay = document.createElement('div');
  private readonly top = document.createElement('div');
  private readonly bottom = document.createElement('div');
  private readonly caption = document.createElement('div');
  private readonly captionTitle = document.createElement('strong');
  private readonly captionLine = document.createElement('span');
  private elapsed = 0;
  private entryDuration = 0;
  private exitDuration = 0;
  private advanced = false;
  private entered = true;
  private campRest = false;
  active = false;

  constructor() {
    this.overlay.className = 'bed-rest-overlay';
    this.top.className = 'bed-rest-lid top';
    this.bottom.className = 'bed-rest-lid bottom';
    this.caption.className = 'bed-rest-caption';
    this.captionTitle.className = 'bed-rest-title';
    this.caption.append(this.captionTitle, this.captionLine);
    this.overlay.append(this.caption, this.top, this.bottom);
    document.body.appendChild(this.overlay);
  }

  startRest(actor: Actor, bed: THREE.Vector3): void {
    this.begin(actor, bed);
  }

  startCampRest(actor: Actor, entry: THREE.Vector3, bed: THREE.Vector3, exit: THREE.Vector3): void {
    this.begin(actor, bed, entry, exit);
  }

  private begin(actor: Actor, bed: THREE.Vector3, entry?: THREE.Vector3, exit?: THREE.Vector3): void {
    this.bed.copy(bed);
    this.start.copy(actor.root.position);
    this.startRotation.copy(actor.root.quaternion);
    this.entryDuration = 0;
    this.exitDuration = 0;
    this.cameraOffset.set(0, 2.2, 4.4);
    this.exitCameraOffset.set(0, 2.2, 4.4);
    this.campRest = entry !== undefined && exit !== undefined;
    this.entered = !this.campRest;
    this.restStart.copy(this.start);
    this.restStartRotation.copy(this.startRotation);
    this.targetLyingRotation.copy(lyingRotation);
    this.targetSittingRotation.copy(sittingRotation);
    this.standingRotation.copy(sittingRotation);

    this.lying.set(bed.x, bed.y + 0.76, bed.z + 0.86);
    this.sitting.set(bed.x + 0.48, bed.y - 0.28, bed.z);
    this.standing.set(bed.x + 1.12, bed.y, bed.z);
    this.cameraPosition.set(bed.x + 1.65, bed.y + 1.55, bed.z + 1.65);
    this.cameraTarget.set(bed.x, bed.y + 0.85, bed.z - 0.15);

    if (this.campRest && entry && exit) {
      this.entry.copy(entry);
      this.exit.copy(exit);
      this.sitting.y = bed.y - 0.025;
      this.standing.y = bed.y - 0.025;
      this.cameraPosition.set(bed.x + 0.55, bed.y + 1.45, bed.z + 1.25);
      this.cameraTarget.set(bed.x, bed.y + 0.85, bed.z - 0.15);
      this.direction.set(entry.x - this.start.x, 0, entry.z - this.start.z);
      const distance = this.direction.length();
      if (distance > 0.45) {
        this.direction.divideScalar(distance);
        this.entryDuration = THREE.MathUtils.clamp(distance / 2.6, 0.85, 3.5);
        this.entryRotation.setFromAxisAngle(up, Math.atan2(this.direction.x, this.direction.z));
        this.cameraOffset.set(-this.direction.x * 4.4, 2.2, -this.direction.z * 4.4);
      } else {
        this.entryDuration = 0;
        this.entryRotation.copy(this.startRotation);
        this.cameraOffset.set(0, 2.2, 4.4);
      }
      this.restStart.copy(entry);
      this.restStartRotation.copy(this.entryRotation);
      this.yawRotation.copy(this.entryRotation);
      this.targetLyingRotation.copy(this.yawRotation).multiply(lyingRotation);
      this.targetSittingRotation.copy(this.yawRotation).multiply(sittingRotation);
      this.standingRotation.copy(this.targetSittingRotation);
      this.direction.set(exit.x - this.standing.x, 0, exit.z - this.standing.z);
      const exitDistance = this.direction.length();
      this.exitRotation.copy(this.targetSittingRotation);
      if (exitDistance > 0.05) {
        this.direction.divideScalar(exitDistance);
        this.exitRotation.setFromAxisAngle(up, Math.atan2(this.direction.x, this.direction.z));
        this.exitDuration = THREE.MathUtils.clamp(exitDistance / 2.5, 0.8, 1.8);
        this.exitCameraOffset.set(-this.direction.x * 4.4, 2.2, -this.direction.z * 4.4);
      }
      this.captionTitle.textContent = 'WILLOW CAMP · TURNING IN';
      this.captionLine.textContent = 'He ducks through the canvas doorway and settles onto his bedroll.';
      this.caption.style.display = 'grid';
    } else {
      actor.mixer.stopAllAction();
      if (actor.currentAction) {
        actor.currentAction.reset().play();
        actor.currentAction.time = 0;
        actor.mixer.update(0);
        actor.currentAction.paused = true;
      }
      this.caption.style.display = 'none';
    }

    this.elapsed = 0;
    this.advanced = false;
    this.active = true;
    this.overlay.style.display = 'block';
  }

  tick(actor: Actor, delta: number, camera: THREE.PerspectiveCamera): { advance: boolean; finished: boolean } {
    this.elapsed += delta;
    const t = this.elapsed;
    const root = actor.root;

    if (this.campRest && !this.entered && t < this.entryDuration) {
      const k = ease(t / this.entryDuration);
      root.position.copy(this.start).lerp(this.entry, k);
      root.quaternion.copy(this.startRotation).slerp(this.entryRotation, k);
      advanceActor(actor, delta, true, false, 1.1);
      this.cameraDesired.copy(root.position).add(this.cameraOffset);
      camera.position.lerp(this.cameraDesired, 1 - Math.exp(-delta * 5));
      this.target.copy(root.position); this.target.y += 1.12;
      camera.lookAt(this.target);
      this.top.style.transform = 'scaleY(.18)';
      this.bottom.style.transform = 'scaleY(.18)';
      this.caption.style.opacity = '1';
      return { advance: false, finished: false };
    }

    if (this.campRest && !this.entered) {
      root.position.copy(this.entry);
      root.quaternion.copy(this.entryRotation);
      this.entered = true;
    }

    const sleepTime = Math.max(0, t - this.entryDuration);
    if (this.campRest) advanceActor(actor, delta, false, false);
    if (sleepTime < 1.25) {
      const k = ease(sleepTime / 1.25);
      root.position.copy(this.restStart).lerp(this.lying, k);
      root.quaternion.copy(this.restStartRotation).slerp(this.targetLyingRotation, k);
    } else if (sleepTime < 4.5) {
      root.position.copy(this.lying);
      root.quaternion.copy(this.targetLyingRotation);
    } else if (sleepTime < 5.5) {
      const k = ease(sleepTime - 4.5);
      root.position.copy(this.lying).lerp(this.sitting, k);
      root.quaternion.copy(this.targetLyingRotation).slerp(this.targetSittingRotation, k);
      setSeatedPose(actor, true, k);
    } else if (sleepTime < 6.6) {
      const k = ease((sleepTime - 5.5) / 1.1);
      root.position.copy(this.sitting).lerp(this.standing, k);
      root.quaternion.copy(this.targetSittingRotation);
      setSeatedPose(actor, true, 1 - k);
    }

    actor.model.visible = true;
    camera.position.lerp(this.cameraPosition, 1 - Math.exp(-delta * 5));
    this.target.copy(this.cameraTarget);
    if (sleepTime > 4.5) {
      const rise = ease((sleepTime - 4.5) / 2.1);
      this.target.x += rise * 0.7;
      this.target.y += rise * 0.35;
    }
    camera.lookAt(this.target);

    const dark = ease((sleepTime - 1.8) / 0.55);
    const open = ease((sleepTime - 3.3) / 1.2);
    const lid = dark * (1 - open);
    const letterbox = this.campRest ? 0.18 : 0;
    const lidScale = Math.max(lid, letterbox);
    this.top.style.transform = `scaleY(${lidScale})`;
    this.bottom.style.transform = `scaleY(${lidScale})`;
    this.caption.style.opacity = this.campRest ? String(1 - lid) : '0';
    if (this.campRest && sleepTime >= 3.3) {
      this.captionTitle.textContent = 'SIX HOURS LATER';
      this.captionLine.textContent = 'He wakes, gathers himself, and steps back outside.';
    }

    const advance = sleepTime >= 2.4 && !this.advanced;
    if (advance) this.advanced = true;
    if (sleepTime < 6.6) return { advance, finished: false };

    if (this.campRest && sleepTime < 6.6 + this.exitDuration) {
      const k = ease((sleepTime - 6.6) / this.exitDuration);
      root.position.copy(this.standing).lerp(this.exit, k);
      root.quaternion.copy(this.standingRotation).slerp(this.exitRotation, k);
      setSeatedPose(actor, false);
      advanceActor(actor, delta, true, false, 1.1);
      this.cameraDesired.copy(root.position).add(this.exitCameraOffset);
      camera.position.lerp(this.cameraDesired, 1 - Math.exp(-delta * 5));
      this.target.copy(root.position); this.target.y += 1.12;
      camera.lookAt(this.target);
      return { advance, finished: false };
    }

    setSeatedPose(actor, false);
    if (!this.campRest && actor.currentAction) { actor.currentAction.paused = false; actor.currentAction.enabled = false; }
    root.position.copy(this.campRest ? this.exit : this.standing);
    root.quaternion.copy(this.campRest ? this.exitRotation : this.targetSittingRotation);
    this.caption.style.opacity = '0';
    this.overlay.style.display = 'none';
    this.active = false;
    return { advance, finished: true };
  }
}
