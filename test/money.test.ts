import assert from 'node:assert/strict';
import test from 'node:test';
import { R, build, createSim, must, reception, refuse, run, small } from './helpers.ts';
import { HELP_UP_TO, helpFor, HIRE, ITEMS, ROOMS, START_MONEY, resale, roomPrice } from '../src/core/catalog.ts';
import { loadSim } from '../src/core/index.ts';

const rich = (money = START_MONEY) => createSim({ seed: 3, money });
const DOOR = { side: 's' as const, at: 10 };

test('buying takes the price, undo gives all of it back, selling half', () => {
  const s = rich(), r = build(s, 'gp', R(6, 6, 10, 8), DOOR), price = roomPrice('gp', r.rect, s.state.items);
  assert.equal(s.state.money, START_MONEY - price);
  assert.ok(s.undo()); assert.equal(s.state.money, START_MONEY);
  assert.ok(s.redo()); assert.equal(s.state.money, START_MONEY - price);
  must(s, { type: 'placeItem', item: { type: 'bench', x: 20, z: 20, rot: 0 }, roomId: null });
  assert.equal(s.state.money, START_MONEY - price - ITEMS.bench.price);
  const bench = s.state.items.at(-1)!;
  must(s, { type: 'moveItem', id: bench.id, x: 22, z: 20, rot: 0 });
  assert.equal(s.state.money, START_MONEY - price - ITEMS.bench.price, 'moving is free');
  must(s, { type: 'removeItem', id: bench.id });
  assert.equal(s.state.money, START_MONEY - price - ITEMS.bench.price + resale(ITEMS.bench.price));
  const before = s.state.money!; must(s, { type: 'removeRoom', id: r.id });
  assert.equal(s.state.money, before + resale(price));
});
test('too dear: refused, nothing changes, never below zero', () => {
  const s = rich(100);
  refuse(s, { type: 'hire', role: 'doctor' }, 'noMoney');
  refuse(s, { type: 'placeItem', item: { type: 'bench', x: 20, z: 20, rot: 0 }, roomId: null }, 'noMoney');
  refuse(s, { type: 'placeItem', item: { type: 'bench', x: 0, z: 0, rot: 0 }, roomId: null }, 'outside');
  // a sale whose money was spent again cannot be undone
  s.state.money = ITEMS.plant_big.price; must(s, { type: 'placeItem', item: { type: 'plant_big', x: 20, z: 20, rot: 0 }, roomId: null });
  must(s, { type: 'removeItem', id: s.state.items[0].id }); s.state.money = 0;
  assert.equal(s.undo(), false); assert.equal(s.state.items.length, 0); assert.equal(s.state.money, 0);
});
test('cured patients pay, staff get wages, and the books add up', () => {
  const s = small(rich(20000)); reception(s); build(s, 'gp', R(6, 6, 10, 8), DOOR); build(s, 'deflation', R(18, 6, 10, 8), { side: 's', at: 22 }); build(s, 'pharmacy', R(30, 6, 10, 8), { side: 's', at: 34 });
  must(s, { type: 'hire', role: 'doctor' }); must(s, { type: 'hire', role: 'nurse' }); must(s, { type: 'hire', role: 'nurse' }); must(s, { type: 'setArrivalRate', perMinute: 8 });
  const start = s.state.money!; let paid = 0, wages = 0, gift = 0; s.drainEvents();
  run(s, 6000);
  for (const e of s.drainEvents()) if (e.type === 'paid') paid += e.amount; else if (e.type === 'wages') wages += e.amount; else if (e.type === 'happening' && e.what === 'won') gift += e.amount;
  assert.equal(wages, 10 * (HIRE.receptionist.wage + HIRE.doctor.wage + 2 * HIRE.nurse.wage));
  assert.ok(paid >= s.state.stats.cured * (ROOMS.gp.fee + ROOMS.pharmacy.fee) && s.state.stats.cured > 20);
  assert.equal(s.state.money, start + paid + gift - wages);
  console.log(`10 min, 3 rooms: cured ${s.state.stats.cured}, angry ${s.state.stats.leftAngry}, earned ${paid}, wages ${wages}`);
  assert.ok(paid > wages * 1.5, 'a small hospital must live');
  const t = s.save(); assert.equal(loadSim(t).save(), t);
});
test('broke without a way to earn: help comes; old saves get money', () => {
  const s = rich(0); run(s, 101);
  assert.equal(s.state.money, HELP_UP_TO); assert.ok(s.drainEvents().some((e) => e.type === 'help'));
  // whatever is still missing can always be bought, ready-made furnishing included, whichever way round
  const steps = [() => build(s, 'gp', R(6, 6, 8, 6), { side: 's', at: 8 }), () => must(s, { type: 'hire', role: 'nurse' }), () => must(s, { type: 'placeItem', item: { type: 'reception_desk', x: 26, z: 22, rot: 0 }, roomId: null }),
    () => build(s, 'pharmacy', R(16, 6, 8, 6), { side: 's', at: 18 }), () => must(s, { type: 'hire', role: 'receptionist' }), () => must(s, { type: 'hire', role: 'doctor' })];
  for (const go of steps) {
    s.state.money = 0; run(s, 101);
    assert.equal(s.state.money, helpFor(s.state.desks.length > 0, new Set(s.state.rooms.map((r) => r.type)), new Set(s.state.people.map((p) => p.role!)))); assert.ok(s.state.money! > 0);
    go();
  }
  s.state.money = 0; run(s, 101); assert.equal(s.state.money, 0); // now it can earn by itself
  must(s, { type: 'setArrivalRate', perMinute: 6 }); run(s, 2000); assert.ok(s.state.money! > 0);
  const d = JSON.parse(createSim().save()); delete d.state.money; assert.equal(loadSim(JSON.stringify(d)).state.money, START_MONEY);
  // the smallest rooms with every kind of door
  for (const t of ['gp', 'deflation', 'pharmacy'] as const) for (const [w, h] of [[8, 6], [6, 8]]) for (const side of ['n', 'e', 's', 'w'] as const) for (let at = 10; at < 10 + (side === 'n' || side === 's' ? w : h); at += 2) {
    const rect = R(10, 10, w, h), items = s.autoFurnish(t, rect, { side, at })!, bare = helpFor(true, new Set(t === 'gp' ? ['deflation', 'pharmacy'] : ['gp']), new Set(['doctor', 'nurse', 'receptionist']));
    assert.ok(t === 'deflation' || roomPrice(t, rect, items) <= bare, `${t} ${roomPrice(t, rect, items)} > ${bare}`);
  }
  d.state.money = -5; assert.throws(() => loadSim(JSON.stringify(d)));
});
