import test from 'node:test';
import assert from 'node:assert/strict';
import { TOP, keepScore, topScores } from '../src/scores.ts';

const store = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
const s = (points: number, round = 1) => ({ points, round, calm: false });

test('best players: once each with the best game, best first, each game its own list', () => {
  const m = store();
  keepScore('hospital', s(300, 3), m, 'Μαρία'); keepScore('hospital', s(500, 4), m, 'Νίκος'); keepScore('hospital', s(200), m, 'Μαρία'); assert.deepEqual(topScores('hospital', m).map((e) => [e.name, e.points]), [['Νίκος', 500], ['Μαρία', 300]]);
  keepScore('hospital', s(900, 6), m, 'Μαρία'); assert.deepEqual(topScores('hospital', m).map((e) => [e.name, e.points, e.round]), [['Μαρία', 900, 6], ['Νίκος', 500, 4]]);
  keepScore('hospital', s(40), m, ''); assert.equal(topScores('hospital', m)[2].name, ''); assert.deepEqual(topScores('park', m), []);
  keepScore('park', s(0), m, 'Μαρία'); assert.deepEqual(topScores('park', m), [], 'nothing done yet is no score');
});
test('best players: the list stays short, the name comes from the player', () => {
  const m = store(); for (let i = 1; i <= TOP + 5; i++) keepScore('park', s(i * 10), m, `Π${i}`); assert.equal(topScores('park', m).length, TOP); assert.equal(topScores('park', m)[0].points, (TOP + 5) * 10);
  m.m.set('themehospital.player.v1', 'Ελένη');
  keepScore('park', s(9999), m); assert.equal(topScores('park', m)[0].name, 'Ελένη');
});
test('best players: broken or blocked storage never reaches the game', () => {
  const m = store(); for (const bad of ['{oops', '3', '{"park":{}}', '{"park":[null,{"name":3},{"name":"Α","points":-1,"round":1},{"name":"Β","points":5,"round":1}]}']) { m.m.set('themehospital.top.v1', bad); assert.ok(topScores('park', m).length <= 1); }
  const no = { getItem: (): string | null => { throw new Error('blocked'); }, setItem: (): void => { throw new Error('blocked'); } }; keepScore('park', s(5), no); assert.deepEqual(topScores('park', no), []); keepScore('park', s(5), null);
});
