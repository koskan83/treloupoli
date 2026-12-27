/**
 * The sounds that go on: the air of the hospital and the park. Textures are two readings of one painted buffer at different speeds,
 * so that together they hardly ever repeat; chirps and tunes run on a few oscillators that are never made anew.
 */
import { hz, rnd } from './synth';
import { babble, blip, breath, type Kit, kit, knock, paint, type Painted } from './synth-loop';
import type { LoopName, LoopRecipe, Stage } from './types';

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const out = (k: Kit): ReturnType<LoopRecipe> => ({ set: k.set, stop: k.stop });

/** the shared two seconds of noise would be heard coming round again in a steady sound */
const air = (s: Stage): Painted => paint(s.ctx, 'air', 11.3, 0.8, function* (d) { for (let i = 0; i < d.length; i++) { d[i] = Math.random() * 2 - 1; if (i % 8192 === 0) yield; } });
const crowd: LoopRecipe = (s) => {
  const k = kit(s, (r) => { k.glide(near.gain, mix(0.28, 0.62, r)); k.glide(more.gain, mix(0.16, 0.58, r)); k.glide(soft.frequency, mix(900, 1900, r)); });
  const b = paint(s.ctx, 'crowd', 8.3, 0.1, (d) => babble(d, 8)), low = k.filter(s.out, 'highpass', 110), soft = k.filter(low, 'lowpass', 1400, 0.5), near = k.gain(soft, 0.45), more = k.gain(soft, 0.37);
  k.play(near, b); k.play(more, b, 1.17); return out(k);
};
/** Two birds with a song of their own; a chirp is a sine that bends. */
const birds: LoopRecipe = (s) => {
  const k = kit(s), params: AudioParam[] = [];
  const bird = (low: number, vol: number): ((t: number) => number) => {
    const g = k.gain(s.out), o = k.osc(g, 'sine', low); params.push(g.gain, o.frequency);
    return (t) => {
      const n = Math.floor(rnd(1, 6)), f = low * rnd(0.9, 1.15), len = rnd(0.06, 0.12), rise = Math.random() < 0.6 ? rnd(1.12, 1.35) : rnd(0.75, 0.9), gap = len + rnd(0.03, 0.09), v = vol * rnd(0.4, 1);
      for (let i = 0; i < n; i++) { const a = t + i * gap; o.frequency.setValueAtTime(f, a); o.frequency.exponentialRampToValueAtTime(f * rise, a + len); blip(g.gain, a, v * (1 - i * 0.1), len * 0.3, len); }
      return n * gap + rnd(0.5, 3.2) * mix(2, 0.5, k.rate);
    };
  };
  const one = bird(2300, 0.16), two = bird(3000, 0.1); k.beat(params, one, two); return out(k);
};
const crickets: LoopRecipe = (s) => {
  const k = kit(s), params: AudioParam[] = [];
  const cricket = (f: number, vol: number, every: number): ((t: number) => number) => {
    const g = k.gain(s.out); k.osc(g, 'sine', f); params.push(g.gain);
    return (t) => { const n = Math.random() < 0.3 ? 4 : 3, v = vol * rnd(0.6, 1); for (let i = 0; i < n; i++) blip(g.gain, t + i * 0.042, v * (0.7 + 0.15 * i), 0.012, 0.034); return every * mix(1.5, 0.7, k.rate) * rnd(0.85, 1.25) + (Math.random() < 0.12 ? rnd(0.8, 2.5) : 0); };
  };
  const one = cricket(3350, 0.11, 0.62), two = cricket(2950, 0.08, 0.83); k.beat(params, one, two); return out(k);
};
/** A quiet room: air, a hum that is hardly there, and now and then two gentle notes far away. */
const ward: LoopRecipe = (s) => {
  const k = kit(s), dull = k.filter(s.out, 'lowpass', 700), band = k.filter(dull, 'bandpass', 260, 0.8), a = k.gain(band, 0.22), hum = k.gain(s.out, 0.05), g = k.gain(s.out), o = k.osc(g, 'sine', hz(76));
  k.play(a, air(s)); k.osc(hum, 'triangle', hz(48)); k.osc(hum, 'sine', hz(55) * 1.002);
  k.beat([g.gain, o.frequency], (t) => {
    const f = hz([76, 79, 72][Math.floor(Math.random() * 3)]), n = Math.random() < 0.5 ? 2 : 1, v = rnd(0.06, 0.1);
    t += rnd(0.5, 2.5); for (let i = 0; i < n; i++) { o.frequency.setValueAtTime(f, t + i * 0.32); blip(g.gain, t + i * 0.32, v, 0.03, 0.26); }
    return 3.4 + rnd(1, 5) * mix(1.6, 0.6, k.rate);
  });
  return out(k);
};
/** Reading the painted rails faster makes the wheels higher and the clacks quicker at once, as on a real one. */
const train: LoopRecipe = (s) => {
  const speed = (r: number): number => mix(0.55, 1.65, r), loud = (r: number): number => mix(0.5, 1, r);
  const k = kit(s, (r) => { k.glide(one.playbackRate, speed(r), 0.4); k.glide(two.playbackRate, speed(r) * 0.89, 0.4); k.glide(g.gain, loud(r), 0.4); });
  const b = paint(s.ctx, 'train', 7.3, 0.1, function* (d) {
    yield* breath(d, 150, 1.6, 0.75); yield* breath(d, 310, 2, 0.8); yield* breath(d, 700, 1.5, 0.7);
    for (let t = 0; t < 7.1; t += 0.365 * rnd(0.94, 1.06)) for (const [dt, v] of [[0, 1], [0.085, 0.75]]) { const w = v * rnd(0.6, 1) * 0.16; knock(d, t + dt, 330 * rnd(0.96, 1.04), w, 0.07); knock(d, t + dt, 545, w * 0.9, 0.06); knock(d, t + dt, 1120, w * 0.45, 0.03); yield; }
  });
  const low = k.filter(s.out, 'highpass', 85), g = k.gain(low, loud(0.5)), half = k.gain(g, 0.35), one = k.play(g, b, speed(0.5)), two = k.play(half, b, speed(0.5) * 0.89); return out(k);
};
const chain: LoopRecipe = (s) => {
  const speed = (r: number): number => mix(0.7, 1.4, r), k = kit(s, (r) => { k.glide(one.playbackRate, speed(r)); k.glide(two.playbackRate, speed(r) / 2); }); // the second one: wheels under the car
  const b = paint(s.ctx, 'chain', 9.1, 0.07, function* (d) {
    yield* breath(d, 170, 3, 0.12);
    const n = 52; for (let i = 0; i < n; i++) { const t = (i * 9.1) / n + rnd(0, 0.012), v = rnd(0.7, 1) * (i % 2 ? 0.7 : 1), f = i % 2 ? 0.84 : 1; knock(d, t, 460 * f * rnd(0.98, 1.02), v * 0.3, 0.08); knock(d, t, 790 * f, v * 0.28, 0.05); knock(d, t + 0.004, 1530 * f * rnd(0.97, 1.03), v * 0.13, 0.03); yield; }
  });
  const low = k.filter(s.out, 'highpass', 85), half = k.gain(low, 0.35), one = k.play(low, b, speed(0.5)), two = k.play(half, b, speed(0.5) / 2); return out(k);
};
const wind: LoopRecipe = (s) => {
  const f = (r: number): number => mix(320, 1100, r), loud = (r: number): number => mix(0.17, 0.32, r);
  const k = kit(s, (r) => { k.glide(b.frequency, f(r)); k.glide(sway.gain, f(r) * 0.28); k.glide(g.gain, loud(r)); });
  const g = k.gain(s.out, loud(0.5)), soft = k.filter(g, 'lowpass', 2600), b = k.filter(soft, 'bandpass', f(0.5), 1), sway = k.gain(b.frequency, f(0.5) * 0.28);
  // two slow waves that never meet again the same way: gusts
  k.osc(sway, 'sine', 0.23); k.osc(sway, 'sine', 0.61); k.play(b, air(s)); return out(k);
};
const fountain: LoopRecipe = (s) => {
  const k = kit(s, (r) => { k.glide(g.gain, mix(0.5, 1, r)); k.glide(soft.frequency, mix(2200, 4200, r)); });
  const b = paint(s.ctx, 'fountain', 7.9, 0.075, function* (d) { yield* breath(d, 900, 0.6, 0.16); yield* breath(d, 2300, 0.8, 0.12); for (let i = 0; i < 260; i++) { knock(d, rnd(0, 7.9), rnd(450, 1700), rnd(0.02, 0.09), rnd(0.03, 0.07), rnd(1.1, 1.7)); yield; } });
  const g = k.gain(k.filter(s.out, 'highpass', 220), 0.75), soft = k.filter(g, 'lowpass', 3200), two = k.gain(soft, 0.7); k.play(soft, b); k.play(two, b, 0.83); return out(k);
};

