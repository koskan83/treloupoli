/** The strips above the tool bar that offer rooms and staff. */
import { HIRE, ROOMS } from '../core/catalog';
import type { GameState, GrowSide, Rect, RoomType, StaffRole } from '../core/types';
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

/** Two strips of land for sale; the same strips are drawn on the grass. */
export interface Land { free: boolean; now: Rect; to(side: GrowSide): Rect | null; price(side: GrowSide): number; /** "το κτίριο" */ what: string; /** widest it can get, for the little drawing */ most: number }
export function landTray({ btn, tag }: Pick<Html, 'btn' | 'tag'>, o: Land): string {
  const card = (side: GrowSide): string => {
    const b = o.now, to = o.to(side), k = 40 / o.most, w = b.w * k, d = b.d * k, name = side === 'e' ? 'Στο πλάι' : 'Μπροστά';
    const pic = `<svg class="bt-plot" viewBox="0 0 48 40" aria-hidden="true"><rect x="2" y="2" width="${w}" height="${d}" rx="2" fill="#BFEBDD" stroke="#2FA7A0" stroke-width="2"/>${to ? `<rect x="${side === 'e' ? 2 + w : 2}" y="${side === 'e' ? 2 : 2 + d}" width="${side === 'e' ? (to.w - b.w) * k : w}" height="${side === 'e' ? d : (to.d - b.d) * k}" rx="2" fill="#FFD25E" stroke="#E0A02F" stroke-width="2"/>` : ''}</svg>`;
    if (!to) return btn('land', `${pic}<b>${name}</b><small>Δεν μεγαλώνει άλλο</small>`, { cls: 'bt-roomcard bt-landcard locked', off: true });
    return btn(`grow:${side}`, `${pic}<b>${name}</b><small>${b.w / 2} × ${b.d / 2} → ${to.w / 2} × ${to.d / 2}</small>${tag(o.price(side))}`, { cls: 'bt-roomcard bt-landcard', label: `Μεγάλωσε ${o.what}: ${name}${o.free ? '' : `, ${euro(o.price(side))}`}` });
  };
  return `<div class="bt-panel bt-cards bt-landtray"><section><div>${card('e')}${card('s')}</div></section></div>`;
}

export function staffTray({ btn, pic, hire }: Html, s: GameState, places: (r: StaffRole) => number): string {
  return `<div class="bt-panel bt-cards bt-list bt-stafftray">${(Object.keys(STAFF) as StaffRole[]).map((r) => {
    const mine = s.people.filter((p) => p.role === r && atWork(p)), n = mine.length, want = places(r);
    return `<div class="bt-staff">${pic(`look:${STAFF[r].look}`, 'bt-photo')}<div><b>${STAFF[r].name}</b><p>${STAFF[r].about}</p>${s.money === null ? '' : `<small>Μισθός ${euro(HIRE[r].wage)} το λεπτό</small>`}</div>
      <div class="bt-have"><small class="${n < want ? (n ? 'tip' : 'want') : ''}">${n < want ? missing(n, want) : n ? `Έχεις ${n}` : 'Δεν έχεις ακόμα'}</small>${mine.slice(0, 4).map((p) => btn(`who:${p.id}`, pic(`look:${p.look}`, 'bt-dot'), { cls: 'bt-whobtn', label: `Δες: ${personName(p)}` })).join('')}${n > 4 ? `<small>+${n - 4}</small>` : ''}</div>${hire(r)}</div>`;
  }).join('')}</div>`;
}
