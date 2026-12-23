import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Many small two-sided leaves in a ragged ball, lit as one soft volume. */
export function leafCluster(count: number, size: number, radius = 1): THREE.BufferGeometry {
  const position: number[] = [], normal: number[] = [];
  const centre = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), out = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    centre.randomDirection().multiplyScalar(radius * (0.45 + 0.65 * Math.random()));
    out.copy(centre).normalize();
    a.randomDirection().multiplyScalar(size);
    b.randomDirection().cross(a).normalize().multiplyScalar(size * 0.55);
    const p = [centre.clone().add(a), centre.clone().add(b), centre.clone().sub(a), centre.clone().sub(b)];
    for (const k of [0, 1, 2, 0, 2, 3, 2, 1, 0, 3, 2, 0]) { position.push(...p[k]!.toArray()); normal.push(...out.toArray()); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return geometry;
}

export function makeCottonwood(): THREE.Group {
  const wood = [new THREE.CylinderGeometry(0.16, 0.34, 3, 9).translate(0, 1.5, 0)];
  const crowns = [leafCluster(420, 0.17, 1.3).translate(0, 4.7, 0)];
  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2 + 0.4;
    wood.push(new THREE.CylinderGeometry(0.05, 0.13, 2, 7).translate(0, 1, 0).rotateZ(0.65).rotateY(angle).translate(0, 2.2, 0));
    crowns.push(leafCluster(330, 0.17, 1.05).translate(-1.2 * Math.cos(angle), 3.8 + (i % 2) * 0.3, 1.2 * Math.sin(angle)));
  }
  const tree = new THREE.Group();
  tree.add(
    new THREE.Mesh(mergeGeometries(wood), new THREE.MeshStandardMaterial({ color: '#5a4332', roughness: 1 })),
    new THREE.Mesh(mergeGeometries(crowns), new THREE.MeshStandardMaterial({ color: '#77864a', roughness: 0.9 })),
  );
  return tree;
}