import * as THREE from 'three/webgpu';
import { color, mix, positionWorld, uv, vec4 } from 'three/tsl';
import { P } from '../palette';
import { rbox, rng, roundedSlab, shade, vinyl } from '../geo';
import { U, bakePieces, type Piece, type Toys } from './world-toy';
import type { GameMap } from '../core/types';
import { doorSpot } from './world-shell';

const GROUND = -0.14;
const blob = (x: number, y: number, z: number, s: number, detail = 3): THREE.BufferGeometry => new THREE.IcosahedronGeometry(s, detail).scale(1, 0.88, 1).translate(x, y, z);
const piece = (geo: THREE.BufferGeometry, hex: number, rough = 0.85, sway = 0, shadeColor?: Piece['shadeColor']): Piece => ({ geo, color: new THREE.Color(hex), rough, fx: [0, 0, 0, sway], shadeColor });
const fade = (lo: number, hi: number, y0: number, y1: number): Piece['shadeColor'] => {
  const a = new THREE.Color(lo), b = new THREE.Color(hi);
  return (y, c) => { const k = Math.min(1, Math.max(0, (y - y0) / (y1 - y0))); c.copy(a).lerp(b, k * k * (3 - 2 * k)); };
};

/** The toy base, its plants, the pavement to the entrance and the awning. Everything scales with the map. */
export function buildGarden(toys: Toys, map: GameMap): THREE.Group {
  const g = new THREE.Group();
  g.name = 'garden';
  const W = map.w + 1.2, D = map.d + 1.2, cx = map.w / 2, cz = map.d / 2;
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, cast = true): void => { const o = shade(new THREE.Mesh(geo.translate(cx, 0, cz), m), cast); o.matrixAutoUpdate = false; o.renderOrder = 4; g.add(o); };
  add(roundedSlab(W, D, 2.4, -0.62, 0.95, 0.22), vinyl(P.sand, 0.8), false);
  add(roundedSlab(W - 0.9, D - 0.9, 2.1, -1.5, 0.45, 0.14), vinyl(P.wood, 0.8), false);
  const grass = vinyl(P.green, 0.9);
  const n = (positionWorld.x.mul(0.9).sin() as any).mul(positionWorld.z.mul(0.75).add(positionWorld.x.mul(0.3)).sin()).mul(0.5).add(0.5);
  const green = mix(color(0x7dc279), color(0x6ab16b), n), gold = mix(color(0xb9bd62), color(0x9fb35f), n), white = mix(color(0xf3f7ff), color(0xdfe9f7), n);
  grass.colorNode = mix(mix(mix(green, gold, U.autumn as any), mix(color(0xf3deae), color(0xe9cd96), n), U.sand as any), white, U.snow as any);
  add(roundedSlab(W + 0.18, D + 0.18, 2.5, GROUND, 0.62, 0.27), grass, false);
  // soft shadow of the whole toy on its table
  const under = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const e = uv().sub(0.5).abs().mul(2).toVar() as any;
  const edge = (v: any): any => v.oneMinus().clamp(0, 1).smoothstep(0, 0.5);
  under.colorNode = vec4(0.2, 0.16, 0.42, edge(e.x).mul(edge(e.y)).mul(0.36));
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.35, D * 1.35).rotateX(-Math.PI / 2).translate(cx, -2.3, cz), under);
  g.add(pad);

  // ---- free places for plants
  const B = map.building, door = doorSpot(B, map.entrance), side = map.entrance.side;
  const out = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[side];
  const r = rng(map.w * 31 + map.d * 17 + 99);
  const gap = (x: number, z: number): number => Math.max(B.x - x, x - B.x - B.w, B.z - z, z - B.z - B.d);
  const pathGap = (x: number, z: number): number => { const a = (x - door.x) * out[0] + (z - door.z) * out[1]; return a < -1 ? 99 : Math.abs((x - door.x) * out[1]) + Math.abs((z - door.z) * out[0]); };
  const inside = (x: number, z: number, m: number): boolean => {
    const ex = Math.max(Math.abs(x - cx) - map.w / 2 + 2.6, 0), ez = Math.max(Math.abs(z - cz) - map.d / 2 + 2.6, 0);
    return Math.hypot(ex, ez) < 2.6 - m;
  };
  const taken: [number, number, number][] = [];
  const find = (min: number, max: number, rad: number, edgeGap: number): [number, number] | null => {
    for (let k = 0; k < 60; k++) {
      const x = r() * map.w, z = r() * map.d, d = gap(x, z);
      if (d < min || d > max || pathGap(x, z) < 1.6 + rad || !inside(x, z, edgeGap)) continue;
      if (taken.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + rad)) continue;
      taken.push([x, z, rad]);
      return [x, z];
    }
    return null;
  };
  const o = new THREE.Object3D();
  const free = Math.max(0, map.w * map.d - B.w * B.d), count = (per: number, max: number): number => Math.min(max, Math.round(free * per));
  /** `geo` gets how fine it should be: 0 = near, 1 = shadows and wide view. */
  const put = (name: string, geo: (lod: 0 | 1) => THREE.BufferGeometry, places: { x: number; z: number; s: number; rot: number }[], cast: boolean): void => {
    toys.drop('garden_' + name);
    const b = toys.custom('garden_' + name, geo(0), { cast, cap: places.length + 1, tiny: !cast }, geo(1));
    for (const p of places) {
      o.position.set(p.x, GROUND - 0.02, p.z); o.rotation.set(0, p.rot, 0); o.scale.setScalar(p.s); o.updateMatrix();
      b.add(o.matrix).phase = r() * 6.28;
    }
  };
  const scatter = (n: number, min: number, max: number, rad: number, edgeGap: number, s0: number, s1: number): { x: number; z: number; s: number; rot: number }[] => {
    const l = [];
    for (let i = 0; i < n; i++) { const p = find(min, max, rad, edgeGap); if (p) l.push({ x: p[0], z: p[1], s: s0 + r() * (s1 - s0), rot: r() * 6.28 }); }
    return l;
  };
  const leaf = fade(P.greenDark, P.green, 0, 0.92);
  const trees = scatter(count(0.012, 16), 3.4, 99, 2.2, 0.9, 0.62, 0.92);
  const bushes = scatter(count(0.04, 46), 0.75, 99, 0.75, 0.55, 0.6, 0.95);
  const bloom = scatter(count(0.09, 90), 0.4, 99, 0.2, 0.3, 0.9, 1.5);
  const tufts = scatter(count(0.3, 260), 0.35, 99, 0.12, 0.25, 0.9, 1.6);
  put('tree', (l) => bakePieces([
    piece(new THREE.CapsuleGeometry(0.24, 2.2, l ? 2 : 4, l ? 8 : 12).translate(0, 1.1, 0), P.wood, 0.8, 0.2),
    ...[[0, 3.3, 0, 1.15], [0.75, 2.8, 0.3, 0.8], [-0.75, 2.85, 0.2, 0.85], [0.1, 4.15, 0, 0.8], [0, 2.75, 0.7, 0.75], [0.1, 2.8, -0.65, 0.78]]
      .map(([x, y, z, s]) => blob(x, y, z, s, 3 - l)).map((b) => piece(b, 0xffffff, 0.85, 0.5, fade(0x57ab5f, 0x9bdc84, 2.0, 4.8))),
  ]), trees, true);
  put('bush', (l) => bakePieces([[0, 0.36, 0, 0.5], [0.46, 0.24, 0.1, 0.36], [-0.42, 0.25, 0.12, 0.38], [0.05, 0.2, 0.36, 0.33], [0, 0.22, -0.34, 0.33]].map(([x, y, z, s]) => blob(x, y, z, s, l ? 1 : 3)).map((b) => piece(b, 0xffffff, 0.85, 1, leaf))), bushes, true);
  const blade = (l: number, rot: number, tilt: number, h: number): THREE.BufferGeometry => new THREE.CapsuleGeometry(0.036, h, 1, l ? 3 : 5).scale(1, 1, 0.7).translate(0, h / 2, 0).rotateZ(tilt).rotateY(rot);
  put('tuft', (l) => bakePieces([blade(l, 0, 0.35, 0.17), blade(l, 2.1, 0.35, 0.2), blade(l, 4.2, 0.3, 0.15), blade(l, 1, 0, 0.23)].map((b) => piece(b, 0x5fb35e, 0.85, 0.05))), tufts, false);
  const petals = (hex: number, l: number): THREE.BufferGeometry => bakePieces([
    ...[0, 1, 2, 3, 4].map((i) => piece(new THREE.SphereGeometry(0.062, l ? 5 : 7, l ? 3 : 5).scale(1, 0.55, 1).translate(Math.cos(i * 1.2566) * 0.07, 0.15, Math.sin(i * 1.2566) * 0.07), hex, 0.7)),
    piece(new THREE.SphereGeometry(0.05, l ? 5 : 7, l ? 3 : 5).translate(0, 0.17, 0), hex === P.white ? P.yellow : P.cream, 0.7),
  ]);
  [P.white, P.pink, P.coral, P.lilac].forEach((c, i) => put('flower' + i, (l) => petals(c, l), bloom.filter((_, k) => k % 4 === i), false));

  // ---- pavement: two rows of soft stones from the entrance to the edge of the map
  const len = Math.max(1, (side === 's' ? map.d - door.z : side === 'n' ? door.z : side === 'e' ? map.w - door.x : door.x) - 0.15);
  const slabs: Piece[] = [], tone = [P.cream, 0xf3e3c8, 0xeef0ee];
  slabs.push(piece(rbox(2.7, 0.3, len + 0.2, 0.08, 2).translate(0, -0.34, len / 2 + 0.05), P.sand, 0.85));
  for (let a = 0.18, row = 0; a < len - 0.3; row++) {
    const L = 0.82 + r() * 0.36, l = Math.min(L, len - a), split = 0.98 + r() * 0.42 + (row % 2 ? 0.25 : -0.15);
    slabs.push(piece(rbox(split - 0.05, 0.2, l - 0.06, 0.07, 2).translate(-1.25 + split / 2, -0.205 - r() * 0.012, a + l / 2), tone[Math.floor(r() * 3)], 0.85));
    slabs.push(piece(rbox(2.5 - split - 0.05, 0.2, l - 0.06, 0.07, 2).translate(-1.25 + split + (2.5 - split) / 2, -0.205 - r() * 0.012, a + l / 2), tone[Math.floor(r() * 3)], 0.85));
    a += l;
  }
  const turn = new THREE.Matrix4().makeRotationY((door.rot * Math.PI) / 2).setPosition(door.x, 0, door.z);
  toys.drop('garden_path');
  toys.custom('garden_path', bakePieces(slabs), { cast: false, cap: 1 }).add(turn);
  toys.drop('garden_awning');
  toys.custom('garden_awning', awning(), { cap: 1 }).add(turn);
  return g;
}

