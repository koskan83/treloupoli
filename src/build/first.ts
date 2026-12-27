/** The first steps of a level: only what this level brings along. Every step names the tool that does it (an `act` of index.ts). */
import { ROOMS } from '../core/catalog';
import { ENDLESS, LEVELS, isCosy, levelOf, steps, type Need } from '../core/levels';
import type { GameState, HappeningKind, RoomType, StaffRole } from '../core/types';
import type { Advice } from './advice';
import { atWork, hasStaff, newIn } from './facts';
import { I } from './icons';
import type { Html } from './screens';
import { euro } from './texts';

const WHO: Record<StaffRole, string> = { doctor: 'έναν γιατρό', nurse: 'μια νοσοκόμα', receptionist: 'ρεσεψιονίστ', handyman: 'έναν επιστάτη' };
const what = (v: Need['make']): [string, string] => (v === 'desk' ? ['Βάλε μια ρεσεψιόν', 'take:reception_desk'] : v === 'bench' ? ['Βάλε έναν πάγκο', 'take:bench'] : v === 'water_cooler' ? ['Βάλε έναν ψύκτη νερού', 'take:water_cooler'] : isCosy(v) ? ['Βάλε ένα φυτό', 'take:plant_big'] : v === 'land' ? ['Αγόρασε χώρο', 'tray:land'] : [`Χτίσε: ${ROOMS[v].name}`, `room:${v}`]);
/** one of them for every place that needs one; a nurse who works elsewhere does not count */
const enough = (s: GameState, role: StaffRole): boolean => s.people.filter((p) => p.role === role && atWork(p)).length >= (role === 'receptionist' ? s.desks.length : s.rooms.filter((r) => ROOMS[r.type].staff === role).length);
export interface First { text: string; ok: boolean; act: string }
const TIP: Record<HappeningKind, string> = {
  emergency: 'Μπορεί να έρθει επείγον. Εσύ αποφασίζεις αν θα το δεχτείς!',
  epidemic: 'Μπορεί να έρθουν πολλοί με την ίδια αρρώστια.',
  vip: 'Ίσως περάσει ένας σπουδαίος κύριος. Κράτα τα μηχανήματα γερά!',
};
export function firstSteps(s: GameState): First[] {
  const l = levelOf(s); if (!l) return [];
  const room = (...t: RoomType[]): boolean => s.rooms.some((r) => t.includes(r.type));
  const lesson = (needs: Need[]): First[] => steps(s, needs).map(({ need, person, ok }) => (person ? { text: `Πάρε ${WHO[need.by!]}`, ok: ok || (steps(s, [need])[0].ok && enough(s, need.by!)), act: 'tray:staff' } : { text: what(need.make)[0], ok, act: what(need.make)[1] }));
  if (l.goal.kind === 'build') return lesson(l.goal.what);
  if (l.lesson) return lesson(newIn(l).rooms.map((make) => ({ make, by: ROOMS[make].staff ?? undefined })));
  if (l.id === 1 || l.id === ENDLESS) return [
    { text: 'Βάλε μια ρεσεψιόν', ok: s.items.some((i) => i.type === 'reception_desk'), act: 'take:reception_desk' },
    { text: 'Πάρε ρεσεψιονίστ', ok: hasStaff(s, 'receptionist'), act: 'tray:staff' },
    { text: 'Χτίσε ένα ιατρείο', ok: room('gp'), act: 'room:gp' },
    { text: 'Πάρε έναν γιατρό', ok: hasStaff(s, 'doctor'), act: 'tray:staff' },
    { text: 'Χτίσε φαρμακείο ή ξεφούσκωμα', ok: room('pharmacy', 'deflation'), act: 'tray:rooms' },
    { text: 'Πάρε μια νοσοκόμα', ok: hasStaff(s, 'nurse'), act: 'tray:staff' },
  ];
  const fresh = newIn(l), list: First[] = [];
  // the level where machines begin to wear
  if (!s.calm && LEVELS.find((v) => v.wear)?.id === l.id) list.push({ text: 'Πάρε έναν επιστάτη για τα μηχανήματα', ok: hasStaff(s, 'handyman'), act: 'tray:staff' });
  for (const t of fresh.rooms.filter((r) => r !== 'research').slice(0, 3)) list.push({ text: `Χτίσε: ${ROOMS[t].name}`, ok: room(t), act: `room:${t}` });
  if (fresh.rooms.includes('training')) list.push({ text: 'Στείλε κάποιον στη Σχολή', ok: s.people.some((p) => p.kind === 'staff' && (p.learned > 0 || p.activity === 'learning')), act: 'tray:staff' });
  if (fresh.rooms.includes('research')) {
    const lab = s.rooms.filter((r) => r.type === 'research');
    list.push({ text: `Χτίσε: ${ROOMS.research.name}`, ok: lab.length > 0, act: 'room:research' }, { text: 'Στείλε εκεί έναν γιατρό', ok: lab.some((r) => r.staffId !== null) || s.research.progress > 0 || l.research.some((r) => s.unlocked.includes(r)), act: 'tray:staff' });
  }
  if (l.research.length && LEVELS.find((v) => v.research.length)?.id === l.id) list.push({ text: 'Διάλεξε τι θα ψάξουν', ok: !!s.research?.current || l.research.some((r) => s.unlocked?.includes(r)), act: 'lab' });
  return list.slice(0, 6);
}
const FACE: Record<string, string> = { room: I.rooms, more: I.people, hire: I.staff, lab: I.idea, land: I.land };
/** the one thing that would help most now */
export const advicePanel = ({ btn }: Html, a: Advice): string => `<div class="bt-panel bt-advice"><small>Τι να κάνω τώρα</small>${btn('advice', `${FACE[a.key.split(':')[0]] ?? I.items}<span>${a.text}${a.save ? `<small>Μάζεψε ${euro(a.save)}</small>` : ''}</span>`)}</div>`;
export function firstPanel({ btn }: Html, s: GameState, folded: boolean): string {
  const list = firstSteps(s); if (!list.length) return '';
  const next = list.findIndex((v) => !v.ok), l = levelOf(s)!, done = list.filter((v) => v.ok).length, tips = l.id === ENDLESS ? [] : newIn(l).happenings;
  return `<div class="bt-panel bt-first">${btn('foldfirst', `<b>${l.lesson || l.id === 1 || l.id === ENDLESS ? 'Τα πρώτα βήματα' : 'Καινούρια εδώ'}</b><small>${done}/${list.length}</small><i class="bt-fold">${I.next}</i>`, { cls: 'bt-foldhead', x: ` aria-expanded="${!folded}"`, label: `Πρώτα βήματα: ${done} από ${list.length}` })}
    ${folded ? '' : `<ol>${list.map(({ text, ok }, i) => `<li>${btn(`first:${i}`, `<i>${ok ? I.ok : i + 1}</i><span>${text}</span>`, { cls: ok ? 'done' : i === next ? 'now' : '', off: ok, label: `${text}${ok ? ', έγινε' : ''}` })}</li>`).join('')}</ol>${tips.length && !s.calm ? `<p class="bt-firsttip">${TIP[tips[0]]}</p>` : ''}`}</div>`;
}
