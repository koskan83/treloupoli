/**
 * Draws all people of the hospital: one instanced batch per look and detail level.
 *
 * How it works
 * - At load every clip is sampled at 30 Hz into plain arrays of bone matrices (only the 20 bones that carry skin).
 * - Each frame `sync` writes every person's finished pose (clip, crossfade, position, heading, squash) into one row of
 *   a small float texture. The vertex shader only reads the 2-3 bones of its vertex, so the prepass, the main
 *   pass and the shadow pass all get the same deformation through `positionNode`, on WebGPU and WebGL2 alike.
 * - Four levels: `near` is the approved character itself with all its parts and face morphs. `mid`, `far` and `tiny` are
 *   closed skins with a small painted texture, faces included (art/blender/crowd.py).
 * - A look costs nothing until somebody with it turns up. Its pictures become one layer of a texture array per level, so
 *   all looks share the same four materials and a new one needs no new shader. `near` is fetched when the camera comes close.
 */
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, cameraProjectionMatrix, dot, floor, fract, int, ivec2, mix, mod, normalLocal, positionLocal, positionView,
  sin, smoothstep, step, texture, textureLoad, uniform, uniformArray, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { TICKS_PER_SECOND, type Clip, type Look, type Mood } from '../core/types';
import type { Carry, ParkLook } from '../park/core/types';
import { loadGlb } from '../loader';
import { P } from '../palette';
import { WELL, wellOf, type WellLook } from './well';
import { Clay, lathe, orb } from './clay';
import { DYES, cape, fitOf, hat, wears } from './outfits';
import type { Outfit } from '../prizes';

export type CrowdLook = Look | ParkLook | WellLook;
/** all the looks of the hospital, the default of loadCrowd */
export const HOSPITAL_LOOKS: readonly CrowdLook[] = ['doctor', 'nurse', 'receptionist', 'patient_balloon', 'patient_spaghetti', 'patient_rainbow',
  'patient_ice', 'patient_robot', 'patient_flower', 'patient_bunny', 'patient_spots', 'patient_nose', 'patient_magnet', 'patient_cloud', 'patient_jam', 'handyman', 'vip', ...Object.values(WELL)];
/** loaded before the first picture; the others when they first turn up */
const HOSPITAL_FIRST: readonly CrowdLook[] = ['doctor', 'nurse', 'receptionist', 'patient_balloon', 'patient_spaghetti', 'patient_rainbow'];
/** all the looks of the fun park */
export const PARK_LOOKS: readonly CrowdLook[] = ['visitor_boy', 'visitor_girl', 'visitor_dad', 'visitor_grandma', 'cleaner', 'handyman', 'mascot'];
/** drawn instead when the file of a look is missing or broken */
const standIn = (l: CrowdLook): CrowdLook => (l === 'handyman' ? 'doctor' : l === 'vip' ? 'receptionist' : PARK_LOOKS.includes(l) ? 'handyman' : 'patient_rainbow');
/** the bones that carry skin, parents first */
const JOINTS = ['hips', 'spine', 'chest', 'head', ...['.l', '.r'].flatMap((s) => ['upperarm', 'lowerarm', 'wrist', 'hand'].map((n) => n + s)), ...['.l', '.r'].flatMap((s) => ['upperleg', 'lowerleg', 'foot', 'toes'].map((n) => n + s))];
/** Clips are the same for everybody, but those round the waist hold their arms higher (raise_arms in characters.py). */
const WIDE: readonly CrowdLook[] = ['patient_balloon', 'patient_ice'];
/** Height above the floor towards which the symptom shrinks when it is cured, in model units. */
const PIVOT: Partial<Record<CrowdLook, number>> = { patient_ice: 0.6, patient_nose: 1.52, patient_bunny: 1.75 };
const CLIPS: readonly Clip[] = ['Idle', 'Walking_A', 'Sit_Chair_Idle', 'Interact', 'Use_Item', 'Cheer', 'Hit_A'];
export type Level = 'near' | 'mid' | 'far' | 'tiny';
const LEVELS: readonly Level[] = ['near', 'mid', 'far', 'tiny'], TINY = 3;
/** Height of a person on screen, in rendered pixels, above which near, mid and far are used. */
const LIMITS = [420, 190, 95];
/** width of the painted pictures of mid, far and tiny; their height is 3/4 of it (TEXS in crowd.py) */
const PICTURE = [1024, 768, 384];
const RATE = 30;            // samples per second of a baked clip
const STRIDE = 12;          // floats per instance: row, face, cured, layer | tint rgb, pivot | blink, happy, sad, soot
const HEIGHT = 2.2;
const REACH = 3.2;         // a person with shadow, as a ball around the waist
// TSL's types do not follow swizzles through our `any` attributes
const vary = (n: any): any => varying(n);
const MORPH_RANGE = 0.25;   // face offsets are stored as 16 bit fractions of this
/** Gown colours a patient may wear; the first is the one the model was painted with. */
const GOWNS: Partial<Record<CrowdLook, readonly number[]>> = {
  patient_balloon: [P.sky, P.sky, P.mint, P.lilac, P.pink],
  patient_spaghetti: [P.mint, P.mint, P.sky, P.lilac, P.pink],
};

// ---- fun park: everybody dresses for themselves
/** colour the clothes were painted with (art/blender/visitors.py), and those they may have instead */
const PAINTED: Partial<Record<CrowdLook, number>> = { visitor_boy: P.mint, visitor_girl: P.pink, visitor_dad: P.sky, visitor_grandma: P.lilac };
const CLOTHES: readonly number[] = [P.coral, P.yellow, P.blue, P.green, P.orange, P.lilac, P.aqua, P.pink, P.teal, P.purple];
/** skins, hairs of the young, hairs of grandmothers; the first of each is the painted one */
const SKINS = [0xfbcdaa, 0xffc9b4, 0xf0ba94, 0xe3a67c, 0xb67c50, 0x8e5c3c], HAIRS = [0xf2c368, 0xa85a3c, 0x6b4430, 0x352d3f, 0xe2803c], WHITES = [0xefefef, 0xc4c6cf, 0xd6c8e6, 0xf3e3c8];
const TONES: THREE.Color[] = [...SKINS.map((c) => ratio(c, SKINS[0])), ...HAIRS.map((c) => ratio(c, HAIRS[0])), ...WHITES.map((c) => ratio(c, WHITES[0]))];
function ratio(to: number, from: number): THREE.Color { const a = new THREE.Color(to), b = new THREE.Color(from); return a.setRGB(a.r / b.r, a.g / b.g, a.b / b.b, THREE.LinearSRGBColorSpace); }
const SCALE: Partial<Record<CrowdLook, number>> = { visitor_boy: 0.83, visitor_girl: 0.81, visitor_dad: 1.02, visitor_grandma: 0.94, mascot: 1.06 };
/** What somebody sitting touches, from the point under their feet (y up, z back): small people move so that they still sit on the seat. */
const SEAT_Y = 0.43, SEAT_Z = -0.5;

/**
 * What the crowd reads of somebody. A hospital Person and a ParkPerson both fit as they are.
 *
 * Fun park:
 *   const crowd = await loadCrowd(renderer, { looks: PARK_LOOKS });      // no hospital model is fetched
 *   const bubbles = buildBubbles(crowd, PARK_THOUGHTS);
 *   scene.add(crowd.group, bubbles.group);
 *   // every frame; `pose` is called for whoever is 'riding' with a seat
 *   crowd.sync(state.people, alpha, t, dt, camera, (p, out) => {
 *     const at = attractionOf(p.attractionId); if (!at) return false;    // false = stand where the simulation says
 *     seatPose(at.type, p.seat!, secondsSinceStart, def.time, local);    // src/park/core/motion.ts, frame of the footprint centre
 *     return rideToWorld(local, centreX, centreZ, at.rot, out);
 *   });
 *   bubbles.sync(state.people, t, dt, camera);
 */
export interface CrowdPerson {
  id: number; kind: string; look: CrowdLook;
  x: number; y: number; z: number; yaw: number; px: number; py: number; pz: number; pyaw: number;
  clip: Clip; mood: Mood; activity: string;
  // hospital only
  stage?: string | null; energy?: number; urgent?: boolean; sooty?: boolean;
  // fun park only
  seat?: number | null; attractionId?: number | null; /** nausea 0..1; above 0.75 or with the activity 'dizzy' they sway, green in the face */ visitor?: { carry: Carry | null; nausea?: number } | null;
}
/** Exact place of a rider in the world: the point under the feet of somebody sitting. yaw 0 = +Z; tilt and roll turn about the X and Z axes of a frame that is itself turned by `frame` about Y. */
export interface RiderPose { x: number; y: number; z: number; yaw: number; tilt: number; roll: number; frame: number }
/** Fills `out` (reused, always write all fields) and returns true, or false to leave the person where the simulation has them. */
export type PoseOf<T extends CrowdPerson = CrowdPerson> = (person: T, out: RiderPose) => boolean;
/** A pose of seatPose() in the frame of an attraction -> the world. `cx`, `cz` = middle of its footprint, `rot` = quarter turns. */
export function rideToWorld(p: { x: number; y: number; z: number; yaw: number; tilt: number; roll: number }, cx: number, cz: number, rot: number, out: RiderPose): true {
  const c = [1, 0, -1, 0][rot & 3], s = [0, 1, 0, -1][rot & 3];
  out.x = cx + p.x * c + p.z * s; out.y = p.y; out.z = cz - p.x * s + p.z * c;
  out.frame = (rot & 3) * Math.PI / 2; out.yaw = p.yaw + out.frame; out.tilt = p.tilt; out.roll = p.roll; return true;
}
export interface CrowdOptions {
  /** everybody who may turn up; default: the hospital */ looks?: readonly CrowdLook[];
  /** fetched before loadCrowd resolves; default: all of `looks` in the park, the common six in the hospital. The others come when they first turn up */ first?: readonly CrowdLook[];
}

export interface Crowd {
  /** add to the scene once; keep it at the origin */
  readonly group: THREE.Group;
  /** Call once per rendered frame. `alpha` = 0..1 between the last tick and this one, `t`/`dt` = animation time in s (dt 0 = paused). */
  sync<T extends CrowdPerson>(people: readonly T[], alpha: number, t: number, dt: number, camera: THREE.Camera, pose?: PoseOf<T>): void;
  pick(raycaster: THREE.Raycaster): number | null;
  setHover(id: number | null): void;
  poke(id: number): void;
  /** world point just above the head; false when there is no such person */
  headOf(id: number, out: THREE.Vector3): boolean;
  /** true when every look asked for so far is there */
  readonly ready: boolean;
  dispose(): void;
  /** how many people were drawn per level last frame, and the CPU time of `sync` in ms */
  readonly stats: { near: number; mid: number; far: number; tiny: number; hidden: number; ms: number };
  /** what everybody wears, null = their own clothes. Sick people are dressed once they are well */
  outfit: Outfit | null;
  /** test pages only: choose the level by hand */
  forceLevel: ((p: CrowdPerson) => Level) | null;
  /** test pages only: everybody at this clip time, without personal variation */
  freeze: number | null;
}

