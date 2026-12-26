import * as THREE from 'three/webgpu';
import { Fn, attribute, color, mix, normalLocal, positionGeometry, positionWorld, normalGeometry, smoothstep, uniform, vec3 } from 'three/tsl';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { P } from '../palette';
import { rbox, rng } from '../geo';
import { TILE, type Door, type GameState, type Rect, type Room, type RoomType, type Side } from '../core/types';

/**
 * Walls and floors as two meshes with one material.
 * Every vertex knows two places: standing wall and cut-away wall. The shader slides between them, so turning the camera costs nothing.
 */
export const WALL_H = 3, LOW_H = 0.9, THICK = 0.3;
const IN = THICK / 2, JAMB = 1.02;

export interface RoomLook { tiles: [number, number]; wall: number; wainscot: number; rail: number; skirting: number }
const CORRIDOR: RoomLook = { tiles: [P.mint, 0xd6f3ea], wall: P.cream, wainscot: P.peach, rail: P.white, skirting: P.aqua };
export const LOOKS: Record<RoomType, RoomLook> = {
  gp: { tiles: [P.white, 0xcfeaf6], wall: P.cream, wainscot: P.peach, rail: P.white, skirting: P.aqua },
  deflation: { tiles: [P.white, 0xe0d6f8], wall: 0xfff0e6, wainscot: P.pink, rail: P.white, skirting: P.lilac },
  pharmacy: { tiles: [P.white, 0xdcf1d6], wall: P.cream, wainscot: P.mint, rail: P.white, skirting: P.green },
  scanner: { tiles: [0xf1f5fa, 0xcbdaee], wall: 0xecf3fb, wainscot: 0xa3ccf0, rail: P.white, skirting: P.navy },
  salon: { tiles: [P.white, 0xffe9b8], wall: P.cream, wainscot: 0xffe09c, rail: P.white, skirting: P.orange },
  wash: { tiles: [P.white, 0xc2ece8], wall: 0xf1fbf8, wainscot: 0x9fe0da, rail: P.white, skirting: P.teal },
  thaw: { tiles: [P.cream, 0xffd6c0], wall: 0xfff0e2, wainscot: 0xffb8a2, rail: P.white, skirting: P.coral },
  workshop: { tiles: [0xe9edf2, 0xc8d1db], wall: 0xf6f0e4, wainscot: 0xffc890, rail: P.white, skirting: P.greyDark },
  toilet: { tiles: [P.white, P.sky], wall: 0xf2f9ff, wainscot: P.sky, rail: P.white, skirting: P.blue },
  staffroom: { tiles: [P.sand, 0xdfbd90], wall: 0xfff1da, wainscot: 0xf6d3b4, rail: P.white, skirting: P.wood },
  training: { tiles: [0xf3e2c6, P.sand], wall: P.cream, wainscot: 0xb0dcb4, rail: P.white, skirting: P.greenDark },
  research: { tiles: [P.white, 0xd9ccf6], wall: 0xf5f0fd, wainscot: P.lilac, rail: P.white, skirting: P.purple },
};

// ---------------------------------------------------------------- plan: which walls stand where

/** Owner of a tile: room id, 0 = corridor, -1 = outside. */
export type Owner = number;
export interface Run {
  /** the wall runs along this axis */ axis: 'x' | 'z';
  /** world coordinate of its centre line */ line: number;
  from: number; to: number; extA: number; extB: number;
  /** owner on the negative and positive side */ neg: Owner; pos: Owner;
  /** which camera sides make it drop: 0 = +x, 1 = -x, 2 = +z, 3 = -z, 4 = always low, 5 = never */ cls: number;
  delay: number;
  /** inner strip ends: [neg side from, to, pos side from, to] */ strips: [number, number, number, number];
}
export interface DoorSpot { room: number; x: number; z: number; /** quarter turns, front faces out of the room */ rot: 0 | 1 | 2 | 3; axis: 'x' | 'z'; cls: number; delay: number; neg: Owner; pos: Owner; entrance: boolean }
export interface Plan { runs: Run[]; doors: DoorSpot[]; owner(x: number, z: number): Owner; building: Rect }

