import assert from 'node:assert/strict';
import test from 'node:test';
import { Park, createPark, must, put, rect } from '../parkhelp.ts';
import { demoPark } from '../../src/park/core/index.ts';

test('500 visitors: clearly under 2 ms per tick', () => {
  const s = createPark({ seed: 4 }); demoPark(s);
  for (const i of s.state.scenery.filter((q) => q.z < 11)) must(s, { type: 'removeScenery', id: i.id });
  must(s, { type: 'buildPath', tiles: rect(8, 6, 52, 4) }); must(s, { type: 'buildPath', tiles: rect(8, 10, 2, 12) }); s.fill(500); for (let t = 0; t < 600; t++) { if (s.state.people.length < 504) s.fill(504 - s.state.people.length); s.tick(); }
  // the same stretch three times; each tick keeps its best time, so that other programs do not count
  const text = s.save(), N = 800, best = new Array<number>(N).fill(Infinity); let end = '', sum = 0;
  for (let round = 0; round < 3; round++) {
    const p = Park.load(text); let bin: number | null = null;
    for (let t = 0; t < N; t++) {
      if (p.state.people.length < 504) p.fill(504 - p.state.people.length);
      if (t % 100 === 50) { if (bin === null) bin = put(p, 'park_bin', 30, 24).id; else { must(p, { type: 'removeScenery', id: bin }); bin = null; } }
      const a = performance.now(); p.tick(); best[t] = Math.min(best[t], performance.now() - a); sum += p.state.people.length;
    }
    if (round) assert.equal(p.save(), end); else end = p.save();
  }
  const mean = best.reduce((x, y) => x + y) / N, sorted = [...best].sort((a, b) => a - b), a = performance.now();
  for (let i = 0; i < 200; i++) s.check({ type: 'buildPath', tiles: rect(12 + 2 * (i % 20), 10, 2, 2) }); const path = (performance.now() - a) / 200, b = performance.now();
  for (let i = 0; i < 200; i++) s.check({ type: 'buildAttraction', what: 'carousel', x: 10 + 2 * (i % 20), z: 10, rot: 0 }); const ride = (performance.now() - b) / 200;
  console.log(`${(sum / N / 3).toFixed(0)} people: mean ${mean.toFixed(3)} ms, p99 ${sorted[Math.floor(N * 0.99)].toFixed(2)}, worst ${sorted.at(-1)!.toFixed(2)}; check path ${path.toFixed(2)} ms, attraction ${ride.toFixed(2)} ms`);
  assert.ok(mean < 2, `mean ${mean}`);
});
