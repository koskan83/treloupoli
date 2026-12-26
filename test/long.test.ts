import assert from 'node:assert/strict';
import test from 'node:test';
import { createSim, empty, invariants } from './helpers.ts';
import { demoLayout } from '../src/core/index.ts';

test('four hours of play without a hitch', () => {
  const s = createSim({ seed: 77 }); demoLayout(s);
  s.state.money = 5000; // with wages and gifts
  const hours = 4, life = new Map<number, number>(); let longest = 0, peak = 0;
  for (let t = 0; t < hours * 36000; t++) {
    if (t % 6000 === 0) s.do({ type: 'setArrivalRate', perMinute: [4, 8, 14, 30, 2][(t / 6000) % 5] });
    s.tick(); invariants(s);
    if (t % 10 === 0) { peak = Math.max(peak, s.state.people.length); s.drainEvents(); for (const p of s.state.people) if (p.kind === 'patient') { const n = (life.get(p.id) ?? 0) + 10; life.set(p.id, n); if (n > longest) longest = n; } }
  }
  empty(s);
  console.log(`${hours} h: ${JSON.stringify(s.state.stats)}, peak ${peak} people, longest visit ${longest / 10} s, ${JSON.stringify(s.debug)}`);
  assert.equal(s.state.stats.arrived, s.state.stats.cured + s.state.stats.leftAngry);
  assert.ok(longest < 6000); assert.equal(s.debug.repaired, 0);
});
