import { createSim, must } from './helpers.ts';
import { manager } from './manager.ts';
import { createPark, must as mustPark } from './parkhelp.ts';
import { parkManager } from './parkmanager.ts';
import { PARK_LEVELS, parkProgress } from '../src/park/core/levels.ts';
import { LEVELS, goalOf, progress } from '../src/core/levels.ts';

export interface Played { /** minutes, 0 = not */ won: number; lost: number; at: number; stars: number; help: number; note: string; /** progress every 4 minutes */ way: number[] }
/** Plays one level until it is over, or for so many minutes. */
export function playHospital(id: number, seed: number, minutes: number, calm = false): Played {
  const s = createSim({ seed, level: id }), l = LEVELS.find((v) => v.id === id)!; if (calm) must(s, { type: 'setCalm', on: true });
  const play = manager(s), way: number[] = []; let won = 0, lost = 0, help = 0;
  for (let t = 1; t <= minutes * 600 && !won && !lost; t++) { s.tick(); play(); if (t % 2400 === 0) way.push(progress(s.state, goalOf(s.state, l))); for (const e of s.drainEvents()) { if (e.type === 'levelWon') won = t / 600; if (e.type === 'levelLost') lost = t / 600; if (e.type === 'help') help++; } }
  const q = s.state; return { way, won, lost, help, at: progress(q, goalOf(q, l)), stars: q.level!.stars, note: `cured ${q.stats.cured} cross ${q.stats.leftAngry} rep ${q.reputation} money ${q.money} rooms ${q.rooms.length}` };
}
export function playPark(id: number, seed: number, minutes: number, calm = false): Played {
  const s = createPark({ seed, level: id }), l = PARK_LEVELS.find((v) => v.id === id)!; if (calm) mustPark(s, { type: 'setCalm', on: true });
  const play = parkManager(s), way: number[] = []; let won = 0, lost = 0, help = 0;
  for (let t = 1; t <= minutes * 600 && !won && !lost; t++) { s.tick(); play(); if (t % 2400 === 0) way.push(Math.round(parkProgress(s.state, l.goal))); for (const e of s.drainEvents()) { if (e.type === 'levelWon') won = t / 600; if (e.type === 'levelLost') lost = t / 600; if (e.type === 'help') help++; } }
  const q = s.state; return { way, won, lost, help, at: Math.round(parkProgress(q, l.goal)), stars: q.level!.stars, note: `happy ${q.stats.happyLeft} sad ${q.stats.sadLeft} rating ${q.rating.toFixed(0)} money ${q.money} rides ${q.stats.rides} peak ${q.stats.peak} built ${q.attractions.map((a) => a.type[0] + a.type[1]).join('')}` };
}
