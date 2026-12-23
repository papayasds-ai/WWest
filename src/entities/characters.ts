import { addDrifterDetails } from './drifterDetails';
import { createWesternKit } from './westernKit';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import type { Enemy } from '../types';

export interface ActorModel {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  walkSpeed: number;
  playerAvatar?: ActorModel;
  customAvatar?: boolean;
  civilian?: ActorModel;
  crowdMale?: ActorModel;
  procedural?: boolean;
}

export interface Actor {
  root: THREE.Group;
  model: THREE.Group;
  mixer: THREE.AnimationMixer;
  idleAction?: THREE.AnimationAction;
  walkAction?: THREE.AnimationAction;
  runAction?: THREE.AnimationAction;
  currentAction?: THREE.AnimationAction;
  poseRest: Map<string, THREE.Quaternion>;
  idleFadeActive?: boolean;
  heldWeapon?: THREE.Group;
  mountedPose: boolean;
  aimingPose: boolean;
  gait?: CivilianGait;
}

type CivilianBone = { bone: THREE.Object3D; rest: THREE.Quaternion; world: THREE.Quaternion; inverse: THREE.Quaternion; side: number; part: 'arm' | 'thigh' | 'knee' | 'spine' | 'head' };
type CivilianGait = { bones: CivilianBone[]; phase: number; seated: boolean; motion: number; run: number };

function makeCivilianGait(model: THREE.Group): CivilianGait {
  model.updateMatrixWorld(true);
  const bones: CivilianBone[] = [];
  for (const side of [-1, 1]) for (const [suffix, part] of [
    ['Arm','arm'], ['UpLeg','thigh'], ['Leg','knee'],
  ] as const) {
    const bone = model.getObjectByName('mixamorig' + (side < 0 ? 'Right' : 'Left') + suffix);
    if (!bone) continue;
    const world = bone.getWorldQuaternion(new THREE.Quaternion());
    bones.push({ bone, rest: bone.quaternion.clone(), world, inverse: world.clone().invert(), side, part });
  }
  for (const [name,part] of [['mixamorigSpine','spine'],['mixamorigHead','head']] as const) {
    const bone=model.getObjectByName(name); if (!bone) continue;
    const world=bone.getWorldQuaternion(new THREE.Quaternion());
    bones.push({bone,rest:bone.quaternion.clone(),world,inverse:world.clone().invert(),side:0,part});
  }
  return { bones, phase: 0, seated: false, motion: 0, run: 0 };
}

const gaitEuler = new THREE.Euler();
const gaitRotation = new THREE.Quaternion();
const gaitLocal = new THREE.Quaternion();
function updateCivilianGait(gait: CivilianGait, dt: number, moving: boolean, running: boolean): void {
  gait.motion=THREE.MathUtils.damp(gait.motion,moving ? 1 : 0,10,dt);
  gait.run=THREE.MathUtils.damp(gait.run,running && moving ? 1 : 0,8,dt);
  gait.phase += dt * THREE.MathUtils.lerp(6.2,10,gait.run) * gait.motion;
  const swing=THREE.MathUtils.lerp(.42,.68,gait.run)*gait.motion;
  for (const joint of gait.bones) {
    const wave = Math.sin(gait.phase) * joint.side;
    let x = 0, y = 0, z = 0;
    if (joint.part === 'arm') { x = -wave * swing * .8 + .025 * Math.sin(gait.phase); z = -joint.side * 1.32; }
    else if (joint.part === 'thigh') x = gait.seated ? -.95 : wave * swing;
    else if (joint.part === 'knee') x = gait.seated ? 1.35 : Math.max(0, -wave) * swing * .85;
    else if (joint.part === 'spine') { x=.06*gait.run; y=Math.sin(gait.phase)*swing*.10; z=Math.cos(gait.phase)*swing*.035; }
    else { y=-Math.sin(gait.phase)*swing*.06; x=Math.sin(gait.phase*2)*swing*.025; }
    gaitRotation.setFromEuler(gaitEuler.set(x, y, z));
    gaitLocal.copy(joint.inverse).multiply(gaitRotation).multiply(joint.world);
    joint.bone.quaternion.copy(joint.rest).multiply(gaitLocal);
  }
}

export function setCivilianSeated(actor: Actor, seated: boolean): boolean {
  if (!actor.gait) return false;
  actor.gait.seated = seated;
  updateCivilianGait(actor.gait, 0, false, false);
  return true;
}

function tailorShirtTexture(model: THREE.Group): void {
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!(material instanceof THREE.MeshStandardMaterial) || !material.map) continue;
      const source = material.map;
      const image = source.image as CanvasImageSource & { width?: number; height?: number };
      const width = image.width ?? 0;
      const height = image.height ?? 0;
      if (!width || !height) continue;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) continue;
      try {
        context.drawImage(image, 0, 0, width, height);
        const data = context.getImageData(0, 0, width, height);
        for (let i = 0; i < data.data.length; i += 4) {
          const r = data.data[i]!;
          const g = data.data[i + 1]!;
          const b = data.data[i + 2]!;
          const pixel = i / 4;
          const atlasX = pixel % width;
          const atlasY = Math.floor(pixel / width);
          const shirtIsland = (atlasX > width * 0.21 && atlasX < width * 0.74 && atlasY < height * 0.48)
            || (atlasX < width * 0.83 && atlasX > width * 0.58 && atlasY > height * 0.27 && atlasY < height * 0.48)
            || (atlasX > width * 0.58 && atlasX < width * 0.92 && atlasY > height * 0.73 && atlasY < height * 0.93);
          const denimIsland = (atlasX < width * 0.3 && atlasY < height * 0.62)
            || (atlasX > width * 0.05 && atlasX < width * 0.78 && atlasY > height * 0.46);
          const shoeIsland = atlasX > width * 0.72 && atlasX < width * 0.91 && atlasY < height * 0.24;
          const luminance = (r + g + b) / 3;
          if (shirtIsland && luminance > 125 && Math.abs(r - g) < 32 && Math.abs(g - b) < 44) {
            const shade = luminance / 205;
            data.data[i] = Math.round(186 * shade);
            data.data[i + 1] = Math.round(157 * shade);
            data.data[i + 2] = Math.round(115 * shade);
          } else if (denimIsland && b > r * 1.13 && b > g * 1.03 && b < 185) {
            const shade = THREE.MathUtils.clamp(luminance / 108, 0.48, 1.2);
            data.data[i] = Math.round(96 * shade);
            data.data[i + 1] = Math.round(65 * shade);
            data.data[i + 2] = Math.round(39 * shade);
          } else if (shoeIsland && luminance < 180) {
            const shade = THREE.MathUtils.clamp(luminance / 120, 0.42, 1.25);
            data.data[i] = Math.round(91 * shade);
            data.data[i + 1] = Math.round(58 * shade);
            data.data[i + 2] = Math.round(34 * shade);
          }
        }
        context.putImageData(data, 0, 0);
        const cloth = new THREE.CanvasTexture(canvas);
        cloth.colorSpace = source.colorSpace;
        cloth.flipY = source.flipY;
        cloth.wrapS = source.wrapS;
        cloth.wrapT = source.wrapT;
        cloth.repeat.copy(source.repeat);
        cloth.offset.copy(source.offset);
        cloth.center.copy(source.center);
        cloth.rotation = source.rotation;
        cloth.needsUpdate = true;
        material.map = cloth;
        material.needsUpdate = true;
      } catch {
        // Keep the bundled original map if the browser cannot copy its image into canvas.
      }
    }
  });
}

// The player wears fitted wardrobe garments. Keep the base avatar as a skin
// underlayer so its baked white tee and blue jeans cannot show through them.
function skinUnderlayTexture(source: THREE.Texture): THREE.CanvasTexture {
  const cached=skinUnderlayTextures.get(source); if(cached) return cached;
  const image=source.image as CanvasImageSource & {width?:number;height?:number};
  const width=image.width??0,height=image.height??0;
  if(!width||!height) return source as THREE.CanvasTexture;
  const canvas=document.createElement('canvas'); canvas.width=width; canvas.height=height;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  if(!context) return source as THREE.CanvasTexture;
  try {
    context.drawImage(image,0,0,width,height);
    const pixels=context.getImageData(0,0,width,height);
    for(let i=0;i<pixels.data.length;i+=4) {
      const x=(i/4)%width,y=Math.floor(i/4/width);
      const r=pixels.data[i]!,g=pixels.data[i+1]!,b=pixels.data[i+2]!,luminance=(r+g+b)/3;
      const shirtIsland=(x>width*.21&&x<width*.74&&y<height*.48)
        ||(x<width*.83&&x>width*.58&&y>height*.27&&y<height*.48)
        ||(x>width*.58&&x<width*.92&&y>height*.73&&y<height*.93);
      const denimIsland=(x<width*.3&&y<height*.62)||(x>width*.05&&x<width*.78&&y>height*.46);
      const shirt=shirtIsland&&luminance>125&&Math.abs(r-g)<36&&Math.abs(g-b)<48;
      const denim=denimIsland&&b>r*1.12&&b>g*1.02&&b<190;
      if(shirt||denim) {
        const shade=THREE.MathUtils.clamp(luminance/(shirt?190:112),.72,1.12);
        pixels.data[i]=Math.round(181*shade);
        pixels.data[i+1]=Math.round(119*shade);
        pixels.data[i+2]=Math.round(94*shade);
      }
    }
    context.putImageData(pixels,0,0);
  } catch { return source as THREE.CanvasTexture; }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=source.colorSpace; texture.flipY=source.flipY; texture.wrapS=source.wrapS; texture.wrapT=source.wrapT;
  texture.repeat.copy(source.repeat); texture.offset.copy(source.offset); texture.center.copy(source.center); texture.rotation=source.rotation;
  texture.needsUpdate=true; skinUnderlayTextures.set(source,texture); return texture;
}

