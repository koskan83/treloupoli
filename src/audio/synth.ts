/** The toy box of the short sounds: a few small instruments made of oscillators and the shared noise. Every one starts and ends at silence. */
import type { Recipe, Stage } from './types';

/** points of a curve: [seconds from the start, value] */
export type Path = readonly (readonly [number, number])[];
export const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
/** midi number to Hz: 60 = middle C, 72 = C5, 84 = C6 */
export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Straight lines between the points; `k` scales all values. */
export const draw = (p: AudioParam, at: number, path: Path, k = 1): void => {
  p.value = path[0][1] * k; p.setValueAtTime(path[0][1] * k, at + path[0][0]);
  for (const [t, v] of path.slice(1)) p.linearRampToValueAtTime(v * k, at + t);
};
/** The same for pitches, which the ear hears in steps of a ratio. */
export const bend = (p: AudioParam, at: number, path: Path, k = 1): void => {
  p.value = path[0][1] * k; p.setValueAtTime(path[0][1] * k, at + path[0][0]);
  for (const [t, v] of path.slice(1)) p.exponentialRampToValueAtTime(v * k, at + t);
};
/** struck: up fast, falls like wood or metal, and really reaches 0 */
const strike = (g: AudioParam, at: number, vol: number, secs: number, attack: number): void => {
  g.value = 0; g.setValueAtTime(0, at); g.linearRampToValueAtTime(vol, at + attack);
  g.exponentialRampToValueAtTime(vol * 0.004, at + secs * 0.94); g.linearRampToValueAtTime(0, at + secs);
};
export const gainOf = (s: Stage, to: AudioNode, value = 0): GainNode => { const g = s.ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
export const filterOf = (s: Stage, to: AudioNode, type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode => {
  const b = s.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b;
};
const oscOf = (s: Stage, to: AudioNode, type: OscillatorType, f: number, at: number, secs: number): OscillatorNode => {
  const o = s.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(at); o.stop(at + secs + 0.02); return o;
};
const hissOf = (s: Stage, to: AudioNode, at: number, secs: number): AudioBufferSourceNode => {
  const n = s.ctx.createBufferSource(); n.buffer = s.noise; n.loop = true; n.connect(to); n.start(at, Math.random() * 1.9); n.stop(at + secs + 0.02); return n;
};

/** One struck or plucked tone (2 nodes). `to` = the pitch it slides to in `slide` seconds. */
export const tone = (s: Stage, at: number, f: number, vol: number, secs: number, o: { type?: OscillatorType; to?: number; slide?: number; attack?: number } = {}): number => {
  const g = gainOf(s, s.out), osc = oscOf(s, g, o.type ?? 'sine', f, at, secs);
  strike(g.gain, at, vol, secs, o.attack ?? 0.003);
  if (o.to) bend(osc.frequency, at, [[0, f], [o.slide ?? secs * 0.6, o.to]]);
  return secs;
};
/** marimba: a real bar is tuned so that its second tone is two octaves up (4 nodes) */
export const bar = (s: Stage, at: number, f: number, vol: number, secs = 0.45): number => { tone(s, at, f, vol, secs); tone(s, at, f * 4, vol * 0.2, secs * 0.25); return secs; };
/** glockenspiel (4 nodes) */
export const bell = (s: Stage, at: number, f: number, vol: number, secs = 0.9): number => { tone(s, at, f, vol, secs); tone(s, at, f * 2.76, vol * 0.16, secs * 0.35); return secs; };
/** pizzicato (2 nodes): a triangle has just enough string in it */
export const pizz = (s: Stage, at: number, f: number, vol: number, secs = 0.28): number => tone(s, at, f, vol, secs, { type: 'triangle', attack: 0.004 });
/** a wooden block (2 nodes) */
export const wood = (s: Stage, at: number, f: number, vol: number, secs = 0.07): number => tone(s, at, f * 1.25, vol, secs, { to: f, slide: 0.012, attack: 0.0015 });
/** air: noise through one filter (3 nodes) */
export const puff = (s: Stage, at: number, f: Path, loud: Path, o: { type?: BiquadFilterType; q?: number } = {}): number => {
  const secs = loud[loud.length - 1][0], g = gainOf(s, s.out), b = filterOf(s, g, o.type ?? 'bandpass', 500, o.q ?? 0.8);
  bend(b.frequency, at, f); draw(g.gain, at, loud); hissOf(s, b, at, secs); return secs;
};
/** slow beating of a pitch, in cents (2 nodes) */
export const wobble = (s: Stage, osc: OscillatorNode, at: number, secs: number, speed: Path, cents: Path): void => {
  const g = gainOf(s, s.out); g.disconnect(); g.connect(osc.detune); draw(g.gain, at, cents);
  draw(oscOf(s, g, 'sine', 6, at, secs).frequency, at, speed);
};
/** One player for a whole tune (3 nodes, however many notes): [start, Hz, length]. Notes must not overlap. `cut` = brightness, `wah` opens it on every note. */
export const line = (s: Stage, at: number, notes: readonly (readonly [number, number, number])[], vol: number, o: { type?: OscillatorType; cut?: number; wah?: number; soft?: number } = {}): { osc: OscillatorNode; secs: number } => {
  const [t, , d] = notes[notes.length - 1], secs = t + d, g = gainOf(s, s.out), cut = o.cut ?? 2200, b = filterOf(s, g, 'lowpass', cut, 0.9), osc = oscOf(s, b, o.type ?? 'sawtooth', notes[0][1], at, secs), soft = o.soft ?? 0.015;
  g.gain.setValueAtTime(0, at);
  for (const [n, f, len] of notes) {
    const a = at + n, up = Math.min(soft, len / 3);
    osc.frequency.setValueAtTime(f, a);
    g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(vol, a + up); g.gain.linearRampToValueAtTime(vol * 0.7, a + len - up * 1.5); g.gain.linearRampToValueAtTime(0, a + len);
    if (o.wah) { b.frequency.setValueAtTime(cut, a); b.frequency.linearRampToValueAtTime(o.wah, a + len * 0.35); b.frequency.linearRampToValueAtTime(cut, a + len); }
  }
  return { osc, secs };
};
/** A toy voice (4-9 nodes): a buzz, and breath, through the resonances of a mouth. `loud` is the voice, `breath` the h before it. */
export const voice = (s: Stage, at: number, o: { pitch: Path; loud: Path; mouth: readonly Path[]; breath?: Path; vib?: number }, k = 1): number => {
  const secs = Math.max(o.loud[o.loud.length - 1][0], o.breath?.[o.breath.length - 1][0] ?? 0);
  const inn = s.ctx.createGain(); inn.gain.value = 0; draw(inn.gain, at, o.loud);
  const heads = o.mouth.map((m, i) => { const b = filterOf(s, s.out, 'bandpass', 500, [2.6, 6, 8][i]); draw(b.frequency, at, m); inn.connect(b); return b; });
  const osc = oscOf(s, inn, 'sawtooth', 300, at, secs); bend(osc.frequency, at, o.pitch, k);
  if (o.vib) wobble(s, osc, at, secs, [[0, 5.5], [secs, 6.5]], [[0, 0], [secs * 0.3, o.vib], [secs, o.vib]]);
  if (o.breath) { const g = s.ctx.createGain(); draw(g.gain, at, o.breath); for (const h of heads) g.connect(h); hissOf(s, g, at, secs); }
  return secs;
};
/** The same sound at another loudness: evens out the whole set (1 node). */
export const level = (vol: number, make: Recipe): Recipe => (s, at, pitch) => make({ ctx: s.ctx, noise: s.noise, out: gainOf(s, s.out, vol) }, at, pitch);
