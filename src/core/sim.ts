import type { Check, Clip, Command, Desk, Door, GameMap, GameState, HappeningKind, Illness, Item, Look, NewItem, Person, Rect, Room, RoomType, SimApi, SimEvent, StaffRole, Thought, Upset, Why } from './types.ts';
import { TICKS_PER_SECOND } from './types.ts';
import { ALL_ILLNESSES, ALL_ROOMS, HIRE, ILLNESSES, ITEMS, REGISTER_TIME, REPAIR_TIME, REPUTATION, RESEARCH_TIME, ROOMS, SKILL, START_MONEY, TIRED, WEAR, blame, helpFor, resale, resizePrice, roomPrice, wearsOut } from './catalog.ts';
import { COINS, HURRY, POWERS, goodResting, hurryLeft, restLeft } from './powers.ts';
import { ENDLESS, LEVELS, endlessRound, findLevel, goalOf, levelOf, progress, roundGift, type Level } from './levels.ts';
import { BODY, DX, DZ, Grid, doorCells, inRect, itemRect } from './grid.ts';
import * as L from './layout.ts';

const T = TICKS_PER_SECOND;
const MAX_PATIENTS = 600;
const SPEED = 1.5;            // units per second, +-10 % per person
const STAND_PATIENCE = 130;   // seconds until someone in line gives up
const SIT_PATIENCE = 200;
const LOST_PATIENCE = 60;     // nobody at the reception, or no such room at all
const CURE_PATIENCE = 150;    // diagnosed, but nowhere to be treated: the room can still be built
const SPARE = 4 * T;          // staff without work for so long help out where people wait
const BENCH_REACH = 14;       // how far from the door people sit down to wait
const LINE_MAX = 14;
const REPATHS_PER_TICK = 16;
const TIRE = 420, TIRE_IDLE = 1800; // seconds from fresh to exhausted, treating and waiting for work
const NEEDY = 0.4;             // share of the patients who need the toilet while they wait
const CALM_CROWD = 40;         // without impatience nobody leaves: no new ones above this
const OFFER_TIME = 30, VIP_ROOMS = 4;
const thoughtOf = (l: Look): Thought => (Object.hasOwn(ILLNESSES, l) ? ILLNESSES[l as Illness].thought : 'heart');

const STATES = ['enter', 'choose', 'lost', 'line', 'toSeat', 'seat', 'toSpot', 'onSpot', 'cheer', 'sulk', 'out', 'idle', 'toPost', 'post',
  'toLoo', 'loo', 'sooty', 'toRest', 'rest', 'toLearn', 'learn', 'toJob', 'toFix', 'fix', 'tour', 'toLook', 'look'] as const;
type St = (typeof STATES)[number];
const WHYS: readonly Why[] = ['noDesk', 'noRoom', 'noStaff', 'broken', 'smoke', 'queue', 'noSeat', 'noToilet', 'toiletFull'];
/** walking to a spot -> using it */
const USE: Partial<Record<St, St>> = { toSeat: 'seat', toSpot: 'onSpot', toPost: 'post', toLoo: 'loo', toRest: 'rest', toLearn: 'learn', toFix: 'fix' };
const BACK = Object.fromEntries(Object.entries(USE).map(([a, b]) => [b, a])) as Partial<Record<St, St>>;
const AS_USER: St[] = ['toLoo', 'loo', 'toRest', 'rest', 'toLearn', 'learn'], AS_FIXER: St[] = ['toJob', 'toFix', 'fix'], WAITING: St[] = ['line', 'toSeat', 'seat', 'sooty'];
type Station = Room | Desk;
const isDesk = (r: Station): r is Desk => 'itemId' in r;
/** ids of rooms and items never clash */
const idOf = (r: Station) => (isDesk(r) ? r.itemId : r.id);
const roleOf = (r: Station): StaffRole | null => (isDesk(r) ? 'receptionist' : ROOMS[r.type].staff);
const stOf = (b: Brain): St => (b.slide ? b.slide.next : b.st);
const newDesk = (itemId: number): Desk => ({ itemId, queue: [], patientId: null, staffId: null });
/** From where you walk up to a room or desk, and where the first in line looks. */
interface Front { x: number; z: number; ax: number; az: number }
interface Step { plan: Plan; back: number }
interface Slide { x0: number; y0: number; z0: number; yaw0: number; x: number; y: number; z: number; yaw: number; t: number; n: number; /** ends in a spot */ into: boolean; clip: Clip; next: St }
/** What a person has in mind. Not part of the contract, but saved with it. */
interface Brain {
  id: number; st: St; mode: 'still' | 'walk' | 'slide'; speed: number;
  path: number[]; pi: number; gx: number; gz: number; repath: boolean;
  slide: Slide | null;
  /** reserved or used item spot; `at` = body is in it */
  item: number | null; spot: number; at: boolean;
  timer: number; slot: number; inLine: boolean; treating: boolean;
  wx: number; wz: number; wt: number; stuck: number; walked: number;
  /** station the player sent this person to; they go back there after a break */ home: number | null;
  /** patients: ticks of waiting until the toilet is needed, 0 = now, -1 = never */ need: number;
  /** from the toilet back to this queue, behind those of `list`; vip: `list` = rooms seen, `good` of them nice */ back: number | null; list: number[]; good: number;
  /** ticks without a room to go to, in calm mode */ gone: number;
}
const FRESH = { home: null, need: -1, back: null, good: 0, gone: 0 };
interface Plan { rooms: Pick<Room, 'id' | 'type' | 'rect' | 'door' | 'wear' | 'broken'>[]; items: Item[] }
interface Trial { check: Check; plan: Plan | null; grid: Grid | null; reach: Uint8Array | null; nudge: Map<number, [number, number]> }

const sameWalls = (a: Pick<Room, 'rect' | 'door'>, b: Pick<Room, 'rect' | 'door'>) => a.rect.x === b.rect.x && a.rect.z === b.rect.z && a.rect.w === b.rect.w && a.rect.d === b.rect.d && a.door.side === b.door.side && a.door.at === b.door.at;
const PI2 = Math.PI * 2;
const turn = (from: number, to: number) => { let d = (to - from) % PI2; if (d > Math.PI) d -= PI2; else if (d < -Math.PI) d += PI2; return d; };
const has = <T,>(a: readonly T[], v: T) => a.includes(v);

export class Sim implements SimApi {
  readonly state: GameState;
  /** engine internals, for tests and tools */
  readonly brains = new Map<number, Brain>();
  readonly debug = { watchdog: 0, repaired: 0 };
  grid!: Grid;
  private reach!: Uint8Array;
  private byId = new Map<number, Person>();
  private lines = new Map<number, [number, number][]>();
  private fronts = new Map<number, Front>();
  private strolls: [number, number][] = [];
  private gates: [number, number][] = [];
  private seats: { item: number; spot: number; s: L.WorldSpot }[] = [];
  private events: SimEvent[] = [];
  /** layouts to go back to, with the money that comes back on the way */
  private past: Step[] = [];
  private future: Step[] = [];
  private arrival = 1;
  /** happenings: ticks of open hospital until the next one, which one it is, patients still to come */
  private wait = 200 * T;
  private turn = -1;
  private more = 0;
  /** routes that may still be computed in this tick; 0 between ticks */
  private budget = 0;
  private head!: Int32Array;
  private link = new Int32Array(64);

  constructor(state: GameState) { this.state = state; this.makeGates(); this.rebuild(); }

  // ------------------------------------------------------------ layout

  private rebuild(g?: Grid, reach?: Uint8Array) {
    const s = this.state;
    this.grid = g ?? new Grid(s.map, s.rooms, s.items);
    this.reach = reach ?? this.grid.reach(L.entranceCell(this.grid, s.map));
    this.head = new Int32Array(this.grid.w * this.grid.d);
    this.seats = [];
    this.fronts.clear();
    for (const r of s.rooms) { const [a, b] = doorCells(r.rect, r.door).outside; this.fronts.set(r.id, { x: a[0] + 0.5, z: a[1] + 0.5, ax: (a[0] + b[0] + 1) / 2, az: (a[1] + b[1] + 1) / 2 }); }
    for (const q of s.desks) { const w = L.worldSpots(s.items.find((i) => i.id === q.itemId)!).find((v) => v.who === 'patient')!; this.fronts.set(q.itemId, { x: w.from[0][0], z: w.from[0][1], ax: w.x, az: w.z }); }
    for (const i of s.items) if (i.roomId === null && i.type !== 'reception_desk') L.worldSpots(i).forEach((w, spot) => { if (w.who === 'patient') this.seats.push({ item: i.id, spot, s: w }); });
    this.makeLines();
    this.makeStrolls();
  }
  private corridor(x: number, z: number) {
    const g = this.grid;
    return inRect(this.state.map.building, x, z) && !g.room[z * g.w + x] && !!this.reach[z * g.w + x] && g.clear(x + 0.5, z + 0.5);
  }
  /** Cells where nobody should stand about: in front of doors, seats and the entrance. */
  private keepClear(): Set<number> {
    const { map, rooms } = this.state, g = this.grid, out = new Set<number>();
    const front = (cells: [number, number][], side: Door['side'], dir: 1 | -1, deep: number) => {
      const vx = side === 'e' ? dir : side === 'w' ? -dir : 0, vz = side === 's' ? dir : side === 'n' ? -dir : 0;
      for (const [x, z] of cells) for (let k = 0; k < deep; k++) if (g.has(x + vx * k, z + vz * k)) out.add((z + vz * k) * g.w + x + vx * k);
    };
    for (const r of rooms) front(doorCells(r.rect, r.door).outside, r.door.side, 1, 3);
    front(doorCells(map.building, map.entrance).inside, map.entrance.side, -1, 5);
    const round = (x: number, z: number) => { out.add(g.cell(x - 0.3, z)); out.add(g.cell(x + 0.3, z)); out.add(g.cell(x, z - 0.3)); out.add(g.cell(x, z + 0.3)); };
    for (const q of this.seats) for (const [x, z] of q.s.from) round(x, z);
    for (const q of this.state.desks) { const f = this.fronts.get(q.itemId)!; round(f.x, f.z); }
    return out;
  }
  /** Standing places for each queue: a snake that starts beside the door and hugs the wall, or leads straight away from a desk. */
  private makeLines() {
    const g = this.grid, used = this.keepClear();
    this.lines.clear();
    const free = (x: number, z: number) => g.has(x, z) && !used.has(z * g.w + x) && this.corridor(x, z);
    /** first place is one step from (sx, sz) in direction dir */
    const snake = (sx: number, sz: number, dir: number, away: number): [number, number][] => {
      const line: [number, number][] = [], seen = new Set<number>();
      let x = sx + DX[dir], z = sz + DZ[dir], along = dir, down = 0;
      if (!free(x, z) || g.walled(sx, sz, dir)) return line;
      line.push([x + 0.5, z + 0.5]); seen.add(z * g.w + x);
      while (line.length < LINE_MAX) {
        const back = (along + 2) % 4;
        // along the wall while possible, then two steps out and back the other way
        const want = !down ? [along, away] : down === 1 ? [away, back, along] : [back, along, away];
        const k = want.find((q) => free(x + DX[q], z + DZ[q]) && !seen.has((z + DZ[q]) * g.w + x + DX[q]) && !g.walled(x, z, q));
        if (k === undefined) break;
        x += DX[k]; z += DZ[k];
        if (k === away) down++; else { down = 0; along = k; }
        line.push([x + 0.5, z + 0.5]); seen.add(z * g.w + x);
      }
      return line;
    };
    const keep = (id: number, tries: [number, number][][]) => {
      const best = tries.reduce((a, b) => (b.length > a.length ? b : a));
      best.forEach(([x, z], i) => { const c = g.cell(x, z); used.add(c); if (i < 8) g.cost[c] = 14; });
      this.lines.set(id, best);
    };
    for (const q of this.state.desks) {
      const f = this.fronts.get(q.itemId)!, out = [1, 0, 3, 2][this.state.items.find((i) => i.id === q.itemId)!.rot], l = (out + 1) % 4, r = (out + 3) % 4;
      const [x, z] = [Math.floor(f.x + 0.1), Math.floor(f.z + 0.1)], [u, v] = [Math.floor(f.x - 0.1), Math.floor(f.z - 0.1)];
      keep(q.itemId, [snake(x, z, out, l), snake(x, z, out, r), snake(u, v, out, l), snake(u, v, out, r), snake(x, z, l, out), snake(x, z, r, out), snake(u, v, l, out), snake(u, v, r, out)]);
    }
    for (const r of this.state.rooms) {
      const [a, b] = doorCells(r.rect, r.door).outside, side = r.door.side, along = side === 'n' || side === 's' ? 0 : 1, away = side === 'e' ? 0 : side === 's' ? 1 : side === 'w' ? 2 : 3;
      keep(r.id, [snake(b[0], b[1], along, away), snake(a[0], a[1], along + 2, away)]);
    }
  }
  private makeStrolls() {
    const g = this.grid, b = this.state.map.building, no = this.keepClear(), all: [number, number][] = [];
    for (let z = b.z; z < b.z + b.d; z++) for (let x = b.x; x < b.x + b.w; x++) if (this.corridor(x, z) && !no.has(z * g.w + x) && !g.cost[z * g.w + x]) all.push([x + 0.5, z + 0.5]);
    const n = Math.min(160, all.length);
    // golden-ratio stride spreads the points evenly without randomness
    this.strolls = Array.from({ length: n }, (_, i) => all[Math.floor(((i * 0.6180339887) % 1) * all.length)]);
    if (!n) { const [x, z] = doorCells(this.state.map.building, this.state.map.entrance).inside[0]; this.strolls = [[x + 0.5, z + 0.5]]; }
  }
  /** Where people appear and disappear: along the map edge on the entrance side. */
  private makeGates() {
    const { map } = this.state, e = map.entrance, ns = e.side === 'n' || e.side === 's', len = ns ? map.w : map.d;
    const edge = e.side === 'n' || e.side === 'w' ? 0.5 : (ns ? map.d : map.w) - 0.5;
    this.gates = [-8, -5, -2, 2, 5, 8].map((o) => { const a = Math.min(len - 0.5, Math.max(0.5, e.at + 1 + o)); return ns ? [a, edge] : [edge, a]; });
  }