export async function loadActorModel(): Promise<ActorModel> {
  const loader = new GLTFLoader();
  loader.setPath('/models/nathan/');
  loader.setResourcePath('/models/nathan/');
  // Geometry and animation data are embedded together so the browser only
  // needs one model request; the base-color image remains a normal texture.
  const gltf = await loader.loadAsync('scene.glb');
  const model = gltf.scene;
  model.traverse(object=>{
    if(!(object instanceof THREE.Mesh)) return;
    const materials=Array.isArray(object.material)?object.material:[object.material];
    for(const material of materials) if(material.map) originalMaterialMaps.set(material,material.map);
  });
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const height = Math.max(0.01, bounds.max.y - bounds.min.y);
  model.scale.setScalar(1.82 / height);
  model.position.set(-((bounds.min.x + bounds.max.x) * 0.5) * model.scale.x, -bounds.min.y * model.scale.y, -((bounds.min.z + bounds.max.z) * 0.5) * model.scale.z);
  let walkSpeed = 2.3;
  for (const clip of gltf.animations) {
    for (const track of clip.tracks) {
      if (!track.name.includes('walking_root_01.position') || track.getValueSize() !== 3 || track.times.length < 2) continue;
      const last = (track.times.length - 1) * 3;
      const start = track.values[2]!, distance = track.values[last + 2]! - start;
      const duration = track.times[track.times.length - 1]! - track.times[0]!;
      if (duration > 0 && Math.abs(distance) > 0.01) {
        walkSpeed = Math.abs(distance) * model.scale.x / duration;
        for (let i = 0; i < track.times.length; i++) {
          const t = (track.times[i]! - track.times[0]!) / duration;
          track.values[i * 3 + 2] = track.values[i * 3 + 2]! - distance * t;
        }
      }
    }
  }
  tailorShirtTexture(model);
  model.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      // Keep the detailed character meshes out of the shadow map. The player
      // and nearby enemies opt back into casting shadows below.
      object.castShadow = false;
      object.receiveShadow = false;
      object.frustumCulled = true;
    }
  });
  let playerAvatar: ActorModel | undefined;
  try {
    const hero = await new GLTFLoader().loadAsync('/models/player/hero.glb');
    const scene = hero.scene;
    const playerAnimations = [...hero.animations];
    for (const [file, name] of [
      ['idle.glb', 'Idle'],
      ['walk.glb', 'Walk'],
      ['run.glb', 'Run'],
    ] as const) {
      const alreadyPresent = playerAnimations.some((clip) => clip.name.toLowerCase().includes(name.toLowerCase()));
      if (alreadyPresent) continue;
      try {
        const motion = await new GLTFLoader().loadAsync(`/models/player/${file}`);
        const clip = motion.animations[0];
        if (clip) {
          const namedClip = clip.clone();
          namedClip.name = name;
          playerAnimations.push(namedClip);
        }
      } catch {
        // Embedded animations remain usable when a separate motion file is absent.
      }
    }
    // The uploaded Mixamo clips contain root translation on the hips. Keep
    // vertical bounce, but remove horizontal root travel so locomotion follows
    // the game controller instead of sliding sideways or drifting off terrain.
    for (const clip of playerAnimations) for (const track of clip.tracks) {
      if (!/hips\.(position|translation)$/i.test(track.name) || track.getValueSize() !== 3 || track.times.length < 2) continue;
      const x = track.values[0]!, z = track.values[2]!;
      for (let i = 0; i < track.times.length; i++) {
        track.values[i * 3] = x;
        track.values[i * 3 + 2] = z;
      }
    }
    scene.updateMatrixWorld(true);
    const heroBounds = new THREE.Box3().setFromObject(scene);
    const heroScale = 1.72 / Math.max(0.01, heroBounds.max.y - heroBounds.min.y);
    scene.scale.setScalar(heroScale);
    scene.position.set(
      -(heroBounds.min.x + heroBounds.max.x) * 0.5 * heroScale,
      -heroBounds.min.y * heroScale,
      -(heroBounds.min.z + heroBounds.max.z) * 0.5 * heroScale,
    );
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = false;
        object.receiveShadow = false;
      }
    });
    playerAvatar = { scene, animations: playerAnimations, walkSpeed: 3.2, customAvatar: true };
  } catch {
    // No imported hero yet; keep the bundled cowboy as the active player.
  }
  // The rigged uploaded cowboy is the only animated town actor source in this
  // map. Don't load the old woman/crowd packs on startup; they caused the
  // unexpected civilian and added several large downloads.
  if (playerAvatar) return playerAvatar;
  const loadCrowd = async (url: string): Promise<ActorModel | undefined> => {
    try {
      const crowd = await new GLTFLoader().loadAsync(url);
      const scene = crowd.scene;
      scene.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(scene);
      const scale = 1.76 / Math.max(.01, bounds.max.y - bounds.min.y);
      scene.scale.setScalar(scale);
      scene.position.set(-(bounds.min.x + bounds.max.x) * .5 * scale, -bounds.min.y * scale, -(bounds.min.z + bounds.max.z) * .5 * scale);
      scene.traverse(object => { if (object instanceof THREE.Mesh) { object.castShadow = false; object.receiveShadow = false; } });
      const motion = crowd.animations.find(clip => clip.name.toLowerCase().includes('walk')) ?? crowd.animations[0];
      return { scene, animations: crowd.animations, walkSpeed: motion ? 2.15 : 2.0 };
    } catch (error) {
      console.warn(`Additional crowd model ${url} could not be loaded.`, error);
      return undefined;
    }
  };
  const crowdMale = await loadCrowd('/models/crowd/man_rigged.glb');
  return { scene: model, animations: gltf.animations, walkSpeed, playerAvatar, crowdMale };
}

function makeActor(template: ActorModel): Actor {
  const root = new THREE.Group();
  const model = cloneSkeleton(template.scene) as THREE.Group;
  root.add(model);
  const mixer = new THREE.AnimationMixer(model);
  if (template.procedural) {
    const gait = makeCivilianGait(model);
    updateCivilianGait(gait, 0, false, false);
    return { root, model, mixer, poseRest: new Map(), mountedPose: false, aimingPose: false, gait };
  }
  const fallbackClip = template.animations[0];
  const idleClip = template.animations.find((clip) => /idle|stand/i.test(clip.name));
  const walkClip = template.animations.find((clip) => clip.name.toLowerCase().includes('walk')) ?? fallbackClip;
  const runClip = template.animations.find((clip) => clip.name.toLowerCase().includes('run'));
  const idleAction = idleClip ? mixer.clipAction(idleClip) : undefined;
  const walkAction = walkClip ? mixer.clipAction(walkClip) : undefined;
  const runAction = runClip ? mixer.clipAction(runClip) : undefined;
  const first = idleAction ?? walkAction ?? runAction;
  first?.play();
  const poseBoneNames = [
    'rp_nathan_animated_003_walking_upperleg_l_074',
    'rp_nathan_animated_003_walking_lowerleg_l_075',
    'rp_nathan_animated_003_walking_foot_l_076',
    'rp_nathan_animated_003_walking_upperleg_r_081',
    'rp_nathan_animated_003_walking_lowerleg_r_082',
    'rp_nathan_animated_003_walking_foot_r_083',
    'rp_nathan_animated_003_walking_upperarm_l_024',
    'rp_nathan_animated_003_walking_lowerarm_l_025',
    'rp_nathan_animated_003_walking_upperarm_r_049',
    'rp_nathan_animated_003_walking_lowerarm_r_050',
    'rp_nathan_animated_003_walking_spine_01_03',
  ];
  const poseRest = new Map<string, THREE.Quaternion>();
  for (const name of poseBoneNames) {
    const bone = model.getObjectByName(name);
    if (bone) poseRest.set(name, bone.quaternion.clone());
  }
  return { root, model, mixer, idleAction, walkAction, runAction, currentAction: first, poseRest, mountedPose: false, aimingPose: false };
}

const idleSpines = new WeakMap<Actor, THREE.Object3D | undefined>();
const breathingActors = new WeakSet<Actor>();
const idleEuler = new THREE.Euler();
const idleRotation = new THREE.Quaternion();
const poseRotation = new THREE.Quaternion();
const jumpBones = new WeakMap<Actor, Array<{ bone: THREE.Object3D; rest: THREE.Quaternion; angle: number }>>();
const jumpAxis = new THREE.Vector3(1, 0, 0);
const jumpTarget = new THREE.Quaternion();
const jumpingActors = new WeakSet<Actor>();

export function setJumpPose(actor: Actor, amount: number): void {
  let bones = jumpBones.get(actor);
  if (!bones) {
    const names: Array<[string, number]> = [
      ['rp_nathan_animated_003_walking_upperleg_l_074', -0.42],
      ['rp_nathan_animated_003_walking_upperleg_r_081', -0.25],
      ['rp_nathan_animated_003_walking_lowerleg_l_075', 0.8],
      ['rp_nathan_animated_003_walking_lowerleg_r_082', 0.65],
    ];
    bones = [];
    for (const [name, angle] of names) {
      const bone = actor.model.getObjectByName(name), rest = actor.poseRest.get(name);
      if (bone && rest) bones.push({ bone, rest, angle });
    }
    jumpBones.set(actor, bones);
  }
  if (amount <= 0) {
    if (jumpingActors.has(actor)) {
      for (const { bone, rest } of bones) bone.quaternion.copy(rest);
      jumpingActors.delete(actor);
    }
    return;
  }
  jumpingActors.add(actor);
  for (const { bone, rest, angle } of bones) {
    jumpTarget.copy(rest).multiply(poseRotation.setFromAxisAngle(jumpAxis, angle));
    bone.quaternion.slerp(jumpTarget, amount * 0.8);
  }
}
const mountedAdjustments: Array<[string, THREE.Vector3, number]> = [
  ['rp_nathan_animated_003_walking_upperleg_l_074', new THREE.Vector3(1, 0, 0), -0.7],
  ['rp_nathan_animated_003_walking_upperleg_l_074', new THREE.Vector3(0, 1, 0), 0.2],
  ['rp_nathan_animated_003_walking_lowerleg_l_075', new THREE.Vector3(1, 0, 0), 0.92],
  ['rp_nathan_animated_003_walking_foot_l_076', new THREE.Vector3(1, 0, 0), -0.12],
  ['rp_nathan_animated_003_walking_upperleg_r_081', new THREE.Vector3(1, 0, 0), -0.7],
  ['rp_nathan_animated_003_walking_upperleg_r_081', new THREE.Vector3(0, 1, 0), -0.2],
  ['rp_nathan_animated_003_walking_lowerleg_r_082', new THREE.Vector3(1, 0, 0), 0.92],
  ['rp_nathan_animated_003_walking_foot_r_083', new THREE.Vector3(1, 0, 0), -0.12],
];
const aimAdjustments: Array<[string, THREE.Vector3, number]> = [
  ['rp_nathan_animated_003_walking_upperarm_l_024', new THREE.Vector3(0, 1, 0), -0.62],
  ['rp_nathan_animated_003_walking_lowerarm_l_025', new THREE.Vector3(0, 0, 1), -0.72],
  ['rp_nathan_animated_003_walking_upperarm_r_049', new THREE.Vector3(0, 1, 0), 0.82],
  ['rp_nathan_animated_003_walking_lowerarm_r_050', new THREE.Vector3(0, 0, 1), 0.82],
];
const mountedApplied = new Set<string>();

function setActorShadowCasting(actor: Actor, enabled: boolean): void {
  actor.root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = enabled;
    object.receiveShadow = false;
  });
}

export function setIdleMotion(actor: Actor, time: number, idle: boolean): void {
  const name = 'rp_nathan_animated_003_walking_spine_01_03';
  if (!idleSpines.has(actor)) idleSpines.set(actor, actor.model.getObjectByName(name));
  const spine = idleSpines.get(actor), rest = actor.poseRest.get(name);
  if (!spine || !rest) return;
  if (!idle) {
    if (breathingActors.has(actor)) { spine.quaternion.copy(rest); breathingActors.delete(actor); }
    return;
  }
  breathingActors.add(actor);
  idleEuler.set(Math.sin(time * 1.8) * 0.012, Math.sin(time * 0.7) * 0.009, Math.sin(time * 1.1) * 0.008);
  spine.quaternion.copy(rest).multiply(idleRotation.setFromEuler(idleEuler));
}

export function setMountedPose(actor: Actor, mounted: boolean): void {
  if (!mounted && !actor.mountedPose) return;
  mountedApplied.clear();
  for (const [name, axis, angle] of mountedAdjustments) {
    const bone = actor.model.getObjectByName(name);
    const rest = actor.poseRest.get(name);
    if (!bone || !rest) continue;
    if (!mountedApplied.has(name)) bone.quaternion.copy(rest);
    mountedApplied.add(name);
    if (mounted) bone.quaternion.multiply(poseRotation.setFromAxisAngle(axis, angle));
  }
  actor.mountedPose = mounted;
}

const crouchBaseScale = new WeakMap<Actor, THREE.Vector3>();
export function setCrouchPose(actor: Actor, amount: number): void {
  let base = crouchBaseScale.get(actor);
  if (!base) { base = actor.model.scale.clone(); crouchBaseScale.set(actor, base); }
  actor.model.scale.copy(base);
  actor.model.scale.y *= 1 - THREE.MathUtils.clamp(amount, 0, 1) * 0.12;
}

export function setAimPose(actor: Actor, aiming: boolean): void {
  if (!aiming && !actor.aimingPose) return;
  for (const [name, axis, angle] of aimAdjustments) {
    const bone = actor.model.getObjectByName(name);
    const rest = actor.poseRest.get(name);
    if (!bone || !rest) continue;
    bone.quaternion.copy(rest);
    if (aiming) bone.quaternion.multiply(poseRotation.setFromAxisAngle(axis, angle));
  }
  actor.aimingPose = aiming;
}

