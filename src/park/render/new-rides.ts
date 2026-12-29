/**
 * Four rides made here in code and hung into the scene of park.glb, in the same way as the prizes: drop tower, flume, haunted house, park train.
 * Their sizes and ways come from core/motion.ts, so models, people and sound always agree. Children named mv_* move (park-rides.ts).
 */
import * as THREE from 'three/webgpu';
import { rbox } from '../../geo';
import { P } from '../../palette';
import { Maker, RAINBOW, disc, mat, type Vec } from '../../render/prize-models';
import { TOWER, loopLength, newPose, onLoop, type LoopType } from '../core/motion';

const cyl = (r: number, h: number, r2 = r, n = 24): THREE.BufferGeometry => new THREE.CylinderGeometry(r2, r, h, n);
const slab = (m: Maker, w: number, d: number, c: number): Maker => m.add(rbox(w - 0.16, 0.2, d - 0.16, 0.07, 2), mat(c), [0, -0.12, 0]);
const bulb = mat(0xffe9b0, { name: 'glow_bulb' });

/** A profile [x, y] pulled along a closed way, seen from outside on the side its edges turn their left to. `s0`..`s1` = only a part of the way. */
function sweep(k: LoopType, rows: [number, number][], s0 = 0, s1 = loopLength(k), step = 0.3): THREE.BufferGeometry {
  const n = Math.ceil((s1 - s0) / step), pos: number[] = [], nor: number[] = [], idx: number[] = [], a = newPose(), b = newPose();
  for (let e = 0; e + 1 < rows.length; e++) {
    const [x0, y0] = rows[e], [x1, y1] = rows[e + 1], l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l, ny = (x1 - x0) / l, first = pos.length / 3;
    for (let i = 0; i <= n; i++) for (const [x, y] of [[x0, y0], [x1, y1]]) {
      const s = s0 + ((s1 - s0) * i) / n; onLoop(k, s, x, y, 0, a); onLoop(k, s, x + nx, y + ny, 0, b);
      pos.push(a.x, a.y, a.z); nor.push(b.x - a.x, b.y - a.y, b.z - a.z);
    }
    for (let i = 0; i < n; i++) { const o = first + i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  }
  // turn the triangles the way their normals point
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    A.fromArray(pos, idx[i] * 3); B.fromArray(pos, idx[i + 1] * 3).sub(A); C.fromArray(pos, idx[i + 2] * 3).sub(A); N.fromArray(nor, idx[i] * 3);
    if (B.cross(C).dot(N) < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
/** something every `gap` units along the way */
function along(k: LoopType, gap: number, f: (x: number, y: number, z: number, yaw: number, s: number) => void): void {
  const L = loopLength(k), n = Math.round(L / gap), p = newPose();
  for (let i = 0; i < n; i++) { const s = (i * L) / n; onLoop(k, s, 0, 0, 0, p); f(p.x, p.y, p.z, p.yaw, s); }
}
/** round tree: trunk and three balls; pine: cones */
const tree = (m: Maker, x: number, z: number, k: number, c: number = P.green, y = 0): void => { m.add(cyl(0.13 * k, 0.9 * k, 0.1 * k, 12), mat(P.wood), [x, y + 0.45 * k, z]).ball(0.62 * k, mat(c), [x, y + 1.25 * k, z], [1, 0.92, 1]).ball(0.42 * k, mat(c), [x + 0.36 * k, y + 1 * k, z + 0.16 * k]).ball(0.4 * k, mat(c), [x - 0.34 * k, y + 1.06 * k, z + 0.1 * k]); };
const pine = (m: Maker, x: number, z: number, k: number, y = 0): void => { m.add(cyl(0.12 * k, 0.5 * k, 0.1 * k, 10), mat(P.woodDark), [x, y + 0.25 * k, z]); for (let i = 0; i < 3; i++) m.add(new THREE.ConeGeometry((0.72 - i * 0.17) * k, 0.85 * k, 18), mat(i % 2 ? P.green : P.greenDark), [x, y + (0.75 + i * 0.5) * k, z]); };
const child = (into: Maker, name: string, build: (m: Maker) => void, at: Vec = [0, 0, 0]): void => { const m = new Maker(name); build(m); m.g.position.set(...at); into.g.add(m.g); };

function dropTower(): THREE.Group {
  const m = new Maker('drop_tower'), H = TOWER.top + 2.2;
  slab(m, 6, 6, P.lilac).lathe(disc(2.75, 0.16, 0.06), mat(P.cream)).lathe(disc(1.05, 0.5, 0.12), mat(P.purple), [0, 0.1, 0]);
  // a striped mast with four rails
  for (let i = 0; i < 8; i++) m.add(cyl(0.44, H / 8 + 0.01, 0.44, 28), mat(i % 2 ? P.white : P.coral), [0, (i + 0.5) * (H / 8), 0]);
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + Math.PI / 4; m.add(cyl(0.08, H, 0.08, 10), mat(P.navy), [Math.cos(a) * 0.56, H / 2, Math.sin(a) * 0.56]); }
  m.lathe([[0, 0], [1.1, 0], [1.25, 0.15], [1.1, 0.42], [0.7, 0.62], [0, 0.66]], mat(P.yellow), [0, H - 0.1, 0]).lathe([[0, 0], [0.8, 0], [0.5, 0.5], [0.12, 0.95], [0, 1]], mat(P.purple), [0, H + 0.5, 0]).ball(0.24, bulb, [0, H + 1.6, 0]);
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; m.ball(0.11, bulb, [Math.cos(a) * 1.24, H + 0.06, Math.sin(a) * 1.24]).ball(0.09, bulb, [Math.cos(a) * 2.55, 0.2, Math.sin(a) * 2.55]); }
  child(m, 'mv_tower_ring', (r) => {
    // seat() of motion.ts: feet at radius 1.85, body 0.5 further in
    r.lathe([[0.72, 0.66], [1.62, 0.66], [1.72, 0.74], [1.72, 0.9], [1.62, 0.98], [0.72, 0.98], [0.72, 0.66]], mat(P.coral)).lathe([[0.72, 0.98], [1, 0.98], [1.02, 2.1], [0.94, 2.24], [0.72, 2.24], [0.72, 0.98]], mat(P.teal)).lathe([[0.98, 2.1], [1.12, 2.12], [1.14, 2.26], [1, 2.34], [0.72, 2.34]], mat(P.yellow));
    for (let w = 0; w < 4; w++) for (let i = -1; i <= 1; i++) {
      const a = (w * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), at = (z: number, y: number, x = 0): Vec => [s * z + c * (i * 0.78 + x), y, c * z - s * (i * 0.78 + x)];
      r.add(rbox(0.66, 0.14, 0.62, 0.06), mat([P.yellow, P.sky, P.pink][i + 1]), at(1.38, 0.96), [0, a, 0]).add(rbox(0.6, 0.98, 0.14, 0.06), mat([P.yellow, P.sky, P.pink][i + 1]), at(1.08, 1.1), [0, a, 0]);
      for (const x of [-0.2, 0.2]) r.add(new THREE.CapsuleGeometry(0.045, 0.5, 4, 8), mat(P.navy), at(1.62, 1.62, x), [0.25 * c, 0, -0.25 * s]);
    }
  });
  return m.g;
}

function flume(): THREE.Group {
  const m = new Maker('flume');
  slab(m, 14, 10, P.sand);
  // the pool and the channel of logs
  m.add(rbox(13.3, 0.14, 9.1, 0.06), mat(P.mint), [0, 0.02, -0.2]);
  m.add(sweep('flume', [[1.12, -0.34], [-1.12, -0.34], [-1.12, 0.3], [-0.86, 0.3], [-0.8, -0.1], [0.8, -0.1], [0.86, 0.3], [1.12, 0.3], [1.12, -0.34]]), mat(P.wood)).add(sweep('flume', [[-0.86, 0.04], [0.86, 0.04]]), mat(P.blue, { rough: 0.14 }));
  for (const x of [-1.17, 0.82]) m.add(sweep('flume', [[x, 0.26], [x, 0.38], [x + 0.35, 0.38], [x + 0.35, 0.26]]), mat(P.cream));
  along('flume', 1.5, (x, y, z, yaw) => { if (y < 0.8) return; for (const s of [-0.9, 0.9]) m.add(cyl(0.12, y - 0.2, 0.12, 12), mat(P.woodDark), [x + Math.cos(yaw) * s, (y - 0.2) / 2, z - Math.sin(yaw) * s]); m.add(rbox(2.1, 0.16, 0.16, 0.05, 2), mat(P.woodDark), [x, y - 0.52, z], [0, yaw, 0]); });
  // a mountain in the middle with snow on it, pines and a waterfall
  const rock = (x: number, y: number, z: number, r: number, k: Vec, c: number = P.greyLight): void => { m.add(new THREE.IcosahedronGeometry(r, 1), mat(c, { rough: 0.9 }), [x, y, z], [x, r * 3, z], k); };
  rock(0, 0.6, -0.4, 2.1, [1.3, 1.5, 0.75], P.grey); rock(-1.9, 0.5, -0.5, 1.5, [1.2, 1.2, 0.8]); rock(1.9, 0.4, -0.3, 1.5, [1.2, 1.35, 0.85]); rock(0.3, 2.9, -0.6, 1.25, [1, 1.2, 0.8], P.greyLight); rock(0.3, 4, -0.6, 0.72, [1.05, 0.85, 0.9], P.white);
  m.add(rbox(0.75, 3, 0.16, 0.07), mat(P.sky, { rough: 0.14 }), [-0.3, 0.1, 1.62], [-0.32, 0, 0]).ball(0.7, mat(P.white), [-0.3, 0.16, 1.66], [1.1, 0.3, 0.6]);
  for (const [x, z, k] of [[-3.7, -0.2, 1], [-3.3, 0.9, 0.75], [3.7, -0.6, 1.05], [3.4, 0.9, 0.8], [1.6, 1.1, 0.6]] as const) pine(m, x, z, k, 0.1);
  for (const x of [-6.5, 6.5]) m.ball(0.3, mat(P.coral), [x, 0.3, 4.5]).ball(0.22, mat(P.yellow), [x * 0.93, 0.24, 4.55]);
  // splash guards where it comes down
  m.add(rbox(0.16, 1.1, 3.6, 0.07), mat(P.sky, { see: 0.4, rough: 0.1 }), [-6.95 + 0.12, 0.1, 0.6]);
  child(m, 'mv_flume_boat', (b) => {
    const wood = mat(P.woodDark), inside = mat(P.sand);
    b.add(cyl(0.68, 2.5, 0.68, 28).rotateX(Math.PI / 2), wood, [0, 0.24, 0], [0, 0, 0], [1.02, 0.5, 1]).add(rbox(1.24, 0.1, 2.2, 0.04), inside, [0, 0.42, 0]);
    for (const s of [-1, 1]) b.add(rbox(0.12, 0.42, 2.4, 0.05), wood, [s * 0.64, 0.3, 0]);
    for (const z of [-1, 0.02]) b.add(rbox(1.16, 0.34, 0.14, 0.05), mat(P.coral), [0, 0.5, z]).add(rbox(1.16, 0.12, 0.44, 0.05), mat(P.coral), [0, 0.46, z + 0.24]);
    b.ball(0.5, wood, [0, 0.4, 1.2], [1.25, 0.75, 0.6]).add(cyl(0.3, 0.06, 0.3).rotateX(Math.PI / 2), mat(P.cream), [0, 0.44, 1.49]).add(cyl(0.17, 0.07, 0.17).rotateX(Math.PI / 2), mat(P.wood), [0, 0.44, 1.5]);
    for (const s of [-1, 1]) b.ball(0.09, mat(P.white), [s * 0.24, 0.78, 1.26]).ball(0.05, mat(P.navy), [s * 0.24, 0.79, 1.33]);
  });
  return m.g;
}

function haunted(): THREE.Group {
  const m = new Maker('haunted'), wall = mat(P.purple), dark = mat(P.navy), trim = mat(P.lilac), roof = mat(P.tealDark), shine = mat(P.yellow, { glow: true });
  slab(m, 12, 10, P.greyLight).add(rbox(11.4, 0.05, 2.9, 0.02), mat(P.lilac), [0, 0.07, 3.3]);
  // rails, also into the two doors
  for (const x of [-0.42, 0.42]) m.add(sweep('haunted', [[x - 0.05, 0.02], [x - 0.05, 0.16], [x + 0.05, 0.16], [x + 0.05, 0.02]]), mat(P.greyDark));
  along('haunted', 0.75, (x, _y, z, yaw) => { if (z > 1.5) m.add(rbox(1.25, 0.07, 0.2, 0.03, 2), mat(P.purple), [x, 0.09, z], [0, yaw, 0]); });
  m.add(rbox(11.2, 3.5, 6.1, 0.14), wall, [0, 0, -1.65]).add(rbox(11.5, 0.3, 6.4, 0.1), trim, [0, 3.4, -1.65]).add(rbox(11.4, 0.5, 6.3, 0.1), dark, [0, 0, -1.65]);
  for (const x of [-4.7, 4.7]) { m.add(rbox(1.9, 2.3, 0.14, 0.06), trim, [x, 0, 1.42]).add(rbox(1.55, 2.05, 0.1, 0.04), mat(0x171d38), [x, 0.02, 1.48]).add(cyl(0.78, 0.1, 0.78, 32).rotateX(Math.PI / 2), mat(0x171d38), [x, 2.06, 1.48]).add(new THREE.TorusGeometry(0.88, 0.12, 10, 28, Math.PI), trim, [x, 2.06, 1.5]); }
  // the roof: a crooked middle and two towers that lean a little
  m.add(new THREE.ConeGeometry(4.2, 3, 4).rotateY(Math.PI / 4), roof, [0, 5.1, -1.65], [0, 0, 0.03], [1.15, 1, 0.75]).add(rbox(2.6, 2.6, 2.4, 0.12), wall, [0, 3.4, -0.2], [0, 0, -0.03]).add(new THREE.ConeGeometry(2.1, 1.9, 4).rotateY(Math.PI / 4), roof, [0.05, 6.9, -0.2], [0, 0, 0.05]);
  for (const x of [-4.4, 4.4]) { const t = x > 0 ? -0.05 : 0.05; m.add(cyl(1.15, 3.4, 1.05, 28), wall, [x, 4.6, -1.8], [0, 0, t]).lathe([[0, 0], [1.25, 0], [1.25, 0.24], [0, 0.24]], trim, [x - t * 32 * 0.05, 6.1, -1.8]).add(new THREE.ConeGeometry(1.5, 2.6, 28), roof, [x - t * 2, 7.55, -1.8], [0, 0, t * 3]).ball(0.17, shine, [x - t * 9, 8.85, -1.8]).add(rbox(0.7, 0.95, 0.12, 0.06), shine, [x, 4.6, -0.76]).add(rbox(0.09, 1, 0.16, 0.02, 1), dark, [x, 4.58, -0.74]).add(rbox(0.74, 0.09, 0.16, 0.02, 1), dark, [x, 5, -0.74]); }
  // the house has a face: eyes, and a mouth between the doors
  for (const s of [-1, 1]) m.add(cyl(0.44, 0.12, 0.44, 28).rotateX(Math.PI / 2), shine, [s * 0.62, 4.95, 1.02]).ball(0.17, dark, [s * 0.62 + 0.1, 4.92, 1.1]).add(rbox(1, 0.16, 0.14, 0.05), dark, [s * 0.64, 5.38, 1.06], [0, 0, s * -0.32]);
  m.add(rbox(4.6, 1.5, 0.12, 0.3), mat(0x171d38), [0, 0.75, 1.42]).add(rbox(4.2, 0.3, 0.1, 0.1), mat(P.coral), [0, 0.85, 1.46]);
  for (let i = 0; i < 7; i++) m.add(new THREE.ConeGeometry(0.26, 0.46, 4).rotateX(Math.PI), mat(P.white), [-1.8 + i * 0.6, 2, 1.5]);
  for (const x of [-2.9, 2.9]) m.add(rbox(0.7, 0.9, 0.12, 0.06), shine, [x, 1.7, 1.42]);
  // crooked windows on the other three sides: the camera and the turned house show them as often as the front
  const window = (x: number, z: number, yaw: number, lean: number): void => {
    const out = (d: number): [number, number] => [x + Math.sin(yaw) * d, z + Math.cos(yaw) * d], put = (w: number, h: number, y: number, d: number, of: THREE.Material): void => { const [px, pz] = out(d); m.add(rbox(w, h, 0.1, 0.04), of, [px, y, pz], [0, yaw, lean]); };
    put(1.24, 1.6, 1.15, 0.02, trim); put(0.96, 1.32, 1.29, 0.06, shine); put(0.1, 1.32, 1.29, 0.09, dark); put(0.96, 0.1, 1.9, 0.09, dark); put(1.4, 0.18, 1.02, 0.1, dark);
  };
  [-3.9, -1.3, 1.3, 3.9].forEach((x, i) => window(x, -4.7, Math.PI, i % 2 ? 0.07 : -0.06)); for (const s of [-1, 1]) for (const z of [-3.3, -0.3]) window(s * 5.6, z, (s * Math.PI) / 2, z < -1 ? 0.06 : -0.06);
  // pumpkins and a bare tree
  const pumpkin = (x: number, z: number, k: number): void => { for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; m.ball(0.3 * k, mat(P.orange), [x + Math.cos(a) * 0.17 * k, 0.32 * k, z + Math.sin(a) * 0.17 * k], [0.8, 1, 0.8]); } m.add(cyl(0.05 * k, 0.2 * k, 0.04 * k, 8), mat(P.greenDark), [x, 0.68 * k, z]); for (const s of [-1, 1]) m.ball(0.06 * k, shine, [x + s * 0.13 * k, 0.4 * k, z + 0.38 * k]); };
  pumpkin(-5.5, 4.5, 1); pumpkin(-4.8, 4.6, 0.7); pumpkin(5.5, 4.5, 1.1); pumpkin(1.4, 1.95, 0.8); pumpkin(-1.5, 1.95, 0.9);
  { const x = -5.75, z = 2.4; m.add(cyl(0.12, 2, 0.07, 10), mat(P.woodDark), [x, 1, z], [0, 0, -0.1]).add(cyl(0.06, 1, 0.03, 8), mat(P.woodDark), [x + 0.3, 2.1, z], [0, 0, -0.8]).add(cyl(0.05, 0.8, 0.03, 8), mat(P.woodDark), [x - 0.05, 2.2, z], [0, 0, 0.5]); }
  const ghost = (g: Maker): void => {
    g.lathe([[0, 0.62], [0.2, 0.58], [0.34, 0.38], [0.38, 0.05], [0.46, -0.5], [0.4, -0.56], [0, -0.44]].reverse() as [number, number][], mat(P.white, { glow: true }));
    for (const s of [-1, 1]) g.ball(0.07, dark, [s * 0.13, 0.26, 0.33], [1, 1.4, 0.6]).ball(0.1, mat(P.white, { glow: true }), [s * 0.4, 0.02, 0.12]); g.ball(0.07, dark, [0, 0.04, 0.38], [1, 1.2, 0.6]);
  };
  child(m, 'mv_ghost_a', ghost, [-2.3, 5.6, 0.7]); child(m, 'mv_ghost_b', ghost, [2.4, 5.3, 0.9]); child(m, 'mv_ghost_c', ghost, [0, 8.6, -0.2]);
  child(m, 'mv_haunt_cart', (c) => {
    c.add(rbox(1.5, 0.5, 1.5, 0.2), mat(P.greenDark), [0, 0.2, -0.02]).add(rbox(1.42, 0.8, 0.22, 0.1), mat(P.greenDark), [0, 0.6, -0.62]).add(rbox(1.24, 0.16, 0.5, 0.06), mat(P.coral), [0, 0.6, -0.24]).add(rbox(1.24, 0.6, 0.12, 0.05), mat(P.coral), [0, 0.66, -0.48]);
    c.add(cyl(0.05, 1.34, 0.05, 10).rotateZ(Math.PI / 2), mat(P.yellow), [0, 1, 0.3]);
    // it is a bat
    for (const s of [-1, 1]) c.ball(0.13, mat(P.yellow, { glow: true }), [s * 0.3, 0.56, 0.7]).ball(0.06, dark, [s * 0.3, 0.56, 0.81]).add(new THREE.ConeGeometry(0.15, 0.34, 4), mat(P.greenDark), [s * 0.5, 0.86, 0.6]); for (const s of [-1, 1]) for (const z of [-0.45, 0.45]) c.add(cyl(0.16, 0.12, 0.16, 16).rotateZ(Math.PI / 2), dark, [s * 0.45, 0.17, z]);
  });
  return m.g;
}

