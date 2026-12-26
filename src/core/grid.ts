import type { Door, GameMap, Item, Rect, Room } from './types.ts';
import { ITEMS, footprint } from './catalog.ts';

/** Half size of the square a walking person keeps clear of walls and solid items. Walls are 0.3 thick, so this is about 0.2 of air. */
export const BODY = 0.35;

// Direction bits/indices: E, S, W, N, then diagonals SE, SW, NW, NE.
export const DX = [1, 0, -1, 0, 1, -1, -1, 1];
export const DZ = [0, 1, 0, -1, 1, 1, -1, -1];
const COST = [10, 10, 10, 10, 14, 14, 14, 14];
const FAR = 0xffff;
/** Scratch space for Grid.field; empty between calls. */
const BUCKETS: number[][] = Array.from({ length: 64 }, () => []);

export const inRect = (r: Rect, x: number, z: number) => x >= r.x && z >= r.z && x < r.x + r.w && z < r.z + r.d;
export const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d;
export const itemRect = (i: { type: Item['type']; x: number; z: number; rot: number }): Rect => {
  const [w, d] = footprint(i.type, i.rot);
  return { x: i.x, z: i.z, w, d };
};
/** The two cells just inside the door and the two just outside it. */
export function doorCells(r: Rect, door: Door): { inside: [number, number][]; outside: [number, number][] } {
  const inside: [number, number][] = [], outside: [number, number][] = [];
  for (let k = 0; k < 2; k++) {
    const a = door.at + k;
    if (door.side === 'n') { inside.push([a, r.z]); outside.push([a, r.z - 1]); }
    else if (door.side === 's') { inside.push([a, r.z + r.d - 1]); outside.push([a, r.z + r.d]); }
    else if (door.side === 'w') { inside.push([r.x, a]); outside.push([r.x - 1, a]); }
    else { inside.push([r.x + r.w - 1, a]); outside.push([r.x + r.w, a]); }
  }
  return { inside, outside };
}

/** Walkability of one layout. Immutable once built; caches one distance field per destination cell. */
export class Grid {
  readonly w: number; readonly d: number;
  readonly solid: Uint8Array;
  /** room id per cell, 0 = none */
  readonly room: Int32Array;
  /** wall on the north / west edge of cell; arrays are (w+1)*(d+1) */
  readonly wallN: Uint8Array; readonly wallW: Uint8Array;
  /** extra walking cost, e.g. where people queue */
  readonly cost: Uint8Array;
  /** bit per direction, set = passable */
  readonly pass: Uint8Array;
  private s: number;
  private fields = new Map<number, Uint16Array>();

