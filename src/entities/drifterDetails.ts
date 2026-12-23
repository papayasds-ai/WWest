import * as THREE from 'three';
import type { Actor } from './characters';

type Attach = (root: THREE.Group, model: THREE.Group, garment: THREE.Group, bone: string) => void;

/** Original drifter face (drooping moustache, brow scar, long nape hair) and finer surface detail. */
export function addDrifterDetails(actor: Actor, attach: Attach): void {
  actor.root.updateMatrixWorld(true);
  const inverse = actor.root.matrixWorld.clone().invert(), point = new THREE.Vector3();
  const head: THREE.Vector3[] = [];
  const pores = poreNormalMap();
  actor.model.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh) || o.name.startsWith('Fitted ')) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      if (m.map) { m.map.anisotropy = 16; m.map.needsUpdate = true; }
      if (!m.normalMap) { m.normalMap = pores; m.normalScale.set(.3, .3); m.needsUpdate = true; }
    }
    const positions = o.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      o.getVertexPosition(i, point).applyMatrix4(o.matrixWorld).applyMatrix4(inverse);
      if (point.y > 1.5 && Math.abs(point.x) < .12) head.push(point.clone());
    }
  });
  // depth of the skin at a given spot: front (+1) or back (-1) of the head
  const surface = (x: number, y: number, side: 1 | -1): number | undefined => {
    let best: number | undefined;
    for (const v of head) if (Math.abs(v.x - x) < .012 && Math.abs(v.y - y) < .012 && (best === undefined || v.z * side > best * side)) best = v.z;
    return best;
  };
  const group = new THREE.Group();
  const hair = new THREE.MeshStandardMaterial({ color: '#2b1d14', roughness: .85 });
  const scar = new THREE.MeshStandardMaterial({ color: '#b97868', roughness: .7 });
  const strand = (points: Array<[number, number, 1 | -1]>, radius: number, material: THREE.Material): void => {
    const path: THREE.Vector3[] = [];
    for (const [x, y, side] of points) {
      const z = surface(x, y, side);
      if (z !== undefined) path.push(new THREE.Vector3(x, y, z + side * radius * .6));
    }
    if (path.length < 2) return;
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 16, radius, 6), material);
    mesh.castShadow = true; group.add(mesh);
  };
  for (const s of [-1, 1]) for (const lift of [0, .004]) strand([[0, 1.622 + lift, 1], [s * .018, 1.62 + lift, 1], [s * .031, 1.605, 1], [s * .034, 1.584, 1]], .0038, hair);
  strand([[.028, 1.708, 1], [.034, 1.69, 1], [.04, 1.668, 1]], .0017, scar);
  for (let i = -5; i <= 5; i++) strand([[i * .011, 1.70, -1], [i * .012, 1.64, -1], [i * .013, 1.58, -1], [i * .014, 1.545, -1]], .007, hair);
  attach(actor.root, actor.model, group, 'rp_nathan_animated_003_walking_head_07');
}

function poreNormalMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!, image = ctx.createImageData(128, 128);
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = 128 + (Math.random() - .5) * 46; image.data[i + 1] = 128 + (Math.random() - .5) * 46;
    image.data[i + 2] = 250; image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(10, 10); texture.anisotropy = 8;
  return texture;
}
