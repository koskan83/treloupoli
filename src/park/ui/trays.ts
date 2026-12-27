/** The strips above the tool bar: rides, shops, scenery, staff, ready-made coasters. */
import { lockedAt } from '../../prizes';
import { lockLine } from '../../build/prizes-ui';
import { I as ALL } from '../../build/icons';
import { ATTRACTIONS, SCENERY, STAFF, isRide } from '../core/catalog';
import { allowed } from '../core/levels';
import { READY_TRACKS, layoutOf } from '../core/coaster';
import type { AttractionType, ParkState, SceneryType, StaffRole } from '../core/types';
import { working } from './hints';
import type { Html } from './html';
import { I } from './icons';
import { wholePrice } from './builder';
import { ABOUT, SCENERY_ABOUT, STAFF_WORDS, euro, personName, strong } from './texts';

const price = (s: ParkState, n: number): string => (s.money === null ? '' : `, ${euro(n)}`);
/** three little signs: how much fun, how wild, how dizzy */
const feel = (d: { excitement: number; intensity: number; nausea: number }): string => { return `<span class="pk-feel" aria-hidden="true">${([[I.fun, d.excitement], [I.thrill, d.intensity], [I.dizzy, d.nausea]] as const).map(([i, v]) => `<span>${i}<i class="pk-pips">${[1, 4, 7].map((n) => `<u class="${v >= n ? 'on' : ''}"></u>`).join('')}</i></span>`).join('')}</span>`; };
export function attractionTray({ btn, pic, tag }: Html, s: ParkState, kind: 'rides' | 'shops', held: string | null): string {
  const list = (Object.keys(ATTRACTIONS) as AttractionType[]).filter((t) => isRide(t) === (kind === 'rides') && allowed(s, t));
  return `<div class="bt-panel bt-cards pk-tray pk-${kind}">${list.map((t) => {
    const d = ATTRACTIONS[t], n = s.attractions.filter((a) => a.type === t).length;
    return btn(`take:${t}`, `${pic(`item:${t}`, 'bt-photo')}<b>${d.name}</b>${kind === 'rides' ? feel(d) : `<small>${ABOUT[t]}</small>`}${tag(d.price)}${n ? `<em class="pk-n" aria-hidden="true">${n}</em>` : ''}`, {
      cls: 'bt-roomcard', on: held === t,
      label: `${d.name}. ${ABOUT[t]}${kind === 'rides' ? ` Χαρά: ${strong(d.excitement)}. Ένταση: ${strong(d.intensity)}. Ζαλάδα: ${strong(d.nausea)}.` : ''}${n ? ` Έχεις ${n}.` : ''}${price(s, d.price)}` });
  }).join('')}</div>`;
}
/** While the station of a coaster is in the hand: rails of one's own, or a finished ride. */
export function coasterTray({ btn, tag }: Html, s: ParkState, track: string): string {
  const one = (key: string, t: string, name: string, icon: string, more: string, say: string): string => btn(`ready:${key}`, `<b>${icon}${name}</b>${more}${tag(wholePrice(t))}`, { cls: 'pk-ready', on: t === track, label: `${name}. ${say}${price(s, wholePrice(t))}` });
  return `<div class="bt-panel pk-readies" role="group" aria-label="Ποιο τρενάκι;">${one('own', '', 'Δικό μου', I.wrench, '<small>Χτίζεις εσύ τις ράγες!</small>', 'Χτίζεις εσύ τις ράγες.')}${READY_TRACKS.map((r) => { const f = layoutOf(r.track).feel; return one(r.key, r.track, r.name, I.train, feel(f), `Έτοιμο. Χαρά: ${strong(f.excitement)}. Ένταση: ${strong(f.intensity)}. Ζαλάδα: ${strong(f.nausea)}.`); }).join('')}</div>`;
}
export function sceneryTray({ btn, pic, tag }: Html, s: ParkState, held: string | null): string {
  return `<div class="bt-panel bt-cards"><div class="bt-scroll"><section><div>${(Object.keys(SCENERY) as SceneryType[]).map((t) => { const at = lockedAt(t); return at !== null ? btn('prizes', `<span class="bt-shut">${pic(`item:${t}`)}<i>${ALL.lock}</i></span><b>${SCENERY[t].name}</b>${lockLine(at)}`, { cls: 'bt-card locked', label: `${SCENERY[t].name}: ανοίγει με ${at} πόντους` }) : btn(`take:${t}`, `${pic(`item:${t}`)}<b>${SCENERY[t].name}</b>${tag(SCENERY[t].price)}`, { cls: 'bt-card', on: held === t, label: `${SCENERY[t].name}. ${SCENERY_ABOUT[t]}${price(s, SCENERY[t].price)}` }); }).join('')}</div></section></div></div>`;
}
export function staffTray({ btn, pic, hire }: Html, s: ParkState): string {
  return `<div class="bt-panel bt-cards bt-list bt-stafftray">${(Object.keys(STAFF) as StaffRole[]).map((r) => {
    const mine = s.people.filter((p) => p.role === r && working(p)), n = mine.length, look = STAFF_WORDS[r].look;
    return `<div class="bt-staff">${pic(`look:${look}`, 'bt-photo')}<div><b>${STAFF[r].name}</b><p>${STAFF_WORDS[r].about}</p>${s.money === null ? '' : `<small>Μισθός ${euro(STAFF[r].wage)} το λεπτό</small>`}</div>
      <div class="bt-have"><small>${n ? `Έχεις ${n}` : 'Δεν έχεις ακόμα'}</small>${mine.slice(0, 4).map((p) => btn(`who:${p.id}`, pic(`look:${p.look}`, 'bt-dot'), { cls: 'bt-whobtn', label: `Δες: ${personName(p)}` })).join('')}${n > 4 ? `<small>+${n - 4}</small>` : ''}</div>${hire(r)}</div>`;
  }).join('')}</div>`;
}
