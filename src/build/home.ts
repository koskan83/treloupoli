/** The menu pages of both games: go on, levels by chapter, saved games, new game. Words and HTML only; the clicks live in the index.ts of each game. */
import { AUTO, PLACES, whenText, type SaveDesk, type Slot } from '../saves';
import { audio } from '../audio/engine';
import { readName } from '../player';
import type { Score } from '../scores';
import { I } from './icons';
import { allQuiet } from './sounds';

export type Page = 'home' | 'new' | 'levels' | 'played' | 'saves' | 'endless' | 'prizes';
export const pageIn = (hash: string): Page | undefined => (['levels', 'played', 'saves', 'new', 'endless', 'prizes'] as const).find((p) => `#${p}` === hash);
export type Button = (act: string, inner: string, o?: { cls?: string; on?: boolean; off?: boolean; label?: string; x?: string }) => string;
export interface Row { act: string; art: string; tint: 'a' | 'b' | 'c' | 'd'; name: string; about: string }
const esc = (v: string): string => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export const choice = (btn: Button, r: Row, cls = ''): string =>
  btn(r.act, `<span class="bt-art ${r.tint}">${r.art}</span><span class="bt-words"><b>${r.name}</b><span>${r.about}</span></span>`, { cls: `bt-choice ${cls}`, label: `${r.name}. ${r.about}` });
const dialog = (cls: string, name: string, inner: string): string => `<div class="bt-panel bt-menu ${cls}" role="dialog" aria-modal="true" aria-label="${name}">${inner}</div>`;

/** Sounds and music, side by side in one row: the same two switches in both games. */
const soundRow = (btn: Button): string => `<div class="bt-sounds" role="group" aria-label="Ήχος">${([['sound', I.sound, 'Ήχοι'], ['music', I.music, 'Μουσική']] as const).map(([k, icon, name]) => btn(k, `${icon}<span><b>${name}</b></span><i class="bt-switch"></i>`, { cls: 'bt-calm', label: name, x: ` role="switch" aria-checked="${audio()[k]}"` })).join('')}</div>`;
/** the round button that turns everything off and on again; it says what a press does, like the evening button */
export const muteButton = (btn: (act: string, inner: string, o: { tip: string; key: string; cls: string }) => string): string => { const off = allQuiet(); return btn('mute', off ? I.mute : I.sound, { tip: off ? 'Άνοιξε τον ήχο' : 'Κλείσε τον ήχο', key: 'M', cls: 'bt-round' }); };

/** `resume` = what is waiting to be played on, null when there is nothing */
export const homePage = (btn: Button, o: { logo: string; title: string; resume: string | null; rows: Row[]; calm: string }): string => dialog('bt-home', 'Μενού', `
  <div class="bt-brand">${o.logo}<div><h2>${o.title}</h2><p>${o.resume === null ? 'Τι θα παίξουμε;' : 'Μικρό διάλειμμα'}</p></div></div>
  ${o.resume === null ? '' : btn('resume', `${I.s1}<span><b>Συνέχεια</b><small>${o.resume}</small></span>`, { cls: 'bt-wide bt-go bt-goon', label: `Συνέχεια: ${o.resume}` })}
  <div class="bt-rows">${o.rows.map((r, i) => choice(btn, r, o.resume === null && i === 0 ? 'bt-first1' : '')).join('')}</div><div class="bt-switches">${o.calm}${soundRow(btn)}</div>
  ${btn('games', `${I.games}<span>Κεντρικό μενού</span>`, { cls: 'bt-wide bt-games', label: 'Κεντρικό μενού: διάλεξε άλλο παιχνίδι' })}`);

export interface Part { name: string; about: string; /** stars got and to get */ got: number; all: number; open: boolean }
/** Chapters as tabs, and the levels of the one that is open. */
export const chapterPath = (btn: Button, parts: Part[], at: number, nodes: string[]): string => `<div class="bt-tabs" role="group" aria-label="Κεφάλαια">${parts.map((p, i) =>
  btn(`chapter:${i}`, `<b>${p.name}</b><small>${p.open ? `${I.star}${p.got}/${p.all}` : I.lock}</small>`, { cls: `bt-tab${p.open ? '' : ' shut'}${p.got === p.all ? ' full' : ''}`, on: i === at, label: `Κεφάλαιο ${i + 1}: ${p.name}. ${p.open ? `${p.got} από ${p.all} αστέρια` : 'Κλειστό ακόμα'}` })).join('')}</div>
  <section class="bt-group"><p class="bt-about">${parts[at].about}</p><ol class="bt-path" style="--n:${nodes.length}">${nodes.join('')}</ol></section>`;
