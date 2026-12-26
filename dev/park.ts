import * as THREE from 'three/webgpu';
import { buildCamera } from '../src/camera';
import { buildLighting } from '../src/lighting';
import { buildPipeline, type Quality } from '../src/pipeline';
import { loadGlb } from '../src/loader';
import { PARK_LOOKS, loadCrowd } from '../src/render/crowd';
import { buildPark, type ParkWorld } from '../src/park/render/world';
import { ATTRACTIONS, SCENERY, isRide } from '../src/park/core/catalog';
import type { AttractionType, ParkLook, ParkPerson, ParkState, Rot, SceneryType } from '../src/park/core/types';

/**
 * Test page of the park renderer, with a made-up state (no simulation).
 *   crowd=200 people on the paths   evening   still   t=8 (still: seconds into the run)   q=high|medium|low   broken wear=0..1   sheet=rides|shops|scenery (things side by side)
 *   cam=x,y,z,width,yaw,pitch   seats (everybody sits)   ghost=ferris_wheel   new (ferris wheel is built again and again)
 */
const q = new URLSearchParams(location.search), STILL = q.has('still'), CROWD = Number(q.get('crowd') ?? 60);
const map = { w: 68, d: 58, area: { x: 6, z: 6, w: 56, d: 42 }, gate: { side: 's' as const, at: 34 } }, W = map.w / 2, D = map.d / 2;
const state: ParkState = {
  kind: 'park', version: 1, tick: 0, seed: 1, nextId: 1, map, paths: Array(W * D).fill(0), attractions: [], scenery: [], litter: [], people: [], rating: 60, money: 1000,
  stats: { arrived: 0, happyLeft: 0, sadLeft: 0, rides: 0, peak: 0 }, level: null, calm: false, layoutRev: 1,
};
const strip = (x: number, z: number, w: number, d: number): void => { for (let i = x; i < x + w; i += 2) for (let j = z; j < z + d; j += 2) state.paths[(j / 2) * W + i / 2] = 1; };
const put = (type: AttractionType, x: number, z: number, rot: Rot = 0): void => { const d = ATTRACTIONS[type]; state.attractions.push({ id: state.nextId++, type, x, z, rot, open: true, price: d.ticket, queue: [], seats: Array(d.seats).fill(null), phase: isRide(type) ? 'running' : 'loading', since: 0, wear: 0, broken: false, served: 0, earned: 0 }); };
const deco = (type: SceneryType, x: number, z: number, rot: Rot = 0, full = 0): void => { state.scenery.push({ id: state.nextId++, type, x, z, rot, full }); };
const sheet = q.get('sheet');
if (sheet) {
  const list = sheet === 'rides' ? ['carousel', 'ferris_wheel', 'teacups', 'pirate_ship', 'bumper_cars'] : sheet === 'shops' ? ['popcorn', 'ice_cream', 'lemonade', 'balloons', 'toilets'] : Object.keys(SCENERY);
  strip(34, 44, 2, 14); strip(6, 26, 56, 2);
  if (sheet === 'rides') { put('carousel', 8, 16); put('ferris_wheel', 20, 20); put('teacups', 34, 16); put('bumper_cars', 46, 16); put('pirate_ship', 26, 32); }
  else if (sheet === 'shops') list.forEach((t, i) => put(t as AttractionType, 16 + i * 6, 22));
  else { let x = 14; for (const t of list as SceneryType[]) { deco(t, x, 24, 0, 0.7); x += SCENERY[t].w + 1; } deco('park_bin', x, 24, 0, 1); }
} else {
  strip(34, 44, 2, 6); strip(32, 50, 6, 8);
  strip(8, 32, 52, 2); strip(8, 16, 52, 2); strip(34, 16, 2, 30); strip(8, 16, 2, 18); strip(58, 16, 2, 18); strip(20, 32, 2, 12); strip(20, 42, 16, 2); strip(28, 22, 14, 2); strip(28, 22, 2, 10); strip(40, 22, 2, 10);
  put('carousel', 10, 22); put('ferris_wheel', 10, 10); put('teacups', 24, 6); put('pirate_ship', 38, 10); put('bumper_cars', 44, 22);
  put('popcorn', 22, 28); put('ice_cream', 24, 38); put('lemonade', 30, 28); put('balloons', 38, 40, 3); put('toilets', 44, 34, 2);
  for (const x of [12, 18, 26, 40, 48, 54]) deco('park_lamp', x, 33); for (const x of [14, 24, 30, 44, 54]) deco('park_lamp', x, 16);
  deco('park_bench', 14, 32); deco('park_bench', 50, 32); deco('park_bench', 27, 16); deco('park_bin', 23, 33, 0, 0.8); deco('park_bin', 38, 33, 0, 0.2); deco('park_bin', 36, 16, 0, 1);
  deco('fountain', 12, 36); deco('topiary', 38, 36); deco('flower_bed', 32, 40); deco('flower_bed', 36, 46); deco('flower_bed', 32, 46); deco('park_tree', 24, 24); deco('park_tree', 56, 38); deco('park_tree', 52, 40); deco('park_tree', 8, 44); deco('flower_bed', 24, 18); deco('park_tree', 36, 26); deco('topiary', 32, 18); deco('flag_pole', 36, 45); deco('flag_pole', 33, 45); deco('flag_pole', 59, 11);
  ([['wrapper', 26.5, 33], ['cup', 30.2, 32.6], ['puddle', 35, 27], ['wrapper', 35.4, 38], ['puddle', 18, 17], ['cup', 34.6, 20]] as const).forEach(([kind, x, z]) => state.litter.push({ id: state.nextId++, kind, x, z }));
}
const wear = Number(q.get('wear')) || 0;
for (const a of state.attractions) { a.wear = wear; if (q.has('broken') && isRide(a.type)) { a.broken = true; a.phase = 'unloading'; a.wear = 1; } }
const tiles: [number, number][] = []; state.paths.forEach((p, i) => { if (p) tiles.push([(i % W) * 2, Math.floor(i / W) * 2]); });
const looks: ParkLook[] = ['visitor_boy', 'visitor_girl', 'visitor_dad', 'visitor_grandma'];
const person = (x: number, z: number): ParkPerson => { const id = state.nextId++; const p: ParkPerson = { id, kind: 'visitor', role: null, look: looks[id % 4], x, y: 0, z, yaw: 0, px: x, py: 0, pz: z, pyaw: 0, clip: 'Walking_A', mood: 'happy', thought: null, activity: 'walking', attractionId: null, seat: null, visitor: { money: 9, hunger: 0, thirst: 0, toilet: 0, tired: 0, nausea: 0, happiness: 1, maxIntensity: 9, maxNausea: 9, carry: null, rides: 0, spent: 0 } }; state.people.push(p); return p; };
if (!q.has('noriders')) for (const a of state.attractions) if (isRide(a.type) && !a.broken) for (let s = 0; s < a.seats.length; s++) if (q.has('seats') || (s * 7 + a.id) % 5) { if (state.people.length >= Math.max(CROWD, 1) && !q.has('seats')) break; const p = person(0, 0); p.activity = 'riding'; p.clip = 'Sit_Chair_Idle'; p.attractionId = a.id; p.seat = s; a.seats[s] = p.id; }
const goal = new Map<number, [number, number]>();
while (!sheet && state.people.length < CROWD) { const [x, z] = tiles[(state.people.length * 37) % tiles.length]; person(x + 0.5 + Math.random(), z + 0.5 + Math.random()); }
const move = (): void => { // people stroll from tile to tile
  state.tick++;
  for (const a of state.attractions) { a.since++; const n = ATTRACTIONS[a.type].time * 10; if (isRide(a.type) && !a.broken && a.since > (a.phase === 'running' ? n : 15)) { a.phase = a.phase === 'running' ? 'loading' : 'running'; a.since = 0; } }
  for (const p of state.people) {
    if (p.seat !== null) continue;
    p.px = p.x; p.pz = p.z; p.pyaw = p.yaw;
    let g = goal.get(p.id);
    if (!g || Math.hypot(g[0] - p.x, g[1] - p.z) < 0.2) {
      const i = Math.floor(p.x / 2), j = Math.floor(p.z / 2), o = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).filter(([a, b]) => state.paths[(j + b) * W + i + a]), [a, b] = o[Math.floor(Math.random() * o.length)] ?? [0, 0];
      goal.set(p.id, (g = [(i + a) * 2 + 0.5 + Math.random(), (j + b) * 2 + 0.5 + Math.random()]));
    }
    const dx = g[0] - p.x, dz = g[1] - p.z, l = Math.hypot(dx, dz) || 1; p.x += (dx / l) * 0.13; p.z += (dz / l) * 0.13; p.yaw = Math.atan2(dx, dz);
  }
};

