import assert from 'node:assert/strict';
import test from 'node:test';
import { createSim } from './helpers.ts';
import { advice, least } from '../src/build/advice.ts';
import { createSim as create, demoLayout } from '../src/core/index.ts';
import { LEVELS } from '../src/core/levels.ts';

test('an empty hospital is told step by step what it needs', () => {
  const s = createSim({ seed: 1, money: 20000 });
  assert.equal(advice(s.state)?.act, 'take:reception_desk');
  s.state.desks.push({ itemId: 999, queue: [], patientId: null, staffId: null });
  assert.equal(advice(s.state)?.act, 'room:gp');
});
test('long lines ask for one more room, and not on and off with every patient', () => {
  const s = createSim({ seed: 1, money: 20000 }); demoLayout(s);
  const g = s.state.rooms.filter((r) => r.type === 'gp'), fill = (n: number) => g.forEach((r) => { r.queue = Array.from({ length: n }, (_, i) => 5000 + i); });
  for (const p of [...s.state.people]) if (p.kind === 'patient') s.state.people.splice(s.state.people.indexOf(p), 1);
  fill(4); assert.notEqual(advice(s.state)?.key, 'more:gp');
  fill(6); assert.equal(advice(s.state)?.key, 'more:gp'); assert.equal(advice(s.state)?.save, undefined);
  fill(4); assert.equal(advice(s.state, 'more:gp')?.key, 'more:gp');
  fill(2); assert.notEqual(advice(s.state, 'more:gp')?.key, 'more:gp');
  fill(6); s.state.money = 50; assert.equal(advice(s.state)?.save, least('gp') + 300);
});
test('every level starts with an advice that its rooms allow', () => {
  for (const l of LEVELS) {
    const s = create({ seed: 1, level: l.id }), a = advice(s.state); if (!a) continue;
    const [what, type] = a.act.split(':'); if (what === 'room') assert.ok(s.state.unlocked.includes(type as never), `level ${l.id}: ${type} is locked`);
  }
});
