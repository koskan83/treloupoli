/**
 * The fun park as the player sees it: lawn, paths, fence, gate, rides, shops, scenery, litter, smoke, evening light. People are drawn by render/crowd.ts.
 *
 *   const light = buildLighting(scene, renderer, { follow: true }), rig = buildCamera(canvas, { yaw: null });
 *   const world = buildPark(scene, await loadGlb(BASE_URL + 'models/park.glb'), { light, rig });     // null instead of the file: simple shapes
 *   world.sync(state); await world.ready;                                                            // sync as often as you like, it looks at layoutRev
 *   every frame:
 *     world.sync(state);
 *     world.update(real, dt, rig.camera, light.glow, light.evening, alpha);      // real = clock that never stops, alpha = 0..1 between the last two ticks
 *     crowd.sync(state.people, alpha, t, sdt, rig.camera, world.poseOf);          // after update: riders sit exactly where the ride is drawn
 *   pictures: buildPipeline(renderer, scene, rig.camera, quality, { proxies: true }) and light.key.shadow.needsUpdate as in src/main.ts.
 *
 * Picking: itemAt(ray) -> { kind: 'attraction' | 'scenery', id } | null, attractionAt(ray) -> id | null, idAt(ray) -> id of either | null.
 * Placing preview: model(what) = a fresh Object3D (origin = middle of the footprint, front +Z, everything at rest) with plain vertex-coloured
 *   materials that may be replaced or tinted; pathPreview(tiles) = one rounded path shape for a list of tiles (min cells), at y = 0.05.
 * setHighlight(id), setHidden(id) (something that is being moved), puff(x, z, size).
 */
import * as THREE from 'three/webgpu';
import { uniform, uv, vec4 } from 'three/tsl';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { P } from '../../palette';
import { prepare } from '../../loader';
import type { Lighting } from '../../lighting';
import type { CameraRig } from '../../camera';
import { rideToWorld, type PoseOf } from '../../render/crowd';
import { Batch, Inst, Toys, U, bakePieces } from '../../render/world-toy';
import { buildGarden } from '../../render/world-garden';
import { ATTRACTIONS, SCENERY, footprint, isRide, place, statsOf } from '../core/catalog';
import { sceneryRect, trackTiles } from '../core/paths';
import { newPose, partPose, rideClock, seatPose } from '../core/motion';
import { TICKS_PER_SECOND, TILE, type Attraction, type AttractionType, type Litter, type ParkState, type RideType, type Rot, type Scenery, type SceneryType } from '../core/types';
import { buildParkLibrary, parkPlaceholder, type ParkBaked } from './park-toy';
import { HALOS, POOLS, RIGS, SMOKE, idleOf, type Idle, type RigPart } from './park-rides';
import { CAR_GAP, distanceAt, layoutOf, onTrack } from '../core/coaster';
import { lookOf, trackGeometry } from './park-coaster';
import { LAWN, buildFence, pathGeometry, pavingMaterial } from './park-ground';
import { buildParkGlow, type Pool } from './park-glow';
import { buildFestival } from './festival';

export interface ParkWorldOptions { /** with { follow: true } */ light?: Lighting; /** with { yaw: null }; its limits then follow the map */ rig?: CameraRig; /** no pop-in animations (still pictures) */ still?: boolean; /** top of somebody's head, for hats and umbrellas */ headOf?(id: number, out: THREE.Vector3): boolean; /** a firework opens */ bang?(x: number, z: number): void }
export interface ParkWorld {
  readonly group: THREE.Group;
  sync(state: ParkState): void;
  update(real: number, dt: number, camera: THREE.PerspectiveCamera, glow: number, evening: number, alpha?: number): void;
  /** Hand this to crowd.sync(): places everybody who has a seat on a ride. */
  readonly poseOf: PoseOf;
  itemAt(ray: THREE.Ray): { kind: 'attraction' | 'scenery'; id: number } | null;
  attractionAt(ray: THREE.Ray): number | null;
  idAt(ray: THREE.Ray): number | null;
  model(what: AttractionType | SceneryType): THREE.Object3D;
  pathPreview(tiles: readonly (readonly [number, number])[]): THREE.Mesh;
  /** Rails of a coaster as a plain object, in the frame of its station; posts keep clear of what stands in the park when `id` is there. `from` = only what comes after this distance. */ trackModel(track: string, id?: number, from?: number): THREE.Object3D;
  /** Shows a coaster with other rails than it has, its train `time` seconds into the run; null = as it is. */ draft(id: number | null, track?: string, time?: number): void;
  /** Eyes of somebody in the front car as drawn now, the point of the rails they look at, and their up. false = no such train. */ trainView(id: number, eye: THREE.Vector3, look: THREE.Vector3, up: THREE.Vector3): boolean;
  /** Seconds into the run of a coaster as drawn now, 0 = in the station; null = has no rails or is hidden. */ rideTime(id: number): number | null;
  setHighlight(id: number | null): void;
  setHidden(id: number | null): void;
  /** The duck on the loose under the finger. */ duckAt(ray: THREE.Ray): number | null; /** where something nice happened */ sparkle(x: number, y: number, z: number): void;
  /** Little cloud, for the building tools. */ puff(x: number, z: number, size?: number): void;
  /** Resolves when the light versions of all models are ready; drawing works before that too. */ readonly ready: Promise<void>;
  /** ms spent by the last rebuild */ readonly rebuildMs: number;
  dispose(): void;
}
interface Moving { rig: RigPart; inst: Inst }
interface Kid { move: Idle; inst: Inst; local: THREE.Matrix4 }
interface Placed { kind: 'attraction' | 'scenery'; id: number; type: AttractionType | SceneryType; sig: string; base: THREE.Matrix4; inv: THREE.Matrix4; box: THREE.Box3; insts: Inst[]; moving: Moving[]; kids: Kid[]; fill: Inst | null;
  /** seconds into the run as drawn */ t: number; drawn: number; soot: number; smoke: number; broken: boolean; sign: Inst | null; on: number; act: number; shown: number; /** coasters */ track: string; time: number; rails: string }

