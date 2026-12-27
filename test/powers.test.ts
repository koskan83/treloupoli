/** The powers that points open: what they do, how long they rest, and that saved games know about it. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createSim, must, reception } from './helpers.ts';
import { createPark, must as mustPark } from './parkhelp.ts';
import { loadSim } from '../src/core/index.ts';
import { loadPark } from '../src/park/core/index.ts';
import { ALL_POWERS, COINS, POWERS, hurryLeft, restLeft, type Power } from '../src/core/powers.ts';
import { demoLayout } from '../src/core/index.ts';
import { demoPark } from '../src/park/core/index.ts';

const use = (what: Power) => ({ type: 'power', what }) as const;
const hospital = () => { const s = createSim({ seed: 4 }); demoLayout(s); for (let i = 0; i < 900; i++) s.tick(); return s; };
const fair = () => { const s = createPark({ seed: 4 }); demoPark(s); for (let i = 0; i < 900; i++) s.tick(); return s; };

test('coins rain down once, then rest', () => {
  for (const s of [createSim({ seed: 1, money: 1000 }), createPark({ seed: 1, money: 1000 })]) {
    assert.ok(s.do(use('coins')).ok); assert.equal(s.state.money, 1000 + COINS);
    assert.equal(s.do(use('coins')).ok, false); assert.equal(s.state.money, 1000 + COINS);
    assert.ok(s.drainEvents().some((e) => e.type === 'power' && e.what === 'coins' && e.amount === COINS));
    for (let i = 0; i < POWERS.coins.rest * 10; i++) s.tick();
    assert.equal(restLeft(s.state, 'coins'), 0); assert.ok(s.check(use('coins')).ok);
  }
  for (const s of [createSim({ seed: 1, money: null }), createPark({ seed: 1, money: null })]) assert.equal(s.check(use('coins')).ok, false, 'no money in this game, no coins');
});
test('hospital: joy, repair and hurry', () => {
  const s = hospital(), sick = s.state.people.filter((p) => p.kind === 'patient' && p.activity !== 'leaving'); assert.ok(sick.length > 3);
  for (const p of sick) p.patience = 0.2; must(s, use('joy')); assert.ok(sick.every((p) => p.patience === 1));
  for (const r of s.state.rooms) r.wear = 0; assert.equal(s.check(use('fix')).ok, false, 'nothing to repair');
  s.state.rooms[0].wear = 1; s.state.rooms[0].broken = true; must(s, use('fix')); assert.ok(s.state.rooms.every((r) => !r.wear && !r.broken));
  must(s, use('quick')); assert.equal(hurryLeft(s.state), 300); for (let i = 0; i < 300; i++) s.tick(); assert.equal(hurryLeft(s.state), 0); assert.ok(restLeft(s.state, 'quick') > 0);
});
test('park: joy, repair and hurry', () => {
  const s = fair(), here = s.state.people.filter((p) => p.visitor && p.activity !== 'leaving'); assert.ok(here.length > 3);
  for (const p of here) p.visitor!.happiness = 0.2; mustPark(s, use('joy')); assert.ok(here.every((p) => p.visitor!.happiness === 1));
  s.state.attractions[0].wear = 1; s.state.attractions[0].broken = true; mustPark(s, use('fix')); assert.ok(s.state.attractions.every((a) => !a.wear && !a.broken));
  mustPark(s, use('quick')); assert.equal(hurryLeft(s.state), 300);
});
test('people walk faster while they hurry', () => {
  const way = (make: () => { state: { people: { id: number; x: number; z: number }[] }; tick(): void; do(c: ReturnType<typeof use>): unknown }, on: boolean): number => {
    const s = make(); if (on) s.do(use('quick')); const steps: number[] = [];
    for (let i = 0; i < 100; i++) { const was = new Map(s.state.people.map((p) => [p.id, [p.x, p.z]])); s.tick(); for (const p of s.state.people) { const w = was.get(p.id); const d = w ? Math.hypot(p.x - w[0], p.z - w[1]) : 0; if (d > 0.03) steps.push(d); } }
    return steps.sort((a, b) => a - b)[steps.length >> 1]; // the middle one: some slide onto chairs at a pace of their own
  };
  for (const make of [hospital, fair]) assert.ok(way(make as never, true) > way(make as never, false) * 1.3);
});
test('a saved game keeps the rest, and a made up one is refused', () => {
  for (const [s, load] of [[hospital(), loadSim], [fair(), loadPark]] as const) {
    for (const p of ALL_POWERS) s.do(use(p));
    const again = load(s.save()); assert.deepEqual(again.state.resting, s.state.resting);
    for (let i = 0; i < 200; i++) { s.tick(); again.tick(); } assert.equal(again.save(), s.save());
    for (const bad of [{ fly: 3 }, { joy: 1e9 }, { joy: 'x' }, 4]) { const d = JSON.parse(s.save()); d.state.resting = bad; assert.throws(() => load(JSON.stringify(d))); }
    assert.equal(s.check(use('constructor' as Power)).ok, false);
  }
});
test('the new decorations can be placed', () => {
  const s = createSim({ seed: 1, money: 9000 }), b = s.state.map.building; reception(s);
  (['gumball', 'aquarium', 'rainbow', 'gold_duck'] as const).forEach((type, i) => must(s, { type: 'placeItem', item: { type, x: b.x + 2 + i * 5, z: b.z + 2, rot: 0 }, roomId: null }));
  assert.equal(loadSim(s.save()).state.items.length, 5);
  const p = createPark({ seed: 1, money: 9000 }), a = p.state.map.area;
  (['rainbow', 'rocket', 'color_fountain', 'gold_duck'] as const).forEach((type, i) => mustPark(p, { type: 'placeScenery', what: type, x: a.x + 1 + i * 9, z: a.z + 2, rot: 0 }));
  assert.equal(loadPark(p.save()).state.scenery.length, 4);
});
