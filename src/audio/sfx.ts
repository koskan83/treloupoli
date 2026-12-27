/**
 * The short sounds: a box of wooden and tin toys. Everything with a pitch is in C major, so it fits on top of any of the songs.
 * The number in level() evens out the loudness; it was found by measuring in /dev/sound.html.
 */
import { bar, bell, bend, draw, filterOf, gainOf, hz, level, line, type Path, pizz, puff, rnd, tone, voice, wobble, wood } from './synth';
import type { Recipe, SfxName, Stage } from './types';

const C4 = hz(60), D4 = hz(62), E4 = hz(64), G4 = hz(67), A4 = hz(69), C5 = hz(72), E5 = hz(76), G5 = hz(79), A5 = hz(81), C6 = hz(84), E6 = hz(88), G6 = hz(91), A6 = hz(93), C7 = hz(96);
/** notes one after the other on one instrument; returns the end of the last */
const row = (s: Stage, at: number, play: typeof bar, notes: readonly number[], gap: number, vol: number, secs?: number): number => { let end = 0; notes.forEach((f, i) => { end = i * gap + play(s, at + i * gap, f, vol, secs); }); return end; };
/** Many drops or sparks for the price of 2 nodes: one sine that jumps from one to the next. */
const drops = (s: Stage, at: number, n: number, gap: [number, number], f: [number, number], rise: number, vol: number, len = 0.06): number => {
  const g = gainOf(s, s.out), o = s.ctx.createOscillator(); let t = 0; o.connect(g); o.start(at); g.gain.setValueAtTime(0, at);
  for (let i = 0; i < n; i++) {
    const a = at + t, low = rnd(...f), v = vol * rnd(0.5, 1);
    o.frequency.setValueAtTime(low, a); o.frequency.exponentialRampToValueAtTime(low * rise, a + len);
    g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + 0.006); g.gain.exponentialRampToValueAtTime(v * 0.05, a + len * 0.85); g.gain.linearRampToValueAtTime(0, a + len);
    t += len + rnd(...gap);
  }
  o.stop(at + t + 0.02); return t;
};
/** jaw harp and spring: a buzz whose pitch swings, slower and smaller until it rests */
const spring = (s: Stage, at: number, f: number, vol: number, secs: number): number => {
  const g = gainOf(s, s.out), b = filterOf(s, g, 'lowpass', 1500, 2), o = s.ctx.createOscillator(); o.type = 'triangle'; o.connect(b);
  bend(o.frequency, at, [[0, f * 0.6], [0.06, f * 1.5], [secs, f]]); wobble(s, o, at, secs, [[0, 17], [secs, 11]], [[0, 0], [0.08, 420], [secs, 30]]);
  draw(g.gain, at, [[0, 0], [0.008, vol], [secs * 0.4, vol * 0.45], [secs, 0]]); o.start(at); o.stop(at + secs + 0.02); return secs;
};

/** a child laughs: short "hi"s, each with a breath before it, falling and getting shorter; never the same twice */
const giggle: Recipe = (s, at, p) => {
  const n = 4 + Math.floor(Math.random() * 3), top = rnd(430, 540), up = Math.random() < 0.4, wide = rnd(0, 1), pitch: [number, number][] = [], loud: [number, number][] = [[0, 0]], breath: [number, number][] = [[0, 0]], f1: [number, number][] = [], f2: [number, number][] = [];
  let t = 0.01;
  for (let i = 0; i < n; i++) {
    const len = rnd(0.075, 0.105) * (i === n - 1 ? 1.5 : 1), h = rnd(0.035, 0.055), last = i === n - 1, f = top * (1 - 0.055 * i) * rnd(0.95, 1.05), v = (1 - i * 0.09) * rnd(0.8, 1), a = t + h;
    breath.push([t, 0], [t + h * 0.6, 0.16 * v], [a + 0.02, 0]);
    pitch.push([t, f * 0.88], [a + len * 0.35, f * 1.12], [a + len, last && up ? f * 1.35 : f * 0.86]);
    loud.push([a - 0.01, 0], [a + 0.015, v], [a + len * 0.6, v * 0.7], [a + len, 0]);
    f1.push([t, 430 + wide * 260 * rnd(0.6, 1)]); f2.push([t, 2650 - wide * 700 * rnd(0.6, 1)]);
    t = a + len + rnd(0.004, 0.03);
  }
  return voice(s, at, { pitch, loud, breath, mouth: [f1, f2, [[0, 3500]]] }, p);
};
/** a few children at once; every one a little different in pitch, start and mouth */
const choir = (s: Stage, at: number, n: number, one: (i: number) => { at: number; pitch: Path; loud: Path; mouth: Path[]; breath?: Path; vib?: number }, p: number): number => { let end = 0; for (let i = 0; i < n; i++) { const v = one(i); end = Math.max(end, v.at + voice(s, at + v.at, v, p)); } return end; };

