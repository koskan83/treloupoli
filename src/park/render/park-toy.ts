import * as THREE from 'three/webgpu';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { P, type PaletteName } from '../../palette';
import { bakePieces, shareAttributes, type Baked, type Piece, type PropLibrary } from '../../render/world-toy';
import { rbox } from '../../geo';

/**
 * Models of park.glb for the shared toy material of the hospital. Top-level nodes are the things, their children named mv_* move.
 * Materials: glow_* shine by themselves, glow_bulb are light bulbs that turn warm in the evening, var_* change colour per copy.
 * A bigger ride is only drawn finer than its light versions while the camera is near.
 */
export type ParkBaked = Baked & { kids: ParkBaked[] };
export interface ParkLibrary extends PropLibrary { get(name: string): ParkBaked; /** a moving part in other colours */ part(owner: string, name: string, variant?: number): ParkBaked; has(name: string): boolean }

const VARIANTS: Record<string, PaletteName[]> = {
  var_a: ['coral', 'blue', 'yellow', 'teal', 'purple', 'orange', 'pink', 'green'],
  var_b: ['peach', 'sky', 'cream', 'mint', 'lilac', 'cream', 'white', 'mint'],
};
function pieceOf(o: THREE.Mesh, m: THREE.Matrix4, variant: number): [Piece, boolean][] {
  return ([o.material].flat() as THREE.MeshStandardMaterial[]).map((mat) => {
    const see = mat.transparent || mat.opacity < 1, name = mat.name.replace(/[._]\d+$/, ''), bulb = name === 'glow_bulb', glow = name.startsWith('glow_'), v = VARIANTS[name];
    const leafy = o.userData.leafy ? 0.25 : 0;
    return [{ geo: o.geometry, matrix: m, color: v ? new THREE.Color(P[v[variant % v.length]]) : mat.color, rough: mat.roughness, fx: see ? [Math.min(mat.opacity, 0.6), 0, 0, 0] : [glow ? (bulb ? 0.5 : 1) : 0, 0, bulb ? 0.85 : 0, leafy] }, see];
  });
}
function bake(node: THREE.Object3D, name: string, local: THREE.Matrix4, variant: number): ParkBaked {
  const kids: ParkBaked[] = [], solids: Piece[] = [], clear: Piece[] = [];
  const walk = (o: THREE.Object3D, m: THREE.Matrix4): void => {
    if (o.name.startsWith('mv_') && !name.startsWith('mv_')) { kids.push(bake(o, o.name, m, 0)); return; }
    if (o instanceof THREE.Mesh) for (const [p, see] of pieceOf(o, m, variant)) (see ? clear : solids).push(p);
    for (const c of o.children) { c.updateMatrix(); walk(c, m.clone().multiply(c.matrix)); }
  };
  walk(node, new THREE.Matrix4());
  const g = solids.length ? bakePieces(solids) : null, gl = clear.length ? bakePieces(clear) : null, box = new THREE.Box3();
  for (const x of [g, gl]) if (x) { x.computeBoundingBox(); box.union(x.boundingBox!); }
  return { name, solid: g, mid: null, far: null, glass: gl, box, local, kids };
}
/** Fewer triangles on the same vertices; `error` in world units. */
function simplified(g: THREE.BufferGeometry, ratio: number, error: number): Uint32Array {
  const idx = g.index!.array as Uint32Array, n = g.getAttribute('position').count, nor = g.getAttribute('normal').array, col = g.getAttribute('color').array, attr = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { attr[i * 6 + j] = nor[i * 3 + j]; attr[i * 6 + 3 + j] = col[i * 4 + j] / 65535; }
  const w = error;
  return MeshoptSimplifier.simplifyWithAttributes(idx, g.getAttribute('position').array as Float32Array, 3, attr, 6, [w, w, w, w * 2.5, w * 2.5, w * 2.5], null, Math.floor((idx.length * ratio) / 3) * 3, error, ['Permissive', 'ErrorAbsolute'])[0];
}

/** what may be lost near, in the usual view and from far away or in shadows, in world units */
const STEPS = [0.006, 0.016, 0.05];