/** A page behind the first one, with the way back. */
export const innerPage = (btn: Button, name: string, body: string, cls = '', extra = ''): string => dialog(cls, name, `<div class="bt-brand">${btn('page:home', I.back, { cls: 'bt-sq bt-back', label: 'Πίσω στο μενού' })}<div><h2>${name}</h2></div>${extra}</div>${body}`);

export interface Played { id: number; no: number; name: string; /** picture */ pic: string; stars: string; got: number }
/** Row of the first page, once a level has been won. */
export const playedRow = (n: number, art: string): Row[] => (n ? [{ act: 'page:played', art, tint: 'd', name: 'Πίστες που έπαιξα', about: n === 1 ? 'Μία πίστα. Παίξε την ξανά!' : `${n} πίστες. Παίξε όποια θέλεις ξανά!` }] : []);
/** Every level won so far with its stars; one press plays it again. */
export const playedPage = (btn: Button, list: Played[]): string => innerPage(btn, 'Πίστες που έπαιξα', `<p class="bt-note">Διάλεξε μία για να την παίξεις ξανά από την αρχή. Τα αστέρια που έχεις δεν χάνονται.</p>
  <ul class="bt-played">${list.map((l) => `<li>${btn(`new:level${l.id}`, `<span class="bt-stop">${l.pic}<em>${l.no}</em></span><b>${l.name}</b>${l.stars}<small>${I.s1}Παίξε ξανά</small>`, { cls: 'bt-level', label: `Παίξε ξανά την πίστα ${l.no}: ${l.name}. Έχεις ${l.got} από 3 αστέρια` })}</li>`).join('')}</ul>`);

/** 1.250 πόντοι */
export const pointsText = (n: number): string => `${n.toLocaleString('el-GR')} ${n === 1 ? 'πόντος' : 'πόντοι'}`;
export const endlessRow = (art: string, top: Score | undefined): Row => ({ act: 'page:endless', art, tint: 'd', name: 'Ατελείωτο παιχνίδι', about: top ? `Ρεκόρ: ${pointsText(top.points)}` : 'Μάζεψε πόντους. Ως πού θα φτάσεις;' });
/** The best players on this device; the one who plays now stands out. */
export function topList(list: Score[]): string {
  const me = readName() ?? '';
  return `<section class="bt-best"><h3>Οι καλύτεροι παίκτες</h3>${list.length ? `<ol>${list.map((s, i) => `<li class="${s.name === me ? 'me' : ''}"><i>${i + 1}</i><b>${esc(s.name || 'Χωρίς όνομα')}</b>${s.calm ? `<span class="bt-eased" role="img" aria-label="Χωρίς άγχος" title="Χωρίς άγχος">${I.calm}</span>` : ''}<small>γύρος ${s.round}</small><em>${s.points.toLocaleString('el-GR')}<span class="bt-sr"> πόντοι</span></em></li>`).join('')}</ol>` : '<p class="bt-note">Κανείς ακόμα. Γίνε ο πρώτος!</p>'}</section>`;
}
/** `act` starts a new one, `how` says what gives points */
export const endlessPage = (btn: Button, o: { act: string; how: string; list: Score[]; /** the next prize */ next: string }): string => innerPage(btn, 'Ατελείωτο παιχνίδι', `<p class="bt-note">Κάθε γύρος έχει δικό του στόχο, φέρνει περισσότερο κόσμο και ένα δώρο. ${o.how}</p>
  ${btn(o.act, `${I.s1}<span>Παίξε</span>`, { cls: 'bt-wide bt-go', label: 'Παίξε το ατελείωτο παιχνίδι από την αρχή' })}${btn('page:prizes', o.next, { cls: 'bt-toprizes', label: 'Βραβεία: δες τι ξεκλειδώνεις με τους πόντους' })}${topList(o.list)}`, 'bt-home');
/** Under the goal of a round: its story at first, and the points */
export const pointsLine = (intro: string, points: number, next = ''): string => `${intro ? `<p class="bt-story">${intro}</p>` : ''}<p class="bt-pace">${I.star}<span>${pointsText(points)}</span></p>${next}`;
/** On the card at the end */
export const endlessEnd = (round: number, points: number, next = ''): string => `<p class="bt-score"><b>${pointsText(points)}</b><span>Έφτασες στον γύρο ${round}</span></p>${next}`;

