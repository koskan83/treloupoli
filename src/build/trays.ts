/** The strips above the tool bar that offer rooms and staff. */
import { HIRE, ROOMS } from '../core/catalog';
import type { GameState, RoomType, StaffRole } from '../core/types';
import { ALL_ROOMS, atWork, lockOf, type Lock } from './facts';
import { I } from './icons';
import type { Html } from './screens';
import { ROOM_ABOUT, STAFF, euro, fromPrice, missing, personName } from './texts';

export const lockText = (l: NonNullable<Lock>): string => (l.by === 'research' ? 'Με έρευνα' : l.level ? `Στην πίστα ${l.level}` : 'Αργότερα');
export function roomTray({ btn, pic, tag }: Html, s: GameState): string {
  const card = (t: RoomType): string => {
    const lock = lockOf(s, t), d = ROOMS[t];
    if (lock) return btn(`locked:${t}`, `<span class="bt-shut">${pic(`room:${t}`, 'bt-photo')}<i>${I.lock}</i></span><b>${d.name}</b><small>${lock.by === 'research' ? I.idea : ''}${lockText(lock)}</small>`, { cls: 'bt-roomcard locked', label: `${d.name}, κλειστό ακόμα. ${lockText(lock)}` });
    const who = d.cures.length ? `<span class="bt-cures">${d.cures.map((l) => pic(`look:${l}`, 'bt-dot')).join('')}</span>` : `<small>${d.staff ? STAFF[d.staff].need : 'Χωρίς προσωπικό'}</small>`;
    return btn(`room:${t}`, `${pic(`room:${t}`, 'bt-photo')}<b>${d.name}</b>${who}${tag(fromPrice(t))}`, { cls: 'bt-roomcard', label: `${d.name}. ${ROOM_ABOUT[t]}${s.money === null ? '' : ` Από ${euro(fromPrice(t))}.`}` });
  };
  const group = (name: string, list: RoomType[], cls: string): string => `<section class="${cls}"><h2>${name}</h2><div>${list.map(card).join('')}</div></section>`;
  return `<div class="bt-panel bt-cards bt-roomtray">${group('Για τους ασθενείς', ALL_ROOMS.filter((t) => ROOMS[t].stage !== 'support'), 'many')}${group('Για όλο το νοσοκομείο', ALL_ROOMS.filter((t) => ROOMS[t].stage === 'support'), 'few')}</div>`;
}
/** shown while the room is not drawn yet: what it is for */
export const roomHint = ({ pic }: Html, t: RoomType): string => `<div class="bt-panel bt-hint">${ROOMS[t].cures.length ? `<span class="bt-cures">${ROOMS[t].cures.map((l) => pic(`look:${l}`, 'bt-dot')).join('')}</span>` : ''}<p>${ROOM_ABOUT[t]}</p></div>`;

export function staffTray({ btn, pic, hire }: Html, s: GameState, places: (r: StaffRole) => number): string {
  return `<div class="bt-panel bt-cards bt-list bt-stafftray">${(Object.keys(STAFF) as StaffRole[]).map((r) => {
    const mine = s.people.filter((p) => p.role === r && atWork(p)), n = mine.length, want = places(r);
    return `<div class="bt-staff">${pic(`look:${STAFF[r].look}`, 'bt-photo')}<div><b>${STAFF[r].name}</b><p>${STAFF[r].about}</p>${s.money === null ? '' : `<small>Μισθός ${euro(HIRE[r].wage)} το λεπτό</small>`}</div>
      <div class="bt-have"><small class="${n < want ? (n ? 'tip' : 'want') : ''}">${n < want ? missing(n, want) : n ? `Έχεις ${n}` : 'Δεν έχεις ακόμα'}</small>${mine.slice(0, 4).map((p) => btn(`who:${p.id}`, pic(`look:${p.look}`, 'bt-dot'), { cls: 'bt-whobtn', label: `Δες: ${personName(p)}` })).join('')}${n > 4 ? `<small>+${n - 4}</small>` : ''}</div>${hire(r)}</div>`;
  }).join('')}</div>`;
}
