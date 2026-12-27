/**
 * The sounds of buttons and building, for both games. One action of the player makes ONE clear sound: whatever happens inside `during`
 * only leaves a note, and at the end the most telling note is played. What opened, closed or was taken in the hand is seen by comparing.
 */
import { audio } from '../audio/engine';
import { readWanted, type Wanted } from '../audio/settings';
import type { PlayOptions, SfxName } from '../audio/types';

// ---------------------------------------------------------------- everything off and on again
const BEFORE = 'themehospital.sound.before.v1';
export const allQuiet = (): boolean => { const a = audio(); return !a.sound && !a.music; };
const forget = (): void => { try { localStorage.removeItem(BEFORE); } catch { /* blocked */ } };
/** The mute button: both off, then both as they were. If they had been switched off by hand there is nothing to go back to: both on. */
export function toggleMute(): void {
  const a = audio(); let to: Wanted = { sound: false, music: false };
  if (!allQuiet()) { try { localStorage.setItem(BEFORE, JSON.stringify({ sound: a.sound, music: a.music })); } catch { /* blocked: both come back */ } }
  else {
    to = { sound: true, music: true };
    try { const d = JSON.parse(localStorage.getItem(BEFORE) ?? 'null') as Partial<Wanted> | null; if (d && (d.sound === true || d.music === true)) to = { sound: d.sound === true, music: d.music === true }; } catch { /* both on */ }
    forget();
  }
  a.setSound(to.sound); a.setMusic(to.music);
}
export function toggleOne(which: 'sound' | 'music'): void { const a = audio(); forget(); if (which === 'sound') a.setSound(!a.sound); else a.setMusic(!a.music); }
/** Back with the browser's button: the page wakes up as it was, the switches may have changed on the page in between. */
export const followSwitches = (then: () => void): void => addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  const w = readWanted(), a = audio(); if (w.sound !== a.sound) a.setSound(w.sound); if (w.music !== a.music) a.setMusic(w.music);
  then();
});

// ---------------------------------------------------------------- one action, one sound
/** what each command of the two engines sounds like; the others are ordinary buttons */
const DONE: Record<string, SfxName> = {
  buildRoom: 'place', resizeRoom: 'place', moveAttraction: 'place', moveScenery: 'place', placeItem: 'place', moveItem: 'place', dropStaff: 'place', sendStaff: 'place', expand: 'place', buildPath: 'place', buildAttraction: 'place', placeScenery: 'place', setTrack: 'place',
  removeRoom: 'remove', removeItem: 'remove', removePath: 'remove', removeAttraction: 'remove', removeScenery: 'remove', hire: 'hire', setCalm: 'switch', setOpen: 'switch',
};
/** the more telling one wins; not listed = 4 */
const WEIGHT: Partial<Record<SfxName, number>> = { tap: 0, open: 1, close: 1, pick: 2, poke: 2, switch: 3, nope: 5 };
/** what is on the screen: names of everything that is open, and the thing in the hand */
export interface Look { open: (string | false | null)[]; hand: unknown }
export interface Voice {
  /** Runs one action of the player and plays its sound. Inside of another one it only joins in. `quiet` = a key that repeats. */
  during<T>(f: () => T, quiet?: boolean): T;
  /** a note for the running action; outside of one nothing happens. null = this action stays silent, its sound comes later */
  say(name: SfxName | null, o?: PlayOptions & { weight?: number }): void;
  /** result of a command; `money` = before it */
  did<C extends { ok: boolean }>(type: string, c: C, money: number | null): C;
  /** something under the finger got longer or shorter */ tick(length: number): void;
  /** the win card: a tune, then one star after the other */ won(stars: number): void;
}
const rising = (n: number): PlayOptions => ({ pitch: 1 + Math.min(n, 40) * 0.02, volume: 0.5 });

export function buildVoice(look: () => Look, purse: () => number | null): Voice {
  let note: { name: SfxName | null; o: PlayOptions; weight: number } | null = null, deep = 0, paid = false, tickAt = 0, long = 0;
  const say: Voice['say'] = (name, o = {}) => {
    if (!deep) return;
    const weight = o.weight ?? (name === null ? 9 : WEIGHT[name] ?? 4);
    if (!note || weight > note.weight) note = { name, o, weight };
  };
  return {
    say,
    during(f, quiet = false) {
      if (deep) return f();
      const was = look(); deep++; note = null; paid = false;
      try {
        const r = f(), now = look(), opened = now.open.some((k) => k && !was.open.includes(k));
        if (now.hand && now.hand !== was.hand) say('pick');
        else if (opened) say('open');
        else if ((was.hand && !now.hand) || was.open.some((k) => k && !now.open.includes(k))) say('close');
        return r;
      } finally {
        deep--;
        const n = note as { name: SfxName | null; o: PlayOptions } | null; note = null;
        if (n?.name && !quiet) { audio().play(n.name, n.o); if (paid && n.name === 'place') audio().play('pay', { volume: 0.5, delay: 0.12 }); }
      }
    },
    did(type, c, money) {
      const left = purse();
      if (!c.ok) say('nope'); else if (DONE[type]) { say(DONE[type]); if (money !== null && left !== null && left < money) paid = true; }
      return c;
    },
    tick(n) {
      const now = performance.now(); if (n === long) return;
      long = n; if (n < 2 || now - tickAt < 75) return;
      tickAt = now; audio().play('tap', rising(n));
    },
    won(stars) { audio().play('win'); for (let i = 0; i < stars; i++) audio().play('star', { delay: 1.1 + i * 0.38, pitch: 1 + i * 0.13 }); },
  };
}
/** a piece of track more: like a tick, but the sound of a button press */
export const pieceSound = (n: number): PlayOptions => ({ ...rising(n), volume: 0.8 });
/** A lesson shows its next step: a little later than the sound of what finished the last one. Every step rings once. */
export function buildBell(): (step: string | undefined, seen: boolean) => void {
  let known: Set<string> | null = null;
  return (step, seen) => {
    if (!step) return;
    if (!known) { known = new Set([step]); return; } // what stands there at the start is not news
    if (known.has(step)) return;
    known.add(step); if (seen) audio().play('hint', { delay: 0.55 });
  };
}
