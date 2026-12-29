import * as THREE from 'three/webgpu';
import { Fn, attribute, color, mix, normalLocal, positionLocal, positionGeometry, normalGeometry, sin, uniform, varying, vec3, vec4 } from 'three/tsl';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { P } from '../palette';
import { placeholderProp } from '../loader';
import { MOVING } from './world-machines';

/**
 * Every toy-like object is drawn from one shared material. The colours, roughness and effects of a model are baked
 * into its vertices, and each model is one instanced draw call however many of it stand in the hospital.
 *
 * Vertex attributes: position, normal, color (rgb linear + roughness), fx = (glow, night view, lamp shade, sway) or alpha in fx.x for glass.
 * Instance attributes: iA iB iC = rows of the 3 x 4 world matrix, iE = (glow factor, highlight, phase, soot).
 */
export const U = {
  t: uniform(0), glow: uniform(1), evening: uniform(0),
  /** 0..1: snow lies on what looks up; leaves turn yellow and red */ snow: uniform(0), autumn: uniform(0),
  /** 0..1: the ground is a beach */ sand: uniform(0),
  /** x0, z0, x1, z1: no snow falls in here (the hospital has a roof, even if nobody sees it) */ roof: uniform(new THREE.Vector4(0, 0, 0, 0)),
};
const FLOATS = 16;
/** Camera layers: 0 = seen by every pass, PROXY = light versions for shadow and contact-shade passes, DETAIL = main picture only. */
export const PROXY = 1, DETAIL = 2;
const at = (n: string): any => attribute(n, 'vec4');

/** Applies the instance matrix to position and normal (also right for squashed instances). */
const place = Fn(() => {
  const a = at('iA'), b = at('iB'), c = at('iC');
  const len2 = vec3(
    a.x.mul(a.x).add(b.x.mul(b.x)).add(c.x.mul(c.x)),
    a.y.mul(a.y).add(b.y.mul(b.y)).add(c.y.mul(c.y)),
    a.z.mul(a.z).add(b.z.mul(b.z)).add(c.z.mul(c.z))).max(1e-6);
  const n = (normalGeometry as any).div(len2);
  normalLocal.assign(vec3(a.xyz.dot(n), b.xyz.dot(n), c.xyz.dot(n)).normalize());
  const p = positionGeometry as any;
  const out: any = vec3(a.xyz.dot(p).add(a.w), b.xyz.dot(p).add(b.w), c.xyz.dot(p).add(c.w)).toVar();
  const bend = sin(U.t.mul(0.9).add(at('iE').z)).mul(0.018).mul(at('fx').w).mul(p.y);
  out.x.addAssign(bend); out.z.addAssign(bend.mul(0.6));
  return out;
});

