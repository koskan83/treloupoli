import assert from 'node:assert/strict';
import test from 'node:test';
import { SONGS } from '../src/audio/music.ts';
import { PIECES, barsOf, chordAt, chordsOf, inChord, lineOf, notesOf, secondsOf, unitsOf } from '../src/audio/songs.ts';
import type { Stage, SongName } from '../src/audio/types.ts';

const NAMES = Object.keys(PIECES) as SongName[];
/** the ear forgives a few leaning notes on strong beats, not more */
const LEANING = 0.05;

test('every line fills its bars, every name is known', () => {
  for (const name of NAMES) {
    const p = PIECES[name];
    for (const k of p.form) assert.ok(p.sections[k], `${name} has no section ${k}`);
    for (const [k, s] of Object.entries(p.sections)) {
      assert.equal(barsOf(s.chords).length, s.bars, `${name}.${k} chords`);
      for (const v of ['lead', 'counter'] as const) if (s[v]) assert.equal(barsOf(s[v]).length, s.bars, `${name}.${k}.${v}`);
      for (const v of ['lead', 'counter', 'bass', 'comp', 'arp'] as const) for (const [i, b] of barsOf(s[v] ?? '').entries()) if (s[v]) assert.equal(unitsOf(b), p.bar, `${name}.${k}.${v} bar ${i + 1}`);
      for (const b of barsOf(s.drums)) assert.match(b.trim(), new RegExp(`^[kbtw.]{${p.bar}}$`), `${name}.${k}.drums`);
      for (const n of notesOf(p, s)) {
        const [lo, hi] = n.voice === 'bass' ? [36, 59] : n.voice === 'comp' || n.voice === 'pad' ? [55, 66] : n.voice === 'arp' ? [64, 88] : n.voice === 'counter' ? [62, 88] : [67, 86];
        assert.ok(n.midi >= lo && n.midi <= hi && n.at >= 0 && n.at + n.len <= s.bars * p.bar, `${name}.${k}.${n.voice} ${n.midi} at ${n.at}`);
      }
    }
  }
});
test('tunes fit their chords', () => {
  for (const name of NAMES) {
    const p = PIECES[name]; let all = 0; const off: string[] = [];
    for (const [k, s] of Object.entries(p.sections)) for (const v of ['lead', 'counter'] as const) if (s[v]) for (const n of lineOf(s[v], p.bar)) if (p.strong.includes(n.at % p.bar)) {
      all++; const c = chordAt(chordsOf(s.chords, p.bar), n.at); if (!inChord(c, n.midi)) off.push(`${k}.${v} bar ${Math.floor(n.at / p.bar) + 1}: ${n.midi} on ${c.name}`);
    }
    assert.ok(all > 40 && off.length <= all * LEANING, `${name}: ${off.join(', ')}`);
  }
});
test('long enough, with several sections', () => {
  for (const name of NAMES) { const p = PIECES[name]; assert.ok(secondsOf(p) >= 60, name); assert.ok(new Set(p.form).size >= 4); assert.ok([...p.form].reduce((n, k) => n + p.sections[k].bars, 0) >= 32); }
});

/** a context that only writes down when sources start and stop */
function fake(): { s: Stage; clock: { now: number }; sources: { from: number; to: number; done: boolean }[]; end(): void } {
  const clock = { now: 0 }, sources: { from: number; to: number; done: boolean; onended?: () => void }[] = [];
  const param = (): object => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = (): object => ({ gain: param(), frequency: param(), detune: param(), Q: param(), delayTime: param(), connect: (to: object) => to, disconnect() {}, setPeriodicWave() {} });
  const source = (): object => { const n = Object.assign(node(), { from: NaN, to: Infinity, done: false, start(t = 0) { n.from = t; if (t) { assert.ok(t >= clock.now); sources.push(n); } }, stop(t: number) { n.to = t; } }); return n; };
  const ctx = { get currentTime() { return clock.now; }, createGain: node, createDelay: node, createBiquadFilter: node, createOscillator: source, createBufferSource: source, createPeriodicWave: node };
  return { s: { ctx, out: node(), noise: {} } as unknown as Stage, clock, sources, end: () => { for (const n of sources) if (!n.done && n.to <= clock.now) { n.done = true; n.onended?.(); } } };
}
test('scheduling: ahead, never twice, never late, never too much', () => {
  for (const name of NAMES) {
    const f = fake(), b = SONGS[name](f.s, 0.1); let most = 0;
    const run = (secs: number): void => { for (const to = f.clock.now + secs; f.clock.now < to; f.clock.now += 0.1) { f.end(); b.fill(f.clock.now + 0.6); } };
    run(400);
    for (let t = 1; t < 400; t += 0.25) most = Math.max(most, f.sources.filter(n => n.from <= t && n.to > t).length);
    assert.ok(most <= 24, `${name}: ${most} at once`);
    assert.ok(f.sources.length / 400 < 22, `${name}: ${f.sources.length / 400} sources a second`);
    const n = f.sources.length; b.fill(f.clock.now + 0.5); b.fill(f.clock.now + 0.5); assert.equal(f.sources.length, n);
    // a tab hidden for a moment, for a minute and for hours
    for (const gap of [1.7, 60, 9000]) {
      f.clock.now += gap; const before = f.sources.length; b.fill(f.clock.now + 0.6); assert.ok(f.sources.length - before < 30, `${name}: ${f.sources.length - before} after ${gap}`);
      const later = f.sources.length; run(5); assert.ok(f.sources.length > later + 5, `${name} goes on after ${gap}`);
    }
    f.end(); const at = f.clock.now + 0.2; b.stop(at); b.fill(at + 5);
    assert.ok(f.sources.every(x => x.done || x.to <= at + 0.1), `${name} stops`);
  }
});
