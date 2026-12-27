import assert from 'node:assert/strict';
import test from 'node:test';
import { R, createSim, doors, empty, invariants, rng, watch } from './helpers.ts';
import { ITEMS, ROOMS } from '../src/core/catalog.ts';
import { complete } from './players.ts';
import { bigMap, loadSim } from '../src/core/index.ts';
import type { Command, ItemType, RoomType, Rot, StaffRole } from '../src/core/types.ts';

const TYPES = Object.keys(ITEMS) as ItemType[];
const ROLES: StaffRole[] = ['doctor', 'nurse', 'receptionist', 'handyman'], KINDS = Object.keys(ROOMS) as RoomType[], CORE: RoomType[] = ['gp', 'deflation', 'pharmacy', 'staffroom', 'toilet'];
/** A random word to the staff, the queues or the lab. */
function order(s: ReturnType<typeof createSim>, r: (n: number) => number): Command | null {
  const { rooms, desks, people, map: { building: B } } = s.state, staff = people.filter((p) => p.kind === 'staff'), p = staff[r(staff.length || 1)], all = [...rooms.map((q) => q.id), ...desks.map((q) => q.itemId)], room = all[r(all.length || 1)] ?? 0;
  switch (r(9)) {
    case 0: case 1: return p ? { type: 'dropStaff', id: p.id, x: B.x - 1 + r((B.w + 2) * 10) / 10, z: B.z - 1 + r((B.d + 2) * 10) / 10 } : null;
    case 2: case 3: { const fits = rooms.filter((q) => q.type === 'staffroom' || q.type === 'training' || ROOMS[q.type].staff === p?.role || p?.role === 'handyman'); return p ? { type: 'sendStaff', id: p.id, roomId: r(4) && fits.length ? fits[r(fits.length)].id : room } : null; }
    case 4: case 5: { const q = [...rooms, ...desks].sort((a, b) => b.queue.length - a.queue.length)[r(3)]; return q?.queue.length ? { type: 'moveInQueue', stationId: 'itemId' in q ? q.itemId : q.id, personId: q.queue[r(q.queue.length)], to: r(q.queue.length + 2) } : null; }
    case 6: return { type: 'repair', roomId: room };
    case 7: return r(2) ? { type: 'research', room: KINDS[r(KINDS.length)] } : { type: 'setCalm', on: s.state.calm ? false : r(6) === 0 };
    default: return { type: 'answer', accept: r(4) > 0 };
  }
}
/** The same room with other walls, sometimes another door; what no longer fits is furnished anew. */
function reshape(s: ReturnType<typeof createSim>, r: (n: number) => number): Command | null {
  const q = s.state.rooms[r(s.state.rooms.length || 1)]; if (!q) return null;
  const a = q.rect, rect = [R(a.x, a.z, a.w + 2 * r(4) - 4, a.d + 2 * r(3) - 2), R(a.x + 2, a.z, a.w - 2, a.d), R(a.x - 2, a.z, a.w + 2, a.d), R(a.x, a.z - 2, a.w, a.d + 2), a][r(5)], all = doors(rect);
  const door = all.find((d) => d.side === q.door.side && d.at === q.door.at && r(4)) ?? all[r(all.length || 1)]; if (!door) return null;
  const items = s.state.items.filter((i) => i.roomId === q.id).map(({ type, x, z, rot }) => ({ type, x, z, rot })), fit = r(3) ? null : s.autoFurnish(q.type, rect, door);
  return { type: 'resizeRoom', id: q.id, rect, door, items: fit ?? items };
}
export const wild = (seed: number) => test(`builders gone wild, seed ${seed}`, () => {
  // every third one is a level, with money to burn
  const s = createSim(seed % 3 ? { seed } : { seed, level: seed % 2 ? 1 : 5, money: 200000 }), r = rng(seed * 999), count: Record<string, number> = {}, seen: Record<string, number> = {}, stuck = watch(s);
  for (let i = 0; i < 16; i++) s.do({ type: 'hire', role: ROLES[i % 4] });
  s.do({ type: 'setArrivalRate', perMinute: 40 });
  for (let k = 0; k < 1000; k++) {
    const pick = r(100); let plan: Command | null = null;
    if (pick < 22) {
      const rect = R(6 + 2 * r(16), 6 + 2 * r(12), 4 + 2 * r(5), 4 + 2 * r(4)), all = doors(rect), door = all[r(all.length)], room = r(2) ? CORE[r(CORE.length)] : KINDS[r(KINDS.length)];
      if (s.checkRect(room, rect).ok) { const items = s.autoFurnish(room, rect, door); if (items) plan = { type: 'buildRoom', room, rect, door, items }; }
    } else if (pick < 27 && s.state.rooms.length > 3) plan = { type: 'removeRoom', id: s.state.rooms[r(s.state.rooms.length)].id };
    else if (pick < 34) plan = { type: 'placeItem', item: { type: 'reception_desk', x: 6 + r(36), z: 6 + r(28), rot: r(4) as Rot }, roomId: null };
    else if (pick < 55) { const room = r(3) && s.state.rooms.length ? s.state.rooms[r(s.state.rooms.length)] : null, a = room ? room.rect : s.state.map.building; plan = { type: 'placeItem', item: { type: TYPES[r(TYPES.length)], x: a.x + r(a.w), z: a.z + r(a.d), rot: r(4) as Rot }, roomId: room ? room.id : null }; }
    else if (pick < 70 && s.state.items.length) { const i = s.state.items[r(s.state.items.length)]; plan = { type: 'moveItem', id: i.id, x: i.x + r(5) - 2, z: i.z + r(5) - 2, rot: r(4) as Rot }; }
    else if (pick < 76) plan = reshape(s, r);
    else if (pick < 80 && s.state.items.length) plan = { type: 'removeItem', id: s.state.items[r(s.state.items.length)].id };
    else if (pick < 88) { if (s.undo()) count.undo = (count.undo ?? 0) + 1; }
    else if (pick < 93) { if (s.redo()) count.redo = (count.redo ?? 0) + 1; }
    else if (pick < 95) { const n = s.state.people.filter((p) => p.kind === 'staff'); if (n.length > 4) plan = { type: 'fire', id: n[r(n.length)].id }; }
    else if (pick < 97) plan = { type: 'hire', role: ROLES[r(4)] };
    else if (pick === 97 && r(3) === 0) plan = { type: 'expand', side: r(2) ? 'e' : 's' };
    for (const c of [plan, r(3) ? null : order(s, r)]) if (c) {
      const said = s.check(c), did = s.do(c);
      assert.deepEqual(did, said, 'check and do disagree');
      const key = c.type + (did.ok ? '' : ':' + did.problem); count[key] = (count[key] ?? 0) + 1;
    }
    for (let t = r(14); t >= 0; t--) { s.tick(); invariants(s); stuck(); for (const p of s.state.people) seen[p.activity] = 1; for (const e of s.drainEvents()) seen[e.type === 'happening' ? `${e.kind} ${e.what}` : e.type] = (seen[e.type] ?? 0) + 1; }
    // things happen all the time here
    const i = s as unknown as { wait: number }; if (i.wait > 200) i.wait = 200;
    if (r(12) === 0) for (const q of s.state.rooms) if (q.wear > 0 && !q.broken) q.wear = Math.min(0.98, q.wear + 0.3);
    if (k % 250 === 0) { const text = s.save(); assert.equal(loadSim(text).save(), text); }
  }
  s.do({ type: 'setCalm', on: false }); empty(s, 9000);
  console.log(`seed ${seed}: ${s.state.tick} ticks ${JSON.stringify(s.state.stats)} ${JSON.stringify(s.debug)} ${JSON.stringify(count)} ${JSON.stringify(seen)}`);
  assert.equal(s.state.stats.arrived, s.state.stats.cured + s.state.stats.leftAngry);
  assert.equal(s.debug.repaired, 0);
});

