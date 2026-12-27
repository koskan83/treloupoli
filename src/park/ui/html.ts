/** What the panels need to draw themselves. State and clicks live in index.ts. */
import type { ParkLook, StaffRole } from '../core/types';
import type { Btn } from './dom';
import type { Outfit } from '../../prizes';
import type { What } from './spots';

export type ThumbKey = `item:${What}` | `look:${ParkLook}` | `wear:${Outfit}`;
export interface Html {
  btn: Btn;
  pic(k: ThumbKey, cls?: string): string;
  /** price tag, red when the money does not reach */ tag(price: number): string;
  hire(role: StaffRole, cls?: string): string;
}
