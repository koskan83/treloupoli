/** Start menu, win and lose cards, goals and the money card: words and HTML only. State and clicks live in index.ts. */
import type { SaveDesk } from '../saves';
import { ILLNESSES, ROOMS } from '../core/catalog';
import { CHAPTERS, ENDLESS, LEVELS, goalOf, levelNo, levelOf, points, progress, type Goal } from '../core/levels';
import { TICKS_PER_SECOND, type GameState, type StaffRole } from '../core/types';
import { newIn } from './facts';
import { topScores } from '../scores';
import { chapterPath, choice, endlessEnd, endlessPage, endlessRow, homePage, innerPage, paceGoal, paceLine, playedPage, playedRow, pointsLine, savesPage, topList, type Page } from './home';
import { I, LOGO, stars } from './icons';
import type { ThumbKey } from './models';
import { levelOpen, starsOf } from './progress';
import { nextLine } from './prizes-ui';
import { euro } from './texts';

export type NewGame = `level${number}` | 'free' | 'demo';
export type Card = 'start' | 'menu' | 'won' | 'lost' | 'lab' | 'book' | 'prizes' | 'album';
export interface Html {
  btn(act: string, inner: string, o?: { cls?: string; on?: boolean; off?: boolean; label?: string; x?: string }): string;
  pic(k: ThumbKey, cls?: string): string;
  /** price tag, red when the money does not reach */
  tag(price: number): string;
  /** button that hires somebody */
  hire(role: StaffRole, cls?: string): string;
}

// ---------------------------------------------------------------- big cards
/** The level the menu points at when nobody has chosen: the first one not won yet. */
export const nextLevel = (): number => (LEVELS.find((l) => !starsOf(l.id) && levelOpen(l.id)) ?? LEVELS[0]).id;
export const calmSwitch = ({ btn }: Html, on: boolean): string => btn('calm', `${I.calm}<span><b>Χωρίς άγχος</b><small>Τίποτα δεν χαλάει και κανείς δεν φεύγει θυμωμένος</small></span><i class="bt-switch"></i>`, { cls: 'bt-calm', label: 'Χωρίς άγχος. Τίποτα δεν χαλάει και κανείς δεν φεύγει θυμωμένος', x: ` role="switch" aria-checked="${on}"` });
/** what a level shows on the path when no new illness says it better */
const FACE: Record<number, ThumbKey> = { 11: 'item:reception_desk', 12: 'room:gp', 14: 'room:pharmacy', 16: 'item:bench', 15: 'item:plant_big', 1: 'look:doctor', 6: 'look:patient_cloud', 7: 'look:patient_magnet', 8: 'look:patient_ice',
  21: 'item:chair_patient', 24: 'item:screen_fold', 25: 'item:sofa', 26: 'room:training', 27: 'look:handyman', 28: 'item:cabinet', 29: 'look:patient_rainbow', 31: 'item:rug_round', 32: 'look:vip', 34: 'room:salon', 35: 'look:patient_spots', 36: 'item:bench', 37: 'look:nurse', 38: 'look:patient_spaghetti',
  40: 'room:research', 41: 'room:thaw', 43: 'item:coffee_corner', 44: 'item:exam_bed', 45: 'look:patient_nose', 46: 'look:receptionist', 47: 'item:giant_dryer', 50: 'item:idea_machine', 51: 'item:reception_desk', 52: 'item:blackboard', 53: 'look:patient_balloon', 54: 'item:coffee_corner', 55: 'look:doctor', 56: 'look:patient_flower' };