/** Striped awning on two posts with a round sign with a green cross (never red: that emblem is protected); stands by itself, so walls can drop behind it. */
function awning(): THREE.BufferGeometry {
  const out: Piece[] = [];
  const stripes = 7, w = 2.94 / stripes, depth = 1.55, y0 = 3.02, drop = 0.5;
  for (let i = 0; i < stripes; i++) {
    const s = new THREE.Shape(), T = 0.09, N = 8, top: [number, number][] = [];
    for (let k = 0; k <= N; k++) { const a = k / N; top.push([0.1 + a * depth, y0 - drop * (a * a * 0.75 + a * 0.25)]); }
    s.moveTo(top[0][0], top[0][1]);
    for (const [z, y] of top) s.lineTo(z, y);
    s.lineTo(top[N][0] + 0.02, top[N][1] - 0.2); s.lineTo(top[N][0] - T, top[N][1] - 0.2);
    for (let k = N; k >= 0; k--) s.lineTo(top[k][0] - (k === N ? T : 0), top[k][1] - T);
    const geo = new THREE.ExtrudeGeometry(s, { depth: w - 0.05, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.022, bevelSegments: 2, curveSegments: 4 });
    // shape is drawn in (z, y): turn it so that it runs along x
    geo.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
    const ix = geo.index; if (!ix) { const p = geo.getAttribute('position'), id: number[] = []; for (let k = 0; k < p.count; k += 3) id.push(k, k + 2, k + 1); geo.setIndex(id); }
    geo.translate(-1.47 + i * w + 0.025, 0, 0);
    const c = i % 2 ? P.white : P.coral;
    out.push(piece(geo, c, 0.7));
    out.push(piece(new THREE.SphereGeometry(1, 14, 10).scale(w / 2 - 0.012, 0.15, 0.062).translate(-1.47 + (i + 0.5) * w, y0 - drop - 0.2, 0.1 + depth - 0.035), c, 0.7));
  }
  for (const x of [-1.36, 1.36]) {
    out.push(piece(new THREE.CapsuleGeometry(0.075, 2.55, 4, 12).translate(x, 1.2, 0.1 + depth - 0.12), P.white, 0.6));
    out.push(piece(new THREE.CylinderGeometry(0.16, 0.2, 0.16, 18).translate(x, -0.02, 0.1 + depth - 0.12), P.teal, 0.65));
  }
  // sign, the same from both sides
  const disc = (r: number, d: number): THREE.BufferGeometry => new THREE.LatheGeometry(
    [[0, -d / 2], [r - 0.06, -d / 2], [r - 0.018, -d / 2 + 0.018], [r, 0], [r - 0.018, d / 2 - 0.018], [r - 0.06, d / 2], [0, d / 2]].map(([a, b]) => new THREE.Vector2(a, b)), 36).rotateX(Math.PI / 2);
  const cy = 3.62;
  out.push(piece(disc(0.62, 0.24).translate(0, cy, 0), P.teal, 0.65), piece(disc(0.5, 0.29).translate(0, cy, 0), P.white, 0.6));
  out.push(piece(rbox(0.6, 0.21, 0.4, 0.07, 3, false).translate(0, cy, 0), P.green, 0.65), piece(rbox(0.21, 0.6, 0.396, 0.07, 3, false).translate(0, cy, 0), P.green, 0.65));
  out.push(piece(rbox(0.5, 0.42, 0.26, 0.08, 3).translate(0, 2.76, 0), P.teal, 0.65));
  return bakePieces(out);
}