function buildWeaponModel(slot: number): THREE.Group {
  const steel = new THREE.MeshStandardMaterial({ color: '#4b4a43', metalness: 0.72, roughness: 0.36 });
  const walnut = new THREE.MeshStandardMaterial({ color: '#553821', roughness: 0.78 });
  const gun = new THREE.Group();
  const pistol = slot === 0 || slot === 3;
  const shotgun = slot === 2;
  const rifle = slot === 4 || slot === 7;
  const sniper = slot === 7;
  const bow = slot === 5;
  const dynamite = slot === 6;
  const barrelLength = pistol ? 0.22 : shotgun ? 0.38 : rifle ? 0.88 : 0.48;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.15, 0.085), walnut);
  grip.position.set(0, -0.105, -0.015);
  grip.rotation.x = -0.18;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, pistol ? 0.18 : 0.28), steel);
  frame.position.set(0, 0.005, 0.075);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, barrelLength, 12), steel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.04, rifle ? 0.45 : 0.19);
  gun.add(grip, frame, barrel);
  if (pistol) {
    const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.09, 12), steel);
    cylinder.rotation.x = Math.PI / 2;
    cylinder.position.set(0, 0.025, 0.055);
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.009, 6, 12), steel);
    guard.position.set(0, -0.045, 0.055);
    gun.add(cylinder, guard);
  } else {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(rifle ? 0.105 : 0.085, rifle ? 0.13 : 0.1, rifle ? 0.52 : 0.28), walnut);
    stock.position.set(0, rifle ? -0.015 : -0.025, rifle ? -0.18 : -0.11);
    gun.add(stock);
    if (rifle) {
      const foreEnd = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.105, 0.39), walnut);
      foreEnd.position.set(0, -0.005, 0.37);
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.105, 0.3), steel);
      receiver.position.set(0, 0.015, 0.075);
      const magazine = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.105, 0.12), steel);
      magazine.position.set(0, -0.075, 0.1);
      const guard = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.008, 6, 16, Math.PI), steel);
      guard.position.set(0, -0.065, -0.025);
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 8), steel);
      bolt.rotation.z = Math.PI / 2; bolt.position.set(0.07, 0.055, 0.09);
      const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), steel);
      boltKnob.position.set(0.126, 0.055, 0.09);
      const rearSight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.055), steel);
      rearSight.position.set(0, 0.085, 0.23);
      for (const part of [foreEnd, receiver, magazine, guard, bolt, boltKnob, rearSight]) gun.add(part);
    }
    if (shotgun) {
      const secondBarrel = barrel.clone();
      secondBarrel.position.x = 0.043;
      barrel.position.x = -0.043;
      gun.add(secondBarrel);
    }
  }
  if (slot === 3) {
    const second = new THREE.Group();
    const grip2 = grip.clone(); grip2.position.x = 0.13;
    const frame2 = frame.clone(); frame2.position.x = 0.13;
    const barrel2 = barrel.clone(); barrel2.position.x = 0.13;
    second.add(grip2, frame2, barrel2); gun.add(second);
  }
  if (sniper) {
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.38, 14), steel);
    scope.rotation.x = Math.PI / 2; scope.position.set(0, 0.14, 0.22); gun.add(scope);
    for (const z of [0.04, 0.36]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.051, 0.035, 16), steel);
      ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.14, z); gun.add(ring);
    }
    const lensMaterial = new THREE.MeshStandardMaterial({ color: '#243840', metalness: 0.35, roughness: 0.22, side: THREE.DoubleSide });
    for (const z of [0.025, 0.415]) {
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.034, 16), lensMaterial);
      lens.position.set(0, 0.14, z); gun.add(lens);
    }
  }
  if (bow) {
    const bowGeo = new THREE.TorusGeometry(0.24, 0.016, 7, 28, Math.PI * 1.72);
    const bowMesh = new THREE.Mesh(bowGeo, walnut); bowMesh.position.set(0, 0.02, 0.13); gun.add(bowMesh);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.45, 5), steel);
    string.position.set(0, 0.02, 0.13); gun.add(string);
    const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.54, 6), walnut);
    arrow.rotation.x = Math.PI / 2; arrow.position.set(0, 0.02, 0.32); gun.add(arrow);
  }
  if (dynamite) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.28, 10), new THREE.MeshStandardMaterial({ color: '#9a3d2b', roughness: 0.88 }));
    stick.rotation.x = Math.PI / 2; stick.position.set(0, 0.02, 0.08); gun.add(stick);
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.09, 6), new THREE.MeshStandardMaterial({ color: '#d5b56d', roughness: 1 }));
    wick.position.set(0, 0.19, 0.08); gun.add(wick);
  }
  gun.userData.muzzleLocal = new THREE.Vector3(0, 0.04, (rifle ? 0.45 : 0.19) + barrelLength * 0.5);
  gun.traverse((object) => { if (object instanceof THREE.Mesh) object.castShadow = true; });
  return gun;
}

export function disposeWeaponModel(gun: THREE.Group): void {
  gun.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
  });
}

export function setHeldWeapon(actor: Actor, slot: number): void {
  if (actor.heldWeapon) {
    actor.heldWeapon.parent?.remove(actor.heldWeapon);
    disposeWeaponModel(actor.heldWeapon);
    actor.heldWeapon = undefined;
  }
  const gun = buildWeaponModel(slot);
  gun.position.set(0.27, 0.79, 0.08);
  const handName = [
    'rp_nathan_animated_003_walking_hand_r_051',
    'Hand_R',
    'mixamorigRightHand',
    'RightHand',
  ].find((name) => actor.model.getObjectByName(name)) ?? 'rp_nathan_animated_003_walking_hand_r_051';
  attachAtRestPose(actor.root, actor.model, gun, handName);
  actor.heldWeapon = gun;
}

export function createFirstPersonWeaponModel(slot: number): THREE.Group {
  const viewModel = new THREE.Group();
  const gun = buildWeaponModel(slot);
  gun.position.set(0.28, -0.24, -0.62);
  gun.rotation.y = Math.PI;
  viewModel.add(gun);
  const sleeveMaterial = new THREE.MeshStandardMaterial({ color: '#76513b', roughness: 0.96 });
  const cuffMaterial = new THREE.MeshStandardMaterial({ color: '#39271d', roughness: 0.9 });
  const skinMaterial = new THREE.MeshStandardMaterial({ color: '#ad7958', roughness: 0.88 });
  const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.3, 4, 8), sleeveMaterial);
  sleeve.rotation.x = -Math.PI / 2;
  sleeve.position.set(0.34, -0.31, -0.39);
  const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.065, 0.12), cuffMaterial);
  cuff.position.set(0.31, -0.245, -0.58);
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.067, 12, 10), skinMaterial);
  hand.scale.set(1, 0.8, 1.18);
  hand.position.set(0.29, -0.2, -0.65);
  viewModel.add(sleeve, cuff, hand);
  viewModel.traverse((object) => { if (object instanceof THREE.Mesh) object.renderOrder = 4; });
  viewModel.userData.weapon = gun;
  return viewModel;
}

function attachAtRestPose(root: THREE.Group, model: THREE.Group, garment: THREE.Group, boneName: string): void {
  const bone = model.getObjectByName(boneName);
  if (!bone) {
    root.add(garment);
    return;
  }
  root.add(garment);
  root.updateMatrixWorld(true);
  const restWorld = garment.matrixWorld.clone();
  bone.add(garment);
  bone.updateWorldMatrix(true, false);
  garment.matrix.copy(bone.matrixWorld.clone().invert().multiply(restWorld));
  garment.matrixAutoUpdate = false;
  garment.matrixWorldNeedsUpdate = true;
}

function addHat(color: string, style = 0): THREE.Group {
  const hat = new THREE.Group();
  const felt = new THREE.MeshStandardMaterial({ color, roughness: 0.96 });
  felt.side = THREE.DoubleSide;
  const brimGeometry = new THREE.RingGeometry(.04,.16,48,6);
  const p = brimGeometry.getAttribute('position');
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), edge=THREE.MathUtils.smoothstep(Math.hypot(x,y),.09,.16);
    p.setXYZ(i,x*(1+style*.025),y*1.14,edge * (Math.abs(x)/.16)**2 * .027);
  }
  brimGeometry.computeVertexNormals();
  const brim = new THREE.Mesh(brimGeometry, felt);
  brim.rotation.x = -Math.PI/2;
  brim.position.set(0, 1.77, 0);
  const crownProfile = [
    new THREE.Vector2(.098,0), new THREE.Vector2(.102,.025), new THREE.Vector2(.093,.09),
    new THREE.Vector2(.084,.125), new THREE.Vector2(.062,.136), new THREE.Vector2(.035,.112), new THREE.Vector2(0,.104),
  ];
  const crown = new THREE.Mesh(new THREE.LatheGeometry(crownProfile, 28), felt);
  crown.scale.z = 1.08;
  crown.position.set(0, 1.77, 0);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(.100,.102,.022,32), new THREE.MeshStandardMaterial({ color: '#865337', roughness: 0.86 }));
  band.scale.z=1.08;
  band.position.set(0, 1.795, 0);
  for (const mesh of [brim, crown, band]) {
    mesh.castShadow = true;
    hat.add(mesh);
  }
  return hat;
}

function addFrontierClothes(color: string): THREE.Group {
  const clothes = new THREE.Group();
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.026, 7, 20), new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.55), roughness: 0.83 }));
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(0.9, 0.68, 0.6);
  belt.position.set(0, 0.82, 0);
  clothes.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.055, 0.022), new THREE.MeshStandardMaterial({ color: '#d2aa64', metalness: 0.48, roughness: 0.5 }));
  buckle.position.set(0, 0.82, 0.112);
  clothes.add(buckle);
  const holster = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, 0.07), new THREE.MeshStandardMaterial({ color: '#38251b', roughness: 0.88 }));
  holster.position.set(0.205, 0.76, 0.025);
  holster.rotation.z = -0.12;
  clothes.add(holster);
  return clothes;
}

