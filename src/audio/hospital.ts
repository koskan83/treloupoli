/** What is heard from the hospital, and which song plays. Gets the engine from main.ts. */
import type { GameState, HappeningKind, Room, RoomType, SimEvent } from '../core/types.ts';
import { Place, byId, type Limits, type View } from './place.ts';
import type { Audio, SfxName } from './types.ts';

/** what a room sounds like when somebody's turn begins */
export const ROOM_SOUND: Record<RoomType, [name: SfxName, pitch: number]> = {
  gp: ['boing', 1.25], /* the little hammer on the knee */ deflation: ['boing', 0.75], pharmacy: ['bubbles', 1.15], scanner: ['zap', 1.2], salon: ['whirr', 1.25], wash: ['bubbles', 0.8], thaw: ['whirr', 0.8], workshop: ['zap', 0.8],
  toilet: ['door', 1.1], staffroom: ['chime', 0.9], training: ['stamp', 1.2], research: ['bubbles', 1.35],
};
const HAPPENING: Record<HappeningKind, SfxName> = { emergency: 'horn', epidemic: 'horn', vip: 'party' };
const LIMITS: Limits = {
  coin: { gap: 0.4, per10: 4, spare: 1.5 }, door: { gap: 4, per10: 1.5, spare: 1 }, chime: { gap: 6, per10: 1, spare: 1 }, stamp: { gap: 1.5, per10: 2, spare: 1 },
  boing: { gap: 1.5, per10: 2 }, bubbles: { gap: 1.5, per10: 2 }, zap: { gap: 1.5, per10: 2 }, whirr: { gap: 1.5, per10: 2 },
  cured: { gap: 0.8, per10: 4 }, giggle: { gap: 2, per10: 2 }, sad: { gap: 2, per10: 2 },
};
const middle = (r: Room | undefined): { x: number; z: number } | null => (r ? { x: r.rect.x + r.rect.w / 2, z: r.rect.z + r.rect.d / 2 } : null);

export class HospitalSound extends Place {
  constructor(audio: Audio, now: () => number, rnd: () => number = Math.random) { super(audio, LIMITS, now, rnd); }
  update(s: GameState, view: View, fov: number, aspect: number, speed: number, evening: number): void {
    const heard = this.step(view, fov, aspect, speed, evening);
    this.audio.song(this.menu || this.backdrop ? 'menu' : evening > 0.5 ? 'evening' : 'hospital');
    if (!heard) return;
    this.loop('ward', s.rooms.length ? 0.3 : 0.12);
    this.crowd(s.people, 0.6);
    this.loop('crickets', 0.3 * evening);
  }
  event(s: GameState, e: SimEvent): void {
    switch (e.type) {
      case 'arrived': this.say(this.rnd() < 0.75 ? 'door' : 'chime', byId(s.people, e.personId), { volume: 0.7 }); break;
      case 'registered': this.say('stamp', byId(s.people, e.personId), { volume: 0.7 }); break;
      // the cure and its fee come in the same moment
      case 'paid': if (e.amount > 0) this.say('coin', byId(s.people, e.personId), { volume: 0.6, delay: 0.35 }); break;
      case 'treatmentStart': { const r = byId(s.rooms, e.roomId); if (r) { const [name, pitch] = ROOM_SOUND[r.type]; this.say(name, middle(r), { pitch, volume: 0.8 }); } break; }
      case 'cured': { const p = byId(s.people, e.personId); if (this.say('cured', p) && this.rnd() < 0.35) this.say('giggle', p, { delay: 0.6, volume: 0.8 }); break; }
      case 'leftAngry': this.say('sad', byId(s.people, e.personId)); break;
      case 'smoking': this.tell('smoke', middle(byId(s.rooms, e.roomId))); break;
      case 'broke': this.tell('bang', middle(byId(s.rooms, e.roomId))); break;
      case 'repaired': this.tell('fixed', middle(byId(s.rooms, e.roomId))); break;
      case 'researched': this.tell('idea'); break;
      case 'round': case 'power': this.tell('cheer'); break;
      case 'trained': this.tell('cheer', byId(s.people, e.personId)); break;
      case 'happening': this.tell(e.what === 'won' ? 'cheer' : e.what === 'lost' ? 'sad' : e.what === 'started' && e.kind === 'emergency' ? 'chime' : HAPPENING[e.kind]); break; // an emergency has blown its horn when it was offered
    }
  }
}