function solidMaterial(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'toy';
  const c = at('color'), fx = at('fx'), e = at('iE');
  m.positionNode = place();
  const night = fx.y.mul(U.evening);
  const clean = mix(c.rgb, color(P.navy), night.mul(0.72));
  // soot: dark smudges in the model's own space, nothing at 0; worked out per vertex
  const g = positionGeometry as any, smudge = sin(g.x.mul(5.3).add(g.z.mul(3.1))).mul(sin(g.y.mul(4.4).add(g.x.mul(2.2)))).mul(0.3).add(0.72), soot = varying(e.w.mul(smudge).clamp(0, 1));
  // the seasons, also per vertex. Only leaves sway, so only leaves turn; `place` has left the normal of the world in normalLocal
  const w = U.roof as any, leaf = c.g.greaterThan(c.r.mul(1.12)).and(c.g.greaterThan(c.b.mul(1.2))).select(1, 0) as any, turned = varying(leaf.mul(fx.w.greaterThan(0.01).select(1, 0)).mul(U.autumn));
  const hue = varying(sin(e.z.mul(7.3).add(g.x)).mul(0.5).add(0.5)), dressed: any = mix(clean, mix(color(0xf2a03c), color(0xd9603a), hue as any).mul(varying(c.g.mul(1.5).add(0.25))), turned as any);
  const spot = varying(vec3(at('iA').w, 0, at('iC').w)) as any;
  const inside = spot.x.greaterThan(w.x).and(spot.x.lessThan(w.z)).and(spot.z.greaterThan(w.y)).and(spot.z.lessThan(w.w)).select(0, 1);
  const lies = (normalLocal as any).y.smoothstep(0.55, 0.85).mul((positionLocal as any).y.smoothstep(0.12, 0.5)).mul(U.snow).mul(inside);
  const seen = mix(dressed, color(0xf4f8ff), lies);
  const base = mix(seen, seen.mul(0.16).add(vec3(0.018, 0.016, 0.026)), soot as any);
  m.colorNode = base;
  m.roughnessNode = c.a;
  const pulse = sin(U.t.mul(2.1).add(e.z)).mul(0.16).mul(fx.y.oneMinus()).add(0.45);
  m.emissiveNode = base.mul(fx.x).mul(pulse).mul(mix(U.glow as any, U.evening.mul(-0.85).add(1), fx.y)).mul(e.x)
    .add(color(0xffb54a).mul(fx.z).mul(U.evening).mul(1.1))
    .add(vec3(1, 0.93, 0.75).mul(e.y).mul(0.16));
  return m;
}
function glassMaterial(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, transparent: true, depthWrite: false });
  m.name = 'toy_glass';
  m.positionNode = place();
  m.colorNode = vec4(at('color').rgb, at('fx').x);
  m.roughnessNode = at('color').a;
  return m;
}
let solid: THREE.MeshStandardNodeMaterial | null = null, glass: THREE.MeshStandardNodeMaterial | null = null;
export const toyMaterial = (): THREE.MeshStandardNodeMaterial => (solid ??= solidMaterial());
export const toyGlass = (): THREE.MeshStandardNodeMaterial => (glass ??= glassMaterial());

// ---------------------------------------------------------------- baking

export interface Baked {
  name: string;
  /** full, for middle and for far distances */ solid: THREE.BufferGeometry | null; mid: THREE.BufferGeometry | null; far: THREE.BufferGeometry | null; glass: THREE.BufferGeometry | null;
  box: THREE.Box3;
  /** where a moving child sits in its parent */ local: THREE.Matrix4;
  kids: Baked[];
}
interface Piece { geo: THREE.BufferGeometry; matrix?: THREE.Matrix4; color: THREE.Color; rough: number; fx: [number, number, number, number]; shadeColor?: (y: number, c: THREE.Color) => void }

