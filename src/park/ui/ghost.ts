/** What is drawn on the ground while building: see-through model, coloured footprint, arrows at entrance and exit, and the stroke of a path. */
import * as THREE from 'three/webgpu';
import { mix, output, uniform, vec3, vec4 } from 'three/tsl';
import { makePad, type Pad } from '../../build/blueprint';
import { P } from '../../palette';
import { ATTRACTIONS, footprint, place } from '../core/catalog';
import type { Rect, Rot } from '../core/types';
import { defOf, isAttraction, type What } from './spots';

export type Tone = 'ok' | 'warn' | 'bad';
const COLOR: Record<Tone, number> = { ok: P.green, warn: P.yellow, bad: P.red };
export interface Ghost {
  group: THREE.Group;
  /** `more` = something that belongs to it (rails), `tag` tells one from another */ hold(w: What | null, more?: () => THREE.Object3D, tag?: string): void;
  at(x: number, z: number, rot: Rot, tone: Tone, cells?: [number, number][]): void;
  /** strips of tiles; `bad` = tiles that do not work */ strips(list: Rect[], tone: Tone | 'erase', bad?: [number, number][]): void;
  /** entrances that wait for a path */ doors(list: [number, number][]): void;
  /** frame round something chosen or about to go */ mark(r: Rect | null, bad?: boolean): void;
  /** where somebody in the hand would land */ spot(x: number, z: number, ok: boolean): void;
  clear(): void;
  update(t: number): void;
  readonly height: number;
  dispose(): void;
}
export function buildGhost(model: (w: What) => THREE.Object3D, still: boolean): Ghost {
  const group = new THREE.Group(), body = new THREE.Group(), tint = uniform(new THREE.Color(P.green)), made = new Map<string, THREE.Material>();
  group.name = 'park_tools';
  const foot = makePad(0.07, 0, 6), frame = makePad(0.075, 0, 6), pool: Pad[] = [];
  const arrow = (c: number): THREE.Mesh => {
    const s = new THREE.Shape(); s.moveTo(0, -0.75); s.lineTo(0.62, 0); s.lineTo(0.25, 0); s.lineTo(0.25, 0.7); s.lineTo(-0.25, 0.7); s.lineTo(-0.25, 0); s.lineTo(-0.62, 0);
    // drawn on the ground, tip towards -Z = into the ride
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: c, side: THREE.DoubleSide, transparent: true, depthWrite: false })); m.renderOrder = 7; m.visible = false; return m;
  };
  const into = arrow(P.teal), out = arrow(P.orange);
  group.add(body, foot.mesh, frame.mesh, into, out);
  const ghostOf = (m: THREE.Material): THREE.Material => {
    let g = made.get(m.uuid);
    if (!g) {
      const src = m as THREE.MeshStandardMaterial, n = new THREE.MeshStandardNodeMaterial();
      if (src.color) n.color.copy(src.color); n.map = src.map ?? null; n.vertexColors = src.vertexColors; n.roughness = 0.8; n.metalness = 0;
      n.transparent = true; n.opacity = src.transparent ? 0.35 : 0.86;
      n.outputNode = vec4(mix(output.rgb, vec3(tint as any), 0.5), output.a);
      made.set(m.uuid, (g = n));
    }
    return g;
  };
  const waiting: Pad[] = [];
  let what: What | null = null, held = '', tall = 0, used = 0;
  const pad = (r: Rect, color: number, fill: number, y: number): void => {
    if (used >= pool.length) { const p = makePad(0.08, 0, 6); group.add(p.mesh); pool.push(p); }
    const p = pool[used++]; p.set(r.x, r.z, r.w, r.d); p.mesh.position.y = y; p.color(color, fill); p.mesh.visible = true;
  };
  const rest = (): void => { for (let i = used; i < pool.length; i++) pool[i].mesh.visible = false; };
  const clear = (): void => { used = 0; rest(); body.visible = foot.mesh.visible = into.visible = out.visible = false; };
  return {
    group,
    get height() { return tall; },
    hold(w, more, tag = '') {
      if (w === what && tag === held) return;
      what = w; held = tag; body.clear(); clear(); if (!w) return;
      const o = new THREE.Group(); o.add(model(w)); if (more) o.add(more());
      tall = new THREE.Box3().setFromObject(o).max.y;
      o.traverse((m) => {
        if (!(m instanceof THREE.Mesh)) return;
        m.material = Array.isArray(m.material) ? m.material.map(ghostOf) : ghostOf(m.material as THREE.Material);
        m.castShadow = m.receiveShadow = false; m.renderOrder = 5;
      });
      body.add(o);
    },
    at(x, z, rot, tone, cells) {
      if (!what) return;
      used = 0;
      const def = defOf(what), [w, d] = footprint(def.w, def.d, rot);
      body.visible = true; body.position.set(x + w / 2, body.position.y, z + d / 2); body.rotation.y = (rot * Math.PI) / 2;
      (tint.value as THREE.Color).setHex(COLOR[tone === 'warn' ? 'ok' : tone]);
      foot.set(x, z, w, d); foot.color(COLOR[tone === 'warn' ? 'ok' : tone], 0.4); foot.mesh.visible = true;
      into.visible = out.visible = isAttraction(what);
      if (isAttraction(what)) {
        const a = ATTRACTIONS[what], same = a.entry[0] === a.exit[0];
        for (const [m, p, y] of [[into, a.entry, 0], [out, a.exit, Math.PI]] as const) { const [ax, az] = place(a, { x, z, rot }, p[0], p[1] + 0.4); m.position.set(ax, 0.09, az); m.rotation.y = (rot * Math.PI) / 2 + y; }
        out.visible = !same;
        ((into.material as THREE.MeshBasicNodeMaterial).color as THREE.Color).setHex(tone === 'warn' ? P.red : P.teal);
      }
      for (const [cx, cz] of (cells ?? []).slice(0, 40)) pad({ x: cx, z: cz, w: 1, d: 1 }, P.red, 0.85, 0.085);
      rest();
    },
    strips(list, tone, bad) {
      used = 0;
      for (const r of list) pad(r, tone === 'erase' ? P.coral : COLOR[tone], 0.6, 0.08);
      for (const [x, z] of (bad ?? []).slice(0, 40)) pad({ x, z, w: 2, d: 2 }, P.red, 0.9, 0.085);
      rest();
    },
    doors(list) {
      list.forEach(([x, z], i) => { if (!waiting[i]) { waiting[i] = makePad(0.078, 0, 6); waiting[i].color(P.yellow, 0.8); group.add(waiting[i].mesh); } waiting[i].set(x + 0.1, z + 0.1, 1.8, 1.8); waiting[i].mesh.visible = true; });
      for (let i = list.length; i < waiting.length; i++) waiting[i].mesh.visible = false;
    },
    mark(r, bad) {
      frame.mesh.visible = !!r;
      if (r) { frame.set(r.x, r.z, r.w, r.d); frame.color(bad ? P.red : P.yellow, bad ? 0.45 : 0.3); }
    },
    spot(x, z, ok) { used = 0; pad({ x: x - 0.8, z: z - 0.8, w: 1.6, d: 1.6 }, ok ? P.green : P.red, 0.8, 0.09); rest(); },
    clear,
    update(t) { body.position.y = 0.03 + (still ? 0 : Math.sin(t * 5) * 0.03 + 0.03); if (!still) for (const p of waiting) p.mesh.position.y = 0.078 + (Math.sin(t * 5) + 1) * 0.06; },
    dispose() {
      for (const m of made.values()) m.dispose();
      for (const p of [foot, frame, ...pool, ...waiting]) { p.mesh.geometry.dispose(); (p.mesh.material as THREE.Material).dispose(); }
      for (const m of [into, out]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
      group.removeFromParent();
    },
  };
}
