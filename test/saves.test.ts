import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO, HOSPITAL, PLACES, buildShelf, whenText } from '../src/saves.ts';

function store(max = Infinity) {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => { m.delete(k); }, setItem(k: string, v: string) { let n = v.length; for (const [a, b] of m) if (a !== k) n += b.length; if (n > max) throw new Error('full'); m.set(k, v); } };
}
const label = (game: string) => ({ game, title: `Πίστα ${game}`, note: '3 έγιναν καλά', pic: '' });

test('places: the same game keeps its place, others take the next one, then it is full', () => {
  const s = buildShelf(HOSPITAL, store());
  for (let i = 1; i <= PLACES; i++) { assert.equal(s.placeFor(`g${i}`), i); assert.ok(s.put(i, `{"g":${i}}`, label(`g${i}`))); }
  assert.equal(s.placeFor('g3'), 3); assert.equal(s.placeFor('new'), null);
  assert.ok(s.put(AUTO, '{"g":"auto"}', label('g9'))); assert.equal(s.placeFor('g9'), null, 'the automatic place is not the player\'s');
  s.remove(2); assert.equal(s.get(2), null); assert.equal(s.placeFor('new'), 2); assert.equal(s.get(3), '{"g":3}'); assert.equal(s.list().length, PLACES);
});
test('a full storage keeps what was there', () => {
  const st = store(700), s = buildShelf(HOSPITAL, st);
  assert.ok(s.put(1, 'a'.repeat(200), label('a')));
  assert.equal(s.put(1, 'b'.repeat(900), label('a')), false); assert.equal(s.get(1), 'a'.repeat(200));
  assert.equal(s.put(2, 'c'.repeat(900), label('c')), false); assert.equal(s.get(2), null); assert.equal(s.list().length, 1);
});
test('a broken index, a foreign picture or no storage do no harm', () => {
  const st = store(), s = buildShelf(HOSPITAL, st);
  st.m.set(`${HOSPITAL}.slots`, '{oops'); assert.deepEqual(s.list(), []);
  st.m.set(`${HOSPITAL}.slot.1`, '{}');
  st.m.set(`${HOSPITAL}.slots`, JSON.stringify([null, 5, { n: 99, when: 1 }, { n: 1, when: 1, title: 7, pic: '"><img onerror=x>' }, { n: 1, when: 2 }, { n: 2, when: 1 }]));
  assert.deepEqual(s.list(), [{ n: 1, when: 1, game: '', title: '', note: '', pic: '' }]);
  const none = buildShelf(HOSPITAL, null); assert.deepEqual(none.list(), []); assert.equal(none.put(1, '{}', label('a')), false);
});
test('when: today, yesterday, other days', () => {
  const now = new Date(2026, 11, 26, 9, 5).getTime();
  assert.equal(whenText(now, now), 'σήμερα 9:05'); assert.equal(whenText(new Date(2026, 11, 25, 23, 50).getTime(), now), 'χθες 23:50');
  assert.equal(whenText(new Date(2026, 0, 3).getTime(), now), '3 Ιαν'); assert.equal(whenText(new Date(2025, 0, 3).getTime(), now), '3 Ιαν 2025');
});
