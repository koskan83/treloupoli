import type { Attraction, GrowSide, ParkMap, Rect, Rot, Scenery } from './types.ts';
import { TILE } from './types.ts';
import { ATTRACTIONS, GROW, SCENERY, footprint, isRide, place } from './catalog.ts';
import { isLoop, newPose, seatPose } from './motion.ts';
import { BODY, DX, DZ, Grid, overlap } from '../../core/grid.ts';
import { PLATFORM, courseOf, type Under } from './coaster.ts';
import type { RideType } from './types.ts';

/** Walkability of the park: the cells of path tiles without the things that stand on them. */
export class PathGrid extends Grid {
  constructor(map: ParkMap, paths: readonly number[], scenery: readonly Pick<Scenery, 'type' | 'x' | 'z' | 'rot'>[]) {
    super({ w: map.w, d: map.d, building: { x: 0, z: 0, w: 0, d: 0 }, entrance: { side: 's', at: 0 } }, [], []);
    const { w, d, solid, pass } = this, n = w / TILE;
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) solid[z * w + x] = paths[(z >> 1) * n + (x >> 1)] ? 0 : 1;
    for (const s of scenery) { const q = sceneryRect(s); for (let z = q.z; z < q.z + q.d; z++) for (let x = q.x; x < q.x + q.w; x++) solid[z * w + x] = 1; }
    const open = (x: number, z: number) => this.has(x, z) && !solid[z * w + x];
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
      let m = 0;
      if (open(x, z)) for (let k = 0; k < 8; k++) if (open(x + DX[k], z + DZ[k]) && (k < 4 || (open(x + DX[k], z) && open(x, z + DZ[k])))) m |= 1 << k;
      pass[z * w + x] = m;
    }
  }
  // the same answers as in the hospital, only quicker: a park has no walls, and a body never covers more than four cells
  override clear(x: number, z: number, r = BODY, ignoreSolid = false): boolean {
    if (r >= 0.5) return super.clear(x, z, r, ignoreSolid);
    const { w, solid } = this; if (this.pass[Math.floor(z) * w + Math.floor(x)] === 255) return true;
    const x0 = Math.floor(x - r), x1 = Math.floor(x + r), a = Math.floor(z - r) * w, b = Math.floor(z + r) * w;
    if (x0 < 0 || a < 0 || x1 >= w || b >= solid.length) return false;
    return ignoreSolid || !(solid[a + x0] || solid[a + x1] || solid[b + x0] || solid[b + x1]);
  }
  override los(ax: number, az: number, bx: number, bz: number, r = BODY + 0.03, ignoreSolid = false, avoidCost = false): boolean {
    if (r >= 0.5 || ignoreSolid) return super.los(ax, az, bx, bz, r, ignoreSolid, avoidCost);
    const { w, solid, pass, cost } = this, dx = bx - ax, dz = bz - az, n = Math.ceil(Math.sqrt(dx * dx + dz * dz) / Math.min(0.15, r * 1.5));
    for (let i = 1; i < n; i++) {
      const x = ax + dx * i / n, z = az + dz * i / n, c = Math.floor(z) * w + Math.floor(x);
      if (pass[c] !== 255) {
        const x0 = Math.floor(x - r), x1 = Math.floor(x + r), a = Math.floor(z - r) * w, b = Math.floor(z + r) * w;
        if (x0 < 0 || a < 0 || x1 >= w || b >= solid.length || solid[a + x0] || solid[a + x1] || solid[b + x0] || solid[b + x1]) return false;
      }
      if (avoidCost && cost[c]) return false;
    }
    return true;
  }
}
export const attractionRect = (a: { type: Attraction['type']; x: number; z: number; rot: Rot }): Rect => { const q = ATTRACTIONS[a.type], [w, d] = footprint(q.w, q.d, a.rot); return { x: a.x, z: a.z, w, d }; };
export const sceneryRect = (s: { type: Scenery['type']; x: number; z: number; rot: Rot }): Rect => { const q = SCENERY[s.type], [w, d] = footprint(q.w, q.d, s.rot); return { x: s.x, z: s.z, w, d }; };
/** Tiles (min cells) under the track of a coaster, with the heights of the rails over them. */
export function trackTiles(a: Pick<Attraction, 'type' | 'x' | 'z' | 'rot' | 'track'>): (Under & { x: number; z: number })[] {
  return a.track ? courseOf(a.track).tiles.flat().map((u) => tileUnder(a, u)) : [];
}
export function tileUnder(a: Pick<Attraction, 'x' | 'z' | 'rot'>, u: Under): Under & { x: number; z: number } {
  const def = ATTRACTIONS.coaster, [x, z] = place(def, a, 2 * u.i + 1 - def.w / 2, 2 * u.j + 1 - def.d / 2);
  return { ...u, x: Math.floor(x / TILE) * TILE, z: Math.floor(z / TILE) * TILE };
}
/** Tiles that are always path: the square outside the gate, the gate and the first steps inside. The gate is in the south fence. */
export function fixedTiles(map: ParkMap): [number, number][] {
  const g = map.gate.at, z = map.area.z + map.area.d, out: [number, number][] = [[g, z - 4], [g, z - 2], [g, z]];
  for (let q = z + 2; q < map.d; q += TILE) for (const o of [-2, 0, 2]) out.push([g + o, q]);
  return out;
}
export const tileIndex = (map: ParkMap, x: number, z: number): number => (z >> 1) * (map.w / TILE) + (x >> 1);
/** The map after buying one more strip, or null when the park is as large as it gets. Away from the origin only, so nothing that stands already has to move. */
export function grown(m: ParkMap, side: GrowSide): ParkMap | null {
  const A = m.area, e = side === 'e', n = Math.min(GROW.step, e ? GROW.maxW - A.w : GROW.maxD - A.d);
  return n < TILE ? null : { ...m, w: m.w + (e ? n : 0), d: m.d + (e ? 0 : n), area: { ...A, w: A.w + (e ? n : 0), d: A.d + (e ? 0 : n) }, gate: { ...m.gate } };
}
export const growPrice = (m: ParkMap, to: ParkMap): number => (to.area.w * to.area.d - m.area.w * m.area.d) * GROW.price;
/** Could `m` have been bought strip by strip from `base`? */
export function grownFrom(base: ParkMap, m: ParkMap): boolean {
  let q: ParkMap | null = base;
  while (q && q.area.w < m.area.w) q = grown(q, 'e');
  while (q && q.area.d < m.area.d) q = grown(q, 's');
  return JSON.stringify(q) === JSON.stringify(m);
}
/** The same paths on the larger map, with the way to the new place of the gate. */
export function pathsOn(paths: readonly number[], from: ParkMap, to: ParkMap): number[] {
  const out = new Array<number>(to.w * to.d / 4).fill(0), a = from.w / TILE, b = to.w / TILE;
  const end = (to.area.z + to.area.d) / TILE;
  // outside the fence only what fixedTiles gives: the old square may reach a little beyond it
  paths.forEach((v, i) => { if (v && Math.floor(i / a) < end) out[Math.floor(i / a) * b + (i % a)] = 1; });
  for (const [x, z] of fixedTiles(to)) out[tileIndex(to, x, z)] = 1;
  return out;
}
export const outward = (rot: Rot): number => [1, 0, 3, 2][rot]; // direction index of the front
/** Where one stands to go in or come out: the point of the catalog, or right beside it if something is there; null = no way to the gate. */
export function frontOf(g: Grid, reach: Uint8Array, a: Pick<Attraction, 'type' | 'x' | 'z' | 'rot'>, which: 'entry' | 'exit'): [number, number] | null {
  const def = ATTRACTIONS[a.type], [lx, lz] = def[which];
  for (const o of [0, -0.5, 0.5, -1, 1]) { const [x, z] = place(def, a, lx + o, lz); if (reach[g.cell(x, z)] && g.clear(x, z)) return [x, z]; }
  return null;
}