export const chapterOf = (id: number): number => Math.max(0, CHAPTERS.findIndex((c) => c.levels.some((l) => l.id === id)));
/** the level to show when a chapter is opened */
export const firstIn = (chapter: number): number => { const all = CHAPTERS[chapter]?.levels ?? CHAPTERS[0].levels; return (all.find((l) => levelOpen(l.id) && !starsOf(l.id)) ?? all[0]).id; };
/** what a game is called in the menus */
export const gameName = (s: GameState): string => { const l = levelOf(s); return l ? (l.id === ENDLESS ? `Ατελείωτο, γύρος ${s.level!.round}` : `Πίστα ${levelNo(l.id)}: ${l.name}`) : 'Ελεύθερο νοσοκομείο'; };
/** `resume` = the game waiting to be played on, null when there is none */
export function menuCard(h: Html, o: { page: Page; resume: GameState | null; pick: number; calm: boolean; desk?: SaveDesk; saving: '' | 'busy' | 'saved' | 'full' }): string {
  const { btn, pic } = h;
  if (o.page === 'saves' && o.desk) return savesPage(btn, o.desk, o.saving);
  const face = (l: (typeof LEVELS)[number]): string => pic(FACE[l.id] ?? (`look:${newIn(l).illnesses[0] ?? l.illnesses[0]}` as ThumbKey), 'bt-photo'), won = LEVELS.filter((l) => starsOf(l.id));
  if (o.page === 'played') return playedPage(btn, won.map((l) => ({ id: l.id, no: levelNo(l.id), name: l.name, pic: face(l), stars: stars(starsOf(l.id)), got: starsOf(l.id) })));
  if (o.page === 'endless') return endlessPage(btn, { act: `new:level${ENDLESS}`, how: 'Πόντους παίρνεις για όσους γίνονται καλά, για τα έκτακτα και για κάθε γύρο. Τελειώνει μόνο αν πέσει η φήμη στο μηδέν!', list: topScores('hospital'), next: nextLine() });
  if (o.page === 'home') {
    const got = LEVELS.reduce((n, v) => n + starsOf(v.id), 0);
    return homePage(btn, { logo: LOGO, title: 'Νοσοκομείο Τρελούπολης', resume: o.resume && gameName(o.resume), calm: calmSwitch(h, o.calm), rows: [
      { act: 'page:levels', art: pic('look:patient_balloon'), tint: 'a', name: 'Πίστες', about: `${got} από ${LEVELS.length * 3} αστέρια` },
      ...playedRow(won.length, I.star),
      endlessRow(pic('look:patient_rainbow'), topScores('hospital')[0]),
      { act: 'page:new', art: pic('item:reception_desk'), tint: 'b', name: 'Νέο παιχνίδι', about: 'Ελεύθερα, όπως θέλεις εσύ' },
      ...(o.desk ? [{ act: 'page:saves', art: I.save, tint: 'c' as const, name: 'Αποθηκευμένα', about: o.resume ? 'Κράτα το παιχνίδι σου ή άνοιξε άλλο' : 'Άνοιξε ένα παλιό παιχνίδι' }] : []),
    ] });
  }
  if (o.page === 'new') return innerPage(btn, 'Νέο παιχνίδι', `<div class="bt-rows">${[
    { act: `new:level${LEVELS[0].id}`, art: pic('look:patient_balloon'), tint: 'a' as const, name: 'Από την αρχή', about: `Πίστα 1: ${LEVELS[0].name}. Μαθαίνεις βήμα βήμα` },
    { act: 'new:free', art: pic('item:reception_desk'), tint: 'b' as const, name: 'Ελεύθερο παιχνίδι', about: 'Χωρίς στόχους. Χτίσε ό,τι θέλεις!' },
    { act: 'new:demo', art: pic('room:gp'), tint: 'c' as const, name: 'Έτοιμο νοσοκομείο', about: 'Χτισμένο και γεμάτο κόσμο' },
  ].map((r) => choice(btn, r)).join('')}</div>${calmSwitch(h, o.calm)}`, 'bt-home');
  const node = (l: (typeof LEVELS)[number]): string => {
    const open = levelOpen(l.id), n = starsOf(l.id);
    return `<li class="${n ? 'won' : ''}">${btn(`pick:${l.id}`, `<span class="bt-stop">${face(l)}${open ? '' : `<i>${I.lock}</i>`}<em>${levelNo(l.id)}</em></span><b>${l.name}</b>${stars(n)}`, { cls: 'bt-level', on: l.id === o.pick, off: !open, label: `Πίστα ${levelNo(l.id)}: ${l.name}. ${open ? (n ? `Έχεις ${n} αστέρια` : 'Δεν την κέρδισες ακόμα') : `Κλειστή. Κέρδισε πρώτα την πίστα ${levelNo(l.id) - 1}`}` })}</li>`;
  };
  const l = LEVELS.find((v) => v.id === o.pick) ?? LEVELS[0], fresh = newIn(l), rooms = [...fresh.rooms, ...fresh.research];
  const at = chapterOf(l.id), parts = CHAPTERS.map((c) => ({ name: c.name, about: c.about, got: c.levels.reduce((k, v) => k + starsOf(v.id), 0), all: c.levels.length * 3, open: levelOpen(c.levels[0].id) }));
  return innerPage(btn, 'Πίστες', `${chapterPath(btn, parts, at, CHAPTERS[at].levels.map(node))}
    <div class="bt-pick"><div class="bt-pickpics">${rooms.slice(0, 3).map((t) => pic(`room:${t}`, 'bt-photo')).join('')}</div><div><h3>Πίστα ${levelNo(l.id)}: ${l.name}</h3><p>${l.intro}</p><p class="bt-aim">${I.flag}<span>${aim(l.goal)}</span>${paceGoal(l)}</p>${!l.lesson && rooms.length ? `<small>Καινούρια: ${rooms.map((t) => ROOMS[t].name).join(', ')}</small>` : ''}</div>${!levelOpen(l.id) ? `<p class="bt-shut">${I.lock}<span>Κέρδισε πρώτα την πίστα ${levelNo(l.id) - 1}</span></p>` : btn(`new:level${l.id}`, `${I.s1}<span>Παίξε</span>`, { cls: 'bt-wide bt-play bt-go', label: `Παίξε την πίστα ${levelNo(l.id)}` })}</div>`);
}

