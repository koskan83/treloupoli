import assert from 'node:assert/strict';
import test from 'node:test';
import { R, build, createSim, must } from '../helpers.ts';
import { demoLayout, loadSim } from '../../src/core/index.ts';

test('300 people: about 1 ms per tick', () => {
  const s = createSim({ seed: 21 }); demoLayout(s);
  build(s, 'deflation', R(28, 26, 8, 6), { side: 'e', at: 28 });
  for (let i = 0; i < 40; i++) must(s, { type: 'hire', role: (['doctor', 'nurse', 'receptionist'] as const)[i % 3] });
  must(s, { type: 'setArrivalRate', perMinute: 160 });
  for (let t = 0; t < 20000 && s.state.people.length < 300; t++) s.tick();
  assert.ok(s.state.people.length >= 300, `only ${s.state.people.length}`);

  // The game is deterministic, so the same stretch is played three times and each tick keeps its best time:
  // what is left is the work itself, without other programs or garbage collection getting in between.
  const text = s.save(), N = 1500, best = new Array<number>(N).fill(Infinity), all: number[] = [];
  let sum = 0, over = 0, near = 0, looks = 0, end = '', cpu = 0;
  for (let round = 0; round < 3; round++) {
    const g = loadSim(text); let plant: number | null = null;
    for (let t = 0; t < N; t++) {
      g.do({ type: 'setArrivalRate', perMinute: g.state.people.length < 300 ? 400 : 0 });
      if (t % 200 === 100) { // a layout change sends everyone looking for a new way
        if (plant === null) { assert.ok(g.do({ type: 'placeItem', item: { type: 'plant_big', x: 24, z: 25, rot: 0 }, roomId: null }).ok); plant = g.state.items.at(-1)!.id; }
        else { assert.ok(g.do({ type: 'removeItem', id: plant }).ok); plant = null; }
      }
      const a = performance.now(); g.tick(); const ms = performance.now() - a;
      best[t] = Math.min(best[t], ms); all.push(ms);
      if (round) continue;
      sum += g.state.people.length;
      if (t % 50 === 0) { looks++; for (const p of g.state.people) for (const q of g.state.people) if (p.id < q.id) { const d = Math.hypot(p.x - q.x, p.z - q.z); if (d < 0.8) near++; if (d < 0.45) over++; } }
    }
    if (round) assert.equal(g.save(), end); else end = g.save();
  }
  const mean = (a: number[]) => a.reduce((x, y) => x + y) / a.length, sorted = [...best].sort((a, b) => a - b);
  const c0 = process.cpuUsage(), a = performance.now();
  for (let i = 0; i < 500; i++) s.check({ type: 'placeItem', item: { type: 'plant_big', x: 14 + i % 20, z: 20 + i % 9, rot: 0 }, roomId: null });
  const chk = (performance.now() - a) / 500, b = performance.now();
  for (let i = 0; i < 500; i++) s.checkRect('gp', R(14 + 2 * (i % 6), 18 + 2 * (i % 3), 8, 6));
  const chr = (performance.now() - b) / 500; cpu = process.cpuUsage(c0).user;
  console.log(`${(sum / N).toFixed(0)} people: mean ${mean(best).toFixed(3)} ms, p99 ${sorted[Math.floor(N * 0.99)].toFixed(2)} ms, worst tick ${sorted.at(-1)!.toFixed(2)} ms (raw, with everything else on this machine: mean ${mean(all).toFixed(3)}, worst ${Math.max(...all).toFixed(2)})`);
  console.log(`check ${chk.toFixed(3)} ms, checkRect ${chr.toFixed(3)} ms (cpu ${(cpu / 1e6).toFixed(3)} ms each); pairs closer than 0.8: ${(near / looks).toFixed(0)}, closer than 0.45: ${(over / looks).toFixed(0)}`);
  assert.ok(mean(best) < 1.5, `mean ${mean(best)}`);
});
