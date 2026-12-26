import assert from 'node:assert/strict';
import test from 'node:test';
import { R, build, createSim, must, refuse, run } from './helpers.ts';
import type { Command, NewItem, Rect, RoomType } from '../src/core/types.ts';

const gp = (rect: Rect, door: Extract<Command, { type: 'buildRoom' }>['door'], items: NewItem[] = [], room: RoomType = 'gp'): Command => ({ type: 'buildRoom', room, rect, door, items });
const S = (at: number) => ({ side: 's' as const, at });
const desk: NewItem = { type: 'desk_set', x: 16, z: 10, rot: 0 }, chair: NewItem = { type: 'chair_patient', x: 17, z: 14, rot: 2 };

test('room problems', () => {
  const s = createSim();
  refuse(s, gp(R(10, 10, 6, 6), S(10)), 'tooSmall');
  refuse(s, gp(R(10, 10, 8, 4), S(10)), 'tooSmall');
  refuse(s, gp(R(10, 10, 0, 0), S(10)), 'tooSmall');
  assert.ok(refuse(s, gp(R(4, 10, 8, 6), S(4)), 'outside').cells!.length === 12);
  refuse(s, gp(R(11, 10, 8, 6), S(12)), 'outside');       // off the tile grid
  refuse(s, gp(R(10, 10, 8, 6), S(11)), 'doorInvalid');
  refuse(s, gp(R(10, 10, 8, 6), S(18)), 'doorInvalid');
  refuse(s, gp(R(6, 6, 8, 6), { side: 'n', at: 6 }), 'doorInvalid'); // leads outside the building
  assert.equal(refuse(s, gp(R(16, 10, 8, 6), S(20)), 'missingItem').item, 'desk_set');
  assert.equal(refuse(s, gp(R(16, 10, 8, 6), S(20), [desk]), 'missingItem').item, 'chair_patient');
  refuse(s, gp(R(22, 28, 8, 6), { side: 'n', at: 22 }), 'doorBlocked'); // on the entrance
  build(s, 'gp', R(16, 10, 8, 6), S(20));
  assert.equal(refuse(s, gp(R(22, 10, 8, 6), S(24)), 'overlapsRoom').cells!.length, 12);
  refuse(s, gp(R(16, 16, 8, 6), S(16)), 'doorBlocked');   // on the other room's doorstep
  refuse(s, gp(R(24, 10, 8, 6), { side: 'w', at: 12 }), 'doorBlocked'); // door into the other room
  must(s, { type: 'placeItem', item: { type: 'plant_big', x: 30, z: 12, rot: 0 }, roomId: null });
  refuse(s, gp(R(24, 10, 8, 6), S(26)), 'overlapsItem');
  build(s, 'gp', R(24, 16, 8, 6), S(26));
  refuse(s, { type: 'removeRoom', id: 999 }, 'notFound');
  assert.equal(s.checkRect('gp', R(6, 6, 8, 6)).ok, true);
  assert.equal(s.checkRect('gp', R(6, 6, 6, 8)).ok, true);
  assert.equal(s.checkRect('gp', R(6, 6, 6, 6)).ok, false);
});

test('blocksPath: walls may not cut off a door or a bench', () => {
  const s = createSim({ map: { w: 32, d: 32, building: R(6, 6, 20, 18), entrance: S(14) } });
  build(s, 'gp', R(6, 6, 8, 6), S(6));
  build(s, 'gp', R(6, 18, 8, 6), { side: 'e', at: 18 });
  build(s, 'gp', R(18, 16, 8, 8), { side: 'w', at: 18 });
  // corridor row z 12..18 on the left is the way to the first room
  const wall = R(8, 12, 8, 6);
  const items = s.autoFurnish('gp', wall, { side: 'e', at: 14 })!;
  assert.equal(s.checkRect('gp', wall).ok, false);
  refuse(s, gp(wall, { side: 'e', at: 14 }, items), 'blocksPath');
  // a line of furniture does it too
  must(s, { type: 'placeItem', item: { type: 'bench', x: 12, z: 12, rot: 1 }, roomId: null });
  refuse(s, { type: 'placeItem', item: { type: 'plant_big', x: 12, z: 16, rot: 0 }, roomId: null }, 'blocksPath');
});

