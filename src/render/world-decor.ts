import * as THREE from 'three/webgpu';
import { ITEMS } from '../core/catalog';
import type { GameState, Item, Room } from '../core/types';
import { footprint } from '../core/catalog';
import type { PropLibrary } from './world-toy';
import { THICK, type Plan } from './world-shell';

/** World matrix of each model an item is made of. */
export function itemParts(it: Pick<Item, 'type' | 'x' | 'z' | 'rot'>): { prop: string; matrix: THREE.Matrix4 }[] {
  const [w, d] = footprint(it.type, it.rot), base = new THREE.Matrix4().makeRotationY((it.rot * Math.PI) / 2).setPosition(it.x + w / 2, 0, it.z + d / 2);
  return ITEMS[it.type].parts.map((p) => {
    const s = p.scale ?? 1;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ((p.rot ?? 0) * Math.PI) / 2), new THREE.Vector3(s, s, s));
    return { prop: p.prop, matrix: base.clone().multiply(m) };
  });
}

export interface Hung { key: string; prop: string; matrix: THREE.Matrix4; cls: number; delay: number; normal: THREE.Vector3; phase: number }

const HALF: Record<string, number> = { window: 1.38, wall_lamp: 0.32, wall_poster_a: 0.7, wall_poster_b: 0.7, wall_clock: 0.58 };
const HEIGHT: Record<string, number> = { window: 1.98, wall_lamp: 2.25, wall_poster_a: 1.98, wall_poster_b: 1.95, wall_clock: 2.12 };
const SMALL = ['wall_lamp', 'wall_poster_a', 'wall_clock', 'wall_poster_b'];

/**
 * Windows, posters, clocks and lamps for every wall that is ever seen standing. Depends only on the room, its walls and what stands
 * in front of them, so the same hospital always looks the same.
 */
export function planDecor(plan: Plan, state: GameState, rooms: readonly Room[], lib: PropLibrary): Hung[] {
  const out: Hung[] = [];
  // boxes of everything tall enough to hide a picture
  const tall: { x0: number; x1: number; z0: number; z1: number }[] = [];
  const box = new THREE.Box3();
  for (const it of state.items) for (const p of itemParts(it)) {
    box.copy(lib.get(p.prop).box).applyMatrix4(p.matrix);
    if (box.max.y > 1.42) tall.push({ x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z });
  }
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const clocks = new Set<number>();
  for (const r of plan.runs) {
    if (r.cls > 3) continue;
    const neg = r.cls % 2 === 0, own = neg ? r.neg : r.pos, other = neg ? r.pos : r.neg;
    if (own < 0) continue;
    const room = byId.get(own), along = r.axis === 'x';
    if (room) {
      const s = room.door.side, mine = along ? (neg ? 's' : 'n') : neg ? 'e' : 'w';
      if (s === mine) continue; // the door has this wall to itself
    }
    const dir = neg ? -1 : 1, face = r.line + dir * (THICK / 2);
    const a = r.from + 0.3, b = r.to - 0.3, L = b - a;
    const seed = own * 7 + Math.round(r.line) * 3 + (along ? 0 : 1);
    const busy: [number, number][] = [];
    for (const t of tall) {
      const [s0, s1, o0, o1] = along ? [t.x0, t.x1, t.z0, t.z1] : [t.z0, t.z1, t.x0, t.x1];
      if (dir > 0 ? o0 < face + 0.95 && o1 > face : o1 > face - 0.95 && o0 < face) busy.push([s0, s1]);
    }
    const free = (c: number, h: number): boolean => c - h >= a && c + h <= b && !busy.some(([s0, s1]) => s1 > c - h && s0 < c + h);
    /** Hangs a model as near as possible to where it is wanted. */
    const hang = (prop: string, want: number, reach: number): boolean => {
      const h = HALF[prop];
      for (let k = 0; k * 0.2 <= reach; k++) for (const sgn of k ? [1, -1] : [1]) {
        const c = want + sgn * k * 0.2;
        if (!free(c, h)) continue;
        busy.push([c - h - 0.38, c + h + 0.38]);
        const rot = along ? (dir > 0 ? 0 : 2) : dir > 0 ? 1 : 3, y = HEIGHT[prop];
        const matrix = new THREE.Matrix4().makeRotationY((rot * Math.PI) / 2);
        if (along) matrix.setPosition(c, y, face); else matrix.setPosition(face, y, c);
        out.push({ key: `${prop}:${r.axis}${face.toFixed(2)}:${c.toFixed(2)}`, prop, matrix, cls: r.cls, delay: r.delay, normal: new THREE.Vector3(along ? 0 : dir, 0, along ? dir : 0), phase: seed });
        return true;
      }
      return false;
    };
    if (other === -1) { // windows look outside
      const n = Math.max(1, Math.round(L / 5.2));
      for (let i = 0; i < n; i++) hang('window', a + ((i + 0.5) * L) / n, L / n / 2);
    }
    const n = Math.max(1, Math.round(L / (room ? 4 : 5.2)));
    let turn = seed % 4;
    for (let i = 0; i < n; i++) {
      const want = other === -1 ? a + ((i + (i % 2 ? 1 : 0)) * L) / n : a + ((i + 0.5) * L) / n;
      for (let j = 0; j < 4; j++) {
        const prop = SMALL[(turn + j) % 4];
        if (prop === 'wall_clock' && clocks.has(own)) continue;
        if (!hang(prop, want, L / n)) continue;
        if (prop === 'wall_clock') clocks.add(own);
        turn = (turn + j + 1) % 4;
        break;
      }
    }
  }
  return out;
}