/** All saved games. The green button saves the running one; a card opens its game. */
export function savesPage(btn: Button, desk: SaveDesk, state: 'busy' | 'saved' | 'full' | ''): string {
  const list = desk.shelf.list(), game = desk.game(), own = game ? desk.shelf.placeFor(game) : null, has = own !== null && list.some((s) => s.n === own), auto = list.find((s) => s.n === AUTO);
  const face = (s: Slot): string => (s.pic ? `<img src="${s.pic}" alt="" draggable="false">` : `<span class="bt-nopic">${I.save}</span>`);
  const card = (s: Slot): string => `<li class="bt-slotcard${s.n === own && has ? ' own' : ''}">${btn(`load:${s.n}`, `${face(s)}<span class="bt-words"><b>${esc(s.title)}</b><span>${esc(s.note)}</span><small>${whenText(s.when)}</small></span>`, { cls: 'bt-load', label: `Παίξε το αποθηκευμένο: ${esc(s.title)}, ${esc(s.note)}, ${whenText(s.when)}` })}${btn(`unsave:${s.n}`, I.trash, { cls: 'bt-sq bt-unsave', label: `Σβήσε το αποθηκευμένο: ${esc(s.title)}` })}</li>`;
  const cards = Array.from({ length: PLACES }, (_, i) => { const s = list.find((v) => v.n === i + 1); return s ? card(s) : `<li class="bt-slotcard empty"><span>${I.save}</span><small>Άδεια θέση</small></li>`; });
  const now = !game ? '' : own === null ? `<p class="bt-shut">${I.save}<span>Οι θέσεις γέμισαν. Σβήσε μία για να αποθηκεύσεις.</span></p>`
    : btn('save', `${state === 'saved' ? I.ok : I.save}<span>${state === 'busy' ? 'Μισό λεπτό…' : state === 'saved' ? 'Αποθηκεύτηκε!' : has ? 'Αποθήκευσε ξανά' : 'Αποθήκευσε τώρα'}</span>`, { cls: `bt-wide bt-savenow ${state === 'saved' ? 'done' : 'bt-go'}`, label: state === 'saved' ? 'Αποθηκεύτηκε' : has ? `Αποθήκευσε ξανά, στη θέση ${own}` : 'Αποθήκευσε τώρα' });
  return innerPage(btn, 'Αποθηκευμένα', `${state === 'full' ? `<p class="bt-tipline" role="alert">Δεν χωράει άλλο σε αυτή τη συσκευή. Σβήσε ένα παλιό και δοκίμασε ξανά.</p>` : ''}
    <ul class="bt-slots">${cards.join('')}</ul>${auto ? `<div class="bt-autosave"><h3>Το προηγούμενο παιχνίδι σου</h3><ul class="bt-slots one">${card(auto)}</ul></div>` : ''}
    <div class="bt-files">${game ? btn('tofile', `${I.toFile}<span>Κράτα το σε αρχείο</span>`, { cls: 'bt-wide', label: 'Κράτα το παιχνίδι που παίζεις σε αρχείο' }) : ''}${btn('fromfile', `${I.fromFile}<span>Άνοιξε από αρχείο</span>`, { cls: 'bt-wide', label: 'Άνοιξε ένα παιχνίδι από αρχείο' })}</div>
    <p class="bt-note">Με ένα αρχείο το παίρνεις και σε άλλη συσκευή. Το παιχνίδι σου σώζεται και μόνο του κάθε λίγο. Εδώ κρατάς όσα θέλεις να ξαναβρείς.</p>`, 'bt-saves', now);
}
/** On a phone the chapters are a strip that slides: the open one is always in sight. */
export function showTab(root: HTMLElement): void {
  const t = root.querySelector<HTMLElement>('.bt-tab[aria-pressed="true"]'), strip = t?.parentElement; if (!t || !strip || strip.scrollWidth <= strip.clientWidth) return;
  const key = t.dataset.act ?? ''; if (strip.dataset.at === key) return;
  strip.dataset.at = key; strip.scrollLeft = t.offsetLeft - strip.offsetLeft - (strip.clientWidth - t.offsetWidth) / 2;
}
/** Under the goal of a level: its story for the first minute, and how long the next stars can still be won. `ticks` = played so far, ten a second. */
export function paceLine(l: { intro: string; stars: readonly number[]; lesson?: unknown }, ticks: number, calm: boolean): string {
  const m = ticks / 600, k = m < l.stars[0] ? 3 : m < l.stars[1] ? 2 : 0, left = k ? Math.ceil(l.stars[3 - k] - m) : 0;
  return `${m < 1 ? `<p class="bt-story">${l.intro}</p>` : ''}${calm || l.lesson || !k ? '' : `<p class="bt-pace">${I.star.repeat(k)}<span>για ${left === 1 ? 'ένα λεπτό ακόμα' : `${left} λεπτά ακόμα`}</span></p>`}`;
}
/** in the menu, before the level starts */
export const paceGoal = (l: { stars: readonly number[]; lesson?: unknown }): string => (l.lesson ? '' : `<span class="bt-within" role="img" aria-label="Τρία αστέρια σε ${l.stars[0]} λεπτά">${I.star.repeat(3)} σε ${l.stars[0]} λεπτά</span>`);