  private plan(): Plan { return { rooms: this.state.rooms.map(({ id, type, rect, door, wear, broken }) => ({ id, type, rect: { ...rect }, door: { ...door }, wear, broken })), items: this.state.items.map((i) => ({ ...i })) }; }

  /** Tries a finished layout: reachability, then room for the people in it. */
  private trial(plan: Plan, flow = true): Trial {
    const { map } = this.state, rooms = plan.rooms as Room[], grid = new Grid(map, rooms, plan.items), reach = grid.reach(L.entranceCell(grid, map));
    const nudge = new Map<number, [number, number]>();
    if (flow) { const c = L.checkFlow(map, grid, reach, rooms, plan.items); if (!c.ok) return { check: c, plan, grid, reach, nudge }; }
    const same = this.unchanged(plan.items), redone = this.redone(plan), taken = new Set<number>(), bad: [number, number][] = [];
    let cut = false;
    for (const p of this.state.people) {
      const b = this.brains.get(p.id)!, sl = b.slide;
      if (b.item !== null && same.has(b.item) && (b.at || (sl?.into && !redone.has(b.item)))) continue;
      const x = sl && !sl.into ? sl.x : p.x, z = sl && !sl.into ? sl.z : p.z;
      if (grid.clear(x, z) && reach[grid.cell(x, z)]) continue;
      const to = this.findStand(grid, reach, x, z, taken);
      if (to) { nudge.set(p.id, to); taken.add(grid.cell(to[0], to[1])); }
      else { cut ||= grid.clear(x, z); bad.push([Math.floor(p.x), Math.floor(p.z)]); }
    }
    return { check: bad.length ? L.fail(cut ? 'blocksPath' : 'overlapsPerson', bad) : L.OK, plan, grid, reach, nudge };
  }
  /** Nearest free cell a person can glide to without crossing a wall. */
  private findStand(g: Grid, reach: Uint8Array, x: number, z: number, taken: Set<number>): [number, number] | null {
    const start = g.cell(x, z), seen = new Set([start]), q = [start];
    const cx0 = start % g.w, cz0 = Math.floor(start / g.w), sx = Math.min(cx0 + 0.9, Math.max(cx0 + 0.1, x)), sz = Math.min(cz0 + 0.9, Math.max(cz0 + 0.1, z));
    let fallback: [number, number] | null = null;
    for (let i = 0; i < q.length && i < 90; i++) {
      const c = q[i], cx = c % g.w, cz = Math.floor(c / g.w), tx = cx + 0.5, tz = cz + 0.5;
      if (reach[c] && g.clear(tx, tz) && g.los(sx, sz, tx, tz, 0.05, true)) {
        if (!taken.has(c)) return [tx, tz];
        fallback ??= [tx, tz];
      }
      for (let k = 0; k < 4; k++) if (g.has(cx + DX[k], cz + DZ[k]) && !g.walled(cx, cz, k)) { const n = c + DX[k] + DZ[k] * g.w; if (!seen.has(n)) { seen.add(n); q.push(n); } }
    }
    return fallback;
  }
  private unchanged(items: readonly Item[]): Set<number> {
    const old = new Map(this.state.items.map((i) => [i.id, i])), out = new Set<number>();
    for (const i of items) { const o = old.get(i.id); if (o && o.type === i.type && o.x === i.x && o.z === i.z && o.rot === i.rot && o.roomId === i.roomId) out.add(i.id); }
    return out;
  }

  /** Items of rooms whose walls or door change: a new wall may stand between them and somebody just sitting down. */
  private redone(plan: Plan): Set<number> {
    const now = new Map(plan.rooms.map((r) => [r.id, r])), ids = new Set<number>();
    for (const r of this.state.rooms) { const q = now.get(r.id); if (q && !sameWalls(q, r)) ids.add(r.id); }
    return new Set(ids.size ? plan.items.filter((i) => i.roomId !== null && ids.has(i.roomId)).map((i) => i.id) : []);
  }

  /** Works out what a building command would give, without touching anything. */
  private propose(c: Command, id: number): Trial {
    const { map, rooms, items } = this.state;
    const no = (check: Check): Trial => ({ check, plan: null, grid: null, reach: null, nudge: new Map() });
    const p = this.plan();
    if (c.type === 'buildRoom') {
      if (Object.hasOwn(ROOMS, c.room) && !has(this.state.unlocked, c.room)) return no(L.fail('locked'));
      if (!Array.isArray(c.items)) return no(L.fail('missingItem'));
      const k = L.checkNewRoom(map, rooms, items, c.room, c.rect, c.door, c.items);
      if (!k.ok) return no(k);
      p.rooms.push({ id, type: c.room, rect: { x: c.rect.x, z: c.rect.z, w: c.rect.w, d: c.rect.d }, door: { side: c.door.side, at: c.door.at }, wear: 0, broken: false });
      c.items.forEach((i, n) => p.items.push({ id: id + 1 + n, type: i.type, x: i.x, z: i.z, rot: i.rot, roomId: id }));
    } else if (c.type === 'resizeRoom') {
      const r = p.rooms.find((q) => q.id === c.id);
      if (!r) return no(L.fail('notFound'));
      if (!Array.isArray(c.items)) return no(L.fail('missingItem'));
      const k = L.checkNewRoom(map, rooms.filter((q) => q.id !== c.id), items, r.type, c.rect, c.door, c.items);
      if (!k.ok) return no(k);
      r.rect = { x: c.rect.x, z: c.rect.z, w: c.rect.w, d: c.rect.d }; r.door = { side: c.door.side, at: c.door.at };
      // furniture that stays where it is keeps its id, then what only moved
      const left = p.items.filter((i) => i.roomId === c.id), ids = c.items.map((): number | null => null);
      for (const exact of [true, false]) c.items.forEach((i, n) => {
        const m = ids[n] !== null ? -1 : left.findIndex((o) => o.type === i.type && (!exact || (o.x === i.x && o.z === i.z && o.rot === i.rot)));
        if (m >= 0) ids[n] = left.splice(m, 1)[0].id;
      });
      p.items = p.items.filter((i) => i.roomId !== c.id);
      c.items.forEach((i, n) => p.items.push({ id: ids[n] ?? id + n, type: i.type, x: i.x, z: i.z, rot: i.rot, roomId: c.id }));
    } else if (c.type === 'removeRoom') {
      if (!rooms.some((r) => r.id === c.id)) return no(L.fail('notFound'));
      p.rooms = p.rooms.filter((r) => r.id !== c.id); p.items = p.items.filter((i) => i.roomId !== c.id);
    } else if (c.type === 'placeItem') {
      const k = L.checkItem(map, rooms, items, c.item, c.roomId);
      if (!k.ok) return no(k);
      const q = L.checkLine(map, rooms, items, c.item);
      if (!q.ok) return no(q);
      p.items.push({ id, type: c.item.type, x: c.item.x, z: c.item.z, rot: c.item.rot, roomId: c.roomId });
    } else if (c.type === 'moveItem') {
      const n = p.items.findIndex((i) => i.id === c.id);
      if (n < 0) return no(L.fail('notFound'));
      const moved = { ...p.items[n], x: c.x, z: c.z, rot: c.rot };
      const k = L.checkItem(map, rooms, items.filter((i) => i.id !== c.id), moved, moved.roomId);
      if (!k.ok) return no(k);
      const q = L.checkLine(map, rooms, items.filter((i) => i.id !== c.id), moved);
      if (!q.ok) return no(q);
      p.items[n] = moved;
    } else if (c.type === 'removeItem') {
      const it = items.find((i) => i.id === c.id);
      if (!it) return no(L.fail('notFound'));
      const r = rooms.find((q) => q.id === it.roomId);
      if (r && has(ROOMS[r.type].required, it.type) && !items.some((i) => i.id !== it.id && i.roomId === r.id && i.type === it.type)) return no(L.fail('missingItem', undefined, it.type));
      p.items = p.items.filter((i) => i.id !== c.id);
    }
    return this.trial(p);
  }
  /** The present layout on another map, tried out. */
  private widen(to: GameMap): Trial {
    const s = this.state, old = s.map;
    s.map = to;
    try { return this.trial(this.plan()); } finally { s.map = old; }
  }
  private apply(t: Trial) {
    const s = this.state, plan = t.plan!, same = this.unchanged(plan.items), redone = this.redone(plan), old = new Map(s.rooms.map((r) => [r.id, r]));
    const next = plan.rooms.map((r): Room => old.get(r.id) ?? { id: r.id, type: r.type, rect: { ...r.rect }, door: { ...r.door }, queue: [], patientId: null, staffId: null, users: [], wear: r.wear, broken: r.broken });
    const desks = plan.items.filter((i) => i.type === 'reception_desk').map((i) => s.desks.find((q) => q.itemId === i.id) ?? newDesk(i.id));
    const kept = new Set([...next, ...desks].map(idOf));
    // let go of everyone whose room or item is gone, while the old records still exist
    const todo: { p: Person; b: Brain; next: St | null }[] = [];
    for (const p of s.people) {
      const b = this.brains.get(p.id)!;
      const at = p.roomId ?? p.deskId, roomGone = at !== null && !kept.has(at), itemGone = b.item !== null && (!same.has(b.item) || (!b.at && !!b.slide?.into && redone.has(b.item)));
      if (!roomGone && !itemGone) { todo.push({ p, b, next: null }); continue; }
      const st = stOf(b);
      this.stop(p, b);
      let to: St = st;
      if (roomGone) {
        this.detach(p, b);
        to = p.kind === 'staff' ? (st === 'out' ? 'out' : 'idle') : has<St>(['cheer', 'sulk', 'out'], st) ? st : p.kind === 'vip' ? 'tour' : 'choose';
      } else to = has<St>(['seat', 'toSeat'], st) ? 'line' : BACK[st] ?? st;
      if (itemGone) { b.item = null; if (b.at || b.slide?.into) { b.at = false; b.slide = null; b.mode = 'still'; } }
      todo.push({ p, b, next: to });
    }
    for (const r of s.rooms) if (!kept.has(r.id)) this.events.push({ type: 'roomRemoved', roomId: r.id });
    for (const r of next) if (!old.has(r.id)) this.events.push({ type: 'roomBuilt', roomId: r.id });
    for (const r of plan.rooms) { const q = old.get(r.id); if (q && !sameWalls(q, r)) { q.rect = { ...r.rect }; q.door = { ...r.door }; } }
    s.rooms.length = 0; s.rooms.push(...next);
    s.items.length = 0; s.items.push(...plan.items.map((i) => ({ ...i })));
    s.desks.length = 0; s.desks.push(...desks);
    if (s.repairs) s.repairs = s.repairs.filter((id) => kept.has(id));
    for (const b of this.brains.values()) { if (b.home !== null && !kept.has(b.home)) b.home = null; if (b.back !== null && !kept.has(b.back)) b.back = null; }
    s.layoutRev++;
    this.rebuild(t.grid!, t.reach!);
    for (const { p, b, next: to } of todo) {
      const n = t.nudge.get(p.id);
      const after = to ?? (b.slide ? b.slide.next : b.st);
      if (n) { b.at = false; this.glide(p, b, n[0], 0, n[1], p.yaw, after, false, 'Walking_A'); }
      else if (to) {
        if (b.at || b.slide?.into) this.stand(p, b, to);
        else if (b.slide) b.slide.next = to;
        else if (p.y > 0) this.glide(p, b, p.x, 0, p.z, p.yaw, to, false, 'Idle');
        else this.enter(p, b, to);
      } else if (b.mode === 'walk') {
        // the way into an item may have changed; other goals stand unless something was built on them
        const lostGoal = !this.grid.clear(b.gx, b.gz) || !this.reach[this.grid.cell(b.gx, b.gz)] || (has<St>(['idle', 'lost'], b.st) && !!this.grid.room[this.grid.cell(b.gx, b.gz)]);
        if (USE[b.st] || (lostGoal && has<St>(['idle', 'lost'], b.st))) this.enter(p, b, b.st);
        else if (!this.wayOpen(p, b)) b.repath = true;
      }
      b.slot = -1;
    }
  }

  // ------------------------------------------------------------ commands

  cost(c: Command): number {
    const { rooms, items } = this.state;
    switch (c?.type) {
      case 'hire': return HIRE[c.role]?.price ?? 0;
      case 'buildRoom': return roomPrice(c.room, c.rect, c.items);
      case 'resizeRoom': { const r = rooms.find((q) => q.id === c.id); return r ? resizePrice(r.rect, c.rect, items.filter((i) => i.roomId === r.id), c.items) : 0; }
      case 'placeItem': return ITEMS[c.item.type].price;
      case 'removeItem': { const i = items.find((q) => q.id === c.id); return i ? -resale(ITEMS[i.type].price) : 0; }
      case 'removeRoom': { const r = rooms.find((q) => q.id === c.id); return r ? -resale(roomPrice(r.type, r.rect, items.filter((i) => i.roomId === r.id))) : 0; }
      case 'expand': { const to = has(['e', 's'], c.side) ? L.grown(this.state.map, c.side) : null; return to ? L.growPrice(this.state.map, to) : 0; }
      default: return 0;
    }
  }
  private pay(amount: number) { if (this.state.money !== null) this.state.money = Math.max(0, this.state.money - amount); }
  private affordable(amount: number): boolean { const m = this.state.money; return m === null || amount <= 0 || amount <= m; }
  /** Fault of place or shape first, then the money. */
  private priced(c: Command, k: Check): Check { return k.ok && !this.affordable(this.cost(c)) ? L.fail('noMoney') : k; }