export const doorSpot = (r: Rect, d: Door): { x: number; z: number; rot: 0 | 1 | 2 | 3; axis: 'x' | 'z' } => {
  const ROT: Record<Side, 0 | 1 | 2 | 3> = { s: 0, e: 1, n: 2, w: 3 };
  const c = d.at + TILE / 2;
  if (d.side === 'n' || d.side === 's') return { x: c, z: d.side === 'n' ? r.z : r.z + r.d, rot: ROT[d.side], axis: 'x' };
  return { x: d.side === 'w' ? r.x : r.x + r.w, z: c, rot: ROT[d.side], axis: 'z' };
};

export function planShell(state: GameState, rooms: readonly Room[], cutCorridor: boolean): Plan {
  const B = state.map.building, nx = B.w / TILE, nz = B.d / TILE;
  const grid = new Int32Array(nx * nz);
  for (const r of rooms) for (let x = 0; x < r.rect.w / TILE; x++) for (let z = 0; z < r.rect.d / TILE; z++) grid[(r.rect.z - B.z) / TILE * nx + z * nx + (r.rect.x - B.x) / TILE + x] = r.id;
  const own = (i: number, j: number): Owner => (i < 0 || j < 0 || i >= nx || j >= nz ? -1 : grid[j * nx + i]);

  // edges: hx[j][i] = along x at line j; hz[i][j] = along z at line i. 0 none, 1 wall, 2 door
  const ex = new Uint8Array((nz + 1) * nx), ez = new Uint8Array((nx + 1) * nz);
  for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) ex[j * nx + i] = own(i, j - 1) !== own(i, j) ? 1 : 0;
  for (let i = 0; i <= nx; i++) for (let j = 0; j < nz; j++) ez[i * nz + j] = own(i - 1, j) !== own(i, j) ? 1 : 0;
  const all: { room: number; s: ReturnType<typeof doorSpot>; entrance: boolean }[] = rooms.map((r) => ({ room: r.id, s: doorSpot(r.rect, r.door), entrance: false }));
  all.push({ room: 0, s: doorSpot(B, state.map.entrance), entrance: true });
  for (const { s } of all) {
    if (s.axis === 'x') ex[((s.z - B.z) / TILE) * nx + (s.x - 1 - B.x) / TILE] = 2;
    else ez[((s.x - B.x) / TILE) * nz + (s.z - 1 - B.z) / TILE] = 2;
  }
  const X = (i: number, j: number): number => (i < 0 || i >= nx || j < 0 || j > nz ? 0 : ex[j * nx + i]);
  const Z = (i: number, j: number): number => (j < 0 || j >= nz || i < 0 || i > nx ? 0 : ez[i * nz + j]);

  const cls = (axis: 'x' | 'z', neg: Owner, pos: Owner): number => {
    const wants = (a: Owner, b: Owner): boolean => a > 0 || (a === 0 && (b === -1 || cutCorridor));
    const n = wants(neg, pos), p = wants(pos, neg), base = axis === 'x' ? 2 : 0;
    return n && p ? 4 : n ? base : p ? base + 1 : 5;
  };
  const delay = (x: number, z: number): number => Math.min(1, Math.max(0, ((x - B.x) / B.w + (z - B.z) / B.d) / 2));
  const runs: Run[] = [];
  const scan = (axis: 'x' | 'z'): void => {
    const along = axis === 'x' ? nx : nz, lines = axis === 'x' ? nz : nx;
    const o0 = axis === 'x' ? B.x : B.z, l0 = axis === 'x' ? B.z : B.x;
    const edge = (k: number, l: number): number => (axis === 'x' ? X(k, l) : Z(l, k));
    /** walls crossing at node k of line l: [on the negative side, on the positive side] */
    const cross = (k: number, l: number): [number, number] => (axis === 'x' ? [Z(k, l - 1), Z(k, l)] : [X(l - 1, k), X(l, k)]);
    const sides = (k: number, l: number): [Owner, Owner] => (axis === 'x' ? [own(k, l - 1), own(k, l)] : [own(l - 1, k), own(l, k)]);
    for (let l = 0; l <= lines; l++) for (let k = 0; k < along; ) {
      if (edge(k, l) !== 1) { k++; continue; }
      const [neg, pos] = sides(k, l), a = k;
      do k++; while (k < along && edge(k, l) === 1 && sides(k, l)[0] === neg && sides(k, l)[1] === pos);
      const end = (node: number, beyond: number): { ext: number; n: number; p: number } => {
        const [cn, cp] = cross(node, l), next = edge(beyond, l);
        if (next === 2) return { ext: 1 - JAMB, n: 0.05, p: 0.05 };
        const ext = next === 1 ? 0.11 : cn && cp ? 0 : cn || cp ? IN : 0;
        // strips stop at a crossing wall, meet their neighbour, or wrap round an outer corner
        const s = (c: number): number => (c ? -IN + 0.02 : next === 1 ? 0 : IN + 0.07);
        return { ext, n: s(cn), p: s(cp) };
      };
      const A = end(a, a - 1), Bn = end(k, k), from = o0 + a * TILE, to = o0 + k * TILE, line = l0 + l * TILE, m = (from + to) / 2;
      runs.push({
        axis, line, from, to, extA: A.ext, extB: Bn.ext, neg, pos, cls: cls(axis, neg, pos), delay: axis === 'x' ? delay(m, line) : delay(line, m),
        strips: [from - A.n, to + Bn.n, from - A.p, to + Bn.p],
      });
    }
  };
  scan('x'); scan('z');
  const owner = (x: number, z: number): Owner => own(Math.floor((x - B.x) / TILE), Math.floor((z - B.z) / TILE));
  const doors: DoorSpot[] = all.map(({ room, s, entrance }) => {
    const neg = s.axis === 'x' ? owner(s.x, s.z - 1) : owner(s.x - 1, s.z), pos = s.axis === 'x' ? owner(s.x, s.z + 1) : owner(s.x + 1, s.z);
    return { room, ...s, neg, pos, entrance, cls: cls(s.axis, neg, pos), delay: delay(s.x, s.z) };
  });
  return { runs, doors, owner, building: B };
}

