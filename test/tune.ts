/**
 * node test/tune.ts hospital|park [ids]        plays the levels with the careful player (three seeds, all cores) and prints minutes and stars
 * node test/tune.ts hospital|park [ids] write  also writes the two star times into the level files: 3 stars = 1.35 x, 2 stars = 2 x the slowest win
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { playHospital, playPark, type Played } from './playlevel.ts';
import { LEVELS, levelNo } from '../src/core/levels.ts';
import { PARK_LEVELS, parkLevelNo } from '../src/park/core/levels.ts';

const FILES = { hospital: 'src/core/levels-more.ts', park: 'src/park/core/levels-more.ts' };
if (!isMainThread) {
  const { game } = workerData as { game: string };
  parentPort!.on('message', ([id, seed]: [number, number]) => parentPort!.postMessage([id, (game === 'park' ? playPark : playHospital)(id, seed, 45)]));
} else {
  const [game = 'hospital', ...rest] = process.argv.slice(2) as ['hospital' | 'park', ...string[]], write = rest.includes('write'), ids = rest.filter((v) => /^\d+$/.test(v)).map(Number);
  const all = (game === 'park' ? PARK_LEVELS : LEVELS).filter((l) => (ids.length ? ids.includes(l.id) : l.id > 20)), jobs = all.flatMap((l) => [1, 2, 3].map((seed): [number, number] => [l.id, seed])), got = new Map<number, Played[]>();
  await Promise.all(Array.from({ length: Math.min(jobs.length, Math.max(2, availableParallelism() - 4)) }, () => new Promise<void>((done) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { game } }), next = (): void => { const j = jobs.shift(); if (j) w.postMessage(j); else { void w.terminate(); done(); } };
    w.on('message', ([id, r]: [number, Played]) => { got.set(id, [...(got.get(id) ?? []), r]); next(); }); w.on('error', (e) => { console.error(e); done(); }); next();
  })));
  let text = write ? readFileSync(FILES[game], 'utf8') : '';
  for (const l of all) {
    const r = got.get(l.id) ?? [], slow = Math.max(...r.map((v) => v.won || Infinity)), stars = [Math.ceil(slow * 1.35), Math.ceil(slow * 2)];
    console.log(`${String((game === 'park' ? parkLevelNo : levelNo)(l.id)).padStart(2)} #${l.id} ${l.name.padEnd(28)} ${r.map((v) => (v.won ? v.won.toFixed(1) : v.lost ? `LOST ${v.lost.toFixed(1)}` : `at ${v.at}/${l.goal.n}`)).join('  ')}  help ${r.map((v) => v.help)}  ${rest.includes('way') ? r.slice(0, 2).map((v) => v.way.slice(0, 9).join(' ')).join(' | ') : r[0]?.note ?? ''}`);
    if (write && Number.isFinite(slow)) text = text.replace(new RegExp(`(id: ${l.id},.*stars: )\\[\\d+, \\d+\\]`), `$1[${stars}]`.replace(',', ', ').replace('$1[', '$1['));
  }
  if (write) writeFileSync(FILES[game], text);
}
