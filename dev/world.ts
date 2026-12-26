import * as THREE from 'three/webgpu';
import { buildCamera } from '../src/camera';
import { buildLighting } from '../src/lighting';
import { buildPipeline, type Quality } from '../src/pipeline';
import { loadGlb } from '../src/loader';
import { shade, vinyl } from '../src/geo';
import { P } from '../src/palette';
import { buildWorld, type World } from '../src/render/world';
import { bigMap, createSim, defaultMap, demoLayout } from '../src/core/index';
import { worldSpots } from '../src/core/layout';
import { loadCrowd } from '../src/render/crowd';
import type { Door, GameMap, ItemType, Person, Rect, RoomType, Rot, SimApi } from '../src/core/types';

/**
 * Test page of the world renderer. URL parameters:
 *   layout=demo|corners|twelve|big (levels 4 to 6)|machines (one room of each kind)   still   evening   q=high|medium|low   people (peg dolls, running sim)   real (with people: the true characters)   open (walls also drop for the corridor)
 *   figures (real people on every spot of the first four items, treated)   wear=0..1   broken (every machine, or broken=1,3 for some room numbers)
 *   shot=wide|room|person|door   yaw= pitch=   cam=x,y,z,width,yaw,pitch
 */
const q = new URLSearchParams(location.search), STILL = q.has('still');

function make(sim: SimApi, rooms: [RoomType, number, number, number, number, Door['side'], number][], extra: [ItemType, number, number, Rot][]): void {
  const B = sim.state.map.building;
  for (const [type, x, z, w, d, side, at] of rooms) {
    const rect: Rect = { x: B.x + x, z: B.z + z, w, d }, door: Door = { side, at: at + (side === 'n' || side === 's' ? B.x : B.z) };
    const items = sim.autoFurnish(type, rect, door);
    if (!items) { console.warn('no furniture for', type, rect); continue; }
    const r = sim.do({ type: 'buildRoom', room: type, rect, door, items });
    if (!r.ok) { console.warn('room refused', r.problem, rect, door); continue; }
    // fill up with everything else that fits, so the room is as busy as a player's
    const id = sim.state.rooms.at(-1)!.id;
    const more: ItemType[] = type === 'gp' ? ['exam_bed', 'cabinet', 'sink', 'skeleton_model', 'scale_height', 'screen_fold', 'plant_small', 'trash_bin'] : ['cabinet', 'sink', 'scale_height', 'plant_small', 'trash_bin'];
    for (const t of more) {
      if (sim.state.items.some((i) => i.roomId === id && i.type === t)) continue;
      search: for (const [rot, cells] of [[0, [...Array(w).keys()].map((i) => [rect.x + i, rect.z])], [1, [...Array(d).keys()].map((i) => [rect.x, rect.z + i])], [3, [...Array(d).keys()].map((i) => [rect.x + w - 1, rect.z + i])], [2, [...Array(w).keys()].map((i) => [rect.x + i, rect.z + d - 1])]] as [Rot, number[][]][]) {
        for (const [cx, cz] of cells) if (sim.do({ type: 'placeItem', item: { type: t, x: cx, z: cz, rot }, roomId: id }).ok) break search;
      }
    }
  }
  for (const [type, x, z, rot] of extra) { const r = sim.do({ type: 'placeItem', item: { type, x: B.x + x, z: B.z + z, rot }, roomId: null }); if (!r.ok) console.warn('item refused', type, x, z, r.problem); }
}

