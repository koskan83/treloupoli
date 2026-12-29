/** Seasons, weather, happenings, parties and the four newest rides. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { build, createPark, invariants, must, refuse, road, run } from './parkhelp.ts';
import { ATTRACTIONS } from '../src/park/core/catalog.ts';
import { DUCKS, HAPPENINGS, MARCH, PARTY, PARTY_REST, lively, paradeAt, partyWait, routeLength, seasonOf, weatherOf } from '../src/park/core/days.ts';
import { loadPark } from '../src/park/core/index.ts';
import { NEWER, allowed } from '../src/park/core/levels.ts';
import { LOOPS, isLoop, loopLength, loopPlace, newPose, onLoop, partPose } from '../src/park/core/motion.ts';
import type { ParkEvent } from '../src/park/core/types.ts';

function park(seed = 3) { const p = createPark({ seed, money: 90000 }); road(p, 10, 34, 48, 2); road(p, 34, 36, 2, 12); build(p, 'carousel', 12, 24); build(p, 'haunted', 22, 24); build(p, 'drop_tower', 36, 28); build(p, 'flume', 44, 24); for (const [t, x] of [['lemonade', 14], ['ice_cream', 20], ['popcorn', 26], ['balloons', 40]] as const) build(p, t, x, 36, 2); build(p, 'toilets', 46, 36, 2); must(p, { type: 'hire', role: 'cleaner' }); must(p, { type: 'hire', role: 'mechanic' }); return p; }

test('older levels stay as they were tuned; free play has seasons and weather that follow from the seed', () => {
  const old = createPark({ seed: 5, level: 21 }), free = createPark({ seed: 5 }), twin = createPark({ seed: 5 }), seen = new Set<string>(), seasons = new Set<string>();
  assert.equal(lively(old.state), false);
  for (let t = 0; t < 40000; t += 300) { old.state.tick = free.state.tick = twin.state.tick = t; assert.equal(weatherOf(old.state), 'sun'); assert.equal(weatherOf(free.state), weatherOf(twin.state)); seen.add(weatherOf(free.state)); seasons.add(seasonOf(free.state)); }
  assert.equal(seen.size, 4, [...seen].join()); assert.equal(seasons.size, 4); free.state.tick = 0; assert.equal(weatherOf(free.state), 'sun');
  for (const t of NEWER) { assert.equal(allowed(old.state, t), false); assert.equal(allowed(free.state, t), true); }
  const snow = createPark({ seed: 1, level: 63 }); assert.equal(weatherOf(snow.state), 'snow');
});

test('people arrive for happenings, prizes are paid and a saved game goes on in the same way', () => {
  const p = park(), got: Extract<ParkEvent, { type: 'happening' }>[] = []; let guests = 0, again: ReturnType<typeof loadPark> | null = null;
  run(p, 9000, () => {
    for (const e of p.drainEvents()) if (e.type === 'happening') { got.push(e); if (e.what === 'won') assert.ok(e.amount > 0); }
    guests = Math.max(guests, p.state.people.filter((q) => q.guest).length);
    if (again && p.state.tick <= 5200) { again.tick(); if (p.state.tick % 400 === 0) assert.ok(again.save() === p.save(), `another way at ${p.state.tick}`); }
    if (p.state.tick === 4000) { again = loadPark(p.save()); assert.ok(again.save() === p.save()); }
  });
  const kinds = new Set(got.filter((e) => e.what === 'started').map((e) => e.kind));
  assert.ok(kinds.size >= 3, [...kinds].join()); assert.ok(guests >= 9, `${guests}`); assert.ok(got.some((e) => e.what === 'won'), JSON.stringify(got)); assert.equal(p.state.stats.handled ?? 0, got.filter((e) => e.what === 'won').length);
});

test('ducks are caught one by one', () => {
  const p = park(4); let k = 0; while (p.state.fun?.now?.kind !== 'ducks' && k++ < 20000) p.tick(); const h = p.state.fun!.now!; assert.equal(h.ducks!.length, DUCKS);
  const before = p.state.money!; refuse(p, { type: 'catchDuck', id: -1 }, 'notFound');
  for (const d of [...h.ducks!]) must(p, { type: 'catchDuck', id: d.id });
  p.tick(); const e = p.drainEvents(); assert.equal(e.filter((v) => v.type === 'duck').length, DUCKS); assert.ok(p.state.money! > before); assert.equal(HAPPENINGS.length, 4); invariants(p);
  for (let i = 0; i < 20; i++) p.tick(); assert.notEqual(p.state.fun!.now?.kind, 'ducks');
});

test('a parade walks the paths, everybody watches, and the next party needs a rest', () => {
  const p = park(6); run(p, 1500); const cash = p.state.money!; must(p, { type: 'party', what: 'parade' }); assert.equal(p.state.money, cash - PARTY.parade.price);
  const f = p.state.fun!.party!, at = { x: 0, z: 0, yaw: 0 }, W = p.state.map.w / 2; assert.ok(f.route!.length >= 4); let watching = 0;
  for (let t = 0; t < routeLength(f.route!) / MARCH; t += 0.5) if (paradeAt(f, t, 0, at)) assert.ok(p.state.paths[Math.floor(at.z / 2) * W + Math.floor(at.x / 2)], `off the path at ${at.x},${at.z}`);
  refuse(p, { type: 'party', what: 'fireworks' }, 'notNow');
  while (p.state.tick < f.until) { p.tick(); invariants(p); watching = Math.max(watching, p.state.people.filter((q) => q.activity === 'watching').length); }
  assert.ok(watching > 3, `${watching}`); run(p, PARTY_REST * 10 + 20); assert.equal(partyWait(p.state), 0); must(p, { type: 'party', what: 'fireworks' });
  assert.equal(loadPark(p.save()).save(), p.save());
});

test('cars on a closed way never meet and end where they began', () => {
  const a = newPose(), b = newPose();
  for (const k of ['flume', 'haunted', 'park_train'] as const) {
    const n = ATTRACTIONS[k].time, o = LOOPS[k], L = loopLength(k), least = o.gap * 0.62; assert.ok(isLoop(k));
    for (let t = 0; t <= n; t += 0.1) for (let i = 1; i < o.cars; i++) { onLoop(k, loopPlace(k, i, t, n), 0, 0, 0, a); onLoop(k, loopPlace(k, i - 1, t, n), 0, 0, 0, b); const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); assert.ok(d > least, `${k} ${t.toFixed(1)}: ${d}`); }
    for (let i = 0; i < o.cars; i++) { onLoop(k, loopPlace(k, i, 0, n), 0, 0, 0, a); onLoop(k, loopPlace(k, i, n, n), 0, 0, 0, b); assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-3, `${k} ${i} of ${L}`); }
  }
  const n = ATTRACTIONS.drop_tower.time; assert.ok(Math.abs(partPose('ring', 0, 0, n, a).y) < 1e-9 && Math.abs(partPose('ring', 0, n, n, b).y) < 1e-9);
});
