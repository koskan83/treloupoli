/** Test page for src/build: plain floor, boxes for rooms, the real simulation. ?empty = no demo rooms, ?level=1..6|won|lost, ?stars=2, ?big = map of 44 x 32, ?menu = start menu, ?money=1200, ?q=low|medium|high */
import * as THREE from 'three/webgpu';
import { createSim, demoLayout } from '../src/core/index';
import { ITEMS, footprint } from '../src/core/catalog';
import { LEVELS, bigMap } from '../src/core/levels';
import type { Item, Person, Rect } from '../src/core/types';
import { buildCamera } from '../src/camera';
import { buildLighting } from '../src/lighting';
import { buildPipeline, type Quality } from '../src/pipeline';
import { loadGlb, prepare } from '../src/loader';
import { mergeAll, rbox, shade, vinyl } from '../src/geo';
import { P } from '../src/palette';
import { buildModels, standIn } from '../src/build/models';
import { buildTools, type Speed } from '../src/build/index';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('view') as HTMLCanvasElement;

/** The camera rig has no "do not pan" switch yet, so it listens to this filter in front of the canvas. */
let camDrag = true;
function filtered(el: HTMLCanvasElement): HTMLElement {
  const down = new Map<number, PointerEvent>(), press: ((e: PointerEvent) => void)[] = [];
  return new Proxy(el, { get(t, k) {
    if (k === 'addEventListener') return (type: string, fn: (e: PointerEvent) => void, o?: AddEventListenerOptions) => {
      if (type === 'pointerdown') press.push(fn);
      t.addEventListener(type, ((e: PointerEvent) => {
        if (type === 'pointerdown') { if (down.size === 1) for (const last of down.values()) fn(last); down.set(e.pointerId, e); }
        if (type === 'pointermove' && down.has(e.pointerId)) { const first = down.get(e.pointerId)!; down.set(e.pointerId, new PointerEvent('pointerdown', { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, button: first.button, pointerType: e.pointerType })); if (!camDrag && down.size === 1 && first.button === 0) return; }
        if (type === 'pointerup' || type === 'pointercancel') down.delete(e.pointerId);
        fn(e);
      }) as EventListener, o);
    };
    const v = Reflect.get(t, k); return typeof v === 'function' ? v.bind(t) : v;
  } });
}