  check(c: Command): Check {
    switch (c?.type) {
      case 'hire': return this.priced(c, Object.hasOwn(HIRE, c.role) ? L.OK : L.fail('notFound'));
      case 'setArrivalRate': return L.OK;
      case 'fire': return this.byId.get(c.id)?.kind === 'staff' ? L.OK : L.fail('notFound');
      case 'buildRoom': case 'resizeRoom': case 'removeRoom': case 'placeItem': case 'moveItem': case 'removeItem': return this.priced(c, this.propose(c, this.state.nextId).check);
      case 'dropStaff': {
        const p = this.byId.get(c.id);
        if (!p || p.kind !== 'staff') return L.fail('notFound');
        if (stOf(this.brains.get(p.id)!) === 'out') return L.fail('notNow');
        if (![c.x, c.z].every(Number.isFinite) || !inRect(this.state.map.building, Math.floor(c.x), Math.floor(c.z))) return L.fail('outside');
        const r = this.stationAt(p, c.x, c.z);
        return r ? this.canSend(p, r) : L.OK;
      }
      case 'sendStaff': { const p = this.byId.get(c.id), r = this.byStation(c.roomId); return p?.kind === 'staff' && r ? this.canSend(p, r) : L.fail('notFound'); }
      case 'moveInQueue': return this.byStation(c.stationId)?.queue.includes(c.personId) && Number.isInteger(c.to) && c.to >= 0 ? L.OK : L.fail('notFound');
      case 'research': return !Object.hasOwn(ROOMS, c.room) ? L.fail('notFound') : has(this.ideas(), c.room) ? L.OK : L.fail(has(this.state.unlocked, c.room) ? 'notNow' : 'locked');
      case 'repair': { const r = this.state.rooms.find((q) => q.id === c.roomId); return !r ? L.fail('notFound') : r.wear > 0 || r.broken ? L.OK : L.fail('notNow'); }
      case 'answer': return this.state.happening?.phase === 'offered' ? L.OK : L.fail('notNow');
      case 'setCalm': return L.OK;
      case 'power': { const s = this.state; return !Object.hasOwn(POWERS, c.what) ? L.fail('notFound') : restLeft(s, c.what) || (c.what === 'coins' && s.money === null) || (c.what === 'fix' && !s.rooms.some((r) => r.wear > 0 || r.broken)) || (c.what === 'joy' && !s.people.some((p) => p.kind === 'patient' && p.activity !== 'leaving')) ? L.fail('notNow') : L.OK; }
      case 'expand': return !has(['e', 's'], c.side) ? L.fail('notFound') : !L.grown(this.state.map, c.side) ? L.fail('full') : this.priced(c, this.widen(L.grown(this.state.map, c.side)!).check);
      default: return L.fail('notFound');
    }
  }
  /** Is this somebody for that place, and is there room for them now? */
  private canSend(p: Person, r: Station): Check {
    if (stOf(this.brains.get(p.id)!) === 'out') return L.fail('notNow');
    if (isDesk(r)) return p.role === 'receptionist' ? L.OK : L.fail('wrongRole');
    if (r.type === 'staffroom' || r.type === 'training') return r.type === 'training' && p.skill === 3 ? L.fail('notNow') : r.users.includes(p.id) || r.users.length < this.places(r, 'staff') ? L.OK : L.fail('full');
    if (p.role === 'handyman' && wearsOut(r.type)) return r.wear > 0 || r.broken ? L.OK : L.fail('notNow');
    return p.role !== ROOMS[r.type].staff ? L.fail('wrongRole') : r.broken || this.fixer(r, true) ? L.fail('notNow') : L.OK;
  }
  /** Room at a point, or the reception desk for somebody who can work there. */
  private stationAt(p: Person, x: number, z: number): Station | undefined {
    const cx = Math.floor(x), cz = Math.floor(z), s = this.state;
    return s.rooms.find((r) => inRect(r.rect, cx, cz)) ?? (p.role === 'receptionist' ? s.desks.find((q) => inRect(itemRect(s.items.find((i) => i.id === q.itemId)!), cx, cz)) : undefined);
  }
  /** Let go of whatever they were doing and put them on the lists of the new place; gives the state to go on with. */
  private assign(p: Person, b: Brain, r: Station): St {
    if (this.station(p) === r) this.detach(p, b); else this.dismiss(p, b);
    b.home = null;
    if (!isDesk(r) && (r.type === 'staffroom' || r.type === 'training')) { r.users.push(p.id); this.join(p, r); return r.type === 'training' ? 'toLearn' : 'toRest'; }
    if (!isDesk(r) && p.role === 'handyman') { const o = this.fixer(r); if (o) this.free(o); this.join(p, r); return 'toJob'; }
    const old = r.staffId === null ? undefined : this.byId.get(r.staffId);
    if (old) { this.free(old); this.brains.get(old.id)!.home = null; }
    r.staffId = p.id; this.join(p, r); b.home = idOf(r);
    return 'toPost';
  }
  /** Staff let go: off the lists, free for other work. A patient in the middle of a visit waits for the next one. */
  private free(p: Person) { const b = this.brains.get(p.id)!; this.detach(p, b); this.stand(p, b, 'idle'); }
  /** Nearest place to stand, in a room or (null) in the corridor. */
  private landing(x: number, z: number, roomId: number | null): [number, number] | null {
    const g = this.grid, B = this.state.map.building, fits = (px: number, pz: number) => { const c = g.cell(px, pz); return !!this.reach[c] && g.room[c] === (roomId ?? 0) && g.clear(px, pz); };
    if (fits(x, z)) return [x, z];
    let best: [number, number] | null = null, bd = Infinity;
    for (let cz = B.z; cz < B.z + B.d; cz++) for (let cx = B.x; cx < B.x + B.w; cx++) { const d = Math.hypot(cx + 0.5 - x, cz + 0.5 - z); if (d < bd && fits(cx + 0.5, cz + 0.5)) { bd = d; best = [cx + 0.5, cz + 0.5]; } }
    return best;
  }
  /** Rooms the ideas lab can still find. */
  private ideas(): RoomType[] { const s = this.state; return (levelOf(s)?.research ?? ALL_ROOMS).filter((t) => !has(s.unlocked, t)); }
  checkRect(room: RoomType, rect: Rect, id?: number): Check {
    if (id === undefined && Object.hasOwn(ROOMS, room) && !has(this.state.unlocked, room)) return L.fail('locked');
    const s = this.state, others = s.rooms.filter((r) => r.id !== id), things = s.items.filter((i) => id === undefined || i.roomId !== id), c = L.checkRect(s.map, others, things, room, rect);
    if (!c.ok) return c;
    // would the walls alone cut something off?
    const rooms = [...others, { id: -1, type: room, rect, door: { side: 'n', at: -9 }, queue: [], patientId: null, staffId: null, users: [], wear: 0, broken: false } as Room];
    const g = new Grid(s.map, rooms, things);
    return L.checkFlow(s.map, g, g.reach(L.entranceCell(g, s.map)), others, things);
  }
  checkPlanItem(room: RoomType, rect: Rect, door: Door, placed: NewItem[], item: NewItem): Check { return L.checkPlanItem(room, rect, door, placed, item); }
  autoFurnish(room: RoomType, rect: Rect, door: Door): NewItem[] | null { return L.autoFurnish(room, rect, door); }

  do(c: Command): Check {
    const s = this.state;
    switch (c?.type) {
      case 'hire': {
        const k = this.check(c);
        if (k.ok) { this.pay(this.cost(c)); const p = this.spawn('staff', c.role, c.role); if (has(s.unlocked, 'training')) { const x = this.random(); p.skill = x < 0.6 ? 1 : x < 0.9 ? 2 : 3; } this.events.push({ type: 'hired', personId: p.id }); }
        return k;
      }
      case 'fire': {
        const k = this.check(c);
        if (k.ok) { const p = this.byId.get(c.id)!, b = this.brains.get(p.id)!; this.dismiss(p, b); this.stand(p, b, 'out'); }
        return k;
      }
      case 'setArrivalRate': s.arrivalRate = Number.isFinite(c.perMinute) ? Math.min(600, Math.max(0, c.perMinute)) : 0; return L.OK;
      case 'buildRoom': case 'resizeRoom': case 'removeRoom': case 'placeItem': case 'moveItem': case 'removeItem': {
        const plan = this.plan(), t = this.propose(c, s.nextId), k = this.priced(c, t.check);
        if (!k.ok) return k;
        const back = this.cost(c);
        this.pay(back);
        this.past.push({ plan, back }); if (this.past.length > 100) this.past.shift();
        this.future = [];
        if (c.type === 'buildRoom') s.nextId += 1 + c.items.length; else if (c.type === 'resizeRoom') s.nextId += c.items.length; else if (c.type === 'placeItem') s.nextId++;
        this.apply(t);
        return L.OK;
      }
      case 'expand': {
        const k = this.check(c);
        if (!k.ok) return k;
        const to = L.grown(s.map, c.side)!, t = this.widen(to);
        this.pay(this.cost(c));
        s.map = to;
        this.makeGates();
        this.apply(t);
        // the edge of the map moved: whoever is on the way home looks for it again
        for (const p of s.people) { const b = this.brains.get(p.id)!; if (b.st === 'out' && b.mode === 'walk') this.enter(p, b, 'out'); }
        return k;
      }
      case 'dropStaff': case 'sendStaff': {
        const k = this.check(c);
        if (!k.ok) return k;
        const p = this.byId.get(c.id)!, b = this.brains.get(p.id)!;
        if (c.type === 'sendStaff') { this.stand(p, b, this.assign(p, b, this.byStation(c.roomId)!)); return k; }
        const r = this.stationAt(p, c.x, c.z), to = this.landing(c.x, c.z, r && !isDesk(r) ? r.id : null) ?? this.landing(c.x, c.z, null);
        if (!to) return L.fail('blocksPath');
        const next = r ? this.assign(p, b, r) : null;
        if (!r) { this.dismiss(p, b); b.home = null; }
        [p.x, p.z] = to; p.y = 0; p.px = p.x; p.py = 0; p.pz = p.z; p.pyaw = p.yaw; b.item = null; b.at = false;
        this.enter(p, b, next ?? 'idle');
        if (!next) { b.mode = 'still'; b.path = []; b.repath = false; b.timer = 3 * T; } // looks about for a moment
        return k;
      }
      case 'moveInQueue': {
        const k = this.check(c);
        if (k.ok) { const q = this.byStation(c.stationId)!.queue; q.splice(q.indexOf(c.personId), 1); q.splice(Math.min(c.to, q.length), 0, c.personId); }
        return k;
      }
      case 'research': { const k = this.check(c); if (k.ok && s.research.current !== c.room) s.research = { current: c.room, progress: 0 }; return k; }
      case 'repair': { const k = this.check(c); if (k.ok && !s.repairs?.includes(c.roomId)) (s.repairs ??= []).push(c.roomId); return k; }
      case 'answer': {
        const k = this.check(c), h = s.happening!;
        if (!k.ok) return k;
        if (!c.accept) { this.close(); return k; }
        const rooms = s.rooms.filter((r) => has(ROOMS[r.type].cures, h.illness!)), each = Math.max(...rooms.map((r) => ROOMS[r.type].treat), 10) + 8;
        h.phase = 'running'; h.until = s.tick + Math.round((60 + h.need * each * 1.5 / Math.max(1, rooms.length)) * T);
        for (let n = 0; n < h.need; n++) this.comes(h.illness!, 'treat');
        this.events.push({ type: 'happening', what: 'started', kind: h.kind, amount: h.reward });
        return k;
      }
      case 'setCalm': {
        s.calm = !!c.on; if (s.calm && s.level?.round) s.level.eased = true;
        if (s.calm) {
          if (s.happening) this.close();
          for (const p of s.people) if (p.kind === 'vip') { const b = this.brains.get(p.id)!; if (b.st !== 'out') { this.detach(p, b); p.mood = 'happy'; this.enter(p, b, 'out'); } }
          for (const r of s.rooms) { r.wear = 0; r.broken = false; }
          delete s.repairs;
        }
        return L.OK;
      }
      case 'power': {
        const k = this.check(c); if (!k.ok) return k;
        (s.resting ??= {})[c.what] = s.tick + POWERS[c.what].rest * T;
        if (c.what === 'coins') this.pay(-COINS);
        if (c.what === 'joy') for (const p of s.people) if (p.kind === 'patient' && p.activity !== 'leaving') { p.patience = 1; delete p.upset; }
        if (c.what === 'fix') { for (const r of s.rooms) { r.wear = 0; r.broken = false; } delete s.repairs; }
        this.events.push({ type: 'power', what: c.what, amount: c.what === 'coins' ? COINS : 0 });
        return k;
      }
      default: return L.fail('notFound');
    }
  }
  private travel(from: Step[], to: Step[]): boolean {
    const step = from[from.length - 1];
    if (!step || !this.affordable(-step.back)) return false;
    const plan = step.plan;
    const now = this.plan(), t = this.trial(plan);
    if (!t.check.ok) return false; // somebody is in the way for the moment
    from.pop(); to.push({ plan: now, back: -step.back });
    this.pay(-step.back);
    this.apply(t);
    return true;
  }
  undo() { return this.travel(this.past, this.future); }
  redo() { return this.travel(this.future, this.past); }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  drainEvents(): SimEvent[] { const e = this.events; this.events = []; return e; }

  // ------------------------------------------------------------ people

