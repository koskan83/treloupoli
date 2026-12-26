import * as THREE from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { P } from './palette';
import { mergeAll, rbox, shade, vinyl } from './geo';
import type { CharacterName } from './layout';

const loader = new GLTFLoader();

/** Fetches a .glb. Missing file, or Vite's index.html fallback, gives null and a warning. */
export async function loadGlb(url: string): Promise<GLTF | null> {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 20 || new DataView(buf).getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb file');
    return await loader.parseAsync(buf, '');
  } catch (e) {
    console.warn(`[models] ${url}: ${(e as Error).message}, using a placeholder`);
    return null;
  }
}

/** Shadows, and the material conventions of the style guide. */
export function prepare(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats = (Array.isArray(o.material) ? o.material : [o.material]) as THREE.MeshStandardMaterial[];
    let clear = false;
    for (const m of mats) {
      if (m.transparent || m.opacity < 1) { clear = true; m.transparent = true; m.depthWrite = false; }
      if (m.metalness !== undefined) m.metalness = 0;
      if (m.name.startsWith('glow_')) {
        if (m.emissive && m.emissive.getHex() === 0) m.emissive.copy(m.color);
      } else if (m.emissive) { m.emissive.setHex(0); m.emissiveMap = null; } // only glow_ may bloom
    }
    o.castShadow = !clear;
    o.receiveShadow = !clear;
  });
}

type Size = [w: number, d: number, h: number, color: number];
const SIZES: Record<string, Size> = {
  desk: [3.2, 1.5, 1.1, P.wood], chair_doctor: [1, 1, 1.5, P.teal], chair_patient: [1, 1, 1.4, P.coral],
  bench: [3.8, 0.9, 0.8, P.blue], exam_bed: [2, 4, 1.1, P.aqua], cabinet: [1.6, 0.8, 2.2, P.white], sink: [1.3, 0.9, 1.1, P.white],
  screen_fold: [2, 0.3, 2, P.lilac], deflator: [2.6, 2.2, 3, P.orange], deflator_pad: [2.2, 2.2, 0.2, P.yellow],
  plant_big: [0.9, 0.9, 2, P.green], plant_small: [0.5, 0.5, 0.8, P.green], water_cooler: [0.7, 0.7, 1.7, P.sky],
  trash_bin: [0.5, 0.5, 0.7, P.grey], wall_clock: [0.8, 0.12, 0.8, P.white], wall_poster_a: [1.1, 0.06, 1.4, P.pink],
  wall_poster_b: [1.1, 0.06, 1.4, P.blue], wall_lamp: [0.4, 0.4, 0.5, P.yellow], window: [2.4, 0.16, 1.6, P.sky],
  scale_height: [0.7, 0.8, 2.3, P.mint], rug_round: [5, 5, 0.05, P.pink], skeleton_model: [0.8, 0.6, 2.3, P.cream],
};
const ROUND = new Set(['deflator_pad', 'rug_round', 'plant_big', 'plant_small', 'trash_bin']);

export function placeholderProp(name: string): THREE.Object3D {
  const g = new THREE.Group();
  g.name = name;
  if (name === 'door') {
    g.add(shade(new THREE.Mesh(mergeAll([
      rbox(0.18, 2.85, 0.42, 0.07).translate(-0.99, 0, 0), rbox(0.18, 2.85, 0.42, 0.07).translate(0.99, 0, 0),
      rbox(2.2, 0.2, 0.46, 0.08).translate(0, 2.72, 0),
    ]), vinyl(P.white))));
    const leaf = shade(new THREE.Mesh(rbox(1.76, 2.62, 0.14, 0.06).translate(0.88, 0.03, 0), vinyl(P.teal)));
    leaf.name = 'door_leaf'; leaf.position.x = -0.88;
    g.add(leaf);
    return g;
  }
  const [w, d, h, c] = SIZES[name] ?? [1, 1, 1, P.grey];
  const wall = name.startsWith('wall_') || name === 'window';
  let geo: THREE.BufferGeometry;
  if (ROUND.has(name)) {
    const r = Math.min(0.12, h / 2.2);
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(w / 2, 0)];
    for (let i = 0; i <= 6; i++) pts.push(new THREE.Vector2(w / 2 - r + Math.cos((i / 6) * Math.PI / 2) * r, h - r + Math.sin((i / 6) * Math.PI / 2) * r));
    pts.push(new THREE.Vector2(0, h));
    geo = new THREE.LatheGeometry(pts, 40);
  } else {
    geo = rbox(w, h, d, 0.12, 5, !wall);
    if (wall) geo.translate(0, 0, d / 2);
  }
  g.add(shade(new THREE.Mesh(geo, vinyl(c))));
  return g;
}

