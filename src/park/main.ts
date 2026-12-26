/**
 * The fun park: joins simulation, world, crowd and menus, as src/main.ts does for the hospital.
 * URL parameters: ?q=high|medium|low  ?evening  ?webgl  ?new=level1|free|demo  ?crowd=200 (speed test, saves nothing)
 */
import * as THREE from 'three/webgpu';
import '../ui.css';
import { buildCamera } from '../camera';
import { buildLighting } from '../lighting';
import { buildPipeline, type Quality } from '../pipeline';
import { loadGlb } from '../loader';
import { PARK_LOOKS, loadCrowd } from '../render/crowd';
import { PARK_THOUGHTS, buildBubbles } from '../render/bubbles';
import { createPark, demoPark, fillPark, loadPark } from './core/index';
import { PARK_LEVELS } from './core/levels';
import { TICKS_PER_SECOND, type ParkApi } from './core/types';
import { buildPark } from './render/world';
import { buildParkTools, type NewPark, type Speed } from './ui/index';
import { calmWanted } from './ui/progress';

const q = new URLSearchParams(location.search);
const SAVE = 'themehospital.park.v1', STEP = 1 / TICKS_PER_SECOND;
/** set just before a new park reloads the page, so that it does not land in the menu again */
const FRESH = 'themehospital.park.go';
const wanted = (['high', 'medium', 'low'] as const).find((v) => v === q.get('q')) ?? null;
const crowdTest = Math.min(Number(q.get('crowd')) || 0, 500);

/** 'level1' -> 1; 0 = not a level that exists */
const levelIn = (kind: string): number => { const n = Number(/^level(\d+)$/.exec(kind)?.[1] ?? 0); return PARK_LEVELS.some((l) => l.id === n) ? n : 0; };
function makePark(kind: NewPark): ParkApi {
  const seed = Date.now() & 0x7fffffff, level = levelIn(kind);
  let sim = level ? createPark({ seed, level }) : createPark({ seed });
  if (kind === 'demo') { demoPark(sim); sim = loadPark(sim.save()); } // what came ready is not something to undo
  if (calmWanted()) sim.do({ type: 'setCalm', on: true });
  return sim;
}
/** The menu comes first: in front of the saved park (`menu`), or of a ready-made one when there is nothing to go on with (`backdrop`). */
function openPark(): { sim: ParkApi; backdrop: boolean; menu?: boolean } {
  let chosen = false;
  try { chosen = sessionStorage.getItem(FRESH) !== null; sessionStorage.removeItem(FRESH); } catch { /* blocked */ }
  const asked = q.get('new') ?? '', kind = asked === 'free' || asked === 'demo' || levelIn(asked) ? (asked as NewPark) : null;
  if (crowdTest) return { sim: makePark('demo'), backdrop: false };
  if (kind) return { sim: makePark(kind), backdrop: false };
  try {
    const old = localStorage.getItem(SAVE);
    if (old) return { sim: loadPark(old), backdrop: false, menu: !chosen };
  } catch (e) {
    console.warn('[save] το παλιό πάρκο δεν άνοιξε', e);
    // keep the unreadable game aside instead of overwriting it
    try { localStorage.setItem(`${SAVE}.broken`, localStorage.getItem(SAVE) ?? ''); } catch { /* storage full or blocked */ }
  }
  return { sim: makePark('demo'), backdrop: true };
}
/** Integrated and phone GPUs start one step lower; the automatic check can still move them down. */
async function isSmallGpu(): Promise<boolean> {
  try { const info = (await navigator.gpu?.requestAdapter())?.info; return !info || /intel|qualcomm|arm|img/i.test(info.vendor); } catch { return true; }
}
function loadingScreen(): () => void {
  const el = document.createElement('div');
  el.id = 'load'; el.innerHTML = '<i></i>'; el.setAttribute('aria-label', 'Φορτώνει');
  document.body.append(el);
  return () => { el.style.opacity = '0'; el.style.pointerEvents = 'none'; setTimeout(() => el.remove(), 650); };
}

