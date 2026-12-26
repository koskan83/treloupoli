import type { Check, Door, GameMap, GrowSide, Item, ItemType, NewItem, Problem, Rect, Room, RoomType, Rot } from './types.ts';
import { TILE } from './types.ts';
import { GROW, ITEMS, ROOMS, footprint } from './catalog.ts';
import { BODY, Grid, doorCells, inRect, itemRect, overlap } from './grid.ts';

export type AnyItem = { type: ItemType; x: number; z: number; rot: Rot };
export const OK: Check = { ok: true };
export function fail(problem: Problem, cells?: [number, number][], item?: ItemType): Check {
  const c: Check = { ok: false, problem };
  if (cells) c.cells = cells;
  if (item) c.item = item;
  return c;
}
const int = Number.isInteger;
const isRot = (r: unknown): r is Rot => r === 0 || r === 1 || r === 2 || r === 3;
export function cellsOf(r: Rect, keep: (x: number, z: number) => boolean = () => true): [number, number][] {
  const out: [number, number][] = [];
  for (let z = r.z; z < r.z + r.d; z++) for (let x = r.x; x < r.x + r.w; x++) if (keep(x, z)) out.push([x, z]);
  return out;
}

/** A spot of a placed item, in world space. */
export interface WorldSpot { who: 'patient' | 'staff'; x: number; y: number; z: number; yaw: number; clip: import('./types.ts').Clip; /** point of the item itself nearest to the spot */ hold: [number, number]; /** where to stand just before using it, best first */ from: [number, number][] }
const SIN = [0, 1, 0, -1], COS = [1, 0, -1, 0];
export function worldSpots(i: AnyItem): WorldSpot[] {
  const def = ITEMS[i.type];
  if (!def.spots.length) return [];
  const q = itemRect(i), cx = q.x + q.w / 2, cz = q.z + q.d / 2, s = SIN[i.rot], c = COS[i.rot];
  const at = (x: number, z: number): [number, number] => [cx + x * c + z * s, cz - x * s + z * c];
  const hw = def.w / 2, hd = def.d / 2;
  return def.spots.map((p) => {
    const [x, z] = at(p.x, p.z);
    let from: [number, number][];
    if (!def.solid) from = [[x, z]];
    else if (p.front || p.z > hd) from = [at(p.x, hd + 0.5)];
    // inside a solid footprint (behind the desk): come in from the sides, along the back row to a chair or straight to a standing place, else from behind
    else from = [at(hw + 0.5, p.y ? -hd + 0.5 : p.z), at(-hw - 0.5, p.y ? -hd + 0.5 : p.z), at(0.5 * (def.w % 2 ? 0 : 1), -hd - 0.5)];
    return { who: p.who, x, y: p.y, z, yaw: ((i.rot + p.rot) % 4) * Math.PI / 2, clip: p.clip, hold: at(Math.min(hw - 0.3, Math.max(0.3 - hw, p.x)), Math.min(hd - 0.3, Math.max(0.3 - hd, p.z))), from };
  });
}
/** First free way in to a spot, or null. */
export function approach(g: Grid, reach: Uint8Array | null, s: WorldSpot): [number, number] | null {
  for (const [x, z] of s.from) if (g.clear(x, z) && (!reach || reach[g.cell(x, z)]) && g.los(x, z, s.x, s.z, 0.05, true) && g.los(x, z, s.hold[0], s.hold[1], 0.05, true)) return [x, z];
  return null;
}
const spotCells = (s: WorldSpot): [number, number][] => {
  const [x, z] = s.from[0], out: [number, number][] = [];
  for (let cz = Math.floor(z - BODY); cz <= Math.floor(z + BODY); cz++) for (let cx = Math.floor(x - BODY); cx <= Math.floor(x + BODY); cx++) out.push([cx, cz]);
  return out;
};