type WardrobeStyle = {
  id: string; name: string; description: string; price: number; layer: 'vest' | 'coat';
  shirt: string; vest: string; coat?: string; hat: string; hatBand: string; bandana: string; hardware: string;
  pattern: 'plain' | 'blue-plaid' | 'brown-check' | 'red-stripe' | 'tan-stripe'; fringe: boolean;
  pants: string; silhouette?: 'standard' | 'duster' | 'serape' | 'formal' | 'shirt';
  gear?: readonly ('poncho' | 'bandolier' | 'suspenders' | 'badge' | 'ammo-belt' | 'scarf' | 'gloves')[];
  hatStyle?: 'cowboy' | 'top'; wideHat?: boolean; faceCover?: boolean; gloveColor?: string; chapsColor?: string;
};
export const wardrobeStyles = [
  { id: 'frontier-ranger', name: 'Frontier Ranger', description: 'Fringed oxblood-leather duster over a waistcoat, cream felt hat, tan neckerchief, black gloves and fringed chaps.', price: 0, layer: 'coat', shirt: '#707880', vest: '#3a1f13', coat: '#46241a', hat: '#a38d65', hatBand: '#4a2f1c', bandana: '#9a7048', hardware: '#bdb09a', pattern: 'plain', fringe: true, pants: '#1f130e', silhouette: 'duster', wideHat: true, gloveColor: '#1c1815', chapsColor: '#33211a', gear: ['scarf', 'gloves'] },
  { id: 'prairie-drover', name: 'Prairie Drover', description: 'Prairie Drover frontier outfit.', price: 0, layer: 'coat', shirt: '#b9a887', vest: '#4d3b2a', coat: '#6b5436', hat: '#5a4128', hatBand: '#3a2a1c', bandana: '#8b2f24', hardware: '#b8945a', pattern: 'plain', fringe: false, pants: '#4a4034', silhouette: 'duster', wideHat: true, gear: ['scarf', 'ammo-belt', 'gloves'] },
  { id: 'homestead-hand', name: 'Homestead Hand', description: 'Homestead Hand frontier outfit.', price: 45, layer: 'vest', shirt: '#9a5141', vest: '#4a3626', coat: '#5b4a35', hat: '#a98c5a', hatBand: '#3a2a1c', bandana: '#2f4a5c', hardware: '#b8945a', pattern: 'red-stripe', fringe: false, pants: '#3f4a58', silhouette: 'shirt', wideHat: true, gear: ['suspenders', 'scarf'] },
  { id: 'river-trapper', name: 'River Trapper', description: 'River Trapper frontier outfit.', price: 70, layer: 'vest', shirt: '#6f7a63', vest: '#3f3022', coat: '#4a3a28', hat: '#2e2319', hatBand: '#3a2a1c', bandana: '#8a6b3d', hardware: '#b8945a', pattern: 'brown-check', fringe: false, pants: '#4b3a29', silhouette: 'standard', wideHat: true, gear: ['bandolier', 'gloves'] },
  { id: 'buckskin-pathfinder', name: 'Buckskin Pathfinder', description: 'Buckskin Pathfinder frontier outfit.', price: 95, layer: 'coat', shirt: '#d8c7a2', vest: '#8a6238', coat: '#9c7444', hat: '#b08d5c', hatBand: '#3a2a1c', bandana: '#274a46', hardware: '#b8945a', pattern: 'plain', fringe: true, pants: '#6e5437', silhouette: 'duster', wideHat: true, gear: ['scarf', 'bandolier'] },
  { id: 'stage-guard', name: 'Stage Guard', description: 'Stage Guard frontier outfit.', price: 110, layer: 'coat', shirt: '#8d8a80', vest: '#3a2d24', coat: '#4b4a42', hat: '#23211e', hatBand: '#3a2a1c', bandana: '#6d1f1f', hardware: '#b8945a', pattern: 'tan-stripe', fringe: false, pants: '#2c2b28', silhouette: 'duster', wideHat: true, gear: ['bandolier', 'ammo-belt', 'gloves'] },
  { id: 'copper-wrangler', name: 'Copper Wrangler', description: 'Copper Wrangler frontier outfit.', price: 80, layer: 'vest', shirt: '#d9cbb0', vest: '#9a5a2e', coat: '#3d2a1d', hat: '#6a3f24', hatBand: '#3a2a1c', bandana: '#1f3d5a', hardware: '#b8945a', pattern: 'blue-plaid', fringe: false, pants: '#33405a', silhouette: 'standard', wideHat: true, gear: ['ammo-belt', 'gloves'] },
  { id: 'sierra-serape', name: 'Sierra Serape', description: 'Sierra Serape frontier outfit.', price: 68, layer: 'vest', shirt: '#e3d6b8', vest: '#2d5a5a', coat: '#3d2a1d', hat: '#c2a36b', hatBand: '#3a2a1c', bandana: '#a5452b', hardware: '#b8945a', pattern: 'plain', fringe: false, pants: '#4a2f24', silhouette: 'standard', wideHat: true, gear: ['poncho', 'scarf'] },
  { id: 'territorial-deputy', name: 'Territorial Deputy', description: 'Territorial Deputy frontier outfit.', price: 125, layer: 'coat', shirt: '#cfd3d6', vest: '#2b3440', coat: '#222a35', hat: '#2a2621', hatBand: '#3a2a1c', bandana: '#2b3440', hardware: '#b8945a', pattern: 'plain', fringe: false, pants: '#23252b', silhouette: 'formal', wideHat: true, gear: ['badge', 'ammo-belt'] },
  { id: 'county-doctor', name: 'County Doctor', description: 'County Doctor frontier outfit.', price: 140, layer: 'coat', shirt: '#f0ebe0', vest: '#3e4a3a', coat: '#2a241f', hat: '#161413', hatBand: '#3a2a1c', bandana: '#5a1f2b', hardware: '#b8945a', pattern: 'brown-check', fringe: false, pants: '#2b2724', silhouette: 'formal', hatStyle: 'top', wideHat: false, gear: ['gloves'] },
] as const satisfies readonly WardrobeStyle[];
export type WardrobeId = typeof wardrobeStyles[number]['id'];
const wardrobeFabricTextures=new Map<string,THREE.CanvasTexture>();
const wardrobeFabricCanvases=new Map<string,HTMLCanvasElement>();
const wardrobeFabricNormalMaps=new Map<string,THREE.CanvasTexture>();
const wardrobeFabricRoughnessMaps=new Map<string,THREE.CanvasTexture>();

function canvasLuminance(canvas:HTMLCanvasElement):Float32Array {
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
  const {width,height}=canvas, data=ctx.getImageData(0,0,width,height).data, out=new Float32Array(width*height);
  for(let i=0;i<width*height;i++) out[i]=(data[i*4]!+data[i*4+1]!+data[i*4+2]!)/(3*255);
  return out;
}
// Derive a tangent-space normal map from a pattern canvas's own luminance, so
// woven thread lines and leather grain actually catch directional light
// instead of only tinting otherwise bump-free, flat-looking cloth.
function heightToNormalMap(height:Float32Array,width:number,rows:number,strength:number):THREE.CanvasTexture {
  const canvas=document.createElement('canvas'); canvas.width=width; canvas.height=rows;
  const ctx=canvas.getContext('2d')!, image=ctx.createImageData(width,rows);
  const at=(x:number,y:number):number=>height[((y+rows)%rows)*width+((x+width)%width)]!;
  for(let y=0;y<rows;y++) for(let x=0;x<width;x++) {
    const dx=(at(x-1,y)-at(x+1,y))*strength, dy=(at(x,y-1)-at(x,y+1))*strength;
    const len=Math.hypot(dx,dy,1), i=(y*width+x)*4;
    image.data[i]=Math.round((-dx/len*.5+.5)*255);
    image.data[i+1]=Math.round((-dy/len*.5+.5)*255);
    image.data[i+2]=Math.round((1/len*.5+.5)*255);
    image.data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  const texture=new THREE.CanvasTexture(canvas);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping; texture.anisotropy=4;
  return texture;
}
// Thread gaps and grain lines read rougher than the raised weave or burnished
// leather around them, instead of one flat roughness value everywhere.
function heightToRoughnessMap(height:Float32Array,width:number,rows:number,base:number,variance:number):THREE.CanvasTexture {
  const canvas=document.createElement('canvas'); canvas.width=width; canvas.height=rows;
  const ctx=canvas.getContext('2d')!, image=ctx.createImageData(width,rows);
  for(let i=0;i<width*rows;i++) {
    const g=Math.round(THREE.MathUtils.clamp(base+(.5-height[i]!)*variance,0,1)*255);
    image.data[i*4]=g; image.data[i*4+1]=g; image.data[i*4+2]=g; image.data[i*4+3]=255;
  }
  ctx.putImageData(image,0,0);
  const texture=new THREE.CanvasTexture(canvas);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping; texture.anisotropy=4;
  return texture;
}
function fabricCanvas(style:WardrobeStyle):{canvas:HTMLCanvasElement;key:string} {
  const key=style.pattern==='plain'?'woven':style.id;
  const cached=wardrobeFabricCanvases.get(key); if(cached) return {canvas:cached,key};
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d')!; ctx.fillStyle='#fff'; ctx.fillRect(0,0,256,256);
  ctx.strokeStyle='rgba(57,43,31,.06)'; ctx.lineWidth=1;
  for(let p=0;p<256;p+=4) { ctx.beginPath(); ctx.moveTo(p,0); ctx.lineTo(p,256); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0,p); ctx.lineTo(256,p); ctx.stroke(); }
  if(style.pattern==='blue-plaid') {
    for(let p=0;p<256;p+=64) { ctx.fillStyle='rgba(23,37,48,.56)'; ctx.fillRect(p,0,6,256); ctx.fillRect(0,p,6,256); ctx.fillStyle='rgba(241,225,191,.52)'; ctx.fillRect(p+13,0,3,256); ctx.fillRect(0,p+13,256,3); }
  } else if(style.pattern==='brown-check') {
    for(let p=0;p<256;p+=56) { ctx.fillStyle='rgba(69,39,24,.53)'; ctx.fillRect(p,0,7,256); ctx.fillRect(0,p,256,7); ctx.fillStyle='rgba(225,204,166,.44)'; ctx.fillRect(p+15,0,3,256); ctx.fillRect(0,p+15,256,3); }
  } else if(style.pattern==='red-stripe') {
    for(let p=0;p<256;p+=32) { ctx.fillStyle=p%64===0?'rgba(116,43,38,.88)':'rgba(48,76,69,.76)'; ctx.fillRect(0,p,256,9); ctx.fillStyle='rgba(195,155,88,.9)'; ctx.fillRect(0,p+11,256,3); ctx.fillStyle='rgba(245,227,196,.86)'; ctx.fillRect(0,p+17,256,2); }
  } else if(style.pattern==='tan-stripe') {
    for(let p=0;p<256;p+=36) { ctx.fillStyle='rgba(84,55,33,.52)'; ctx.fillRect(p,0,4,256); ctx.fillStyle='rgba(237,216,178,.45)'; ctx.fillRect(p+7,0,3,256); }
  }
  wardrobeFabricCanvases.set(key,canvas);
  return {canvas,key};
}
function wardrobeFabricTexture(style:WardrobeStyle):THREE.CanvasTexture {
  const {canvas,key}=fabricCanvas(style);
  const cached=wardrobeFabricTextures.get(key); if(cached) return cached;
  const texture=new THREE.CanvasTexture(canvas); texture.colorSpace=THREE.SRGBColorSpace; texture.wrapS=texture.wrapT=THREE.RepeatWrapping; texture.anisotropy=4;
  wardrobeFabricTextures.set(key,texture); return texture;
}
function wardrobeFabricNormalMap(style:WardrobeStyle):THREE.CanvasTexture {
  const {canvas,key}=fabricCanvas(style);
  const cached=wardrobeFabricNormalMaps.get(key); if(cached) return cached;
  const map=heightToNormalMap(canvasLuminance(canvas),canvas.width,canvas.height,2.1);
  wardrobeFabricNormalMaps.set(key,map); return map;
}
function wardrobeFabricRoughnessMap(style:WardrobeStyle):THREE.CanvasTexture {
  const {canvas,key}=fabricCanvas(style);
  const cached=wardrobeFabricRoughnessMaps.get(key); if(cached) return cached;
  const map=heightToRoughnessMap(canvasLuminance(canvas),canvas.width,canvas.height,.82,.4);
  wardrobeFabricRoughnessMaps.set(key,map); return map;
}
let leatherGrainCanvas:HTMLCanvasElement|undefined;
let leatherGrainTexture:THREE.CanvasTexture|undefined;
let leatherGrainNormalMap:THREE.CanvasTexture|undefined;
let leatherGrainRoughnessMap:THREE.CanvasTexture|undefined;
function getLeatherGrainCanvas():HTMLCanvasElement {
  if(leatherGrainCanvas) return leatherGrainCanvas;
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d')!; ctx.fillStyle='#fff'; ctx.fillRect(0,0,256,256);
  for(let i=0;i<320;i++) {
    const x=(i*73)%256,y=(i*137)%256;
    ctx.strokeStyle=i%3?'rgba(51,33,24,.045)':'rgba(255,238,205,.09)'; ctx.lineWidth=i%5===0?2:1;
    ctx.beginPath(); ctx.moveTo(x,y); ctx.quadraticCurveTo(x+4,y+2,x+7,y-1); ctx.stroke();
  }
  leatherGrainCanvas=canvas; return canvas;
}
function wardrobeLeatherTexture():THREE.CanvasTexture {
  if(leatherGrainTexture) return leatherGrainTexture;
  const canvas=getLeatherGrainCanvas();
  const texture=new THREE.CanvasTexture(canvas); texture.colorSpace=THREE.SRGBColorSpace; texture.wrapS=texture.wrapT=THREE.RepeatWrapping; texture.anisotropy=4;
  leatherGrainTexture=texture; return texture;
}
function wardrobeLeatherNormalMap():THREE.CanvasTexture {
  if(leatherGrainNormalMap) return leatherGrainNormalMap;
  const canvas=getLeatherGrainCanvas();
  leatherGrainNormalMap=heightToNormalMap(canvasLuminance(canvas),canvas.width,canvas.height,1.5);
  return leatherGrainNormalMap;
}
function wardrobeLeatherRoughnessMap():THREE.CanvasTexture {
  if(leatherGrainRoughnessMap) return leatherGrainRoughnessMap;
  const canvas=getLeatherGrainCanvas();
  leatherGrainRoughnessMap=heightToRoughnessMap(canvasLuminance(canvas),canvas.width,canvas.height,.42,.3);
  return leatherGrainRoughnessMap;
}
const bandanaTextures = new Map<string, THREE.CanvasTexture>();
const vestGeometryCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const blouseGeometryCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const coatGeometryCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const apronGeometryCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const originalMaterialMaps = new WeakMap<THREE.Material, THREE.Texture>();
const skinUnderlayTextures = new WeakMap<THREE.Texture, THREE.CanvasTexture>();
const playerCloth = new WeakMap<Actor, { torsoShirt: THREE.MeshStandardMaterial; pants: THREE.MeshStandardMaterial; boots: THREE.MeshStandardMaterial; gloves: THREE.MeshStandardMaterial; vest: THREE.MeshStandardMaterial; coat: THREE.MeshStandardMaterial; sleeves: THREE.MeshStandardMaterial; hat: THREE.Group; hatBand: THREE.MeshStandardMaterial; hatBadge: THREE.Mesh; bandana: THREE.MeshStandardMaterial; scarfRing: THREE.Mesh; neckerchiefLayer: THREE.MeshStandardMaterial; ammoBeltLayer: THREE.MeshStandardMaterial; vestDetails: THREE.MeshStandardMaterial; hardware: THREE.MeshStandardMaterial; fringes: THREE.Group; duster: THREE.Group; serape: THREE.Group; bandolier: THREE.Group; dusterMaterial: THREE.MeshStandardMaterial; serapeMaterial: THREE.MeshStandardMaterial; strapMaterial: THREE.MeshStandardMaterial; ponchoLayer: THREE.MeshStandardMaterial; bandolierLayer: THREE.MeshStandardMaterial; suspenderLayer: THREE.MeshStandardMaterial; faceCover: THREE.MeshStandardMaterial; sheriffBadge: THREE.Group; topHatCrown: THREE.Mesh; topHatBand: THREE.Mesh; chaps: THREE.MeshStandardMaterial }>();
const westernKits = new WeakMap<Actor, ReturnType<typeof createWesternKit>>();

