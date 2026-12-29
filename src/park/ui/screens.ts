/** Start menu, win and lose cards, goals, first steps, the mark of the park: words and HTML only. State and clicks live in index.ts. */
import { SCENERY, isRide } from '../core/catalog';
import { PARK_CHAPTERS, PARK_ENDLESS, PARK_LEVELS, parkPoints, ridesHere, parkLevelNo, parkLevelOf, parkProgress, type ParkGoal } from '../core/levels';
import { TICKS_PER_SECOND, type ParkApi, type ParkState } from '../core/types';
import { I as ALL, stars } from '../../build/icons';
import { topScores } from '../../scores';
import { chapterPath, choice, endlessEnd, endlessPage, endlessRow, homePage, innerPage, paceGoal, paceLine, playedPage, playedRow, pointsLine, savesPage, topList, type Page } from '../../build/home';
import type { SaveDesk } from '../../saves';
import { meter, pct } from './dom';
import type { First, Hint } from './hints';
import { visitors } from './hints';
import type { Html } from './html';
import { I, LOGO } from './icons';
import { nextLine } from '../../build/prizes-ui';
import { levelOpen, starsOf } from './progress';
import { euro } from './texts';

const LOCK = ALL.lock, FLAG = ALL.flag;

export type NewPark = `level${number}` | 'free' | 'demo';
export type Card = 'start' | 'menu' | 'won' | 'lost' | 'prizes' | 'album';

/** The level the menu points at when nobody has chosen: the first one not won yet. */
export const nextLevel = (): number => (PARK_LEVELS.find((l) => !starsOf(l.id) && levelOpen(l.id)) ?? PARK_LEVELS[0]).id;
const FACE: Record<number, string> = { 11: 'carousel', 12: 'popcorn', 13: 'toilets', 14: 'teacups', 15: 'fountain', 1: 'ferris_wheel', 2: 'pirate_ship', 3: 'carousel', 4: 'balloons', 5: 'bumper_cars', 16: 'coaster',
  21: 'carousel', 22: 'lemonade', 23: 'topiary', 24: 'park_bin', 25: 'ferris_wheel', 26: 'coaster', 27: 'park_lamp', 28: 'park_tree', 29: 'ice_cream', 30: 'popcorn', 31: 'pirate_ship', 32: 'park_bench', 33: 'flag_pole', 34: 'park_bin', 35: 'pirate_ship', 36: 'balloons',
  37: 'coaster', 38: 'coaster', 39: 'ferris_wheel', 40: 'teacups', 41: 'park_lamp', 42: 'bumper_cars', 43: 'pirate_ship', 44: 'coaster', 45: 'park_lamp', 46: 'balloons', 47: 'bumper_cars', 48: 'park_bench', 49: 'carousel', 50: 'popcorn', 51: 'ferris_wheel', 52: 'fountain',
  53: 'balloons', 54: 'ice_cream', 55: 'carousel', 56: 'teacups', 57: 'flower_bed', 58: 'ferris_wheel', 59: 'fountain', 60: 'carousel', 61: 'flume', 62: 'haunted', 63: 'park_train', 64: 'drop_tower' };
