import test from 'node:test';
import assert from 'node:assert/strict';
import type { Audio, SfxName } from '../src/audio/types.ts';
import { HospitalSound, ROOM_SOUND } from '../src/audio/hospital.ts';
import { LOOPS_AT_ONCE, PARK_SOUND, ParkSound, trainOf, type Train } from '../src/audio/park.ts';
import { TOTAL, groundWidth } from '../src/audio/place.ts';
import { ALL_ROOMS, WEAR } from '../src/core/catalog.ts';
import { createSim, demoLayout } from '../src/core/index.ts';
import type { SimEvent } from '../src/core/types.ts';
import { ATTRACTIONS, statsOf } from '../src/park/core/catalog.ts';
import { READY_TRACKS, layoutOf } from '../src/park/core/coaster.ts';
import { createPark, demoPark, fillPark } from '../src/park/core/index.ts';
import type { Attraction, ParkEvent } from '../src/park/core/types.ts';

const VIEW = { x: 26, z: 22, dist: 90, yaw: 42 };
/** writes down everything instead of sounding */
function ears() {
  const clock = { t: 0 }, plays: { t: number; name: SfxName; placed: boolean; volume: number }[] = [], loops = new Map<string, { level: number; seen: number }>(), log = { song: null as string | null, hush: false, ear: { x: 0, z: 0, width: 0, yaw: 0 }, most: 0 };
  const audio: Audio = {
    play(name, o = {}) { plays.push({ t: clock.t, name, placed: o.x !== undefined, volume: o.volume ?? 1 }); },
    loop(name, level, o = {}) {
      const id = `${name}.${o.key ?? ''}`; if (level < 0.01) loops.delete(id); else loops.set(id, { level, seen: clock.t });
      for (const [k, l] of loops) if (clock.t - l.seen > 1.5) loops.delete(k);
      log.most = Math.max(log.most, loops.size);
      for (const v of [level, o.rate ?? 0, o.x ?? 0, o.z ?? 0]) assert.ok(Number.isFinite(v), id);
      assert.ok(level <= 1 && (o.rate ?? 0) <= 1);
    },
    song(n) { log.song = n; }, listen(e) { Object.assign(log.ear, e); }, hush(on) { log.hush = on; }, dim(v) { assert.ok(v >= 0.1 && v <= 1); }, sound: true, music: true, setSound() {}, setMusic() {},
  };
  let seed = 1; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return { audio, clock, plays, loops, log, now: () => clock.t, rnd };
}
type Ears = ReturnType<typeof ears>;
/** no ten seconds may hold more than the bucket and what it had saved, and one kind keeps its distance */
function calm(e: Ears, gap: Partial<Record<SfxName, number>>): void {
  const placed = e.plays.filter((p) => p.placed);
  for (let i = 0; i < placed.length; i++) { let n = 0; for (let k = i; k < placed.length && placed[k].t < placed[i].t + 10; k++) n++; assert.ok(n <= TOTAL + 6, `${n} sounds in 10 s`); }
  for (const [name, g] of Object.entries(gap)) { let last = -99; for (const p of e.plays) if (p.name === name) { assert.ok(p.t - last >= g! - 1e-6, `${name} after ${p.t - last}`); last = p.t; } }
}
const perMinute = (e: Ears, secs: number): string => { const by: Record<string, number> = {}; for (const p of e.plays) by[p.name] = (by[p.name] ?? 0) + 1; return `${((e.plays.length * 60) / secs).toFixed(0)} per minute ${JSON.stringify(by)}, at most ${e.log.most} loops`; };

function playPark(speed: number, secs: number) {
  const e = ears(), p = createPark({ seed: 3 }), s = new ParkSound(e.audio, e.now, e.rnd); demoPark(p); fillPark(p, 200); p.drainEvents();
  let acc = 0;
  for (let f = 0; f < secs * 30; f++) { e.clock.t = f / 30; acc += speed / 30; while (acc >= 0.1) { acc -= 0.1; p.tick(); for (const v of p.drainEvents()) s.event(p.state, v); } s.update(p.state, { ...VIEW, x: 34, z: 28 }, 20, 16 / 9, speed, 0); }
  return e;
}
const coaster = (track: string, rot: 0 | 1 | 2 | 3 = 0): Attraction => ({ id: 7, type: 'coaster', x: 20, z: 20, rot, open: true, price: 5, queue: [], seats: [1, null], phase: 'running', since: 0, track, wear: 0, broken: false, served: 0, earned: 0 });

test('every room and every attraction has a sound', () => {
  for (const r of ALL_ROOMS) assert.ok(ROOM_SOUND[r]?.[0] && ROOM_SOUND[r][1] > 0.5, r);
  for (const a of Object.keys(ATTRACTIONS) as (keyof typeof ATTRACTIONS)[]) assert.ok(PARK_SOUND[a]?.act[0], a);
  assert.ok(Math.abs(groundWidth(50, 90, 2) - 200) < 1e-9);
});

