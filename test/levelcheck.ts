/** Every level after the first ones is played to the end by the careful player, with a seed that test/tune.ts never saw. Three files for the hospital and six for the park, so that they run side by side. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createSim } from './helpers.ts';
import { createPark } from './parkhelp.ts';
import { playHospital, playPark } from './playlevel.ts';
import { loadPark } from '../src/park/core/index.ts';
import { loadSim } from '../src/core/index.ts';
import { CHAPTERS, LEVELS } from '../src/core/levels.ts';
import { PARK_CHAPTERS, PARK_LEVELS, allowed } from '../src/park/core/levels.ts';

const PARTS = { hospital: 3, park: 6 };
export function checkLevels(game: 'hospital' | 'park', part: number): void {
  const all = game === 'park' ? PARK_LEVELS : LEVELS, chapters = game === 'park' ? PARK_CHAPTERS : CHAPTERS;
  if (part === 0) test(`${game}: all levels, each once and with its own name`, () => {
    const n = game === 'park' ? 55 : 50; assert.equal(all.length, n); assert.equal(new Set(all.map((l) => l.id)).size, n); assert.equal(new Set(all.map((l) => l.name)).size, n);
    assert.ok(chapters[0].levels.length >= 6 && chapters[0].levels.every((l) => l.lesson)); assert.ok(chapters.every((c) => c.levels.length >= 5 && c.levels.length <= 9));
    for (const l of all) { assert.ok(l.stars[0] < l.stars[1], l.name); assert.ok(l.intro.length < 130, l.name); }
  });
  test(`${game}: the later levels can be won, part ${part + 1}`, () => {
    for (const l of all.filter((v) => v.id > 20).filter((_, i) => i % PARTS[game] === part)) {
      const fresh = game === 'park' ? createPark({ seed: 5, level: l.id }) : createSim({ seed: 5, level: l.id }), again = game === 'park' ? loadPark(fresh.save()) : loadSim(fresh.save());
      assert.equal(again.save(), fresh.save(), l.name); assert.equal(fresh.canUndo, false);
      const r = (game === 'park' ? playPark : playHospital)(l.id, 5, l.stars[1] * 1.5);
      console.log(`${l.id} ${l.name}: ${r.won.toFixed(1)} min, ${r.stars} stars, ${r.note}`);
      assert.ok(r.won > 0, `${l.name}: ${r.at} of ${l.goal.n}`); assert.ok(r.stars >= 2, `${l.name}: ${r.won} min`); assert.ok(r.won > 3, `${l.name}: won too easily`); assert.equal(r.lost, 0);
    }
  });
  if (part === 1 && game === 'hospital') test('without stress there are no emergencies, so patients count', () => { const r = playHospital(27, 5, 40, true); assert.ok(r.won > 0); });
  if (part === 1 && game === 'park') test('what a level does not have cannot be built', () => {
    const p = createPark({ seed: 1, level: 21 }), c = { type: 'buildAttraction', what: 'coaster', x: 20, z: 20, rot: 0, track: '' } as const;
    assert.equal(allowed(p.state, 'coaster'), false); assert.deepEqual(p.check(c), { ok: false, problem: 'notNow' }); assert.equal(p.do(c).ok, false); assert.equal(p.state.attractions.length, 0);
  });
}
