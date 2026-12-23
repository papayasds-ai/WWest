import * as THREE from 'three';
import type { SurfaceMaps } from './materials';

type Formation = [number, number, number, number, number, number];
type Obstacle = { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number };

/** Terraced, eroded rock masses. Each ledge is part of the same solid surface. */
export function addSandstoneFormations(scene: THREE.Scene, heightAt: (x: number, z: number) => number, maps: SurfaceMaps): Obstacle[] {
  const material = new THREE.MeshStandardMaterial({
    map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.roughnessMap,
    normalScale: new THREE.Vector2(.75, .75), vertexColors: true, roughness: .96, color: '#dca98a',
  });
  const formations: Formation[] = [
    [190,-112,17,12,17,.3], [192,145,23,15,25,1.1], [8,-214,20,13,23,.7],
    [-174,-163,18,14,22,1.6], [-184,-64,18,19,19,.5], [-178,158,20,16,17,2.4],
  ];
  const obstacles: Obstacle[] = [];
  const layers: Array<[number, number]> = [
    [0,1.10],[.12,1.02],[.22,.97],[.24,.87],[.43,.83],[.45,.74],
    [.64,.71],[.66,.62],[.84,.58],[.87,.48],[.97,.42],[1,.34],
  ];
  const segments = 32;
  for (const [cx,cz,rx,rz,height,seed] of formations) {
    const ground = heightAt(cx,cz);
    let base = ground - 5;
    for (let i=0;i<segments;i++) {
      const a=i/segments*Math.PI*2;
      base=Math.min(base,heightAt(cx+Math.cos(a)*rx*1.12,cz+Math.sin(a)*rz*1.12)-2);
    }
    const top=ground+height, span=top-base;
    const positions: number[]=[], uv: number[]=[], colors: number[]=[], indices: number[]=[];
    const tint = new THREE.Color();
    const circumference = Math.PI * (rx+rz);
    for (let j=0;j<layers.length;j++) {
      const [level,radius]=layers[j]!;
      for (let i=0;i<=segments;i++) {
        const a=(i%segments)/segments*Math.PI*2;
        const joint=Math.pow(Math.max(0,Math.cos(a*9+seed)),12)*.16;
        const irregular=1+.14*Math.sin(a*3+seed)+.075*Math.cos(a*7-seed)+.035*Math.sin(a*13+seed)-joint;
        const r=radius*irregular*(1+.025*Math.sin(a*5+j*.8+seed));
        const x=cx+Math.cos(a)*rx*r, z=cz+Math.sin(a)*rz*r;
        const y=base+span*level+(Math.sin(a*4+seed+level*2)*.014+Math.cos(a+seed)*.025)*span;
        positions.push(x,y,z);
        uv.push(i/segments*circumference/16,(y-base)/10);
        const band = .82 + .12*Math.sin(j*2.1+seed) + .035*Math.cos(a*6+seed);
        tint.setRGB(band,band*.95,band*.90); colors.push(tint.r,tint.g,tint.b);
        if(j<layers.length-1 && i<segments) {
          const k=j*(segments+1)+i, n=k+segments+1;
          indices.push(k,n,k+1,k+1,n,n+1);
        }
      }
    }
    // Separate cap vertices give the upper surface planar texture coordinates.
    const cap=positions.length/3;
    positions.push(cx,top,cz); uv.push(cx/16,cz/10); colors.push(.82,.78,.73);
    for(let i=0;i<=segments;i++) {
      const k=((layers.length-1)*(segments+1)+i)*3;
      const x=positions[k]!, y=positions[k+1]!, z=positions[k+2]!;
      positions.push(x,y,z); uv.push(x/16,z/10); colors.push(.82,.78,.73);
      if(i<segments) indices.push(cap,cap+i+2,cap+i+1);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    const mesh=new THREE.Mesh(geometry,material); mesh.castShadow=true; mesh.receiveShadow=true;
    scene.add(mesh);
    obstacles.push({minX:cx-rx*.8,maxX:cx+rx*.8,minZ:cz-rz*.8,maxZ:cz+rz*.8,minY:base,maxY:top});
  }
  return obstacles;
}
