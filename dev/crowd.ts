/**
 * Crowd test page. Options in the address:
 *   n=200            people
 *   view=near|middle|far   camera        cam=x,y,z,width,yaw,pitch  exact camera
 *   q=high|medium|low, webgl, evening, level=near|mid|far|tiny (force one), nobubbles
 *   looks=a,b        only these looks    extras   some are urgent, cured, tired or sooty    lineup   everybody once, side by side
 *   compare[=clip]   rows of [original SkinnedMesh, near, mid, far, tiny] at one pose; at=seconds, mood=happy|sad, one=look
 *   sim[=rate]       real simulation in the real building, that many patients a minute (default 60); from=seconds to run beforehand
 *   park             the people of the fun park: some carry things, some are dizzy, 48 are on five small stand-in rides (park=norides: nobody)
 *   wear=party|pirate|wizard|hero|crown   the clothes that points open
 *   still            stop the clock after two seconds
 * window.__crowdBench({ n, quality, view, rounds }) measures with and without people at 1920 x 1080.
 */
import * as THREE from 'three/webgpu';
import { checker, mix, positionWorld, vec3 } from 'three/tsl';
import { buildCamera } from '../src/camera';
import { buildLighting } from '../src/lighting';
import { loadGlb, prepare } from '../src/loader';
import type { Shot } from '../src/layout';
import { buildPipeline, type Quality } from '../src/pipeline';
import { TICKS_PER_SECOND, type Clip, type Look, type Mood, type Person, type StaffRole } from '../src/core/types';
import { createSim, demoLayout } from '../src/core/index';
import { buildWorld } from '../src/render/world';
import { loadCrowd, rideToWorld, PARK_LOOKS, type CrowdLook, type CrowdPerson, type Level, type PoseOf } from '../src/render/crowd';
import { seatPose, newPose } from '../src/park/core/motion';
import { ATTRACTIONS } from '../src/park/core/catalog';
import type { Carry, RideType } from '../src/park/core/types';
import { buildBubbles, HOSPITAL_THOUGHTS, PARK_THOUGHTS, type AnyThought } from '../src/render/bubbles';
import type { Outfit } from '../src/prizes';
import { P } from '../src/palette';
import { rng } from '../src/geo';

const q = new URLSearchParams(location.search);
const ALL: Look[] = ['doctor', 'nurse', 'receptionist', 'handyman', 'vip', 'patient_balloon', 'patient_spaghetti', 'patient_rainbow', 'patient_ice', 'patient_robot', 'patient_flower', 'patient_bunny', 'patient_spots', 'patient_nose', 'patient_magnet', 'patient_cloud', 'patient_jam'];
const PARK = q.has('park'), PEOPLE: CrowdLook[] = ['visitor_boy', 'visitor_girl', 'visitor_dad', 'visitor_grandma'];
type Body = Omit<Person, 'look' | 'activity' | 'thought' | 'kind'> & CrowdPerson & { role: StaffRole | null; thought: AnyThought | null };
const LOOKS = (q.get('looks')?.split(',') as CrowdLook[] | undefined) ?? (PARK ? (q.has('lineup') ? [...PARK_LOOKS] : [...PEOPLE, ...PEOPLE, ...PEOPLE, ...PEOPLE, 'cleaner', 'mascot', 'handyman']) : ALL), EXTRAS = q.has('extras'), LINEUP = q.has('lineup');
const VIEWS: Record<string, Shot> = {
  near: { target: [0, 0.9, 0], width: 7, height: 4, yaw: 28, pitch: 27 },
  middle: { target: [0, 0.6, 0], width: 16, height: 9, yaw: 35, pitch: 32 },
  far: { target: [0, 0, 0], width: 34, height: 21, yaw: 42, pitch: 38 },
};
const COMPARE = q.has('compare'), SIM = q.has('sim'), HX = 15, HZ = 11;