// ---------------------------------------------------------------- queues

const RING = [0, 4, 1, 5, 2, 6, 3, 7]; // E SE S SW W NW N NE
const GAP = 0.85; // between two people in line
/**
 * Standing places for each queue. A line starts at the entrance and hugs one side of the path, away from the exit; it never takes a cell
 * that people need to get past (what is left of the path stays in one piece), and leaves a gap at crossings and other entrances.
 */
export function makeLines(g: Grid, reach: Uint8Array, list: readonly Attraction[], keep: ReadonlySet<number>): Map<number, [number, number][]> {
  const used = new Set<number>(), own = new Map<number, number[]>(), out = new Map<number, [number, number][]>(), w = g.w;
  const at = (x: number, z: number) => g.has(x, z) && !g.solid[z * w + x] && !!reach[z * w + x];
  const free = (x: number, z: number) => at(x, z) && !used.has(z * w + x);
  /** would the free cells round it still hang together without it? */
  const simple = (x: number, z: number, mine: ReadonlySet<number>) => {
    const f = RING.map((k) => free(x + DX[k], z + DZ[k]) && !mine.has((z + DZ[k]) * w + x + DX[k])), first = f.indexOf(false);
    if (first < 0) return true;
    let parts = 0, straight = false;
    for (let i = 1; i <= 8; i++) { const k = (first + i) % 8; if (f[k]) { if (k % 2 === 0) straight = true; } else { if (straight) parts++; straight = false; } }
    return parts === 1;
  };
  /** along the edge of the path, or folded back beside the row before: never across the mouth of a side street */
  const hugs = (x: number, z: number, inn: number, mine: ReadonlySet<number>) => [0, 1, 2, 3].some((k) => !at(x + DX[k], z + DZ[k])) || [1, 2].some((n) => mine.has((z + DZ[inn] * n) * w + x + DX[inn] * n));
  const snake = (fx: number, fz: number, dir: number, out: number, max: number, shop: boolean): { cells: number[]; pts: [number, number][] } => {
    let x = Math.floor(fx + DX[dir] * 0.25), z = Math.floor(fz + DZ[dir] * 0.25), along = dir, down = 0, need = shop ? GAP : 0, ax = fx, az = fz;
    const mine = new Set([z * w + x]), cells: number[] = [], pts: [number, number][] = shop ? [] : [[fx, fz]];
    if (!shop) need = GAP;
    const ok = (nx: number, nz: number, strict: boolean) => { const c = nz * w + nx; return free(nx, nz) && !mine.has(c) && !keep.has(c) && (!strict || (simple(nx, nz, mine) && hugs(nx, nz, (out + 2) % 4, mine))); };
    while (pts.length < max) {
      const back = (along + 2) % 4, inn = (out + 2) % 4, want = !down ? [along, inn, out] : down === 1 ? [out, back, along] : [back, along, out], strict = pts.length >= 4;
      let k = want.find((q) => ok(x + DX[q], z + DZ[q], true)), jump = 1;
      if (k === undefined) for (let edge = jump = 2; jump <= 6; jump++) { const px = x + DX[along] * (jump - 1), pz = z + DZ[along] * (jump - 1); if (!at(px, pz) || (hugs(px, pz, inn, mine) && --edge < 0)) break; if (ok(x + DX[along] * jump, z + DZ[along] * jump, true)) { k = along; break; } }
      if (k === undefined && !strict) { jump = 1; k = want.find((q) => ok(x + DX[q], z + DZ[q], false)); }
      if (k === undefined) break;
      x += DX[k] * jump; z += DZ[k] * jump;
      const cx = x + 0.5, cz = z + 0.5;
      mine.add(z * w + x); cells.push(z * w + x);
      if (k === out && down < 2) down++; else { if (k !== out) down = 0; along = k; }
      if (jump > 1) { pts.push([cx, cz]); need = GAP; }
      else {
        let d = Math.hypot(cx - ax, cz - az), sx = ax, sz = az;
        while (d >= need && pts.length < max) { sx += (cx - sx) * need / d; sz += (cz - sz) * need / d; d -= need; need = GAP; pts.push([sx, sz]); }
        need -= d;
      }
      ax = cx; az = cz;
    }
    return { cells, pts };
  };
  const make = (a: Attraction, max: number) => {
    const f = frontOf(g, reach, a, 'entry');
    for (const c of own.get(a.id) ?? []) used.delete(c);
    if (!f) { out.set(a.id, []); own.set(a.id, []); return; }
    const o = outward(a.rot), def = ATTRACTIONS[a.type], [ex] = def.entry, away = ex <= def.exit[0] ? (o + 1) % 4 : (o + 3) % 4, shop = !isRide(a.type) && a.type !== 'toilets';
    const p = snake(f[0], f[1], away, o, max, shop), q = snake(f[0], f[1], (away + 2) % 4, o, max, shop), best = p.pts.length + 4 >= q.pts.length ? p : q;
    if (!best.pts.length) best.pts.push([f[0] + DX[o] * 0.9, f[1] + DZ[o] * 0.9]); // squeezed in between other lines: one may still wait, or the stand would never sell anything
    for (const c of best.cells) used.add(c);
    own.set(a.id, best.cells); out.set(a.id, best.pts);
  };
  // everybody gets a short line first, so that a big ride does not take the place in front of its neighbour
  for (const max of [5, 10, 20]) for (const a of list) make(a, isRide(a.type) ? max : Math.min(max, 7));
  for (const c of used) g.cost[c] = 14;
  return out;
}

