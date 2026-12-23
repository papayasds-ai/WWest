import * as THREE from 'three';
import type { Actor } from './characters';

const strokes = new WeakMap<Actor, Array<{ bone: THREE.Object3D; rest: THREE.Quaternion; side: number; leg: boolean }>>();
const rotation = new THREE.Quaternion();
const axis = new THREE.Vector3(1, 0, 0);
const active = new WeakSet<Actor>();

/** Apply a slow alternating stroke after the locomotion mixer has updated. */
export function swimStroke(actor: Actor, time: number, swimming: boolean, blend = 1): void {
  if (!swimming) {
    if (active.has(actor)) {
      for (const { bone, rest } of strokes.get(actor) ?? []) bone.quaternion.copy(rest);
      active.delete(actor);
    }
    return;
  }
  let bones = strokes.get(actor);
  if (!bones) {
    bones = [];
    for (const [name, side, leg] of [
      ['rp_nathan_animated_003_walking_upperarm_l_024', 1, false],
      ['rp_nathan_animated_003_walking_upperarm_r_049', -1, false],
      ['rp_nathan_animated_003_walking_upperleg_l_074', 1, true],
      ['rp_nathan_animated_003_walking_upperleg_r_081', -1, true],
    ] as const) {
      const bone = actor.model.getObjectByName(name), rest = actor.poseRest.get(name);
      if (bone && rest) bones.push({ bone, rest, side, leg });
    }
    strokes.set(actor, bones);
  }
  active.add(actor);
  for (const { bone, rest, side, leg } of bones) {
    const angle = (leg ? Math.sin(time * 7) * side * 0.28 : Math.sin(time * 3.2) * side * 0.85 - 0.45) * blend;
    bone.quaternion.copy(rest).multiply(rotation.setFromAxisAngle(axis, angle));
  }
}
