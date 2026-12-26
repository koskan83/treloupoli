import assert from 'node:assert/strict';
import test from 'node:test';
import { R, createSim, doors } from './helpers.ts';
import { ROOMS } from '../src/core/catalog.ts';
import type { RoomType } from '../src/core/types.ts';

export const every = (type: RoomType, most = 16) => test(`autoFurnish ${type}: every size up to ${most} x ${most}, every door`, () => {
  let n = 0, worst = 0, extras = 0, total = 0;
  const [a, b] = ROOMS[type].min;
  for (let w = 4; w <= most; w += 2) for (let d = 4; d <= most; d += 2) {
    if (!((w >= a && d >= b) || (w >= b && d >= a))) continue;
    const rect = R(12, 12, w, d), s = createSim({ map: { w: 64, d: 64, building: R(6, 6, 40, 40), entrance: { side: 's', at: 40 } } });
    for (const door of doors(rect)) {
      const t = performance.now(), items = s.autoFurnish(type, rect, door)!, ms = performance.now() - t;
      worst = Math.max(worst, ms); total += ms;
      assert.ok(items, `${w}x${d} door ${door.side}${door.at}: nothing`);
      const c = s.check({ type: 'buildRoom', room: type, rect, door, items });
      assert.ok(c.ok, `${w}x${d} door ${door.side}${door.at}: ${JSON.stringify(c)}`);
      assert.deepEqual(items, s.autoFurnish(type, rect, door));
      extras += items.length - ROOMS[type].required.length; n++;
    }
  }
  console.log(`${type}: ${n} rooms, ${(extras / n).toFixed(1)} extras on average, mean ${(total / n).toFixed(1)} ms, worst ${worst.toFixed(1)} ms`);
});