function parkTrain(): THREE.Group {
  const m = new Maker('park_train');
  slab(m, 16, 12, P.green);
  m.add(sweep('park_train', [[-0.95, 0.02], [-0.8, 0.14], [0.8, 0.14], [0.95, 0.02]]), mat(P.sand, { rough: 0.95 }));
  along('park_train', 0.62, (x, _y, z, yaw) => { m.add(rbox(1.35, 0.1, 0.22, 0.04, 2), mat(P.wood), [x, 0.1, z], [0, yaw, 0]); });
  for (const x of [-0.45, 0.45]) m.add(sweep('park_train', [[x - 0.05, 0.14], [x - 0.05, 0.28], [x + 0.05, 0.28], [x + 0.05, 0.14]]), mat(P.greyDark, { rough: 0.35 }));
  // a station in front, a hill with a tunnel behind, a pond, trees and toadstools between
  m.add(rbox(9, 0.26, 1.05, 0.08), mat(P.cream), [0, 0, 5.36]);
  for (const x of [-7.2, 7.2]) m.add(cyl(0.09, 2.4, 0.09, 12), mat(P.white), [x, 1.2, 5.4]).ball(0.24, bulb, [x, 2.5, 5.4]);
  const hill = mat(P.greenDark), tun: [number, number][] = []; for (let i = 0; i <= 12; i++) { const a = (i * Math.PI) / 12; tun.push([Math.cos(a) * -1.5, 0.1 + Math.sin(a) * 2.5]); } const back = loopLength('park_train') / 2;
  m.add(sweep('park_train', tun, back - 2.4, back + 2.4), hill);
  for (const s of [-1, 1]) { m.add(new THREE.TorusGeometry(1.45, 0.24, 10, 28, Math.PI).rotateY(Math.PI / 2).scale(1, 1.62, 1), mat(P.greyLight), [s * 2.4, 0.1, -4.6]); }
  m.ball(1.5, hill, [-0.9, 1.2, -3.2], [1.2, 1, 0.7]).ball(1.3, mat(P.green), [1, 0.8, -3], [1.2, 1, 0.7]).ball(1, mat(P.green), [0.2, 2.7, -4.6], [1.6, 0.6, 1]);
  m.lathe(disc(1.75, 0.14, 0.06), mat(P.cream), [2.8, 0.06, 0.4]).lathe(disc(1.5, 0.16, 0.03), mat(P.blue, { rough: 0.14 }), [2.8, 0.07, 0.4]);
  m.ball(0.2, mat(P.yellow), [2.5, 0.34, 0.6], [1, 0.75, 1.3]).ball(0.13, mat(P.yellow), [2.5, 0.54, 0.78]).ball(0.05, mat(P.orange), [2.5, 0.52, 0.92]).ball(0.4, mat(P.greenDark), [3.4, 0.22, 0], [1, 0.12, 1]);
  tree(m, -4.6, -1.8, 1.2); tree(m, -1.6, -1, 1, 0x8fd07a); tree(m, 4.8, -2, 1.15, 0x8fd07a); tree(m, -4.4, 1.6, 0.95);
  for (const [x, z, k] of [[-3, 0.6, 1], [-2.3, 1.2, 0.7], [0.3, 1.9, 0.85], [5, 2.2, 0.8]] as const) { m.add(cyl(0.12 * k, 0.5 * k, 0.1 * k, 14), mat(P.cream), [x, 0.3 * k, z]).ball(0.4 * k, mat(P.red), [x, 0.55 * k, z], [1, 0.72, 1]); for (let i = 0; i < 5; i++) { const a = i * 1.26; m.ball(0.07 * k, mat(P.white), [x + Math.cos(a) * 0.29 * k, 0.72 * k, z + Math.sin(a) * 0.29 * k]); } }
  // a tiny house with a garden
  m.add(rbox(1.5, 1.1, 1.2, 0.08), mat(P.cream), [-0.6, 0.06, 0.2]).add(new THREE.ConeGeometry(1.25, 0.95, 4).rotateY(Math.PI / 4), mat(P.coral), [-0.6, 1.62, 0.2]).add(rbox(0.36, 0.66, 0.08, 0.04), mat(P.teal), [-0.6, 0.08, 0.8]).add(rbox(0.3, 0.3, 0.08, 0.03), bulb, [-0.1, 0.5, 0.8]).add(rbox(0.3, 0.3, 0.08, 0.03), bulb, [-1.1, 0.5, 0.8]);
  for (let i = 0; i < 12; i++) m.ball(0.12, mat(RAINBOW[i % 6]), [-2 + i * 0.32, 0.2, 2.5 + Math.sin(i * 2) * 0.12]).ball(0.12, mat(RAINBOW[(i + 2) % 6]), [-5 + (i % 2) * 0.3, 0.2, -3 + i * 0.5]);
  const wheels = (c: Maker, zs: number[], r: number): void => { for (const s of [-1, 1]) for (const z of zs) c.add(cyl(r, 0.13, r, 20).rotateZ(Math.PI / 2), mat(P.navy), [s * 0.5, 0.28 + r, z]).add(cyl(r * 0.45, 0.16, r * 0.45, 14).rotateZ(Math.PI / 2), mat(P.yellow), [s * 0.5, 0.28 + r, z]); };
  child(m, 'mv_rail_loco', (c) => {
    wheels(c, [-0.55, 0.05, 0.6], 0.23);
    c.add(rbox(1.16, 0.2, 2, 0.07), mat(P.navy), [0, 0.52, 0]).add(cyl(0.46, 1.25, 0.46, 28).rotateX(Math.PI / 2), mat(P.red), [0, 1.12, 0.36]).add(cyl(0.5, 0.1, 0.5, 28).rotateX(Math.PI / 2), mat(P.yellow), [0, 1.12, 0.94]).add(cyl(0.5, 0.1, 0.5, 28).rotateX(Math.PI / 2), mat(P.yellow), [0, 1.12, 0.2]);
    c.add(rbox(1.24, 1.15, 0.8, 0.1), mat(P.blue), [0, 0.7, -0.6]).add(rbox(1.44, 0.16, 1.06, 0.07), mat(P.yellow), [0, 1.84, -0.6]); for (const s of [-1, 1]) c.add(rbox(0.06, 0.5, 0.5, 0.03, 1), bulb, [s * 0.62, 1.2, -0.6]);
    c.lathe([[0, 0], [0.14, 0], [0.14, 0.35], [0.26, 0.55], [0.26, 0.62], [0, 0.62]], mat(P.navy), [0, 1.5, 0.66]).ball(0.16, mat(P.yellow, { rough: 0.3 }), [0, 1.58, 0.16]).ball(0.13, bulb, [0, 1.3, 1.02]);
    for (const s of [-1, 1]) c.ball(0.1, mat(P.white), [s * 0.19, 1.2, 0.96]).ball(0.055, mat(P.navy), [s * 0.19, 1.2, 1.05]); c.add(new THREE.TorusGeometry(0.17, 0.035, 8, 20, Math.PI).rotateZ(Math.PI), mat(P.navy), [0, 1.02, 1]).add(rbox(1.2, 0.24, 0.2, 0.08), mat(P.coral), [0, 0.42, 1.02]);
  });
  child(m, 'mv_rail_car', (c) => {
    wheels(c, [-0.55, 0.55], 0.2);
    c.add(rbox(1.3, 0.16, 1.96, 0.06), mat(P.navy), [0, 0.56, 0]);
    for (const s of [-1, 1]) c.add(rbox(0.1, 0.5, 1.9, 0.04), mat(P.coral, { name: 'var_a' }), [s * 0.64, 0.66, 0]); for (const z of [-0.9, 0.05]) c.add(rbox(1.26, 0.72, 0.1, 0.04), mat(P.coral, { name: 'var_a' }), [0, 0.68, z]).add(rbox(1.16, 0.12, 0.4, 0.05), mat(P.cream, { name: 'var_b' }), [0, 0.68, z + 0.22]); c.add(rbox(1.26, 0.42, 0.1, 0.04), mat(P.coral, { name: 'var_a' }), [0, 0.68, 0.92]);
    for (const x of [-0.6, 0.6]) for (const z of [-0.88, 0.9]) c.add(cyl(0.045, 1.55, 0.045, 10), mat(P.white), [x, 1.42, z]);
    c.add(rbox(1.56, 0.14, 2.06, 0.06), mat(P.peach, { name: 'var_b' }), [0, 2.16, 0]).add(rbox(1.16, 0.12, 1.7, 0.05), mat(P.coral, { name: 'var_a' }), [0, 2.28, 0]);
  });
  return m.g;
}
/** Hangs them into the scene of the model file, before anybody looks for them. */
export function addRides(gltf: { scene: THREE.Object3D } | null): void { gltf?.scene.add(dropTower(), flume(), haunted(), parkTrain()); }
