/** The frame of the sound: one AudioContext, volumes, distance, limits, fades. Nothing here fails when there is no sound at all. */
import { LOOPS } from './loops';
import { SONGS } from './music';
import { keepWanted, readWanted } from './settings';
import { SFX } from './sfx';
import type { Audio, Band, Ear, LoopName, LoopRecipe, PlayOptions, SfxName, SongName, Stage } from './types';

const LOUD = { master: 0.9, sfx: 0.8, place: 0.8, music: 0.5 };
/** at most this many short sounds at once, and this many seconds between two of one kind */
const VOICES = 22, GAP = 0.06, PLACE_GAP = 0.14;
/** seconds of music scheduled ahead; timers of a busy page come late */
const AHEAD = 0.6;

export const noiseOf = (ctx: BaseAudioContext): AudioBuffer => {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
};
interface Live { ctx: AudioContext; noise: AudioBuffer; sfx: GainNode; place: GainNode; music: GainNode }
interface Running { made: ReturnType<LoopRecipe>; gain: GainNode; pan: StereoPannerNode; level: number; x?: number; z?: number; seen: number }

let one: Audio | null = null;
/** the one and only: every caller of a page gets the same */
export const audio = (): Audio => (one ??= build());

function build(): Audio {
  const want = readWanted(), ear: Ear = { x: 0, z: 0, width: 30, yaw: 42 };
  let live: Live | null = null, broken = false, hushed = false, voices = 0, dimmed = 1;
  let song: SongName | null = null, band: { name: SongName; made: Band; gain: GainNode } | null = null;
  const lastAt = new Map<SfxName, number>(), loops = new Map<string, Running>();

  const glide = (p: AudioParam, v: number, secs: number): void => { const t = live!.ctx.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(v, t, secs / 3); };
  const levels = (): void => {
    if (!live) return;
    glide(live.sfx.gain, want.sound ? LOUD.sfx : 0, 0.15);
    glide(live.place.gain, want.sound && !hushed ? LOUD.place : 0, 0.5);
    glide(live.music.gain, want.music ? LOUD.music * dimmed : 0, 0.6);
  };
  /** Browsers let a page sound only after the player has touched it. */
  const wake = (): void => {
    if (broken || document.hidden || (!want.sound && !want.music)) return;
    try {
      if (!live) {
        const ctx = new AudioContext({ latencyHint: 'interactive' }), master = ctx.createGain(), limit = ctx.createDynamicsCompressor();
        master.gain.value = LOUD.master; limit.threshold.value = -10; limit.knee.value = 8; limit.ratio.value = 12; limit.attack.value = 0.003; limit.release.value = 0.2;
        master.connect(limit).connect(ctx.destination);
        const bus = (): GainNode => { const g = ctx.createGain(); g.gain.value = 0; g.connect(master); return g; };
        live = { ctx, noise: noiseOf(ctx), sfx: bus(), place: bus(), music: bus() };
        levels();
      }
      if (live.ctx.state !== 'running') void live.ctx.resume().catch(() => { /* the next touch tries again */ });
    } catch (e) { broken = true; console.warn('[sound]', e); }
  };
  for (const kind of ['pointerup', 'click', 'keydown', 'touchend'] as const) addEventListener(kind, wake, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) void live?.ctx.suspend().catch(() => {}); else if (live) wake(); });
  addEventListener('pagehide', () => { void live?.ctx.suspend().catch(() => {}); });

  const ready = (): Live | null => (live && live.ctx.state === 'running' ? live : null);
  /** how loud and on which side something on the floor is: full in the middle of the picture, gone a little outside of it */
  const from = (x: number, z: number): { gain: number; pan: number } => {
    const a = (ear.yaw * Math.PI) / 180, dx = x - ear.x, dz = z - ear.z, reach = ear.width * 0.5 + 4, near = Math.max(0, 1 - Math.hypot(dx, dz) / (reach * 1.7));
    // seen from high above, single sounds are small
    return { gain: near * near * (3 - 2 * near) * Math.min(1, Math.max(0.3, 26 / ear.width)), pan: Math.max(-0.7, Math.min(0.7, ((dx * Math.cos(a) - dz * Math.sin(a)) / reach) * 0.7)) };
  };

  const stopBand = (secs: number): void => {
    if (!band || !live) return;
    const { made, gain } = band; band = null;
    glide(gain.gain, 0, secs); made.stop(live.ctx.currentTime + secs);
    setTimeout(() => gain.disconnect(), secs * 1000 + 3000);
  };
  const conduct = (): void => {
    const l = ready(); if (!l) return;
    const name = want.music ? song : null;
    if (band && band.name !== name) stopBand(1.2);
    if (name && !band) {
      const gain = l.ctx.createGain(); gain.gain.value = 0; gain.connect(l.music);
      band = { name, gain, made: SONGS[name]({ ctx: l.ctx, out: gain, noise: l.noise }, l.ctx.currentTime + 0.15) };
      glide(gain.gain, 1, 1.5);
    }
    band?.made.fill(l.ctx.currentTime + AHEAD);
  };
  const dropLoop = (id: string, r: Running): void => { loops.delete(id); glide(r.gain.gain, 0, 0.5); setTimeout(() => { r.made.stop(); r.pan.disconnect(); }, 900); };
  setInterval(() => {
    try {
      conduct();
      const l = ready(); if (!l) return;
      // a loop nobody asked for any more ends by itself
      for (const [id, r] of loops) if (!want.sound || l.ctx.currentTime - r.seen > 1.5) dropLoop(id, r);
    } catch (e) { broken = true; live = null; console.warn('[sound]', e); }
  }, 100);

  return {
    play(name, o: PlayOptions = {}) {
      const l = ready(); if (!l || !want.sound) return;
      const placed = o.x !== undefined && o.z !== undefined; if (placed && hushed) return;
      const now = l.ctx.currentTime, at = now + (o.delay ?? 0);
      if (voices >= VOICES || Math.abs(at - (lastAt.get(name) ?? -9)) < (placed ? PLACE_GAP : GAP)) return;
      const f = placed ? from(o.x!, o.z!) : { gain: 1, pan: 0 }, loud = f.gain * (o.volume ?? 1); if (loud < 0.02) return;
      lastAt.set(name, at);
      const gain = l.ctx.createGain(), pan = l.ctx.createStereoPanner();
      gain.gain.value = loud; pan.pan.value = f.pan; gain.connect(pan).connect(placed ? l.place : l.sfx);
      voices++;
      let secs = 1;
      try { secs = SFX[name]({ ctx: l.ctx, out: gain, noise: l.noise }, at, (o.pitch ?? 1) * (0.97 + Math.random() * 0.06)); } catch (e) { console.warn('[sound]', name, e); }
      setTimeout(() => { voices--; pan.disconnect(); gain.disconnect(); }, (at - now + secs + 0.2) * 1000);
    },
    loop(name: LoopName, level, o = {}) {
      const l = ready(); if (!l || !want.sound) return;
      const id = `${name}.${o.key ?? ''}`, f = o.x !== undefined && o.z !== undefined ? from(o.x, o.z) : { gain: 1, pan: 0 }, loud = Math.min(1, Math.max(0, level)) * f.gain;
      let r = loops.get(id);
      if (loud < 0.01) { if (r) dropLoop(id, r); return; }
      if (!r) {
        const gain = l.ctx.createGain(), pan = l.ctx.createStereoPanner(); gain.gain.value = 0; gain.connect(pan).connect(l.place);
        r = { gain, pan, level: 0, seen: 0, made: LOOPS[name]({ ctx: l.ctx, out: gain, noise: l.noise }) }; loops.set(id, r);
      }
      r.seen = l.ctx.currentTime;
      if (Math.abs(loud - r.level) > 0.01) { r.level = loud; glide(r.gain.gain, loud, 0.4); }
      if (Math.abs(f.pan - r.pan.pan.value) > 0.03) glide(r.pan.pan, f.pan, 0.3);
      if (o.rate !== undefined) r.made.set(Math.min(1, Math.max(0, o.rate)));
    },
    song(name) { song = name; },
    listen(e) { ear.x = e.x; ear.z = e.z; ear.width = e.width; ear.yaw = e.yaw; },
    hush(on) { if (on !== hushed) { hushed = on; levels(); } },
    dim(v) { const d = Math.round(v * 10) / 10; if (d !== dimmed) { dimmed = d; levels(); } },
    get sound() { return want.sound; }, get music() { return want.music; },
    setSound(on) { want.sound = on; keepWanted(want); wake(); levels(); },
    setMusic(on) { want.music = on; keepWanted(want); wake(); levels(); },
  };
}
