/** What to build next, one thing at a time and the most urgent first. Words and rules only, without the page, so that the tests can ask it too. Every advice names the tool that does it (an `act` of index.ts). */
import { GROW, HIRE, ITEMS, ROOMS, WEAR, roomPrice, wearsOut } from '../core/catalog.ts';
import { grown } from '../core/layout.ts';
import { levelOf } from '../core/levels.ts';
import type { GameState, Illness, RoomType, StaffRole } from '../core/types.ts';

export interface Advice { key: string; act: string; text: string; /** euros it takes, when they are not there yet */ save?: number }
const ALL = Object.keys(ROOMS) as RoomType[], WHO: Record<StaffRole, string> = { doctor: 'έναν γιατρό', nurse: 'μια νοσοκόμα', receptionist: 'ρεσεψιονίστ', handyman: 'έναν επιστάτη' };
/** people in a line, per room, before one more of them is worth it; once said it stays until the line is short again */
export const LONG = 5, SHORT = 3;
/** share of the building taken by rooms from which it counts as full */
const FULL = 0.6;
/** the smallest room of this kind with what it cannot do without */
export const least = (t: RoomType): number => roomPrice(t, { x: 0, z: 0, w: ROOMS[t].min[0], d: ROOMS[t].min[1] }, ROOMS[t].required.map((type) => ({ type })));

