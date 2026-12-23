import * as THREE from 'three';
import { createHorseDisplay, horseCoats, type Horse, type HorseCoatId } from '../entities/horse';
import { heightAt } from './terrain';
import { CINDERWASH_STABLES } from './landscape';

/** The sales horses live beside the stable, facing the public aisle. */
export function buildStablePaddocks(scene: THREE.Scene, horse: Horse): {
  setActive: (id: HorseCoatId) => void;
  nearby: (p: THREE.Vector3) => HorseCoatId | undefined;
  tick: (delta: number) => void;
} {
  const group=new THREE.Group(); group.name='Cinderwash horse sales paddocks'; scene.add(group);
  const originX=CINDERWASH_STABLES.x, originZ=CINDERWASH_STABLES.z;
  const time={value:0};
  const wood=new THREE.MeshStandardMaterial({color:'#79543b',roughness:.95});
  const beams: THREE.Matrix4[]=[];
  const dummy=new THREE.Object3D(), up=new THREE.Vector3(0,1,0);
  function beam(a: THREE.Vector3,b: THREE.Vector3,width: number): void {
    const direction=b.clone().sub(a), length=direction.length();
    dummy.position.copy(a).add(b).multiplyScalar(.5);
    dummy.quaternion.setFromUnitVectors(up,direction.normalize());
    dummy.scale.set(width,length,width); dummy.updateMatrix(); beams.push(dummy.matrix.clone());
  }
  function fence(ax: number,az: number,bx: number,bz: number): void {
    const count=Math.ceil(Math.hypot(bx-ax,bz-az)/2.6);
    for(let i=0;i<=count;i++) {
      const x=THREE.MathUtils.lerp(ax,bx,i/count), z=THREE.MathUtils.lerp(az,bz,i/count), y=heightAt(x,z);
      beam(new THREE.Vector3(x,y-.12,z),new THREE.Vector3(x,y+1.24,z),.14);
      if(i===count) continue;
      const nx=THREE.MathUtils.lerp(ax,bx,(i+1)/count), nz=THREE.MathUtils.lerp(az,bz,(i+1)/count);
      for(const h of [.47,.98]) beam(new THREE.Vector3(x,y+h,z),new THREE.Vector3(nx,heightAt(nx,nz)+h,nz),.09);
    }
  }
  for(const offsetX of [0,5,10,15]) fence(originX+offsetX,originZ,originX+offsetX,originZ+14);
  for(const offsetZ of [0,7]) fence(originX,originZ+offsetZ,originX+15,originZ+offsetZ);
  // Leave openings on the aisle side of each pen.
  for(const offsetX of [0,5,10]) { fence(originX+offsetX,originZ+14,originX+offsetX+1.5,originZ+14); fence(originX+offsetX+3.5,originZ+14,originX+offsetX+5,originZ+14); }
  const rails=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),wood,beams.length);
  beams.forEach((matrix,i)=>rails.setMatrixAt(i,matrix));
  rails.castShadow=true; rails.receiveShadow=true; group.add(rails);

  const sign=(text: string,x: number,y: number,z: number,w: number): void=>{
    const canvas=document.createElement('canvas'); canvas.width=512; canvas.height=128;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#493324'; ctx.fillRect(0,0,512,128);
    ctx.strokeStyle='#c9a775'; ctx.lineWidth=5; ctx.strokeRect(6,6,500,116);
    ctx.fillStyle='#f5dfb3'; ctx.font='bold 38px Georgia'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(text,256,64,470);
    const map=new THREE.CanvasTexture(canvas); map.colorSpace=THREE.SRGBColorSpace;
    const board=new THREE.Mesh(new THREE.BoxGeometry(w,w/4,.08),wood); board.position.set(x,y,z); group.add(board);
    const face=new THREE.Mesh(new THREE.PlaneGeometry(w,w/4),new THREE.MeshBasicMaterial({map}));
    face.position.set(x,y,z+.045); group.add(face);
  };
  const displays: Array<{ id: HorseCoatId; root: THREE.Group }> = [];
  horseCoats.forEach((coat,i)=>{
    const x=originX+2.5+(i%3)*5, z=originZ+(i<3 ? 3.5 : 10.5);
    const display=createHorseDisplay(horse,coat.id,time);
    display.position.set(x,heightAt(x,z),z); display.rotation.y=(i%2 ? -.22 : .16);
    group.add(display);
    displays.push({id:coat.id,root:display});
    const label=coat.name.toUpperCase();
    sign(label+' · $'+coat.price,x-1.35,heightAt(x-1.35,originZ+(i<3 ? 6.8 : 13.8))+1.15,originZ+(i<3 ? 6.8 : 13.8),1.65);
  });
  const serviceX=originX+7.5, serviceZ=originZ+16;
  sign('CINDERWASH STABLES · E',serviceX,heightAt(serviceX,serviceZ)+3.25,serviceZ,4.2);
  return {
    tick: delta=>{ time.value+=delta; },
    setActive: id=>{ for(const display of displays) display.root.visible=display.id!==id; },
    nearby: p=>{
      let nearest: HorseCoatId | undefined, distance=2.7;
      for(const display of displays) {
        if(!display.root.visible || Math.abs(p.y-display.root.position.y)>2.4) continue;
        const d=Math.hypot(p.x-display.root.position.x,p.z-display.root.position.z);
        if(d<distance) { distance=d; nearest=display.id; }
      }
      return nearest;
    },
  };
}