// ---------------------------------------------------------------- cut-away motion, shared by shader and script

const SPREAD = 0.35;
/** One slowly moving value per camera side; walls follow it with a small delay by place, like a wave. */
export class CutAway {
  readonly p = new THREE.Vector4();
  private goal = [0, 0, 0, 0];
  moving = false;
  readonly node = uniform(this.p);
  update(dt: number, camera: THREE.Camera, instant: boolean): void {
    const e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, x = e[8] / l, z = e[10] / l;
    [x, -x, z, -z].forEach((d, i) => { if (d > 0.1) this.goal[i] = 1; else if (d < 0.03) this.goal[i] = 0; }); // the gap between the two limits stops flicker
    this.moving = false;
    for (let i = 0; i < 4; i++) {
      const c = this.p.getComponent(i), g = this.goal[i];
      if (c === g) continue;
      this.moving = true;
      const step = dt * 1.7;
      this.p.setComponent(i, instant ? g : g > c ? Math.min(g, c + step) : Math.max(g, c - step));
    }
  }
  /** 0 = standing, 1 = cut */
  amount(cls: number, delay: number): number {
    if (cls > 3) return cls === 4 ? 1 : 0;
    const v = Math.min(1, Math.max(0, this.p.getComponent(cls) * (1 + SPREAD) - delay * SPREAD));
    return v * v * v * (v * (v * 6 - 15) + 10);
  }
}

/** Grow-in of a newly built room: only the latest one. */
export const birth = { rect: uniform(new THREE.Vector4(0, 0, 0, 0)), k: uniform(9) };