function serapeTexture(): THREE.CanvasTexture {
  const canvas=document.createElement('canvas'); canvas.width=256; canvas.height=256;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#d5c19a'; ctx.fillRect(0,0,256,256);
  for(let y=0;y<256;y+=32) {
    ctx.fillStyle=y%64===0?'#7b332a':'#354c46'; ctx.fillRect(0,y,256,9);
    ctx.fillStyle='#b28a4c'; ctx.fillRect(0,y+11,256,3);
    ctx.fillStyle='#eee0c2'; ctx.fillRect(0,y+17,256,2);
  }
  for(let x=8;x<256;x+=32) for(let y=8;y<256;y+=32) {
    ctx.fillStyle='rgba(83,54,35,.68)'; ctx.beginPath(); ctx.moveTo(x,y-5); ctx.lineTo(x+5,y); ctx.lineTo(x,y+5); ctx.lineTo(x-5,y); ctx.closePath(); ctx.fill();
  }
  const texture=new THREE.CanvasTexture(canvas); texture.colorSpace=THREE.SRGBColorSpace; texture.anisotropy=4; return texture;
}

function shapeMesh(points: Array<[number,number]>, material: THREE.Material, z: number): THREE.Mesh {
  const shape=new THREE.Shape(); points.forEach(([x,y],index)=>index===0?shape.moveTo(x,y):shape.lineTo(x,y)); shape.closePath();
  const mesh=new THREE.Mesh(new THREE.ShapeGeometry(shape),material); mesh.position.z=z; mesh.castShadow=true; mesh.receiveShadow=true; return mesh;
}

function makeWardrobeSilhouettes(): { duster: THREE.Group; serape: THREE.Group; bandolier: THREE.Group; dusterMaterial: THREE.MeshStandardMaterial; serapeMaterial: THREE.MeshStandardMaterial; strapMaterial: THREE.MeshStandardMaterial } {
  const duster=new THREE.Group(), serape=new THREE.Group(), bandolier=new THREE.Group();
  const dusterMaterial=new THREE.MeshStandardMaterial({color:'#30251f',roughness:.9,side:THREE.DoubleSide});
  const serapeMaterial=new THREE.MeshStandardMaterial({color:'#fff1d2',map:serapeTexture(),roughness:1,side:THREE.DoubleSide});
  const strapMaterial=new THREE.MeshStandardMaterial({color:'#5e3a25',roughness:.92,side:THREE.DoubleSide});
  const fringeMaterial=new THREE.MeshStandardMaterial({color:'#513321',roughness:1});
  // Build the long coat as fitted front panels and a continuous back/side
  // shell. The old flat planes sat away from the torso and left visible gaps
  // at the sides when the character turned.
  const coatRings:Array<[number,number,number]>=[
    [1.45,.19,.118],[1.08,.195,.122],[.68,.215,.135],[.2,.245,.155],
  ];
  const coatPanel=(start:number,end:number):THREE.Mesh=>{
    const segments=16, vertices:number[]=[], indices:number[]=[];
    for(const [y,rx,rz] of coatRings) for(let i=0;i<=segments;i++) {
      const angle=THREE.MathUtils.lerp(start,end,i/segments);
      vertices.push(Math.sin(angle)*rx,y,Math.cos(angle)*rz);
    }
    for(let row=0;row<coatRings.length-1;row++) for(let i=0;i<segments;i++) {
      const a=row*(segments+1)+i,b=a+segments+1;
      indices.push(a,b,a+1,a+1,b,b+1);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    const panel=new THREE.Mesh(geometry,dusterMaterial); panel.castShadow=true; panel.receiveShadow=true; return panel;
  };
  duster.add(coatPanel(-1.18,-.16),coatPanel(.16,1.18),coatPanel(1.18,Math.PI*2-1.18));
  for(let side of [-1,1]) for(let i=0;i<9;i++) {
    const x=side*(.085+i*.017), tail=new THREE.Mesh(new THREE.BoxGeometry(.006,.105+(i%3)*.018,.006),fringeMaterial);
    const z=.175*Math.sqrt(Math.max(0,1-(x/.285)**2))+.004;
    tail.position.set(x,.31+(i%2)*.018,z); tail.rotation.z=side*.05; duster.add(tail);
  }
  const panelFront=shapeMesh([[-.25,1.52],[.25,1.52],[.31,.91],[.23,.86],[0,.96],[-.23,.86],[-.31,.91]],serapeMaterial,.118);
  const panelBack=shapeMesh([[-.25,1.52],[.25,1.52],[.31,.91],[.23,.86],[0,.96],[-.23,.86],[-.31,.91]],serapeMaterial,-.118);
  serape.add(panelFront,panelBack);
  for(let side of [-1,1]) for(let i=0;i<14;i++) {
    const x=side*(.09+i*.014), fringe=new THREE.Mesh(new THREE.BoxGeometry(.006,.085+(i%4)*.014,.006),fringeMaterial);
    fringe.position.set(x,.83-(i%3)*.01,.15); fringe.rotation.z=side*.025; serape.add(fringe);
  }
  const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(-.2,1.45,.135),new THREE.Vector3(-.105,1.27,.145),new THREE.Vector3(.035,1.08,.145),new THREE.Vector3(.19,.89,.135)]);
  bandolier.add(new THREE.Mesh(new THREE.TubeGeometry(curve,28,.022,8,false),strapMaterial));
  const bulletMaterial=new THREE.MeshStandardMaterial({color:'#c49b51',metalness:.52,roughness:.45});
  for(let i=1;i<=9;i++) {
    const point=curve.getPoint(i/10), bullet=new THREE.Mesh(new THREE.CylinderGeometry(.008,.009,.055,8),bulletMaterial);
    bullet.position.copy(point).add(new THREE.Vector3(.008,-.004,.008)); bullet.rotation.z=-.72; bandolier.add(bullet);
  }
  serape.visible=false; duster.visible=false; bandolier.visible=false;
  return {duster,serape,bandolier,dusterMaterial,serapeMaterial,strapMaterial};
}

function makeBandanaTexture(color: string): THREE.CanvasTexture {
  const cached=bandanaTextures.get(color); if(cached) return cached;
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle=color; ctx.fillRect(0,0,256,256);
  ctx.strokeStyle='#d8c69f'; ctx.lineWidth=5; ctx.strokeRect(11,11,234,234);
  ctx.strokeStyle='rgba(229,210,166,.84)'; ctx.lineWidth=2;
  for(let y=27;y<245;y+=27) for(let x=27;x<245;x+=27) {
    ctx.beginPath(); ctx.moveTo(x,y+7); ctx.bezierCurveTo(x-8,y-1,x+8,y-1,x,y+7); ctx.bezierCurveTo(x+8,y+14,x-8,y+14,x,y+7); ctx.stroke();
    ctx.beginPath(); ctx.arc(x,y,2.2,0,Math.PI*2); ctx.fillStyle='#eee1c1'; ctx.fill();
  }
  const texture=new THREE.CanvasTexture(canvas); texture.colorSpace=THREE.SRGBColorSpace; texture.anisotropy=4;
  bandanaTextures.set(color,texture); return texture;
}

function addWesternDetails(): { group: THREE.Group; bandana: THREE.MeshStandardMaterial; leather: THREE.MeshStandardMaterial; hardware: THREE.MeshStandardMaterial; fringes: THREE.Group; scarfRing: THREE.Mesh } {
  const group=new THREE.Group();
  const bandana=new THREE.MeshStandardMaterial({map:makeBandanaTexture('#75453a'),roughness:.97,side:THREE.DoubleSide});
  const scarfRing=new THREE.Mesh(new THREE.TorusGeometry(.102,.014,7,28),bandana);
  scarfRing.rotation.x=Math.PI/2; scarfRing.position.set(0,1.47,.006);
  const leather=new THREE.MeshStandardMaterial({color:'#594638',roughness:.88,side:THREE.DoubleSide});
  const hardware=new THREE.MeshStandardMaterial({color:'#c29a5e',metalness:.62,roughness:.42});
  const fringes=new THREE.Group();
  const fringeLeather=new THREE.MeshStandardMaterial({color:'#513321',roughness:.95,side:THREE.DoubleSide});
  for(const side of [-1,1]) for(let i=0;i<8;i++) for(const zSide of [-1,1]) {
    const strip=new THREE.Mesh(new THREE.BoxGeometry(.014,.105+(i%3)*.012,.018),fringeLeather);
    strip.position.set(side*(.105+i*.016),1.35-i*.008,zSide*.075);
    strip.rotation.z=side*.08; strip.castShadow=true; fringes.add(strip);
  }
  fringes.visible=false;
  // Keep only the neck wrap here. The old free-standing scarf bib, buttons,
  // and pocket plates were pasted over every outfit and floated off the torso.
  group.add(scarfRing,fringes);
  group.traverse(object=>{if(object instanceof THREE.Mesh){object.castShadow=true;object.receiveShadow=true;}});
  return {group,bandana,leather,hardware,fringes,scarfRing};
}