async function start(): Promise<void> {
  const sim = createSim({ seed: 4, map: q.has('big') ? bigMap() : undefined });
  if (!q.has('empty')) demoLayout(sim);
  const level = q.get('level');
  if (level) { sim.state.level = { id: Number(level) || 1, since: 0, result: 'playing', stars: 0 }; sim.state.money = 10000; const l = LEVELS[(Number(level) || 1) - 1]; sim.state.unlocked = [...l.rooms]; }
  if (q.has('money')) sim.state.money = Number(q.get('money'));
  if (level === 'won' || level === 'lost') { Object.assign(sim.state, { tick: 7340, reputation: level === 'won' ? 71.5 : 0 }); sim.state.stats.cured = level === 'won' ? 41 : 12; if (level === 'won') sim.state.money = 12480; }
  const map = sim.state.map, b = map.building, cx = b.x + b.w / 2, cz = b.z + b.d / 2;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  await renderer.init();
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), light = buildLighting(scene, renderer);
  light.key.position.add(new THREE.Vector3(cx, 0, cz)); light.key.target.position.set(cx, 0, cz);
  const sc = light.key.shadow.camera; sc.left = sc.bottom = -27; sc.right = sc.top = 27; sc.near = -20; sc.far = 60; sc.updateProjectionMatrix();
  const rig = buildCamera(filtered(canvas), { x: [b.x, b.x + b.w], z: [b.z, b.z + b.d], reach: [45, 60] });
  rig.goTo({ target: [cx - 2, 0, cz], width: 44, height: 30, yaw: 42, pitch: 40 }, true);

  // ---- plain floor
  const lawn = shade(new THREE.Mesh(rbox(map.w, 0.6, map.d, 0.3), vinyl(P.green, 0.9)), false); lawn.position.set(map.w / 2, -0.75, map.d / 2); scene.add(lawn);
  const tile = new THREE.InstancedMesh(rbox(1.96, 0.16, 1.96, 0.04, 2).translate(0, -0.16, 0), vinyl(0xffffff, 0.5), (b.w * b.d) / 4), m = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0, k = 0; i < b.w / 2; i++) for (let j = 0; j < b.d / 2; j++, k++) { tile.setMatrixAt(k, m.makeTranslation(b.x + i * 2 + 1, 0, b.z + j * 2 + 1)); tile.setColorAt(k, c.setHex((i + j) % 2 ? P.mint : 0xd6f3ea)); }
  tile.receiveShadow = true; scene.add(tile);
  const sub = shade(new THREE.Mesh(rbox(b.w + 0.4, 0.3, b.d + 0.4, 0.1), vinyl(P.greyLight)), false); sub.position.set(cx, -0.36, cz); scene.add(sub);

  const gltf = await loadGlb(import.meta.env.BASE_URL + 'models/props.glb');
  if (gltf) prepare(gltf.scene);
  const models = buildModels(gltf?.scene ?? null);

  // ---- rooms as boxes, items as models, people as dolls
  const world = new THREE.Group(), crowd = new THREE.Group(); scene.add(world, crowd);
  const wall = vinyl(P.cream, 0.8), floorA = vinyl(P.sky, 0.7), floorB = vinyl(P.pink, 0.7);
  let hidden: { item?: number; room?: number } | null = null, rev = -1;
  const walls = (r: Rect, door: { side: string; at: number }): THREE.Mesh => {
    const g: THREE.BufferGeometry[] = [], h = 1.2, t = 0.3;
    const add = (x0: number, z0: number, x1: number, z1: number): void => { if (x1 - x0 + z1 - z0 > 0.1) g.push(rbox(x1 - x0 + t, h, z1 - z0 + t, 0.08, 3).translate((x0 + x1) / 2, 0, (z0 + z1) / 2)); };
    const X = r.x + r.w, Z = r.z + r.d;
    for (const [s, z] of [['n', r.z], ['s', Z]] as const) if (door.side === s) { add(r.x, z, door.at, z); add(door.at + 2, z, X, z); } else add(r.x, z, X, z);
    for (const [s, x] of [['w', r.x], ['e', X]] as const) if (door.side === s) { add(x, r.z, x, door.at); add(x, door.at + 2, x, Z); } else add(x, r.z, x, Z);
    return shade(new THREE.Mesh(mergeAll(g), wall));
  };
  const rebuild = (): void => {
    rev = sim.state.layoutRev; world.clear(); world.add(walls(b, map.entrance));
    for (const r of sim.state.rooms) {
      if (hidden?.room === r.id) continue;
      const f = shade(new THREE.Mesh(new THREE.PlaneGeometry(r.rect.w, r.rect.d).rotateX(-Math.PI / 2), r.type === 'gp' ? floorA : floorB), false);
      f.position.set(r.rect.x + r.rect.w / 2, 0.012, r.rect.z + r.rect.d / 2); world.add(f, walls(r.rect, r.door));
    }
    for (const i of sim.state.items) {
      if (hidden?.item === i.id) continue;
      const o = models.item(i.type), [w, d] = footprint(i.type, i.rot); o.position.set(i.x + w / 2, 0.012, i.z + d / 2); o.rotation.y = (i.rot * Math.PI) / 2; o.userData.item = i; world.add(o);
    }
    world.updateMatrixWorld(true);
  };
  const dolls = new Map<number, THREE.Object3D>();
  const people = (k: number): void => {
    const live = new Set<number>();
    for (const p of sim.state.people) {
      live.add(p.id);
      let o = dolls.get(p.id); if (!o) { o = standIn(p.look); dolls.set(p.id, o); crowd.add(o); }
      o.position.set(p.px + (p.x - p.px) * k, p.py + (p.y - p.py) * k, p.pz + (p.z - p.pz) * k); o.rotation.y = p.yaw;
    }
    for (const [id, o] of dolls) if (!live.has(id)) { o.removeFromParent(); dolls.delete(id); }
  };

  // ---- picking
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), v = new THREE.Vector3(), a = new THREE.Vector3(), e = new THREE.Vector3(), box = new THREE.Box3(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const cast = (x: number, y: number): THREE.Ray => { ray.setFromCamera(ndc.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), rig.camera); return ray.ray; };
  const groundAt = (x: number, y: number): { x: number; z: number } | null => { const p = cast(x, y).intersectPlane(ground, v); return p ? { x: p.x, z: p.z } : null; };
  const person = (id: number): Person | undefined => sim.state.people.find((p) => p.id === id);
  let speed: Speed = 1;
  const tools = buildTools({
    sim, scene, camera: rig.camera, canvas, propsGltf: gltf, groundAt,
    setCameraDragEnabled: (on) => { camDrag = on; },
    pickPerson(x, y) {
      const r = cast(x, y); let best: number | null = null, bd = Infinity;
      for (const p of sim.state.people) { const d2 = r.distanceSqToSegment(a.set(p.x, 0.3, p.z), e.set(p.x, 1.8, p.z)), d = r.origin.distanceTo(e); if (d2 < 0.36 && d < bd) { bd = d; best = p.id; } }
      return best;
    },
    pickItem(x, y) {
      const r = cast(x, y); let best: number | null = null, bd = Infinity;
      for (const o of world.children) { const i = o.userData.item as Item | undefined; if (!i || !r.intersectBox(box.setFromObject(o), a)) continue; const d = a.distanceTo(r.origin) + (ITEMS[i.type].solid ? 0 : 4); if (d < bd) { bd = d; best = i.id; } }
      return best;
    },
    pickRoom(x, y) { const g = groundAt(x, y); return g ? (sim.state.rooms.find((r) => g.x > r.rect.x && g.x < r.rect.x + r.rect.w && g.z > r.rect.z && g.z < r.rect.z + r.rect.d)?.id ?? null) : null; },
    headOf(id, out) { const p = person(id); if (!p) return false; out.set(p.x, p.y + 2.3, p.z); return true; },
    hide(ref) { hidden = ref; rebuild(); },
    setSpeed(s) { speed = s; }, dress: () => {}, setEvening: (on) => light.setEvening(on),
    focus(x, z) { follow = { x, z }; },
    newGame: (kind) => console.log('newGame', kind), startMenu: q.has('menu'),
  });
  if (level === 'won' || level === 'lost') { Object.assign(sim.state.level!, { result: level, stars: level === 'won' ? Number(q.get('stars') ?? 3) : 0 }); tools.onEvent({ type: level === 'won' ? 'levelWon' : 'levelLost' }); }
  let follow: { x: number; z: number } | null = null;
  rig.onTap = (x, y) => { tools.onTap(x, y); };
  rig.onHover = (x, y, mouse) => tools.onHover(x, y, mouse);

  const pipe = buildPipeline(renderer, scene, rig.camera, (q.get('q') as Quality | null) ?? 'medium');
  const resize = (): void => { rig.resize(innerWidth, innerHeight); pipe.resize(innerWidth, innerHeight); };
  addEventListener('resize', resize); resize();
  let last = performance.now(), t = 0, acc = 0;
  const frame = (now: number): void => {
    const dt = Math.min((now - last) / 1000, 0.1); last = now; t += dt; acc += dt * speed;
    while (acc >= 0.1) { sim.tick(); acc -= 0.1; for (const ev of sim.drainEvents()) tools.onEvent(ev); }
    if (rev !== sim.state.layoutRev) rebuild();
    people(acc / 0.1);
    if (follow) { rig.goTo({ target: [follow.x, 0, follow.z], width: 0, height: 2 * rig.view.dist * Math.tan(Math.PI / 18), yaw: rig.view.yaw, pitch: rig.view.pitch }); follow = null; }
    rig.update(dt); light.update(dt); tools.update(t, dt); pipe.render();
  };
  await renderer.setAnimationLoop(frame);
  // a hidden browser tab gets no animation frames: keep the test page alive for automated checks
  setInterval(() => { if (performance.now() - last > 150) { (renderer as unknown as { updateFrame(): void }).updateFrame(); frame(performance.now()); } }, 40);
  Object.assign(window, { __t: { sim, tools, frame, rig, scene, renderer, THREE } });
}
start().catch((e: unknown) => console.error(e));
// ?stay = no automatic reload while others edit files
if (q.has('stay')) import.meta.hot?.on('vite:beforeFullReload', () => { throw new Error('(stay) reload skipped'); });