/** Paper bits for the win card. Made once per win, so that redrawing does not restart them. */
export const confetti = (n = 56): string => {
  const c = ['#FF7F6B', '#FFD25E', '#7CC96B', '#5AA9E6', '#C9B6F2', '#FFB3C1'], r = Math.random;
  return `<div class="bt-paper" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i style="left:${(r() * 100).toFixed(1)}%;background:${c[i % 6]};animation-delay:${(r() * 1.6).toFixed(2)}s;animation-duration:${(2.6 + r() * 2).toFixed(2)}s;--turn:${Math.round(r() * 900 - 450)}deg;--drift:${Math.round(r() * 120 - 60)}px"></i>`).join('')}</div>`;
};
const time = (ticks: number): [string, string] => { const s = Math.floor(ticks / TICKS_PER_SECOND), m = Math.floor(s / 60); return [`${m}:${String(s % 60).padStart(2, '0')}`, `${m} λεπτά και ${s % 60} δευτερόλεπτα`]; };
const summary = (s: GameState): string => {
  const [t, spoken] = time(s.tick - (s.level?.since ?? 0));
  const box = (icon: string, v: string, name: string, say = v): string => `<div role="img" aria-label="${name}: ${say}">${icon}<b>${v}</b><small>${name}</small></div>`;
  return `<div class="bt-sum">${box(I.heart, String(s.stats.cured), 'Έγιναν καλά')}${box(I.clock, t, 'Χρόνος', spoken)}${s.money === null ? '' : box(I.coin, euro(s.money), 'Χρήματα')}</div>`;
};
export function wonCard({ btn }: Html, s: GameState, paper: string): string {
  const l = levelOf(s), n = Math.max(1, s.level?.stars ?? 1), next = l && LEVELS[levelNo(l.id)];
  const why = l ? `<ul class="bt-why">${([[1, 'Πέτυχες τον στόχο'], [2, `Σε ${l.stars[1]} λεπτά ή πιο γρήγορα`], [3, `Σε ${l.stars[0]} λεπτά ή πιο γρήγορα`]] as const).map(([k, t]) => `<li class="${n >= k ? 'ok' : ''}"><span aria-hidden="true">${(n >= k ? I.star : I.noStar).repeat(k)}</span>${t}${n >= k ? `<i class="bt-tick" role="img" aria-label="έγινε">${I.ok}</i>` : ''}</li>`).join('')}</ul>` : '';
  return `${paper}<div class="bt-panel bt-end" role="dialog" aria-modal="true" aria-label="Τα κατάφερες!">${stars(n, 'big')}<h2>Τα κατάφερες!</h2>
  <p>Όλοι μιλάνε για το νοσοκομείο σου.</p>${summary(s)}${why}
  <div class="bt-row">${next ? btn(`next:level${next.id}`, `<span>Επόμενη πίστα</span>${I.next}`, { cls: 'bt-wide bt-go', label: `Επόμενη πίστα: ${next.name}` }) : ''}${btn('resume', `${I.s1}<span>Μείνε εδώ</span>`, { cls: `bt-wide${next ? '' : ' bt-go'}`, label: 'Συνέχισε να παίζεις εδώ' })}${btn('again', `${I.rotate}<span>Παίξε ξανά</span>`, { cls: 'bt-wide' })}${btn('levels', `${I.flag}<span>Πίστες</span>`, { cls: 'bt-wide' })}</div></div>`;
}
export const lostCard = ({ btn }: Html, s: GameState): string => `<div class="bt-panel bt-end" role="dialog" aria-modal="true" aria-label="Δεν πειράζει, πάμε πάλι!"><div class="bt-badge soft">${I.neutral}</div><h2>Δεν πειράζει, πάμε πάλι!</h2>
  <p>${s.stats.cured > 1 ? `Έκανες καλά ${s.stats.cured} ασθενείς, μπράβο! ` : ''}Κάποιοι περίμεναν πολύ και έφυγαν στενοχωρημένοι.</p>${s.level?.round ? endlessEnd(s.level.round, points(s), nextLine()) : ''}
  <p class="bt-tipline">Μια ιδέα: βάλε κάποιον να δουλεύει σε κάθε δωμάτιο και πάγκους για όσους περιμένουν.</p>
  <div class="bt-row">${btn('retry', `${I.rotate}<span>Δοκίμασε ξανά</span>`, { cls: 'bt-wide bt-go' })}${btn('menu', `${I.home}<span>Μενού</span>`, { cls: 'bt-wide' })}</div>${s.level?.round ? topList(topScores('hospital')) : ''}</div>`;

// ---------------------------------------------------------------- goals
const GOAL: Record<Exclude<Goal['kind'], 'build' | 'look'>, { icon: string; text(n: number): string }> = {
  cured: { icon: I.heart, text: (n) => `Κάνε καλά ${n} ασθενείς` },
  money: { icon: I.coin, text: (n) => `Μάζεψε ${euro(n)}` },
  reputation: { icon: I.star, text: (n) => `Φτάσε τη φήμη στο ${n}` },
  handled: { icon: I.siren, text: (n) => `Πέτυχε σε ${n} έκτακτα` },
  trained: { icon: I.school, text: (n) => `Έχε ${n} άτομα με 3 αστέρια` },
  research: { icon: I.idea, text: (n) => (n === 1 ? 'Βρες και χτίσε το Συνεργείο Ρομπότ' : `Βρες και χτίσε ${n} καινούρια δωμάτια`) },
};
/** the goal in words */
const aim = (g: Goal): string => (g.kind === 'build' ? g.say : g.kind === 'look' ? `Κάνε καλά ${g.n} με ${ILLNESSES[g.look].name}` : GOAL[g.kind].text(g.n));
export function goalsPanel({ btn }: Html, s: GameState, folded: boolean): string {
  const l = levelOf(s); if (!l) return '';
  if (s.level!.result === 'won') return `<div class="bt-panel bt-goals"><p class="bt-won">${stars(Math.max(1, s.level!.stars ?? 1))}<span><b>${l.name}</b>Τα κατάφερες!</span></p></div>`;
  const rows = [goalOf(s, l)].map((g) => { const now = progress(s, g); return { g, now, ok: now >= g.n }; }), done = rows.filter((r) => r.ok).length;
  return `<div class="bt-panel bt-goals">${btn('goals', `${I.flag}<b>${l.name}</b><i class="bt-fold">${I.next}</i>`, { cls: 'bt-foldhead', x: ` aria-expanded="${!folded}"`, label: `Ο στόχος, ${l.name}${done ? ': έγινε' : ''}` })}
    ${folded ? '' : `<ul>${rows.map(({ g, now, ok }) => { const G = { icon: g.kind === 'build' ? I.rooms : g.kind === 'look' ? I.heart : GOAL[g.kind].icon, text: () => aim(g), show: (n: number) => (g.kind === 'money' ? euro(n) : `${n} από ${g.n}`) }, pc = Math.round(Math.min(Math.max(now / g.n, 0), 1) * 100);
      return `<li class="${ok ? 'ok' : ''}">${ok ? `<i class="bt-tick">${I.ok}</i>` : G.icon}<div><p><span>${G.text()}</span><small>${G.show(now)}</small></p><div class="bt-meter good" role="meter" aria-label="${G.text()}${ok ? ', έγινε' : ''}" aria-valuemin="0" aria-valuemax="${g.n}" aria-valuenow="${Math.min(now, g.n)}"><i style="width:${pc}%"></i></div></div></li>`; }).join('')}</ul>${s.level!.round ? pointsLine(l.intro, points(s), nextLine()) : paceLine(l, s.tick - s.level!.since, !!s.calm)}`}</div>`;
}

// ---------------------------------------------------------------- where the money went
type Entry = 'paid' | 'help' | 'back' | 'wages' | 'buy';
const MINUTES = 5;
export interface Ledger { event(kind: 'paid' | 'help' | 'wages', amount: number, tick: number): void; /** whatever changed without an event was bought or given back */ watch(s: GameState): void; html(h: Html, s: GameState): string }
export function buildLedger(start: number | null): Ledger {
  let known = start, list: { t: number; k: Entry; n: number }[] = [];
  const add = (k: Entry, n: number, t: number): void => { const l = list.at(-1); if (l && l.k === k && l.t === t) l.n += n; else list.push({ t, k, n }); };
  return {
    event(k, n, t) { if (known !== null) known += k === 'wages' ? -n : n; add(k, n, t); },
    watch(s) {
      if (s.money === null || known === null) { known = s.money; return; }
      const d = s.money - known; known = s.money;
      if (d) add(d < 0 ? 'buy' : 'back', Math.abs(d), s.tick);
      const old = s.tick - MINUTES * 60 * TICKS_PER_SECOND;
      if (list.length && list[0].t < old) list = list.filter((e) => e.t >= old);
    },
    html({ btn }, s) {
      const sum = (k: Entry): number => list.reduce((n, e) => n + (e.k === k ? e.n : 0), 0);
      const rows = ([['paid', 'Πλήρωσαν οι ασθενείς', 1], ['help', 'Δώρο του δημάρχου', 1], ['back', 'Πήρες πίσω', 1], ['wages', 'Μισθοί', -1], ['buy', 'Αγορές', -1]] as const).map(([k, name, sign]) => ({ k, name, sign, n: sum(k) })).filter((r) => r.n || (r.k !== 'help' && r.k !== 'back'));
      const top = Math.max(1, ...rows.map((r) => r.n)), all = rows.reduce((n, r) => n + r.n * r.sign, 0);
      const signed = (n: number): string => `${n > 0 ? '+' : n < 0 ? '−' : ''}${euro(n)}`;
      return `<div class="bt-panel bt-fin" role="region" aria-label="Τα χρήματά μας">${btn('purse', I.x, { cls: 'bt-close', label: 'Κλείσιμο' })}<h2>Τα χρήματά μας</h2><b class="bt-now">${euro(s.money ?? 0)}</b><small>Τα τελευταία ${MINUTES} λεπτά</small>
        <ul>${rows.map((r) => `<li class="${r.sign > 0 ? 'in' : 'out'}"><span>${r.name}</span><b>${signed(r.n * r.sign)}</b><div aria-hidden="true"><i style="width:${r.n ? Math.max(4, Math.round((r.n / top) * 100)) : 0}%"></i></div></li>`).join('')}</ul>
        <p class="bt-total"><span>Όλα μαζί</span><b class="${all < 0 ? 'out' : 'in'}">${signed(all)}</b></p></div>`;
    },
  };
}
