import assert from 'node:assert/strict';
import { createPark, Park } from '../src/park/core/park.ts';
import { ATTRACTIONS, isRide, place, statsOf } from '../src/park/core/catalog.ts';
import { newPose, rideClock, seatPose } from '../src/park/core/motion.ts';
import { attractionRect, trackTiles } from '../src/park/core/paths.ts';
import { ROOM } from '../src/park/core/coaster.ts';
import type { AttractionType, ParkCommand, ParkProblem, RideType, Rot, SceneryType } from '../src/park/core/types.ts';

export { createPark, Park };
export { rng } from './helpers.ts';
export function must(p: Park, c: ParkCommand) { const r = p.do(c); assert.ok(r.ok, `${JSON.stringify(c)} -> ${JSON.stringify(r)}`); }
/** check and do must agree, and a refusal must change nothing. */
export function refuse(p: Park, c: ParkCommand, problem: ParkProblem) {
  const before = p.save(), r = p.check(c);
  assert.equal(r.ok ? 'ok' : r.problem, problem, JSON.stringify(c));
  assert.deepEqual(p.do(c), r); assert.equal(p.save(), before, 'refused command changed the state');
  return r as Extract<typeof r, { ok: false }>;
}
export const rect = (x: number, z: number, w = 2, d = 2): [number, number][] => { const out: [number, number][] = []; for (let b = z; b < z + d; b += 2) for (let a = x; a < x + w; a += 2) out.push([a, b]); return out; };
export const road = (p: Park, x: number, z: number, w: number, d: number) => must(p, { type: 'buildPath', tiles: rect(x, z, w, d) });
export const build = (p: Park, what: AttractionType, x: number, z: number, rot: Rot = 0) => { must(p, { type: 'buildAttraction', what, x, z, rot }); return p.state.attractions.at(-1)!; };
export const put = (p: Park, what: SceneryType, x: number, z: number, rot: Rot = 0) => { must(p, { type: 'placeScenery', what, x, z, rot }); return p.state.scenery.at(-1)!; };
export const run = (p: Park, ticks: number, each?: () => void) => { for (let t = 0; t < ticks; t++) { p.tick(); invariants(p); each?.(); } };
/** The street in front of the gate with a ride on it. */
export function small(seed = 1, what: RideType = 'carousel', opts: { level?: number; money?: number; calm?: boolean } = {}) { const p = createPark({ seed, ...opts }); road(p, 20, 38, 28, 2); road(p, 34, 40, 2, 4); build(p, what, 36, 38 - ATTRACTIONS[what].d); return p; }

