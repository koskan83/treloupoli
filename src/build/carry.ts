/** Somebody of the staff in your hand: a portrait at the pointer and coloured floors in the rooms. The person itself stays with the simulation until dropped. */
import * as THREE from 'three/webgpu';
import type { Person, Room } from '../core/types';
import { P } from '../palette';
import { makePad, type Pad } from './blueprint';

export interface Carry {
  /** null = off. `good` = where this person can go, `hot` = room under the pointer. */
  rooms(good: Room[] | null, hot?: { room: Room; ok: boolean } | null): void;
  /** portrait at the pointer */
  at(x: number, y: number, p: Person, pic: string, say: string, tone: 'ok' | 'bad' | ''): void;
  hideChip(): void;
  dispose(): void;
}
export function buildCarry(group: THREE.Group, ui: HTMLElement): Carry {
  const pads: Pad[] = [], chip = document.createElement('div');
  chip.className = 'bt-carry'; chip.hidden = true; ui.append(chip);
  let html = '';
  const pad = (i: number): Pad => { while (pads.length <= i) { const p = makePad(0.05, 0, 2); group.add(p.mesh); pads.push(p); } return pads[i]; };
  return {
    rooms(good, hot) {
      let n = 0;
      const put = (r: Room, c: number, fill: number): void => { const p = pad(n++); p.set(r.rect.x + 0.2, r.rect.z + 0.2, r.rect.w - 0.4, r.rect.d - 0.4); p.color(c, fill); p.mesh.visible = true; };
      for (const r of good ?? []) if (r.id !== hot?.room.id) put(r, P.green, 0.62);
      if (hot) put(hot.room, hot.ok ? P.yellow : P.red, 0.8);
      for (; n < pads.length; n++) pads[n].mesh.visible = false;
    },
    at(x, y, p, pic, say, tone) {
      const next = `<span>${pic}</span><b>${say}</b>`;
      if (html !== next) { html = next; chip.innerHTML = next; }
      chip.hidden = false; chip.dataset.tone = tone; chip.dataset.id = String(p.id);
      const half = chip.offsetWidth / 2 + 6;
      chip.style.transform = `translate(${Math.round(Math.min(Math.max(x, half), innerWidth - half))}px,${Math.round(Math.max(y, 120))}px)`;
    },
    hideChip() { chip.hidden = true; },
    dispose() { chip.remove(); for (const p of pads) { p.mesh.geometry.dispose(); (p.mesh.material as THREE.Material).dispose(); } },
  };
}
