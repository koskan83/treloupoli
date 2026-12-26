import assert from 'node:assert/strict';
import test from 'node:test';
import { R, build, createSim, empty, invariants, must, run } from './helpers.ts';
import { sensible } from './players.ts';
import { demoLayout, loadSim } from '../src/core/index.ts';
import type { SimApi } from '../src/core/types.ts';

const busy = (seed: number) => { const s = createSim({ seed }); demoLayout(s); must(s, { type: 'setArrivalRate', perMinute: 25 }); return s; };
/** The same edits at the same ticks. */
function edit(s: SimApi, t: number) {
  if (t % 400 === 100) s.do({ type: 'placeItem', item: { type: 'plant_big', x: 20 + (t / 100) % 7, z: 24, rot: 0 }, roomId: null });
  if (t % 400 === 250) { const i = s.state.items.filter((q) => q.type === 'plant_big').at(-1); if (i) s.do({ type: 'removeItem', id: i.id }); }
  if (t === 900) s.do({ type: 'removeRoom', id: s.state.rooms[0].id });
}
test('same seed, same story; other seed, other story', () => {
  const a = busy(7), b = busy(7), c = busy(8);
  for (let t = 0; t < 3000; t++) { for (const s of [a, b, c]) { edit(s, t); s.tick(); } if (t % 100 === 0) assert.equal(a.save(), b.save(), `tick ${t}`); }
  assert.equal(a.save(), b.save()); assert.notEqual(a.save(), c.save());
});
test('a loaded game goes on exactly like the original', () => {
  const a = busy(11);
  for (let t = 0; t < 3000; t++) {
    edit(a, t); a.tick();
    if (t % 333 !== 0) continue;
    const text = a.save(), b = loadSim(text), c = loadSim(text), goOn = loadSim(text);
    assert.equal(b.save(), text);
    for (let k = 1; k < 200; k++) { edit(b, t + k); edit(c, t + k); b.tick(); c.tick(); }
    assert.equal(b.save(), c.save());
    // and against the one that never stopped
    const d = createSimFrom(a, 199, t);
    assert.equal(goOn.save(), text); assert.equal(b.save(), d);
  }
});
function createSimFrom(a: SimApi, ticks: number, from: number): string {
  // replay the original from scratch up to the same moment
  const s = busy(11);
  for (let t = 0; t <= from + ticks; t++) { edit(s, t); s.tick(); }
  void a; return s.save();
}
/** What the game wrote before there was a reception. */
function ancient(s: SimApi): any {
  const d = JSON.parse(s.save()), desks = new Set(d.state.items.filter((i: any) => i.type === 'reception_desk').map((i: any) => i.id));
  const gone = new Set(d.state.people.filter((p: any) => p.role === 'receptionist' || p.deskId !== null).map((p: any) => p.id));
  d.state.items = d.state.items.filter((i: any) => !desks.has(i.id)); d.state.people = d.state.people.filter((p: any) => !gone.has(p.id)); d.engine.brains = d.engine.brains.filter((b: any) => !gone.has(b.id));
  delete d.engine.phase; for (const k of ['desks', 'reputation', 'level']) delete d.state[k];
  for (const p of d.state.people) { delete p.stage; delete p.deskId; }
  return d;
}
test('a hospital from before the reception opens, gets one, and goes on', () => {
  for (const [seed, half] of [[5, false], [6, false], [7, true]] as const) {
    const a = busy(seed); for (let t = 0; t < 1500; t++) a.tick();
    const d = ancient(a);
    if (half) { d.state.desks = []; d.state.reputation = 50; d.state.level = null; for (const p of d.state.people) { p.deskId = null; p.stage = p.kind === 'staff' ? null : 'register'; } } // the days in between
    const text = JSON.stringify(d), s = loadSim(text) as ReturnType<typeof createSim>;
    assert.equal(loadSim(text).save(), s.save());
    assert.equal(s.state.desks.length, 1); assert.equal(s.state.people.filter((p) => p.role === 'receptionist').length, 1);
    assert.equal(s.state.reputation, 50); assert.equal(s.state.level, null); assert.equal(s.canUndo, false); assert.equal(s.state.money, null);
    const desk = s.state.items.find((i) => i.type === 'reception_desk')!; assert.ok(Math.hypot(desk.x - 24, desk.z - 33) < 15);
    invariants(s); const cured = s.state.stats.cured; run(s, 3000);
    assert.ok(s.state.stats.cured > cured + 15, `${s.state.stats.cured - cured}`); assert.equal(s.debug.repaired, 0);
    const again = s.save(); assert.equal(loadSim(again).save(), again); empty(s);
  }
  // no room for a desk: it opens all the same
  const s = createSim({ map: { w: 24, d: 24, building: R(6, 6, 12, 10), entrance: { side: 's', at: 6 } } }); build(s, 'gp', R(6, 6, 12, 8), { side: 's', at: 14 });
  const t = loadSim(JSON.stringify(ancient(s))); assert.equal(t.state.desks.length, 0); assert.equal(t.state.people.length, 0);
});
test('a level is saved with everything that belongs to it', () => {
  const a = createSim({ seed: 5, level: 1 }), play = sensible(a); for (let t = 0; t < 4000; t++) { a.tick(); play(); }
  const text = a.save(), b = loadSim(text); assert.equal(b.save(), text); assert.deepEqual(b.state.level, a.state.level); assert.notEqual(b.state.reputation, 50);
  for (let t = 0; t < 1500; t++) { a.tick(); b.tick(); } assert.equal(a.save(), b.save()); assert.equal(JSON.stringify(b.drainEvents().map((e) => e.type)).includes('cured'), true);
});
test('damaged saves are refused with a clear message', () => {
  const s = busy(3); run(s, 900);
  const text = s.save(), broken = (f: (d: any) => void) => { const d = JSON.parse(text); f(d); return JSON.stringify(d); };
  const bad: [string, string][] = [['empty', ''], ['cut', text.slice(0, 500)], ['null', 'null'], ['number', '5'], ['other', '{"a":1}'],
    ['version', broken((d) => { d.version = 3; })], ['state version', broken((d) => { d.state.version = 9; })],
    ['no people', broken((d) => { delete d.state.people; })], ['no engine', broken((d) => { delete d.engine; })],
    ['nan', broken((d) => { d.state.people[0].x = null; })], ['brain', broken((d) => { d.engine.brains.pop(); })], ['state name', broken((d) => { d.engine.brains[0].st = 'x'; })],
    ['room overlap', broken((d) => { d.state.rooms[1].rect = d.state.rooms[0].rect; })], ['room type', broken((d) => { d.state.rooms[0].type = 'constructor'; })],
    ['item type', broken((d) => { d.state.items[0].type = 'x'; })], ['item place', broken((d) => { d.state.items[0].x = 0; })],
    ['queue', broken((d) => { d.state.rooms[0].queue = [99999]; })], ['id twice', broken((d) => { d.state.people[1].id = d.state.people[0].id; })],
    ['map', broken((d) => { d.state.map.w = 5; })], ['look', broken((d) => { d.state.people.find((p: any) => p.kind === 'patient').look = 'zebra'; })],
    ['desk gone', broken((d) => { d.state.desks = []; })], ['desk id', broken((d) => { d.state.desks[0].itemId = d.state.rooms[0].id; })], ['desk queue', broken((d) => { d.state.desks[0].queue = [99999]; })],
    ['reputation', broken((d) => { d.state.reputation = 101; })], ['reputation gone', broken((d) => { delete d.state.reputation; })], ['level', broken((d) => { d.state.level = { id: 99, since: 0, result: 'playing' }; })], ['result', broken((d) => { d.state.level = { id: 1, since: 0, result: 'x' }; })],
    ['stage', broken((d) => { d.state.people.find((p: any) => p.kind === 'patient').stage = 'x'; })], ['desk of a person', broken((d) => { d.state.people[0].deskId = 12345; })], ['role', broken((d) => { d.state.people.find((p: any) => p.kind === 'staff').role = 'toString'; })],
    ['rect missing', broken((d) => { delete d.state.rooms[0].rect; })], ['null room', broken((d) => { d.state.rooms[0] = null; })]];
  for (const [name, t] of bad) assert.throws(() => loadSim(t), (e: Error) => { assert.match(e.message, /Το αποθηκευμένο παιχνίδι δεν διαβάζεται/, name + ': ' + e.message); return true; }, name);
  const ok = loadSim(text); assert.equal(ok.canUndo, false); assert.equal(ok.save(), text);
  invariants(s);
});
