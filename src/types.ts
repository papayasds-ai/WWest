import type * as THREE from 'three';

export interface SeatSpot {
  position: THREE.Vector3;
  yaw: number;
}

export interface PlayerStats {
  health: number;
  stamina: number;
  focus: number;
  cash: number;
  ammo: number;
  reserve: number;
  honor: number;
  wanted: number;
  bountyAccepted: boolean;
  bountyPaid: boolean;
  kills: number;
  weapon: number;
}

export interface Enemy {
  root: THREE.Group;
  mixer?: THREE.AnimationMixer;
  action?: THREE.AnimationAction;
  currentAction?: THREE.AnimationAction;
  health: number;
  dead: boolean;
  cooldown: number;
  bounty: boolean;
  seed: number;
}

export interface InputState {
  readonly keys: Set<string>;
  readonly mouse: { left: boolean; right: boolean };
  cameraYaw: number;
  cameraPitch: number;
  locked: boolean;
  deadEye: boolean;
  eagleEye: boolean;
}

export interface GameElements {
  hud: HTMLElement;
  titleScreen: HTMLElement;
  pauseScreen: HTMLElement;
  mapScreen: HTMLElement;
  prompt: HTMLElement;
  promptText: HTMLElement;
  message: HTMLElement;
  objective: HTMLElement;
  crosshair: HTMLElement;
  ammo: HTMLElement;
  money: HTMLElement;
  healthFill: HTMLElement;
  staminaFill: HTMLElement;
  focusFill: HTMLElement;
  wanted: HTMLElement;
  mapPlayer: HTMLElement;
  bigMapPlayer: HTMLElement;
}

export interface WorldRefs {
  scene: THREE.Scene;
  terrainHeight(x: number, z: number): number;
  boardPosition: THREE.Vector3;
  horsePosition: THREE.Vector3;
  campPosition: THREE.Vector3;
  canyonPosition: THREE.Vector3;
  clockTime: number;
}
