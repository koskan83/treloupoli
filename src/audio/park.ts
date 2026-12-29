/** What is heard from the park, and which song plays. Gets the engine from main.ts. Where a train is and how fast comes from the same pure maths that draws it. */
import { ATTRACTIONS, SCENERY, footprint, place, statsOf } from '../park/core/catalog.ts';
import { CAR_GAP, distanceAt, layoutOf, onTrack, type Layout } from '../park/core/coaster.ts';
import { newPose, rideClock } from '../park/core/motion.ts';
import { paradeAt, weatherOf } from '../park/core/days.ts';
import { TICKS_PER_SECOND, type Attraction, type AttractionType, type ParkEvent, type ParkState } from '../park/core/types.ts';
import { Place, byId, type Limits, type View } from './place.ts';
import type { Audio, LoopName, SfxName } from './types.ts';

/** act: when a ride starts, or a stand sells something. now: heard now and then while it runs, about every so many seconds */
export const PARK_SOUND: Record<AttractionType, { act: [name: SfxName, pitch: number]; now?: [name: SfxName, pitch: number, every: number]; loop?: LoopName }> = {
  carousel: { act: ['bell', 1.1], loop: 'organ' }, ferris_wheel: { act: ['bell', 0.85] }, teacups: { act: ['bell', 1.3], now: ['giggle', 1.1, 7] },
  pirate_ship: { act: ['horn', 0.7], now: ['scream', 0.95, 6] }, bumper_cars: { act: ['bell', 1], now: ['boing', 1.2, 5] }, coaster: { act: ['horn', 1.1], loop: 'train' },
  drop_tower: { act: ['bell', 0.95], now: ['scream', 1.1, 7] }, flume: { act: ['splash', 0.9], now: ['splash', 1, 6] }, haunted: { act: ['horn', 0.55], now: ['scream', 1.05, 9] }, park_train: { act: ['horn', 1.35], now: ['bell', 1.4, 9] },
  popcorn: { act: ['coin', 1] }, ice_cream: { act: ['coin', 1.08] }, lemonade: { act: ['coin', 0.94] }, balloons: { act: ['coin', 1.15] }, toilets: { act: ['door', 1] },
};
const LIMITS: Limits = {
  coin: { gap: 0.4, per10: 3, spare: 1.5 }, door: { gap: 3, per10: 1, spare: 1.5 }, gate: { gap: 5, per10: 1, spare: 1 }, bell: { gap: 2, per10: 2 }, horn: { gap: 4, per10: 1.5 },
  giggle: { gap: 1.5, per10: 2.5, spare: 0.5 }, sad: { gap: 2, per10: 1.5 }, dizzy: { gap: 2, per10: 1.5 }, boing: { gap: 1.5, per10: 2, spare: 1 }, scream: { gap: 1.5, per10: 3 }, bang: { gap: 0.25, per10: 12 },
};
/** all loops together: every one costs a phone something */
export const LOOPS_AT_ONCE = 6;
/** units per second: from here down a hill people scream; this is as fast as the train can sound */
const SCREAM = 5.5, FAST = 13;

export interface Train { x: number; z: number; /** way it is heading in the world */ dx: number; dz: number; /** steepness, below 0 = down */ slope: number; /** units per second */ v: number; lift: boolean }
const pose = newPose(), pose2 = newPose(), C = [1, 0, -1, 0], S = [0, 1, 0, -1];
const onChain = (l: Layout, s: number): boolean => { for (let i = 0; i < l.chain.length; i++) if (l.chain[i] && s >= l.starts[i + 1] && s < l.starts[i + 2]) return true; return false; };
/** The train of a coaster now, also while it stands in the station; false = it has no finished rails. */
export function trainOf(a: Attraction, out: Train): boolean {
  if (a.type !== 'coaster' || !a.track) return false;
  const l = layoutOf(a.track); if (!l.closed || l.ride.stuck !== null) return false;
  const run = a.phase === 'running', t = rideClock(a, statsOf(a).time), s = distanceAt(l, t);
  // the end of the run is the station again, so distances are only compared inside it
  const t1 = Math.min(t + 0.1, l.ride.time - 0.1), t0 = Math.max(0, t1 - 0.2);
  out.v = run && t1 > t0 ? Math.max(0, (distanceAt(l, t1) - distanceAt(l, t0)) / (t1 - t0)) : 0;
  onTrack(l, s, 0, 0, 0, pose); onTrack(l, s + 1, 0, 0, 0, pose2);
  [out.x, out.z] = place(ATTRACTIONS.coaster, a, pose.x, pose.z);
  const dx = pose2.x - pose.x, dz = pose2.z - pose.z;
  out.dx = dx * C[a.rot] + dz * S[a.rot]; out.dz = dz * C[a.rot] - dx * S[a.rot]; out.slope = pose2.y - pose.y;
  out.lift = run && out.v > 0.1 && (onChain(l, s) || onChain(l, s + CAR_GAP));
  return true;
}
const middle = (o: { x: number; z: number; rot: number }, def: { w: number; d: number }): { x: number; z: number } => { const [w, d] = footprint(def.w, def.d, o.rot); return { x: o.x + w / 2, z: o.z + d / 2 }; };
const centre = (a: Attraction | undefined): { x: number; z: number } | null => (a ? middle(a, ATTRACTIONS[a.type]) : null);