// ---------------------------------------------------------------- getting on and off

export type P3 = [number, number, number];
const pose = newPose();
/** The way from just inside the entrance (or, turned round, the exit) to a seat of a ride standing still, in the ride's own frame. */
export function wayToSeat(type: RideType, seat: number, from: number, track = ''): P3[] {
  const def = ATTRACTIONS[type], h = def.d / 2, s = seatPose(type, seat, 0, def.time, pose, track), to: P3 = [s.x, s.y, s.z], out: P3[] = [[from, 0, h - 0.6]];
  if (type === 'carousel' || type === 'teacups' || type === 'drop_tower') { // round the outside, then straight in
    const r = h - 0.45, a0 = Math.atan2(from, h - 0.6), a1 = Math.atan2(s.x, s.z); let d = a1 - a0; if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
    const n = Math.max(1, Math.ceil(Math.abs(d) / 0.4));
    for (let k = 1; k <= n; k++) { const a = a0 + d * k / n; out.push([Math.sin(a) * r, 0, Math.cos(a) * r]); }
  } else if (isLoop(type)) out.push([s.x, 0, h - 0.6]); // along the edge, then straight in
  else if (type === 'coaster') out.push([from, PLATFORM, 0.95], [s.x, PLATFORM, 0.75]); // up the steps, along the platform
  else if (type === 'bumper_cars') { const x = s.x + 1.35; out.push([x, 0, h - 0.6], [x, 0, s.z]); } // between the cars
  else { const z = Math.min(h - 0.6, 1.9); out.push([s.x, 0, z], [s.x, s.y, z]); } // up at the side
  out.push(to);
  return out;
}
export const overlaps = overlap;