  private random(): number {
    let a = this.state.rng = ((this.state.rng ?? this.state.seed) + 0x6d2b79f5) | 0;
    a = Math.imul(a ^ (a >>> 15), a | 1); a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
    return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
  }
  private stations(): Station[] { return [...this.state.desks, ...this.state.rooms]; }
  private byStation(id: number | null): Station | undefined { return id === null ? undefined : this.state.rooms.find((r) => r.id === id) ?? this.state.desks.find((q) => q.itemId === id); }
  /** Spots of one kind in a room: how many can use it at once. */
  private places(r: Room, who: 'patient' | 'staff'): number { return this.state.items.reduce((n, i) => n + (i.roomId === r.id ? ITEMS[i.type].spots.filter((w) => w.who === who).length : 0), 0); }
  /** Support room of a type with a free place, nearest first. */
  private roomFor(p: Person, type: RoomType, who: 'patient' | 'staff'): Room | null {
    let best: Room | null = null, bd = Infinity;
    for (const r of this.state.rooms) if (r.type === type && r.users.length < this.places(r, who)) { const f = this.fronts.get(r.id)!, d = Math.hypot(p.x - f.x, p.z - f.z); if (d < bd) { bd = d; best = r; } } // not the walking distance: who sits inside a machine's footprint has none
    return best;
  }
  /** Go and use a support room. */
  private use(p: Person, b: Brain, r: Room, st: St) { this.detach(p, b); r.users.push(p.id); this.join(p, r); this.stand(p, b, st); }
  /** Handyman on his way to a room or at work there; `there` = the room has to wait for him. */
  private fixer(r: Station, there = false): Person | undefined {
    if (isDesk(r) || !wearsOut(r.type)) return undefined;
    return this.state.people.find((p) => { if (p.role !== 'handyman' || p.roomId !== r.id) return false; const b = this.brains.get(p.id)!, st = stOf(b); return has(AS_FIXER, st) && (!there || st !== 'toJob' || (b.st === st && b.mode === 'still')); });
  }
  /** Tired, and there is somewhere to rest. */
  private wantsRest(p: Person): boolean { return p.energy < TIRED.at && this.roomFor(p, 'staffroom', 'staff') !== null; }
  /** Tiredness exists only where it can be cured. */
  private tire(p: Person, seconds: number) {
    if (!has(this.state.unlocked, 'staffroom')) return;
    const was = p.energy; p.energy = Math.max(0, was - 1 / (seconds * T));
    if (was >= TIRED.at && p.energy < TIRED.at) this.events.push({ type: 'tired', personId: p.id });
  }
  private pace(p: Person): number { return SKILL.pace[p.skill - 1] * (p.energy < TIRED.at ? TIRED.slow : 1) * (hurryLeft(this.state) ? HURRY : 1); }
  /** Room or desk a person belongs to at the moment. */
  private station(p: Person | undefined): Station | undefined {
    if (!p) return undefined;
    return p.deskId !== null ? this.state.desks.find((q) => q.itemId === p.deskId) : p.roomId !== null ? this.state.rooms.find((r) => r.id === p.roomId) : undefined;
  }
  private join(p: Person, r: Station) { p.deskId = isDesk(r) ? r.itemId : null; p.roomId = isDesk(r) ? null : r.id; }
  /** End of a visit's active part, finished or broken off. */
  private stop(p: Person, b: Brain) {
    if (b.treating && p.roomId !== null) this.events.push({ type: 'treatmentEnd', roomId: p.roomId, personId: p.id });
    b.treating = false;
  }
  private esteem(change: number) { this.state.reputation = Math.min(100, Math.max(0, this.state.reputation + change)); }

  private spawn(kind: Person['kind'], role: StaffRole | null, look: Look): Person {
    const s = this.state, [x, z] = this.gates[Math.floor(this.random() * this.gates.length)];
    const e = doorCells(s.map.building, s.map.entrance).inside, yaw = Math.atan2(e[0][0] + 1 - x, e[0][1] + 1 - z);
    const p: Person = { id: s.nextId++, kind, role, look, x, y: 0, z, yaw, px: x, py: 0, pz: z, pyaw: yaw, clip: 'Walking_A', mood: 'neutral', thought: null, activity: 'arriving', roomId: null, deskId: null, stage: kind === 'patient' ? 'register' : null, patience: 1, skill: 1, learned: 0, energy: 1, urgent: false };
    const b: Brain = { id: p.id, st: 'enter', mode: 'still', speed: SPEED / T * (0.9 + 0.2 * this.random()), path: [], pi: 0, gx: x, gz: z, repath: false, slide: null, item: null, spot: 0, at: false, timer: 0, slot: -1, inLine: false, treating: false, wx: x, wz: z, wt: 0, stuck: 0, walked: 0, ...FRESH, list: [] };
    if (kind === 'patient' && has(s.unlocked, 'toilet') && this.random() < NEEDY) b.need = Math.round((20 + 70 * this.random()) * T);
    s.people.push(p); this.byId.set(p.id, p); this.brains.set(p.id, b);
    this.enter(p, b, 'enter');
    return p;
  }
  private walk(p: Person, b: Brain, x: number, z: number) {
    b.gx = x; b.gz = z; b.mode = 'walk'; b.repath = false; b.pi = 0; b.stuck = 0; b.walked = 0; b.wt = 0; b.wx = p.x; b.wz = p.z;
    b.path = []; b.repath = true;
    this.findWay(p, b);
  }
  /** Route finding is rationed, so that a layout change with hundreds of people about does not stall one tick. */
  private findWay(p: Person, b: Brain) {
    if (this.budget <= 0) return;
    this.budget--;
    const path = this.grid.path(p.x, p.z, b.gx, b.gz);
    if (path) { b.path = path; b.pi = 0; b.repath = false; }
  }
  /** Is the rest of the route still free after a layout change? */
  private wayOpen(p: Person, b: Brain): boolean {
    if (!b.path.length) return false;
    let x = p.x, z = p.z;
    for (let i = b.pi; i < b.path.length; i += 2) { if (!this.grid.los(x, z, b.path[i], b.path[i + 1], BODY)) return false; x = b.path[i]; z = b.path[i + 1]; }
    return true;
  }
  private glide(p: Person, b: Brain, x: number, y: number, z: number, yaw: number, next: St, into: boolean, clip: Clip) {
    const dist = Math.hypot(x - p.x, z - p.z);
    b.mode = 'slide'; b.path = [];
    b.slide = { x0: p.x, y0: p.y, z0: p.z, yaw0: p.yaw, x, y, z, yaw, t: 0, n: Math.max(4, Math.ceil(dist / 0.18)), into, clip, next };
  }
  private worldSpot(b: Brain): L.WorldSpot | null {
    const i = this.state.items.find((q) => q.id === b.item);
    return i ? L.worldSpots(i)[b.spot] ?? null : null;
  }
  /** Leave the spot (if in one) and then go on with `next`. */
  private stand(p: Person, b: Brain, next: St) {
    const s = b.at || b.slide?.into ? this.worldSpot(b) : null, to = s && L.approach(this.grid, this.reach, s);
    b.item = null; b.at = false;
    if (to) this.glide(p, b, to[0], 0, to[1], Math.hypot(to[0] - p.x, to[1] - p.z) > 1 ? Math.atan2(to[0] - p.x, to[1] - p.z) : p.yaw, next, false, 'Idle');
    else if (b.slide) b.slide.next = next;
    else this.enter(p, b, next);
  }
  /** Take a person off every list of their room or desk. */
  private detach(p: Person, b: Brain) {
    const r = this.station(p);
    this.stop(p, b);
    if (r) {
      const q = r.queue.indexOf(p.id);
      if (q >= 0) r.queue.splice(q, 1);
      if (r.patientId === p.id) r.patientId = null;
      if (r.staffId === p.id) r.staffId = null;
      if (!isDesk(r)) { const u = r.users.indexOf(p.id); if (u >= 0) r.users.splice(u, 1); }
    }
    p.roomId = p.deskId = null; b.slot = -1; b.inLine = false;
  }
  /** Staff member stops working; the patient in the room goes back to the head of the line. */
  private dismiss(p: Person, b: Brain) {
    const r = this.station(p);
    this.detach(p, b);
    if (!r || r.patientId === null || r.staffId !== null || p.role !== roleOf(r)) return;
    const q = this.byId.get(r.patientId), qb = this.brains.get(r.patientId);
    if (!q || !qb || has<St>(['cheer', 'choose'], stOf(qb))) return; // already finished
    this.detach(q, qb);
    this.join(q, r); r.queue.unshift(q.id);
    this.stand(q, qb, 'line');
  }
  private remove(p: Person) {
    this.detach(p, this.brains.get(p.id)!);
    this.state.people.splice(this.state.people.indexOf(p), 1);
    this.byId.delete(p.id); this.brains.delete(p.id);
  }
  private stroll(p: Person, b: Brain) {
    let to = this.strolls[0];
    for (let k = 0; k < 8; k++) {
      to = this.strolls[Math.floor(this.random() * this.strolls.length)];
      const [x, z] = to;
      if (!this.state.people.some((q) => q !== p && Math.abs(q.x - x) < 0.8 && Math.abs(q.z - z) < 0.8)) break;
    }
    b.timer = 20 + Math.floor(this.random() * 60);
    this.walk(p, b, to[0], to[1]);
  }

  /** Desk or room for the next step of the visit, with the least waiting. A desk counts only with somebody at it. */
  private pick(p: Person): Station | null {
    const { desks, rooms } = this.state;
    const back = () => this.state.people.some((q) => q.role === 'receptionist' && has<St>(['toRest', 'rest'], stOf(this.brains.get(q.id)!))); // only having a rest
    const at = desks.filter((q) => q.staffId !== null), fit: Station[] = p.stage === 'register' ? (at.length || !desks.length || !back() ? at : desks) : rooms.filter((r) => ROOMS[r.type].stage === p.stage && (p.stage !== 'treat' || has(ROOMS[r.type].cures, p.look)));
    let best: Station | null = null, bs = Infinity;
    for (const r of fit) {
      const f = this.fronts.get(idOf(r))!;
      const s = r.queue.length + (r.patientId !== null ? 1 : 0) + (r.staffId === null ? 4 : 0) + (isDesk(r) ? 0 : (r.broken ? 8 : 0) + Math.max(0, ROOMS[r.type].cures.length - 2)) + this.grid.distance(p.x, p.z, f.x, f.z) * 0.02;
      if (s < bs) { bs = s; best = r; }
    }
    return best;
  }
  private freeSeat(p: Person, b: Brain, r: Station): boolean {
    const { x: ox, z: oz } = this.fronts.get(idOf(r))!;
    let best: (typeof this.seats)[0] | null = null, bd = BENCH_REACH;
    for (const q of this.seats) {
      const [x, z] = q.s.from[0];
      if (Math.abs(x - ox) + Math.abs(z - oz) > BENCH_REACH * 1.5) continue;
      const d = this.grid.distance(x, z, ox, oz);
      if (d >= bd) continue;
      let taken = false;
      for (const o of this.brains.values()) if (o.item === q.item && o.spot === q.spot) { taken = true; break; }
      if (!taken) { best = q; bd = d; }
    }
    if (!best) return false;
    b.item = best.item; b.spot = best.spot;
    this.enter(p, b, 'toSeat');
    return true;
  }
  private taken(item: number, spot: number, me: Brain): boolean { for (const o of this.brains.values()) if (o !== me && o.item === item && o.spot === spot) return true; return false; }
  /** Reserve and walk to the room's or desk's spot for this person. */
  private toRoomSpot(p: Person, b: Brain, who: 'patient' | 'staff') {
    for (const i of this.state.items) if (p.deskId !== null ? i.id === p.deskId : p.roomId !== null && i.roomId === p.roomId) {
      const w = L.worldSpots(i);
      for (let k = 0; k < w.length; k++) {
        if (w[k].who !== who || this.taken(i.id, k, b)) continue;
        const a = L.approach(this.grid, this.reach, w[k]);
        if (a) { b.item = i.id; b.spot = k; this.walk(p, b, a[0], a[1]); return; }
      }
    }
    this.enter(p, b, who === 'staff' ? 'idle' : 'choose'); // the last seat was sold
  }

  /** Begin a state. */
  private enter(p: Person, b: Brain, st: St) {
    b.st = st; b.slide = null; b.mode = 'still'; b.path = []; b.timer = 0;
    switch (st) {
      case 'enter': {
        p.activity = 'arriving';
        const { building, entrance } = this.state.map, [a] = doorCells(building, entrance).inside;
        this.walk(p, b, a[0] + 0.5 + (this.random() < 0.5 && (entrance.side === 'n' || entrance.side === 's') ? 1 : 0), a[1] + 0.5);
        break;
      }
      case 'choose': {
        this.detach(p, b); b.item = null;
        const r = this.pick(p);
        if (!r) { this.enter(p, b, 'lost'); break; }
        // an ambulance does not queue
        if (p.urgent && this.state.happening?.kind === 'emergency') r.queue.splice(r.queue.filter((id) => this.byId.get(id)!.urgent).length, 0, p.id); else r.queue.push(p.id);
        this.join(p, r); p.activity = 'walking';
        this.enter(p, b, 'line');
        break;
      }
      case 'lost': p.activity = 'walking'; this.stroll(p, b); break;
      case 'line': b.slot = -1; b.inLine = false; p.activity = 'walking'; break; // tick() hands out the place
      case 'toSeat': {
        const s = this.worldSpot(b), a = s && L.approach(this.grid, this.reach, s);
        p.activity = 'walking';
        if (a) this.walk(p, b, a[0], a[1]); else { b.item = null; this.enter(p, b, 'line'); }
        break;
      }
      case 'seat': p.activity = 'sitting'; break;
      case 'toSpot': p.activity = 'walking'; this.toRoomSpot(p, b, 'patient'); break;
      case 'onSpot': p.activity = 'treated'; break;
      case 'cheer': b.timer = 15; p.activity = 'leaving'; break;
      case 'sulk': b.timer = 10; p.activity = 'leaving'; break;
      case 'out': {
        this.detach(p, b); b.item = null; p.activity = 'leaving';
        const [x, z] = this.gates[p.id % this.gates.length];
        this.walk(p, b, x, z);
        break;
      }
      case 'idle': this.detach(p, b); b.item = null; p.activity = 'idle'; this.stroll(p, b); break;
      case 'toPost': p.activity = 'walking'; this.toRoomSpot(p, b, 'staff'); break;
      case 'post': p.activity = 'working'; break;
      case 'toLoo': p.activity = 'toilet'; this.toRoomSpot(p, b, 'patient'); break;
      case 'loo': b.timer = ROOMS.toilet.treat * T; p.activity = 'toilet'; break;
      case 'sooty': b.timer = 2 * T; p.activity = 'queueing'; break;
      case 'toRest': case 'toLearn': case 'toFix': p.activity = 'walking'; this.toRoomSpot(p, b, 'staff'); break;
      case 'rest': p.activity = 'resting'; break;
      case 'learn': p.activity = 'learning'; break;
      case 'toJob': case 'toLook': {
        p.activity = st === 'toJob' ? 'walking' : 'visiting';
        const f = this.fronts.get(p.roomId!)!;
        if (this.grid.room[this.grid.cell(p.x, p.z)] !== p.roomId) this.walk(p, b, f.x, f.z); // else put down inside by hand
        break;
      }
      case 'fix': { const r = this.station(p) as Room; b.timer = Math.round(REPAIR_TIME * (r.broken ? 1 : 0.35 + 0.65 * r.wear) / this.pace(p) * T); p.activity = 'repairing'; break; }
      case 'look': b.timer = 5 * T; p.activity = 'visiting'; break;
      case 'tour': {
        this.detach(p, b); b.item = null; p.activity = 'visiting';
        const h = this.state.happening, left = this.state.rooms.filter((r) => !b.list.includes(r.id));
        if (h?.kind !== 'vip') { this.enter(p, b, 'out'); break; }
        if (!left.length || h.done >= h.need) { this.verdict(p, b); break; }
        const r = left[Math.floor(this.random() * left.length)];
        b.list.push(r.id); this.join(p, r); this.enter(p, b, 'toLook');
        break;
      }
    }
  }