export const chapterOf = (id: number): number => Math.max(0, PARK_CHAPTERS.findIndex((c) => c.levels.some((l) => l.id === id)));
/** the level to show when a chapter is opened */
export const firstIn = (chapter: number): number => { const all = PARK_CHAPTERS[chapter]?.levels ?? PARK_CHAPTERS[0].levels; return (all.find((l) => levelOpen(l.id) && !starsOf(l.id)) ?? all[0]).id; };
/** what a park is called in the menus */
export const gameName = (s: ParkState): string => { const l = parkLevelOf(s); return l ? (l.id === PARK_ENDLESS ? `Ατελείωτο, γύρος ${s.level!.round}` : `Πίστα ${parkLevelNo(l.id)}: ${l.name}`) : 'Ελεύθερο πάρκο'; };
export function menuCard({ btn, pic }: Html, o: { page: Page; resume: ParkState | null; pick: number; calm: boolean; desk: SaveDesk; saving: '' | 'busy' | 'saved' | 'full' }): string {
  const l = PARK_LEVELS.find((v) => v.id === o.pick) ?? PARK_LEVELS[0], calmSay = 'Τίποτα δεν χαλάει και κανείς δεν φεύγει στενοχωρημένος';
  const calm = btn('calm', `${I.calm}<span><b>Χωρίς άγχος</b><small>${calmSay}</small></span><i class="bt-switch"></i>`, { cls: 'bt-calm', label: `Χωρίς άγχος. ${calmSay}`, x: ` role="switch" aria-checked="${o.calm}"` });
  if (o.page === 'saves') return savesPage(btn, o.desk, o.saving);
  const face = (v: (typeof PARK_LEVELS)[number]): string => pic(`item:${FACE[v.id]}` as Parameters<typeof pic>[0], 'bt-photo'), won = PARK_LEVELS.filter((v) => starsOf(v.id));
  if (o.page === 'played') return playedPage(btn, won.map((v) => ({ id: v.id, no: parkLevelNo(v.id), name: v.name, pic: face(v), stars: stars(starsOf(v.id)), got: starsOf(v.id) })));
  if (o.page === 'endless') return endlessPage(btn, { act: `new:level${PARK_ENDLESS}`, how: 'Πόντους παίρνεις για όσους φεύγουν χαρούμενοι, για τις βόλτες και για κάθε γύρο. Τελειώνει μόνο αν πέσει πολύ ο βαθμός του πάρκου!', list: topScores('park'), next: nextLine() });
  if (o.page === 'home') return homePage(btn, { logo: LOGO, title: 'Λούνα Παρκ Τρελούπολης', resume: o.resume && gameName(o.resume), calm, rows: [
    { act: 'page:levels', art: pic('item:carousel'), tint: 'a', name: 'Πίστες', about: `${PARK_LEVELS.reduce((k, v) => k + starsOf(v.id), 0)} από ${PARK_LEVELS.length * 3} αστέρια` },
    ...playedRow(won.length, I.star),
    endlessRow(pic('item:balloons'), topScores('park')[0]),
    { act: 'page:new', art: pic('item:ferris_wheel'), tint: 'b', name: 'Νέο παιχνίδι', about: 'Ελεύθερα, όπως θέλεις εσύ' },
    { act: 'page:saves', art: ALL.save, tint: 'c', name: 'Αποθηκευμένα', about: o.resume ? 'Κράτα το πάρκο σου ή άνοιξε άλλο' : 'Άνοιξε ένα παλιό πάρκο' },
  ] });
  if (o.page === 'new') return innerPage(btn, 'Νέο παιχνίδι', `<div class="bt-rows">${[
    { act: `new:level${PARK_LEVELS[0].id}`, art: pic('item:carousel'), tint: 'a' as const, name: 'Από την αρχή', about: `Πίστα 1: ${PARK_LEVELS[0].name}. Μαθαίνεις βήμα βήμα` },
    { act: 'new:free', art: pic('item:fountain'), tint: 'b' as const, name: 'Ελεύθερο πάρκο', about: 'Χωρίς στόχους. Χτίσε ό,τι θέλεις!' },
    { act: 'new:demo', art: pic('item:teacups'), tint: 'c' as const, name: 'Έτοιμο πάρκο', about: 'Χτισμένο και γεμάτο κόσμο' },
  ].map((r) => choice(btn, r)).join('')}</div>${calm}`, 'bt-home');
  const node = (v: (typeof PARK_LEVELS)[number]): string => {
    const open = levelOpen(v.id), n = starsOf(v.id), no = parkLevelNo(v.id);
    return `<li class="${n ? 'won' : ''}">${btn(`pick:${v.id}`, `<span class="bt-stop">${face(v)}${open ? '' : `<i>${LOCK}</i>`}<em>${no}</em></span><b>${v.name}</b>${stars(n)}`, { cls: 'bt-level', on: v.id === o.pick, off: !open, label: `Πίστα ${no}: ${v.name}. ${open ? (n ? `Έχεις ${n} αστέρια` : 'Δεν την κέρδισες ακόμα') : `Κλειστή. Κέρδισε πρώτα την πίστα ${no - 1}`}` })}</li>`;
  };
  const at = chapterOf(l.id), parts = PARK_CHAPTERS.map((c) => ({ name: c.name, about: c.about, got: c.levels.reduce((k, v) => k + starsOf(v.id), 0), all: c.levels.length * 3, open: levelOpen(c.levels[0].id) }));
  return innerPage(btn, 'Πίστες', `${chapterPath(btn, parts, at, PARK_CHAPTERS[at].levels.map(node))}
    <div class="bt-pick"><div><h3>Πίστα ${parkLevelNo(l.id)}: ${l.name}</h3><p>${l.intro}</p><p class="bt-aim">${FLAG}<span>${GOAL[l.goal.kind].text(l.goal.n)}</span>${paceGoal(l)}</p></div>${!levelOpen(l.id) ? `<p class="bt-shut">${LOCK}<span>Κέρδισε πρώτα την πίστα ${parkLevelNo(l.id) - 1}</span></p>` : btn(`new:level${l.id}`, `${I.s1}<span>Παίξε</span>`, { cls: 'bt-wide bt-play bt-go', label: `Παίξε την πίστα ${parkLevelNo(l.id)}` })}</div>`);
}

