/** Two big cards that stop the time: the ideas lab and the illness book. */
import { ROOMS } from '../core/catalog';
import type { GameState, RoomType } from '../core/types';
import { curing, isOpen, lockOf, toFind } from './facts';
import { I } from './icons';
import type { Html } from './screens';
import { BOOK, ILLNESSES, LAB_FAME, ROOM_ABOUT, STAFF } from './texts';

const head = ({ btn }: Html, icon: string, name: string, sub: string): string => `<header class="bt-bighead">${icon}<div><h2>${name}</h2><p>${sub}</p></div>${btn('resume', I.x, { label: 'Κλείσιμο', cls: 'bt-close' })}</header>`;

export function labCard(h: Html, s: GameState): string {
  const { btn, pic } = h, list = toFind(s), cur = s.research?.current ?? null, pc = Math.round(Math.min(Math.max(s.research?.progress ?? 0, 0), 1) * 100);
  const lab = s.rooms.find((r) => r.type === 'research'), doctor = lab?.staffId != null, left = list.filter((t) => !isOpen(s, t));
  const lock = lockOf(s, 'research');
  // what is missing before anything can be found
  const need = !left.length ? '' : !lab ? `<div class="bt-need">${pic('room:research', 'bt-mini')}<p>Πρώτα χρειάζεσαι ένα <b>${ROOMS.research.name}</b>.</p>${lock ? '' : btn('room:research', `${I.rooms}<span>Χτίσε το</span>`, { cls: 'bt-wide bt-go' })}</div>`
    : !doctor ? `<div class="bt-need">${pic('look:doctor', 'bt-mini')}<p>Το εργαστήριο περιμένει. <b>${STAFF.doctor.need}</b> για να αρχίσει.</p>${btn(`goto:${lab.id}`, `${I.eye}<span>Δες το</span>`, { cls: 'bt-wide bt-go' })}</div>` : '';
  const row = (t: RoomType): string => {
    const done = isOpen(s, t), now = t === cur, inner = `${pic(`room:${t}`, 'bt-photo')}<span class="bt-words"><b>${ROOMS[t].name}</b><span>${ROOM_ABOUT[t]}</span>${now ? `<span class="bt-meter learn" role="meter" aria-label="Έρευνα" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pc}"><i style="width:${Math.max(pc, 3)}%"></i></span>` : ''}</span><em>${done ? `${I.ok}Βρέθηκε` : now ? `${pc}%` : 'Ψάξε το'}</em>`;
    return btn(`find:${t}`, inner, { cls: `bt-find${done ? ' done' : ''}`, on: now, off: done, label: `${ROOMS[t].name}. ${ROOM_ABOUT[t]} ${done ? 'Βρέθηκε' : now ? `Το ψάχνουμε, ${pc} τοις εκατό` : 'Ψάξε το'}` });
  };
  return `<div class="bt-panel bt-bigpanel bt-lab" role="dialog" aria-modal="true" aria-label="Έρευνα">${head(h, I.idea, left.length ? 'Τι να ανακαλύψουμε;' : 'Εργαστήριο Ιδεών', left.length ? 'Ο γιατρός στο Εργαστήριο Ιδεών βρίσκει καινούρια δωμάτια.' : list.length ? 'Τα βρήκες όλα. Μπράβο!' : 'Όλα τα δωμάτια είναι ήδη ανοιχτά.')}${need}${left.length ? '' : `<div class="bt-need">${I.star}<p>${LAB_FAME}</p></div>`}
    <div class="bt-finds">${list.map(row).join('')}</div></div>`;
}

export function bookCard(h: Html, s: GameState): string {
  const { pic } = h;
  const page = (l: (typeof ILLNESSES)[number]): string => {
    const n = s.stats.byIllness?.[l] ?? 0, rooms = curing(l);
    return `<li class="${n ? 'seen' : ''}"><div class="bt-face">${pic(`look:${l}`, 'bt-photo')}</div><div><h3>${BOOK[l].name}</h3><p>${BOOK[l].line}</p>
      <small>${I.rooms}${rooms.map((t) => ROOMS[t].name).join(' ή ') || 'Κανείς δεν ξέρει ακόμα'}</small><small class="bt-n">${I.heart}${n ? `Έγιναν καλά: <b>${n}</b>` : 'Κανένας ακόμα'}</small></div></li>`;
  };
  return `<div class="bt-panel bt-bigpanel bt-book" role="dialog" aria-modal="true" aria-label="Το βιβλίο με τις αρρώστιες">${head(h, I.book, 'Το βιβλίο με τις αρρώστιες', 'Όλες περνάνε, και καμία δεν πονάει.')}<ul tabindex="0" aria-label="12 αρρώστιες">${ILLNESSES.map(page).join('')}</ul></div>`;
}