// ------------------------------------------------------------------ baked clips
interface BakedClip { start: number; last: number; duration: number }
interface Rig { clips: BakedClip[]; /** skin matrices, 12 floats (3 rows) per joint per frame */ skin: Float32Array; /** relative to the parent: quaternion + position, 7 floats */ local: Float32Array; parent: Int8Array; /** inverse bind, 12 floats per joint */ inv: Float32Array; head: number; /** the lower arm while it holds something, relative to the chest */ hold: THREE.Matrix4; /** ground speed of the walk clip */ walk: number }

/** For an arm (side -1 = right) that points along two directions: matrices of the upper and the lower arm relative to the chest, in the space of the bind pose. */
function armOf(bind: THREE.Matrix4[], names: string[]): (side: number, d: [V3, V3], upper: THREE.Matrix4, lower: THREE.Matrix4) => void {
  const p = (n: string): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(bind[names.indexOf(n)]), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), t = new THREE.Vector3(), to = new THREE.Vector3(), e2 = new THREE.Vector3();
  const J = new Map([[-1, '.r'], [1, '.l']].map(([s, n]) => [s as number, { s: p('upperarm' + n), e: p('lowerarm' + n), h: p('hand' + n) }]));
  return (side, d, upper, lower) => {
    const { s, e, h } = J.get(side)!, dir = (a: THREE.Vector3, b: THREE.Vector3, k: number): THREE.Quaternion => q.setFromUnitVectors(t.subVectors(b, a).normalize(), to.set(d[k][0] * side, d[k][1], d[k][2]).normalize());
    dir(s, e, 0); upper.compose(t.copy(s).applyQuaternion(q).negate().add(s), q, one); e2.copy(e).applyMatrix4(upper);
    dir(e, h, 1); lower.compose(t.copy(e).applyQuaternion(q).negate().add(e2), q, one);
  };
}

function put(m: THREE.Matrix4, out: Float32Array, o: number): void {
  const e = m.elements;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[o + r * 4 + c] = e[c * 4 + r];
}

type V3 = [number, number, number];
/** A pose made here, in the park only: a clip whose arms point where we want, as directions from the shoulder and from the elbow, x = outwards. `k` = 0..1 through the clip. */
interface Variant { base: number; seconds: number; right?: (k: number) => [V3, V3]; left?: (k: number) => [V3, V3]; /** turn of the upper body */ twist?: (k: number) => number }
const HELD: [V3, V3] = [[0.45, -0.8, 0.35], [-0.12, 0.08, 1]], MOUTH: [V3, V3] = [[0.5, -0.15, 0.85], [-0.38, 0.5, 0.8]], STRING: [V3, V3] = [[0.85, -0.5, 0.25], [0.55, 0.75, 0.35]];
const between = (a: [V3, V3], b: [V3, V3], w: number): [V3, V3] => [0, 1].map((i) => [0, 1, 2].map((k) => a[i][k] + (b[i][k] - a[i][k]) * w)) as [V3, V3];
const bite = (k: number): number => { const u = Math.min(1, Math.abs(k - 0.5) / 0.28); return smooth((1 - u) * 2.2); };
/** clips after the seven of the models */
const HOLD = 7, EAT = 10, KITE = 13, ARMS = 16, SWEEP = 17;
const VARIANTS: Variant[] = [
  ...[0, 1, 2].map((base) => ({ base, seconds: 0, right: () => HELD })),
  ...[0, 1, 2].map((base) => ({ base, seconds: 3.6, right: (k: number) => between(HELD, MOUTH, bite(k)) })),
  ...[0, 1, 2].map((base) => ({ base, seconds: 0, right: () => STRING })),
  { base: 2, seconds: 2, right: (k) => [[0.85, 0.5, 0.15], [0.5 + Math.sin(k * 12.566) * 0.22, 0.85, 0.1]], left: (k) => [[0.85, 0.5, 0.15], [0.5 - Math.sin(k * 12.566) * 0.22, 0.85, 0.1]] },
  { base: 0, seconds: 1.5, right: () => [[0.15, -0.8, 0.45], [-0.3, 0, 0.95]], left: () => [[0.1, -0.8, 0.6], [-0.05, -0.35, 0.9]], twist: (k) => Math.sin(k * Math.PI * 2) * 0.42 },
];
/** which of the clips of the models a clip is made from */
const BASE = [0, 1, 2, 3, 4, 5, 6, ...VARIANTS.map((v) => v.base)];

function bakeRig(gltf: GLTF, park: boolean): Rig {
  const names = JOINTS, J = names.length;
  let skeleton: THREE.Skeleton | null = null;
  gltf.scene.traverse((o) => { if (o instanceof THREE.SkinnedMesh) skeleton ??= o.skeleton; });
  const all = (skeleton as unknown as THREE.Skeleton).bones, clean = THREE.PropertyBinding.sanitizeNodeName;
  const bones = names.map((n) => all.find((b) => b.name === clean(n))!);
  const invM = bones.map((b) => (skeleton as unknown as THREE.Skeleton).boneInverses[all.indexOf(b)]);
  const inv = new Float32Array(J * 12), parent = new Int8Array(J);
  bones.forEach((b, i) => {
    put(invM[i], inv, i * 12);
    let p = b.parent; while (p && !bones.includes(p as THREE.Bone)) p = p.parent;
    parent[i] = p ? bones.indexOf(p as THREE.Bone) : -1;
    if (parent[i] >= i) throw new Error('[crowd] parents must come before children');
  });
  const anims = CLIPS.map((n) => gltf.animations.find((a) => a.name === n)!);
  const clips: BakedClip[] = []; let frames = 0;
  for (const a of anims) { const n = Math.max(1, Math.round(a.duration * RATE)); clips.push({ start: frames, last: n, duration: a.duration }); frames += n + 1; }
  if (park) for (const v of VARIANTS) { const b = clips[v.base], n = b.last * Math.max(1, Math.round(v.seconds / b.duration)); clips.push({ start: frames, last: n, duration: (b.duration * n) / b.last }); frames += n + 1; }
  const skin = new Float32Array(frames * J * 12), local = new Float32Array(frames * J * 7);
  const mixer = new THREE.AnimationMixer(gltf.scene), m = new THREE.Matrix4(), pi = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  const foot = names.indexOf('foot.l'), feet: number[][] = [];
  anims.forEach((a, k) => {
    mixer.stopAllAction();
    const act = mixer.clipAction(a); act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; act.play();
    for (let f = 0; f <= clips[k].last; f++) {
      act.paused = false; act.enabled = true; act.time = (f / clips[k].last) * a.duration; mixer.update(0);
      gltf.scene.updateMatrixWorld(true);
      const o = (clips[k].start + f) * J;
      for (let j = 0; j < J; j++) {
        put(m.multiplyMatrices(bones[j].matrixWorld, invM[j]), skin, (o + j) * 12);
        if (parent[j] >= 0) m.multiplyMatrices(pi.copy(bones[parent[j]].matrixWorld).invert(), bones[j].matrixWorld); else m.copy(bones[j].matrixWorld);
        m.decompose(v, q, s); q.toArray(local, (o + j) * 7); v.toArray(local, (o + j) * 7 + 4);
      }
      if (k === 1) feet.push([bones[foot].matrixWorld.elements[13], bones[foot].matrixWorld.elements[14]]);
    }
  });
  mixer.stopAllAction(); mixer.uncacheRoot(gltf.scene);
  const bind = invM.map((b) => b.clone().invert()), arm = armOf(bind, names), hold = new THREE.Matrix4(), chest = names.indexOf('chest'), S = names.map(() => new THREE.Matrix4()), W = names.map(() => new THREE.Matrix4()), up = new THREE.Matrix4();
  arm(-1, HELD, new THREE.Matrix4(), hold);
  if (park) VARIANTS.forEach((a, i) => {
    const c = clips[CLIPS.length + i], b = clips[a.base];
    for (let f = 0; f <= c.last; f++) {
      const from = (b.start + (f === c.last ? b.last : f % b.last)) * J, o = (c.start + f) * J, k = f / c.last;
      for (let j = 0; j < J; j++) S[j].fromArray([0, 1, 2].flatMap((r) => Array.from(skin.subarray((from + j) * 12 + r * 4, (from + j) * 12 + r * 4 + 4))).concat(0, 0, 0, 1)).transpose();
      if (a.twist) { const w = a.twist(k); for (let j = 0; j < J; j++) if (j === chest || j === names.indexOf('head') || names[j] === 'spine' || /arm|wrist|hand/.test(names[j])) S[j].premultiply(m.makeRotationY(names[j] === 'spine' ? w * 0.4 : w)); }
      for (const [side, dirs] of [[-1, a.right?.(k)], [1, a.left?.(k)]] as const) if (dirs) {
        arm(side, dirs, up, m); const e = side < 0 ? '.r' : '.l';
        S[names.indexOf('upperarm' + e)].multiplyMatrices(S[chest], up); for (const n of ['lowerarm', 'wrist', 'hand']) S[names.indexOf(n + e)].multiplyMatrices(S[chest], m);
      }
      for (let j = 0; j < J; j++) {
        put(S[j], skin, (o + j) * 12); W[j].multiplyMatrices(S[j], bind[j]);
        if (parent[j] >= 0) m.multiplyMatrices(pi.copy(W[parent[j]]).invert(), W[j]); else m.copy(W[j]);
        m.decompose(v, q, s); q.toArray(local, (o + j) * 7); v.toArray(local, (o + j) * 7 + 4);
      }
    }
  });
  // the planted foot slides backwards at exactly the speed the body should move forwards
  const low = Math.min(...feet.map((f) => f[0])), n = clips[1].last;
  let sum = 0, cnt = 0;
  for (let i = 0; i < n; i++) { const a = feet[i], b = feet[i + 1]; if (Math.max(a[0], b[0]) < low + 0.03 && b[1] < a[1]) { sum += (a[1] - b[1]) * n / clips[1].duration; cnt++; } }
  return { clips, skin, local, parent, inv, head: names.indexOf('head'), hold, walk: cnt ? sum / cnt : 1.15 };
}

// ------------------------------------------------------------------ static geometry
type Static = Record<string, THREE.BufferAttribute | THREE.InterleavedBufferAttribute>;
interface Shape { attrs: Static; index: THREE.BufferAttribute }

const u8 = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);
const s8 = (v: number): number => Math.round(Math.min(1, Math.max(-1, v)) * 127);