const time = (ticks: number): [string, string] => { const s = Math.floor(ticks / TICKS_PER_SECOND), m = Math.floor(s / 60); return [`${m}:${String(s % 60).padStart(2, '0')}`, `${m} λεπτά και ${s % 60} δευτερόλεπτα`]; };
function summary(s: ParkState): string {
  const [t, spoken] = time(s.tick - (s.level?.since ?? 0)), box = (icon: string, v: string, name: string, say = v): string => `<div role="img" aria-label="${name}: ${say}">${icon}<b>${v}</b><small>${name}</small></div>`;
  return `<div class="bt-sum">${box(I.happy, String(s.stats.happyLeft), 'Χαρούμενοι')}${box(I.rides, String(s.stats.rides), 'Βόλτες')}${box(I.clock, t, 'Χρόνος', spoken)}</div>`;
}
export function wonCard({ btn }: Html, s: ParkState, paper: string): string {
  const l = parkLevelOf(s), n = Math.max(1, s.level?.stars ?? 1), next = l && PARK_LEVELS[parkLevelNo(l.id)];
  const why = l ? `<ul class="bt-why">${([[1, 'Πέτυχες τον στόχο'], [2, `Σε ${l.stars[1]} λεπτά ή πιο γρήγορα`], [3, `Σε ${l.stars[0]} λεπτά ή πιο γρήγορα`]] as const).map(([k, t]) => `<li class="${n >= k ? 'ok' : ''}"><span aria-hidden="true">${(n >= k ? I.star : I.noStar).repeat(k)}</span>${t}${n >= k ? `<i class="bt-tick" role="img" aria-label="έγινε">${I.ok}</i>` : ''}</li>`).join('')}</ul>` : '';
  return `${paper}<div class="bt-panel bt-end" role="dialog" aria-modal="true" aria-label="Τι υπέροχο πάρκο!">${stars(n, 'big')}<h2>Τι υπέροχο πάρκο!</h2><p>Όλοι θέλουν να ξανάρθουν.</p>${summary(s)}${why}
    <div class="bt-row">${next ? btn(`next:level${next.id}`, `<span>Επόμενη πίστα</span>${I.next}`, { cls: 'bt-wide bt-go', label: `Επόμενη πίστα: ${next.name}` }) : ''}${btn('resume', `${I.s1}<span>Μείνε εδώ</span>`, { cls: `bt-wide${next ? '' : ' bt-go'}`, label: 'Συνέχισε να παίζεις εδώ' })}${btn('again', `${I.rotate}<span>Παίξε ξανά</span>`, { cls: 'bt-wide' })}${btn('levels', `${FLAG}<span>Πίστες</span>`, { cls: 'bt-wide' })}</div></div>`;
}
export const lostCard = ({ btn }: Html, s: ParkState): string => `<div class="bt-panel bt-end" role="dialog" aria-modal="true" aria-label="Δεν πειράζει, πάμε πάλι!"><div class="bt-badge soft">${I.neutral}</div><h2>Δεν πειράζει, πάμε πάλι!</h2>
  <p>${s.stats.happyLeft > 1 ? `${s.stats.happyLeft} επισκέπτες έφυγαν χαρούμενοι, μπράβο! ` : ''}Κάποιοι όμως βαρέθηκαν ή κουράστηκαν.</p>${s.level?.round ? endlessEnd(s.level.round, parkPoints(s), nextLine()) : ''}
  <p class="bt-tipline">Μια ιδέα: βάλε ποπ κορν, λεμονάδες και τουαλέτες κοντά στα παιχνίδια, και έναν καθαριστή.</p>
  <div class="bt-row">${btn('retry', `${I.rotate}<span>Δοκίμασε ξανά</span>`, { cls: 'bt-wide bt-go' })}${btn('menu', `${I.home}<span>Μενού</span>`, { cls: 'bt-wide' })}</div>${s.level?.round ? topList(topScores('park')) : ''}</div>`;

