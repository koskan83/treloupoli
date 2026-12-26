import type { Door, GameMap, ItemType, Rect, RoomType, Rot, SimApi } from './types.ts';
import * as sim from './sim.ts';

export { defaultMap } from './sim.ts';
export { bigMap } from './levels.ts';
export { grown } from './layout.ts';
/** Without `money` and `level` everything is free. A level brings its own money, goals and patients. */
export function createSim(opts?: { seed?: number; map?: GameMap; money?: number; level?: number }): SimApi { return sim.createSim(opts); }
/** Throws an Error with a message fit for the player if the data is broken or from another version. */
export function loadSim(json: string): SimApi { return sim.Sim.load(json); }

/** Reception, two surgeries, both treatment rooms, waiting corner, staff and a steady trickle of patients. Meant for the default map. */
export function demoLayout(s: SimApi): void {
  const must = (c: ReturnType<SimApi['do']>, what: string) => { if (!c.ok) throw new Error(`demoLayout: ${what}: ${c.problem}`); };
  const room = (type: RoomType, rect: Rect, door: Door) => {
    const items = s.autoFurnish(type, rect, door);
    if (!items) throw new Error(`demoLayout: cannot furnish ${type}`);
    must(s.do({ type: 'buildRoom', room: type, rect, door, items }), type);
  };
  const put = (type: ItemType, x: number, z: number, rot: Rot = 0) => must(s.do({ type: 'placeItem', item: { type, x, z, rot }, roomId: null }), type);
  room('gp', { x: 6, z: 6, w: 12, d: 10 }, { side: 's', at: 14 });
  room('deflation', { x: 18, z: 6, w: 10, d: 10 }, { side: 's', at: 24 });
  room('gp', { x: 32, z: 12, w: 10, d: 10 }, { side: 'w', at: 16 });
  room('pharmacy', { x: 6, z: 20, w: 10, d: 8 }, { side: 'e', at: 24 });
  put('reception_desk', 26, 22);
  put('bench', 7, 16); put('water_cooler', 11, 16);
  put('bench', 18, 16);
  put('bench', 41, 24, 3); put('plant_big', 40, 32);
  put('bench', 10, 33, 2); put('bench', 16, 33, 2); put('plant_big', 6, 32); put('trash_bin', 21, 33);
  for (const role of ['receptionist', 'doctor', 'nurse', 'doctor', 'nurse', 'handyman'] as const) must(s.do({ type: 'hire', role }), 'hire');
  must(s.do({ type: 'setArrivalRate', perMinute: 8 }), 'rate');
}
