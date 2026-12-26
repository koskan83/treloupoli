import assert from 'node:assert/strict';
import test from 'node:test';
import { R, build, createSim, empty, invariants, must, patients, reception, refuse, run, small } from './helpers.ts';
import { REGISTER_TIME, ROOMS } from '../src/core/catalog.ts';
import { demoLayout } from '../src/core/index.ts';
import type { Illness, RoomType } from '../src/core/types.ts';

test('demo: people come, are treated in turn and go home', () => {
  const s = createSim({ seed: 5 }); demoLayout(small(s));
  const last = new Map<number, number[]>(), started = new Map<number, number>();
  let overtakes = 0, starts = 0, ends = 0, cheers = 0, sat = 0, stood = 0;
  const cheering = new Set<number>();
  run(s, 9000, () => {
    for (const r of [...s.state.rooms, ...s.state.desks]) {
      const id0 = 'itemId' in r ? r.itemId : r.id, before = last.get(id0) ?? [];
      // whoever left the queue into the room must have been first
      if (r.patientId !== null && before.includes(r.patientId) && before[0] !== r.patientId) overtakes++;
      const kept = before.filter((id) => r.queue.includes(id));
      assert.deepEqual(r.queue.slice(0, kept.length), kept, 'queue order changed');
      last.set(id0, [...r.queue]);
    }
    for (const p of s.state.people) { if (p.clip === 'Cheer') { cheering.add(p.id); assert.equal(p.mood, 'happy'); } sat += +(p.activity === 'sitting'); stood += +(p.activity === 'queueing'); }
    for (const e of s.drainEvents()) {
      if (e.type === 'treatmentStart') { starts++; started.set(e.personId, s.state.tick); const p = s.state.people.find((q) => q.id === e.personId)!; assert.equal(p.activity, 'treated'); }
      if (e.type === 'treatmentEnd') { ends++; const n = s.state.tick - started.get(e.personId)!; assert.equal(n, ROOMS[s.state.rooms.find((r) => r.id === e.roomId)!.type].treat * 10); }
    }
  });
  cheers = cheering.size;
  empty(s);
  console.log(`15 min: ${JSON.stringify(s.state.stats)}, treatments ${starts}/${ends}, person-ticks sitting ${sat}, in line ${stood}, watchdog ${JSON.stringify(s.debug)}`);
  assert.equal(overtakes, 0);
  assert.ok(s.state.stats.cured > 90 && cheers > 80 && sat > 0);
  assert.equal(s.state.stats.arrived, s.state.stats.cured + s.state.stats.leftAngry);
  assert.deepEqual(s.debug, { watchdog: 0, repaired: 0 });
});

test('a long line stands in order, one cell apart, off the doorstep', () => {
  const s = createSim({ seed: 2 }); reception(s); const r = build(s, 'gp', R(16, 6, 10, 8), { side: 's', at: 20 });
  must(s, { type: 'setArrivalRate', perMinute: 30 }); run(s, 1100);
  must(s, { type: 'setArrivalRate', perMinute: 0 }); run(s, 200);
  const at = r.queue.map((id) => s.state.people.find((p) => p.id === id)!).filter((p) => s.brains.get(p.id)!.inLine);
  assert.ok(at.length >= 8, `${at.length} in line`);
  for (let i = 1; i < at.length; i++) { const d = Math.hypot(at[i].x - at[i - 1].x, at[i].z - at[i - 1].z); assert.ok(Math.abs(d - 1) < 0.01, `gap ${d}`); assert.equal(at[i].activity, 'queueing'); }
  for (const p of at) assert.ok(!(p.x > 20 && p.x < 22 && p.z < 17), 'stands on the doorstep');
  const first = at[0];
  assert.ok(Math.hypot(first.x - 21, first.z - 14) < 2.2, 'first in line is not at the door');
  empty(s);
  assert.equal(s.state.stats.cured, 0);
});

