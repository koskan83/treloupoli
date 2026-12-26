import assert from 'node:assert/strict';
import test from 'node:test';
import { R, build, createSim, empty, invariants, must, reception, refuse, run, stOf, watch, type Sim } from './helpers.ts';
import { complete, sleepy, thinking } from './players.ts';
import { ALL_ILLNESSES, HELP_UP_TO, ROOMS, WEAR, helpFor, wearsOut } from '../src/core/catalog.ts';
import { bigMap, demoLayout, loadSim } from '../src/core/index.ts';
import { LEVELS } from '../src/core/levels.ts';
import type { Command, HappeningKind, Illness, Person, Room, RoomType, SimEvent, StaffRole } from '../src/core/types.ts';

type Inside = { wait: number; turn: number };
/** No happenings, unless the test wants them. */
const quiet = (s: Sim) => { (s as unknown as Inside).wait = 1e9; return s; };
const full = (seed: number, rate = 10) => { const s = quiet(createSim({ seed, map: bigMap() })); complete(s); must(s, { type: 'setArrivalRate', perMinute: rate }); return s; };
const room = (s: Sim, t: RoomType) => s.state.rooms.find((r) => r.type === t)!;
const byRole = (s: Sim, role: StaffRole) => s.state.people.filter((p) => p.role === role);
const until = (s: Sim, what: string, ok: () => boolean, max = 4000) => { for (let t = 0; t < max; t++) { if (ok()) return; s.tick(); invariants(s); } assert.fail(`never: ${what}`); };
const begin = (s: Sim, kind: HappeningKind) => { const i = s as unknown as Inside; i.wait = 1; i.turn = ['emergency', 'vip', 'epidemic'].indexOf(kind) - 1; until(s, kind, () => s.state.happening?.kind === kind, 200); return s.state.happening!; };

