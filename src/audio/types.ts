/**
 * The contract of the sound. Everything is made in code with Web Audio: no files, no downloads, no licences.
 * types.ts and engine.ts = the frame; sfx.ts = short sounds; loops.ts = sounds that go on; songs.ts and music.ts = the music;
 * hospital.ts and park.ts = which event of the game makes which sound.
 */
export type SfxName =
  // buttons and building, both games
  | 'tap' | 'open' | 'close' | 'switch' | 'pick' | 'place' | 'remove' | 'undo' | 'redo' | 'nope' | 'coin' | 'pay' | 'save' | 'star'
  | 'win' | 'lose' | 'hint' | 'poke' | 'hire'
  // people and machines, both games
  | 'giggle' | 'cheer' | 'sad' | 'smoke' | 'bang' | 'fixed'
  // hospital
  | 'door' | 'chime' | 'cured' | 'boing' | 'bubbles' | 'zap' | 'whirr' | 'stamp' | 'idea' | 'party'
  // park
  | 'gate' | 'bell' | 'scream' | 'splash' | 'dizzy' | 'click' | 'horn';
export type LoopName = 'crowd' | 'birds' | 'crickets' | 'ward' | 'train' | 'chain' | 'wind' | 'organ' | 'fountain';
export type SongName = 'menu' | 'hospital' | 'park' | 'evening';

/** Where a sound is made. Works the same on a live and on an OfflineAudioContext, so every sound can be rendered and measured. */
export interface Stage {
  readonly ctx: BaseAudioContext;
  /** connect to this, never to ctx.destination */ readonly out: AudioNode;
  /** two seconds of white noise, shared; read it from different places */ readonly noise: AudioBuffer;
}
/** Schedules one sound from time `at` on and returns how long it lasts in seconds. `pitch` = 1 is normal. Peak about 0.5 at `out`. */
export type Recipe = (s: Stage, at: number, pitch: number) => number;
/** Starts a sound that goes on. It plays at full level; the engine does fades and distance outside of it. */
export type LoopRecipe = (s: Stage) => {
  /** 0..1, how fast or lively; called often, must glide */ set(rate: number): void;
  stop(): void;
};
/** Plays one song over and over, scheduled ahead of time. */
export interface Band {
  /** called about every 100 ms: schedules everything that starts before `until` */ fill(until: number): void;
  stop(at: number): void;
}
export type Song = (s: Stage, at: number) => Band;

export interface PlayOptions { /** where it happens on the floor; without it: a sound of the menus, always clear */ x?: number; z?: number; /** 1 = normal */ pitch?: number; /** 1 = normal */ volume?: number; /** seconds from now */ delay?: number }
/** what the camera looks at: the ground point in the middle, how much ground is seen across, and which way (degrees) */
export interface Ear { x: number; z: number; width: number; yaw: number }

export interface Audio {
  /** safe to call at any time and with any number of calls: too many of the same kind are left out */
  play(name: SfxName, o?: PlayOptions): void;
  /** Call as often as you like with the level wanted now (0 = fade out and stop). `key` tells two loops of one kind apart. */
  loop(name: LoopName, level: number, o?: { key?: string | number; rate?: number; x?: number; z?: number }): void;
  /** fades over to another song; null = none */
  song(name: SongName | null): void;
  /** every frame, before the loops */ listen(ear: Ear): void;
  /** the game stands still: the sounds of the place fade, the music and the buttons stay */ hush(on: boolean): void;
  /** 0..1, how much of the music is left while something else plays a tune (an organ close by) */ dim(level: number): void;
  readonly sound: boolean; readonly music: boolean;
  /** kept for both games and the main menu */ setSound(on: boolean): void; setMusic(on: boolean): void;
}
