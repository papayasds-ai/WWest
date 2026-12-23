import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, waterLevelAt } from './terrain';
import { animalBody } from './animalAnatomy';
import { REGIONS, WILLOW_RANCH } from './landscape';

type Species = 'deer' | 'bison' | 'fox' | 'rabbit' | 'elk' | 'sheep' | 'dog' | 'coyote' | 'wolf' | 'eagle' | 'chicken'
  | 'moose' | 'mountain-goat' | 'arctic-fox' | 'snow-hare' | 'snow-wolf' | 'snowy-owl';
type Point = { x: number; z: number };
type Animal = Point & {
  id: number; species: Species; sex: 'female' | 'male'; age: number;
  homeX: number; homeZ: number; status: 'wild' | 'owned' | 'gone' | 'dead';
  following: boolean; heading: number; cooldown: number; pregnancy: number;
};
export type WildlifeSave = { animals: Animal[]; nextId: number };
type Profile = {
  name: string; body: [number, number, number]; leg: number; head: number;
  color: string; dark: string; light: string; ears: 'long' | 'point' | 'round';
  tail: 'short' | 'brush'; hoof: boolean; antlers?: 'branch' | 'curl';
};
const profiles: Record<Species, Profile> = {
  deer: { name: 'Deer', body: [.31,.39,.69], leg: .65, head: .23, color: '#9a6841', dark: '#533a2b', light: '#d2ae7c', ears: 'long', tail: 'short', hoof: true, antlers: 'branch' },
  bison: { name: 'Bison', body: [.63,.75,1.02], leg: .55, head: .43, color: '#654630', dark: '#3e2b20', light: '#97704b', ears: 'round', tail: 'short', hoof: true },
  fox: { name: 'Fox', body: [.23,.28,.51], leg: .28, head: .22, color: '#b85c29', dark: '#48352b', light: '#e4c7a0', ears: 'point', tail: 'brush', hoof: false },
  rabbit: { name: 'Rabbit', body: [.20,.25,.34], leg: .15, head: .17, color: '#917c66', dark: '#584b3f', light: '#c6b49b', ears: 'long', tail: 'short', hoof: false },
  elk: { name: 'Elk', body: [.42,.53,.85], leg: .86, head: .30, color: '#866040', dark: '#493428', light: '#c09b69', ears: 'long', tail: 'short', hoof: true, antlers: 'branch' },
  sheep: { name: 'Bighorn sheep', body: [.37,.46,.66], leg: .48, head: .25, color: '#a18765', dark: '#635039', light: '#d4bd93', ears: 'round', tail: 'short', hoof: true, antlers: 'curl' },
  dog: { name: 'Ranch dog', body: [.26,.34,.56], leg: .40, head: .25, color: '#9e7249', dark: '#4d392a', light: '#cfb28b', ears: 'point', tail: 'brush', hoof: false },
  coyote: { name: 'Coyote', body: [.27,.34,.58], leg: .47, head: .23, color: '#9c886b', dark: '#51483b', light: '#cbb99a', ears: 'point', tail: 'brush', hoof: false },
  wolf: { name: 'Gray wolf', body: [.32,.37,.66], leg: .52, head: .23, color: '#888579', dark: '#423d37', light: '#d1caba', ears: 'point', tail: 'brush', hoof: false },
  eagle: { name: 'Bald eagle', body: [.43,.27,.52], leg: .22, head: .18, color: '#ece3cc', dark: '#302c29', light: '#ca9d42', ears: 'point', tail: 'short', hoof: false },
  chicken: { name: 'Farm hen', body: [.24,.28,.35], leg: .20, head: .13, color: '#916349', dark: '#514036', light: '#b54836', ears: 'point', tail: 'short', hoof: false },
  moose: { name: 'Moose', body: [.52,.68,.92], leg: .9, head: .34, color: '#684a32', dark: '#45362b', light: '#b18a5c', ears: 'long', tail: 'short', hoof: true, antlers: 'branch' },
  'mountain-goat': { name: 'Mountain goat', body: [.34,.42,.62], leg: .62, head: .24, color: '#ddd9cd', dark: '#615d56', light: '#f5f0e5', ears: 'point', tail: 'short', hoof: true, antlers: 'curl' },
  'arctic-fox': { name: 'Arctic fox', body: [.24,.30,.53], leg: .30, head: .22, color: '#e4e3dc', dark: '#5a5650', light: '#fffdf4', ears: 'point', tail: 'brush', hoof: false },
  'snow-hare': { name: 'Snow hare', body: [.20,.25,.34], leg: .16, head: .17, color: '#e5e4df', dark: '#625d56', light: '#fffdf5', ears: 'long', tail: 'short', hoof: false },
  'snow-wolf': { name: 'Snow wolf', body: [.34,.39,.68], leg: .55, head: .24, color: '#c6c8c4', dark: '#4e5152', light: '#f0eee7', ears: 'point', tail: 'brush', hoof: false },
  'snowy-owl': { name: 'Snowy owl', body: [.45,.29,.53], leg: .22, head: .19, color: '#e7e5dc', dark: '#494945', light: '#fffdf4', ears: 'round', tail: 'short', hoof: false },
};
export const ranchLocation = WILLOW_RANCH;
const stationCenters=[-170,55,25,105,...REGIONS.map(r=>r.z)];
const RAIL_X=-112;
function insideRailSafetyZone(x:number,z:number): boolean {
  if(Math.abs(x-RAIL_X)<23) return true;
  return x>-148 && x<-77 && stationCenters.some(center=>Math.abs(z-center-14)<48);
}
function railSafePoint(x:number,z:number,sideX=x): Point {
  if(Math.abs(x-RAIL_X)<23) x=sideX>RAIL_X ? RAIL_X+24 : RAIL_X-24;
  if(x>-148 && x<-77) {
    for(const center of stationCenters) if(Math.abs(z-center-14)<48) {
      x=sideX>RAIL_X ? -74 : -150;
      break;
    }
  }
  return {x,z};
}
const habitats: Array<{ x: number; z: number; species: Species[] }> = [
  { x: -168, z: 12, species: ['deer','rabbit','fox'] },
  { x: 63, z: 75, species: ['bison','coyote','rabbit'] },
  { x: 82, z: -75, species: ['deer','bison','coyote'] },
  // A visible herd in the snow-touched river bend, clear of the dense pines.
  { x: 197, z: -230, species: ['deer','elk','fox'] },
  { x: 207, z: -172, species: ['sheep','coyote','rabbit'] },
  { x: -228, z: -102, species: ['sheep','fox','rabbit','eagle'] },
  { x: -1830, z: -1300, species: ['elk','fox','deer','wolf','mountain-goat'] },
  { x: -2110, z: -1120, species: ['deer','coyote','elk'] },
  { x: 1730, z: -1530, species: ['deer','fox','wolf','elk'] },
  { x: 2070, z: -1280, species: ['deer','coyote','rabbit','eagle'] },
  { x: -390, z: -2500, species: ['elk','arctic-fox','snow-hare','snow-wolf','moose','mountain-goat','snowy-owl'] },
  { x: 85, z: -2770, species: ['snow-hare','arctic-fox','mountain-goat','snowy-owl'] },
  { x: -650, z: -2680, species: ['snow-wolf','moose','elk'] },
  { x: 150, z: -2240, species: ['snow-hare','mountain-goat'] },
  { x: -2410, z: 750, species: ['coyote','sheep','rabbit','eagle','fox'] },
  { x: -2780, z: 1060, species: ['coyote','bison','rabbit'] },
  { x: -510, z: 1760, species: ['mountain-goat','sheep','elk','wolf','eagle'] },
  { x: -160, z: 2090, species: ['mountain-goat','deer','coyote'] },
  { x: 1260, z: 2070, species: ['deer','rabbit','fox','eagle','wolf'] },
  { x: 1590, z: 2340, species: ['deer','chicken','coyote','bison'] },
  { x: 2280, z: 180, species: ['deer','rabbit','fox','eagle'] },
  { x: 2530, z: 420, species: ['deer','chicken'] },
  { x: 186, z: 54, species: ['rabbit','eagle'] },
  { x: WILLOW_RANCH.x, z: WILLOW_RANCH.z, species: ['dog','sheep','chicken','chicken'] },
];
const speciesList = Object.keys(profiles) as Species[];
const animalModelFiles: Record<Species,string> = {
  deer:'deer.glb', bison:'bison.glb', fox:'fox.glb', rabbit:'rabbit.glb',
  elk:'deer.glb', sheep:'sheep.glb', dog:'dog.glb', coyote:'coyote.glb',
  wolf:'wolf.glb', eagle:'eagle.glb', chicken:'chicken.glb', moose:'deer.glb', 'mountain-goat':'sheep.glb',
  'arctic-fox':'fox.glb', 'snow-hare':'rabbit.glb', 'snow-wolf':'wolf.glb', 'snowy-owl':'eagle.glb',
};
const modelHeights: Partial<Record<Species,number>> = {
  deer:1.42,bison:1.72,fox:.54,rabbit:.38,elk:1.72,sheep:1.0,dog:.57,coyote:.62,wolf:.83,eagle:2.35,chicken:.43,
  moose:1.88,'mountain-goat':1.08,'arctic-fox':.58,'snow-hare':.4,'snow-wolf':.9,'snowy-owl':2.05,
};
function tagAnimalGeometry(geometry:THREE.BufferGeometry,species:Species,origin:THREE.Vector3,span:THREE.Vector3): void {
  const p=geometry.getAttribute('position'), gait=new Float32Array(p.count*4), wings=new Float32Array(p.count);
  const halfX=Math.max(span.x*.5,.01),halfZ=Math.max(span.z*.5,.01),height=Math.max(span.y,.02);
  const low=origin.y, foreZ=origin.z+span.z*.5-span.z*.30, hindZ=origin.z-span.z*.5+span.z*.30;
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(species==='eagle' || species==='snowy-owl') {
      const wing=THREE.MathUtils.smoothstep(Math.abs(x-origin.x),halfX*.18,halfX*.49)
        *THREE.MathUtils.smoothstep(y,low+height*.17,low+height*.55);
      wings[i]=wing*Math.sign(x-origin.x)*Math.abs(x-origin.x)/halfX;
      continue;
    }
    const vertical=THREE.MathUtils.smoothstep(y,low+height*.035,low+height*.18)
      *(1-THREE.MathUtils.smoothstep(y,low+height*.39,low+height*.61));
    if(vertical<.001) continue;
    let weight=0,phase=0,pivotZ=origin.z;
    for(const side of [-1,1]) for(const front of [-1,1]) {
      const cx=origin.x+side*halfX*.47,cz=front===1?foreZ:hindZ;
      const radial=((x-cx)/(halfX*.28))**2+((z-cz)/(halfZ*.30))**2;
      const candidate=Math.exp(-radial*1.65)*vertical;
      if(candidate>weight) {
        weight=candidate;phase=(side===1?Math.PI:0)+(front===-1?Math.PI:0);
        pivotZ=front===1?foreZ:hindZ;
      }
    }
    gait[i*4]=Math.min(.95,weight);gait[i*4+1]=phase;
    gait[i*4+2]=low+height*.49;gait[i*4+3]=pivotZ;
  }
  geometry.setAttribute('animalGait',new THREE.BufferAttribute(gait,4));
  geometry.setAttribute('animalWing',new THREE.BufferAttribute(wings,1));
}
export function configureWolfSledGait(
  model: THREE.Object3D,
  time: { value: number },
  motion: { value: number },
  phase: { value: number },
): void {
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry = object.geometry.clone();
    object.geometry.computeBoundingBox();
    const bounds = object.geometry.boundingBox!;
    tagAnimalGeometry(object.geometry, 'wolf', bounds.min, bounds.getSize(new THREE.Vector3()));
    object.geometry.computeBoundingSphere();
    const configure = (source: THREE.Material): THREE.Material => {
      const material = source.clone();
      if (material instanceof THREE.MeshStandardMaterial) {
        material.onBeforeCompile = shader => {
          shader.uniforms.uAnimalTime = time;
          shader.uniforms.uAnimalMotion = motion;
          shader.uniforms.uAnimalPhase = phase;
          shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 animalGait; attribute float animalWing; uniform float uAnimalTime; uniform float uAnimalMotion; uniform float uAnimalPhase;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
              float stride=sin(uAnimalTime*5.8+animalGait.y+uAnimalPhase)*.36*uAnimalMotion*animalGait.x;
              float hipY=position.y-animalGait.z, hipZ=position.z-animalGait.w;
              transformed.y=animalGait.z+hipY*cos(stride)-hipZ*sin(stride);
              transformed.z=animalGait.w+hipY*sin(stride)+hipZ*cos(stride);
            `);
        };
        material.customProgramCacheKey = () => 'wolf-sled-gait-v1';
      }
      return material;
    };
    object.material = Array.isArray(object.material) ? object.material.map(configure) : configure(object.material);
    object.castShadow = false;
    object.receiveShadow = true;
    object.frustumCulled = false;
  });
}
const sphere = new THREE.SphereGeometry(1, 10, 7);
const cylinder = new THREE.CylinderGeometry(1, 1, 1, 7);
const cone = new THREE.ConeGeometry(1, 1, 7);
function pinnaGeometry(): THREE.BufferGeometry {
  const p:number[]=[],uv:number[]=[],idx:number[]=[];
  for(let i=0;i<=9;i++) for(let j=0;j<=10;j++) {
    const t=i/9,a=j/10*Math.PI*2,r=Math.pow(Math.sin(Math.PI*t),.72)*(1-.30*t);
    const x=Math.cos(a)*r, z=Math.sin(a)*r;
    p.push(x,2*t-1,z-.35*Math.sin(Math.PI*t)); uv.push(j/10,t);
    if(i<9 && j<10) { const k=i*11+j; idx.push(k,k+11,k+1,k+1,k+11,k+12); }
  }
  const g=new THREE.BufferGeometry(); g.setIndex(idx); g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); g.computeVertexNormals(); return g;
}
const pinna=pinnaGeometry();
const upperLeg=new THREE.LatheGeometry([
  new THREE.Vector2(.32,-1.04),new THREE.Vector2(.60,-.91),new THREE.Vector2(.74,-.72),
  new THREE.Vector2(.98,-.42),new THREE.Vector2(1,-.19),new THREE.Vector2(.67,.04),new THREE.Vector2(.12,.13),
],12);
const lowerLeg=new THREE.LatheGeometry([
  new THREE.Vector2(.55,-1),new THREE.Vector2(.68,-.82),new THREE.Vector2(.53,-.55),
  new THREE.Vector2(.64,-.20),new THREE.Vector2(.75,-.03),new THREE.Vector2(.25,.06),
],12);
const hoofShape=new THREE.CylinderGeometry(.76,1,1,12);
const bodyShapes = new Map<Species, THREE.BufferGeometry>();
const walkPhases=[0,Math.PI*.5,Math.PI,Math.PI*1.5];
const trotPhases=[0,Math.PI,Math.PI,0];

function furMaterial(time: { value: number }): THREE.MeshStandardMaterial {
  const size=128, data=new Uint8Array(size*size*4);
  const hash=(x:number,y:number):number=>{
    const v=Math.sin((x%32)*127.1+(y%size)*311.7)*43758.5453; return v-Math.floor(v);
  };
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const u=x/4, ix=Math.floor(u), f=THREE.MathUtils.smoothstep(u-ix,0,1);
    const noise=THREE.MathUtils.lerp(hash(ix,y),hash(ix+1,y),f);
    const v=Math.round(75+noise*125), k=(y*size+x)*4;
    data[k]=data[k+1]=data[k+2]=v; data[k+3]=255;
  }
  const fur=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  fur.wrapS=fur.wrapT=THREE.RepeatWrapping; fur.magFilter=THREE.LinearFilter;
  fur.minFilter=THREE.LinearMipMapLinearFilter; fur.generateMipmaps=true; fur.needsUpdate=true;
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uFur={value:fur};
    shader.uniforms.uWildTime=time;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float uWildTime; attribute vec2 motionWeight; varying vec3 vFurPos; varying vec3 vFurNormal;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        float rhythm=uWildTime*1.8+float(gl_InstanceID)*2.41;
        transformed.y+=motionWeight.x*(sin(rhythm)*.65+sin(rhythm*.47)*.35);
        transformed.x+=motionWeight.y*sin(rhythm*1.35);
        vFurPos=position; vFurNormal=normal;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D uFur; varying vec3 vFurPos; varying vec3 vFurNormal;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        float furSide=texture2D(uFur,vFurPos.zy*vec2(2.7,4.2)).r;
        float furTop=texture2D(uFur,vFurPos.zx*vec2(2.7,4.2)).r;
        float furMix=abs(normalize(vFurNormal).y);
        float furDetail=1.0-smoothstep(7.0,25.0,length(vViewPosition));
        diffuseColor.rgb *= 1.0+(mix(furSide,furTop,furMix)-.5)*.32*furDetail;
      `);
  };
  mat.customProgramCacheKey=()=> 'wildlife-fur-v2'; return mat;
}

/** Build one colored mesh for the body and one for a leg, reused by all animals. */
function makeModel(species: Species, male: boolean): { body: THREE.BufferGeometry; leg: THREE.BufferGeometry; lower: THREE.BufferGeometry; hips: THREE.Vector3[]; upperLength: number } {
  const p = profiles[species], [bx, by, bz] = p.body, cy = p.leg + by * .79;
  const parts: THREE.BufferGeometry[] = [];
  let shell=bodyShapes.get(species);
  if (!shell) { shell=animalBody(species,p.body,p.head); bodyShapes.set(species,shell); }
  const lightColor=new THREE.Color(p.light), darkColor=new THREE.Color(p.dark);
  const add = (target: THREE.BufferGeometry[], source: THREE.BufferGeometry, color: string,
    x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0): void => {
    const g = source.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)), new THREE.Vector3(sx,sy,sz)));
    const c = new THREE.Color(color), colors = new Float32Array(g.getAttribute('position').count * 3);
    const pos=g.getAttribute('position');
    const motion=new Float32Array(pos.count*2);
    for (let i = 0; i < colors.length; i += 3) {
      const x=pos.getX(i/3), y=pos.getY(i/3), z=pos.getZ(i/3);
      const fleck=1 + .035*Math.sin(x*77+z*43)*Math.sin(y*63-z*29);
      const shade=source===shell ? (.86+.16*THREE.MathUtils.smoothstep(y,cy-by,cy+by))*fleck : fleck;
      const belly=source===shell ? (1-THREE.MathUtils.smoothstep(y,cy-by*.8,cy-by*.15))*.48 : 0;
      const mane=source===shell && species==='bison' ? THREE.MathUtils.smoothstep(z,0,bz)*.82 : 0;
      const muzzle=source===shell ? THREE.MathUtils.smoothstep(z,bz+p.head*.7,bz+p.head*1.8)*.5 : 0;
      const light=lightColor, dark=darkColor;
      if(target===parts) {
        motion[i/3*2]=THREE.MathUtils.smoothstep(z,bz*.65,bz+p.head)*p.head*.10;
        motion[i/3*2+1]=(1-THREE.MathUtils.smoothstep(z,-bz*1.5,-bz*.85))*bx*.10;
      }
      colors[i] = THREE.MathUtils.lerp(THREE.MathUtils.lerp(c.r,light.r,Math.max(belly,muzzle)),dark.r,mane)*shade;
      colors[i+1] = THREE.MathUtils.lerp(THREE.MathUtils.lerp(c.g,light.g,Math.max(belly,muzzle)),dark.g,mane)*shade;
      colors[i+2] = THREE.MathUtils.lerp(THREE.MathUtils.lerp(c.b,light.b,Math.max(belly,muzzle)),dark.b,mane)*shade;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('motionWeight',new THREE.BufferAttribute(motion,2));
    target.push(g);
  };
  add(parts, shell, p.color, 0, cy, 0, 1, 1, 1);
  const hy=cy+by*(species==='deer' || species==='elk' || species==='moose' ? .95 : .42), hz=bz*.96+p.head*.43;
  const isHare=species==='rabbit'||species==='snow-hare';
  add(parts, sphere, p.dark, 0, hy-p.head*.10, hz+p.head*(isHare ? 1.08 : 1.55), p.head*.31,p.head*.22,p.head*.23);
  for (const side of [-1, 1]) {
    add(parts, sphere, p.dark, side*p.head*.70,hy+p.head*.29,hz+p.head*.57,p.head*.17,p.head*.18,p.head*.18);
    add(parts, sphere, '#211b17', side * p.head * .78, hy + p.head * .27, hz + p.head * .61, p.head * .105, p.head * .12, p.head * .12);
    add(parts, sphere, '#bca88c', side*p.head*.85,hy+p.head*.32,hz+p.head*.66,p.head*.028,p.head*.03,p.head*.035);
    add(parts, sphere, '#33251d', side*p.head*.17,hy-p.head*.04,hz+p.head*(isHare ? 1.25 : 1.73),
      p.head*.075,p.head*.06,p.head*.07);
    const earHeight = p.ears === 'long' ? (isHare ? .35 : .22) : p.ears === 'point' ? .19 : .12;
    const ex=side*p.head*.58, ey=hy+p.head*.88+earHeight*.45, ez=hz+p.head*.06;
    const spread=p.ears==='long' && species!=='rabbit' ? .52 : .22;
    add(parts,pinna,p.color,ex,ey,ez,p.head*(p.ears==='round' ? .39 : .32),earHeight*.78,p.head*.18,-.16,0,-side*spread);
    add(parts,pinna,p.dark,ex,ey,ez+p.head*.11,p.head*.20,earHeight*.56,p.head*.075,-.16,0,-side*spread);
    if (male && p.antlers === 'branch') {
      const length = species === 'elk' || species === 'moose' ? .62 : .39, ax = side * p.head * .48;
      add(parts, cylinder, p.light, ax + side * length * .22, hy + p.head + length * .38, hz, .035, length, .035, -.15, 0, -side * .42);
      for (let t = 0; t < 2; t++) add(parts, cone, p.light, ax + side * length * (.23 + t * .25),
        hy + p.head + length * (.48 + t * .28), hz + t * .08, .032, length * .50, .032, .22, 0, -side * .2);
    }
    if (male && p.antlers === 'curl') {
      const horn = new THREE.TorusGeometry(.16, .052, 6, 14, Math.PI * 1.65);
      add(parts, horn, p.dark, side * p.head * .82, hy + p.head * .55, hz, 1, 1, 1, 0, Math.PI / 2, 0);
      horn.dispose();
    }
    if (species==='bison') {
      add(parts, cylinder, p.light, side*p.head*.80,hy+p.head*.48,hz+p.head*.08,
        p.head*.19,p.head*.65,p.head*.19,0,0,-side*1.05);
      add(parts, cone, p.dark, side*p.head*1.10,hy+p.head*.77,hz+p.head*.08,
        p.head*.14,p.head*.48,p.head*.14,0,0,-side*.48);
    }
  }
  if(species==='bison') add(parts,cone,p.dark,0,hy-p.head*.83,hz+p.head*.38,
    p.head*.33,p.head*.80,p.head*.40,Math.PI);
  if (p.tail === 'brush') {
    add(parts, sphere, p.color, 0, cy - by * .12, -bz * 1.15, bx * .47, by * .56, bz * .65, -.32);
    add(parts, sphere, p.light, 0, cy - by * .30, -bz * 1.57, bx * .34, by * .40, bz * .32, -.32);
  } else add(parts, sphere, p.light, 0, cy + by * .18, -bz * 1.01, bx * .29, by * .34, bz * .23);
  const legParts: THREE.BufferGeometry[] = [], lowerParts: THREE.BufferGeometry[] = [];
  const length=p.leg+by*.10, upperLength=length*.54, lowerLength=length-upperLength;
  add(legParts, upperLeg, p.color, 0,0,0,bx*.24,upperLength,bx*.25);
  add(lowerParts, lowerLeg, p.color,0,0,0,bx*.16,lowerLength,bx*.16);
  if(p.hoof) add(lowerParts,hoofShape,p.dark,0,-lowerLength*.95,lowerLength*.05,bx*.17,lowerLength*.19,bx*.25,-.12);
  else add(lowerParts,sphere,p.dark,0,-lowerLength*.93,lowerLength*.05,bx*.16,lowerLength*.12,bx*.23);
  const hips: THREE.Vector3[] = [];
  for (const side of [-1,1]) for (const front of [-1,1]) hips.push(new THREE.Vector3(side * bx * .58, p.leg + by * .10, front * bz * .58));
  const body = mergeGeometries(parts)!; const leg = mergeGeometries(legParts)!; const lower=mergeGeometries(lowerParts)!;
  for (const g of [...parts, ...legParts, ...lowerParts]) g.dispose();
  return { body, leg, lower, hips, upperLength };
}

