import assert from 'node:assert/strict';
import test from 'node:test';
import { R, build, createSim, must, refuse } from './helpers.ts';
import { GROW } from '../src/core/catalog.ts';
import { bigMap, loadSim } from '../src/core/index.ts';

test('buying land costs money, gives room to build and stays after undo and loading', () => {
  const s = createSim({ seed: 3, money: 20000 }), wide = R(42, 6, 8, 6);
  assert.equal(s.checkRect('gp', wide).ok, false);
  assert.equal(s.cost({ type: 'expand', side: 'e' }), 8 * 28 * GROW.price);
  must(s, { type: 'expand', side: 'e' });
  assert.equal(s.state.money, 20000 - 2240);
  assert.deepEqual(s.state.map.building, R(6, 6, 44, 28));
  must(s, { type: 'expand', side: 's' });
  assert.deepEqual(s.state.map.building, R(6, 6, 44, 36));
  assert.equal(s.canUndo, false);
  build(s, 'gp', wide, { side: 's', at: 46 });
  const text = s.save(), t = loadSim(text);
  assert.equal(t.save(), text);
  assert.ok(s.undo()); assert.equal(s.state.rooms.length, 0); assert.equal(s.state.map.building.w, 44); assert.ok(s.redo());
});
test('too poor, too large, no such side', () => {
  const poor = createSim({ seed: 1, money: 100 });
  refuse(poor, { type: 'expand', side: 'e' }, 'noMoney');
  refuse(poor, { type: 'expand', side: 'n' as 'e' }, 'notFound');
  const s = createSim({ seed: 1 });
  for (const side of ['e', 's'] as const) { for (let i = 0; i < 9 && s.do({ type: 'expand', side }).ok; i++); refuse(s, { type: 'expand', side }, 'full'); }
  assert.deepEqual([s.state.map.building.w, s.state.map.building.d], [GROW.maxW, GROW.maxD]);
});
test('a default map keeps its size for the next game', () => { const s = createSim({ seed: 1, level: 4 }); must(s, { type: 'expand', side: 'e' }); assert.equal(createSim({ seed: 1, level: 4 }).state.map.building.w, 44); assert.equal(bigMap().building.w, 44); });