/** Joins coloured pieces into one geometry with the attributes the toy material reads. */
export function bakePieces(pieces: Piece[]): THREE.BufferGeometry {
  let nv = 0, ni = 0;
  for (const p of pieces) { const n = p.geo.getAttribute('position').count; nv += n; ni += p.geo.index ? p.geo.index.count : n; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Uint16Array(nv * 4), fx = new Uint8Array(nv * 4), idx = new Uint32Array(ni);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
  let o = 0, i0 = 0;
  for (const p of pieces) {
    const pa = p.geo.getAttribute('position'), na = p.geo.getAttribute('normal'), ca = p.geo.getAttribute('color');
    if (p.matrix) nm.getNormalMatrix(p.matrix);
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i); if (p.matrix) v.applyMatrix4(p.matrix); v.toArray(pos, (o + i) * 3);
      const y = v.y;
      v.fromBufferAttribute(na, i); if (p.matrix) v.applyMatrix3(nm); v.normalize().toArray(nor, (o + i) * 3);
      c.copy(p.color); if (ca) { c.r *= ca.getX(i); c.g *= ca.getY(i); c.b *= ca.getZ(i); }
      p.shadeColor?.(y, c);
      const k = (o + i) * 4;
      col[k] = Math.min(1, c.r) * 65535; col[k + 1] = Math.min(1, c.g) * 65535; col[k + 2] = Math.min(1, c.b) * 65535; col[k + 3] = p.rough * 65535;
      for (let j = 0; j < 4; j++) fx[k + j] = p.fx[j] * 255;
    }
    const ix = p.geo.index;
    const n = ix ? ix.count : pa.count;
    for (let i = 0; i < n; i++) idx[i0 + i] = o + (ix ? ix.getX(i) : i);
    o += pa.count; i0 += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('fx', new THREE.BufferAttribute(fx, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

function bake(node: THREE.Object3D, prop: string, local: THREE.Matrix4): Baked {
  const kids: Baked[] = [], solids: Piece[] = [], clear: Piece[] = [];
  const walk = (o: THREE.Object3D, m: THREE.Matrix4): void => {
    if (o !== node && MOVING.test(o.name)) { kids.push(bake(o, o.name, m)); return; }
    if (o instanceof THREE.Mesh) {
      for (const mat of [o.material].flat() as THREE.MeshStandardMaterial[]) {
        const glow = mat.name.startsWith('glow_'), see = mat.transparent || mat.opacity < 1;
        const view = prop === 'window' && /sky|green/.test(mat.name), shade = prop === 'wall_lamp' && /yellow/.test(mat.name);
        const piece: Piece = { geo: o.geometry, matrix: m, color: mat.color, rough: mat.roughness, fx: see ? [Math.min(mat.opacity, 0.45), 0, 0, 0] : [glow && !shade ? 1 : 0, view ? 1 : 0, shade ? 1 : 0, 0] };
        (see ? clear : solids).push(piece);
      }
    }
    for (const c of o.children) { c.updateMatrix(); walk(c, m.clone().multiply(c.matrix)); }
  };
  walk(node, new THREE.Matrix4());
  const g = solids.length ? bakePieces(solids) : null, gl = clear.length ? bakePieces(clear) : null;
  const box = new THREE.Box3();
  for (const x of [g, gl]) if (x) { x.computeBoundingBox(); box.union(x.boundingBox!); }
  return { name: prop, solid: g, mid: null, far: null, glass: gl, box, local, kids };
}

/** Same vertices, fewer triangles. */
function simplified(g: THREE.BufferGeometry, ratio: number, error: number): Uint32Array {
  const idx = g.index!.array as Uint32Array, pos = g.getAttribute('position').array as Float32Array;
  const n = g.getAttribute('position').count, nor = g.getAttribute('normal').array, col = g.getAttribute('color').array;
  const attr = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { attr[i * 6 + j] = nor[i * 3 + j]; attr[i * 6 + 3 + j] = col[i * 4 + j] / 65535; }
  return MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attr, 6, [0.35, 0.35, 0.35, 1, 1, 1], null, Math.floor((idx.length * ratio) / 3) * 3, error, ['Permissive'])[0];
}
export function shareAttributes(g: THREE.BufferGeometry, index: Uint32Array): THREE.BufferGeometry {
  const o = new THREE.BufferGeometry();
  for (const k of Object.keys(g.attributes)) o.setAttribute(k, g.getAttribute(k));
  o.setIndex(new THREE.BufferAttribute(index, 1));
  return o;
}

export interface PropLibrary { get(name: string): Baked; ready: Promise<void>; onSimplified: ((b: Baked) => void)[] }

export function buildLibrary(gltf: { scene: THREE.Object3D } | null): PropLibrary {
  const cache = new Map<string, Baked>();
  const onSimplified: ((b: Baked) => void)[] = [];
  const lighten = async (b: Baked): Promise<void> => {
    await MeshoptSimplifier.ready;
    if (b.solid) {
      b.mid = shareAttributes(b.solid, simplified(b.solid, 0.5, 0.0025));
      b.far = shareAttributes(b.solid, simplified(b.solid, 0.12, 0.03)); // what survives at a few dozen pixels
    }
    for (const f of onSimplified) f(b);
    for (const k of b.kids) await lighten(k);
  };
  const jobs: Promise<void>[] = [];
  const get = (name: string): Baked => {
    let b = cache.get(name);
    if (!b) {
      const src = gltf?.scene.getObjectByName(name);
      if (!src) console.warn(`[world] props.glb has no node "${name}", using a placeholder`);
      const node = src ?? placeholderProp(name);
      node.updateMatrix();
      cache.set(name, (b = bake(node, name, new THREE.Matrix4())));
      jobs.push(lighten(b));
    }
    return b;
  };
  if (gltf) for (const c of gltf.scene.children) if (c.name) get(c.name);
  return { get, onSimplified, ready: Promise.all(jobs).then(() => undefined) };
}

// ---------------------------------------------------------------- instances

/** One copy of a model. `m` is the row-major 3 x 4 matrix without the show/hide scale. */
export class Inst {
  m = new Float32Array(12);
  x = 0; y = 0; z = 0; radius = 1;
  /** 0 = not drawn; also the pop-in animation, with `squash` stretching it upwards */
  scale = 1; squash = 1;
  glow = 1; highlight = 0; phase = 0; /** 0 = clean .. 1 = black with soot */ soot = 0;
  constructor(readonly batch: Batch) {}
  set(mat: THREE.Matrix4): this {
    const e = mat.elements;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) this.m[r * 4 + c] = e[c * 4 + r];
    this.x = e[12]; this.y = e[13]; this.z = e[14];
    const s = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
    this.radius = this.batch.reach * s;
    this.batch.dirty = true;
    return this;
  }
  touch(): void { this.batch.dirty = true; }
}

export interface BatchOptions { cast?: boolean; receive?: boolean; cap?: number; /** too small for contact shade in the wide view */ tiny?: boolean }

/** Shared vertices are shaded once instead of once per triangle; three's code-made shapes repeat them. */
const weld = (g: THREE.BufferGeometry): THREE.BufferGeometry => mergeVertices(g, 1e-4);

export class Batch {
  readonly list = new Set<Inst>();
  dirty = true;
  readonly reach: number;
  private cap = 0;
  private buf!: THREE.InstancedInterleavedBuffer;
  private near: THREE.Mesh | null = null; private mid: THREE.Mesh | null = null; private far: THREE.Mesh | null = null; private clear: THREE.Mesh | null = null;
  private lod = -1;
  constructor(private group: THREE.Object3D, readonly baked: Baked, private opts: BatchOptions = {}) {
    const b = baked.box;
    this.reach = Math.hypot(Math.max(-b.min.x, b.max.x), Math.max(-b.min.y, b.max.y), Math.max(-b.min.z, b.max.z));
    this.grow(opts.cap ?? 16);
  }
  /** (Re)creates meshes; needed when more room is wanted or simplified geometry has arrived. */
  private grow(cap: number): void {
    this.cap = cap;
    this.drop();
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * FLOATS), FLOATS, 1);
    this.buf.setUsage(THREE.DynamicDrawUsage);
    const make = (g: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => {
      const ig = new THREE.InstancedBufferGeometry();
      for (const k of Object.keys(g.attributes)) ig.setAttribute(k, g.getAttribute(k));
      ig.setIndex(g.index);
      ['iA', 'iB', 'iC', 'iE'].forEach((n, i) => ig.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
      ig.instanceCount = 0;
      const m = new THREE.Mesh(ig, mat);
      m.name = this.baked.name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false;
      this.group.add(m);
      return m;
    };
    const { solid: s, mid, far, glass: gl } = this.baked, cast = this.opts.cast !== false, receive = this.opts.receive !== false;
    if (s) {
      this.near = make(s, toyMaterial());
      this.near.receiveShadow = receive; this.near.castShadow = cast && !far;
      if (mid) { this.mid = make(mid, toyMaterial()); this.mid.receiveShadow = receive; this.mid.castShadow = false; }
      if (far) { this.far = make(far, toyMaterial()); this.far.receiveShadow = receive; this.far.castShadow = cast; }
    }
    if (gl) { this.clear = make(gl, toyGlass()); this.clear.renderOrder = 2; }
    this.lod = -1; this.dirty = true;
  }
  rebuild(): void { this.grow(this.cap); }
  private drop(): void {
    for (const m of [this.near, this.mid, this.far, this.clear]) if (m) { m.removeFromParent(); m.geometry.dispose(); }
    this.near = this.mid = this.far = this.clear = null;
  }
  add(mat: THREE.Matrix4): Inst { const i = new Inst(this); this.list.add(i); return i.set(mat); }
  remove(i: Inst): void { if (this.list.delete(i)) this.dirty = true; }
  /** Writes the visible copies. `planes` = view frustum. */
  flush(planes: THREE.Plane[], lod: 0 | 1 | 2, moved: boolean): void {
    if (lod !== this.lod) {
      this.lod = lod;
      if (this.far && this.near) {
        // the light version always serves the sun and the contact-shade pass, the full one only the picture itself
        this.near.layers.set(DETAIL); this.mid?.layers.set(DETAIL); this.far.layers.set(PROXY);
        if (lod === 2) this.far.layers.enable(DETAIL);
      }
      if (this.opts.tiny && lod === 2) this.far?.layers.set(DETAIL);
      this.dirty = true;
    }
    if (!this.dirty && !moved) return;
    this.dirty = false;
    if (this.list.size > this.cap) { this.grow(Math.max(this.cap * 2, this.list.size + 8)); this.flush(planes, lod, true); return; }
    const a = this.buf.array as Float32Array;
    let n = 0;
    next: for (const i of this.list) {
      if (i.scale < 0.004) continue;
      for (const p of planes) if (p.normal.x * i.x + p.normal.y * i.y + p.normal.z * i.z + p.constant < -(i.radius + 2.5)) continue next; // 2.5: shadows reaching into view
      const o = n * FLOATS, m = i.m, s = i.scale, sy = s * i.squash;
      for (let r = 0; r < 12; r += 4) { a[o + r] = m[r] * s; a[o + r + 1] = m[r + 1] * sy; a[o + r + 2] = m[r + 2] * s; a[o + r + 3] = m[r + 3]; }
      a[o + 12] = i.glow; a[o + 13] = i.highlight; a[o + 14] = i.phase; a[o + 15] = i.soot;
      n++;
    }
    this.buf.needsUpdate = true;
    for (const m of [this.near, this.mid, this.far, this.clear]) if (m) { (m.geometry as THREE.InstancedBufferGeometry).instanceCount = n; m.visible = n > 0; }
    if (this.far && this.near) { if (lod !== 0 && (this.mid || lod === 2)) this.near.visible = false; if (this.mid && lod !== 1) this.mid.visible = false; }
  }
  dispose(): void { this.drop(); this.list.clear(); }
}

/** All batches of the world, by model name. */
export class Toys {
  readonly group = new THREE.Group();
  private batches = new Map<string, Batch>();
  private planes: THREE.Plane[] = [];
  private frustum = new THREE.Frustum(); private pv = new THREE.Matrix4(); private last = new THREE.Matrix4();
  private lod: 0 | 1 | 2 = 1;
  constructor(readonly lib: PropLibrary) {
    this.group.name = 'toys';
    lib.onSimplified.push((b) => this.batches.get(b.name)?.rebuild());
  }
  batch(b: Baked, opts?: BatchOptions): Batch {
    let x = this.batches.get(b.name);
    if (!x) this.batches.set(b.name, (x = new Batch(this.group, b, opts)));
    return x;
  }
  /** For geometry made in code. `far` = a light version for shadows, contact shade and the wide view. */
  custom(name: string, solidGeo: THREE.BufferGeometry, opts?: BatchOptions, far: THREE.BufferGeometry | null = null): Batch {
    const g = weld(solidGeo);
    g.computeBoundingBox();
    return this.batch({ name, solid: g, mid: null, far: far && weld(far), glass: null, box: g.boundingBox!, local: new THREE.Matrix4(), kids: [] }, opts);
  }
  drop(name: string): void { this.batches.get(name)?.dispose(); this.batches.delete(name); }
  add(prop: string, mat: THREE.Matrix4): Inst { return this.batch(this.lib.get(prop)).add(mat); }
  update(camera: THREE.PerspectiveCamera, dist: number): void {
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    camera.layers.enable(DETAIL);
    const moved = !this.pv.equals(this.last);
    if (moved) { this.last.copy(this.pv); this.frustum.setFromProjectionMatrix(this.pv, camera.coordinateSystem); this.planes = this.frustum.planes.slice(0, 4); }
    // pixels per unit fall with distance; a little hysteresis so the switch never flips back and forth
    const l = this.lod;
    this.lod = dist > (l === 2 ? 66 : 72) ? 2 : dist > (l > 0 ? 31 : 35) ? 1 : 0;
    for (const b of this.batches.values()) b.flush(this.planes, this.lod, moved);
  }
  dispose(): void { for (const b of this.batches.values()) b.dispose(); this.batches.clear(); this.group.removeFromParent(); }
}
export type { Piece };
