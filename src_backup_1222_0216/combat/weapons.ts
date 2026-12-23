import * as THREE from 'three';

export interface WeaponSpec {
  name: string;
  mag: number;
  reserve: number;
  damage: number;
  cooldown: number;
  color: string;
  scoped?: boolean;
}

export const WEAPONS: WeaponSpec[] = [
  { name: 'Cinder .45', mag: 6, reserve: 36, damage: 54, cooldown: 0.42, color: '#ffc674' },
  { name: 'Northstar Repeater', mag: 8, reserve: 48, damage: 40, cooldown: 0.23, color: '#f8b866' },
  { name: 'Coach Gun', mag: 2, reserve: 20, damage: 83, cooldown: 0.88, color: '#ffd18a' },
  { name: 'Dual Revolvers', mag: 12, reserve: 48, damage: 44, cooldown: 0.28, color: '#f3b86d' },
  { name: 'Rolling Block', mag: 1, reserve: 12, damage: 150, cooldown: 1.15, color: '#ffe0a1' },
  { name: 'Hunting Bow', mag: 1, reserve: 20, damage: 72, cooldown: 0.72, color: '#d5d597' },
  { name: 'Dynamite', mag: 1, reserve: 6, damage: 125, cooldown: 1.4, color: '#ff8a45' },
  { name: 'Sniper Rifle', mag: 1, reserve: 18, damage: 190, cooldown: 1.35, color: '#ffe8bb', scoped: true },
];

export function createMuzzleFlash(scene: THREE.Scene, position: THREE.Vector3, direction: THREE.Vector3, color: string): void {
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }));
  flash.position.copy(position).addScaledVector(direction, 0.7);
  scene.add(flash);
  const light = new THREE.PointLight(color, 14, 10, 2);
  light.position.copy(flash.position);
  scene.add(light);
  window.setTimeout(() => {
    scene.remove(flash, light);
    flash.geometry.dispose();
    (flash.material as THREE.Material).dispose();
  }, 70);
}

export function createImpact(scene: THREE.Scene, position: THREE.Vector3, color = '#ffd087'): void {
  const ring = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 5), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }));
  ring.position.copy(position);
  scene.add(ring);
  window.setTimeout(() => {
    scene.remove(ring);
    ring.geometry.dispose();
    (ring.material as THREE.Material).dispose();
  }, 180);
}

let soundContext: AudioContext | undefined;

function getSoundContext(): AudioContext {
  soundContext ??= new window.AudioContext();
  if (soundContext.state === 'suspended') void soundContext.resume();
  return soundContext;
}

export function makeGunshot(weaponSlot = 0, canyonEcho = 0.2): void {
  try {
    const context = getSoundContext();
    const now = context.currentTime;
    const crack = [104, 74, 48][weaponSlot] ?? 82;
    const decay = [0.13, 0.19, 0.29][weaponSlot] ?? 0.16;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * decay * 1.35), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / samples.length, weaponSlot === 2 ? 2 : 3);
    const noise = context.createBufferSource();
    const noiseGain = context.createGain();
    const bodyFilter = context.createBiquadFilter();
    bodyFilter.type = 'lowpass'; bodyFilter.frequency.value = weaponSlot === 2 ? 2100 : 3400;
    noise.buffer = buffer;
    noiseGain.gain.setValueAtTime(weaponSlot === 2 ? 0.48 : 0.32, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + decay);
    noise.connect(bodyFilter).connect(noiseGain);
    noiseGain.connect(context.destination);
    if (canyonEcho > 0.01) {
      const echo = context.createDelay(1.2);
      const echoGain = context.createGain();
      const echoFilter = context.createBiquadFilter();
      echo.delayTime.value = 0.17 + canyonEcho * 0.29;
      echoGain.gain.value = Math.min(0.28, canyonEcho * 0.26);
      echoFilter.type = 'lowpass'; echoFilter.frequency.value = 1150;
      noiseGain.connect(echo).connect(echoFilter).connect(echoGain).connect(context.destination);
    }
    oscillator.type = 'sawtooth';
    oscillator.frequency.setValueAtTime(crack, now);
    oscillator.frequency.exponentialRampToValueAtTime(crack * 0.36, now + decay);
    gain.gain.setValueAtTime(weaponSlot === 2 ? 0.38 : 0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + decay);
    oscillator.connect(gain).connect(context.destination);
    noise.start();
    oscillator.start();
    oscillator.stop(now + decay);
  } catch {
    // Browser audio can be unavailable until a user gesture; the game remains playable.
  }
}

export function makeReloadSound(weaponSlot = 0): void {
  try {
    const context = getSoundContext();
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const filter = context.createBiquadFilter();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(weaponSlot === 2 ? 960 : 1420, now);
    oscillator.frequency.exponentialRampToValueAtTime(weaponSlot === 2 ? 340 : 490, now + 0.11);
    filter.type = 'bandpass'; filter.frequency.value = 1750; filter.Q.value = 3.8;
    gain.gain.setValueAtTime(0.085, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    oscillator.connect(filter).connect(gain).connect(context.destination);
    oscillator.start(now); oscillator.stop(now + 0.14);
  } catch {
    // Browsers may disable Web Audio; the game stays playable without sound.
  }
}
