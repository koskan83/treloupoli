/** Where things go: tiles of paths, which way an entrance should look, and what stands in front of what. */
import { ATTRACTIONS, SCENERY, footprint, place } from '../core/catalog';
import { TILE, type AttractionType, type ParkState, type Rect, type Rot, type SceneryType } from '../core/types';

export type What = AttractionType | SceneryType;
export const isAttraction = (w: What): w is AttractionType => w in ATTRACTIONS;
export const defOf = (w: What): { name: string; price: number; w: number; d: number } => (isAttraction(w) ? ATTRACTIONS[w] : SCENERY[w]);
/** min corner, in cells, of the tile below a point */
export const tileAt = (x: number, z: number): [number, number] => [Math.floor(x / TILE) * TILE, Math.floor(z / TILE) * TILE];
export const isPath = (s: ParkState, x: number, z: number): boolean => x >= 0 && z >= 0 && x < s.map.w && z < s.map.d && s.paths[Math.floor(z / TILE) * (s.map.w / TILE) + Math.floor(x / TILE)] === 1;
export const inRect = (r: Rect, x: number, z: number): boolean => x >= r.x && x < r.x + r.w && z >= r.z && z < r.z + r.d;

/** the tile just inside the gate */
export function gateTile(s: ParkState): [number, number] {
  const { area: a, gate: g } = s.map;
  return tileAt(g.side === 'e' ? a.x + a.w - 1 : g.side === 'w' ? a.x : g.at + 0.5, g.side === 's' ? a.z + a.d - 1 : g.side === 'n' ? a.z : g.at + 0.5);
}
/** tiles of path joined to the gate, as "x,z" */
export function joined(s: ParkState): Set<string> {
  const out = new Set<string>(), todo: [number, number][] = [];
  const add = (x: number, z: number): void => { const k = `${x},${z}`; if (!out.has(k) && isPath(s, x, z)) { out.add(k); todo.push([x, z]); } };
  const [gx, gz] = gateTile(s); add(gx, gz);
  // a gate wider than one tile: its neighbour may be the one that was paved
  if (!out.size) for (const [dx, dz] of [[TILE, 0], [-TILE, 0], [0, TILE], [0, -TILE]]) add(gx + dx, gz + dz);
  for (let p; (p = todo.pop());) for (const [dx, dz] of [[TILE, 0], [-TILE, 0], [0, TILE], [0, -TILE]]) add(p[0] + dx, p[1] + dz);
  return out;
}
/** Tile in front of the entrance (or the exit) of something standing there. */
export function doorTile(t: AttractionType, at: { x: number; z: number; rot: Rot }, which: 'entry' | 'exit' = 'entry'): [number, number] {
  const d = ATTRACTIONS[t], [x, z] = place(d, at, d[which][0], d[which][1]);
  return tileAt(x, z);
}
/** The rotation a child would choose: the entrance on a path, a bench with its back to the grass. `now` stays when it is as good. */
export function bestRot(s: ParkState, on: Set<string>, what: What, cx: number, cz: number, now: Rot): Rot {
  const d = defOf(what);
  let best = now, top = -1;
  for (const r of [now, 0, 1, 2, 3] as Rot[]) {
    const [w, dd] = footprint(d.w, d.d, r), dx = [0, 1, 0, -1][r], dz = [1, 0, -1, 0][r];
    let score = 0;
    if (isAttraction(what)) {
      const x = Math.round((cx - w / 2) / TILE) * TILE, z = Math.round((cz - dd / 2) / TILE) * TILE, [ex, ez] = doorTile(what, { x, z, rot: r }), [ox, oz] = doorTile(what, { x, z, rot: r }, 'exit');
      if (on.has(`${ex},${ez}`)) score += 4; else if (isPath(s, ex, ez)) score += 2;
      if (isPath(s, ox, oz)) score += 1;
    } else for (const far of [1.2, 2.2]) { if (isPath(s, cx + dx * far, cz + dz * far)) score += 1; if (!isPath(s, cx - dx * far, cz - dz * far)) score += 0.6; }
    if (score > top + 1e-6) { top = score; best = r; }
  }
  return best;
}
/** Tiles of a stroke with one corner: first along the longer way. */
export function stroke(a: [number, number], b: [number, number]): { tiles: [number, number][]; rects: Rect[] } {
  const tiles: [number, number][] = [], wide = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]), mid: [number, number] = wide ? [b[0], a[1]] : [a[0], b[1]];
  const run = (p: [number, number], q: [number, number], skip: boolean): void => {
    const sx = Math.sign(q[0] - p[0]) * TILE, sz = Math.sign(q[1] - p[1]) * TILE;
    let [x, z] = p; if (skip) { if (x === q[0] && z === q[1]) return; x += sx; z += sz; }
    for (;;) { tiles.push([x, z]); if (x === q[0] && z === q[1]) break; x += sx; z += sz; }
  };
  const box = (p: [number, number], q: [number, number]): Rect => ({ x: Math.min(p[0], q[0]), z: Math.min(p[1], q[1]), w: Math.abs(p[0] - q[0]) + TILE, d: Math.abs(p[1] - q[1]) + TILE });
  run(a, mid, false);
  const corner = tiles.length; run(mid, b, true);
  const rects = [box(a, mid)];
  if (tiles.length > corner) rects.push(box(tiles[corner], b));
  return { tiles, rects };
}
/** Every tile on the straight line from a to b, for a finger that moves fast. */
export function between(a: [number, number], b: [number, number]): [number, number][] {
  const n = Math.max(1, Math.abs(b[0] - a[0]) / TILE, Math.abs(b[1] - a[1]) / TILE), out: [number, number][] = [];
  for (let i = 0; i <= n; i++) out.push([a[0] + Math.round(((b[0] - a[0]) * i) / n / TILE) * TILE, a[1] + Math.round(((b[1] - a[1]) * i) / n / TILE) * TILE]);
  return out;
}