const back = (v: number): number => { const x = Math.min(1, Math.max(0, v)) - 1; return 1 + 2.4 * x * x * x + 1.4 * x * x; };
const POP = 0.5, PUFFS = 220, STARS = 40, HALO_MAX = 90, DROPS = 26;

export function buildPark(scene: THREE.Scene, gltf: GLTF | null, opts: ParkWorldOptions = {}): ParkWorld {
  const group = new THREE.Group();
  group.name = 'park';
  scene.add(group);
  if (gltf) prepare(gltf.scene);
  const lib = buildParkLibrary(gltf, parkPlaceholder), toys = new Toys(lib), glowMap = buildParkGlow(scene);
  group.add(toys.group);

  // ---- paths
  const paveMat = pavingMaterial(), kerbMat = new THREE.MeshStandardNodeMaterial({ color: 0xffb9bd, roughness: 0.7, metalness: 0 });
  const flat = (m: THREE.Material, order: number): THREE.Mesh => { const o = new THREE.Mesh(new THREE.BufferGeometry(), m); o.receiveShadow = true; o.frustumCulled = false; o.visible = false; o.renderOrder = order; group.add(o); return o; };
  const paving = flat(paveMat, 3), kerb = flat(kerbMat, 2);

  // ---- puffs, stars, drops of water
  const ballGeo = (r: number, d: number, c: number, glow = 0): THREE.BufferGeometry => bakePieces([{ geo: new THREE.IcosahedronGeometry(r, d), color: new THREE.Color(c), rough: 0.9, fx: [glow, 0, 0, 0] }]);
  const puffBatch: Batch = toys.custom('fx_puff', ballGeo(0.5, 2, P.white), { cast: false, receive: false, cap: PUFFS }), dropBatch: Batch = toys.custom('fx_drop', ballGeo(0.11, 1, P.sky, 0.3), { cast: false, receive: false, cap: DROPS * 4 });
  const starShape = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.24 : 0.5; starShape[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
  const starBatch: Batch = toys.custom('fx_star', bakePieces([{ geo: new THREE.ExtrudeGeometry(starShape, { depth: 0.08, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }), color: new THREE.Color(P.yellow), rough: 0.6, fx: [1, 0, 0, 0] }]), { cast: false, receive: false, cap: STARS });
  const puffs = Array.from({ length: PUFFS }, () => { const inst = puffBatch.add(new THREE.Matrix4()); inst.scale = 0; return { inst, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, t: 9, life: 1, drag: 3.2, lift: 0 }; });
  const stars = Array.from({ length: STARS }, () => { const inst = starBatch.add(new THREE.Matrix4()); inst.scale = 0; return { inst, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, t: 9, life: 1, spin: 0 }; });
  let nextPuff = 0, nextStar = 0;
  const rnd = (r: number): number => (Math.random() - 0.5) * 2 * r;
  const cloud = (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, soot: number, life: number, drag = 0.9, delay = 0): void => {
    const p = puffs[nextPuff++ % PUFFS];
    Object.assign(p, { x, y, z, vx, vy, vz, s: s * (0.75 + Math.random() * 0.5), t: -delay, life: life * (0.8 + Math.random() * 0.4), drag, lift: drag > 2 ? 0 : 0.3 }); p.inst.soot = soot;
  };
  const burst = (x: number, y: number, z: number, n: number, size: number): void => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + rnd(0.3), v = 1.6 + Math.random() * 1.8; Object.assign(stars[nextStar++ % STARS], { x, y, z, vx: Math.cos(a) * v, vy: 2 + Math.random() * 2.6, vz: Math.sin(a) * v, s: size * (0.7 + Math.random() * 0.6), t: 0, life: 0.6 + Math.random() * 0.4, spin: rnd(9) }); } };
  /** a ring of dust round a rectangle of 2a x 2b */
  const dust = (x: number, z: number, a: number, b: number, n: number, size: number, delay = 0): void => { for (let i = 0; i < n; i++) { const q = (i / n) * 6.283 + rnd(0.2), c = Math.cos(q), s = Math.sin(q), k = 1 / Math.max(Math.abs(c), Math.abs(s)); cloud(x + c * k * a, 0.15, z + s * k * b, c * 1.8, 0.6 + Math.random() * 0.5, s * 1.8, size, 0, 0.7, 3.2, delay); } };
  const puff = (x: number, z: number, size = 1): void => dust(x, z, size * 0.55, size * 0.55, Math.round(6 + size * 3), 0.4);

  const fest = buildFestival(toys, group, { still: opts.still || matchMedia('(prefers-reduced-motion:reduce)').matches, headOf: opts.headOf, bang: opts.bang });

  // ---- glow round lamps and rides in the evening
  const uHalo = uniform(0), haloMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), hd = uv().sub(0.5).length().mul(2).oneMinus().clamp(0, 1) as any;
  haloMat.colorNode = vec4(1, 0.62, 0.3, hd.mul(hd).mul(hd).mul(uHalo).mul(0.42));
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), haloMat, HALO_MAX);
  halos.frustumCulled = false; halos.visible = false; halos.renderOrder = 6;
  group.add(halos);

  // ---- what stands there
  let state: ParkState | null = null, rev = -1, first = true, mapSig = '', pathSig = '', garden: THREE.Group | null = null, gate: { x: number; z: number; rot: number } | null = null, gateInst: Inst[] = [];
  let hidden: number | null = null, lit: number | null = null, rebuildMs = 0, haloDirty = true, oldPaths: number[] = [];
  const things = new Map<number, Placed>(), litter = new Map<number, { inst: Inst; kids: Kid[]; go: number }>(), pops = new Map<Inst, { inst: Inst; t: number; fast: number }>();
  const tmp = new THREE.Matrix4(), rot = new THREE.Matrix4(), rz = new THREE.Matrix4(), rx = new THREE.Matrix4(), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), pose = newPose(), localRay = new THREE.Ray();
  const pop = (inst: Inst, delay = 0, fast = 1): void => { if (opts.still) return; inst.scale = 0; inst.touch(); pops.set(inst, { inst, t: -delay, fast }); };
  const kill = (inst: Inst): void => { pops.delete(inst); inst.batch.remove(inst); };
  const owner = (type: AttractionType | SceneryType): ParkBaked => lib.get(type);
  const partMatrix = (rig: RigPart, t: number, n: number, out: THREE.Matrix4, track = ''): THREE.Matrix4 => { const p = partPose(rig.part, rig.index, t, n, pose, track); out.makeRotationY(p.yaw); if (p.tilt) out.premultiply(rx.makeRotationX(p.tilt)); return out.premultiply(rz.makeRotationZ(p.roll)).setPosition(p.x, p.y, p.z); };
  const isPlace = (t: AttractionType | SceneryType): t is AttractionType => t in ATTRACTIONS;
  const rigOf = (t: AttractionType | SceneryType): RigPart[] => (isPlace(t) && isRide(t) ? RIGS[t as RideType] : []);

  /** body with its children: the ones that move by themselves are returned in `kids` */
  const addBody = (b: ParkBaked, m: THREE.Matrix4, box: THREE.Box3, rigged: ReadonlySet<string>): { insts: Inst[]; kids: Kid[] } => {
    const insts = [toys.batch(b).add(m)], kids: Kid[] = [];
    box.copy(b.box);
    for (const k of b.kids) {
      if (rigged.has(k.name)) continue;
      const inst = toys.batch(k).add(tmp.multiplyMatrices(m, k.local)), move = idleOf(k.name);
      insts.push(inst); box.union(k.box.clone().applyMatrix4(k.local));
      if (move) kids.push({ move, inst, local: k.local });
    }
    return { insts, kids };
  };
  /** May a post of coaster `a` stand here (frame of its station)? Not on paths or on scenery. */
  const standing = (a: Attraction, s: ParkState) => (x: number, z: number): boolean => {
    const [u, v] = place(ATTRACTIONS.coaster, a, x, z);
    return !s.paths[Math.floor(v / TILE) * (s.map.w / TILE) + Math.floor(u / TILE)] && !s.scenery.some((i) => { const q = sceneryRect(i); return u > q.x - 0.4 && u < q.x + q.w + 0.4 && v > q.z - 0.4 && v < q.z + q.d + 0.4; });
  };
  const put = (kind: Placed['kind'], o: Attraction | Scenery, sig: string, s: ParkState): Placed => {
    const def = kind === 'attraction' ? ATTRACTIONS[o.type as AttractionType] : SCENERY[o.type as SceneryType], [fw, fd] = footprint(def.w, def.d, o.rot);
    const onPath = kind === 'attraction' || s.paths[Math.floor(o.z / TILE) * (s.map.w / TILE) + Math.floor(o.x / TILE)];
    const base = new THREE.Matrix4().makeRotationY((o.rot * Math.PI) / 2).setPosition(o.x + fw / 2, onPath ? 0 : LAWN + 0.01, o.z + fd / 2), box = new THREE.Box3(), rigs = rigOf(o.type);
    const { insts, kids } = addBody(owner(o.type), base, box, new Set(rigs.map((r) => r.node))), moving: Moving[] = [], track = (kind === 'attraction' && (o as Attraction).track) || '', train = o.type === 'coaster';
    let rails = '';
    if (train) { // rails stand where the station is; posts keep off paths and other things
      const look = lookOf(o.id), free = standing(o as Attraction, s);
      rails = `rails_${o.id}_${++railNo}`;
      const near = trackGeometry(track, { look, free }), far = trackGeometry(track, { look, free, rough: true });
      insts.push(toys.batch({ name: rails, solid: near, mid: null, far, glass: null, box: near.boundingBox!, local: new THREE.Matrix4(), kids: [] }).add(base));
    }
    for (const r of rigs) {
      const b = lib.part(o.type, r.node, train ? lookOf(o.id) : r.variant), inst = toys.batch(b).add(tmp.multiplyMatrices(base, partMatrix(r, 0, 30, rot, track)));
      box.union(b.box.clone().applyMatrix4(rot)); moving.push({ rig: r, inst }); insts.push(inst);
    }
    box.min.x = Math.max(box.min.x, -def.w / 2); box.max.x = Math.min(box.max.x, def.w / 2); box.min.z = Math.max(box.min.z, -def.d / 2); box.max.z = Math.min(box.max.z, def.d / 2); // what stands beside it can be picked too
    for (const i of insts) { i.phase = o.id * 1.3; i.highlight = o.id === lit ? 1 : 0; }
    const fill = kids.find((k) => k.inst.batch.baked.name === 'mv_bin_fill')?.inst ?? null;
    return { kind, id: o.id, type: o.type, sig, base, inv: base.clone().invert(), box, insts, moving, kids, fill, t: 0, drawn: 0, soot: 0, smoke: 0, broken: false, sign: null, on: 1, act: 0, shown: -1, track, time: kind === 'attraction' ? statsOf(o as Attraction).time : 0, rails };
  };
  let railNo = 0, draft: { id: number; track: string; time: number } | null = null;
  /** Changes when the rails do, or when something below them moves their posts. */
  const railSig = (a: Attraction, s: ParkState): string => {
    const W = s.map.w / TILE; let below = '';
    for (const t of trackTiles(a)) if (t.lo > 1) below += s.paths[(t.z / TILE) * W + t.x / TILE] ? 'p' : s.scenery.some((i) => i.x < t.x + 2 && i.x + 6 > t.x && i.z < t.z + 2 && i.z + 6 > t.z) ? 's' : '.';
    return `${a.track}|${below}`;
  };
  const clear = (p: Placed): void => { for (const i of p.insts) kill(i); if (p.sign) kill(p.sign); if (p.rails) toys.drop(p.rails); };

  const setMap = (s: ParkState): void => {
    const m = s.map, A = m.area;
    garden?.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    garden?.removeFromParent();
    // the hospital's garden with the park where the building was
    group.add((garden = buildGarden(toys, { w: m.w, d: m.d, building: A, entrance: m.gate })));
    toys.drop('garden_awning'); toys.drop('garden_path');
    const n = m.w / TILE, near = (x: number, z: number, r: number): boolean => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = Math.floor((x + i * r) / TILE), b = Math.floor((z + j * r) / TILE); if (a >= 0 && b >= 0 && a < n && s.paths[b * n + a]) return true; } return false; };
    for (const [k, r] of [['tree', 1.9], ['bush', 0.7], ['tuft', 0.2], ['flower0', 0.2], ['flower1', 0.2], ['flower2', 0.2], ['flower3', 0.2]] as const) {
      const b = toys.batch({ name: `garden_${k}` } as ParkBaked);
      for (const i of [...b.list]) if (near(i.x, i.z, r)) b.remove(i);
    }
    const g = buildFence(toys, m);
    gate = { x: g.x, z: g.z, rot: g.rot };
    for (const i of gateInst) kill(i);
    gateInst = addBody(lib.get('park_gate'), new THREE.Matrix4().makeRotationY((g.rot * Math.PI) / 2).setPosition(g.x, 0, g.z), new THREE.Box3(), new Set()).insts;
    const size = Math.hypot(m.w, m.d);
    opts.rig?.setLimits({ yaw: null, x: [A.x - 2, A.x + A.w + 2], z: [A.z - 2, A.z + A.d + 6], dist: [9, Math.max(60, size * 3.2)], reach: [size * 0.75 + 16, size * 0.95 + 12] });
  };
  const rebuild = (s: ParkState): void => {
    const t0 = performance.now(), ms = JSON.stringify(s.map), W = s.map.w / TILE, D = s.map.d / TILE;
    if (ms !== mapSig) { mapSig = ms; setMap(s); }
    const ps = s.paths.join('');
    if (ps !== pathSig) {
      pathSig = ps;
      const g = pathGeometry(s.paths, W, D);
      for (const [m, geo] of [[paving, g.paving], [kerb, g.kerb]] as const) { m.geometry.dispose(); m.geometry = geo; m.visible = !!geo.index?.count; }
      if (!first && !opts.still && oldPaths.length === W * D) { let n = 0; for (let i = 0; i < W * D; i++) if (!!s.paths[i] !== !!oldPaths[i] && n++ < 14) puff((i % W) * 2 + 1, Math.floor(i / W) * 2 + 1, 1.4); }
      oldPaths = [...s.paths];
    }
    const seen = new Set<number>(), old = new Map(things);
    for (const [kind, list] of [['attraction', s.attractions], ['scenery', s.scenery]] as const) for (const real of list) {
      const o = draft?.id === real.id ? { ...(real as Attraction), track: draft.track } : real;
      if (o.id === hidden) continue;
      seen.add(o.id);
      const path = kind === 'scenery' && s.paths[Math.floor(o.z / TILE) * W + Math.floor(o.x / TILE)], sig = `${o.type}|${o.x}|${o.z}|${o.rot}|${path ? 1 : 0}|${kind === 'attraction' && o.type === 'coaster' ? railSig(o as Attraction, s) : ''}`, was = things.get(o.id);
      if (was?.sig === sig) continue;
      if (was) clear(was);
      const p = put(kind, o, sig, s);
      things.set(o.id, p);
      if (first || opts.still || was?.type === 'coaster') continue; // only its rails changed
      // big things rise piece by piece: the body first, then whatever moves on it
      const def = kind === 'attraction' ? ATTRACTIONS[o.type as AttractionType] : SCENERY[o.type as SceneryType], [fw, fd] = footprint(def.w, def.d, o.rot), big = fw * fd > 30, x = o.x + fw / 2, z = o.z + fd / 2, fast = big ? 0.75 : 1.1;
      p.insts.forEach((i) => pop(i, 0, fast));
      p.moving.forEach((m, k) => pop(m.inst, 0.25 + k * 0.05, 1));
      dust(x, z, fw / 2, fd / 2, Math.min(60, Math.round(6 + (fw + fd) * 1.6)), big ? 0.75 : 0.42);
      if (kind === 'attraction') burst(x, big ? 4 : 2.4, z, big ? 12 : 7, big ? 0.6 : 0.4);
    }
    for (const [id, p] of old) if (!seen.has(id)) { clear(p); things.delete(id); if (!first && !opts.still && id !== hidden) { v.setFromMatrixPosition(p.base); dust(v.x, v.z, (p.box.max.x - p.box.min.x) / 2.4, (p.box.max.z - p.box.min.z) / 2.4, 18, 0.7); } }

    const pools: Pool[] = [];
    for (const p of things.values()) { const l = POOLS[p.type as keyof typeof POOLS]; if (l) { v.setFromMatrixPosition(p.base); pools.push({ x: v.x, z: v.z, r: l[0], k: l[1] }); } }
    if (gate) pools.push({ x: gate.x, z: gate.z, r: 6, k: 0.9 });
    glowMap.rebuild(s.map.w, s.map.d, pools);
    haloDirty = true; first = false;
    rebuildMs = performance.now() - t0;
  };

  // ---- per frame
  const runThing = (p: Placed, a: Attraction, dt: number, real: number, alpha: number): void => {
    const def = ATTRACTIONS[p.type as AttractionType], ride = p.moving.length > 0;
    if (ride) {
      const t = rideClock(a, p.time, alpha, TICKS_PER_SECOND);
      if (draft?.id === p.id) p.t = draft.time;
      else if (a.phase === 'running') p.t = t;
      else if (p.t > 0) p.t = p.t > p.time - 0.4 ? 0 : p.t + dt * 2.5 > p.time ? 0 : p.t + dt * 2.5; // stopped early: runs out quickly but softly
      if (p.t !== p.drawn) { p.drawn = p.t; for (const m of p.moving) m.inst.set(tmp.multiplyMatrices(p.base, partMatrix(m.rig, p.t, p.time, rot, p.track))); }
    }
    const busy = a.open && !a.broken && (ride ? a.phase === 'running' : a.seats.some((x) => x !== null)) ? 1 : 0;
    p.act += (busy - p.act) * (1 - Math.exp(-dt * 3));
    // smoke and soot when it is worn out
    const heat = a.broken ? 1 : Math.max(0, (a.wear - 0.75) / 0.25), soot = a.broken ? 0.62 : heat * 0.2, on = a.broken || !a.open ? 0.12 : 1;
    if (Math.abs(soot - p.soot) > 0.002 || Math.abs(on - p.on) > 0.002) { const k = 1 - Math.exp(-dt * 4); p.soot += (soot - p.soot) * k; p.on += (on - p.on) * k; for (const i of p.insts) { i.soot = p.soot; i.glow = p.on; i.touch(); } }
    const smoke = SMOKE[p.type as AttractionType];
    if (smoke && a.broken !== p.broken) {
      p.broken = a.broken; v.set(...smoke).applyMatrix4(p.base);
      if (!opts.still) { burst(v.x, v.y, v.z, a.broken ? 10 : 14, a.broken ? 0.5 : 0.62); for (let i = 0; i < 14; i++) { const c = (i / 14) * 6.283; cloud(v.x + Math.cos(c) * 0.7, v.y + rnd(0.4), v.z + Math.sin(c) * 0.7, Math.cos(c) * 1.8, 0.6 + Math.random(), Math.sin(c) * 1.8, a.broken ? 1.3 : 1, a.broken ? 0.7 : 0, 1.1); } }
      if (a.broken) { const [x, z] = [(def.entry[0] + def.exit[0]) / 2, def.d / 2 - 0.35]; p.sign = toys.batch(lib.get('park_sign')).add(tmp.multiplyMatrices(p.base, rot.makeTranslation(x, 0, z))); pop(p.sign, 0.2); }
      else if (p.sign) { kill(p.sign); p.sign = null; }
    }
    if (smoke && heat > 0) {
      p.smoke += dt * (a.broken ? 2.6 : 0.8 + heat * 2);
      while (p.smoke > 1) { p.smoke--; v.set(smoke[0] + rnd(0.5), smoke[1], smoke[2] + rnd(0.3)).applyMatrix4(p.base); cloud(v.x, v.y, v.z, rnd(0.2), 0.9 + Math.random() * 0.4, rnd(0.2), a.broken ? 1.5 : 0.7 + 0.5 * heat, a.broken ? 0.62 : 0.35, 2.4); }
    }
    for (const k of p.kids) { const g = k.move(rot, real + p.id, p.act); if (g !== undefined) k.inst.glow = g * p.on; k.inst.set(tmp.multiplyMatrices(p.base, k.local).multiply(rot)); }
  };
  const syncLitter = (list: readonly Litter[], dt: number, real: number): void => {
    for (const l of list) if (!litter.has(l.id)) {
      const m = new THREE.Matrix4().makeRotationY(l.id * 2.4).setPosition(l.x, 0.005, l.z), { insts, kids } = addBody(lib.get(`litter_${l.kind}`), m, new THREE.Box3(), new Set());
      insts.forEach((i) => pop(i, 0, 1.4)); insts[0].phase = l.id;
      litter.set(l.id, { inst: insts[0], kids, go: 1 });
    }
    if (litter.size > list.length || [...litter.keys()].length !== list.length) { const live = new Set(list.map((l) => l.id)); for (const [id, l] of litter) if (!live.has(id)) { l.go -= dt * 5; for (const i of [l.inst, ...l.kids.map((k) => k.inst)]) { pops.delete(i); i.scale = Math.max(0, l.go); i.touch(); } if (l.go <= 0) { kill(l.inst); for (const k of l.kids) kill(k.inst); litter.delete(id); } } }
    for (const l of litter.values()) for (const k of l.kids) { const m = l.inst.m; k.move(rot, real, 1); tmp.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1); k.inst.set(tmp.multiply(k.local).multiply(rot)); }
  };
  const byId = (s: ParkState): Map<number, Attraction> => { const m = new Map<number, Attraction>(); for (const a of s.attractions) m.set(a.id, a); return m; };
  const drops: Inst[] = [];
  const spray = (real: number): void => {
    let n = 0;
    for (const p of things.values()) {
      if (p.type !== 'fountain' || n >= DROPS * 4) continue;
      for (let i = 0; i < DROPS; i++, n++) {
        const inst = drops[n] ?? (drops[n] = dropBatch.add(tmp.identity())), k = (real * 0.75 + i * 0.6180339) % 1, a = i * 2.399 + Math.floor(real * 0.75 + i * 0.6180339) * 0.7, r = 0.1 + k * 1.75;
        v.set(Math.cos(a) * r, 3.35 + 1.9 * k - 4.7 * k * k, Math.sin(a) * r).applyMatrix4(p.base);
        inst.set(tmp.makeTranslation(v.x, v.y, v.z)); inst.scale = (1 - k * 0.4) * Math.min(1, k * 8);
      }
    }
    for (; n < drops.length; n++) if (drops[n].scale) { drops[n].scale = 0; drops[n].touch(); }
  };
  /** distance to the rails along the ray, Infinity = passes them by */
  const railHit = (p: Placed, ray: THREE.Ray): number => {
    const { line, count } = layoutOf(p.track), o = ray.origin, d = ray.direction; let near = Infinity;
    for (let i = 0; i <= count; i += 3) { const a = i * 9, x = line[a] - o.x, y = line[a + 1] - o.y, z = line[a + 2] - o.z, t = x * d.x + y * d.y + z * d.z; if (t > 0 && t < near && Math.hypot(x - d.x * t, y - d.y * t, z - d.z * t) < 0.75) near = t; }
    return near;
  };
  const pick = (ray: THREE.Ray, only?: Placed['kind']): Placed | null => {
    let best: Placed | null = null, bd = Infinity;
    for (const p of things.values()) {
      if (only && p.kind !== only) continue;
      const hit = localRay.copy(ray).applyMatrix4(p.inv).intersectBox(p.box, v);
      if (hit) { const d = hit.distanceTo(localRay.origin); if (d < bd) { bd = d; best = p; } }
      if (p.rails) { const d = railHit(p, localRay); if (d < bd) { bd = d; best = p; } }
    }
    return best;
  };

  const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0 }), plainGlass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0, transparent: true, opacity: 0.35, depthWrite: false });
  const plainMesh = (b: ParkBaked, m: THREE.Matrix4, into: THREE.Group): void => {
    for (const [g, mat] of [[b.solid, plain], [b.glass, plainGlass]] as const) if (g) {
      const c = new THREE.BufferGeometry(), col = g.getAttribute('color'), rgb = new Float32Array(col.count * 3);
      for (let i = 0; i < col.count; i++) { rgb[i * 3] = col.getX(i); rgb[i * 3 + 1] = col.getY(i); rgb[i * 3 + 2] = col.getZ(i); }
      c.setAttribute('position', g.getAttribute('position')); c.setAttribute('normal', g.getAttribute('normal')); c.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); c.setIndex(g.index);
      const mesh = new THREE.Mesh(c, mat); mesh.applyMatrix4(m); into.add(mesh);
    }
  };

  const world: ParkWorld = {
    group,
    get ready() { return lib.ready; },
    get rebuildMs() { return rebuildMs; },
    sync(s) { state = s; if (s.layoutRev !== rev) { rev = s.layoutRev; rebuild(s); } },
    poseOf(person, out) {
      const p = person.attractionId == null ? undefined : things.get(person.attractionId);
      if (!p?.moving.length || person.seat == null) return false;
      const type = p.type as RideType, e = p.base.elements;
      return rideToWorld(seatPose(type, person.seat, p.t, p.time, pose, p.track), e[12], e[14], Math.round(Math.atan2(e[8], e[0]) / (Math.PI / 2)), out);
    },
    update(real, dt, camera, glow, evening, alpha = 1) {
      if (!state) return;
      U.t.value = real; U.glow.value = glow; U.evening.value = evening;
      const list = byId(state);
      for (const p of things.values()) {
        const a = p.kind === 'attraction' ? list.get(p.id) : undefined;
        if (a) runThing(p, a, dt, real, alpha);
        else for (const k of p.kids) if (k.inst !== p.fill) { k.move(rot, real + p.id, 1); k.inst.set(tmp.multiplyMatrices(p.base, k.local).multiply(rot)); }
      }
      for (const s of state.scenery) { // bins fill up
        if (s.type !== 'park_bin') continue;
        const p = things.get(s.id); if (!p?.fill || Math.abs(p.shown - s.full) < 0.005) continue;
        p.shown = p.shown < 0 ? s.full : p.shown + (s.full - p.shown) * (1 - Math.exp(-dt * 6));
        const k = p.kids.find((c) => c.inst === p.fill)!, f = p.shown; pops.delete(p.fill);
        p.fill.set(tmp.multiplyMatrices(p.base, k.local).multiply(rot.makeTranslation(0, (f - 1) * 0.42, 0))); p.fill.scale = f < 0.02 ? 0 : 0.8 + 0.2 * f;
      }
      syncLitter(state.litter, dt, real);
      spray(real);
      for (const p of pops.values()) {
        p.t += dt * p.fast;
        const k = p.t / POP;
        p.inst.scale = k <= 0 ? 0 : back(k * 1.15); p.inst.squash = k <= 0 || k >= 1.6 ? 1 : 1 + Math.sin(k * 9) * 0.16 * Math.exp(-k * 2.2); p.inst.touch();
        if (k >= 1.6) { p.inst.scale = p.inst.squash = 1; pops.delete(p.inst); }
      }
      for (const p of puffs) {
        if (p.t >= p.life) continue;
        p.t += dt;
        const k = Math.max(0, p.t / p.life);
        if (p.t > 0) { const f = Math.exp(-dt * p.drag); p.vy += p.lift * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vx *= f; p.vy *= f; p.vz *= f; }
        p.inst.set(tmp.makeTranslation(p.x, p.y, p.z)); p.inst.scale = p.t <= 0 || k >= 1 ? 0 : p.s * Math.sin(k ** 0.6 * Math.PI);
      }
      for (const p of stars) {
        if (p.t >= p.life) continue;
        p.t += dt; p.vy -= 5 * dt; p.x += p.vx * dt; p.y = Math.max(0.1, p.y + p.vy * dt); p.z += p.vz * dt;
        const k = p.t / p.life;
        p.inst.set(tmp.makeRotationFromQuaternion(camera.quaternion).multiply(rot.makeRotationZ(p.t * p.spin)).setPosition(p.x, p.y, p.z)); p.inst.scale = k >= 1 ? 0 : p.s * Math.min(1, k * 8) * (1 - k * k);
      }
      fest.update(state, real, dt, alpha, camera); opts.light?.setGloom(fest.gloom);
      const e = camera.matrixWorld.elements;
      toys.update(camera, e[13] / Math.max(0.2, e[9]));
      glowMap.update(camera);
      opts.light?.follow(camera, { x0: 0, x1: state.map.w, z0: 0, z1: state.map.d }, dt);
      halos.visible = evening > 0.02;
      if (halos.visible) {
        uHalo.value = evening;
        if (haloDirty || !camera.quaternion.equals(q)) {
          q.copy(camera.quaternion); haloDirty = false;
          let n = 0;
          const add = (m: THREE.Matrix4, l: readonly (readonly [number, number, number, number])[] | undefined): void => { for (const [x, y, z, s] of l ?? []) if (n < HALO_MAX) { v.set(x, y, z).applyMatrix4(m); v.x += e[8] * s * 0.4; v.y += e[9] * s * 0.4; v.z += e[10] * s * 0.4; halos.setMatrixAt(n++, tmp.compose(v, q, one).scale(w.setScalar(s))); } };
          if (gate) add(rot.makeRotationY((gate.rot * Math.PI) / 2).setPosition(gate.x, 0, gate.z), HALOS.park_gate);
          for (const p of things.values()) add(p.base, HALOS[p.type as keyof typeof HALOS]);
          halos.count = Math.max(1, n); if (!n) halos.visible = false;
          halos.instanceMatrix.needsUpdate = true;
        }
      }
    },
    itemAt(ray) { const p = pick(ray); return p ? { kind: p.kind, id: p.id } : null; },
    attractionAt: (ray) => pick(ray, 'attraction')?.id ?? null,
    idAt: (ray) => pick(ray)?.id ?? null,
    model(what) {
      const g = new THREE.Group(), b = lib.get(what), I = new THREE.Matrix4(), rigs = rigOf(what), rigged = new Set(rigs.map((r) => r.node));
      g.name = what; plainMesh(b, I, g);
      for (const k of b.kids) if (!rigged.has(k.name)) plainMesh(k, k.name === 'mv_bin_fill' ? k.local.clone().multiply(tmp.makeTranslation(0, -0.2, 0)) : k.local, g);
      for (const r of rigs) plainMesh(lib.part(what, r.node, r.variant), partMatrix(r, 0, 30, new THREE.Matrix4()), g);
      return g;
    },
    trackModel(track, id, from) {
      const o = new THREE.Group(), a = state?.attractions.find((q) => q.id === id);
      plainMesh({ solid: trackGeometry(track, { look: lookOf(id ?? 0), from, free: a && state ? standing(a, state) : undefined }), glass: null } as ParkBaked, new THREE.Matrix4(), o); return o;
    },
    draft(id, track = '', time = 0) {
      const old = draft; draft = id === null ? null : { id, track, time };
      if (state && (old?.id !== draft?.id || old?.track !== draft?.track)) rebuild(state);
    },
    trainView(id, eye, look, up) {
      const p = things.get(id); if (!p || p.type !== 'coaster') return false;
      const l = layoutOf(p.track), s = distanceAt(l, p.t) + CAR_GAP, at = (q: ReturnType<typeof onTrack>, o: THREE.Vector3): THREE.Vector3 => o.set(q.x, q.y, q.z).applyMatrix4(p.base);
      at(onTrack(l, s, 0, 1.95, 1.15, pose), eye); at(onTrack(l, s, 0, 2.95, 1.15, pose), up).sub(eye).normalize(); at(onTrack(l, s + 6.5, 0, 0.75, 0, pose), look);
      return true;
    },
    rideTime(id) { const p = things.get(id); return p?.track ? p.t : null; },
    pathPreview(tiles) {
      const has = new Set(tiles.map(([x, z]) => `${x / TILE},${z / TILE}`)), W = Math.max(1, ...tiles.map(([x]) => x / TILE + 1)), D = Math.max(1, ...tiles.map(([, z]) => z / TILE + 1)), grid = Array.from({ length: W * D }, (_, i) => (has.has(`${i % W},${Math.floor(i / W)}`) ? 1 : 0));
      const m = new THREE.Mesh(pathGeometry(grid, W, D).paving, new THREE.MeshStandardMaterial({ color: P.cream, roughness: 0.8 })); m.position.y = 0.05; return m;
    },
    setHighlight(id) {
      if (id === lit) return; lit = id;
      for (const p of things.values()) for (const i of p.insts) { const h = p.id === lit ? 1 : 0; if (i.highlight !== h) { i.highlight = h; i.touch(); } }
    },
    setHidden(id) { if (id !== hidden) { hidden = id; if (state) rebuild(state); } },
    puff, duckAt: (ray) => fest.duckAt(ray), sparkle: (x, y, z) => { burst(x, y, z, 9, 0.45); },
    dispose() {
      fest.dispose(); toys.dispose(); glowMap.dispose(); group.removeFromParent();
      for (const m of [paving, kerb, halos]) m.geometry.dispose();
      for (const m of [paveMat, kerbMat, haloMat, plain, plainGlass]) m.dispose();
      garden?.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
      things.clear(); litter.clear(); pops.clear();
    },
  };
  return world;
}