/** Rugs lie under furniture; everything else, pads included, needs its own floor. */
function clash(a: AnyItem, b: AnyItem): boolean {
  const A = ITEMS[a.type], B = ITEMS[b.type];
  const rugA = !A.solid && !A.spots.length, rugB = !B.solid && !B.spots.length;
  if (rugA !== rugB) return false;
  return overlap(itemRect(a), itemRect(b));
}
function clashCells(i: AnyItem, others: readonly AnyItem[]): [number, number][] {
  const hit = others.filter((o) => clash(i, o)).map(itemRect);
  return hit.length ? cellsOf(itemRect(i), (x, z) => hit.some((h) => inRect(h, x, z))) : [];
}
/** Spots of two items so close that their users would stand inside each other. */
function crowded(i: AnyItem, others: readonly AnyItem[]): boolean {
  const mine = worldSpots(i);
  return mine.length > 0 && others.some((o) => worldSpots(o).some((b) => mine.some((a) => Math.hypot(a.x - b.x, a.z - b.z) < 0.75 || Math.hypot(a.from[0][0] - b.from[0][0], a.from[0][1] - b.from[0][1]) < 0.75)));
}

export function checkDoor(rect: Rect, door: Door): Check {
  if (!door || !int(door.at) || door.at % TILE !== 0 || !['n', 'e', 's', 'w'].includes(door.side)) return fail('doorInvalid');
  const [a, len] = door.side === 'n' || door.side === 's' ? [rect.x, rect.w] : [rect.z, rect.d];
  return door.at >= a && door.at + 2 <= a + len ? OK : fail('doorInvalid');
}
export const validItem = (i: AnyItem): boolean => !!i && Object.hasOwn(ITEMS, i.type) && int(i.x) && int(i.z) && isRot(i.rot);

/** Everything about one item in a room that can be known without the rest of the hospital. */
function itemInRoom(room: RoomType, rect: Rect, door: Door, placed: readonly AnyItem[], i: AnyItem): Check {
  if (!validItem(i)) return fail('wrongPlace');
  const def = ROOMS[room];
  if (ITEMS[i.type].where === 'corridor' || !(def.required.includes(i.type) || def.optional.includes(i.type))) return fail('wrongPlace', cellsOf(itemRect(i)), i.type);
  const out = cellsOf(itemRect(i), (x, z) => !inRect(rect, x, z));
  if (out.length) return fail('outside', out, i.type);
  const hit = clashCells(i, placed);
  if (hit.length) return fail('overlapsItem', hit, i.type);
  if (ITEMS[i.type].solid) {
    const q = itemRect(i), blocked = doorCells(rect, door).inside.filter(([x, z]) => inRect(q, x, z));
    if (blocked.length) return fail('doorBlocked', blocked, i.type);
  }
  if (crowded(i, placed)) return fail('accessBlocked', worldSpots(i).flatMap(spotCells), i.type);
  return OK;
}
/** Can every item with a spot be reached from the door? */
function roomAccess(rect: Rect, door: Door, items: readonly AnyItem[]): Check {
  // A tiny private map holding only this room, one cell of floor around it.
  const ox = rect.x - 1, oz = rect.z - 1;
  const r: Rect = { x: 1, z: 1, w: rect.w, d: rect.d };
  const dr: Door = { side: door.side, at: door.at - (door.side === 'n' || door.side === 's' ? ox : oz) };
  const local = items.map((i, id) => ({ id, type: i.type, x: i.x - ox, z: i.z - oz, rot: i.rot, roomId: 1 }));
  const g = new Grid({ w: rect.w + 2, d: rect.d + 2, building: r, entrance: dr }, [], local);
  const seen = g.reach(g.cell(...doorCells(r, dr).inside[0]));
  for (const i of local) for (const s of worldSpots(i)) if (!approach(g, seen, s)) return fail('accessBlocked', spotCells(s).map(([x, z]) => [x + ox, z + oz]), i.type);
  return OK;
}
export function checkPlanItem(room: RoomType, rect: Rect, door: Door, placed: readonly AnyItem[], i: AnyItem): Check {
  if (!Object.hasOwn(ROOMS, room)) return fail('wrongPlace');
  const d = checkDoor(rect, door);
  if (!d.ok) return d;
  const c = itemInRoom(room, rect, door, placed, i);
  return c.ok ? roomAccess(rect, door, [...placed, i]) : c;
}
function checkRoomItems(room: RoomType, rect: Rect, door: Door, items: readonly AnyItem[]): Check {
  for (let k = 0; k < items.length; k++) {
    const c = itemInRoom(room, rect, door, items.slice(0, k), items[k]);
    if (!c.ok) return c;
  }
  for (const t of ROOMS[room].required) if (!items.some((i) => i.type === t)) return fail('missingItem', undefined, t);
  return roomAccess(rect, door, items);
}