const GOAL: Record<ParkGoal['kind'], { icon: string; text(n: number): string; show(n: number): string }> = {
  happy: { icon: I.happy, text: (n) => `Κάνε ${n} επισκέπτες χαρούμενους`, show: String },
  money: { icon: I.coin, text: (n) => `Μάζεψε ${euro(n)}`, show: euro },
  rating: { icon: I.star, text: (n) => `Φτάσε τον βαθμό στο ${n}`, show: String },
  rides: { icon: I.rides, text: (n) => `Άνοιξε ${n} διαφορετικά παιχνίδια`, show: String },
  turns: { icon: I.rides, text: (n) => (n < 20 ? `Κάνε ${n} βόλτες στο καρουζέλ` : `Κάνε ${n} βόλτες`), show: String },
  earned: { icon: I.coin, text: (n) => `Βγάλε ${euro(n)} από βόλτες και μαγαζιά`, show: euro },
  pretty: { icon: I.scenery, text: (n) => `Βάλε ${n} διαφορετικά στολίδια`, show: String },
  decor: { icon: I.scenery, text: (n) => `Βάλε ${n} λουλούδια, δέντρα και στολίδια`, show: String },
  sold: { icon: I.shops, text: (n) => `Πούλα ${n} πράγματα στα μαγαζιά`, show: String },
  coaster: { icon: I.train, text: (n) => `Ανέβασε ${n} επισκέπτες στο τρενάκι`, show: String },
  crowd: { icon: ALL.people, text: (n) => `Μάζεψε ${n} επισκέπτες την ίδια ώρα`, show: String },
  shops: { icon: I.hungry, text: (n) => `Εξυπηρέτησε κόσμο σε ${n} μαγαζιά`, show: String },
};
export function goalsPanel({ btn }: Html, s: ParkState, folded: boolean): string {
  const l = parkLevelOf(s); if (!l) return '';
  if (s.level!.result === 'won') return `<div class="bt-panel bt-goals"><p class="bt-won">${stars(Math.max(1, s.level!.stars))}<span><b>${l.name}</b>Τα κατάφερες!</span></p></div>`;
  const rows = [l.goal].map((g) => { const now = parkProgress(s, g); return { g, now, ok: now >= g.n }; }), done = rows.filter((r) => r.ok).length;
  return `<div class="bt-panel bt-goals">${btn('goals', `${I.flag}<b>${l.name}</b><i class="bt-fold">${I.next}</i>`, { cls: 'bt-foldhead', x: ` aria-expanded="${!folded}"`, label: `Ο στόχος, ${l.name}${done ? ': έγινε' : ''}` })}
    ${folded ? '' : `<ul>${rows.map(({ g, now, ok }) => { const G = GOAL[g.kind], v = Math.round(Math.min(Math.max(now / g.n, 0), 1) * 100);
      return `<li class="${ok ? 'ok' : ''}">${ok ? `<i class="bt-tick">${I.ok}</i>` : G.icon}<div><p><span>${G.text(g.n)}</span><small>${G.show === euro ? euro(now) : `${now} από ${g.n}`}</small></p><div class="bt-meter good" role="meter" aria-label="${G.text(g.n)}${ok ? ', έγινε' : ''}" aria-valuemin="0" aria-valuemax="${g.n}" aria-valuenow="${Math.min(now, g.n)}"><i style="width:${v}%"></i></div></div></li>`; }).join('')}</ul>${s.level!.round ? pointsLine(l.intro, parkPoints(s), nextLine()) : paceLine(l, s.tick - s.level!.since, !!s.calm)}`}</div>`;
}
export function firstPanel({ btn }: Html, list: First[], folded: boolean): string {
  const next = list.findIndex((v) => !v.ok), done = list.filter((v) => v.ok).length;
  return `<div class="bt-panel bt-first">${btn('foldfirst', `<b>Τα πρώτα βήματα</b><small>${done}/${list.length}</small><i class="bt-fold">${I.next}</i>`, { cls: 'bt-foldhead', x: ` aria-expanded="${!folded}"`, label: `Πρώτα βήματα: ${done} από ${list.length}` })}
    ${folded ? '' : `<ol>${list.map(({ text, ok }, i) => `<li>${btn(`first:${i}`, `<i>${ok ? I.ok : i + 1}</i><span>${text}</span>`, { cls: ok ? 'done' : i === next ? 'now' : '', off: ok, label: `${text}${ok ? ', έγινε' : ''}` })}</li>`).join('')}</ol>`}</div>`;
}
const hintRow = ({ btn }: Html, v: Hint): string => btn(v.act, `${v.icon}<span>${v.text}${v.save ? `<small>Μάζεψε ${euro(v.save)}</small>` : ''}</span>`, { cls: 'pk-hint' });
export const hintPanel = (h: Html, v: Hint | undefined): string => (v ? `<div class="bt-panel pk-hints"><small>Τι να κάνω τώρα</small>${hintRow(h, v)}</div>` : '');

