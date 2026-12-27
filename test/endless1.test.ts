import assert from 'node:assert/strict';
import test from 'node:test';
import { createSim } from './helpers.ts';
import { manager } from './manager.ts';
import { ENDLESS, endlessRound, goalOf, levelOf, progress, roundGift } from '../src/core/levels.ts';
import { loadSim } from '../src/core/index.ts';

test('endless hospital: a careful player gets far, and every round starts from nothing', () => {
  for (const seed of [5]) {
    const s = createSim({ seed, level: ENDLESS }), play = manager(s), at: string[] = []; let round = 1, last = 0;
    for (let t = 1; t <= 60 * 600 && s.state.level!.result === 'playing'; t++) {
      s.tick(); play();
      for (const e of s.drainEvents()) {
        assert.notEqual(e.type, 'levelWon'); if (e.type !== 'round') continue;
        assert.equal(e.round, ++round); assert.equal(e.amount, roundGift(round)); assert.equal(s.state.level!.round, round); assert.equal(s.state.arrivalRate, endlessRound(round).arrivals);
        assert.equal(progress(s.state, goalOf(s.state, levelOf(s.state)!)), 0); at.push(`${(t / 600 - last).toFixed(1)}`); last = t / 600;
      }
    }
    console.log(`hospital, seed ${seed}: round ${round}, ${s.state.level!.result}, minutes per round ${at.join(' ')}, reputation ${s.state.reputation}, money ${s.state.money}, people ${s.state.people.length}`);
    assert.ok(round >= 7, `round ${round}`);
    const text = s.save(), b = loadSim(text); assert.equal(b.save(), text); assert.deepEqual(b.state.level, s.state.level);
  }
});
