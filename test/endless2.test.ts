import assert from 'node:assert/strict';
import test from 'node:test';
import { createPark } from './parkhelp.ts';
import { parkManager } from './parkmanager.ts';
import { PARK_ENDLESS, parkGift, parkLevelOf, parkProgress } from '../src/park/core/levels.ts';
import { loadPark } from '../src/park/core/index.ts';

test('endless park: a careful player gets far, and every round starts from nothing', () => {
  for (const seed of [5]) {
    const p = createPark({ seed, level: PARK_ENDLESS }), play = parkManager(p), at: string[] = []; let round = 1, last = 0;
    for (let t = 1; t <= 60 * 600 && p.state.level!.result === 'playing'; t++) {
      p.tick(); play();
      for (const e of p.drainEvents()) {
        assert.notEqual(e.type, 'levelWon'); if (e.type !== 'round') continue;
        assert.equal(e.round, ++round); assert.equal(e.amount, parkGift(round)); assert.equal(p.state.level!.round, round);
        assert.equal(parkProgress(p.state, parkLevelOf(p.state)!.goal), 0); at.push(`${(t / 600 - last).toFixed(1)}`); last = t / 600;
      }
    }
    console.log(`park, seed ${seed}: round ${round}, ${p.state.level!.result}, minutes per round ${at.join(' ')}, rating ${p.state.rating.toFixed(0)}, money ${p.state.money}, people ${p.state.people.length}`);
    assert.ok(round >= 7, `round ${round}`);
    const text = p.save(), b = loadPark(text); assert.equal(b.save(), text); assert.deepEqual(b.state.level, p.state.level);
  }
});