/** Compact vertex layout shared by all levels. joint.w = 1 marks the painted face, 0.5 the symptom that a cure takes away. */
function pack(n: number, get: { pos(i: number, k: number): number; nor(i: number, k: number): number; joint(i: number, k: number): number; weight(i: number, k: number): number; flag?(i: number): number }): Static {
  const position = new Float32Array(n * 3), normal = new Int8Array(n * 4), joint = new Uint8Array(n * 4), weight = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) { position[i * 3 + k] = get.pos(i, k); normal[i * 4 + k] = s8(get.nor(i, k)); }
    const w = [0, 1, 2, 3].map((k) => [get.weight(i, k), get.joint(i, k)]).sort((a, b) => b[0] - a[0]);
    const s = w[0][0] + w[1][0] + w[2][0], b1 = u8(w[1][0] / s), b2 = u8(w[2][0] / s);
    weight[i * 4] = 255 - b1 - b2; weight[i * 4 + 1] = b1; weight[i * 4 + 2] = b2;
    for (let k = 0; k < 3; k++) joint[i * 4 + k] = w[k][0] > 0 ? w[k][1] : w[0][1];
    joint[i * 4 + 3] = Math.round((get.flag?.(i) ?? 0) * 255);
  }
  return {
    position: new THREE.BufferAttribute(position, 3), normal: new THREE.BufferAttribute(normal, 4, true),
    joint: new THREE.BufferAttribute(joint, 4, true), weight: new THREE.BufferAttribute(weight, 4, true),
  };
}

function packMorphs(n: number, get: (morph: number, i: number, k: number) => number): Static {
  const a = new Int16Array(n * 12);
  for (let m = 0; m < 3; m++) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) a[i * 12 + m * 4 + k] = Math.round(Math.min(1, Math.max(-1, get(m, i, k) / MORPH_RANGE)) * 32767);
  const b = new THREE.InterleavedBuffer(a, 12);
  return { mBlink: new THREE.InterleavedBufferAttribute(b, 4, 0, true), mHappy: new THREE.InterleavedBufferAttribute(b, 4, 4, true), mSad: new THREE.InterleavedBufferAttribute(b, 4, 8, true) };
}

/** The approved character, all its parts in one mesh. `kinds` = run lengths of [count, 0 plain | 1 tinted | 2 glossy | 3 skin | 4 hair | 5 clothes]. */
function nearShape(gltf: GLTF, kinds: number[], park: boolean): Shape {
  const parts: THREE.SkinnedMesh[] = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (o instanceof THREE.SkinnedMesh) parts.push(o); });
  const clean = THREE.PropertyBinding.sanitizeNodeName, map = parts[0].skeleton.bones.map((b) => Math.max(0, JOINTS.findIndex((n) => clean(n) === b.name)));
  const own: [THREE.SkinnedMesh, number][] = []; const index: number[] = [];
  for (const p of parts) {
    const g = p.geometry, o = own.length;
    for (let i = 0; i < g.getAttribute('position').count; i++) own.push([p, i]);
    const ix = g.index!; for (let i = 0; i < ix.count; i++) index.push(ix.getX(i) + o);
  }
  const n = own.length, at = (i: number, a: string, k: number): number => own[i][0].geometry.getAttribute(a).getComponent(own[i][1], k);
  const color = new Uint16Array(n * 4); let i = 0;
  for (let r = 0; r < kinds.length; r += 2) for (let c = 0; c < kinds[r]; c++, i++) color[i * 4 + 3] = Math.round((kinds[r + 1] / (park ? 8 : 2)) * 65535);
  if (i !== n) console.warn(`[crowd] ${i} surface kinds for ${n} vertices: run art/blender/crowd.py again`);
  for (i = 0; i < n; i++) for (let k = 0; k < 3; k++) color[i * 4 + k] = Math.round(at(i, 'color', k) * 65535);
  const KEY = ['blink', 'happy', 'sad'];
  return {
    attrs: {
      ...pack(n, { pos: (v, k) => at(v, 'position', k), nor: (v, k) => at(v, 'normal', k), joint: (v, k) => map[at(v, 'skinIndex', k)], weight: (v, k) => at(v, 'skinWeight', k), flag: (v) => (own[v][0].name.startsWith('symptom') ? 0.5 : 0) }),
      color: new THREE.BufferAttribute(color, 4, true),
      ...packMorphs(n, (m, v, k) => { const p = own[v][0], d = p.morphTargetDictionary?.[KEY[m]]; return d === undefined ? 0 : p.geometry.morphAttributes.position![d].getComponent(own[v][1], k); }),
    },
    index: new THREE.BufferAttribute(n > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1),
  };
}

function lightShape(mesh: THREE.Mesh, joints: string[]): Shape {
  const map = joints.map((n) => JOINTS.indexOf(n));
  const g = mesh.geometry as THREE.BufferGeometry, n = g.getAttribute('position').count, at = (a: string) => (i: number, k: number): number => g.getAttribute(a).getComponent(i, k);
  const attrs = pack(n, { pos: at('position'), nor: at('normal'), joint: (i, k) => map[g.getAttribute('skinIndex').getComponent(i, k)], weight: at('skinWeight'), flag: (i) => g.getAttribute('_face').getX(i) });
  const uv = new Uint16Array(n * 2), a = g.getAttribute('uv');
  for (let i = 0; i < n; i++) { uv[i * 2] = Math.round(a.getX(i) * 65535); uv[i * 2 + 1] = Math.round(a.getY(i) * 65535); }
  attrs.uv = new THREE.BufferAttribute(uv, 2, true);
  return { attrs, index: g.index! };
}

// ------------------------------------------------------------------ shaders
/** Skins position and normal with the person's row of the pose texture. */
const deform = (poses: any, bones: 2 | 3, face: boolean, push: any = null): any => Fn(() => {
  const row = int((attribute('iA', 'vec4') as any).x.add(0.5)).toVar();
  const jt = (attribute('joint', 'vec4') as any).mul(255).add(0.5), wt = attribute('weight', 'vec4') as any;
  const r = [0, 1, 2].map(() => vec4(0).toVar());
  for (let k = 0; k < bones; k++) {
    const c = (['x', 'y', 'z'] as const)[k], col = int(jt[c]).mul(3).toVar();
    for (let i = 0; i < 3; i++) r[i].addAssign((textureLoad(poses, ivec2(col.add(i), row)) as any).mul(wt[c]));
  }
  let p: any = positionLocal;
  if (face) {
    const m = attribute('iC', 'vec4') as any;
    p = p.add((attribute('mBlink', 'vec4') as any).xyz.mul(m.x).add((attribute('mHappy', 'vec4') as any).xyz.mul(m.y)).add((attribute('mSad', 'vec4') as any).xyz.mul(m.z)).mul(MORPH_RANGE));
  }
  // the symptom shrinks into the body: joint.w is 0.5 on it
  const cured = (attribute('iA', 'vec4') as any).z.mul((attribute('joint', 'vec4') as any).w.mul(2).sub(1).abs().oneMinus());
  p = mix(p, vec3(0, (attribute('iB', 'vec4') as any).w, 0), cured);
  if (push) p = p.add(normalLocal.mul(push).mul(cured.oneMinus()));
  const h = vec4(p, 1).toVar(), n = normalLocal.toVar();
  normalLocal.assign(vec3(dot(r[0].xyz, n), dot(r[1].xyz, n), dot(r[2].xyz, n)).normalize());
  return vec3(dot(r[0], h), dot(r[1], h), dot(r[2], h));
})();

/** Smudges of soot after a machine went bang: soft grey-violet patches that follow the body, never on all of it. */
const soot = (): any => {
  const p = attribute('position', 'vec3') as any, k = (attribute('iC', 'vec4') as any).w;
  const n = sin(p.x.mul(9.1).add(p.y.mul(5.3))).add(sin(p.y.mul(8.7).sub(p.z.mul(7.9)))).add(sin(p.z.mul(10.3).add(p.x.mul(6.1)))) as any;
  return vary(mix(vec3(1), vec3(0.3, 0.28, 0.34), smoothstep(-0.8, 0.9, n).mul(0.85).add(0.12).mul(k)));
};

/** Fun park: the person's own colours. Skin and hair are places in TONES, iB.w = skin + 16 * hair; whoever is dizzy (iC.w) goes green in the face. */
function ownColours(): { skin: any; hair: any; cloth: any } {
  const b = attribute('iB', 'vec4') as any, tones = uniformArray(TONES, 'color') as any, y = attribute('position', 'vec3') as any;
  const face = smoothstep(1.15, 1.35, y.y).mul((attribute('iC', 'vec4') as any).w) as any;
  return { skin: tones.element(int(mod(b.w, 16).add(0.5))).mul(mix(vec3(1), vec3(0.62, 1.02, 0.6), face)), hair: tones.element(int(floor(b.w.div(16)).add(0.5))), cloth: b.rgb };
}

function solidMaterial(poses: any, park: boolean): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0 });
  m.name = 'crowd_solid';
  m.positionNode = deform(poses, 3, true);
  if (park) {
    const c = attribute('color', 'vec4') as any, k = c.a.mul(8), is = (n: number): any => step((k.sub(n) as any).abs(), 0.5), own = ownColours();
    m.colorNode = vary(c.rgb.mul(mix(mix(mix(vec3(1), own.skin, is(3)), own.hair, is(4)), own.cloth, is(5))));
    m.roughnessNode = vary(mix(0.62, 0.22, is(2))); return m;
  }
  const c = attribute('color', 'vec4') as any, gloss = step(0.75, c.a), mask = c.a.mul(2).mul(gloss.oneMinus());
  m.colorNode = vary(c.rgb.mul(mix(vec3(1), (attribute('iB', 'vec4') as any).rgb, mask))).mul(soot());
  m.roughnessNode = vary(mix(0.62, 0.22, gloss));
  return m;
}

/**
 * Matte light without the glossy term, plus the diffuse part of the scene's environment that Three's Lambert leaves out.
 * At these sizes it looks the same as the full model and costs less than half on an integrated GPU.
 */
class MatteMaterial extends THREE.MeshLambertNodeMaterial {
  static get type(): string { return 'CrowdMatteMaterial'; }
  setupEnvironment(builder: any): any {
    const env = this.envNode ?? builder.environmentNode;
    return env ? new MatteEnvironment(env) : null;
  }
}
/** Stands in for the soft sheen of the full model: a little uncoloured light, which keeps dark hair from looking flat. */
const SHEEN = 0.01; // measured: near and matte then differ by about 1/255 on average
class MatteEnvironment extends ((THREE as any).EnvironmentNode as new (env: any) => any) {
  static get type(): string { return 'CrowdMatteEnvironment'; }
  setup(builder: any): void {
    super.setup(builder);
    const c = builder.context;
    c.reflectedLight.indirectSpecular.addAssign(c.irradiance.mul(SHEEN));
  }
}