export function shellMaterial(cut: CutAway): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'shell';
  const low = attribute('low', 'vec3') as any, cls = attribute('cls', 'vec4') as any, misc = attribute('misc', 'vec4') as any, col = attribute('color', 'vec4') as any;
  const grow = (p: any): any => {
    const r = birth.rect as any, k = birth.k as any;
    const inside = p.x.greaterThan(r.x).and(p.x.lessThan(r.z)).and(p.z.greaterThan(r.y)).and(p.z.lessThan(r.w));
    const far = p.xz.sub(r.xy.add(r.zw).mul(0.5)).length().div(r.zw.sub(r.xy).length().mul(0.5));
    const v = k.mul(1.6).sub(far.mul(0.6)).clamp(0, 1).sub(1);
    const back = v.mul(v).mul(v).mul(2.4).add(v.mul(v).mul(1.4)).add(1); // eases in with a small overshoot
    const wall = mix(-0.3, p.y, back), tile = p.y.sub(back.oneMinus().mul(0.22));
    return vec3(p.x, inside.select(mix(wall, tile, misc.z), p.y), p.z);
  };
  m.positionNode = Fn(() => {
    normalLocal.assign(normalGeometry);
    const v = cls.dot(cut.node).mul(1 + SPREAD).sub(misc.x.mul(SPREAD)).clamp(0, 1);
    const k = v.mul(v).mul(v).mul(v.mul(v.mul(6).sub(15)).add(10));
    return grow(mix(positionGeometry, low, k));
  })();
  // Walls always cast the shadow of a cut-away wall: rooms stay sunny from every side and shadows do not jump while turning.
  m.castShadowPositionNode = Fn(() => grow(low))();
  const warm = (color(0xffe9cf) as any).div(color(P.cream));
  m.colorNode = col.rgb.mul(mix(vec3(1), mix(warm, vec3(1), smoothstep(0.6, 2.4, positionWorld.y)), misc.y));
  m.roughnessNode = col.a;
  return m;
}

// ---------------------------------------------------------------- geometry

interface Tpl { sign: Float32Array; nor: Float32Array; index: Uint32Array; n: number }
/** Rounded box as "which corner" + "which way", so one template fits every size. */
function template(seg: number): Tpl {
  const src = rbox(4, 4, 4, 1, seg, false);
  for (const k of Object.keys(src.attributes)) if (k !== 'position' && k !== 'normal') src.deleteAttribute(k);
  const g = mergeVertices(src.index ? src.toNonIndexed() : src, 1e-3), p = g.getAttribute('position'), nn = g.getAttribute('normal'), n = p.count;
  const t: Tpl = { sign: new Float32Array(n * 3), nor: new Float32Array(n * 3), index: Uint32Array.from(g.index!.array), n };
  for (let i = 0; i < n * 3; i++) { t.nor[i] = nn.array[i]; t.sign[i] = Math.sign(p.array[i] - nn.array[i]); }
  return t;
}
let tplWall: Tpl | null = null, tplCap: Tpl | null = null;

const HEX = new Map<number, [number, number, number]>();
const linear = (hex: number): [number, number, number] => {
  let v = HEX.get(hex);
  if (!v) { const c = new THREE.Color(hex); HEX.set(hex, (v = [c.r, c.g, c.b])); }
  return v;
};

/** Growing buffers, reused between rebuilds. */
class Writer {
  pos = new Float32Array(90000); low = new Float32Array(90000); nor = new Float32Array(90000);
  col = new Uint16Array(120000); cls = new Uint8Array(120000); misc = new Uint8Array(120000); idx = new Uint32Array(120000);
  v = 0; i = 0;
  c = 5; delay = 0; paint = 0; tile = 0; rough = 0.7;
  reset(): void { this.v = this.i = 0; this.paint = this.tile = 0; }
  need(v: number, i: number): void {
    const up = <T extends Float32Array | Uint16Array | Uint8Array | Uint32Array>(a: T, n: number): T => {
      if (a.length >= n) return a;
      const b = new (a.constructor as new (n: number) => T)(Math.ceil(n * 1.6)); (b as Uint8Array).set(a as Uint8Array); return b;
    };
    const n = this.v + v;
    this.pos = up(this.pos, n * 3); this.low = up(this.low, n * 3); this.nor = up(this.nor, n * 3);
    this.col = up(this.col, n * 4); this.cls = up(this.cls, n * 4); this.misc = up(this.misc, n * 4); this.idx = up(this.idx, this.i + i);
  }
  vert(x: number, y: number, z: number, lx: number, ly: number, lz: number, nx: number, ny: number, nz: number, c: readonly [number, number, number]): void {
    const a = this.v * 3, b = this.v * 4, cut = this.c === 4;
    this.pos[a] = cut ? lx : x; this.pos[a + 1] = cut ? ly : y; this.pos[a + 2] = cut ? lz : z;
    this.low[a] = lx; this.low[a + 1] = ly; this.low[a + 2] = lz;
    this.nor[a] = nx; this.nor[a + 1] = ny; this.nor[a + 2] = nz;
    this.col[b] = c[0] * 65535; this.col[b + 1] = c[1] * 65535; this.col[b + 2] = c[2] * 65535; this.col[b + 3] = this.rough * 65535;
    for (let k = 0; k < 4; k++) this.cls[b + k] = this.c === k ? 255 : 0;
    this.misc[b] = this.delay * 255; this.misc[b + 1] = this.paint * 255; this.misc[b + 2] = this.tile * 255; this.misc[b + 3] = 0;
    this.v++;
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.v;
    const f = (a: Float32Array): THREE.BufferAttribute => new THREE.BufferAttribute(a.slice(0, n * 3), 3);
    g.setAttribute('position', f(this.pos)); g.setAttribute('low', f(this.low)); g.setAttribute('normal', f(this.nor));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, n * 4), 4, true));
    g.setAttribute('cls', new THREE.BufferAttribute(this.cls.slice(0, n * 4), 4, true));
    g.setAttribute('misc', new THREE.BufferAttribute(this.misc.slice(0, n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.i), 1));
    return g;
  }
}
const W = new Writer();
type RGB = readonly [number, number, number];

