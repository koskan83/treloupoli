/** The cards at the side: a ride or a shop, a visitor, somebody of the staff, a piece of scenery. */
import { ATTRACTIONS, SCENERY, STAFF, complete, isRide, statsOf } from '../core/catalog';
import type { Attraction, ParkPerson, ParkState, Scenery } from '../core/types';
import { meter, pct } from './dom';
import { hasStaff, worth, type Worth } from './hints';
import type { Html } from './html';
import { I } from './icons';
import { ABOUT, CARRY, MOOD, SCENERY_ABOUT, STAFF_WORDS, doing, euro, feelings, personName, placeName, thinks, whyBubble, whySad } from './texts';

export const MAX_PRICE = 40;
const VERDICT: [Worth, string, string][] = [['cheap', I.fun, 'Φτηνό'], ['fair', I.happy, 'Σωστό'], ['dear', I.sad, 'Ακριβό']];

function priceRow({ btn }: Html, s: ParkState, a: Attraction): string {
  if (!ATTRACTIONS[a.type].ticket) return `<p class="pk-free">${I.happy}<b>Δωρεάν για όλους</b></p>`;
  const w = worth(s, a);
  return `<div class="pk-price" role="group" aria-label="Τιμή">${btn('price:-1', I.minus, { label: 'Πιο φτηνά', off: a.price <= 0 })}<b aria-live="polite">${euro(a.price)}</b>${btn('price:1', I.plus, { label: 'Πιο ακριβά', off: a.price >= MAX_PRICE })}</div>
    <div class="pk-worth" role="img" aria-label="Τι λένε για την τιμή: ${VERDICT.find((v) => v[0] === w)![2]}">${VERDICT.map(([k, icon, t]) => `<span class="${k === w ? 'on' : ''}">${icon}${t}</span>`).join('')}</div>`;
}
function condition(h: Html, s: ParkState, a: Attraction): string {
  const v = a.broken ? 0 : pct(1 - a.wear), low = a.broken || a.wear >= 0.75, mid = !low && a.wear >= 0.4;
  const fixing = s.people.find((p) => p.role === 'mechanic' && p.activity !== 'leaving' && p.attractionId === a.id);
  const say = a.broken ? 'Χάλασε! Θέλει μηχανικό' : low ? 'Καπνίζει! Θέλει φροντίδα' : mid ? 'Θέλει λίγη φροντίδα' : 'Σαν καινούριο';
  if (!low && !mid && !fixing) return `<div class="pk-fine">${I.wrench}<span>${say}</span>${meter('Κατάσταση', v, 'good')}</div>`;
  return `<div class="bt-machine${a.broken ? ' broken' : low ? ' smoking' : ''}"><div>${low ? I.smoke : I.wrench}<div><b>Κατάσταση</b><span>${say}</span></div></div>${meter('Κατάσταση', v, low ? 'low' : mid ? 'mid' : 'good')}
    ${fixing ? `<small class="tip">${fixing.activity === 'repairing' ? 'Ο μηχανικός το φτιάχνει' : 'Ο μηχανικός έρχεται'}</small>` : !low && !mid ? '' : hasStaff(s, 'mechanic') ? h.btn('repair', `${I.wrench}<span>Φώναξε μηχανικό</span>`, { cls: `bt-wide bt-full${low ? ' bt-go' : ''}` }) : h.hire('mechanic', 'bt-full')}</div>`;
}
/** What it is doing now. A closed one says why. */
const now = (a: Attraction, cut: boolean): string => {
  if (a.broken) return 'Σταμάτησε και περιμένει μηχανικό';
  if (cut) return 'Κανείς δεν μπορεί να έρθει ακόμα';
  if (!complete(a)) return 'Περιμένει τις ράγες του';
  if (!a.open) return 'Κλειστό αυτή τη στιγμή';
  if (!isRide(a.type)) return a.seats.some((v) => v !== null) ? 'Έχει πελάτες' : 'Περιμένει πελάτες';
  return a.phase === 'running' ? 'Γυρίζει τώρα!' : a.phase === 'unloading' ? 'Κατεβαίνουν' : a.seats.some((v) => v !== null) ? 'Ανεβαίνουν' : 'Περιμένει κόσμο';
};
export function attractionCard(h: Html, s: ParkState, a: Attraction, o: { cut: boolean; back: number; close: string }): string {
  const d = ATTRACTIONS[a.type], ride = isRide(a.type), done = complete(a), rails = a.type === 'coaster', on = a.seats.filter((v) => v !== null).length, { btn, pic } = h;
  const box = (icon: string, v: string, name: string): string => `<div role="img" aria-label="${name}: ${v}">${icon}<b>${v}</b><small>${name}</small></div>`;
  return `<div class="bt-panel bt-info pk-place">${o.close}<div class="pk-top">${pic(`item:${a.type}`, 'bt-mini')}<h2>${placeName(s, a)}</h2></div>
    ${o.cut ? `<div class="pk-cut"><p>${I.path}<span>Η είσοδος δεν ακουμπάει σε μονοπάτι που φτάνει ως την πύλη.</span></p>${btn('path', `${I.path}<span>Στρώσε μονοπάτι</span>`, { cls: 'bt-wide bt-full bt-go' })}</div>` : ''}
    ${rails && !done ? `<div class="pk-cut"><p>${I.train}<span>${a.track ? 'Το τρένο δεν μπορεί ακόμα να κάνει όλη τη βόλτα.' : 'Δεν έχει ράγες ακόμα.'}</span></p>${btn(`rails:${a.id}`, `${I.wrench}<span>${a.track ? 'Συνέχισε τις ράγες' : 'Φτιάξε τις ράγες'}</span>`, { cls: 'bt-wide bt-full bt-go' })}</div>` : ''}
    ${btn('open', `<span><b>${a.open ? 'Ανοιχτό' : 'Κλειστό'}</b><small>${now(a, o.cut)}</small></span><i class="bt-switch"></i>`, { cls: 'pk-open', label: `Ανοιχτό για τον κόσμο. ${now(a, o.cut)}`, x: ` role="switch" aria-checked="${a.open}"` })}
    ${ride ? (done ? feelings(statsOf(a)) : '') : `<p class="bt-do">${ABOUT[a.type]}</p>`}
    ${rails && done ? `<div class="bt-row">${btn(`ride:${a.id}`, `${I.eye}<span>Κάνε βόλτα</span>`, { cls: 'bt-wide bt-go' })}${btn(`rails:${a.id}`, `${I.wrench}<span>Ράγες</span>`, { cls: 'bt-wide', label: 'Άλλαξε τις ράγες' })}</div>` : ''}
    ${done ? priceRow(h, s, a) : ''}
    ${ride && done && !s.calm && !o.cut ? condition(h, s, a) : ''}
    ${o.cut || !done ? '' : `<div class="bt-sum pk-sum">${box(I.queue, String(a.queue.length), 'Στην ουρά')}${box(I.people, `${on}/${d.seats}`, ride ? 'Πάνω τώρα' : 'Τώρα')}${box(d.ticket ? I.coin : I.heartful, d.ticket ? euro(a.earned) : String(a.served), d.ticket ? 'Κέρδισε' : 'Πέρασαν')}</div>`}
    ${btn('move', `${I.move}<span>Μετακίνηση</span>`, { cls: 'bt-wide bt-full' })}${btn('kill', `${I.trash}<span>${s.money === null ? 'Αφαίρεση' : `Πούλησε · ${euro(o.back)}`}</span>`, { cls: 'bt-wide bt-warn bt-full', tip: 'Αφαίρεση', key: 'Delete' })}</div>`;
}