function fittedSleeves(actor: Actor): THREE.MeshStandardMaterial {
  const material=new THREE.MeshStandardMaterial({color:'#ba9d73',roughness:.96,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  material.onBeforeCompile = shader => {
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float vestMask;\nvarying float vVestMask;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvVestMask=vestMask;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vVestMask;')
      .replace('#include <alphatest_fragment>','#include <alphatest_fragment>\nif(vVestMask<0.0) discard;\ndiffuseColor.rgb *= mix(.83,1.0,smoothstep(0.0,.12,vVestMask));');
  };
  material.customProgramCacheKey=()=> 'fitted-sleeves-v1';
  const meshes: THREE.SkinnedMesh[]=[];
  actor.model.traverse(o=>{ if(o instanceof THREE.SkinnedMesh && o.name!=='Fitted player vest') meshes.push(o); });
  const normal=new THREE.Vector3(), scale=new THREE.Vector3();
  for(const mesh of meshes) {
    const geometry=mesh.geometry.clone(), pos=geometry.getAttribute('position'), normals=geometry.getAttribute('normal');
    const indices=geometry.getAttribute('skinIndex'), weights=geometry.getAttribute('skinWeight');
    if(!indices || !weights) { geometry.dispose(); continue; }
    const armBones=mesh.skeleton.bones.map(b=>/upperarm|lowerarm|shoulder/i.test(b.name));
    mesh.getWorldScale(scale); const offset=.0035/Math.max(.00001,scale.x);
    const mask=new Float32Array(pos.count);
    for(let i=0;i<pos.count;i++) {
      const ids=[indices.getX(i),indices.getY(i),indices.getZ(i),indices.getW(i)];
      const ws=[weights.getX(i),weights.getY(i),weights.getZ(i),weights.getW(i)];
      let arm=0; for(let k=0;k<4;k++) if(armBones[ids[k]!]) arm+=ws[k]!;
      mask[i]=arm-.56;
      if(normals) { normal.fromBufferAttribute(normals,i); pos.setXYZ(i,pos.getX(i)+normal.x*offset,pos.getY(i)+normal.y*offset,pos.getZ(i)+normal.z*offset); }
    }
    geometry.setAttribute('vestMask',new THREE.BufferAttribute(mask,1));
    const index=geometry.getIndex();
    if(index) {
      const keep:number[]=[];
      for(let i=0;i<index.count;i+=3) {
        const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2);
        if(Math.max(mask[a]!,mask[b]!,mask[c]!)>-.04) keep.push(a,b,c);
      }
      geometry.setIndex(keep);
    }
    const sleeve=mesh.clone(false); sleeve.name='Fitted player sleeves'; sleeve.geometry=geometry; sleeve.material=material;
    sleeve.castShadow=false; sleeve.receiveShadow=false; mesh.parent?.add(sleeve);
  }
  return material;
}

// Clone only the skinned body triangles occupied by a garment. These layers
// follow the character's rig and replace the old baked outfit on the player.
function fittedPlayerLayer(
  actor: Actor,
  name: string,
  color: string,
  select: (point: THREE.Vector3, mesh: THREE.SkinnedMesh, vertex: number) => number,
  offsetDistance: number,
): THREE.MeshStandardMaterial {
  const material=new THREE.MeshStandardMaterial({color,roughness:.91,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float garmentMask; varying float vGarmentMask;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvGarmentMask=garmentMask;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vGarmentMask;')
      .replace('#include <alphatest_fragment>','#include <alphatest_fragment>\nif(vGarmentMask<0.0) discard;');
  };
  material.customProgramCacheKey=()=>`fitted-player-layer-${name}`;
  actor.root.updateMatrixWorld(true);
  const sources:THREE.SkinnedMesh[]=[];
  actor.model.traverse(object=>{if(object instanceof THREE.SkinnedMesh&&!object.name.startsWith('Fitted ')) sources.push(object);});
  const point=new THREE.Vector3(),normal=new THREE.Vector3(),rootInverse=actor.root.matrixWorld.clone().invert(),scale=new THREE.Vector3();
  for(const source of sources) {
    const geometry=source.geometry.clone(),positions=geometry.getAttribute('position'),normals=geometry.getAttribute('normal');
    const mask=new Float32Array(positions.count);
    source.getWorldScale(scale);
    for(let i=0;i<positions.count;i++) {
      source.getVertexPosition(i,point).applyMatrix4(source.matrixWorld).applyMatrix4(rootInverse);
      mask[i]=select(point,source,i);
      if(normals) {
        normal.fromBufferAttribute(normals,i);
        const distance=offsetDistance/Math.max(.00001,scale.x);
        positions.setXYZ(i,positions.getX(i)+normal.x*distance,positions.getY(i)+normal.y*distance,positions.getZ(i)+normal.z*distance);
      }
    }
    geometry.setAttribute('garmentMask',new THREE.BufferAttribute(mask,1));
    const index=geometry.getIndex();
    if(index) {
      const kept:number[]=[];
      for(let i=0;i<index.count;i+=3) {
        const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
        if(Math.max(mask[a]!,mask[b]!,mask[c]!)>-.025) kept.push(a,b,c);
      }
      geometry.setIndex(kept);
    }
    const garment=source.clone(false); garment.name=name; garment.geometry=geometry; garment.material=material;
    garment.castShadow=false; garment.receiveShadow=false; source.parent?.add(garment);
  }
  return material;
}

function headBoneWeight(mesh: THREE.SkinnedMesh, vertex: number): number {
  const ids=mesh.geometry.getAttribute('skinIndex'),weights=mesh.geometry.getAttribute('skinWeight');
  if(!ids||!weights) return 0;
  let total=0;
  for(let k=0;k<4;k++) {
    const id=[ids.getX(vertex),ids.getY(vertex),ids.getZ(vertex),ids.getW(vertex)][k]!;
    const weight=[weights.getX(vertex),weights.getY(vertex),weights.getZ(vertex),weights.getW(vertex)][k]!;
    if(/head/i.test(mesh.skeleton.bones[id]?.name??'')) total+=weight;
  }
  return total;
}

function varyActorFace(actor: Actor, seed: number, headName = 'rp_nathan_animated_003_walking_head_07', proportion = 1): void {
  const head=actor.model.getObjectByName(headName);
  if(!head) return;
  const value=((seed%1)+1)%1;
  head.scale.set(proportion*(.91+value*.18),proportion*(.94+value*.12),proportion*(1.04-value*.10));
}

// Fit the vest to the skinned torso. Its edge follows the same bones as the shirt.
function fittedVest(actor: Actor, blouse = false, duster = false, apron = false): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#594638', roughness: .94, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float vestMask;\nvarying float vVestMask;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVestMask = vestMask;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vVestMask;')
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\nif (vVestMask < 0.0) discard;');
  };
  material.customProgramCacheKey = () => 'fitted-vest-v1';
  actor.root.updateMatrixWorld(true);
  const meshes: THREE.SkinnedMesh[] = [];
  actor.model.traverse(object => { if (object instanceof THREE.SkinnedMesh && !object.name.startsWith('Fitted ')) meshes.push(object); });
  const point = new THREE.Vector3(), normal = new THREE.Vector3(), probe = new THREE.Vector3();
  const rootInverse=actor.root.matrixWorld.clone().invert();
  for (const mesh of meshes) {
    const cache=apron ? apronGeometryCache : duster ? coatGeometryCache : blouse ? blouseGeometryCache : vestGeometryCache;
    let geometry=cache.get(mesh.geometry);
    if (!geometry) {
    geometry = mesh.geometry.clone();
    const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal');
    const mask = new Float32Array(positions.count);
    for (let i=0; i<positions.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(rootInverse);
      const x=Math.abs(point.x), y=point.y, z=point.z;
      const width=duster ? .20 + .055 * THREE.MathUtils.smoothstep(y,.65,1.22)
        : .17 + .043 * THREE.MathUtils.smoothstep(y,1.05,1.4);
      const opening=(.025 + .12*THREE.MathUtils.smoothstep(y,1.13,1.49))*THREE.MathUtils.smoothstep(z,.015,.075);
      mask[i]=apron ? Math.min(y-.62,1.45-y,(.20-.085*THREE.MathUtils.smoothstep(y,1.20,1.44))-x,z-.025)
        : duster ? Math.min(y-.93,1.49-y,width-x,x-opening-.045*(1-THREE.MathUtils.smoothstep(y,.65,1.0))*THREE.MathUtils.smoothstep(z,0,.08))
        : blouse ? Math.min(y-.91,1.46-y,.205-x) : Math.min(y-.94,1.49-y,width-x,x-opening);
      // Keep the duster close at its hem too; the old flare detached it from the legs.
      const flare=duster ? 1+.18*(1-THREE.MathUtils.smoothstep(y,.65,.98)) : 1;
      if (normals) {
        normal.fromBufferAttribute(normals,i);
        // Skinned assets can use different bind-space units even when their
        // object scales match. Measure the actual deformed displacement.
        probe.fromBufferAttribute(mesh.geometry.getAttribute('position'),i).add(normal);
        mesh.applyBoneTransform(i,probe).applyMatrix4(mesh.matrixWorld).applyMatrix4(rootInverse);
        const offset=(apron ? .005 : .0035) / Math.max(.00001,probe.distanceTo(point));
        positions.setXYZ(i,positions.getX(i)+normal.x*offset*flare,positions.getY(i)+normal.y*offset*flare,positions.getZ(i)+normal.z*offset*flare);
      }
    }
    geometry.setAttribute('vestMask',new THREE.BufferAttribute(mask,1));
    const index=geometry.getIndex();
    if (index) {
      const kept: number[]=[];
      for (let i=0;i<index.count;i+=3) {
        const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2);
        if (Math.max(mask[a]!,mask[b]!,mask[c]!) > -.035) kept.push(a,b,c);
      }
      geometry.setIndex(kept);
    }
    cache.set(mesh.geometry,geometry);
    }
    const vest=mesh.clone(false); vest.geometry=geometry; vest.material=material;
    vest.name=duster ? 'Fitted player duster' : 'Fitted player vest'; vest.castShadow=false; vest.receiveShadow=false;
    mesh.parent?.add(vest);
  }
  return material;
}

export function dressBlacksmith(actor: Actor): void {
  fittedVest(actor,false,false,true).color.set('#59402e');
}

function marshalBadge(): THREE.Group {
  const group=new THREE.Group(), shape=new THREE.Shape();
  for(let i=0;i<10;i++) {
    const angle=-Math.PI/2+i*Math.PI/5, radius=i%2===0?.043:.019;
    const x=Math.cos(angle)*radius, y=Math.sin(angle)*radius;
    if(i===0) shape.moveTo(x,y); else shape.lineTo(x,y);
  }
  shape.closePath();
  const star=new THREE.Mesh(new THREE.ShapeGeometry(shape),new THREE.MeshStandardMaterial({color:'#c59b4f',metalness:.62,roughness:.36,side:THREE.DoubleSide}));
  star.position.set(.12,1.29,.17); star.castShadow=true; group.add(star);
  return group;
}