const KINDS: [RoomType, [ItemType, number, number, Rot][]][] = [
  ['scanner', [['scanner', 2, 0, 0], ['cabinet', 7, 0, 0]]], ['salon', [['fork_machine', 2, 0, 0], ['sink', 7, 0, 0]]], ['wash', [['color_washer', 2, 0, 0], ['plant_big', 8, 0, 0]]], ['thaw', [['giant_dryer', 2, 0, 0], ['sink', 7, 0, 0]]],
  ['workshop', [['robot_bench', 2, 0, 0], ['cabinet', 7, 0, 0]]], ['research', [['idea_machine', 2, 0, 0], ['skeleton_model', 8, 0, 0]]], ['deflation', [['deflator', 2, 0, 0], ['deflator_pad', 2, 4, 0], ['sink', 7, 0, 0]]], ['pharmacy', [['pharmacy_counter', 2, 0, 0]]],
  ['toilet', [['toilet_stall', 0, 0, 0], ['toilet_stall', 3, 0, 0], ['toilet_stall', 6, 0, 0], ['sink', 8, 0, 0]]], ['staffroom', [['sofa', 1, 0, 0], ['coffee_corner', 6, 0, 0], ['plant_big', 8, 0, 0], ['rug_round', 1, 3, 0]]],
  ['training', [['blackboard', 3, 7, 2], ['school_desk', 2, 2, 2], ['school_desk', 6, 2, 2]]], ['gp', [['desk_set', 2, 0, 0], ['chair_patient', 3, 4, 2]]],
];
function layout(name: string): SimApi {
  if (name === 'big') { // the map of levels 4 to 6, with rooms against every outer wall
    const sim = createSim({ map: bigMap(), seed: 3 }), B = sim.state.map.building;
    make(sim, [['scanner', 0, 0, 10, 8, 's', 4], ['gp', 12, 0, 10, 8, 's', 16], ['wash', 24, 0, 8, 8, 's', 28], ['toilet', B.w - 6, 0, 6, 6, 'w', 2],
      ['salon', 0, 12, 10, 8, 'e', 14], ['workshop', 16, 12, 12, 8, 's', 20], ['thaw', B.w - 10, 12, 10, 8, 'w', 14], ['staffroom', 0, B.d - 8, 10, 8, 'n', 4], ['research', B.w - 10, B.d - 8, 10, 8, 'w', B.d - 6]], [['bench', 12, 9, 0], ['plant_big', 34, 9, 0]]);
    return sim;
  }
  if (name === 'machines') {
    const map: GameMap = { w: 60, d: 48, building: { x: 6, z: 6, w: 46, d: 34 }, entrance: { side: 's', at: 26 } };
    const sim = createSim({ map, seed: 3 });
    KINDS.forEach(([room, list], i) => {
      const x = 6 + (i % 4) * 12, z = 6 + Math.floor(i / 4) * 12, items = list.map(([type, a, b, rot]) => ({ type, x: x + a, z: z + b, rot }));
      const c = sim.do({ type: 'buildRoom', room, rect: { x, z, w: 10, d: 8 }, door: { side: room === 'training' ? 'n' : 's', at: x + 4 }, items });
      const k = room === 'training' && !c.ok ? sim.do({ type: 'buildRoom', room, rect: { x, z, w: 10, d: 8 }, door: { side: 'e', at: z + 4 }, items }) : c;
      if (!k.ok) console.warn('refused', room, JSON.stringify(k));
    });
    return sim;
  }
  if (name === 'twelve') {
    const map: GameMap = { w: 60, d: 48, building: { x: 8, z: 6, w: 44, d: 32 }, entrance: { side: 's', at: 26 } };
    const sim = createSim({ map, seed: 3 });
    make(sim, [
      ['gp', 0, 0, 8, 8, 's', 4], ['deflation', 8, 0, 8, 8, 's', 12], ['gp', 16, 0, 10, 8, 's', 20], ['deflation', 26, 0, 8, 8, 's', 28], ['gp', 34, 0, 10, 8, 's', 38],
      ['gp', 0, 12, 8, 8, 'n', 4], ['deflation', 8, 12, 10, 8, 'n', 12], ['gp', 22, 12, 10, 8, 'w', 14], ['deflation', 32, 12, 12, 8, 's', 36],
      ['gp', 0, 24, 10, 8, 'n', 4], ['deflation', 10, 24, 8, 8, 'e', 26], ['gp', 22, 24, 10, 8, 'w', 26],
    ], [['bench', 33, 23, 2], ['bench', 38, 31, 2], ['plant_big', 42, 30, 0], ['water_cooler', 33, 31, 2], ['bench', 1, 8, 0], ['bench', 40, 24, 0]]);
    return sim;
  }
  if (name === 'corners') { // doors on all four sides, rooms in the corners of the building, one free-standing island, shared walls
    const map: GameMap = { ...defaultMap(), entrance: { side: 'e', at: 18 } };
    const sim = createSim({ map, seed: 5 });
    make(sim, [
      ['gp', 0, 0, 10, 8, 's', 6], ['deflation', 10, 0, 8, 8, 'e', 4], ['gp', 0, 18, 8, 10, 'n', 4],
      ['deflation', 14, 12, 10, 8, 'w', 14], ['gp', 28, 20, 8, 8, 'n', 30], ['deflation', 28, 0, 8, 10, 'w', 4],
    ], [['bench', 19, 0, 0], ['plant_big', 26, 0, 0], ['bench', 12, 27, 2], ['bench', 17, 27, 2], ['water_cooler', 22, 27, 2], ['plant_big', 9, 26, 0], ['plant_big', 34, 10, 0]]);
    return sim;
  }
  const sim = createSim({ seed: 1 });
  demoLayout(sim);
  return sim;
}

