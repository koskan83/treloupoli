/** The endless game of both: rounds follow each other, get harder, survive saving, and only a bad name ends them. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createSim, must } from './helpers.ts';
import { createPark, must as mustPark } from './parkhelp.ts';
import { ENDLESS, LEVELS, endlessRound, goalOf, levelOf, points, progress } from '../src/core/levels.ts';
import { PARK_ENDLESS, PARK_LEVELS, parkLevelOf, parkPoints, parkProgress, parkRound } from '../src/park/core/levels.ts';
import { ALL_ILLNESSES } from '../src/core/catalog.ts';
import { loadSim } from '../src/core/index.ts';
import { loadPark } from '../src/park/core/index.ts';

test('endless: no level has its id, and the rounds never get easier', () => {
  assert.ok(!LEVELS.some((l) => l.id === ENDLESS) && !PARK_LEVELS.some((l) => l.id === PARK_ENDLESS));
  for (let r = 1; r < 60; r++) {
    assert.ok(endlessRound(r + 1).arrivals >= endlessRound(r).arrivals && parkRound(r + 1).arrivals >= parkRound(r).arrivals);
    assert.equal(endlessRound(r + 4).goal.kind, endlessRound(r).goal.kind); assert.ok(endlessRound(r + 4).goal.n >= endlessRound(r).goal.n); assert.ok(parkRound(r + 4).goal.n > parkRound(r).goal.n);
    const g = endlessRound(r).goal; if (g.kind === 'look') assert.ok(endlessRound(r).illnesses.includes(g.look)); if (g.kind === 'handled') assert.ok(endlessRound(r).happenings.length);
  }
  assert.deepEqual([...endlessRound(20).illnesses].sort(), [...ALL_ILLNESSES].sort());
});
test('endless: a bad name ends it, without stress it never ends', () => {
  const a = createSim({ level: ENDLESS }); a.state.reputation = 0; a.tick(); assert.equal(a.state.level!.result, 'lost');
  const b = createSim({ level: ENDLESS }); must(b, { type: 'setCalm', on: true }); b.state.reputation = 0; b.tick(); assert.equal(b.state.level!.result, 'playing');
  const c = createPark({ level: PARK_ENDLESS }); c.state.rating = 3; for (let t = 0; t < 10; t++) c.tick(); assert.equal(c.state.level!.result, 'lost');
  const d = createPark({ level: PARK_ENDLESS }); mustPark(d, { type: 'setCalm', on: true }); d.state.rating = 3; for (let t = 0; t < 10; t++) d.tick(); assert.equal(d.state.level!.result, 'playing');
});
test('endless: points for people, special moments and rounds; playing without stress is remembered', () => {
  const s = createSim({ level: ENDLESS }); assert.equal(points(s.state), 0);
  s.state.stats.cured = 12; s.state.stats.handled = 1; s.state.level!.round = 4; assert.equal(points(s.state), 120 + 50 + 100 + 200 + 300); assert.equal(s.state.level!.eased, undefined);
  must(s, { type: 'setCalm', on: true }); must(s, { type: 'setCalm', on: false }); assert.equal(loadSim(s.save()).state.level!.eased, true);
  const p = createPark({ level: PARK_ENDLESS }); p.state.stats.happyLeft = 3; p.state.stats.rides = 7; p.state.level!.round = 2; assert.equal(parkPoints(p.state), 30 + 7 + 100);
  mustPark(p, { type: 'setCalm', on: true }); assert.equal(loadPark(p.save()).state.level!.eased, true);
  const one = createSim({ level: 1 }); must(one, { type: 'setCalm', on: true }); assert.equal(one.state.level!.eased, undefined);
});
test('endless: calm in the middle of a round of emergencies counts patients of this round only', () => {
  const s = createSim({ level: ENDLESS }), l = s.state.level!; l.round = 4; l.base = { cured: 100, handled: 0, byIllness: {} }; s.state.stats.cured = 103;
  must(s, { type: 'setCalm', on: true }); const g = goalOf(s.state, levelOf(s.state)!); assert.equal(g.kind, 'cured'); assert.equal(progress(s.state, g), 3);
});
test('endless: broken saves are refused', () => {
  const bad = (text: string, change: (l: any) => void) => { const d = JSON.parse(text); change(d.state.level); return JSON.stringify(d); };
  const h = createSim({ level: ENDLESS }).save(), p = createPark({ level: PARK_ENDLESS }).save();
  for (const f of [(l: any) => { l.round = 0; }, (l: any) => { delete l.round; }, (l: any) => { l.base = { cured: 'x' }; }, (l: any) => { l.id = 1; }]) { assert.throws(() => loadSim(bad(h, f))); assert.throws(() => loadPark(bad(p, f))); }
});
