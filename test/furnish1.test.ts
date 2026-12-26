import assert from 'node:assert/strict';
import test from 'node:test';
import { R, createSim } from './helpers.ts';
import { every } from './furnish.ts';
every('deflation');
test('autoFurnish says null when it cannot', () => {
  const s = createSim();
  assert.equal(s.autoFurnish('gp', R(6, 6, 6, 6), { side: 's', at: 6 }), null);
  assert.equal(s.autoFurnish('gp', R(6, 6, 8, 6), { side: 's', at: 7 }), null);
});