  /** Decide, once per tick, for someone who is not gliding. */
  private think(p: Person, b: Brain) {
    const still = b.mode === 'still', t = this.state.tick;
    switch (b.st) {
      case 'enter':
        if (still || inRect(this.state.map.building, Math.floor(p.x), Math.floor(p.z))) this.enter(p, b, p.kind === 'staff' ? 'idle' : p.kind === 'vip' ? 'tour' : 'choose');
        break;
      case 'choose': this.enter(p, b, 'choose'); break;
      case 'lost':
        if ((t + p.id) % 20 === 0 && this.pick(p)) { this.enter(p, b, 'choose'); break; }
        if (this.lose(p, b, p.stage === 'treat' || p.stage === 'scan' ? CURE_PATIENCE : LOST_PATIENCE)) break;
        if (this.state.calm && ++b.gone > 300 * T) { this.enter(p, b, 'out'); break; } // nobody can help: home, without a grudge
        p.activity = still ? 'idle' : 'walking';
        if (still && --b.timer <= 0) this.stroll(p, b);
        break;
      case 'line': {
        if (this.lose(p, b, STAND_PATIENCE)) break;
        const r = this.station(p);
        if (!r) { this.enter(p, b, 'choose'); break; }
        if (this.toilet(p, b, r)) break;
        // the reception is quick and the next one should be at hand: neither sits down
        if (!isDesk(r) && (r.queue[0] !== p.id || r.staffId === null) && (t + p.id) % 25 === 0 && this.freeSeat(p, b, r)) break;
        if ((t + p.id * 7) % 60 === 0 && this.switchRoom(p, b, r)) break;
        if (still && b.slot >= LINE_MAX && --b.timer <= 0) this.stroll(p, b); // overflow: no place in line yet
        break;
      }
      case 'toSeat': case 'toSpot': case 'toPost': case 'toLoo': case 'toRest': case 'toLearn': case 'toFix':
        if (b.st === 'toSeat' && this.lose(p, b, STAND_PATIENCE)) break;
        if (still) {
          const s = this.worldSpot(b);
          if (!s) { this.enter(p, b, b.st === 'toSeat' ? 'line' : b.st); break; }
          const far = Math.hypot(s.x - p.x, s.z - p.z) > 1;
          this.glide(p, b, s.x, s.y, s.z, s.yaw, USE[b.st]!, true, s.clip);
          if (far) p.clip = 'Walking_A';
        }
        break;
      case 'seat': {
        if (this.lose(p, b, SIT_PATIENCE)) break;
        const r = this.station(p);
        if (!r) this.stand(p, b, 'choose');
        else if (r.queue[0] === p.id && r.staffId !== null) this.stand(p, b, 'line'); // next: wait at the door
        else if (this.toilet(p, b, r)) break;
        else if ((t + p.id * 7) % 60 === 0) this.switchRoom(p, b, r);
        break;
      }
      case 'onSpot': {
        const r = this.station(p), sb = r && r.staffId !== null ? this.brains.get(r.staffId) : undefined;
        if (!r || r.patientId !== p.id) { this.stand(p, b, 'choose'); break; }
        if (!sb || sb.st !== 'post' || !sb.at) { // staff left for a moment (its item moved): wait, but not for ever
          this.stop(p, b);
          if (++b.timer > 40 * T) { this.detach(p, b); this.stand(p, b, 'choose'); }
          break;
        }
        if (!b.treating) { b.treating = true; b.timer = Math.round((isDesk(r) ? REGISTER_TIME : ROOMS[r.type].treat) / this.pace(this.byId.get(r.staffId!)!) * T); if (!isDesk(r)) this.events.push({ type: 'treatmentStart', roomId: r.id, personId: p.id }); break; }
        if (--b.timer <= 0) this.finish(p, b, r);
        break;
      }
      case 'cheer': case 'sulk': if (--b.timer <= 0) this.enter(p, b, 'out'); break;
      case 'out': if (still || b.walked > 300 * T) this.remove(p); break;
      case 'idle': {
        const r = p.energy < 0.5 ? this.roomFor(p, 'staffroom', 'staff') : null;
        if (r) { this.use(p, b, r, 'toRest'); break; }
        // back from a break: whoever stood in at the place the player chose makes way
        const own = (t + p.id) % 10 ? undefined : this.byStation(b.home), sub = own?.staffId;
        if (own && sub !== null && sub !== undefined && own.patientId === null && this.brains.get(sub)!.home !== b.home && this.canSend(p, own).ok) { this.stand(p, b, this.assign(p, b, own)); break; }
        p.energy = Math.min(1, p.energy + 1 / (600 * T));
        if (still && --b.timer <= 0) this.stroll(p, b);
        break;
      }
      case 'loo': if (--b.timer <= 0) this.fromToilet(p, b); break;
      case 'sooty': if (--b.timer <= 0) this.enter(p, b, 'line'); break;
      case 'rest': p.energy = Math.min(1, p.energy + 1 / (ROOMS.staffroom.treat * T)); if (++b.timer > 6 * T && p.energy >= 1) this.free(p); break;
      case 'learn':
        p.learned += 1 / (ROOMS.training.treat * p.skill * T);
        if (p.learned < 1 && p.skill < 3) break;
        p.learned = 0;
        if (p.skill < 3) { p.skill++; this.events.push({ type: 'trained', personId: p.id }); }
        this.free(p);
        break;
      case 'toJob': {
        const r = this.station(p) as Room | undefined;
        if (!r) { this.enter(p, b, 'idle'); break; }
        if (!still || r.patientId !== null) break; // waits at the door until the patient is done
        if (r.staffId !== null) this.free(this.byId.get(r.staffId)!); // the machine is his for a moment
        this.enter(p, b, 'toFix');
        break;
      }
      case 'fix': {
        this.tire(p, TIRE);
        if (--b.timer > 0) break;
        const r = this.station(p) as Room; r.wear = 0; r.broken = false;
        if (this.state.repairs) this.state.repairs = this.state.repairs.filter((id) => id !== r.id);
        this.events.push({ type: 'repaired', roomId: r.id });
        this.free(p);
        break;
      }
      case 'tour': this.enter(p, b, 'tour'); break;
      case 'toLook': if (still) this.enter(p, b, 'look'); break;
      case 'look': {
        const r = this.station(p) as Room | undefined, h = this.state.happening;
        if (!r || h?.kind !== 'vip') { this.enter(p, b, 'tour'); break; }
        const f = this.fronts.get(r.id)!, side = r.door.side, c = { x: r.rect.x + r.rect.w / 2, z: r.rect.z + r.rect.d / 2 };
        this.face(p, side === 'n' || side === 's' ? Math.atan2(0, c.z - f.z) : Math.atan2(c.x - f.x, 0), 0.4);
        // a nice room is whole, and somebody is there for the people who wait
        const bad: Why | null = r.broken ? 'broken' : r.wear >= WEAR.smokes ? 'smoke' : roleOf(r) !== null && r.staffId === null && r.queue.length ? 'noStaff' : r.queue.length >= 8 ? 'queue' : null, nice = bad === null;
        p.mood = nice ? 'happy' : 'sad'; if (bad) blame((p.upset ??= []), bad, r.type, 1);
        if (--b.timer <= 0) { if (nice) b.good++; h.done++; this.enter(p, b, 'tour'); }
        break;
      }
      case 'post': {
        const q = this.station(p), at = q && q.patientId !== null ? this.brains.get(q.patientId) : undefined, lab = !!q && !isDesk(q) && q.type === 'research';
        this.tire(p, (at?.treating || lab ? TIRE : TIRE_IDLE) * (q && isDesk(q) ? 2 : 1));
        if (q?.patientId === null && p.energy < TIRED.at) { const r = this.roomFor(p, 'staffroom', 'staff'); if (r) { this.use(p, b, r, 'toRest'); break; } }
        if (lab) this.discover(p);
        const r = q; b.timer = !r || r.patientId !== null || r.queue.length ? 0 : b.timer + 1; break; } // time without work
    }
  }
  /** One step of the visit is done: pay for it and go on to the next. */
  private finish(p: Person, b: Brain, r: Station) {
    const s = this.state, stage = isDesk(r) ? null : ROOMS[r.type].stage, cured = stage === 'treat', by = r.staffId === null ? undefined : this.byId.get(r.staffId);
    this.stop(p, b); p.patience = 1; delete p.upset;
    if (!isDesk(r) && this.wears() && wearsOut(r.type)) {
      const was = r.wear; r.wear = Math.min(1, was + SKILL.wear[(by?.skill ?? 1) - 1]);
      if (r.wear > 0.999) { this.blowUp(p, b, r); return; }
      if (was < WEAR.smokes && r.wear >= WEAR.smokes) this.events.push({ type: 'smoking', roomId: r.id });
    }
    p.stage = isDesk(r) ? 'diagnose' : cured ? 'done' : stage === 'diagnose' && this.needsScan(by?.skill ?? 1) ? 'scan' : 'treat';
    if (p.stage !== 'scan') this.events.push({ type: isDesk(r) ? 'registered' : cured ? 'cured' : 'diagnosed', personId: p.id });
    if (!isDesk(r) && s.money !== null) { const amount = ROOMS[r.type].fee; s.money += amount; this.events.push({ type: 'paid', personId: p.id, amount }); }
    if (cured) {
      p.mood = 'happy'; s.stats.cured++; this.esteem(REPUTATION.cured); delete p.sooty;
      s.stats.byIllness[p.look as Illness] = (s.stats.byIllness[p.look as Illness] ?? 0) + 1;
      if (p.urgent && s.happening) s.happening.done++;
    }
    this.stand(p, b, cured ? 'cheer' : 'choose');
  }
  private wears(): boolean { return !this.state.calm && (!this.state.level || !!levelOf(this.state)?.wear); }
  /** Before there is a scanner only a few ask for it, as a hint. */
  private needsScan(skill: number): boolean {
    const s = this.state;
    if (!has(s.unlocked, 'scanner')) return false;
    return this.random() < (s.rooms.some((r) => r.type === 'scanner') ? SKILL.scan[skill - 1] : s.stats.cured < 10 ? 0 : 0.08);
  }
  /** Bang! Soot, laughter, and back to the head of the line until it is repaired. */
  private blowUp(p: Person, b: Brain, r: Room) {
    r.wear = 1; r.broken = true; this.events.push({ type: 'broke', roomId: r.id });
    this.detach(p, b); this.join(p, r); r.queue.unshift(p.id); p.sooty = true; p.mood = 'happy'; p.thought = 'star';
    this.stand(p, b, 'sooty');
    if (r.staffId !== null) this.free(this.byId.get(r.staffId)!);
  }
  /** Off to the toilet if it is time and there is one free. The place in the line is kept. */
  private toilet(p: Person, b: Brain, r: Station): boolean {
    if (b.need < 0 || isDesk(r)) return false;
    if (b.need > 0) { b.need--; return false; }
    if ((this.state.tick + p.id) % 10 || (r.queue[0] === p.id && r.staffId !== null)) return false;
    const t = this.roomFor(p, 'toilet', 'patient');
    if (!t) return false;
    b.back = idOf(r); b.list = r.queue.slice(0, r.queue.indexOf(p.id));
    this.use(p, b, t, 'toLoo');
    return true;
  }
  private fromToilet(p: Person, b: Brain) {
    const r = this.byStation(b.back), before = b.list;
    b.need = -1; b.back = null; b.list = [];
    this.detach(p, b);
    if (!r) { this.stand(p, b, 'choose'); return; }
    r.queue.splice(r.queue.reduce((n, id, k) => (before.includes(id) ? k + 1 : n), 0), 0, p.id); this.join(p, r);
    this.stand(p, b, 'line');
  }
  /** One tick in the ideas lab. With nothing left to find, good ideas make the hospital known. */
  private discover(p: Person) {
    const s = this.state, q = s.research, step = this.pace(p) / (RESEARCH_TIME * T);
    q.current ??= this.ideas()[0] ?? null;
    if (!q.current) { if (s.tick % (60 * T) === 0) this.esteem(1); return; }
    q.progress = Math.min(1, q.progress + step);
    if (q.progress < 1) return;
    s.unlocked.push(q.current); this.events.push({ type: 'researched', room: q.current });
    s.research = { current: this.ideas()[0] ?? null, progress: 0 };
  }
  /** Remembers what the lost patience is due to, for the card of this person. */
  private grumble(p: Person, b: Brain, much: number) {
    const s = this.state, r = this.station(p), list = (p.upset ??= []);
    if (b.need === 0) { blame(list, s.rooms.some((q) => q.type === 'toilet') ? 'toiletFull' : 'noToilet', null, much * 0.4); much *= 0.6; } // as much as it speeds things up in lose()
    if (!r) {
      if (p.stage === 'register') { blame(list, s.desks.length ? 'noStaff' : 'noDesk', 'desk', much); return; }
      const fit = ALL_ROOMS.filter((t) => ROOMS[t].stage === p.stage && (p.stage !== 'treat' || has(ROOMS[t].cures, p.look as Illness)));
      fit.sort((x, y) => +has(s.unlocked, y) - +has(s.unlocked, x) || ROOMS[x].cures.length - ROOMS[y].cures.length);
      blame(list, 'noRoom', fit[0] ?? null, much); return;
    }
    if (!isDesk(r) && b.st === 'line' && r.queue[0] !== p.id) { const more = 1 - STAND_PATIENCE / SIT_PATIENCE; blame(list, 'noSeat', null, much * more); much *= 1 - more; }
    blame(list, !isDesk(r) && r.broken ? 'broken' : r.staffId === null ? 'noStaff' : 'queue', isDesk(r) ? 'desk' : r.type, much);
  }
  private lose(p: Person, b: Brain, seconds: number): boolean {
    if (this.state.calm) return false;
    if (b.need === 0) seconds *= 0.6;
    if (p.urgent && this.state.happening?.kind === 'emergency') seconds *= 1.7;
    this.grumble(p, b, 1 / (seconds * T));
    p.patience = Math.max(0, p.patience - 1 / (seconds * T));
    if (p.patience > 0) return false;
    this.state.stats.leftAngry++; this.esteem(this.state.reputation < 20 ? REPUTATION.angry / 2 : REPUTATION.angry); // a level is hard to lose
    this.events.push({ type: 'leftAngry', personId: p.id });
    this.detach(p, b); p.mood = 'sad'; p.urgent = false;
    this.stand(p, b, 'sulk');
    return true;
  }
  /** Change to a clearly shorter queue, e.g. at a newly built room. */
  private switchRoom(p: Person, b: Brain, r: Station): boolean {
    const n = this.pick(p), mine = r.queue.indexOf(p.id) + (r.staffId === null ? 4 : 0);
    if (!n || n === r || n.staffId === null || n.queue.length + 3 > mine) return false;
    this.detach(p, b); this.stand(p, b, 'choose');
    return true;
  }

