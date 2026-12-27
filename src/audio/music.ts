/** The scheduler of the music: picks an arrangement for every section, varies it a little and hands the notes to the players in time. */
import { players } from './band.ts';
import { PIECES, barsOf, chordAt, chordsOf, notesOf, voicing } from './songs.ts';
import type { Cast, Drum, Note, Piece, Section, Voice } from './songs.ts';
import type { Song, SongName } from './types';

/** makes the four pieces equally loud, measured with dev/sound.html */
const LEVEL: Record<SongName, number> = { menu: 0.75, hospital: 0.94, park: 0.95, evening: 0.92 };
const WEIGHT: Record<Voice, number> = { lead: 1, double: 0.4, counter: 0.62, comp: 0.55, arp: 0.42, bass: 1, pad: 1 };
/** a note that is later than this is left out instead of played late */
const LATE = 0.04;
const chance = (p: number): boolean => Math.random() < p;

type Event = Note & { vel: number; drum?: undefined } | { at: number; drum: Drum; vel: number };
/** one time through a section with the instruments of `cast`, never quite the same */
function perform(p: Piece, s: Section, cast: Cast, again: boolean): Event[] {
  const out: Event[] = [], total = s.bars * p.bar, last = total - p.bar, dropped = new Set<number>();
  let leadEnd = 0, counterEnd = 0;
  for (const n of notesOf(p, s)) {
    if (n.voice === 'lead') leadEnd = Math.max(leadEnd, n.at + n.len); if (n.voice === 'counter') counterEnd = Math.max(counterEnd, n.at + n.len);
    if (!cast[n.voice]) continue;
    const beat = n.at % p.bar === 0 ? 1 : n.at % 2 === 0 ? 0.92 : 0.84;
    // now and then a chord of the accompaniment is left out, as a whole
    if (n.voice === 'comp' && !out.some(e => !e.drum && e.voice === 'comp' && e.at === n.at) && chance(0.07)) dropped.add(n.at);
    if (n.voice === 'comp' && dropped.has(n.at) || n.voice === 'arp' && chance(0.12)) continue;
    let { at, len } = n;
    if (n.voice === 'lead' && len >= 2 && cast.lead !== 'pizz' && chance(again ? p.grace * 2 : p.grace)) { out.push({ ...n, len: 0.3, midi: n.midi - 1, vel: 0.5 }); at += 0.3; len -= 0.3; }
    out.push({ ...n, at, len, vel: WEIGHT[n.voice] * beat * (n.voice === 'pad' ? 1 : 0.88 + Math.random() * 0.24) });
  }
  // where the tune ends early, a small run up the chord may lead on to the next section
  const from = Math.ceil(Math.max(leadEnd, counterEnd, last + 2)), run: Voice | undefined = cast.arp ? 'arp' : cast.counter ? 'counter' : undefined;
  if (run && cast.lead && total - from >= 3 && chance(0.55)) {
    const up = voicing(chordAt(chordsOf(s.chords, p.bar), last), 67), n = Math.min(4, total - from);
    for (let i = 0; i < n; i++) out.push({ voice: run, at: total - n + i, len: 1, midi: up[i % up.length] + 12 * Math.floor(i / up.length), vel: 0.4 + i * 0.05 });
  }
  if (cast.drums) {
    const bars = barsOf(s.drums).map(b => b.trim()), fill = chance(0.5);
    for (let i = 0; i < s.bars; i++) [...bars[i % bars.length]].forEach((c, k) => { if (c !== '.' && !chance(0.06)) out.push({ at: i * p.bar + k, drum: c as Drum, vel: (k % 4 === 2 ? 1 : 0.8) * (0.8 + Math.random() * 0.3) }); });
    if (fill && s.drums.includes('b')) for (let k = 0; k < 3; k++) out.push({ at: total - 1.5 + k * 0.5, drum: 't', vel: 0.5 + k * 0.15 });
  }
  return out.sort((a, b) => a.at - b.at);
}

const song = (name: SongName): Song => (s, start) => {
  const p = PIECES[name], unit = 30 / p.bpm, band = players(s, LEVEL[name], unit * 3);
  // swing: the first eighth of a beat takes more than its half
  const clock = (u: number): number => { const beat = Math.floor(u / 2), f = u - beat * 2; return (beat * 2 + (f < 1 ? f * p.swing * 2 : p.swing * 2 + (f - 1) * (2 - p.swing * 2))) * unit; };
  let index = 0, began = start, events: Event[] | null = null, next = 0, cast = -1, rested = 0, stopped = false, playing: Cast = p.thin;
  const section = (): Section => p.sections[p.form[index % p.form.length]], length = (): number => section().bars * p.bar * unit;
  const choose = (): Cast => {
    // the first time through everybody is introduced in turn; later it is drawn, but never the same twice running
    if (index < p.casts.length) { cast = index; return p.casts[cast]; }
    if (++rested > 4 && chance(0.25)) { rested = 0; return p.thin; }
    cast = (cast + 1 + Math.floor(Math.random() * (p.casts.length - 1))) % p.casts.length; return p.casts[cast];
  };
  return {
    fill(until) {
      if (stopped) return;
      const now = s.ctx.currentTime;
      // the clock ran on without us: whole sections that are over are passed by, the beat stays where it would have been
      while (began + length() < now - LATE) { began += length(); index++; events = null; next = 0; }
      while (began < until) {
        const list = events ??= perform(p, section(), playing = choose(), index >= p.form.length);
        for (; next < list.length; next++) {
          const e = list[next], t = began + clock(e.at); if (t >= until) return;
          if (t < now - LATE) continue;
          const loose = !e.drum && e.voice === 'bass' ? 0 : (Math.random() - 0.5) * 0.016, at = Math.max(now, start, t + loose);
          if (e.drum) band.drum(e.drum, at, e.vel);
          else band.play(playing[e.voice]!, at, clock(e.at + e.len) - clock(e.at), e.midi, e.vel, e.voice !== 'lead' && e.voice !== 'bass');
        }
        began += length(); index++; events = null; next = 0;
      }
    },
    stop(at) { stopped = true; band.stop(at); },
  };
};
export const SONGS: Record<SongName, Song> = { menu: song('menu'), hospital: song('hospital'), park: song('park'), evening: song('evening') };
