/** A careful player for any hospital level: works out by itself where rooms fit, and looks round every 20 s. */
import { must, type Sim } from './helpers.ts';
import { ILLNESSES, ROOMS } from '../src/core/catalog.ts';
import { goalOf, levelOf } from '../src/core/levels.ts';
import { TICKS_PER_SECOND } from '../src/core/types.ts';
import type { Command, Door, Illness, Rect, RoomType, StaffRole } from '../src/core/types.ts';

const cross = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d;
/** Rows of rooms with streets between them; the way from the entrance to the reception stays free. */
function sites(s: Sim): [Rect, Door][] {
  const B = s.state.map.building, at = s.state.map.entrance.at, low = B.d < 24, first = low ? 6 : 8, rows: [number, number, Door['side']][] = [[B.z, first, 's']];
  if (!low) for (let z = B.z + first + 4; z + 6 + 4 + 6 <= B.z + B.d; z += 10) rows.push([z, 6, 's']);
  if (!low) rows.push([B.z + B.d - 6, 6, 'n']);
  const hall: Rect = { x: at - 6, z: B.z + first + 1, w: 12, d: B.d }, out: [Rect, Door][] = [];
  for (const [z, d, side] of rows) for (let x = B.x; x + 8 <= B.x + B.w; x += 8) { const r = { x, z, w: 8, d }; if (!cross(r, hall)) out.push([r, { side, at: x + 2 }]); }
  return out.sort((a, b) => Math.abs(a[0].x + 4 - at) + a[0].z - Math.abs(b[0].x + 4 - at) - b[0].z);
}
export function manager(s: Sim, every = 20): () => void {
  const L = levelOf(s.state)!, goal = goalOf(s.state, L), B0 = s.state.map.building, deskZ = B0.d < 24 ? B0.z + 8 : B0.z + B0.d - 14;
  const open = (t: RoomType) => s.state.unlocked.includes(t), have = (t: RoomType) => s.state.rooms.filter((r) => r.type === t), staff = (r: StaffRole) => s.state.people.filter((p) => p.role === r && p.activity !== 'leaving');
  const cures = (t: RoomType) => L.illnesses.filter((l) => ROOMS[t].cures.includes(l)).length;
  const build = (t: RoomType): Command[] | null => {
    const role = ROOMS[t].staff;
    for (const [rect, door] of sites(s)) {
      if (s.state.rooms.some((q) => cross(q.rect, rect))) continue;
      const items = s.autoFurnish(t, rect, door), c = items && ({ type: 'buildRoom', room: t, rect, door, items } as Command); if (!c) continue;
      const k = s.check(c); if (k.ok || k.problem === 'noMoney') return role ? [c, { type: 'hire', role }] : [c];
    }
    for (const side of ['e', 's'] as const) { const k = s.check({ type: 'expand', side }); if (k.ok || k.problem === 'noMoney') return [{ type: 'expand', side }]; }
    return null;
  };
  const put = (type: 'bench' | 'water_cooler' | 'plant_big'): Command[] | null => { const B = s.state.map.building; for (let z = B.z; z < B.z + B.d; z++) for (let x = B.x; x < B.x + B.w; x++) { const c: Command = { type: 'placeItem', item: { type, x, z, rot: 0 }, roomId: null }; if (s.check(c).ok) return [c]; } return null; };
  const wish = (): Command[] | null => {
    const { rooms, people, desks, stats } = s.state, sick = people.filter((p) => p.kind === 'patient'), treats = s.state.unlocked.filter((t) => ROOMS[t].stage === 'treat').sort((a, b) => cures(b) - cures(a));
    const wanted = goal.kind === 'look' ? treats.find((t) => ROOMS[t].cures.includes(goal.look)) : undefined;
    if (!desks.length) return [{ type: 'placeItem', item: { type: 'reception_desk', x: s.state.map.entrance.at - 2, z: deskZ, rot: 0 }, roomId: null }, { type: 'hire', role: 'receptionist' }];
    if (!have('gp').length) return build('gp');
    if (!rooms.some((r) => ROOMS[r.type].stage === 'treat')) return build(wanted ?? treats[0]);
    if (wanted && !have(wanted).length) return build(wanted);
    if (goal.kind === 'build') for (const n of goal.what) { if (n.make === 'land' || n.make === 'desk') continue; if (n.make === 'bench' || n.make === 'water_cooler' || n.make === 'plant_big') { if (!s.state.items.some((i) => i.type === n.make && i.roomId === null)) return put(n.make); } else if (!have(n.make).length) return build(n.make); }
    if (L.wear && !s.state.calm && !staff('handyman').length) return [{ type: 'hire', role: 'handyman' }];
    if (open('research') && L.research.length && !have('research').length) return build('research');
    if (goal.kind === 'research') { const t = L.research.find((r) => open(r) && !have(r).length); if (t) return build(t); }
    const empty = rooms.find((r) => r.staffId === null && !r.broken && ROOMS[r.type].staff && r.queue.length > 2);
    if (empty && staff(ROOMS[empty.type].staff!).length < rooms.filter((r) => ROOMS[r.type].staff === ROOMS[empty.type].staff).length + 2) return [{ type: 'hire', role: ROOMS[empty.type].staff! }];
    const lost = sick.filter((p) => p.roomId === null && p.deskId === null && (p.stage === 'treat' || p.stage === 'scan'));
    const best = s.state.unlocked.map((t) => [t, lost.filter((p) => (p.stage === 'scan' ? t === 'scanner' : ROOMS[t].cures.includes(p.look))).length] as const).filter(([t]) => !have(t).length).sort((a, b) => b[1] - a[1])[0];
    if (best?.[1]) return build(best[0]);
    // the longest line gets a second room
    const busy = [...new Set(rooms.filter((r) => ROOMS[r.type].stage !== 'support').map((r) => r.type))].filter((t) => have(t).length < 4 && have(t).every((r) => r.queue.length > 1 && !r.broken) && have(t).some((r) => r.queue.length > 2)).sort((a, b) => have(b)[0].queue.length - have(a)[0].queue.length)[0];
    if (busy) return build(busy);
    if (goal.kind === 'trained') { if (!have('training').length) return build('training'); if (staff('doctor').length + staff('nurse').length < goal.n + 2) return [{ type: 'hire', role: staff('doctor').length > staff('nurse').length ? 'nurse' : 'doctor' }]; }
    if (goal.kind === 'money' && s.state.money! > goal.n * 0.45) return null; // now it only has to grow
    if (desks.length < 2 && desks[0].queue.length > 4) { const c: Command = { type: 'placeItem', item: { type: 'reception_desk', x: s.state.map.entrance.at + 4, z: deskZ, rot: 0 }, roomId: null }; if (s.check(c).ok) return [c, { type: 'hire', role: 'receptionist' }]; }
    if (open('toilet') && !have('toilet').length && stats.cured > 12) return build('toilet');
    if (s.state.items.filter((i) => i.type === 'bench').length < Math.min(4, stats.cured / 8)) return put('bench');
    if (open('staffroom') && !have('staffroom').length && people.some((p) => p.energy < 0.4)) return build('staffroom');
    const next = treats.find((t) => !have(t).length && cures(t) && stats.cured > 20); if (next) return build(next);
    if (open('scanner') && !have('scanner').length && stats.cured > 25) return build('scanner');
    if (L.wear && !s.state.calm && staff('handyman').length < 2 && rooms.length > 6) return [{ type: 'hire', role: 'handyman' }];
    if (open('training') && !have('training').length && stats.cured > 40) return build('training');
    return null;
  };
  return () => {
    const t = s.state.tick / TICKS_PER_SECOND, working = s.state.rooms.length > 2;
    if (!t || t % (working ? every : 40)) return;
    if (s.state.happening?.phase === 'offered') must(s, { type: 'answer', accept: true });
    if (!s.state.research.current) { const r = L.research.find((q) => !open(q)); if (r) s.do({ type: 'research', room: r }); }
    const school = have('training')[0], pupils = s.state.people.filter((p) => p.kind === 'staff' && p.skill < 3 && (p.role === 'doctor' || p.role === 'nurse' || goal.kind === 'trained')), pupil = school && (pupils.find((p) => p.activity === 'idle') ?? (goal.kind === 'trained' ? pupils.sort((a, b) => b.skill - a.skill).find((p) => p.roomId !== school.id) : undefined));
    if (pupil && !(goal.kind !== 'trained' && school.users.length)) s.do({ type: 'sendStaff', id: pupil.id, roomId: school.id });
    const w = wish();
    if (w && s.state.money! >= w.reduce((n, c) => n + s.cost(c), 0) + (working ? 300 : 0)) for (const c of w) must(s, c);
  };
}
export const names = (l: Illness[]): string => l.map((i) => ILLNESSES[i].name).join(', ');
