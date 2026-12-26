import * as THREE from 'three/webgpu';
import { abs, length, max, min, smoothstep, uniform, uv, vec2, vec4 } from 'three/tsl';
import type { Door, Rect } from '../core/types';
import { mergeAll, rbox, shade, vinyl } from '../geo';
import { P } from '../palette';
import type { Models } from './models';

/** World position and heading of a door: centre of its opening, yaw so that +Z points out of the room. */
export function doorPose(r: Rect, d: Door): { x: number; z: number; yaw: number; ox: number; oz: number } {
  const c = d.at + 1;
  if (d.side === 's') return { x: c, z: r.z + r.d, yaw: 0, ox: 0, oz: 1 };
  if (d.side === 'n') return { x: c, z: r.z, yaw: Math.PI, ox: 0, oz: -1 };
  if (d.side === 'e') return { x: r.x + r.w, z: c, yaw: Math.PI / 2, ox: 1, oz: 0 };
  return { x: r.x, z: c, yaw: -Math.PI / 2, ox: -1, oz: 0 };
}

export interface Pad { mesh: THREE.Mesh; set(x: number, z: number, w: number, d: number): void; color(hex: number, fill?: number): void }
/** Rounded, outlined rectangle lying on the floor; optional grid lines every `grid` cells. */
export function makePad(y: number, grid: number, order: number): Pad {
  const uS = uniform(new THREE.Vector2(1, 1)), uC = uniform(new THREE.Color(P.green)), uF = uniform(0.35);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const size = vec2(uS as any), p = uv().mul(size), q = abs(p.sub(size.mul(0.5))).sub(size.mul(0.5)).add(0.35);
  const sd = length(max(q, 0)).add(min(max(q.x, q.y), 0)).sub(0.35).negate(); // distance inwards from the rounded border
  const inside = smoothstep(0, 0.04, sd), rim = smoothstep(0.2, 0.15, sd);
  let a: any = max(uF as any, rim.mul(0.95));
  if (grid) {
    const c = abs(p.div(grid).sub(p.div(grid).round())).mul(grid), line = smoothstep(0.075, 0.035, min(c.x, c.y));
    a = max(a, line.mul(0.5));
  }
  m.colorNode = vec4(uC as any, a.mul(inside));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m);
  mesh.position.y = y; mesh.renderOrder = order; mesh.visible = false;
  return {
    mesh,
    set(x, z, w, d) { mesh.position.set(x + w / 2, y, z + d / 2); mesh.scale.set(w, 1, d); (uS.value as THREE.Vector2).set(w, d); },
    color(hex, fill = 0.3) { (uC.value as THREE.Color).setHex(hex); uF.value = fill; },
  };
}

export const HANDLES: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]];

export interface Blueprint {
  group: THREE.Group;
  show(rect: Rect | null, door: Door | null, look: 'ok' | 'bad' | 'calm', handles: boolean): void;
  slots(rect: Rect, list: Door[], hot: number): void;
  cells(list: [number, number][] | undefined): void;
  /** world position of handle i, null when hidden */
  handle(i: number, out: THREE.Vector3): boolean;
  hotHandle(i: number): void;
  party(x: number, z: number, w: number, d: number): void;
  update(t: number, dt: number): void;
  dispose(): void;
}