export function equipWardrobe(actor: Actor, id: WardrobeId): void {
  const state=playerCloth.get(actor), style: WardrobeStyle | undefined=wardrobeStyles.find(s=>s.id===id);
  if (!state || !style) return;
  state.torsoShirt.color.set(style.shirt);
  state.pants.color.set(style.pants);
  state.boots.color.set('#38271d');
  const fabric=wardrobeFabricTexture(style), leather=wardrobeLeatherTexture();
  const fabricNormal=wardrobeFabricNormalMap(style), fabricRough=wardrobeFabricRoughnessMap(style);
  const leatherNormal=wardrobeLeatherNormalMap(), leatherRough=wardrobeLeatherRoughnessMap();
  const shirtFabric=style.pattern==='tan-stripe'?wardrobeFabricTexture({...style,pattern:'plain'}):fabric;
  const shirtFabricNormal=style.pattern==='tan-stripe'?wardrobeFabricNormalMap({...style,pattern:'plain'}):fabricNormal;
  const shirtFabricRough=style.pattern==='tan-stripe'?wardrobeFabricRoughnessMap({...style,pattern:'plain'}):fabricRough;
  state.torsoShirt.map=shirtFabric; state.torsoShirt.normalMap=shirtFabricNormal; state.torsoShirt.roughnessMap=shirtFabricRough; state.torsoShirt.normalScale.set(.25,.25); state.torsoShirt.needsUpdate=true;
  state.sleeves.map=shirtFabric; state.sleeves.normalMap=shirtFabricNormal; state.sleeves.roughnessMap=shirtFabricRough; state.sleeves.normalScale.set(.25,.25); state.sleeves.needsUpdate=true;
  state.pants.map=leather; state.pants.normalMap=leatherNormal; state.pants.roughnessMap=leatherRough; state.pants.normalScale.set(.5,.5); state.pants.needsUpdate=true;
  state.boots.map=leather; state.boots.normalMap=leatherNormal; state.boots.roughnessMap=leatherRough; state.boots.normalScale.set(.5,.5); state.boots.needsUpdate=true;
  state.gloves.visible=Boolean(style.gear?.includes('gloves'));
  state.gloves.color.set(style.gloveColor ?? style.vest); state.chaps.color.set(style.chapsColor ?? '#7a4a28'); state.gloves.map=leather; state.gloves.normalMap=leatherNormal; state.gloves.roughnessMap=leatherRough; state.gloves.normalScale.set(.5,.5); state.gloves.needsUpdate=true;
  state.vest.color.set(style.vest);
  state.vest.map=style.pattern==='tan-stripe'?fabric:leather;
  state.vest.normalMap=style.pattern==='tan-stripe'?fabricNormal:leatherNormal;
  state.vest.roughnessMap=style.pattern==='tan-stripe'?fabricRough:leatherRough;
  state.vest.normalScale.set(.55,.55); state.vest.needsUpdate=true;
  state.coat.color.set(style.coat??style.vest);
  state.coat.map=leather; state.coat.normalMap=leatherNormal; state.coat.roughnessMap=leatherRough; state.coat.normalScale.set(.6,.6); state.coat.needsUpdate=true;
  // Keep the fitted waistcoat visible beneath open outer coats.
  state.vest.visible=false; state.coat.visible=false;
  state.sleeves.color.set(style.shirt);
  state.vestDetails.color.set(style.vest);
  state.vestDetails.map=leather; state.vestDetails.normalMap=leatherNormal; state.vestDetails.roughnessMap=leatherRough; state.vestDetails.normalScale.set(.5,.5); state.vestDetails.needsUpdate=true;
  state.hardware.color.set(style.hardware);
  const silhouette=style.silhouette??(style.layer==='coat'?'duster':'standard');
  // Skinned layers follow the body while the waistcoat stays visible under
  // the duster's open front.
  state.coat.visible=silhouette==='duster'||silhouette==='formal';
  state.vest.visible=silhouette!=='formal'&&silhouette!=='shirt';
  state.duster.visible=false;
  state.serape.visible=false;
  state.bandolier.visible=false;
  state.ponchoLayer.visible=Boolean(style.gear?.includes('poncho'));
  state.ponchoLayer.color.set(style.vest);
  state.ponchoLayer.map=state.serapeMaterial.map;
  state.ponchoLayer.needsUpdate=true;
  state.bandolierLayer.visible=Boolean(style.gear?.includes('bandolier'));
  state.bandolierLayer.color.set(style.vest);
  state.bandolierLayer.map=leather;
  state.bandolierLayer.normalMap=leatherNormal; state.bandolierLayer.roughnessMap=leatherRough; state.bandolierLayer.normalScale.set(.5,.5);
  state.bandolierLayer.needsUpdate=true;
  state.suspenderLayer.visible=Boolean(style.gear?.includes('suspenders'));
  state.suspenderLayer.color.set('#75502f');
  state.suspenderLayer.map=leather;
  state.suspenderLayer.normalMap=leatherNormal; state.suspenderLayer.roughnessMap=leatherRough; state.suspenderLayer.normalScale.set(.5,.5);
  state.suspenderLayer.needsUpdate=true;
  state.ammoBeltLayer.visible=Boolean(style.gear?.includes('ammo-belt'));
  state.ammoBeltLayer.color.set('#4e3828');
  state.ammoBeltLayer.map=leather;
  state.ammoBeltLayer.normalMap=leatherNormal; state.ammoBeltLayer.roughnessMap=leatherRough; state.ammoBeltLayer.normalScale.set(.5,.5);
  state.ammoBeltLayer.needsUpdate=true;
  state.neckerchiefLayer.visible=Boolean(style.gear?.includes('scarf'));
  state.neckerchiefLayer.color.set('#fff');
  state.neckerchiefLayer.map=makeBandanaTexture(style.bandana);
  state.neckerchiefLayer.needsUpdate=true;
  state.scarfRing.visible=Boolean(style.gear?.includes('scarf'));
  state.faceCover.visible=Boolean(style.faceCover);
  state.faceCover.color.set(style.bandana);
  state.faceCover.map=makeBandanaTexture(style.bandana);
  state.faceCover.needsUpdate=true;
  state.sheriffBadge.visible=false;
  state.hatBadge.visible=Boolean(style.gear?.includes('badge'));
  (state.hatBadge.material as THREE.MeshStandardMaterial).color.set(style.hardware);
  state.dusterMaterial.color.set(style.coat??style.vest);
  state.dusterMaterial.map=leather; state.dusterMaterial.normalMap=leatherNormal; state.dusterMaterial.roughnessMap=leatherRough; state.dusterMaterial.normalScale.set(.6,.6); state.dusterMaterial.needsUpdate=true;
  state.serapeMaterial.color.set(style.vest);
  state.strapMaterial.color.set(style.vest).multiplyScalar(.78);
  state.strapMaterial.map=leather; state.strapMaterial.normalMap=leatherNormal; state.strapMaterial.roughnessMap=leatherRough; state.strapMaterial.normalScale.set(.5,.5); state.strapMaterial.needsUpdate=true;
  state.bandana.map=makeBandanaTexture(style.bandana); state.bandana.needsUpdate=true;
  state.hatBand.color.set(style.hatBand);
  state.faceCover.visible = false;
  westernKits.get(actor)?.(id, style.coat ?? style.vest, { vest: state.vest, coat: state.coat, gloves: state.gloves, poncho: state.ponchoLayer, bandolier: state.bandolierLayer, suspenders: state.suspenderLayer, bandana: state.neckerchiefLayer, chaps: state.chaps }, state.hat);
  state.scarfRing.visible = state.neckerchiefLayer.visible;
  state.sheriffBadge.visible = id === 'territorial-deputy';
  state.hatBadge.visible = id === 'territorial-deputy';
  state.ammoBeltLayer.visible = false;
  for (const cloth of [state.torsoShirt, state.sleeves, state.pants]) {
    cloth.roughness = 1; cloth.metalness = 0; cloth.roughnessMap = null; cloth.metalnessMap = null; cloth.needsUpdate = true;
  }
  state.fringes.visible=style.fringe;
  const topHat=style.hatStyle==='top';
  if(state.hat.children[1]) state.hat.children[1]!.visible=!topHat;
  if(state.hat.children[2]) state.hat.children[2]!.visible=!topHat;
  state.topHatCrown.visible=topHat;
  state.topHatBand.visible=topHat;
  (state.topHatCrown.material as THREE.MeshStandardMaterial).color.set(style.hat);
  (state.topHatBand.material as THREE.MeshStandardMaterial).color.set(style.hatBand);
  const badgeMesh=state.sheriffBadge.children[0];
  if(badgeMesh instanceof THREE.Mesh) (badgeMesh.material as THREE.MeshStandardMaterial).color.set(style.hardware);
  state.hat.traverse(object => {
    if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial && object.name !== 'Hat band' && object.name !== 'Hat star badge') object.material.color.set(style.hat);
  });
}