function paintedMaterial(poses: any, map: THREE.Texture, park: boolean): THREE.Material {
  const m = new MatteMaterial();
  m.name = 'crowd_painted';
  m.positionNode = deform(poses, 2, false);
  const face = (attribute('iA', 'vec4') as any).y, on = step(0.75, (attribute('joint', 'vec4') as any).w) as any;
  // tiles 0-3 stand 2 x 2 to the right of the body, 4-6 in a row below it; a tile is 1/4 x 1/3 of the picture
  const low = step(3.5, face) as any, shift = mix(vec2(mod(face, 2).mul(0.25), floor(face.mul(0.5)).div(3)), vec2(face.sub(6).mul(0.25), 2 / 3), low) as any;
  const at = vary((attribute('uv', 'vec2') as any).add(shift.mul(on)));
  const c = (texture(map, at) as any).depth(int(vary((attribute('iA', 'vec4') as any).w).add(0.5))) as any;
  if (park) { // alpha: 0 hair, 1/3 skin, 2/3 clothes, 1 as painted (ALPHA in crowd.py). On the face there are no clothes, so skin goes straight to painted
    const own = ownColours(), k = c.a.mul(3), sat = (x: any): any => x.clamp(0, 1), skin = vary(own.skin), cloth = vary(mix(own.cloth, own.skin.add(1).mul(0.5), on));
    m.colorNode = c.rgb.mul(mix(mix(vary(own.hair), skin, sat(k)), mix(cloth, vec3(1), sat(k.sub(2))), sat(k.sub(1)))); return m;
  }
  m.colorNode = c.rgb.mul(mix(vec3(1), vary((attribute('iB', 'vec4') as any).rgb), c.a.oneMinus().mul(2).clamp(0, 1))).mul(soot());
  return m;
}

function hullMaterial(poses: any, level: Level, width: any): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false });
  m.name = 'crowd_hover';
  m.positionNode = deform(poses, level === 'near' ? 3 : 2, level === 'near', width);
  // pushed back in depth, so only the outer silhouette shows and no lines cross the face
  const near = cameraProjectionMatrix.mul(vec4(positionView, 1)) as any, far = cameraProjectionMatrix.mul(vec4(positionView.add(vec3(0, 0, -0.45)), 1)) as any;
  m.vertexNode = vec4(near.xy, far.z.div(far.w).mul(near.w), near.w);
  m.colorNode = vec3(1.0, 0.97, 0.86);
  return m;
}

// ------------------------------------------------------------------ batches
class Batch {
  readonly mesh: THREE.Mesh;
  count = 0;
  data!: Float32Array;
  private buf!: THREE.InstancedInterleavedBuffer;
  constructor(private shape: Shape, material: THREE.Material, private capacity: number, name: string) {
    this.mesh = new THREE.Mesh(this.geometry(), material);
    this.mesh.name = name; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false;
  }
  private geometry(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    for (const k in this.shape.attrs) g.setAttribute(k, this.shape.attrs[k]);
    g.setIndex(this.shape.index);
    this.data = new Float32Array(this.capacity * STRIDE);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE); this.buf.setUsage(THREE.DynamicDrawUsage);
    ['iA', 'iB', 'iC'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    return g;
  }
  /** offset of the next free instance */
  next(): number {
    if (this.count === this.capacity) {
      const old = this.data; this.capacity *= 2; this.mesh.geometry = this.geometry(); this.data.set(old); // rare; the static attributes are shared
    }
    return this.count++ * STRIDE;
  }
  flush(): void {
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.count;
    this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.count * STRIDE); this.buf.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ rain and rings
/** Small things that go with a person: one instanced mesh, 4 floats each (x, y, z, k). */
class Extra {
  readonly mesh: THREE.Mesh; count = 0;
  private data = new Float32Array(64 * 4); private buf!: THREE.InstancedInterleavedBuffer;
  constructor(private shape: THREE.BufferGeometry, material: THREE.Material, name: string) {
    this.mesh = new THREE.Mesh(this.geometry(), material); this.mesh.name = name; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false;
  }
  private geometry(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry(); for (const k in this.shape.attributes) g.setAttribute(k, this.shape.attributes[k]); g.setIndex(this.shape.index);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, 4); this.buf.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', new THREE.InterleavedBufferAttribute(this.buf, 4, 0)); return g;
  }
  add(x: number, y: number, z: number, k: number): void {
    if (this.count * 4 === this.data.length) { const old = this.data; this.data = new Float32Array(old.length * 2); this.data.set(old); this.mesh.geometry = this.geometry(); }
    const o = this.count++ * 4, d = this.data; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = k;
  }
  flush(): void {
    this.mesh.visible = this.count > 0; if (!this.count) return;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.count; this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.count * 4); this.buf.needsUpdate = true;
  }
}

/** Fat drops that fall from the little cloud: some onto the head, the others past it, but none across the face. `iP` = under the cloud,
 * k = strength in sixteenths + heading as a fraction of a turn. */
function buildRain(clock: any): Extra {
  const DROPS = 11, pos: number[] = [], nor: number[] = [], drop: number[] = [], index: number[] = [];
  for (let i = 0; i < DROPS; i++) {
    const inner = i % 3 === 0, a = inner ? i * 2.4 : 0.95 + ((i * 0.618) % 1) * (Math.PI * 2 - 1.9), r = inner ? 0.2 + (i % 2) * 0.12 : 0.56 + (i % 2) * 0.06, o = pos.length / 3;
    const ring: [number, number][] = [[0, 0.1], [0.036, -0.02], [0.026, -0.06], [0, -0.075]];
    ring.forEach(([w, y], k) => { for (let j = 0; j < 5; j++) { const b = (j / 5) * Math.PI * 2; pos.push(Math.cos(b) * w, y, Math.sin(b) * w); nor.push(Math.cos(b) * 0.8, k === 3 ? -0.6 : 0.6, Math.sin(b) * 0.8); drop.push(Math.sin(a) * r, Math.cos(a) * r * 0.9, (i * 0.381) % 1, inner ? 0.24 : 1.5); } });
    for (let k = 0; k < 3; k++) for (let j = 0; j < 5; j++) { const p = o + k * 5 + j, q = o + k * 5 + ((j + 1) % 5); if (k > 0) index.push(p, q, p + 5); if (k < 2) index.push(q, q + 5, p + 5); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('drop', new THREE.Float32BufferAttribute(drop, 4)); g.setIndex(index);
  const m = new THREE.MeshLambertNodeMaterial({ color: P.blue }), at = attribute('iP', 'vec4') as any, d = attribute('drop', 'vec4') as any;
  m.name = 'crowd_rain';
  const turn = fract(at.w).mul(Math.PI * 2) as any, c = turn.cos(), s = turn.sin(), power = floor(at.w).div(16);
  const k = fract(d.z.add(clock.mul(mix(2.1, 0.85, step(1, d.w)))).add(at.x.mul(0.37))) as any, size = smoothstep(0, 0.12, k).mul(smoothstep(0.88, 1, k).oneMinus()).mul(power) as any;
  m.positionNode = positionLocal.mul(size).add(at.xyz).add(vec3(d.x.mul(c).add(d.y.mul(s)), k.mul(d.w).negate(), d.y.mul(c).sub(d.x.mul(s))));
  return new Extra(g, m, 'crowd_rain');
}

/** A soft ring on the floor round patients of an emergency; it breathes. */
function buildRings(clock: any): Extra {
  const g = new THREE.RingGeometry(0.56, 0.72, 40, 1).rotateX(-Math.PI / 2), at = attribute('iP', 'vec4') as any;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), beat = sin(clock.mul(4)).mul(0.5).add(0.5) as any;
  m.name = 'crowd_ring';
  m.positionNode = positionLocal.mul(beat.mul(0.14).add(0.95)).add(at.xyz);
  const c = new THREE.Color(P.coral); m.colorNode = vec4(c.r, c.g, c.b, beat.mul(0.3).add(0.55).mul(at.w));
  return new Extra(g, m, 'crowd_ring');
}

// ------------------------------------------------------------------ fun park: things people carry
const FLAVOURS = [P.red, P.yellow, P.blue, P.green, P.purple, P.orange];

interface Things { popcorn: Extra; ice_cream: Extra; lemonade: Extra; balloon: Extra; broom: Extra; broomLow: Extra; stars: Extra; all: Extra[] }
/** `hold` = lower arm that holds something, relative to the chest. iP = row in the pose texture, number of the colour, phase. */
function buildThings(poses: any, clock: any, hold: THREE.Matrix4): Things {
  const at = attribute('iP', 'vec4') as any, row = int(at.x.add(0.5)), hand = JOINTS.indexOf('hand.r'), chest = JOINTS.indexOf('chest'), palette = uniformArray(FLAVOURS.map((c) => new THREE.Color(c)), 'color') as any;
  const rows = (j: number): any[] => [0, 1, 2].map((k) => (textureLoad(poses, ivec2(int(j * 3 + k), row)) as any).toVar());
  const paint = (): any => { const c = attribute('color', 'vec4') as any; return vary(c.rgb.mul(mix(vec3(1) as any, palette.element(int(at.y.add(0.5))), c.a))); };
  /** moves with one bone */
  const fixed = (joint: number): THREE.Material => {
    const m = new MatteMaterial(); m.name = 'crowd_thing'; m.colorNode = paint();
    m.positionNode = Fn(() => { const r = rows(joint), h = vec4(positionLocal, 1) as any, n = normalLocal.toVar(); normalLocal.assign(vec3(dot(r[0].xyz, n), dot(r[1].xyz, n), dot(r[2].xyz, n)).normalize()); return vec3(dot(r[0], h), dot(r[1], h), dot(r[2], h)); })();
    return m;
  };
  // where the palm is: things are modelled upright round it, then taken back into the space of the bone
  const p = new THREE.Vector3(-0.85, 1.107, 0).applyMatrix4(hold), back = hold.clone().invert().multiply(new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)), inHand = fixed(hand);
  const box = new Clay();
  for (let i = 0; i < 10; i++) box.put(lathe([[0.001, -0.12], [0.105, -0.12], [0.155, 0.17], [0.13, 0.165]], 1, (i * Math.PI) / 5, Math.PI / 5), i % 2 ? P.white : P.red, 0, 0.02, 0.05);
  [[0, 0.24, 0], [0.09, 0.2, 0.03], [-0.085, 0.2, 0.05], [0.03, 0.2, 0.1], [0, 0.2, -0.09], [-0.07, 0.21, -0.05], [0.08, 0.2, -0.07]].forEach(([x, y, z], i) => box.put(orb(i ? 0.062 : 0.08, 6, 4), i % 3 === 1 ? P.yellow : P.cream, x, y, z + 0.05));
  const cone = new Clay().put(lathe([[0.012, -0.17], [0.04, -0.12], [0.115, 0.1], [0.085, 0.115]]), P.wood, 0, 0.02, 0.05).put(orb(0.135, 10, 7), P.white, 0, 0.19, 0.05, 0.75).put(orb(0.105, 10, 7), P.cream, 0, 0.345, 0.05).put(orb(0.042, 6, 5), P.red, 0, 0.46, 0.05);
  const cup = new Clay().put(lathe([[0.001, -0.13], [0.085, -0.13], [0.115, 0.13], [0.125, 0.14], [0.115, 0.155], [0.001, 0.15]]), P.yellow, 0, 0.02, 0.05).put(lathe([[0.1, -0.03], [0.108, -0.028], [0.117, 0.05], [0.11, 0.052]]), P.white, 0, 0.02, 0.05);
  cup.put(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 5).rotateZ(-0.25), P.coral, 0.03, 0.27, 0.05).put(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 10).rotateX(Math.PI / 2), P.orange, -0.09, 0.2, 0.08).put(new THREE.CylinderGeometry(0.055, 0.055, 0.036, 10).rotateX(Math.PI / 2), P.cream, -0.09, 0.2, 0.08);
  // broom: 0 = middle of the hand, bristles below
  const sweep = (): Clay => new Clay().put(new THREE.CylinderGeometry(0.028, 0.028, 1.18, 7), P.wood, 0, 0.03, 0).put(orb(0.036, 7, 5), P.wood, 0, 0.62, 0).put(new THREE.CylinderGeometry(0.1, 0.13, 0.1, 10).scale(1.5, 1, 0.75), P.coral, 0, -0.58, 0).put(lathe([[0.13, 0.13], [0.2, -0.14], [0.15, -0.16], [0.001, -0.155]]).scale(1.45, 1, 0.7), P.yellow, 0, -0.74, 0);
  const upright = new THREE.Matrix4().makeTranslation(-0.07, 0.02 - (p.y - 0.92), 0.08);
  // while sweeping it points from the belly to the floor in front and turns with the chest
  const from = new THREE.Vector3(-0.2, 1.02, 0.36), to = new THREE.Vector3(0.12, 0.07, 1.0), low = new THREE.Matrix4().compose(from.clone().lerp(to, 0.42), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(from).normalize()), new THREE.Vector3(0.95, 0.95, 0.95));

  // a balloon always points up: only the hand comes from the bone
  const kite = new Clay().put(new THREE.CylinderGeometry(0.009, 0.009, 1.15, 3, 5, true).translate(0, 0.575, 0), P.white, 0, 0, 0).put(lathe([[0.05, 0], [0.012, 0.05], [0.12, 0.13], [0.235, 0.29], [0.275, 0.44], [0.245, 0.58], [0.15, 0.69], [0.001, 0.73]], 12), P.white, 0, 1.12, 0, 1).put(orb(0.045, 6, 4).scale(0.8, 1.4, 0.5), P.white, -0.12, 1.68, 0.2);
  const air = new MatteMaterial(); air.name = 'crowd_balloon'; air.colorNode = paint();
  air.positionNode = Fn(() => {
    const r = rows(hand), h = vec4(-0.85, 1.107, 0, 1) as any, v = positionLocal as any, k = v.y.div(1.15).clamp(0, 1.6) as any, u = clock.mul(1.3).add(at.z.mul(40)) as any, sway = (f: number, o: number): any => (sin(u.mul(f).add(o)) as any).mul(k).mul(0.09);
    return (vec3(dot(r[0], h), dot(r[1], h), dot(r[2], h)) as any).add(v).add(vec3(sway(1, 0).mul(k), sway(1.37, 0).mul(0.6), sway(0.83, 1).mul(k)));
  })();

  // four small stars that circle over a dizzy head
  const sp: number[] = [], sn: number[] = [], ring: number[] = [], si: number[] = [];
  for (let i = 0; i < 4; i++) {
    const o = sp.length / 3; sp.push(0, 0, 0.035, 0, 0, -0.035); sn.push(0, 0, 1, 0, 0, -1); ring.push(i / 4, i / 4);
    for (let j = 0; j < 10; j++) { const a = (j * Math.PI) / 5, r = j % 2 ? 0.085 : 0.18; sp.push(Math.sin(a) * r, Math.cos(a) * r, 0); sn.push(Math.sin(a), Math.cos(a), 0); ring.push(i / 4); }
    for (let j = 0; j < 10; j++) { const a = o + 2 + j, b = o + 2 + ((j + 1) % 10); si.push(o, b, a, o + 1, a, b); }
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('normal', new THREE.Float32BufferAttribute(sn, 3)); sg.setAttribute('ring', new THREE.Float32BufferAttribute(ring, 1)); sg.setIndex(si);
  const sm = new THREE.MeshBasicNodeMaterial({ color: P.yellow }); sm.name = 'crowd_stars';
  sm.positionNode = Fn(() => {
    const a = (attribute('ring', 'float') as any).mul(Math.PI * 2).add(clock.mul(2.4)), c = a.cos(), s = a.sin(), v = positionLocal as any, n = normalLocal.toVar() as any;
    normalLocal.assign(vec3(n.x.mul(c).add(n.z.mul(s)), n.y, n.z.mul(c).sub(n.x.mul(s))));
    return vec3(v.x.mul(c).add(s.mul(v.z.add(0.5))), v.y.add(sin(a.mul(2)).mul(0.06)), c.mul(v.z.add(0.5)).sub(v.x.mul(s))).mul(at.w).add(at.xyz);
  })();

  const T = { popcorn: new Extra(box.done(back), inHand, 'crowd_popcorn'), ice_cream: new Extra(cone.done(back), inHand, 'crowd_ice_cream'), lemonade: new Extra(cup.done(back), inHand, 'crowd_lemonade'), balloon: new Extra(kite.done(), air, 'crowd_balloon'),
    broom: new Extra(sweep().done(back.clone().multiply(upright)), inHand, 'crowd_broom'), broomLow: new Extra(sweep().done(low), fixed(chest), 'crowd_broom_low'), stars: new Extra(sg, sm, 'crowd_stars') };
  for (const x of [T.balloon, T.broom, T.broomLow]) x.mesh.castShadow = true;
  for (const x of [T.popcorn, T.ice_cream, T.lemonade, T.broom, T.broomLow]) x.mesh.receiveShadow = true;
  return { ...T, all: Object.values(T) };
}

