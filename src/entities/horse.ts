import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { createLeatherMaps, createRustMaps } from '../world/materials';
import type { WorldRefs } from '../types';

export interface Horse {
  root: THREE.Group;
  geometryParts: Array<{ geometry: THREE.BufferGeometry; basePositions: Float32Array; baseNormals?: Float32Array }>;
  rig: { legs: Array<{ upper: THREE.Bone; lower: THREE.Bone; hoof: THREE.Bone }>; head: THREE.Bone; tail: THREE.Bone };
  mounted: boolean;
  gaitTime: number;
  groundY: number;
  wasMoving: boolean;
  coat: { tint: { value: THREE.Color }; strength: { value: number }; dapple: { value: number }; pale: { value: number } };
  model: THREE.Group;
  mane: THREE.Group;
  baseScale: THREE.Vector3;
  basePosition: THREE.Vector3;
}

export const horseCoats = [
  { id:'original', name:'Midnight black', price:0, tint:'#191612', strength:.98, shape:[1,1,1], dapple:.035 },
  { id:'bay', name:'Dark bay', price:85, tint:'#71391f', strength:.98, shape:[1.025,.98,1.01], dapple:0 },
  { id:'black', name:'Smoky gray', price:120, tint:'#62584d', strength:.98, shape:[1.01,.985,.98], dapple:.18 },
  { id:'gray', name:'Pearl white', price:20, tint:'#e9e2d2', strength:.97, shape:[.97,1.025,1], dapple:.12 },
  { id:'palomino', name:'Palomino', price:130, tint:'#c9954f', strength:.96, shape:[.98,1.02,1.025], dapple:0 },
  { id:'buckskin', name:'Buckskin', price:105, tint:'#a67c45', strength:.96, shape:[1.015,.985,1.015], dapple:0 },
] as const;
export type HorseCoatId = typeof horseCoats[number]['id'];

const maneColors: Record<HorseCoatId,string> = {
  original:'#14100d', bay:'#2e1c14', black:'#3e342c', gray:'#e7dfd0',
  palomino:'#e5c58d', buckskin:'#423026',
};

function refineHorseShape(geometry: THREE.BufferGeometry): void {
  const p=geometry.getAttribute('position'), n=geometry.getAttribute('normal');
  for(let i=0;i<p.count;i++) {
    const y=p.getY(i), z=p.getZ(i);
    const torso=THREE.MathUtils.smoothstep(z,-.78,-.48)*(1-THREE.MathUtils.smoothstep(z,.30,.58))
      *THREE.MathUtils.smoothstep(y,-.38,-.05);
    const face=THREE.MathUtils.smoothstep(z,.55,.88)*THREE.MathUtils.smoothstep(y,.06,.35);
    const width=1-.11*torso-.10*face;
    p.setX(i,p.getX(i)*width);
    if(n) {
      const nx=n.getX(i)/width, ny=n.getY(i), nz=n.getZ(i), length=Math.hypot(nx,ny,nz)||1;
      n.setXYZ(i,nx/length,ny/length,nz/length);
    }
  }
  p.needsUpdate=true; if(n) n.needsUpdate=true;
}

let blackHorseSource: Promise<GLTF> | undefined;

/** Load the user's black horse as the actual, rigged rideable horse. */
export async function loadHorseVisual(): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  try {
    blackHorseSource ??= loader.loadAsync('/models/imported/black-horse.glb').catch((error) => {
      blackHorseSource = undefined;
      throw error;
    });
    const gltf = await blackHorseSource;
    const model = new THREE.Group();
    model.name = 'User Black Horse · Rideable';
    const source = gltf.scene;
    source.updateMatrixWorld(true);
    source.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const geometry = object.geometry.clone();
      geometry.applyMatrix4(object.matrixWorld);
      const material = Array.isArray(object.material)
        ? object.material.map((entry) => entry.clone())
        : object.material.clone();
      const copy = new THREE.Mesh(geometry, material);
      copy.name = object.name;
      copy.castShadow = true;
      copy.receiveShadow = true;
      model.add(copy);
    });
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = 2.12 / Math.max(0.01, bounds.max.y - bounds.min.y);
    const fit = new THREE.Matrix4().makeScale(scale, scale, scale);
    fit.setPosition(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    model.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.applyMatrix4(fit);
    });
    model.userData.frontierHorse = true;
    model.updateMatrixWorld(true);
    return model;
  } catch {
    const fallback = await loader.loadAsync('/models/white-horse.glb').catch(() => loader.loadAsync('/models/draft-horse.glb'));
    return fallback.scene.clone(true) as THREE.Group;
  }
}

