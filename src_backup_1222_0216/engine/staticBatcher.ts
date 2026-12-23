import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

interface StaticBatch {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
  layerMask: number;
  meshes: THREE.Mesh[];
  geometries: THREE.BufferGeometry[];
}

const BATCH_CELL_SIZE = 512;

function compatibleMaterialKey(material: THREE.Material): string | undefined {
  if (!(material instanceof THREE.MeshStandardMaterial) && !(material instanceof THREE.MeshBasicMaterial)) return undefined;
  if (material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile || Object.keys(material.userData).length > 0) return undefined;
  const standard = material instanceof THREE.MeshStandardMaterial ? material : undefined;
  const basic = material instanceof THREE.MeshBasicMaterial ? material : undefined;
  const texture = (value: THREE.Texture | null): string => value?.uuid ?? '';
  const standardKey = standard ? [standard.roughness, standard.metalness, standard.emissive.getHex(), standard.emissiveIntensity,
    texture(standard.emissiveMap), texture(standard.normalMap), standard.normalScale.x, standard.normalScale.y,
    texture(standard.roughnessMap), texture(standard.metalnessMap),
    texture(standard.bumpMap), standard.bumpScale, texture(standard.displacementMap), standard.displacementScale, standard.displacementBias,
    standard.flatShading] : [];
  const basicKey = basic ? [texture(basic.envMap), basic.combine, basic.reflectivity, basic.refractionRatio] : [];
  return [material.type, texture(material.map), texture(material.alphaMap), texture(material.aoMap), texture(material.lightMap),
    material.side, material.blending, material.opacity, material.alphaTest,
    material.depthWrite, material.depthTest, material.toneMapped, material.wireframe, ...standardKey, ...basicKey].join('|');
}

function bakeMaterialColor(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial): void {
  const source = geometry.getAttribute('color');
  const color = material.color;
  const useVertexColors = material.vertexColors;
  const values = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < values.length / 3; i++) {
    const r = useVertexColors && source ? source.getX(i) : 1;
    const g = useVertexColors && source ? source.getY(i) : 1;
    const b = useVertexColors && source ? source.getZ(i) : 1;
    values[i * 3] = r * color.r;
    values[i * 3 + 1] = g * color.g;
    values[i * 3 + 2] = b * color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
}

/** Merge opaque sibling scenery into spatially local draw batches. */
export function batchStaticScene(scene: THREE.Scene, excluded: readonly THREE.Object3D[] = []): number {
  let mergedCount = 0;
  const skip = (_reason: string): void => {};
  const batchParent = (parent: THREE.Object3D): void => {
    if (parent.userData.staticBatchable === false || parent.userData.shaderTick || parent.userData.flicker) return;
    const children = parent.children.slice();
    const batches = new Map<string, StaticBatch>();
    for (const object of children) {
      if (!(object instanceof THREE.Mesh)) continue;
      if (object instanceof THREE.InstancedMesh) { skip('instanced'); continue; }
      if (!object.visible) { skip('invisible'); continue; }
      if (!object.frustumCulled) { skip('no frustum culling'); continue; }
      if (object.children.length > 0) { skip('mesh with children'); continue; }
      if (object.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) { skip('custom render callback'); continue; }
      if (excluded.includes(object)) { skip('explicitly excluded'); continue; }
      if (object.userData.shaderTick || object.userData.flicker || object.userData.staticBatchable === false) { skip('dynamic'); continue; }
      const sourceMaterial = object.material;
      if (Array.isArray(sourceMaterial)) { skip('material array'); continue; }
      if (sourceMaterial.transparent || sourceMaterial.visible === false || sourceMaterial.clippingPlanes?.length) { skip('transparent or clipped'); continue; }
      const materialKey = compatibleMaterialKey(sourceMaterial);
      if (!materialKey) { skip('material not batch safe'); continue; }
      const sourceGeometry = object.geometry;
      // Primitive geometries such as BoxGeometry carry per-face material groups
      // even when the mesh has one material. mergeGeometries(..., false) safely
      // flattens those groups for a single-material batch.
      if (sourceGeometry.morphAttributes.position?.length
        || sourceGeometry.getAttribute('skinIndex') || sourceGeometry.getAttribute('skinWeight')) { skip('geometry groups or skinning'); continue; }
      const attributes = Object.keys(sourceGeometry.attributes).filter((name) => name !== 'color').sort().map((name) => {
        const attribute = sourceGeometry.getAttribute(name);
        return `${name}:${attribute.itemSize}:${attribute.normalized ? 1 : 0}`;
      }).join(',');
      const cellX = Math.floor(object.position.x / BATCH_CELL_SIZE);
      const cellZ = Math.floor(object.position.z / BATCH_CELL_SIZE);
      const key = [materialKey, object.castShadow ? 1 : 0, object.receiveShadow ? 1 : 0,
        object.renderOrder, object.layers.mask, cellX, cellZ, attributes, sourceGeometry.index ? 1 : 0].join('|');
      let batch = batches.get(key);
      if (!batch) {
        const material = sourceMaterial.clone() as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
        material.color.set(0xffffff);
        material.vertexColors = true;
        batch = { material, castShadow: object.castShadow, receiveShadow: object.receiveShadow,
          renderOrder: object.renderOrder, layerMask: object.layers.mask, meshes: [], geometries: [] };
        batches.set(key, batch);
      }
      if (object.matrixAutoUpdate) object.updateMatrix();
      const transformed = sourceGeometry.clone().applyMatrix4(object.matrix);
      bakeMaterialColor(transformed, sourceMaterial);
      batch.meshes.push(object);
      batch.geometries.push(transformed);
    }

    for (const batch of batches.values()) {
      if (batch.meshes.length < 2) {
        batch.geometries.forEach((geometry) => geometry.dispose());
        batch.material.dispose();
        continue;
      }
      const geometry = mergeGeometries(batch.geometries, false);
      batch.geometries.forEach((source) => source.dispose());
      if (!geometry) { batch.material.dispose(); continue; }
      const mesh = new THREE.Mesh(geometry, batch.material);
      mesh.name = 'static-scenery-batch';
      mesh.castShadow = batch.castShadow;
      mesh.receiveShadow = batch.receiveShadow;
      mesh.renderOrder = batch.renderOrder;
      mesh.layers.mask = batch.layerMask;
      mesh.frustumCulled = true;
      mesh.userData.staticBatch = true;
      parent.add(mesh);
      for (const source of batch.meshes) { source.visible = false; parent.remove(source); }
      mergedCount += batch.meshes.length;
    }

    for (const child of children) if (child.children.length > 0) batchParent(child);
  };

  batchParent(scene);
  return mergedCount;
}
