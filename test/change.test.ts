import assert from 'node:assert/strict';
import test from 'node:test';
import { R, build, createSim, invariants, must, reception, refuse } from './helpers.ts';
import * as K from './parkhelp.ts';
import { roomPrice } from '../src/core/catalog.ts';
import type { Command, Door, NewItem, Rect } from '../src/core/types.ts';
import { loadSim } from '../src/core/index.ts';
import { READY_TRACKS } from '../src/park/core/coaster.ts';

const S = (at: number): Door => ({ side: 's', at });
const inside = (s: ReturnType<typeof createSim>, id: number): NewItem[] => s.state.items.filter((i) => i.roomId === id).map(({ type, x, z, rot }) => ({ type, x, z, rot }));

test('a room grows and shrinks: it stays the same room, only the difference is paid', () => {
  const s = createSim({ seed: 3, money: 20000 }), r = build(s, 'gp', R(6, 6, 8, 6), S(10)), ids = s.state.items.map((i) => i.id), items = inside(s, r.id), had = s.state.money!;
  const c = (rect: Rect, list = items, door = S(10)): Command => ({ type: 'resizeRoom', id: r.id, rect, door, items: list });
  must(s, c(R(6, 6, 12, 6)));
  assert.equal(s.state.money, had - (roomPrice('gp', R(6, 6, 12, 6)) - roomPrice('gp', R(6, 6, 8, 6))));
  assert.deepEqual([s.state.rooms.length, s.state.rooms[0].id, s.state.rooms[0].rect], [1, r.id, R(6, 6, 12, 6)]);
  assert.deepEqual(s.state.items.map((i) => i.id), ids);
  assert.equal(s.cost(c(R(6, 6, 8, 6))), -(roomPrice('gp', R(6, 6, 12, 6)) - roomPrice('gp', R(6, 6, 8, 6))) / 2);
  const text = s.save(); assert.equal(loadSim(text).save(), text);
  assert.ok(s.undo()); assert.equal(s.state.money, had); assert.deepEqual(s.state.rooms[0].rect, R(6, 6, 8, 6));
  assert.ok(s.redo()); assert.deepEqual(s.state.rooms[0].rect, R(6, 6, 12, 6));
  refuse(s, c(R(6, 6, 2, 2)), 'tooSmall');
  refuse(s, c(R(6, 6, 12, 6), []), 'missingItem');
  refuse(s, { ...c(R(6, 6, 8, 6)), id: 999 } as Command, 'notFound');
  build(s, 'pharmacy', R(20, 6, 8, 6), S(22));
  refuse(s, c(R(6, 6, 16, 6)), 'overlapsRoom');
  assert.ok(s.checkRect('gp', R(6, 6, 14, 6), r.id).ok); assert.ok(!s.checkRect('gp', R(6, 6, 14, 6)).ok);
  s.state.money = 0; refuse(s, c(R(6, 6, 14, 6)), 'noMoney');
});

test('a busy room changes: doctor, patient and queue stay with it', () => {
  const s = createSim({ seed: 5, money: 90000 }), r = build(s, 'gp', R(6, 6, 8, 6), S(10)); reception(s); must(s, { type: 'hire', role: 'doctor' }); must(s, { type: 'setArrivalRate', perMinute: 25 });
  let n = 0;
  for (let t = 0; t < 6000; t++) {
    s.tick(); invariants(s);
    if (t % 97 || r.patientId === null || !r.queue.length) continue;
    const now = s.state.rooms[0], w = now.rect.w === 8 ? 12 : 8, was = [r.staffId, r.patientId, [...r.queue]];
    if (s.do({ type: 'resizeRoom', id: r.id, rect: R(6, 6, w, 6), door: S(10), items: inside(s, r.id) }).ok) { n++; assert.deepEqual([r.staffId, r.patientId, r.queue], was); }
  }
  assert.ok(n > 10, `only ${n} changes`); assert.equal(s.debug.repaired, 0);
  assert.ok(s.state.people.some((p) => p.stage === 'treat'), 'the doctor went on working');
});

test('park: a ride moves with its price, takings and wear; riders get off where it was', () => {
  const p = K.createPark({ seed: 2, money: 90000 }), g = p.state.map.gate.at, z0 = p.state.map.area.z + p.state.map.area.d;
  K.road(p, g - 12, z0 - 6, 26, 2); K.road(p, g, z0 - 6, 2, 6);
  const a = K.build(p, 'carousel', g - 12, z0 - 16); must2(p, { type: 'setPrice', id: a.id, price: 5 }); p.fill(40);
  for (let t = 0; t < 4000 && a.phase !== 'running'; t++) { p.tick(); K.invariants(p); }
  assert.equal(a.phase, 'running'); a.wear = 0.3;
  const { served, earned } = a, had = p.state.money, to = { type: 'moveAttraction', id: a.id, x: g + 4, z: z0 - 16, rot: 0 } as const;
  K.refuse(p, { ...to, x: 0 }, 'outside'); K.refuse(p, { ...to, z: z0 - 12 }, 'overlapsPath'); K.refuse(p, { ...to, id: 9999 }, 'notFound');
  assert.equal(p.cost(to), 0); must2(p, to);
  assert.deepEqual([a.x, a.price, a.served, a.earned, a.wear, a.phase, p.state.money], [g + 4, 5, served, earned, 0.3, 'loading', had]);
  assert.ok(a.seats.every((v) => v === null) && !a.queue.length && p.reachable(a.id));
  K.run(p, 1500); assert.ok(a.served > served, 'people come to the new place');
  must2(p, { ...to, x: g + 2 }); // over its own old place
  assert.ok(p.undo()); assert.equal(a.x, g + 4); K.run(p, 100); assert.ok(p.undo()); assert.equal(a.x, g - 12); assert.ok(p.redo()); K.run(p, 300);
  assert.equal(p.debug.repaired, 0);
});

test('park: a coaster takes its rails along, a full bin stays full', () => {
  const p = K.createPark({ seed: 2, money: 900000 }), A = p.state.map.area, track = READY_TRACKS[0].track;
  const spots: [number, number][] = []; for (let z = A.z; z < A.z + A.d; z += 2) for (let x = A.x; x < A.x + A.w; x += 2) if (p.check({ type: 'buildAttraction', what: 'coaster', x, z, rot: 0, track }).ok) spots.push([x, z]);
  assert.ok(spots.length > 1); const [x, z] = spots[0], [u, v] = spots[1];
  must2(p, { type: 'buildAttraction', what: 'coaster', x, z, rot: 0, track }); const a = p.state.attractions[0];
  must2(p, { type: 'moveAttraction', id: a.id, x: u, z: v, rot: 0 }); assert.deepEqual([a.x, a.z, a.track], [u, v, track]);
  assert.ok(!p.check({ type: 'moveAttraction', id: a.id, x: A.x, z: A.z, rot: 0 }).ok || spots.some((q) => q[0] === A.x && q[1] === A.z), 'rails must fit too');
  const free = (() => { for (let q = A.z; ; q++) if (p.check({ type: 'placeScenery', what: 'park_bin', x: A.x, z: q, rot: 0 }).ok) return q; })();
  const bin = K.put(p, 'park_bin', A.x, free); bin.full = 0.7; must2(p, { type: 'moveScenery', id: bin.id, x: A.x, z: free, rot: 1 });
  assert.deepEqual([bin.rot, bin.full], [1, 0.7]);
});
function must2(p: K.Park, c: Parameters<K.Park['do']>[0]) { K.must(p, c); }