// ------------------------------------------------------------------ fake hospital life
interface Fake { p: Body; tx: number; tz: number; wait: number; v: number }
const r = rng(11), THOUGHTS = PARK ? PARK_THOUGHTS : HOSPITAL_THOUGHTS;
let nextId = 1;
const CARRY: (Carry | null)[] = ['popcorn', null, 'ice_cream', null, 'lemonade', 'balloon', null];
function born(look: CrowdLook, x: number, z: number): Fake {
  if (PARK) { const f = park(look, x, z); return f; }
  const staff = !look.startsWith('patient') && look !== 'vip', extra = EXTRAS ? nextId % 3 : 0, yaw = r() * 6.28, m = r(), mood: Mood = m < 0.4 ? 'happy' : m < 0.65 ? 'sad' : 'neutral';
  return { p: { id: nextId++, kind: staff ? 'staff' : look === 'vip' ? 'vip' : 'patient', role: staff ? (look as StaffRole) : null, look, x, y: 0, z, yaw, px: x, py: 0, pz: z, pyaw: yaw, clip: 'Idle', mood, thought: r() < 0.6 ? THOUGHTS[Math.floor(r() * THOUGHTS.length)] : null, activity: 'idle', roomId: null, deskId: null, stage: !staff && extra === 1 ? 'done' : null, patience: 1, skill: 1, learned: 0, energy: staff && extra ? 0.05 : 1, urgent: !staff && extra === 2, sooty: EXTRAS && nextId % 4 === 0 }, tx: x, tz: z, wait: r() * 4, v: 1 + r() * 0.8 };
}
function park(look: CrowdLook, x: number, z: number): Fake {
  const guest = look.startsWith('visitor'), id = nextId++, yaw = r() * 6.28, m = r(), dizzy = guest && id % 11 === 5;
  const p = { id, kind: guest ? 'visitor' : 'staff', look, x, y: 0, z, yaw, px: x, py: 0, pz: z, pyaw: yaw, clip: 'Idle', mood: m < 0.5 ? 'happy' : m < 0.65 ? 'sad' : 'neutral', thought: r() < 0.6 ? THOUGHTS[Math.floor(r() * THOUGHTS.length)] : null,
    activity: dizzy ? 'dizzy' : look === 'cleaner' ? 'sweeping' : 'idle', seat: null, attractionId: null, visitor: guest ? { carry: dizzy ? null : CARRY[id % 7], nausea: 0 } : null } as unknown as Body;
  return { p, tx: x, tz: z, wait: r() * 4, v: 1 + r() * 0.8 };
}
// five rides without models, running all the time
const RIDES: [RideType, number, number, number][] = [['carousel', -9, -5, 0], ['ferris_wheel', 0, -9, 0], ['teacups', 9, -5, 1], ['pirate_ship', -8, 6, 0], ['bumper_cars', 8, 6, 2]], spot = newPose();
const rideAt = (t: number): PoseOf => (p, out) => { const [type, x, z, rot] = RIDES[p.attractionId!], n = ATTRACTIONS[type].time; seatPose(type, p.seat!, t % (n + 3), n, spot); return rideToWorld(spot, x, z, rot, out); };
function board(all: Fake[]): Fake[] {
  if (!PARK || q.get('park') === 'norides' || q.has('lineup')) return all;
  let k = 0; RIDES.forEach(([type], id) => { for (let s = 0; s < Math.min(10, ATTRACTIONS[type].seats); s++) { while (all[k] && !all[k].p.visitor) k++; const f = all[k++]; if (!f) return; Object.assign(f.p, { attractionId: id, seat: s, activity: 'riding', clip: 'Sit_Chair_Idle' }); f.p.visitor!.carry = null; f.wait = 1e9; } });
  return all;
}
function crowdOf(n: number): Fake[] {
  return board(Array.from({ length: n }, (_, i) => born(LOOKS[i % LOOKS.length], (r() * 2 - 1) * HX, (r() * 2 - 1) * HZ)));
}
function tick(all: Fake[]): void {
  const dt = 1 / TICKS_PER_SECOND;
  for (const f of all) {
    const p = f.p; p.px = p.x; p.py = p.y; p.pz = p.z; p.pyaw = p.yaw;
    if (f.wait > 0) {
      f.wait -= dt;
      if (f.wait <= 0) { f.tx = Math.max(-HX, Math.min(HX, p.x + (r() * 2 - 1) * 8)); f.tz = Math.max(-HZ, Math.min(HZ, p.z + (r() * 2 - 1) * 8)); p.clip = 'Walking_A'; if (p.look === 'cleaner') p.activity = r() < 0.5 ? 'sweeping' : 'walking'; if (r() < 0.2) p.mood = (['happy', 'neutral', 'sad'] as const)[Math.floor(r() * 3)]; }
      continue;
    }
    const dx = f.tx - p.x, dz = f.tz - p.z, d = Math.hypot(dx, dz), s = Math.min(d, f.v * dt);
    if (d < 0.02) { f.wait = 1 + r() * 7; const c = r(); if (p.visitor?.carry && p.visitor.carry !== 'balloon') p.activity = r() < 0.6 ? 'eating' : 'idle'; p.clip = PARK && c < 0.85 ? 'Idle' : c < 0.55 ? 'Idle' : c < 0.7 ? 'Interact' : c < 0.85 ? 'Use_Item' : 'Sit_Chair_Idle'; continue; }
    p.x += (dx / d) * s; p.z += (dz / d) * s;
    let turn = Math.atan2(dx, dz) - p.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    p.yaw += Math.max(-0.7, Math.min(0.7, turn));
  }
}

