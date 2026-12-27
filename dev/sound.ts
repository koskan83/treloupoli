/**
 * The sound workshop, not part of the build: /dev/sound.html. Buttons to listen, and in the console
 *   await measure('sfx' | 'loop' | 'song', name, seconds?)  and  await measureAll('sfx')
 * which render without a speaker: peak and rms at `out`, length until silence, the middle of the spectrum in Hz, share of samples over 1, dc.
 */
import { noiseOf } from '../src/audio/engine';
import { LOOPS } from '../src/audio/loops';
import { SONGS } from '../src/audio/music';
import { SFX } from '../src/audio/sfx';
import type { LoopName, SfxName, SongName, Stage } from '../src/audio/types';

const SFX_NAMES: SfxName[] = ['tap', 'open', 'close', 'switch', 'pick', 'place', 'remove', 'undo', 'redo', 'nope', 'coin', 'pay', 'save', 'star', 'win', 'lose', 'hint', 'poke', 'hire', 'giggle', 'cheer', 'sad', 'smoke', 'bang', 'fixed',
  'door', 'chime', 'cured', 'boing', 'bubbles', 'zap', 'whirr', 'stamp', 'idea', 'party', 'gate', 'bell', 'scream', 'splash', 'dizzy', 'click', 'horn'];
const LOOP_NAMES: LoopName[] = ['crowd', 'birds', 'crickets', 'ward', 'train', 'chain', 'wind', 'organ', 'fountain'], SONG_NAMES: SongName[] = ['menu', 'hospital', 'park', 'evening'];
type Kind = 'sfx' | 'loop' | 'song';

async function render(kind: Kind, name: string, secs = kind === 'sfx' ? 5 : kind === 'loop' ? 6 : 24): Promise<{ data: Float32Array; rate: number; said: number }> {
  const rate = 44100, ctx = new OfflineAudioContext(1, Math.ceil(rate * secs), rate), s: Stage = { ctx, out: ctx.destination, noise: noiseOf(ctx) };
  let said = secs;
  if (kind === 'sfx') said = SFX[name as SfxName](s, 0.01, 1);
  else if (kind === 'loop') LOOPS[name as LoopName](s).set(0.6);
  else { const b = SONGS[name as SongName](s, 0.05); for (let t = 0.5; t <= secs; t += 0.5) b.fill(t); }
  return { data: (await ctx.startRendering()).getChannelData(0), rate, said };
}
async function measure(kind: Kind, name: string, secs?: number): Promise<object> {
  const { data, rate, said } = await render(kind, name, secs);
  let peak = 0, sum = 0, dc = 0, over = 0, end = 0, cross = 0;
  for (let i = 0; i < data.length; i++) { const v = data[i], a = Math.abs(v); if (a > peak) peak = a; sum += v * v; dc += v; if (a > 1) over++; if (a > 0.003) end = i; if (i && v > 0 !== data[i - 1] > 0) cross++; }
  // loudest 50 ms, and the balance point of the spectrum from the difference signal
  let loud = 0, diff = 0; const w = Math.floor(rate / 20);
  for (let i = 0; i + w < data.length; i += w) { let e = 0; for (let j = i; j < i + w; j++) e += data[j] ** 2; loud = Math.max(loud, Math.sqrt(e / w)); }
  for (let i = 1; i < data.length; i++) diff += (data[i] - data[i - 1]) ** 2;
  const f = (v: number): number => +v.toFixed(3);
  return { name, peak: f(peak), loud50: f(loud), rms: f(Math.sqrt(sum / data.length)), length: f(end / rate), said: f(said), brightHz: sum ? Math.round((Math.sqrt(diff / sum) * rate) / (2 * Math.PI)) : 0, over: f(over / data.length), dc: f(dc / data.length) };
}
const measureAll = async (kind: Kind, secs?: number): Promise<object[]> => { const all: object[] = []; for (const n of kind === 'sfx' ? SFX_NAMES : kind === 'loop' ? LOOP_NAMES : SONG_NAMES) all.push(await measure(kind, n, secs)); return all; };
Object.assign(window, { render, measure, measureAll });

let live: Stage | null = null;
const on = new Map<string, () => void>();
const stage = (): Stage => { if (!live) { const ctx = new AudioContext(), g = ctx.createGain(); g.gain.value = 0.6; g.connect(ctx.destination); live = { ctx, out: g, noise: noiseOf(ctx) }; } return live; };
const press = (kind: Kind, name: string, b: HTMLElement): void => {
  const s = stage(), now = s.ctx.currentTime, id = `${kind}.${name}`;
  if (kind === 'sfx') { SFX[name as SfxName](s, now + 0.02, 1); return; }
  const stop = on.get(id); if (stop) { stop(); on.delete(id); b.setAttribute('aria-pressed', 'false'); return; }
  const g = s.ctx.createGain(); g.connect(s.out); const own: Stage = { ...s, out: g };
  if (kind === 'loop') { const l = LOOPS[name as LoopName](own); l.set(0.6); on.set(id, () => { l.stop(); g.disconnect(); }); }
  else { const m = SONGS[name as SongName](own, now + 0.1), t = setInterval(() => m.fill(s.ctx.currentTime + 0.6), 100); on.set(id, () => { clearInterval(t); m.stop(s.ctx.currentTime); g.disconnect(); }); }
  b.setAttribute('aria-pressed', 'true');
};
const root = document.getElementById('all')!;
for (const [title, kind, names] of [['Μουσική', 'song', SONG_NAMES], ['Ατμόσφαιρα', 'loop', LOOP_NAMES], ['Εφέ', 'sfx', SFX_NAMES]] as const) {
  root.insertAdjacentHTML('beforeend', `<h2>${title}</h2>`);
  for (const n of names) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => press(kind, n, b); root.append(b); }
}
