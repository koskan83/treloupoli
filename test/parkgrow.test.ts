import assert from 'node:assert/strict';
import test from 'node:test';
import { Park, build, createPark, invariants, must, put, refuse, road, small, watch } from './parkhelp.ts';
import { GROW } from '../src/park/core/catalog.ts';
import { demoPark } from '../src/park/core/index.ts';
import { fixedTiles, tileIndex } from '../src/park/core/paths.ts';

const isPath = (p: Park, x: number, z: number) => p.state.paths[tileIndex(p.state.map, x, z)] === 1;

test('buying land costs money, gives room to build and stays after undo and loading', () => {
  const p = small(3, 'carousel', { money: 60000 }), had = p.state.money!;
  refuse(p, { type: 'buildPath', tiles: [[62, 38]] }, 'outside');
  assert.equal(p.cost({ type: 'expand', side: 'e' }), 8 * 42 * GROW.price);
  must(p, { type: 'expand', side: 'e' });
  assert.equal(p.state.money, had - 3360); assert.deepEqual(p.state.map.area, { x: 6, z: 6, w: 64, d: 42 });
  assert.ok(isPath(p, 20, 38) && isPath(p, 46, 38) && !isPath(p, 48, 38), 'paths kept their place');
  must(p, { type: 'expand', side: 's' });
  assert.deepEqual(p.state.map.area, { x: 6, z: 6, w: 64, d: 50 });
  for (const [x, z] of fixedTiles(p.state.map)) assert.ok(isPath(p, x, z));
  assert.ok(p.reachable(p.state.attractions[0].id), 'the new gate leads to the old street');
  road(p, 48, 38, 18, 2); build(p, 'teacups', 60, 40 - 2 - 10); put(p, 'park_tree', 64, 50);
  const text = p.save(); assert.equal(Park.load(text).save(), text);
  // back to before the land was bought: the money for the land stays spent, the land stays too
  while (p.undo()); assert.equal(p.state.attractions.length, 0); assert.equal(p.state.map.area.w, 64); assert.ok(isPath(p, 34, 48)); invariants(p, false);
  while (p.redo()); assert.equal(p.state.attractions.length, 2); assert.equal(p.state.scenery.length, 1); assert.ok(p.reachable(p.state.attractions[1].id));
});
test('too poor, too large, no such side, and maps nobody could have bought', () => {
  const poor = createPark({ seed: 1, money: 100 }); refuse(poor, { type: 'expand', side: 'e' }, 'noMoney'); refuse(poor, { type: 'expand', side: 'n' as 'e' }, 'notFound');
  for (const level of [undefined, 1, 11]) {
    const p = createPark({ seed: 1, level }); p.state.money = null;
    for (const side of ['e', 's'] as const) { for (let i = 0; i < 12 && p.do({ type: 'expand', side }).ok; i++); refuse(p, { type: 'expand', side }, 'full'); }
    assert.deepEqual([p.state.map.area.w, p.state.map.area.d], [GROW.maxW, GROW.maxD]); assert.equal(Park.load(p.save()).save(), p.save());
  }
  const d = JSON.parse(createPark({ seed: 1 }).save()); d.state.map.area.w += 2; d.state.map.w += 2; assert.throws(() => Park.load(JSON.stringify(d)));
  assert.equal(createPark({ seed: 1, level: 11 }).state.map.area.w < GROW.maxW, true, 'the next game starts small again');
});
for (const seed of [1, 2]) test(`a full park goes on while it grows, seed ${seed}`, () => {
  let p = createPark({ seed }); demoPark(p); p = Park.load(p.save()); p.fill(80);
  let stuck = watch(p); const go = (n: number) => { for (let t = 0; t < n; t++) { p.tick(); invariants(p); stuck(); } };
  go(600); for (const side of ['s', 'e', 's', 'e'] as const) { must(p, { type: 'expand', side }); invariants(p, false); go(500); }
  const left = p.state.stats.happyLeft + p.state.stats.sadLeft, q = Park.load(p.save()); assert.equal(q.save(), p.save()); p = q; stuck = watch(p); go(3000);
  assert.ok(p.state.stats.happyLeft + p.state.stats.sadLeft > left, 'people find the new gate');
});
