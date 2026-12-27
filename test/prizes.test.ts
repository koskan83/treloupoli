import test from 'node:test';
import assert from 'node:assert/strict';
import { PRIZES, collect, lockedAt, nextPrize, openPowers, purse, wear, wearing } from '../src/prizes.ts';
import { ITEMS } from '../src/core/items.ts';
import { SCENERY } from '../src/park/core/catalog.ts';

const box = (): Pick<Storage, 'getItem' | 'setItem'> & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }; };

test('points of all endless games add up, and the same game never pays twice', () => {
  const s = box();
  assert.deepEqual(collect('hospital', 1, 60, s), []);
  assert.deepEqual(collect('hospital', 1, 60, s), []); assert.equal(purse(s), 60);
  assert.deepEqual(collect('park', 1, 50, s).map((p) => p.at), [100]); assert.equal(purse(s), 110);
  collect('hospital', 1, 40, s); assert.equal(purse(s), 110, 'an older save takes nothing away');
  collect('hospital', 1, 90, s); assert.equal(purse(s), 140);
  assert.equal(nextPrize(s)?.at, 300);
  assert.deepEqual(collect('hospital', 2, 900, s).map((p) => p.at), [300, 600, 1000], 'several at once');
});
test('prizes stay open and clothes only fit once they are open', () => {
  const s = box();
  wear('park', 'party', s); assert.equal(wearing('park', s), null);
  collect('park', 5, 700, s); assert.equal(wearing('park', s), 'party'); assert.equal(wearing('hospital', s), null);
  assert.deepEqual(openPowers(s), ['coins']); assert.equal(lockedAt('quick', s), 2200); assert.equal(lockedAt('gumball', s), null); assert.equal(lockedAt('bench', s), null);
  wear('park', null, s); assert.equal(wearing('park', s), null);
  collect('park', 6, 20000, s); assert.equal(nextPrize(s), null);
});
test('broken or missing storage does no harm', () => {
  for (const bad of ['x{', 'null', '[]', '{"points":-4,"runs":3,"wear":{"park":"boots"}}']) { const s = box(); s.m.set('themehospital.prizes.v1', bad); assert.equal(purse(s), 0); assert.equal(wearing('park', s), null); collect('park', 1, 10, s); assert.equal(purse(s), 10); }
  const shut = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
  assert.equal(purse(shut), 0); collect('park', 1, 10, shut);
});
test('every prize stands for something real, in rising order', () => {
  PRIZES.forEach((p, i) => { assert.ok(!i || p.at > PRIZES[i - 1].at); if (p.kind === 'decor') { assert.ok(ITEMS[p.hospital]); assert.ok(SCENERY[p.park]); } });
});