test('the line at a reception desk leads away from it, whichever way it faces', () => {
  for (const rot of [0, 1, 2, 3] as const) {
    const s = createSim({ seed: 2 }), q = reception(s, 22, 18, rot); run(s, 200);
    must(s, { type: 'setArrivalRate', perMinute: 60 }); run(s, 350); must(s, { type: 'setArrivalRate', perMinute: 0 });
    must(s, { type: 'fire', id: q.staffId! }); run(s, 250);
    const at = q.queue.map((id) => s.state.people.find((p) => p.id === id)!).filter((p) => s.brains.get(p.id)!.inLine);
    assert.ok(at.length >= 8, `${at.length} in line`);
    for (let i = 1; i < at.length; i++) assert.ok(Math.abs(Math.hypot(at[i].x - at[i - 1].x, at[i].z - at[i - 1].z) - 1) < 0.01, `rot ${rot}`);
    must(s, { type: 'hire', role: 'receptionist' }); empty(s); assert.equal(s.debug.repaired, 0);
  }
});

test('every step in its order, each room paid for', () => {
  const s = small(createSim({ seed: 6, money: 50000 })); reception(s);
  build(s, 'gp', R(6, 6, 10, 8), { side: 's', at: 10 }); build(s, 'deflation', R(18, 6, 10, 8), { side: 's', at: 22 }); build(s, 'pharmacy', R(30, 6, 10, 8), { side: 's', at: 34 });
  for (const role of ['doctor', 'nurse', 'nurse'] as const) must(s, { type: 'hire', role });
  must(s, { type: 'setArrivalRate', perMinute: 4 });
  const story = new Map<number, string[]>(), look = new Map<number, string>(), atDesk = new Map<number, number>();
  const seen = () => {
    for (const p of s.state.people) if (p.kind === 'patient') { look.set(p.id, p.look); if (p.deskId !== null && p.activity === 'treated') atDesk.set(p.id, (atDesk.get(p.id) ?? 0) + 1); }
    for (const e of s.drainEvents()) if ('personId' in e && look.has(e.personId)) story.set(e.personId, [...(story.get(e.personId) ?? []), e.type === 'paid' ? `paid ${e.amount}` : e.type]);
  };
  run(s, 6000, seen); must(s, { type: 'setArrivalRate', perMinute: 0 }); run(s, 2500, seen);
  const visit = ['treatmentStart', 'treatmentEnd']; let cured = 0;
  for (const [id, st] of story) {
    if (!st.includes('cured')) continue;
    cured++;
    const fee = ROOMS[ROOMS.deflation.cures.includes(look.get(id) as Illness) ? 'deflation' : 'pharmacy'].fee;
    assert.deepEqual(st.filter((x) => x !== 'arrived'), ['registered', ...visit, 'diagnosed', `paid ${ROOMS.gp.fee}`, ...visit, 'cured', `paid ${fee}`]);
    assert.ok(atDesk.get(id)! >= REGISTER_TIME * 10 && atDesk.get(id)! < REGISTER_TIME * 10 + 8, `${atDesk.get(id)} ticks at the desk`);
  }
  assert.ok(cured > 25 && cured === s.state.stats.cured, `${cured}`);
});

test('a desk without anybody at it is no reception', () => {
  const s = createSim(); must(s, { type: 'placeItem', item: { type: 'reception_desk', x: 26, z: 22, rot: 0 }, roomId: null }); must(s, { type: 'setArrivalRate', perMinute: 20 });
  let asked = 0; run(s, 300, () => { for (const p of s.state.people) asked += +(p.thought === 'question'); });
  assert.ok(asked > 100); assert.equal(s.state.desks[0].queue.length, 0);
  must(s, { type: 'hire', role: 'receptionist' }); run(s, 400);
  assert.ok(s.drainEvents().filter((e) => e.type === 'registered').length > 3);
});

test('after the diagnosis people wait for a treatment room to be built, but not for ever', () => {
  const go = (late: number) => {
    const s = small(createSim({ seed: 4 })); reception(s); build(s, 'gp', R(6, 6, 10, 8), { side: 's', at: 10 }); must(s, { type: 'hire', role: 'doctor' }); must(s, { type: 'hire', role: 'nurse' });
    run(s, 300); must(s, { type: 'setArrivalRate', perMinute: 6 }); run(s, 450); must(s, { type: 'setArrivalRate', perMinute: 0 });
    const n = s.state.stats.arrived; run(s, late);
    build(s, 'deflation', R(18, 6, 10, 8), { side: 's', at: 22 }); build(s, 'pharmacy', R(30, 6, 10, 8), { side: 's', at: 34 }); must(s, { type: 'hire', role: 'nurse' }); empty(s);
    return [n, s.state.stats.cured, s.state.stats.leftAngry];
  };
  const [n, cured] = go(600); assert.ok(n >= 3 && cured === n, `${cured} of ${n}`);
  const [m, , angry] = go(3000); assert.equal(angry, m);
});