test('a full park stays a background, also four times as fast', (t) => {
  for (const speed of [1, 4]) { const e = playPark(speed, 90); t.diagnostic(`park ${speed}x: ${perMinute(e, 90)}`); calm(e, { coin: 0.4, giggle: 1.5, gate: 5, scream: 1.5 }); assert.ok(e.plays.length > 5); assert.ok(e.log.most <= LOOPS_AT_ONCE, `${e.log.most} loops`); assert.equal(e.log.song, 'park'); }
});

test('a busy hospital too', (t) => {
  for (const speed of [1, 4]) {
    const e = ears(), sim = createSim({ seed: 5 }), s = new HospitalSound(e.audio, e.now, e.rnd); demoLayout(sim); sim.do({ type: 'setArrivalRate', perMinute: 60 });
    for (let i = 0; i < 1800; i++) sim.tick(); sim.drainEvents();
    let acc = 0; for (let f = 0; f < 90 * 30; f++) { e.clock.t = f / 30; acc += speed / 30; while (acc >= 0.1) { acc -= 0.1; sim.tick(); for (const v of sim.drainEvents()) s.event(sim.state, v); } s.update(sim.state, VIEW, 20, 16 / 9, speed, 0); }
    t.diagnostic(`hospital ${speed}x: ${perMinute(e, 90)}`); calm(e, { coin: 0.4, door: 4, cured: 0.8 }); assert.ok(e.plays.length > 5);
  }
});

test('a flood of one event is held back, the rare one still gets through', () => {
  const e = ears(), p = createPark({ seed: 1 }), s = new ParkSound(e.audio, e.now, e.rnd); demoPark(p); fillPark(p, 50);
  const shop = p.state.attractions.find((a) => a.type === 'popcorn')!, ride = p.state.attractions.find((a) => a.type === 'carousel')!, who = p.state.people[0].id;
  for (let f = 0; f < 600; f++) { e.clock.t = f / 30; s.update(p.state, { ...VIEW, x: shop.x, z: shop.z }, 20, 1.7, 4, 0); for (let k = 0; k < 5; k++) { s.event(p.state, { type: 'paid', personId: who, id: shop.id, amount: 4 }); s.event(p.state, { type: 'leftHappy', personId: who }); } if (f === 300) s.event(p.state, { type: 'broke', id: ride.id }); }
  calm(e, { coin: 0.4, giggle: 1.5 }); assert.ok(e.plays.filter((q) => q.name === 'coin').length <= 9); assert.equal(e.plays.filter((q) => q.name === 'bang').length, 1);
  // far outside of the picture: from nowhere, and softer
  e.clock.t = 30; s.update(p.state, { x: 900, z: 900, dist: 20, yaw: 0 }, 20, 1.7, 1, 0); e.clock.t = 31; s.event(p.state, { type: 'broke', id: ride.id }); s.event(p.state, { type: 'paid', personId: who, id: shop.id, amount: 4 });
  const last = e.plays.at(-1)!; assert.equal(last.name, 'bang'); assert.ok(!last.placed && last.volume < 0.5);
});

test('standing still and the backdrop of the menu are silent', () => {
  const e = ears(), sim = createSim({ seed: 5 }), s = new HospitalSound(e.audio, e.now, e.rnd); demoLayout(sim); const r = sim.state.rooms[0];
  s.update(sim.state, VIEW, 20, 1.7, 0, 0); assert.ok(e.log.hush); s.event(sim.state, { type: 'broke', roomId: r.id }); assert.equal(e.plays.length + e.loops.size, 0); assert.equal(e.log.song, 'hospital');
  e.clock.t = 1; s.update(sim.state, VIEW, 20, 1.7, 1, 0); assert.ok(!e.log.hush && e.loops.size > 0); s.event(sim.state, { type: 'broke', roomId: r.id }); assert.equal(e.plays.length, 1);
  s.backdrop = true; e.clock.t = 9; s.update(sim.state, VIEW, 20, 1.7, 1, 0); s.event(sim.state, { type: 'broke', roomId: r.id }); assert.ok(e.log.hush); assert.equal(e.plays.length, 1); assert.equal(e.log.song, 'menu');
});

