import test from 'node:test';
import assert from 'node:assert/strict';
import { NAME_MAX, allPlays, cleanName, keepName, myPlays, played, readName } from '../src/player.ts';

const store = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
const broken = { getItem: (): string | null => { throw new Error('blocked'); }, setItem: (): void => { throw new Error('blocked'); } };
const answers = (f: (url: string) => Response) => { const urls: string[] = []; return { urls, get: (async (u: string) => { urls.push(u); return f(u); }) as unknown as typeof fetch }; };

test('name: asked once, cleaned, and never asked when nothing can be kept', () => {
  const s = store(); assert.equal(readName(s), null);
  keepName('  Μαρία \n  Ελένη ', s); assert.equal(readName(s), 'Μαρία Ελένη');
  keepName('', s); assert.equal(readName(s), '', 'without a name is an answer too');
  assert.equal([...cleanName('😀'.repeat(40))].length, NAME_MAX);
  assert.equal(readName(null), ''); assert.equal(readName(broken), ''); keepName('Α', broken);
});
test('plays: once per game, pauses and reloads add nothing, the name is never sent', () => {
  const s = store(), tab = store(), net = answers(() => Response.json({ value: 1 })), o = { store: s, tab, live: true, get: net.get };
  keepName('Μαρία', s);
  played('hospital', '7.1', o); played('hospital', '7.1', o); played('park', '7.1', o); played('hospital', '8.2', o);
  assert.equal(myPlays(s), 3);
  assert.deepEqual(net.urls.map((u) => new URL(u).pathname), ['/hit/treloupoli/hospital', '/hit/treloupoli/park', '/hit/treloupoli/hospital']);
});
test('plays: nothing leaves a test copy, and trouble never reaches the game', async () => {
  const s = store(), net = answers(() => Response.json({ value: 1 }));
  played('park', '1.0', { store: s, tab: store(), live: false, get: net.get }); assert.equal(myPlays(s), 1); assert.equal(net.urls.length, 0);
  played('park', '1.0', { store: broken, tab: broken, live: true, get: net.get }); assert.equal(net.urls.length, 0);
  played('park', '1.0', { store: s, tab: store(), live: true, get: (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch });
  s.m.set('themehospital.plays.v1', '{"hospital":-4,"park":"x"}'); assert.equal(myPlays(s), 0);
  s.m.set('themehospital.plays.v1', '{oops'); assert.equal(myPlays(s), 0);
  assert.equal(await allPlays(false, net.get), null); assert.equal(net.urls.length, 0);
});
test('plays of everybody: sum of both games, a missing key is zero, a broken answer is unknown', async () => {
  assert.equal(await allPlays(true, answers((u) => (u.endsWith('park') ? new Response('{}', { status: 404 }) : Response.json({ value: 12 }))).get), 12);
  assert.equal(await allPlays(true, answers(() => Response.json({ value: 21 })).get), 42);
  assert.equal(await allPlays(true, answers(() => new Response('', { status: 429 })).get), null);
  assert.equal(await allPlays(true, answers(() => Response.json({ value: '<b>' })).get), null);
});