// ------------------------------------------------------------------ clothes that points open
/** iP = row in the pose texture, height of the brim, size + place in DYES * 10, how far back + 1. A cape has size 1 and no shift. */
function buildOutfit(poses: any, g: THREE.BufferGeometry, joint: string, name: string): Extra {
  const at = attribute('iP', 'vec4') as any, row = int(at.x.add(0.5)), j = JOINTS.indexOf(joint) * 3, m = new MatteMaterial(), dyes = uniformArray(DYES.map((c) => new THREE.Color(c)), 'color') as any, c = attribute('color', 'vec4') as any;
  m.name = 'crowd_outfit'; m.colorNode = vary(mix(c.rgb, dyes.element(int(floor(at.z.div(10)).add(0.5))), c.a));
  m.positionNode = Fn(() => {
    const r = [0, 1, 2].map((k) => (textureLoad(poses, ivec2(int(j + k), row)) as any).toVar()), h = vec4((positionLocal as any).mul(mod(at.z, 10)).add(vec3(0, at.y, at.w.sub(1))), 1) as any, n = normalLocal.toVar();
    normalLocal.assign(vec3(dot(r[0].xyz, n), dot(r[1].xyz, n), dot(r[2].xyz, n)).normalize()); return vec3(dot(r[0], h), dot(r[1], h), dot(r[2], h));
  })();
  const x = new Extra(g, m, name); x.mesh.castShadow = x.mesh.receiveShadow = true; return x;
}

// ------------------------------------------------------------------ people
const smooth = (x: number): number => { const v = x < 0 ? 0 : x > 1 ? 1 : x; return v * v * (3 - 2 * v); };
const hash = (id: number, k: number): number => { let a = Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(k + 7, 0x85ebca6b); a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d); a = Math.imul(a ^ (a >>> 12), 0x297a2d39); return ((a ^ (a >>> 15)) >>> 0) / 4294967296; };
const mod1 = (a: number, n: number): number => { const r = a % n; return r < 0 ? r + n : r; };

/** What the renderer remembers about a person between frames. */
class Actor {
  id = 0; look = 0; stamp = 0; row = 0; level = TINY; /** level used last, not always the wanted one */ drawn = TINY; seen = false;
  x = 0; y = 0; z = 0; yaw = 0; lift = 0; speed = 0;
  clip = 0; time = 0; old = 0; oldTime = 0; fade = 1; fadeLen = 0.25; once = false;
  bounce = 99; joy = 0; blink = -1; nextBlink = 0; happy = 0; sad = 0; floating = 0; grow = 0; cured = 0; tired = 0; sooty = 0;
  scale = 1; pace = 1; phase = 0; jitter = 1; tr = 1; tg = 1; tb = 1;
  hx = 0; hy = 0; hz = 0;
  // fun park: colours of skin and hair, on a ride 0..1 with the last place there, how fast it goes, sitting 0..1, dizzy 0..1
  tone = -1; ride = 0; riding = false; rx = 0; ry = 0; rz = 0; ryaw = 0; rtilt = 0; rroll = 0; rframe = 0; rush = 0; sat = 0; dizzy = 0;
  reset(p: CrowdPerson, look: number, t: number): void {
    this.id = p.id; this.look = look; this.level = TINY; this.cured = p.stage === 'done' ? 1 : 0; this.tired = drowsy(p); this.sooty = p.sooty ? 1 : 0; this.seen = false;
    this.x = p.x; this.y = p.y; this.z = p.z; this.yaw = p.yaw; this.lift = 0; this.speed = 0; this.fade = 1; this.once = false;
    this.bounce = 99; this.joy = 0; this.blink = -1; this.nextBlink = t + hash(p.id, 5) * 4; this.grow = 0;
    this.happy = p.mood === 'happy' ? 0.55 : 0; this.sad = p.mood === 'sad' ? 0.8 : 0;
    this.scale = 0.96 + hash(p.id, 1) * 0.08; this.pace = 0.92 + hash(p.id, 2) * 0.16; this.phase = hash(p.id, 3); this.jitter = 0.94 + hash(p.id, 4) * 0.12;
    this.clip = CLIPS.indexOf(p.clip); this.time = this.phase * 10; this.floating = p.look === 'patient_balloon' && !p.clip.startsWith('Sit') ? 1 : 0;
    this.tr = this.tg = this.tb = 1; this.tone = -1; this.ride = 0; this.riding = false; this.rush = 0; this.sat = p.clip === 'Sit_Chair_Idle' ? 1 : 0; this.dizzy = 0;
    this.scale *= SCALE[p.look] ?? 1;
    const own = PAINTED[p.look];
    if (own !== undefined) {
      const c = ratio(CLOTHES[Math.floor(hash(p.id, 6) * CLOTHES.length)], own); this.tr = c.r; this.tg = c.g; this.tb = c.b;
      const k = Math.floor(hash(p.id, 7) * SKINS.length), h = hash(p.id, 8); // dark skin goes with dark hair
      this.tone = k + 16 * (SKINS.length + (p.look === 'visitor_grandma' ? HAIRS.length + Math.floor(h * WHITES.length) : k > 3 ? 2 + Math.floor(h * 2) : Math.floor(h * HAIRS.length)));
    } else if (PARK_LOOKS.includes(p.look)) this.tone = 0; // counts only where a model has such parts
    const g = GOWNS[p.look];
    if (g) { cA.setHex(g[Math.floor(hash(p.id, 6) * g.length)]); cB.setHex(g[0]); this.tr = cA.r / cB.r; this.tg = cA.g / cB.g; this.tb = cA.b / cB.b; }
  }
}
/** 0 = awake .. 1 = nearly asleep on their feet */
const drowsy = (p: CrowdPerson): number => (p.kind === 'staff' && p.activity !== 'resting' ? Math.min(1, Math.max(0, (0.35 - (p.energy ?? 1)) / 0.25)) : 0);
const cA = new THREE.Color(), cB = new THREE.Color();
const IDLE = 0, WALK = 1, SIT = 2, CHEER = 5;