interface Wanted { id: string; name: LoopName; key: number; x: number; z: number; level: number; rate: number | undefined; loud: number }

export class ParkSound extends Place {
  /** the coaster the player sits in */ riding: number | null = null;
  private train: Train = { x: 0, z: 0, dx: 0, dz: 1, slope: 0, v: 0, lift: false };
  private front = { x: 0, z: 0, yaw: 0 };
  private playing = new Map<string, Wanted>();
  /** coasters whose train is on its way down: one scream each time */ private falling = new Set<number>();
  /** rides that run: when to be heard next */ private due = new Map<number, number>();
  constructor(audio: Audio, now: () => number, rnd: () => number = Math.random) { super(audio, LIMITS, now, rnd); }

  update(s: ParkState, view: View, fov: number, aspect: number, speed: number, evening: number): void {
    const seat = this.riding === null ? undefined : byId(s.attractions, this.riding), first = !!seat && trainOf(seat, this.train), heard = this.step(view, fov, aspect, speed, evening, first);
    this.audio.song(this.menu || this.backdrop ? 'menu' : evening > 0.5 ? 'evening' : 'park');
    if (!heard) { if (speed === 0 || this.backdrop) { this.playing.clear(); this.audio.dim(1); } return; }
    if (first) { const t = this.train, e = this.ear; e.x = t.x; e.z = t.z; e.width = 22; e.yaw = (Math.atan2(-t.dx, -t.dz) * 180) / Math.PI; this.audio.listen(e); }

    const far = first ? 0.4 : 1, wind = first ? Math.min(1, this.train.v / FAST) : 0;
    this.loop('birds', 0.32 * (1 - evening) * far); this.loop('crickets', 0.3 * evening * far); this.crowd(s.people, 0.6 * far);
    this.loop('wind', wind * 0.9, wind);
    const rain = weatherOf(s) === 'rain'; this.loop('fountain', rain ? 0.42 * far : 0, 0.8);
    let organ = 0;
    const list: Wanted[] = [];
    const want = (name: LoopName, key: number, x: number, z: number, level: number, rate?: number, always = false): void => {
      const id = `${name}.${key}`, loud = always ? 9 : this.loudAt(x, z) * level * (this.playing.has(id) ? 1.2 : 1); // what plays already stays unless something is clearly nearer
      if (loud > 0.02) list.push({ id, name, key, x, z, level, rate, loud });
    };
    for (const a of s.attractions) {
      const run = a.phase === 'running' && !a.broken, p = PARK_SOUND[a.type], mine = first && a.id === this.riding;
      if (!run) { this.falling.delete(a.id); this.due.delete(a.id); continue; }
      if (p.loop === 'organ') { const c = centre(a)!; organ = Math.max(organ, this.loudAt(c.x, c.z)); want('organ', a.id, c.x, c.z, 0.6); }
      if (p.loop === 'train' && trainOf(a, this.train)) {
        const t = this.train; want('train', a.id, t.x, t.z, (mine ? 0.95 : 0.6) * Math.min(1, 0.25 + t.v / 8), Math.min(1, (t.v * Math.sqrt(speed)) / FAST), mine);
        if (t.lift) want('chain', a.id, t.x, t.z, mine ? 0.7 : 0.45, Math.min(1, 0.4 * speed), mine);
        const down = t.slope < -0.25 && t.v > SCREAM;
        if (!down) { if (t.slope > -0.1) this.falling.delete(a.id); } else if (!this.falling.has(a.id) && a.seats.some((q) => q !== null)) { this.falling.add(a.id); this.say('scream', t, { pitch: 0.92 + (a.id % 5) * 0.05, volume: mine ? 1 : 0.8 }); }
      }
      if (p.now) {
        const [name, pitch, every] = p.now, at = this.due.get(a.id), now = this.now();
        if (at === undefined || now >= at) { this.due.set(a.id, now + every * (0.6 + this.rnd() * 0.8)); if (at !== undefined) this.say(name, centre(a), { pitch, volume: 0.65 }); }
      }
    }
    const march = s.fun?.party; // the music goes along with the parade
    if (march?.what === 'parade' && paradeAt(march, (s.tick - march.since) / TICKS_PER_SECOND, 5, this.front)) { organ = Math.max(organ, this.loudAt(this.front.x, this.front.z)); want('organ', -1, this.front.x, this.front.z, 0.8); }
    for (const f of s.scenery) if (f.type === 'fountain' || f.type === 'color_fountain') { const c = middle(f, SCENERY[f.type]); want('fountain', f.id, c.x, c.z, 0.5); }

    this.audio.dim(this.audio.sound ? Math.min(first ? 0.6 : 1, 1 - 0.85 * Math.min(1, organ * 1.6)) : 1); // two waltzes at once are noise
    const room = LOOPS_AT_ONCE - (evening < 0.97 ? 1 : 0) - (evening > 0.03 ? 1 : 0) - 1 - (first ? 1 : 0) - (rain ? 1 : 0);
    if (list.length > room) { list.sort((p, q) => q.loud - p.loud); list.length = room; }
    for (const [id, o] of this.playing) if (!list.some((n) => n.id === id)) { this.playing.delete(id); this.audio.loop(o.name, 0, { key: o.key }); }
    for (const o of list) { this.playing.set(o.id, o); this.audio.loop(o.name, o.level, { key: o.key, rate: o.rate, x: o.x, z: o.z }); }
  }

