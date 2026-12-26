import { must, type Sim } from './helpers.ts';
import { ROOMS } from '../src/core/catalog.ts';
import { levelOf } from '../src/core/levels.ts';
import { TICKS_PER_SECOND } from '../src/core/types.ts';
import type { Command, Door, Rect, RoomType, StaffRole } from '../src/core/types.ts';

/** Where the scripted players build: small rooms along the walls, the reception in the middle facing the entrance. */
const PLOTS: Record<string, [RoomType, Rect, Door]> = {
  gp1: ['gp', { x: 6, z: 6, w: 10, d: 8 }, { side: 's', at: 10 }], deflation: ['deflation', { x: 18, z: 6, w: 10, d: 8 }, { side: 's', at: 22 }],
  pharmacy: ['pharmacy', { x: 30, z: 6, w: 10, d: 8 }, { side: 's', at: 34 }], gp2: ['gp', { x: 6, z: 18, w: 10, d: 8 }, { side: 'e', at: 20 }],
  gp3: ['gp', { x: 34, z: 18, w: 8, d: 8 }, { side: 'w', at: 20 }],
};
interface Wish { cost: number; go(): void }
const all = (s: Sim, cs: Command[]): Wish => ({ cost: cs.reduce((n, c) => n + s.cost(c), 0), go: () => cs.forEach((c) => must(s, c)) });
const room = (s: Sim, plot: string, role: StaffRole): Wish => { const [type, rect, door] = PLOTS[plot]; return all(s, [{ type: 'buildRoom', room: type, rect, door, items: s.autoFurnish(type, rect, door)! }, { type: 'hire', role }]); };
const put = (s: Sim, type: 'reception_desk' | 'bench', x: number, z: number): Command => ({ type: 'placeItem', item: { type, x, z, rot: 0 }, roomId: null });
const opening = (s: Sim, treat: 'deflation' | 'pharmacy') => [() => all(s, [put(s, 'reception_desk', 26, 20), { type: 'hire', role: 'receptionist' }]), () => room(s, 'gp1', 'doctor'), () => room(s, treat, 'nurse')];

/** One thing every 40 s until the doors open, then a look round every 20 s: what is missing, and where do people wait? Keeps a little money back. */
export function sensible(s: Sim, first: 'deflation' | 'pharmacy' = 'deflation'): () => void {
  const start = opening(s, first), then = [
    () => room(s, first === 'deflation' ? 'pharmacy' : 'deflation', 'nurse'),
    () => all(s, [put(s, 'bench', 12, 15), put(s, 'bench', 24, 15)]),
    () => (s.state.rooms.some((r) => r.type === 'gp' && r.queue.length > 2) ? room(s, 'gp2', 'doctor') : null),
    () => (s.state.rooms.filter((r) => r.type === 'gp').every((r) => r.queue.length > 3) ? room(s, 'gp3', 'doctor') : null)];
  return () => {
    const t = s.state.tick / TICKS_PER_SECOND;
    if (start.length) { if (t % 40 === 0 && t) start.shift()!().go(); return; }
    if (t % 20 !== 0 || !then.length) return;
    const w = then[0]();
    if (w && s.state.money! >= w.cost + 300) { w.go(); then.shift(); }
  };
}
/** One of each, and never looks back. */
export function careless(s: Sim, treat: 'deflation' | 'pharmacy' = 'deflation'): () => void {
  const start = opening(s, treat);
  return () => { if (start.length && s.state.tick % 400 === 0 && s.state.tick) start.shift()!().go(); };
}

// ---------------------------------------------------------------- levels 2 to 6

