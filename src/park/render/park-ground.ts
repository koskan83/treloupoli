import * as THREE from 'three/webgpu';
import { color, mix, positionWorld } from 'three/tsl';
import { P } from '../../palette';
import { bakePieces, type Piece, type Toys } from '../../render/world-toy';
import { doorSpot } from '../../render/world-shell';
import type { ParkMap } from '../core/types';

/** Height of the lawn (render/world-garden.ts); paths are at 0. */
export const LAWN = -0.14;
type P2 = [number, number];

/** Outline of a set of tiles as closed loops with the tiles on the left hand, corners rounded; tiles that only touch at a corner stay apart. */
export function outline(on: (i: number, j: number) => boolean, w: number, d: number, out = 0.8, inn = 0.55): P2[][] {
  const next = new Map<string, { to: P2; dir: number }[]>(), D: P2[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const edge = (x: number, z: number, dir: number): void => { const k = `${x},${z}`; let l = next.get(k); if (!l) next.set(k, (l = [])); l.push({ to: [x + D[dir][0], z + D[dir][1]], dir }); };
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) if (on(i, j)) {
    if (!on(i, j - 1)) edge(i, j, 0); if (!on(i + 1, j)) edge(i + 1, j, 1); if (!on(i, j + 1)) edge(i + 1, j + 1, 2); if (!on(i - 1, j)) edge(i, j + 1, 3);
  }
  const loops: P2[][] = [];
  for (const [k0, l0] of next) while (l0.length) {
    const pts: [number, number, number][] = []; let [x, z] = k0.split(',').map(Number), e = l0.pop()!;
    const first = e.dir; let last = first;
    for (;;) {
      [x, z] = e.to; last = e.dir;
      const l = next.get(`${x},${z}`)!;
      if (!l?.length) break; // back at the start
      let b = 0; if (l.length > 1) for (let q = 0; q < l.length; q++) if (l[q].dir === (last + 1) % 4) b = q; // stay at the own tile
      e = l.splice(b, 1)[0];
      if (e.dir !== last) pts.push([x, z, (e.dir - last + 4) % 4 === 1 ? 1 : -1]);
    }
    if (last !== first) pts.push([x, z, (first - last + 4) % 4 === 1 ? 1 : -1]);
    const loop: P2[] = [], n = pts.length;
    for (let i = 0; i < n; i++) {
      const [px, pz, s] = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], r = s > 0 ? out : inn;
      const u: P2 = [Math.sign(a[0] - px), Math.sign(a[1] - pz)], v: P2 = [Math.sign(b[0] - px), Math.sign(b[1] - pz)], X = px * 2, Z = pz * 2, N = 6;
      for (let q = 0; q <= N; q++) { const t = (q / N) * Math.PI / 2, c = 1 - Math.sin(t), g = 1 - Math.cos(t); loop.push([X + u[0] * r * c + v[0] * r * g, Z + u[1] * r * c + v[1] * r * g]); }
    }
    loops.push(loop);
  }
  return loops;
}
const area = (l: P2[]): number => l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const holds = (l: P2[], [x, z]: P2): boolean => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > z !== l[j][1] > z && x < ((l[j][0] - l[i][0]) * (z - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; };
/** outward normal at every point */
const normals = (l: P2[]): P2[] => l.map((p, i) => { const a = l[(i + l.length - 1) % l.length], b = l[(i + 1) % l.length], x = b[1] - a[1], z = -(b[0] - a[0]), n = Math.hypot(x, z) || 1; return [x / n, z / n]; });

/** kerb section: outward offset, height, normal (offset, up) */
const KERB: [number, number, number, number][] = [[-0.17, -0.005, -1, 0.2], [-0.15, 0.045, -0.75, 0.66], [-0.08, 0.075, -0.1, 1], [0.06, 0.075, 0.1, 1], [0.13, 0.045, 0.75, 0.66], [0.16, -0.17, 1, 0.1]];
export function pathGeometry(paths: ArrayLike<number>, w: number, d: number): { paving: THREE.BufferGeometry; kerb: THREE.BufferGeometry } {
  const loops = outline((i, j) => i >= 0 && j >= 0 && i < w && j < d && paths[j * w + i] === 1, w, d), pos: number[] = [], idx: number[] = [], kp: number[] = [], kn: number[] = [], ki: number[] = [];
  const holes = loops.filter((l) => area(l) < 0);
  for (const l of loops) {
    const N = normals(l), base = kp.length / 3, m = KERB.length;
    l.forEach(([x, z], i) => { for (const [o, y, no, nu] of KERB) { kp.push(x + N[i][0] * o, y, z + N[i][1] * o); const k = Math.hypot(no, nu); kn.push((N[i][0] * no) / k, nu / k, (N[i][1] * no) / k); } });
    l.forEach((_, i) => { const a = base + i * m, b = base + ((i + 1) % l.length) * m; for (let q = 0; q < m - 1; q++) ki.push(a + q, b + q, a + q + 1, b + q, b + q + 1, a + q + 1); });
    if (area(l) < 0) continue;
    const mine = holes.filter((h) => holds(l, h[0])), v = (p: P2): THREE.Vector2 => new THREE.Vector2(p[0], p[1]), o = pos.length / 3;
    for (const p of [l, ...mine].flat()) pos.push(p[0], 0, p[1]);
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(l.map(v), mine.map((h) => h.map(v)))) idx.push(o + a, o + c, o + b);
  }
  const make = (p: number[], i: number[], n: number[] | null): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n ?? p.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3)); g.setIndex(i); return g; };
  // earcut may turn either way: the paving must look up
  const g = make(pos, idx, null);
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3]; if ((pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a]) - (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]) < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } }
  g.setIndex(idx);
  return { paving: g, kerb: make(kp, ki, kn) };
}

