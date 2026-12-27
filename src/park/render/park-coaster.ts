/** The rails of a coaster, made from its track string (core/coaster.ts): two rails, a coloured spine, ties, chain, posts and little lamps. Frame of the station's centre. */
import * as THREE from 'three/webgpu';
import { P, type PaletteName } from '../../palette';
import { frameAt, layoutOf, type Layout } from '../core/coaster';
import { LAWN } from './park-ground';

/** the first colour is also that of the train: same order as var_a in park-toy.ts */
export const TRACK_LOOKS: readonly [spine: PaletteName, rail: PaletteName][] = [['coral', 'cream'], ['blue', 'white'], ['yellow', 'white'], ['teal', 'cream'], ['purple', 'white'], ['orange', 'cream'], ['pink', 'white'], ['green', 'cream']];
export const lookOf = (id: number): number => id % TRACK_LOOKS.length;
export interface TrackOptions { look?: number; /** may a post stand here? (frame of the station) */ free?: (x: number, z: number) => boolean; /** only what comes after this distance, without posts */ from?: number; /** a light version for shadows and the wide view */ rough?: boolean }

const rgb = (n: PaletteName): THREE.Color => new THREE.Color(P[n]);
/** Collects triangles with the attributes of the shared toy material. */
class Mesher {
  pos: number[] = []; nor: number[] = []; col: number[] = []; fx: number[] = []; idx: number[] = [];
  private c = new THREE.Color(); private e: readonly number[] = [0, 0, 0, 0]; private r = 0.55;
  paint(c: THREE.Color, rough = 0.55, fx: readonly number[] = [0, 0, 0, 0]): void { this.c = c; this.e = fx; this.r = rough; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.col.push(this.c.r * 65535, this.c.g * 65535, this.c.b * 65535, this.r * 65535); this.fx.push(...this.e.map((k) => k * 255));
    return this.pos.length / 3 - 1;
  }
  quad(a: number, b: number, c: number, d: number): void { this.idx.push(a, b, c, a, c, d); }
  /** flat face through points in order (counter-clockwise from outside) */
  face(p: number[][]): void {
    const [a, b, c] = p, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = p.map((q) => this.v(q[0], q[1], q[2], nx, ny, nz)); for (let k = 2; k < i.length; k++) this.idx.push(i[0], i[k - 1], i[k]);
  }
  /** rod from a to b with n sides, radii ra and rb */
  rod(a: number[], b: number[], ra: number, rb: number, n: number, cap = false): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), w = d.clone().cross(u), ring: number[][] = [[], []];
    for (const [k, p, r] of [[0, a, ra], [1, b, rb]] as const) for (let i = 0; i <= n; i++) { const q = (i / n) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), x = u.x * c + w.x * s, y = u.y * c + w.y * s, z = u.z * c + w.z * s; ring[k].push(this.v(p[0] + x * r, p[1] + y * r, p[2] + z * r, x, y, z)); }
    for (let i = 0; i < n; i++) this.quad(ring[0][i], ring[0][i + 1], ring[1][i + 1], ring[1][i]);
    if (cap) this.face(Array.from({ length: n }, (_, i) => { const o = ring[1][i] * 3; return [this.pos[o], this.pos[o + 1], this.pos[o + 2]]; }));
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(this.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(this.nor), 3));
    g.setAttribute('color', new THREE.BufferAttribute(Uint16Array.from(this.col), 4, true)); g.setAttribute('fx', new THREE.BufferAttribute(Uint8Array.from(this.fx), 4, true));
    g.setIndex(new THREE.BufferAttribute(Uint32Array.from(this.idx), 1)); g.computeBoundingBox();
    return g;
  }
}

/** Where the posts stand: distance along the track, thinned out where something is below. */
function posts(l: Layout, free: (x: number, z: number) => boolean): number[] {
  const out: number[] = [], f = [0, 0, 0, 0, 0, 0, 0, 0, 0], end = l.closed ? l.length - 0.6 : l.length - 0.4;
  const ok = (s: number): boolean => {
    frameAt(l, s, f); if (f[7] < 0.55 || !free(f[0], f[2])) return false;
    for (let i = 0; i <= l.count; i += 2) { const o = i * 9; if (l.line[o + 1] < f[1] - 1.4 && Math.hypot(l.line[o] - f[0], l.line[o + 2] - f[2]) < 1.25) return false; }
    return true;
  };
  let last = 9;
  for (let s = 10.8; s < end; s += 0.4) if (s - last >= 3.4 && ok(s)) { out.push(s); last = s; }
  return out;
}