const WALL_H = 1.15;
export function buildBlueprint(models: Models, calm: boolean): Blueprint {
  const group = new THREE.Group(); group.name = 'build_tools';
  const floor = makePad(0.03, 2, 1);
  const wallMat = vinyl(P.blue, 0.8); wallMat.transparent = true; wallMat.opacity = 0.5;
  const capMat = vinyl(P.white, 0.7);
  const walls = shade(new THREE.Mesh(new THREE.BufferGeometry(), wallMat), false, false), caps = shade(new THREE.Mesh(new THREE.BufferGeometry(), capMat), false, false);
  walls.renderOrder = 2;
  const rise = new THREE.Group(); rise.add(walls, caps); rise.visible = false;
  const door = models.prop('door'); door.visible = false;
  // a friendly arrow in front of the door
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, -0.62); arrowShape.lineTo(0.62, 0.1); arrowShape.lineTo(0.24, 0.1); arrowShape.lineTo(0.24, 0.62); arrowShape.lineTo(-0.24, 0.62); arrowShape.lineTo(-0.24, 0.1); arrowShape.lineTo(-0.62, 0.1); arrowShape.closePath();
  const arrowMat = new THREE.MeshBasicMaterial({ color: P.orange, transparent: true, opacity: 0.95, depthWrite: false });
  const arrow = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape).rotateX(-Math.PI / 2), arrowMat); arrow.visible = false; arrow.renderOrder = 2;

  // ---- handles
  const knobMat = vinyl(P.yellow, 0.6), hotMat = vinyl(P.orange, 0.6);
  const longG = mergeAll([rbox(1.7, 0.36, 0.56, 0.17, 4)]), dotG = new THREE.SphereGeometry(0.36, 20, 14).scale(1, 0.7, 1).translate(0, 0.17, 0);
  const knobs = HANDLES.map(([dx, dz]) => {
    const k = shade(new THREE.Mesh(dx && dz ? dotG : longG, knobMat)); k.rotation.y = dx ? Math.PI / 2 : 0; k.visible = false; group.add(k); return k;
  });
  // ---- possible doors
  const slotG = rbox(1.5, 0.12, 0.62, 0.055, 3), slotMat = vinyl(0xffffff, 0.7);
  const slot = new THREE.InstancedMesh(slotG, slotMat, 96); slot.frustumCulled = false; slot.setColorAt(0, new THREE.Color(P.yellow)); slot.count = 0; slot.castShadow = false;
  // ---- red cells
  const cellMat = new THREE.MeshBasicMaterial({ color: P.red, transparent: true, opacity: 0.55, depthWrite: false });
  const cell = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2), cellMat, 128); cell.frustumCulled = false; cell.count = 0; cell.renderOrder = 2;
  // ---- confetti
  const N = calm ? 0 : 170, cols = [P.coral, P.yellow, P.teal, P.blue, P.pink, P.purple, P.green], c = new THREE.Color();
  const conf = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.03, 0.11), new THREE.MeshStandardNodeMaterial({ roughness: 0.7 }), Math.max(N, 1));
  conf.frustumCulled = false; conf.visible = false; conf.castShadow = true;
  const bits = Array.from({ length: N }, (_, i) => { conf.setColorAt(i, c.setHex(cols[i % cols.length])); return { p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, a: Math.random() * 6, s: 4 + Math.random() * 8 }; });
  group.add(floor.mesh, rise, door, arrow, slot, cell, conf);

  let key = '', grow = 1, hot = -1;
  const o = new THREE.Object3D();
  const rebuild = (r: Rect, d: Door | null): void => {
    const w: THREE.BufferGeometry[] = [], k: THREE.BufferGeometry[] = [];
    const run = (side: Door['side'], a: number, b: number, line: number): void => {
      const seg = (p: number, q: number): void => {
        if (q - p < 0.05) return;
        const alongX = side === 'n' || side === 's', len = q - p, mid = (p + q) / 2;
        const g = rbox(alongX ? len : 0.24, WALL_H, alongX ? 0.24 : len, 0.08, 2), h = rbox(alongX ? len + 0.08 : 0.32, 0.12, alongX ? 0.32 : len + 0.08, 0.055, 2);
        w.push(g.translate(alongX ? mid : line, 0, alongX ? line : mid)); k.push(h.translate(alongX ? mid : line, WALL_H - 0.04, alongX ? line : mid));
      };
      if (d && d.side === side) { seg(a - 0.12, d.at + 0.02); seg(d.at + 1.98, b + 0.12); } else seg(a - 0.12, b + 0.12);
    };
    run('n', r.x, r.x + r.w, r.z); run('s', r.x, r.x + r.w, r.z + r.d); run('w', r.z + 0.24, r.z + r.d - 0.24, r.x); run('e', r.z + 0.24, r.z + r.d - 0.24, r.x + r.w);
    walls.geometry.dispose(); caps.geometry.dispose();
    walls.geometry = mergeAll(w); caps.geometry = mergeAll(k);
  };

  return {
    group,
    show(r, d, look, handles) {
      const on = !!r;
      if (on && !rise.visible) grow = calm ? 1 : 0;
      floor.mesh.visible = rise.visible = on;
      door.visible = arrow.visible = on && !!d;
      knobs.forEach((k) => { k.visible = on && handles; });
      if (!r) { key = ''; return; }
      floor.set(r.x, r.z, r.w, r.d);
      floor.color(look === 'bad' ? P.red : look === 'ok' ? P.green : P.blue, look === 'calm' ? 0.14 : 0.55);
      wallMat.color.setHex(look === 'bad' ? P.coral : P.blue);
      const k = [r.x, r.z, r.w, r.d, d?.side, d?.at].join();
      if (k !== key) { key = k; rebuild(r, d); }
      if (d) {
        const p = doorPose(r, d);
        door.position.set(p.x, 0, p.z); door.rotation.y = p.yaw;
        arrow.position.set(p.x + p.ox * 1.3, 0.05, p.z + p.oz * 1.3); arrow.rotation.y = p.yaw;
      }
      HANDLES.forEach(([dx, dz], i) => knobs[i].position.set(r.x + (r.w / 2) * (1 + dx), WALL_H, r.z + (r.d / 2) * (1 + dz)));
    },
    slots(r, list, h) {
      slot.count = Math.min(list.length, 96);
      for (let i = 0; i < slot.count; i++) {
        const p = doorPose(r, list[i]);
        o.position.set(p.x, WALL_H + 0.08, p.z); o.rotation.set(0, p.yaw, 0); o.scale.setScalar(i === h ? 1.18 : 1); o.updateMatrix();
        slot.setMatrixAt(i, o.matrix); slot.setColorAt(i, c.setHex(i === h ? P.orange : P.yellow));
      }
      slot.instanceMatrix.needsUpdate = true; if (slot.instanceColor) slot.instanceColor.needsUpdate = true;
    },
    cells(list) {
      cell.count = Math.min(list?.length ?? 0, 128);
      for (let i = 0; i < cell.count; i++) { o.position.set(list![i][0] + 0.5, 0.06, list![i][1] + 0.5); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix(); cell.setMatrixAt(i, o.matrix); }
      cell.instanceMatrix.needsUpdate = true;
    },
    handle(i, out) { out.copy(knobs[i].position).setY(WALL_H + 0.2); return knobs[i].visible; },
    hotHandle(i) { if (i === hot) return; hot = i; knobs.forEach((k, j) => { k.material = j === i ? hotMat : knobMat; k.scale.setScalar(j === i ? 1.25 : 1); }); },
    party(x, z, w, d) {
      for (const b of bits) {
        const side = Math.random();
        b.p.set(x + (side < 0.5 ? Math.random() * w : Math.random() < 0.5 ? 0 : w), 0.6, z + (side < 0.5 ? (Math.random() < 0.5 ? 0 : d) : Math.random() * d));
        b.v.set((Math.random() - 0.5) * 3, 6 + Math.random() * 4.5, (Math.random() - 0.5) * 3); b.life = 2.6 + Math.random();
      }
      conf.visible = N > 0;
    },
    update(t, dt) {
      if (rise.visible && grow < 1) grow = Math.min(1, grow + dt * 3.2);
      const e = 1 - (1 - grow) ** 3;
      rise.scale.y = Math.max(0.02, e + Math.sin(grow * Math.PI) * 0.12);
      if (arrow.visible && !calm) arrowMat.opacity = 0.75 + Math.sin(t * 4) * 0.2;
      if (!conf.visible) return;
      let alive = false;
      bits.forEach((b, i) => {
        if (b.life > 0) {
          alive = true; b.life -= dt; b.v.y -= 9 * dt; b.v.multiplyScalar(Math.exp(-dt * 1.4)); b.p.addScaledVector(b.v, dt);
          if (b.p.y < 0.05) { b.p.y = 0.05; b.v.set(0, 0, 0); } else b.a += b.s * dt;
          o.position.copy(b.p); o.rotation.set(b.a, b.a * 0.6, 0); o.scale.setScalar(Math.min(1, Math.max(0, b.life * 2)));
        } else o.scale.setScalar(0);
        o.updateMatrix(); conf.setMatrixAt(i, o.matrix);
      });
      conf.instanceMatrix.needsUpdate = true;
      if (!alive) conf.visible = false;
    },
    dispose() {
      group.removeFromParent();
      for (const m of [wallMat, capMat, arrowMat, knobMat, hotMat, slotMat, cellMat, floor.mesh.material as THREE.Material, conf.material as THREE.Material]) m.dispose();
      for (const g of [walls.geometry, caps.geometry, arrow.geometry, longG, dotG, slotG, cell.geometry, conf.geometry, floor.mesh.geometry]) g.dispose();
      slot.dispose(); cell.dispose(); conf.dispose();
    },
  };
}