export function buildParkLibrary(gltf: { scene: THREE.Object3D } | null, placeholder: (name: string) => THREE.Object3D): ParkLibrary {
  const cache = new Map<string, ParkBaked>(), nodes = new Map<string, THREE.Object3D>(), onSimplified: ((b: Baked) => void)[] = [], jobs: Promise<void>[] = [];
  const light = new Map<string, Uint32Array[]>(); // copies in other colours share the work
  const lighten = async (b: ParkBaked): Promise<void> => {
    await MeshoptSimplifier.ready;
    const key = b.name.split('#')[0];
    if (b.solid) { let l = light.get(key); if (!l) light.set(key, (l = STEPS.map((e) => simplified(b.solid!, 0.04, e)))); b.mid = shareAttributes(b.solid, l[1]); b.far = shareAttributes(b.solid, l[2]); b.solid = shareAttributes(b.solid, l[0]); }
    for (const f of onSimplified) f(b);
    for (const k of b.kids) await lighten(k);
  };
  const node = (name: string): THREE.Object3D => {
    let n = nodes.get(name);
    if (!n) { n = gltf?.scene.getObjectByName(name) ?? placeholder(name); n.updateMatrix(); nodes.set(name, n); if (name === 'park_tree') n.traverse((o) => { o.userData.leafy = true; }); } // its leaves sway and turn
    return n;
  };
  const make = (key: string, n: THREE.Object3D, local: THREE.Matrix4, variant: number): ParkBaked => {
    let b = cache.get(key);
    if (!b) { cache.set(key, (b = bake(n, key, local, variant))); jobs.push(lighten(b)); }
    return b;
  };
  return {
    onSimplified,
    /** everything asked for so far */ get ready() { return Promise.all(jobs).then(() => undefined); },
    has: (name) => !!gltf?.scene.getObjectByName(name),
    get(name) { return make(name, node(name), new THREE.Matrix4(), 0); },
    part(owner, name, variant = 0) { const n = node(owner).getObjectByName(name) ?? node(name); return make(`${name}#${variant}`, n, n.matrix.clone(), variant); },
  };
}