export function createPlayer(template: ActorModel, faceSeed = 0.12): Actor {
  const actor = makeActor(template);
  setActorShadowCasting(actor, true);
  // The uploaded player asset already has its own finished face, clothes and
  // materials. Do not lay the old procedural face and coat over it.
  if (template.customAvatar) return actor;
  actor.model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const clone=(source: THREE.Material): THREE.Material => {
      if (!(source instanceof THREE.MeshStandardMaterial) || !source.map) return source;
      const material=source.clone();
      material.map=skinUnderlayTexture(originalMaterialMaps.get(source)??source.map);
      material.needsUpdate=true;
      return material;
    };
    object.material=Array.isArray(object.material) ? object.material.map(clone) : clone(object.material);
  });
  const western=addWesternDetails();
  attachAtRestPose(actor.root,actor.model,western.group,'rp_nathan_animated_003_walking_spine_01_03');
  const torsoShirt=fittedPlayerLayer(actor,'Fitted player shirt','#d7c6a7',p=>Math.min(p.y-.9,1.5-p.y,.255+.025*THREE.MathUtils.smoothstep(p.y,1.12,1.4)-Math.abs(p.x)),.0025);
  const vest=fittedVest(actor);
  const sleeves=fittedSleeves(actor);
  const coat=fittedVest(actor,false,true); coat.visible=false;
  const pants=fittedPlayerLayer(actor,'Fitted player trousers','#443426',p=>Math.min(p.y-.27,.98-p.y,.225+.025*THREE.MathUtils.smoothstep(p.y,.72,.92)-Math.abs(p.x)),.0025);
  const boots=fittedPlayerLayer(actor,'Fitted player boots','#38271d',(p,mesh,index)=>{
    const ids=mesh.geometry.getAttribute('skinIndex'),weights=mesh.geometry.getAttribute('skinWeight');
    if(!ids||!weights) return -1;
    let footWeight=0;
    for(let k=0;k<4;k++) {
      const boneIndex=[ids.getX(index),ids.getY(index),ids.getZ(index),ids.getW(index)][k]!;
      const weight=[weights.getX(index),weights.getY(index),weights.getZ(index),weights.getW(index)][k]!;
      const bone=mesh.skeleton.bones[boneIndex];
      if(bone&&/lowerleg|foot/i.test(bone.name)) footWeight+=weight;
    }
    return Math.min(.43-p.y,footWeight-.18);
  },.0035);
  const gloves=fittedPlayerLayer(actor,'Fitted leather gloves','#332a24',(_point,mesh,index)=>{
    const ids=mesh.geometry.getAttribute('skinIndex'),weights=mesh.geometry.getAttribute('skinWeight');
    if(!ids||!weights) return -1;
    let handWeight=0;
    for(let k=0;k<4;k++) {
      const boneIndex=[ids.getX(index),ids.getY(index),ids.getZ(index),ids.getW(index)][k]!;
      const weight=[weights.getX(index),weights.getY(index),weights.getZ(index),weights.getW(index)][k]!;
      if(/hand|finger/i.test(mesh.skeleton.bones[boneIndex]?.name??'')) handWeight+=weight;
    }
    return handWeight-.24;
  },.0025);
  gloves.visible=false;
  const ponchoLayer=fittedPlayerLayer(actor,'Fitted serape overlay','#d5c19a',p=>{
    const halfWidth=.17+.13*(1-THREE.MathUtils.smoothstep(p.y,.95,1.43));
    return Math.min(p.y-.94,1.48-p.y,halfWidth-Math.abs(p.x),Math.abs(p.z)-.012);
  },.009);
  const bandolierLayer=fittedPlayerLayer(actor,'Fitted cartridge strap','#5b3925',p=>{
    const strapX=.92-.74*p.y;
    return Math.min(p.y-.93,1.48-p.y,.03-Math.abs(p.x-strapX),p.z-.015);
  },.011);
  const suspenderLayer=fittedPlayerLayer(actor,'Fitted leather suspenders','#75502f',p=>
    Math.min(p.y-.93,1.48-p.y,.022-Math.abs(Math.abs(p.x)-.14),p.z-.015),.011);
  const ammoBeltLayer=fittedPlayerLayer(actor,'Fitted cartridge belt','#4e3828',p=>
    Math.min(p.y-.925,1.005-p.y,.245-Math.abs(p.x),Math.abs(p.z)-.018),.012);
  const neckerchiefLayer=fittedPlayerLayer(actor,'Fitted neckerchief','#39332e',p=>{
    const halfWidth=.008+.064*THREE.MathUtils.smoothstep(p.y,1.40,1.51);
    return Math.min(p.y-1.40,1.515-p.y,halfWidth-Math.abs(p.x),p.z-.03);
  },.012);
  const faceCover=fittedPlayerLayer(actor,'Fitted outlaw face wrap','#49372c',(p,mesh,index)=>{
    const head=headBoneWeight(mesh,index);
    return Math.min(p.y-1.535,1.695-p.y,.086-Math.abs(p.x),p.z-.018,head-.3);
  },.012);
  ponchoLayer.visible=false; bandolierLayer.visible=false; suspenderLayer.visible=false; ammoBeltLayer.visible=false; neckerchiefLayer.visible=false; faceCover.visible=false;
  const chaps=fittedPlayerLayer(actor,'Fitted leather chaps','#7a4a28',p=>Math.min(p.y-.3,.93-p.y,Math.abs(p.x)-.04,.27-Math.abs(p.x),p.z+.025),.012);
  chaps.visible=false;
  const hat=addHat('#30271f'); hat.children[2]!.name='Hat band';
  const hatBand=(hat.children[2] as THREE.Mesh).material as THREE.MeshStandardMaterial;
  const hatStarShape=new THREE.Shape();
  for(let i=0;i<10;i++) { const angle=-Math.PI/2+i*Math.PI/5, radius=i%2===0?.022:.010, x=Math.cos(angle)*radius,y=Math.sin(angle)*radius; if(i===0) hatStarShape.moveTo(x,y); else hatStarShape.lineTo(x,y); }
  hatStarShape.closePath();
  const hatBadge=new THREE.Mesh(new THREE.ShapeGeometry(hatStarShape),new THREE.MeshStandardMaterial({color:'#c6a158',metalness:.48,roughness:.42,side:THREE.DoubleSide}));
  hatBadge.name='Hat star badge'; hatBadge.position.set(0,1.835,.088); hatBadge.castShadow=true; hatBadge.visible=false; hat.add(hatBadge);
  const topHatFelt=new THREE.MeshStandardMaterial({color:'#17191b',roughness:.94});
  const topHatCrown=new THREE.Mesh(new THREE.CylinderGeometry(.078,.092,.22,28),topHatFelt);
  topHatCrown.position.y=1.88; topHatCrown.castShadow=true; topHatCrown.visible=false; hat.add(topHatCrown);
  const topHatBand=new THREE.Mesh(new THREE.CylinderGeometry(.093,.093,.025,28),new THREE.MeshStandardMaterial({color:'#8d4c3d',roughness:.86}));
  topHatBand.position.y=1.80; topHatBand.castShadow=true; topHatBand.visible=false; hat.add(topHatBand);
  attachAtRestPose(actor.root, actor.model, hat, 'rp_nathan_animated_003_walking_head_07');
  const silhouettes=makeWardrobeSilhouettes();
  for(const group of [silhouettes.duster,silhouettes.serape,silhouettes.bandolier]) attachAtRestPose(actor.root,actor.model,group,'rp_nathan_animated_003_walking_spine_01_03');
  const sheriffBadge=marshalBadge(); sheriffBadge.visible=false;
  attachAtRestPose(actor.root,actor.model,sheriffBadge,'rp_nathan_animated_003_walking_spine_01_03');
  varyActorFace(actor,faceSeed);
  addDrifterDetails(actor,attachAtRestPose);
  westernKits.set(actor,createWesternKit(actor,attachAtRestPose));
  playerCloth.set(actor,{chaps,torsoShirt,pants,boots,gloves,vest,coat,sleeves,hat,hatBand,hatBadge,bandana:western.bandana,scarfRing:western.scarfRing,neckerchiefLayer,ammoBeltLayer,vestDetails:western.leather,hardware:western.hardware,fringes:western.fringes,ponchoLayer,bandolierLayer,suspenderLayer,faceCover,sheriffBadge,topHatCrown,topHatBand,...silhouettes});
  equipWardrobe(actor,'frontier-ranger');
  return actor;
}

export function createTownsperson(template: ActorModel, position: THREE.Vector3, color: string, seed: number): Actor {
  // This map's population is the male cast supplied for the new western
  // story. Retired generic women/children must not reappear through an older
  // railway or settlement spawn path.
  const crowdVariant = seed >= .5 ? template.crowdMale : undefined;
  const selected = crowdVariant ?? template;
  const actor = makeActor(selected);
  actor.root.position.copy(position);
  actor.root.rotation.y = seed * Math.PI * 2;
  // The uploaded cowboy is a finished, fully dressed scan. When it is used as
  // the compact map's male actor template, preserve its authored face and
  // clothes instead of adding the retired procedural wardrobe over it.
  if (template.customAvatar) return actor;
  const coat = `#${new THREE.Color(color).multiplyScalar(seed > 0.5 ? 0.58 : 0.66).getHexString()}`;
  if (crowdVariant) {
    // These CC0 crowd assets have their own skinned clothing and walk/run
    // animations. Tint their authored fabric and mount a hat to their actual
    // head bone; don't add Nathan-specific shells over a different skeleton.
    const westernTint = new THREE.Color(seed > .82 ? '#e9dbc1' : '#dfc59f');
    actor.model.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const tint = (source: THREE.Material): THREE.Material => {
        if (!(source instanceof THREE.MeshStandardMaterial)) return source;
        const material = source.clone();
        material.color.multiply(westernTint);
        return material;
      };
      object.material = Array.isArray(object.material) ? object.material.map(tint) : tint(object.material);
    });
    fittedVest(actor).color.set(coat);
    attachAtRestPose(actor.root, actor.model, addHat(seed > .76 ? '#6d523b' : '#49372b', seed * .14), 'Head');
  } else {
    attachAtRestPose(actor.root, actor.model, addFrontierClothes(coat), 'rp_nathan_animated_003_walking_spine_01_03');
    if (seed < .85) fittedVest(actor).color.set(coat);
    if (seed > .17) attachAtRestPose(actor.root, actor.model, addHat(seed > 0.5 ? '#514333' : '#71533a', seed*2-1), 'rp_nathan_animated_003_walking_head_07');
  }
  // Vary stature, build and complexion while retaining shared source textures.
  const scale = .94 + seed*.11;
  actor.root.scale.set(scale*(.94 + seed*.11),scale,scale*(.96+seed*.07));
  const tint = new THREE.Color().setRGB(.82+seed*.18,.79+seed*.20,.76+seed*.23);
  actor.model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object.name==='Fitted player vest') return;
    const vary = (source: THREE.Material): THREE.Material => {
      if (!(source instanceof THREE.MeshStandardMaterial)) return source;
      const material=source.clone(); material.color.multiply(tint); return material;
    };
    object.material=Array.isArray(object.material) ? object.material.map(vary) : vary(object.material);
  });
  const headName = crowdVariant ? 'Head' : 'rp_nathan_animated_003_walking_head_07';
  varyActorFace(actor,seed,headName);
  return actor;
}

export function createEnemy(template: ActorModel, position: THREE.Vector3, bounty: boolean, seed: number): Enemy {
  const actor = makeActor(template);
  setActorShadowCasting(actor, true);
  actor.root.position.copy(position);
  actor.root.rotation.y = seed * Math.PI * 2;
  if (!template.customAvatar) {
    attachAtRestPose(actor.root, actor.model, addFrontierClothes(bounty ? '#694039' : '#504638'), 'rp_nathan_animated_003_walking_spine_01_03');
    attachAtRestPose(actor.root, actor.model, addHat(bounty ? '#431f1d' : '#3b3025'), 'rp_nathan_animated_003_walking_head_07');
    varyActorFace(actor,seed);
  }
  return {
    root: actor.root,
    mixer: actor.mixer,
    action: actor.currentAction,
    currentAction: actor.currentAction,
    health: bounty ? 140 : 85,
    dead: false,
    cooldown: 1.3 + seed,
    bounty,
    seed,
  };
}

export function selectActorAnimation(actor: Actor | Enemy, running: boolean): void {
  const possible = actor as Partial<Actor>;
  const next = running ? possible.runAction : possible.walkAction;
  if (!next || next === possible.currentAction) return;
  next.reset().play();
  if (possible.currentAction) next.crossFadeFrom(possible.currentAction, 0.2, true);
  possible.currentAction = next;
}

export function advanceActor(actor: Actor | Enemy, delta: number, moving: boolean, running: boolean, pace?: number): void {
  const possible = actor as Partial<Actor>;
  if (possible.gait) { updateCivilianGait(possible.gait, delta, moving, running); return; }
  if (possible.idleAction && !moving) {
    const idle = possible.idleAction;
    if (possible.currentAction !== idle) {
      idle.reset().play();
      if (possible.currentAction) idle.crossFadeFrom(possible.currentAction, 0.18, true);
      possible.currentAction = idle;
    }
    possible.idleFadeActive = false;
    idle.enabled = true;
    idle.paused = false;
    idle.timeScale = 1;
    idle.play();
    possible.mixer?.update(delta);
    return;
  }
  if (!moving && delta <= 0 && !possible.idleFadeActive) return;
  if (!moving && possible.currentAction?.paused && !possible.idleFadeActive) return;
  if (moving) selectActorAnimation(actor, running);
  if (possible.currentAction) {
    const action = possible.currentAction;
    if (moving) {
      if (possible.idleFadeActive || action.paused || !action.enabled) {
        action.stopFading();
        action.reset();
        action.fadeIn(0.16);
      }
      possible.idleFadeActive = false;
      action.paused = false;
      action.enabled = true;
      // The bundled character has an authored walk cycle but no run clip.
      // Its root track moves at walkSpeed, so matching playback to actual
      // travel keeps footfalls planted as the cycle accelerates into a run.
      const targetTimeScale = pace === undefined
        ? (running ? 1.55 : 1)
        : THREE.MathUtils.clamp(pace, running ? 1.2 : 0.8, running ? 2.65 : 1.65);
      action.timeScale = THREE.MathUtils.damp(action.timeScale, targetTimeScale, 9, delta);
      action.play();
      possible.mixer?.update(delta);
    } else {
      if (!possible.idleFadeActive) {
        if (action.paused || !action.enabled) {
          action.stopFading();
          action.reset();
          action.fadeIn(0.04);
        }
        action.fadeOut(0.18);
        possible.idleFadeActive = true;
      }
      action.paused = false;
      action.enabled = true;
      action.timeScale = THREE.MathUtils.damp(action.timeScale, 0, 12, delta);
      possible.mixer?.update(delta);
      if (action.getEffectiveWeight() <= 0.01) {
        action.stopFading();
        action.enabled = false;
        action.paused = true;
        action.time = 0;
        possible.idleFadeActive = false;
      }
    }
  }
}