export function trackGeometry(track: string, o: TrackOptions = {}): THREE.BufferGeometry {
  const l = layoutOf(track), m = new Mesher(), [spine, rail] = TRACK_LOOKS[(o.look ?? 0) % TRACK_LOOKS.length], rough = !!o.rough, free = o.free ?? (() => true);
  const f = [0, 0, 0, 0, 0, 0, 0, 0, 0], from = o.from ?? 0, n = Math.max(2, Math.round((l.length - from) / (rough ? 0.65 : 0.45))), sides = rough ? 5 : 7;
  /** a point beside the track: `a` to the right, `b` away from the ground side, `c` ahead */
  const at = (a: number, b: number, c = 0): number[] => { const [x, y, z, tx, ty, tz, ux, uy, uz] = f; return [x + (ty * uz - tz * uy) * a + ux * b + tx * c, y + (tz * ux - tx * uz) * a + uy * b + ty * c, z + (tx * uy - ty * ux) * a + uz * b + tz * c]; };
  const tube = (a: number, b: number, r: number): void => {
    let old: number[] = [];
    for (let i = 0; i <= n; i++) {
      frameAt(l, Math.min(from + (i / n) * (l.length - from), l.length - (l.closed ? 1e-3 : 0)), f); const c = at(a, b), ring: number[] = [];
      for (let k = 0; k <= sides; k++) { const q = (k / sides) * Math.PI * 2, e = at(a + Math.cos(q) * r, b + Math.sin(q) * r); ring.push(m.v(e[0], e[1], e[2], (e[0] - c[0]) / r, (e[1] - c[1]) / r, (e[2] - c[2]) / r)); }
      if (old.length) for (let k = 0; k < sides; k++) m.quad(old[k], ring[k], ring[k + 1], old[k + 1]);
      old = ring;
    }
  };
  /** a face given clockwise in the frame of the track */
  const turned = (p: number[][]): void => m.face(p.reverse());
  m.paint(rgb(rail), 0.45); tube(-0.5, -0.07, 0.085); tube(0.5, -0.07, 0.085);
  m.paint(rgb(spine), 0.5); tube(0, -0.4, 0.17);
  for (let s = Math.max(0.5, Math.ceil(from) + 0.5), k = 0; s < l.length - 0.2; s += 1, k++) { // ties
    frameAt(l, s, f); m.paint(rgb(k % 2 ? rail : spine), 0.55);
    const t = 0.09, A = (c: number): number[] => at(-0.5, -0.1, c), B = (c: number): number[] => at(0.5, -0.1, c), C = (c: number): number[] => at(0, -0.5, c);
    turned([A(t), C(t), B(t)]); turned([A(-t), B(-t), C(-t)]); turned([A(t), B(t), B(-t), A(-t)]); turned([A(t), A(-t), C(-t), C(t)]); turned([B(t), C(t), C(-t), B(-t)]);
  }
  if (!rough && !from) {
    // the chain: dark and yellow links between the rails
    l.chain.forEach((c, i) => {
      if (!c) return;
      for (let s = l.starts[i + 1], k = 0; s < l.starts[i + 2]; s += 0.32, k++) {
        frameAt(l, s, f); m.paint(rgb(k % 2 ? 'yellow' : 'greyDark'), 0.5);
        const w = k % 2 ? 0.09 : 0.06, t = 0.13, y = -0.02; turned([at(-w, y, t), at(w, y, t), at(w, y, -t), at(-w, y, -t)]);
        turned([at(-w, y, t), at(-w, y, -t), at(-w, y - 0.1, -t), at(-w, y - 0.1, t)]); turned([at(w, y, -t), at(w, y, t), at(w, y - 0.1, t), at(w, y - 0.1, -t)]);
      }
    });
  }
  if (!from) {
    // lamps that glow in the evening
    m.paint(rgb('yellow'), 0.4, [1, 0, 1, 0]);
    for (let s = 11.5, k = 0; s < l.length - 1; s += 2.6, k++) { frameAt(l, s, f); const c = at(k % 2 ? 0.68 : -0.68, -0.07), r = rough ? 0.17 : 0.12, u = (x: number, y: number, z: number): number => m.v(c[0] + x * r, c[1] + y * r, c[2] + z * r, x, y, z), q = [u(1, 0, 0), u(0, 0, 1), u(-1, 0, 0), u(0, 0, -1)], top = u(0, 1, 0), low = u(0, -1, 0); for (let i = 0; i < 4; i++) m.idx.push(top, q[(i + 1) % 4], q[i], low, q[i], q[(i + 1) % 4]); }
  }
  if (from) return m.build();
  // posts: one while it is low, two that lean together when it is high
  const g = LAWN - 0.02;
  for (const s of posts(l, free)) {
    frameAt(l, s, f); const top = at(0, -0.45), h = top[1] - g, hyp = Math.hypot(f[3], f[5]) || 1, rx = -f[5] / hyp, rz = f[3] / hyp;
    if (h < 0.2) continue;
    m.paint(rgb('white'), 0.55);
    const two = h > 4.2, wide = two ? 0.62 : 0, feet = two ? [-1, 1] : [0];
    for (const k of feet) {
      const x = top[0] + rx * wide * k, z = top[2] + rz * wide * k;
      m.paint(rgb('white'), 0.55); m.rod([x, g, z], [top[0] + rx * 0.08 * k, top[1] + 0.05, top[2] + rz * 0.08 * k], two ? 0.13 : 0.15, 0.1, rough ? 4 : 8);
      if (!rough) { m.paint(rgb(spine), 0.55); m.rod([x, g, z], [x, g + 0.24, z], 0.32, 0.25, 10, true); }
    }
    if (two && !rough) for (let y = h * 0.3; y < h - 1; y += 2.6) { const w = wide * (1 - y / h) + 0.06; m.paint(rgb(rail), 0.55); m.rod([top[0] - rx * w, g + y, top[2] - rz * w], [top[0] + rx * w, g + y, top[2] + rz * w], 0.07, 0.07, 6); }
  }
  return m.build();
}