/** Cheap bind-pose copy for cart teams and stable displays; geometry remains
 * shared with the loaded GLB and only per-instance materials are cloned. */
export async function loadStaticHorseVisual(): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  blackHorseSource ??= loader.loadAsync('/models/imported/black-horse.glb').catch((error) => {
    blackHorseSource = undefined;
    throw error;
  });
  const gltf = await blackHorseSource;
  const model = gltf.scene.clone(true) as THREE.Group;
  model.name = 'Static black horse team';
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const scale = 2.0 / Math.max(0.01, bounds.max.y - bounds.min.y);
  const center = bounds.getCenter(new THREE.Vector3());
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  model.userData.frontierHorse = true;
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const clone = (material: THREE.Material): THREE.Material => material.clone();
    object.material = Array.isArray(object.material) ? object.material.map(clone) : clone(object.material);
    object.castShadow = false;
    object.receiveShadow = false;
  });
  return model;
}

/** Fine, tapered mane strands follow the ridge of the horse's neck. */
function makeMane(): THREE.Group {
  const positions:number[]=[], colors:number[]=[], indices:number[]=[];
  const ridge=[.34,.38,.43,.49,.56,.63,.67,.72,.75,.78,.80,.82,.86,.91,.82];
  const ridgeY=(z:number):number=>{
    const t=THREE.MathUtils.clamp(z/.05,0,ridge.length-1), i=Math.floor(t);
    return THREE.MathUtils.lerp(ridge[i]!,ridge[Math.min(i+1,ridge.length-1)]!,t-i);
  };
  let seed=721;
  const random=():number=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296;};
  const strand=(a:THREE.Vector3,b:THREE.Vector3,c:THREE.Vector3,width:number,shade:number):void=>{
    const base=positions.length/3;
    for(let j=0;j<=5;j++) {
      const t=j/5, u=1-t, x=u*u*a.x+2*u*t*b.x+t*t*c.x,
        y=u*u*a.y+2*u*t*b.y+t*t*c.y, z=u*u*a.z+2*u*t*b.z+t*t*c.z;
      const w=width*(.75+.25*Math.sin(t*Math.PI))*(1-t*.96);
      positions.push(x,y,z-w,x,y,z+w);
      const v=shade*(.83+t*.17); colors.push(v,v,v,v,v,v);
      if(j<5) {const k=base+j*2; indices.push(k,k+1,k+2,k+1,k+3,k+2);}
    }
  };
  for(let i=0;i<190;i++) {
    const z=.07+random()*.62, y=ridgeY(z), x=(random()-.5)*.035;
    const length=.08+random()*.10;
    strand(new THREE.Vector3(x,y-.012,z),
      new THREE.Vector3(-.06-random()*.03,y+.012,z-.035),
      new THREE.Vector3(-.10-random()*.035,y-length,z-.045-random()*.05),
      .0018+random()*.0035,.65+random()*.35);
  }
  for(let i=0;i<36;i++) {
    const x=(random()-.5)*.075;
    strand(new THREE.Vector3(x,.88,.65+random()*.025),new THREE.Vector3(x*.9,.85,.72),
      new THREE.Vector3(x*.65,.72+random()*.035,.76+random()*.025),.0025,.72+random()*.28);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setIndex(indices); geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); geometry.computeVertexNormals();
  const material=new THREE.MeshPhysicalMaterial({color:maneColors.original,vertexColors:true,side:THREE.DoubleSide,
    roughness:.76,sheen:.55,sheenRoughness:.7});
  const group=new THREE.Group(); group.add(new THREE.Mesh(geometry,material)); return group;
}

