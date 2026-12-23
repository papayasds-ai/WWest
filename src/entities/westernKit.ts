import * as THREE from 'three';
import type { Actor } from './characters';

type Attach = (root: THREE.Group, model: THREE.Group, garment: THREE.Group, bone: string) => void;
// pieces worn, then hat: brim width, brim depth, crown height
const looks: Record<string, [string, number, number, number]> = {
  'frontier-ranger': ['vest coat longtails fringe bandana gloves belt chaps', 1.3, 1.3, 1.1],
  'prairie-drover': ['vest coat tails bandana gloves belt spurs rope', 1.45, 1.35, 1],
  'homestead-hand': ['suspenders bandana canteen', 1.55, 1.45, .8],
  'river-trapper': ['vest bandolier gloves knife satchel canteen', 1.25, 1.3, 1.15],
  'buckskin-pathfinder': ['coat tails fringe bandana knife satchel', 1.4, 1.4, 1.05],
  'stage-guard': ['vest coat tails longtails bandolier gloves belt spurs rifle', 1.35, 1.25, 1.1],
  'copper-wrangler': ['vest chaps bandana gloves belt spurs rope', 1.6, 1.4, 1.2],
  'sierra-serape': ['serape bandana gloves belt spurs', 1.15, 1.15, 1.15],
  'territorial-deputy': ['vest coat tails badge belt watch', 1.3, 1.25, 1.15],
  'county-doctor': ['vest coat tails watch bag', 1, 1, 1],
};

const mat = (color: string, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: metal ? .4 : .9, metalness: metal, side: THREE.DoubleSide });
const leather = mat('#4a2c1a'), dark = mat('#24170f'), steel = mat('#8d9096', .8), brass = mat('#c49b51', .7),
  wood = mat('#6b4323'), hemp = mat('#b69a68'), tin = mat('#687064', .35);

function add(g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rz = 0, rx = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z); mesh.rotation.set(rx, 0, rz); mesh.castShadow = true; g.add(mesh);
  return mesh;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (a: number, b: number, h: number) => new THREE.CylinderGeometry(a, b, h, 12);
const ring = (r: number, t: number) => new THREE.TorusGeometry(r, t, 8, 32);

// Open-fronted coat skirt hanging from the hips.
function skirt(hem: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 32, 6, true, .42, Math.PI * 2 - .84);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = .5 - p.getY(i), fold = 1 + Math.sin(Math.atan2(p.getX(i), p.getZ(i)) * 11) * .045 * t;
    p.setXYZ(i, p.getX(i) * (.19 + .09 * t) * fold, 1.01 - t * (1.01 - hem), p.getZ(i) * (.145 + .085 * t) * fold);
  }
  geo.computeVertexNormals();
  return geo;
}

