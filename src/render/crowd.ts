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
  sin, smoothstep, step, texture, textureLoad, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { TICKS_PER_SECOND, type Clip, type Look, type Person } from '../core/types';
import { loadGlb } from '../loader';
import { P } from '../palette';

const LOOKS: readonly Look[] = ['doctor', 'nurse', 'receptionist', 'patient_balloon', 'patient_spaghetti', 'patient_rainbow',
  'patient_ice', 'patient_robot', 'patient_flower', 'patient_bunny', 'patient_spots', 'patient_nose', 'patient_magnet', 'patient_cloud', 'patient_jam', 'handyman', 'vip'];
/** loaded before the first picture; the others when they first turn up */
const FIRST: readonly Look[] = ['doctor', 'nurse', 'receptionist', 'patient_balloon', 'patient_spaghetti', 'patient_rainbow'];
/** drawn instead when the file of a look is missing or broken */
const standIn = (l: Look): Look => (l === 'handyman' ? 'doctor' : l === 'vip' ? 'receptionist' : 'patient_rainbow');
/** the bones that carry skin, parents first */
const JOINTS = ['hips', 'spine', 'chest', 'head', ...['.l', '.r'].flatMap((s) => ['upperarm', 'lowerarm', 'wrist', 'hand'].map((n) => n + s)), ...['.l', '.r'].flatMap((s) => ['upperleg', 'lowerleg', 'foot', 'toes'].map((n) => n + s))];
/** Clips are the same for everybody, but those round the waist hold their arms higher (raise_arms in characters.py). */
const WIDE: readonly Look[] = ['patient_balloon', 'patient_ice'];
/** Height above the floor towards which the symptom shrinks when it is cured, in model units. */
const PIVOT: Partial<Record<Look, number>> = { patient_ice: 0.6, patient_nose: 1.52, patient_bunny: 1.75 };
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
const GOWNS: Partial<Record<Look, readonly number[]>> = {
  patient_balloon: [P.sky, P.sky, P.mint, P.lilac, P.pink],
  patient_spaghetti: [P.mint, P.mint, P.sky, P.lilac, P.pink],
};

export interface Crowd {
  /** add to the scene once; keep it at the origin */
  readonly group: THREE.Group;
  /** Call once per rendered frame. `alpha` = 0..1 between the last tick and this one, `t`/`dt` = animation time in s (dt 0 = paused). */
  sync(people: readonly Person[], alpha: number, t: number, dt: number, camera: THREE.Camera): void;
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
  /** test pages only: choose the level by hand */
  forceLevel: ((p: Person) => Level) | null;
  /** test pages only: everybody at this clip time, without personal variation */
  freeze: number | null;
}

// ------------------------------------------------------------------ baked clips
interface BakedClip { start: number; last: number; duration: number }
interface Rig { clips: BakedClip[]; /** skin matrices, 12 floats (3 rows) per joint per frame */ skin: Float32Array; /** relative to the parent: quaternion + position, 7 floats */ local: Float32Array; parent: Int8Array; /** inverse bind, 12 floats per joint */ inv: Float32Array; head: number; /** ground speed of the walk clip */ walk: number }

function put(m: THREE.Matrix4, out: Float32Array, o: number): void {
  const e = m.elements;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[o + r * 4 + c] = e[c * 4 + r];
}

function bakeRig(gltf: GLTF): Rig {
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
  // the planted foot slides backwards at exactly the speed the body should move forwards
  const low = Math.min(...feet.map((f) => f[0])), n = clips[1].last;
  let sum = 0, cnt = 0;
  for (let i = 0; i < n; i++) { const a = feet[i], b = feet[i + 1]; if (Math.max(a[0], b[0]) < low + 0.03 && b[1] < a[1]) { sum += (a[1] - b[1]) * n / clips[1].duration; cnt++; } }
  return { clips, skin, local, parent, inv, head: names.indexOf('head'), walk: cnt ? sum / cnt : 1.15 };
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

/** The approved character, all its parts in one mesh. `kinds` = run lengths of [count, 0 plain | 1 tinted | 2 glossy]. */
function nearShape(gltf: GLTF, kinds: number[]): Shape {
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
  for (let r = 0; r < kinds.length; r += 2) for (let c = 0; c < kinds[r]; c++, i++) color[i * 4 + 3] = Math.round((kinds[r + 1] / 2) * 65535);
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

function solidMaterial(poses: any): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0 });
  m.name = 'crowd_solid';
  m.positionNode = deform(poses, 3, true);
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