test('one nurse looks after two rooms when nobody waits at hers', () => {
  const s = small(createSim({ seed: 12 })); reception(s);
  build(s, 'gp', R(6, 6, 10, 8), { side: 's', at: 10 }); build(s, 'deflation', R(18, 6, 10, 8), { side: 's', at: 22 }); build(s, 'pharmacy', R(30, 6, 10, 8), { side: 's', at: 34 });
  must(s, { type: 'hire', role: 'doctor' }); must(s, { type: 'hire', role: 'nurse' }); run(s, 300);
  must(s, { type: 'setArrivalRate', perMinute: 2 });
  const used = new Set<RoomType>(); run(s, 6000, () => { for (const r of s.state.rooms) if (r.patientId !== null) used.add(r.type); }); empty(s);
  assert.equal(used.size, 3); assert.ok(s.state.stats.cured > 12 && s.state.stats.leftAngry <= 1, JSON.stringify(s.state.stats)); assert.equal(s.debug.repaired, 0);
});

test('two desks share the people; a desk needs three free steps in front', () => {
  const s = createSim({ seed: 1 }); reception(s); reception(s, 10, 22);
  refuse(s, { type: 'placeItem', item: { type: 'reception_desk', x: 32, z: 29, rot: 0 }, roomId: null }, 'accessBlocked');
  refuse(s, { type: 'placeItem', item: { type: 'reception_desk', x: 32, z: 6, rot: 2 }, roomId: null }, 'accessBlocked');
  must(s, { type: 'placeItem', item: { type: 'reception_desk', x: 32, z: 6, rot: 0 }, roomId: null }); // back to the wall is fine
  must(s, { type: 'setArrivalRate', perMinute: 30 });
  const used = new Set<number>(); run(s, 1500, () => { for (const q of s.state.desks) if (q.patientId !== null) used.add(q.itemId); });
  assert.equal(used.size, 2);
});

test('no reception: wander with a question, then leave cross', () => {
  const s = createSim(); must(s, { type: 'setArrivalRate', perMinute: 20 });
  let asked = 0;
  run(s, 900, () => { for (const p of s.state.people) asked += +(p.thought === 'question'); });
  assert.ok(asked > 100);
  empty(s);
  assert.ok(s.state.stats.leftAngry > 5 && s.state.stats.cured === 0);
  assert.equal(s.state.stats.arrived, s.state.stats.leftAngry);
});

test('people pick the room that cures them, and staff of the right kind', () => {
  const s = createSim({ seed: 9 }), used = new Set<RoomType>(); demoLayout(small(s));
  run(s, 4000, () => {
    for (const r of s.state.rooms) {
      const p = s.state.people.find((q) => q.id === r.patientId), n = s.state.people.find((q) => q.id === r.staffId);
      if (p && r.type !== 'gp') { assert.equal(ROOMS.deflation.cures.includes(p.look), r.type === 'deflation'); used.add(r.type); }
      if (n) assert.equal(n.role, r.type === 'gp' ? 'doctor' : 'nurse');
    }
  });
  assert.equal(used.size, 2);
});