/** `last` = key of the advice on the screen, so that it does not come and go with every patient */
export function advice(s: GameState, last = ''): Advice | null {
  const open = (t: RoomType): boolean => !s.unlocked || s.unlocked.includes(t), rooms = (t: RoomType) => s.rooms.filter((r) => r.type === t), has = (t: RoomType): boolean => s.rooms.some((r) => r.type === t);
  const staff = s.people.filter((p) => p.kind === 'staff' && p.activity !== 'leaving'), crew = (r: StaffRole): number => staff.filter((p) => p.role === r).length, sick = s.people.filter((p) => p.kind === 'patient' && p.activity !== 'leaving');
  const can = (n: number): boolean => s.money === null || s.money >= n, build = (t: RoomType, text = `Χτίσε: ${ROOMS[t].name}`): Advice => ({ key: `room:${t}`, act: `room:${t}`, text });
  const wants = (n: number, a: Advice): Advice => (can(n) ? a : { ...a, save: n });
  // ---- without these nobody gets well
  if (!s.desks.length) return { key: 'desk', act: 'take:reception_desk', text: 'Βάλε μια ρεσεψιόν στον διάδρομο' };
  if (!has('gp') && open('gp')) return build('gp', 'Χτίσε ένα ιατρείο. Εκεί πάνε όλοι πρώτα!');
  const cures = ALL.filter((t) => ROOMS[t].stage === 'treat' && open(t));
  for (const p of sick) {
    const all = p.stage === 'treat' ? ALL.filter((t) => ROOMS[t].cures.includes(p.look as Illness)) : p.stage === 'scan' ? ['scanner' as const] : []; if (!all.length || all.some(has)) continue;
    const t = all.find(open); if (t) return wants(least(t), build(t, `Χτίσε: ${ROOMS[t].name}. Κάποιοι περιμένουν!`));
    if (levelOf(s)?.research.some((r) => all.includes(r))) return has('research') || !open('research') ? { key: 'lab', act: 'lab', text: 'Κάποιος έχει άγνωστη αρρώστια. Διάλεξε τι θα ψάξει το εργαστήριο' } : wants(least('research'), build('research', `Χτίσε: ${ROOMS.research.name}. Θα βρει μια καινούρια θεραπεία!`));
  }
  if (cures.length && !cures.some(has)) return build(cures[0], `Χτίσε: ${ROOMS[cures[0]].name}. Εκεί γίνονται καλά!`);
  // ---- lines: first somebody for the empty rooms, then one more room
  const posts = (r: StaffRole): number => (r === 'receptionist' ? s.desks.length : s.rooms.filter((v) => ROOMS[v.type].staff === r).length);
  for (const v of [...s.desks.map((d) => ({ role: 'receptionist' as StaffRole, d })), ...s.rooms.filter((r) => ROOMS[r.type].staff).map((d) => ({ role: ROOMS[d.type].staff!, d }))])
    if (v.d.staffId === null && v.d.queue.length > 1 && crew(v.role) < posts(v.role)) return wants(HIRE[v.role].price, { key: `hire:${v.role}`, act: 'tray:staff', text: `Περιμένουν, και δεν είναι κανείς εκεί. Πάρε ${WHO[v.role]}!` });
  const { building: B } = s.map, full = s.rooms.reduce((n, r) => n + r.rect.w * r.rect.d, 0) > B.w * B.d * FULL, land = (text: string): Advice | null => { const side = (['e', 's'] as const).find((q) => grown(s.map, q)); return side ? wants((side === 'e' ? B.d : B.w) * GROW.step * GROW.price, { key: 'land', act: 'tray:land', text }) : null; };
  let worst: RoomType | null = null, most = 0;
  for (const t of ALL) { const all = rooms(t).filter((r) => !r.broken), n = all.reduce((k, r) => k + r.queue.length, 0) / (all.length || 1); if (ROOMS[t].stage !== 'support' && open(t) && n >= (last === `more:${t}` || last === 'land' ? SHORT : LONG) && n > most) { most = n; worst = t; } }
  const line = s.desks.reduce((n, d) => n + d.queue.length, 0) / s.desks.length;
  if (line >= (last === 'more:desk' ? SHORT : LONG) && line > most) return wants(ITEMS.reception_desk.price, { key: 'more:desk', act: 'take:reception_desk', text: 'Μεγάλη ουρά στη ρεσεψιόν. Βάλε άλλη μία!' });
  if (worst) return (full ? land('Μεγάλες ουρές και λίγος χώρος. Μεγάλωσε το νοσοκομείο!') : null) ?? wants(least(worst) + HIRE[ROOMS[worst].staff!].price, { key: `more:${worst}`, act: `room:${worst}`, text: `Μεγάλη ουρά: ${ROOMS[worst].name}. Χτίσε άλλο ένα και πάρε ${WHO[ROOMS[worst].staff!]}!` });
  // ---- what makes the day easier, when there is money for it
  const machines = s.rooms.filter((r) => wearsOut(r.type));
  if (!s.calm && !crew('handyman') && machines.some((r) => r.broken || r.wear > WEAR.repairAt)) return wants(HIRE.handyman.price, { key: 'hire:handyman', act: 'tray:staff', text: 'Τα μηχανήματα κουράστηκαν. Πάρε έναν επιστάτη!' });
  if (open('toilet') && !has('toilet') && sick.length >= 4 && can(least('toilet'))) return build('toilet', 'Κάποιοι ψάχνουν τουαλέτες. Χτίσε μερικές!');
  if (open('staffroom') && !has('staffroom') && staff.some((p) => p.energy < 0.5) && can(least('staffroom'))) return build('staffroom', 'Κουράζονται οι γιατροί και οι νοσοκόμες. Χτίσε ένα δωμάτιο ξεκούρασης!');
  const item = (t: 'bench' | 'water_cooler', text: string): Advice | null => (s.items.some((i) => i.type === t) || !can(ITEMS[t].price + 300) ? null : { key: t, act: `take:${t}`, text });
  if (sick.length >= 4) { const a = item('bench', 'Περιμένουν όρθιοι. Βάλε έναν πάγκο για να κάθονται!') ?? item('water_cooler', 'Βάλε έναν ψύκτη νερού για όσους περιμένουν'); if (a) return a; }
  if (levelOf(s)?.research.some((r) => !open(r)) && open('research') && !has('research') && can(least('research'))) return build('research', `Χτίσε: ${ROOMS.research.name}. Θα βρει καινούρια δωμάτια!`);
  if (full && can(GROW.step * Math.max(B.w, B.d) * GROW.price)) { const a = land('Το νοσοκομείο γέμισε. Μεγάλωσε τον χώρο!'); if (a) return a; }
  const fresh = [...cures, ...(open('training') ? ['training' as const] : [])].filter((t) => !has(t)).sort((a, b) => least(a) - least(b))[0];
  return fresh && !full && s.money !== null && can(least(fresh) + 2000) ? build(fresh, `Έχεις αρκετά χρήματα. Χτίσε κάτι καινούριο: ${ROOMS[fresh].name}!`) : null;
}