function colorMane(mane: THREE.Group,id: HorseCoatId): void {
  mane.traverse(o=>{if(o instanceof THREE.Mesh && o.material instanceof THREE.MeshPhysicalMaterial) o.material.color.set(maneColors[id]);});
}

function setCoatUniforms(uniforms: Horse['coat'], id: HorseCoatId): void {
  const coat=horseCoats.find(c=>c.id===id)!;
  uniforms.tint.value.set(coat.tint);
  uniforms.strength.value=coat.strength;
  uniforms.dapple.value=coat.dapple;
  uniforms.pale.value=id==='gray' ? 1 : 0;
}

export function setHorseCoat(horse: Horse, id: HorseCoatId): void {
  const coat=horseCoats.find(c=>c.id===id); if(!coat) return;
  setCoatUniforms(horse.coat,id);
  const shape=new THREE.Vector3(...coat.shape as [number,number,number]);
  horse.model.scale.copy(horse.baseScale).multiply(shape);
  horse.model.position.copy(horse.basePosition).multiply(shape);
  horse.mane.scale.copy(horse.model.scale); horse.mane.position.copy(horse.model.position);
  colorMane(horse.mane,id);
}

// Sales horses share a read-only bind pose. The ridden horse deforms its own geometry.
const displayGeometry = new WeakMap<Horse, THREE.BufferGeometry[]>();
export function createHorseDisplay(horse: Horse, id: HorseCoatId, time: { value: number }): THREE.Group {
  let geometry=displayGeometry.get(horse);
  if (!geometry) {
    geometry=horse.geometryParts.map(part=>{
      const g=part.geometry.clone();
      (g.getAttribute('position').array as Float32Array).set(part.basePositions);
      if(part.baseNormals) (g.getAttribute('normal').array as Float32Array).set(part.baseNormals);
      g.computeBoundingSphere();
      return g;
    });
    displayGeometry.set(horse,geometry);
  }
  const uniforms: Horse['coat']={ tint:{value:new THREE.Color()}, strength:{value:0}, dapple:{value:0}, pale:{value:0} };
  setCoatUniforms(uniforms,id);
  const model=cloneSkeleton(horse.model) as THREE.Group, coat=horseCoats.find(c=>c.id===id)!;
  const shape=new THREE.Vector3(...coat.shape as [number,number,number]);
  model.scale.copy(horse.baseScale).multiply(shape);
  model.position.copy(horse.basePosition).multiply(shape);
  let index=0;
  model.traverse(object=>{
    if(!(object instanceof THREE.Mesh)) return;
    object.geometry=geometry![index++]!;
    const copy=(source: THREE.Material): THREE.Material=>{
      const material=source.clone();
      if(material instanceof THREE.MeshStandardMaterial) applyHorseCoatShader(material,uniforms,time,horseCoats.findIndex(c=>c.id===id)*1.7);
      return material;
    };
    object.material=Array.isArray(object.material) ? object.material.map(copy) : copy(object.material);
    object.castShadow=true; object.receiveShadow=true; object.frustumCulled=true;
  });
  const mane=horse.mane.clone(true);
  mane.traverse(o=>{if(o instanceof THREE.Mesh && !Array.isArray(o.material)) o.material=o.material.clone();});
  mane.scale.copy(model.scale); mane.position.copy(model.position); colorMane(mane,id);
  const root=new THREE.Group(); root.scale.set(0.9,0.96,0.9); root.add(model,mane); return root;
}