/** Everything about a rectangle that can be known before its door exists. */
export function checkRect(map: GameMap, rooms: readonly Room[], items: readonly Item[], room: RoomType, rect: Rect): Check {
  if (!Object.hasOwn(ROOMS, room)) return fail('wrongPlace');
  if (!rect || ![rect.x, rect.z, rect.w, rect.d].every((v) => int(v) && v % TILE === 0)) return fail('outside');
  const [a, b] = ROOMS[room].min;
  if (rect.w <= 0 || rect.d <= 0 || rect.w > map.w || rect.d > map.d) return fail(rect.w <= 0 || rect.d <= 0 ? 'tooSmall' : 'outside');
  const out = cellsOf(rect, (x, z) => !inRect(map.building, x, z));
  if (out.length) return fail('outside', out);
  if (!((rect.w >= a && rect.d >= b) || (rect.w >= b && rect.d >= a))) return fail('tooSmall', cellsOf(rect));
  const over = rooms.filter((r) => overlap(r.rect, rect));
  if (over.length) return fail('overlapsRoom', cellsOf(rect, (x, z) => over.some((r) => inRect(r.rect, x, z))));
  const doors = [...doorCells(map.building, map.entrance).inside, ...rooms.flatMap((r) => doorCells(r.rect, r.door).outside)].filter(([x, z]) => inRect(rect, x, z));
  if (doors.length) return fail('doorBlocked', doors);
  const hit = items.filter((i) => i.roomId === null && overlap(itemRect(i), rect)).map(itemRect);
  if (hit.length) return fail('overlapsItem', cellsOf(rect, (x, z) => hit.some((h) => inRect(h, x, z))));
  return OK;
}
export function checkNewRoom(map: GameMap, rooms: readonly Room[], items: readonly Item[], room: RoomType, rect: Rect, door: Door, furniture: readonly AnyItem[]): Check {
  const r = checkRect(map, rooms, items, room, rect);
  if (!r.ok) return r;
  const d = checkDoor(rect, door);
  if (!d.ok) return d;
  const outside = doorCells(rect, door).outside;
  if (outside.some(([x, z]) => !inRect(map.building, x, z))) return fail('doorInvalid', outside);
  const blocked = outside.filter(([x, z]) => rooms.some((q) => inRect(q.rect, x, z)) || items.some((i) => i.roomId === null && ITEMS[i.type].solid && inRect(itemRect(i), x, z)));
  if (blocked.length) return fail('doorBlocked', blocked);
  return checkRoomItems(room, rect, door, furniture);
}
export function checkItem(map: GameMap, rooms: readonly Room[], items: readonly Item[], i: AnyItem, roomId: number | null): Check {
  if (!validItem(i)) return fail('wrongPlace');
  if (roomId !== null) {
    const r = rooms.find((q) => q.id === roomId);
    if (!r) return fail('notFound');
    return checkPlanItem(r.type, r.rect, r.door, items.filter((o) => o.roomId === roomId), i);
  }
  const q = itemRect(i);
  if (ITEMS[i.type].where === 'room') return fail('wrongPlace', cellsOf(q), i.type);
  const out = cellsOf(q, (x, z) => !inRect(map.building, x, z));
  if (out.length) return fail('outside', out, i.type);
  const over = cellsOf(q, (x, z) => rooms.some((r) => inRect(r.rect, x, z)));
  if (over.length) return fail('overlapsRoom', over, i.type);
  const others = items.filter((o) => o.roomId === null), hit = clashCells(i, others);
  if (hit.length) return fail('overlapsItem', hit, i.type);
  if (ITEMS[i.type].solid) {
    const doors = [...doorCells(map.building, map.entrance).inside, ...rooms.flatMap((r) => doorCells(r.rect, r.door).outside)].filter(([x, z]) => inRect(q, x, z));
    if (doors.length) return fail('doorBlocked', doors, i.type);
  }
  if (crowded(i, others)) return fail('accessBlocked', worldSpots(i).flatMap(spotCells), i.type);
  return OK;
}
/** A reception needs three clear steps in front of it when it is put down; what happens to the line later is up to the player. */
export function checkLine(map: GameMap, rooms: readonly Room[], items: readonly Item[], i: AnyItem): Check {
  if (i.type !== 'reception_desk') return OK;
  const q = itemRect(i), [cx, cz] = [q.x + q.w / 2, q.z + q.d / 2], cells: [number, number][] = [];
  for (let k = 0; k < 3; k++) for (const side of [-0.5, 0.5]) cells.push([Math.floor(cx + side * COS[i.rot] + (2 + k) * SIN[i.rot]), Math.floor(cz - side * SIN[i.rot] + (2 + k) * COS[i.rot])]);
  const bad = cells.filter(([x, z]) => !inRect(map.building, x, z) || rooms.some((r) => inRect(r.rect, x, z)) || items.some((o) => o.roomId === null && ITEMS[o.type].solid && inRect(itemRect(o), x, z)));
  return bad.length ? fail('accessBlocked', bad, i.type) : OK;
}
export const entranceCell = (g: Grid, map: GameMap) => g.cell(...doorCells(map.building, map.entrance).inside[0]);

