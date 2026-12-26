import assert from 'node:assert/strict';
import test from 'node:test';
import { createSim, empty, invariants, rng, watch } from './helpers.ts';
import { bigMap, demoLayout, loadSim } from '../src/core/index.ts';
import { complete } from './players.ts';

export const growing = (seed: number) => test(`growing while everything goes on, seed ${seed}`, () => {
  const s = createSim({ seed, money: 500000, map: seed % 2 ? undefined : bigMap() }), r = rng(seed * 31), stuck = watch(s);
  if (seed % 2) demoLayout(s); else complete(s);
  s.do({ type: 'setArrivalRate', perMinute: 40 });
  let grown = 0;
  for (let k = 0; k < 6000; k++) {
    if (k > 300 && r(500) === 0) { const c = { type: 'expand', side: r(2) ? 'e' : 's' } as const, said = s.check(c), did = s.do(c); assert.deepEqual(did, said); if (did.ok) grown++; }
    if (r(700) === 0) s.undo(); if (r(700) === 0) s.redo();
    s.tick(); invariants(s); stuck();
    if (k % 1000 === 0) { const text = s.save(); assert.equal(loadSim(text).save(), text); }
  }
  assert.ok(grown >= 2, `grew ${grown} times`);
  empty(s, 9000);
  assert.equal(s.state.stats.arrived, s.state.stats.cured + s.state.stats.leftAngry);
  assert.equal(s.debug.repaired, 0);
});