async function start(): Promise<void> {
  const loaded = loadingScreen(), canvas = document.getElementById('view') as HTMLCanvasElement;
  const { sim, backdrop, menu } = openPark(), { state } = sim, A = state.map.area;

  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL: q.has('webgl') });
  await renderer.init();
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene(), light = buildLighting(scene, renderer, { follow: true });
  light.setEvening(q.has('evening'), true);
  const rig = buildCamera(canvas, { yaw: null });
  const [models, crowd, small] = await Promise.all([loadGlb(import.meta.env.BASE_URL + 'models/park.glb'), loadCrowd(renderer, { looks: PARK_LOOKS }), isSmallGpu()]);
  const world = buildPark(scene, models, { light, rig });
  world.sync(state);
  await world.ready;
  const bubbles = buildBubbles(crowd, PARK_THOUGHTS);
  scene.add(crowd.group, bubbles.group);
  // an empty park is entered through its gate, a finished one is seen whole
  const empty = !state.attractions.length;
  rig.goTo(empty ? { target: [state.map.gate.at + 1, 0, A.z + A.d - 9], width: 44, height: 27, yaw: 42, pitch: 35 } : { target: [A.x + A.w / 2, 0, A.z + A.d / 2], width: (A.w + A.d) * 0.72, height: (A.w + A.d) * 0.42, yaw: 42, pitch: 35 }, true);

  // ---- picking
  const caster = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const aim = (x: number, y: number): THREE.Ray => {
    const r = canvas.getBoundingClientRect();
    caster.setFromCamera(ndc.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), rig.camera);
    return caster.ray;
  };
  const groundAt = (x: number, y: number): { x: number; z: number } | null => { const p = aim(x, y).intersectPlane(floor, hit); return p ? { x: p.x, z: p.z } : null; };
  const pickPerson = (x: number, y: number): number | null => { aim(x, y); return crowd.pick(caster); };
  const pickItem = (x: number, y: number): number | null => world.idAt(aim(x, y));

  // ---- menus and building tools
  let speed: Speed = 1, leaving = false;
  // Two open tabs share one saved park: only the one played last may write it.
  const me = `${Date.now()}.${Math.random()}`;
  const claim = (): void => { if (crowdTest) return; try { localStorage.setItem(`${SAVE}.owner`, me); } catch { /* blocked */ } };
  claim();
  addEventListener('pointerdown', claim, true);
  addEventListener('keydown', claim, true);
  const save = (): void => {
    if (crowdTest || backdrop || leaving) return;
    try { if (localStorage.getItem(`${SAVE}.owner`) === me) localStorage.setItem(SAVE, sim.save()); } catch (e) { console.warn('[save]', e); }
  };
  /** the address without what belonged to this park only */
  const kept = (): URLSearchParams => { const to = new URLSearchParams(q); for (const k of ['new', 'crowd']) to.delete(k); return to; };
  const tools = buildParkTools({
    sim, scene, camera: rig.camera, canvas, groundAt, pickPerson, pickItem,
    model: (w) => world.model(w),
    setCameraDragEnabled: (on) => rig.setDragEnabled(on),
    headOf: (id, out) => crowd.headOf(id, out),
    setSpeed: (v) => { speed = v; },
    setEvening: (on) => light.setEvening(on),
    focus: (x, z) => rig.focus(x, z),
    newGame: (kind) => {
      const to = kept();
      try { localStorage.setItem(SAVE, makePark(kind).save()); sessionStorage.setItem(FRESH, '1'); } catch (e) { console.warn('[save]', e); to.set('new', kind); } // no storage: the address carries the choice
      leaving = true; location.replace(location.pathname + (to.size ? `?${to}` : ''));
    },
    toHospital: () => { save(); const to = kept(); location.href = `./${to.size ? `?${to}` : ''}`; },
    startMenu: backdrop, openMenu: !!menu, evening: q.has('evening'),
  });
  rig.onTap = (x, y) => { const id = tools.active ? null : pickPerson(x, y); if (id !== null) crowd.poke(id); tools.onTap(x, y); };
  rig.onHover = (x, y, mouse) => {
    tools.onHover(x, y, mouse);
    const id = mouse && !tools.active ? pickPerson(x, y) : null, item = mouse && !tools.active && id === null ? pickItem(x, y) : null;
    crowd.setHover(id); world.setHighlight(item);
    canvas.classList.toggle('point', id !== null || item !== null);
  };
  canvas.addEventListener('pointerleave', () => { crowd.setHover(null); world.setHighlight(null); });

  // ---- quality
  const pipe = buildPipeline(renderer, scene, rig.camera, wanted ?? (matchMedia('(pointer:coarse)').matches || small ? 'medium' : 'high'), { proxies: true });
  light.key.shadow.autoUpdate = false; // by hand: every frame on high, every second one otherwise
  const resize = (): void => { rig.resize(innerWidth, innerHeight); pipe.resize(innerWidth, innerHeight); };
  addEventListener('resize', resize);
  resize();
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  setInterval(save, 20_000);

  // ---- the loop
  const head = new THREE.Vector3();
  let t = 0, real = 0, acc = 0, last = performance.now(), n = 0, frames = 0, span = 0, slow = 0, warm = 0, shown = false;
  const tick = (): void => {
    sim.tick();
    for (const e of sim.drainEvents()) {
      if (e.type === 'leftHappy' && crowd.headOf(e.personId, head)) bubbles.confetti(head);
      tools.onEvent(e);
    }
  };
  const frame = (now: number): void => {
    const wall = Math.min((now - last) / 1000, 0.5), dt = Math.min(wall, 0.1), sdt = dt * speed;
    last = now; real += dt; t += sdt; acc += sdt;
    while (acc >= STEP) { tick(); acc -= STEP; }
    const alpha = acc / STEP;
    rig.update(dt); light.update(dt);
    canvas.classList.toggle('drag', rig.dragging);
    world.sync(state);
    world.update(real, dt, rig.camera, light.glow, light.evening, alpha);
    crowd.sync(state.people, alpha, t, sdt, rig.camera, world.poseOf); // after world.update: riders sit exactly where the ride is drawn
    bubbles.sync(state.people, t, sdt, rig.camera);
    tools.update(real, dt);
    if (pipe.quality === 'high' || (n++ & 1) === 0) light.key.shadow.needsUpdate = true;
    renderer.info.reset();
    pipe.render();
    if (!shown) { shown = true; loaded(); }

    frames++; span += wall;
    if (span < 1) return;
    window.__game.fps = Math.round(frames / span);
    frames = 0; span = 0; warm++;
    // step down only after a steady stretch of slowness, never because the tab was in the background
    if (!wanted && warm > 4 && !document.hidden && document.hasFocus()) {
      slow = window.__game.fps < 42 ? slow + 1 : 0;
      if (slow >= 4 && pipe.quality !== 'low') { pipe.setQuality(pipe.quality === 'high' ? 'medium' : 'low'); slow = 0; warm = 0; }
    }
  };

  (window as unknown as { __game: ParkDebug }).__game = {
    sim, world, crowd, rig, tools, fps: 0,
    info: () => ({ fps: window.__game.fps, quality: pipe.quality, people: state.people.length, draws: renderer.info.render.drawCalls, tris: renderer.info.render.triangles, crowd: { ...crowd.stats }, px: [canvas.width, canvas.height] }),
    /** Real cost of a frame in ms (CPU + GPU), not limited by the screen or a hidden tab. */
    async bench(count = 40, quality) {
      await renderer.setAnimationLoop(null);
      if (quality) pipe.setQuality(quality);
      const queue = (renderer.backend as unknown as { device?: GPUDevice }).device?.queue;
      let clock = last, t0 = 0, cpu = 0;
      for (let i = -8; i < count; i++) {
        if (i === 0) { t0 = performance.now(); cpu = 0; }
        const c0 = performance.now();
        (renderer as unknown as { updateFrame(): void }).updateFrame();
        frame((clock += 16.7));
        cpu += performance.now() - c0;
        await queue?.onSubmittedWorkDone();
      }
      const ms = (performance.now() - t0) / count;
      last = performance.now();
      await renderer.setAnimationLoop(frame);
      return { ms: +ms.toFixed(1), cpu: +(cpu / count).toFixed(1) };
    },
  };
  // the speed test starts with its crowd inside
  if (crowdTest) { fillPark(sim, crowdTest); sim.drainEvents(); }
  await renderer.setAnimationLoop(frame);
}
/** window.__game, as in the hospital */
interface ParkDebug {
  sim: ParkApi; world: ReturnType<typeof buildPark>; crowd: Awaited<ReturnType<typeof loadCrowd>>; rig: ReturnType<typeof buildCamera>; tools: ReturnType<typeof buildParkTools>;
  fps: number; info(): object; bench(count?: number, quality?: Quality): Promise<{ ms: number; cpu: number }>;
}

start().catch((e: unknown) => {
  console.error(e);
  document.getElementById('load')?.remove();
  const p = document.createElement('p');
  p.style.cssText = 'position:fixed;inset:auto 0 45% 0;text-align:center;font-weight:700;z-index:9';
  p.textContent = 'Κάτι στράβωσε με τα γραφικά. Δοκίμασε να ανανεώσεις τη σελίδα.';
  document.body.append(p);
});
