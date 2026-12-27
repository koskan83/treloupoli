/**
 * The notes of the four pieces: plain data and arithmetic, no Web Audio, so that node can test it. All tunes were made up for this game.
 * Time is counted in units of an eighth note. A line is written bar by bar: 'E5:1 G5:2 -:5 | ...' = note:length, '-' = rest.
 */
import type { SongName } from './types';

export type Inst = 'marimba' | 'pizz' | 'reed' | 'flute' | 'accordion' | 'calliope' | 'glock' | 'box' | 'tuba' | 'bass' | 'pad';
export type Voice = 'lead' | 'double' | 'counter' | 'comp' | 'arp' | 'bass' | 'pad';
export type Drum = 'k' | 'b' | 't' | 'w';
export interface Section {
  bars: number; /** one or two chords a bar */ chords: string; lead: string; counter?: string;
  /** patterns repeat over the bars. bass: R root, 5 fifth, 8 octave, < leads into the next chord */ bass: string;
  /** x = the chord, short */ comp: string; /** digits = steps up through the chord */ arp?: string;
  /** one letter a unit: k soft drum, b brush, t tick, w wood block */ drums: string;
}
/** Which instrument plays which voice; a voice that is not named rests. */
export type Cast = Partial<Record<Voice, Inst>> & { drums?: boolean };
export interface Piece {
  bpm: number; /** units in a bar */ bar: number; /** units where a new melody note should fit the chord */ strong: number[];
  /** share of a beat that the first eighth takes: 0.5 = even */ swing: number; /** chance of a grace note */ grace: number;
  sections: Record<string, Section>; form: string; casts: Cast[]; /** the breather */ thin: Cast;
}
export interface Tone { at: number; len: number; midi: number }
export interface Note extends Tone { voice: Voice }
export interface Chord { at: number; len: number; root: number; bass: number; /** distances from the root */ steps: number[]; name: string }

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, BEND: Record<string, number> = { '': 0, '#': 1, b: -1 };
const KINDS: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], '7sus4': [0, 5, 7, 10] };
const pc = (s: string): number => (PITCH[s[0]] + BEND[s.slice(1)] + 12) % 12;
export const midiOf = (s: string): number => {
  const m = /^([A-G])([b#]?)([1-7])$/.exec(s); if (!m) throw new Error(`unknown note ${s}`);
  return PITCH[m[1]] + BEND[m[2]] + 12 * (+m[3] + 1);
};
const words = (bar: string): [string, number][] => bar.trim().split(/\s+/).map(w => {
  const [what, len] = w.split(':'); if (!what || !(+len > 0)) throw new Error(`bad note ${w}`);
  return [what, +len];
});
export const barsOf = (line: string): string[] => line.split('|');
/** how many units a bar of a line or pattern fills */
export const unitsOf = (bar: string): number => words(bar).reduce((n, [, len]) => n + len, 0);

export function lineOf(line: string, bar: number): Tone[] {
  const out: Tone[] = [];
  barsOf(line).forEach((b, i) => { let at = i * bar; for (const [w, len] of words(b)) { if (w !== '-') out.push({ at, len, midi: midiOf(w) }); at += len; } });
  return out;
}
export function chordsOf(line: string, bar: number): Chord[] {
  return barsOf(line).flatMap((b, i) => {
    const names = b.trim().split(/\s+/), len = bar / names.length;
    return names.map((name, k) => {
      const m = /^([A-G][b#]?)([^/]*)(?:\/([A-G][b#]?))?$/.exec(name), steps = m && KINDS[m[2]]; if (!m || !steps) throw new Error(`unknown chord ${name}`);
      return { at: i * bar + k * len, len, root: pc(m[1]), bass: pc(m[3] ?? m[1]), steps, name };
    });
  });
}
export const chordAt = (all: Chord[], at: number): Chord => all.find(c => at < c.at + c.len) ?? all[all.length - 1];
export const inChord = (c: Chord, midi: number): boolean => c.steps.some(s => (c.root + s) % 12 === midi % 12);
/** the lowest key of this name from `low` up: chords stay in one octave, so they move by small steps */
const above = (low: number, p: number): number => low + ((((p - low) % 12) + 12) % 12);
/** three notes tell the chord: with four, the fifth is left out (not where it is the special one) */
export const voicing = (c: Chord, low = 55): number[] => (c.steps.length < 4 ? c.steps : c.steps[2] === 7 ? [c.steps[0], c.steps[1], c.steps[3]] : c.steps.slice(1)).map(s => above(low, c.root + s)).sort((a, b) => a - b);

/** every note of a section, for all voices it has */
export function notesOf(p: Piece, s: Section): Note[] {
  const out: Note[] = [], chords = chordsOf(s.chords, p.bar), put = (voice: Voice, at: number, len: number, midi: number): void => { out.push({ voice, at, len, midi }); };
  const each = (pattern: string, f: (w: string, at: number, len: number, c: Chord) => void): void => {
    const bars = barsOf(pattern);
    for (let i = 0; i < s.bars; i++) { let at = i * p.bar; for (const [w, len] of words(bars[i % bars.length])) { if (w !== '-') f(w, at, len, chordAt(chords, at)); at += len; } }
  };
  for (const n of lineOf(s.lead, p.bar)) { put('lead', n.at, n.len, n.midi); put('double', n.at, n.len, n.midi); }
  if (s.counter) for (const n of lineOf(s.counter, p.bar)) put('counter', n.at, n.len, n.midi);
  each(s.bass, (w, at, len, c) => {
    const low = above(36, c.bass), next = chords[chords.indexOf(c) + 1], fifth = (c.root + c.steps[2]) % 12;
    if (w === '8') put('bass', at, len, low + 12);
    else if (w === '<' && next) { const to = above(36, next.bass); put('bass', at, len, to === low ? above(36, fifth) : to > 36 ? to - 1 : 47); }
    // where a new chord begins its own bass note must sound, whatever the pattern says
    else put('bass', at, len, w === 'R' || at === c.at ? low : above(36, fifth));
  });
  each(s.comp, (_, at, len, c) => { for (const m of voicing(c)) put('comp', at, len, m); });
  if (s.arp) each(s.arp, (w, at, len, c) => { const v = voicing(c, 64), i = +w; put('arp', at, len, v[i % v.length] + 12 * Math.floor(i / v.length)); });
  for (const c of chords) for (const m of voicing(c)) put('pad', c.at, c.len, m);
  return out.sort((a, b) => a.at - b.at);
}
export const secondsOf = (p: Piece): number => [...p.form].reduce((n, k) => n + p.sections[k].bars, 0) * p.bar * 30 / p.bpm;

const MENU: Piece = {
  bpm: 108, bar: 8, strong: [0, 4], swing: 0.5, grace: 0.03, form: 'AaBaCABa',
  sections: {
    A: {
      bars: 8, chords: 'C | Em7 | Fmaj7 | G7sus4 G7 | C E7 | Am7 | Dm7 G7 | C6',
      lead: 'E5:1 G5:2 E5:1 C5:2 -:2 | D5:1 E5:2 D5:1 B4:3 -:1 | A4:1 C5:2 F5:1 E5:2 D5:1 C5:1 | D5:5 -:3 | E5:1 G5:2 E5:1 B5:2 G#5:2 | A5:2 G5:1 E5:1 C5:3 -:1 | D5:1 F5:2 A5:1 G5:2 F5:1 D5:1 | E5:3 -:5',
      bass: 'R:3 R:1 5:3 -:1 | R:3 R:1 5:2 -:1 <:1', comp: '-:2 x:1 -:3 x:1 -:1 | -:2 x:1 -:2 x:1 x:1 -:1', arp: '-:1 0:1 1:1 2:1 -:1 3:1 2:1 1:1', drums: 'k.b.k.bt | k.b..kb.',
    },
    a: {
      bars: 8, chords: 'C | Em7 | Fmaj7 | Fm6 | C/G | A7 | Dm7 G7 | C',
      lead: 'E5:1 G5:2 E5:1 C5:2 -:2 | D5:1 E5:2 D5:1 G5:3 -:1 | A5:2 G5:1 F5:1 E5:1 F5:1 A5:2 | G#5:3 F5:1 D5:3 -:1 | E5:1 G5:2 E5:1 C6:3 -:1 | A5:2 G5:1 E5:1 C#5:2 E5:2 | F5:2 D5:1 F5:1 B4:2 D5:2 | C5:4 -:4',
      counter: 'G4:8 | G4:4 B4:4 | A4:8 | G#4:8 | G4:8 | G4:8 | F4:4 F4:4 | E4:6 -:2',
      bass: 'R:3 R:1 5:3 -:1 | R:3 -:1 5:2 R:1 <:1', comp: '-:2 x:1 -:3 x:1 -:1 | -:1 x:1 -:1 x:1 -:2 x:1 -:1', arp: '0:1 -:1 2:1 1:1 -:1 2:1 3:1 -:1', drums: 'k.bt..b. | k.b.k.bt',
    },
    B: {
      bars: 8, chords: 'Am7 | D7 | G | E7 | F | F#dim7 | C/G A7 | Dm7 G7',
      lead: 'C5:3 D5:1 E5:3 -:1 | F#5:3 E5:1 D5:3 -:1 | B4:2 D5:1 G5:1 B5:3 -:1 | G#5:3 B5:1 E5:3 -:1 | A5:2 C6:1 A5:1 F5:2 G5:1 A5:1 | F#5:2 A5:1 F#5:1 C5:3 -:1 | G5:1 E5:1 G5:1 C6:1 C#6:2 A5:2 | A5:2 F5:1 D5:1 B4:3 -:1',
      counter: 'A4:4 G4:4 | F#4:8 | G4:4 D4:4 | B4:4 G#4:4 | A4:8 | A4:8 | G4:4 G4:4 | F4:4 F4:4',
      bass: 'R:4 5:3 <:1', comp: '-:2 x:1 -:1 -:2 x:1 -:1', arp: '0:1 1:1 2:1 3:1 2:1 1:1 2:1 -:1', drums: 'k...b..t | k..tb...',
    },
    C: {
      bars: 8, chords: 'Fmaj7 | G/F | Em7 | Am7 | Bb | F/A | D7/F# | G7sus4 G7',
      lead: 'A5:3 G5:1 E5:3 -:1 | -:8 | G5:3 E5:1 D5:3 -:1 | -:8 | D5:2 F5:2 Bb5:3 A5:1 | A5:2 F5:1 C5:1 F5:2 -:2 | F#5:2 A5:1 F#5:1 D5:1 E5:1 F#5:2 | G5:4 F5:2 D5:2',
      counter: '-:8 | D6:1 B5:1 G5:2 B5:2 -:2 | -:8 | C6:1 B5:1 A5:2 E5:2 -:2 | -:8 | -:6 A5:1 C6:1 | -:8 | -:8',
      bass: 'R:6 5:2', comp: '-:4 x:1 -:3 | -:2 x:1 -:3 x:1 -:1', drums: '..t...t. | ..t.b.t.',
    },
  },
  casts: [
    { lead: 'flute', counter: 'glock', comp: 'pizz', bass: 'bass', drums: true },
    { lead: 'flute', double: 'marimba', counter: 'reed', comp: 'pizz', bass: 'bass', pad: 'pad', drums: true },
    { lead: 'reed', counter: 'glock', arp: 'marimba', bass: 'bass', pad: 'pad', drums: true },
    { lead: 'marimba', counter: 'flute', bass: 'bass', pad: 'pad' },
    { lead: 'flute', double: 'glock', counter: 'reed', comp: 'pizz', arp: 'marimba', bass: 'bass', drums: true },
  ],
  thin: { arp: 'marimba', bass: 'bass', pad: 'pad' },
};

const HOSPITAL: Piece = {
  bpm: 100, bar: 8, strong: [0, 4], swing: 0.61, grace: 0.1, form: 'AaVBACVa',
  sections: {
    A: {
      bars: 8, chords: 'C | C#dim7 | Dm7 | G7 | Em7 A7 | Dm7 Fm6 | C/G G7 | C6',
      lead: 'E5:1 -:1 G4:1 E5:1 -:1 C5:1 G4:2 | E5:1 -:1 C#5:1 E5:1 G5:2 -:2 | F5:1 -:1 A4:1 F5:1 -:1 D5:1 A4:2 | B4:1 D5:1 F5:1 D5:1 B4:2 -:2 | G5:1 -:1 E5:1 G5:1 -:1 C#5:1 E5:2 | D5:1 E5:1 F5:2 G#5:1 F5:1 D5:2 | -:1 E5:1 G5:1 E5:1 D5:1 B4:1 G4:2 | C5:2 -:6',
      bass: 'R:1 -:3 5:1 -:3 | R:1 -:3 5:1 -:2 <:1', comp: '-:2 x:1 -:3 x:1 -:1', drums: '..b...b. | ..b..tb.',
    },
    a: {
      bars: 8, chords: 'C | C#dim7 | Dm7 | D#dim7 | C/E | A7 | D7 G7 | C6',
      lead: 'E5:1 -:1 G4:1 E5:1 -:1 C5:1 G4:2 | E5:1 -:1 C#5:1 E5:1 Bb4:2 -:2 | F5:1 -:1 A4:1 F5:1 -:1 D5:1 A4:2 | F#5:1 -:1 C5:1 F#5:1 A5:2 -:2 | G5:1 -:1 E5:1 G5:1 C6:2 -:2 | A5:1 G5:1 E5:1 C#5:1 -:4 | D5:1 F#5:1 A5:1 F#5:1 F5:1 D5:1 B4:2 | C5:1 -:1 G4:1 -:1 C5:1 -:3',
      counter: '-:8 | -:6 G4:1 Bb4:1 | -:8 | -:6 A4:1 C5:1 | -:6 E5:1 G5:1 | -:4 E5:1 C#5:1 A4:2 | -:8 | -:5 E5:1 G5:1 C6:1',
      bass: 'R:1 -:3 5:1 -:3 | R:1 -:3 5:1 -:1 5:1 <:1', comp: '-:2 x:1 -:3 x:1 -:1 | -:2 x:1 -:1 -:1 x:1 -:2', drums: 'k.b...b. | ..b.w.b.',
    },
    // a breather between the tunes: only steps on tiptoe
    V: { bars: 4, chords: 'C6 | A7 | Dm7 | G7', lead: '-:8 | -:4 E5:1 -:1 C#5:1 -:1 | -:8 | -:4 D5:1 B4:1 G4:1 -:1', bass: 'R:1 -:3 5:1 -:2 <:1', comp: '-:2 x:1 -:5 | -:2 x:1 -:2 x:1 -:2', arp: '-:1 0:1 -:1 2:1 -:4 | -:8', drums: '..b...bw' },
    B: {
      bars: 8, chords: 'Am | Am/G | F#m7b5 | Fmaj7 | E7 | E7 | Am D7 | G7',
      lead: 'A4:1 B4:1 C5:1 -:1 E5:2 -:2 | -:8 | A4:1 B4:1 C5:1 -:1 F#5:2 -:2 | -:8 | E5:1 F5:1 E5:1 D5:1 B4:2 -:2 | G#4:1 B4:1 D5:1 F5:1 E5:3 -:1 | C5:1 E5:1 A5:2 F#5:1 D5:1 C5:2 | B4:1 D5:1 G5:1 -:1 F5:1 D5:1 B4:1 -:1',
      counter: '-:8 | C5:1 E5:1 A5:1 -:1 E5:1 -:3 | -:8 | C5:1 E5:1 A5:1 -:1 F5:1 -:3 | -:6 G#4:1 B4:1 | -:8 | -:8 | -:8',
      bass: 'R:1 -:1 R:1 -:5 | R:1 -:3 5:1 -:2 <:1', comp: '-:4 x:1 -:3 | -:6 x:1 -:1', drums: 'w.....b. | ..b.....',
    },
    C: {
      bars: 8, chords: 'F | F#dim7 | C/G | A7 | Dm7 | E7 | Am7 D7 | G7sus4 G7',
      lead: 'A4:3 C5:1 F5:4 | Eb5:3 C5:1 A4:3 -:1 | G4:3 C5:1 E5:4 | C#5:3 E5:1 G5:3 -:1 | F5:3 E5:1 D5:2 A4:2 | G#4:3 B4:1 E5:3 -:1 | C5:2 E5:2 F#5:2 A5:2 | G5:3 F5:1 D5:2 -:2',
      bass: 'R:2 -:2 5:2 -:2 | R:2 -:2 5:2 -:1 <:1', comp: '-:2 x:1 -:3 x:1 -:1', arp: '-:1 0:1 -:1 1:1 -:1 2:1 -:1 1:1', drums: 'b.b.b.b. | b.b.b.bt',
    },
  },
  casts: [
    { lead: 'reed', counter: 'marimba', comp: 'pizz', bass: 'bass', drums: true },
    { lead: 'reed', counter: 'marimba', comp: 'pizz', arp: 'marimba', bass: 'bass', drums: true },
    { lead: 'marimba', counter: 'reed', comp: 'pizz', bass: 'bass', drums: true },
    { lead: 'reed', counter: 'pizz', arp: 'marimba', bass: 'bass', pad: 'pad' },
    { lead: 'pizz', double: 'marimba', counter: 'reed', bass: 'bass', pad: 'pad', drums: true },
    { lead: 'flute', counter: 'marimba', comp: 'pizz', bass: 'bass', drums: true },
  ],
  thin: { bass: 'bass', pad: 'pad', arp: 'pizz' },
};

const PARK: Piece = {
  bpm: 126, bar: 6, strong: [0], swing: 0.5, grace: 0.07, form: 'AaBaCABa',
  sections: {
    A: {
      bars: 16, chords: 'C | Em7 | F | C | Dm7 | D#dim7 | C/E | A7 | Dm7 | Fm6 | C/G | A7 | D7 | G7 | C | G7',
      lead: 'E5:3 F5:1 E5:1 D5:1 | G5:4 -:2 | A5:3 G5:1 F5:1 A5:1 | G5:4 -:2 | F5:2 E5:2 D5:2 | F#5:2 A5:2 C6:2 | G5:4 E5:2 | C#5:4 -:2 | D5:3 E5:1 F5:1 A5:1 | G#5:4 F5:2 | E5:3 F5:1 G5:1 C6:1 | C#6:2 A5:2 G5:2 | F#5:2 A5:2 F#5:2 | F5:2 D5:2 B4:2 | C5:4 -:2 | -:6',
      counter: '-:6 | -:3 B5:1 G5:2 | -:6 | -:3 E5:1 C5:2 | -:6 | -:6 | -:6 | -:2 E5:2 G5:2 | -:6 | -:6 | -:6 | -:6 | -:6 | -:6 | -:6 | D6:2 B5:2 G5:2',
      bass: 'R:2 -:4 | 5:2 -:4', comp: '-:2 x:1 -:1 x:1 -:1', drums: 'k.b.b.',
    },
    a: {
      bars: 16, chords: 'C | Em7 | F | C | Dm7 | D#dim7 | C/E | E7 | Am | Am/G | F#m7b5 | Fm6 | C/G | G7 | C6 | C6',
      lead: 'E5:1 G5:1 E5:1 F5:1 E5:1 D5:1 | G5:3 B5:1 G5:2 | A5:1 C6:1 A5:1 G5:1 F5:1 A5:1 | G5:4 -:2 | F5:2 E5:2 D5:2 | F#5:2 A5:2 C6:2 | G5:2 C6:4 | B5:2 G#5:4 | A5:3 B5:1 C6:1 A5:1 | E5:4 -:2 | F#5:3 A5:1 C6:1 A5:1 | G#5:4 F5:2 | G5:3 E5:1 C5:1 E5:1 | D5:2 F5:2 B4:2 | C5:5 -:1 | -:6',
      counter: 'G4:6 | G4:6 | A4:6 | G4:6 | A4:6 | A4:6 | G4:6 | G#4:6 | A4:6 | G4:6 | F#4:6 | F4:6 | E4:6 | F4:6 | E4:6 | G4:4 -:2',
      bass: 'R:2 -:4 | R:2 -:2 5:2', comp: '-:2 x:1 -:1 x:1 -:1', drums: 'k.b.b. | k.b.bt',
    },
    B: {
      bars: 16, chords: 'F | F | C/E | C/E | G7/D | G7 | C | C7 | F | F#dim7 | C/G | A7 | D7 | D7 | G7sus4 | G7',
      lead: 'C5:1 -:1 F5:1 -:1 A5:1 -:1 | C6:3 A5:1 F5:2 | G5:1 -:1 E5:1 -:1 C5:1 -:1 | E5:5 -:1 | D5:1 -:1 G5:1 -:1 B5:1 -:1 | D6:3 B5:1 G5:2 | C6:1 -:1 G5:1 -:1 E5:1 -:1 | Bb5:4 -:2 | A5:3 F5:1 C5:1 F5:1 | A5:3 F#5:1 C5:1 Eb5:1 | G5:3 E5:1 C5:1 E5:1 | A5:3 E5:1 C#5:1 E5:1 | D5:2 F#5:2 A5:2 | C6:4 A5:2 | G5:2 C6:2 G5:2 | F5:2 D5:2 B4:2',
      bass: 'R:2 -:4 | 5:2 -:4', comp: '-:2 x:1 -:1 x:1 -:1', drums: 'k.b.b. | k.bwb.',
    },
    C: {
      bars: 16, chords: 'Am | Am | Dm | Dm | G7 | G7 | C | E7 | Am | Am/G | F | Dm7 | B7 | E7 | D7 | G7',
      lead: 'A4:2 C5:2 E5:2 | A5:4 E5:2 | F5:3 E5:1 F5:2 | D5:4 -:2 | G4:2 B4:2 D5:2 | G5:4 D5:2 | E5:3 D5:1 E5:2 | B4:4 -:2 | C5:2 E5:2 A5:2 | C6:4 A5:2 | A5:3 G5:1 F5:2 | D5:4 F5:2 | F#5:2 D#5:2 B4:2 | E5:2 G#5:2 B5:2 | A5:4 F#5:2 | G5:4 -:2',
      counter: '-:6 | -:6 | -:6 | -:2 A5:2 D6:2 | -:6 | -:6 | -:6 | -:2 G#5:2 E6:2 | -:6 | -:6 | -:6 | -:6 | -:6 | -:6 | -:6 | -:2 B5:2 D6:2',
      bass: 'R:4 -:2 | R:2 -:2 5:2', comp: '-:2 x:1 -:3 | -:2 x:1 -:1 x:1 -:1', arp: '-:2 0:1 1:1 2:1 1:1', drums: '..b.b. | ..b...',
    },
  },
  casts: [
    { lead: 'accordion', counter: 'glock', comp: 'pizz', bass: 'tuba', drums: true },
    { lead: 'calliope', counter: 'accordion', comp: 'pizz', bass: 'tuba', drums: true },
    { lead: 'calliope', double: 'glock', counter: 'accordion', comp: 'pizz', bass: 'tuba', drums: true },
    { lead: 'accordion', counter: 'glock', arp: 'marimba', bass: 'tuba', pad: 'pad' },
    { lead: 'glock', counter: 'calliope', comp: 'pizz', bass: 'tuba', pad: 'pad', drums: true },
    { lead: 'reed', counter: 'glock', comp: 'marimba', bass: 'tuba', drums: true },
  ],
  thin: { comp: 'pizz', bass: 'tuba', pad: 'pad' },
};

const EVENING: Piece = {
  bpm: 76, bar: 8, strong: [0, 4], swing: 0.5, grace: 0, form: 'AaBACaBa',
  sections: {
    A: {
      bars: 8, chords: 'Cmaj7 | Am7 | Fmaj7 | G7sus4 | Em7 | A7 | Dm7 | G7sus4 G7',
      lead: 'E5:2 G5:2 B5:3 -:1 | A5:2 G5:2 E5:4 | C5:2 E5:2 A5:3 -:1 | G5:3 F5:1 D5:4 | E5:2 D5:2 G5:3 -:1 | E5:2 C#5:2 A4:4 | D5:2 F5:2 C6:3 -:1 | C6:4 B5:3 -:1',
      bass: 'R:8 | R:5 5:3', comp: '-:8', arp: '-:1 0:1 -:1 1:1 -:1 2:1 -:1 1:1 | -:1 0:1 -:1 1:1 -:4', drums: '........',
    },
    a: {
      bars: 8, chords: 'Cmaj7 | Em7/B | Am7 | Am7/G | Fmaj7 | Fm6 | Cmaj7/G G7 | C6',
      lead: 'E5:2 G5:2 B5:3 -:1 | D6:2 B5:2 G5:4 | E5:2 A5:2 C6:3 -:1 | G5:3 E5:1 C5:4 | A4:2 C5:2 E5:4 | D5:2 F5:2 G#5:3 -:1 | G5:3 E5:1 D5:4 | C5:6 -:2',
      counter: 'G4:8 | G4:8 | A4:8 | G4:8 | A4:8 | G#4:8 | G4:4 F4:4 | E4:7 -:1',
      bass: 'R:7 -:1', comp: '-:8', arp: '-:3 0:1 -:1 1:1 -:1 2:1 | -:3 2:1 -:1 1:1 -:2', drums: '....t...',
    },
    B: {
      bars: 8, chords: 'Fmaj7 | Em7 | Dm7 | Cmaj7 | Bbmaj7 | Am7 | D7 | G7sus4 G7',
      lead: 'C6:3 A5:1 E5:3 -:1 | B5:3 G5:1 D5:3 -:1 | A5:3 F5:1 C5:3 -:1 | G5:3 E5:1 B4:3 -:1 | D5:2 F5:2 A5:4 | G5:2 E5:2 C5:3 -:1 | F#5:2 A5:2 D6:3 -:1 | C6:4 B5:2 -:2',
      counter: '-:4 A4:4 | -:4 G4:4 | -:4 F4:4 | -:4 E4:4 | F4:8 | E4:8 | F#4:8 | G4:4 F4:4',
      bass: 'R:4 5:4', comp: '-:8', arp: '-:5 0:1 1:1 2:1', drums: '........',
    },
    C: {
      bars: 8, chords: 'Am7 | E7/G# | C/G | F#m7b5 | Fmaj7 | C/E | Dm7 | G7sus4',
      lead: 'E5:6 D5:1 C5:1 | B4:6 -:2 | E5:4 G5:4 | A5:4 E5:3 -:1 | C5:2 A4:2 E5:4 | G5:4 E5:3 -:1 | F5:3 E5:1 D5:4 | G4:3 C5:1 D5:3 -:1',
      counter: '-:8 | -:5 G#5:1 B5:2 | -:8 | -:7 C6:1 | -:8 | -:7 C6:1 | -:8 | -:5 G5:1 C6:2',
      bass: 'R:7 -:1', comp: '-:8', arp: '0:2 1:2 2:2 1:2', drums: '........',
    },
  },
  casts: [
    { lead: 'box', counter: 'flute', bass: 'bass', pad: 'pad' },
    { lead: 'box', counter: 'flute', arp: 'marimba', bass: 'bass', pad: 'pad', drums: true },
    { lead: 'flute', counter: 'box', arp: 'marimba', bass: 'bass', pad: 'pad' },
    { lead: 'flute', double: 'box', counter: 'reed', bass: 'bass', pad: 'pad', drums: true },
    { lead: 'marimba', counter: 'flute', bass: 'bass', pad: 'pad' },
  ],
  thin: { arp: 'box', bass: 'bass', pad: 'pad' },
};

export const PIECES: Record<SongName, Piece> = { menu: MENU, hospital: HOSPITAL, park: PARK, evening: EVENING };