/** Rounded box; `s` runs along the wall, `o` across it. Colours for the negative and positive side. */
function box(t: Tpl, axis: 'x' | 'z', s0: number, s1: number, o: number, thick: number, y0: number, y1: number, r: number, neg: RGB, pos: RGB, low: (y: number) => number, lowSpan = 1): void {
  W.need(t.n, t.index.length);
  const base = W.v, hs = (s1 - s0) / 2 - r, ho = thick / 2 - r, hy = (y1 - y0) / 2 - r, ms = (s0 + s1) / 2, my = (y0 + y1) / 2;
  for (let i = 0; i < t.n; i++) {
    const a = i * 3, nx = t.nor[a], ny = t.nor[a + 1], nz = t.nor[a + 2], sx = t.sign[a], sy = t.sign[a + 1], sz = t.sign[a + 2];
    const y = my + sy * hy + ny * r;
    let x: number, z: number, side: number, lx: number, lz: number;
    if (axis === 'x') { x = ms + sx * hs + nx * r; lx = ms + (x - ms) * lowSpan; z = lz = o + sz * ho + nz * r; side = z - o; } else { x = lx = o + sx * ho + nx * r; z = ms + sz * hs + nz * r; lz = ms + (z - ms) * lowSpan; side = x - o; }
    W.vert(x, y, z, lx, low(y), lz, nx, ny, nz, side < 0 ? neg : pos);
  }
  for (let i = 0; i < t.index.length; i++) W.idx[W.i++] = base + t.index[i];
}

/** Profile of a strip stuck to a wall: points (out, y) with normals, from the wall over the top down to the bottom. */
type Profile = { o: number; y: number; no: number; ny: number }[];
function profile(t: number, y0: number, y1: number, r: number, roundBottom: boolean): Profile {
  const p: Profile = [{ o: -0.03, y: y1, no: 0, ny: 1 }], N = 4;
  for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI / 2; p.push({ o: t - r + Math.sin(a) * r, y: y1 - r + Math.cos(a) * r, no: Math.sin(a), ny: Math.cos(a) }); }
  if (roundBottom) {
    for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI / 2; p.push({ o: t - r + Math.cos(a) * r, y: y0 + r - Math.sin(a) * r, no: Math.cos(a), ny: -Math.sin(a) }); }
    p.push({ o: -0.03, y: y0, no: 0, ny: -1 });
  } else p.push({ o: t, y: y0, no: 1, ny: 0 });
  return p;
}
const RAIL = profile(0.1, 1.0, 1.13, 0.06, true), PANEL = profile(0.04, -0.1, 1.02, 0.02, false), SKIRT = profile(0.075, -0.1, 0.22, 0.035, false);

