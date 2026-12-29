import type { Attraction, AttractionType, Carry, Clip, Litter, ParkActivity, ParkApi, ParkCheck, ParkCommand, ParkEvent, ParkLook, ParkMap, ParkPerson, ParkProblem, ParkState, ParkThought, ParkUpset, ParkWhy, PartyKind, RideType, Scenery, SceneryType, StaffRole, Visitor } from './types.ts';
import { TICKS_PER_SECOND, TILE } from './types.ts';
import { COINS, HURRY, POWERS, goodResting, hurryLeft, restLeft } from '../../core/powers.ts';
import { ATTRACTIONS, PATH_PRICE, SAD_LEAVE, SCENERY, STAFF, TALL, THOUGHT_OF, complete, isRide, place, statsOf } from './catalog.ts';
import { PIECES, RAIL, ROOM, closeTrack, courseOf, trackPrice, type Piece } from './coaster.ts';
import { FREE_ARRIVALS, PARK_ENDLESS, allowed, findParkLevel, parkGift, parkLevelOf, ridesHere, parkMap, parkProgress } from './levels.ts';
import { BIRTHDAY, CROWD, DUCKS, DUCK_PAY, HAPPENING, HAPPENINGS, PARTY, PARTY_REST, PROCESSION, MARCH, STAR_RIDES, goodFun, kindOf, lively, paradeAt, partyWait, pauseOf, rideMood, routeLength, weatherOf } from './days.ts';
import { newPose, rideClock, seatPose } from './motion.ts';
import { PathGrid, attractionRect, fixedTiles, frontOf, growPrice, grown, grownFrom, makeLines, overlaps, pathsOn, sceneryRect, tileIndex, tileUnder, trackTiles, wayToSeat, type P3 } from './paths.ts';
import { BODY, inRect } from '../../core/grid.ts';
import { blame, resale } from '../../core/catalog.ts';

const T = TICKS_PER_SECOND;
export const MAX_PEOPLE = 600;
const SIDES = ['e', 's'];
const SPEED = 1.6;             // units per second, +-10 % per person
const RAMP = 0.24;             // units per tick off the paths: getting on and off
const ROUTES_PER_TICK = 12;
const LINE_PATIENCE = 150;     // seconds
const WEAR = { run: 0.06, smokes: 0.75, repairAt: 0.5 }, REPAIR_TIME = 14;
const LITTER_MAX = 200, NUDGE = 10;
const SICK = 0.6, MEAL = 18, STAY = [200, 400]; // seconds
/** Money for a child who has nothing left that earns: the cheapest ride with a path to it. */
export const HELP_UP_TO = Math.min(...Object.values(ATTRACTIONS).filter((a) => a.kind === 'ride').map((a) => a.price)) + 30 * PATH_PRICE;

const STATES = ['enter', 'choose', 'wander', 'toLine', 'line', 'board', 'ride', 'alight', 'toShop', 'shop', 'toLoo', 'loo', 'fromLoo', 'toSeat', 'seat', 'toBin', 'bin', 'sick', 'party', 'out',
  'idle', 'toLitter', 'sweep', 'toFull', 'empty', 'toJob', 'fix', 'toShow', 'show'] as const;
type St = (typeof STATES)[number];
/** states in which one is not on a path */
const OFF: ReadonlySet<St> = new Set(['board', 'ride', 'alight', 'toLoo', 'loo', 'fromLoo', 'seat']);
const ABOARD: ReadonlySet<St> = new Set(['board', 'ride', 'alight', 'toShop', 'shop', 'toLoo', 'loo', 'fromLoo']);
const JOBS: ReadonlySet<St> = new Set(['toJob', 'fix']);
interface Slide { /** x, y, z, x, y, z ... */ pts: number[]; k: number; next: St; /** at the end */ yaw: number | null; clip: Clip }
/** What a person has in mind. Not part of the contract, but saved with it. */
interface Brain {
  id: number; st: St; mode: 'still' | 'walk' | 'slide'; speed: number; slide: Slide | null;
  path: number[]; pi: number; gx: number; gz: number; repath: boolean;
  timer: number; slot: number; wx: number; wz: number; wt: number; stuck: number; walked: number;
  /** bench or bin, and the place on the bench */ item: number | null; spot: number;
  /** cleaner: what to sweep up */ litter: number | null;
  /** 0..1, taste */ taste: number; /** pays up to this much times the usual price */ gives: number;
  /** ticks until it is time to go home */ stay: number; /** ticks of food left */ meal: number; bag: 'wrapper' | 'cup' | null; balloon: boolean;
  /** rides taken, last one last */ been: number[]; /** too dear */ dear: number[]; /** ticks in this line */ waited: number;
  /** something to say, for `sayFor` ticks */ say: ParkThought | null; sayFor: number;
}
/** What the engine remembers about an attraction. wait = ticks since the first one got on, gap = ticks until the next may move */
interface Works { wait: number; gap: number }
interface Plan { paths: number[]; attractions: Attraction[]; scenery: Scenery[] }
interface Trial { check: ParkCheck; plan: Plan | null; grid: PathGrid | null; reach: Uint8Array | null }
interface Step { plan: Plan; back: number }
interface Seat { item: number; spot: number; x: number; z: number; yaw: number; ax: number; az: number }

/** For saves: what the renderer knows how to draw. */
const LOOKS: ParkLook[] = ['visitor_boy', 'visitor_girl', 'visitor_dad', 'visitor_grandma', 'cleaner', 'handyman', 'mascot'], CLIPS: Clip[] = ['Idle', 'Walking_A', 'Sit_Chair_Idle', 'Interact', 'Use_Item', 'Cheer', 'Hit_A'];
const ACTIVITIES: ParkActivity[] = ['arriving', 'walking', 'queueing', 'boarding', 'riding', 'buying', 'eating', 'sitting', 'dizzy', 'toilet', 'leaving', 'idle', 'sweeping', 'repairing', 'entertaining', 'watching'];
const THOUGHTS: ParkThought[] = ['heart', 'star', 'question', 'clock', 'sleep', 'wrench', 'toilet', 'hungry', 'thirsty', 'dizzy', 'expensive', 'litter', 'balloon', 'broom', 'home', 'scared', 'bored', 'carousel', 'ferris_wheel', 'teacups', 'pirate_ship', 'bumper_cars', 'coaster', 'drop_tower', 'flume', 'haunted', 'park_train'];
const OK: ParkCheck = { ok: true };
const fail = (problem: ParkProblem, cells?: [number, number][]): ParkCheck => (cells ? { ok: false, problem, cells } : { ok: false, problem });
const PI2 = Math.PI * 2;
const turn = (from: number, to: number) => { let d = (to - from) % PI2; if (d > Math.PI) d -= PI2; else if (d < -Math.PI) d += PI2; return d; };
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const hash = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x1b873593, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
const stOf = (b: Brain): St => (b.slide ? b.slide.next : b.st);
const has = (list: readonly St[], v: St) => list.includes(v);
const WHYS: readonly ParkWhy[] = ['dear', 'nothing', 'full', 'wait', 'broken', 'shut', 'hungry', 'thirsty', 'toilet', 'tired', 'dizzy', 'litter'];
const FOOD: Partial<Record<AttractionType, Carry>> = { popcorn: 'popcorn', ice_cream: 'ice_cream', lemonade: 'lemonade' };
const cellsOf = (r: { x: number; z: number; w: number; d: number }) => Array.from({ length: r.w * r.d }, (_, i): [number, number] => [r.x + (i % r.w), r.z + Math.floor(i / r.w)]);
/** Point of an attraction's own frame in the world, with height. */
const at3 = (a: Attraction, x: number, z: number, y = 0): P3 => { const [wx, wz] = place(ATTRACTIONS[a.type], a, x, z); return [wx, y, wz]; };
const pose = newPose(), spotAt = { x: 0, z: 0, yaw: 0 };
/** What a new track costs in place of the old one: half back for what goes. */
function trackCost(was: string, now: string): number {
  const n = new Map<string, number>(); let sum = 0;
  for (const c of now) n.set(c, (n.get(c) ?? 0) + 1);
  for (const c of was) n.set(c, (n.get(c) ?? 0) - 1);
  let back = 0;
  for (const [c, k] of n) { const p = PIECES[c as Piece]?.price ?? 0; if (k > 0) sum += k * p; else back -= k * p; }
  return sum - resale(back);
}

export class Park implements ParkApi {
  readonly state: ParkState;
  /** engine internals, for tests and tools */
  readonly brains = new Map<number, Brain>();
  readonly debug = { watchdog: 0, repaired: 0 };
  grid!: PathGrid;
  reach!: Uint8Array;
  lines = new Map<number, [number, number][]>();
  private works = new Map<number, Works>();
  private byId = new Map<number, ParkPerson>();
  private fronts = new Map<number, { entry: [number, number] | null; exit: [number, number] | null; fix: [number, number] | null }>();
  private seats: Seat[] = [];
  private bins: { id: number; x: number; z: number }[] = [];
  private strolls: [number, number][] = [];
  private beauty!: Float32Array;
  private pathCells = 1;
  private gates!: [number, number][];
  private fixed!: Set<number>;
  private events: ParkEvent[] = [];
  private past: Step[] = [];
  private future: Step[] = [];
  private arrival = 1;
  /** visitors per minute at the moment */
  private pace = 0;
  private budget = 0;
  private head!: Int32Array;
  private link = new Int32Array(64);
  /** people per tile, and those on their way to each attraction */
  private crowd!: Uint16Array;
  private coming = new Map<number, number>();
  /** where somebody standing still wants to look */
  private look = new Map<number, number>();
  /** entertainers at work */
  private shows: [number, number][] = [];
  /** weather of this second */
  private weather: ReturnType<typeof weatherOf> = 'sun';
  /** rails over each tile */
  private rails = new Map<number, { id: number; lo: number; hi: number }[]>();
  /** how many were sent to each cell during one change of the paths */
  private spread = new Map<number, number>();

  constructor(state: ParkState) {
    this.state = state; this.openGate(); this.weather = weatherOf(state);
    this.rebuild();
  }
  private openGate() {
    const m = this.state.map, f = fixedTiles(m);
    this.fixed = new Set(f.map(([x, z]) => tileIndex(m, x, z)));
    this.gates = f.filter(([, z]) => z === m.d - TILE).flatMap(([x, z]): [number, number][] => [[x + 0.5, z + 1.5], [x + 1.5, z + 1.5]]);
  }

  // ------------------------------------------------------------ layout