type Spot = [Rect, Door];
const at = (x: number, z: number, w: number, d: number, side: Door['side'], a: number): Spot => [{ x, z, w, d }, { side, at: a }];
/** Building sites on the default map and on the big one, best first; the last one is narrow, for toilets. */
const SITES: Spot[] = [at(14, 6, 8, 8, 's', 16), at(22, 6, 8, 8, 's', 24), at(30, 6, 8, 8, 's', 32), at(6, 6, 8, 8, 's', 10), at(34, 18, 8, 6, 'w', 20), at(6, 18, 8, 6, 'e', 20), at(14, 28, 8, 6, 'n', 16), at(34, 28, 8, 6, 'n', 36), at(6, 28, 8, 6, 'n', 10), at(38, 6, 4, 8, 's', 38)];
const BIG: Spot[] = [at(22, 6, 8, 8, 's', 24), at(30, 6, 8, 8, 's', 32), at(14, 6, 8, 8, 's', 16), at(38, 6, 8, 8, 's', 40), at(6, 6, 8, 8, 's', 10), at(34, 18, 8, 6, 's', 36), at(14, 18, 8, 6, 's', 18), at(42, 18, 8, 6, 's', 44), at(6, 18, 8, 6, 's', 10), at(34, 30, 8, 8, 'n', 36), at(14, 30, 8, 8, 'n', 18), at(42, 30, 8, 8, 'n', 44), at(6, 30, 8, 8, 'n', 10), at(46, 6, 4, 8, 's', 46)];
const deskAt = (s: Sim): [number, number] => (s.state.map.w > 50 ? [26, 24] : [22, 20]);
/** Free site for a room: the narrow one is for the toilet. */
function site(s: Sim, type: RoomType): Command | null {
  const all = s.state.map.w > 50 ? BIG : SITES, free = all.filter(([r]) => !s.state.rooms.some((q) => q.rect.x === r.x && q.rect.z === r.z)), one = type === 'toilet' ? free.at(-1) : free.find(([r]) => r.w > 4);
  if (!one) return null;
  const items = s.autoFurnish(type, ...one);
  return items && { type: 'buildRoom', room: type, rect: one[0], door: one[1], items };
}
/** Every kind of room, two more surgeries, and more than enough staff. */
export function complete(s: Sim) {
  must(s, put(s, 'reception_desk', ...deskAt(s))); must(s, put(s, 'reception_desk', 20, 25)); must(s, put(s, 'bench', 23, 15)); must(s, put(s, 'bench', 31, 15)); must(s, put(s, 'bench', 35, 26));
  for (const t of ['gp', 'gp', 'gp', ...Object.keys(ROOMS).filter((q) => q !== 'gp')] as RoomType[]) must(s, site(s, t)!);
  for (const [role, n] of [['doctor', 7], ['nurse', 7], ['receptionist', 2], ['handyman', 3]] as const) for (let k = 0; k < n; k++) must(s, { type: 'hire', role });
}
/** A child who looks round every 20 s, sees the most pressing thing and does it if there is money, keeping a little back. */
export function thinking(s: Sim, every = 20): () => void {
  const L = levelOf(s.state)!, open = (t: RoomType) => s.state.unlocked.includes(t), have = (t: RoomType) => s.state.rooms.filter((r) => r.type === t), staff = (r: StaffRole) => s.state.people.filter((p) => p.role === r && p.activity !== 'leaving').length;
  const BENCHES: [number, number][] = s.state.map.w > 50 ? [[24, 15], [34, 15], [16, 15]] : [[24, 15], [16, 15], [32, 15]];
  const build = (t: RoomType): Command[] | null => {
    const c = site(s, t), role = ROOMS[t].staff;
    return c && (role ? [c, { type: 'hire', role }] : [c]);
  };
  const wish = (): Command[] | null => {
    const { rooms, people, desks } = s.state, waiting = people.filter((p) => p.kind === 'patient');
    if (!desks.length) return [put(s, 'reception_desk', ...deskAt(s)), { type: 'hire', role: 'receptionist' }];
    for (const t of ['gp', 'deflation', 'pharmacy'] as const) if (!have(t).length) return build(t);
    // somebody walks about with a question: build what helps most of them
    const lost = waiting.filter((p) => p.roomId === null && p.deskId === null && (p.stage === 'treat' || p.stage === 'scan'));
    const best = s.state.unlocked.map((t) => [t, lost.filter((p) => (p.stage === 'scan' ? t === 'scanner' : ROOMS[t].cures.includes(p.look))).length] as const).filter(([t]) => !have(t).length).sort((a, b) => b[1] - a[1])[0];
    if (best?.[1]) return build(best[0]);
    if (L.wear && !staff('handyman')) return [{ type: 'hire', role: 'handyman' }];
    if (rooms.some((r) => r.type === 'gp' && r.queue.length > 2) && have('gp').every((r) => r.queue.length > 1) && have('gp').length < 3) return build('gp');
    const empty = rooms.find((r) => r.staffId === null && !r.broken && ROOMS[r.type].staff && r.queue.length > 2);
    if (empty) return [{ type: 'hire', role: ROOMS[empty.type].staff! }];
    if (open('toilet') && !have('toilet').length && s.state.stats.cured > 12) return build('toilet');
    const bench = s.state.items.filter((i) => i.type === 'bench').length;
    if (bench < 3 && s.state.stats.cured > 8 * bench + 4) return [put(s, 'bench', ...BENCHES[bench])];
    if (open('staffroom') && !have('staffroom').length && people.some((p) => p.energy < 0.4)) return build('staffroom');
    if (open('research') && !have('research').length && s.state.stats.cured > 20) return build('research');
    if (open('scanner') && !have('scanner').length && s.state.stats.cured > 25) return build('scanner');
    for (const t of s.state.unlocked) if (ROOMS[t].stage === 'treat' && !have(t).length && s.state.stats.cured > 20) return build(t);
    if (open('training') && !have('training').length && s.state.stats.cured > 40) return build('training');
    return null;
  };
  return () => {
    const t = s.state.tick / TICKS_PER_SECOND, working = s.state.rooms.length > 2;
    if (!t || t % (working ? every : 40)) return;
    if (s.state.happening?.phase === 'offered') must(s, { type: 'answer', accept: true });
    const school = have('training')[0], pupil = school && !school.users.length && s.state.people.find((p) => p.kind === 'staff' && p.skill < 3 && p.activity === 'idle');
    if (pupil) must(s, { type: 'sendStaff', id: pupil.id, roomId: school.id });
    const w = wish();
    if (w && s.state.money! >= w.reduce((n, c) => n + s.cost(c), 0) + (working ? 300 : 0)) w.forEach((c) => must(s, c));
  };
}
/** One of each at the start and a second treatment; never looks at the queues, the machines or the telephone. */
export function sleepy(s: Sim): () => void {
  const start: (() => void)[] = [() => { must(s, put(s, 'reception_desk', ...deskAt(s))); must(s, { type: 'hire', role: 'receptionist' }); }, ...(['gp', 'deflation', 'pharmacy'] as const).map((t) => () => { must(s, site(s, t)!); must(s, { type: 'hire', role: ROOMS[t].staff! }); })];
  return () => { if (start.length && s.state.tick % 400 === 0 && s.state.tick) start.shift()!(); };
}