/** A complete hospital where everything goes on at once, pestered with orders, removals and undo. */
export const pester = (seed: number) => test(`everything at once, seed ${seed}`, () => {
  const s = createSim({ seed, map: bigMap(), money: 500000 }), r = rng(seed * 777), stuck = watch(s), did: Record<string, number> = {}, seen: Record<string, number> = {}, during: Record<string, number> = {};
  complete(s); s.do({ type: 'setArrivalRate', perMinute: 22 });
  for (let k = 0; k < 900; k++) {
    const { rooms, items, people } = s.state, act = (c: Command | null) => { if (!c) return; const said = s.check(c), got = s.do(c); assert.deepEqual(got, said); const key = c.type + (got.ok ? '' : ':' + got.problem); did[key] = (did[key] ?? 0) + 1; };
    if (r(3) === 0) act(order(s, r));
    if (r(8) === 0) { const c = reshape(s, r); if (c && s.do(c).ok) { during.reshape = (during.reshape ?? 0) + 1; for (let t = r(30); t >= 0; t--) { s.tick(); invariants(s); } if (r(2)) s.undo(); } }
    if (s.state.happening?.phase === 'offered') act({ type: 'answer', accept: r(5) > 0 });
    // take something away from under somebody who is using it, look, and put it back
    if (r(9) === 0) {
      const busy = [...s.brains.values()].filter((b) => b.item !== null && b.st !== 'post' && b.st !== 'onSpot' && (b.st !== 'seat' || r(8) === 0)), b = busy[r(busy.length || 1)], it = b && items.find((i) => i.id === b.item), what = b?.st ?? '';
      const p = b && people.find((q) => q.id === b.id), way = r(4), n = s.state.rooms.length;
      if (it) {
        const c: Command = way === 0 && it.roomId !== null ? { type: 'removeRoom', id: it.roomId } : way === 1 && p!.kind === 'staff' ? { type: 'fire', id: p!.id } : way === 2 ? { type: 'moveItem', id: it.id, x: it.x + r(3) - 1, z: it.z + r(3) - 1, rot: it.rot } : { type: 'removeItem', id: it.id };
        if (s.do(c).ok) {
          during[`${c.type} ${what}`] = (during[`${c.type} ${what}`] ?? 0) + 1;
          for (let t = r(30); t >= 0; t--) { s.tick(); invariants(s); }
          if (c.type === 'fire') s.do({ type: 'hire', role: p!.role! }); else for (let t = 0; t < 50 && !s.undo(); t++) { s.tick(); invariants(s); }
          assert.equal(s.state.rooms.length, n, 'undo brings the room back');
        }
      }
    }
    for (let t = 5 + r(20); t >= 0; t--) { s.tick(); invariants(s); stuck(); for (const p of people) { seen[p.activity] = 1; if (p.thought) seen[p.thought] = 1; } for (const e of s.drainEvents()) { const n = e.type === 'happening' ? `${e.kind} ${e.what}` : e.type; seen[n] = (seen[n] ?? 0) + 1; } }
    const i = s as unknown as { wait: number }; if (i.wait > 300) i.wait = 300;
    if (r(6) === 0) { const q = rooms.filter((o) => o.patientId !== null && o.wear > 0), o = q[r(q.length || 1)]; if (o) o.wear = r(2) ? 0.98 : Math.min(0.98, o.wear + 0.4); }
    if (r(15) === 0) people[r(people.length)].energy = 0.2;
    if (k % 200 === 0) { const text = s.save(); assert.equal(loadSim(text).save(), text); }
  }
  s.do({ type: 'setCalm', on: true }); s.do({ type: 'setCalm', on: false }); (s as unknown as { wait: number }).wait = 1e9; s.do({ type: 'setArrivalRate', perMinute: 0 }); // nobody new, nothing new
  for (let t = 0; t < 9000; t++) { s.tick(); invariants(s); stuck(); }
  assert.equal(s.state.people.filter((p) => p.kind !== 'staff').length, 0);
  console.log(`seed ${seed}: ${JSON.stringify(s.state.stats)} ${JSON.stringify(s.debug)} ${JSON.stringify(did)} ${JSON.stringify(seen)} ${JSON.stringify(during)}`);
  assert.equal(s.debug.repaired, 0);
  for (const what of ['resting', 'learning', 'repairing', 'toilet', 'visiting', 'broke', 'repaired', 'trained', 'tired', 'emergency started', 'vip started', 'epidemic started']) assert.ok(seen[what], `never saw ${what}`);
});