  private start(g: PathGrid) { return g.cell(...this.gates[0]); }
  private rebuild(g?: PathGrid, reach?: Uint8Array) {
    const s = this.state;
    if (!g) { g = new PathGrid(s.map, s.paths, s.scenery); reach = undefined; }
    this.grid = g; this.reach = reach ?? g.reach(this.start(g));
    const w = g.w, R = this.reach, ok = (x: number, z: number) => !!R[g.cell(x, z)] && g.clear(x, z);
    this.head = new Int32Array(w * g.d); this.crowd = new Uint16Array(w * g.d / 4);
    this.fronts.clear(); this.seats = []; this.bins = [];
    this.rails.clear();
    for (const a of s.attractions) for (const t of trackTiles(a)) { const k = tileIndex(s.map, t.x, t.z), l = this.rails.get(k), r = { id: a.id, lo: t.lo, hi: t.hi }; if (l) l.push(r); else this.rails.set(k, [r]); }
    const keep = new Set<number>(), round = (x: number, z: number) => { for (const [a, b] of [[-0.3, 0], [0.3, 0], [0, -0.3], [0, 0.3]]) keep.add(g.cell(x + a, z + b)); };
    for (const a of s.attractions) {
      const entry = frontOf(g, R, a, 'entry'), exit = frontOf(g, R, a, 'exit') ?? entry, def = ATTRACTIONS[a.type], [ex, ez] = def.exit;
      let fix = exit;
      for (const [x, z] of [[ex + 1.5, ez], [ex + 1, ez], [ex, ez + 1]]) { const p = place(def, a, x, z); if (ok(...p)) { fix = p; break; } }
      this.fronts.set(a.id, { entry, exit, fix });
      if (entry) round(...entry);
      if (exit) round(...exit);
      if (!this.works.has(a.id)) this.works.set(a.id, { wait: 0, gap: 0 });
    }
    for (const id of [...this.works.keys()]) if (!s.attractions.some((a) => a.id === id)) this.works.delete(id);
    this.beauty = new Float32Array(w * g.d);
    for (const i of s.scenery) {
      const def = SCENERY[i.type], [mx, mz] = place(def, i, 0, 0);
      def.sit.forEach(([sx, sz], spot) => {
        for (const out of [0.5, 0.8]) { const [ax, az] = place(def, i, sx, def.d / 2 + out); if (!ok(ax, az)) continue; const [x, z] = place(def, i, sx, sz); this.seats.push({ item: i.id, spot, x, z, yaw: i.rot * Math.PI / 2, ax, az }); round(ax, az); break; }
      });
      if (i.type === 'park_bin') for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) if (ok(mx + dx, mz + dz)) { this.bins.push({ id: i.id, x: mx + dx, z: mz + dz }); break; }
      if (def.beauty) for (let z = Math.max(0, Math.floor(mz) - 6); z < Math.min(g.d, mz + 7); z++) for (let x = Math.max(0, Math.floor(mx) - 6); x < Math.min(w, mx + 7); x++) { const d = Math.hypot(x + 0.5 - mx, z + 0.5 - mz); if (d < 7) this.beauty[z * w + x] = Math.min(1.5, this.beauty[z * w + x] + def.beauty * (1 - d / 8)); }
    }
    for (const t of this.fixed) { const n = w / TILE; for (const [a, b] of cellsOf({ x: (t % n) * 2, z: Math.floor(t / n) * 2, w: 2, d: 2 })) keep.add(b * w + a); }
    this.lines = makeLines(g, R, s.attractions, keep);
    const all: [number, number][] = [], A = s.map.area; this.pathCells = 1;
    for (const [x, z] of cellsOf(A)) { const c = z * w + x; if (!R[c]) continue; this.pathCells++; if (!keep.has(c) && !g.cost[c] && g.clear(x + 0.5, z + 0.5)) all.push([x + 0.5, z + 0.5]); }
    if (!all.length) all.push([s.map.gate.at + 0.5, A.z + A.d - 2.5], [s.map.gate.at + 1.5, A.z + A.d - 1.5]);
    // golden-ratio stride spreads the points evenly without randomness
    const n = Math.min(130, all.length); this.strolls = Array.from({ length: n }, (_, i) => all[Math.floor(((i * 0.6180339887) % 1) * all.length)]);
  }
  private plan(): Plan { const s = this.state; return { paths: [...s.paths], attractions: s.attractions.map((a) => ({ ...a, queue: [], seats: a.seats.map(() => null) })), scenery: s.scenery.map((i) => ({ ...i })) }; }
  reachable(id: number): boolean { return !!this.fronts.get(id)?.entry; }

  /** May these rails stand here? `id` = the coaster they belong to, whose old rails do not count. */
  private trackFits(a: Pick<Attraction, 'type' | 'x' | 'z' | 'rot' | 'track'>, id: number): ParkCheck {
    if (typeof a.track !== 'string' || courseOf(a.track).problem) return fail('badTrack');
    const bad: Partial<Record<ParkProblem, [number, number][]>> = {};
    for (const t of trackTiles(a)) { const k = this.railInTheWay(t, id); if (k) (bad[k] ??= []).push(...cellsOf({ x: t.x, z: t.z, w: 2, d: 2 })); }
    for (const k of ['outside', 'overlapsAttraction', 'overlapsPath', 'overlapsScenery'] as const) if (bad[k]) return fail(k, bad[k]);
    return OK;
  }
  /** What stops rails at this height over this tile, or null. */
  private railInTheWay(t: { x: number; z: number; lo: number; hi: number }, id: number): ParkProblem | null {
    const s = this.state, A = s.map.area, q = { x: t.x, z: t.z, w: 2, d: 2 };
    if (t.x < A.x || t.z < A.z || t.x + 2 > A.x + A.w || t.z + 2 > A.z + A.d) return 'outside';
    if (s.attractions.some((o) => o.id !== id && overlaps(attractionRect(o), q)) || this.rails.get(tileIndex(s.map, t.x, t.z))?.some((r) => r.id !== id && r.lo < t.hi + ROOM && t.lo < r.hi + ROOM)) return 'overlapsAttraction';
    if (t.lo < ROOM && s.paths[tileIndex(s.map, t.x, t.z)]) return 'overlapsPath';
    return s.scenery.some((o) => t.lo + RAIL < TALL[o.type] + 0.5 && overlaps(sceneryRect(o), q)) ? 'overlapsScenery' : null;
  }
  /** The letters that bring this track of coaster `id` back into its station past everything that stands there, or null. */
  wayHome(id: number, track: string): string | null {
    const a = this.state.attractions.find((q) => q.id === id), seen = new Map<string, boolean>(); if (a?.type !== 'coaster') return null;
    return closeTrack(track, (u) => { const k = `${u.i},${u.j},${u.lo},${u.hi}`; let ok = seen.get(k); if (ok === undefined) seen.set(k, (ok = !this.railInTheWay(tileUnder(a, u), id))); return ok; });
  }
  /** Is there room for something `tall` under the rails over this cell? Those of `own` do not count. */
  private underRails(x: number, z: number, tall: number, own = -1): boolean { return !this.rails.get(tileIndex(this.state.map, x, z))?.some((r) => r.id !== own && r.lo + RAIL < tall); }

  /** Works out what a building command would give, without touching anything. */
  private propose(c: ParkCommand, id: number): Trial {
    const s = this.state, map = s.map, A = map.area, done = (check: ParkCheck, plan: Plan | null = null): Trial => ({ check, plan, grid: null, reach: null }), int = Number.isInteger;
    const inside = (r: { x: number; z: number; w: number; d: number }) => r.x >= A.x && r.z >= A.z && r.x + r.w <= A.x + A.w && r.z + r.d <= A.z + A.d;
    const isPath = (x: number, z: number) => !!s.paths[tileIndex(map, x, z)];
    switch (c.type) {
      case 'buildPath': case 'removePath': {
        if (!Array.isArray(c.tiles) || !c.tiles.length) return done(fail('notFound'));
        const p = this.plan(), v = +(c.type === 'buildPath'), bad: Partial<Record<ParkProblem, [number, number][]>> = {};
        const note = (k: ParkProblem, x: number, z: number) => { (bad[k] ??= []).push(...cellsOf({ x, z, w: 2, d: 2 })); };
        let news = 0;
        for (const t of c.tiles) {
          const [x, z] = Array.isArray(t) ? t : [NaN, NaN];
          if (!int(x) || !int(z) || x % 2 || z % 2) return done(fail('outside'));
          const q = { x, z, w: 2, d: 2 }, i = tileIndex(map, x, z);
          if (x >= 0 && z >= 0 && x < map.w && z < map.d && this.fixed.has(i)) { if (!v) note(inside(q) ? 'gateBlocked' : 'outside', x, z); continue; }
          if (!inside(q)) { note('outside', x, z); continue; }
          if (p.paths[i] === v) continue;
          if (v && (s.attractions.some((a) => overlaps(attractionRect(a), q)) || !this.underRails(x, z, ROOM + RAIL))) { note('overlapsAttraction', x, z); continue; }
          if (v && s.scenery.some((o) => !SCENERY[o.type].onPath && overlaps(sceneryRect(o), q))) { note('overlapsScenery', x, z); continue; }
          p.paths[i] = v; news++;
        }
        for (const k of ['outside', 'gateBlocked', 'overlapsAttraction', 'overlapsScenery'] as const) if (bad[k]) return done(fail(k, bad[k]));
        if (!news) return done(v ? OK : fail('notFound'));
        return this.trial(p);
      }
      case 'moveAttraction': case 'moveScenery': case 'buildAttraction': case 'placeScenery': {
        // what moves does not stand in its own way
        const own = c.type === 'moveAttraction' || c.type === 'moveScenery' ? c.id : -1, ride = c.type === 'moveAttraction' ? s.attractions.find((a) => a.id === own) : undefined, thing = c.type === 'moveScenery' ? s.scenery.find((i) => i.id === own) : undefined;
        if (own !== -1 && !ride && !thing) return done(fail('notFound'));
        const what = c.type === 'buildAttraction' || c.type === 'placeScenery' ? c.what : (ride ?? thing)!.type, big = c.type === 'buildAttraction' || c.type === 'moveAttraction';
        if (!Object.hasOwn(big ? ATTRACTIONS : SCENERY, what)) return done(fail('notFound'));
        if (c.type === 'buildAttraction' && !allowed(s, c.what)) return done(fail('notNow'));
        if (![c.x, c.z].every((n) => int(n) && (!big || n % 2 === 0)) || ![0, 1, 2, 3].includes(c.rot)) return done(fail('outside'));
        const at = { x: c.x, z: c.z, rot: c.rot }, r = big ? attractionRect({ type: what as AttractionType, ...at }) : sceneryRect({ type: what as SceneryType, ...at }), all = cellsOf(r);
        if (!inside(r)) return done(fail('outside', all.filter(([x, z]) => !inRect(A, x, z))));
        const tall = big ? Infinity : TALL[what as SceneryType] + 0.5;
        let hit = all.filter(([x, z]) => s.attractions.some((a) => a.id !== own && inRect(attractionRect(a), x, z)) || !this.underRails(x, z, tall, own));
        if (hit.length) return done(fail('overlapsAttraction', hit));
        const way = all.filter(([x, z]) => isPath(x, z)), onPath = !big && SCENERY[what as SceneryType].onPath;
        if (way.length && !onPath) return done(fail('overlapsPath', way));
        if ((hit = all.filter(([x, z]) => s.scenery.some((o) => o.id !== own && inRect(sceneryRect(o), x, z)))).length) return done(fail('overlapsScenery', hit));
        if ((hit = way.filter(([x, z]) => this.fixed.has(tileIndex(map, x, z)))).length) return done(fail('gateBlocked', hit));
        const p = this.plan();
        if (ride) {
          if (ride.track) { const k = this.trackFits({ type: ride.type, ...at, track: ride.track }, own); if (!k.ok) return done(k); }
          Object.assign(p.attractions.find((a) => a.id === own)!, at);
          return done(OK, p);
        }
        if (thing) {
          Object.assign(p.scenery.find((i) => i.id === own)!, at);
          return way.length ? this.trial(p, way) : cellsOf(sceneryRect(thing)).some(([x, z]) => isPath(x, z)) ? this.trial(p) : done(OK, p);
        }
        if (c.type === 'placeScenery') { p.scenery.push({ id, type: c.what, x: c.x, z: c.z, rot: c.rot, full: 0 }); return way.length ? this.trial(p, way) : done(OK, p); }
        if (c.type !== 'buildAttraction') return done(fail('notFound'));
        const def = ATTRACTIONS[c.what], more = c.what === 'coaster' ? { track: c.track ?? '' } : {};
        if (c.what === 'coaster' && c.track) { const k = this.trackFits({ type: c.what, x: c.x, z: c.z, rot: c.rot, track: c.track }, id); if (!k.ok) return done(k); }
        p.attractions.push({ id, type: c.what, x: c.x, z: c.z, rot: c.rot, ...more, open: true, price: statsOf({ type: c.what, ...more }).ticket, queue: [], seats: Array.from({ length: def.seats }, () => null), phase: 'loading', since: 0, wear: 0, broken: false, served: 0, earned: 0 });
        return done(OK, p);
      }
      case 'setTrack': {
        const a = s.attractions.find((q) => q.id === c.id); if (a?.type !== 'coaster') return done(fail('notFound'));
        const p = this.plan(), k = this.trackFits({ type: a.type, x: a.x, z: a.z, rot: a.rot, track: c.track }, a.id);
        if (k.ok) p.attractions.find((q) => q.id === c.id)!.track = c.track;
        return done(k, k.ok ? p : null);
      }
      case 'removeAttraction': {
        if (!s.attractions.some((a) => a.id === c.id)) return done(fail('notFound'));
        const p = this.plan(); p.attractions = p.attractions.filter((a) => a.id !== c.id);
        return done(OK, p);
      }
      case 'removeScenery': {
        const o = s.scenery.find((i) => i.id === c.id); if (!o) return done(fail('notFound'));
        const p = this.plan(); p.scenery = p.scenery.filter((i) => i.id !== c.id);
        return cellsOf(sceneryRect(o)).some(([x, z]) => isPath(x, z)) ? this.trial(p) : done(OK, p);
      }
      default: return done(fail('notFound'));
    }
  }
  /** New paths: is there somewhere near to go for everybody? `on` = cells of a thing put on a path, which must leave a way past it. */
  private trial(plan: Plan, on?: [number, number][]): Trial {
    const s = this.state, grid = new PathGrid(s.map, plan.paths, plan.scenery), reach = grid.reach(this.start(grid));
    if (on) {
      const mine = new Set(on.map(([x, z]) => z * grid.w + x));
      for (let c = 0; c < reach.length; c++) if (this.reach[c] && !reach[c] && !mine.has(c)) return { check: fail('overlapsPath', on), plan, grid, reach };
      for (const a of s.attractions) if (this.reachable(a.id) && !frontOf(grid, reach, a, 'entry')) return { check: fail('overlapsPath', on), plan, grid, reach };
    }
    const bad: [number, number][] = [];
    for (const p of s.people) if (p.y === 0 && !OFF.has(this.brains.get(p.id)!.st) && !(reach[grid.cell(p.x, p.z)] && grid.clear(p.x, p.z))) {
      const to = this.nearest(p.x, p.z, null, grid, reach);
      if (Math.hypot(to[0] - p.x, to[1] - p.z) > NUDGE) bad.push([Math.floor(p.x), Math.floor(p.z)]);
    }
    return { check: bad.length ? fail('overlapsPerson', bad) : OK, plan, grid, reach };
  }
  /** Nearest point of a path that leads to the gate; `taken` spreads several people out. */
  private nearest(x: number, z: number, taken: Map<number, number> | null = null, g: PathGrid = this.grid, reach = this.reach): [number, number] {
    let best = -1, bd = Infinity;
    for (let c = 0; c < reach.length; c++) if (reach[c]) {
      const d = Math.hypot((c % g.w) + 0.5 - x, Math.floor(c / g.w) + 0.5 - z) + (taken?.get(c) ?? 0) * 0.8;
      if (d < bd && g.clear((c % g.w) + 0.5, Math.floor(c / g.w) + 0.5)) { bd = d; best = c; }
    }
    taken?.set(best, (taken.get(best) ?? 0) + 1);
    return [(best % g.w) + 0.5, Math.floor(best / g.w) + 0.5];
  }
  private apply(t: Trial) {
    const s = this.state, plan = t.plan!, old = new Map(s.attractions.map((a) => [a.id, a])), was = new Map(s.scenery.map((i) => [i.id, i]));
    const kept = new Set(plan.attractions.map((a) => a.id)), things = new Set(plan.scenery.map((i) => i.id));
    // what goes on living keeps its own record: only what was gone comes from the plan
    const next = plan.attractions.map((a): Attraction => old.get(a.id) ?? { ...a, queue: [], seats: a.seats.map(() => null), phase: 'loading', since: 0 });
    for (const a of s.attractions) if (!kept.has(a.id)) this.events.push({ type: 'removed', id: a.id });
    for (const a of next) if (!old.has(a.id)) this.events.push({ type: 'built', id: a.id });
    for (const i of s.scenery) if (!things.has(i.id)) this.events.push({ type: 'removed', id: i.id });
    for (const i of plan.scenery) if (!was.has(i.id)) this.events.push({ type: 'built', id: i.id });
    // people first let go of what is about to disappear, so that no list is left with them
    const lost = new Set<number>();
    const other = new Set(plan.attractions.filter((a) => { const o = old.get(a.id); return o && o.track !== a.track; }).map((a) => a.id));
    const shifted = <Q extends { id: number; x: number; z: number; rot: number }>(list: Q[], from: Map<number, Q>) => list.filter((a) => { const o = from.get(a.id); return o && (o.x !== a.x || o.z !== a.z || o.rot !== a.rot); }), gone = shifted(plan.attractions, old), pushed = shifted(plan.scenery, was), moved = new Set([...gone, ...pushed].map((a) => a.id));
    for (const a of gone) { other.add(a.id); this.works.delete(a.id); }
    for (const p of s.people) if (p.attractionId !== null && (!kept.has(p.attractionId) || other.has(p.attractionId))) lost.add(p.id);
    s.paths.splice(0, s.paths.length, ...plan.paths);
    s.attractions.splice(0, s.attractions.length, ...next);
    s.scenery.splice(0, s.scenery.length, ...plan.scenery.map((i) => was.get(i.id) ?? { ...i }));
    for (const i of pushed) Object.assign(was.get(i.id)!, { x: i.x, z: i.z, rot: i.rot });
    for (const a of plan.attractions) if (other.has(a.id)) { // moved, or a changed track: everybody off, and the usual price follows the ride
      const o = old.get(a.id)!, usual = o.price === statsOf(o).ticket; if (a.track !== undefined) o.track = a.track; o.x = a.x; o.z = a.z; o.rot = a.rot; o.phase = 'loading'; o.since = 0;
      if (usual) o.price = statsOf(o).ticket;
    }
    if (s.repairs) { s.repairs = s.repairs.filter((id) => kept.has(id)); if (!s.repairs.length) delete s.repairs; }
    s.layoutRev++;
    if (t.grid) this.rebuild(t.grid, t.reach!); else this.rebuild();
    s.litter = s.litter.filter((l) => !this.grid.solid[this.grid.cell(l.x, l.z)]);
    this.spread.clear();
    for (const p of [...s.people]) {
      const b = this.brains.get(p.id)!, st = stOf(b), sitting = b.st === 'seat' || (b.slide !== null && st === 'seat');
      b.been = b.been.filter((id) => kept.has(id)); b.dear = b.dear.filter((id) => kept.has(id));
      b.slot = -1;
      const left = (p.attractionId !== null && moved.has(p.attractionId)) || (b.item !== null && moved.has(b.item));
      if (left) this.detach(p, b); // the way off is where they are now, not at the new place
      if (left || lost.has(p.id) || (b.item !== null && (!things.has(b.item) || !this.spotOf(b)))) this.send(p, b, st === 'out' ? 'out' : p.kind === 'staff' ? 'idle' : 'choose');
      else if (sitting || OFF.has(b.st) || b.slide) continue;
      else if (!this.ok(p)) this.enter(p, b, b.st);
      else if (b.mode === 'walk') {
        if (!this.good(b.gx, b.gz)) this.enter(p, b, b.st);
        else if (!this.wayOpen(p, b)) b.repath = true;
      }
    }
    this.spread.clear();
  }

  // ------------------------------------------------------------ commands

  cost(c: ParkCommand): number {
    const s = this.state;
    switch (c?.type) {
      case 'buildPath': case 'removePath': {
        const v = +(c.type === 'buildPath'), set = new Set<number>();
        for (const t of c.tiles ?? []) { const [x, z] = t ?? []; if (inRect(s.map.area, x, z)) { const i = tileIndex(s.map, x, z); if (s.paths[i] !== v && !this.fixed.has(i)) set.add(i); } }
        return v ? set.size * PATH_PRICE : -set.size * resale(PATH_PRICE) || 0;
      }
      case 'buildAttraction': return (ATTRACTIONS[c.what]?.price ?? 0) + (c.what === 'coaster' ? trackPrice(c.track ?? '') : 0);
      case 'setTrack': { const a = s.attractions.find((q) => q.id === c.id); return a?.type === 'coaster' && typeof c.track === 'string' ? trackCost(a.track ?? '', c.track) : 0; }
      case 'placeScenery': return SCENERY[c.what]?.price ?? 0;
      case 'removeAttraction': { const a = s.attractions.find((q) => q.id === c.id); return a ? -resale(ATTRACTIONS[a.type].price + trackPrice(a.track ?? '')) : 0; }
      case 'removeScenery': { const i = s.scenery.find((q) => q.id === c.id); return i ? -resale(SCENERY[i.type].price) : 0; }
      case 'hire': return STAFF[c.role]?.price ?? 0;
      case 'party': return PARTY[c.what]?.price ?? 0;
      case 'expand': { const to = SIDES.includes(c.side) ? grown(s.map, c.side) : null; return to ? growPrice(s.map, to) : 0; }
      default: return 0; // moving is free
    }
  }
  private pay(amount: number) { if (this.state.money !== null) this.state.money = Math.max(0, this.state.money - amount); }
  private affordable(amount: number): boolean { const m = this.state.money; return m === null || amount <= 0 || amount <= m; }
  private priced(c: ParkCommand, k: ParkCheck): ParkCheck { return k.ok && !this.affordable(this.cost(c)) ? fail('noMoney') : k; }

  check(c: ParkCommand): ParkCheck {
    const s = this.state;
    switch (c?.type) {
      case 'buildPath': case 'removePath': case 'buildAttraction': case 'moveAttraction': case 'moveScenery': case 'setTrack': case 'removeAttraction': case 'placeScenery': case 'removeScenery': return this.priced(c, this.propose(c, s.nextId).check);
      case 'hire': return this.priced(c, !Object.hasOwn(STAFF, c.role) ? fail('notFound') : s.people.length >= MAX_PEOPLE + 60 ? fail('notNow') : OK);
      case 'fire': return this.byId.get(c.id)?.kind === 'staff' ? OK : fail('notFound');
      case 'setOpen': return s.attractions.some((a) => a.id === c.id) ? OK : fail('notFound');
      case 'setPrice': { const a = s.attractions.find((q) => q.id === c.id); return !a ? fail('notFound') : a.type === 'toilets' || !Number.isFinite(c.price) ? fail('notNow') : OK; }
      case 'dropStaff': {
        const p = this.byId.get(c.id);
        if (p?.kind !== 'staff') return fail('notFound');
        if (stOf(this.brains.get(p.id)!) === 'out') return fail('notNow');
        return [c.x, c.z].every(Number.isFinite) && inRect(s.map.area, c.x, c.z) ? OK : fail('outside');
      }
      case 'repair': { const a = s.attractions.find((q) => q.id === c.id); return !a || !isRide(a.type) ? fail('notFound') : a.wear > 0 || a.broken ? OK : fail('notNow'); }
      case 'setCalm': return OK;
      case 'power': return !Object.hasOwn(POWERS, c.what) ? fail('notFound') : restLeft(s, c.what) || (c.what === 'coins' && s.money === null) || (c.what === 'fix' && !s.attractions.some((a) => a.wear > 0 || a.broken)) || (c.what === 'joy' && !s.people.some((p) => p.visitor && p.activity !== 'leaving')) ? fail('notNow') : OK;
      case 'party': return !Object.hasOwn(PARTY, c.what) ? fail('notFound') : parkLevelOf(s)?.lesson || partyWait(s) || s.level?.result === 'lost' || (c.what === 'parade' && !this.paradeWay()) ? fail('notNow') : this.priced(c, OK);
      case 'catchDuck': return s.fun?.now?.ducks?.some((d) => d.id === c.id) ? OK : fail('notFound');
      case 'expand': return !SIDES.includes(c.side) ? fail('notFound') : !grown(s.map, c.side) ? fail('full') : this.priced(c, OK);
      default: return fail('notFound');
    }
  }
  do(c: ParkCommand): ParkCheck {
    const s = this.state, own = (id: number) => s.attractions.find((a) => a.id === id)!;
    switch (c?.type) {
      case 'buildPath': case 'removePath': case 'buildAttraction': case 'moveAttraction': case 'moveScenery': case 'setTrack': case 'removeAttraction': case 'placeScenery': case 'removeScenery': {
        const plan = this.plan(), t = this.propose(c, s.nextId), k = this.priced(c, t.check);
        if (!k.ok || !t.plan) return k;
        const back = this.cost(c);
        this.pay(back);
        this.past.push({ plan, back }); if (this.past.length > 100) this.past.shift();
        this.future = [];
        if (c.type === 'buildAttraction' || c.type === 'placeScenery') s.nextId++;
        this.apply(t);
        return OK;
      }
    }
    const k = this.check(c);
    if (!k.ok) return k;
    switch (c.type) {
      case 'hire': { this.pay(this.cost(c)); const p = this.spawn('staff', c.role); this.events.push({ type: 'hired', personId: p.id }); break; }
      case 'fire': { const p = this.byId.get(c.id)!, b = this.brains.get(p.id)!; if (stOf(b) !== 'out') this.send(p, b, 'out'); break; }
      case 'setOpen': own(c.id).open = !!c.open; break;
      case 'setPrice': own(c.id).price = Math.min(100, Math.max(0, Math.round(c.price))); for (const b of this.brains.values()) if (b.dear.length) b.dear = b.dear.filter((id) => id !== c.id); break;
      case 'dropStaff': {
        const p = this.byId.get(c.id)!, b = this.brains.get(p.id)!, a = s.attractions.find((q) => inRect(attractionRect(q), c.x, c.z));
        this.detach(p, b);
        const job = a && p.role === 'mechanic' && this.fronts.get(a.id)!.fix && (a.broken || a.wear > 0) && !this.fixer(a.id) ? a : null;
        const to = job ? this.fronts.get(job.id)!.fix! : this.good(c.x, c.z) ? [c.x, c.z] : this.nearest(c.x, c.z);
        [p.x, p.z] = to; p.y = 0; p.px = p.x; p.py = 0; p.pz = p.z; p.pyaw = p.yaw;
        if (job) { p.attractionId = job.id; this.enter(p, b, 'toJob'); }
        else { this.enter(p, b, 'idle'); b.mode = 'still'; b.path = []; b.repath = false; b.timer = 3 * T; } // looks about for a moment
        break;
      }
      case 'repair': if (!s.repairs?.includes(c.id)) (s.repairs ??= []).push(c.id); break;
      case 'setCalm': s.calm = !!c.on; if (s.calm && s.level?.round) s.level.eased = true; if (s.calm) { for (const a of s.attractions) { a.wear = 0; a.broken = false; } delete s.repairs; } break;
      case 'power': {
        (s.resting ??= {})[c.what] = s.tick + POWERS[c.what].rest * T;
        if (c.what === 'coins') this.pay(-COINS);
        if (c.what === 'joy') for (const p of s.people) if (p.visitor && p.activity !== 'leaving') { p.visitor.happiness = 1; p.visitor.nausea = 0; }
        if (c.what === 'fix') { for (const a of s.attractions) { a.wear = 0; a.broken = false; } delete s.repairs; }
        this.events.push({ type: 'power', what: c.what, amount: c.what === 'coins' ? COINS : 0 }); break;
      }
      case 'party': this.pay(this.cost(c)); this.startParty(c.what); break;
      case 'catchDuck': {
        const h = s.fun!.now!, i = h.ducks!.findIndex((d) => d.id === c.id), [d] = h.ducks!.splice(i, 1), amount = s.money === null ? 0 : DUCK_PAY; h.done++; this.pay(-amount);
        this.events.push({ type: 'duck', x: d.x, z: d.z, amount }); if (h.done >= h.need) this.happened(true); break;
      }
      case 'expand': this.pay(this.cost(c)); this.widen(grown(s.map, c.side)!); break;
    }
    return OK;
  }
  /** Everything keeps its place; what can be undone moves on to the new map too. */
  private widen(to: ParkMap) {
    const s = this.state, from = s.map, plan = this.plan(); plan.paths = pathsOn(s.paths, from, to);
    for (const step of [...this.past, ...this.future]) step.plan.paths = pathsOn(step.plan.paths, from, to);
    s.map = to; this.openGate();
    this.apply({ check: OK, plan, grid: null, reach: null });
    // the way out is longer now
    for (const p of s.people) { const b = this.brains.get(p.id)!; if (b.st === 'out' && b.mode === 'walk') this.enter(p, b, 'out'); }
  }
  private travel(from: Step[], to: Step[]): boolean {
    const step = from[from.length - 1];
    if (!step || !this.affordable(-step.back)) return false;
    const t = this.trial(step.plan);
    if (!t.check.ok) return false; // somebody is in the way for the moment
    const now = this.plan();
    from.pop(); to.push({ plan: now, back: -step.back });
    this.pay(-step.back);
    this.apply(t);
    return true;
  }
  undo() { return this.travel(this.past, this.future); }
  redo() { return this.travel(this.future, this.past); }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  drainEvents(): ParkEvent[] { const e = this.events; this.events = []; return e; }

  // ------------------------------------------------------------ people

  private random(): number {
    let a = this.state.rng = ((this.state.rng ?? this.state.seed) + 0x6d2b79f5) | 0;
    a = Math.imul(a ^ (a >>> 15), a | 1); a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
    return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
  }
  private spawn(kind: ParkPerson['kind'], role: StaffRole | null, at?: [number, number]): ParkPerson {
    const s = this.state, r = () => this.random(), [x, z] = at ?? this.gates[Math.floor(r() * this.gates.length)], yaw = at ? r() * 6 - 3 : Math.PI;
    const who = Math.floor(r() * 4), look: ParkLook = role ? ({ cleaner: 'cleaner', mechanic: 'handyman', entertainer: 'mascot' } as const)[role] : (['visitor_boy', 'visitor_girl', 'visitor_dad', 'visitor_grandma'] as const)[who];
    const visitor: Visitor | null = role ? null : { money: 60 + Math.floor(r() * 81), hunger: r() * 0.45, thirst: r() * 0.45, toilet: r() * 0.35, tired: 0, nausea: 0, happiness: 0.55 + r() * 0.15,
      maxIntensity: Math.round(([6, 6, 5, 2][who] + r() * 4) * 10) / 10, maxNausea: Math.round((3 + r() * 6) * 10) / 10, carry: null, rides: 0, spent: 0 };
    const p: ParkPerson = { id: s.nextId++, kind, role, look, x, y: 0, z, yaw, px: x, py: 0, pz: z, pyaw: yaw, clip: 'Walking_A', mood: 'neutral', thought: null, activity: 'arriving', attractionId: null, seat: null, visitor };
    const b: Brain = { id: p.id, st: 'enter', mode: 'still', speed: SPEED / T * (0.9 + 0.2 * r()), slide: null, path: [], pi: 0, gx: x, gz: z, repath: false, timer: 0, slot: -1, wx: x, wz: z, wt: 0, stuck: 0, walked: 0,
      item: null, spot: 0, litter: null, taste: r(), gives: 1 + r(), stay: Math.round((STAY[0] + r() * (STAY[1] - STAY[0])) * T), meal: 0, bag: null, balloon: false, been: [], dear: [], waited: 0, say: null, sayFor: 0 };
    s.people.push(p); this.byId.set(p.id, p); this.brains.set(p.id, b);
    this.enter(p, b, at ? 'wander' : 'enter');
    return p;
  }
  /** Fills the park with visitors at once, all over the paths (demo and test pages). */
  fill(n: number) {
    for (let k = 0; k < n && this.state.people.length < MAX_PEOPLE; k++) {
      const p = this.spawn('visitor', null, this.strolls[Math.floor(this.random() * this.strolls.length)]), b = this.brains.get(p.id)!, v = p.visitor!;
      b.stay = Math.round(b.stay * (0.3 + 0.7 * this.random())); v.tired = this.random() * 0.5; v.hunger = this.random() * 0.7; v.thirst = this.random() * 0.7;
      this.state.stats.arrived++;
    }
    this.count();
  }
  private good(x: number, z: number) { return !!this.reach[this.grid.cell(x, z)] && this.grid.clear(x, z); }
  /** on a path that leads to the gate */
  private ok(p: ParkPerson) { return p.y === 0 && this.good(p.x, p.z); }
  private benchOf(b: Brain): Seat | undefined { return this.seats.find((q) => q.item === b.item && q.spot === b.spot); }
  private binOf(b: Brain) { return this.bins.find((q) => q.id === b.item); }
  private spotOf(b: Brain) { return b.item === null ? undefined : b.spot < 0 ? this.binOf(b) : this.benchOf(b); }
  private feel(p: ParkPerson, change: number) { const v = p.visitor!; if (change > 0 || !this.state.calm) v.happiness = clamp(v.happiness + change); }
  /** Remembers what spoils the visit, for the card of this person. */
  private grumble(p: ParkPerson, why: ParkWhy, much: number, at: AttractionType | null = null) { if (!this.state.calm) blame((p.visitor!.upset ??= []), why, at, much); }
  /** Less happy, for a reason. */
  private annoy(p: ParkPerson, much: number, why: ParkWhy, at: AttractionType | null = null) { this.grumble(p, why, much, at); this.feel(p, -much); }
  private settled(p: ParkPerson, why: ParkWhy) { const v = p.visitor!; if (v.upset) v.upset = v.upset.filter((u) => u.why !== why); }
  private tell(b: Brain, say: ParkThought, seconds = 4) { b.say = say; b.sayFor = seconds * T; }

  private walk(p: ParkPerson, b: Brain, x: number, z: number) {
    b.gx = x; b.gz = z; b.mode = 'walk'; b.repath = true; b.path = []; b.pi = 0; b.stuck = 0; b.walked = 0; b.wt = 0; b.wx = p.x; b.wz = p.z;
    this.findWay(p, b);
  }
  /** Route finding is rationed, so that a change of the paths with hundreds of people about does not stall one tick. */
  private findWay(p: ParkPerson, b: Brain) {
    if (this.budget <= 0) return;
    this.budget--;
    const g = this.grid, path = g.path(p.x, p.z, b.gx, b.gz);
    if (!path) return;
    // everybody keeps to a side of their own, so that a crowd does not walk in single file
    const lx = (hash(p.id, 1) - 0.5) * 1.7, lz = (hash(p.id, 2) - 0.5) * 1.7;
    let ax = p.x, az = p.z;
    for (let i = 0; i + 2 < path.length; i += 2) {
      for (const k of [1, 0.5]) { const x = path[i] + lx * k, z = path[i + 1] + lz * k; if (this.good(x, z) && !g.cost[g.cell(x, z)] && g.los(ax, az, x, z) && g.los(x, z, path[i + 2], path[i + 3])) { path[i] = x; path[i + 1] = z; break; } }
      ax = path[i]; az = path[i + 1];
    }
    b.path = path; b.pi = 0; b.repath = false;
  }
  private wayOpen(p: ParkPerson, b: Brain): boolean {
    if (!b.path.length) return false;
    let x = p.x, z = p.z;
    for (let i = b.pi; i < b.path.length; i += 2) { if (!this.grid.los(x, z, b.path[i], b.path[i + 1], BODY)) return false; x = b.path[i]; z = b.path[i + 1]; }
    return true;
  }
  private glide(b: Brain, pts: P3[], next: St, yaw: number | null = null, clip: Clip = 'Walking_A') { b.mode = 'slide'; b.path = []; b.repath = false; b.slide = { pts: pts.flat(), k: 0, next, yaw, clip }; }
  /** Take a person off every list, and forget what they were going to use. */
  private detach(p: ParkPerson, b: Brain) {
    const a = this.at(p);
    if (a) { const q = a.queue.indexOf(p.id), s = a.seats.indexOf(p.id); if (q >= 0) a.queue.splice(q, 1); if (s >= 0) a.seats[s] = null; }
    p.attractionId = p.seat = null; b.slot = -1; b.item = null; b.litter = null;
  }
  /** Break off whatever is going on and do something else, by way of the nearest path if necessary. */
  private send(p: ParkPerson, b: Brain, next: St) {
    const f = p.attractionId === null ? undefined : this.fronts.get(p.attractionId), bench = this.benchOf(b);
    this.detach(p, b); b.slide = null;
    if (this.ok(p)) { this.enter(p, b, next); return; }
    const to = bench ? [bench.ax, bench.az] : f?.exit ?? this.nearest(p.x, p.z, this.spread);
    b.st = next; p.activity = next === 'out' ? 'leaving' : 'walking'; this.glide(b, p.y > 1.3 ? [[p.x, 0, p.z], [to[0], 0, to[1]]] : [[to[0], 0, to[1]]], next);
  }
  private remove(p: ParkPerson) { this.detach(p, this.brains.get(p.id)!); this.state.people.splice(this.state.people.indexOf(p), 1); this.byId.delete(p.id); this.brains.delete(p.id); this.look.delete(p.id); }
  /** Somewhere nice and not crowded. */
  private stroll(p: ParkPerson, b: Brain, far = 0) {
    let best = this.strolls[0], bs = -Infinity; const g = this.grid;
    for (let k = 0; k < 5; k++) {
      const q = this.strolls[Math.floor(this.random() * this.strolls.length)], c = g.cell(...q), d = Math.hypot(q[0] - p.x, q[1] - p.z);
      const v = this.beauty[c] - this.crowd[this.tileOf(...q)] * 1.5 - d * 0.02 - (d < 5 ? 2 : 0) - (far ? Math.max(0, d - far) * 0.2 : 0);
      if (v > bs) { bs = v; best = q; }
    }
    this.walk(p, b, best[0], best[1]);
  }
  private tileOf(x: number, z: number) { return tileIndex(this.state.map, Math.floor(x), Math.floor(z)); }
  /** Working, open and joined to the gate. A mechanic at a ride holds it for a moment, but people keep their places. */
  private usable(a: Attraction) { return a.open && !a.broken && this.reachable(a.id) && complete(a); }
  private fixer(id: number): ParkPerson | undefined { return this.state.people.find((p) => p.role === 'mechanic' && p.attractionId === id); }

  /** What next? Weighs everything that is open against taste, needs, distance, waiting and price. */
  private choose(p: ParkPerson, b: Brain) {
    const v = p.visitor!, s = this.state, g = this.grid;
    if (v.nausea > SICK) { this.unwell(p, b); return; }
    if (b.stay <= 0 || v.happiness < 0.12 || v.money < 6) { this.leave(p, b); return; }
    if (this.partying()) { this.enter(p, b, 'party'); return; }
    if (b.meal > 0 || b.bag) { this.enter(p, b, 'wander'); return; }
    if ((v.tired > 0.7 || v.nausea > 0.45) && this.findSeat(p, b)) return;
    const w = this.weather, cold = w === 'rain' || w === 'snow';
    let best: Attraction | null = null, bs = 0, dear: Attraction | null = null, any = false; // any = something for them, but the line is full
    for (const a of s.attractions) {
      if (!this.usable(a)) continue;
      const def = statsOf(a), ride = isRide(a.type), [fx, fz] = this.fronts.get(a.id)!.entry!, room = this.lines.get(a.id)!.length, n = a.queue.length + (this.coming.get(a.id) ?? 0);
      if (n >= room) { any ||= ride; continue; }
      let score: number;
      if (ride) {
        if (def.intensity > v.maxIntensity || def.nausea > v.maxNausea + 2 || (v.nausea > 0.4 && def.nausea > 2)) continue;
        const times = b.been.reduce((q, id) => q + +(id === a.id), 0), on = a.seats.reduce((q: number, id) => q + +(id !== null), 0);
        score = 2.5 + def.excitement * 0.5 + 1.5 * def.intensity / v.maxIntensity + hash(Math.floor(b.taste * 1e9), a.id) * 3 - Math.min(times, 4) * 1.1 - (b.been.at(-1) === a.id ? 1 : 0) - (n + on * 0.5) / def.seats * (def.time + 20) * 0.03 + rideMood(a.type as RideType, w);
        if (p.guest === 'star') score += (times ? -6 : 3) + def.excitement * 0.6; // wants the best, and each only once
      } else {
        let need = def.need === 'fun' ? ((b.taste > 0.62 || p.guest === 'birthday') && !b.balloon ? 0.55 : 0) : v[def.need!];
        if (a.type === 'ice_cream' && w !== 'sun') need = cold ? need - 0.2 : Math.min(1, need * 1.7);
        if (need < 0.55) continue;
        score = need * 9 - n * 0.4 + hash(Math.floor(b.taste * 1e9), a.id);
      }
      score += this.random() * 1.2 - g.distance(p.x, p.z, fx, fz) * 0.045 + (def.ticket ? clamp((def.ticket - a.price) / def.ticket, -1, 1) : 0);
      if (score <= bs || a.price > v.money) continue;
      if (a.price > this.worth(b, a)) { if (!b.dear.includes(a.id)) dear = a; continue; }
      bs = score; best = a;
    }
    if (dear) { b.dear.push(dear.id); this.tell(b, 'expensive', 5); this.annoy(p, 0.05, 'dear', dear.type); }
    if (best) { this.detach(p, b); p.attractionId = best.id; this.coming.set(best.id, (this.coming.get(best.id) ?? 0) + 1); this.enter(p, b, 'toLine'); return; }
    if (v.tired > 0.45 && this.random() < 0.5 && this.findSeat(p, b)) return;
    if (!dear && b.st !== 'enter') { this.annoy(p, any ? 0.012 : 0.03, any ? 'full' : 'nothing'); if (this.random() < 0.4) this.tell(b, any ? 'bored' : 'question', 3); }
    this.enter(p, b, 'wander');
  }
  /** Highest price this visitor pays here; a famous park may ask for more. */
  private worth(b: Brain, a: Attraction) { return statsOf(a).ticket * b.gives * (0.85 + this.state.rating / 250) + 0.5; }
  private findSeat(p: ParkPerson, b: Brain): boolean {
    let best: Seat | null = null, bd = 24;
    for (const q of this.seats) { const d = Math.hypot(q.ax - p.x, q.az - p.z); if (d < bd && !this.taken(q.item, q.spot)) { bd = d; best = q; } }
    if (!best || this.grid.distance(p.x, p.z, best.ax, best.az) > 34) return false;
    this.detach(p, b); b.item = best.item; b.spot = best.spot; this.enter(p, b, 'toSeat');
    return true;
  }
  private taken(item: number, spot: number) { for (const o of this.brains.values()) if (o.item === item && o.spot === spot) return true; return false; }
  private leave(p: ParkPerson, b: Brain) {
    const s = this.state, happy = s.calm || p.visitor!.happiness >= SAD_LEAVE;
    if (happy) s.stats.happyLeft++; else s.stats.sadLeft++;
    this.events.push({ type: happy ? 'leftHappy' : 'leftSad', personId: p.id });
    this.send(p, b, 'out');
  }
  /** Meal over: to a bin near by, or down it goes. */
  private rubbish(p: ParkPerson, b: Brain) {
    let best: (typeof this.bins)[0] | null = null, bd = 18;
    for (const q of this.bins) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd && this.state.scenery.find((i) => i.id === q.id)!.full < 0.99) { bd = d; best = q; } }
    if (!best) { this.drop(p, b.bag!); b.bag = null; this.setCarry(p, b); return; }
    const bench = b.st === 'seat' ? this.benchOf(b) : undefined;
    this.detach(p, b); b.item = best.id; b.spot = -1;
    if (bench) { b.st = 'toBin'; this.glide(b, [[bench.ax, 0, bench.az]], 'toBin'); } else this.enter(p, b, 'toBin');
  }
  private drop(p: ParkPerson, kind: Litter['kind']) {
    const s = this.state, x = p.x + Math.sin(p.yaw + 1.2) * 0.4, z = p.z + Math.cos(p.yaw + 1.2) * 0.4, on = this.good(x, z) ? [x, z] : this.ok(p) ? [p.x, p.z] : this.nearest(p.x, p.z);
    if (s.litter.length < LITTER_MAX) s.litter.push({ id: s.nextId++, kind, x: on[0], z: on[1] });
  }
  private setCarry(p: ParkPerson, b: Brain) { if (b.meal <= 0 && !b.bag) p.visitor!.carry = b.balloon ? 'balloon' : null; }
  private at(p: ParkPerson): Attraction | undefined { return p.attractionId === null ? undefined : this.state.attractions.find((a) => a.id === p.attractionId); }
  private tail(a: Attraction): [number, number] { const l = this.lines.get(a.id)!; return l[Math.min(a.queue.length, l.length - 1)] ?? this.fronts.get(a.id)!.entry!; }

  /** Begin a state. */
  private enter(p: ParkPerson, b: Brain, st: St) {
    if (!OFF.has(st) && !this.ok(p)) { const [x, z] = this.nearest(p.x, p.z, this.spread); if (has(['choose', 'wander', 'out', 'idle'], st)) this.detach(p, b); b.st = st; p.activity = st === 'out' ? 'leaving' : 'walking'; this.glide(b, [[x, 0, z]], st); return; } // the path under somebody went away
    b.st = st; b.slide = null; b.mode = 'still'; b.path = []; b.repath = false; b.timer = 0;
    const act = (a: ParkActivity) => { p.activity = a; };
    switch (st) {
      case 'enter': { act('arriving'); const { gate, area } = this.state.map; this.walk(p, b, gate.at + 0.5 + (hash(p.id, 5) < 0.5 ? 1 : 0), area.z + area.d - 1.5 - Math.floor(hash(p.id, 6) * 3)); break; }
      case 'choose': act('walking'); this.detach(p, b); break; // think() decides, in the next tick at the latest
      case 'wander': act('walking'); this.detach(p, b); b.timer = 20 + Math.floor(this.random() * 40); this.stroll(p, b, b.meal > 0 ? 12 : 0); break;
      case 'toLine': { act('walking'); const a = this.at(p); if (!a || !this.usable(a)) { this.enter(p, b, 'choose'); break; } const [x, z] = this.tail(a); this.walk(p, b, x, z); break; }
      case 'line': act('queueing'); b.waited = 0; b.slot = -1; break;
      case 'board': case 'alight': act('boarding'); break;
      case 'ride': act('riding'); break;
      case 'toShop': { act('buying'); const f = p.attractionId === null ? null : this.fronts.get(p.attractionId)?.entry; if (f) this.walk(p, b, f[0], f[1]); else this.enter(p, b, 'choose'); break; }
      case 'shop': { act('buying'); const a = this.at(p)!, c = at3(a, 0, 0); b.timer = ATTRACTIONS[a.type].time * T; this.look.set(p.id, Math.atan2(c[0] - p.x, c[2] - p.z)); break; }
      case 'toLoo': case 'fromLoo': act('toilet'); break;
      case 'loo': act('toilet'); b.timer = ATTRACTIONS.toilets.time * T; break;
      case 'toSeat': { act('walking'); const q = this.benchOf(b); if (q) this.walk(p, b, q.ax, q.az); else this.enter(p, b, 'choose'); break; }
      case 'seat': act('sitting'); b.timer = Math.round((8 + this.random() * 8) * T); break;
      case 'toBin': case 'toFull': { act('walking'); const q = this.binOf(b); if (q) this.walk(p, b, q.x, q.z); else this.enter(p, b, st === 'toBin' ? 'choose' : 'idle'); break; }
      case 'bin': case 'empty': { act(st === 'bin' ? 'idle' : 'sweeping'); b.timer = st === 'bin' ? 8 : 3 * T; const i = this.state.scenery.find((q) => q.id === b.item); if (i) this.look.set(p.id, Math.atan2(i.x + 0.5 - p.x, i.z + 0.5 - p.z)); break; }
      case 'sick': act('dizzy'); b.timer = 3 * T; break;
      case 'party': { act('watching'); this.detach(p, b); b.timer = Math.floor(this.random() * 25); const q = this.viewFrom(p); if (q) this.walk(p, b, q[0], q[1]); break; }
      case 'out': { this.detach(p, b); act('leaving'); const [x, z] = this.gates[p.id % this.gates.length]; this.walk(p, b, x, z); break; }
      case 'idle': this.detach(p, b); act('walking'); b.timer = 20 + Math.floor(this.random() * 50); this.stroll(p, b, 26); break;
      case 'toLitter': { act('walking'); const l = this.state.litter.find((q) => q.id === b.litter); if (!l) { this.enter(p, b, 'idle'); break; } const c = this.good(l.x, l.z) ? [l.x, l.z] : this.nearest(l.x, l.z); this.walk(p, b, c[0], c[1]); break; }
      case 'sweep': act('sweeping'); b.timer = (this.state.litter.find((q) => q.id === b.litter)?.kind === 'puddle' ? 4 : 2) * T; break;
      case 'toJob': { act('walking'); const f = p.attractionId === null ? null : this.fronts.get(p.attractionId)?.fix; if (f) this.walk(p, b, f[0], f[1]); else this.enter(p, b, 'idle'); break; }
      case 'fix': { act('repairing'); const a = this.at(p)!; b.timer = Math.round(REPAIR_TIME * (a.broken ? 1 : 0.35 + 0.5 * a.wear) * T); break; }
      case 'toShow': act('walking'); break;
      case 'show': act('entertaining'); b.timer = Math.round((12 + this.random() * 8) * T); break;
    }
  }

  /** Decide, once per tick, for someone who is not gliding. */
  private think(p: ParkPerson, b: Brain) {
    const still = b.mode === 'still', t = this.state.tick, s = this.state;
    switch (b.st) {
      case 'enter': if (still) { if (p.kind === 'staff') this.enter(p, b, 'idle'); else this.choose(p, b); } break;
      case 'choose': this.choose(p, b); break;
      case 'wander':
        if (b.bag && b.meal <= 0 && (t + p.id) % 5 === 0) { this.rubbish(p, b); break; }
        if (b.meal > 0 && p.visitor!.tired > 0.25 && (t + p.id) % 30 === 0 && this.findSeat(p, b)) break;
        if (!still) break;
        if (b.wt >= 0) { this.gaze(p); b.wt = -1; }
        if (--b.timer <= 0) this.choose(p, b);
        break;
      case 'toLine': {
        const a = this.at(p), l = a && this.lines.get(a.id)!;
        if (!a || !l || !this.usable(a)) { this.tell(b, 'question', 3); this.enter(p, b, 'choose'); break; }
        if ((t + p.id) % 4 && !still) break;
        const [x, z] = this.tail(a);
        if (Math.hypot(x - p.x, z - p.z) < 2.2 || still) {
          if (a.queue.length >= l.length) { this.enter(p, b, 'choose'); break; }
          a.queue.push(p.id); this.enter(p, b, 'line');
        } else if (Math.hypot(x - b.gx, z - b.gz) > 1.2 && (t + p.id) % 12 === 0 && this.good(x, z)) { b.gx = x; b.gz = z; b.repath = true; }
        break;
      }
      case 'line':
        b.waited++;
        if (b.waited > 50 * T && b.waited % T === 0) this.annoy(p, 0.003, 'wait', this.at(p)?.type);
        if (b.waited > LINE_PATIENCE * T && !s.calm && b.slot > 0) { this.tell(b, 'clock', 5); this.annoy(p, 0.1, 'wait', this.at(p)?.type); b.been.push(p.attractionId!); this.enter(p, b, 'choose'); }
        break;
      case 'toShop': if (still) this.enter(p, b, 'shop'); break;
      case 'shop': if (still && --b.timer <= 0) this.served(p, b); break;
      case 'loo':
        if (--b.timer > 0) break;
        p.visitor!.toilet = 0; this.settled(p, 'toilet'); this.feel(p, 0.04);
        { const a = this.at(p)!, f = this.fronts.get(a.id)!.exit; a.served++; if (f) { b.st = 'fromLoo'; this.glide(b, [at3(a, 0, ATTRACTIONS.toilets.d / 2 - 0.6), [f[0], 0, f[1]]], 'choose'); } else this.send(p, b, 'choose'); }
        break;
      case 'toSeat': { if (!still) break; const q = this.benchOf(b); if (q) this.glide(b, [[q.x, 0, q.z]], 'seat', q.yaw); else this.enter(p, b, 'choose'); break; }
      case 'seat': {
        const v = p.visitor!, q = this.benchOf(b); v.tired = Math.max(0, v.tired - 1 / (14 * T)); v.nausea = Math.max(0, v.nausea - 1 / (20 * T));
        if (!q) { this.send(p, b, 'choose'); break; }
        if (b.meal > 0) break;
        if (b.bag) { this.rubbish(p, b); break; }
        if (--b.timer <= 0 && v.nausea < 0.3 && v.tired < 0.2) this.send(p, b, 'choose');
        break;
      }
      case 'toBin': if (still) this.enter(p, b, 'bin'); break;
      case 'bin': if (--b.timer <= 0) { const i = s.scenery.find((q) => q.id === b.item); if (i && i.full < 0.99) { i.full = Math.min(1, Math.round((i.full + 0.03) * 100) / 100); b.bag = null; this.setCarry(p, b); this.feel(p, 0.01); } this.enter(p, b, 'wander'); } break;
      case 'sick': if (--b.timer <= 0 && !this.findSeat(p, b)) this.enter(p, b, 'wander'); break;
      case 'party': {
        const y = s.fun?.party; if (!y) { if (--b.timer <= 0) this.enter(p, b, 'choose'); break; } // they do not all turn round at once
        if (!still || (t + p.id) % 5) break;
        const c = y.route ? paradeAt(y, (t - y.since) / T, 4, spotAt) ? spotAt : { x: y.route[0], z: y.route[1] } : { x: s.map.area.x + s.map.area.w / 2, z: s.map.area.z + 2 }; this.look.set(p.id, Math.atan2(c.x - p.x, c.z - p.z));
        break;
      }
      case 'out': if (still || b.walked > 300 * T) this.remove(p); break;
      case 'idle': if ((t + p.id) % 5 === 0 && this.work(p, b)) break; if (still && --b.timer <= 0) this.enter(p, b, 'idle'); break;
      case 'toLitter': case 'sweep': {
        const i = s.litter.findIndex((q) => q.id === b.litter);
        if (i < 0) this.enter(p, b, 'idle');
        else if (b.st === 'toLitter') { if (still) this.enter(p, b, 'sweep'); }
        else if (--b.timer <= 0) { s.litter.splice(i, 1); b.litter = null; if (!this.work(p, b)) this.enter(p, b, 'idle'); }
        break;
      }
      case 'toFull': if (still) this.enter(p, b, 'empty'); break;
      case 'empty': if (--b.timer <= 0) { const i = s.scenery.find((q) => q.id === b.item); if (i) i.full = 0; b.item = null; if (!this.work(p, b)) this.enter(p, b, 'idle'); } break;
      case 'toJob': case 'fix': {
        const a = this.at(p);
        if (!a || !(a.wear > 0 || a.broken)) { this.enter(p, b, 'idle'); break; }
        if (b.st === 'toJob') {
          if (!still) break;
          const c = at3(a, 0, 0); this.look.set(p.id, Math.atan2(c[0] - p.x, c[2] - p.z));
          if (a.phase === 'loading' && a.seats.every((q) => q === null)) this.enter(p, b, 'fix');
          break;
        }
        if (--b.timer > 0) break;
        a.wear = 0; a.broken = false; s.repairs = s.repairs?.filter((id) => id !== a.id); if (!s.repairs?.length) delete s.repairs;
        this.events.push({ type: 'repaired', id: a.id }); this.enter(p, b, 'idle');
        break;
      }
      case 'toShow': if (still) this.enter(p, b, 'show'); break;
      case 'show': if (--b.timer <= 0) this.enter(p, b, 'idle'); break;
    }
  }
  /** Have a look at the nearest attraction. */
  private gaze(p: ParkPerson) {
    let bd = 16;
    for (const a of this.state.attractions) { const [x, , z] = at3(a, 0, 0), d = Math.hypot(x - p.x, z - p.z) - (isRide(a.type) ? 3 : 0); if (d < bd) { bd = d; this.look.set(p.id, Math.atan2(x - p.x, z - p.z)); } }
  }
  /** Something to do for a member of staff who strolls about. */
  private work(p: ParkPerson, b: Brain): boolean {
    const s = this.state, near = <Q>(list: Q[], at: (q: Q) => [number, number]) => { let best: Q | null = null, bd = Infinity; for (const q of list) { const [x, z] = at(q), d = Math.hypot(x - p.x, z - p.z); if (d < bd) { bd = d; best = q; } } return best; };
    if (p.role === 'cleaner') {
      const others = s.people.filter((q) => q !== p && q.role === p.role).map((q) => this.brains.get(q.id)!), bins = (full: number) => near(this.bins.filter((q) => s.scenery.find((i) => i.id === q.id)!.full > full && !others.some((o) => o.item === q.id)), (q) => [q.x, q.z]);
      // a full bin makes more rubbish than one sweeps up
      const over = bins(0.85), l = over ? null : near(s.litter.filter((q) => this.reach[this.grid.cell(q.x, q.z)] && !others.some((o) => o.litter === q.id)), (q) => [q.x, q.z]);
      if (l) { this.detach(p, b); b.litter = l.id; this.enter(p, b, 'toLitter'); return true; }
      const bin = over ?? bins(0.5);
      if (bin) { this.detach(p, b); b.item = bin.id; b.spot = -1; this.enter(p, b, 'toFull'); return true; }
    } else if (p.role === 'mechanic') {
      const rank = (a: Attraction) => { const k = s.repairs?.indexOf(a.id) ?? -1; return k >= 0 ? 1000 - k : a.broken ? 10 : a.wear; };
      const a = s.attractions.filter((q) => isRide(q.type) && (q.wear > 0 || q.broken) && rank(q) >= WEAR.repairAt && this.fronts.get(q.id)!.fix && !this.fixer(q.id)).sort((x, y) => rank(y) - rank(x))[0];
      if (a) { this.detach(p, b); p.attractionId = a.id; this.enter(p, b, 'toJob'); return true; }
    } else if (b.mode === 'still' && b.timer < 10) {
      const rows = s.attractions.filter((a) => a.queue.length > 2); let k = Math.floor(this.random() * rows.reduce((n, a) => n + a.queue.length, 0));
      const a = rows.find((q) => (k -= q.queue.length) < 0), mid = a && this.lines.get(a.id)![a.queue.length >> 1];
      let to: [number, number] | null = null, bd = 6;
      if (mid) for (const q of this.strolls) { const d = Math.hypot(q[0] - mid[0], q[1] - mid[1]); if (d > 1.2 && d < bd && !this.crowd[this.tileOf(...q)]) { bd = d; to = q; } }
      if (to) { this.enter(p, b, 'toShow'); this.walk(p, b, to[0], to[1]); return true; }
      if (this.random() < 0.3) { this.enter(p, b, 'show'); return true; }
    }
    return false;
  }
  private charge(p: ParkPerson, a: Attraction) {
    const v = p.visitor!; a.served++; if (!isRide(a.type)) this.state.stats.sold = (this.state.stats.sold ?? 0) + 1; else if (a.type === 'coaster') this.state.stats.coaster = (this.state.stats.coaster ?? 0) + 1;
    const amount = Math.min(a.price, v.money); // dearer since they were called up: nobody pays more than they have
    if (amount <= 0) return;
    v.money -= amount; v.spent += amount; a.earned += amount;
    if (this.state.money !== null) this.state.money += amount;
    this.events.push({ type: 'paid', personId: p.id, id: a.id, amount });
  }
  private served(p: ParkPerson, b: Brain) {
    const a = this.at(p)!, v = p.visitor!, food = FOOD[a.type];
    this.charge(p, a); if (p.guest === 'birthday') this.did('birthday');
    if (food) {
      v.carry = food; b.meal = MEAL * T; b.bag = food === 'lemonade' ? 'cup' : 'wrapper';
      if (food === 'lemonade') { v.thirst = 0; this.settled(p, 'thirsty'); v.toilet = Math.min(1, v.toilet + 0.25); } else { v.hunger = 0; this.settled(p, 'hungry'); if (food === 'popcorn') v.thirst = Math.min(1, v.thirst + 0.2); }
      this.feel(p, 0.06);
    } else { b.balloon = true; this.setCarry(p, b); this.feel(p, 0.12); this.tell(b, 'heart', 4); }
    this.enter(p, b, 'wander');
  }

  // ------------------------------------------------------------ attractions

  private runAttractions() {
    const s = this.state, held = new Set<number>();
    for (const p of s.people) if (p.role === 'mechanic' && p.attractionId !== null) { const b = this.brains.get(p.id)!; if (b.st === 'fix' || (b.st === 'toJob' && b.mode === 'still')) held.add(p.attractionId); }
    for (const a of s.attractions) {
      const def = statsOf(a), w = this.works.get(a.id)!, line = this.lines.get(a.id)!, f = this.fronts.get(a.id)!;
      a.since++; if (w.gap > 0) w.gap--;
      if (!this.usable(a)) for (const id of [...a.queue]) { const p = this.byId.get(id)!, b = this.brains.get(id)!; this.tell(b, a.broken ? 'wrench' : 'question', 4); this.annoy(p, 0.02, a.broken ? 'broken' : 'shut', a.type); this.send(p, b, 'choose'); }
      else if (a.queue.length > line.length) for (const id of a.queue.slice(line.length)) this.send(this.byId.get(id)!, this.brains.get(id)!, 'choose'); // the line got shorter
      const first = () => { const id = a.queue[0], b = id === undefined ? undefined : this.brains.get(id)!; return b && b.mode === 'still' && b.slot === 0 ? this.byId.get(id)! : null; };
      const pays = (p: ParkPerson) => { const b = this.brains.get(p.id)!; if (a.price <= p.visitor!.money && a.price <= this.worth(b, a)) return true; b.dear.push(a.id); this.tell(b, 'expensive', 5); this.annoy(p, 0.05, 'dear', a.type); this.send(p, b, 'choose'); return false; };
      if (!isRide(a.type)) {
        const seat = a.seats.indexOf(null), p = seat < 0 || w.gap || !f.entry ? null : first();
        if (p && pays(p)) {
          const b = this.brains.get(p.id)!; a.queue.shift(); a.seats[seat] = p.id; b.slot = -1;
          if (a.type !== 'toilets') this.enter(p, b, 'toShop');
          else { w.gap = 12; const x = (seat - (def.seats - 1) / 2) * 1.6, h = def.d / 2; this.enter(p, b, 'toLoo'); this.glide(b, [at3(a, 0, h - 0.6), at3(a, x, h - 1.4), at3(a, x, -0.4)], 'loo', a.rot * Math.PI / 2); }
        }
      } else if (a.phase === 'loading') {
        const on = a.seats.filter((q) => q !== null) as number[];
        w.wait = on.length ? w.wait + 1 : 0;
        const p = on.length < a.seats.length && !w.gap && w.wait < 16 * T && !held.has(a.id) ? first() : null;
        if (p && pays(p)) {
          const seat = this.seatFor(a), b = this.brains.get(p.id)!, type = a.type as RideType;
          a.queue.shift(); a.seats[seat] = p.id; b.slot = -1; w.gap = 6; this.charge(p, a); on.push(p.id);
          this.enter(p, b, 'board');
          const way = wayToSeat(type, seat, def.entry[0], a.track).map(([x, y, z]) => at3(a, x, z, y));
          this.glide(b, way, 'ride', seatPose(type, seat, 0, def.time, pose, a.track).yaw + a.rot * Math.PI / 2);
        }
        if (on.length && on.every((id) => { const b = this.brains.get(id)!; return b.st === 'ride' && b.timer > 8; }) && (on.length === a.seats.length || w.wait > 16 * T || held.has(a.id) || (w.wait > 7 * T && !a.queue.length))) { a.phase = 'running'; a.since = 0; w.wait = 0; this.events.push({ type: 'rideStart', id: a.id }); }
      } else if (a.phase === 'running') {
        a.seats.forEach((id, i) => { if (id !== null) this.seatAt(this.byId.get(id)!, a, i); });
        if (a.since >= def.time * T) {
          a.phase = 'unloading'; a.since = 0; w.gap = 5; this.events.push({ type: 'rideEnd', id: a.id });
          if (!s.calm) {
            const was = a.wear; a.wear = Math.min(1, was + WEAR.run);
            if (a.wear > 0.999) { a.broken = true; this.events.push({ type: 'broke', id: a.id }); } else if (was < WEAR.smokes && a.wear >= WEAR.smokes) this.events.push({ type: 'smoking', id: a.id });
          }
        }
      } else if (a.seats.every((q) => q === null)) { a.phase = 'loading'; a.since = 0; }
      else if (!w.gap) { const i = a.seats.findIndex((id) => id !== null && this.brains.get(id)!.st === 'ride'); if (i >= 0) { w.gap = 5; this.getOff(this.byId.get(a.seats[i]!)!, a, i); } }
      a.queue.forEach((id, n) => {
        const b = this.brains.get(id)!, p = this.byId.get(id)!;
        if (b.mode === 'slide') return;
        if (b.slot !== n) { b.slot = n; const [x, z] = line[n]; if (b.mode !== 'still' || Math.hypot(p.x - x, p.z - z) > 0.05) this.walk(p, b, x, z); }
        else if (b.mode === 'still') { const [x, z] = n ? line[n - 1] : place(def, a, def.entry[0], 0); this.face(p, Math.atan2(x - p.x, z - p.z), 0.4); }
      });
    }
  }
  /** Low seats first (the gondolas at the bottom of the wheel), otherwise anywhere. */
  private seatFor(a: Attraction): number {
    let best = -1, bs = Infinity;
    a.seats.forEach((id, i) => { if (id !== null) return; const v = Math.round(seatPose(a.type as RideType, i, 0, statsOf(a).time, pose, a.track).y * 10) * 10 + this.random(); if (v < bs) { bs = v; best = i; } });
    return best;
  }
  private seatAt(p: ParkPerson, a: Attraction, i: number) {
    const n = statsOf(a).time; seatPose(a.type as RideType, i, rideClock(a, n), n, pose, a.track);
    [p.x, p.y, p.z] = at3(a, pose.x, pose.z, pose.y); p.yaw = p.pyaw + turn(p.pyaw, pose.yaw + a.rot * Math.PI / 2);
  }
  private getOff(p: ParkPerson, a: Attraction, i: number) {
    const v = p.visitor!, b = this.brains.get(p.id)!, def = statsOf(a), back = wayToSeat(a.type as RideType, i, def.exit[0], a.track).reverse().slice(1).map(([x, y, z]) => at3(a, x, z, y)), f = this.fronts.get(a.id)!.exit ?? this.nearest(p.x, p.z);
    if (p.guest === 'trip' || (p.guest === 'star' && !b.been.includes(a.id))) this.did(p.guest);
    v.rides++; this.state.stats.rides++; b.been.push(a.id); p.seat = null;
    this.feel(p, 0.05 + def.excitement * 0.018 * (0.6 + 0.4 * def.intensity / v.maxIntensity));
    v.nausea = Math.min(1, v.nausea + def.nausea / 10 * (1.25 - v.maxNausea / 12) * (0.7 + this.random() * 0.5) * (v.hunger < 0.12 ? 1.5 : 1));
    this.tell(b, v.nausea > SICK ? 'dizzy' : def.intensity > v.maxIntensity * 0.9 && this.random() < 0.4 ? 'scared' : hash(p.id, a.id) < 0.5 ? 'star' : 'heart', 5);
    this.enter(p, b, 'alight'); this.glide(b, [...back, [f[0], 0, f[1]]], 'choose');
  }

  // ------------------------------------------------------------ movement

  private advance(p: ParkPerson, b: Brain) {
    const g = this.grid;
    let wx = b.path[b.pi], wz = b.path[b.pi + 1], last = b.pi + 2 >= b.path.length;
    const v = b.speed * (b.st === 'out' || b.st === 'toJob' ? 1.15 : 1) * (hurryLeft(this.state) ? HURRY : 1);
    if (!last && (this.state.tick + p.id) % 3 === 0 && g.los(p.x, p.z, b.path[b.pi + 2], b.path[b.pi + 3], BODY + 0.03, false, true)) { b.pi += 2; wx = b.path[b.pi]; wz = b.path[b.pi + 1]; last = b.pi + 2 >= b.path.length; }
    let dx = wx - p.x, dz = wz - p.z; const dist = Math.hypot(dx, dz);
    if (dist <= v) {
      if (last) { if (g.clear(wx, wz)) { p.x = wx; p.z = wz; } b.mode = 'still'; b.path = []; b.wt = 0; return; }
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
        if (!q || q === p || q.y > 0) continue;
        const ox = q.x - p.x, oz = q.z - p.z, d = Math.hypot(ox, oz);
        if (d > 1.05) continue;
        const ahead = d > 1e-6 ? (ox * dx + oz * dz) / d : 0;
        if (ahead < -0.4) continue;
        const lat = ox * rx + oz * rz, f = (1.05 - d) / 0.6, sameWay = Math.sin(q.yaw) * dx + Math.cos(q.yaw) * dz > 0.5;
        side += (Math.abs(lat) < 0.12 ? 1 : lat > 0 ? -1 : 1) * f;
        if (ahead > 0.6 && d < 0.8 && sameWay && this.brains.get(q.id)!.mode === 'walk') slow = Math.min(slow, q.id < p.id ? 0.45 : 0.8);
      }
    }
    side = clamp(side, -0.8, 0.8) * (last ? Math.min(1, dist) : 1);
    const fwd = Math.sqrt(1 - side * side) * slow, step = Math.min(v, dist), mx = (dx * fwd + rx * side) * step, mz = (dz * fwd + rz * side) * step, ox = p.x, oz = p.z;
    // never sidestep to where the way point is out of sight: that is how people get caught on corners
    if (g.clear(ox + mx, oz + mz) && (side === 0 || dist <= v || g.los(ox + mx, oz + mz, wx, wz, BODY))) { p.x += mx; p.z += mz; }
    else if (g.clear(ox + dx * step * slow, oz + dz * step * slow)) { p.x += dx * step * slow; p.z += dz * step * slow; }
    else {
      b.repath = true;
      if (Math.abs(dx) > 0.05 && g.clear(ox + Math.sign(dx) * Math.min(step, Math.abs(wx - ox)), oz)) p.x += Math.sign(dx) * Math.min(step, Math.abs(wx - ox));
      else if (Math.abs(dz) > 0.05 && g.clear(ox, oz + Math.sign(dz) * Math.min(step, Math.abs(wz - oz)))) p.z += Math.sign(dz) * Math.min(step, Math.abs(wz - oz));
    }
    const hx = p.x - ox, hz = p.z - oz;
    if (hx * hx + hz * hz > 1e-4) this.face(p, Math.atan2(dx * 0.6 * v + hx, dz * 0.6 * v + hz), 0.5);
  }
  private face(p: ParkPerson, yaw: number, max: number) { p.yaw += clamp(turn(p.yaw, yaw), -max, max); }
  /** Off the paths, from point to point at an even pace; a climb goes half as fast again. */
  private slideOn(p: ParkPerson, b: Brain) {
    const s = b.slide!, n = s.pts.length, x0 = p.x, z0 = p.z; let left = RAMP;
    while (left > 0 && s.k < n) {
      const dx = s.pts[s.k] - p.x, dy = s.pts[s.k + 1] - p.y, dz = s.pts[s.k + 2] - p.z, d = Math.hypot(dx, dy, dz) / (Math.abs(dy) > Math.hypot(dx, dz) * 2 ? 1.5 : 1);
      if (d <= left) { p.x = s.pts[s.k]; p.y = s.pts[s.k + 1]; p.z = s.pts[s.k + 2]; s.k += 3; left -= d; }
      else { const k = left / d; p.x += dx * k; p.y += dy * k; p.z += dz * k; left = 0; }
    }
    const hx = p.x - x0, hz = p.z - z0, moved = Math.hypot(hx, hz) > 0.04;
    if (moved) this.face(p, Math.atan2(hx, hz), 0.6);
    p.clip = moved ? s.clip : 'Idle';
    if (s.k < n) return;
    const { next, yaw } = s; b.slide = null; b.mode = 'still';
    this.enter(p, b, next);
    if (yaw !== null) this.look.set(p.id, yaw);
    if (b.st === 'ride') { const a = this.at(p); p.seat = a ? a.seats.indexOf(p.id) : null; }
  }
  private watch(p: ParkPerson, b: Brain) {
    b.walked++;
    if (++b.wt < 5 * T) return;
    const moved = Math.hypot(p.x - b.wx, p.z - b.wz);
    b.wt = 0; b.wx = p.x; b.wz = p.z;
    if (moved > 0.6 && b.walked < 180 * T) { b.stuck = 0; return; }
    if (Math.hypot(p.x - b.gx, p.z - b.gz) < 0.6) { b.mode = 'still'; b.path = []; b.repath = false; return; } // near enough
    this.debug.watchdog++;
    if (++b.stuck < 3) { b.repath = true; return; }
    this.enter(p, b, b.st === 'line' ? 'choose' : b.st === 'toShow' ? 'idle' : b.st);
  }

  // ------------------------------------------------------------ needs, looks and the books

  /** Once a second for every visitor. */
  private live(p: ParkPerson, b: Brain) {
    const v = p.visitor!, s = this.state, st = stOf(b);
    if (st === 'out') return;
    v.hunger = Math.min(1, v.hunger + 1 / 340); v.thirst = Math.min(1, v.thirst + (this.weather === 'heat' ? 1.7 : 1) / 290); v.toilet = Math.min(1, v.toilet + 1 / 400);
    for (const u of v.upset ?? []) u.much *= 0.997;
    if (st === 'ride') { this.feel(p, 0.002); return; }
    if (st !== 'seat') v.tired = Math.min(1, v.tired + 1 / 320);
    v.nausea = Math.max(0, v.nausea - 1 / 45);
    let d = this.beauty[this.grid.cell(p.x, p.z)] * 0.0025 + (this.state.fun?.party ? (st === 'party' ? 0.01 : 0.004) : 0);
    for (const [n, why] of [[v.hunger, 'hungry'], [v.thirst, 'thirsty'], [v.toilet, 'toilet'], [v.tired, 'tired']] as const) if (n > 0.85) { d -= 0.003; this.grumble(p, why, 0.003); }
    if (v.nausea > 0.5) { d -= 0.004; this.grumble(p, 'dizzy', 0.004); }
    let dirt = 0;
    for (const l of s.litter) if (Math.abs(l.x - p.x) < 2.5 && Math.abs(l.z - p.z) < 2.5) { dirt += l.kind === 'puddle' ? 0.002 : 0.001; if (b.sayFor <= 0 && this.random() < 0.06) this.tell(b, 'litter', 3); }
    for (const [x, z] of this.shows) if (Math.hypot(x - p.x, z - p.z) < 6) { d += 0.012; if (b.st === 'line') b.waited = Math.max(0, b.waited - 6); if (b.sayFor <= 0 && this.random() < 0.1) this.tell(b, 'star', 3); }
    if (dirt) this.grumble(p, 'litter', Math.min(0.003, dirt));
    this.feel(p, d - Math.min(0.003, dirt));
    if (v.nausea > SICK && has(['choose', 'wander', 'toLine'], st) && b.mode !== 'slide') this.unwell(p, b);
  }
  private unwell(p: ParkPerson, b: Brain) {
    if (this.ok(p)) {
      const v = p.visitor!; this.drop(p, 'puddle'); v.nausea = 0.25; this.annoy(p, 0.08, 'dizzy'); this.detach(p, b); this.events.push({ type: 'dizzy', personId: p.id }); this.enter(p, b, 'sick');
    }
  }
  private show(p: ParkPerson, b: Brain) {
    const t = this.state.tick, st = stOf(b), blink = (t + p.id * 37) % 120 < 45, v = p.visitor;
    if (b.sayFor > 0) b.sayFor--; else b.say = null;
    if (b.mode === 'walk') p.clip = b.path.length ? 'Walking_A' : 'Idle';
    else if (b.mode === 'still') {
      const yaw = this.look.get(p.id), sits = b.st === 'ride' || b.st === 'seat';
      if (yaw !== undefined && b.st !== 'line') { this.face(p, yaw, sits ? 0.6 : 0.3); if (Math.abs(turn(p.yaw, yaw)) < 0.01) this.look.delete(p.id); }
      p.clip = sits ? 'Sit_Chair_Idle' : has(['shop', 'sweep', 'empty', 'bin'], b.st) ? 'Interact' : b.st === 'fix' ? 'Use_Item' : b.st === 'party' ? ((t + p.id * 29) % 70 < 28 ? 'Cheer' : 'Idle') : b.st === 'show' ? ((t + p.id * 13) % 50 < 30 ? 'Cheer' : 'Interact') : b.st === 'sick' ? (b.timer > 2 * T ? 'Hit_A' : 'Idle') : b.meal > 0 && b.st === 'wander' ? 'Use_Item' : 'Idle';
    }
    if (b.mode !== 'still' || b.st === 'line') this.look.delete(p.id);
    if (!v) {
      if (b.st === 'idle') p.activity = b.mode === 'walk' ? 'walking' : 'idle';
      p.mood = has(['show', 'toShow', 'fix'], st) ? 'happy' : 'neutral';
      p.thought = st === 'toJob' ? 'wrench' : !blink ? null : st === 'fix' ? 'wrench' : has(['toLitter', 'sweep', 'toFull', 'empty'], st) ? 'broom' : st === 'show' ? 'star' : null;
      return;
    }
    if (b.st === 'wander') p.activity = b.meal > 0 ? 'eating' : b.mode === 'still' ? 'idle' : 'walking';
    else if (b.st === 'seat') p.activity = b.meal > 0 ? 'eating' : 'sitting';
    p.mood = st === 'sick' || v.nausea > SICK ? 'sad' : st === 'ride' || st === 'party' || v.happiness > 0.62 ? 'happy' : v.happiness < 0.35 ? 'sad' : 'neutral';
    const a = this.at(p), goal: ParkThought | null = a ? (isRide(a.type) ? a.type as RideType : THOUGHT_OF[a.type]!) : null;
    const need: ParkThought | null = v.toilet > 0.75 ? 'toilet' : v.thirst > 0.75 ? 'thirsty' : v.hunger > 0.75 ? 'hungry' : v.tired > 0.8 ? 'sleep' : null;
    p.thought = st === 'sick' ? 'dizzy' : b.say ? b.say : !blink ? null : st === 'out' ? (v.happiness >= 0.6 ? 'heart' : 'home') : st === 'ride' ? (p.id % 3 ? null : 'star') : st === 'line' && b.waited > 60 * T ? 'clock' : v.nausea > 0.45 ? 'dizzy' : goal ?? need ?? (v.happiness > 0.85 ? 'heart' : null);
  }

  /** Wages once a minute. They stop at an empty till, and whoever has no way to earn gets a gift: a child can always go on. */
  private accounts() {
    const s = this.state;
    if (s.tick % (10 * T)) return;
    const staff = s.people.filter((p) => p.kind === 'staff' && p.activity !== 'leaving');
    if (s.tick % (60 * T) === 0) {
      const amount = Math.min(s.money!, staff.reduce((n, p) => n + STAFF[p.role!].wage, 0));
      if (amount > 0) { this.pay(amount); this.events.push({ type: 'wages', amount }); }
    }
    const rides = s.attractions.filter((a) => isRide(a.type) && complete(a)), fit = rides.filter((a) => this.reachable(a.id));
    const need = !rides.length ? HELP_UP_TO : !fit.length ? 30 * PATH_PRICE : fit.every((a) => a.broken) && !staff.some((p) => p.role === 'mechanic') ? STAFF.mechanic.price : 0;
    if (s.money! < need) { this.events.push({ type: 'help', amount: need - s.money! }); s.money = need; }
  }
  /** Visitors per minute now: nobody comes without a ride, and a good, varied park brings more. */
  private rate(): number {
    const s = this.state, open = s.attractions.filter((a) => this.usable(a)), kinds = new Set(open.filter((a) => isRide(a.type)).map((a) => a.type)).size;
    if (!kinds || s.level?.result === 'lost') return 0;
    const here = s.people.reduce((n, p) => n + +(p.kind === 'visitor' && p.activity !== 'leaving'), 0), room = (8 + open.reduce((n, a) => n + (isRide(a.type) ? ATTRACTIONS[a.type].seats * 1.6 : 3), 0)) * (0.6 + s.rating / 120);
    return (parkLevelOf(s)?.arrivals ?? FREE_ARRIVALS) * (0.4 + s.rating / 85) * CROWD[this.weather] * (0.55 + kinds * 0.15) * clamp((room - here) / 12);
  }
  /** Joy, tidiness, variety and beauty, slowly. */
  private judgePark() {
    const s = this.state, v = s.people.filter((p) => p.kind === 'visitor' && p.activity !== 'leaving' && p.activity !== 'arriving'), kinds = new Set(s.attractions.filter((a) => this.usable(a)).map((a) => a.type));
    const joy = v.length ? v.reduce((n, p) => n + p.visitor!.happiness, 0) / v.length : 0.5, dirt = s.litter.reduce((n, l) => n + (this.reach[this.grid.cell(l.x, l.z)] ? (l.kind === 'puddle' ? 2 : 1) : 0), 0);
    const rides = [...kinds].filter(isRide).length, nice = this.strolls.reduce((n, q) => n + Math.min(1, this.beauty[this.grid.cell(...q)] * 1.4), 0) / this.strolls.length;
    const to = 100 * (0.45 * clamp(joy * 1.15) + 0.2 * (1 - clamp(dirt / (4 + this.pathCells * 0.05))) + 0.2 * (Math.min(1, rides / Math.min(5, ridesHere(s))) * 0.7 + (kinds.size - rides) / 5 * 0.3) + 0.15 * nice);
    s.rating = clamp(s.rating + clamp((to - s.rating) * 0.012, -0.5, 0.5), 0, 100);
  }
  /** The endless game goes on: a gift, a new goal, more people. */
  private nextRound(round: number) {
    const s = this.state, amount = s.money === null ? 0 : parkGift(round);
    s.level!.round = round; s.level!.base = { happy: s.stats.happyLeft, turns: s.stats.rides, sold: s.stats.sold ?? 0, coaster: s.stats.coaster ?? 0 };
    if (s.money !== null) s.money += amount;
    this.events.push({ type: 'round', round, amount });
  }
  private judge() {
    const s = this.state, l = s.level, def = parkLevelOf(s);
    if (!l || !def || l.result !== 'playing') return;
    if (!s.calm && s.rating <= def.loseAt) { l.result = 'lost'; this.events.push({ type: 'levelLost' }); }
    else if (parkProgress(s, def.goal) >= def.goal.n) {
      if (l.round) { this.nextRound(l.round + 1); return; }
      const minutes = (s.tick - l.since) / (60 * T);
      l.result = 'won'; l.stars = minutes <= def.stars[0] ? 3 : minutes <= def.stars[1] ? 2 : 1; this.events.push({ type: 'levelWon' });
    }
  }
  // ------------------------------------------------------------ things that happen, and parties

  private partying(): boolean { const y = this.state.fun?.party; return !!y && y.until - this.state.tick > 3 * T; }
  /** From the gate to the far end of the paths, for the parade; null = nowhere to go. */
  private paradeWay(): number[] | null {
    const g = this.grid, [x, z] = this.gates[0]; let best: [number, number] | null = null, bd = 12;
    for (const q of this.strolls) { const d = g.distance(x, z, ...q); if (Number.isFinite(d) && d > bd) { bd = d; best = q; } }
    const way = best && g.path(x, z, ...best); return way && way.length >= 2 ? [x + 0.5, z, ...way] : null;
  }
  private startParty(what: PartyKind) {
    const s = this.state, f = this.fun(), route = what === 'parade' ? this.paradeWay()! : undefined;
    f.party = { what, since: s.tick, until: s.tick + Math.ceil((route ? (routeLength(route) + PROCESSION) / MARCH : PARTY[what].time) * T), ...(route && { route }) }; delete f.rest;
    this.events.push({ type: 'party', what });
    for (const p of [...s.people]) { const b = this.brains.get(p.id)!; if (p.visitor && !b.slide && has(['wander', 'choose', 'toLine', 'toSeat'], b.st)) this.enter(p, b, 'party'); }
  }
  /** Beside the way of the parade, near by and not where many stand already; null = here is fine. */
  private viewFrom(p: ParkPerson): [number, number] | null {
    const r = this.state.fun?.party?.route; if (!r) return null;
    const off = (x: number, z: number): number => { let m = Infinity; for (let i = 0; i + 3 < r.length; i += 2) { const dx = r[i + 2] - r[i], dz = r[i + 3] - r[i + 1], k = clamp(((x - r[i]) * dx + (z - r[i + 1]) * dz) / (dx * dx + dz * dz || 1)); m = Math.min(m, Math.hypot(r[i] + dx * k - x, r[i + 1] + dz * k - z)); } return m; };
    let best: [number, number] | null = null, bs = off(p.x, p.z) > 1.3 ? -1 : -Infinity;
    for (const q of this.strolls) { const o = off(...q), v = -Math.hypot(q[0] - p.x, q[1] - p.z) * 0.2 - Math.abs(Math.min(o, 6) - 2) * (o < 1.3 ? 8 : 0.5) - this.crowd[this.tileOf(...q)] * 0.8 + hash(p.id, Math.floor(q[0] * 100 + q[1])); if (v > bs) { bs = v; best = q; } }
    return best;
  }
  private fun() { const s = this.state; return (s.fun ??= { next: s.tick + pauseOf(s, 0), count: 0, now: null }); }
  /** One more for the happening that runs, if it is about them. */
  private did(kind: ParkPerson['guest']) { const h = this.state.fun?.now; if (h && h.kind === kind && ++h.done >= h.need) this.happened(true); }
  private happened(won: boolean) {
    const s = this.state, f = s.fun!, h = f.now!, amount = won && s.money !== null ? h.reward : 0;
    if (won) { s.stats.handled = (s.stats.handled ?? 0) + 1; s.rating = Math.min(100, s.rating + 3); this.pay(-amount); }
    f.now = null; f.next = s.tick + pauseOf(s, f.count);
    this.events.push({ type: 'happening', what: won ? 'won' : 'lost', kind: h.kind, amount });
  }
  /** Once a second. Nothing here can make anybody lose: a happening that goes wrong is simply over. */
  private happen() {
    const s = this.state; this.weather = weatherOf(s);
    if (s.fun?.party && s.tick >= s.fun.party.until) { delete s.fun.party; s.fun.rest = s.tick + PARTY_REST * T; }
    if (!lively(s) || s.level?.result === 'lost') return;
    const f = this.fun(), h = f.now;
    if (h) {
      for (let k = 0; k < 2 && h.more > 0; k++) { h.more--; if (s.people.length < MAX_PEOPLE) this.invite(h.kind); }
      if (s.tick >= h.until) this.happened(false); return;
    }
    if (s.tick < f.next) return;
    const kind = kindOf(s, f.count), rides = s.attractions.filter((a) => isRide(a.type) && this.usable(a)), kinds = new Set(rides.map((a) => a.type)).size, treats = s.attractions.some((a) => (FOOD[a.type] || a.type === 'balloons') && this.usable(a));
    if (f.party || kinds < (kind === 'star' ? STAR_RIDES : 2) || (kind === 'birthday' && !treats)) { f.next = s.tick + 20 * T; if (!f.party) f.count++; return; } // not yet a place for that: the next kind may be
    f.count++;
    const kids = Math.min(40, 10 + rides.reduce((n, a) => n + ATTRACTIONS[a.type].seats, 0) >> 1), need = kind === 'trip' ? kids : kind === 'birthday' ? BIRTHDAY : kind === 'star' ? STAR_RIDES : DUCKS, def = HAPPENING[kind];
    f.now = { kind, until: s.tick + def.time * T, need, done: 0, reward: kind === 'trip' ? def.reward * kids : def.reward, more: kind === 'trip' ? kids : kind === 'birthday' ? BIRTHDAY : kind === 'star' ? 1 : 0 };
    if (kind === 'ducks') f.now.ducks = Array.from({ length: DUCKS }, (_, i) => { const [x, z] = this.strolls[Math.floor(((i * 0.6180339887 + hash(s.seed, f.count)) % 1) * this.strolls.length)]; return { id: s.nextId++, x, z }; });
    this.events.push({ type: 'happening', what: 'started', kind, amount: f.now.reward });
  }
  private invite(kind: (typeof HAPPENINGS)[number]) {
    const s = this.state, p = this.spawn('visitor', null), v = p.visitor!, b = this.brains.get(p.id)!; s.stats.arrived++; this.events.push({ type: 'arrived', personId: p.id });
    p.guest = kind; p.look = kind === 'star' ? 'visitor_girl' : hash(p.id, 3) < 0.5 ? 'visitor_boy' : 'visitor_girl';
    v.money = kind === 'star' ? 400 : 120; v.maxIntensity = kind === 'star' ? 10 : 8; v.maxNausea = kind === 'star' ? 10 : 8; b.gives = 2; b.stay = Math.max(b.stay, 280 * T); if (kind === 'birthday') { v.hunger = 0.6 + 0.35 * hash(p.id, 4); v.thirst = 0.7; }
  }
  /** Last line of defence: lists and people must agree. */
  private audit() {
    const s = this.state, queued = new Set<number>(), seated = new Set<number>();
    for (const a of s.attractions) {
      const q = a.queue.filter((id) => this.byId.get(id)?.attractionId === a.id && stOf(this.brains.get(id)!) === 'line');
      if (q.length !== a.queue.length) { a.queue.splice(0, a.queue.length, ...q); this.debug.repaired++; }
      for (const id of a.queue) queued.add(id);
      a.seats.forEach((id, i) => { if (id === null) return; const b = this.brains.get(id); if (this.byId.get(id)?.attractionId !== a.id || !b || !ABOARD.has(b.st)) { a.seats[i] = null; this.debug.repaired++; } else seated.add(id); });
    }
    for (const p of [...s.people]) {
      const b = this.brains.get(p.id)!, st = b.st;
      if ((st === 'line' && !queued.has(p.id)) || (ABOARD.has(st) && !seated.has(p.id)) || (JOBS.has(st) && p.attractionId === null)) { this.debug.repaired++; this.send(p, b, p.kind === 'staff' ? 'idle' : 'choose'); }
    }
  }
  private count() {
    this.crowd.fill(0); this.coming.clear();
    for (const p of this.state.people) { this.crowd[this.tileOf(p.x, p.z)]++; if (p.attractionId !== null && this.brains.get(p.id)!.st === 'toLine') this.coming.set(p.attractionId, (this.coming.get(p.attractionId) ?? 0) + 1); }
  }

  tick(): void {
    const s = this.state, g = this.grid, people = s.people;
    s.tick++;
    this.budget = ROUTES_PER_TICK;
    if (s.tick % T === 0) { this.happen(); this.pace = this.rate(); }
    if (this.pace > 0) {
      this.arrival -= this.pace / (60 * T);
      while (this.arrival <= 0) { this.arrival += 0.5 + this.random(); if (people.length < MAX_PEOPLE) { const p = this.spawn('visitor', null); s.stats.arrived++; this.events.push({ type: 'arrived', personId: p.id }); } }
    }
    for (const p of people) { p.yaw = turn(0, p.yaw); p.px = p.x; p.py = p.y; p.pz = p.z; p.pyaw = p.yaw; }
    if (s.tick % 50 === 0) this.audit();
    if (s.money !== null) this.accounts();
    this.count();
    this.shows = people.filter((p) => p.activity === 'entertaining' || (p.guest === 'star' && p.activity !== 'leaving')).map((p) => [p.x, p.z]);
    this.runAttractions();
    let here = 0;
    for (const p of [...people]) {
      const b = this.brains.get(p.id)!;
      if (p.kind === 'visitor') { if (p.activity !== 'leaving') here++; b.stay--; if (b.meal > 0) b.meal--; if ((s.tick + p.id) % T === 0) this.live(p, b); }
      if (b.st === 'ride') b.timer++;
      if (b.mode !== 'slide') this.think(p, b);
    }
    s.stats.peak = Math.max(s.stats.peak, here);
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
      if (b.mode === 'slide') { this.slideOn(p, b); const c = p.clip, off = b.slide !== null; this.show(p, b); if (off) p.clip = c; continue; }
      if (b.mode === 'walk') { if (b.path.length) this.advance(p, b); if (b.mode === 'walk') this.watch(p, b); }
      this.show(p, b);
    }
    if (s.tick % T === 0) { this.judgePark(); this.judge(); }
    this.budget = 0;
  }

  // ------------------------------------------------------------ saving

  save(): string { return JSON.stringify({ format: 'themepark', version: 2, state: this.state, engine: { arrival: this.arrival, pace: this.pace, works: this.state.attractions.map((a) => this.works.get(a.id)), look: [...this.look], brains: this.state.people.map((p) => this.brains.get(p.id)) } }); }

  static load(json: string): Park {
    const bad = (why: string): never => { throw new Error(`Το αποθηκευμένο πάρκο δεν διαβάζεται (${why})`); };
    let d: any;
    try { d = JSON.parse(json); } catch { return bad('δεν είναι έγκυρο JSON'); }
    if (!d || d.format !== 'themepark') return bad('δεν είναι αρχείο του πάρκου');
    if (![1, 2].includes(d.version) || d.state?.version !== 1 || d.state.kind !== 'park') return bad(`άγνωστη έκδοση ${d.version}`);
    try { const p = Park.read(d.state, d.engine, bad); if (d.version === 1) p.dearer(); return p; } catch (e) { if (e instanceof TypeError) return bad('λείπουν στοιχεία'); throw e; }
  }
  /** Parks saved before tickets and purses were doubled (version 1). */
  private dearer() {
    for (const a of this.state.attractions) { a.price *= 2; a.earned *= 2; }
    for (const { visitor: v } of this.state.people) if (v) { v.money *= 2; v.spent *= 2; }
  }
  private static read(s: ParkState, e: any, bad: (why: string) => never): Park {
    const num = Number.isFinite, int = Number.isInteger, need = (ok: unknown, why: string) => { if (!ok) bad(why); };
    const unit = (v: unknown) => num(v) && (v as number) >= 0 && (v as number) <= 1, rot = (v: unknown) => [0, 1, 2, 3].includes(v as number), M = s.map;
    need(e && Array.isArray(e.brains) && Array.isArray(e.works) && Array.isArray(e.look) && num(e.arrival) && num(e.pace) && e.pace >= 0, 'λείπουν στοιχεία');
    need([s.tick, s.seed, s.nextId, s.layoutRev, s.rng].every(int) && num(s.rating) && s.rating >= 0 && s.rating <= 100 && typeof s.calm === 'boolean', 'αριθμοί');
    need(goodResting(s), 'δυνάμεις'); need(goodFun(s) && (s.stats.handled === undefined || int(s.stats.handled)), 'συμβάντα');
    need([s.stats.arrived, s.stats.happyLeft, s.stats.sadLeft, s.stats.rides, s.stats.peak, s.stats.sold ?? 0, s.stats.coaster ?? 0].every(int), 'στατιστικά');
    need(s.money === null || (int(s.money) && s.money >= 0), 'χρήματα');
    need(s.level === null || (findParkLevel(s.level.id) && (s.level.id === PARK_ENDLESS ? int(s.level.round) && s.level.round! > 0 && s.level.result !== 'won' && [undefined, true].includes(s.level.eased) && (s.level.base === undefined || (s.level.base && [s.level.base.happy, s.level.base.turns, s.level.base.sold, s.level.base.coaster].every(int))) : s.level.round === undefined && s.level.base === undefined) && int(s.level.since) && ['playing', 'won', 'lost'].includes(s.level.result) && [0, 1, 2, 3].includes(s.level.stars)), 'πίστα');
    need(grownFrom(parkLevelOf(s)?.map ?? parkMap(), M), 'χάρτης');
    need([s.paths, s.attractions, s.scenery, s.litter, s.people].every(Array.isArray) && s.paths.length === M.w * M.d / 4 && s.paths.every((v) => v === 0 || v === 1), 'λίστες');
    const fixed = new Set(fixedTiles(M).map(([x, z]) => tileIndex(M, x, z))), n = M.w / TILE, inA = (x: number, z: number) => inRect(M.area, x, z);
    s.paths.forEach((v, i) => need(fixed.has(i) ? v : !v || inA((i % n) * 2, Math.floor(i / n) * 2), 'μονοπάτια'));
    const ids = new Set<number>(), fresh = (id: number) => { const ok = int(id) && id > 0 && id < s.nextId && !ids.has(id); ids.add(id); return ok; }, used = new Uint8Array(M.w * M.d);
    const lay = (cells: [number, number][], onPath: boolean) => cells.every(([x, z]) => { const c = z * M.w + x, ok = inA(x, z) && !used[c] && (onPath || !s.paths[tileIndex(M, x, z)]); used[c] = 1; return ok; });
    for (const a of s.attractions) {
      need(fresh(a.id) && Object.hasOwn(ATTRACTIONS, a.type) && int(a.x) && int(a.z) && a.x % 2 === 0 && a.z % 2 === 0 && rot(a.rot) && (a.type === 'coaster' ? typeof a.track === 'string' : a.track === undefined) && lay(cellsOf(attractionRect(a)), false), 'παιχνίδι');
      need(typeof a.open === 'boolean' && typeof a.broken === 'boolean' && int(a.price) && a.price >= 0 && unit(a.wear) && ['loading', 'running', 'unloading'].includes(a.phase) && [a.since, a.served, a.earned].every(int) && Array.isArray(a.queue) && a.seats.length === ATTRACTIONS[a.type].seats, 'παιχνίδι');
    }
    for (const i of s.scenery) need(fresh(i.id) && Object.hasOwn(SCENERY, i.type) && int(i.x) && int(i.z) && rot(i.rot) && unit(i.full) && lay(cellsOf(sceneryRect(i)), SCENERY[i.type].onPath), 'διακόσμηση');
    for (const d of s.fun?.now?.ducks ?? []) need(fresh(d.id), 'παπάκι');
    for (const l of s.litter) need(fresh(l.id) && ['wrapper', 'cup', 'puddle'].includes(l.kind) && num(l.x) && num(l.z) && l.x > 0 && l.z > 0 && l.x < M.w && l.z < M.d, 'σκουπίδι');
    need(s.repairs === undefined || s.repairs.every((id) => s.attractions.some((a) => a.id === id)), 'επισκευές');
    const people = new Map<number, ParkPerson>();
    for (const p of s.people) {
      const v = p.visitor;
      need(fresh(p.id) && [p.x, p.y, p.z, p.yaw, p.px, p.py, p.pz, p.pyaw].every(num) && p.x > 0 && p.z > 0 && p.x < M.w && p.z < M.d && (p.attractionId === null || s.attractions.some((a) => a.id === p.attractionId)) && (p.seat === null || int(p.seat)), 'άτομο');
      need(p.kind === 'staff' ? Object.hasOwn(STAFF, p.role!) && v === null : p.kind === 'visitor' && p.role === null && v && [v.hunger, v.thirst, v.toilet, v.tired, v.nausea, v.happiness].every(unit) && [v.money, v.maxIntensity, v.maxNausea, v.rides, v.spent].every((u) => num(u) && u >= 0) && [null, 'popcorn', 'ice_cream', 'lemonade', 'balloon'].includes(v.carry), 'άτομο');
      need(!v?.upset || (Array.isArray(v.upset) && v.upset.every((u: ParkUpset) => u && WHYS.includes(u.why) && (u.at === null || Object.hasOwn(ATTRACTIONS, u.at)) && num(u.much) && u.much >= 0)), 'διάθεση');
      need(LOOKS.includes(p.look) && CLIPS.includes(p.clip) && ACTIVITIES.includes(p.activity) && ['happy', 'neutral', 'sad'].includes(p.mood) && (p.guest === undefined || HAPPENINGS.includes(p.guest)) && (p.thought === null || THOUGHTS.includes(p.thought)), 'όψη ατόμου');
      people.set(p.id, p);
    }
    need(e.brains.length === s.people.length && e.works.length === s.attractions.length && e.works.every((w: Works) => int(w.wait) && int(w.gap)) && e.look.every((l: unknown) => Array.isArray(l) && l.length === 2 && people.has(l[0]) && num(l[1])), 'άτομα');
    const brains = new Map<number, Brain>(), acting = (id: number, on: boolean) => { const b = brains.get(id)!; return on ? ABOARD.has(b.st) : stOf(b) === 'line'; };
    e.brains.forEach((b: Brain, k: number) => {
      const p = s.people[k], q = b.slide, visits = STATES.indexOf(b.st) < STATES.indexOf('idle');
      need(b.id === p.id && STATES.includes(b.st) && (visits || p.kind === 'staff') && (p.kind === 'visitor' || !visits || b.st === 'enter' || b.st === 'out') && ['still', 'walk', 'slide'].includes(b.mode) && [b.speed, b.gx, b.gz, b.wx, b.wz, b.taste, b.gives].every(num) && b.speed > 0 && b.speed < 1 && [b.pi, b.timer, b.slot, b.wt, b.stuck, b.walked, b.spot, b.stay, b.meal, b.waited, b.sayFor].every(int), 'κατάσταση ατόμου');
      need(Array.isArray(b.path) && b.path.length % 2 === 0 && b.path.every(num) && b.pi >= 0 && b.pi % 2 === 0 && (!b.path.length || b.pi < b.path.length) && Array.isArray(b.been) && Array.isArray(b.dear) && typeof b.repath === 'boolean' && typeof b.balloon === 'boolean' && [null, 'wrapper', 'cup'].includes(b.bag) && (b.say === null || THOUGHTS.includes(b.say)), 'διαδρομή');
      need((b.item === null || s.scenery.some((i) => i.id === b.item)) && (b.litter === null || int(b.litter)), 'θέση');
      need((b.mode === 'slide') === (q !== null) && (!q || (q.pts.length > 0 && q.pts.length % 3 === 0 && q.pts.every(num) && int(q.k) && q.k >= 0 && q.k < q.pts.length && STATES.includes(q.next))), 'κίνηση');
      need(!(ABOARD.has(b.st) || JOBS.has(b.st) || b.st === 'line' || b.st === 'toLine') || p.attractionId !== null, 'κατάσταση ατόμου');
      brains.set(b.id, b);
    });
    for (const a of s.attractions) { const all = [...a.queue, ...a.seats.filter((q) => q !== null)] as number[]; need(all.every((id, k) => people.get(id)?.attractionId === a.id && people.get(id)!.kind === 'visitor' && all.indexOf(id) === k && acting(id, k >= a.queue.length)), 'ουρά'); }
    const park = new Park(s);
    for (const a of s.attractions) if (a.track) need(park.trackFits(a, a.id).ok, 'ράγες');
    for (const p of s.people) { park.byId.set(p.id, p); park.brains.set(p.id, brains.get(p.id)!); }
    s.attractions.forEach((a, k) => park.works.set(a.id, e.works[k]));
    park.arrival = e.arrival; park.pace = e.pace; park.look = new Map(e.look);
    return park;
  }
}

