import assert from 'node:assert/strict';
import test from 'node:test';
import { createSim, invariants } from './helpers.ts';
import { thinking } from './players.ts';
import { createPark } from '../src/park/core/park.ts';
import { PARK_CHAPTERS } from '../src/park/core/levels.ts';
import { keeper } from './parkplayers.ts';

test('the last hospital levels are the longest, and can be won', () => {
  for (const id of [7, 8]) {
    const s = createSim({ seed: id + 20, level: id }), play = thinking(s); let won = 0;
    for (let t = 1; t <= 36 * 600 && !won; t++) { s.tick(); play(); if (t % 10 === 0) invariants(s); for (const e of s.drainEvents()) { if (e.type === 'levelWon') won = t / 600; assert.notEqual(e.type, 'levelLost'); } }
    console.log(`level ${id}: won at ${won.toFixed(1)} min with ${s.state.level!.stars} stars`); assert.ok(won > 20); assert.ok(s.state.level!.stars >= 2); assert.equal(s.debug.repaired, 0);
  }
});
test('in the first whole levels of the park, every level takes longer than the one before', () => {
  let before = 0;
  for (const l of PARK_CHAPTERS[1].levels) {
    const p = createPark({ seed: 21, level: l.id }), play = keeper(p, 20); let won = 0;
    for (let t = 1; t <= 30 * 600 && !won; t++) { play(); p.tick(); for (const e of p.drainEvents()) if (e.type === 'levelWon') won = t / 600; }
    console.log(`park ${l.id}: won at ${won.toFixed(1)} min with ${p.state.level!.stars} stars`); assert.ok(won > before, l.name); assert.equal(p.state.level!.stars, 3); before = won;
  }
});