declare global { interface Window { __crowdBench(o?: { n?: number; quality?: Quality; view?: string; rounds?: number; frames?: number; bubbles?: boolean }): Promise<unknown>; __crowd: any } }

async function start(): Promise<void> {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL: q.has('webgl') });
  await renderer.init();
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene(), light = buildLighting(scene, renderer, { follow: !COMPARE });
  light.setEvening(q.has('evening'), true);
  light.key.shadow.autoUpdate = false;
  const rig = buildCamera(canvas, SIM ? { yaw: null } : {});

  const tiles = new THREE.MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 }), a = new THREE.Color(P.sky), b = new THREE.Color(P.white);
  tiles.colorNode = mix(vec3(a.r, a.g, a.b), vec3(b.r, b.g, b.b), (checker(positionWorld.xz.mul(0.25)) as any).mul(0.7).add(0.15));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2 + 6, HZ * 2 + 6).rotateX(-Math.PI / 2), tiles); floor.receiveShadow = true; if (!SIM) scene.add(floor);
  const sim = SIM ? createSim({ seed: 3 }) : null;
  if (sim) { demoLayout(sim); sim.do({ type: 'setArrivalRate', perMinute: Number(q.get('sim')) || 60 }); for (let i = Number(q.get('from') ?? 60) * 10; i > 0; i--) sim.tick(); sim.drainEvents(); }
  const world = sim ? buildWorld(scene, await loadGlb('/models/props.glb'), { light, rig }) : null;
  if (world && sim) { world.sync(sim.state); await world.ready; const B = sim.state.map.building; Object.assign(VIEWS.far, { target: [B.x + B.w / 2, 0, B.z + B.d / 2], width: 60, height: 34 }); VIEWS.middle.target = [B.x + 14, 0.5, B.z + 12]; VIEWS.near.target = [B.x + 14, 0.9, B.z + 12]; }

  const crowd = await loadCrowd(renderer, PARK ? { looks: PARK_LOOKS } : {}), bubbles = buildBubbles(crowd, THOUGHTS);
  crowd.outfit = q.get('wear') as Outfit | null;
  scene.add(crowd.group); if (!q.has('nobubbles') && !COMPARE) scene.add(bubbles.group);
  let all: Fake[] = [], people: Body[] = [];
  const populate = (n: number): void => { all = crowdOf(n); people = all.map((f) => f.p); };
  const forced = q.get('level') as Level | null; if (forced) crowd.forceLevel = () => forced;

  let view = VIEWS[q.get('view') ?? 'middle'] ?? VIEWS.middle;
  if (COMPARE) {
    const clip = (q.get('compare') || 'Idle') as Clip, at = Number(q.get('at') ?? 0.4), mood = (q.get('mood') ?? 'neutral') as Mood, yaw = Number(q.get('yaw') ?? 0.5);
    const looks = q.get('one') ? (q.get('one')!.split(',') as CrowdLook[]) : LOOKS.slice(0, 5), levels: Level[] = ['near', 'mid', 'far', 'tiny'], of = new Map<number, Level>();
    for (const [i, look] of looks.entries()) {
      const z = looks.length === 1 ? 0 : (i - (looks.length - 1) / 2) * 2.6, g = (await loadGlb(`/models/characters/${look}.glb`))!;
      prepare(g.scene); g.scene.position.set(-4.26, 0, z); g.scene.rotation.y = yaw;
      const mixer = new THREE.AnimationMixer(g.scene); mixer.clipAction(g.animations.find((c) => c.name === clip)!).play(); mixer.update(at);
      g.scene.traverse((o) => { if (o instanceof THREE.Mesh) {
        o.frustumCulled = false; const d = o.morphTargetDictionary;
        if (d && o.morphTargetInfluences) { if (mood === 'happy') o.morphTargetInfluences[d.happy] = 0.55; if (mood === 'sad') o.morphTargetInfluences[d.sad] = 0.8; }
        const m = o.material as THREE.MeshStandardMaterial; if (m.name === 'cycle') m.color.setHSL(0.02 + 0.5, 0.68, 0.66);
      } });
      scene.add(g.scene);
      levels.forEach((lv, k) => { const f = born(look, -4.26 + (k + 1) * 2.13, z); f.p.yaw = f.p.pyaw = yaw; f.p.clip = clip; f.p.mood = mood; f.p.thought = null; of.set(f.p.id, lv); all.push(f); });
    }
    people = all.map((f) => f.p); crowd.freeze = at; crowd.forceLevel = (p) => of.get(p.id)!;
    view = { target: [0, 1, 0], width: 11.6, height: looks.length === 1 ? 3.6 : looks.length * 2.6, yaw: 4, pitch: looks.length === 1 ? 20 : 35 };
  } else if (LINEUP) {
    all = LOOKS.map((l, i) => { const k = Math.ceil(LOOKS.length / 2), back = i < k ? 1 : 0, f = born(l, ((i % k) - (back ? (k - 1) / 2 : (LOOKS.length - k - 1) / 2)) * 2, back ? -1.6 : 1.6); f.p.yaw = f.p.pyaw = 0.15; f.p.clip = 'Idle'; f.p.mood = 'neutral'; f.p.thought = null; f.wait = 1e9; return f; }); people = all.map((f) => f.p);
    view = { target: [0, 1.35, 0], width: 19, height: 8.4, yaw: 3, pitch: 17 };
  } else if (sim) people = sim.state.people as Body[]; else populate(Number(q.get('n') ?? 200));
  const cam = q.get('cam')?.split(',').map(Number);
  if (cam?.length === 6) view = { target: [cam[0], cam[1], cam[2]], width: cam[3], height: cam[3] * 0.5, yaw: cam[4], pitch: cam[5] };
  rig.goTo(view, true);

  const pipe = buildPipeline(renderer, scene, rig.camera, (q.get('q') as Quality) ?? 'medium', { proxies: SIM });
  const resize = (): void => { rig.resize(innerWidth, innerHeight); pipe.resize(innerWidth, innerHeight); };
  addEventListener('resize', resize); resize();

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), head = new THREE.Vector3();
  const pick = (x: number, y: number): number | null => { ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, rig.camera); return crowd.pick(ray); };
  rig.onHover = (x, y, mouse) => { if (mouse) crowd.setHover(pick(x, y)); };
  rig.onTap = (x, y) => { const id = pick(x, y); if (id !== null) { crowd.poke(id); if (crowd.headOf(id, head)) bubbles.confetti(head); } };

  const bar = document.getElementById('bar')!, info = document.getElementById('info')!;
  const button = (t: string, f: () => void): void => { const e = document.createElement('button'); e.textContent = t; e.onclick = f; bar.append(e); };
  let paused = false, bare = false;
  for (const k in VIEWS) button(k, () => rig.goTo(VIEWS[k]));
  if (!COMPARE && !SIM) for (const n of [20, 100, 200, 300, 500]) button(String(n), () => populate(n));
  button('pause', () => { paused = !paused; });
  button('evening', () => light.setEvening(light.evening < 0.5));

  let t = COMPARE ? 5.5555 : 0, acc = 0, last = performance.now(), fr = 0, since = last, odd = 0, sync = 0;
  const step = (dt: number): void => {
    const go = paused || (q.has('still') && t > 2) ? 0 : dt;
    t += COMPARE ? 0 : go;
    if (!COMPARE) { acc += go; while (acc >= 1 / TICKS_PER_SECOND) { if (sim) sim.tick(); else tick(all); acc -= 1 / TICKS_PER_SECOND; } }
    if (sim && !bare) people = sim.state.people as Body[];
    rig.update(dt); light.update(dt); if (!COMPARE) light.follow(rig.camera, sim ? { x0: 0, x1: sim.state.map.w, z0: 0, z1: sim.state.map.d } : { x0: -HX - 3, x1: HX + 3, z0: -HZ - 3, z1: HZ + 3 }, dt);
    if (world && sim) { world.sync(sim.state); world.update(t, go, rig.camera, light.glow, light.evening); }
    crowd.sync(people, acc * TICKS_PER_SECOND, t, go, rig.camera, PARK ? rideAt(t) : undefined);
    if (sim) for (const e of sim.drainEvents()) if (e.type === 'cured' && crowd.headOf(e.personId, head)) bubbles.confetti(head);
    sync += (crowd.stats.ms - sync) * 0.05;
    if (!COMPARE) bubbles.sync(people, t, go, rig.camera);
    if (pipe.quality === 'high' || (odd++ & 1) === 0) light.key.shadow.needsUpdate = true;
    renderer.info.reset(); pipe.render();
  };
  const frame = (now: number): void => {
    const dt = Math.min((now - last) / 1000, 0.05); last = now; step(dt); fr++;
    if (now - since > 1000) {
      const s = crowd.stats;
      info.textContent = `${Math.round((fr * 1000) / (now - since))} fps  ${renderer.info.render.triangles.toLocaleString('en')} tris  ${renderer.info.render.drawCalls} calls\nnear ${s.near}  mid ${s.mid}  far ${s.far}  tiny ${s.tiny}  outside ${s.hidden}  sync ${sync.toFixed(2)} ms  ${people.length} people`;
      fr = 0; since = now;
    }
  };

  window.__crowd = { crowd, renderer, scene, rig, pipe, get people() { return people; }, step, populate, head, THREE, sim, light, bubbles, set paused(v: boolean) { paused = v; }, stop: () => renderer.setAnimationLoop(null), go: () => renderer.setAnimationLoop(frame) };
  // Cost of a frame in ms (CPU + GPU), alternating without / with people so that other programs disturb both alike.
  window.__crowdBench = async ({ n = 200, quality = 'medium', view: v = 'far', rounds = 5, frames = 30, bubbles: bub = true } = {}) => {
    await renderer.setAnimationLoop(null);
    pipe.setQuality(quality); rig.goTo(VIEWS[v], true); rig.resize(1920, 1080); pipe.resize(1920, 1080); rig.goTo(VIEWS[v], true); bubbles.group.visible = bub;
    const queue = (renderer.backend as unknown as { device?: GPUDevice }).device?.queue, gl = renderer.getContext() as unknown as WebGL2RenderingContext, px = new Uint8Array(4);
    const done = async (): Promise<void> => { if (queue) await queue.onSubmittedWorkDone(); else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    const timer = queue ? new (THREE as any).GPUTimer(renderer) : null;
    type Run = { ms: number[]; cpu: number[]; sync: number[]; gpu: number[]; tris: number };
    const run = async (c: number, to: Run): Promise<void> => {
      if (sim) { bare = !c; if (bare) people = []; } else if (people.length !== c) populate(c);
      const wait: Promise<{ delta: number } | null>[] = [];
      for (let i = -6; i < frames; i++) {
        const t0 = performance.now(); renderer.updateFrame(); if (i >= 0) timer?.begin(); step(1 / 60); if (i >= 0 && timer) wait.push(timer.end());
        const t1 = performance.now(); await done();
        if (i >= 0) { to.ms.push(performance.now() - t0); to.cpu.push(t1 - t0); to.sync.push(crowd.stats.ms); to.tris = Math.max(to.tris, renderer.info.render.triangles); }
      }
      for (let i = 0; i < 4; i++) { renderer.updateFrame(); step(1 / 60); await done(); }
      if (timer) for (const g of await Promise.race([Promise.all(wait), new Promise<null[]>((r) => setTimeout(() => r([]), 3000))])) if (g) to.gpu.push(g.delta);
    };
    const none = (): Run => ({ ms: [], cpu: [], sync: [], gpu: [], tris: 0 }), A = none(), B = none();
    for (let i = 0; i < rounds; i++) { await run(0, A); await run(n, B); }
    // The quiet quarter and the middle: other programs only ever add time. Frames alternate between with and without shadow refresh on medium.
    const at = (l: number[], f: number): number => Math.round((([...l].sort((x, y) => x - y)[Math.floor(l.length * f)]) ?? 0) * 100) / 100;
    const mean = (l: number[]): number => { const q = [...l].sort((x, y) => x - y).slice(0, Math.ceil(l.length * 0.6)); return Math.round((q.reduce((x, y) => x + y, 0) / Math.max(1, q.length)) * 100) / 100; };
    const s = crowd.stats, two = (k: 'ms' | 'gpu' | 'cpu'): object => ({ empty: mean(A[k]), with: mean(B[k]), extra: Math.round((mean(B[k]) - mean(A[k])) * 100) / 100, median: Math.round((at(B[k], 0.5) - at(A[k], 0.5)) * 100) / 100 });
    const out = { frame: two('ms'), gpu: two('gpu'), cpu: two('cpu'), sync: at(B.sync, 0.5), tris: B.tris, near: s.near, mid: s.mid, far: s.far, tiny: s.tiny, hidden: s.hidden };
    bare = false; resize(); last = performance.now(); await renderer.setAnimationLoop(frame);
    return out;
  };
  await renderer.setAnimationLoop(frame);
}
start().catch((e: unknown) => { console.error(e); document.getElementById('info')!.textContent = String(e); });