const BODY: Record<CharacterName, [number, number]> = {
  doctor: [P.white, P.teal], nurse: [P.coral, P.white], patient_balloon: [P.yellow, P.blue],
  patient_spaghetti: [P.blue, P.yellow], patient_rainbow: [P.purple, P.purple],
};
/** Simple peg doll, 2.2 units tall. */
export function placeholderCharacter(name: CharacterName): THREE.Object3D {
  const g = new THREE.Group(), [body, top] = BODY[name];
  const fat = name === 'patient_balloon' ? 1.35 : 1;
  const b = new THREE.CapsuleGeometry(0.38 * fat, 0.55, 8, 24); b.translate(0, 0.7, 0);
  const bm = vinyl(body); if (name === 'patient_rainbow') bm.name = 'cycle';
  g.add(shade(new THREE.Mesh(b, bm)));
  g.add(shade(new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 24).translate(0, 1.65, 0), vinyl(0xffd2b0))));
  const hat = new THREE.SphereGeometry(0.57, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.42); hat.rotateX(-0.35); hat.translate(0, 1.66, -0.01);
  g.add(shade(new THREE.Mesh(hat, vinyl(top))));
  const eye = (x: number): THREE.BufferGeometry => new THREE.SphereGeometry(0.07, 12, 10).scale(1, 1.3, 0.6).translate(x, 1.63, 0.53);
  g.add(new THREE.Mesh(mergeAll([eye(-0.18), eye(0.18)]), vinyl(P.navy, 0.35)));
  return g;
}

/** Joins every still mesh that shares a material into one, so furniture costs few draw calls. */
export function mergeStatic(root: THREE.Object3D, keep: (o: THREE.Object3D) => boolean): THREE.Group {
  root.updateMatrixWorld(true);
  const buckets = new Map<string, { mat: THREE.Material; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>();
  const walk = (o: THREE.Object3D): void => {
    if (keep(o)) return;
    if (o instanceof THREE.Mesh && !(o instanceof THREE.SkinnedMesh) && !(o instanceof THREE.InstancedMesh) && !Array.isArray(o.material) && !o.morphTargetInfluences?.length && o.matrixWorld.determinant() > 0) {
      const g0 = o.geometry as THREE.BufferGeometry;
      const g = (g0.index ? g0.toNonIndexed() : g0.clone()).applyMatrix4(o.matrixWorld);
      const plain = new THREE.BufferGeometry();
      for (const k of Object.keys(g.attributes).sort()) {
        const a = g.getAttribute(k), arr = new Float32Array(a.count * a.itemSize);
        for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.getComponent(i, c);
        plain.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize));
      }
      const sig = Object.keys(plain.attributes).map((k) => k + plain.getAttribute(k).itemSize).join();
      const key = `${o.material.uuid}|${o.castShadow}|${sig}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat: o.material, cast: o.castShadow, receive: o.receiveShadow, geos: [], meshes: [] }));
      b.geos.push(plain); b.meshes.push(o);
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  const out = new THREE.Group();
  out.name = 'static_props';
  for (const b of buckets.values()) {
    const g = mergeGeometriesSafe(b.geos);
    if (!g) continue;
    const m = shade(new THREE.Mesh(g, b.mat), b.cast, b.receive);
    out.add(m);
    for (const s of b.meshes) {
      if (s.children.length) { s.geometry = new THREE.BufferGeometry(); s.visible = true; const kids = [...s.children], p = s.parent!; for (const k of kids) p.attach(k); }
      s.removeFromParent();
    }
  }
  return out;
}
function mergeGeometriesSafe(g: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  return g.length === 1 ? g[0] : (mergeGeometries(g) as THREE.BufferGeometry | null);
}
