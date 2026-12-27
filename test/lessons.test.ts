import assert from 'node:assert/strict';
import test from 'node:test';
import { createSim, invariants, must, type Sim } from './helpers.ts';
import { must as put, rect } from './parkhelp.ts';
import { loadSim } from '../src/core/index.ts';
import { LEVELS, levelNo } from '../src/core/levels.ts';
import type { Command, Door, Rect, RoomType } from '../src/core/types.ts';
import { createPark, type Park } from '../src/park/core/park.ts';
import { READY_TRACKS } from '../src/park/core/coaster.ts';
import { loadPark } from '../src/park/core/index.ts';
import { PARK_LEVELS } from '../src/park/core/levels.ts';
import type { ParkCommand } from '../src/park/core/types.ts';

const room = (s: Sim, type: RoomType, rect: Rect, door: Door): Command => ({ type: 'buildRoom', room: type, rect, door, items: s.autoFurnish(type, rect, door)! });
const small = (s: Sim, type: RoomType, x: number): Command => room(s, type, { x, z: 6, w: 8, d: 6 }, { side: 's', at: x + 4 });
/** What a child does in every lesson, one thing every half minute. */
const DO: Record<number, ((s: Sim) => Command)[]> = {
  11: [() => ({ type: 'placeItem', item: { type: 'reception_desk', x: 12, z: 14, rot: 0 }, roomId: null }), () => ({ type: 'hire', role: 'receptionist' })],
  12: [(s) => small(s, 'gp', 6), () => ({ type: 'hire', role: 'doctor' })],
  13: [(s) => small(s, 'deflation', 14), () => ({ type: 'hire', role: 'nurse' })],
  14: [(s) => small(s, 'pharmacy', 14), () => ({ type: 'hire', role: 'nurse' })],
  16: (['bench', 'water_cooler', 'plant_big'] as const).map((type, k) => () => ({ type: 'placeItem', item: { type, x: [8, 24, 28][k], z: 20, rot: 0 }, roomId: null })),
  15: [() => ({ type: 'expand', side: 'e' }), (s) => small(s, 'pharmacy', 22), () => ({ type: 'hire', role: 'nurse' })],
};
test('hospital lessons: each is won by its few steps in a few minutes, and not without them', () => {
  assert.deepEqual(LEVELS.map((l) => levelNo(l.id)), LEVELS.map((_, i) => i + 1));
  for (const l of LEVELS.filter((v) => v.lesson)) for (const seed of [1, 2, 3]) {
    const s = createSim({ seed, level: l.id }), list = [...DO[l.id]]; let won = 0, help = 0;
    assert.equal(s.state.money, l.money); assert.equal(s.canUndo, false); assert.equal(s.state.level!.result, 'playing');
    for (let t = 1; t <= 9000 && !won; t++) {
      if (t % 300 === 0 && list.length) must(s, list.shift()!(s));
      s.tick(); invariants(s);
      for (const e of s.drainEvents()) { if (e.type === 'levelWon') won = t / 600; if (e.type === 'help') help++; }
      if (list.length) assert.equal(won, 0, `${l.name}: won too early`);
    }
    console.log(`${levelNo(l.id)} ${l.name}: ${won.toFixed(1)} min, ${s.state.level!.stars} stars, cured ${s.state.stats.cured}, ${s.state.money} euros`);
    assert.ok(won > 0 && won < 7, l.name); assert.equal(s.state.level!.stars, 3); assert.equal(help, 0); assert.equal(s.debug.repaired, 0);
    assert.equal(loadSim(s.save()).save(), s.save());
    const idle = createSim({ seed, level: l.id }); for (let t = 0; t < 2400; t++) idle.tick(); assert.equal(idle.state.level!.result, 'playing', `${l.name}: nobody did anything`); assert.ok(idle.state.money! < 1e6);
  }
});
const road = (x: number, z: number, w: number, d: number): ParkCommand => ({ type: 'buildPath', tiles: rect(x, z, w, d) });
const SHOW: Record<number, ParkCommand[][]> = {
  11: [[road(24, 18, 2, 10)], [{ type: 'buildAttraction', what: 'carousel', x: 14, z: 8, rot: 0 }], [road(14, 18, 10, 2)]],
  12: [[{ type: 'buildAttraction', what: 'popcorn', x: 14, z: 20, rot: 2 }], [{ type: 'buildAttraction', what: 'lemonade', x: 18, z: 20, rot: 2 }], [{ type: 'buildAttraction', what: 'toilets', x: 28, z: 20, rot: 2 }]],
  13: [[{ type: 'hire', role: 'cleaner' }], [{ type: 'hire', role: 'mechanic' }], [{ type: 'placeScenery', what: 'park_bin', x: 26, z: 20, rot: 0 }], [{ type: 'placeScenery', what: 'park_bench', x: 30, z: 17, rot: 0 }]],
  15: (['flower_bed', 'park_tree', 'topiary', 'fountain'] as const).map((what, k) => [{ type: 'placeScenery', what, x: 8 + k * 4 + (k === 3 ? 8 : 0), z: 24, rot: 0 }]),
  16: [[{ type: 'buildAttraction', what: 'coaster', x: 34, z: 20, rot: 0, track: READY_TRACKS[0].track }], [{ type: 'hire', role: 'mechanic' }]],
  14: [[{ type: 'buildAttraction', what: 'ferris_wheel', x: 14, z: 12, rot: 0 }], [{ type: 'hire', role: 'mechanic' }]],
};
test('park lessons: each is won by its few steps in a few minutes', () => {
  for (const l of PARK_LEVELS.filter((v) => v.lesson)) for (const seed of [1, 2, 3]) {
    const p: Park = createPark({ seed, level: l.id }), list = [...SHOW[l.id]]; let won = 0, help = 0;
    assert.equal(p.state.money, l.money); assert.equal(p.canUndo, false);
    for (let t = 1; t <= 9000 && !won; t++) {
      if (t % 300 === 0 && list.length) for (const c of list.shift()!) put(p, c);
      p.tick();
      for (const e of p.drainEvents()) { if (e.type === 'levelWon') won = t / 600; if (e.type === 'help') help++; }
    }
    console.log(`park ${l.id} ${l.name}: ${won.toFixed(1)} min, ${p.state.level!.stars} stars, ${JSON.stringify(p.state.stats)}, ${p.state.money} euros, rating ${p.state.rating.toFixed(0)}`);
    assert.ok(won > 0 && won < 8, l.name); assert.equal(p.state.level!.stars, 3); assert.equal(help, 0); assert.equal(loadPark(p.save()).save(), p.save());
  }
});
