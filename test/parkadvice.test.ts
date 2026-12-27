import assert from 'node:assert/strict';
import test from 'node:test';
import { build, createPark, must, small } from './parkhelp.ts';
import { advice, least, longLine } from '../src/park/ui/advice.ts';
import { demoPark } from '../src/park/core/index.ts';
import { PARK_LEVELS, allowed } from '../src/park/core/levels.ts';

test('an empty park is told to build its first ride, or what to save for it', () => {
  const p = createPark({ seed: 1, money: 9000 }); assert.equal(advice(p)[0].act, 'take:carousel'); assert.equal(advice(p)[0].save, undefined);
  p.state.money = 100; assert.equal(advice(p)[0].save, least('carousel'));
});
test('a park with one ride hears of toilets, drinks and food', () => {
  const p = small(1, 'carousel', { money: 20000 }); p.state.stats.arrived = 10;
  assert.deepEqual(advice(p).slice(0, 3).map((a) => a.act), ['take:toilets', 'take:lemonade', 'take:popcorn']);
});
test('long lines ask for one more, and not on and off with every visitor', () => {
  const p = createPark({ seed: 1, money: 90000 }); demoPark(p);
  const a = p.state.attractions.find((q) => q.type === 'teacups')!, fill = (n: number) => { a.queue = Array.from({ length: n }, (_, i) => 5000 + i); }, n = longLine('teacups'); assert.ok(n < 20, 'a line that can be reached');
  fill(n - 1); assert.notEqual(advice(p)[0]?.key, 'more:teacups'); fill(n); assert.equal(advice(p)[0].key, 'more:teacups');
  fill(n - 3); assert.equal(advice(p, 'more:teacups')[0].key, 'more:teacups'); fill(2); assert.notEqual(advice(p, 'more:teacups')[0]?.key, 'more:teacups');
  fill(n); p.state.money = 10; assert.equal(advice(p)[0].save, 3000);
});
test('a full park hears of more land until there is none', () => {
  const p = createPark({ seed: 1, level: 11 }); p.state.money = null; const A = p.state.map.area; build(p, 'carousel', A.x, A.z);
  const tiles: [number, number][] = []; for (let z = A.z + 10; z < A.z + A.d; z += 2) for (let x = A.x; x < A.x + A.w; x += 2) tiles.push([x, z]); must(p, { type: 'buildPath', tiles });
  assert.ok(advice(p).some((a) => a.act === 'tray:land'));
});
test('no level is told to build what it does not have', () => {
  for (const l of PARK_LEVELS) { const p = createPark({ seed: 1, level: l.id }); p.state.stats.arrived = 10; for (const a of advice(p)) if (a.act.startsWith('take:')) assert.ok(allowed(p.state, a.act.slice(5) as never), `level ${l.id}: ${a.act}`); }
});
