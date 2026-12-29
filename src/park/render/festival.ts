/**
 * What comes and goes in the park: rain, snow and umbrellas, ducks on the loose, the parade and the fireworks, and the marks of guests who came for a happening.
 * Only reads the state. Rain and snow are moved by the graphics card; the rest are copies of small models made here.
 */
import * as THREE from 'three/webgpu';
import { attribute, cos, float, mix, mod, positionLocal, sin, uniform, vec3, vec4 } from 'three/tsl';
import { P } from '../../palette';
import { rbox } from '../../geo';
import { Maker, RAINBOW, disc, duck, mat } from '../../render/prize-models';
import { U, bakePieces, type Batch, type Inst, type Piece, type Toys } from '../../render/world-toy';
import { paradeAt, seasonOf, weatherOf } from '../core/days';
import { TICKS_PER_SECOND, type ParkPerson, type ParkState } from '../core/types';

export interface Festival {
  /** once per frame, before the copies are drawn */ update(s: ParkState, real: number, dt: number, alpha: number, camera: THREE.PerspectiveCamera): void;
  /** the duck under the finger */ duckAt(ray: THREE.Ray): number | null;
  /** 0..1, how dark the clouds are */ readonly gloom: number;
  dispose(): void;
}
const flatten = (g: THREE.Object3D): THREE.BufferGeometry => {
  const all: Piece[] = []; g.updateMatrixWorld(true);
  g.traverse((o) => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; all.push({ geo: o.geometry, matrix: o.matrixWorld.clone(), color: m.color, rough: m.roughness, fx: [m.name.startsWith('glow_') ? 1 : 0, 0, 0, 0] }); } });
  return bakePieces(all);
};
const cyl = (r: number, h: number, r2 = r, n = 16): THREE.BufferGeometry => new THREE.CylinderGeometry(r2, r, h, n);

/** a cart of the parade with skirts, wheels and little lamps */
function cart(name: string, c: number, c2: number): Maker {
  const m = new Maker(name); m.add(rbox(1.7, 0.6, 2.7, 0.16), mat(c), [0, 0.18, 0]).add(rbox(1.8, 0.12, 2.8, 0.05), mat(c2), [0, 0.74, 0]);
  for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) m.ball(0.17, mat(i % 2 ? P.white : c2), [s * 0.87, 0.66, -1.1 + i * 0.55], [0.4, 1, 1]); for (const z of [-0.85, 0.85]) m.add(cyl(0.27, 0.12).rotateZ(Math.PI / 2), mat(P.navy), [s * 0.84, 0.27, z]).add(cyl(0.13, 0.15).rotateZ(Math.PI / 2), mat(P.yellow), [s * 0.84, 0.27, z]); }
  for (const x of [-0.75, 0.75]) for (const z of [-1.28, 1.28]) m.ball(0.1, mat(P.yellow, { glow: true }), [x, 0.94, z]);
  return m;
}
function floats(): THREE.BufferGeometry[] {
  const a = cart('a', P.blue, P.sky), d = duck('d', 1.15); d.position.y = 0.55; a.g.add(d);
  const b = cart('b', P.pink, P.white); // a birthday cake with three floors
  b.lathe(disc(0.78, 0.5, 0.1), mat(P.cream), [0, 0.8, 0]).lathe(disc(0.58, 0.45, 0.1), mat(P.pink), [0, 1.28, 0]).lathe(disc(0.38, 0.4, 0.1), mat(P.cream), [0, 1.71, 0]);
  for (let i = 0; i < 10; i++) { const q = i * 0.628; b.ball(0.12, mat(P.coral), [Math.cos(q) * 0.74, 1.3, Math.sin(q) * 0.74]).ball(0.09, mat(P.yellow), [Math.cos(q) * 0.55, 1.73, Math.sin(q) * 0.55]); }
  for (let i = 0; i < 5; i++) { const q = i * 1.257; b.add(cyl(0.035, 0.32), mat(RAINBOW[i]), [Math.cos(q) * 0.22, 2.24, Math.sin(q) * 0.22]).ball(0.07, mat(P.orange, { glow: true }), [Math.cos(q) * 0.22, 2.46, Math.sin(q) * 0.22], [1, 1.5, 1]); }
  const c = cart('c', P.purple, P.lilac); // drum, trumpet and a rainbow
  RAINBOW.forEach((v, i) => c.add(new THREE.TorusGeometry(0.8 - i * 0.085, 0.048, 10, 32, Math.PI), mat(v), [0, 0.8, -0.6]));
  c.add(cyl(0.5, 0.56, 0.5, 28), mat(P.red), [0, 1.1, 0.5]).add(cyl(0.54, 0.08, 0.54, 28), mat(P.yellow), [0, 0.84, 0.5]).add(cyl(0.54, 0.08, 0.54, 28), mat(P.yellow), [0, 1.38, 0.5]).add(cyl(0.47, 0.06, 0.47, 28), mat(P.white), [0, 1.42, 0.5]);
  for (const s of [-1, 1]) c.add(cyl(0.035, 0.6), mat(P.wood), [s * 0.2, 1.62, 0.5], [0, 0, s * 0.9]).ball(0.07, mat(P.cream), [s * 0.42, 1.8, 0.5]);
  // a bunch of balloons walks between the carts, on a little wagon
  const e = new Maker('e'); e.add(rbox(0.8, 0.3, 0.8, 0.1), mat(P.teal), [0, 0.15, 0]); for (let i = 0; i < 7; i++) { const q = i * 0.9, r = i ? 0.34 : 0; e.ball(0.27, mat(RAINBOW[i % 6], { rough: 0.3 }), [Math.cos(q) * r, 2 + (i % 3) * 0.28, Math.sin(q) * r], [1, 1.15, 1]).add(cyl(0.012, 1.6, 0.012, 5), mat(P.grey), [Math.cos(q) * r * 0.5, 1.2, Math.sin(q) * r * 0.5]); }
  return [a.g, b.g, c.g, e.g].map(flatten);
}
/** which model walks how far behind the front */
const TRAIN: [number, number][] = [[3, 0.6], [0, 3], [3, 5], [1, 7.4], [3, 9.4], [2, 11.8]];
const SHOTS = [P.coral, P.yellow, P.sky, P.pink, 0x9be88a, P.lilac], SPARKS = 170, FLAKES = 2600, TALL = 24;

