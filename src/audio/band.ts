/** The instruments of the music. One oscillator a note wherever possible, one filter an instrument: cheap enough for a phone. */
import type { Drum, Inst } from './songs.ts';
import type { Stage } from './types';

interface Sound {
  /** strength of the overtones, the first is the note itself */ wave: number[];
  /** seconds: rise, and how fast it dies away (pluck) or fades after the note's end (held) */ rise: number; fade: number;
  held?: boolean; /** a short bright strike: how many times the pitch, how loud */ strike?: [number, number];
  /** a second, softer reed a little apart, in cents: equal ones would silence each other in turn */ apart?: number; level: number; /** soft highs */ cut: number; echo: number; wobble?: boolean;
}
const SOUNDS: Record<Inst, Sound> = {
  marimba: { wave: [1, 0.05, 0.04], rise: 0.004, fade: 0.17, strike: [4, 0.28], level: 0.34, cut: 4500, echo: 0.2 },
  pizz: { wave: [1, 0.5, 0.3, 0.16, 0.08, 0.04], rise: 0.005, fade: 0.085, level: 0.17, cut: 2200, echo: 0.12 },
  reed: { wave: [1, 0.04, 0.42, 0.03, 0.2, 0.02, 0.09], rise: 0.028, fade: 0.035, held: true, level: 0.14, cut: 2600, echo: 0.22, wobble: true },
  flute: { wave: [1, 0.22, 0.07, 0.02], rise: 0.04, fade: 0.05, held: true, level: 0.17, cut: 3500, echo: 0.28, wobble: true },
  accordion: { wave: [1, 0.55, 0.38, 0.22, 0.14, 0.07], rise: 0.035, fade: 0.045, held: true, apart: 5, level: 0.085, cut: 2600, echo: 0.15 },
  calliope: { wave: [1, 0.3, 0.12, 0.08], rise: 0.022, fade: 0.03, held: true, level: 0.14, cut: 3200, echo: 0.2, wobble: true },
  glock: { wave: [1], rise: 0.003, fade: 0.22, strike: [2.76, 0.2], level: 0.085, cut: 5000, echo: 0.3 },
  box: { wave: [1, 0.12, 0.05], rise: 0.004, fade: 0.38, strike: [4, 0.16], level: 0.19, cut: 4500, echo: 0.36 },
  // the overtones carry the bass on small speakers that cannot play the note itself
  tuba: { wave: [1, 0.7, 0.45, 0.25, 0.12, 0.06], rise: 0.02, fade: 0.06, held: true, level: 0.23, cut: 900, echo: 0 },
  bass: { wave: [1, 0.6, 0.35, 0.2, 0.1, 0.05], rise: 0.008, fade: 0.3, level: 0.3, cut: 1000, echo: 0 },
  pad: { wave: [1, 0.3, 0.16, 0.06], rise: 0.3, fade: 0.22, held: true, level: 0.04, cut: 1400, echo: 0.2 },
};
const DRUMS: Record<Drum, { hz: number; q: number; secs: number; level: number }> = {
  k: { hz: 0, q: 0, secs: 0.05, level: 0.2 }, b: { hz: 3200, q: 0.6, secs: 0.05, level: 0.075 }, t: { hz: 5000, q: 1.5, secs: 0.018, level: 0.09 }, w: { hz: 0, q: 0, secs: 0.03, level: 0.07 },
};
/** never more sounding sources than this; fillers give way first */
const MOST = 24, FILLERS = 17;