function strip(p: Profile, axis: 'x' | 'z', s0: number, s1: number, face: number, dir: 1 | -1, c: RGB, sink: number, low: (y: number) => number): void {
  const n = p.length;
  W.need(n * 4, (n - 1) * 6 + (n - 2) * 6);
  const flip = (axis === 'x') === (dir > 0);
  const put = (s: number, q: Profile[number], ns: number, no: number, ny: number): void => {
    const o = face + dir * q.o, lo = o - dir * sink, ly = low(q.y);
    const ls = sink > 0.05 ? (s === s0 ? s + 0.4 : s - 0.4) : s; // what melts into the wall must not stick out at its ends
    if (axis === 'x') W.vert(s, q.y, o, ls, ly, lo, ns, ny, dir * no, c); else W.vert(o, q.y, s, lo, ly, ls, dir * no, ny, ns, c);
  };
  const tri = (a: number, b: number, d: number): void => { W.idx[W.i++] = a; W.idx[W.i++] = flip ? b : d; W.idx[W.i++] = flip ? d : b; };
  const b0 = W.v;
  for (const q of p) { put(s0, q, 0, q.no, q.ny); put(s1, q, 0, q.no, q.ny); }
  for (let i = 0; i < n - 1; i++) { const a = b0 + i * 2; tri(a, a + 2, a + 1); tri(a + 1, a + 2, a + 3); }
  for (const e of [0, 1]) {
    const b = W.v;
    for (const q of p) put(e ? s1 : s0, q, e ? 1 : -1, 0, 0);
    for (let i = 1; i < n - 1; i++) if (e) tri(b, b + i, b + i + 1); else tri(b, b + i + 1, b + i);
  }
}

/** What fills a standing wall above and beside the round door frame. When the wall is cut, it melts into the frame. */
function lintel(d: DoorSpot, neg: RGB, pos: RGB): void {
  const c = d.axis === 'x' ? d.x : d.z, o = d.axis === 'x' ? d.z : d.x;
  const R = 0.42, HW = 0.9, TOP = 2.7;
  const arch: [number, number][] = [[-HW, -0.1]], out: [number, number][] = [[-1.13, -0.1]];
  const N = 6;
  for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI / 2; arch.push([-HW + R - Math.cos(a) * R, TOP - R + Math.sin(a) * R]); out.push(i < N / 2 ? [-1.13, 2.0 + (i + 1) * 0.24] : [-1.13 + (i - N / 2) * 0.2, WALL_H]); }
  const mirror = (l: [number, number][]): [number, number][] => [...l, ...l.slice().reverse().map(([x, y]) => [-x, y] as [number, number])];
  const A = mirror(arch), Q = mirror(out), n = A.length;
  W.need(n * 4, (n - 1) * 12);
  for (const s of [-1, 1]) {
    const b = W.v, col = s < 0 ? neg : pos;
    for (let i = 0; i < n; i++) for (const [px, py] of [A[i], Q[i]]) {
      const lx = c + A[i][0], z = o + s * IN, lz = o + s * 0.05;
      if (d.axis === 'x') W.vert(c + px, py, z, lx, A[i][1], lz, 0, 0, s, col); else W.vert(z, py, c + px, lz, A[i][1], lx, s, 0, 0, col);
    }
    const flip = (d.axis === 'x') === (s > 0);
    for (let i = 0; i < n - 1; i++) { const a = b + i * 2; for (const [p, q, r] of [[a, a + 2, a + 1], [a + 1, a + 2, a + 3]]) { W.idx[W.i++] = p; W.idx[W.i++] = flip ? q : r; W.idx[W.i++] = flip ? r : q; } }
  }
}

