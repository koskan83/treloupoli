import assert from 'node:assert/strict';
import test from 'node:test';
import { Park, build, createPark, invariants, must, put, rect, refuse, road, run, small } from './parkhelp.ts';
import { careless, keeper } from './parkplayers.ts';
import { ATTRACTIONS, PATH_PRICE, SCENERY, START_MONEY, STAFF, isRide } from '../src/park/core/catalog.ts';
import { demoPark, loadPark, parkLevelOf, parkProgress } from '../src/park/core/index.ts';
import { HELP_UP_TO } from '../src/park/core/park.ts';
import { seatPose, newPose } from '../src/park/core/motion.ts';
import type { ParkCommand, ParkEvent, RideType } from '../src/park/core/types.ts';

const RIDES = Object.keys(ATTRACTIONS).filter((t) => isRide(t as RideType) && t !== 'coaster') as RideType[]; // coasters: coaster.test.ts
const until = (p: Park, ticks: number, ok: () => boolean, each?: () => void) => { for (let t = 0; t < ticks; t++) { if (ok()) return; p.tick(); invariants(p); each?.(); } assert.fail('did not happen'); };

test('paths: price, all or nothing, the gate stays free', () => {
  const p = createPark({ money: 1000 });
  must(p, { type: 'buildPath', tiles: rect(34, 40, 2, 4) }); assert.equal(p.state.money, 1000 - 2 * PATH_PRICE);
  const again: ParkCommand = { type: 'buildPath', tiles: rect(34, 38, 2, 6) }; assert.equal(p.cost(again), PATH_PRICE); must(p, again);
  assert.equal(p.state.money, 1000 - 3 * PATH_PRICE);
  must(p, again); assert.equal(p.cost(again), 0); // nothing left to do
  refuse(p, { type: 'buildPath', tiles: [[34, 36], [4, 36]] }, 'outside'); refuse(p, { type: 'buildPath', tiles: [[33, 36]] }, 'outside'); refuse(p, { type: 'buildPath', tiles: [] }, 'notFound');
  refuse(p, { type: 'removePath', tiles: [[34, 44]] }, 'gateBlocked'); refuse(p, { type: 'removePath', tiles: [[34, 50]] }, 'outside'); refuse(p, { type: 'removePath', tiles: [[20, 20]] }, 'notFound');
  refuse(p, { type: 'buildPath', tiles: rect(6, 6, 56, 10) }, 'noMoney');
  must(p, { type: 'removePath', tiles: [[34, 38]] }); assert.equal(p.state.money, 1000 - 3 * PATH_PRICE + PATH_PRICE / 2);
  assert.ok(p.undo()); assert.ok(p.undo()); assert.ok(p.undo()); assert.equal(p.state.money, 1000); assert.ok(!p.canUndo && !p.undo());
  assert.ok(p.redo()); assert.ok(p.redo()); assert.ok(p.redo()); assert.ok(!p.canRedo); assert.equal(p.state.money, 1000 - 3 * PATH_PRICE + PATH_PRICE / 2);
});
test('attractions and scenery: places, refusals, reachability', () => {
  const p = small(1, 'carousel', { money: 20000 }), a = p.state.attractions[0]; assert.ok(p.reachable(a.id));
  refuse(p, { type: 'buildAttraction', what: 'teacups', x: 36, z: 20, rot: 0 }, 'overlapsAttraction');
  refuse(p, { type: 'buildAttraction', what: 'teacups', x: 20, z: 30, rot: 0 }, 'overlapsPath');
  refuse(p, { type: 'buildAttraction', what: 'teacups', x: 58, z: 20, rot: 0 }, 'outside'); refuse(p, { type: 'buildAttraction', what: 'teacups', x: 21, z: 10, rot: 0 }, 'outside');
  refuse(p, { type: 'buildAttraction', what: 'nothing' as RideType, x: 20, z: 10, rot: 0 }, 'notFound');
  assert.ok(!p.reachable(build(p, 'popcorn', 8, 8).id)); // allowed, it only stays empty
  refuse(p, { type: 'placeScenery', what: 'park_tree', x: 22, z: 37, rot: 0 }, 'overlapsPath');
  refuse(p, { type: 'placeScenery', what: 'park_bin', x: 34, z: 45, rot: 0 }, 'gateBlocked');
  refuse(p, { type: 'placeScenery', what: 'park_lamp', x: 40, z: 30, rot: 0 }, 'overlapsAttraction');
  const bench = put(p, 'park_bench', 24, 39, 2); refuse(p, { type: 'placeScenery', what: 'park_bin', x: 25, z: 38, rot: 0 }, 'overlapsPath'); // no way past the bench
  refuse(p, { type: 'placeScenery', what: 'park_bin', x: 25, z: 39, rot: 0 }, 'overlapsScenery'); refuse(p, { type: 'buildPath', tiles: rect(8, 8) }, 'overlapsAttraction');
  put(p, 'park_tree', 10, 30); refuse(p, { type: 'buildPath', tiles: rect(10, 30) }, 'overlapsScenery'); put(p, 'park_lamp', 14, 30); must(p, { type: 'buildPath', tiles: rect(14, 30) }); // a lamp may stand on it
  const had = p.state.money!; must(p, { type: 'removeScenery', id: bench.id }); assert.equal(p.state.money, had + SCENERY.park_bench.price / 2);
  must(p, { type: 'removeAttraction', id: a.id }); assert.equal(p.state.money, had + SCENERY.park_bench.price / 2 + ATTRACTIONS.carousel.price / 2);
  must(p, { type: 'removePath', tiles: [[34, 40]] }); assert.ok(p.undo()); assert.ok(p.undo()); assert.ok(p.reachable(a.id));
});
for (const rot of [0, 1, 2, 3] as const) test(`every ride is ridden and left again, front ${rot}`, () => {
  for (const what of RIDES) {
    const p = createPark({ seed: 5 }), d = ATTRACTIONS[what]; // an own small square round the ride
    road(p, 8, 22, 54, 2); road(p, 34, 24, 2, 20);
    if (rot === 0) build(p, what, 14, 22 - d.d); else if (rot === 2) build(p, what, 14, 24, 2); else { road(p, rot === 1 ? 26 : 12, 24, 2, 20); build(p, what, rot === 1 ? 26 - d.d : 14, 26, rot); }
    const a = p.state.attractions[0], ev: ParkEvent[] = []; assert.ok(p.reachable(a.id), what); assert.ok(p.lines.get(a.id)!.length >= 5, `${what} line ${p.lines.get(a.id)!.length}`);
    until(p, 4000, () => p.state.stats.rides >= 3, () => ev.push(...p.drainEvents()));
    assert.deepEqual(ev.filter((e) => e.type === 'rideStart' || e.type === 'rideEnd').map((e) => e.type).slice(0, 2), ['rideStart', 'rideEnd']);
    const paid = ev.filter((e) => e.type === 'paid'); assert.ok(paid.length >= 3); assert.equal(a.earned, a.served * a.price);
  }
});
test('seats are where they began when a ride ends', () => {
  const a = newPose(), b = newPose();
  for (const t of RIDES) for (let i = 0; i < ATTRACTIONS[t].seats; i++) { const n = ATTRACTIONS[t].time; seatPose(t, i, 0, n, a); seatPose(t, i, n, n, b); assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.01, `${t} ${i}`); }
});
test('lines keep to the side: everybody can get past, and no two people share a place', () => {
  const p = createPark({}); demoPark(p); const all = [...p.lines.values()].flat(), g = p.grid;
  all.forEach(([x, z], i) => { assert.ok(p.reach[g.cell(x, z)]); for (const [u, v] of all.slice(0, i)) assert.ok(Math.hypot(x - u, z - v) > 0.55, `${x},${z} and ${u},${v}`); });
  const taken = new Set(all.map(([x, z]) => g.cell(x, z))), seen = new Set([g.cell(34.5, 57.5)]), todo = [...seen];
  while (todo.length) { const c = todo.pop()!; for (const n of [c + 1, c - 1, c + g.w, c - g.w]) if (p.reach[n] && !taken.has(n) && !seen.has(n)) { seen.add(n); todo.push(n); } }
  let cut = 0; for (let c = 0; c < p.reach.length; c++) if (p.reach[c] && !taken.has(c) && !seen.has(c)) cut++;
  assert.ok(cut < 4, `${cut} cells behind queues`);
});
test('a breakdown is gentle: everybody gets off, the queue goes, a mechanic comes, asked for rides first', () => {
  const p = small(3), a = p.state.attractions[0]; p.fill(30);
  until(p, 3000, () => a.phase === 'running'); a.wear = 0.97; p.drainEvents();
  until(p, 400, () => a.broken); assert.equal(a.phase, 'unloading'); until(p, 400, () => a.seats.every((s) => s === null)); assert.equal(a.queue.length, 0);
  run(p, 300); assert.ok(a.broken); assert.ok(p.state.people.every((q) => q.attractionId === null));
  const b = build(p, 'teacups', 22, 28); b.wear = 0.1; must(p, { type: 'repair', id: b.id }); must(p, { type: 'hire', role: 'mechanic' });
  until(p, 1500, () => b.wear === 0); assert.ok(a.broken); until(p, 1500, () => !a.broken); assert.equal(p.state.repairs, undefined);
  refuse(p, { type: 'repair', id: 9999 }, 'notFound'); a.wear = 0; refuse(p, { type: 'repair', id: a.id }, 'notNow');
});
test('shut in the middle of a run: the riders finish, nobody else comes', () => {
  const p = small(4), a = p.state.attractions[0]; p.fill(30); until(p, 3000, () => a.phase === 'running');
  must(p, { type: 'setOpen', id: a.id, open: false }); run(p, 2); assert.equal(a.queue.length, 0); assert.ok(a.seats.some((s) => s !== null));
  until(p, 600, () => a.seats.every((s) => s === null)); const n = a.served; run(p, 400); assert.equal(a.served, n);
});
test('prices: too dear for some, for everybody, and the limits', () => {
  const p = small(6), a = p.state.attractions[0]; p.fill(40); must(p, { type: 'setPrice', id: a.id, price: 120 }); assert.equal(a.price, 100);
  let said = 0; run(p, 600, () => { said += p.state.people.filter((q) => q.thought === 'expensive').length; }); assert.equal(a.served, 0); assert.ok(said > 0);
  must(p, { type: 'setPrice', id: a.id, price: 0 }); run(p, 900); assert.ok(a.served > 5); assert.equal(a.earned, 0);
  const t = build(p, 'toilets', 20, 40, 2); refuse(p, { type: 'setPrice', id: t.id, price: 1 }, 'notNow'); refuse(p, { type: 'setPrice', id: a.id, price: NaN }, 'notNow');
});
test('dearer while somebody is at the counter: they pay what they have, never more', () => {
  const p = small(12, 'carousel', { money: 20000 }), a = build(p, 'popcorn', 26, 40, 2); p.fill(30); for (const q of p.state.people) q.visitor!.hunger = 0.8;
  const at = () => p.state.people.find((q) => p.brains.get(q.id)!.st === 'shop'); until(p, 1500, () => !!at()); const q = at()!; q.visitor!.money = 7; p.drainEvents();
  must(p, { type: 'setPrice', id: a.id, price: 50 }); until(p, 100, () => q.visitor!.carry !== null); assert.equal(q.visitor!.money, 0); assert.ok(p.drainEvents().some((e) => e.type === 'paid' && e.personId === q.id && e.amount === 7))
});
test('eating, bins, litter and the cleaner', () => {
  const p = small(7); build(p, 'popcorn', 26, 40, 2); build(p, 'lemonade', 38, 40, 2); p.fill(40);
  const eats = new Set<string>(); run(p, 1500, () => { for (const q of p.state.people) if (q.activity === 'eating') eats.add(q.visitor!.carry!); });
  assert.deepEqual([...eats].sort(), ['lemonade', 'popcorn']); assert.ok(p.state.litter.length > 2);
  must(p, { type: 'hire', role: 'cleaner' }); must(p, { type: 'hire', role: 'cleaner' }); const n = p.state.litter.length; put(p, 'park_bin', 32, 39); put(p, 'park_bin', 44, 39);
  run(p, 2500); assert.ok(p.state.litter.length < n, `${p.state.litter.length} left of ${n}`); assert.ok(p.state.scenery.some((s) => s.full > 0));
  for (const s of p.state.scenery) s.full = 0.9; const before = p.state.scenery.map((s) => s.full); until(p, 1500, () => p.state.scenery.every((s, i) => s.full < before[i]));
});
test('dizzy people leave a puddle, sit down and get better', () => {
  const p = small(8, 'teacups'); put(p, 'park_bench', 24, 39, 2); p.fill(12); const q = p.state.people[0]; q.visitor!.nausea = 0.95; p.drainEvents();
  until(p, 200, () => q.activity === 'dizzy'); assert.ok(p.state.litter.some((l) => l.kind === 'puddle')); assert.ok(p.drainEvents().some((e) => e.type === 'dizzy' && e.personId === q.id)); run(p, 100); assert.ok(q.visitor!.nausea < 0.5);
});
test('staff: hire, carry, fire', () => {
  const p = small(9, 'carousel', { money: 5000 }), had = p.state.money!; must(p, { type: 'hire', role: 'mechanic' }); assert.equal(p.state.money, had - STAFF.mechanic.price);
  const m = p.state.people.at(-1)!, a = p.state.attractions[0]; run(p, 200); refuse(p, { type: 'dropStaff', id: m.id, x: 2, z: 2 }, 'outside'); must(p, { type: 'dropStaff', id: m.id, x: 10, z: 10 }); invariants(p);
  a.wear = 0.2; must(p, { type: 'dropStaff', id: m.id, x: 40, z: 33 }); assert.equal(m.attractionId, a.id); until(p, 1500, () => a.wear === 0);
  must(p, { type: 'fire', id: m.id }); refuse(p, { type: 'dropStaff', id: m.id, x: 30, z: 38 }, 'notNow'); until(p, 900, () => !p.state.people.includes(m)); refuse(p, { type: 'fire', id: m.id }, 'notFound');
});
test('money: wages, an empty till, and help so that a child can always go on', () => {
  const p = small(10, 'carousel', { money: 4000 }), a = p.state.attractions[0]; must(p, { type: 'setOpen', id: a.id, open: false }); must(p, { type: 'hire', role: 'cleaner' });
  const had = p.state.money!; run(p, 600); assert.equal(p.state.money, had - STAFF.cleaner.wage); p.state.money = 10; run(p, 600); assert.equal(p.state.money, 0);
  a.broken = true; run(p, 100); assert.equal(p.state.money, STAFF.mechanic.price); // somebody to repair it
  must(p, { type: 'removeAttraction', id: a.id }); p.state.money = 3; run(p, 100); assert.equal(p.state.money, HELP_UP_TO); assert.ok(p.drainEvents().some((e) => e.type === 'help'));
  must(p, { type: 'removePath', tiles: rect(34, 40, 2, 2) }); build(p, 'carousel', 36, 28); p.state.money = 0; run(p, 100); assert.ok(p.state.money! >= 5 * PATH_PRICE); // no way to it
});
test('calm: nothing breaks, nobody leaves sad', () => {
  const p = small(11, 'carousel', { calm: true }); p.state.attractions[0].price = 9; run(p, 9000); assert.equal(p.state.attractions[0].wear, 0); assert.equal(p.state.stats.sadLeft, 0); assert.ok(p.state.stats.happyLeft > 5);
});
const busy = (seed: number) => { const p = createPark({ seed, money: 60000 }); demoPark(p); p.fill(60); return p; };
const edit = (p: { do(c: ParkCommand): unknown; undo(): unknown; state: Park['state'] }, t: number) => {
  if (t % 300 === 50) p.do({ type: 'placeScenery', what: 'park_bin', x: 20 + (t / 50) % 9, z: 40, rot: 0 }); if (t % 300 === 120) p.do({ type: 'setOpen', id: p.state.attractions[t % 5].id, open: false }); if (t % 300 === 200) p.do({ type: 'setOpen', id: p.state.attractions[(t - 80) % 5].id, open: true });
  if (t === 700) p.do({ type: 'removeAttraction', id: p.state.attractions[1].id });
};
test('same seed, same story; saved in the middle of a ride, the story goes on', () => {
  const a = busy(7), b = busy(7), c = busy(8), copies: { at: number; p: ReturnType<typeof loadPark> }[] = []; let riding = 0;
  for (let t = 0; t < 2400; t++) {
    for (const p of [a, b, c, ...copies.map((q) => q.p)]) { edit(p, t); p.tick(); }
    if (t % 400 === 399) { const text = a.save(), p = loadPark(text); assert.equal(p.save(), text); copies.push({ at: t, p }); riding += +a.state.attractions.some((q) => q.phase === 'running'); }
    if (t % 100 === 0) { const text = a.save(); assert.equal(b.save(), text, `tick ${t}`); for (const q of copies) assert.equal(q.p.save(), text, `saved at ${q.at}, tick ${t}`); }
  }
  assert.ok(riding > 3); assert.notEqual(a.save(), c.save());
});
test('broken saves are refused with a message', () => {
  const p = busy(3); for (let t = 0; t < 900; t++) p.tick(); const text = p.save(), change = (f: (d: any) => void) => { const d = JSON.parse(text); f(d); return JSON.stringify(d); };
  for (const bad of ['', 'x', '{}', 'null', '[]', '{"format":"themehospital","version":2}', change((d) => { d.version = 3; }), change((d) => { d.state.version = 9; }), change((d) => { d.state.paths.pop(); }), change((d) => { d.state.attractions[0].x += 2; d.state.attractions[0].z += 30; }), change((d) => { d.state.attractions[0].queue.push(12345); }), change((d) => { d.engine.brains.pop(); }), change((d) => { d.state.people[0].x = null; }), change((d) => { delete d.state.people; }), change((d) => { delete d.engine; }), change((d) => { d.state.rating = 400; }), change((d) => { d.state.map.w = 10; }), change((d) => { d.engine.brains[3].st = 'fly'; }), change((d) => { d.state.scenery[0].type = 'moon'; }), change((d) => { d.state.stats = null; })]) assert.throws(() => loadPark(bad), /Το αποθηκευμένο πάρκο/, bad.slice(0, 60));
});
test('every field of a save may be damaged: it loads and runs, or is refused politely', () => {
  const p = busy(5); for (let t = 0; t < 700; t++) p.tick(); const text = p.save(); let refused = 0, fine = 0;
  const paths: (string | number)[][] = []; const walk = (o: any, at: (string | number)[]) => { if (o === null || typeof o !== 'object') { paths.push(at); return; } const k = Array.isArray(o) ? [...o.keys()].slice(0, 2) : Object.keys(o); if (!k.length) paths.push(at); for (const q of k) walk(o[q as never], [...at, q]); };
  walk(JSON.parse(text), []);
  for (const at of paths) for (const v of [null, 'x']) {
    const d = JSON.parse(text); let o = d; for (const k of at.slice(0, -1)) o = o[k]; o[at.at(-1)!] = v; let q;
    try { q = loadPark(JSON.stringify(d)); } catch (e) { assert.match((e as Error).message, /Το αποθηκευμένο πάρκο/, at.join('.')); refused++; continue; }
    fine++; for (let t = 0; t < 3; t++) q.tick();
  }
  console.log(`${paths.length} fields: ${refused} refused, ${fine} harmless`);
});
test('a park saved with the old, lower prices: tickets, takings and purses are doubled once', () => {
  const p = small(7); p.fill(20); run(p, 900); const d = JSON.parse(p.save()), n = JSON.parse(p.save()); d.version = 1; const o = Park.load(JSON.stringify(d));
  assert.equal(o.state.money, p.state.money); assert.ok(p.state.attractions[0].earned > 0);
  o.state.attractions.forEach((a, i) => { assert.equal(a.price, n.state.attractions[i].price * 2); assert.equal(a.earned, n.state.attractions[i].earned * 2); });
  o.state.people.forEach((q, i) => { if (q.visitor) { assert.equal(q.visitor.money, n.state.people[i].visitor.money * 2); assert.equal(q.visitor.spent, n.state.people[i].visitor.spent * 2); } });
  const t = o.save(); assert.equal(Park.load(t).save(), t);
});
test('the level: a sensible player wins in about 11 minutes, a careless one is not lost', () => {
  for (const seed of [21, 22]) {
    const p = createPark({ seed, level: 1 }), go = keeper(p, 20); assert.equal(p.state.money, START_MONEY); let help = 0;
    for (let t = 0; t < 24 * 600 && p.state.level!.result === 'playing'; t++) { go(); p.tick(); if (t % 10 === 0) invariants(p); help += p.drainEvents().filter((e) => e.type === 'help').length; }
    const min = p.state.tick / 600; console.log(`seed ${seed}: ${min.toFixed(1)} minutes, ${p.state.level!.stars} stars, ${JSON.stringify(p.state.stats)}, ${p.state.money} euros`);
    assert.equal(p.state.level!.result, 'won'); assert.ok(min > 8 && min < 16); assert.equal(help, 0); assert.ok(parkProgress(p.state, parkLevelOf(p.state)!.goal) >= parkLevelOf(p.state)!.goal.n);
  }
  const p = createPark({ seed: 23, level: 1 }), go = careless(p); for (let t = 0; t < 25 * 600; t++) { go(); p.tick(); }
  assert.equal(p.state.level!.result, 'playing'); const n = p.state.stats.rides; must(p, { type: 'hire', role: 'mechanic' }); run(p, 3000); assert.ok(p.state.stats.rides > n, 'the park wakes up again');
});