  constructor(map: GameMap, rooms: Room[], items: Item[]) {
    const w = this.w = map.w, d = this.d = map.d, s = this.s = w + 1;
    this.solid = new Uint8Array(w * d); this.room = new Int32Array(w * d); this.cost = new Uint8Array(w * d); this.pass = new Uint8Array(w * d);
    this.wallN = new Uint8Array(s * (d + 1)); this.wallW = new Uint8Array(s * (d + 1));
    this.wallRect(map.building, map.entrance);
    for (const r of rooms) {
      this.wallRect(r.rect, r.door);
      for (let z = r.rect.z; z < r.rect.z + r.rect.d; z++) for (let x = r.rect.x; x < r.rect.x + r.rect.w; x++) if (this.has(x, z)) this.room[z * w + x] = r.id;
    }
    for (const i of items) if (ITEMS[i.type].solid) {
      const q = itemRect(i);
      for (let z = q.z; z < q.z + q.d; z++) for (let x = q.x; x < q.x + q.w; x++) if (this.has(x, z)) this.solid[z * w + x] = 1;
    }
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
      const c = z * w + x;
      if (this.solid[c]) continue;
      let m = 0;
      for (let k = 0; k < 4; k++) if (this.step(x, z, k)) m |= 1 << k;
      for (let k = 4; k < 8; k++) {
        const kx = DX[k] > 0 ? 0 : 2, kz = DZ[k] > 0 ? 1 : 3;
        if ((m >> kx & 1) && (m >> kz & 1) && this.step(x + DX[k], z, kz) && this.step(x, z + DZ[k], kx)) m |= 1 << k;
      }
      this.pass[c] = m;
    }
  }
  has(x: number, z: number) { return x >= 0 && z >= 0 && x < this.w && z < this.d; }
  private wallRect(r: Rect, door: Door) {
    const s = this.s, at = (k: number) => k === door.at || k === door.at + 1;
    for (let x = r.x; x < r.x + r.w; x++) {
      // A shared wall keeps every wall: a door only leaves its own wall open.
      if (!(door.side === 'n' && at(x))) this.wallN[r.z * s + x] = 1;
      if (!(door.side === 's' && at(x))) this.wallN[(r.z + r.d) * s + x] = 1;
    }
    for (let z = r.z; z < r.z + r.d; z++) {
      if (!(door.side === 'w' && at(z))) this.wallW[z * s + r.x] = 1;
      if (!(door.side === 'e' && at(z))) this.wallW[z * s + r.x + r.w] = 1;
    }
  }
  /** Is there a wall between a cell and its neighbour in straight direction k? */
  walled(x: number, z: number, k: number): boolean {
    const s = this.s;
    return !!(k === 0 ? this.wallW[z * s + x + 1] : k === 1 ? this.wallN[(z + 1) * s + x] : k === 2 ? this.wallW[z * s + x] : this.wallN[z * s + x]);
  }
  private step(x: number, z: number, k: number): boolean {
    const nx = x + DX[k], nz = z + DZ[k];
    return this.has(x, z) && this.has(nx, nz) && !this.solid[z * this.w + x] && !this.solid[nz * this.w + nx] && !this.walled(x, z, k);
  }
  cell(x: number, z: number): number {
    const cx = Math.min(this.w - 1, Math.max(0, Math.floor(x))), cz = Math.min(this.d - 1, Math.max(0, Math.floor(z)));
    return cz * this.w + cx;
  }

  /** Does a body centred here fit, touching no wall and (unless ignored) no solid cell? */
  clear(x: number, z: number, r = BODY, ignoreSolid = false): boolean {
    if (r < 0.5 && this.pass[Math.floor(z) * this.w + Math.floor(x)] === 255) return true;
    const x0 = Math.floor(x - r), x1 = Math.floor(x + r), z0 = Math.floor(z - r), z1 = Math.floor(z + r), s = this.s;
    if (x0 < 0 || z0 < 0 || x1 >= this.w || z1 >= this.d) return false;
    if (!ignoreSolid) for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) if (this.solid[cz * this.w + cx]) return false;
    for (let cx = x0 + 1; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) if (this.wallW[cz * s + cx]) return false;
    for (let cz = z0 + 1; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) if (this.wallN[cz * s + cx]) return false;
    return true;
  }
  /** Can a body slide straight from a to b? */
  los(ax: number, az: number, bx: number, bz: number, r = BODY + 0.03, ignoreSolid = false, avoidCost = false): boolean {
    const dx = bx - ax, dz = bz - az, n = Math.ceil(Math.hypot(dx, dz) / Math.min(0.15, r * 1.5));
    for (let i = 1; i < n; i++) {
      const x = ax + dx * i / n, z = az + dz * i / n;
      const c = Math.floor(z) * this.w + Math.floor(x);
      // all eight neighbours open: a body fits anywhere in this cell
      if (this.pass[c] !== 255 && !this.clear(x, z, r, ignoreSolid)) return false;
      if (avoidCost && this.cost[c]) return false;
    }
    return true;
  }

  /** Cells reachable on foot from a cell. */
  reach(from: number): Uint8Array {
    const seen = new Uint8Array(this.w * this.d), stack = [from];
    if (this.solid[from]) return seen;
    seen[from] = 1;
    while (stack.length) {
      const c = stack.pop()!, m = this.pass[c];
      for (let k = 0; k < 4; k++) if (m >> k & 1) { const n = c + DX[k] + DZ[k] * this.w; if (!seen[n]) { seen[n] = 1; stack.push(n); } }
    }
    return seen;
  }

  /** Walking distance (10 per cell) from every cell to `dest`. */
  field(dest: number): Uint16Array {
    let f = this.fields.get(dest);
    if (f) return f;
    if (this.fields.size > 600) this.fields.clear();
    f = new Uint16Array(this.w * this.d).fill(FAR);
    const B = BUCKETS.length, buckets = BUCKETS;
    f[dest] = 0; buckets[0].push(dest);
    let left = 1;
    for (let dist = 0; left > 0; dist++) {
      const b = buckets[dist % B];
      for (let i = 0; i < b.length; i++) {
        const c = b[i]; left--;
        if (f[c] !== dist) continue;
        const m = this.pass[c], extra = this.cost[c];
        for (let k = 0; k < 8; k++) if (m >> k & 1) {
          const n = c + DX[k] + DZ[k] * this.w, nd = dist + COST[k] + extra;
          if (nd < f[n]) { f[n] = nd; buckets[nd % B].push(n); left++; }
        }
      }
      b.length = 0;
    }
    this.fields.set(dest, f);
    return f;
  }
  distance(x: number, z: number, tx: number, tz: number): number {
    const v = this.field(this.cell(tx, tz))[this.cell(x, z)];
    return v === FAR ? Infinity : v / 10;
  }

  /** Smoothed way points [x, z, x, z, ...] ending at the target, or null if there is no way. */
  path(x: number, z: number, tx: number, tz: number): number[] | null {
    const near = Math.abs(tx - x) + Math.abs(tz - z) < 4;
    if (near && this.los(x, z, tx, tz)) return [tx, tz];
    const dest = this.cell(tx, tz), f = this.field(dest);
    let c = this.cell(x, z);
    if (f[c] === FAR) return null;
    const chain: number[] = [c];
    while (c !== dest) {
      const m = this.pass[c];
      let best = -1, bd = FAR;
      for (let k = 0; k < 8; k++) if (m >> k & 1) {
        const n = c + DX[k] + DZ[k] * this.w;
        if (f[n] === FAR) continue;
        const v = f[n] + COST[k] + this.cost[n];
        if (v < bd) { bd = v; best = n; }
      }
      if (best < 0 || chain.length > 4000) return null;
      chain.push(c = best);
    }
    const out: number[] = [];
    let ax = x, az = z, i = 0;
    const px = (j: number) => j === chain.length ? tx : chain[j] % this.w + 0.5;
    const pz = (j: number) => j === chain.length ? tz : Math.floor(chain[j] / this.w) + 0.5;
    while (i <= chain.length) {
      let j = i; // chain[i] is always reachable in a straight line from the anchor
      while (j < chain.length && this.los(ax, az, px(j + 1), pz(j + 1), BODY + 0.03, false, true)) j++;
      ax = px(j); az = pz(j); out.push(ax, az);
      i = j + 1;
    }
    return out;
  }
}