test('item problems', () => {
  const s = createSim(), room = build(s, 'gp', R(16, 10, 10, 8), S(20));
  const put = (type: NewItem['type'], x: number, z: number, rot: NewItem['rot'] = 0, roomId: number | null = null): Command => ({ type: 'placeItem', item: { type, x, z, rot }, roomId });
  refuse(s, put('exam_bed', 8, 8), 'wrongPlace');
  refuse(s, put('bench', 18, 14, 0, room.id), 'wrongPlace');
  refuse(s, put('deflator', 20, 13, 0, room.id), 'wrongPlace');
  refuse(s, put('bench', 4, 10), 'outside');
  refuse(s, put('cabinet', 30, 12, 0, room.id), 'outside');
  refuse(s, put('bench', 14, 12), 'overlapsRoom');
  must(s, put('bench', 8, 20));
  refuse(s, put('plant_big', 9, 20), 'overlapsItem');
  refuse(s, put('trash_bin', 20, 18), 'doorBlocked');
  refuse(s, put('trash_bin', 24, 33), 'doorBlocked');
  refuse(s, put('trash_bin', 21, 17, 0, room.id), 'doorBlocked');
  assert.equal(refuse(s, put('trash_bin', 9, 21), 'accessBlocked').item, 'bench');
  refuse(s, put('bench', 8, 22, 2), 'accessBlocked'); // two benches knee to knee
  refuse(s, put('bench', 28, 33), 'accessBlocked');   // faces the wall
  refuse(s, put('trash_bin', 9, 21, 0, 999), 'notFound');
  refuse(s, { type: 'placeItem', item: { type: 'nope' as never, x: 9, z: 9, rot: 0 }, roomId: null }, 'wrongPlace');
  const d = s.state.items.find((i) => i.type === 'desk_set')!;
  assert.equal(refuse(s, { type: 'removeItem', id: d.id }, 'missingItem').item, 'desk_set');
  refuse(s, { type: 'removeItem', id: 999 }, 'notFound');
  refuse(s, { type: 'moveItem', id: 999, x: 0, z: 0, rot: 0 }, 'notFound');
  refuse(s, { type: 'moveItem', id: d.id, x: 6, z: 6, rot: 0 }, 'outside');
  refuse(s, { type: 'fire', id: 999 }, 'notFound');
  const bench = s.state.items.find((i) => i.type === 'bench')!;
  must(s, { type: 'moveItem', id: bench.id, x: 9, z: 20, rot: 0 }); // over its own old place
  must(s, { type: 'removeItem', id: bench.id });
});

test('planning a room: checkPlanItem', () => {
  const s = createSim(), r = R(16, 10, 8, 6), d = S(20), c = (placed: NewItem[], i: NewItem) => { const k = s.checkPlanItem('gp', r, d, placed, i); return k.ok ? 'ok' : k.problem; };
  assert.equal(c([], desk), 'ok');
  assert.equal(c([desk], chair), 'ok');
  assert.equal(c([desk], { ...chair, z: 12 }), 'overlapsItem');
  assert.equal(c([desk], { type: 'trash_bin', x: 20, z: 15, rot: 0 }), 'doorBlocked');
  assert.equal(c([desk, chair], { type: 'trash_bin', x: 17, z: 13, rot: 0 }), 'accessBlocked');
  assert.equal(c([desk, chair], { type: 'rug_round', x: 16, z: 11, rot: 0 }), 'ok');
  assert.equal(c([], { ...desk, x: 15 }), 'outside');
  assert.equal(c([], { type: 'bench', x: 17, z: 12, rot: 0 }), 'wrongPlace');
  // the doctor could not get behind the desk any more
  assert.equal(c([{ ...desk, x: 17 }, { type: 'trash_bin', x: 16, z: 10, rot: 0 }], { type: 'trash_bin', x: 21, z: 10, rot: 0 }), 'accessBlocked');
});

