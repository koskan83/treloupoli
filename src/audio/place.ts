/** What the sounds of both places share: where the ear is, and how much may be heard at once. No Web Audio in here: the tests run it in node. */
import type { Audio, Ear, LoopName, PlayOptions, SfxName } from './types.ts';

export interface View { readonly x: number; readonly z: number; readonly dist: number; readonly yaw: number }
/** Real seconds between two of a kind, and how many in ten seconds. `spare`: how many of the common places must be left, so that coins never push out a cure. */
export interface Limit { gap: number; per10: number; spare?: number }
export type Limits = Partial<Record<SfxName, Limit>>;
/** all ordinary sounds of the place together, in ten real seconds, at any speed of the game */
export const TOTAL = 9;
const BURST = 4, TELL_GAP = 3, USUAL: Limit = { gap: 1, per10: 3 };
/** seconds between two looks at the loops */
const BEAT = 0.2, BEAT_RIDING = 0.1;

/** `per10` in ten seconds on average, at most `cap` in one go */
class Bucket {
  private left: number; private at = -1e9; private rate: number; private cap: number;
  constructor(per10: number, cap: number) { this.rate = per10 / 10; this.cap = this.left = cap; }
  has(now: number, spare = 0): boolean { this.left = Math.min(this.cap, this.left + (now - this.at) * this.rate); this.at = now; return this.left >= 1 + spare; }
  take(): void { this.left--; }
}

/** how much ground is seen across */
export const groundWidth = (dist: number, fov: number, aspect: number): number => 2 * dist * Math.tan((fov * Math.PI) / 360) * aspect;

export abstract class Place {
  protected audio: Audio; protected now: () => number; protected rnd: () => number;
  /** the start menu is in front: its song, and nothing from the place */ menu = false;
  /** only a picture behind the menu: silent although it moves */ backdrop = false;
  protected ear: Ear = { x: 0, z: 0, width: 40, yaw: 42 };
  protected speed = 1; protected evening = 0;
  private limits: Limits; private all = new Bucket(TOTAL, BURST); private kinds = new Map<SfxName, { bucket: Bucket; last: number }>(); private beatAt = -1e9; private quiet = true; private told = new Map<SfxName, number>();
  constructor(audio: Audio, limits: Limits, now: () => number, rnd: () => number) { this.audio = audio; this.limits = limits; this.now = now; this.rnd = rnd; }

  /** Every frame. `evening` 0..1 as the light has it. */
  protected step(view: View, fov: number, aspect: number, speed: number, evening: number, riding = false): boolean {
    const now = this.now(), a = this.audio, e = this.ear;
    this.speed = speed; this.evening = evening; this.quiet = speed === 0 || this.backdrop;
    if (!riding) { e.x = view.x; e.z = view.z; e.yaw = view.yaw; e.width = groundWidth(view.dist, fov, aspect); a.listen(e); }
    a.hush(this.quiet);
    if (now - this.beatAt < (riding ? BEAT_RIDING : BEAT)) return false;
    this.beatAt = now;
    return !this.quiet; // silent loops are not refreshed: the engine drops them, which saves a phone some work
  }
  /** how loud the engine will make something there (0..1), see from() in engine.ts */
  protected loudAt(x: number, z: number): number {
    const e = this.ear, near = Math.max(0, 1 - Math.hypot(x - e.x, z - e.z) / ((e.width * 0.5 + 4) * 1.7));
    return near * near * (3 - 2 * near) * Math.min(1, Math.max(0.3, 26 / e.width));
  }
  /** An ordinary sound: only when it is near enough to be heard, and only so many. */
  protected say(name: SfxName, at: { x: number; z: number } | null | undefined, o?: PlayOptions): boolean {
    if (this.quiet || !at || this.loudAt(at.x, at.z) < 0.04) return false;
    const now = this.now(), lim = this.limits[name] ?? USUAL;
    let k = this.kinds.get(name); if (!k) this.kinds.set(name, (k = { bucket: new Bucket(lim.per10, Math.max(1, lim.per10 / 3)), last: -1e9 }));
    if (now - k.last < lim.gap || !k.bucket.has(now) || !this.all.has(now, (lim.spare ?? 0) + (this.speed > 2 ? 0.8 : 0))) return false;
    k.last = now; k.bucket.take(); this.all.take();
    this.audio.play(name, { ...o, x: at.x, z: at.z, volume: (o?.volume ?? 1) * (this.speed > 2 ? 0.7 : this.speed > 1 ? 0.85 : 1) });
    return true;
  }
  /** Rare and important: always heard. From its place when that is in the picture, otherwise softly from nowhere. */
  protected tell(name: SfxName, at?: { x: number; z: number } | null, o?: PlayOptions): void {
    const now = this.now(); if (this.quiet || now - (this.told.get(name) ?? -1e9) < TELL_GAP) return;
    this.told.set(name, now);
    const loud = at ? this.loudAt(at.x, at.z) : 0;
    if (at && loud > 0.1) this.audio.play(name, { ...o, x: at.x, z: at.z, volume: Math.max(1, 0.4 / loud) }); else this.audio.play(name, { ...o, volume: 0.3 });
  }
  /** Murmur by the number of people in the picture. */
  protected crowd(people: readonly { x: number; z: number }[], most: number): void {
    const r = this.ear.width * 0.5 + 4; let n = 0;
    for (const p of people) if ((p.x - this.ear.x) ** 2 + (p.z - this.ear.z) ** 2 < r * r) n++;
    this.audio.loop('crowd', (most * n) / (n + 30), { rate: Math.min(1, n / 80) });
  }
  protected loop(name: LoopName, level: number, rate?: number): void { this.audio.loop(name, level, rate === undefined ? undefined : { rate }); }
}
export const byId = <T extends { id: number }>(list: readonly T[], id: number): T | undefined => { for (const o of list) if (o.id === id) return o; return undefined; };
