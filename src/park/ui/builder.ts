/**
 * Building the rails of a coaster, piece by piece. Works on a draft that costs nothing until it is left: then ONE setTrack goes to the engine,
 * finished or not. The game stands still meanwhile; test rides run on the clock of this file.
 */
import * as THREE from 'three/webgpu';
import { P } from '../../palette';
import { ATTRACTIONS, footprint, place } from '../core/catalog';
import { MAX_PIECES, PIECES, distanceAt, frameAt, layoutOf, trackPrice, type Layout, type Piece } from '../core/coaster';
import type { SfxName } from '../../audio/types';
import type { Attraction, ParkApi, ParkCheck, ParkCommand } from '../core/types';
import type { Html } from './html';
import { readTrackCode, trackCode } from '../core/track-code';
import { I } from './icons';
import { esc } from './dom';
import { euro, feelings, reason } from './texts';

export interface BuilderCtx {
  sim: ParkApi; scene: THREE.Scene;
  /** sim.do with its sound */ run(c: ParkCommand): ParkCheck;
  /** the sound of this press; `n` = pieces on the track, higher and higher */ say(name: SfxName, n?: number): void;
  /** the park shows this track instead of the built one, train at `time`; null = as built */ draft(id: number | null, track?: string, time?: number): void;
  trackModel(track: string, id: number, from?: number): THREE.Object3D;
  /** keeps a point of the park in view */ watch(x: number, y: number, z: number): void;
  /** eyes in the front car, or back out */ ride(id: number | null): void;
  redraw(): void; still: boolean;
  /** rails came from a code */ coded(): void;
}
export interface Builder {
  readonly id: number; readonly inside: boolean;
  html(h: Html): string;
  act(name: string, arg?: string): void;
  /** a piece button under the mouse or in focus: shows what it would add */ hint(p: string | null): void;
  update(t: number, dt: number): void;
  /** what floats over the rails, if anything */ note(): { x: number; y: number; z: number; text: string } | null;
  /** hands the rails to the engine and clears up */ finish(): ParkCheck;
}
type Kind = Exclude<Piece, 'O'>;
const ORDER: Kind[] = ['s', 'l', 'r', 'L', 'R', 'u', 'U', 'c', 'd', 'D', 'o'];
const SHORT: Record<Kind, string> = { s: 'Ευθεία', l: 'Αριστερά', r: 'Δεξιά', L: 'Πλατιά', R: 'Πλατιά', u: 'Πάνω', U: 'Απότομα', c: 'Αλυσίδα', d: 'Κάτω', D: 'Απότομα', o: 'Λούπινγκ' };
const OK: ParkCheck = { ok: true };