test('taking away a room, a bench, a desk or a doctor in use', () => {
  const s = createSim({ seed: 4 }); demoLayout(small(s)); must(s, { type: 'setArrivalRate', perMinute: 14 });
  run(s, 1500);
  let desks = 0, benches = 0, fronts = 0;
  for (let k = 0; k < 40; k++) {
    const gp = s.state.rooms.find((r) => r.type === 'gp')!, bench = s.state.items.find((i) => i.type === 'bench' && [...s.brains.values()].some((b) => b.at && b.item === i.id));
    if (bench) { must(s, { type: 'removeItem', id: bench.id }); benches++; run(s, 25); assert.ok(s.undo()); run(s, 60); }
    const desk = s.state.items.find((i) => i.type === 'desk_set' && i.roomId === gp.id)!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1]]) if (s.do({ type: 'moveItem', id: desk.id, x: desk.x + dx, z: desk.z + dz, rot: desk.rot }).ok) { desks++; run(s, 7 + k); s.undo(); break; }
    if (gp.staffId !== null && k % 4 === 0) { must(s, { type: 'fire', id: gp.staffId }); run(s, 30); must(s, { type: 'hire', role: 'doctor' }); run(s, 200); }
    // the reception too: moved, sold and bought back, left without its receptionist
    const q = s.state.desks[0], di = s.state.items.find((i) => i.id === q.itemId)!;
    if (k % 3 === 0) for (const dx of [1, -1]) if (s.do({ type: 'moveItem', id: di.id, x: di.x + dx, z: di.z, rot: di.rot }).ok) { fronts++; run(s, 9 + k); s.undo(); break; }
    if (k % 6 === 1) { must(s, { type: 'removeItem', id: di.id }); assert.equal(s.state.desks.length, 0); run(s, 30); if (s.undo()) fronts++; else must(s, { type: 'placeItem', item: { type: 'reception_desk', x: 26, z: 22, rot: 0 }, roomId: null }); run(s, 60); }
    if (k % 6 === 4 && q.staffId !== null) { must(s, { type: 'fire', id: q.staffId }); run(s, 30); must(s, { type: 'hire', role: 'receptionist' }); fronts++; run(s, 150); }
    const cure = s.state.rooms.find((r) => r.type === (k % 2 ? 'pharmacy' : 'deflation'))!;
    if (k % 7 === 3) { must(s, { type: 'removeRoom', id: cure.id }); run(s, 50); assert.ok(s.undo()); run(s, 80); }
    if (k % 5 === 0) { must(s, { type: 'removeRoom', id: gp.id }); run(s, 40); assert.ok(s.undo()); run(s, 100); }
  }
  const starts = s.drainEvents().reduce((n, e) => n + (e.type === 'treatmentStart' ? 1 : e.type === 'treatmentEnd' ? -1 : 0), 0);
  assert.ok(Math.abs(starts) <= s.state.rooms.length, `unbalanced treatment events ${starts}`);
  assert.ok(desks > 10 && benches > 10 && fronts > 10, `${desks} ${benches} ${fronts}`);
  empty(s); console.log('in use:', desks, 'desks,', benches, 'benches', JSON.stringify(s.debug));
  assert.equal(s.debug.repaired, 0);
});

test('watchdog frees someone who is held fast', () => {
  const s = createSim(); s.do({ type: 'hire', role: 'nurse' }); run(s, 200);
  const p = s.state.people[0], b = s.brains.get(p.id)!;
  while (b.mode !== 'walk') run(s, 1);
  b.speed = 1e-9; // legs refuse to work
  for (let i = 0; i < 400; i++) { s.tick(); invariants(s); }
  assert.ok(s.debug.watchdog > 0);
  assert.equal(patients(s), 0);
});

test('other maps: entrance on any side', () => {
  for (const side of ['n', 'e', 's', 'w'] as const) {
    const s = small(createSim({ seed: 8, map: { w: 40, d: 40, building: R(8, 8, 24, 24), entrance: { side, at: 20 } } }));
    build(s, 'gp', R(14, 14, 10, 8), { side: 'w', at: 16 }); build(s, 'deflation', R(14, 22, 10, 6), { side: 'e', at: 24 }); build(s, 'pharmacy', R(24, 14, 8, 6), { side: 's', at: 28 }); must(s, { type: 'hire', role: 'nurse' });
    reception(s, ...({ n: [16, 11, 2], s: [26, 26, 0], e: [26, 21, 1], w: [11, 24, 3] } as const)[side]); s.do({ type: 'hire', role: 'doctor' }); s.do({ type: 'hire', role: 'nurse' }); must(s, { type: 'setArrivalRate', perMinute: 8 });
    run(s, 3000); empty(s);
    assert.ok(s.state.stats.cured > 12, `${side} ${s.state.stats.cured}`); assert.deepEqual(s.debug, { watchdog: 0, repaired: 0 });
  }
  assert.throws(() => createSim({ map: { w: 24, d: 24, building: R(0, 0, 24, 24), entrance: { side: 's', at: 10 } } }));
});