  /** a firework opens */
  boom(x: number, z: number): void { this.say('bang', { x, z }, { pitch: 0.6 + this.rnd() * 0.35, volume: 0.55 }); }

  event(s: ParkState, e: ParkEvent): void {
    switch (e.type) {
      case 'arrived': this.say('gate', byId(s.people, e.personId), { volume: 0.6 }); break;
      case 'rideStart': { const a = byId(s.attractions, e.id); if (a) { const [name, pitch] = PARK_SOUND[a.type].act; this.say(name, centre(a), { pitch, volume: 0.7 }); } break; }
      case 'paid': { const a = byId(s.attractions, e.id); if (a && e.amount > 0 && ATTRACTIONS[a.type].kind === 'shop') { const [name, pitch] = PARK_SOUND[a.type].act; this.say(name, centre(a), { pitch, volume: 0.6 }); } break; }
      case 'leftHappy': this.say('giggle', byId(s.people, e.personId), { volume: 0.7 }); break;
      case 'leftSad': this.say('sad', byId(s.people, e.personId), { volume: 0.8 }); break;
      case 'dizzy': this.say('dizzy', byId(s.people, e.personId), { volume: 0.8 }); break;
      case 'round': case 'power': this.tell('cheer'); break;
      case 'happening': this.tell(e.what === 'won' ? 'cheer' : e.what === 'lost' ? 'dizzy' : e.kind === 'ducks' ? 'boing' : 'party'); break;
      case 'duck': this.audio.play('boing', { pitch: 1.35 + this.rnd() * 0.25, volume: 0.7 }); this.audio.play('coin', { volume: 0.5 }); break;
      case 'party': this.tell('party'); break;
      case 'smoking': this.tell('smoke', centre(byId(s.attractions, e.id))); break;
      case 'broke': this.tell('bang', centre(byId(s.attractions, e.id))); break;
      case 'repaired': this.tell('fixed', centre(byId(s.attractions, e.id))); break;
    }
  }
}