function initialAnimals(): Animal[] {
  let seed = 5183, id = 0;
  const random = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const animals: Animal[] = [];
  for (const habitat of habitats) for (const species of habitat.species) {
    const count = species === 'snow-wolf' ? 2 : 3;
    for (let n = 0; n < count; n++) {
    let x = habitat.x, z = habitat.z;
    for (let attempt = 0; attempt < 12; attempt++) {
      x = habitat.x + (random() - .5) * 34; z = habitat.z + (random() - .5) * 34;
      const water = waterLevelAt(x,z);
      if (water === undefined || water - heightAt(x,z) < .3) break;
    }
    const safe=railSafePoint(x,z,habitat.x);
    animals.push({ id: id++, species, sex: n % 2 ? 'male' : 'female', age: 300, x:safe.x, z:safe.z, homeX:safe.x, homeZ:safe.z,
      status: 'wild', following: false, heading: random() * Math.PI * 2, cooldown: 0, pregnancy: 0 });
    }
  }
  return animals;
}

export class Wildlife {
  readonly progress: WildlifeSave;
  private readonly scene:THREE.Scene;
  private readonly realPrototypes=new Map<Species,THREE.Group>();
  private readonly realAnimals=new Map<number,THREE.Group>();
  private readonly realUniforms=new Map<Species,{time:{value:number};motion:{value:number};phase:{value:number}}>();
  private readonly detailAnimals:Animal[]=[];
  private readonly detailIds=new Set<number>();
  private readonly batches = new Map<string, { body: THREE.InstancedMesh; leg: THREE.InstancedMesh; lower: THREE.InstancedMesh; hips: THREE.Vector3[]; upperLength: number }>();
  private readonly dummy = new THREE.Object3D();
  private readonly legDummy = new THREE.Object3D();
  private readonly lowerDummy = new THREE.Object3D();
  private readonly combined = new THREE.Matrix4();
  private readonly coatTint = new THREE.Color();
  private readonly visuals = new WeakMap<Animal, { x: number; z: number; heading: number; motion: number; phase: number }>();
  private readonly animationTime = { value: 0 };
  private time = 0;
  private simulation = 0;
  constructor(scene: THREE.Scene, saved?: Partial<WildlifeSave>) {
    this.scene=scene;
  const fallback = initialAnimals();
    const valid = Array.isArray(saved?.animals) ? saved.animals.filter(a => a && speciesList.includes(a.species)
      && Number.isFinite(a.id) && Number.isFinite(a.x) && Number.isFinite(a.z) && Number.isFinite(a.homeX) && Number.isFinite(a.homeZ)
      && ['wild','owned','gone','dead'].includes(a.status)).slice(0, 180) : [];
    const savedAnimals = valid.length ? valid.map(a => {
      let legacyDx=0, legacyDz=0;
      if(a.status==='wild') {
        if(a.homeZ > -1470 && a.homeZ < -930 && a.homeX > -450 && a.homeX < 0) { legacyDx=-1635; legacyDz=-80; }
        else if(a.homeZ > -1420 && a.homeZ < -850 && a.homeX >= 0 && a.homeX < 450) { legacyDx=1654; legacyDz=-418; }
        else if(a.homeZ < -2100 && a.homeZ > -3250 && a.homeX > -250 && a.homeX < 250) { legacyDx=-165; legacyDz=80; }
        else if(a.homeZ > 600 && a.homeZ < 1800 && a.homeX > -400 && a.homeX < 250) { legacyDx=-2235; legacyDz=-470; }
        else if(a.homeZ > 2200 && a.homeX > -400 && a.homeX < 250) { legacyDx=2465; legacyDz=-2450; }
      }
      const oldHomeX=a.homeX+legacyDx, oldHomeZ=a.homeZ+legacyDz;
      const movedRanch=a.status==='owned'&&a.homeX===-99&&a.homeZ===59;
      const home=movedRanch ? ranchLocation : railSafePoint(oldHomeX,oldHomeZ,oldHomeX);
      const current=movedRanch&&!a.following ? {x:ranchLocation.x+2+a.id%4,z:ranchLocation.z+a.id%3}
        : insideRailSafetyZone(a.x+legacyDx,a.z+legacyDz) ? railSafePoint(a.x+legacyDx,a.z+legacyDz,home.x) : {x:a.x+legacyDx,z:a.z+legacyDz};
      return { ...a,x:current.x,z:current.z,homeX:home.x,homeZ:home.z,age:Math.max(0,Number(a.age)||0),
        cooldown:Math.max(0,Number(a.cooldown)||0),pregnancy:Math.max(0,Number(a.pregnancy)||0) };
    }) : fallback;
    // Seed any species missing from older saves, preserving existing animal states.
    if (valid.length) {
      let nextId = Math.max(0, ...savedAnimals.map(a => a.id + 1));
      for (const species of speciesList) {
        if (savedAnimals.some(a => a.species === species)) continue;
        const seed = fallback.filter(a => a.species === species);
        for (const animal of seed.slice(0, 3)) {
          if (savedAnimals.length < 180) savedAnimals.push({ ...animal, id: nextId++ });
          else {
            const replace = savedAnimals.findIndex(candidate => candidate.status === 'wild'
              && savedAnimals.filter(other => other.status === 'wild' && other.species === candidate.species).length > 1);
            if (replace >= 0) savedAnimals.splice(replace, 1, { ...animal, id: nextId++ });
          }
        }
      }
      // Older saves keep their existing animal locations. Seed this newer
      // river-valley herd into those saves so the alpine clearing still has life.
      const alpineHabitat = { x: 197, z: -230 };
      for (const species of ['deer', 'elk', 'fox'] as const) {
        const near = savedAnimals.filter(a => a.status === 'wild' && a.species === species
          && Math.hypot(a.homeX - alpineHabitat.x, a.homeZ - alpineHabitat.z) < 54).length;
        const desired = fallback.filter(a => a.species === species
          && Math.hypot(a.homeX - alpineHabitat.x, a.homeZ - alpineHabitat.z) < 28).slice(0, Math.max(0, 3 - near));
        for (const animal of desired) {
          if (savedAnimals.length >= 180) break;
          savedAnimals.push({ ...animal, id: nextId++ });
        }
      }
      // Some early saves placed most wildlife around one camp. Redistribute only
      // wild records in that legacy case; owned, hunted, and adopted animals stay intact.
      const wild = savedAnimals.filter(a => a.status === 'wild');
      const concentrated = wild.some(center => wild.filter(a => Math.hypot(a.homeX - center.homeX, a.homeZ - center.homeZ) < 88).length >= wild.length * 0.58);
      if (wild.length >= 24 && concentrated) {
        const placements = new Map<Species, Animal[]>();
        for (const animal of fallback) {
          const group = placements.get(animal.species) ?? [];
          group.push(animal); placements.set(animal.species, group);
        }
        const indexBySpecies = new Map<Species, number>();
        for (const animal of wild) {
          const points = placements.get(animal.species)!;
          const index = indexBySpecies.get(animal.species) ?? 0;
          const point = points[index % points.length]!;
          indexBySpecies.set(animal.species, index + 1);
          const angle = animal.id * 2.399;
          const safe = railSafePoint(point.homeX + Math.sin(angle) * 12, point.homeZ + Math.cos(angle) * 12, point.homeX);
          animal.x = animal.homeX = safe.x;
          animal.z = animal.homeZ = safe.z;
        }
      }
    }
    this.progress = { animals: savedAnimals.slice(0, 180),
      nextId: 0 };
    this.progress.nextId = Math.max(0, ...this.progress.animals.map(a => a.id + 1));
    const material = furMaterial(this.animationTime);
    for (const species of speciesList) for (const male of [false, true]) {
      const model = makeModel(species, male);
      const body = new THREE.InstancedMesh(model.body, material, 180), leg = new THREE.InstancedMesh(model.leg, material, 720);
      const lower = new THREE.InstancedMesh(model.lower, material, 720);
      for (const mesh of [body, leg, lower]) { mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.wildlifeVisual = true; scene.add(mesh); }
      this.batches.set(species + (male ? 'm' : 'f'), { body, leg, lower, hips: model.hips, upperLength: model.upperLength });
    }
    this.buildRanch(scene);
  }
  async loadRealisticModels(): Promise<void> {
    const loader=new GLTFLoader();
    const sources=new Map<string,THREE.Group>();
    const files=[...new Set(Object.values(animalModelFiles))];
    await Promise.all(files.map(async file=>{
      const gltf=await loader.loadAsync('/models/wildlife/'+file);
      sources.set(file,gltf.scene);
    }));
    const tasks=speciesList.map(async species=>{
      if(this.realPrototypes.has(species)) return;
      const file=animalModelFiles[species];
      const source=sources.get(file)!;
      source.updateMatrixWorld(true);
      const bounds=new THREE.Box3().setFromObject(source), center=bounds.getCenter(new THREE.Vector3());
      const size=bounds.getSize(new THREE.Vector3());
      const reference=species==='eagle'||species==='snowy-owl'?size.x:size.y;
      const scale=(modelHeights[species]??1)/Math.max(.01,reference);
      const prototype=new THREE.Group(), model=source.clone(true);
      model.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);
      model.scale.setScalar(scale);
      const uniforms={time:this.animationTime,motion:{value:0},phase:{value:0}};
      model.traverse(object=>{
        if(!(object instanceof THREE.Mesh)) return;
        object.geometry=object.geometry.clone();
        object.geometry.computeBoundingBox();
        const geometryBounds=object.geometry.boundingBox!;
        tagAnimalGeometry(object.geometry,species,geometryBounds.min,geometryBounds.getSize(new THREE.Vector3()));
        object.geometry.computeBoundingSphere();
        const configure=(sourceMaterial:THREE.Material):THREE.Material=>{
          const material=sourceMaterial.clone();
          if(material instanceof THREE.MeshStandardMaterial) {
            const winterTint:Partial<Record<Species,string>>={
              'arctic-fox':'#e5e1d6','snow-hare':'#e9e8e2','snow-wolf':'#bfc5c8','snowy-owl':'#eceae3',
              moose:'#745139','mountain-goat':'#dfddd4',
            };
            if(winterTint[species]) material.color.lerp(new THREE.Color(winterTint[species]!),.58);
            material.metalness=0; material.roughness=Math.max(.78,material.roughness);
            material.onBeforeCompile=shader=>{
              shader.uniforms.uAnimalTime=uniforms.time; shader.uniforms.uAnimalMotion=uniforms.motion; shader.uniforms.uAnimalPhase=uniforms.phase;
              shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 animalGait; attribute float animalWing; uniform float uAnimalTime; uniform float uAnimalMotion; uniform float uAnimalPhase;')
                .replace('#include <begin_vertex>',`#include <begin_vertex>
                  float stride=sin(uAnimalTime*5.8+animalGait.y+uAnimalPhase)*.36*uAnimalMotion*animalGait.x;
                  float hipY=position.y-animalGait.z, hipZ=position.z-animalGait.w;
                  transformed.y=animalGait.z+hipY*cos(stride)-hipZ*sin(stride);
                  transformed.z=animalGait.w+hipY*sin(stride)+hipZ*cos(stride);
                  transformed.y+=animalWing*sin(uAnimalTime*7.2+uAnimalPhase)*.25;
                `);
            };
            material.customProgramCacheKey=()=> 'wildlife-realistic-gait-v1';
          }
          return material;
        };
        object.material=Array.isArray(object.material)?object.material.map(configure):configure(object.material);
        object.castShadow=false; object.receiveShadow=true; object.frustumCulled=false;
        object.onBeforeRender=()=>{
          const state=object.userData.wildlifeMotion as {motion:number;phase:number}|undefined;
          uniforms.motion.value=state?.motion??0;
          uniforms.phase.value=state?.phase??0;
        };
        object.userData.wildlifeUniforms=uniforms;
      });
      prototype.add(model);
      this.realPrototypes.set(species,prototype);
      this.realUniforms.set(species,uniforms);
    });
    await Promise.allSettled(tasks);
  }
  private buildRanch(scene: THREE.Scene): void {
    const wood = new THREE.MeshStandardMaterial({ color: '#785138', roughness: .95 });
    const signWood = new THREE.MeshStandardMaterial({ color: '#503727', roughness: .95 });
    const group = new THREE.Group(); group.name = 'Willow wildlife ranch'; scene.add(group);
    const box = (x: number, y: number, z: number, w: number, h: number, d: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), wood);
      mesh.position.set(x,y,z); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return mesh;
    };
    const { x, z } = ranchLocation;
    const segments: Array<[number,number,number,number]> = [
      [x-7,z-5,x+7,z-5], [x-7,z-5,x-7,z+5], [x+7,z-5,x+7,z+5],
      [x-7,z+5,x-2,z+5], [x+2,z+5,x+7,z+5],
    ];
    for (const [ax,az,bx,bz] of segments) {
      const count = Math.ceil(Math.hypot(bx-ax,bz-az) / 2.5);
      for (let i = 0; i <= count; i++) {
        const px = THREE.MathUtils.lerp(ax,bx,i/count), pz = THREE.MathUtils.lerp(az,bz,i/count);
        box(px,heightAt(px,pz)+.65,pz,.16,1.5,.16);
        if (i === count) continue;
        const nx = THREE.MathUtils.lerp(ax,bx,(i+1)/count), nz = THREE.MathUtils.lerp(az,bz,(i+1)/count);
        for (const level of [.42, .95]) {
          const start = new THREE.Vector3(px,heightAt(px,pz)+level,pz), end = new THREE.Vector3(nx,heightAt(nx,nz)+level,nz);
          const direction = end.clone().sub(start);
          const rail = box(0,0,0,.10,direction.length(),.10);
          rail.position.copy(start).add(end).multiplyScalar(.5);
          rail.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
        }
      }
    }
    // An open-front shelter makes the ranch recognizable from the approach.
    const sx=x-3.8, sz=z-3.1, floor=heightAt(sx,sz);
    box(sx,floor+.05,sz,4.5,.16,3.1);
    box(sx,floor+1.35,sz-1.45,4.5,2.7,.14);
    for(const dx of [-2.12,2.12]) for(const dz of [-1.35,1.35])
      box(sx+dx,floor+1.42,sz+dz,.17,2.84,.17);
    for(const side of [-1,1]) {
      const roof=box(sx+side*1.18,floor+3.07,sz,2.55,.18,3.65);
      roof.rotation.z=-side*.30;
    }
    box(sx,floor+2.75,sz+1.35,4.6,.18,.18);
    const hay=new THREE.MeshStandardMaterial({color:'#b49a56',roughness:1});
    for(const dx of [-.65,.65]) {
      const bale=new THREE.Mesh(new THREE.BoxGeometry(1.15,.65,.85),hay);
      bale.position.set(sx+dx,floor+.43,sz-.75); bale.castShadow=true; bale.receiveShadow=true; group.add(bale);
    }
    const sy = heightAt(x+3,z+5);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.6,.72,.12),signWood);
    sign.position.set(x+3,sy+1.48,z+5); group.add(sign);
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 144;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#503727'; ctx.fillRect(0,0,512,144); ctx.strokeStyle = '#c9a775'; ctx.lineWidth = 5; ctx.strokeRect(6,6,500,132);
    ctx.fillStyle = '#f0dcb2'; ctx.font = 'bold 42px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('WILLOW RANCH',256,72);
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.55,.68),new THREE.MeshBasicMaterial({ map }));
    face.position.set(x+3,sy+1.48,z+5.065); group.add(face);
  }
  nearby(p: THREE.Vector3): Animal | undefined {
    let best: Animal | undefined, distance = 3.2;
    for (const a of this.progress.animals) {
      if (a.status === 'gone' || a.status === 'dead') continue;
      const animalY=heightAt(a.x,a.z)+(a.species==='eagle'||a.species==='snowy-owl'?2.7:0);
      if (Math.abs(p.y-animalY)>2.6) continue;
      const d = Math.hypot(p.x - a.x, p.z - a.z);
      if (d < distance) { best = a; distance = d; }
    }
    return best;
  }
  name(a: Animal): string { return profiles[a.species].name; }
  animal(id: number): Animal | undefined { return this.progress.animals.find(a => a.id === id && a.status !== 'gone' && a.status !== 'dead'); }
  nearestWild(p: Point): Animal | undefined {
    let nearest: Animal | undefined, distance = Infinity;
    for (const a of this.progress.animals) {
      if (a.status !== 'wild') continue;
      const d = Math.hypot(a.x - p.x, a.z - p.z);
      if (d < distance) { nearest = a; distance = d; }
    }
    return nearest;
  }
  owned(): Animal[] { return this.progress.animals.filter(a => a.status === 'owned'); }
  private atRanch(a: Animal): boolean { return Math.hypot(a.x - ranchLocation.x, a.z - ranchLocation.z) < 12 && !a.following; }
  breedingMothers(): Animal[] {
    const owned = this.owned();
    if (owned.length >= 16) return [];
    return owned.filter(m => this.atRanch(m) && m.sex === 'female' && m.age >= 120 && m.cooldown <= 0 && m.pregnancy <= 0
      && owned.some(f => this.atRanch(f) && f.species === m.species && f.sex === 'male' && f.age >= 120 && f.cooldown <= 0));
  }
  adopt(a: Animal): string {
    if (a.status !== 'wild') return 'This animal is already in your care.';
    const owned = this.owned();
    if (owned.length + owned.filter(v => v.pregnancy > 0).length + (a.pregnancy > 0 ? 1 : 0) >= 16)
      return 'Your ranch is full (16 animals, including expected young).';
    a.status = 'owned'; a.following = true; a.homeX = ranchLocation.x; a.homeZ = ranchLocation.z;
    return this.name(a) + ' adopted. It will follow you.';
  }
  hunt(a: Animal): string {
    if (a.status !== 'wild') return 'Only wild animals can be hunted.';
    a.status = 'gone'; a.following = false; a.cooldown = 180;
    return this.name(a) + ' hunt complete. Supplies collected.';
  }
  raycast(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number): { id: number; point: THREE.Vector3 } | undefined {
    let best: { id: number; distance: number; point: THREE.Vector3 } | undefined;
    for (const animal of this.progress.animals) {
      if (animal.status !== 'wild') continue;
      const profile = profiles[animal.species];
      const flying = animal.species === 'eagle' || animal.species === 'snowy-owl';
      const center = new THREE.Vector3(animal.x, heightAt(animal.x, animal.z) + (flying ? 2.8 : profile.body[1] * .8 + profile.head * .35), animal.z);
      const along = center.sub(origin).dot(direction);
      if (along < 0 || along > maxDistance || (best && along >= best.distance)) continue;
      const closest = origin.clone().addScaledVector(direction, along);
      const radius = Math.max(.34, .27 + Math.max(profile.body[0], profile.body[2]) * .22 + profile.head * .12);
      const offset = closest.distanceTo(center.set(animal.x, heightAt(animal.x, animal.z) + (flying ? 2.8 : profile.body[1] * .8 + profile.head * .35), animal.z));
      if (offset > radius) continue;
      const hitDistance = Math.max(0, along - Math.sqrt(radius * radius - offset * offset));
      best = { id: animal.id, distance: hitDistance, point: origin.clone().addScaledVector(direction, hitDistance) };
    }
    return best ? { id: best.id, point: best.point } : undefined;
  }
  killByShot(id: number): { message: string; provisions: number } | undefined {
    const animal = this.progress.animals.find(candidate => candidate.id === id && candidate.status === 'wild');
    if (!animal) return undefined;
    const provisions = ['bison', 'elk', 'moose'].includes(animal.species) ? 3 : 1;
    return { message: this.hunt(animal), provisions };
  }
  breed(motherId: number): string {
    const owned = this.progress.animals.filter(a => a.status === 'owned');
    if (owned.length + owned.filter(a => a.pregnancy > 0).length >= 16) return 'Your ranch is full (16 animals, including expected young).';
    for (const mother of owned) {
      if (mother.id !== motherId) continue;
      if (!this.atRanch(mother) || mother.sex !== 'female' || mother.age < 120 || mother.pregnancy > 0 || mother.cooldown > 0) continue;
      const father = owned.find(a => this.atRanch(a) && a.species === mother.species && a.sex === 'male' && a.age >= 120 && a.cooldown <= 0);
      if (father) { mother.pregnancy = 90; mother.cooldown = 180; father.cooldown = 180; return this.name(mother) + ' breeding started. The young will arrive after 90 seconds.'; }
    }
    return 'Bring an adult female and male of the same species to the ranch, and wait for their cooldowns.';
  }
  sendToRanch(): void {
    let i = 0;
    for (const a of this.progress.animals) if (a.status === 'owned') {
      a.following = false; a.x = ranchLocation.x + 2 + (i % 4) * 1.7; a.z = ranchLocation.z + Math.floor(i / 4) * 1.8; i++;
    }
  }
  toggleFollowing(a: Animal): string {
    if (a.status !== 'owned') return 'Adopt this animal first.';
    a.following = !a.following; return this.name(a) + (a.following ? ' will follow you.' : ' will stay here.');
  }
  tick(delta: number, player: THREE.Vector3, trainPosition:THREE.Vector3, trainMoving:boolean): void {
    this.time += delta; this.simulation += delta;
    this.animationTime.value=this.time;
    if(trainMoving) for(const a of this.progress.animals) {
      if(a.status==='gone'||a.status==='dead') continue;
      if(Math.abs(a.x-trainPosition.x)<2.5 && Math.abs(a.z-trainPosition.z)<36) {
        a.status='dead'; a.following=false;
        const visual=this.realAnimals.get(a.id); if(visual) visual.visible=false;
      }
    }
    if (this.simulation >= .15) {
      const dt = this.simulation; this.simulation = 0;
      const breedingCheck = Math.floor(this.time / 5) !== Math.floor((this.time - dt) / 5);
      const newborns: Animal[] = [];
      for (const a of this.progress.animals) {
        if(a.status==='dead') continue;
        if (a.status === 'gone') {
          a.cooldown -= dt;
          if (a.cooldown <= 0) { a.status = 'wild'; a.x = a.homeX; a.z = a.homeZ; a.age = 300; a.pregnancy = 0; }
          continue;
        }
        a.age += dt; a.cooldown = Math.max(0, a.cooldown - dt);
        if (a.pregnancy > 0) {
          a.pregnancy = Math.max(0, a.pregnancy - dt);
          const ownedCount = this.progress.animals.filter(v => v.status === 'owned').length;
          const localCount = this.progress.animals.filter(v => v.status === 'wild' && v.species === a.species
            && Math.hypot(v.homeX - a.homeX, v.homeZ - a.homeZ) < 24).length;
          const room = a.status === 'owned' ? ownedCount + newborns.filter(v => v.status === 'owned').length < 16
            : localCount + newborns.filter(v => v.status === 'wild' && v.species === a.species
              && Math.hypot(v.homeX - a.homeX, v.homeZ - a.homeZ) < 24).length < 6;
          if (a.pregnancy === 0 && room && this.progress.animals.length + newborns.length < 180) {
            newborns.push({ ...a, id: this.progress.nextId++, sex: this.progress.nextId % 2 ? 'male' : 'female', age: 0,
              x: a.status === 'owned' ? ranchLocation.x + 2 : a.x + 1,
              z: a.status === 'owned' ? ranchLocation.z + newborns.length * 1.5 : a.z + 1,
              homeX: a.status === 'owned' ? ranchLocation.x : a.homeX,
              homeZ: a.status === 'owned' ? ranchLocation.z : a.homeZ,
              following: false, pregnancy: 0, cooldown: 0 });
          }
        }
        if (breedingCheck && a.status === 'wild' && a.sex === 'female' && a.age > 360 + a.id % 50 && a.cooldown <= 0
          && a.pregnancy <= 0 && this.progress.animals.length < 180) {
          const partner = this.progress.animals.find(v => v.status === 'wild' && v.species === a.species
            && v.sex === 'male' && v.age >= 120 && v.cooldown <= 0 && Math.hypot(v.homeX - a.homeX, v.homeZ - a.homeZ) < 24);
          const localCount = this.progress.animals.filter(v => v.status === 'wild' && v.species === a.species
            && Math.hypot(v.homeX - a.homeX, v.homeZ - a.homeZ) < 24).length;
          if (partner && localCount < 6) { a.pregnancy = 90; a.cooldown = 180; partner.cooldown = 180; }
        }
        const isFlying = a.species === 'eagle' || a.species === 'snowy-owl';
        const roam = a.species === 'snow-wolf' || a.species === 'wolf' || a.species === 'coyote' ? 27 : 22;
        const flightPhase = this.time * .1 + a.id * 2.1;
        let tx = a.homeX + Math.sin(isFlying ? flightPhase : this.time * .12 + a.id * 2.1) * (isFlying ? 58 : roam);
        let tz = a.homeZ + Math.cos(isFlying ? flightPhase : this.time * .09 + a.id * 1.3) * (isFlying ? 42 : roam);
        // Tame birds circle their home while resting; wild birds circle the habitat.
        if (a.status === 'owned' && !a.following && !isFlying) { tx = a.x; tz = a.z; }
        if (a.status === 'owned' && !a.following && isFlying) {
          tx = a.homeX + Math.sin(flightPhase) * 14;
          tz = a.homeZ + Math.cos(flightPhase) * 11;
        }
        if (a.following) {
          const target=railSafePoint(player.x,player.z,a.homeX);
          const distance = Math.hypot(target.x-a.x,target.z-a.z);
          if (distance < 3) continue;
          if (distance > 65) { a.x = railSafePoint(player.x+2,player.z+2,a.homeX).x; a.z = railSafePoint(player.x+2,player.z+2,a.homeX).z; }
          tx=target.x; tz=target.z;
        }
        if (!isFlying) { const safeTarget=railSafePoint(tx,tz,a.homeX); tx=safeTarget.x; tz=safeTarget.z; }
        const dx = tx - a.x, dz = tz - a.z, distance = Math.hypot(dx,dz);
        if (distance < .1) continue;
        const step = Math.min(distance, dt * (isFlying ? (a.following ? 7.5 : 6) : (a.following ? 3.1 : .9)));
        const nx = a.x + dx / distance * step, nz = a.z + dz / distance * step;
        if(!isFlying && insideRailSafetyZone(nx,nz)) continue;
        const water = isFlying ? undefined : waterLevelAt(nx,nz);
        if (water !== undefined && water - heightAt(nx,nz) > .5) continue;
        a.x = nx; a.z = nz; a.heading = Math.atan2(dx,dz);
      }
      this.progress.animals.push(...newborns);
    }
    this.detailAnimals.length=0;
    const detailLimit=48, detailRange=112;
    for(const a of this.progress.animals) {
      if(a.status==='gone'||a.status==='dead'||!this.realPrototypes.has(a.species)) continue;
      const d=Math.hypot(a.x-player.x,a.z-player.z);
      if(d>detailRange) continue;
      if(this.detailAnimals.length<detailLimit) this.detailAnimals.push(a);
      else {
        let farIndex=0,farDistance=-1;
        for(let i=0;i<this.detailAnimals.length;i++) {
          const v=this.detailAnimals[i]!,dist=Math.hypot(v.x-player.x,v.z-player.z);
          if(dist>farDistance) {farIndex=i;farDistance=dist;}
        }
        if(d<farDistance) this.detailAnimals[farIndex]=a;
      }
    }
    this.detailIds.clear();
    for(const a of this.detailAnimals) this.detailIds.add(a.id);
    for (const batch of this.batches.values()) { batch.body.count = 0; batch.leg.count = 0; batch.lower.count = 0; }
    for(const model of this.realAnimals.values()) model.visible=false;
    for (const a of this.progress.animals) {
      if (a.status === 'gone' || a.status === 'dead' || Math.hypot(a.x-player.x, a.z-player.z) > 115) continue;
      const batch = this.batches.get(a.species + (a.sex === 'male' ? 'm' : 'f'))!;
      if (batch.body.count >= 180) continue;
      const scale = a.age < 120 ? .48 + .52 * a.age / 120 : 1;
      let visual=this.visuals.get(a);
      if (!visual) { visual={x:a.x,z:a.z,heading:a.heading,motion:0,phase:a.id*1.7}; this.visuals.set(a,visual); }
      const distance=Math.hypot(a.x-visual.x,a.z-visual.z), blend=1-Math.exp(-delta*12);
      const oldX=visual.x, oldZ=visual.z;
      if (distance>8) { visual.x=a.x; visual.z=a.z; } else {
        visual.x+=(a.x-visual.x)*blend; visual.z+=(a.z-visual.z)*blend;
      }
      visual.heading+=Math.atan2(Math.sin(a.heading-visual.heading),Math.cos(a.heading-visual.heading))*blend;
      const speed=distance>8 ? 0 : Math.hypot(visual.x-oldX,visual.z-oldZ)/Math.max(delta,.001);
      const profile=profiles[a.species], fast=THREE.MathUtils.smoothstep(speed,1.1,2.7);
      const stride=profile.leg*(1.05+fast*.85)*scale;
      visual.motion+=(Math.min(1,speed/.75)-visual.motion)*blend;
      visual.phase+=Math.min(18,speed/Math.max(.08,stride)*Math.PI*2)*delta;
      const phase=visual.phase;
      if(this.detailIds.has(a.id)) {
        let model=this.realAnimals.get(a.id);
        if(!model) {
          model=this.realPrototypes.get(a.species)!.clone(true);
          const motion={motion:0,phase:a.id*1.7};
          model.userData.wildlifeMotion=motion;
          const uniforms=this.realUniforms.get(a.species)!;
          model.traverse(object=>{
            if(!(object instanceof THREE.Mesh)) return;
            object.userData.wildlifeMotion=motion;
            object.onBeforeRender=()=>{
              uniforms.motion.value=motion.motion;
              uniforms.phase.value=motion.phase;
            };
          });
          model.name='realistic-wild-'+a.species;
          model.userData.wildlifeVisual = true;
          this.scene.add(model);
          this.realAnimals.set(a.id,model);
        }
        const ground=heightAt(visual.x,visual.z);
        const wing=a.species==='eagle'||a.species==='snowy-owl';
        // Keep raptors visibly above treetop level instead of skimming the ground.
        const flightHeight=wing ? 18+Math.sin(this.time*.34+a.id*1.91)*6 : 0;
        model.visible=true;
        model.position.set(visual.x,ground+flightHeight+Math.abs(Math.sin(phase*2))*.018*visual.motion,visual.z);
        model.rotation.set(wing?Math.sin(this.time*.35+a.id)*.025:0,visual.heading,wing?Math.sin(this.time*.75+a.id)*.045:Math.sin(phase)*.012*visual.motion);
        model.scale.setScalar(scale);
        const motion=model.userData.wildlifeMotion as {motion:number;phase:number};
        motion.motion=wing ? 1 : visual.motion; motion.phase=a.id*1.7+phase;
        continue;
      }
      const isFlying=a.species==='eagle'||a.species==='snowy-owl';
      const flightHeight=isFlying ? 18+Math.sin(this.time*.34+a.id*1.91)*6 : 0;
      this.dummy.position.set(visual.x, heightAt(visual.x,visual.z)+flightHeight+Math.abs(Math.sin(phase*2))*profile.leg*.018*scale*visual.motion, visual.z);
      this.dummy.rotation.set(0,visual.heading,0); this.dummy.scale.setScalar(scale); this.dummy.updateMatrix();
      const bi = batch.body.count++; batch.body.setMatrixAt(bi, this.dummy.matrix);
      const shade=.87+((a.id*37)%23)/23*.19;
      this.coatTint.setRGB(shade,shade*(.98+(a.id%3)*.01),shade*.98);
      batch.body.setColorAt(bi,this.coatTint);
      for (let i = 0; i < 4; i++) {
        this.legDummy.position.copy(batch.hips[i]!);
        const walkOffset=walkPhases[i]!;
        const trotOffset=trotPhases[i]!;
        const legPhase=phase+THREE.MathUtils.lerp(walkOffset,trotOffset,fast);
        const angle=Math.sin(legPhase)*(.43+fast*.25)*visual.motion;
        this.legDummy.rotation.set(angle, 0, 0);
        this.legDummy.scale.setScalar(1); this.legDummy.updateMatrix();
        this.combined.multiplyMatrices(this.dummy.matrix, this.legDummy.matrix);
        const li=batch.leg.count++; batch.leg.setMatrixAt(li, this.combined); batch.leg.setColorAt(li,this.coatTint);
        this.lowerDummy.position.set(0,-batch.upperLength,0).applyQuaternion(this.legDummy.quaternion).add(batch.hips[i]!);
        this.lowerDummy.rotation.set(angle + Math.max(0,Math.cos(legPhase))*(.24+fast*.30)*visual.motion,0,0);
        this.lowerDummy.updateMatrix();
        this.combined.multiplyMatrices(this.dummy.matrix,this.lowerDummy.matrix);
        const lo=batch.lower.count++; batch.lower.setMatrixAt(lo,this.combined); batch.lower.setColorAt(lo,this.coatTint);
      }
    }
    for (const batch of this.batches.values()) for(const mesh of [batch.body,batch.leg,batch.lower]) {
      mesh.instanceMatrix.needsUpdate=true; if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
    }
  }
}
