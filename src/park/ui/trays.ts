/** The strips above the tool bar: rides, shops, scenery, staff. */
import { ATTRACTIONS, SCENERY, STAFF, isRide } from '../core/catalog';
import type { AttractionType, ParkState, SceneryType, StaffRole } from '../core/types';
import { working } from './hints';
import type { Html } from './html';
import { I } from './icons';
import { ABOUT, SCENERY_ABOUT, STAFF_WORDS, euro, personName, strong } from './texts';

const price = (s: ParkState, n: number): string => (s.money === null ? '' : `, ${euro(n)}`);
/** three little signs: how much fun, how wild, how dizzy */
const feel = (t: AttractionType): string => { const d = ATTRACTIONS[t]; return `<span class="pk-feel" aria-hidden="true">${([[I.fun, d.excitement], [I.thrill, d.intensity], [I.dizzy, d.nausea]] as const).map(([i, v]) => `<span>${i}<i class="pk-pips">${[1, 4, 7].map((n) => `<u class="${v >= n ? 'on' : ''}"></u>`).join('')}</i></span>`).join('')}</span>`; };
export function attractionTray({ btn, pic, tag }: Html, s: ParkState, kind: 'rides' | 'shops', held: string | null): string {
  const list = (Object.keys(ATTRACTIONS) as AttractionType[]).filter((t) => isRide(t) === (kind === 'rides'));
  return `<div class="bt-panel bt-cards pk-tray pk-${kind}">${list.map((t) => {
    const d = ATTRACTIONS[t], n = s.attractions.filter((a) => a.type === t).length;
    return btn(`take:${t}`, `${pic(`item:${t}`, 'bt-photo')}<b>${d.name}</b>${kind === 'rides' ? feel(t) : `<small>${ABOUT[t]}</small>`}${tag(d.price)}${n ? `<em class="pk-n" aria-hidden="true">${n}</em>` : ''}`, {
      cls: 'bt-roomcard', on: held === t,
      label: `${d.name}. ${ABOUT[t]}${kind === 'rides' ? ` Χαρά: ${strong(d.excitement)}. Ένταση: ${strong(d.intensity)}. Ζαλάδα: ${strong(d.nausea)}.` : ''}${n ? ` Έχεις ${n}.` : ''}${price(s, d.price)}` });
  }).join('')}</div>`;
}
export function sceneryTray({ btn, pic, tag }: Html, s: ParkState, held: string | null): string {
  return `<div class="bt-panel bt-cards"><div class="bt-scroll"><section><div>${(Object.keys(SCENERY) as SceneryType[]).map((t) => btn(`take:${t}`, `${pic(`item:${t}`)}<b>${SCENERY[t].name}</b>${tag(SCENERY[t].price)}`, { cls: 'bt-card', on: held === t, label: `${SCENERY[t].name}. ${SCENERY_ABOUT[t]}${price(s, SCENERY[t].price)}` })).join('')}</div></section></div></div>`;
}
export function staffTray({ btn, pic, hire }: Html, s: ParkState): string {
  return `<div class="bt-panel bt-cards bt-list bt-stafftray">${(Object.keys(STAFF) as StaffRole[]).map((r) => {
    const mine = s.people.filter((p) => p.role === r && working(p)), n = mine.length, look = STAFF_WORDS[r].look;
    return `<div class="bt-staff">${pic(`look:${look}`, 'bt-photo')}<div><b>${STAFF[r].name}</b><p>${STAFF_WORDS[r].about}</p>${s.money === null ? '' : `<small>Μισθός ${euro(STAFF[r].wage)} το λεπτό</small>`}</div>
      <div class="bt-have"><small>${n ? `Έχεις ${n}` : 'Δεν έχεις ακόμα'}</small>${mine.slice(0, 4).map((p) => btn(`who:${p.id}`, pic(`look:${p.look}`, 'bt-dot'), { cls: 'bt-whobtn', label: `Δες: ${personName(p)}` })).join('')}${n > 4 ? `<small>+${n - 4}</small>` : ''}</div>${hire(r)}</div>`;
  }).join('')}</div>`;
}
