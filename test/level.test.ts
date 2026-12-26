import assert from 'node:assert/strict';
import test from 'node:test';
import { R, build, createSim, empty, invariants, must, reception, run, type Sim } from './helpers.ts';
import { careless, sensible } from './players.ts';
import { LEVELS } from '../src/core/levels.ts';
import { REPUTATION } from '../src/core/catalog.ts';

const L1 = LEVELS[0];
/** Plays until `minutes`, or two minutes past the victory. */
function play(s: Sim, player: () => void, minutes: number) {
  let won = 0, wins = 0, lost = 0, help = 0, low = Infinity; const curve: string[] = [];
  for (let t = 1; t <= minutes * 600 && (!won || t < won * 600 + 1200); t++) {
    s.tick(); invariants(s); player(); low = Math.min(low, s.state.money!);
    for (const e of s.drainEvents()) { if (e.type === 'levelWon') { won = t / 600; wins++; } if (e.type === 'levelLost') lost++; if (e.type === 'help') help++; }
    if (t % 1200 === 0) curve.push(`${s.state.money}`);
  }
  return { won, wins, lost, help, low, curve };
}
test('level 1: a sensible child wins in 10 to 18 minutes', () => {
  for (const [seed, first] of [[1, 'deflation'], [2, 'pharmacy'], [3, 'deflation'], [4, 'pharmacy']] as const) {
    const s = createSim({ seed, level: 1 }), r = play(s, sensible(s, first), 40);
    console.log(`${first} first, seed ${seed}: won at ${r.won.toFixed(1)} min, cured ${s.state.stats.cured}, cross ${s.state.stats.leftAngry}, reputation ${s.state.reputation}, least money ${r.low}, every 2 min: ${r.curve.join(' ')}`);
    assert.ok(r.won >= 10 && r.won <= 18, `${r.won} min`); assert.deepEqual([r.wins, r.lost, r.help], [1, 0, 0]);
    assert.equal(s.state.level!.result, 'won'); assert.ok(s.state.people.some((p) => p.kind === 'patient'), 'play goes on');
  }
});
test('level 1: one room of each and never more does not win, and does not go broke', () => {
  for (const [seed, treat] of [[1, 'deflation'], [2, 'pharmacy']] as const) {
    const s = createSim({ seed, level: 1 }), r = play(s, careless(s, treat), 60);
    console.log(`careless ${treat}: cured ${s.state.stats.cured}, cross ${s.state.stats.leftAngry}, reputation ${s.state.reputation}, least money ${r.low}, every 2 min: ${r.curve.join(' ')}`);
    assert.deepEqual([r.wins, r.lost, r.help], [0, 0, 0]); assert.ok(r.low > 0 && s.state.money! > L1.money);
  }
});
test('a level waits for a working hospital, then sends people who can be cured there', () => {
  const s = createSim({ seed: 3, level: 1 }); assert.equal(s.state.money, L1.money); assert.deepEqual(s.state.level, { id: 1, since: 0, result: 'playing', stars: 0 });
  run(s, 300); reception(s); build(s, 'gp', R(6, 6, 8, 6), { side: 's', at: 10 }); must(s, { type: 'hire', role: 'doctor' }); build(s, 'deflation', R(18, 6, 8, 6), { side: 's', at: 22 });
  run(s, 600); assert.equal(s.state.stats.arrived, 0);
  must(s, { type: 'hire', role: 'nurse' }); run(s, 500);
  assert.ok(s.state.stats.arrived > 2); assert.ok(s.state.people.every((p) => p.kind === 'staff' || p.look === 'patient_balloon'));
  assert.throws(() => createSim({ level: 99 }));
});
test('won once, lost once, and nobody comes to a lost hospital', () => {
  const ready = () => { const s = createSim({ seed: 3, level: 1 }); s.state.money = 50000; reception(s); build(s, 'gp', R(6, 6, 8, 6), { side: 's', at: 10 }); build(s, 'deflation', R(18, 6, 8, 6), { side: 's', at: 22 }); must(s, { type: 'hire', role: 'doctor' }); must(s, { type: 'hire', role: 'nurse' }); run(s, 900); s.drainEvents(); return s; };
  const count = (s: Sim, type: string) => s.drainEvents().filter((e) => e.type === type).length;
  const a = ready(); a.state.stats.cured = 40; run(a, 5); assert.equal(count(a, 'levelWon'), 0, 'reputation is still missing');
  a.state.reputation = 70; run(a, 50); assert.equal(count(a, 'levelWon'), 1); a.state.reputation = 1; run(a, 10); a.state.reputation = 90; run(a, 50); assert.equal(count(a, 'levelWon'), 0); assert.equal(a.state.level!.result, 'won');
  const b = ready(); b.state.reputation = L1.loseAt; b.tick(); assert.equal(b.state.level!.result, 'lost'); assert.equal(count(b, 'levelLost'), 1);
  const n = b.state.stats.arrived; b.state.reputation = 80; b.state.stats.cured = 99; run(b, 1500); assert.equal(b.state.stats.arrived, n); assert.equal(count(b, 'levelLost'), 0); assert.equal(b.state.level!.result, 'lost'); empty(b);
});
test('reputation: moves with every visit, stays within 0..100, and brings people', () => {
  const s = createSim(); s.state.reputation = 1; must(s, { type: 'setArrivalRate', perMinute: 20 }); let angry = 0;
  while (!angry) { s.tick(); angry = s.state.stats.leftAngry; } assert.equal(s.state.reputation, Math.max(0, 1 + REPUTATION.angry * angry)); run(s, 600); assert.equal(s.state.reputation, 0);
  const crowd = (rep: number) => { const q = createSim({ seed: 8 }); must(q, { type: 'setArrivalRate', perMinute: 20 }); for (let t = 0; t < 3000; t++) { q.state.reputation = rep; q.tick(); } assert.equal(q.state.arrivalRate, 20); return q.state.stats.arrived; };
  const [low, mid, high] = [0, 50, 100].map(crowd); assert.ok(low > 40 && low < 60 && mid > 90 && mid < 110 && high > 140 && high < 160, `${low} ${mid} ${high}`);
});
