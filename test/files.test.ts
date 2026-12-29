import test from 'node:test';
import assert from 'node:assert/strict';
import { packAll, packGame, putAll, readAll, readGame } from '../src/files.ts';
import { HOSPITAL, PARK, buildDesk, buildShelf } from '../src/saves.ts';

function store(max = Infinity) {
  const m = new Map<string, string>(), size = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return { m, get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => { m.delete(k); },
    setItem(k: string, v: string) { const old = m.get(k); m.set(k, v); if (size() > max) { if (old === undefined) m.delete(k); else m.set(k, old); throw new Error('full'); } } };
}
test('one game: there and back; anything else is refused', () => {
  const g = { of: 'park' as const, title: 'Πίστα 3', note: '12 €', json: '{"a":1}' };
  assert.deepEqual(readGame(packGame(g)), g);
  for (const bad of ['', '{', 'null', '[]', '{"format":"other"}', packGame(g).replace('"park"', '"zoo"'), packGame(g).replace('"version":1', '"version":9'), packAll(store())]) assert.equal(readGame(bad), null, bad);
});
test('everything: only what belongs to the player travels, and nothing of before stays', () => {
  const a = store(); for (const [k, v] of [[PARK, 'p'], [`${PARK}.slot.1`, 's'], [`${PARK}.owner`, 'me'], ['themehospital.prizes.v1', '9'], ['themehospital.seesall.v1', '1'], ['themehospital.counted.v1', '1'], ['other', 'x']]) a.setItem(k, v);
  const d = readAll(packAll(a))!; assert.deepEqual(Object.keys(d).sort(), [PARK, `${PARK}.slot.1`, 'themehospital.prizes.v1'].sort());
  const b = store(); b.setItem(HOSPITAL, 'old'); b.setItem('foreign', 'stays'); b.setItem('themehospital.counted.v1', '1'); b.setItem(`${PARK}.owner`, 'tab');
  assert.ok(putAll(d, b)); assert.equal(b.getItem(HOSPITAL), null); assert.equal(b.getItem(PARK), 'p'); assert.equal(b.getItem('foreign'), 'stays'); assert.equal(b.getItem('themehospital.counted.v1'), '1'); assert.equal(b.getItem(`${PARK}.owner`), null);
  assert.equal(readAll('{"format":"treloupoli","version":1,"kind":"all","data":{"evil":"1","themehospital.x.owner":"1"}}'), null);
});
test('no room: everything is as it was', () => {
  const b = store(300); b.setItem(HOSPITAL, 'old'.repeat(20)); const before = [...b.m];
  assert.equal(putAll({ [PARK]: 'x'.repeat(100), 'themehospital.prizes.v1': 'y'.repeat(400) }, b), false); assert.deepEqual([...b.m].sort(), before.sort());
});
test('a game from a file opens like a saved one', () => {
  const s = store(), wrote: string[] = []; let loads = 0;
  const desk = buildDesk({ key: PARK, idle: false, game: '1.0', canvas: null as never, json: () => 'mine', label: () => ({ title: 'Τώρα', note: '' }), check: (j) => { if (j === 'broken') throw new Error('no'); }, worth: () => true, write: (j) => { wrote.push(j); }, reload: () => { loads++; } }, buildShelf(PARK, s));
  const warn = console.warn; console.warn = () => { /* expected */ };
  assert.equal(desk.unpack('x'), 'bad'); assert.equal(desk.unpack(packGame({ of: 'park', title: '', note: '', json: 'broken' })), 'bad'); assert.equal(desk.unpack(packGame({ of: 'hospital', title: '', note: '', json: 'fine' })), 'other');
  assert.equal(loads, 0); assert.equal(buildShelf(PARK, s).get(0), null); console.warn = warn;
  assert.equal(desk.unpack(desk.pack()), 'ok'); assert.deepEqual(wrote, ['mine']); assert.equal(loads, 1); assert.equal(buildShelf(PARK, s).get(0), 'mine'); // the running one was kept
});