test('the evening brings its song and the crickets', () => {
  const e = ears(), p = createPark({ seed: 1 }), sim = createSim({ seed: 1 }), park = new ParkSound(e.audio, e.now, e.rnd), h = new HospitalSound(e.audio, e.now, e.rnd);
  for (const [s, st, day] of [[park, p.state, 'park'], [h, sim.state, 'hospital']] as const) for (const [k, song] of [[0, day], [1, 'evening'], [0, day]] as const) {
    e.clock.t += 1; (s as { update(...a: unknown[]): void }).update(st, VIEW, 20, 1.7, 1, k);
    assert.equal(e.log.song, song); assert.equal(e.loops.has('crickets.'), k === 1); if (s === park) assert.equal(e.loops.has('birds.'), k === 0);
  }
  park.menu = true; park.update(p.state, VIEW, 20, 1.7, 0, 1); assert.equal(e.log.song, 'menu');
});

test('nothing fails for what has vanished', () => {
  const e = ears(), p = createPark({ seed: 1 }), sim = createSim({ seed: 1 }), park = new ParkSound(e.audio, e.now, e.rnd), h = new HospitalSound(e.audio, e.now, e.rnd);
  h.update(sim.state, VIEW, 20, 1.7, 1, 0); park.riding = 999; park.update(p.state, VIEW, 20, 1.7, 1, 0);
  const G = { personId: 999, roomId: 999, id: 999, amount: 5 };
  for (const type of ['arrived', 'cured', 'leftAngry', 'hired', 'treatmentStart', 'treatmentEnd', 'roomBuilt', 'roomRemoved', 'paid', 'wages', 'help', 'registered', 'diagnosed', 'levelWon', 'levelLost', 'smoking', 'broke', 'repaired', 'trained', 'tired']) { e.clock.t += 5; h.event(sim.state, { type, ...G } as unknown as SimEvent); }
  for (const what of ['offered', 'started', 'won', 'lost'] as const) for (const kind of ['emergency', 'epidemic', 'vip'] as const) { e.clock.t += 5; h.event(sim.state, { type: 'happening', what, kind, amount: 0 }); }
  h.event(sim.state, { type: 'researched', room: 'wash' });
  for (const type of ['arrived', 'leftHappy', 'leftSad', 'hired', 'dizzy', 'rideStart', 'rideEnd', 'built', 'removed', 'paid', 'wages', 'help', 'smoking', 'broke', 'repaired', 'levelWon', 'levelLost']) { e.clock.t += 5; park.event(p.state, { type, ...G } as unknown as ParkEvent); }
  assert.ok(e.plays.every((q) => !q.placed)); assert.ok(WEAR.smokes < 1);
});

test('a coaster: chain up, one scream per hill, wind only from the seat', () => {
  for (const { track } of READY_TRACKS) for (const rot of [0, 1] as const) {
    const e = ears(), p = createPark({ seed: 1 }), s = new ParkSound(e.audio, e.now, e.rnd), a = coaster(track, rot), time = statsOf(a).time; p.state.attractions.push(a); s.riding = a.id;
    const t: Train = { x: 0, z: 0, dx: 0, dz: 0, slope: 0, v: 0, lift: false }, l = layoutOf(track); let chain = 0, wind = 0, top = 0;
    for (a.since = 0; a.since < time * 10; a.since++) {
      e.clock.t += 0.11; const x = t.x, z = t.z; assert.ok(trainOf(a, t)); top = Math.max(top, t.v); assert.ok(t.v <= l.ride.top + 0.5);
      if (a.since > 3 && t.v > 3 && Math.hypot(t.x - x, t.z - z) > 0.2 && Math.abs(t.slope) < 0.2) assert.ok((t.x - x) * t.dx + (t.z - z) * t.dz > 0, 'it heads where it goes');
      s.update(p.state, VIEW, 20, 1.7, 1, 0); chain += e.loops.has('chain.7') ? 1 : 0; wind = Math.max(wind, e.loops.get('wind.')?.level ?? 0);
      assert.ok(e.loops.has('train.7')); assert.ok(Math.hypot(e.log.ear.x - t.x, e.log.ear.z - t.z) < 1);
    }
    const screams = e.plays.filter((q) => q.name === 'scream').length; assert.ok(top > l.ride.top * 0.9 && chain > 10 && wind > 0.3 && screams >= 1 && screams <= [...track].filter((c) => 'dDoO'.includes(c)).length, `${track}: ${top} ${chain} ${wind} ${screams}`);
    s.riding = null; a.phase = 'unloading'; e.clock.t += 1; s.update(p.state, VIEW, 20, 1.7, 1, 0); assert.ok(!e.loops.has('wind.') && !e.loops.has('train.7'));
    // nobody on board: nobody screams
    const n = e.plays.length; a.seats = [null, null]; a.phase = 'running'; for (a.since = 0; a.since < time * 10; a.since++) { e.clock.t += 0.2; s.update(p.state, { ...VIEW, x: 25, z: 22 }, 20, 1.7, 1, 0); } assert.equal(e.plays.length, n);
  }
});