function applyHorseCoatShader(material: THREE.MeshStandardMaterial, coat: Horse['coat'], time?: { value: number }, phase=0): void {
  material.onBeforeCompile=shader=>{
    shader.uniforms.uCoatTint=coat.tint; shader.uniforms.uCoatStrength=coat.strength; shader.uniforms.uDapple=coat.dapple; shader.uniforms.uPale=coat.pale;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vCoatPosition;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvCoatPosition=position;');
    if(time) {
      shader.uniforms.uIdleTime=time; shader.uniforms.uIdlePhase={value:phase};
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float uIdleTime; uniform float uIdlePhase;')
        .replace('vCoatPosition=position;',`vCoatPosition=position;
          float head=smoothstep(.42,.72,position.z)*smoothstep(.02,.35,position.y);
          float tail=1.0-smoothstep(-.95,-.74,position.z);
          transformed.y+=head*sin(uIdleTime*1.15+uIdlePhase)*.014;
          transformed.x+=tail*sin(uIdleTime*1.8+uIdlePhase)*.018;`);
    }
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform vec3 uCoatTint;\nuniform float uCoatStrength; uniform float uDapple; uniform float uPale; varying vec3 vCoatPosition;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        float coatLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        float spots=sin(vCoatPosition.z*44.0+sin(vCoatPosition.y*32.0))*sin(vCoatPosition.y*46.0+sin(vCoatPosition.x*35.0));
        float hair=sin(vCoatPosition.z*160.0+sin(vCoatPosition.y*90.0))*sin(vCoatPosition.y*190.0);
        float coatDetail=mix(.78,1.18,clamp(coatLuma,0.0,1.0));
        diffuseColor.rgb=mix(diffuseColor.rgb,uCoatTint*coatDetail,uCoatStrength)*(1.0+spots*.14*uDapple)*(1.0+hair*.025);
        vec3 ivory=mix(vec3(.47,.43,.37),vec3(.86,.83,.76),clamp(coatLuma*1.7,0.0,1.0));
        diffuseColor.rgb=mix(diffuseColor.rgb,ivory,uPale*smoothstep(.018,.13,coatLuma));
        float muzzle=smoothstep(.86,.95,vCoatPosition.z)*(1.0-smoothstep(.50,.64,vCoatPosition.y));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.17,.15)*(0.7+coatLuma),muzzle*uPale*.72);`);
  };
  material.customProgramCacheKey=()=> time ? 'horse-coat-idle-v1' : 'horse-coat-v2';
}

type HorseRig = Horse['rig'];

function makeHorseRig(model: THREE.Group): { geometryParts: Horse['geometryParts']; rig: HorseRig } {
  const meshes: THREE.Mesh[] = [];
  model.traverse(object => { if (object instanceof THREE.Mesh) meshes.push(object); });
  const geometryParts: Horse['geometryParts'] = [];
  const bones: THREE.Bone[] = [];
  const importedHorse = model.userData.frontierHorse === true;
  const modelBounds = new THREE.Box3().setFromObject(model);
  const modelSize = modelBounds.getSize(new THREE.Vector3());
  const rootBone = new THREE.Bone(); rootBone.name = 'HorseRoot'; bones.push(rootBone);
  const addBone = (name: string, parent: THREE.Bone, position: THREE.Vector3): THREE.Bone => {
    const bone = new THREE.Bone(); bone.name = name; bone.position.copy(position); parent.add(bone); bones.push(bone); return bone;
  };
  const legs: HorseRig['legs'] = [];
  for (let q = 0; q < 4; q++) {
    const fore = q < 2, side = q % 2 === 0 ? -1 : 1, pivotZ = fore ? 0.2 : -0.72;
    const upper = addBone((fore ? 'Fore' : 'Hind') + (side < 0 ? 'Left' : 'Right') + 'Upper', rootBone, importedHorse
      ? new THREE.Vector3(side * modelSize.x * 0.22, modelSize.y * 0.43, modelBounds.min.z + modelSize.z * (fore ? 0.73 : 0.26))
      : new THREE.Vector3(side * 0.14, -0.08, pivotZ));
    const lower = addBone((fore ? 'Fore' : 'Hind') + (side < 0 ? 'Left' : 'Right') + 'Lower', upper, new THREE.Vector3(0, importedHorse ? -modelSize.y * 0.21 : -0.34, 0));
    const hoof = addBone((fore ? 'Fore' : 'Hind') + (side < 0 ? 'Left' : 'Right') + 'Hoof', lower, new THREE.Vector3(0, importedHorse ? -modelSize.y * 0.15 : -0.31, 0));
    legs.push({ upper, lower, hoof });
  }
  const head = addBone('Head', rootBone, importedHorse
    ? new THREE.Vector3(0, modelBounds.min.y + modelSize.y * 0.65, modelBounds.max.z - modelSize.z * 0.12)
    : new THREE.Vector3(0, 0.08, 0.45));
  const tail = addBone('Tail', rootBone, importedHorse
    ? new THREE.Vector3(0, modelBounds.min.y + modelSize.y * 0.29, modelBounds.min.z + modelSize.z * 0.12)
    : new THREE.Vector3(0, 0.3, -0.73));

  for (const source of meshes) {
    const parent = source.parent;
    if (!parent) continue;
    const geometry = source.geometry.clone(); refineHorseShape(geometry);
    const position = geometry.getAttribute('position');
    const skinIndex = new Uint16Array(position.count * 4);
    const skinWeight = new Float32Array(position.count * 4);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const fore = importedHorse ? z > modelBounds.min.z + modelSize.z * 0.5 : z > -0.25;
      const legRegion = importedHorse
        ? (fore
          ? THREE.MathUtils.smoothstep(z, modelBounds.min.z + modelSize.z * 0.53, modelBounds.min.z + modelSize.z * 0.71)
          : 1 - THREE.MathUtils.smoothstep(z, modelBounds.min.z + modelSize.z * 0.29, modelBounds.min.z + modelSize.z * 0.49))
        : (fore ? THREE.MathUtils.smoothstep(z, -0.16, 0.04) : 1 - THREE.MathUtils.smoothstep(z, -0.68, -0.42));
      const legWeight = importedHorse
        ? (1 - THREE.MathUtils.smoothstep(y, modelSize.y * 0.13, modelSize.y * 0.39))
          * THREE.MathUtils.smoothstep(Math.abs(x), modelSize.x * 0.08, modelSize.x * 0.24)
          * (1 - THREE.MathUtils.smoothstep(Math.abs(x), modelSize.x * 0.47, modelSize.x * 0.57)) * legRegion
        : (1 - THREE.MathUtils.smoothstep(y, -0.34, -0.1))
          * THREE.MathUtils.smoothstep(Math.abs(x), 0.025, 0.09)
          * (1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.25, 0.33)) * legRegion;
      const headWeight = importedHorse
        ? THREE.MathUtils.smoothstep(z, modelBounds.max.z - modelSize.z * 0.31, modelBounds.max.z - modelSize.z * 0.08)
          * THREE.MathUtils.smoothstep(y, modelSize.y * 0.55, modelSize.y * 0.73)
        : THREE.MathUtils.smoothstep(z, 0.45, 0.88) * THREE.MathUtils.smoothstep(y, -0.15, 0.2);
      const tailWeight = importedHorse
        ? (1 - THREE.MathUtils.smoothstep(z, modelBounds.min.z + modelSize.z * 0.10, modelBounds.min.z + modelSize.z * 0.28))
          * THREE.MathUtils.smoothstep(y, modelSize.y * 0.21, modelSize.y * 0.35)
          * (1 - THREE.MathUtils.smoothstep(Math.abs(x), modelSize.x * 0.13, modelSize.x * 0.43))
        : (1 - THREE.MathUtils.smoothstep(z, -0.95, -0.73))
          * (1 - THREE.MathUtils.smoothstep(y, 0.2, 0.44))
          * (1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.05, 0.18));
      const offset = i * 4;
      skinIndex[offset] = 0; skinWeight[offset] = 1;
      if (headWeight > 0.001) {
        skinIndex[offset + 1] = bones.indexOf(head); skinWeight[offset] = 1 - headWeight; skinWeight[offset + 1] = headWeight;
      } else if (tailWeight > 0.001) {
        skinIndex[offset + 1] = bones.indexOf(tail); skinWeight[offset] = 1 - tailWeight; skinWeight[offset + 1] = tailWeight;
      } else if (legWeight > 0.001) {
        const q = (fore ? 0 : 2) + (x > 0 ? 1 : 0), leg = legs[q]!;
        const hoofMix = importedHorse
          ? 1 - THREE.MathUtils.smoothstep(y, modelSize.y * 0.055, modelSize.y * 0.18)
          : 1 - THREE.MathUtils.smoothstep(y, -0.82, -0.64);
        const upperMix = importedHorse
          ? THREE.MathUtils.smoothstep(y, modelSize.y * 0.22, modelSize.y * 0.42)
          : THREE.MathUtils.smoothstep(y, -0.52, -0.32);
        const lowerMix = Math.max(0, 1 - hoofMix - upperMix);
        const total = Math.max(0.001, hoofMix + upperMix + lowerMix);
        skinWeight[offset] = 1 - legWeight;
        skinIndex[offset + 1] = bones.indexOf(leg.upper); skinWeight[offset + 1] = legWeight * upperMix / total;
        skinIndex[offset + 2] = bones.indexOf(leg.lower); skinWeight[offset + 2] = legWeight * lowerMix / total;
        skinIndex[offset + 3] = bones.indexOf(leg.hoof); skinWeight[offset + 3] = legWeight * hoofMix / total;
      }
    }
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    const skinned = new THREE.SkinnedMesh(geometry, source.material);
    skinned.name = source.name; skinned.position.copy(source.position); skinned.quaternion.copy(source.quaternion); skinned.scale.copy(source.scale);
    skinned.castShadow = true; skinned.receiveShadow = true; skinned.frustumCulled = false;
    rootBone.position.copy(source.position); rootBone.quaternion.copy(source.quaternion); rootBone.scale.copy(source.scale);
    parent.add(rootBone); parent.add(skinned); parent.remove(source);
    model.updateMatrixWorld(true);
    skinned.bind(new THREE.Skeleton(bones));
    const normal = geometry.getAttribute('normal');
    const basePositions = Float32Array.from(position.array as ArrayLike<number>);
    const baseNormals = normal ? Float32Array.from(normal.array as ArrayLike<number>) : undefined;
    geometryParts.push({ geometry, basePositions, baseNormals });
  }
  return { geometryParts, rig: { legs, head, tail } };
}

export async function createHorse(scene: THREE.Scene, refs: WorldRefs): Promise<Horse> {
  const root = new THREE.Group();
  // The sourced stallion reads overlarge in the low third-person camera. Trim
  // its width/height uniformly enough to keep tack and the rider seat aligned.
  root.scale.set(0.9, 0.96, 0.9);
  const model = await loadHorseVisual();
  model.updateMatrixWorld(true);
  if (model.userData.frontierHorse !== true) {
    const bounds = new THREE.Box3().setFromObject(model);
    const modelHeight = Math.max(0.01, bounds.max.y - bounds.min.y);
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = 2.12 / modelHeight;
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  }
  const coat={tint:{value:new THREE.Color(1,1,1)},strength:{value:0},dapple:{value:0},pale:{value:0}};
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const normalizeMaterial = (material: THREE.Material): void => {
      if (material instanceof THREE.MeshStandardMaterial) {
        material.metalness = 0;
        material.roughness = 0.84;
        material.emissive.set('#100b07');
        material.emissiveIntensity = 0.08;
        material.needsUpdate = true;
        applyHorseCoatShader(material, coat);
      }
    };
    if (Array.isArray(object.material)) object.material.forEach(normalizeMaterial);
    else normalizeMaterial(object.material);
  });
  const { geometryParts, rig } = makeHorseRig(model);
  root.add(model);
  const mane=makeMane(); mane.scale.copy(model.scale); mane.position.copy(model.position); root.add(mane);
  const tack = new THREE.Group();
  const leatherMaps = createLeatherMaps(384);
  const rustMaps = createRustMaps(256);
  const saddleLeather = new THREE.MeshPhysicalMaterial({ color: '#b8997b', map: leatherMaps.map, normalMap: leatherMaps.normalMap, normalScale: new THREE.Vector2(0.32, 0.32), roughnessMap: leatherMaps.roughnessMap, roughness: 0.72, clearcoat: 0.12, clearcoatRoughness: 0.8 });
  const blanket = new THREE.MeshPhysicalMaterial({ color: '#6d382e', roughness: 0.96, side: THREE.DoubleSide });
  const iron = new THREE.MeshStandardMaterial({ color: '#a69888', map: rustMaps.map, normalMap: rustMaps.normalMap, roughnessMap: rustMaps.roughnessMap, metalness: 0.3, roughness: 0.76 });
  const padGeometry=new THREE.PlaneGeometry(.70,.98,16,8);
  padGeometry.rotateX(-Math.PI/2);
  const padPositions=padGeometry.getAttribute('position');
  for (let i=0;i<padPositions.count;i++) {
    const x=padPositions.getX(i), z=padPositions.getZ(i);
    padPositions.setY(i,1.25-.20*Math.pow(Math.abs(x)/.35,1.8)-.025*Math.pow(z/.49,2));
    padPositions.setZ(i,z-.04);
  }
  padGeometry.computeVertexNormals();
  const saddlePad = new THREE.Mesh(padGeometry, blanket); tack.add(saddlePad);
  const seat = new THREE.Mesh(new RoundedBoxGeometry(.43,.105,.63,3,.052), saddleLeather);
  seat.position.set(0, 1.31, -0.02); seat.castShadow = true; tack.add(seat);
  const cantle = new THREE.Mesh(new RoundedBoxGeometry(.43,.19,.09,3,.043), saddleLeather);
  cantle.position.set(0, 1.41, -0.33); cantle.rotation.x = -0.22; tack.add(cantle);
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.065, 0.18, 10), saddleLeather);
  horn.position.set(0, 1.49, 0.22); tack.add(horn);
  for (const side of [-1, 1]) {
    const fender = new THREE.Mesh(new RoundedBoxGeometry(.085,.36,.43,3,.035), saddleLeather);
    fender.position.set(side * 0.25, 1.04, 0.08); fender.rotation.x = -0.16; tack.add(fender);
    const stirrup = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 7, 14), iron);
    stirrup.position.set(side * 0.33, 0.77, 0.12); stirrup.rotation.y = Math.PI / 2; tack.add(stirrup);
    const bag = new THREE.Mesh(new RoundedBoxGeometry(.21,.29,.34,3,.055), saddleLeather);
    bag.position.set(side * 0.25, 1.05, -0.49); bag.rotation.x = -0.12; bag.castShadow = true; tack.add(bag);
    const flap = new THREE.Mesh(new RoundedBoxGeometry(.23,.06,.28,3,.028), saddleLeather);
    flap.position.set(side * 0.25, 1.23, -0.5); tack.add(flap);
  }
  const straps:THREE.BufferGeometry[]=[];
  const strap=(points:Array<[number,number,number]>, radius:number):void=>{
    const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    straps.push(new THREE.TubeGeometry(curve,14,radius,5,false));
  };
  for(const side of [-1,1]) {
    strap([[side*.09,2.02,.88],[side*.16,1.90,.96],[side*.15,1.75,1.07],[side*.11,1.65,1.17]],.012);
    strap([[side*.11,1.65,1.17],[side*.24,1.50,.85],[side*.26,1.40,.49],[side*.13,1.45,.20]],.008);
  }
  strap([[-.11,1.65,1.17],[-.07,1.72,1.21],[0,1.74,1.22],[.07,1.72,1.21],[.11,1.65,1.17]],.014);
  const harness=new THREE.Mesh(mergeGeometries(straps)!,saddleLeather); tack.add(harness);
  for(const geometry of straps) geometry.dispose();
  tack.traverse(object => { if (object instanceof THREE.Mesh) object.receiveShadow = true; });
  root.add(tack);
  root.position.set(refs.horsePosition.x, refs.terrainHeight(refs.horsePosition.x, refs.horsePosition.z), refs.horsePosition.z);
  scene.add(root);
  return { root, geometryParts, rig, mounted: false, gaitTime: 0, groundY: root.position.y, wasMoving: false, coat,
    model, mane, baseScale:model.scale.clone(),basePosition:model.position.clone() };
}

const walkOffsets = [0, Math.PI, Math.PI * 1.5, Math.PI * 0.5];
const trotOffsets = [0, Math.PI, Math.PI, 0];
const gallopOffsets = [0, Math.PI * 0.5, Math.PI * 1.2, Math.PI * 1.55];

export function animateHorse(horse: Horse, delta: number, moving: boolean, mounted: boolean, pace = 0, airborne = 0, verticalOffset = 0): void {
  horse.mounted = mounted;
  const gaitRate = moving ? THREE.MathUtils.clamp(4.6 + pace * 0.48, 4.9, 18.5) : 1.1;
  const gallop = THREE.MathUtils.smoothstep(pace, 6, 10);
  const trot = THREE.MathUtils.smoothstep(pace, 2, 4);
  const stride = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.24, 0.49, trot), 0.78, gallop);
  horse.gaitTime += delta * (moving ? gaitRate : 0.75);
  for (let q = 0; q < 4; q++) {
    const offset = THREE.MathUtils.lerp(THREE.MathUtils.lerp(walkOffsets[q]!, trotOffsets[q]!, trot), gallopOffsets[q]!, gallop);
    const phase = horse.gaitTime + offset;
    const swing = moving ? Math.sin(phase) * stride : 0;
    const lift = moving ? Math.max(0, Math.cos(phase)) * stride : 0;
    const airborneReach = q < 2 ? -0.48 : 0.38;
    const leg = horse.rig.legs[q]!;
    leg.upper.rotation.x = THREE.MathUtils.lerp(swing, airborneReach, airborne);
    leg.lower.rotation.x = THREE.MathUtils.lerp(lift * (q < 2 ? 0.8 : 0.6), 0.82 * airborne, airborne);
    leg.hoof.rotation.x = THREE.MathUtils.lerp(-leg.lower.rotation.x * 0.42 - swing * 0.12, -0.38 * airborne, airborne);
  }
  horse.rig.head.rotation.x = Math.sin(horse.gaitTime * (moving ? 2.1 : 1.15)) * (moving ? 0.045 + gallop * 0.035 : 0.025) - airborne * 0.16;
  horse.rig.head.rotation.y = Math.sin(horse.gaitTime * 0.58) * 0.035;
  horse.rig.tail.rotation.y = Math.sin(horse.gaitTime * (moving ? 1.35 : 0.82)) * (moving ? 0.18 : 0.1);
  horse.root.position.y = horse.groundY + verticalOffset + (moving ? Math.max(0, Math.sin(horse.gaitTime * 2)) * (0.035 + gallop * 0.07) : 0);
  horse.root.rotation.z = moving ? Math.sin(horse.gaitTime) * (0.018 + gallop * 0.025) : 0;
  horse.root.rotation.x = (moving ? Math.sin(horse.gaitTime * 2) * (0.012 + gallop * 0.03) : 0) - airborne * 0.12;
  horse.wasMoving = moving || airborne > 0;
}