/** The waltz of the merry-go-round, our own: a line = chord (bass, two notes of the "pah pah"), then the tune as [midi, beats]. */
const F = [41, 69, 72], C = [48, 67, 72], G = [43, 65, 71], A = [45, 64, 72], D = [50, 65, 69];
const WALTZ: [number[], [number, number][]][] = [
  [C, [[79, 2], [76, 1]]], [C, [[72, 1], [76, 1], [79, 1]]], [F, [[81, 2], [77, 1]]], [F, [[81, 3]]], [G, [[83, 2], [79, 1]]], [G, [[74, 1], [77, 1], [81, 1]]], [C, [[79, 2], [76, 1]]], [C, [[79, 3]]],
  [A, [[84, 1], [83, 1], [81, 1]]], [A, [[76, 2], [81, 1]]], [D, [[81, 1], [79, 1], [77, 1]]], [D, [[74, 2], [77, 1]]], [G, [[79, 1], [81, 1], [83, 1]]], [G, [[86, 2], [83, 1]]], [C, [[84, 2], [79, 1]]], [C, [[84, 3]]],
  [F, [[81, 0.5], [84, 0.5], [81, 1], [77, 1]]], [F, [[77, 2], [81, 1]]], [C, [[79, 0.5], [84, 0.5], [79, 1], [76, 1]]], [C, [[76, 2], [79, 1]]], [G, [[77, 0.5], [81, 0.5], [77, 1], [74, 1]]], [G, [[74, 2], [77, 1]]], [C, [[76, 1], [77, 1], [79, 1]]], [C, [[84, 3]]],
  [F, [[81, 0.5], [84, 0.5], [81, 1], [77, 1]]], [F, [[77, 2], [84, 1]]], [C, [[88, 1], [86, 1], [84, 1]]], [A, [[81, 2], [84, 1]]], [D, [[86, 1], [84, 1], [81, 1]]], [G, [[83, 1], [81, 1], [83, 1]]], [C, [[84, 2], [79, 1]]], [C, [[84, 2]]],
];
/** making a wave takes over a millisecond, so each context keeps its own */
const waves = new WeakMap<BaseAudioContext, PeriodicWave>();
const pipesOf = (ctx: BaseAudioContext): PeriodicWave => { let w = waves.get(ctx); if (!w) waves.set(ctx, (w = ctx.createPeriodicWave(new Float32Array(7), new Float32Array([0, 1, 0.45, 0.28, 0.16, 0.05, 0.05]), { disableNormalization: true }))); return w; };
const organ: LoopRecipe = (s) => {
  const k = kit(s), soft = k.filter(s.out, 'lowpass', 2600, 0.5), pipes = pipesOf(s.ctx);
  const tune = k.gain(soft), pah = k.gain(soft), oom = k.gain(soft), lead = k.osc(tune, 'sine', 440), up = k.osc(pah, 'triangle', 440), down = k.osc(pah, 'triangle', 330), bass = k.osc(oom, 'triangle', 131), shake = k.gain(lead.detune, 9);
  lead.setPeriodicWave(pipes); k.osc(shake, 'sine', 6.3);
  let n = 0; const start = Math.floor(rnd(0, 4)) * 8; // it has been turning for a while
  k.beat([tune.gain, pah.gain, oom.gain, lead.frequency, up.frequency, down.frequency, bass.frequency], (t) => {
    const b = mix(0.46, 0.33, k.rate), i = (start + n++) % WALTZ.length, [[root, low, high], notes] = WALTZ[i]; let at = t;
    bass.frequency.setValueAtTime(hz(root + (i % 2 ? 7 : 0)) * 2, t); blip(oom.gain, t, 0.15, 0.012, b * 0.8);
    down.frequency.setValueAtTime(hz(low), t + b * 0.9); up.frequency.setValueAtTime(hz(high), t + b * 0.9); for (const x of [1, 2]) blip(pah.gain, t + b * x, 0.05, 0.01, b * 0.45);
    for (const [m, beats] of notes) {
      const len = beats * b, trill = beats >= 2 && Math.random() < 0.3, v = 0.11 * rnd(0.88, 1); lead.frequency.setValueAtTime(hz(m), at);
      // a turn to the white key above, as a barrel organ likes to do
      if (trill) { const above = [4, 11].includes(m % 12) ? 1 : 2; for (let x = 0; x < 4; x++) lead.frequency.setValueAtTime(hz(m + (x % 2 ? 0 : above)), at + 0.02 + x * 0.07); }
      tune.gain.setValueAtTime(0, at); tune.gain.linearRampToValueAtTime(v, at + 0.018); tune.gain.linearRampToValueAtTime(v * 0.85, at + len * 0.88 - 0.02); tune.gain.linearRampToValueAtTime(0, at + len * 0.9); at += len;
    }
    return b * 3;
  });
  return out(k);
};

/** Every sound that goes on. */
export const LOOPS: Record<LoopName, LoopRecipe> = { crowd, birds, crickets, ward, train, chain, wind, organ, fountain };