function serape(): THREE.Mesh {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8c3b27'; ctx.fillRect(0, 0, 256, 256);
  ([['#d9c39a', 18, 10], ['#2f5a54', 34, 22], ['#c9923f', 62, 8], ['#2a1c16', 96, 6], ['#d9c39a', 120, 18], ['#2f5a54', 168, 30], ['#c9923f', 214, 12], ['#d9c39a', 238, 6]] as const)
    .forEach(([color, y, h]) => { ctx.fillStyle = color; ctx.fillRect(0, y, 256, h); });
  for (let x = 0; x < 256; x += 3) { ctx.fillStyle = 'rgba(30,18,10,.18)'; ctx.fillRect(x, 0, 1, 256); }
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  // height, half width, half depth
  const rings = [[1.505, .085, .085], [1.46, .2, .12], [1.40, .29, .15], [1.22, .32, .175], [1.06, .325, .19], [.94, .32, .2]] as const;
  const segments = 48, positions: number[] = [], uvs: number[] = [], index: number[] = [];
  rings.forEach(([y, rx, rz], row) => {
    for (let i = 0; i <= segments; i++) {
      const a = i / segments * Math.PI * 2, low = row / (rings.length - 1);
      const fold = 1 + Math.sin(a * 9) * .05 * low;
      const point = Math.pow(Math.abs(Math.cos(a)), 6) * .14 * low * low; // pointed front and back
      positions.push(Math.sin(a) * rx * fold, y - point, Math.cos(a) * rz * fold);
      uvs.push(i / segments * 2, 1 - low);
      if (row && i) { const b = row * (segments + 1) + i, t = b - segments - 1; index.push(t - 1, b - 1, t, t, b - 1, b); }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index); geo.computeVertexNormals();
  map.wrapS = THREE.RepeatWrapping;
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 1, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  return mesh;
}

export function createWesternKit(actor: Actor, attach: Attach) {
  const parts = new Map<string, THREE.Group>(), coatMaterial = mat('#4b3a2a');
  actor.root.updateMatrixWorld(true);
  const bone = (suffix: string) => 'rp_nathan_animated_003_walking_' + suffix;
  const at = (suffix: string) => {
    const o = actor.model.getObjectByName(bone(suffix));
    return o ? actor.root.worldToLocal(o.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3();
  };
  const piece = (key: string, boneSuffix: string, build: (g: THREE.Group) => void) => {
    const g = new THREE.Group(); g.name = 'Kit ' + key; build(g); g.visible = false;
    attach(actor.root, actor.model, g, bone(boneSuffix));
    parts.set(parts.has(key) ? key + '+' : key, g);
  };
  const thighR = at('upperleg_r_081');
  const sr = Math.sign(thighR.x) || -1, sl = -sr;

  piece('belt', 'hip_02', g => {
    add(g, ring(1, .09), leather, 0, .975, 0, 0, Math.PI / 2).scale.set(.178, .135, .25);
    add(g, box(.07, .052, .014), brass, 0, .975, .15);
    for (let i = 0; i < 9; i++) add(g, cyl(.007, .007, .045), brass, sl * (.05 + i * .014), .975, .148 - i * i * .0007);
  });
  piece('belt', 'hip_02', g => { // holster and revolver
    const x = sr * .182;
    add(g, box(.05, .18, .085), leather, x, .84, .015, sr * .08);
    add(g, box(.035, .09, .045), wood, x, .97, -.015, 0, -.45);
    add(g, cyl(.028, .028, .05), steel, x, .935, .02, 0, Math.PI / 2);
  });
  for (const [side, suffix] of [['l', 'foot_l_076'], ['r', 'foot_r_083']] as const) {
    const f = at(suffix);
    piece('spurs', suffix, g => {
      add(g, ring(.058, .007), steel, f.x, f.y + .015, f.z, 0, Math.PI / 2).name = side;
      add(g, box(.012, .012, .07), steel, f.x, f.y + .015, f.z - .085);
      for (let i = 0; i < 4; i++) add(g, box(.006, .05, .006), brass, f.x, f.y + .015, f.z - .12, 0, i * Math.PI / 4);
    });
  }
  piece('serape', 'spine_02_04', g => { g.add(serape()); });
  piece('rope', 'upperleg_l_074', g => {
    for (let i = 0; i < 4; i++) add(g, ring(.085 - i * .006, .008), hemp, sl * (.19 + i * .009), .85, 0).rotation.y = Math.PI / 2;
  });
  piece('knife', 'hip_02', g => {
    add(g, box(.028, .17, .045), leather, sl * .205, .87, .02, sl * .12);
    add(g, cyl(.016, .014, .085), wood, sl * .196, .995, .02, sl * .12);
  });
  piece('satchel', 'hip_02', g => {
    add(g, box(.075, .19, .21), leather, sr * .245, .93, -.04);
    add(g, box(.085, .08, .22), dark, sr * .246, 1.0, -.04);
  });
  piece('canteen', 'hip_02', g => {
    add(g, cyl(.082, .082, .055), tin, sl * .09, .9, -.165, 0, Math.PI / 2);
    add(g, cyl(.018, .018, .035), steel, sl * .09, .995, -.165);
  });
  piece('rifle', 'spine_02_04', g => {
    const r = new THREE.Group(); r.position.set(0, 1.27, -.18); r.rotation.z = .62; g.add(r);
    add(r, box(.075, .27, .045), wood, 0, -.36, 0, .08);
    add(r, box(.055, .17, .045), steel, 0, -.14, 0);
    add(r, cyl(.016, .016, .55), steel, 0, .22, 0);
    add(r, box(.035, .28, .035), wood, 0, .08, -.008);
  });
  piece('watch', 'spine_01_03', g => {
    const curve = new THREE.CatmullRomCurve3([[-.1, 1.14], [-.05, 1.09], [0, 1.115], [.08, 1.13]].map(([x, y]) => new THREE.Vector3(x, y, .158)));
    add(g, new THREE.TubeGeometry(curve, 24, .005, 6), brass, 0, 0, 0);
    add(g, cyl(.022, .022, .012), brass, .08, 1.12, .158, 0, Math.PI / 2);
  });
  const hip = at('upperleg_l_074');
  piece('bag', 'hip_02', g => { // doctor's bag slung at the hip
    add(g, box(.11, .15, .23), dark, sl * .27, hip.y - .12, 0);
    add(g, ring(.055, .009), leather, sl * .27, hip.y - .03, 0).rotation.y = Math.PI / 2;
  });
  piece('tails', 'hip_02', g => { add(g, skirt(.62), coatMaterial, 0, 0, 0); });
  piece('longtails', 'hip_02', g => { add(g, skirt(.36), coatMaterial, 0, 0, 0); });

  return (id: string, coatColor: string, layers: Record<string, THREE.Object3D | THREE.Material>, hat: THREE.Group) => {
    const [list, wide, deep, crown] = looks[id] ?? looks['prairie-drover']!;
    const width = Math.min(wide, 1.15), depth = Math.min(deep, 1.15);
    const worn = new Set(list.split(' '));
    coatMaterial.color.set(coatColor);
    for (const [key, group] of parts) group.visible = worn.has(key.replace('+', ''));
    if (worn.has('longtails')) parts.get('tails')!.visible = false;
    for (const [key, layer] of Object.entries(layers)) layer.visible = worn.has(key);
    hat.children[0]?.scale.set(width, depth, 1);
    hat.children[1]?.scale.set(1.04, Math.max(1, crown), 1.12);
  };
}