interface Api { state: ParkState; world: ParkWorld; rig: ReturnType<typeof buildCamera>; scene: THREE.Scene; renderer: THREE.WebGPURenderer; go(x: number, y: number, z: number, width: number, yaw: number, pitch: number): Promise<void>; step(n: number, keep?: boolean): Promise<void>; bench(n?: number, quality?: Quality): Promise<{ ms: number; cpu: number }>; info(): object; evening(on: boolean): void; shot(steps?: number): Promise<void>; tris(): object; THREE: typeof THREE }
declare global { interface Window { __p: Api } }
async function start(): Promise<void> {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL: q.has('webgl') });
  await renderer.init();
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), light = buildLighting(scene, renderer, { follow: true });
  light.setEvening(q.has('evening'), true);
  const rig = buildCamera(canvas, { yaw: null });
  const [park, crowd] = await Promise.all([loadGlb((q.get('glb') ?? import.meta.env.BASE_URL + 'models/park.glb')), state.people.length ? loadCrowd(renderer, { looks: PARK_LOOKS }) : null]);
  const world = buildPark(scene, park, { light, rig, still: STILL });
  world.sync(state); const t1 = performance.now(); await world.ready; console.info(`[park] first build ${world.rebuildMs.toFixed(0)} ms, simplified after ${(performance.now() - t1).toFixed(0)} ms`);
  if (crowd) scene.add(crowd.group);
  const gh = q.get('ghost') as AttractionType | null; if (gh) { const o = world.model(gh); o.position.set(30, 0, 36); scene.add(o); const pp = world.pathPreview([[40, 44], [42, 44], [42, 46]]); scene.add(pp); }
  const pipe = buildPipeline(renderer, scene, rig.camera, (['high', 'medium', 'low'] as const).find((x) => x === q.get('q')) ?? 'medium', { proxies: true });
  light.key.shadow.autoUpdate = false;
  const resize = (): void => { rig.resize(innerWidth, innerHeight); pipe.resize(innerWidth, innerHeight); };
  addEventListener('resize', resize); resize();
  const c = q.get('cam')?.split(',').map(Number) ?? (sheet ? [34, 2, 26, sheet === 'rides' ? 62 : 34, 20, 30] : [35, 0, 27, 72, 38, 36]);
  rig.goTo({ target: [c[0], c[1], c[2]], width: c[3], height: c[3] * 0.5, yaw: c[4], pitch: c[5] }, true);
  const bar = document.getElementById('bar')!, info = document.createElement('span'); info.id = 'info';
  let evening = q.has('evening'); const button = (label: string, f: () => void): void => { const b = document.createElement('button'); b.textContent = label; b.onclick = f; bar.append(b); };
  button('Βράδυ', () => { evening = !evening; light.setEvening(evening); });
  button('Χάλασμα', () => { for (const a of state.attractions) if (isRide(a.type)) { a.broken = !a.broken; a.phase = 'unloading'; } });
  button('Ξαναχτίσε', () => { const k = state.attractions.splice(0, 3); state.layoutRev++; setTimeout(() => { for (const a of k) { a.id = state.nextId++; state.attractions.unshift(a); } state.layoutRev++; }, 1500); });
  bar.append(info); if (STILL || q.has('nobar')) bar.style.display = 'none';
  const ray = new THREE.Raycaster(); rig.onHover = (x, y) => { ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), rig.camera); world.setHighlight(world.idAt(ray.ray)); };
  let t = STILL ? 7.4 : 0, last = performance.now(), acc = 0, step = 0, frames = 0, span = 0, fps = 0;
  if (STILL) for (const a of state.attractions) if (a.phase === 'running') a.since = Math.round((Number(q.get('t')) || 0) * 10) + 1;
  const frame = (now: number): void => {
    const real = Math.min((now - last) / 1000, 0.5), dt = Math.min(real, 0.05); last = now;
    if (!STILL) { t += dt; acc += dt; while (acc > 0.1) { move(); acc -= 0.1; } }
    rig.update(dt); light.update(dt); world.sync(state);
    const alpha = STILL ? 1 : acc / 0.1;
    world.update(t, dt, rig.camera, light.glow, light.evening, alpha);
    crowd?.sync(state.people, alpha, t, dt, rig.camera, world.poseOf);
    if (pipe.quality === 'high' || STILL || (step++ & 1) === 0) light.key.shadow.needsUpdate = true;
    renderer.info.reset(); pipe.render();
    frames++; span += real;
    if (span >= 1) { fps = Math.round(frames / span); frames = span = 0; info.textContent = `${fps} fps, ${renderer.info.render.drawCalls} draws, ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris, rebuild ${world.rebuildMs.toFixed(1)} ms`; }
  };
  const queue = (renderer.backend as unknown as { device?: GPUDevice }).device?.queue, tick = async (now: number): Promise<void> => { (renderer as unknown as { updateFrame(): void }).updateFrame(); frame(now); await queue?.onSubmittedWorkDone(); };
  window.__p = {
    state, world, rig, scene, renderer, THREE, evening: (on) => { evening = on; light.setEvening(on, true); },
    async go(x, y, z, w, yaw, pitch) { rig.goTo({ target: [x, y, z], width: w, height: w * 0.5, yaw, pitch }, true); await window.__p.step(6); },
    async step(n, keep = false) { await renderer.setAnimationLoop(null); for (let i = 0; i < n; i++) await tick(last + 16.7); if (!keep) { last = performance.now(); await renderer.setAnimationLoop(frame); } },
    async bench(n = 40, quality) {
      await renderer.setAnimationLoop(null); if (quality) pipe.setQuality(quality);
      let clock = performance.now(), t0 = 0, cpu = 0;
      for (let i = -8; i < n; i++) { if (i === 0) { t0 = performance.now(); cpu = 0; } const c0 = performance.now(); (renderer as unknown as { updateFrame(): void }).updateFrame(); frame((clock += 16.7)); cpu += performance.now() - c0; await queue?.onSubmittedWorkDone(); }
      const ms = (performance.now() - t0) / n; last = performance.now(); await renderer.setAnimationLoop(frame);
      return { ms: +ms.toFixed(1), cpu: +(cpu / n).toFixed(1) };
    },
    /** draws one frame and copies it to a plain canvas in front, which pictures of a hidden tab can see */
    async shot(steps = 2) {
      let o = document.getElementById('shot') as HTMLCanvasElement | null; if (!o) { o = document.createElement('canvas'); o.id = 'shot'; o.style.zIndex = '5'; document.body.append(o); }
      await renderer.setAnimationLoop(null); for (let i = 0; i < steps; i++) await tick(last + 16.7);
      (renderer as unknown as { updateFrame(): void }).updateFrame(); light.key.shadow.needsUpdate = true; frame(last + 16.7); o.width = canvas.width; o.height = canvas.height; o.getContext('2d')!.drawImage(canvas, 0, 0); await queue?.onSubmittedWorkDone();
    },
    /** triangles drawn now per model */
    tris() { const o: Record<string, string[]> = {}; world.group.traverse((m) => { if (!(m instanceof THREE.Mesh)) return; const g = m.geometry as THREE.InstancedBufferGeometry; if (g.index && m.visible) (o[m.name] ??= []).push(`${g.index.count / 3}x${g.instanceCount ?? 1}`); }); return o; },
    info: () => ({ fps, draws: renderer.info.render.drawCalls, tris: renderer.info.render.triangles, people: state.people.length, crowd: crowd && { ...crowd.stats }, rebuild: world.rebuildMs, px: [canvas.width, canvas.height] }),
  };
  await renderer.setAnimationLoop(frame);
}

start().catch((e) => { console.error(e); document.body.append(String(e)); });