const OFF = new Set(['board', 'ride', 'alight', 'toLoo', 'loo', 'fromLoo', 'seat']), ABOARD = new Set(['board', 'ride', 'alight', 'toShop', 'shop', 'toLoo', 'loo', 'fromLoo']);
const CARRY = new Set([null, 'popcorn', 'ice_cream', 'lemonade', 'balloon']), pose = newPose();
export function invariants(p: Park, ticked = true) {
  const s = p.state, where = new Map<number, string>(), ids = new Map(s.people.map((q) => [q.id, q])), mark = (id: number, w: string) => { assert.ok(ids.has(id), `${w}: nobody ${id}`); assert.ok(!where.has(id), `${id} twice: ${where.get(id)}, ${w}`); where.set(id, w); };
  assert.equal(p.brains.size, s.people.length);
  if (s.money !== null) assert.ok(Number.isInteger(s.money) && s.money >= 0, `money ${s.money}`);
  assert.ok(s.rating >= 0 && s.rating <= 100);
  for (const a of s.attractions) {
    assert.equal(a.seats.length, ATTRACTIONS[a.type].seats); assert.ok(a.wear >= 0 && a.wear <= 1);
    a.queue.forEach((id) => { mark(id, `queue ${a.id}`); assert.equal(ids.get(id)!.attractionId, a.id); });
    assert.ok(a.queue.length <= 20);
    a.seats.forEach((id, i) => {
      if (id === null) return;
      mark(id, `seat ${a.id}`);
      const q = ids.get(id)!, b = p.brains.get(id)!; assert.equal(q.attractionId, a.id); assert.ok(ABOARD.has(b.st), `${b.st} in a seat`);
      if (!isRide(a.type)) return;
      if (a.phase === 'running') assert.equal(b.st, 'ride', 'moving with somebody not seated');
      if (b.st !== 'ride') { assert.equal(q.seat, null); return; }
      const n = statsOf(a).time; seatPose(a.type as RideType, i, rideClock(a, n), n, pose, a.track);
      const [x, z] = place(ATTRACTIONS[a.type], a, pose.x, pose.z); assert.equal(q.seat, i); assert.ok(Math.hypot(q.x - x, q.y - pose.y, q.z - z) < 1e-6, `${a.type} seat ${i} ${a.phase}: rider beside the seat ${Math.hypot(q.x - x, q.y - pose.y, q.z - z)}`);
    });
  }
  for (const q of s.people) {
    const b = p.brains.get(q.id)!, why = `${q.id} ${q.role ?? 'visitor'} ${b.st} ${b.mode} ${q.x.toFixed(2)},${q.y.toFixed(2)},${q.z.toFixed(2)}`;
    assert.ok([q.x, q.y, q.z, q.yaw].every(Number.isFinite) && q.y > -0.01, why);
    if (q.attractionId !== null) assert.ok(s.attractions.some((a) => a.id === q.attractionId), `gone: ${why}`);
    if (b.st === 'line') assert.ok(where.get(q.id)?.startsWith('queue'), why);
    else if (ABOARD.has(b.st)) assert.ok(where.get(q.id)?.startsWith('seat'), why);
    else assert.ok(!where.has(q.id), `${why} still in ${where.get(q.id)}`);
    if (b.item !== null) assert.ok(s.scenery.some((i) => i.id === b.item), `item gone: ${why}`);
    if (b.mode !== 'slide' && !OFF.has(b.st)) assert.ok(q.y === 0 && p.reach[p.grid.cell(q.x, q.z)] && p.grid.clear(q.x, q.z), `off the path: ${why}`);
    if (ticked && b.st !== 'ride') { const d = Math.hypot(q.x - q.px, q.y - q.py, q.z - q.pz); assert.ok(d < 0.37, `jump of ${d}: ${why}`); }
    assert.equal(q.visitor === null, q.kind === 'staff');
    if (q.visitor) { const v = q.visitor; assert.ok(CARRY.has(v.carry) && v.money >= 0 && [v.hunger, v.thirst, v.toilet, v.tired, v.nausea, v.happiness].every((u) => u >= 0 && u <= 1), why); }
    if (q.clip === 'Walking_A' && q.activity === 'riding') assert.fail(`walks on a ride: ${why}`);
  }
  // rails keep clear of everything
  for (const a of s.attractions) for (const t of trackTiles(a)) {
    const key = `${t.x},${t.z}`, i = t.z / 2 * (s.map.w / 2) + t.x / 2;
    if (t.lo < ROOM) { assert.ok(!s.paths[i], `rails through a path ${key}`); }
    assert.ok(!s.attractions.some((o) => { const r = attractionRect(o); return t.x < r.x + r.w && r.x < t.x + 2 && t.z < r.z + r.d && r.z < t.z + 2; }), `rails through a ride ${key}`);
  }
  for (const l of s.litter) assert.ok(!p.grid.solid[p.grid.cell(l.x, l.z)], 'litter off the path');
}
/** Nobody may be on the way to something, or stand about without a reason, for minutes on end. */
export function watch(p: Park, seconds = 200) {
  const since = new Map<number, { st: string; x: number; z: number; t: number }>();
  return () => { for (const q of p.state.people) {
    const b = p.brains.get(q.id)!, o = since.get(q.id), a = q.attractionId === null ? undefined : p.state.attractions.find((r) => r.id === q.attractionId);
    if (!o || o.st !== b.st || Math.hypot(o.x - q.x, o.z - q.z) > 2 || (a && ['running', 'unloading'].includes(a.phase))) { since.set(q.id, { st: b.st, x: q.x, z: q.z, t: p.state.tick }); continue; }
    assert.ok(p.state.tick - o.t < seconds * 10, `stuck: ${q.id} ${q.role} ${b.st} ${b.mode} at ${q.x},${q.z} going to ${b.gx},${b.gz}, ${JSON.stringify(b)}`);
  } };
}