/** Whole-hospital check of a finished layout: every door and every spot must be reachable from the entrance. */
export function checkFlow(map: GameMap, g: Grid, reach: Uint8Array, rooms: readonly Room[], items: readonly Item[]): Check {
  for (const r of rooms) {
    const o = doorCells(r.rect, r.door).outside, cut = o.filter(([x, z]) => !reach[g.cell(x, z)]);
    if (cut.length) return fail('blocksPath', cut);
  }
  for (const i of items) for (const s of worldSpots(i)) {
    if (approach(g, reach, s)) continue;
    // free but unreachable corridor = the way there was cut; otherwise something stands on the spot itself
    return fail(i.roomId === null && approach(g, null, s) ? 'blocksPath' : 'accessBlocked', spotCells(s), i.type);
  }
  return OK;
}
/** The map after buying one more strip, or null when the building is as large as it gets. */
export function grown(m: GameMap, side: GrowSide): GameMap | null {
  const b = m.building, e = side === 'e', n = Math.min(GROW.step, e ? GROW.maxW - b.w : GROW.maxD - b.d);
  if (n < TILE) return null;
  return { w: m.w + (e ? n : 0), d: m.d + (e ? 0 : n), building: { ...b, w: b.w + (e ? n : 0), d: b.d + (e ? 0 : n) }, entrance: { ...m.entrance } };
}
export const growPrice = (m: GameMap, to: GameMap): number => (to.building.w * to.building.d - m.building.w * m.building.d) * GROW.price;
export function checkMap(m: GameMap): string | null {
  if (!m || !int(m.w) || !int(m.d) || m.w > 256 || m.d > 256 || !m.building) return 'map size';
  const b = m.building;
  if (![b.x, b.z, b.w, b.d].every((v) => int(v) && v % TILE === 0) || b.w < 6 || b.d < 6) return 'building';
  if (b.x < 2 || b.z < 2 || b.x + b.w > m.w - 2 || b.z + b.d > m.d - 2) return 'no outdoor margin';
  return checkDoor(b, m.entrance).ok ? null : 'entrance';
}

// ---------------------------------------------------------------- furnishing