/** Simple coloured shapes until (or in case) park.glb lacks a model. */
export function parkPlaceholder(name: string): THREE.Object3D {
  const g = new THREE.Group(), add = (geo: THREE.BufferGeometry, c: number): void => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, metalness: 0 })); g.add(m); };
  g.name = name;
  const base = (w: number, d: number, c: number): void => add(rbox(w - 0.3, 0.2, d - 0.3, 0.08, 2).translate(0, -0.15, 0), c), cyl = (r: number, h: number, y: number, c: number, r2 = r): void => add(new THREE.CylinderGeometry(r2, r, h, 28).translate(0, y + h / 2, 0), c), ball = (r: number, x: number, y: number, z: number, c: number): void => add(new THREE.IcosahedronGeometry(r, 3).translate(x, y, z), c);
  switch (name) {
    case 'carousel': base(10, 10, P.pink); break;
    case 'mv_car_deck': cyl(4.3, 0.3, 0.12, P.cream); cyl(0.7, 4, 0.4, P.yellow); cyl(4.4, 1.6, 4.4, P.coral, 0.2); break;
    case 'ferris_wheel': base(12, 6, P.mint); for (const s of [-1, 1]) for (const z of [-1.5, 1.5]) add(new THREE.CapsuleGeometry(0.18, 7.6, 4, 10).rotateZ(s * 0.42).translate(s * 1.65, 3.75, z), P.white); break;
    case 'mv_wheel_rim': for (const z of [-1.05, 1.05]) { add(new THREE.TorusGeometry(4.4, 0.12, 8, 48).translate(0, 0, z), P.coral); for (let i = 0; i < 4; i++) add(rbox(8.8, 0.12, 0.1, 0.04, 2, false).rotateZ(i * Math.PI / 4).translate(0, 0, z), P.white); } break;
    case 'mv_wheel_gondola': add(rbox(2.4, 0.9, 1.6, 0.2, 3).translate(0, -2.75, -0.1), P.yellow); add(rbox(2.5, 0.3, 1.7, 0.14, 3).translate(0, -0.35, -0.1), P.teal); break;
    case 'teacups': base(10, 10, P.lilac); break;
    case 'mv_cup_plate': cyl(4.4, 0.25, 0.08, P.cream); cyl(1, 1.8, 0.3, P.pink, 0.7); break;
    case 'mv_cup_cup': cyl(1.55, 0.12, 0.34, P.white); add(new THREE.CylinderGeometry(1.35, 1.0, 1.0, 28, 1, true).translate(0, 0.95, 0), P.aqua); cyl(1.0, 0.1, 0.5, P.aqua); break;
    case 'pirate_ship': base(14, 6, P.sand); for (const s of [-1, 1]) for (const z of [-1.75, 1.75]) add(new THREE.CapsuleGeometry(0.2, 7.4, 4, 10).rotateZ(s * 0.5).translate(s * 1.8, 3.5, z), P.wood); break;
    case 'mv_ship_hull': add(rbox(9.6, 1.3, 2.7, 0.5, 3).translate(0, -5.6, 0), P.woodDark); add(rbox(0.3, 5, 0.3, 0.1, 2, false).translate(0, -2.5, 0), P.wood); break;
    case 'bumper_cars': base(14, 10, P.navy); break;
    case 'mv_bump_car': add(rbox(1.7, 0.6, 2.1, 0.28, 3).translate(0, 0.1, 0), P.red); break;
    case 'popcorn': base(4, 4, P.cream); add(rbox(3.2, 2.2, 2.4, 0.3, 3).translate(0, 0, -0.4), P.red); ball(1.1, 0, 2.8, -0.4, P.yellow); break;
    case 'ice_cream': base(4, 4, P.cream); add(rbox(3.2, 1.6, 2.4, 0.3, 3).translate(0, 0, -0.4), P.mint); cyl(0.2, 1.4, 1.6, P.wood, 0.9); ball(1, 0, 3.4, 0, P.pink); break;
    case 'lemonade': base(4, 4, P.cream); add(rbox(3.2, 1.6, 2.4, 0.3, 3).translate(0, 0, -0.4), P.green); ball(1.1, 0, 2.7, -0.3, P.yellow); break;
    case 'balloons': base(4, 4, P.cream); add(rbox(2.6, 1.2, 1.8, 0.3, 3).translate(0, 0, -0.4), P.lilac); [[-0.8, 3, 0, P.red], [0.6, 3.4, 0.2, P.blue], [0, 4, -0.4, P.yellow]].forEach(([x, y, z, c]) => ball(0.55, x, y, z, c)); break;
    case 'toilets': base(6, 4, P.cream); add(rbox(5.4, 2.7, 2.8, 0.25, 3).translate(0, 0, -0.4), P.aqua); break;
    case 'park_bench': add(rbox(2.8, 0.16, 0.8, 0.07, 2).translate(0, 0.4, -0.05), P.wood); add(rbox(2.8, 0.6, 0.14, 0.06, 2).translate(0, 0.65, -0.42), P.wood); break;
    case 'park_bin': cyl(0.32, 0.8, 0, P.teal, 0.38); break;
    case 'mv_bin_fill': ball(0.28, 0, 0, 0, P.cream); break;
    case 'park_lamp': cyl(0.08, 3, 0, P.navy); ball(0.3, 0, 3.2, 0, P.yellow); break;
    case 'flower_bed': cyl(0.95, 0.3, 0, P.wood); for (let i = 0; i < 6; i++) ball(0.22, Math.cos(i) * 0.55, 0.5, Math.sin(i) * 0.55, [P.pink, P.yellow, P.coral][i % 3]); break;
    case 'park_tree': cyl(0.22, 1.6, 0, P.wood); ball(1.05, 0, 2.6, 0, P.green); break;
    case 'fountain': cyl(2.8, 0.6, 0, P.cream); cyl(2.5, 0.1, 0.52, P.blue); cyl(0.4, 2, 0.5, P.white); break;
    case 'topiary': ball(0.8, 0, 1, 0, P.green); ball(0.5, 0, 1.6, 0.6, P.green); break;
    case 'flag_pole': cyl(0.08, 4.6, 0, P.white); break;
    case 'park_gate': for (const s of [-1, 1]) add(rbox(0.8, 4, 0.8, 0.2, 3).translate(s * 2, 0, 0), P.coral); add(rbox(5.4, 1, 0.9, 0.3, 3).translate(0, 4, 0), P.yellow); break;
    case 'park_sign': add(rbox(1, 1.1, 0.12, 0.05, 2).translate(0, 0.2, 0), P.yellow); break;
    case 'litter_wrapper': add(rbox(0.3, 0.08, 0.22, 0.03, 2), P.coral); break;
    case 'litter_cup': cyl(0.1, 0.28, 0, P.white, 0.14); break;
    case 'litter_puddle': cyl(0.55, 0.03, 0, P.green); break;
    default: if (name.startsWith('mv_car_')) { add(rbox(0.6, 0.55, 1.5, 0.25, 3).translate(0, -0.1, -0.1), P.white); ball(0.35, 0, 0.75, 0.75, P.lilac); add(new THREE.CylinderGeometry(0.05, 0.05, 4, 8).translate(0, 1.4, 0.2), P.yellow); } else add(rbox(1, 1, 1, 0.15, 3), P.grey);
  }
  return g;
}
