import assert from 'node:assert/strict';
import test from 'node:test';
import { Park, build, createPark, invariants, must, put, rect, refuse, road } from './parkhelp.ts';
import { CARS, COASTER_SEATS, GOAL, PIECES, READY_TRACKS, advance, carPoseOf, closeTrack, coasterSeat, distanceAt, follow, frameAt, isGoal, isReady, layoutOf, tilesOf, trackPrice, type Piece } from '../src/park/core/coaster.ts';
import { ATTRACTIONS, statsOf } from '../src/park/core/catalog.ts';
import { newPose } from '../src/park/core/motion.ts';
import { trackTiles } from '../src/park/core/paths.ts';
import type { ParkEvent, Rot } from '../src/park/core/types.ts';

const [WORM, BOLT, DRAGON] = READY_TRACKS.map((t) => t.track);
test('pieces: four turns make a square, a loop moves one tile aside, tiles go with them', () => {
  for (const [p, r] of [['l', 3], ['r', 3], ['L', 5], ['R', 5]] as const) { let t = { x: 10, z: 1, dir: 0, h: 0 }; const from = { ...t }; t = advance(t, p); assert.equal(Math.abs(t.x - from.x), r); assert.equal(Math.abs(t.z - from.z), r); for (let k = 0; k < 3; k++) t = advance(t, p); assert.deepEqual(t, from); }
  assert.deepEqual(advance({ x: 10, z: 1, dir: 1, h: 4 }, 'o'), { x: 8, z: 9, dir: 1, h: 4 });
  // the curve stays over the tiles of its piece, train and all
  for (const p of Object.keys(PIECES) as Piece[]) for (let dir = 0; dir < 4; dir++) { const at = { x: dir % 2 ? 11 : 10, z: dir % 2 ? 0 : 1, dir, h: 6 }, u = tilesOf(at, p), end = advance(at, p); assert.ok(u.length); assert.equal(new Set(u.map((q) => `${q.i},${q.j}`)).size, u.length); assert.ok(Math.min(...u.map((q) => q.lo)) >= Math.min(6, end.h) && Math.max(...u.map((q) => q.hi)) >= Math.max(6, end.h)); }
});
test('the curve keeps to the tiles it asks for', () => {
  for (const track of [WORM, BOLT, DRAGON, 'suLrRlosODl'.replace('D', 'd')]) {
    const l = layoutOf(track), f = new Float32Array(9);
    l.course.tiles.forEach((tiles, k) => { for (let s = l.starts[k + 1]; s <= l.starts[k + 2]; s += 0.25) { frameAt(l, s, f); assert.ok(tiles.some((u) => f[0] + 5 >= u.i * 2 - 0.01 && f[0] + 5 <= u.i * 2 + 2.01 && f[2] + 2 >= u.j * 2 - 0.01 && f[2] + 2 <= u.j * 2 + 2.01 && f[1] - 0.75 >= u.lo - 0.5 && f[1] - 0.75 <= u.hi + 0.5), `${track} piece ${k} ${track[k]} at ${f[0]},${f[1]},${f[2]}`); } });
  }
});
test('the curve is smooth: no kinks, no sudden leaning, frames stay square', () => {
  for (const track of [WORM, BOLT, DRAGON]) {
    const l = layoutOf(track), a = new Float32Array(9), b = new Float32Array(9);
    for (let s = 0; s < l.length; s += 0.2) {
      frameAt(l, s, a); frameAt(l, s + 0.2, b);
      assert.ok(Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) - 0.2) < 0.02, `${track} gap at ${s}`);
      assert.ok(a[3] * b[3] + a[4] * b[4] + a[5] * b[5] > 0.985 && a[6] * b[6] + a[7] * b[7] + a[8] * b[8] > 0.97, `${track} kink at ${s.toFixed(1)}`);
      assert.ok(Math.abs(a[3] * a[6] + a[4] * a[7] + a[5] * a[8]) < 0.03);
    }
  }
});
test('refusals: under the ground, too high, through itself, unknown letters', () => {
  for (const [t, why, at] of [['d', 'tooLow', 0], ['UUUU', 'tooHigh', 3], ['x', 'badPiece', 0], ['llll', 'crossing', 3], ['s'.repeat(91), 'tooLong', 90]] as const) { const c = follow(t); assert.equal(c.problem, why, t); assert.equal(c.at, at, t); }
  assert.equal(follow('UUsllss').problem, null); assert.equal(follow('sUUrrrs').problem, null); // high enough to pass above
});
test('closing: comes home from anywhere sensible, and leaves out what is not free', () => {
  for (const t of ['', 's', 'uu', 'UUsDD', 'LUUUsDDDLLo', 'rrUU', 'UUsRR']) { const way = closeTrack(t); assert.ok(way, t); const c = follow(t + way); assert.ok(c.closed && isGoal(c.tips.at(-1)!), t); }
  assert.equal(closeTrack(WORM), ''); assert.equal(GOAL.h, 0);
  const way = closeTrack('uu', (u) => u.j <= 1)!, tiles = follow('uu' + way).tiles.flat(); assert.ok(tiles.every((u) => u.j <= 1));
  assert.equal(closeTrack('uu', () => false), null);
});
test('the train: runs round, needs speed for hills, gets stuck on one too high', () => {
  for (const t of READY_TRACKS) { const l = layoutOf(t.track); assert.ok(l.closed && l.ride.stuck === null && isReady(t.track), t.key); assert.ok(l.ride.time > 14 && l.ride.time < 40); assert.ok(distanceAt(l, l.ride.time) === distanceAt(l, 0)); for (let k = 1; k < l.ride.at.length; k++) assert.ok(l.ride.at[k] >= l.ride.at[k - 1]); }
  const high = 'LUUUsDDDsUUUsDDD', shut = high + closeTrack(high)!, l = layoutOf(shut); assert.ok(l.closed && l.ride.stuck !== null); assert.ok(!isReady(shut)); assert.ok(l.ride.stuck! > l.starts[10] && l.ride.stuck! < l.starts[14], 'on the second hill');
  const low = 'LUUUsDDDsUUsDD'; assert.equal(layoutOf(low + closeTrack(low)!).ride.stuck, null);
  const chained = 'LUUUsDDDsccccccsDDD'; assert.equal(layoutOf(chained + closeTrack(chained)!).ride.stuck, null); // a chain helps anywhere
  assert.ok(!isReady('UUs') && !isReady('') && !isReady(undefined));
  const f = READY_TRACKS.map((t) => layoutOf(t.track).feel); for (const k of ['excitement', 'intensity', 'nausea', 'ticket'] as const) assert.ok(f[0][k] < f[1][k] && f[1][k] < f[2][k], k);
});
test('riders sit in the cars, also upside down', () => {
  const l = layoutOf(DRAGON), a = newPose(), b = newPose(); let low = 1;
  for (let t = 0; t < l.ride.time; t += 0.1) for (let i = 0; i < COASTER_SEATS; i++) {
    coasterSeat(l, i, t, a); carPoseOf(l, i >> 2, t, b); assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1.05 && i >> 2 < CARS);
    low = Math.min(low, Math.cos(a.roll) * Math.cos(a.tilt)); // y of the upward axis
  }
  assert.ok(low < -0.95, 'the loop turns them over');
  coasterSeat(l, 0, 0, a); coasterSeat(l, 0, l.ride.time, b); assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.01);
});