/** The mark of the park, what it is made of, and what would help most. */
export function ratingPanel(h: Html, sim: ParkApi, list: Hint[]): string {
  const s = sim.state, all = visitors(s).filter((p) => p.activity !== 'leaving' && p.activity !== 'arriving');
  const types = [...new Set(s.attractions.filter((a) => a.open && !a.broken && sim.reachable(a.id)).map((a) => a.type))], rides = types.filter(isRide).length, shops = types.length - rides;
  const joy = all.length ? all.reduce((n, p) => n + p.visitor!.happiness, 0) / all.length : 0.5, kinds = Math.min(1, rides / Math.min(5, ridesHere(s))) * 0.7 + (shops / 5) * 0.3;
  const clean = 1 - Math.min(1, s.litter.reduce((n, l) => n + (l.kind === 'puddle' ? 2 : 1), 0) / (4 + s.paths.reduce((n, p) => n + p, 0) * 0.2)); // the same shares as in the engine
  const pretty = Math.min(1, s.scenery.reduce((n, i) => n + SCENERY[i.type].beauty, 0) / Math.max(4, s.attractions.length * 1.5));
  const row = (icon: string, name: string, v: number): string => { const p = pct(v); return `<div>${icon}<div><span>${name}</span>${meter(name, p, p > 60 ? 'good' : p > 30 ? 'mid' : 'low')}</div></div>`; };
  return `<div class="bt-panel bt-fin pk-rating" role="region" aria-label="Πόσο καλό είναι το πάρκο">${h.btn('rating', I.x, { cls: 'bt-close', label: 'Κλείσιμο' })}<h2>Βαθμός του πάρκου</h2><b class="bt-now">${Math.floor(s.rating)}<small> στα 100</small></b>
    <div class="bt-facts">${row(I.fun, 'Χαρά', joy)}${row(I.broom, 'Καθαριότητα', clean)}${row(I.rides, 'Ποικιλία', kinds)}${row(I.scenery, 'Ομορφιά', pretty)}</div>
    ${list.length ? `<h3>Τι λείπει</h3>${list.map((v) => hintRow(h, v)).join('')}` : '<p class="bt-tipline">Όλα πάνε μια χαρά. Μπράβο!</p>'}</div>`;
}
