import * as THREE from 'three';
import type { Actor } from './characters';
import { setCivilianSeated } from './characters';

const legPose: Array<[string, THREE.Vector3, number]> = [
  // The rig's hip and knee hinge around local X. Rotating around Y had been
  // splaying the thighs sideways, which made every seated pose look sprawled.
  ['rp_nathan_animated_003_walking_upperleg_l_074', new THREE.Vector3(1, 0, 0), -1.02],
  ['rp_nathan_animated_003_walking_lowerleg_l_075', new THREE.Vector3(1, 0, 0), 1.18],
  ['rp_nathan_animated_003_walking_foot_l_076', new THREE.Vector3(1, 0, 0), -0.12],
  ['rp_nathan_animated_003_walking_upperleg_r_081', new THREE.Vector3(1, 0, 0), -1.02],
  ['rp_nathan_animated_003_walking_lowerleg_r_082', new THREE.Vector3(1, 0, 0), 1.18],
  ['rp_nathan_animated_003_walking_foot_r_083', new THREE.Vector3(1, 0, 0), -0.12],
];

const bones = new WeakMap<Actor, Array<THREE.Object3D | undefined>>();

const seatRotation = new THREE.Quaternion();
export function setSeatedPose(actor: Actor, seated: boolean, weight = 1): void {
  if (setCivilianSeated(actor, seated)) return;
  // The walk cycle may be paused partway through a step on the exact frame
  // the player sits. Restore the captured neutral pose first so the torso and
  // arms do not remain frozen in a walking swing above the chair.
  for (const [name, rest] of actor.poseRest) {
    const bone = actor.model.getObjectByName(name);
    if (bone) bone.quaternion.copy(rest);
  }
  let actorBones = bones.get(actor);
  if (!actorBones) {
    actorBones = legPose.map(([name]) => actor.model.getObjectByName(name));
    bones.set(actor, actorBones);
  }
  for (let i = 0; i < legPose.length; i++) {
    const [name, axis, angle] = legPose[i]!;
    const bone = actorBones[i];
    const rest = actor.poseRest.get(name);
    if (!bone || !rest) continue;
    bone.quaternion.copy(rest);
    if (seated) bone.quaternion.multiply(seatRotation.setFromAxisAngle(axis, angle * weight));
  }
}