/** Every short sound of both games. */
export const SFX: Record<SfxName, Recipe> = {
  // ---- buttons and building
  tap: level(1, (s, at, p) => wood(s, at, 880 * p, 0.24, 0.05)),
  open: level(1.1, (s, at, p) => { puff(s, at, [[0, 500], [0.13, 2200]], [[0, 0], [0.08, 0.2], [0.17, 0]]); pizz(s, at + 0.02, G4 * p, 0.2, 0.2); return 0.08 + pizz(s, at + 0.08, C5 * p, 0.36); }),
  close: level(1.25, (s, at, p) => { puff(s, at + 0.04, [[0, 2000], [0.14, 450]], [[0, 0], [0.05, 0.2], [0.17, 0]]); pizz(s, at, C5 * p, 0.3, 0.2); return 0.06 + pizz(s, at + 0.06, G4 * p, 0.36); }),
  switch: level(0.8, (s, at, p) => { wood(s, at, G5 * p, 0.36); return 0.06 + wood(s, at + 0.06, C6 * p, 0.4, 0.09); }),
  pick: level(1.2, (s, at, p) => { tone(s, at, 330 * p, 0.42, 0.14, { to: 880 * p, slide: 0.07, attack: 0.006 }); return 0.05 + tone(s, at + 0.05, A5 * p, 0.12, 0.16); }),
  place: level(0.88, (s, at, p) => { tone(s, at, 260 * p, 0.55, 0.2, { to: 110 * p, slide: 0.07 }); puff(s, at, [[0, 900], [0.06, 300]], [[0, 0], [0.004, 0.4], [0.06, 0]], { type: 'lowpass' }); return 0.03 + pizz(s, at + 0.03, C5 * p, 0.26, 0.3); }),
  remove: level(1.2, (s, at, p) => { tone(s, at, 520 * p, 0.3, 0.14, { to: 170 * p }); return puff(s, at + 0.01, [[0, 2200], [0.32, 350]], [[0, 0], [0.02, 0.5], [0.1, 0.25], [0.34, 0]], { type: 'lowpass' }) + 0.01; }),
  undo: level(0.8, (s, at, p) => { bar(s, at, A5 * p, 0.3, 0.2); return 0.09 + bar(s, at + 0.09, E5 * p, 0.36, 0.3); }),
  redo: level(0.7, (s, at, p) => { bar(s, at, E5 * p, 0.3, 0.2); return 0.09 + bar(s, at + 0.09, A5 * p, 0.36, 0.3); }),
  nope: level(0.95, (s, at, p) => line(s, at, [[0, 220 * p, 0.09], [0.13, 196 * p, 0.12]], 0.5, { type: 'triangle', cut: 1100, soft: 0.012 }).secs),
  coin: level(0.75, (s, at, p) => { bell(s, at, E6 * p, 0.17, 0.22); return 0.07 + bell(s, at + 0.07, A6 * p, 0.19, 0.4); }),
  pay: level(0.75, (s, at, p) => { wood(s, at, 700 * p, 0.3); wood(s, at + 0.07, 900 * p, 0.3); puff(s, at + 0.12, [[0, 900], [0.1, 2400]], [[0, 0], [0.06, 0.22], [0.12, 0]]); bell(s, at + 0.22, C6 * p, 0.24, 0.7); return 0.24 + bell(s, at + 0.24, E6 * p, 0.2, 0.7); }),
  save: level(0.75, (s, at, p) => row(s, at, bar, [C5 * p, G5 * p, C6 * p], 0.09, 0.34, 0.45)),
  star: level(0.9, (s, at, p) => { bell(s, at, G5 * p, 0.2, 0.4); bell(s, at + 0.07, C6 * p, 0.24, 0.6); tone(s, at + 0.2, C7 * p, 0.09, 0.8); drops(s, at + 0.22, 7, [0.01, 0.04], [2100, 3000], 1.02, 0.07, 0.05); return 0.14 + bell(s, at + 0.14, E6 * p, 0.26, 1); }),
  win: level(0.95, (s, at, p) => {
    const b = 0.16; // "ta ta-ta taa ta-taaa": trumpets of tin, a marimba running under them, stars on the last chord
    line(s, at, [[0, G4 * p, b * 0.9], [b, C5 * p, b * 0.9], [b * 2, E5 * p, b * 0.9], [b * 3, G5 * p, b * 1.9], [b * 5, E5 * p, b * 0.9], [b * 6, G5 * p, b * 0.9], [b * 7, C6 * p, 1.5]], 0.23, { cut: 2300 });
    line(s, at, [[b * 3, E5 * p, b * 1.9], [b * 5, C5 * p, b * 0.9], [b * 6, D4 * 2 * p, b * 0.9], [b * 7, E5 * p, 1.5]], 0.12, { cut: 1700 });
    line(s, at, [[0, C4 * p, b * 2.8], [b * 3, C4 * p, b * 1.9], [b * 5, G4 * p, b * 1.9], [b * 7, C4 * p, 1.4]], 0.14, { type: 'triangle', cut: 1200 });
    [C5, E5, G5, C6, E6].forEach((f, i) => tone(s, at + b * 7 + 0.1 + i * 0.1, f * p, 0.13, 0.7));
    puff(s, at + b * 7, [[0, 5200], [0.9, 2600]], [[0, 0], [0.01, 0.12], [0.2, 0.05], [0.9, 0]]);
    drops(s, at + b * 7 + 0.6, 14, [0.01, 0.05], [1900, 3000], 1.02, 0.09, 0.05);
    return b * 7 + 0.7 + bell(s, at + b * 7 + 0.7, G6 * p, 0.12, 1.3);
  }),
  lose: level(1.1, (s, at, p) => {
    // three steps down and a long wobbly one, then two small notes up: "never mind, again!"
    const l = line(s, at, [[0, A4 * p, 0.22], [0.27, G4 * p, 0.22], [0.54, E4 * p, 0.22], [0.81, D4 * p, 0.62]], 0.34, { cut: 480, wah: 1500, soft: 0.04 });
    l.osc.frequency.setValueAtTime(D4 * p, at + 1.05); l.osc.frequency.exponentialRampToValueAtTime(C4 * p, at + 1.4);
    wobble(s, l.osc, at, l.secs, [[0, 6], [l.secs, 6]], [[0, 0], [0.81, 0], [1.1, 45], [l.secs, 60]]);
    pizz(s, at + 1.5, G4 * p, 0.24, 0.2); return 1.62 + pizz(s, at + 1.62, C5 * p, 0.26, 0.35);
  }),
  hint: level(0.7, (s, at, p) => row(s, at, bar, [G5 * p, C6 * p], 0.16, 0.3, 0.6)),
  poke: level(0.5, (s, at, p) => { const up = rnd(0.94, 1.08); return voice(s, at, { pitch: [[0, 520], [0.05, 980 * up], [0.13, 760], [0.17, 620], [0.2, 900], [0.27, 1050 * up]], loud: [[0, 0], [0.015, 0.9], [0.1, 0.7], [0.15, 0], [0.18, 0], [0.2, 0.45], [0.28, 0]], mouth: [[[0, 800], [0.28, 1100]], [[0, 2300], [0.28, 2700]]] }, p); }),
  hire: level(0.85, (s, at, p) => { row(s, at, bar, [G4 * p, C5 * p, E5 * p], 0.11, 0.32, 0.3); pizz(s, at + 0.33, C5 * p, 0.12, 0.3); bar(s, at + 0.33, G5 * p, 0.34, 0.35); return 0.55 + bar(s, at + 0.55, E5 * p, 0.32, 0.5); }),

  // ---- people and machines
  giggle: level(0.62, giggle),
  cheer: level(0.75, (s, at, p) => choir(s, at, 5, (i) => {
    const f = [300, 345, 390, 440, 500][i] * rnd(0.96, 1.04), d = rnd(0.75, 1), t = rnd(0, 0.09), m = rnd(0.95, 1.08);
    return { at: t, pitch: [[0, f * 0.85], [0.16, f * 1.25], [d * 0.5, f * 1.2], [d, f * 0.8]], loud: [[0, 0], [0.05, 0.12], [0.16, 0.42], [d * 0.55, 0.32], [d, 0]], mouth: [[[0, 380 * m], [0.16, 800 * m], [d * 0.6, 650 * m], [d, 420 * m]], [[0, 2700 * m], [0.16, 1800 * m], [d * 0.6, 2300 * m], [d, 2700 * m]]] };
  }, p)),
  sad: level(0.85, (s, at, p) => voice(s, at, { pitch: [[0, 400], [0.12, 430], [0.62, 250]], loud: [[0, 0], [0.09, 0.8], [0.3, 0.55], [0.62, 0]], breath: [[0, 0], [0.06, 0.05], [0.45, 0.13], [0.8, 0]], mouth: [[[0, 700], [0.6, 480]], [[0, 1250], [0.6, 900]]] }, p)),
  smoke: level(1.9, (s, at) => puff(s, at, [[0, 1300], [0.1, 1700], [0.75, 750]], [[0, 0], [0.03, 0.5], [0.12, 0.3], [0.2, 0.36], [0.3, 0.22], [0.38, 0.27], [0.8, 0]], { q: 2 })),
  bang: level(0.8, (s, at, p) => { tone(s, at, 620 * p, 0.5, 0.16, { to: 150 * p, slide: 0.08 }); puff(s, at, [[0, 2600], [0.45, 300]], [[0, 0], [0.008, 0.5], [0.1, 0.22], [0.5, 0]], { type: 'lowpass' }); return 0.1 + spring(s, at + 0.1, 230 * p, 0.3, 0.65); }),
  fixed: level(0.75, (s, at, p) => { [0, 0.13, 0.26].forEach((t, i) => { const f = [1180, 1320, 1180][i] * p; tone(s, at + t, f, 0.22, 0.12); tone(s, at + t, f * 1.52, 0.1, 0.07); }); tone(s, at + 0.42, G5 * p, 0.14, 0.6); return 0.42 + bell(s, at + 0.42, C6 * p, 0.28, 0.8); }),

  // ---- hospital
  door: level(1.25, (s, at, p) => { puff(s, at, [[0, 420], [0.3, 1000]], [[0, 0], [0.1, 0.62], [0.26, 0.5], [0.36, 0]], { q: 1.4 }); return 0.3 + tone(s, at + 0.3, 230 * p, 0.28, 0.14, { to: 130 * p, slide: 0.05 }); }),
  chime: level(0.85, (s, at, p) => { bell(s, at, E5 * p, 0.32, 1); tone(s, at, E4 * p, 0.12, 0.6); tone(s, at + 0.42, C4 * p, 0.14, 0.9); return 0.42 + bell(s, at + 0.42, C5 * p, 0.34, 1.3); }),
  cured: level(0.9, (s, at, p) => { row(s, at, bar, [C5, E5, G5, C6].map((f) => f * p), 0.075, 0.3, 0.4); drops(s, at + 0.36, 9, [0.005, 0.03], [1800, 2900], 1.03, 0.08, 0.05); return 0.3 + bell(s, at + 0.3, E6 * p, 0.24, 0.9); }),
  boing: level(0.85, (s, at, p) => spring(s, at, rnd(200, 240) * p, 0.5, 0.75)),
  bubbles: level(0.95, (s, at, p) => { drops(s, at + 0.05, 5, [0.03, 0.12], [240 * p, 420 * p], 1.8, 0.35, 0.09); return drops(s, at, 9, [0.0, 0.08], [380 * p, 900 * p], 1.7, 0.45, 0.07) + 0.1; }),
  zap: level(0.6, (s, at, p) => { const l = line(s, at, [[0, 330 * p, 0.55]], 0.3, { type: 'square', cut: 1500, wah: 2600 }); bend(l.osc.frequency, at, [[0, 330], [0.2, 880], [0.34, 520], [0.55, 1050]], p); wobble(s, l.osc, at, 0.55, [[0, 34], [0.55, 18]], [[0, 260], [0.55, 420]]); return l.secs; }),
  whirr: level(0.85, (s, at, p) => {
    const g = gainOf(s, s.out), b = filterOf(s, g, 'lowpass', 700, 1.5), o = s.ctx.createOscillator(); o.type = 'sawtooth'; o.connect(b); o.start(at); o.stop(at + 1.35);
    bend(o.frequency, at, [[0, 98], [0.95, 392], [1.3, 330]], p); bend(b.frequency, at, [[0, 380], [0.95, 1500], [1.3, 600]]); wobble(s, o, at, 1.3, [[0, 7], [0.95, 26], [1.3, 16]], [[0, 90], [1.3, 40]]);
    draw(g.gain, at, [[0, 0], [0.12, 0.3], [0.95, 0.42], [1.3, 0]]); puff(s, at, [[0, 500], [0.95, 2000], [1.3, 900]], [[0, 0], [0.9, 0.16], [1.3, 0]], { q: 2 }); return 1.3;
  }),
  stamp: level(0.95, (s, at, p) => { wood(s, at, 420 * p, 0.2, 0.05); tone(s, at + 0.07, 280 * p, 0.6, 0.16, { to: 120 * p, slide: 0.05 }); puff(s, at + 0.07, [[0, 1600], [0.09, 500]], [[0, 0], [0.006, 0.3], [0.09, 0]]); return 0.24; }),
  idea: level(0.7, (s, at, p) => { wood(s, at, 1000 * p, 0.2, 0.04); tone(s, at + 0.04, G4 * p, 0.14, 0.2, { to: G5 * p, slide: 0.12, attack: 0.03 }); bell(s, at + 0.15, C6 * p, 0.3, 0.9); return 0.17 + bell(s, at + 0.17, E6 * p, 0.2, 0.9); }),
  party: level(0.95, (s, at, p) => {
    // the paper tongue rolls out (up) and back (down); fast flutter makes it a blower and not a trumpet
    const l = line(s, at, [[0, 330 * p, 0.62]], 0.36, { cut: 1300, wah: 2400, soft: 0.05 }); bend(l.osc.frequency, at, [[0, 262], [0.14, 392], [0.42, 415], [0.62, 247]], p); wobble(s, l.osc, at, 0.62, [[0, 26], [0.62, 22]], [[0, 80], [0.62, 130]]);
    tone(s, at + 0.5, 700 * p, 0.35, 0.1, { to: 260 * p }); puff(s, at + 0.5, [[0, 3000], [0.6, 1200]], [[0, 0], [0.01, 0.25], [0.1, 0.08], [0.6, 0]]); return 0.55 + drops(s, at + 0.55, 12, [0.0, 0.05], [1300, 2700], 0.9, 0.12, 0.05);
  }),

  // ---- park
  gate: level(0.8, (s, at, p) => { [0, 0.06, 0.12].forEach((t, i) => wood(s, at + t, (520 + i * 60) * p, 0.34, 0.06)); return 0.2 + bell(s, at + 0.2, C6 * p, 0.28, 0.6); }),
  bell: level(0.6, (s, at, p) => {
    // one bell struck again and again: the same two oscillators, new strokes
    const hits = 7; for (const [k, v, len] of [[1, 0.36, 0.7], [2.76, 0.07, 0.25]]) {
      const g = gainOf(s, s.out), o = s.ctx.createOscillator(); o.frequency.value = C6 * p * k; o.connect(g); o.start(at); g.gain.setValueAtTime(0, at);
      for (let i = 0; i < hits; i++) { const a = at + i * 0.1, end = i === hits - 1 ? len : 0.095, w = v * (i % 2 ? 0.75 : 1); g.gain.linearRampToValueAtTime(w, a + 0.004); g.gain.exponentialRampToValueAtTime(w * (i === hits - 1 ? 0.01 : 0.35), a + end); }
      const end = at + (hits - 1) * 0.1 + len; g.gain.linearRampToValueAtTime(0, end + 0.03); o.stop(end + 0.05);
    }
    return 1.35;
  }),
  scream: level(0.5, (s, at, p) => choir(s, at, 3, (i) => {
    const f = [400, 480, 560][i] * rnd(0.95, 1.05), d = rnd(1.1, 1.45), t = i * 0.07 + rnd(0, 0.06), m = rnd(0.95, 1.08);
    // "w" is a small round mouth, "eee" a wide one; the pitch goes over the hill with the car
    return { at: t, vib: 35, pitch: [[0, f * 0.7], [0.3, f * 1.35], [d * 0.55, f * 1.45], [d, f * 0.8]], loud: [[0, 0], [0.1, 0.3], [0.3, 0.6], [d * 0.6, 0.5], [d, 0]], mouth: [[[0, 380], [0.25, 560 * m], [d, 480 * m]], [[0, 850], [0.22, 2600 * m], [d, 2400 * m]]] };
  }, p)),
  splash: level(1.4, (s, at, p) => { tone(s, at, 420 * p, 0.3, 0.16, { to: 160 * p, slide: 0.08 }); puff(s, at, [[0, 700], [0.09, 1800], [0.8, 800]], [[0, 0], [0.05, 0.6], [0.2, 0.25], [0.85, 0]], { q: 1.7 }); return 0.25 + drops(s, at + 0.25, 8, [0.01, 0.07], [500 * p, 1200 * p], 1.6, 0.16, 0.06); }),
  dizzy: level(0.58, (s, at, p) => { const l = line(s, at, [[0, 1000 * p, 1.25]], 0.36, { type: 'triangle', cut: 2500, soft: 0.06 }); bend(l.osc.frequency, at, [[0, 700], [0.25, 1150], [1.25, 430]], p); wobble(s, l.osc, at, 1.25, [[0, 8], [1.25, 5]], [[0, 40], [0.4, 170], [1.25, 260]]); return l.secs; }),
  click: level(0.9, (s, at, p) => { wood(s, at, 1100 * p, 0.34, 0.04); puff(s, at + 0.03, [[0, 1800], [0.06, 2600]], [[0, 0], [0.01, 0.2], [0.06, 0]]); return 0.08 + wood(s, at + 0.08, 760 * p, 0.4, 0.06); }),
  horn: level(0.9, (s, at, p) => { let end = 0; for (const [f, v] of [[C5, 0.13], [E5, 0.12], [G5, 0.1]]) end = line(s, at, [[0, f * p, 0.17], [0.25, f * p, 0.42]], v, { type: 'square', cut: 1500, soft: 0.03 }).secs; return end; }),
};