  // ------------------------------------------------------------ movement

  private advance(p: Person, b: Brain) {
    const g = this.grid;
    let wx = b.path[b.pi], wz = b.path[b.pi + 1], last = b.pi + 2 >= b.path.length;
    const v = b.speed * (hurryLeft(this.state) ? HURRY : 1);
    // go round corners early once the next leg is open
    if (!last && (this.state.tick + p.id) % 3 === 0 && g.los(p.x, p.z, b.path[b.pi + 2], b.path[b.pi + 3], BODY + 0.03, false, true)) {
      b.pi += 2; wx = b.path[b.pi]; wz = b.path[b.pi + 1]; last = b.pi + 2 >= b.path.length;
    }
    let dx = wx - p.x, dz = wz - p.z, dist = Math.hypot(dx, dz);
    if (dist <= v) {
      if (last) { if (g.clear(wx, wz)) { p.x = wx; p.z = wz; } b.mode = 'still'; b.path = []; return; }
      b.pi += 2;
      if (dist < 1e-6) return;
    }
    dx /= dist; dz /= dist;
    // neighbours: sidestep, keep right, ease off behind someone slower
    let side = 0, slow = 1;
    const cx = Math.floor(p.x), cz = Math.floor(p.z), rx = -dz, rz = dx;
    for (let z = Math.max(0, cz - 1); z <= Math.min(g.d - 1, cz + 1); z++) for (let x = Math.max(0, cx - 1); x <= Math.min(g.w - 1, cx + 1); x++) {
      for (let k = this.head[z * g.w + x] - 1; k >= 0; k = this.link[k] - 1) {
        const q = this.state.people[k];
        if (!q || q === p) continue;
        const ox = q.x - p.x, oz = q.z - p.z, d = Math.hypot(ox, oz);
        if (d > 1.05) continue;
        const ahead = d > 1e-6 ? (ox * dx + oz * dz) / d : 0;
        if (ahead < -0.4) continue;
        const lat = ox * rx + oz * rz, f = (1.05 - d) / 0.6;
        const sameWay = Math.sin(q.yaw) * dx + Math.cos(q.yaw) * dz > 0.5;
        side += (Math.abs(lat) < 0.12 ? 1 : lat > 0 ? -1 : 1) * f;
        if (ahead > 0.6 && d < 0.8 && sameWay && k !== undefined && this.brains.get(q.id)!.mode === 'walk') slow = Math.min(slow, q.id < p.id ? 0.45 : 0.8);
      }
    }
    const ease = last ? Math.min(1, dist) : 1;
    side = Math.max(-0.8, Math.min(0.8, side)) * ease;
    const fwd = Math.sqrt(1 - side * side) * slow, step = Math.min(v, dist);
    const mx = (dx * fwd + rx * side) * step, mz = (dz * fwd + rz * side) * step;
    const ox = p.x, oz = p.z;
    // never sidestep to where the way point is out of sight: that is how people get caught on corners
    if (g.clear(ox + mx, oz + mz) && (side === 0 || dist <= v || g.los(ox + mx, oz + mz, wx, wz, BODY))) { p.x += mx; p.z += mz; }
    else {
      // drop the sidestep, then slide along one axis
      if (g.clear(ox + dx * step * slow, oz + dz * step * slow)) { p.x += dx * step * slow; p.z += dz * step * slow; }
      else {
        b.repath = true;
        if (Math.abs(dx) > 0.05 && g.clear(ox + Math.sign(dx) * Math.min(step, Math.abs(wx - ox)), oz)) p.x += Math.sign(dx) * Math.min(step, Math.abs(wx - ox));
        else if (Math.abs(dz) > 0.05 && g.clear(ox, oz + Math.sign(dz) * Math.min(step, Math.abs(wz - oz)))) p.z += Math.sign(dz) * Math.min(step, Math.abs(wz - oz));
      }
    }
    const hx = p.x - ox, hz = p.z - oz;
    if (hx * hx + hz * hz > 1e-4) this.face(p, Math.atan2(dx * 0.6 * v + hx, dz * 0.6 * v + hz), 0.5);
  }
  private face(p: Person, yaw: number, max: number) { const d = turn(p.yaw, yaw); p.yaw += Math.max(-max, Math.min(max, d)); }

  private slideOn(p: Person, b: Brain) {
    const s = b.slide!, k = ++s.t / s.n, e = k * k * (3 - 2 * k), dist = Math.hypot(s.x - s.x0, s.z - s.z0);
    p.x = s.x0 + (s.x - s.x0) * k; p.z = s.z0 + (s.z - s.z0) * k; p.y = s.y0 + (s.y - s.y0) * e;
    const settle = s.n - s.t < 5;
    if (dist > 1 && !settle) { this.face(p, Math.atan2(s.x - s.x0, s.z - s.z0), 0.7); p.clip = 'Walking_A'; }
    else { this.face(p, s.yaw, 0.8); p.clip = s.into ? (s.clip === 'Sit_Chair_Idle' ? s.clip : 'Idle') : s.clip; }
    if (s.t < s.n) return;
    p.x = s.x; p.y = s.y; p.z = s.z;
    p.yaw += turn(p.yaw, s.yaw);
    const at = s.into;
    this.enter(p, b, s.next);
    b.at = at && b.item !== null && !!BACK[b.st];
  }

  private watch(p: Person, b: Brain) {
    b.walked++;
    if (++b.wt < 5 * T) return;
    const moved = Math.hypot(p.x - b.wx, p.z - b.wz);
    b.wt = 0; b.wx = p.x; b.wz = p.z;
    if (moved > 0.6 && b.walked < 180 * T) { b.stuck = 0; return; }
    if (Math.hypot(p.x - b.gx, p.z - b.gz) < 0.6 && this.grid.clear(b.gx, b.gz) && this.grid.los(p.x, p.z, b.gx, b.gz, BODY)) { this.glide(p, b, b.gx, 0, b.gz, p.yaw, b.st, false, 'Walking_A'); return; }
    this.debug.watchdog++;
    if (++b.stuck === 1) { b.repath = true; return; }
    if (b.stuck > 4) { this.enter(p, b, b.st); return; }
    // carried one step along a way known to be open
    const path = this.grid.path(p.x, p.z, b.gx, b.gz);
    if (!path) { this.enter(p, b, b.st); return; }
    const d = Math.hypot(path[0] - p.x, path[1] - p.z), k = Math.min(1, 1 / Math.max(d, 1e-6)), x = p.x + (path[0] - p.x) * k, z = p.z + (path[1] - p.z) * k;
    if (this.grid.clear(x, z)) { const stuck = b.stuck; this.glide(p, b, x, 0, z, p.yaw, b.st, false, 'Walking_A'); b.stuck = stuck; }
  }

  /** Rooms and desks: staff them, call patients, hand out places in line. */
  private runRooms() {
    const s = this.state, all = this.stations(), held = new Set<number>();
    for (const p of s.people) if (p.role === 'handyman' && p.roomId !== null) { const b = this.brains.get(p.id)!, st = stOf(b); if (st === 'toFix' || st === 'fix' || (st === 'toJob' && b.mode === 'still')) held.add(p.roomId); }
    if (s.tick % 5 === 0) this.sendHandymen();
    const shut = (r: Station) => !isDesk(r) && (r.broken || held.has(r.id)), open = all.filter((r) => r.staffId === null && roleOf(r) !== null && !shut(r));
    if (open.length) {
      const staff = s.people.filter((p) => p.kind === 'staff');
      for (const r of open.sort((a, b) => b.queue.length - a.queue.length)) { // most people waiting first
        const f = this.fronts.get(idOf(r))!;
        let best: Person | null = null, bd = Infinity;
        for (const p of staff) if (p.role === roleOf(r)) {
          const b = this.brains.get(p.id)!, own = this.station(p);
          if (b.mode === 'slide') continue;
          // whoever has had nothing to do for a while leaves an empty room for one where people wait
          const spare = b.st === 'post' && r.queue.length > 0 && b.timer > SPARE && own?.patientId === null && !own.queue.length && b.home !== idOf(own);
          const home = b.home === idOf(r), back = home && b.st === 'post' && own?.patientId === null;
          if (b.st !== 'idle' && !spare && !back) continue;
          // sent somewhere else by hand, and that place is free: it comes first
          if (!home && b.st === 'idle' && b.home !== null && open.some((q) => idOf(q) === b.home && q.staffId === null)) continue;
          if (b.st === 'idle' && this.wantsRest(p)) continue;
          const d = Math.hypot(p.x - f.x, p.z - f.z) + (spare ? 1000 : 0) - (home ? 5000 : 0);
          if (d < bd) { bd = d; best = p; }
        }
        if (best) { const b = this.brains.get(best.id)!; this.detach(best, b); r.staffId = best.id; this.join(best, r); this.stand(best, b, 'toPost'); }
      }
    }
    for (const r of all) {
      const sb = r.staffId === null ? undefined : this.brains.get(r.staffId);
      if (sb?.st === 'post' && sb.at && r.patientId === null && r.queue.length && !shut(r) && !this.wantsRest(this.byId.get(r.staffId!)!)) {
        const id = r.queue.shift()!, p = this.byId.get(id)!, b = this.brains.get(id)!;
        r.patientId = id; b.slot = -1; b.inLine = false;
        this.stand(p, b, 'toSpot');
      }
      const line = this.lines.get(idOf(r))!, f = this.fronts.get(idOf(r))!;
      let k = 0;
      for (const id of r.queue) {
        const b = this.brains.get(id)!, p = this.byId.get(id)!;
        if (b.st !== 'line' || b.mode === 'slide') continue;
        const n = k++;
        if (n >= line.length) {
          if (b.slot !== LINE_MAX) { b.slot = LINE_MAX; b.inLine = false; p.activity = 'queueing'; this.stroll(p, b); }
          continue;
        }
        if (b.slot !== n) {
          // after a layout change the place may well be the same as before
          const same = b.slot < 0 && (b.mode === 'walk' ? b.gx === line[n][0] && b.gz === line[n][1] : p.x === line[n][0] && p.z === line[n][1]);
          b.slot = n;
          if (!same) this.walk(p, b, line[n][0], line[n][1]);
        }
        else if (b.mode === 'still') {
          b.inLine = true; p.activity = 'queueing';
          const [x, z] = n ? line[n - 1] : [f.ax, f.az];
          this.face(p, Math.atan2(x - p.x, z - p.z), 0.4);
        }
      }
    }
  }
  /** Machines to look after: first what the player asked for, then the broken, then the most worn. */
  private sendHandymen() {
    const s = this.state, idle = s.people.filter((p) => p.role === 'handyman' && this.brains.get(p.id)!.st === 'idle' && this.brains.get(p.id)!.mode !== 'slide' && !this.wantsRest(p));
    if (!idle.length) return;
    const rank = (r: Room) => { const k = s.repairs?.indexOf(r.id) ?? -1; return k >= 0 ? 1000 - k : r.broken ? 10 : r.wear; };
    const jobs = s.rooms.filter((r) => wearsOut(r.type) && rank(r) >= WEAR.repairAt && !this.fixer(r)).sort((a, b) => rank(b) - rank(a));
    for (const r of jobs) {
      const f = this.fronts.get(r.id)!; let best = -1, bd = Infinity;
      idle.forEach((p, k) => { const d = Math.hypot(p.x - f.x, p.z - f.z); if (d < bd) { bd = d; best = k; } });
      if (best < 0) return;
      const [p] = idle.splice(best, 1), b = this.brains.get(p.id)!;
      this.detach(p, b); this.join(p, r); this.stand(p, b, 'toJob');
    }
  }
  /** Last line of defence: lists and people must agree. */
  private audit() {
    const doing = (id: number | null, sts: St[], r: Station) => {
      const b = id === null ? undefined : this.brains.get(id);
      return !!b && this.station(this.byId.get(id!)) === r && (sts.includes(b.st) || (!!b.slide && sts.includes(b.slide.next)));
    };
    for (const r of this.stations()) {
      if (r.patientId !== null && !doing(r.patientId, ['toSpot', 'onSpot', 'cheer', 'choose'], r)) { r.patientId = null; this.debug.repaired++; }
      if (r.staffId !== null && !doing(r.staffId, ['toPost', 'post'], r)) { r.staffId = null; this.debug.repaired++; }
      const q = r.queue.filter((id) => doing(id, WAITING, r));
      if (q.length !== r.queue.length) { r.queue.splice(0, r.queue.length, ...q); this.debug.repaired++; }
      if (isDesk(r)) continue;
      const u = r.users.filter((id) => doing(id, AS_USER, r));
      if (u.length !== r.users.length) { r.users.splice(0, r.users.length, ...u); this.debug.repaired++; }
    }
    for (const p of [...this.state.people]) {
      const b = this.brains.get(p.id)!, r = this.station(p);
      if (b.mode === 'slide') continue;
      if (has(WAITING, b.st) ? !r?.queue.includes(p.id) : has(AS_USER, b.st) ? !r || isDesk(r) || !r.users.includes(p.id) : has(AS_FIXER, b.st) ? !r : has<St>(['toSpot', 'onSpot'], b.st) ? r?.patientId !== p.id : has<St>(['toPost', 'post'], b.st) ? r?.staffId !== p.id : false) {
        this.debug.repaired++; this.stand(p, b, p.kind === 'staff' ? 'idle' : 'choose');
      }
    }
  }

