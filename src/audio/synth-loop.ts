/** The frame of the sounds that go on: nodes that clean up after themselves, small events without new nodes, and textures painted once into a buffer. */
import type { Stage } from './types';
import { rnd } from './synth';

/** half the usual rate: these textures have nothing high in them, and it halves the work and the memory */
export const RATE = 22050;
/** A brush paints a little, then yields: a live page paints in slices between its frames and never stands still for it. */
export type Brush = (d: Float32Array) => Generator<void>;
export interface Painted { buffer: AudioBuffer; ready: boolean; waiting: (() => void)[]; work: Generator<void> }
const kept = new Map<string, Painted>(), queue: Painted[] = [];
/** milliseconds of painting in one go, and the pause after it */
const SLICE = 2.5, PAUSE = 12;
const done = (p: Painted): void => { p.ready = true; const all = p.waiting; p.waiting = []; for (const f of all) f(); };
const paintOn = (): void => {
  const p = queue[0], end = performance.now() + SLICE; if (!p) return;
  let over = p.ready; while (!over && performance.now() < end) over = !!p.work.next().done;
  if (over) { queue.shift(); if (!p.ready) done(p); }
  if (queue.length) setTimeout(paintOn, PAUSE);
};
const isOffline = (ctx: BaseAudioContext): ctx is OfflineAudioContext => typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
const PIECE = 8192;
/** Paints a texture once and keeps it. The end runs into the start: whatever is painted past the end lands at the beginning. */
export const paint = (ctx: BaseAudioContext, name: string, secs: number, rms: number, brush: Brush): Painted => {
  let p = kept.get(name);
  if (!p) {
    const buffer = ctx.createBuffer(1, Math.floor(RATE * secs), RATE);
    const work = function* (): Generator<void> {
      const d = new Float32Array(buffer.length), n = d.length; yield; yield* brush(d);
      let sum = 0, mean = 0; for (let i = 0; i < n; i++) { mean += d[i]; sum += d[i] * d[i]; if (i % PIECE === 0) yield; }
      mean /= n; const k = rms / Math.sqrt(sum / n - mean * mean);
      for (let i = 0; i < n; i++) { d[i] = (d[i] - mean) * k; if (i % PIECE === 0) yield; }
      buffer.copyToChannel(d, 0);
    };
    p = { buffer, ready: false, waiting: [], work: work() }; kept.set(name, p);
    if (!isOffline(ctx)) { queue.push(p); if (queue.length === 1) setTimeout(paintOn, PAUSE); }
  }
  // measuring cannot wait
  if (isOffline(ctx) && !p.ready) { while (!p.work.next().done); done(p); }
  return p;
};
/** noise through a resonance, added to `d`; the filter runs in on the end of the same noise, so there is no seam */
export function* breath(d: Float32Array, f: number, q: number, vol: number): Generator<void> {
  const n = new Float32Array(d.length), r = Math.exp((-Math.PI * f) / (q * RATE)), a = 2 * r * Math.cos((2 * Math.PI * f) / RATE), g = (1 - r) * vol; let y = 0, z = 0;
  for (let i = 0; i < n.length; i++) { n[i] = Math.random() * 2 - 1; if (i % PIECE === 0) yield; }
  for (let i = -5000; i < d.length; i++) { const v = g * n[i < 0 ? i + d.length : i] + a * y - r * r * z; z = y; y = v; if (i >= 0) d[i] += v; if (i % PIECE === 0) yield; }
}
/** a small ringing knock or drop, added to `d` */
export const knock = (d: Float32Array, at: number, f: number, vol: number, secs: number, rise = 1): void => {
  const n = Math.floor(secs * RATE), from = Math.floor(at * RATE), fall = 6 / n; let ph = 0;
  for (let i = 0; i < n; i++) { ph += (2 * Math.PI * f * (1 + ((rise - 1) * i) / n)) / RATE; d[(from + i) % d.length] += vol * Math.sin(ph) * Math.min(1, i / 25) * (Math.exp(-i * fall) - 0.0025); }
};