export function openBuilder(ctx: BuilderCtx, a: Attraction): Builder {
  const { sim } = ctx, id = a.id, was = a.track ?? '', def = ATTRACTIONS.coaster, [w, d] = footprint(def.w, def.d, a.rot);
  let track = was, can = new Map<Kind, { piece: Piece; check: ParkCheck }>(), home: string | null | undefined, wait = 0, test: { t: number; inside: boolean; hold: number } | null = null, stuckAt: number | null = null, shown: string | null = null, /** the panel with the code is open; what it says */ coding: string | null = null;
  const f = [0, 0, 0, 0, 0, 0, 0, 0, 0], lay = (): Layout => layoutOf(track);
  const world = (x: number, y: number, z: number): [number, number, number] => { const [wx, wz] = place(def, a, x, z); return [wx, y, wz]; };

  // ---- arrow at the end of the rails, red mark where the train gives up, see-through next piece
  const group = new THREE.Group(), frame = new THREE.Group(); group.name = 'coaster_builder';
  frame.position.set(a.x + w / 2, 0, a.z + d / 2); frame.rotation.y = (a.rot * Math.PI) / 2; group.add(frame); ctx.scene.add(group);
  const mat = (c: number): THREE.MeshBasicNodeMaterial => new THREE.MeshBasicNodeMaterial({ color: c, transparent: true, depthTest: false });
  const next = mat(P.yellow), stop = mat(P.red), glass = new THREE.MeshStandardNodeMaterial({ color: P.teal, transparent: true, opacity: 0.6, roughness: 0.8, depthWrite: false });
  const cone = new THREE.ConeGeometry(0.62, 1.1, 20), shaft = new THREE.CylinderGeometry(0.24, 0.24, 0.8, 14).translate(0, -0.9, 0);
  const arrow = (m: THREE.Material): THREE.Group => { const g = new THREE.Group(); for (const q of [cone, shaft]) { const o = new THREE.Mesh(q, m); o.renderOrder = 8; g.add(o); } return g; };
  const tip = arrow(next), mark = arrow(stop), Y = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), base = new THREE.Vector3();
  mark.rotation.x = Math.PI; mark.visible = false; frame.add(tip, mark);
  let ghost: THREE.Object3D | null = null;
  const dropGhost = (): void => { ghost?.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); ghost?.removeFromParent(); ghost = null; shown = null; };

  const command = (t: string) => ({ type: 'setTrack', id, track: t }) as const;
  const changed = (follow = true): void => {
    dropGhost(); test = null; stuckAt = null; ctx.draft(id, track, 0);
    const l = lay();
    can = new Map(ORDER.map((k) => {
      let piece: Piece = k, check = l.closed ? OK : sim.check(command(track + k));
      if (k === 'o' && !check.ok) { const c = sim.check(command(track + 'O')); if (c.ok) { piece = 'O'; check = c; } }
      return [k, { piece, check }];
    }));
    home = l.closed ? '' : undefined; wait = 0.12;
    if (l.ride.stuck !== null) stuckAt = l.ride.stuck;
    frameAt(l, l.length, f); base.set(f[0], f[1], f[2]); dir.set(f[3], f[4], f[5]);
    tip.visible = !l.closed; tip.quaternion.setFromUnitVectors(Y, dir);
    if (stuckAt !== null) { frameAt(l, stuckAt, f); mark.position.set(f[0], f[1] + 3.4, f[2]); }
    mark.visible = stuckAt !== null;
    if (follow) ctx.watch(...world(base.x, base.y, base.z));
    ctx.redraw();
  };
  const startTest = (inside: boolean): void => { dropGhost(); test = { t: 0, inside, hold: 0 }; if (inside) ctx.ride(id); ctx.redraw(); };
  const stopTest = (): void => { if (test?.inside) ctx.ride(null); test = null; ctx.draft(id, track, 0); ctx.redraw(); };
  const say = (l: Layout): string => {
    if (l.closed) return l.ride.stuck === null ? 'Έτοιμο! Το τρένο γυρίζει μέχρι τον σταθμό.' : 'Το τρένο κολλάει εκεί που δείχνει το βέλος. Πήγαινε πίσω και ξεκίνα πιο ψηλά ή βάλε αλυσίδα.';
    if (!track) return 'Ξεκίνα με ανηφόρα. Μια αλυσίδα τραβάει το τρένο ως πάνω!';
    if (track.length >= MAX_PIECES) return 'Οι ράγες τελείωσαν. Πήγαινε λίγο πίσω.';
    if (l.ride.stuck !== null) return 'Ως εδώ δεν φτάνει το τρένο. Ξεκίνα πιο ψηλά ή βάλε αλυσίδα στην ανηφόρα.';
    if ([...can.values()].every((c) => !c.check.ok)) return 'Από εδώ δεν χωράει τίποτα άλλο. Πάτα «Πίσω».';
    if (home === null) return 'Από εδώ δεν βρίσκω δρόμο για τον σταθμό. Πήγαινε λίγο πίσω.';
    if (![...track].some((c) => c === 'd' || c === 'D')) return 'Τώρα άφησέ το να κατηφορίσει!';
    return 'Βάλε ό,τι σου αρέσει. Μετά πάτα «Κλείσε τη διαδρομή».';
  };
  changed(); 
  return {
    id,
    get inside() { return !!test?.inside; },
    html({ btn }) {
      const l = lay(), free = sim.state.money === null, cost = sim.cost(command(track));
      if (test) return `<div class="bt-panel bt-holding pk-testbar">${I.train}<div class="bt-say"><b>Δοκιμαστική βόλτα</b><p>${test.inside ? 'Κρατήσου καλά!' : 'Κοίτα το τρένο'}</p></div>${test.inside ? '' : btn('rail:inside', `${I.eye}<span>Μπες μέσα</span>`, { cls: 'bt-wide' })}${btn('rail:stop', `${I.x}<span>Σταμάτα</span>`, { cls: 'bt-wide bt-go', tip: 'Σταμάτα', key: 'Esc' })}</div>`;
      if (coding !== null) {
        const mine = track ? trackCode(track) : '';
        return `<div class="bt-panel pk-build pk-code"><div class="pk-bhead">${I.code}<div class="bt-say"><b>Κωδικός για τρενάκι</b><p role="status">${coding || 'Στείλε τον δικό σου σε έναν φίλο ή γράψε τον δικό του.'}</p></div>${btn('rail:code', I.x, { cls: 'bt-sq', label: 'Πίσω στις ράγες' })}</div>
          ${mine ? `<div class="pk-coderow"><output aria-label="Ο κωδικός σου">${mine}</output>${btn('rail:copy', `${I.save}<span>Αντίγραψε</span>`, { cls: 'bt-wide' })}${'share' in navigator ? btn('rail:send', `${I.share}<span>Στείλε</span>`, { cls: 'bt-wide' }) : ''}</div>` : ''}
          <div class="pk-coderow"><input type="text" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="TR-…" aria-label="Κωδικός από φίλο">${btn('rail:use', `${I.ok}<span>Φτιάξ’ το</span>`, { cls: 'bt-wide bt-go' })}</div></div>`;
      }
      const piece = (k: Kind): string => {
        const { check } = can.get(k)!, off = l.closed || !check.ok, p = PIECES[k], why = l.closed ? 'Η διαδρομή έκλεισε' : check.ok ? '' : reason(check);
        return btn(`rail:add:${k}`, `${I[`rail_${k}`]}<span>${SHORT[k]}</span>${free ? '' : `<em>${euro(p.price)}</em>`}`, { cls: 'pk-piece', off, tip: why ? `${p.name}. ${why}` : p.name, label: `${p.name}${free ? '' : `, ${euro(p.price)}`}${why ? `. ${why}` : ''}`, x: ` data-piece="${k}"` });
      };
      const ready = l.closed && l.ride.stuck === null, rides = l.length > 11;
      return `<div class="bt-panel pk-build"><div class="pk-bhead"><div class="bt-say"><b>${track ? 'Φτιάξε τις ράγες' : 'Το τρενάκι σου'}</b><p role="status">${esc(say(l))}</p></div>${track ? feelings(l.feel) : ''}${free ? '' : `<div class="pk-bcost" role="img" aria-label="Ράγες: ${euro(cost)}"><b>${cost < 0 ? '+' : ''}${euro(Math.abs(cost))}</b><small>${cost < 0 ? 'παίρνεις πίσω' : 'οι ράγες'}</small></div>`}</div>
        <div class="pk-pieces" role="group" aria-label="Κομμάτια">${ORDER.map(piece).join('')}</div>
        <div class="pk-brow">${btn('rail:back', `${I.undo}<span>Πίσω</span>`, { cls: 'bt-wide pk-back', off: !track, tip: 'Βγάλε το τελευταίο κομμάτι', key: 'Backspace', label: 'Πίσω: βγάλε το τελευταίο κομμάτι' })}${btn('rail:clear', I.trash, { cls: 'bt-sq', off: !track, tip: 'Από την αρχή' })}${btn('rail:code', I.code, { cls: 'bt-sq', tip: 'Κωδικός για φίλους', label: 'Κωδικός: στείλε το τρενάκι σου ή φτιάξε ενός φίλου' })}
          ${l.closed ? '' : btn('rail:close', `${I.rail_close}<span>Κλείσε τη διαδρομή</span>`, { cls: `bt-wide${track.length > 3 ? ' bt-go' : ''}`, off: !track || !home, tip: 'Φτιάχνει μόνο του τον δρόμο ως τον σταθμό' })}
          ${btn('rail:test', `${I.train}<span>Δοκίμασε</span>`, { cls: 'bt-wide', off: !rides, tip: 'Στείλε το τρένο άδειο', key: 'Space' })}${btn('cancel', `${I.ok}<span>Τέλος</span>`, { cls: `bt-wide${ready ? ' bt-go' : ''}`, tip: 'Τέλος', key: 'Esc' })}</div></div>`;
    },
    act(name, arg) {
      if (name === 'stop') { stopTest(); return; }
      if (name === 'inside') { startTest(true); return; }
      if (test) return;
      switch (name) {
        case 'add': { const c = can.get(arg as Kind); if (c?.check.ok && !lay().closed) { track += c.piece; changed(); ctx.say('tap', track.length); } else ctx.say('nope'); break; }
        case 'back': ctx.say(track ? 'undo' : 'nope'); if (track) { track = track.slice(0, -1); changed(); } break;
        case 'clear': ctx.say('remove'); track = ''; changed(); break;
        case 'close': {
          const way = home ?? sim.wayHome(id, track); if (!way) { ctx.say('nope'); break; }
          const c = sim.check(command(track + way)); if (!c.ok) { ctx.say('nope'); home = null; ctx.redraw(); break; }
          track += way; ctx.say('place'); changed(false); startTest(false); break;
        }
        case 'test': if (lay().length > 11) startTest(false); break;
        case 'code': coding = coding === null ? '' : null; ctx.redraw(); break;
        case 'copy': void navigator.clipboard?.writeText(trackCode(track)).then(() => { coding = 'Αντιγράφηκε! Στείλε τον όπου θέλεις.'; }, () => { coding = 'Κράτα πατημένο τον κωδικό για να τον αντιγράψεις.'; }).then(() => { if (coding !== null) ctx.redraw(); }); break;
        case 'send': navigator.share({ title: 'Τρελούπολη', text: `Φτιάξε το τρενάκι μου στην Τρελούπολη! Κωδικός: ${trackCode(track)}` }).catch(() => { /* the player thought better of it */ }); break;
        case 'use': {
          const t = readTrackCode(arg ?? ''), c = t && sim.check(command(t));
          if (!t || !c || !c.ok) { ctx.say('nope'); coding = !t ? 'Αυτός ο κωδικός δεν είναι σωστός. Κοίτα τον ξανά!' : c && !c.ok && c.problem !== 'noMoney' ? 'Αυτό το τρενάκι δεν χωράει εδώ. Πήγαινε τον σταθμό πιο μέσα στο πάρκο.' : 'Δεν φτάνουν τα χρήματα για αυτό το τρενάκι.'; ctx.redraw(); break; }
          coding = null; track = t; changed(false); ctx.say('place'); ctx.coded(); if (lay().closed) startTest(false); break;
        }
      }
    },
    hint(p) {
      if (p === shown || test) return; dropGhost(); shown = p;
      const c = p ? can.get(p as Kind) : undefined; if (!c?.check.ok || lay().closed) return;
      ghost = ctx.trackModel(track + c.piece, id, lay().length - 0.05);
      ghost.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = glass; o.renderOrder = 6; } }); frame.add(ghost);
    },
    update(t, dt) {
      if (home === undefined && (wait -= dt) <= 0) { home = sim.wayHome(id, track); ctx.redraw(); } // looked for once the clicking pauses
      const hop = ctx.still ? 0.4 : 0.4 + Math.abs(Math.sin(t * 4)) * 0.5;
      tip.position.copy(base).addScaledVector(dir, 1.6 + hop); if (!test) tip.visible = !lay().closed && !ghost; else tip.visible = false;
      if (stuckAt !== null) mark.position.y = f[1] + 2.6 + hop;
      mark.visible = stuckAt !== null && !test?.inside;
      if (!test) return;
      const l = lay(); test.t += dt;
      if (test.t >= l.ride.time) { test.t = l.ride.time; if ((test.hold += dt) > (l.ride.stuck === null && l.closed ? 0.4 : 1.6)) { stopTest(); return; } }
      ctx.draft(id, track, test.t);
      if (!test.inside) { frameAt(l, distanceAt(l, test.t), F); ctx.watch(...world(F[0], F[1], F[2])); }
    },
    note() {
      if (stuckAt === null || test?.inside) return null;
      const [x, y, z] = world(mark.position.x, mark.position.y + 1, mark.position.z); return { x, y, z, text: 'Εδώ σταματάει το τρένο' };
    },
    finish() {
      if (test?.inside) ctx.ride(null);
      dropGhost(); group.removeFromParent(); for (const m of [next, stop, glass]) m.dispose(); cone.dispose(); shaft.dispose();
      const c = track === was ? OK : ctx.run(command(track));
      ctx.draft(null); return c;
    },
  };
}
const F = [0, 0, 0, 0, 0, 0, 0, 0, 0];
/** price of the station with these rails */
export const wholePrice = (track: string): number => ATTRACTIONS.coaster.price + trackPrice(track);