  private show(p: Person, b: Brain) {
    const t = this.state.tick;
    if (b.mode === 'walk') p.clip = b.path.length ? 'Walking_A' : 'Idle';
    else if (b.mode === 'still') {
      p.clip = 'Idle';
      if (b.st === 'cheer' || b.st === 'sooty') p.clip = 'Cheer';
      else if (b.st === 'sulk') p.clip = 'Hit_A';
      else if (b.at) {
        const s = this.worldSpot(b);
        const busy = b.st !== 'post' || this.brains.get(this.station(p)?.patientId ?? -1)?.treating || this.inLab(p);
        if (s && (busy || s.clip === 'Sit_Chair_Idle')) p.clip = s.clip;
      }
    }
    // bubbles come and go, so that a crowd does not become a wall of icons
    const blink = (t + p.id * 37) % 120 < 45, st = stOf(b);
    if (p.kind === 'staff') {
      const tired = p.energy < TIRED.at;
      p.mood = tired && st !== 'rest' ? 'sad' : has<St>(['post', 'rest', 'learn', 'fix'], b.st) ? 'happy' : 'neutral';
      p.thought = has(AS_FIXER, st) ? (st === 'fix' && !blink ? null : 'wrench') : !blink ? null : st === 'rest' || st === 'toRest' || tired ? 'sleep' : st === 'learn' || st === 'toLearn' ? 'book'
        : st !== 'post' || p.roomId === null ? null : this.inLab(p) ? 'idea' : this.brains.get(this.station(p)?.patientId ?? -1)?.treating ? 'pill' : null;
      return;
    }
    if (p.kind === 'vip') { p.thought = st === 'look' ? (p.mood === 'happy' ? 'star' : 'question') : st === 'cheer' || (st === 'out' && p.mood === 'happy' && blink) ? 'heart' : st === 'sulk' ? 'clock' : null; return; }
    if (st === 'sooty') { p.mood = 'happy'; p.thought = 'star'; return; }
    if (has<St>(['cheer', 'out', 'sulk'], st)) {
      p.thought = p.mood === 'happy' ? (st === 'cheer' ? 'star' : blink ? 'heart' : null) : st === 'sulk' || blink ? 'clock' : null;
      return;
    }
    p.mood = p.patience < 0.35 ? 'sad' : p.sooty ? 'happy' : 'neutral';
    const ill = thoughtOf(p.look);
    p.thought = st === 'toLoo' || st === 'loo' ? 'toilet' : st === 'lost' ? (!blink ? 'question' : p.stage === 'treat' ? ill : p.stage === 'scan' ? 'scan' : 'question')
      : st === 'onSpot' ? (blink ? (p.stage === 'treat' ? 'pill' : p.stage === 'scan' ? 'scan' : ill) : null) : !blink ? null : b.need === 0 ? 'toilet' : p.patience < 0.6 ? 'clock' : p.stage === 'scan' ? 'scan' : ill;
  }
  private inLab(p: Person): boolean { return p.role === 'doctor' && p.roomId !== null && this.brains.get(p.id)!.st === 'post' && (this.station(p) as Room).type === 'research'; }

  /** Wages once a minute. They stop at an empty till, and whoever has no way to earn gets a gift: a child can always go on. */
  private accounts() {
    const s = this.state, staff = s.people.filter((p) => p.kind === 'staff' && p.activity !== 'leaving');
    if (s.tick % (60 * T) === 0) {
      const amount = Math.min(s.money!, staff.reduce((n, p) => n + HIRE[p.role!].wage, 0));
      if (amount > 0) { this.pay(amount); this.events.push({ type: 'wages', amount }); }
    }
    if (s.tick % (10 * T) === 0) {
      const roles = new Set(staff.map((p) => p.role!)), cures = s.rooms.filter((r) => ROOMS[r.type].stage === 'treat');
      const stuck = cures.length > 0 && cures.every((r) => r.broken) && !roles.has('handyman'); // nobody to repair the only machine
      const need = helpFor(s.desks.length > 0, new Set(s.rooms.map((r) => r.type)), roles, s.unlocked) + (stuck ? HIRE.handyman.price : 0);
      if (s.money! < need) { this.events.push({ type: 'help', amount: need - s.money! }); s.money = need; }
    }
  }
  /** Can somebody be seen from the door to the cure? */
  private open(): boolean {
    const { desks, rooms } = this.state, on = (stage: string) => rooms.some((r) => r.staffId !== null && ROOMS[r.type].stage === stage);
    return desks.some((q) => q.staffId !== null) && on('diagnose') && on('treat');
  }
  /** Patients per minute now: a level waits for a working hospital, and a good name brings more people. */
  private rate(): number {
    const s = this.state;
    if (s.calm && s.people.reduce((n, p) => n + +(p.kind === 'patient' && p.stage !== 'done'), 0) >= CALM_CROWD) return 0;
    return s.level && (s.level.result === 'lost' || !this.open()) ? 0 : s.arrivalRate * (0.5 + s.reputation / 100);
  }
  /** Illnesses that may turn up: those with a room open to the player. */
  private about(): Illness[] { const s = this.state; return (levelOf(s)?.illnesses ?? ALL_ILLNESSES).filter((l) => s.unlocked.some((t) => has(ROOMS[t].cures, l))); }
  /** The first patients all have something that can be cured here; later a few come with other things, as a hint. */
  private illness(): Illness {
    const s = this.state, x = this.random(), here = this.about(), can = here.filter((l) => s.rooms.some((r) => has(ROOMS[r.type].cures, l))), not = here.filter((l) => !can.includes(l));
    if (!can.length || !not.length) return here[Math.floor(x * here.length)];
    const odd = s.stats.cured < 10 ? 0 : 0.1;
    return x < odd ? not[Math.floor(x / odd * not.length)] : can[Math.floor((x - odd) / (1 - odd) * can.length)];
  }

  // ------------------------------------------------------------ happenings

  /** Somebody of the emergency or epidemic comes in. */
  private comes(look: Illness, stage: 'register' | 'treat') {
    const p = this.spawn('patient', null, look); p.urgent = true; p.stage = stage; this.brains.get(p.id)!.need = -1;
    this.state.stats.arrived++; this.events.push({ type: 'arrived', personId: p.id });
  }
  /** Over, without a word: refused, lapsed or calm. */
  private close() {
    this.state.happening = null; this.more = 0; this.wait = Math.round((110 + 80 * this.random()) * T);
    for (const p of this.state.people) p.urgent = false;
  }
  private settle(won: boolean) {
    const s = this.state, h = s.happening!, amount = won ? h.reward : 0;
    this.close();
    if (won) { s.stats.handled = (s.stats.handled ?? 0) + 1; this.esteem(REPUTATION.happeningWon); if (s.money !== null) s.money += amount; }
    else s.reputation = Math.min(s.reputation, Math.max(s.reputation + REPUTATION.happeningLost, (levelOf(s)?.loseAt ?? 0) + 5)); // never the end of a level
    this.events.push({ type: 'happening', what: won ? 'won' : 'lost', kind: h.kind, amount });
  }
  private verdict(p: Person, b: Brain) {
    const h = this.state.happening!, won = h.done > 0 && b.good * 2 > h.done;
    this.settle(won); p.mood = won ? 'happy' : 'sad';
    this.enter(p, b, won ? 'cheer' : 'sulk');
  }
  /** One special thing at a time, a few minutes apart, and only in a hospital at work. */
  private happen() {
    const s = this.state, h = s.happening;
    if (!h) {
      const kinds: HappeningKind[] = levelOf(s)?.happenings ?? ['emergency', 'vip', 'epidemic'];
      if (s.calm || !kinds.length || s.level?.result === 'lost' || !this.open() || --this.wait > 0) return;
      const kind = kinds[(this.turn = (this.turn + 1) % kinds.length)], fame = Math.floor(s.reputation / 25), t = s.tick;
      if (kind === 'vip') {
        const need = Math.min(VIP_ROOMS, s.rooms.length), reward = 800;
        this.spawn('vip', null, 'vip');
        s.happening = { kind, phase: 'running', illness: null, need, done: 0, until: t + 240 * T, reward };
        this.events.push({ type: 'happening', what: 'started', kind, amount: reward });
        return;
      }
      const can = this.about().filter((l) => s.rooms.some((r) => !r.broken && r.staffId !== null && has(ROOMS[r.type].cures, l)));
      if (!can.length) { this.wait = 30 * T; return; }
      const illness = can[Math.floor(this.random() * can.length)], need = (kind === 'emergency' ? 3 : 5) + fame, reward = need * (kind === 'emergency' ? 150 : 80);
      s.happening = { kind, phase: kind === 'emergency' ? 'offered' : 'running', illness, need, done: 0, until: t + (kind === 'emergency' ? OFFER_TIME : 330) * T, reward };
      if (kind === 'epidemic') this.more = need + 3;
      this.events.push({ type: 'happening', what: kind === 'emergency' ? 'offered' : 'started', kind, amount: reward });
      return;
    }
    if (h.phase === 'offered') { if (s.tick >= h.until) this.close(); return; }
    if (h.kind === 'vip') {
      if (s.tick < h.until) return;
      const p = s.people.find((q) => q.kind === 'vip' && !has<St>(['cheer', 'sulk', 'out'], stOf(this.brains.get(q.id)!)));
      if (p) { this.detach(p, this.brains.get(p.id)!); this.verdict(p, this.brains.get(p.id)!); } else this.settle(false);
      return;
    }
    if (this.more > 0 && s.tick % 40 === 0) { this.more--; this.comes(h.illness!, 'register'); }
    if (h.done >= h.need) { this.settle(true); return; }
    if (s.tick >= h.until || h.done + this.more + s.people.reduce((n, p) => n + +(p.urgent && p.stage !== 'done'), 0) < h.need) this.settle(false);
  }

  /** The endless game goes on: a gift, a new goal, more people. */
  private nextRound(round: number) {
    const s = this.state, amount = s.money === null ? 0 : roundGift(round);
    s.level!.round = round; s.level!.base = { cured: s.stats.cured, handled: s.stats.handled ?? 0, byIllness: { ...s.stats.byIllness } };
    s.arrivalRate = endlessRound(round).arrivals; if (s.money !== null) s.money += amount;
    this.events.push({ type: 'round', round, amount });
  }
  private judge() {
    const s = this.state, l = s.level, def = levelOf(s);
    if (!l || !def || l.result !== 'playing') return;
    if (!s.calm && s.reputation <= def.loseAt) { l.result = 'lost'; this.events.push({ type: 'levelLost' }); }
    else if (progress(s, goalOf(s, def)) >= goalOf(s, def).n) {
      if (l.round) { this.nextRound(l.round + 1); return; }
      const minutes = (s.tick - l.since) / (60 * T);
      l.result = 'won'; l.stars = minutes <= def.stars[0] ? 3 : minutes <= def.stars[1] ? 2 : 1; this.events.push({ type: 'levelWon' });
    }
  }

  tick(): void {
    const s = this.state, g = this.grid;
    s.tick++;
    const rate = this.rate();
    if (rate > 0) {
      this.arrival -= rate / (60 * T);
      while (this.arrival <= 0) {
        this.arrival += 0.5 + this.random();
        if (s.people.length < MAX_PATIENTS) { const p = this.spawn('patient', null, this.illness()); s.stats.arrived++; this.events.push({ type: 'arrived', personId: p.id }); }
      }
    }
    this.happen();
    const people = s.people;
    for (const p of people) { p.yaw += turn(0, p.yaw) - p.yaw; p.px = p.x; p.py = p.y; p.pz = p.z; p.pyaw = p.yaw; }
    this.budget = REPATHS_PER_TICK;
    if (s.tick % 50 === 0) this.audit();
    if (s.money !== null) this.accounts();
    this.runRooms();
    for (const p of [...people]) { const b = this.brains.get(p.id)!; if (b.mode !== 'slide') this.think(p, b); }
    // neighbour lists: head/link hold index + 1
    this.head.fill(0);
    if (this.link.length < people.length) this.link = new Int32Array(people.length * 2);
    for (let i = 0; i < people.length; i++) { const c = g.cell(people[i].x, people[i].z); this.link[i] = this.head[c]; this.head[c] = i + 1; }
    for (let i = 0, n = people.length; i < n && this.budget > 0; i++) {
      const p = people[(i + s.tick * 31) % n], b = this.brains.get(p.id)!;
      if (b.mode !== 'walk' || !b.repath) continue;
      this.findWay(p, b);
      if (b.repath) { b.path = []; b.pi = 0; if (b.wt > 20) this.enter(p, b, b.st); } // goal gone: think again
    }
    for (const p of people) {
      const b = this.brains.get(p.id)!;
      if (b.mode === 'slide') { this.slideOn(p, b); if (b.mode !== 'slide') this.show(p, b); continue; }
      if (b.mode === 'walk') {
        if (b.path.length) this.advance(p, b);
        if (b.mode === 'walk') this.watch(p, b);
      }
      this.show(p, b);
    }
    this.judge();
    this.budget = 0;
  }

  // ------------------------------------------------------------ saving

  save(): string { return JSON.stringify({ format: 'themehospital', version: 2, state: this.state, engine: { phase: 3, arrival: this.arrival, wait: this.wait, turn: this.turn, more: this.more, brains: this.state.people.map((p) => this.brains.get(p.id)) } }); }