function paintedMaterial(poses: any, map: THREE.Texture): THREE.Material {
  const m = new MatteMaterial();
  m.name = 'crowd_painted';
  m.positionNode = deform(poses, 2, false);
  const face = (attribute('iA', 'vec4') as any).y, on = step(0.75, (attribute('joint', 'vec4') as any).w) as any;
  // tiles 0-3 stand 2 x 2 to the right of the body, 4-6 in a row below it; a tile is 1/4 x 1/3 of the picture
  const low = step(3.5, face) as any, shift = mix(vec2(mod(face, 2).mul(0.25), floor(face.mul(0.5)).div(3)), vec2(face.sub(6).mul(0.25), 2 / 3), low) as any;
  const at = vary((attribute('uv', 'vec2') as any).add(shift.mul(on)));
  const c = (texture(map, at) as any).depth(int(vary((attribute('iA', 'vec4') as any).w).add(0.5))) as any;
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
  reset(p: Person, look: number, t: number): void {
    this.id = p.id; this.look = look; this.level = TINY; this.cured = p.stage === 'done' ? 1 : 0; this.tired = drowsy(p); this.sooty = p.sooty ? 1 : 0; this.seen = false;
    this.x = p.x; this.y = p.y; this.z = p.z; this.yaw = p.yaw; this.lift = 0; this.speed = 0; this.fade = 1; this.once = false;
    this.bounce = 99; this.joy = 0; this.blink = -1; this.nextBlink = t + hash(p.id, 5) * 4; this.grow = 0;
    this.happy = p.mood === 'happy' ? 0.55 : 0; this.sad = p.mood === 'sad' ? 0.8 : 0;
    this.scale = 0.96 + hash(p.id, 1) * 0.08; this.pace = 0.92 + hash(p.id, 2) * 0.16; this.phase = hash(p.id, 3); this.jitter = 0.94 + hash(p.id, 4) * 0.12;
    this.clip = CLIPS.indexOf(p.clip); this.time = this.phase * 10; this.floating = p.look === 'patient_balloon' && !p.clip.startsWith('Sit') ? 1 : 0;
    this.tr = this.tg = this.tb = 1;
    const g = GOWNS[p.look];
    if (g) { cA.setHex(g[Math.floor(hash(p.id, 6) * g.length)]); cB.setHex(g[0]); this.tr = cA.r / cB.r; this.tg = cA.g / cB.g; this.tb = cA.b / cB.b; }
  }
}
/** 0 = awake .. 1 = nearly asleep on their feet */
const drowsy = (p: Person): number => (p.kind === 'staff' && p.activity !== 'resting' ? Math.min(1, Math.max(0, (0.35 - p.energy) / 0.25)) : 0);
const cA = new THREE.Color(), cB = new THREE.Color();
const IDLE = 0, WALK = 1, SIT = 2, CHEER = 5;

/** One look: its light models, and the full one once somebody has been near. */
interface Kind { name: Look; layer: number; state: 'none' | 'loading' | 'ready' | 'missing'; full: 'none' | 'loading' | 'ready' | 'missing'; kinds: number[]; rig: Rig; top: number; /** per level; empty until loaded */ batches: Batch[]; hulls: Batch[] }