/** One look: its light models, and the full one once somebody has been near. */
interface Kind { name: CrowdLook; layer: number; state: 'none' | 'loading' | 'ready' | 'missing'; full: 'none' | 'loading' | 'ready' | 'missing'; kinds: number[]; rig: Rig; top: number; /** per level; empty until loaded */ batches: Batch[]; hulls: Batch[] }

export async function loadCrowd(renderer: THREE.WebGPURenderer, opts: CrowdOptions = {}): Promise<Crowd> {
  const LOOKS = opts.looks ?? HOSPITAL_LOOKS, FIRST = opts.first ?? (opts.looks ? LOOKS : HOSPITAL_FIRST), basis: CrowdLook = LOOKS.includes('doctor') ? 'doctor' : 'handyman', park = LOOKS.some((l) => l in PAINTED);
  const base = import.meta.env.BASE_URL + 'models/', width = JOINTS.length * 3;
  const group = new THREE.Group(); group.name = 'crowd';

  // ---- pose texture: one row per person, three texels (matrix rows) per bone
  let rows = 64, pose = new Float32Array(rows * width * 4), poseTex = makePose();
  function makePose(): THREE.DataTexture {
    const t = new THREE.DataTexture(pose, width, rows, THREE.RGBAFormat, THREE.FloatType);
    t.name = 'crowd_poses'; t.needsUpdate = true; return t;
  }
  const poses = texture(poseTex) as any;

  // ---- one picture per look and light level, all in three texture arrays
  const pictures = PICTURE.map((w) => {
    const h = (w * 3) / 4, t = new THREE.DataArrayTexture(new Uint8Array(w * h * 4), w, h, LOOKS.length); // memory for one layer, the only one sent
    t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
    t.name = 'crowd_pictures'; t.addLayerUpdate(0); t.needsUpdate = true; renderer.initTexture(t); return t;
  });

  // ---- materials, shared by all looks
  const clock = uniform(0), solid = solidMaterial(poses, park), hullWidth = uniform(0), painted = pictures.map((t) => paintedMaterial(poses, t, park));
  const hullMats = LEVELS.map((lv) => hullMaterial(poses, lv, hullWidth)), rain = buildRain(clock), rings = buildRings(clock);
  const materials: THREE.Material[] = [solid, ...painted, ...hullMats, rain.mesh.material as THREE.Material, rings.mesh.material as THREE.Material];
  group.add(rain.mesh, rings.mesh);

  // ---- looks
  const kinds: Kind[] = LOOKS.map((name, layer) => ({ name, layer, state: 'none', full: 'none', kinds: [], rig: null as unknown as Rig, top: 2.4, batches: [], hulls: [] }));
  const bodies = new Map<CrowdLook, Promise<GLTF | null>>(), body = (l: CrowdLook): Promise<GLTF | null> => { let g = bodies.get(l); if (!g) bodies.set(l, g = loadGlb(`${base}characters/${l}.glb`)); return g; };
  const rigs = new Map<CrowdLook, Promise<Rig>>(), rigOf = (l: CrowdLook): Promise<Rig> => {
    const from: CrowdLook = WIDE.includes(l) ? 'patient_balloon' : basis; let r = rigs.get(from);
    if (!r) rigs.set(from, r = body(from).then((g) => { if (!g) throw new Error(`[crowd] characters/${from}.glb is missing`); return bakeRig(g, park); }));
    return r;
  };
  let gone = false;
  const addLevel = (k: Kind, i: number, shape: Shape): void => {
    const b = k.batches[i] = new Batch(shape, i ? painted[i - 1] : solid, i === TINY ? 64 : 16, `crowd_${k.name}_${LEVELS[i]}`);
    b.mesh.castShadow = b.mesh.receiveShadow = true;
    const h = k.hulls[i] = new Batch(shape, hullMats[i], 1, 'hover_hull'); group.add(b.mesh, h.mesh);
  };
  const load = async (k: Kind): Promise<void> => {
    if (k.state !== 'none') return;
    k.state = 'loading';
    try {
      const [light, rig] = await Promise.all([loadGlb(`${base}crowd/${k.name}.glb`), rigOf(k.name)]);
      if (gone) return;
      if (!light) throw new Error('no model');
      const x = light.userData as { joints: string[]; kinds: number[] };
      k.rig = rig; k.kinds = x.kinds;
      const meshes = LEVELS.slice(1).map((n) => light.scene.getObjectByName(n) as THREE.Mesh | undefined);
      if (!meshes.every((m, i) => m && ((m.material as THREE.MeshStandardMaterial).map?.image as ImageBitmap | undefined)?.width === PICTURE[i])) throw new Error('made by an older crowd.py');
      for (let i = 1; i < LEVELS.length; i++) {
        const mesh = meshes[i - 1]!, map = (mesh.material as THREE.MeshStandardMaterial).map!;
        map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
        renderer.initTexture(map); renderer.copyTextureToTexture(map, pictures[i - 1], null, new THREE.Vector3(0, 0, k.layer)); map.dispose();
        const s = lightShape(mesh, x.joints); addLevel(k, i, s);
        if (i === 1) { const p = s.attrs.position; k.top = 0; for (let v = 0; v < p.count; v++) k.top = Math.max(k.top, p.getY(v)); }
      }
      k.state = 'ready';
    } catch (e) { k.state = 'missing'; console.warn(`[crowd] ${k.name}: ${(e as Error).message}, using ${standIn(k.name)}`); }
  };
  const loadFull = async (k: Kind): Promise<void> => {
    if (k.full !== 'none') return;
    k.full = 'loading';
    const g = await body(k.name); if (gone) return;
    if (!g) { k.full = 'missing'; return; }
    addLevel(k, 0, nearShape(g, k.kinds, park)); k.full = 'ready'; bodies.delete(k.name);
  };
  const things = park ? buildThings(poses, clock, (await rigOf(basis)).hold) : null;
  if (things) for (const x of things.all) { group.add(x.mesh); materials.push(x.mesh.material as THREE.Material); }
  await Promise.all(FIRST.map((l) => load(kinds[LOOKS.indexOf(l)])));
  /** made when somebody first wears them */
  const wardrobe = new Map<Outfit | 'cape', Extra>();
  const clothes = (o: Outfit | 'cape'): Extra => {
    let x = wardrobe.get(o);
    if (!x) { wardrobe.set(o, (x = o === 'cape' ? buildOutfit(poses, cape(), 'chest', 'crowd_cape') : buildOutfit(poses, hat(o), 'head', `crowd_${o}`))); materials.push(x.mesh.material as THREE.Material); group.add(x.mesh); }
    return x;
  };
  /** what to draw for this look right now; undefined = wait a moment */
  const kindOf = (l: CrowdLook): Kind | undefined => {
    let k: Kind | undefined = kinds[LOOKS.indexOf(l)];
    if (!k || k.state === 'missing') k = kinds[Math.max(0, LOOKS.indexOf(standIn(l)))];
    if (k.state === 'none') void load(k);
    if (k.state === 'missing') k = kinds.find((o) => o.state === 'ready') ?? k;
    return k.state === 'ready' ? k : undefined;
  };

  const fetchTwin = (l: WellLook): void => { const k = kinds[LOOKS.indexOf(l)]; if (k?.state === 'none') void load(k); };

  // ---- state
  const actors = new Map<number, Actor>(), pool: Actor[] = [];
  let stamp = 0, hoverId: number | null = null, hullId: number | null = null, hoverK = 0, now = 0;
  const stats = { near: 0, mid: 0, far: 0, tiny: 0, hidden: 0, ms: 0 };
  const size = new THREE.Vector2(), frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), REACH), eye = new THREE.Vector3(), fwd = new THREE.Vector3(), segA = new THREE.Vector3(), segB = new THREE.Vector3();
  const A = new Float64Array(12);                                 // person's world matrix, 3 rows
  const bone = new Float64Array(JOINTS.length * 12);                     // scratch for crossfades

  const start = (a: Actor, clip: number, len: number, time: number): void => {
    // a change in the middle of a fade keeps whichever pose is stronger right now
    if (a.fade >= 0.5) { a.old = a.clip; a.oldTime = a.time; }
    a.clip = clip; a.time = time; a.fade = 0; a.fadeLen = len;
  };

  /** Writes A * pose into the texture row. */
  const writePose = (a: Actor, rig: Rig): void => {
    const J = JOINTS.length, out = pose, o0 = a.row * width * 4;
    const a0 = A[0], a1 = A[1], a2 = A[2], a3 = A[3], a4 = A[4], a5 = A[5], a6 = A[6], a7 = A[7], a8 = A[8], a9 = A[9], a10 = A[10], a11 = A[11];
    // a robot holds every pose for a moment
    const c = rig.clips[a.clip], ft = (mod1(LOOKS[a.look] === 'patient_robot' && crowd.freeze === null ? Math.floor(a.time * 7) / 7 : a.time, c.duration) / c.duration) * c.last, f0 = Math.min(c.last - 1, Math.floor(ft)), k = ft - f0;
    if (a.fade >= 1) {
      const S = rig.skin; let p = (c.start + f0) * J * 12, q = p + J * 12, o = o0;
      for (let j = 0; j < J; j++, p += 12, q += 12, o += 12) {
        for (let e = 0; e < 4; e++) {
          const x = S[p + e] + (S[q + e] - S[p + e]) * k, y = S[p + e + 4] + (S[q + e + 4] - S[p + e + 4]) * k, z = S[p + e + 8] + (S[q + e + 8] - S[p + e + 8]) * k;
          out[o + e] = a0 * x + a1 * y + a2 * z; out[o + e + 4] = a4 * x + a5 * y + a6 * z; out[o + e + 8] = a8 * x + a9 * y + a10 * z;
        }
        out[o + 3] += a3; out[o + 7] += a7; out[o + 11] += a11;
      }
      return;
    }
    // Crossfade: blend rotations joint by joint, so arms swing over instead of shrinking through the body.
    const L = rig.local, d = rig.clips[a.old], gt = (mod1(a.oldTime, d.duration) / d.duration) * d.last, g0 = Math.min(d.last - 1, Math.floor(gt)), w = smooth(a.fade);
    const m = k < 0.5 ? 0 : 1, n = gt - g0 < 0.5 ? 0 : 1; // the nearest baked frame is enough during a quarter second
    const p0 = (c.start + f0 + m) * J * 7, q0 = (d.start + g0 + n) * J * 7, I = rig.inv;
    for (let j = 0; j < J; j++) {
      const p = p0 + j * 7, q = q0 + j * 7;
      const s = L[p] * L[q] + L[p + 1] * L[q + 1] + L[p + 2] * L[q + 2] + L[p + 3] * L[q + 3] < 0 ? w - 1 : 1 - w;
      let x = L[p] * w + L[q] * s, y = L[p + 1] * w + L[q + 1] * s, z = L[p + 2] * w + L[q + 2] * s, r = L[p + 3] * w + L[q + 3] * s;
      const len = 1 / Math.sqrt(x * x + y * y + z * z + r * r); x *= len; y *= len; z *= len; r *= len;
      const v = 1 - w, tx = L[p + 4] * w + L[q + 4] * v, ty = L[p + 5] * w + L[q + 5] * v, tz = L[p + 6] * w + L[q + 6] * v;
      const m0 = 1 - 2 * (y * y + z * z), m1 = 2 * (x * y - z * r), m2 = 2 * (x * z + y * r), m4 = 2 * (x * y + z * r), m5 = 1 - 2 * (x * x + z * z), m6 = 2 * (y * z - x * r), m8 = 2 * (x * z - y * r), m9 = 2 * (y * z + x * r), m10 = 1 - 2 * (x * x + y * y);
      const u = rig.parent[j], B = bone, b = j * 12, P0 = u < 0 ? A : B, pb = u < 0 ? 0 : u * 12;
      for (let i = 0; i < 12; i += 4) {
        const e0 = P0[pb + i], e1 = P0[pb + i + 1], e2 = P0[pb + i + 2];
        const n0 = e0 * m0 + e1 * m4 + e2 * m8, n1 = e0 * m1 + e1 * m5 + e2 * m9, n2 = e0 * m2 + e1 * m6 + e2 * m10, n3 = e0 * tx + e1 * ty + e2 * tz + P0[pb + i + 3];
        B[b + i] = n0; B[b + i + 1] = n1; B[b + i + 2] = n2; B[b + i + 3] = n3;
        const v0 = j * 12;
        for (let e = 0; e < 4; e++) out[o0 + b + i + e] = n0 * I[v0 + e] + n1 * I[v0 + 4 + e] + n2 * I[v0 + 8 + e];
        out[o0 + b + i + 3] += n3;
      }
    }
  };

  const seat: RiderPose = { x: 0, y: 0, z: 0, yaw: 0, tilt: 0, roll: 0, frame: 0 }, M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4();
  /** Fun park: people on a ride hop on and off, and stay fixed to their seat in between. */
  const board = (a: Actor, p: CrowdPerson, dt: number, seatOf: PoseOf | undefined): void => {
    const on = p.seat != null && p.activity === 'riding' && !!seatOf && seatOf(p, seat);
    if (on) {
      if (a.riding && dt > 0) { const v = Math.hypot(seat.x - a.rx, seat.y - a.ry, seat.z - a.rz) / dt; a.rush += (Math.min(v, 12) - a.rush) * (1 - Math.exp(-dt * 3)); }
      a.rx = seat.x; a.ry = seat.y; a.rz = seat.z; a.ryaw = seat.yaw; a.rtilt = seat.tilt; a.rroll = seat.roll; a.rframe = seat.frame;
      if (!a.riding && (!a.seen || Math.hypot(a.x - a.rx, a.z - a.rz) > 9)) a.ride = 1; // too far for a hop
    } else { a.rush = 0; if (a.riding && Math.hypot(a.x - a.rx, a.z - a.rz) > 9) a.ride = 0; }
    a.riding = on; a.ride = on ? Math.min(1, a.ride + (dt || 1) * 2.4) : Math.max(0, a.ride - (dt || 1) * 2.4);
    if (a.ride <= 0) return;
    const k = smooth(a.ride); let turn = mod1(a.ryaw - a.yaw, Math.PI * 2); if (turn > Math.PI) turn -= Math.PI * 2;
    a.x += (a.rx - a.x) * k; a.y += (a.ry - a.y) * k + Math.sin(a.ride * Math.PI) * 0.5; a.z += (a.rz - a.z) * k; a.yaw += turn * k;
  };
  /** Fun park: the clip with the arms that go with what somebody holds or feels. */
  const dress = (a: Actor, p: CrowdPerson, want: number, t: number): number => {
    if (a.riding) { want = SIT; if (a.rush > 2.2 && mod1(t * 0.13 * a.pace + a.phase * 7, 1) < Math.min(0.8, (a.rush - 1.8) * 0.22)) return ARMS; }
    if (p.look === 'cleaner') return p.activity === 'sweeping' ? SWEEP : want === IDLE || want === WALK ? HOLD + want : want;
    const c = p.visitor?.carry; if (!c || want > SIT) return want;
    return (c === 'balloon' ? KITE : p.activity === 'eating' ? EAT : HOLD) + want;
  };

  const update = (a: Actor, p: CrowdPerson, alpha: number, t: number, dt: number, seatOf: PoseOf | undefined): void => {
    const kind = kinds[a.look], rig = kind.rig;
    // ---- where
    const dx = p.x - p.px, dz = p.z - p.pz, dist = Math.hypot(dx, dz), jump = dist > 3;
    const k = jump ? 1 : alpha;
    a.x = p.px + dx * k; a.y = p.py + (p.y - p.py) * k; a.z = p.pz + dz * k;
    let turn = mod1(p.yaw - p.pyaw, Math.PI * 2); if (turn > Math.PI) turn -= Math.PI * 2;
    a.yaw = p.pyaw + turn * k;
    if (park) board(a, p, dt, seatOf);
    const goal = jump ? 0 : dist * TICKS_PER_SECOND;
    a.speed += (goal - a.speed) * (1 - Math.exp(-dt * 14));

    // ---- which clip
    let want = CLIPS.indexOf(p.clip); if (want < 0) want = IDLE;
    if (want === WALK && crowd.freeze === null && goal < 0.05 && a.speed < 0.12) want = IDLE; // someone blocking the way: do not march on the spot
    const ice = p.look === 'patient_ice';
    if (ice && want === WALK && a.cured < 0.5) want = IDLE; // an ice cube cannot walk, it slides
    if (park && crowd.freeze === null) want = dress(a, p, want, t);
    if (a.once && (a.time >= rig.clips[a.clip].duration - 0.3 || BASE[want] === WALK || BASE[want] === SIT)) { a.once = false; if (want !== a.clip) start(a, want, 0.3, a.phase * 10); }
    else if (!a.once && want !== a.clip) start(a, want, (BASE[want] === SIT) !== (BASE[a.clip] === SIT) || want < 7 && want === SIT ? 0.35 : 0.22, BASE[want] === BASE[a.clip] ? a.time : BASE[want] === IDLE || BASE[want] === WALK ? a.phase * 10 : 0);
    const rate = (k: number): number => { const c = BASE[k]; return c === WALK ? Math.min(2.6, Math.max(0.35, a.speed / (rig.walk * a.scale))) : c === IDLE || c === SIT ? a.pace : 1; };
    a.time += dt * rate(a.clip);
    if (a.fade < 1) { a.oldTime += dt * rate(a.old); a.fade = Math.min(1, a.fade + dt / a.fadeLen); }

    if (crowd.freeze !== null) { a.clip = want; a.time = crowd.freeze; a.fade = 1; a.scale = a.tr = a.tg = a.tb = a.grow = 1; a.blink = -1; a.floating = 0; }

    // ---- cured: the symptom goes with a little hop, and halfway `sync` puts the healthy twin in place. Tired staff nod off.
    const done = p.stage === 'done' ? 1 : 0;
    a.cured = crowd.freeze !== null ? done : a.cured + Math.max(-dt * 2.2, Math.min(dt * 2.2, done - a.cured));
    a.sooty += ((p.sooty ? 1 : 0) - a.sooty) * (crowd.freeze !== null ? 1 : 1 - Math.exp(-dt * 6));
    a.tired += (drowsy(p) - a.tired) * (1 - Math.exp(-dt * 2));

    // ---- body: float, swell, bounce
    const sits = p.clip === 'Sit_Chair_Idle', wantFloat = p.look === 'patient_balloon' && !sits && !done ? 1 : 0;
    a.floating += (wantFloat - a.floating) * (1 - Math.exp(-dt * 5));
    let sx = a.scale, sy = a.scale, rx = 0, rz = 0, ry = a.yaw, up = 0;
    if (p.look === 'patient_balloon' && crowd.freeze === null) {
      const f = a.floating, u = t * a.pace + a.phase * 40, s = smooth(Math.sin(u * 0.55) * 0.5 + 0.5);
      up = f * (0.3 + Math.sin(u * 1.5) * 0.13);
      rx = f * Math.sin(u * 0.9) * 0.05; rz = f * Math.sin(u * 1.1 + 1) * 0.07; if (a.clip !== WALK) ry += f * Math.sin(u * 0.45) * 0.2;
      const air = 1 - a.cured; sx *= 1 + (s * 0.09 - 0.03) * air; sy *= 1 + (s * 0.05 - 0.02) * air;
    }
    if (ice && crowd.freeze === null && a.cured < 0.5) { const v = Math.min(1, a.speed); rx += v * 0.1; rz += v * Math.sin(t * 5 + a.phase * 9) * 0.05; ry += v * Math.sin(t * 2.3 + a.phase * 20) * 0.16; }
    if (a.tired > 0.02 && !sits && crowd.freeze === null) rx += a.tired * (0.09 + 0.05 * Math.sin(t * 1.3 + a.phase * 9));
    if (park) {
      const ill = p.activity === 'dizzy' || (p.visitor?.nausea ?? 0) > 0.75 ? 1 : 0; a.dizzy += (ill - a.dizzy) * (crowd.freeze !== null ? 1 : 1 - Math.exp(-dt * 3));
      if (a.dizzy > 0.02 && !a.riding) { const u = t * 2.1 + a.phase * 40; rz += a.dizzy * Math.sin(u) * 0.13; rx += a.dizzy * Math.sin(u * 0.73 + 1) * 0.07; ry += a.dizzy * Math.sin(u * 0.61) * 0.35; }
      a.sat += ((BASE[a.clip] === SIT ? 1 : 0) - a.sat) * (1 - Math.exp(-dt * 12));
    }
    if (a.bounce < 1.6) {
      a.bounce += dt;
      const e = Math.exp(-a.bounce * 4.2) * Math.sin(a.bounce * 17) * 0.3;
      sy *= 1 - e; sx *= 1 + e * 0.6;
      up += Math.max(0, Math.sin(Math.min(1, a.bounce / 0.45) * Math.PI)) * (sits ? 0.12 : 0.4);
    }
    if (a.grow < 1) { a.grow = Math.min(1, a.grow + (dt || 1) * 5); const g = 0.4 + 0.6 * smooth(a.grow); sx *= g; sy *= g; }
    const cx = Math.cos(rx), wx = Math.sin(rx), cy = Math.cos(ry), wy = Math.sin(ry), cz = Math.cos(rz), wz = Math.sin(rz);
    A[0] = cy * cz * sx; A[1] = -cy * wz * sy; A[2] = wy * sx; A[3] = a.x;
    A[4] = (cx * wz + wx * cz * wy) * sx; A[5] = (cx * cz - wx * wz * wy) * sy; A[6] = -wx * cy * sx; A[7] = a.y + up;
    A[8] = (wx * wz - cx * cz * wy) * sx; A[9] = (wx * cz + cx * wz * wy) * sy; A[10] = cx * cy * sx; A[11] = a.z;
    a.lift = up;
    if (a.ride > 0) { // the ride turns and leans the whole person
      const k = smooth(a.ride), e = M1.makeRotationY(a.rframe).multiply(M2.makeRotationZ(a.rroll * k)).multiply(M2.makeRotationX(a.rtilt * k)).multiply(M2.makeRotationY(ry - a.rframe)).elements;
      for (let i = 0; i < 3; i++) { A[i * 4] = e[i] * sx; A[i * 4 + 1] = e[4 + i] * sy; A[i * 4 + 2] = e[8 + i] * sx; }
    }
    if (a.sat > 0.01 && a.tone >= 0) { const y = SEAT_Y * (1 / a.scale - 1) * a.sat, z = SEAT_Z * (1 / a.scale - 1) * a.sat; for (let i = 0; i < 12; i += 4) A[i + 3] += A[i + 1] * y + A[i + 2] * z; }

    // ---- face
    if (t > a.nextBlink) { a.blink = 0; a.nextBlink = t + 1.8 + Math.random() * 3.6; }
    else if (a.nextBlink > t + 8) a.nextBlink = t + 3; // time was reset
    if (a.blink >= 0) { a.blink += dt; if (a.blink > 0.2) a.blink = -1; }
    a.joy = Math.max(0, a.joy - dt);
    const e = 1 - Math.exp(-dt * 7);
    a.happy += ((p.mood === 'happy' || a.clip === ARMS ? 0.55 : 0) - a.happy) * e; a.sad += ((p.mood === 'sad' && a.clip !== ARMS ? 0.8 : 0) - a.sad) * e;
    if (p.look === 'patient_rainbow') { cA.setHSL(crowd.freeze !== null ? 0.52 : (t * 0.09 + 0.02 + a.phase) % 1, 0.68, 0.66); a.tr = cA.r; a.tg = cA.g; a.tb = cA.b; }

    writePose(a, rig);
    const h = a.row * width * 4 + rig.head * 12, top = kind.top + 0.24;
    a.hx = pose[h + 1] * top + pose[h + 3]; a.hy = pose[h + 5] * top + pose[h + 7]; a.hz = pose[h + 9] * top + pose[h + 11];
  };

  const instance = (a: Actor, d: Float32Array, o: number): void => {
    const j = smooth(a.joy * 2), mood = a.sad > 0.4 ? 2 : a.happy > 0.27 ? 1 : 0;
    const nap = a.tired > 0.1 && mod1(now + a.phase * 9, 3.4) < 0.5 + a.tired * 1.3; // heavy eyelids
    d[o] = a.row; d[o + 1] = j > 0.5 ? 3 : nap || (a.blink > 0.04 && a.blink < 0.16) ? 4 + mood : mood; d[o + 2] = smooth(a.cured); d[o + 3] = kinds[a.look].layer;
    d[o + 4] = a.tr; d[o + 5] = a.tg; d[o + 6] = a.tb; d[o + 7] = a.tone >= 0 ? a.tone : PIVOT[LOOKS[a.look]] ?? 1.9;
    d[o + 8] = Math.max(j, nap ? 0.92 : a.tired * 0.45, a.blink < 0 ? 0 : Math.sin(Math.min(1, a.blink / 0.2) * Math.PI)); d[o + 9] = Math.max(a.happy, j); d[o + 10] = a.sad * (1 - j); d[o + 11] = park ? a.dizzy : a.sooty;
  };

  const crowd: Crowd = {
    group, stats, outfit: null, forceLevel: null, freeze: null,
    get ready() { return kinds.every((k) => k.state !== 'loading' && k.full !== 'loading'); },
    sync(people, alpha, t, dt, camera, seatOf) {
      const t0 = performance.now(), n = people.length;
      stamp++; now = t; clock.value = t % 1000;
      if (n > rows || (rows > 128 && n < rows / 4)) {
        rows = 64; while (rows < n) rows *= 2;
        pose = new Float32Array(rows * width * 4); const old = poseTex; poseTex = makePose(); poses.value = poseTex; old.dispose();
      }
      renderer.getDrawingBufferSize(size);
      camera.updateMatrixWorld();
      const pc = camera as THREE.PerspectiveCamera;
      frustum.setFromProjectionMatrix(pv.multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse), pc.coordinateSystem, pc.reversedDepth);
      eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(fwd);
      const px = (HEIGHT * size.y * pc.projectionMatrix.elements[5]) / 2;
      for (const k of kinds) for (const b of k.batches) if (b) b.count = 0;
      rain.count = rings.count = 0; if (things) for (const x of things.all) x.count = 0; for (const x of wardrobe.values()) x.count = 0;
      stats.near = stats.mid = stats.far = stats.tiny = stats.hidden = 0;

      for (let i = 0; i < n; i++) {
        const p = people[i];
        let a = actors.get(p.id);
        const twin = wellOf(p.look);
        if (twin && (p.stage === 'treat' || p.stage === 'done')) fetchTwin(twin);
        const well = twin && p.stage === 'done' && (!a || a.look < 0 || a.cured > 0.5 || crowd.freeze !== null) ? kinds[LOOKS.indexOf(twin)] : undefined, kind = well?.state === 'ready' ? well : kindOf(p.look);
        if (!a) { a = pool.pop() ?? new Actor(); actors.set(p.id, a); a.reset(p, -1, t); }
        if (!kind) { a.look = -1; a.stamp = stamp; a.seen = false; a.x = a.hx = p.x; a.y = p.y; a.hy = p.y + 2.4; a.z = a.hz = p.z; stats.hidden++; continue; } // its model is on the way
        if (kind === well && a.look >= 0 && a.look !== kind.layer) { a.look = kind.layer; a.grow = 0.35; } // pop! the same person goes on, only healthy
        else if (a.look !== kind.layer) a.reset(p, kind.layer, t);
        a.stamp = stamp; a.row = i;
        update(a, p, alpha, t, dt, seatOf as PoseOf | undefined);
        // ---- detail level. People just outside the picture stay in, their shadows may reach into it.
        ball.center.set(a.x, a.y + 1.1, a.z);
        if (!frustum.intersectsSphere(ball)) { stats.hidden++; a.seen = false; continue; }
        const depth = (a.x - eye.x) * fwd.x + (a.y + 1.1 - eye.y) * fwd.y + (a.z - eye.z) * fwd.z, h = (px / Math.max(depth, 0.1)) * a.jitter;
        if (crowd.forceLevel) a.level = LEVELS.indexOf(crowd.forceLevel(p));
        else {
          const slack = a.seen ? 0.1 : 0; // hysteresis: whoever stands on the limit does not flicker
          while (a.level > 0 && h > LIMITS[a.level - 1] * (1 + slack)) a.level--;
          while (a.level < TINY && h < LIMITS[a.level] * (1 - slack)) a.level++;
        }
        if (kind.full === 'none' && (a.level === 0 || h > LIMITS[0] * 0.6)) void loadFull(kind);
        a.seen = true;
        ball.radius = 1.6; const inside = frustum.intersectsSphere(ball); ball.radius = REACH;
        const lv = !inside && !crowd.forceLevel ? TINY : a.level === 0 && kind.full !== 'ready' ? 1 : a.level; // outside, only the shadow can be seen
        stats[LEVELS[lv]]++;
        const b = kind.batches[lv], o = b.next();
        a.drawn = lv; instance(a, b.data, o);
        if (p.look === 'patient_cloud' && a.cured < 0.9 && kind.name === p.look) rain.add(a.hx, a.hy - 0.62, a.hz, Math.round((1 - a.cured) * 16) + mod1(a.yaw / (Math.PI * 2), 1) * 0.999);
        if (p.urgent && p.stage !== 'done') rings.add(a.x, a.y + 0.06, a.z, 1);
        if (crowd.outfit && wears(crowd.outfit, kind.name, a.cured > 0.5)) {
          const [y, s, z] = fitOf(kind.name), dye = p.id % DYES.length * 10;
          if (s) clothes(crowd.outfit).add(i, y, s + dye, z + 1); if (crowd.outfit === 'hero') clothes('cape').add(i, 0, 1 + dye, 1);
        }
        if (!things) continue;
        const carry = p.visitor?.carry;
        if (carry) things[carry].add(i, Math.floor(hash(p.id, 9) * 6), a.phase, 1);
        else if (p.look === 'cleaner') things[a.clip === SWEEP ? 'broomLow' : 'broom'].add(i, 0, 0, 1);
        if (a.dizzy > 0.1) things.stars.add(a.hx, a.hy - 0.1, a.hz, a.dizzy * a.scale);
      }
      if (actors.size > n) for (const a of actors.values()) if (a.stamp !== stamp) { actors.delete(a.id); pool.push(a); }

      for (const k of kinds) for (const b of k.batches) b?.flush();
      rain.flush(); rings.flush(); if (things) for (const x of things.all) x.flush(); for (const x of wardrobe.values()) x.flush();
      poseTex.needsUpdate = true;

      // ---- hover outline
      if (hoverId !== null && actors.has(hoverId)) hullId = hoverId;
      hoverK += ((hoverId !== null ? 1 : 0) - hoverK) * (1 - Math.exp(-(dt || 0.016) * 14));
      hullWidth.value = hoverK * 0.05;
      const h = hullId !== null && hoverK > 0.03 ? actors.get(hullId) : undefined;
      for (const k of kinds) k.hulls.forEach((b, j) => {
        b.count = 0;
        if (h && h.seen && h.look === k.layer && h.drawn === j) instance(h, b.data, b.next());
        b.flush();
      });
      stats.ms = performance.now() - t0;
    },
    pick(raycaster) {
      let best: number | null = null, bd = Infinity;
      for (const a of actors.values()) {
        segA.set(a.x, a.y + a.lift + 0.4, a.z); segB.set(a.hx, Math.max(a.hy - 0.75, segA.y + 0.1), a.hz);
        const d2 = raycaster.ray.distanceSqToSegment(segA, segB), d = raycaster.ray.origin.distanceTo(segB);
        if (d2 < 0.62 ** 2 && d < bd) { bd = d; best = a.id; }
      }
      return best;
    },
    setHover(id) { hoverId = id; },
    poke(id) {
      const a = actors.get(id); if (!a) return;
      a.bounce = 0; a.joy = 2.4; a.nextBlink = now + 3;
      if (!a.once && !a.riding && BASE[a.clip] !== SIT && BASE[a.clip] !== WALK && a.clip !== CHEER && a.clip !== SWEEP) { start(a, CHEER, 0.15, 0); a.once = true; }
    },
    headOf(id, out) { const a = actors.get(id); if (!a) return false; out.set(a.hx, a.hy, a.hz); return true; },
    dispose() {
      gone = true;
      for (const k of kinds) for (const b of [...k.batches, ...k.hulls]) if (b) { b.mesh.geometry.dispose(); b.mesh.removeFromParent(); }
      for (const x of [rain, rings, ...(things?.all ?? []), ...wardrobe.values()]) x.mesh.geometry.dispose();
      for (const m of materials) m.dispose();
      for (const t of pictures) t.dispose();
      poseTex.dispose(); actors.clear(); pool.length = 0; group.removeFromParent();
    },
  };
  return crowd;
}