for (const rot of [0, 1, 2, 3] as Rot[]) test(`a coaster in the park is ridden, front ${rot}`, () => {
  const p = createPark({ seed: 7 }), at: [number, number] = [[24, 34], [24, 24], [30, 10], [38, 14]][rot] as [number, number];
  road(p, 34, 40, 2, 4); road(p, 8, 38, 54, 2); if (rot === 1) road(p, 28, 14, 2, 24); if (rot === 2) { road(p, 60, 8, 2, 30); road(p, 20, 8, 40, 2); } if (rot === 3) road(p, 36, 10, 2, 28);
  must(p, { type: 'buildAttraction', what: 'coaster', x: at[0], z: at[1], rot, track: WORM });
  const a = p.state.attractions[0], ev: ParkEvent[] = []; assert.ok(p.reachable(a.id)); assert.equal(a.price, layoutOf(WORM).feel.ticket); p.fill(20);
  for (let t = 0; t < 4000 && p.state.stats.rides < 5; t++) { p.tick(); invariants(p); ev.push(...p.drainEvents()); }
  assert.ok(p.state.stats.rides >= 5); assert.ok(ev.some((e) => e.type === 'rideEnd')); assert.equal(Park.load(p.save()).save(), p.save());
});
test('building one: money, unfinished, changes, undo, riders get off', () => {
  const p = createPark({ seed: 3, money: 30000 }); road(p, 34, 40, 2, 4); road(p, 8, 38, 54, 2);
  const a = build(p, 'coaster', 24, 34); assert.equal(a.track, ''); assert.ok(p.state.money! < 30000 - ATTRACTIONS.coaster.price);
  p.fill(20); for (let t = 0; t < 300; t++) { p.tick(); invariants(p); } assert.equal(a.queue.length + a.served, 0, 'nobody queues for a station without rails');
  const had = p.state.money!, half = WORM.slice(0, 7); must(p, { type: 'setTrack', id: a.id, track: half }); assert.equal(p.state.money, had - trackPrice(half)); assert.ok(!isReady(a.track));
  must(p, { type: 'setTrack', id: a.id, track: WORM }); assert.equal(p.state.money, had - trackPrice(WORM)); assert.equal(a.price, statsOf(a).ticket);
  refuse(p, { type: 'setTrack', id: a.id, track: 'd' }, 'badTrack'); refuse(p, { type: 'setTrack', id: 999, track: '' }, 'notFound'); refuse(p, { type: 'setTrack', id: a.id, track: 's'.repeat(20) }, 'outside');
  for (let t = 0; t < 4000 && a.phase !== 'running'; t++) { p.tick(); invariants(p); } for (let t = 0; t < 60; t++) { p.tick(); invariants(p); } assert.equal(a.phase, 'running');
  must(p, { type: 'setTrack', id: a.id, track: WORM.slice(0, -1) }); invariants(p, false); assert.ok(a.seats.every((s) => s === null) && !a.queue.length && a.phase === 'loading');
  assert.equal(p.state.money! >= had - trackPrice(WORM) + PIECES.l.price / 2, true);
  for (let t = 0; t < 200; t++) { p.tick(); invariants(p); }
  assert.ok(p.undo()); invariants(p, false); assert.equal(a.track, WORM); assert.ok(p.undo()); assert.equal(a.track, half); assert.ok(p.undo()); assert.equal(a.track, ''); assert.ok(p.redo() && p.redo()); assert.equal(a.track, WORM);
  must(p, { type: 'removeAttraction', id: a.id });
});
test('rails and everything else keep clear of each other; high rails leave room below', () => {
  const p = createPark({}); road(p, 34, 40, 2, 4); road(p, 8, 38, 54, 2);
  const a = build(p, 'coaster', 10, 34); must(p, { type: 'setTrack', id: a.id, track: 'UUssss' });
  const t = trackTiles(a), low = t.find((u) => u.lo === 0)!, high = t.find((u) => u.lo === 8)!;
  refuse(p, { type: 'buildPath', tiles: rect(low.x, low.z) }, 'overlapsAttraction'); refuse(p, { type: 'placeScenery', what: 'flower_bed', x: low.x, z: low.z, rot: 0 }, 'overlapsAttraction');
  must(p, { type: 'buildPath', tiles: rect(high.x, high.z) }); put(p, 'park_tree', high.x + 2, high.z); refuse(p, { type: 'buildAttraction', what: 'popcorn', x: high.x, z: high.z - 2, rot: 0 }, 'overlapsAttraction');
  refuse(p, { type: 'setTrack', id: a.id, track: 'ssssssss' }, 'overlapsPath');
  const b = build(p, 'coaster', 20, 20, 3); must(p, { type: 'setTrack', id: b.id, track: 'ss' }); refuse(p, { type: 'setTrack', id: b.id, track: 'sss' }, 'overlapsAttraction');
});
test('the way home: finds one past paths and rides from every side, or says there is none', () => {
  for (const [x, z, rot] of [[26, 24, 0], [26, 24, 2], [30, 22, 1], [30, 22, 3]] as [number, number, Rot][]) {
    const p = createPark({ seed: 5 }); road(p, 34, 40, 2, 4); road(p, 8, 38, 54, 2); const a = build(p, 'coaster', x, z, rot); build(p, 'carousel', 46, 12);
    assert.equal(p.wayHome(999, 'u'), null);
    for (const start of ['UU', 'UUlD', 'uLs']) { if (!p.check({ type: 'setTrack', id: a.id, track: start }).ok) continue; const way = p.wayHome(a.id, start); assert.ok(way, `${rot} ${start}`); must(p, { type: 'setTrack', id: a.id, track: start + way }); assert.ok(layoutOf(a.track!).closed); invariants(p, false); assert.equal(p.wayHome(a.id, a.track!), ''); }
  }
  // boxed in: the end of the rails looks at the fence from close by
  const p = createPark({ seed: 5 }), a = build(p, 'coaster', 52, 24); assert.equal(p.state.map.area.x + p.state.map.area.w, 62); assert.equal(p.wayHome(a.id, ''), null);
});