export interface Kit {
  gain(to: AudioNode | AudioParam, v?: number): GainNode; osc(to: AudioNode, type: OscillatorType, f: number): OscillatorNode;
  filter(to: AudioNode, type: BiquadFilterType, f: number, q?: number): BiquadFilterNode; play(to: AudioNode, p: Painted, rate?: number): AudioBufferSourceNode;
  /** Runs every player ahead of time. A player schedules one event at `t` on nodes that are already there and says how long until its next one. */
  beat(params: AudioParam[], ...players: ((t: number) => number)[]): void;
  /** glides a value over about `secs` */ glide(p: AudioParam, v: number, secs?: number): void;
  /** the wanted rate; `move` hears only real changes */ set(rate: number): void; readonly rate: number;
  stop(): void;
}
const AHEAD = 1.2;
/** Everything made with the kit is stopped and unplugged by stop(). */
export const kit = (s: Stage, move: (rate: number) => void = () => {}): Kit => {
  const { ctx } = s, all: AudioNode[] = [], keep = <T extends AudioNode>(n: T): T => { all.push(n); return n; };
  const started = new Set<AudioNode>(); let rate = 0.5, timer = 0, dead = false, again = (): void => {};
  return {
    gain(to, v = 0) { const g = keep(ctx.createGain()); g.gain.value = v; if (to instanceof AudioParam) g.connect(to); else g.connect(to); return g; },
    osc(to, type, f) { const o = keep(ctx.createOscillator()); o.type = type; o.frequency.value = f; o.connect(to); o.start(); started.add(o); return o; },
    filter(to, type, f, q = 0.7) { const b = keep(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; },
    play(to, p, r = 1) {
      const n = keep(ctx.createBufferSource()), go = (): void => { if (dead) return; n.buffer = p.buffer; n.loop = true; n.start(ctx.currentTime, Math.random() * p.buffer.duration * 0.99); started.add(n); };
      n.playbackRate.value = r;
      if (p.ready) { n.connect(to); go(); return n; }
      // still being painted: comes in softly when it is there
      const g = keep(ctx.createGain()); g.gain.value = 0; g.connect(to); n.connect(g);
      p.waiting.push(() => { if (dead) return; g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.3); go(); }); return n;
    },
    beat(params, ...players) {
      let next = players.map(() => ctx.currentTime + 0.05);
      const fill = (until: number): void => players.forEach((p, i) => { if (next[i] < ctx.currentTime) next[i] = ctx.currentTime + 0.05; while (next[i] < until) next[i] += p(next[i]); });
      if (isOffline(ctx)) {
        // nothing has sounded yet, so another rate simply means: write it all again
        again = () => { if (ctx.currentTime > 0) return; for (const p of params) p.cancelScheduledValues(0); next = players.map(() => 0.05); fill(ctx.length / ctx.sampleRate); };
        again();
      } else { fill(ctx.currentTime + AHEAD); timer = window.setInterval(() => fill(ctx.currentTime + AHEAD), 300); }
    },
    glide(p, v, secs = 0.6) { const t = ctx.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(v, t, secs / 3); },
    set(r) { if (dead || Math.abs(r - rate) < 0.01) return; rate = r; move(r); again(); },
    get rate() { return rate; },
    stop() { if (dead) return; dead = true; clearInterval(timer); for (const n of all) { if (started.has(n)) (n as AudioScheduledSourceNode).stop(); n.disconnect(); } },
  };
};
/** One soft note on a running oscillator: silence, up, down, silence. */
export const blip = (g: AudioParam, t: number, vol: number, up: number, secs: number): void => { g.setValueAtTime(0, t); g.linearRampToValueAtTime(vol, t + up); g.linearRampToValueAtTime(vol * 0.35, t + up + (secs - up) * 0.5); g.linearRampToValueAtTime(0, t + secs); };

/** Far voices without words: talkers who each say random open syllables in phrases, with pauses. */
export function* babble(d: Float32Array, talkers: number): Generator<void> {
  const secs = d.length / RATE, mouths = [[730, 1150], [560, 1750], [420, 2050], [500, 950], [380, 850], [640, 1400]];
  for (let n = 0; n < talkers; n++) {
    const base = 130 * 2 ** ((n / talkers) * 1.4) * rnd(0.95, 1.05), far = rnd(0.5, 1); let t = rnd(0, 1.5);
    while (t < secs - 0.4) {
      const words = Math.floor(rnd(3, 10));
      for (let w = 0; w < words && t < secs; w++) {
        const len = rnd(0.11, 0.26), m = mouths[Math.floor(Math.random() * mouths.length)], f = base * (1.16 - (0.3 * w) / words) * rnd(0.93, 1.1), vol = far * rnd(0.55, 1), size = Math.floor(len * RATE), from = Math.floor(t * RATE); let ph = 0;
        // plain numbers and parabolas instead of sines: this runs about a million times, on phones too
        const r = Math.exp((-Math.PI * 90) / RATE), q = Math.exp((-Math.PI * 130) / RATE), ra = 2 * r * Math.cos((2 * Math.PI * m[0]) / RATE), qa = 2 * q * Math.cos((2 * Math.PI * m[1]) / RATE), rr = r * r, qq = q * q, rg = (1 - r) * vol, qg = (1 - q) * 0.6 * vol, step = f / RATE;
        let r1 = 0, r2 = 0, q1 = 0, q2 = 0, to = from % d.length;
        for (let i = 0; i < size; i++) {
          const u = i / size, e = 4 * u * (1 - u); ph += step * (1 + 0.08 * e); if (ph > 1) ph -= 1;
          const x = (ph - 0.5) * e, y = rg * x + ra * r1 - rr * r2, z = qg * x + qa * q1 - qq * q2; r2 = r1; r1 = y; q2 = q1; q1 = z;
          d[to] += (y + z) * (size - i < 200 ? (size - i) / 200 : 1); if (++to === d.length) to = 0;
        }
        t += len * rnd(0.85, 1.25); yield;
      }
      t += rnd(0.3, 1.4);
    }
  }
}