/** Quarter turn that makes an item face away from a wall. */
const AWAY = { n: 0, w: 1, s: 2, e: 3 } as const;
/** Sensible furnishing: required items first, then extras along the walls as space allows. Same input, same answer. */
export function autoFurnish(room: RoomType, rect: Rect, door: Door): NewItem[] | null {
  if (!Object.hasOwn(ROOMS, room) || !rect || ![rect.x, rect.z, rect.w, rect.d].every(int) || rect.w > 64 || rect.d > 64) return null;
  const [a, b] = ROOMS[room].min;
  if (!((rect.w >= a && rect.d >= b) || (rect.w >= b && rect.d >= a)) || !checkDoor(rect, door).ok) return null;
  const core = roomCore(room, rect, door);
  if (!core) return null;
  const area = rect.w * rect.d, placed = core, def = ROOMS[room], can = (t: ItemType) => def.required.includes(t) || def.optional.includes(t);
  // leave more than half of the floor free
  let budget = area * 0.45 - placed.reduce((n, i) => n + (ITEMS[i.type].solid ? ITEMS[i.type].w * ITEMS[i.type].d : 0), 0);
  const add = (t: ItemType) => {
    const size = ITEMS[t].w * ITEMS[t].d, spot = size > budget ? null : alongWall(room, rect, door, placed, t);
    if (spot) { placed.push(spot); budget -= size; }
    return !!spot;
  };
  // a big room has places for more people
  for (let n = Math.floor(area / (room === 'toilet' ? 12 : 50)); n > 1 && (room === 'toilet' || room === 'staffroom'); n--) if (!add(def.required[0])) break;
  for (const t of EXTRAS) if (can(t) && !def.required.includes(t)) add(t);
  if (can('rug_round')) {
    const first = placed[0], q = itemRect(first), [w, d] = footprint('rug_round', 0), rug: NewItem = { type: 'rug_round', x: Math.min(Math.max(q.x + Math.floor(q.w / 2) - w / 2 + SIN[first.rot], rect.x), rect.x + rect.w - w), z: Math.min(Math.max(q.z + Math.floor(q.d / 2) - d / 2 + COS[first.rot], rect.z), rect.z + rect.d - d), rot: 0 };
    if (checkPlanItem(room, rect, door, placed, rug).ok) placed.push(rug);
  }
  return placed;
}
const EXTRAS: ItemType[] = ['coffee_corner', 'cabinet', 'exam_bed', 'sink', 'plant_small', 'trash_bin', 'skeleton_model', 'scale_height', 'screen_fold', 'plant_big'];
/** All in-room positions of a type, wall-backed ones scored best. */
function* positions(rect: Rect, t: ItemType, rots: readonly Rot[]): Generator<NewItem> {
  for (const rot of rots) {
    const [w, d] = footprint(t, rot);
    for (let z = rect.z; z <= rect.z + rect.d - d; z++) for (let x = rect.x; x <= rect.x + rect.w - w; x++) yield { type: t, x, z, rot };
  }
}
const ROTS: readonly Rot[] = [0, 1, 2, 3];
const mid = (i: AnyItem): [number, number] => { const q = itemRect(i); return [q.x + q.w / 2, q.z + q.d / 2]; };
const doorMid = (rect: Rect, door: Door): [number, number] => { const [p, q] = doorCells(rect, door).inside; return [(p[0] + q[0] + 1) / 2, (p[1] + q[1] + 1) / 2]; };
/** Is the item's back against the wall it should lean on? */
function backed(rect: Rect, i: AnyItem): boolean {
  const q = itemRect(i);
  return i.rot === AWAY.n ? q.z === rect.z : i.rot === AWAY.w ? q.x === rect.x : i.rot === AWAY.s ? q.z + q.d === rect.z + rect.d : q.x + q.w === rect.x + rect.w;
}
/** Try desk (or machine) positions, best score first, each with its partner in front; take the first pair that passes. */
function pair(room: RoomType, rect: Rect, door: Door, first: ItemType, partner: ((f: NewItem) => NewItem[]) | null, score: (f: NewItem) => number): NewItem[] | null {
  const all = [...positions(rect, first, ROTS)].map((i, k) => ({ i, k, s: score(i) })).sort((p, q) => q.s - p.s || p.k - q.k);
  for (const { i } of all) {
    if (!itemInRoom(room, rect, door, [], i).ok) continue;
    if (!partner) { if (roomAccess(rect, door, [i]).ok) return [i]; continue; }
    for (const p of partner(i)) if (checkPlanItem(room, rect, door, [i], p).ok) return [i, p];
  }
  return null;
}
function frontScore(rect: Rect, door: Door, i: NewItem): number {
  const [x, z] = mid(i), [dx, dz] = doorMid(rect, door);
  const centre = i.rot % 2 ? Math.abs(z - rect.z - rect.d / 2) : Math.abs(x - rect.x - rect.w / 2);
  return (backed(rect, i) ? 20 : 0) + Math.min(10, Math.hypot(x - dx, z - dz)) - centre * 0.8;
}
/** Cell footprint centred `ahead` cells in front of an item, shifted sideways. */
function inFront(f: NewItem, t: ItemType, rot: Rot, gap: number, side: number): NewItem {
  const [cx, cz] = mid(f), q = ITEMS[f.type], [w, d] = footprint(t, rot), depth = f.rot % 2 === rot % 2 ? ITEMS[t].d : ITEMS[t].w;
  const fwd = q.d / 2 + gap + depth / 2, s = SIN[f.rot], c = COS[f.rot];
  return { type: t, x: Math.floor(cx + side * c + fwd * s - w / 2 + 1e-6), z: Math.floor(cz - side * s + fwd * c - d / 2 + 1e-6), rot };
}
/** The required things, the biggest against a wall and the others in front of it. */
function roomCore(room: RoomType, rect: Rect, door: Door): NewItem[] | null {
  const score = (f: NewItem) => frontScore(rect, door, f);
  if (room === 'gp') return pair(room, rect, door, 'desk_set', (f) => [0, 1, -1].map((s) => inFront(f, 'chair_patient', ((f.rot + 2) % 4) as Rot, 1, s)), score);
  if (room === 'deflation') return pair(room, rect, door, 'deflator', (f) => [1, 0, 2].flatMap((gap) => [0, -1, 1].map((s) => inFront(f, 'deflator_pad', f.rot, gap, s))), score);
  if (room !== 'training') return pair(room, rect, door, ROOMS[room].required[0], null, score);
  // pupils face the board, in rows of two or more
  const side = ITEMS.school_desk.w / 2 + 0.5, turned = (f: NewItem) => ((f.rot + 6 - (ITEMS.school_desk.spots[0]?.rot ?? 2)) % 4) as Rot;
  const seats = (f: NewItem) => [1, 0, 2, 3, 4, 5, 6, 7].flatMap((gap) => [-side, side, 0, -3 * side, 3 * side].map((s) => inFront(f, 'school_desk', turned(f), gap, s)));
  const core = pair(room, rect, door, 'blackboard', seats, score);
  for (const i of core ? seats(core[0]) : []) if (core!.length <= Math.min(6, Math.floor(rect.w * rect.d / 24)) && checkPlanItem(room, rect, door, core!, i).ok) core!.push(i);
  return core;
}
function alongWall(room: RoomType, rect: Rect, door: Door, placed: NewItem[], t: ItemType): NewItem | null {
  const [dx, dz] = doorMid(rect, door), small = ITEMS[t].w === 1 && ITEMS[t].d === 1;
  const cand: { i: NewItem; k: number; s: number }[] = [];
  let k = 0;
  for (const i of positions(rect, t, ROTS)) {
    if (!backed(rect, i)) continue;
    const q = itemRect(i), [x, z] = mid(i);
    const sides = +(q.x === rect.x) + +(q.z === rect.z) + +(q.x + q.w === rect.x + rect.w) + +(q.z + q.d === rect.z + rect.d);
    // keep clear of the door, fill corners first with small things, spread the rest out
    let near = 9;
    for (const o of placed) { const [ox, oz] = mid(o); near = Math.min(near, Math.hypot(x - ox, z - oz)); }
    const toDoor = Math.hypot(x - dx, z - dz);
    cand.push({ i, k: k++, s: (sides > 1 ? (small ? 6 : 3) : 0) + Math.min(4, near) * 0.7 + Math.min(5, toDoor) + (toDoor < 3 ? -8 : 0) });
  }
  cand.sort((p, q) => q.s - p.s || p.k - q.k);
  for (const { i } of cand) if (itemInRoom(room, rect, door, placed, i).ok && roomAccess(rect, door, [...placed, i]).ok) return i;
  return null;
}
