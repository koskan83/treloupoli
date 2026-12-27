import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/core/sim.ts';
import { worst } from '../src/core/catalog.ts';
import type { Person } from '../src/core/types.ts';
import { R, build, createSim, must, reception } from './helpers.ts';
import { Park, must as order, small } from './parkhelp.ts';

/** ticks until somebody leaves cross, and gives that person */
function cross(s: Sim, limit = 6000): Person {
  for (let t = 0; t < limit; t++) { s.tick(); for (const e of s.drainEvents()) if (e.type === 'leftAngry') return s.state.people.find((p) => p.id === e.personId)!; }
  throw new Error('nobody left');
}
const crowd = (s: Sim, perMinute = 10) => must(s, { type: 'setArrivalRate', perMinute });

test('hospital: people remember what made them cross', () => {
  const a = createSim(); crowd(a); let p = cross(a);
  assert.equal(p.mood, 'sad'); assert.deepEqual([worst(p.upset)[0].why, worst(p.upset)[0].at], ['noDesk', 'desk']);
  const b = createSim(); reception(b); crowd(b); p = cross(b);
  assert.deepEqual([worst(p.upset)[0].why, worst(p.upset)[0].at], ['noRoom', 'gp']);
  const c = createSim(); reception(c); build(c, 'gp', R(8, 8, 8, 6), { side: 's', at: 10 }); crowd(c); p = cross(c);
  assert.deepEqual([worst(p.upset)[0].why, worst(p.upset)[0].at], ['noStaff', 'gp']);
  const text = c.save(); assert.equal(Sim.load(text).save(), text);
  const bad = JSON.parse(text); bad.state.people.find((q: Person) => q.upset).upset[0].at = '<b>'; assert.throws(() => Sim.load(JSON.stringify(bad)));
});
test('hospital: nobody has a reason in calm mode', () => {
  const s = createSim(); must(s, { type: 'setCalm', on: true }); crowd(s); for (let t = 0; t < 1500; t++) s.tick();
  assert.ok(s.state.people.length && s.state.people.every((p) => !p.upset));
});
test('park: visitors remember what spoiled the visit', () => {
  const p = small(1); p.fill(40); order(p, { type: 'setPrice', id: p.state.attractions[0].id, price: 40 });
  const seen = new Set<string>(); let sad = 0;
  for (let t = 0; t < 4000; t++) { p.tick(); for (const q of p.state.people) if (q.visitor) { for (const u of q.visitor.upset ?? []) seen.add(`${u.why} ${u.at}`); if (q.mood === 'sad') { sad++; assert.ok(q.visitor.nausea > 0.6 || q.activity === 'dizzy' || worst(q.visitor.upset).length); } } }
  assert.ok(sad > 0); for (const w of ['dear carousel', 'nothing null', 'hungry null', 'tired null']) assert.ok(seen.has(w), `${w} not in ${[...seen]}`);
  const text = p.save(); assert.equal(Park.load(text).save(), text);
});
