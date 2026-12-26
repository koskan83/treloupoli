import assert from 'node:assert/strict';
import { createSim, type Sim } from '../src/core/sim.ts';
import { ITEMS, ROOMS, wearsOut } from '../src/core/catalog.ts';
import { worldSpots } from '../src/core/layout.ts';
import type { Command, Door, Problem, Rect, RoomType, Rot, Side } from '../src/core/types.ts';

export { createSim };
export type { Sim };
export function rng(seed: number) {
  let a = seed | 0;
  return (n: number) => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n); };
}
export function must(s: Sim, c: Command) { const r = s.do(c); assert.ok(r.ok, `${JSON.stringify(c)} -> ${JSON.stringify(r)}`); }
/** check and do must agree, and a refusal must change nothing. */
export function refuse(s: Sim, c: Command, problem: Problem) {
  const before = s.save(), r = s.check(c);
  assert.equal(r.ok ? 'ok' : r.problem, problem, JSON.stringify(c));
  assert.deepEqual(s.do(c), r);
  assert.equal(s.save(), before, 'refused command changed the state');
  return r as Extract<typeof r, { ok: false }>;
}
export function build(s: Sim, room: RoomType, rect: Rect, door: Door) {
  const items = s.autoFurnish(room, rect, door)!;
  assert.ok(items, 'no furniture');
  must(s, { type: 'buildRoom', room, rect, door, items });
  return s.state.rooms[s.state.rooms.length - 1];
}
/** Reception desk with somebody at it. */
export function reception(s: Sim, x = 26, z = 22, rot: Rot = 0) {
  must(s, { type: 'placeItem', item: { type: 'reception_desk', x, z, rot }, roomId: null });
  must(s, { type: 'hire', role: 'receptionist' });
  return s.state.desks[s.state.desks.length - 1];
}
export const R = (x: number, z: number, w: number, d: number): Rect => ({ x, z, w, d });
export function doors(r: Rect): Door[] {
  const out: Door[] = [];
  for (const side of ['n', 'e', 's', 'w'] as Side[]) { const [a, l] = side === 'n' || side === 's' ? [r.x, r.w] : [r.z, r.d]; for (let at = a; at < a + l; at += 2) out.push({ side, at }); }
  return out;
}

