import * as THREE from 'three/webgpu';
import { uniform, uv, vec4 } from 'three/tsl';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { P } from '../palette';
import { prepare } from '../loader';
import type { Lighting } from '../lighting';
import type { CameraRig } from '../camera';
import type { GameState, Item, Person, Room } from '../core/types';
import { ISLAND, MOUNTAIN } from '../core/levels-more';
import { Batch, Inst, Toys, U, bakePieces, buildLibrary } from './world-toy';
import { CORRIDOR, CutAway, LOOKS, birth, buildFloor, buildWalls, doorSpot, planShell, shellMaterial, type Owner, type Plan, type RoomLook } from './world-shell';
import { itemParts, planDecor, type Hung } from './world-decor';
import { WEARS, motionOf, type Wear } from './world-machines';
import { buildGarden } from './world-garden';
import { buildGlow } from './world-glow';

export interface WorldOptions {
  /** made with `buildLighting(scene, renderer, { follow: true })`: shadow and lamps then follow the view by themselves */ light?: Lighting;
  /** made with `buildCamera(canvas, { yaw: null })`: its limits then follow the map */ rig?: CameraRig;
  /** no pop-in animations at all (still pictures) */ still?: boolean;
}
export interface World {
  readonly group: THREE.Group;
  /** Call whenever convenient, e.g. every frame: does nothing while layoutRev is unchanged. */
  sync(state: GameState): void;
  update(t: number, dt: number, camera: THREE.PerspectiveCamera, glow: number, evening: number): void;
  /** Hides one room (with its furniture) or one item while the player moves it. */
  setGhostHidden(id: number | null): void;
  /** Lights an item up softly. */
  setHighlight(itemId: number | null): void;
  /** true: walls also drop when only the corridor is behind them. Default false. */
  setOpenCorridor(on: boolean): void;
  itemAt(ray: THREE.Ray): number | null;
  roomAt(x: number, z: number): number | null;
  /** Little cloud, for the building tools. */
  puff(x: number, z: number, size?: number): void;
  /** Resolves when the light versions of all models are ready; drawing works before that too. */
  readonly ready: Promise<void>;
  /** ms spent by the last rebuild, and by its parts */ readonly rebuildMs: number; readonly spent: Readonly<Record<string, number>>;
  dispose(): void;
}

interface Pop { inst: Inst; t: number }
interface Placed { sig: string; room: number | null; insts: Inst[]; inv: { m: THREE.Matrix4; box: THREE.Box3 }[]; machine: Machine | null; stall: Stall | null }
/** `wear` = it can smoke and break; `insts` then get the soot */
interface Machine { room: number | null; parent: THREE.Matrix4; parts: { move: NonNullable<ReturnType<typeof motionOf>>; inst: Inst; local: THREE.Matrix4 }[]; act: number; phase: number; wear: Wear | null; insts: Inst[]; soot: number; smoke: number; work: number }
interface Stall { parent: THREE.Matrix4; inv: THREE.Matrix4; door: Inst; hinge: THREE.Matrix4; free: Inst; busy: Inst; open: number }
interface DoorLeaf { frame: Inst[]; leaf: Inst[]; hinge: THREE.Matrix4; x: number; z: number; ox: number; oz: number; angle: number; vel: number; goal: number }
interface Hang { h: Hung; inst: Inst; shown: number }

const back = (v: number): number => { const x = Math.min(1, Math.max(0, v)) - 1; return 1 + 2.4 * x * x * x + 1.4 * x * x; };
const POP = 0.42;