export function buildFestival(toys: Toys, group: THREE.Group, o: { still?: boolean; headOf?(id: number, out: THREE.Vector3): boolean; /** a rocket opens */ bang?(x: number, z: number): void }): Festival {
  const m4 = new THREE.Matrix4(), rot = new THREE.Matrix4(), v = new THREE.Vector3(), at = { x: 0, z: 0, yaw: 0 };
  const hide = (i: Inst): void => { if (i.scale) { i.scale = 0; i.touch(); } };
  /** as many copies as are needed now; the rest are hidden */
  const pool = (batch: Batch): { next(): Inst; done(): void } => { const all: Inst[] = []; let n = 0; return { next() { const i = all[n] ?? (all[n] = batch.add(m4.identity())); n++; i.scale = 1; return i; }, done() { for (let k = n; k < all.length; k++) hide(all[k]); n = 0; } }; };

  // ---- rain and snow round the point the camera looks at
  const uAt = uniform(new THREE.Vector2()), uFall = uniform(0), uSnow = uniform(0), uMuch = uniform(0), /** how wide it falls: what the camera sees */ uBox = uniform(46), geo = new THREE.InstancedBufferGeometry(), drop = new THREE.OctahedronGeometry(0.5);
  geo.setAttribute('position', drop.getAttribute('position')); geo.setAttribute('normal', drop.getAttribute('normal')); geo.instanceCount = FLAKES;
  const seeds = new Float32Array(FLAKES * 4); for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random(); geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  const wet = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), q = attribute('seed', 'vec4') as any, pos = positionLocal as any;
  const size = mix(vec3(0.028, 0.75, 0.028), vec3(0.13, 0.13, 0.13), uSnow as any) as any, sway = (sin(uFall.mul(0.35).add(q.w.mul(40)) as any) as any).mul(uSnow).mul(0.7), here = q.w.lessThan(uMuch).select(float(1), float(0));
  const wrap = (s: any, c: any): any => mod(s.mul(uBox).sub(c), uBox).add(c).sub((uBox as any).mul(0.5));
  wet.positionNode = pos.mul(size).mul(here).mul((uBox as any).div(60).max(0.8)).add(vec3(wrap(q.x, uAt.x).add(sway), mod(q.y.mul(TALL).sub(uFall.mul(q.z.mul(0.35).add(0.8))), TALL), wrap(q.z, uAt.y).add((cos(uFall.mul(0.3).add(q.x.mul(30)) as any) as any).mul(uSnow).mul(0.6)))) as any;
  wet.colorNode = mix(vec4(0.72, 0.87, 1, 0.5), vec4(1, 1, 1, 0.92), uSnow as any);
  const sky = new THREE.Mesh(geo, wet); sky.frustumCulled = false; sky.visible = false; sky.renderOrder = 7; group.add(sky);
  let gloom = 0, much = 0;

  // ---- umbrellas in four colours, and what guests wear over their heads
  const umbrella = (c: number, c2: number): THREE.BufferGeometry => {
    const m = new Maker('u'); for (let i = 0; i < 8; i++) m.add(new THREE.SphereGeometry(0.62, 5, 8, (i * Math.PI) / 4, Math.PI / 4, 0, Math.PI / 2.6), mat(i % 2 ? c : c2), [0, -0.36, 0], [0, 0, 0], [1, 0.9, 1]).add(new THREE.SphereGeometry(0.6, 5, 8, (i * Math.PI) / 4, Math.PI / 4, 0, Math.PI / 2.6).scale(-1, 1, 1), mat(c2), [0, -0.37, 0], [0, 0, 0], [1, 0.9, 1]);
    return flatten(m.add(cyl(0.022, 0.95, 0.022, 8), mat(P.wood), [0, -0.3, 0]).ball(0.045, mat(P.yellow), [0, 0.22, 0]).g);
  };
  const umbrellas = ([[P.red, P.cream], [P.blue, P.sky], [P.yellow, P.white], [P.purple, P.pink]] as const).map(([a, b], i) => pool(toys.custom(`fx_umbrella${i}`, umbrella(a, b), { cap: 40 })));
  const marks = {
    trip: (() => { const m = new Maker('t'); m.add(cyl(0.02, 0.5, 0.02, 6), mat(P.white), [0, 0.2, 0]).add(rbox(0.4, 0.25, 0.03, 0.012, 2), mat(P.orange), [0.21, 0.2, 0]).ball(0.035, mat(P.yellow), [0, 0.46, 0]); return m; })(),
    birthday: (() => { const m = new Maker('b'); m.add(new THREE.ConeGeometry(0.16, 0.38, 18), mat(P.pink), [0, 0.12, 0]).ball(0.06, mat(P.yellow), [0, 0.32, 0]); for (let i = 0; i < 6; i++) m.ball(0.026, mat(P.white), [Math.cos(i * 1.05) * 0.1, 0.02 + i * 0.035, Math.sin(i * 1.05) * 0.1]); return m; })(),
    star: (() => { const m = new Maker('s'), k = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5, r = i % 2 ? 0.14 : 0.32; k[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); } k.closePath(); m.add(new THREE.ExtrudeGeometry(k, { depth: 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), mat(P.yellow, { glow: true }), [0, 0.36, -0.035]); return m; })(),
  };
  const worn = { trip: pool(toys.custom('fx_trip', flatten(marks.trip.g), { cap: 40 })), birthday: pool(toys.custom('fx_birthday', flatten(marks.birthday.g), { cap: 12 })), star: pool(toys.custom('fx_famous', flatten(marks.star.g), { cap: 2 })) };

  // ---- ducks, floats, sparks
  const ducks = pool(toys.custom('fx_duck', flatten((() => { const d = new Maker('k'), y = mat(P.yellow, { rough: 0.35 }); d.ball(0.42, y, [0, 0.34, -0.03], [0.92, 0.76, 1.08]).ball(0.18, y, [0, 0.5, -0.42], [0.9, 0.75, 1]).ball(0.29, y, [0, 0.82, 0.16]).ball(0.14, mat(P.orange), [0, 0.78, 0.43], [1.1, 0.42, 1]); for (const s of [-1, 1]) d.ball(0.2, y, [s * 0.36, 0.38, -0.06], [0.42, 0.7, 1.1]).ball(0.045, mat(P.navy), [s * 0.12, 0.9, 0.41]).add(rbox(0.17, 0.05, 0.24, 0.02, 2), mat(P.orange), [s * 0.17, 0, 0.1]); return d.g; })()), { cap: 12 }));
  const carts = floats().map((g, i) => pool(toys.custom(`fx_float${i}`, g, { cap: 4 })));
  const spark = SHOTS.map((c, i) => toys.custom(`fx_spark${i}`, bakePieces([{ geo: new THREE.OctahedronGeometry(0.16), color: new THREE.Color(c), rough: 0.5, fx: [1, 0, 0, 0] }]), { cast: false, receive: false, cap: SPARKS }));
  const sparks = spark.map((b) => Array.from({ length: SPARKS }, () => { const inst = b.add(m4.identity()); inst.scale = 0; return { inst, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 9, life: 1, size: 1 }; })), nextSpark = SHOTS.map(() => 0);
  const rockets: { x: number; y: number; z: number; top: number; c: number }[] = []; let toShot = 0, flying = false;
  const shoot = (c: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void => { Object.assign(sparks[c][nextSpark[c]++ % SPARKS], { x, y, z, vx, vy, vz, t: 0, life, size }); flying = true; };
  const open = (r: (typeof rockets)[number]): void => {
    const n = 56, ring = Math.random() < 0.25, v0 = 9 + Math.random() * 5, c2 = (r.c + 2) % SHOTS.length;
    for (let i = 0; i < n; i++) { const h = ring ? 0 : 1 - (2 * (i + 0.5)) / n, k = Math.sqrt(1 - h * h), a = i * 2.4; shoot(i % 4 ? r.c : c2, r.x, r.y, r.z, Math.cos(a) * k * v0, h * v0 + 1.2, Math.sin(a) * k * v0, 1.7 + Math.random() * 0.8, 3); }
    o.bang?.(r.x, r.z);
  };
  let show: { id: number; x: number; z: number }[] = [];

  return {
    get gloom() { return gloom; },
    update(s, real, dt, alpha, camera) {
      const w = weatherOf(s), season = seasonOf(s), falls = w === 'rain' || w === 'snow', e = camera.matrixWorld.elements, ease = 1 - Math.exp(-dt * 1.2), far = e[13] / Math.max(0.2, e[9]);
      // ---- sky and ground
      gloom += ((w === 'rain' ? 1 : w === 'snow' ? 0.45 : 0) - gloom) * ease; if (o.still && dt === 0) gloom = falls ? 1 : 0;
      much += ((falls ? 1 : 0) - much) * (1 - Math.exp(-dt * 0.8));
      U.snow.value += ((season === 'winter' ? 1 : 0) - U.snow.value) * ease; U.autumn.value += ((season === 'autumn' ? 1 : 0) - U.autumn.value) * ease;
      if (falls) uSnow.value = w === 'snow' ? 1 : 0;
      sky.visible = much > 0.02;
      if (sky.visible) { uMuch.value = much * (o.still ? 0.3 : 1); if (!o.still) uFall.value += dt * (uSnow.value ? 1.7 : 17); const to = e[13] > 22 ? far : 10; uBox.value = Math.min(120, Math.max(36, to * 0.85)); (uAt.value as THREE.Vector2).set(e[12] - e[8] * to, e[14] - e[10] * to); } // from the front car it falls all round

      // ---- over people's heads
      const wetNow = w === 'rain' && o.headOf, guests = !!s.fun?.now;
      if (o.headOf) for (const p of s.people as ParkPerson[]) {
        if (!(wetNow || guests && p.guest) || p.seat !== null || p.activity === 'toilet' || !o.headOf(p.id, v)) continue;
        if (wetNow && p.role !== 'entertainer') { const i = umbrellas[p.id % 4].next(); i.set(m4.makeRotationY(p.yaw + p.id).setPosition(v.x, v.y + 0.12, v.z)); }
        else if (p.guest && p.guest !== 'ducks') worn[p.guest].next().set(m4.makeRotationY(p.guest === 'star' ? real * 2 : p.yaw).setPosition(v.x, v.y - (p.guest === 'birthday' ? 0.12 : 0.05) + (p.guest === 'star' ? Math.sin(real * 3) * 0.05 : 0), v.z));
      }
      for (const u of umbrellas) u.done(); for (const k of [worn.trip, worn.birthday, worn.star]) k.done();

      // ---- ducks waddle round their place
      show = [];
      for (const d of s.fun?.now?.ducks ?? []) {
        const a = o.still ? d.id : real * (0.7 + (d.id % 3) * 0.12) + d.id * 1.7, r = 0.55, x = d.x + Math.sin(a) * r, z = d.z + Math.cos(a) * r, hop = o.still ? 0 : Math.abs(Math.sin(real * 7 + d.id));
        show.push({ id: d.id, x, z }); const i = ducks.next(); i.scale = 1.5; i.set(m4.makeRotationY(a + Math.PI / 2).multiply(rot.makeRotationZ(o.still ? 0 : Math.sin(real * 7 + d.id) * 0.16)).setPosition(x, hop * 0.14, z));
      }
      ducks.done();

      // ---- the parade
      const party = s.fun?.party, t = party ? (s.tick - 1 + alpha - party.since) / TICKS_PER_SECOND : 0;
      if (party?.what === 'parade') for (const [k, back] of TRAIN) if (paradeAt(party, t, back, at)) {
        // turns softly at corners: looks at the place a little ahead
        const x = at.x, z = at.z, y0 = at.yaw; let yaw = y0; if (paradeAt(party, t, back - 1, at)) yaw = Math.atan2(at.x - x, at.z - z) || y0;
        carts[k].next().set(m4.makeRotationY(yaw).multiply(rot.makeRotationZ(o.still ? 0 : Math.sin(t * 5 + back) * 0.025)).setPosition(x, o.still ? 0 : Math.abs(Math.sin(t * 4 + back)) * 0.06, z));
        if (!o.still && Math.random() < dt * 3) shoot(Math.floor(Math.random() * 6), x, 2.6, z, (Math.random() - 0.5) * 2, 2.5, (Math.random() - 0.5) * 2, 1, 0.55);
      }
      for (const c of carts) c.done();

      // ---- the fireworks: up from behind the park, and open over it
      if (party?.what === 'fireworks' && dt > 0 && t < (party.until - party.since) / TICKS_PER_SECOND - 3) {
        toShot -= dt; const last = t > (party.until - party.since) / TICKS_PER_SECOND - 9;
        if (toShot <= 0) { toShot = (last ? 0.22 : 0.55) + Math.random() * 0.4; const A = s.map.area; rockets.push({ x: A.x + A.w * (0.12 + Math.random() * 0.76), y: 0.5, z: A.z + A.d * (0.05 + Math.random() * 0.4), top: 12 + Math.random() * 7, c: Math.floor(Math.random() * SHOTS.length) }); }
      }
      for (let i = rockets.length - 1; i >= 0; i--) { const r = rockets[i]; r.y += dt * 15; shoot(1, r.x, r.y, r.z, (Math.random() - 0.5) * 0.6, -1, (Math.random() - 0.5) * 0.6, 0.5, 1.3); if (r.y >= r.top) { rockets.splice(i, 1); open(r); } }
      if (flying) { flying = false; for (const list of sparks) for (const p of list) {
        if (p.t >= p.life) continue; p.t += dt; const f = Math.exp(-dt * 1.5); p.vx *= f; p.vz *= f; p.vy = p.vy * f - 2.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const k = p.t / p.life;
        p.inst.set(m4.makeTranslation(p.x, p.y, p.z)); p.inst.glow = 2.2; p.inst.scale = k >= 1 ? 0 : p.size * (1 - k * k); if (k < 1) flying = true;
      } }
    },
    duckAt(ray) { let best: number | null = null, near = Infinity; for (const d of show) { v.set(d.x, 0.55, d.z); if (ray.distanceToPoint(v) > 1.15) continue; const l = v.distanceTo(ray.origin); if (l < near) { near = l; best = d.id; } } return best; },
    dispose() { geo.dispose(); drop.dispose(); wet.dispose(); sky.removeFromParent(); },
  };
}