  static load(json: string): Sim {
    const bad = (why: string): never => { throw new Error(`Το αποθηκευμένο παιχνίδι δεν διαβάζεται (${why})`); };
    let d: any;
    try { d = JSON.parse(json); } catch { return bad('δεν είναι έγκυρο JSON'); }
    if (!d || d.format !== 'themehospital') return bad('δεν είναι αρχείο του παιχνιδιού');
    if (![1, 2].includes(d.version) || d.state?.version !== d.version) return bad(`άγνωστη έκδοση ${d.version}`);
    const s = d.state, e = d.engine, num = Number.isFinite, int = Number.isInteger;
    const need = (ok: unknown, why: string) => { if (!ok) bad(why); };
    need(e && Array.isArray(e.brains) && num(e.arrival), 'λείπουν στοιχεία');
    need([s.tick, s.seed, s.nextId, s.layoutRev, s.rng].every(int) && num(s.arrivalRate) && s.arrivalRate >= 0 && s.arrivalRate <= 600, 'αριθμοί');
    need(goodResting(s), 'δυνάμεις');
    need(s.stats && [s.stats.arrived, s.stats.cured, s.stats.leftAngry].every(int), 'στατιστικά');
    if (s.money === undefined) s.money = START_MONEY; // saved before there was money
    need(s.money === null || (int(s.money) && s.money >= 0), 'χρήματα');
    need([s.rooms, s.items, s.people].every(Array.isArray), 'λίστες');
    const old = e.phase === undefined || s.desks === undefined; // from before there was a reception
    if (old) {
      s.reputation ??= 50; s.level ??= null;
      s.desks = s.items.filter((i: Item) => i?.type === 'reception_desk').map((i: Item) => newDesk(i.id));
      s.people.forEach((p: Person, n: number) => {
        const st = e.brains[n]?.slide?.next ?? e.brains[n]?.st, type = s.rooms.find((r: Room) => r?.id === p?.roomId)?.type;
        if (p) { p.deskId = null; p.stage = p.kind === 'staff' ? null : ['cheer', 'sulk', 'out'].includes(st) ? 'done' : (ROOMS[type as RoomType]?.stage as Person['stage']) ?? 'register'; }
      });
    }
    if (d.version === 1) {
      s.version = 2; s.unlocked = [...(LEVELS.find((l) => l.id === s.level?.id)?.rooms ?? ALL_ROOMS)]; s.research = { current: null, progress: 0 }; s.happening = null; s.calm = false; s.stats.byIllness = {};
      if (s.level) s.level.stars = s.level.result === 'won' ? 1 : 0;
      for (const r of s.rooms) if (r) { r.users = []; r.wear = 0; r.broken = false; }
      for (const p of s.people) if (p) { p.skill = 1; p.learned = 0; p.energy = 1; p.urgent = false; }
    }
    for (const b of e.brains) if (b) { for (const [k, v] of Object.entries(FRESH)) b[k] ??= v; b.list ??= []; } // from before phase 3
    const list = (a: unknown, ok: readonly unknown[]) => Array.isArray(a) && a.every((v, n) => ok.includes(v) && a.indexOf(v) === n), unit = (v: unknown) => num(v) && (v as number) >= 0 && (v as number) <= 1;
    need(list(s.unlocked, ALL_ROOMS) && s.research && unit(s.research.progress) && (s.research.current === null || ALL_ROOMS.includes(s.research.current)) && typeof s.calm === 'boolean', 'έρευνα');
    need(s.stats.byIllness && Object.entries(s.stats.byIllness).every(([k, v]) => ALL_ILLNESSES.includes(k as Illness) && int(v)) && (s.stats.handled === undefined || int(s.stats.handled)), 'στατιστικά');
    const counted = (b: any) => b === undefined || (b && int(b.cured) && int(b.handled) && b.byIllness && Object.entries(b.byIllness).every(([k, v]) => ALL_ILLNESSES.includes(k as Illness) && int(v)));
    const h = s.happening;
    need(h === null || (h && ['emergency', 'epidemic', 'vip'].includes(h.kind) && ['offered', 'running'].includes(h.phase) && (h.kind === 'vip' ? h.illness === null : ALL_ILLNESSES.includes(h.illness)) && [h.need, h.done, h.until, h.reward].every(int)), 'συμβάν');
    need([e.wait, e.turn, e.more].every((v) => v === undefined || int(v)), 'συμβάν');
    need(num(s.reputation) && s.reputation >= 0 && s.reputation <= 100, 'φήμη');
    need(s.level === null || (s.level && findLevel(s.level.id) && (s.level.id === ENDLESS ? int(s.level.round) && s.level.round > 0 && s.level.result !== 'won' && counted(s.level.base) && [undefined, true].includes(s.level.eased) : s.level.round === undefined && s.level.base === undefined) && int(s.level.since) && ['playing', 'won', 'lost'].includes(s.level.result) && [0, 1, 2, 3].includes(s.level.stars)), 'πίστα');
    need(Array.isArray(s.desks) && s.desks.length === s.items.filter((i: Item) => i?.type === 'reception_desk').length && s.desks.every((q: Desk, n: number) => q && Array.isArray(q.queue) && s.items.some((i: Item) => i?.id === q.itemId && i.type === 'reception_desk') && s.desks.findIndex((o: Desk) => o?.itemId === q.itemId) === n), 'ρεσεψιόν');
    need(!L.checkMap(s.map), 'χάρτης');
    const ids = new Set<number>(), fresh = (id: unknown) => { const ok = int(id) && (id as number) > 0 && (id as number) < s.nextId && !ids.has(id as number); ids.add(id as number); return ok; };
    for (const r of s.rooms) need(r && fresh(r.id) && Array.isArray(r.queue) && Array.isArray(r.users) && unit(r.wear) && typeof r.broken === 'boolean', 'δωμάτιο');
    need(s.repairs === undefined || list(s.repairs, s.rooms.map((r: Room) => r.id)), 'επισκευές');
    for (const i of s.items) need(i && fresh(i.id) && (i.roomId === null || s.rooms.some((r: Room) => r.id === i.roomId)), 'αντικείμενο');
    const corridorItems: Item[] = [];
    s.rooms.forEach((r: Room, n: number) => { const c = L.checkNewRoom(s.map, s.rooms.slice(0, n), [], r.type, r.rect, r.door, s.items.filter((i: Item) => i.roomId === r.id)); need(c.ok, 'δωμάτιο'); });
    for (const i of s.items) if (i.roomId === null) { need(L.checkItem(s.map, s.rooms, corridorItems, i, null).ok, 'αντικείμενο'); corridorItems.push(i); }
    const people = new Map<number, Person>();
    for (const p of s.people) {
      need(p && fresh(p.id) && [p.x, p.y, p.z, p.yaw, p.px, p.py, p.pz, p.pyaw, p.patience].every(num) && ['patient', 'staff', 'vip'].includes(p.kind) && [1, 2, 3].includes(p.skill) && unit(p.learned) && unit(p.energy) && typeof p.urgent === 'boolean', 'άτομο');
      need(p.upset === undefined || (Array.isArray(p.upset) && p.upset.every((u: Upset) => u && WHYS.includes(u.why) && (u.at === null || u.at === 'desk' || ALL_ROOMS.includes(u.at)) && num(u.much) && u.much >= 0)), 'διάθεση');
      need(p.kind === 'staff' ? Object.hasOwn(HIRE, p.role) && p.stage === null : p.kind === 'vip' ? p.look === 'vip' && p.stage === null : ALL_ILLNESSES.includes(p.look as Illness) && ['register', 'diagnose', 'scan', 'treat', 'done'].includes(p.stage), 'άτομο');
      need(p.x > 0 && p.z > 0 && p.x < s.map.w && p.z < s.map.d && (p.roomId === null || s.rooms.some((r: Room) => r.id === p.roomId)) && (p.deskId === null || (p.roomId === null && s.desks.some((q: Desk) => q.itemId === p.deskId))), 'θέση ατόμου');
      people.set(p.id, p);
    }
    for (const r of [...s.rooms, ...s.desks]) {
      need(r.queue.every((id: number, n: number) => people.get(id)?.kind === 'patient' && r.queue.indexOf(id) === n), 'ουρά');
      need(r.patientId === null || people.get(r.patientId)?.kind === 'patient', 'ασθενής δωματίου');
      need(r.staffId === null || people.get(r.staffId)?.kind === 'staff', 'προσωπικό δωματίου');
    }
    for (const r of s.rooms) need(r.users.every((id: number, n: number) => people.has(id) && people.get(id)!.kind === (r.type === 'toilet' ? 'patient' : 'staff') && r.users.indexOf(id) === n), 'χρήστες δωματίου');
    need(e.brains.length === s.people.length, 'άτομα');
    e.brains.forEach((b: Brain, n: number) => {
      need(b && b.id === s.people[n].id && STATES.includes(b.st) && ['still', 'walk', 'slide'].includes(b.mode), 'κατάσταση ατόμου');
      need([b.speed, b.gx, b.gz, b.timer, b.wx, b.wz].every(num) && b.speed > 0 && b.speed < 1 && [b.pi, b.spot, b.slot, b.wt, b.stuck, b.walked].every(int) && [b.repath, b.at, b.inLine, b.treating].every((v) => typeof v === 'boolean'), 'κατάσταση ατόμου');
      need(Array.isArray(b.path) && b.path.length % 2 === 0 && b.path.every(num) && b.pi >= 0 && b.pi % 2 === 0 && (!b.path.length || b.pi < b.path.length), 'διαδρομή');
      need(b.item === null || s.items.some((i: Item) => i.id === b.item && b.spot >= 0 && b.spot < ITEMS[i.type].spots.length), 'θέση');
      need([b.home, b.back].every((v) => v === null || int(v)) && [b.need, b.good, b.gone].every(int) && Array.isArray(b.list) && b.list.every(int), 'κατάσταση ατόμου');
      const q = b.slide;
      need((b.mode === 'slide') === (q !== null) && (!q || ([q.x0, q.y0, q.z0, q.yaw0, q.x, q.y, q.z, q.yaw].every(num) && int(q.t) && int(q.n) && q.n > 0 && q.t < q.n && STATES.includes(q.next))), 'κίνηση');
    });
    const sim = new Sim(s);
    need(L.checkFlow(s.map, sim.grid, sim.reach, s.rooms, s.items).ok, 'αποκλεισμένοι χώροι');
    s.people.forEach((p: Person, n: number) => { sim.byId.set(p.id, p); sim.brains.set(p.id, e.brains[n]); });
    sim.arrival = e.arrival; sim.wait = e.wait ?? sim.wait; sim.turn = e.turn ?? sim.turn; sim.more = e.more ?? 0;
    if (old) sim.giveReception();
    return sim;
  }
  /** A hospital from before there was a reception gets one near the entrance as a gift, if there is room. */
  private giveReception() {
    const s = this.state, { building: B, entrance } = s.map, [e] = doorCells(B, entrance).inside, face = { s: 0, e: 1, n: 2, w: 3 }[entrance.side];
    if (!s.desks.length) {
      const all: { item: NewItem; far: number }[] = [];
      for (const rot of [0, 1, 2, 3] as const) for (const [x, z] of L.cellsOf(B)) {
        const q = itemRect({ type: 'reception_desk', x, z, rot }), d = Math.hypot(q.x + q.w / 2 - e[0] - 0.5, q.z + q.d / 2 - e[1] - 0.5);
        all.push({ item: { type: 'reception_desk', x, z, rot }, far: Math.abs(d - 8) + (rot === face ? 0 : 4) }); // not right in the doorway
      }
      let left = 300; // layouts to try in full
      for (const { item } of all.sort((a, b) => a.far - b.far)) {
        if (!L.checkItem(s.map, s.rooms, s.items, item, null).ok) continue;
        const t = this.propose({ type: 'placeItem', item, roomId: null }, s.nextId);
        if (t.check.ok) { s.nextId++; this.apply(t); break; }
        if (--left <= 0) break;
      }
    }
    if (s.desks.length && !s.people.some((p) => p.role === 'receptionist')) this.spawn('staff', 'receptionist', 'receptionist');
    this.events = [];
  }
}

/** Building of 36 x 28 cells with garden all round and the entrance in the south wall. */
export function defaultMap(): GameMap { return { w: 48, d: 42, building: { x: 6, z: 6, w: 36, d: 28 }, entrance: { side: 's', at: 24 } }; }

export function createSim(opts: { seed?: number; map?: GameMap; money?: number; level?: number } = {}): Sim {
  const level = findLevel(opts.level), map = structuredClone(opts.map ?? level?.map ?? defaultMap()), wrong = L.checkMap(map);
  if (wrong) throw new Error(`Bad map: ${wrong}`);
  if (opts.level !== undefined && !level) throw new Error(`No level ${opts.level}`);
  const seed = (opts.seed ?? 1) | 0;
  const sim = new Sim({ version: 2, tick: 0, seed, nextId: 1, map, rooms: [], items: [], people: [], layoutRev: 0, stats: { arrived: 0, cured: 0, leftAngry: 0, byIllness: {} }, unlocked: [...(level?.rooms ?? ALL_ROOMS)], research: { current: null, progress: 0 }, happening: null, calm: false, desks: [], reputation: level?.reputation ?? 50,
    level: level ? { id: level.id, since: 0, result: 'playing', stars: 0, ...(level.id === ENDLESS && { round: 1 }) } : null, money: opts.money ?? level?.money ?? null, arrivalRate: level?.arrivals ?? 0, rng: seed });
  return level?.ready ? prepared(sim, level.ready) : sim;
}
/** What a lesson has ready is a gift: it costs nothing, makes no noise and cannot be undone. */
function prepared(sim: Sim, r: NonNullable<Level['ready']>): Sim {
  const s = sim.state, money = s.money, must = (c: Command) => { const k = sim.do(c); if (!k.ok) throw new Error(`Level ${s.level!.id}: ${k.problem}`); };
  s.money = null;
  for (const [room, rect, door] of r.rooms) must({ type: 'buildRoom', room, rect, door, items: sim.autoFurnish(room, rect, door) ?? [] });
  must({ type: 'placeItem', item: { type: 'reception_desk', x: r.desk[0], z: r.desk[1], rot: 0 }, roomId: null });
  for (const role of r.staff) must({ type: 'hire', role });
  s.money = money;
  return Sim.load(sim.save());
}