export async function loadCrowd(renderer: THREE.WebGPURenderer): Promise<Crowd> {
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
  const clock = uniform(0), solid = solidMaterial(poses), hullWidth = uniform(0), painted = pictures.map((t) => paintedMaterial(poses, t));
  const hullMats = LEVELS.map((lv) => hullMaterial(poses, lv, hullWidth)), rain = buildRain(clock), rings = buildRings(clock);
  const materials: THREE.Material[] = [solid, ...painted, ...hullMats, rain.mesh.material as THREE.Material, rings.mesh.material as THREE.Material];
  group.add(rain.mesh, rings.mesh);

  // ---- looks
  const kinds: Kind[] = LOOKS.map((name, layer) => ({ name, layer, state: 'none', full: 'none', kinds: [], rig: null as unknown as Rig, top: 2.4, batches: [], hulls: [] }));
  const bodies = new Map<Look, Promise<GLTF | null>>(), body = (l: Look): Promise<GLTF | null> => { let g = bodies.get(l); if (!g) bodies.set(l, g = loadGlb(`${base}characters/${l}.glb`)); return g; };
  const rigs = new Map<Look, Promise<Rig>>(), rigOf = (l: Look): Promise<Rig> => {
    const from: Look = WIDE.includes(l) ? 'patient_balloon' : 'doctor'; let r = rigs.get(from);
    if (!r) rigs.set(from, r = body(from).then((g) => { if (!g) throw new Error(`[crowd] characters/${from}.glb is missing`); return bakeRig(g); }));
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
    addLevel(k, 0, nearShape(g, k.kinds)); k.full = 'ready'; bodies.delete(k.name);
  };
  await Promise.all(FIRST.map((l) => load(kinds[LOOKS.indexOf(l)])));
  /** what to draw for this look right now; undefined = wait a moment */
  const kindOf = (l: Look): Kind | undefined => {
    let k: Kind | undefined = kinds[LOOKS.indexOf(l)];
    if (!k || k.state === 'missing') k = kinds[LOOKS.indexOf(standIn(l))];
    if (k.state === 'none') void load(k);
    if (k.state === 'missing') k = kinds.find((o) => o.state === 'ready') ?? k;
    return k.state === 'ready' ? k : undefined;
  };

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

  const update = (a: Actor, p: Person, alpha: number, t: number, dt: number): void => {
    const kind = kinds[a.look], rig = kind.rig;
    // ---- where
    const dx = p.x - p.px, dz = p.z - p.pz, dist = Math.hypot(dx, dz), jump = dist > 3;
    const k = jump ? 1 : alpha;
    a.x = p.px + dx * k; a.y = p.py + (p.y - p.py) * k; a.z = p.pz + dz * k;
    let turn = mod1(p.yaw - p.pyaw, Math.PI * 2); if (turn > Math.PI) turn -= Math.PI * 2;
    a.yaw = p.pyaw + turn * k;
    const goal = jump ? 0 : dist * TICKS_PER_SECOND;
    a.speed += (goal - a.speed) * (1 - Math.exp(-dt * 14));

    // ---- which clip
    let want = CLIPS.indexOf(p.clip); if (want < 0) want = IDLE;
    if (want === WALK && crowd.freeze === null && goal < 0.05 && a.speed < 0.12) want = IDLE; // someone blocking the way: do not march on the spot
    const ice = p.look === 'patient_ice';
    if (ice && want === WALK && a.cured < 0.5) want = IDLE; // an ice cube cannot walk, it slides
    if (a.once && (a.time >= rig.clips[a.clip].duration - 0.3 || want === WALK || want === SIT)) { a.once = false; if (want !== a.clip) start(a, want, 0.3, a.phase * 10); }
    else if (!a.once && want !== a.clip) start(a, want, want === SIT || a.clip === SIT ? 0.35 : 0.22, want === IDLE || want === WALK ? a.phase * 10 : 0);
    const rate = (c: number): number => (c === WALK ? Math.min(2.6, Math.max(0.35, a.speed / (rig.walk * a.scale))) : c === IDLE || c === SIT ? a.pace : 1);
    a.time += dt * rate(a.clip);
    if (a.fade < 1) { a.oldTime += dt * rate(a.old); a.fade = Math.min(1, a.fade + dt / a.fadeLen); }

    if (crowd.freeze !== null) { a.clip = want; a.time = crowd.freeze; a.fade = 1; a.scale = a.tr = a.tg = a.tb = a.grow = 1; a.blink = -1; a.floating = 0; }

    // ---- cured: the symptom goes with a little hop. Tired staff nod off.
    const done = p.stage === 'done' ? 1 : 0;
    a.cured = crowd.freeze !== null ? done : a.cured + Math.max(-dt * 2.2, Math.min(dt * 2.2, done - a.cured));
    a.sooty += ((p.sooty ? 1 : 0) - a.sooty) * (crowd.freeze !== null ? 1 : 1 - Math.exp(-dt * 6));
    a.tired += (drowsy(p) - a.tired) * (1 - Math.exp(-dt * 2));

    // ---- body: float, swell, bounce
    const sits = p.clip === 'Sit_Chair_Idle', wantFloat = p.look === 'patient_balloon' && !sits ? 1 : 0;
    a.floating += (wantFloat - a.floating) * (1 - Math.exp(-dt * 5));
    let sx = a.scale, sy = a.scale, rx = 0, rz = 0, ry = a.yaw, up = 0;
    if (p.look === 'patient_balloon' && crowd.freeze === null) {
      const f = a.floating, u = t * a.pace + a.phase * 40, s = smooth(Math.sin(u * 0.55) * 0.5 + 0.5);
      up = f * (0.3 + Math.sin(u * 1.5) * 0.13);
      rx = f * Math.sin(u * 0.9) * 0.05; rz = f * Math.sin(u * 1.1 + 1) * 0.07; if (a.clip !== WALK) ry += f * Math.sin(u * 0.45) * 0.2;
      sx *= 0.97 + s * 0.09; sy *= 0.98 + s * 0.05;
    }
    if (ice && crowd.freeze === null && a.cured < 0.5) { const v = Math.min(1, a.speed); rx += v * 0.1; rz += v * Math.sin(t * 5 + a.phase * 9) * 0.05; ry += v * Math.sin(t * 2.3 + a.phase * 20) * 0.16; }
    if (a.tired > 0.02 && !sits && crowd.freeze === null) rx += a.tired * (0.09 + 0.05 * Math.sin(t * 1.3 + a.phase * 9));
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

    // ---- face
    if (t > a.nextBlink) { a.blink = 0; a.nextBlink = t + 1.8 + Math.random() * 3.6; }
    else if (a.nextBlink > t + 8) a.nextBlink = t + 3; // time was reset
    if (a.blink >= 0) { a.blink += dt; if (a.blink > 0.2) a.blink = -1; }
    a.joy = Math.max(0, a.joy - dt);
    const e = 1 - Math.exp(-dt * 7);
    a.happy += ((p.mood === 'happy' ? 0.55 : 0) - a.happy) * e; a.sad += ((p.mood === 'sad' ? 0.8 : 0) - a.sad) * e;
    if (p.look === 'patient_rainbow') { cA.setHSL(crowd.freeze !== null ? 0.52 : (t * 0.09 + 0.02 + a.phase) % 1, 0.68, 0.66); a.tr = cA.r; a.tg = cA.g; a.tb = cA.b; }

    writePose(a, rig);
    const h = a.row * width * 4 + rig.head * 12, top = kind.top + 0.24;
    a.hx = pose[h + 1] * top + pose[h + 3]; a.hy = pose[h + 5] * top + pose[h + 7]; a.hz = pose[h + 9] * top + pose[h + 11];
  };

  const instance = (a: Actor, d: Float32Array, o: number): void => {
    const j = smooth(a.joy * 2), mood = a.sad > 0.4 ? 2 : a.happy > 0.27 ? 1 : 0;
    const nap = a.tired > 0.1 && mod1(now + a.phase * 9, 3.4) < 0.5 + a.tired * 1.3; // heavy eyelids
    d[o] = a.row; d[o + 1] = j > 0.5 ? 3 : nap || (a.blink > 0.04 && a.blink < 0.16) ? 4 + mood : mood; d[o + 2] = smooth(a.cured); d[o + 3] = kinds[a.look].layer;
    d[o + 4] = a.tr; d[o + 5] = a.tg; d[o + 6] = a.tb; d[o + 7] = PIVOT[LOOKS[a.look]] ?? 1.9;
    d[o + 8] = Math.max(j, nap ? 0.92 : a.tired * 0.45, a.blink < 0 ? 0 : Math.sin(Math.min(1, a.blink / 0.2) * Math.PI)); d[o + 9] = Math.max(a.happy, j); d[o + 10] = a.sad * (1 - j); d[o + 11] = a.sooty;
  };

  const crowd: Crowd = {
    group, stats, forceLevel: null, freeze: null,
    get ready() { return kinds.every((k) => k.state !== 'loading' && k.full !== 'loading'); },
    sync(people, alpha, t, dt, camera) {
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
      rain.count = rings.count = 0;
      stats.near = stats.mid = stats.far = stats.tiny = stats.hidden = 0;

      for (let i = 0; i < n; i++) {
        const p = people[i];
        let a = actors.get(p.id);
        const kind = kindOf(p.look);
        if (!a) { a = pool.pop() ?? new Actor(); actors.set(p.id, a); a.reset(p, -1, t); }
        if (!kind) { a.look = -1; a.stamp = stamp; a.seen = false; a.x = a.hx = p.x; a.y = p.y; a.hy = p.y + 2.4; a.z = a.hz = p.z; stats.hidden++; continue; } // its model is on the way
        if (a.look !== kind.layer) a.reset(p, kind.layer, t);
        a.stamp = stamp; a.row = i;
        update(a, p, alpha, t, dt);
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
      }
      if (actors.size > n) for (const a of actors.values()) if (a.stamp !== stamp) { actors.delete(a.id); pool.push(a); }

      for (const k of kinds) for (const b of k.batches) b?.flush();
      rain.flush(); rings.flush();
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
      if (!a.once && a.clip !== SIT && a.clip !== WALK && a.clip !== CHEER) { start(a, CHEER, 0.15, 0); a.once = true; }
    },
    headOf(id, out) { const a = actors.get(id); if (!a) return false; out.set(a.hx, a.hy, a.hz); return true; },
    dispose() {
      gone = true;
      for (const k of kinds) for (const b of [...k.batches, ...k.hulls]) if (b) { b.mesh.geometry.dispose(); b.mesh.removeFromParent(); }
      rain.mesh.geometry.dispose(); rings.mesh.geometry.dispose();
      for (const m of materials) m.dispose();
      for (const t of pictures) t.dispose();
      poseTex.dispose(); actors.clear(); pool.length = 0; group.removeFromParent();
    },
  };
  return crowd;
}