test('twelve illnesses: all cured, each in a room for it, with the right thoughts and activities', () => {
  const s = full(3, 7), stuck = watch(s), seen = new Set<string>(), used = new Map<string, Set<RoomType>>();
  run(s, 15000, () => {
    stuck();
    for (const r of s.state.rooms) if (r.patientId !== null && ROOMS[r.type].stage === 'treat') { const p = s.state.people.find((q) => q.id === r.patientId)!; used.set(p.look, (used.get(p.look) ?? new Set()).add(r.type)); }
    for (const p of s.state.people) { seen.add(p.activity); if (p.thought) seen.add(p.thought); if (p.thought === 'scan' && s.brains.get(p.id)!.mode !== 'slide') assert.equal(p.stage, 'scan'); if (p.activity === 'resting') assert.ok(p.clip === 'Sit_Chair_Idle' || s.brains.get(p.id)!.mode === 'slide'); }
  });
  for (const l of ALL_ILLNESSES) { assert.ok((s.state.stats.byIllness[l] ?? 0) > 2, `${l} ${s.state.stats.byIllness[l]}`); for (const t of used.get(l)!) assert.ok(ROOMS[t].cures.includes(l)); }
  assert.equal(Object.values(s.state.stats.byIllness).reduce((a, b) => a + b, 0), s.state.stats.cured);
  for (const x of ['scan', 'toilet', 'sleep', 'wrench', 'idea', 'pill', 'star', 'repairing', 'resting', 'sitting']) assert.ok(seen.has(x), `never ${x}`);
  assert.ok(s.state.stats.leftAngry < s.state.stats.cured * 0.05, JSON.stringify(s.state.stats)); assert.equal(s.debug.repaired, 0);
});
test('noodles go to the hairdresser, unless the line there is much longer', () => {
  const s = full(4, 0); run(s, 400);
  const pick = (look: Illness) => { const q = s as unknown as { pick(p: Person): Room; spawn(k: string, r: null, l: Illness): Person }, p = q.spawn('patient', null, look); p.stage = 'treat'; const r = q.pick(p); s.state.people.pop(); return r.type; };
  assert.equal(pick('patient_spaghetti'), 'salon'); assert.equal(pick('patient_rainbow'), 'wash'); assert.equal(pick('patient_bunny'), 'pharmacy');
  const line = room(s, 'salon').queue; for (let i = 0; i < 6; i++) line.push(-i - 1); assert.equal(pick('patient_spaghetti'), 'pharmacy'); line.length = 0;
  room(s, 'wash').broken = true; assert.equal(pick('patient_rainbow'), 'pharmacy');
});
test('locked rooms are refused, in the lab one opens', () => {
  const s = quiet(createSim({ seed: 2, level: 5, money: 90000 })), rect = R(14, 6, 8, 8), door = { side: 's', at: 16 } as const, c: Command = { type: 'buildRoom', room: 'workshop', rect, door, items: s.autoFurnish('workshop', rect, door)! };
  refuse(s, c, 'locked'); const k = s.checkRect('workshop', rect); assert.ok(!k.ok && k.problem === 'locked');
  refuse(s, { type: 'research', room: 'salon' }, 'notNow'); refuse(s, { type: 'research', room: 'nope' as RoomType }, 'notFound');
  build(s, 'research', R(22, 6, 8, 8), { side: 's', at: 24 }); must(s, { type: 'hire', role: 'doctor' }); must(s, { type: 'research', room: 'workshop' });
  let last = 0; until(s, 'found', () => { const p = s.state.research.progress; assert.ok(p >= last || p === 0); last = p; return s.state.unlocked.includes('workshop'); });
  assert.ok(s.drainEvents().some((e) => e.type === 'researched' && e.room === 'workshop')); assert.deepEqual(s.state.research, { current: null, progress: 0 }); must(s, c);
});
test('machines wear out, smoke, break with a laugh, and a handyman makes them good', () => {
  const s = quiet(createSim({ seed: 5, map: bigMap() })); complete(s); for (const p of byRole(s, 'handyman')) must(s, { type: 'fire', id: p.id });
  must(s, { type: 'setArrivalRate', perMinute: 14 }); const events: SimEvent[] = []; let laughed = false;
  until(s, 'bang', () => { events.push(...s.drainEvents()); return s.state.rooms.some((r) => r.broken); }, 20000);
  const r = s.state.rooms.find((q) => q.broken)!, p = s.state.people.find((q) => q.sooty)!;
  assert.ok(events.some((e) => e.type === 'smoking' && e.roomId === r.id) && events.some((e) => e.type === 'broke' && e.roomId === r.id)); assert.equal(r.queue[0], p.id); assert.equal(r.staffId, null); assert.equal(p.mood, 'happy');
  run(s, 30, () => { laughed ||= p.clip === 'Cheer'; }); assert.ok(laughed); assert.equal(room(s, 'pharmacy').wear, 0);
  const staff = byRole(s, ROOMS[r.type].staff!)[0]; refuse(s, { type: 'sendStaff', id: staff.id, roomId: r.id }, 'notNow');
  must(s, { type: 'hire', role: 'handyman' }); const h = byRole(s, 'handyman').at(-1)!; let worked = false;
  until(s, 'repaired', () => { worked ||= h.activity === 'repairing' && h.thought === 'wrench'; return !r.broken; }); assert.ok(worked && r.wear < 0.1);
});
test('repair: what the player asks for comes first, and the room waits', () => {
  const s = full(6, 0); for (const p of byRole(s, 'handyman').slice(1)) must(s, { type: 'fire', id: p.id }); run(s, 500);
  const a = room(s, 'thaw'), b = room(s, 'wash'); refuse(s, { type: 'repair', roomId: a.id }, 'notNow'); refuse(s, { type: 'repair', roomId: 9999 }, 'notFound'); refuse(s, { type: 'repair', roomId: room(s, 'gp').id }, 'notNow');
  a.wear = 0.9; b.wear = 0.2; must(s, { type: 'repair', roomId: b.id }); assert.deepEqual(s.state.repairs, [b.id]);
  until(s, 'wash', () => b.wear === 0); assert.ok(a.wear > 0); assert.deepEqual(s.state.repairs, []); until(s, 'thaw', () => a.wear === 0);
  assert.ok(WEAR.repairAt < WEAR.smokes);
});
test('picked up by hand: into rooms, corridor, support rooms; every refusal', () => {
  const s = full(7, 6); run(s, 900);
  const doc = byRole(s, 'doctor')[0], nurse = byRole(s, 'nurse')[0], handy = byRole(s, 'handyman')[0], mid = (r: Room) => ({ x: r.rect.x + r.rect.w / 2, z: r.rect.z + r.rect.d / 2 });
  for (const d of byRole(s, 'doctor')) d.skill = 1; for (const p of s.state.people) p.energy = 1;
  refuse(s, { type: 'dropStaff', id: nurse.id, ...mid(room(s, 'gp')) }, 'wrongRole'); refuse(s, { type: 'dropStaff', id: nurse.id, ...mid(room(s, 'toilet')) }, 'wrongRole'); refuse(s, { type: 'dropStaff', id: nurse.id, x: 1, z: 1 }, 'outside');
  refuse(s, { type: 'dropStaff', id: s.state.people.find((p) => p.kind === 'patient')?.id ?? 9999, x: 20, z: 20 }, 'notFound'); refuse(s, { type: 'sendStaff', id: handy.id, roomId: room(s, 'pharmacy').id }, 'wrongRole');
  const lab = room(s, 'research'), before = lab.staffId; const boss = byRole(s, 'doctor').find((d) => d.id !== before)!;
  must(s, { type: 'dropStaff', id: boss.id, ...mid(lab) }); assert.equal(lab.staffId, boss.id); assert.equal(s.grid.room[s.grid.cell(boss.x, boss.z)], lab.id); invariants(s);
  if (before !== null) assert.equal(s.state.people.find((p) => p.id === before)!.roomId, null);
  until(s, 'at work', () => boss.activity === 'working'); run(s, 1200); assert.equal(lab.staffId, boss.id, 'stays where it was put');
  must(s, { type: 'dropStaff', id: boss.id, x: 24.5, z: 16.5 }); assert.ok(Math.hypot(boss.x - 24.5, boss.z - 16.5) < 1); assert.equal(boss.roomId, null); run(s, 20);
  // school until full
  const school = room(s, 'training'), places = s.state.items.filter((i) => i.roomId === school.id && i.type === 'school_desk').length, pupils = [...byRole(s, 'nurse'), ...byRole(s, 'doctor')];
  for (const p of pupils) p.skill = 1;
  for (let i = 0; i < places; i++) must(s, { type: 'sendStaff', id: pupils[i].id, roomId: school.id }); refuse(s, { type: 'sendStaff', id: pupils[places].id, roomId: school.id }, 'full');
  until(s, 'learning', () => pupils[0].activity === 'learning'); until(s, 'a star', () => pupils[0].skill === 2); assert.ok(s.drainEvents().some((e) => e.type === 'trained' && e.personId === pupils[0].id)); assert.ok(!school.users.includes(pupils[0].id));
  pupils[0].skill = 3; refuse(s, { type: 'sendStaff', id: pupils[0].id, roomId: school.id }, 'notNow');
  must(s, { type: 'sendStaff', id: handy.id, roomId: room(s, 'staffroom').id }); until(s, 'rest', () => handy.activity === 'resting'); until(s, 'fresh', () => handy.activity !== 'resting'); assert.ok(handy.energy === 1);
  // reception desk, by hand
  const r = byRole(s, 'receptionist')[0], desk = s.state.desks[1], it = s.state.items.find((i) => i.id === desk.itemId)!; must(s, { type: 'dropStaff', id: r.id, x: it.x + 2, z: it.z + 1 }); assert.equal(desk.staffId, r.id);
  must(s, { type: 'fire', id: doc.id }); refuse(s, { type: 'dropStaff', id: doc.id, x: 24, z: 16 }, 'notNow'); empty(s); assert.equal(s.debug.repaired, 0);
});
test('tired staff work slowly, rest by themselves, and go back to where they were sent', () => {
  const s = full(8, 0); run(s, 600); const p = s.state.people.find((q) => q.id === room(s, 'salon').staffId)!; must(s, { type: 'sendStaff', id: p.id, roomId: room(s, 'salon').id }); until(s, 'post', () => p.activity === 'working');
  p.energy = 0.2; until(s, 'asleep', () => p.activity === 'resting'); assert.ok(room(s, 'staffroom').users.includes(p.id)); until(s, 'back', () => room(s, 'salon').staffId === p.id && p.activity === 'working'); assert.ok(p.energy > 0.9);
  const t = createSim({ seed: 1, level: 1, money: 50000 }); reception(t); run(t, 3000); assert.equal(t.state.people[0].energy, 1, 'no tiredness before there is a staff room');
});
test('toilet: they go, come back to their place in the line, and nobody needs it before it exists', () => {
  const s = full(9, 16); let back = 0; const from = new Map<number, number>();
  run(s, 5000, () => { for (const p of s.state.people) if (p.kind === 'patient') { const st = stOf(s, p.id), b = s.brains.get(p.id)!; if (st === 'loo' && b.back !== null) from.set(p.id, b.back); else if (st !== 'toLoo' && from.has(p.id)) { if (p.roomId === from.get(p.id)) back++; from.delete(p.id); } } });
  assert.ok(back > 5, `${back}`); assert.equal(s.debug.repaired, 0);
  const t = createSim({ seed: 9, level: 1 }), play = sleepy(t); run(t, 6000, play); assert.ok([...t.brains.values()].every((b) => b.need === -1));
});
test('moveInQueue: to the front, to the back, and nonsense', () => {
  const s = createSim({ seed: 2 }); reception(s); const r = build(s, 'gp', R(16, 6, 10, 8), { side: 's', at: 20 }); must(s, { type: 'setArrivalRate', perMinute: 30 }); run(s, 1000); must(s, { type: 'setArrivalRate', perMinute: 0 }); run(s, 150);
  const q = [...r.queue], last = q.at(-1)!; assert.ok(q.length > 4); must(s, { type: 'moveInQueue', stationId: r.id, personId: last, to: 0 }); assert.deepEqual(r.queue, [last, ...q.slice(0, -1)]);
  must(s, { type: 'moveInQueue', stationId: r.id, personId: last, to: 99 }); assert.deepEqual(r.queue, q); must(s, { type: 'moveInQueue', stationId: r.id, personId: last, to: 0 }); until(s, 'at the door', () => s.brains.get(last)!.inLine && s.brains.get(last)!.slot === 0, 300);
  refuse(s, { type: 'moveInQueue', stationId: r.id, personId: 9999, to: 0 }, 'notFound'); refuse(s, { type: 'moveInQueue', stationId: 9999, personId: last, to: 0 }, 'notFound'); refuse(s, { type: 'moveInQueue', stationId: r.id, personId: last, to: -1 }, 'notFound');
});
test('emergency: yes brings a group that goes first, no costs nothing, ignoring it neither', () => {
  const s = full(10, 6); s.state.money = 1000; run(s, 1500); refuse(s, { type: 'answer', accept: true }, 'notNow');
  const h = begin(s, 'emergency'); assert.equal(h.phase, 'offered'); const rep = s.state.reputation; must(s, { type: 'answer', accept: false }); assert.equal(s.state.happening, null); assert.equal(s.state.reputation, rep);
  begin(s, 'emergency'); until(s, 'lapsed', () => s.state.happening === null, 400); assert.ok(!s.state.people.some((p) => p.urgent));
  const g = begin(s, 'emergency'); must(s, { type: 'answer', accept: true }); const team = s.state.people.filter((p) => p.urgent); assert.equal(team.length, g.need); assert.ok(team.every((p) => p.look === g.illness && p.stage === 'treat')); s.drainEvents(); const ev: SimEvent[] = [];
  until(s, 'over', () => { ev.push(...s.drainEvents()); return s.state.happening === null; }); assert.ok(ev.some((e) => e.type === 'happening' && e.what === 'won' && e.amount === g.reward), JSON.stringify(g));
  begin(s, 'emergency'); const l = s.state.happening!; must(s, { type: 'answer', accept: true }); for (const r of s.state.rooms.filter((q) => ROOMS[q.type].cures.includes(l.illness!))) must(s, { type: 'removeRoom', id: r.id }); s.drainEvents(); until(s, 'lost', () => s.state.happening === null); assert.ok(s.drainEvents().some((e) => e.type === 'happening' && e.what === 'lost')); assert.ok(!s.state.people.some((p) => p.urgent));
});
test('epidemic: many with the same thing; VIP: a walk, a look into the rooms, a present', () => {
  const s = full(11, 4); run(s, 1500); const h = begin(s, 'epidemic'); let most = 0; until(s, 'over', () => { most = Math.max(most, s.state.people.filter((p) => p.urgent).length); if (s.state.happening) assert.ok(s.state.people.every((p) => !p.urgent || p.look === h.illness)); return s.state.happening === null; }, 5000); assert.ok(most >= 4);
  const v = begin(s, 'vip'), p = s.state.people.find((q) => q.kind === 'vip')!, looked = new Set<number>(), money = s.state.money; assert.equal(p.look, 'vip'); assert.equal(money, null);
  until(s, 'seen', () => { if (p.activity === 'visiting' && p.roomId !== null) looked.add(p.roomId); return s.state.happening === null; }); assert.equal(looked.size, v.need); assert.equal(p.clip === 'Cheer' || p.mood === 'happy', true); until(s, 'gone', () => !s.state.people.includes(p));
  begin(s, 'vip'); const q = s.state.people.find((o) => o.kind === 'vip')!; until(s, 'inside', () => q.roomId !== null); must(s, { type: 'removeRoom', id: q.roomId! }); until(s, 'done', () => s.state.happening === null); until(s, 'gone too', () => !s.state.people.includes(q));
});
test('calm: no wear, nothing special, nobody goes cross, and it does not fill up for ever', () => {
  const s = full(12, 8); run(s, 1500); begin(s, 'vip'); room(s, 'thaw').wear = 0.9; must(s, { type: 'setCalm', on: true }); assert.equal(s.state.happening, null); assert.equal(room(s, 'thaw').wear, 0);
  const cross = s.state.stats.leftAngry; (s as unknown as Inside).wait = 1; run(s, 3000); assert.equal(s.state.stats.leftAngry, cross); assert.ok(s.state.rooms.every((r) => r.wear === 0)); assert.equal(s.state.happening, null);
  const t = createSim({ seed: 3, level: 6, money: 90000 }); must(t, { type: 'setCalm', on: true }); reception(t, 26, 24); build(t, 'gp', R(22, 6, 8, 8), { side: 's', at: 24 }); must(t, { type: 'hire', role: 'doctor' }); must(t, { type: 'setArrivalRate', perMinute: 40 });
  build(t, 'salon', R(30, 6, 8, 8), { side: 's', at: 32 }); must(t, { type: 'hire', role: 'nurse' }); let peak = 0; run(t, 9000, () => { t.state.reputation = 0; peak = Math.max(peak, t.state.people.length); }); assert.ok(peak < 60, `${peak}`); assert.equal(t.state.level!.result, 'playing');
});
test('help: only for rooms that can be built, and for a handyman when the only machine is broken', () => {
  assert.equal(HELP_UP_TO, helpFor(false, new Set(), new Set())); const only = helpFor(true, new Set(['gp']), new Set(['doctor', 'nurse', 'receptionist']), ['gp', 'deflation']); assert.ok(only > helpFor(true, new Set(['gp']), new Set(['doctor', 'nurse', 'receptionist'])));
  const s = quiet(createSim({ seed: 1, money: 0 })); s.state.money = 50000; reception(s); build(s, 'gp', R(6, 6, 8, 6), { side: 's', at: 8 }); const r = build(s, 'salon', R(16, 6, 8, 6), { side: 's', at: 18 }); must(s, { type: 'hire', role: 'doctor' }); must(s, { type: 'hire', role: 'nurse' });
  r.broken = true; r.wear = 1; s.state.money = 0; run(s, 101); assert.ok(s.state.money! >= 150); must(s, { type: 'hire', role: 'handyman' }); until(s, 'whole', () => !r.broken);
});
test('undo of a removed room does not repair its machine', () => {
  const s = full(1, 0), r = room(s, 'thaw'); r.wear = 0.4; must(s, { type: 'removeRoom', id: r.id }); assert.ok(s.undo()); assert.equal(room(s, 'thaw').wear, 0.4);
});
test('a save of the second phase opens, with everything new filled in', () => {
  for (const level of [1, undefined]) {
    const s = createSim({ seed: 5, level }); if (level) { const play = sleepy(s); run(s, 3000, play); } else { demoLayout(s); s.state.money = 5000; run(s, 1500); }
    const d = JSON.parse(s.save()); d.version = d.state.version = 1; for (const k of ['unlocked', 'research', 'happening', 'calm']) delete d.state[k]; delete d.state.stats.byIllness; if (level) delete d.state.level.stars;
    const gone = new Set(d.state.people.filter((p: Person) => p.role === 'handyman').map((p: Person) => p.id)); d.state.people = d.state.people.filter((p: Person) => !gone.has(p.id)); d.engine.brains = d.engine.brains.filter((b: { id: number }) => !gone.has(b.id));
    for (const r of d.state.rooms) for (const k of ['users', 'wear', 'broken']) delete r[k]; for (const p of d.state.people) for (const k of ['skill', 'learned', 'energy', 'urgent']) delete p[k]; for (const b of d.engine.brains) for (const k of ['home', 'need', 'back', 'list', 'good', 'gone']) delete b[k]; for (const k of ['wait', 'turn', 'more']) delete d.engine[k]; d.engine.phase = 2;
    const o = loadSim(JSON.stringify(d)) as Sim; assert.equal(o.state.version, 2); assert.deepEqual(o.state.unlocked, level ? LEVELS.find((l) => l.id === 1)!.rooms : Object.keys(ROOMS)); const t = o.save(); assert.equal(loadSim(t).save(), t); const n = o.state.stats.cured; run(o, 2500); assert.ok(o.state.stats.cured > n + 5); assert.equal(o.debug.repaired, 0);
  }
});
test('levels 2 to 6: a sensible child wins in 12 to 22 minutes, a sleepy one does not, and nobody is ever stuck without money', { concurrency: true }, () => {
  for (const id of [2, 3, 4, 5, 6]) {
    const s = createSim({ seed: id + 20, level: id }), play = thinking(s), stuck = watch(s); let won = 0, low = Infinity; const ev: string[] = [];
    for (let t = 1; t <= 18000 && !won; t++) { s.tick(); invariants(s); stuck(); play(); low = Math.min(low, s.state.money!); for (const e of s.drainEvents()) { if (e.type === 'levelWon') won = t / 600; if (e.type === 'happening') ev.push(`${e.kind} ${e.what}`); assert.notEqual(e.type, 'levelLost'); } }
    console.log(`level ${id}: won at ${won.toFixed(1)} min with ${s.state.level!.stars} stars, cured ${s.state.stats.cured}, cross ${s.state.stats.leftAngry}, least money ${low}, ${ev.join(', ')}`);
    assert.ok(won > 12 && won < 22 && low > 0, `level ${id}: ${won}`); assert.ok(s.state.level!.stars >= 2); assert.equal(s.debug.repaired, 0);
    const z = createSim({ seed: id, level: id }), doze = sleepy(z); for (let t = 0; t < 7200; t++) { z.tick(); doze(); } assert.equal(z.state.level!.result, 'playing', 'twelve careless minutes are forgiven'); assert.ok(z.state.money! > 0);
  }
});
test('a save in the middle of everything goes on the same', () => {
  const s = full(13, 14); run(s, 2500); const w = room(s, 'wash'); w.wear = 0.7; begin(s, 'epidemic'); run(s, 200); const a = loadSim(s.save()) as Sim; assert.equal(a.save(), s.save()); run(a, 2500); run(s, 2500); assert.equal(a.save(), s.save());
  assert.ok(Object.keys(ROOMS).filter((t) => wearsOut(t as RoomType)).length === 6);
});