/** Soft square stones, cream and pink in turn; pure arithmetic, no texture. */
export function pavingMaterial(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 }), p = (positionWorld as any).xz as any;
  const cell = p.floor(), q = p.sub(cell).sub(0.5).abs(), d = q.sub(0.36).max(0).length().sub(0.1), soft = p.x.fwidth().add(p.y.fwidth()).mul(0.7).add(0.012);
  const stone = d.negate().div(soft).add(0.5).clamp(0, 1), odd = cell.x.add(cell.y).mul(0.5).fract().mul(2);
  const tone = cell.x.mul(12.99).add(cell.y.mul(78.2)).sin().mul(43758.5).fract().mul(0.07).add(0.95);
  m.colorNode = mix(color(0xe9c3b4), mix(color(P.cream), color(0xffd3cb), odd).mul(tone), stone);
  return m;
}

const piece = (geo: THREE.BufferGeometry, hex: number, rough = 0.68): Piece => ({ geo, color: new THREE.Color(hex), rough, fx: [0, 0, 0, 0] });
/** One 2 unit panel of the fence: a post with a ball, rails and three round-topped pickets. */
function fencePanel(l: 0 | 1): THREE.BufferGeometry {
  const seg = l ? 4 : 7, cap = l ? 1 : 2, out: Piece[] = [piece(new THREE.CapsuleGeometry(0.11, 1.0, cap, seg).translate(-1, 0.45, 0), P.white), piece(new THREE.SphereGeometry(0.17, l ? 5 : 9, l ? 3 : 6).translate(-1, 1.12, 0), P.coral)];
  for (const y of [0.3, 0.72]) out.push(piece(new THREE.CapsuleGeometry(0.05, 1.9, 1, l ? 3 : 5).rotateZ(Math.PI / 2).translate(0, y, 0), P.white));
  [-0.5, 0, 0.5].forEach((x, i) => out.push(piece(new THREE.CapsuleGeometry(0.095, 0.7 + (i === 1 ? 0.12 : 0), cap, seg).scale(1, 1, 0.6).translate(x, 0.4 + (i === 1 ? 0.06 : 0), 0), [P.sky, P.yellow, P.pink][i])));
  return bakePieces(out);
}
/** Fence round the park, open at the gate. Returns the place of the gate. */
export function buildFence(toys: Toys, map: ParkMap): ReturnType<typeof doorSpot> {
  const A = map.area, spot = doorSpot(A, map.gate), m = new THREE.Matrix4();
  toys.drop('park_fence'); toys.drop('park_fence_end');
  const b = toys.custom('park_fence', fencePanel(0), { cap: A.w + A.d + 8 }, fencePanel(1));
  const near = (x: number, z: number): boolean => Math.abs(x - spot.x) < 2.9 && Math.abs(z - spot.z) < 2.9;
  const put = (x: number, z: number, quarter: number): void => { if (!near(x, z)) b.add(m.makeRotationY((quarter * Math.PI) / 2).setPosition(x, LAWN, z)); };
  for (let x = A.x + 1; x < A.x + A.w; x += 2) { put(x, A.z, 0); put(x, A.z + A.d, 2); }
  for (let z = A.z + 1; z < A.z + A.d; z += 2) { put(A.x, z, 1); put(A.x + A.w, z, 3); }
  return spot;
}