interface Api { gpu(n?: number): Promise<object>; step(n: number, keep?: boolean): Promise<void>; go(x: number, y: number, z: number, width: number, yaw: number, pitch: number): Promise<void>; sim: SimApi; world: World; bench(count?: number, quality?: Quality): Promise<{ ms: number; cpu: number }>; rig: ReturnType<typeof buildCamera>; scene: THREE.Scene; light: ReturnType<typeof buildLighting>; info(): object; quality(v: Quality): void }
declare global { interface Window { __w: Api } }

async function start(): Promise<void> {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL: q.has('webgl') });
  await renderer.init();
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene();
  const light = buildLighting(scene, renderer, { follow: true, taps: Number(q.get('taps')) || undefined });
  let evening = q.has('evening');
  light.setEvening(evening, true);
  const rig = buildCamera(canvas, { yaw: null });
  const sim = layout(q.get('layout') ?? 'demo');
  const world = buildWorld(scene, await loadGlb(import.meta.env.BASE_URL + 'models/props.glb'), { light, rig, still: STILL });
  world.setOpenCorridor(q.has('open'));
  world.sync(sim.state);
  const t1 = performance.now();
  await world.ready;
  console.info(`[world] first build ${world.rebuildMs.toFixed(0)} ms, models simplified after ${(performance.now() - t1).toFixed(0)} ms, page ${performance.now().toFixed(0)} ms`);

  const B = sim.state.map.building, r0 = sim.state.rooms[0]?.rect ?? B, yaw = Number(q.get('yaw') ?? 42), pitch = Number(q.get('pitch') ?? 35);
  const shots: Record<string, [number, number, number, number]> = {
    wide: [B.x + B.w / 2, 0, B.z + B.d / 2, (B.w + B.d) * 0.86], room: [r0.x + r0.w / 2, 0.5, r0.z + r0.d / 2, 19],
    person: [r0.x + r0.w / 2, 1, r0.z + r0.d / 2, 6], door: [sim.state.rooms[0].door.at + 1, 1, r0.z + r0.d, 8],
  };
  const c = q.get('cam')?.split(',').map(Number), s = shots[q.get('shot') ?? 'wide'];
  rig.goTo(c?.length === 6 ? { target: [c[0], c[1], c[2]], width: c[3], height: c[3] * 0.56, yaw: c[4], pitch: c[5] } : { target: [s[0], s[1], s[2]], width: s[3], height: s[3] * 0.56, yaw, pitch }, true);

  // peg dolls, only to see doors and machines react
  const dolls = new Map<number, THREE.Mesh>(), dollGeo = new THREE.CapsuleGeometry(0.4, 1.2, 6, 16).translate(0, 1, 0);
  const crowd = q.has('figures') || q.has('real') ? await loadCrowd(renderer) : null, looks = (q.get('figures') || 'patient_rainbow,patient_spaghetti,patient_balloon').split(',') as Person['look'][];
  if (crowd) {
    scene.add(crowd.group);
    if (q.has('figures')) for (const it of sim.state.items) for (const s of worldSpots(it)) {
      const room = sim.state.rooms.find((r) => r.id === it.roomId), staff = s.who === 'staff', id = 9000 + sim.state.people.length, role = !staff ? null : room?.type === 'gp' || room?.type === 'scanner' || room?.type === 'workshop' || room?.type === 'research' ? 'doctor' as const : 'nurse' as const;
      const act = it.type === 'toilet_stall' ? 'toilet' as const : staff ? 'working' as const : 'treated' as const;
      sim.state.people.push({ id, kind: staff ? 'staff' : 'patient', role, look: role ?? looks[id % looks.length], x: s.x, y: s.y, z: s.z, yaw: s.yaw, px: s.x, py: s.y, pz: s.z, pyaw: s.yaw, clip: s.clip, mood: 'happy', thought: null, activity: act, roomId: it.roomId, deskId: null, stage: null, patience: 1, skill: 1, learned: 0, energy: 1, urgent: false });
      if (room) { if (staff) room.staffId = id; else if (room.type !== 'toilet') room.patientId = id; }
    }
  }
  const bad = q.get('broken')?.split(',').filter(Boolean).map(Number);
  sim.state.rooms.forEach((r, i) => { r.wear = Number(q.get('wear')) || 0; if (bad && (!bad.length || bad.includes(i))) { r.broken = true; r.wear = 1; } });
  const showPeople = (alpha: number): void => {
    const live = new Set<number>();
    for (const p of sim.state.people as Person[]) {
      live.add(p.id);
      let d = dolls.get(p.id);
      if (!d) { d = shade(new THREE.Mesh(dollGeo, vinyl(p.kind === 'staff' ? P.white : P.yellow))); dolls.set(p.id, d); scene.add(d); }
      d.position.set(p.px + (p.x - p.px) * alpha, p.y, p.pz + (p.z - p.pz) * alpha);
    }
    for (const [id, d] of dolls) if (!live.has(id)) { d.removeFromParent(); dolls.delete(id); }
  };

  const pipe = buildPipeline(renderer, scene, rig.camera, (['high', 'medium', 'low'] as const).find((x) => x === q.get('q')) ?? 'medium', { proxies: true });
  light.key.shadow.autoUpdate = false;
  const resize = (): void => { rig.resize(innerWidth, innerHeight); pipe.resize(innerWidth, innerHeight); };
  addEventListener('resize', resize); resize();

  const bar = document.getElementById('bar')!, info = document.createElement('span');
  info.id = 'info';
  const button = (label: string, f: () => void): void => { const b = document.createElement('button'); b.textContent = label; b.onclick = f; bar.append(b); };
  button('Βράδυ', () => { evening = !evening; light.setEvening(evening); });
  let open = q.has('open');
  button('Ανοιχτός διάδρομος', () => { open = !open; world.setOpenCorridor(open); });
  button('Αναίρεση', () => { sim.undo(); }); button('Ξανά', () => { sim.redo(); });
  bar.append(info);
  if (STILL) bar.style.display = 'none';
  const ray = new THREE.Raycaster();
  rig.onHover = (x, y, mouse) => { if (mouse) { ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), rig.camera); world.setHighlight(world.itemAt(ray.ray)); } };

  let t = STILL ? 7.4 : 0, last = performance.now(), acc = 0, step = 0, frames = 0, span = 0, fps = 0, manual = false;
  const frame = (now: number): void => {
    const real = Math.min((now - last) / 1000, 0.5), dt = Math.min(real, 0.05);
    last = now;
    if (!STILL) t += dt;
    if (q.has('people')) { acc += dt; while (acc > 0.1) { sim.tick(); acc -= 0.1; } if (!crowd) showPeople(acc / 0.1); }
    crowd?.sync(sim.state.people, q.has('people') ? acc / 0.1 : 1, t, dt, rig.camera);
    rig.update(dt);
    light.update(dt);
    world.sync(sim.state);
    world.update(t, dt, rig.camera, light.glow, light.evening);
    if (pipe.quality === 'high' || STILL || (step++ & 1) === 0) light.key.shadow.needsUpdate = true;
    renderer.info.reset();
    pipe.render();
    frames++; span += real;
    if (span >= 1) { fps = Math.round(frames / span); frames = span = 0; if (!manual) info.textContent = `${fps} fps, ${renderer.info.render.drawCalls} draws, ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris, rebuild ${world.rebuildMs.toFixed(1)} ms`; }
  };
  window.__w = {
    async go(x, y, z, w, yw, p) { rig.goTo({ target: [x, y, z], width: w, height: w * 0.56, yaw: yw, pitch: p }, true); await window.__w.step(20); },
    /** runs n frames of 1/60 s by hand, also while the tab is hidden; keep = leave the picture standing there */
    async step(n, keep = false) {
      await renderer.setAnimationLoop(null);
      const queue = (renderer.backend as unknown as { device?: GPUDevice }).device?.queue;
      for (let i = 0; i < n; i++) { (renderer as unknown as { updateFrame(): void }).updateFrame(); frame(last + 16.7); await queue?.onSubmittedWorkDone(); }
      if (!keep) { last = performance.now(); await renderer.setAnimationLoop(frame); }
    },
    sim, world, rig, scene, light, quality: (v) => pipe.setQuality(v),
    info: () => ({ fps, draws: renderer.info.render.drawCalls, tris: renderer.info.render.triangles, rebuild: world.rebuildMs, px: [canvas.width, canvas.height], q: pipe.quality }),
    /** time on the graphics chip itself per frame, best and middle of n frames */
    async gpu(n = 20) {
      await renderer.setAnimationLoop(null);
      const timer = new THREE.GPUTimer(renderer), wait: Promise<{ delta: number } | null>[] = [];
      const queue = (renderer.backend as unknown as { device?: GPUDevice }).device?.queue, next = (): void => { (renderer as unknown as { updateFrame(): void }).updateFrame(); };
      for (let i = 0; i < n; i++) { next(); timer.begin(); frame(last + 16.7); wait.push(timer.end()); await queue?.onSubmittedWorkDone(); }
      for (let i = 0; i < 4; i++) { next(); frame(last + 16.7); await queue?.onSubmittedWorkDone(); }
      last = performance.now(); await renderer.setAnimationLoop(frame);
      const l = (await Promise.race([Promise.all(wait), new Promise<null[]>((r) => setTimeout(() => r([null]), 4000))])).map((x) => x?.delta ?? 0);
      n = l.length;
      l.sort((a, b) => a - b);
      return { min: +l[0].toFixed(1), mid: +l[n >> 1].toFixed(1), max: +l[n - 1].toFixed(1) };
    },
    async bench(count = 40, quality) {
      manual = true;
      await renderer.setAnimationLoop(null);
      if (quality) pipe.setQuality(quality);
      const queue = (renderer.backend as unknown as { device?: GPUDevice }).device?.queue;
      let clock = performance.now(), t0 = 0, cpu = 0;
      for (let i = -8; i < count; i++) {
        if (i === 0) { t0 = performance.now(); cpu = 0; }
        const c0 = performance.now();
        (renderer as unknown as { updateFrame(): void }).updateFrame();
        frame((clock += 16.7));
        cpu += performance.now() - c0;
        await queue?.onSubmittedWorkDone();
      }
      const ms = (performance.now() - t0) / count;
      last = performance.now(); manual = false;
      await renderer.setAnimationLoop(frame);
      return { ms: Math.round(ms * 10) / 10, cpu: Math.round((cpu / count) * 10) / 10 };
    },
  };
  await renderer.setAnimationLoop(frame);
}
start().catch((e) => { console.error(e); document.body.append(String(e)); });