export interface Players {
  play(inst: Inst, at: number, secs: number, midi: number, vel: number, filler: boolean): void;
  drum(d: Drum, at: number, vel: number): void;
  stop(at: number): void;
}
export function players(s: Stage, level: number, echoSecs: number): Players {
  const { ctx } = s, all = ctx.createGain(), send = ctx.createDelay(1.5), back = ctx.createGain(), dull = ctx.createBiquadFilter(), wobble = ctx.createOscillator(), depth = ctx.createGain();
  all.gain.value = level; all.connect(s.out);
  send.delayTime.value = echoSecs; back.gain.value = 0.32; dull.type = 'lowpass'; dull.frequency.value = 1800;
  send.connect(dull).connect(all); dull.connect(back).connect(send);
  wobble.frequency.value = 5.1; depth.gain.value = 7; wobble.connect(depth); wobble.start();

  const strips = new Map<Inst | 'drum', AudioNode>(), waves = new Map<Inst, PeriodicWave>(), fixed: AudioNode[] = [all, send, back, dull, wobble, depth];
  const strip = (name: Inst | 'drum', cut: number, echo: number): AudioNode => {
    let f = strips.get(name) as BiquadFilterNode | undefined; if (f) return f;
    f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.3; f.connect(all); strips.set(name, f); fixed.push(f);
    if (echo) { const g = ctx.createGain(); g.gain.value = echo; f.connect(g).connect(send); fixed.push(g); }
    return f;
  };
  const wave = (name: Inst): PeriodicWave => {
    let w = waves.get(name); if (w) return w;
    const a = SOUNDS[name].wave; w = ctx.createPeriodicWave(new Float32Array(a.length + 1), new Float32Array([0, ...a])); waves.set(name, w); return w;
  };
  const live = new Set<{ node: AudioScheduledSourceNode; from: number; to: number }>();
  const run = (node: AudioScheduledSourceNode, from: number, to: number, ...rest: AudioNode[]): void => {
    const one = { node, from, to }; live.add(one); node.stop(to);
    node.onended = () => { live.delete(one); node.disconnect(); for (const r of rest) r.disconnect(); };
  };
  const busy = (at: number): number => { let n = 0; for (const l of live) if (l.from <= at && l.to > at) n++; return n; };
  /** a gain that rises and dies away; without a sudden step anywhere, so nothing clicks. 7 fades = a thousandth is left. */
  const pluck = (at: number, peak: number, rise: number, fade: number): GainNode => { const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + rise); g.gain.setTargetAtTime(0, at + rise, fade); return g; };
  let ended = Infinity, apart = false;

  return {
    play(inst, at, secs, midi, vel, filler) {
      const d = SOUNDS[inst], hz = 440 * 2 ** ((midi - 69) / 12), n = busy(at); if (n >= (filler ? FILLERS : MOST - 2)) return;
      // the ear finds high notes louder, and small speakers play them louder as well
      const peak = d.level * vel * Math.min(1.15, (600 / hz) ** (midi > 72 ? 0.45 : 0)), out = strip(inst, d.cut, d.echo);
      let g: GainNode, end: number;
      if (d.held) {
        const off = Math.max(at + d.rise + 0.01, at + secs - d.fade); end = off + d.fade * 7;
        g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + d.rise); g.gain.setTargetAtTime(peak * 0.75, at + d.rise, 0.25); g.gain.setTargetAtTime(0, off, d.fade);
      } else {
        // low bars and strings ring longer
        const fade = d.fade * Math.min(1.5, Math.max(0.6, (400 / hz) ** 0.35)) * (inst === 'bass' ? Math.min(1, 0.35 + secs * 0.6) : 1); end = at + d.rise + fade * 7;
        g = pluck(at, peak, d.rise, fade);
      }
      g.connect(out);
      const cents = d.apart ? [-d.apart, d.apart] : [0];
      cents.forEach((c, i) => {
        const o = ctx.createOscillator(); o.setPeriodicWave(wave(inst)); o.frequency.value = hz; o.detune.value = c;
        const soft = i ? ctx.createGain() : null; if (soft) { soft.gain.value = 0.45; o.connect(soft).connect(g); } else o.connect(g);
        if (d.wobble && secs > 0.35) depth.connect(o.detune);
        o.start(at); run(o, at, end, soft ?? g);
        if (d.wobble && secs > 0.35) { const gone = o.onended!; o.onended = e => { if (!apart) depth.disconnect(o.detune); gone.call(o, e); }; }
      });
      if (d.strike && hz * d.strike[0] < 6500 && n < FILLERS) {
        const o = ctx.createOscillator(), k = pluck(at, peak * d.strike[1], 0.002, 0.03); o.frequency.value = hz * d.strike[0]; o.connect(k).connect(out); o.start(at); run(o, at, at + 0.22, k);
      }
    },
    drum(d, at, vel) {
      if (busy(at) >= FILLERS) return;
      const { hz, q, secs, level: loud } = DRUMS[d], g = pluck(at, loud * vel, d === 'b' ? 0.012 : 0.003, secs), end = at + secs * 7 + 0.02; g.connect(strip('drum', 6000, 0.06));
      if (hz) {
        const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(); n.buffer = s.noise; f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = q;
        n.connect(f).connect(g); n.start(at, Math.random() * 1.4); run(n, at, end, f, g);
      } else {
        const o = ctx.createOscillator(); if (d === 'k') { o.frequency.setValueAtTime(130, at); o.frequency.exponentialRampToValueAtTime(65, at + 0.08); } else o.frequency.value = 880;
        o.connect(g); o.start(at); run(o, at, end, g);
      }
    },
    stop(when) {
      const at = Math.max(when, ctx.currentTime); if (at >= ended) return; ended = at;
      const quiet = at + 0.08; all.gain.cancelScheduledValues(at); all.gain.setValueAtTime(level, at); all.gain.linearRampToValueAtTime(0, quiet);
      for (const l of live) if (l.to > quiet) l.node.stop(quiet);
      // the wobble runs all the time, so its end is the sign that everything can be taken apart
      wobble.onended = () => { apart = true; for (const n of fixed) n.disconnect(); }; wobble.stop(quiet + 0.05);
    },
  };
}
