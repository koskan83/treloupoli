import assert from 'node:assert/strict';
import test from 'node:test';
import { Park, createPark, invariants, rect, rng, watch } from './parkhelp.ts';
import { ATTRACTIONS, SCENERY, footprint, isRide } from '../src/park/core/catalog.ts';
import { READY_TRACKS } from '../src/park/core/coaster.ts';
import { demoPark } from '../src/park/core/index.ts';
import type { AttractionType, ParkCommand, Rot, SceneryType } from '../src/park/core/types.ts';

const KINDS = Object.keys(ATTRACTIONS) as AttractionType[], THINGS = Object.keys(SCENERY) as SceneryType[], ROLES = ['cleaner', 'mechanic', 'entertainer'] as const;
function anything(p: Park, r: (n: number) => number): ParkCommand | null {
  const s = p.state, any = <Q,>(l: Q[]) => l[r(l.length || 1)] as Q | undefined, path = () => { for (let k = 0; k < 60; k++) { const x = 6 + 2 * r(28), z = 6 + 2 * r(21); if (s.paths[(z / 2) * 34 + x / 2]) return [x, z]; } return [34, 44]; };
  const pick = r(100), staff = s.people.filter((q) => q.kind === 'staff'), a = any(s.attractions);
  if (r(40) === 0) return { type: 'party', what: r(2) ? 'parade' : 'fireworks' };
  if (s.fun?.now?.ducks?.length && r(6) === 0) return { type: 'catchDuck', id: s.fun.now.ducks[r(s.fun.now.ducks.length)].id };
  if (pick < 22) { const [x, z] = path(), n = 1 + r(8), along = r(2); return { type: 'buildPath', tiles: rect(x - 2 * r(2) * (along ? n : 1), z - 2 * r(2) * (along ? 1 : n), along ? 2 * n : 2 + 2 * r(2), along ? 2 + 2 * r(2) : 2 * n) }; }
  if (pick < 36) { // beside a path, front to it
    const [x, z] = path(), what = KINDS[r(KINDS.length)], rot = r(4) as Rot, q = ATTRACTIONS[what], [w, d] = footprint(q.w, q.d, rot), off = 2 * r(5);
    return { type: 'buildAttraction', what, rot, ...(what === 'coaster' && r(4) ? { track: READY_TRACKS[r(3)].track } : {}), ...(rot === 0 ? { x: x - off, z: z - d } : rot === 2 ? { x: x - off, z: z + 2 } : rot === 1 ? { x: x - w, z: z - off } : { x: x + 2, z: z - off }) };
  }
  if (pick < 39) { // rails: finished, half finished, or nonsense
    const c = any(s.attractions.filter((q) => q.type === 'coaster')); if (c) { const t = READY_TRACKS[r(3)].track; return { type: 'setTrack', id: c.id, track: [t, t, t.slice(0, r(t.length)), c.track + 'slrud'[r(5)]][r(4)] }; }
  }
  if (pick < 48) { const [x, z] = path(); return { type: 'placeScenery', what: THINGS[r(THINGS.length)], x: x + r(7) - 3, z: z + r(7) - 3, rot: r(4) as Rot }; }
  if (pick < 53) { const [x, z] = path(); return { type: 'removePath', tiles: rect(x, z, 2 + 2 * r(3), 2) }; }
  if (pick < 55 && (a || s.scenery.length)) { // the same thing somewhere else
    const [x, z] = path(), i = any(s.scenery), rot = r(4) as Rot; if (i && r(2)) return { type: 'moveScenery', id: i.id, x: x + r(7) - 3, z: z + r(7) - 3, rot };
    if (a) { const q = ATTRACTIONS[a.type], [w, d] = footprint(q.w, q.d, rot); return { type: 'moveAttraction', id: a.id, rot, ...(r(3) ? { x: x - (rot === 1 ? w : 0), z: z - (rot === 0 ? d : 0) } : { x: a.x + 2 * r(5) - 4, z: a.z + 2 * r(5) - 4 }) }; }
  }
  if (pick < 57 && s.attractions.length > 3) return { type: 'removeAttraction', id: a!.id };
  if (pick < 62 && s.scenery.length) return { type: 'removeScenery', id: any(s.scenery)!.id };
  if (pick < 67 && a) return { type: 'setOpen', id: a.id, open: r(4) > 0 };
  if (pick < 72 && a) return { type: 'setPrice', id: a.id, price: r(5) ? r(9) : r(60) };
  if (pick < 76) return { type: 'hire', role: ROLES[r(3)] };
  if (pick < 79 && staff.length > 4) return { type: 'fire', id: any(staff)!.id };
  if (pick < 85 && staff.length) return { type: 'dropStaff', id: any(staff)!.id, x: 5 + r(580) / 10, z: 5 + r(440) / 10 };
  if (pick < 89 && a) return { type: 'repair', id: a.id };
  if (pick < 90) return { type: 'setCalm', on: r(2) === 0 };
  return null;
}
/** The teacups and what stands round them make room for a small coaster. */
function littleTrain(p: Park) {
  const s = p.state, go = (c: ParkCommand) => assert.ok(p.do(c).ok, JSON.stringify(c)); go({ type: 'removeAttraction', id: s.attractions.find((a) => a.type === 'teacups')!.id });
  for (const i of s.scenery.filter((q) => q.x >= 8 && q.x < 34 && q.z >= 24 && q.z < 38 && !s.paths[(q.z >> 1) * 34 + (q.x >> 1)])) go({ type: 'removeScenery', id: i.id });
  go({ type: 'buildAttraction', what: 'coaster', x: 16, z: 34, rot: 0, track: 'sllsudsll' });
}
/** People in every state see things disappear, come back, close and break down. */
export const wild = (seed: number, steps = 700) => test(`park gone wild, seed ${seed}`, () => {
  let p = createPark(seed % 3 ? { seed } : { seed, level: 1, money: 300000 }); demoPark(p); littleTrain(p); p = Park.load(p.save()); p.fill(60); // nothing of the demo to undo
  const r = rng(seed * 991), did: Record<string, number> = {}, seen: Record<string, number> = {}, during: Record<string, number> = {}; let stuck = watch(p), repaired = 0, dogs = 0;
  for (let k = 0; k < steps; k++) {
    const c = anything(p, r);
    if (c) { const cost = p.cost(c), had = p.state.money, said = p.check(c), got = p.do(c); assert.deepEqual(got, said, 'check and do disagree'); if (had !== null) assert.equal(p.state.money, got.ok ? had - cost : had); const key = c.type + (got.ok ? '' : ':' + got.problem); did[key] = (did[key] ?? 0) + 1; }
    if (r(12) === 0 && p.undo()) did.undo = (did.undo ?? 0) + 1;
    if (r(20) === 0 && p.redo()) did.redo = (did.redo ?? 0) + 1;
    // take away what somebody is using right now, look, and put it back
    if (r(7) === 0) {
      const q = p.state.people[r(p.state.people.length || 1)], b = q && p.brains.get(q.id)!;
      const cmd: ParkCommand | null = !q ? null : q.kind === 'staff' ? { type: 'fire', id: q.id } : b.item !== null ? { type: 'removeScenery', id: b.item } : q.attractionId !== null ? (r(3) ? { type: 'removeAttraction', id: q.attractionId } : { type: 'setOpen', id: q.attractionId, open: false }) : b.mode === 'walk' && b.path.length ? { type: 'removePath', tiles: [[Math.floor(q.x / 2) * 2, Math.floor(q.z / 2) * 2]] } : null;
      const key = cmd ? `${cmd.type} ${b.slide ? '>' : ''}${b.st}` : ''; if (cmd && p.do(cmd).ok) { during[key] = (during[key] ?? 0) + 1; invariants(p, false); for (let t = r(40); t >= 0; t--) { p.tick(); invariants(p); } if (cmd.type === 'setOpen') p.do({ ...cmd, open: true }); else if (cmd.type === 'fire') p.do({ type: 'hire', role: q.role! }); else { const had = p.state.attractions.length; for (let t = 0; t < 30 && !p.undo(); t++) { p.tick(); invariants(p); } if (cmd.type === 'removeAttraction') assert.equal(p.state.attractions.length, had + 1); } }
    }
    if (r(8) === 0) { const a = p.state.attractions.filter((q) => isRide(q.type))[r(5)]; if (a && !p.state.calm && !a.broken) a.wear = Math.min(0.97, a.wear + 0.4); }
    if (r(10) === 0) { const v = p.state.people[r(p.state.people.length)]?.visitor; if (v) { v.nausea = 0.9; v.tired = 0.6; } }
    if (p.state.people.length < 40) p.fill(20);
    for (let t = 3 + r(22); t >= 0; t--) { p.tick(); invariants(p); stuck(); for (const q of p.state.people) { seen[q.activity] = 1; if (q.thought) seen[q.thought] = 1; } for (const e of p.drainEvents()) seen[e.type] = (seen[e.type] ?? 0) + 1; }
    if (k % 100 === 50) { const text = p.save(), q = Park.load(text); assert.equal(q.save(), text); repaired += p.debug.repaired; dogs += p.debug.watchdog; p = q; stuck = watch(p); } // and play on with the loaded one
  }
  console.log(`seed ${seed}: ${JSON.stringify(p.state.stats)} rating ${p.state.rating.toFixed(0)} watchdog ${dogs + p.debug.watchdog} ${JSON.stringify(did)} ${JSON.stringify(seen)} ${JSON.stringify(during)}`);
  assert.equal(repaired + p.debug.repaired, 0, 'lists had to be repaired');
  for (const what of ['queueing', 'boarding', 'riding', 'eating', 'sitting', 'dizzy', 'toilet', 'sweeping', 'repairing', 'entertaining', 'leaving']) assert.ok(seen[what], `never saw ${what}`);
});
