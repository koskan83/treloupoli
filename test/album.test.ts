import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ALBUM, STICKERS, found, hospitalFinds, newMemory, parkFinds, stick } from '../src/album.ts';
import { createSim, demoLayout } from '../src/core/index.ts';
import { createPark, demoPark } from '../src/park/core/index.ts';
import { READY_TRACKS } from '../src/park/core/coaster.ts';
import { readTrackCode, trackCode } from '../src/park/core/track-code.ts';

const store = (first?: string) => { const m = new Map<string, string>(first === undefined ? [] : [[ALBUM, first]]); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
test('album: every sticker once, with its picture', () => {
  assert.equal(new Set(STICKERS.map((s) => s.id)).size, STICKERS.length); assert.equal(STICKERS.length, 40);
  for (const s of STICKERS) assert.ok(existsSync(`public/menu/album/${s.id}.webp`), s.id);
});
test('album: found once, kept, and nothing foreign gets in', () => {
  const s = store(); assert.deepEqual(stick(['photo', 'nonsense', 'photo'], s, 5).map((v) => v.id), ['photo']);
  assert.deepEqual(stick(['photo', 'snow'], s, 9).map((v) => v.id), ['snow']); assert.deepEqual(found(s), { photo: 5, snow: 9 });
  for (const bad of ['', '{', 'null', '[]', '{"x":1,"photo":"a"}']) assert.deepEqual(found(store(bad)), {}, bad);
  assert.deepEqual(stick(['photo'], { getItem: () => null, setItem: () => { throw new Error('full'); } }), []);
});
test('album: ten balloons in one day, not in two', () => {
  const sim = createSim({ seed: 3 }); demoLayout(sim); sim.do({ type: 'setArrivalRate', perMinute: 60 });
  for (let i = 0; i < 3000 && !sim.state.people.some((p) => p.kind === 'patient'); i++) sim.tick();
  const p = sim.state.people.find((v) => v.kind === 'patient')!, s = { ...sim.state, tick: 0, people: [{ ...p, look: 'patient_balloon' as const, sooty: true }] }, e = { type: 'cured' as const, personId: p.id };
  const run = (step: number) => { const m = newMemory(); let got = false; for (let i = 0; i < 12; i++) { s.tick = i * step; got ||= hospitalFinds(s, e, m).includes('tenballoons'); } return got; };
  assert.equal(run(100), true); assert.equal(run(1000), false); assert.ok(hospitalFinds(s, e, newMemory()).includes('sooty'));
});
test('album: what a park shows', () => {
  const sim = createPark({ seed: 1 }); demoPark(sim); assert.ok(!parkFinds(sim.state, null).includes('fireworks'));
  assert.ok(parkFinds(sim.state, { type: 'party', what: 'fireworks' }).includes('fireworks')); assert.ok(parkFinds(sim.state, { type: 'happening', what: 'won', kind: 'ducks', amount: 0 }).includes('ducks')); assert.ok(!parkFinds(sim.state, { type: 'happening', what: 'lost', kind: 'ducks', amount: 0 }).includes('ducks'));
});
test('codes of coasters: there and back, however they are typed; slips are noticed', () => {
  const tracks = [...READY_TRACKS.map((r) => r.track), 's', 'ssss', 'O'.repeat(90)];
  for (const t of tracks) {
    const c = trackCode(t); assert.equal(readTrackCode(c), t);
    assert.equal(readTrackCode(` ${c.toLowerCase().replaceAll('-', ' ')} `), t); assert.equal(readTrackCode(c.replaceAll('0', 'O').replaceAll('1', 'l')), t);
    assert.equal(readTrackCode(c.replace(/[ABEHKMNPTXYZ]/g, (v) => 'ΑΒΕΗΚΜΝΡΤΧΥΖ'['ABEHKMNPTXYZ'.indexOf(v)])), t);
  }
  let slips = 0, seen = 0; const c = trackCode(READY_TRACKS[0].track);
  for (let i = 3; i < c.length; i++) if (c[i] !== '-') for (const v of '2AZ') if (v !== c[i]) { seen++; if (readTrackCode(c.slice(0, i) + v + c.slice(i + 1)) !== null) slips++; }
  assert.ok(slips <= seen * 0.03, `${slips} of ${seen}`);
  for (const bad of ['', 'TR', 'TR-', 'hello', 'TR-0000', 'x'.repeat(9999), 'TR-' + 'Z'.repeat(300)]) assert.equal(readTrackCode(bad), null, bad.slice(0, 20));
});
