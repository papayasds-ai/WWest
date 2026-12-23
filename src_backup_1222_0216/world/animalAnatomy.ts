import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

type Volume = [number,number,number,number,number,number,number];

/** Continuous skin over the rib cage, neck and muzzle. Coordinates are relative to the shoulders. */
export function animalBody(species: string, body: [number,number,number], head: number): THREE.BufferGeometry {
  const [x,y,z]=body, h=head;
  const tall=species==='deer' || species==='elk' || species==='moose';
  const rabbit=species==='rabbit' || species==='snow-hare', bison=species==='bison';
  const neckY=y*(tall ? .63 : .33), headY=y*(tall ? .95 : .42);
  const headZ=z*.96+h*.43;
  const volumes: Volume[]=[
    [0,0,0,x,y,z*.92,0],
    [0,y*.02,-z*.53,x*.93,y*.95,z*.49,0],
    [0,y*(bison ? .39 : .08),z*.42,x*(bison ? 1.02 : .88),y*(bison ? 1.27 : 1.02),z*.51,0],
    [0,neckY,z*.86,h*.84,h*1.24,h*.99,-.40],
    [0,headY,headZ,h*(rabbit ? .98 : .82),h*.91,h*.98,0],
    [0,headY-h*.19,headZ+h*(rabbit ? .61 : .87),h*.56,h*.47,h*(rabbit ? .62 : .85),0],
  ];
  if(bison) volumes.push([0,headY-h*.72,headZ-h*.13,h*.50,h*.85,h*.66,0]);
  const shapes=volumes.map(v=>({v,c:Math.cos(v[6]),s:Math.sin(v[6]),r:Math.min(v[3],v[4],v[5])}));
  const n=34, tempMaterial=new THREE.MeshBasicMaterial();
  const cubes=new MarchingCubes(n,tempMaterial,false,false,15000); cubes.isolation=0;
  const lo=new THREE.Vector3(-x*1.48,-y*1.48-h*.4,-z*1.34);
  const hi=new THREE.Vector3(x*1.48,y*1.9+h*.7,z+h*2.9);
  const half=hi.clone().sub(lo).multiplyScalar(.5), center=hi.clone().add(lo).multiplyScalar(.5);
  const smoothMin=(a: number,b: number,k: number): number => {
    const t=Math.max(k-Math.abs(a-b),0)/k; return Math.min(a,b)-t*t*k*.25;
  };
  for(let iz=0;iz<n;iz++) for(let iy=0;iy<n;iy++) for(let ix=0;ix<n;ix++) {
    const px=center.x+(ix-n/2)/(n/2)*half.x, py=center.y+(iy-n/2)/(n/2)*half.y, pz=center.z+(iz-n/2)/(n/2)*half.z;
    let d=1e6;
    for(const {v,c,s,r} of shapes) {
      const dx=px-v[0], dy=py-v[1], dz=pz-v[2];
      const qy=c*dy+s*dz, qz=-s*dy+c*dz;
      const dist=(Math.sqrt((dx/v[3])**2+(qy/v[4])**2+(qz/v[5])**2)-1)*r;
      d=smoothMin(d,dist,Math.min(y,h)*.20);
    }
    cubes.field[iz*n*n+iy*n+ix]=-d;
  }
  cubes.update();
  const count=cubes.count;
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(cubes.positionArray.slice(0,count*3),3));
  g.setAttribute('normal',new THREE.BufferAttribute(cubes.normalArray.slice(0,count*3),3));
  g.applyMatrix4(new THREE.Matrix4().makeScale(half.x,half.y,half.z).setPosition(center));
  const p=g.getAttribute('position'), uv=new Float32Array(count*2);
  for(let i=0;i<count;i++) { uv[i*2]=Math.atan2(p.getX(i),p.getY(i))/(2*Math.PI)+.5; uv[i*2+1]=(p.getZ(i)-lo.z)/(hi.z-lo.z); }
  g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  cubes.geometry.dispose(); tempMaterial.dispose();
  const indexed=mergeVertices(g,0.0001); g.dispose(); return indexed;
}