/** Everything that must hold after every single tick. */
export function invariants(s: Sim) {
  const g = s.grid, seats = new Set<string>(), t = s.state.tick;
  for (const p of s.state.people) {
    const b = s.brains.get(p.id)!, who = () => `tick ${t} person ${p.id} ${b.st}/${b.mode} (${p.px.toFixed(2)},${p.pz.toFixed(2)})->(${p.x.toFixed(2)},${p.z.toFixed(2)})`;
    if (!(Number.isFinite(p.x + p.y + p.z + p.yaw))) assert.fail(`not finite: ${who()}`);
    if (Math.hypot(p.x - p.px, p.z - p.pz) > 0.35) assert.fail(`jump: ${who()}`);
    if (Math.abs(p.y - p.py) > 0.16) assert.fail(`y jump: ${who()}`);
    if (Math.abs(p.yaw - p.pyaw) > Math.PI + 1e-6) assert.fail(`yaw the long way: ${who()}`);
    if (crosses(s, p.px, p.pz, p.x, p.z)) assert.fail(`through a wall: ${who()}`);
    if (!b.at && b.mode !== 'slide') {
      if (!g.clear(p.x, p.z, 0.349)) assert.fail(`inside wall or item: ${who()}`);
      if (p.y !== 0) assert.fail(`floating: ${who()}`);
    }
    if (b.at) {
      const i = s.state.items.find((q) => q.id === b.item)!;
      if (!i) assert.fail(`sits on nothing: ${who()}`);
      const w = worldSpots(i)[b.spot];
      if (Math.abs(p.x - w.x) + Math.abs(p.z - w.z) + Math.abs(p.y - w.y) > 1e-9) assert.fail(`off the spot: ${who()}`);
      if (Math.abs(Math.sin((p.yaw - w.yaw) / 2)) > 1e-6) assert.fail(`wrong heading: ${who()}`);
      if ((p.activity === 'treated' || p.activity === 'sitting') && p.clip !== ITEMS[i.type].spots[b.spot].clip) assert.fail(`wrong clip ${p.clip}: ${who()}`);
    }
    if (b.item !== null) { const k = `${b.item}/${b.spot}`; if (seats.has(k)) assert.fail(`spot shared: ${who()}`); seats.add(k); }
  }
  const { rooms, desks, items, people, reputation, money } = s.state, who = new Map(people.map((p) => [p.id, p]));
  if (desks.length !== items.filter((i) => i.type === 'reception_desk').length || desks.some((q) => items.find((i) => i.id === q.itemId)?.type !== 'reception_desk')) assert.fail(`tick ${t}: desks and items differ`);
  if (!(reputation >= 0 && reputation <= 100) || (money !== null && !(Number.isInteger(money) && money >= 0))) assert.fail(`tick ${t}: reputation ${reputation}, money ${money}`);
  const booked = new Set<number>(), fixing = new Set<number>();
  const support = (r: (typeof rooms)[0]) => {
    for (const id of r.users) {
      const p = who.get(id)!;
      if (!p || p.roomId !== r.id || booked.has(id)) assert.fail(`tick ${t}: ${r.type} is not used by ${id}`);
      booked.add(id);
      if ((r.type === 'toilet') !== (p.kind === 'patient') || !['toilet', 'staffroom', 'training'].includes(r.type)) assert.fail(`tick ${t}: ${p.look} uses ${r.type}`);
    }
    if (r.users.filter((id) => s.brains.get(id)!.mode !== 'slide').length > items.filter((i) => i.roomId === r.id).reduce((n, i) => n + ITEMS[i.type].spots.length, 0)) assert.fail(`tick ${t}: ${r.type} is too full`);
    if (!(r.wear >= 0 && r.wear <= 1) || (r.broken && r.wear !== 1) || (!wearsOut(r.type) && r.wear)) assert.fail(`tick ${t}: wear ${r.wear} ${r.broken} in ${r.type}`);
    if (r.broken && (r.staffId !== null || r.patientId !== null)) assert.fail(`tick ${t}: a broken ${r.type} at work`);
  };
  const h = s.state.happening;
  if (h && (h.done > h.need || t > h.until || s.state.calm)) assert.fail(`tick ${t}: ${JSON.stringify(h)}`);
  if (!h && people.some((p) => p.urgent)) assert.fail(`tick ${t}: urgent for nothing`);
  if (s.state.repairs?.some((id) => !rooms.some((r) => r.id === id))) assert.fail(`tick ${t}: repair of nothing`);
  for (const r of [...rooms, ...desks]) {
    const desk = 'itemId' in r, id0 = desk ? r.itemId : r.id, mine = (id: number) => { const p = who.get(id); return !!p && (desk ? p.deskId === id0 && p.roomId === null : p.roomId === id0 && p.deskId === null); };
    for (const id of [...r.queue, ...(r.patientId === null ? [] : [r.patientId]), ...(r.staffId === null ? [] : [r.staffId])]) {
      if (!mine(id)) assert.fail(`tick ${t}: ${id0} holds ${id}`);
      if (booked.has(id)) assert.fail(`tick ${t}: ${id} is in two places`); booked.add(id);
    }
    for (const id of r.queue) { const p = who.get(id)!; if (desk ? p.stage !== 'register' : p.stage !== ROOMS[r.type].stage || (p.stage === 'treat' && !ROOMS[r.type].cures.includes(p.look))) assert.fail(`tick ${t}: ${id} (${p.stage}, ${p.look}) queues at the wrong place ${id0}`); }
    if (!desk) support(r);
    if (r.staffId !== null && who.get(r.staffId)!.role !== (desk ? 'receptionist' : ROOMS[r.type].staff)) assert.fail(`tick ${t}: wrong staff at ${id0}`);
  }
  for (const p of people) {
    if (!(p.energy >= 0 && p.energy <= 1 && p.learned >= 0 && p.learned < 1 && p.patience >= 0 && p.patience <= 1)) assert.fail(`tick ${t}: ${JSON.stringify(p)}`);
    const st = stOf(s, p.id), act = ({ rest: 'resting', learn: 'learning', fix: 'repairing', loo: 'toilet', toLoo: 'toilet', look: 'visiting', post: 'working' } as Record<string, string>)[s.brains.get(p.id)!.st];
    if (act && s.brains.get(p.id)!.mode !== 'slide' && p.activity !== act) assert.fail(`tick ${t}: ${p.id} ${st} shows ${p.activity}`);
    if (['toFix', 'fix'].includes(st)) { if (p.role !== 'handyman' || p.roomId === null || fixing.has(p.roomId)) assert.fail(`tick ${t}: two repair ${p.roomId}`); fixing.add(p.roomId!); }
    if ((p.kind === 'patient') !== (p.stage !== null)) assert.fail(`tick ${t}: stage of ${p.id}`);
    if ((p.roomId !== null || p.deskId !== null) && !booked.has(p.id) && p.kind !== 'vip' && !['toJob', 'toFix', 'fix'].includes(stOf(s, p.id))) assert.fail(`tick ${t}: ${p.id} thinks it belongs somewhere`);
  }
}
export const stOf = (s: Sim, id: number): string => { const b = s.brains.get(id)!; return b.slide ? b.slide.next : b.st; };
/** Fails when somebody is under way, or busy with something short, for far too long. Call once a tick. */
export function watch(s: Sim) {
  const since = new Map<number, [string, number]>();
  return () => {
    for (const p of s.state.people) {
      const st = stOf(s, p.id), was = since.get(p.id);
      if (!was || was[0] !== st) { since.set(p.id, [st, s.state.tick]); continue; }
      if (s.state.tick - was[1] > (st === 'learn' ? 2500 : 1800) && !['idle', 'post', 'line', 'lost', 'seat', 'onSpot'].includes(st)) assert.fail(`tick ${s.state.tick}: ${p.look} ${p.id} is stuck in ${st}: ${JSON.stringify(s.brains.get(p.id))}`);
    }
  };
}
/** Only the rooms of the first level, as it was before there was more. */
export function small(s: Sim) { s.state.unlocked = ['gp', 'deflation', 'pharmacy']; return s; }
/** Exact test, independent of Grid.los: does the segment cross a wall edge? */
function crosses(s: Sim, ax: number, az: number, bx: number, bz: number) {
  const g = s.grid, n = g.w + 1, x0 = Math.floor(ax), x1 = Math.floor(bx), z0 = Math.floor(az), z1 = Math.floor(bz);
  if (x0 !== x1) { const x = Math.max(x0, x1), z = az + (bz - az) * (x - ax) / (bx - ax); if (g.wallW[Math.floor(z) * n + x]) return true; }
  if (z0 !== z1) { const z = Math.max(z0, z1), x = ax + (bx - ax) * (z - az) / (bz - az); if (g.wallN[z * n + Math.floor(x)]) return true; }
  return false;
}
export function run(s: Sim, ticks: number, each?: () => void) { for (let i = 0; i < ticks; i++) { s.tick(); invariants(s); each?.(); } }
export const patients = (s: Sim) => s.state.people.filter((p) => p.kind === 'patient').length;
/** Nobody new comes; run until the last patient has gone. */
export function empty(s: Sim, max = 6000) {
  s.do({ type: 'setArrivalRate', perMinute: 0 });
  for (let i = 0; i < max && patients(s); i++) { s.tick(); invariants(s); }
  assert.equal(patients(s), 0, `still here: ${JSON.stringify(s.state.people.filter((p) => p.kind === 'patient').map((p) => s.brains.get(p.id)))}`);
}