const need = (icon: string, name: string, v: number): string => {
  const p = pct(v), say = v > 0.66 ? 'πολύ' : v > 0.33 ? 'λίγο' : 'όχι';
  return `<div>${icon}<div><span>${name}</span>${meter(`${name}: ${say}`, p, v > 0.66 ? 'low' : v > 0.33 ? 'mid' : 'good')}</div></div>`;
};
const quote = (p: ParkPerson): string => { const t = thinks(p.thought); return t ? `<p class="pk-think">${t}</p>` : ''; };
export function visitorCard({ btn, pic }: Html, s: ParkState, p: ParkPerson, following: boolean, close: string): string {
  const v = p.visitor!, m = pct(v.happiness), why = whySad(p, s);
  return `<div class="bt-panel bt-info pk-visitor">${close}<div class="pk-who"><div class="bt-face">${pic(`look:${p.look}`, 'bt-photo')}</div><div><h2>${personName(p)}</h2><p>${doing(p, s)}</p></div></div>${why.length ? whyBubble(why) : quote(p)}
    <div class="bt-mood">${p.mood === 'happy' ? I.happy : p.mood === 'sad' ? I.sad : I.neutral}<div><span>${MOOD[p.mood]}</span>${meter('Διάθεση', m, m > 60 ? 'good' : m > 30 ? 'mid' : 'low')}</div></div>
    <div class="bt-facts pk-needs">${need(I.hungry, 'Πείνα', v.hunger)}${need(I.thirsty, 'Δίψα', v.thirst)}${need(I.toilet, 'Τουαλέτα', v.toilet)}${need(I.tired, 'Κούραση', v.tired)}${need(I.dizzy, 'Ζαλάδα', v.nausea)}</div>
    <p class="pk-line">${I.coin}<span>Έχει <b>${euro(v.money)}</b></span>${I.rides}<span>Βόλτες: <b>${v.rides}</b></span></p>${v.carry ? `<p class="pk-line">${v.carry === 'balloon' ? I.balloon : v.carry === 'lemonade' ? I.thirsty : I.hungry}<span>${CARRY[v.carry]}</span></p>` : ''}
    ${btn('follow', `${I.eye}<span>${following ? 'Σταμάτα' : 'Ακολούθησε'}</span>`, { cls: 'bt-wide bt-full', on: following })}</div>`;
}
export function staffCard({ btn, pic }: Html, s: ParkState, p: ParkPerson, o: { following: boolean; sending: boolean; close: string }): string {
  const r = p.role!, here = p.activity !== 'leaving';
  return `<div class="bt-panel bt-info">${o.close}<div class="pk-who"><div class="bt-face">${pic(`look:${p.look}`, 'bt-photo')}</div><div><h2>${personName(p)}</h2><p>${STAFF[r].name}</p></div></div>
    <p class="bt-do">${doing(p, s)}</p><p class="pk-about">${STAFF_WORDS[r].about}${s.money === null ? '' : ` Μισθός ${euro(STAFF[r].wage)} το λεπτό.`}</p>
    ${here ? btn('send', `${o.sending ? I.x : I.hand}<span>${o.sending ? 'Άκυρο' : 'Στείλε τον εδώ…'}</span>`, { cls: 'bt-wide bt-full bt-go', on: undefined, label: o.sending ? 'Άκυρο' : 'Στείλε τον κάπου' }) : ''}${o.sending ? '<p class="bt-tipline">Πάτα ένα μονοπάτι στον χάρτη</p>' : here ? '<small class="pk-center">Ή σύρε τον εκεί που θέλεις</small>' : ''}
    <div class="bt-row">${btn('follow', `${I.eye}<span>${o.following ? 'Σταμάτα' : 'Ακολούθησε'}</span>`, { cls: 'bt-wide', on: o.following })}${here ? btn('fire', `${I.x}<span>Αποχαιρέτησε</span>`, { cls: 'bt-wide bt-warn' }) : ''}</div></div>`;
}
export function sceneryCard({ btn, pic }: Html, s: ParkState, i: Scenery, back: number, close: string): string {
  const full = pct(i.full);
  return `<div class="bt-panel bt-info">${close}<div class="pk-top">${pic(`item:${i.type}`, 'bt-mini')}<h2>${SCENERY[i.type].name}</h2></div><p class="bt-do">${SCENERY_ABOUT[i.type]}</p>
    ${i.type === 'park_bin' ? `<div><small>${full > 80 ? 'Γέμισε! Ο καθαριστής θα τον αδειάσει' : full > 30 ? 'Έχει μέσα σκουπίδια' : 'Έχει χώρο'}</small>${meter('Πόσο γεμάτος είναι', full, full > 80 ? 'low' : full > 50 ? 'mid' : 'good')}</div>` : ''}
    ${btn('move', `${I.move}<span>Μετακίνηση</span>`, { cls: 'bt-wide bt-full' })}${btn('kill', `${I.trash}<span>${s.money === null ? 'Αφαίρεση' : `Πούλησε · ${euro(back)}`}</span>`, { cls: 'bt-wide bt-warn bt-full', tip: 'Αφαίρεση', key: 'Delete' })}</div>`;
}