const WHITE = P.white;
export function buildWalls(plan: Plan, look: (o: Owner) => RoomLook): THREE.BufferGeometry {
  tplWall ??= template(2); tplCap ??= template(2);
  W.reset();
  const cut = (y: number): number => (y > 1 ? y - (WALL_H - LOW_H) : y);
  const shape = (o: Owner): RoomLook => look(o);
  for (const r of plan.runs) {
    W.c = r.cls; W.delay = r.delay;
    const n = shape(r.neg), p = shape(r.pos);
    const s0 = r.from - r.extA, s1 = r.to + r.extB;
    W.paint = 1; W.rough = 0.82;
    box(tplWall, r.axis, s0, s1, r.line, THICK, -0.3, WALL_H, 0.11, linear(n.wall), linear(p.wall), cut);
    W.paint = 0; W.rough = 0.6;
    // caps meet flat where walls run on, and stick out a little at corners
    const e = (x: number): number => (x === IN ? 0.05 : x === 0.11 ? -0.048 : 0.02);
    box(tplCap, r.axis, s0 - e(r.extA), s1 + e(r.extB), r.line, THICK + 0.1, WALL_H - 0.05, WALL_H + 0.08, 0.062, linear(WHITE), linear(WHITE), cut);
    for (const side of [0, 1] as const) {
      const own = side ? r.pos : r.neg, l = side ? p : n, dir = side ? 1 : -1, face = r.line + dir * IN, a = r.strips[side * 2], b = r.strips[side * 2 + 1];
      if (own >= 0 && r.cls !== 4) {
        // at an outer corner these end flush with the wall: its neighbour there may be cut while this one stands
        const pa = Math.max(a, s0 + 0.07), pb = Math.min(b, s1 - 0.07);
        W.rough = 0.75; strip(PANEL, r.axis, pa, pb, face, dir, linear(l.wainscot), 0.1, (y) => Math.min(y, 0.74));
        W.rough = 0.6; strip(RAIL, r.axis, pa, pb, face, dir, linear(l.rail), 0.17, (y) => y - 0.32);
      }
      W.rough = 0.65; strip(SKIRT, r.axis, a, b, face, dir, linear(l.skirting), 0.035, (y) => y); // just hidden under the cap when seen from above
    }
  }
  for (const d of plan.doors) {
    if (d.cls === 4) continue;
    W.c = d.cls; W.delay = d.delay;
    W.paint = 1; W.rough = 0.82;
    lintel(d, linear(shape(d.neg).wall), linear(shape(d.pos).wall));
    W.paint = 0; W.rough = 0.6;
    const c = d.axis === 'x' ? d.x : d.z, o = d.axis === 'x' ? d.z : d.x;
    box(tplCap, d.axis, c - 1.1, c + 1.1, o, THICK + 0.1, WALL_H - 0.05, WALL_H + 0.08, 0.062, linear(WHITE), linear(WHITE), (y) => 2.7 + (y - WALL_H) * 0.4, 0.5);
  }
  return W.geometry();
}

/** Bevelled tiles: 1 x 1 in rooms, 2 x 2 in the corridor. Only the visible top, 18 triangles each. */
export function buildFloor(plan: Plan, look: (o: Owner) => RoomLook, state: GameState, rooms: readonly Room[]): THREE.BufferGeometry {
  W.reset();
  W.c = 5; W.delay = 0; W.tile = 1; W.rough = 0.5;
  const c = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 };
  // 4 x 4 vertices: outer rim (looking sideways), then the flat top; smooth shading rounds the edge
  const B0 = 0.045, S = [-1, 0, 0, 1];
  const tile = (x: number, z: number, size: number, hex: number, r: () => number): void => {
    W.need(16, 54);
    const h = (size - 0.035) / 2, y = -r() * 0.012, base = W.v;
    c.setHex(hex).getHSL(hsl); c.setHSL(hsl.h, hsl.s, hsl.l + (r() - 0.5) * 0.022);
    const col: RGB = [c.r, c.g, c.b], at = [-h, B0 - h, h - B0, h];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const rim = S[i] || S[j], n = S[i] && S[j] ? Math.SQRT1_2 : 1, X = x + at[i], Z = z + at[j], Y = rim ? y - B0 : y;
      W.vert(X, Y, Z, X, Y, Z, S[i] * n * 0.94, rim ? 0.34 : 1, S[j] * n * 0.94, col);
    }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const a = base + i * 4 + j, b = a + 4;
      W.idx[W.i++] = a; W.idx[W.i++] = a + 1; W.idx[W.i++] = b; W.idx[W.i++] = b; W.idx[W.i++] = a + 1; W.idx[W.i++] = b + 1;
    }
  };
  for (const r of rooms) {
    const l = look(r.id), rnd = rng(r.rect.x * 73 + r.rect.z * 131 + 7);
    for (let i = 0; i < r.rect.w; i++) for (let j = 0; j < r.rect.d; j++) tile(r.rect.x + i + 0.5, r.rect.z + j + 0.5, 1, l.tiles[(i + j) % 2 ? 0 : 1], rnd);
  }
  const B = state.map.building, l = look(0);
  for (let i = 0; i < B.w; i += TILE) for (let j = 0; j < B.d; j += TILE) {
    if (plan.owner(B.x + i + 1, B.z + j + 1) !== 0) continue;
    tile(B.x + i + 1, B.z + j + 1, TILE, l.tiles[((i + j) / TILE) % 2 ? 0 : 1], rng(i * 91 + j * 37 + 21));
  }
  return W.geometry();
}
export { CORRIDOR };