export function createPark(opts: { seed?: number; level?: number; money?: number; calm?: boolean } = {}): Park {
  const level = findParkLevel(opts.level), map: ParkMap = structuredClone(level?.map ?? parkMap()), seed = (opts.seed ?? 1) | 0;
  if (opts.level !== undefined && !level) throw new Error(`No level ${opts.level}`);
  const paths = new Array<number>(map.w * map.d / 4).fill(0); for (const [x, z] of fixedTiles(map)) paths[tileIndex(map, x, z)] = 1;
  const park = new Park({ kind: 'park', version: 1, tick: 0, seed, nextId: 1, map, paths, attractions: [], scenery: [], litter: [], people: [], rating: level?.rating ?? 40, money: opts.money ?? level?.money ?? null,
    stats: { arrived: 0, happyLeft: 0, sadLeft: 0, rides: 0, peak: 0 }, level: level ? { id: level.id, since: 0, result: 'playing', stars: 0, ...(level.id === PARK_ENDLESS && { round: 1, ...(opts.calm && { eased: true as const }) }) } : null, calm: !!opts.calm, layoutRev: 0, rng: seed });
  if (!level?.ready) return park;
  // what a lesson has ready is a gift: it costs nothing and cannot be undone
  const s = park.state, money = s.money; s.money = null;
  for (const c of level.ready) { const k = park.do(c); if (!k.ok) throw new Error(`Level ${level.id}: ${k.problem}`); }
  s.money = money;
  // an untidy park: wrappers and cups spread over its paths, the same way every time
  if (level.litter) {
    const cells = s.paths.flatMap((v, i): [number, number][] => { const n = map.w / 2, x = (i % n) * 2, z = Math.floor(i / n) * 2; return v && z < map.area.z + map.area.d ? [[x + 0.5, z + 0.6], [x + 1.5, z + 1.4]] : []; });
    for (let k = 0; k < level.litter; k++) { const [x, z] = cells[Math.floor(((k * 0.6180339887) % 1) * cells.length)]; s.litter.push({ id: s.nextId++, kind: k % 3 ? 'wrapper' : 'cup', x, z }); }
  }
  return Park.load(park.save());
}