test('a build that lands on people moves them, or refuses', () => {
  const s = createSim();
  for (let i = 0; i < 30; i++) s.do({ type: 'hire', role: i % 2 ? 'nurse' : 'doctor' });
  run(s, 600);
  let moved = 0;
  for (let i = 0; i < 25; i++) {
    const p = s.state.people[i], item: NewItem = { type: 'plant_big', x: Math.floor(p.x) - (i % 2), z: Math.floor(p.z), rot: 0 };
    if (s.do({ type: 'placeItem', item, roomId: null }).ok) moved++;
    run(s, 12);
  }
  assert.ok(moved > 12, `only ${moved}`);
  while (s.undo()) run(s, 1);
  build(s, 'gp', R(10, 10, 12, 10), S(14));
  run(s, 600);
  assert.equal(s.state.people.filter((p) => p.activity === 'working').length, 1);
  // nowhere to go: a person walled in on every side
  const t = createSim(); t.do({ type: 'hire', role: 'nurse' }); run(t, 200);
  const q = t.state.people[0], b = t.brains.get(q.id)!;
  b.mode = 'still'; b.path = []; b.timer = 1e6; q.x = 24.5; q.z = 34.5; // on the doorstep outside: walls either side, free cells close by
  assert.equal(t.check({ type: 'placeItem', item: { type: 'plant_big', x: 24, z: 30, rot: 0 }, roomId: null }).ok, true);
  q.x = 6.5; q.z = 6.5;
  must(t, { type: 'placeItem', item: { type: 'plant_big', x: 8, z: 6, rot: 0 }, roomId: null });
  must(t, { type: 'placeItem', item: { type: 'trash_bin', x: 7, z: 8, rot: 0 }, roomId: null });
  must(t, { type: 'placeItem', item: { type: 'plant_big', x: 6, z: 10, rot: 0 }, roomId: null });
});

test('overlapsPerson and blocksPath when nobody can be moved', () => {
  const s = createSim({ map: { w: 24, d: 24, building: R(6, 6, 10, 10), entrance: S(6) } });
  s.do({ type: 'hire', role: 'nurse' }); run(s, 300);
  const p = s.state.people[0], b = s.brains.get(p.id)!;
  // the person stands in a strip that the new room would shut off completely
  b.mode = 'still'; b.path = []; b.timer = 1e6; p.x = 15.5; p.z = 6.5;
  const rect = R(8, 6, 6, 8);
  assert.ok(s.check(gp(rect, { side: 's', at: 10 }, s.autoFurnish('gp', rect, S(10))!)).ok); // round the south side is still open
  const wide = R(6, 8, 10, 6);
  p.x = 10.5; p.z = 7.5;
  const items = s.autoFurnish('gp', wide, S(8))!;
  refuse(s, gp(wide, S(8), items), 'blocksPath');
  p.x = 10.5; p.z = 7.8; // even touching the new wall, still on the wrong side of it
  refuse(s, gp(wide, S(8), items), 'overlapsPerson');
  p.x = 6.5; p.z = 15.5;
  must(s, gp(wide, S(8), items)); // an empty dead pocket is allowed
});

test('undo and redo', () => {
  const s = createSim(), strip = () => JSON.stringify([s.state.rooms.map((r) => [r.id, r.type, r.rect, r.door]), s.state.items]);
  assert.equal(s.undo(), false); assert.equal(s.redo(), false);
  const seen = [strip()];
  const step = (c: Command) => { must(s, c); seen.push(strip()); };
  step(gp(R(6, 6, 8, 6), S(10), s.autoFurnish('gp', R(6, 6, 8, 6), S(10))!));
  step({ type: 'placeItem', item: { type: 'bench', x: 20, z: 20, rot: 0 }, roomId: null });
  step({ type: 'moveItem', id: s.state.items.at(-1)!.id, x: 22, z: 21, rot: 1 });
  s.do({ type: 'hire', role: 'doctor' });
  run(s, 300);
  step({ type: 'removeItem', id: s.state.items.at(-1)!.id });
  step({ type: 'removeRoom', id: s.state.rooms[0].id });
  const rev = s.state.layoutRev;
  for (let i = seen.length - 2; i >= 0; i--) { assert.ok(s.undo()); assert.equal(strip(), seen[i]); run(s, 40); }
  assert.equal(s.canUndo, false); assert.ok(s.state.layoutRev > rev);
  for (let i = 1; i < seen.length; i++) { assert.ok(s.redo()); assert.equal(strip(), seen[i]); run(s, 40); }
  assert.equal(s.canRedo, false);
  s.undo(); assert.ok(s.canRedo);
  s.do({ type: 'hire', role: 'nurse' }); assert.ok(s.canRedo); // hiring is not a building command
  must(s, { type: 'placeItem', item: { type: 'trash_bin', x: 30, z: 20, rot: 0 }, roomId: null });
  assert.equal(s.canRedo, false);
  assert.equal(s.state.people.length, 2);
});