export function buildWorld(scene: THREE.Scene, propsGltf: GLTF | null, opts: WorldOptions = {}): World {
  const group = new THREE.Group();
  group.name = 'world';
  scene.add(group);
  if (propsGltf) prepare(propsGltf.scene);
  const lib = buildLibrary(propsGltf), toys = new Toys(lib);
  group.add(toys.group);
  const cut = new CutAway(), glowMap = buildGlow(scene);

  // ---- walls and floor
  const mat = shellMaterial(cut);
  const mesh = (cast: boolean): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; m.visible = false; group.add(m); return m; };
  const walls = mesh(true), floor = mesh(false);
  // near things first, ground last: hidden ground is then never shaded
  walls.renderOrder = 1; floor.renderOrder = 2;
  walls.name = 'walls'; floor.name = 'floor';
  const grout = new THREE.Mesh(new THREE.BoxGeometry(1, 0.3, 1).translate(0, -0.2, 0), new THREE.MeshStandardNodeMaterial({ color: P.greyLight, roughness: 0.8 }));
  grout.renderOrder = 3; grout.receiveShadow = true; group.add(grout);

  // ---- dust puffs: cotton balls that swell and shrink
  const PUFFS = 260, STARS = 48;
  const puffBatch: Batch = toys.custom('fx_puff', bakePieces([{ geo: new THREE.IcosahedronGeometry(0.5, 3), color: new THREE.Color(P.white), rough: 0.9, fx: [0, 0, 0, 0] }]), { cast: false, receive: false, cap: PUFFS });
  const puffs = Array.from({ length: PUFFS }, () => { const inst = puffBatch.add(new THREE.Matrix4()); inst.scale = 0; return { inst, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, t: 9, life: 1, /** slows down by; rises by */ drag: 3.2, lift: 0 }; });
  // comic sparks
  const stars = Array.from({ length: STARS }, () => { const inst = toys.add('fx_star', new THREE.Matrix4()); inst.scale = 0; inst.glow = 2.2; return { inst, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, t: 9, life: 1, spin: 0 }; });
  let nextPuff = 0, nextStar = 0;
  const spark = (x: number, z: number, vx: number, vz: number, s: number, delay = 0): void => {
    const p = puffs[nextPuff++ % PUFFS];
    Object.assign(p, { x, z, y: 0.12, vx, vz, vy: 0.5 + Math.random() * 0.5, s: s * (0.7 + Math.random() * 0.6), t: -delay, life: 0.55 + Math.random() * 0.3, drag: 3.2, lift: 0 }); p.inst.soot = 0;
  };
  const rnd = (r: number): number => (Math.random() - 0.5) * 2 * r;
  /** soot 0 = steam or foam, 1 and above = black smoke */
  const cloud = (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, soot: number, life: number): void => {
    const p = puffs[nextPuff++ % PUFFS];
    Object.assign(p, { x, y, z, vx, vy, vz, s: s * (0.75 + Math.random() * 0.5), t: 0, life: life * (0.8 + Math.random() * 0.4), drag: 0.9, lift: 0.3 }); p.inst.soot = soot;
  };
  const star = (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number): void => {
    Object.assign(stars[nextStar++ % STARS], { x, y, z, vx, vy, vz, s: s * (0.7 + Math.random() * 0.6), t: 0, life: 0.5 + Math.random() * 0.35, spin: rnd(9) });
  };
  const burst = (x: number, y: number, z: number, n: number, size: number): void => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + rnd(0.3), v = 1.6 + Math.random() * 1.6; star(x, y, z, Math.cos(a) * v, 1.4 + Math.random() * 2.2, Math.sin(a) * v, size); } };
  const puff = (x: number, z: number, size = 1): void => {
    const n = Math.round(6 + size * 3);
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + Math.random() * 0.5, r = size * 0.55; spark(x + Math.cos(a) * r, z + Math.sin(a) * r, Math.cos(a) * 1.7, Math.sin(a) * 1.7, 0.34); }
  };

  // ---- glow round the lamps in the evening
  const uHalo = uniform(0), HALOS = 48;
  const haloMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const hd = uv().sub(0.5).length().mul(2).oneMinus().clamp(0, 1) as any;
  haloMat.colorNode = vec4(1, 0.66, 0.3, hd.mul(hd).mul(hd).mul(uHalo).mul(0.5));
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), haloMat, HALOS);
  halos.frustumCulled = false; halos.visible = false; halos.renderOrder = 4;
  group.add(halos);

  // ---- state of what is drawn
  let state: GameState | null = null, rev = -1, first = true, plan: Plan | null = null, shellSig = '', mapSig = '', garden: THREE.Group | null = null;
  let ghost: number | null = null, lit: number | null = null, openCorridor = false, instantCut = true, rebuildMs = 0, birthT = 9;
  const items = new Map<number, Placed>(), doors = new Map<string, DoorLeaf>(), hung = new Map<string, Hang>(), known = new Set<number>();
  const signs = new Map<number, { inst: Inst; key: string }>(), broken = new Map<number, boolean>();
  const pops = new Map<Inst, Pop>();
  const tmp = new THREE.Matrix4(), rot = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const shownRooms = (s: GameState): Room[] => (ghost === null ? s.rooms : s.rooms.filter((r) => r.id !== ghost));
  const pop = (inst: Inst, delay = 0): void => { if (opts.still) return; inst.scale = 0; pops.set(inst, { inst, t: -delay }); };
  const kill = (inst: Inst): void => { pops.delete(inst); inst.batch.remove(inst); };

  const newMachine = (it: Item, parent: THREE.Matrix4, wear: Wear | null, insts: Inst[]): Machine => ({ room: it.roomId, parent, parts: [], act: 0, phase: it.id * 1.7, wear, insts, soot: 0, smoke: 0, work: 0 });
  const placeItem = (it: Item): Placed => {
    const p: Placed = { sig: `${it.type}|${it.x}|${it.z}|${it.rot}|${it.roomId}`, room: it.roomId, insts: [], inv: [], machine: null, stall: null };
    const wear = WEARS[it.type] ?? null;
    for (const part of itemParts(it)) {
      const b = lib.get(part.prop);
      p.insts.push(toys.batch(b).add(part.matrix));
      const box = b.box.clone();
      const own = new Map<string, { inst: Inst; local: THREE.Matrix4 }>();
      for (const k of b.kids) {
        const inst = toys.batch(k).add(tmp.multiplyMatrices(part.matrix, k.local)), move = motionOf(k.name);
        p.insts.push(inst); own.set(k.name, { inst, local: k.local });
        if (move) (p.machine ??= newMachine(it, part.matrix, wear, p.insts)).parts.push({ move, inst, local: k.local });
        box.union(k.box.clone().applyMatrix4(k.local));
      }
      p.inv.push({ m: part.matrix.clone().invert(), box });
      if (wear) p.machine ??= newMachine(it, part.matrix, wear, p.insts);
      const d = own.get('mv_stall_door'), f = own.get('mv_stall_free'), g = own.get('mv_stall_busy');
      if (d && f && g) p.stall = { parent: part.matrix, inv: part.matrix.clone().invert(), door: d.inst, hinge: d.local, free: f.inst, busy: g.inst, open: 0 };
    }
    for (const i of p.insts) i.phase = it.id * 1.3;
    return p;
  };

  const syncShell = (s: GameState, rooms: Room[]): void => {
    const sig = `${openCorridor}|${JSON.stringify([s.map.building, s.map.entrance, rooms.map((r) => [r.id, r.type, r.rect, r.door])])}`;
    if (sig === shellSig) return;
    shellSig = sig;
    plan = planShell(s, rooms, openCorridor); lap('plan');
    const types = new Map(rooms.map((r) => [r.id, r.type]));
    const look = (o: Owner): RoomLook => (o > 0 ? LOOKS[types.get(o)!] ?? CORRIDOR : CORRIDOR);
    walls.geometry.dispose(); walls.geometry = buildWalls(plan, look); walls.visible = true; lap('walls');
    // floor and lamp light may come a frame later each, so that no single frame has to carry everything
    later.length = 0;
    const shell = plan;
    const layFloor = (): void => { mark = performance.now(); floor.geometry.dispose(); floor.geometry = buildFloor(shell, look, s, rooms); floor.visible = true; lap('floor'); };
    const layGlow = (): void => { mark = performance.now(); glowMap.rebuild(shell, rooms); opts.light?.setLampSpots(glowMap.spots); lap('glow'); };
    if (first) { layFloor(); layGlow(); } else later.push(layFloor, layGlow);
    const B = s.map.building;
    grout.scale.set(B.w + 0.36, 1, B.d + 0.36); grout.position.set(B.x + B.w / 2, 0, B.z + B.d / 2);

    const seen = new Set<string>();
    for (const d of plan.doors) {
      const key = `${d.room}|${d.x}|${d.z}|${d.rot}`;
      seen.add(key);
      if (doors.has(key)) continue;
      const b = lib.get('door'), base = new THREE.Matrix4().makeRotationY((d.rot * Math.PI) / 2).setPosition(d.x, 0, d.z);
      const frame = [toys.batch(b).add(base)], kid = b.kids[0];
      const leaf = !d.entrance && kid ? [toys.batch(kid).add(tmp.multiplyMatrices(base, kid.local))] : [];
      const a = (d.rot * Math.PI) / 2;
      doors.set(key, { frame, leaf, hinge: base.clone().multiply(kid?.local ?? new THREE.Matrix4()), x: d.x, z: d.z, ox: Math.sin(a), oz: Math.cos(a), angle: 0, vel: 0, goal: 0 });
      if (!first) for (const i of [...frame, ...leaf]) pop(i, 0.35);
    }
    for (const [k, d] of doors) if (!seen.has(k)) { for (const i of [...d.frame, ...d.leaf]) kill(i); doors.delete(k); }
  };

  const syncDecor = (s: GameState, rooms: Room[]): void => {
    const next = planDecor(plan!, s, rooms, lib), seen = new Set<string>();
    for (const h of next) {
      seen.add(h.key);
      const old = hung.get(h.key);
      if (old) { old.h = h; continue; }
      const inst = toys.add(h.prop, h.matrix);
      inst.phase = h.phase; inst.scale = first ? 1 : 0;
      hung.set(h.key, { h, inst, shown: first || opts.still ? 1 : -0.5 });
    }
    for (const [k, h] of hung) if (!seen.has(k)) { kill(h.inst); hung.delete(k); }
    hangDirty = true;
  };
  let hangDirty = true, grownFrom: { w: number; d: number } | null = null;
  const later: (() => void)[] = [];

  const spent: Record<string, number> = {};
  let mark = 0;
  const lap = (n: string): void => { const t = performance.now(); spent[n] = Math.round((t - mark) * 10) / 10; mark = t; };
  const rebuild = (s: GameState): void => {
    const t0 = (mark = performance.now());
    const B = s.map.building, ms = JSON.stringify([s.map]);
    if (ms !== mapSig) {
      mapSig = ms;
      // the building grew: dust along its new outer walls
      const was = grownFrom; grownFrom = { ...B };
      if (was && !first && !opts.still) {
        if (B.w > was.w) for (let z = B.z; z <= B.z + B.d; z += 1) spark(B.x + B.w, z, 0.6 + Math.random() * 1.4, rnd(0.5), 0.5 + Math.random() * 0.5, Math.random() * 0.25);
        if (B.d > was.d) for (let x = B.x; x <= B.x + B.w; x += 1) spark(x, B.z + B.d, rnd(0.5), 0.6 + Math.random() * 1.4, 0.5 + Math.random() * 0.5, Math.random() * 0.25);
      }
      garden?.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
      garden?.removeFromParent();
      group.add((garden = buildGarden(toys, s.map))); U.roof.value.set(B.x - 0.3, B.z - 0.3, B.x + B.w + 0.3, B.z + B.d + 0.3); const home = s.level?.id; U.snow.value = MOUNTAIN.some((l) => l.id === home) ? 1 : 0; U.sand.value = ISLAND.some((l) => l.id === home) ? 1 : 0;
      const size = Math.hypot(s.map.w, s.map.d);
      opts.rig?.setLimits({ yaw: null, x: [B.x - 2, B.x + B.w + 2], z: [B.z - 2, B.z + B.d + 2], dist: [9, Math.max(60, size * 3.6)], reach: [size * 0.75 + 6, size * 0.95 + 12] });
    }
    const rooms = shownRooms(s);
    syncShell(s, rooms);

    let fresh: Room | null = null;
    for (const r of rooms) if (!known.has(r.id)) { known.add(r.id); if (!first) fresh = r; }
    for (const id of known) if (!s.rooms.some((r) => r.id === id)) known.delete(id);
    if (fresh && !opts.still) {
      const { x, z, w, d } = fresh.rect;
      // the building's own outer walls stay up while a room rises next to them
      const o = s.map.building, lo = (v: number, edge: number): number => (v === edge ? v + 0.3 : v - 0.35), hi = (v: number, edge: number): number => (v === edge ? v - 0.3 : v + 0.35);
      (birth.rect.value as THREE.Vector4).set(lo(x, o.x), lo(z, o.z), hi(x + w, o.x + o.w), hi(z + d, o.z + o.d));
      birthT = 0; birth.k.value = 0;
      for (let i = 0; i < 96; i++) {
        const a = (i / 96) * 2 * (w + d), e = a < w ? [x + a, z, 0, -1] : a < w + d ? [x + w, z + a - w, 1, 0] : a < 2 * w + d ? [x + 2 * w + d - a, z + d, 0, 1] : [x, z + 2 * (w + d) - a, -1, 0];
        const j = Math.random() * 0.5; spark(e[0] + e[2] * (0.1 + j), e[1] + e[3] * (0.1 + j), e[2] * (0.6 + Math.random() * 1.6), e[3] * (0.6 + Math.random() * 1.6), 0.4 + Math.random() * 0.55, Math.random() * 0.3);
      }
    }

    const seen = new Set<number>();
    for (const it of s.items) {
      if (it.id === ghost || (ghost !== null && it.roomId === ghost)) continue;
      seen.add(it.id);
      const old = items.get(it.id), sig = `${it.type}|${it.x}|${it.z}|${it.rot}|${it.roomId}`;
      if (old?.sig === sig) continue;
      if (old) for (const i of old.insts) kill(i);
      const p = placeItem(it);
      items.set(it.id, p);
      if (first) continue;
      const m = p.insts[0], inNew = fresh && it.roomId === fresh.id;
      const delay = inNew ? 0.45 + (Math.hypot(m.x - fresh!.rect.x, m.z - fresh!.rect.z) / 14) * 0.4 : 0;
      for (const i of p.insts) pop(i, delay);
      if (!inNew && !opts.still) { const [w, d] = [p.inv[0].box.max.x - p.inv[0].box.min.x, p.inv[0].box.max.z - p.inv[0].box.min.z]; puff(it.x + (it.rot % 2 ? d : w) / 2, it.z + (it.rot % 2 ? w : d) / 2, Math.min(2, Math.max(w, d) / 1.4)); }
    }
    for (const [id, p] of items) if (!seen.has(id)) { if (!first && id !== ghost && p.room !== ghost && !opts.still) puff(p.insts[0].x, p.insts[0].z, 1); for (const i of p.insts) kill(i); items.delete(id); }
    lap('items');
    syncDecor(s, rooms); lap('decor');
    first = false;
    applyHighlight();
    rebuildMs = performance.now() - t0;
  };
  const applyHighlight = (): void => { for (const [id, p] of items) for (const i of p.insts) { const h = id === lit ? 1 : 0; if (i.highlight !== h) { i.highlight = h; i.touch(); } } };

  // ---- per frame
  const runMachine = (m: Machine, dt: number, t: number, people: Map<number, Person>, rooms: Map<number, Room>): void => {
    const r = m.room === null ? undefined : rooms.get(m.room), pat = r?.patientId != null ? people.get(r.patientId) : undefined;
    const doc = r?.type === 'research' && r.staffId !== null ? people.get(r.staffId) : undefined;
    const bad = !!r?.broken && !!m.wear, on = !bad && (pat?.activity === 'treated' || doc?.activity === 'working') ? 1 : 0;
    m.act += (on - m.act) * (1 - Math.exp(-dt * 3));
    const a = m.act;
    if (!bad) m.phase += dt * (0.55 + a * 1.35);
    // smoke and soot: from wear 0.75 a wisp, then more and darker, until it goes bang
    const heat = m.wear && r ? (bad ? 1 : Math.min(1, Math.max(0, (r.wear - 0.75) / 0.25 + (r.wear >= 0.75 ? 0.12 : 0)))) : 0;
    const soot = bad ? 1 : heat * 0.3;
    if (Math.abs(soot - m.soot) > 0.002) { m.soot += (soot - m.soot) * (1 - Math.exp(-dt * (soot > m.soot ? 6 : 2.5))); if (Math.abs(soot - m.soot) <= 0.002) m.soot = soot; for (const i of m.insts) { i.soot = m.soot; i.glow = Math.max(0, 1 - m.soot * 1.15); i.touch(); } }
    if (heat > 0 && m.wear) {
      m.smoke += dt * (bad ? 3.2 : 1 + heat * 3.6);
      while (m.smoke > 1) {
        m.smoke--;
        const [x, y, z] = m.wear.smoke, k = bad ? 1 : heat;
        v.set(x + rnd(0.45), y, z + rnd(0.35)).applyMatrix4(m.parent);
        cloud(v.x, v.y, v.z, rnd(0.18), 0.75 + Math.random() * 0.4, rnd(0.18), bad ? 0.95 : 0.32 + 0.36 * k, bad ? 1.25 : 0.12 + 0.45 * k, bad ? 2.3 : 1.4 + 0.5 * k);
        if (bad && Math.random() < 0.22) burst(v.x, v.y - 0.5, v.z, 3, 0.3);
      }
    }
    const w = m.wear?.work;
    if (w && a > 0.5) {
      m.work += dt * w.rate;
      while (m.work > 1) {
        m.work--;
        v.set(w.at[0] + rnd(0.12), w.at[1] + rnd(0.1), w.at[2] + rnd(0.12)).applyMatrix4(m.parent); const { x, y, z } = v;
        v.set(w.to[0] + rnd(0.35), w.to[1], w.to[2] + rnd(0.35)).transformDirection(m.parent).multiplyScalar(Math.hypot(...w.to));
        if (w.star) star(x, y, z, v.x, v.y, v.z, w.size); else cloud(x, y, z, v.x, v.y, v.z, w.size, 0, 0.7);
      }
    }
    for (const p of m.parts) {
      const glow = p.move(rot, m.phase, a, t);
      if (glow !== undefined) p.inst.glow = glow * (1 - m.soot);
      // every part turns about its own hinge, in the frame it has at rest
      p.inst.set(tmp.multiplyMatrices(m.parent, p.local).multiply(rot));
    }
  };
  /** Cubicle door: swings out while somebody goes through, shut and red lamp while taken. */
  const runStall = (s: Stall, dt: number, people: readonly Person[]): void => {
    let pass = false, taken = false;
    for (const p of people) {
      v.set(p.x, 0, p.z).applyMatrix4(s.inv);
      if (Math.abs(v.x) > 0.7 || v.z < -0.6 || v.z > 2) continue;
      const moves = Math.abs(p.x - p.px) + Math.abs(p.z - p.pz) > 0.01;
      if (v.z < 0.9) taken = true;
      if (moves && (p.activity === 'toilet' || v.z < 1.2)) pass = true;
    }
    s.free.glow = taken ? 0 : 1.7; s.busy.glow = taken ? 2.4 : 0; s.free.soot = taken ? 0.9 : 0; s.busy.soot = taken ? 0 : 0.9; s.free.touch(); s.busy.touch();
    const to = pass ? 1 : 0;
    if (s.open === to) return;
    s.open += Math.sign(to - s.open) * Math.min(Math.abs(to - s.open), dt * (pass ? 5 : 2.2));
    const k = s.open * s.open * (3 - 2 * s.open);
    s.door.set(tmp.multiplyMatrices(s.parent, s.hinge).multiply(rot.makeRotationY(-1.75 * k)));
  };
  /** The machine a room is built round, for bangs and cheers. */
  const machineOf = (room: number): Machine | null => { for (const p of items.values()) if (p.room === room && p.machine?.wear) return p.machine; return null; };
  const syncBroken = (s: GameState): void => {
    for (const r of s.rooms) {
      const was = broken.get(r.id);
      if (was !== r.broken) {
        broken.set(r.id, r.broken);
        const m = was === undefined || opts.still ? null : machineOf(r.id);
        if (m?.wear) {
          const [x, y, z] = m.wear.smoke;
          v.set(x, y * 0.7, z).applyMatrix4(m.parent); const o = { x: v.x, y: v.y, z: v.z };
          burst(o.x, o.y, o.z, r.broken ? 12 : 9, r.broken ? 0.5 : 0.36);
          for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; cloud(o.x + Math.cos(a) * 0.6, r.broken ? o.y + rnd(0.5) : 0.4 + rnd(0.2), o.z + Math.sin(a) * 0.6, Math.cos(a) * 1.5, 0.5 + Math.random(), Math.sin(a) * 1.5, r.broken ? 0.8 : 0.5, r.broken ? 1.15 : 0, r.broken ? 1.1 : 0.8); }
        }
      }
      const key = `${r.rect.x}|${r.rect.z}|${r.door.side}|${r.door.at}`, sign = signs.get(r.id);
      if (sign && (!r.broken || sign.key !== key || r.id === ghost)) { kill(sign.inst); signs.delete(r.id); }
      if (r.broken && !signs.has(r.id) && r.id !== ghost) {
        const d = doorSpot(r.rect, r.door), inst = toys.add('closed_sign', tmp.makeRotationY((d.rot * Math.PI) / 2).scale(box2.setScalar(1.25)).setPosition(d.x, 2.86, d.z));
        signs.set(r.id, { inst, key }); pop(inst, 0.15);
      }
    }
    for (const [id, g] of signs) if (!s.rooms.some((r) => r.id === id)) { kill(g.inst); signs.delete(id); broken.delete(id); }
  };
  const near = (d: DoorLeaf, people: readonly Person[]): number => {
    for (const p of people) {
      const dx = p.x - d.x, dz = p.z - d.z, out = dx * d.ox + dz * d.oz, side = Math.abs(dx * d.oz - dz * d.ox);
      if (Math.abs(out) > 1.9 || side > 1.0) continue;
      const step = (p.x - p.px) * d.ox + (p.z - p.pz) * d.oz; // moving through, not just queueing next to it
      if (Math.abs(out) > 0.75 && (Math.abs(step) < 0.02 || step * out > 0 && d.goal === 0)) continue;
      if (d.goal !== 0) return d.goal; // stays open the way it went
      return out > 0 ? 1 : -1; // swings away from whoever comes
    }
    return 0;
  };
  const box2 = new THREE.Vector3(), localRay = new THREE.Ray();

  const world: World = {
    group,
    ready: lib.ready,
    get rebuildMs() { return rebuildMs; }, spent,
    sync(s) { state = s; if (s.layoutRev !== rev) { rev = s.layoutRev; rebuild(s); } },
    update(t, dt, camera, glow, evening) {
      if (!state || !plan) return;
      later.shift()?.();
      U.t.value = t; U.glow.value = glow; U.evening.value = evening;
      cut.update(dt, camera, instantCut || !!opts.still);
      const settled = !cut.moving && !hangDirty && !instantCut;
      instantCut = false;
      if (birthT < 9) { birthT += dt; birth.k.value = Math.min(1, birthT / 0.85); if (birthT > 0.85) { birthT = 9; birth.k.value = 9; (birth.rect.value as THREE.Vector4).set(0, 0, 0, 0); } }

      for (const p of pops.values()) {
        p.t += dt;
        const k = p.t / POP;
        p.inst.scale = k <= 0 ? 0 : back(k * 1.15);
        p.inst.squash = k <= 0 || k >= 1.6 ? 1 : 1 + Math.sin(k * 9) * 0.16 * Math.exp(-k * 2.2);
        p.inst.touch();
        if (k >= 1.6) { p.inst.scale = p.inst.squash = 1; pops.delete(p.inst); }
      }

      // things on walls slip away before the wall drops and pop out again once it stands
      if (!settled || growing) {
        growing = false;
        for (const h of hung.values()) {
          if (h.shown < 1) { h.shown = Math.min(1, h.shown + dt * 2.2); growing = true; }
          const a = cut.amount(h.h.cls, h.h.delay), s = a >= 0.45 ? 0 : a <= 0 ? 1 : back(1 - a / 0.45);
          h.inst.set(tmp.copy(h.h.matrix).setPosition(v.setFromMatrixPosition(h.h.matrix).addScaledVector(h.h.normal, -0.22 * (1 - Math.min(1, s)))));
          h.inst.scale = s * (h.shown <= 0 ? 0 : back(h.shown));
        }
        hangDirty = false;
        haloDirty = true;
      }

      const people = state.people;
      for (const d of doors.values()) {
        if (!d.leaf.length) continue;
        d.goal = near(d, people);
        const to = d.goal * 1.62, acc = (to - d.angle) * (d.goal ? 60 : 26) - d.vel * (d.goal ? 11 : 7.5), h = Math.min(dt, 0.033);
        d.vel += acc * h; d.angle += d.vel * h;
        if (Math.abs(d.angle - to) + Math.abs(d.vel) < 1e-3) { if (d.angle !== to) { d.angle = to; d.vel = 0; } else continue; }
        for (const l of d.leaf) l.set(tmp.multiplyMatrices(d.hinge, rot.makeRotationY(d.angle)));
      }
      let machines = false;
      for (const p of items.values()) if (p.machine || p.stall) { machines = true; break; }
      if (machines) {
        const pm = new Map(people.map((p) => [p.id, p])), rm = new Map(state.rooms.map((r) => [r.id, r]));
        for (const p of items.values()) { if (p.machine) runMachine(p.machine, dt, t, pm, rm); if (p.stall) runStall(p.stall, dt, people); }
      }
      syncBroken(state);

      for (const p of puffs) {
        if (p.t >= p.life) continue;
        p.t += dt;
        const k = Math.max(0, p.t / p.life);
        if (p.t > 0) { const f = Math.exp(-dt * p.drag); p.vy += p.lift * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vx *= f; p.vy *= f; p.vz *= f; }
        p.inst.set(tmp.makeTranslation(p.x, p.y, p.z));
        p.inst.scale = p.t <= 0 || k >= 1 ? 0 : p.s * Math.sin(Math.min(1, k * 1.0) ** 0.6 * Math.PI);
      }
      for (const p of stars) {
        if (p.t >= p.life) continue;
        p.t += dt; p.vy -= 5 * dt; p.x += p.vx * dt; p.y = Math.max(0.1, p.y + p.vy * dt); p.z += p.vz * dt;
        const k = p.t / p.life;
        p.inst.set(tmp.makeRotationFromQuaternion(camera.quaternion).multiply(rot.makeRotationZ(p.t * p.spin)).setPosition(p.x, p.y, p.z));
        p.inst.scale = k >= 1 ? 0 : p.s * Math.min(1, k * 8) * (1 - k * k);
      }

      const e = camera.matrixWorld.elements, ground = e[13] / Math.max(0.2, e[9]);
      toys.update(camera, ground);
      glowMap.update(camera);
      if (state) { const m = state.map; opts.light?.follow(camera, { x0: 0, x1: m.w, z0: 0, z1: m.d }, dt); }

      halos.visible = evening > 0.02;
      if (halos.visible) {
        uHalo.value = evening;
        if (haloDirty || !camera.quaternion.equals(q)) {
          q.copy(camera.quaternion); haloDirty = false;
          let n = 0;
          for (const h of hung.values()) {
            if (h.h.prop !== 'wall_lamp' || n >= HALOS || h.inst.scale < 0.05) continue;
            v.setFromMatrixPosition(h.h.matrix).addScaledVector(h.h.normal, 0.45); v.y += 0.4;
            v.x += e[8] * 1.35; v.y += e[9] * 1.35; v.z += e[10] * 1.35; // towards the camera, or the wall would cut the disc
            halos.setMatrixAt(n++, tmp.compose(v, q, one).scale(box2.setScalar(3.4 * h.inst.scale)));
          }
          halos.count = Math.max(1, n); if (!n) halos.visible = false;
          halos.instanceMatrix.needsUpdate = true;
        }
      }
    },
    setGhostHidden(id) { if (id === ghost) return; ghost = id; if (state) rebuild(state); },
    setHighlight(id) { if (id !== lit) { lit = id; applyHighlight(); } },
    setOpenCorridor(on) { if (on !== openCorridor) { openCorridor = on; if (state) { rebuild(state); hangDirty = true; } } },
    itemAt(ray) {
      let best: number | null = null, bd = Infinity;
      for (const [id, p] of items) for (const { m, box } of p.inv) {
        localRay.copy(ray).applyMatrix4(m);
        const hit = localRay.intersectBox(box, box2);
        if (!hit) continue;
        const d = hit.applyMatrix4(tmp.copy(m).invert()).distanceTo(ray.origin);
        if (d < bd) { bd = d; best = id; }
      }
      return best;
    },
    roomAt(x, z) { const r = state?.rooms.find(({ rect: a }) => x >= a.x && x < a.x + a.w && z >= a.z && z < a.z + a.d); return r ? r.id : null; },
    puff,
    dispose() {
      toys.dispose(); glowMap.dispose(); group.removeFromParent();
      for (const m of [walls, floor, grout, halos]) m.geometry.dispose();
      mat.dispose(); haloMat.dispose(); (grout.material as THREE.Material).dispose();
      garden?.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
      items.clear(); doors.clear(); hung.clear(); pops.clear();
    },
  };
  let growing = false, haloDirty = true;
  return world;
}
