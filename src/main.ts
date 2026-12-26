/**
 * The game: joins simulation, world, crowd and building tools.
 * URL parameters: ?q=high|medium|low  ?evening  ?webgl  ?fresh (ready-made hospital, ignores the saved game)  ?new=level<id>|free|demo (ids in core/levels.ts)  ?crowd=200 (speed test)
 */
import * as THREE from 'three/webgpu';
import './ui.css';
import { buildCamera } from './camera';
import { buildLighting } from './lighting';
import { buildPipeline, type Quality } from './pipeline';
import { loadGlb } from './loader';
import { createSim, demoLayout, loadSim } from './core/index';
import { ROOMS, START_MONEY } from './core/catalog';
import { LEVELS, bigMap } from './core/levels';
import { TICKS_PER_SECOND, type SimApi } from './core/types';
import { buildWorld } from './render/world';
import { loadCrowd } from './render/crowd';
import { buildBubbles } from './render/bubbles';
import { buildTools, type NewGame, type Speed } from './build/index';
import { calmWanted } from './build/progress';

const q = new URLSearchParams(location.search);
const SAVE = 'themehospital.save.v1';
const STEP = 1 / TICKS_PER_SECOND;
/** set just before a new game reloads the page, so that it does not land in the menu again */
const FRESH = 'themehospital.go';
const wanted = (['high', 'medium', 'low'] as const).find((v) => v === q.get('q')) ?? null;
const crowdTest = Math.min(Number(q.get('crowd')) || 0, 400);

/** 'level3' -> 3; 0 = not a level that exists */
const levelIn = (kind: string): number => { const n = Number(/^level(\d+)$/.exec(kind)?.[1] ?? 0); return LEVELS.some((l) => l.id === n) ? n : 0; };
function makeGame(kind: NewGame): SimApi {
  const seed = Date.now() & 0x7fffffff;
  const level = levelIn(kind);
  let sim = level ? createSim({ seed, level }) : createSim(kind === 'free' ? { seed, money: START_MONEY, map: bigMap() } : { seed });
  if (kind === 'demo') {
    demoLayout(sim);
    sim.state.money = START_MONEY / 2; // it comes furnished
    sim = loadSim(sim.save()); // the ready-made rooms are not something to undo
  }
  if (calmWanted()) sim.do({ type: 'setCalm', on: true });
  return sim;
}
/** The menu comes first: in front of the saved game (`menu`), or of a ready-made hospital when there is nothing to go on with (`backdrop`). */
function openGame(): { sim: SimApi; backdrop: boolean; menu?: boolean } {
  let chosen = false;
  try { chosen = sessionStorage.getItem(FRESH) !== null; sessionStorage.removeItem(FRESH); } catch { /* blocked */ }
  const asked = q.get('new') ?? '', kind = asked === 'free' || asked === 'demo' || levelIn(asked) ? (asked as NewGame) : null;
  if (kind && !crowdTest) return { sim: makeGame(kind), backdrop: false };
  if (!q.has('fresh') && !crowdTest) {
    try {
      const old = localStorage.getItem(SAVE);
      if (old) return { sim: loadSim(old), backdrop: false, menu: !chosen };
    } catch (e) {
      console.warn('[save] το παλιό παιχνίδι δεν άνοιξε', e);
      // keep the unreadable game aside instead of overwriting it
      try { localStorage.setItem(`${SAVE}.broken`, localStorage.getItem(SAVE) ?? ''); } catch { /* storage full or blocked */ }
    }
  }
  if (!crowdTest) return { sim: makeGame('demo'), backdrop: !q.has('fresh') };
  const sim = createSim({ seed: 1 });
  demoLayout(sim);
  sim.do({ type: 'setArrivalRate', perMinute: 240 });
  return { sim: loadSim(sim.save()), backdrop: false };
}

/** Integrated and phone GPUs start one step lower; the automatic check can still move them down. */
async function isSmallGpu(): Promise<boolean> {
  try {
    const info = (await navigator.gpu?.requestAdapter())?.info;
    return !info || /intel|qualcomm|arm|img/i.test(info.vendor);
  } catch { return true; }
}

function loadingScreen(): () => void {
  const el = document.createElement('div');
  el.id = 'load'; el.innerHTML = '<i></i>'; el.setAttribute('aria-label', 'Φορτώνει');
  document.body.append(el);
  return () => { el.style.opacity = '0'; setTimeout(() => el.remove(), 650); };
}

async function start(): Promise<void> {
  const loaded = loadingScreen();
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const { sim, backdrop, menu } = openGame(), { state } = sim, B = state.map.building;

  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL: q.has('webgl') });
  await renderer.init();
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const light = buildLighting(scene, renderer, { follow: true });
  light.setEvening(q.has('evening'), true);
  const rig = buildCamera(canvas, { yaw: null });
  const [props, crowd, small] = await Promise.all([loadGlb(import.meta.env.BASE_URL + 'models/props.glb'), loadCrowd(renderer), isSmallGpu()]);
  const world = buildWorld(scene, props, { light, rig });
  world.setOpenCorridor(true); // people queue there, so walls in front of a corridor drop too
  world.sync(state);
  await world.ready;
  const bubbles = buildBubbles(crowd);
  scene.add(crowd.group, bubbles.group);
  rig.goTo({ target: [B.x + B.w / 2, 0, B.z + B.d / 2], width: (B.w + B.d) * 0.86 + 4, height: (B.w + B.d) * 0.5 + 5, yaw: 42, pitch: 35 }, true);

  // ---- picking
  const caster = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const aim = (x: number, y: number): THREE.Ray => {
    const r = canvas.getBoundingClientRect();
    caster.setFromCamera(ndc.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), rig.camera);
    return caster.ray;
  };
  const groundAt = (x: number, y: number): { x: number; z: number } | null => {
    const p = aim(x, y).intersectPlane(floor, hit);
    return p ? { x: p.x, z: p.z } : null;
  };
  const pickPerson = (x: number, y: number): number | null => { aim(x, y); return crowd.pick(caster); };
  const pickItem = (x: number, y: number): number | null => world.itemAt(aim(x, y));

  // ---- menus and building tools
  let speed: Speed = 1;
  // Two open tabs share one saved game: only the one played last may write it.
  const me = `${Date.now()}.${Math.random()}`;
  const claim = (): void => { if (crowdTest) return; try { localStorage.setItem(`${SAVE}.owner`, me); } catch { /* blocked */ } };
  claim();
  addEventListener('pointerdown', claim, true);
  addEventListener('keydown', claim, true);
  const save = (): void => {
    if (crowdTest || backdrop) return;
    try {
      if (localStorage.getItem(`${SAVE}.owner`) !== me) return;
      localStorage.setItem(SAVE, sim.save());
    } catch (e) { console.warn('[save]', e); }
  };
  const tools = buildTools({
    sim, scene, camera: rig.camera, canvas, propsGltf: props, groundAt, pickPerson, pickItem,
    pickRoom: (x, y) => { const g = groundAt(x, y); return g ? world.roomAt(g.x, g.z) : null; },
    setCameraDragEnabled: (on) => rig.setDragEnabled(on),
    headOf: (id, out) => crowd.headOf(id, out),
    hide: (ref) => world.setGhostHidden(ref?.item ?? ref?.room ?? null),
    setSpeed: (v) => { speed = v; },
    setEvening: (on) => light.setEvening(on),
    focus: (x, z) => rig.focus(x, z),
    newGame: (kind) => {
      const to = new URLSearchParams(q);
      for (const k of ['fresh', 'new', 'crowd']) to.delete(k);
      try { localStorage.setItem(SAVE, makeGame(kind).save()); sessionStorage.setItem(FRESH, '1'); } catch (e) { console.warn('[save]', e); to.set('new', kind); } // no storage: the address carries the choice
      leaving = true; location.replace(location.pathname + (to.size ? `?${to}` : ''));
    },
    startMenu: backdrop, openMenu: menu,
    evening: q.has('evening'),
  });
  let leaving = false;
  rig.onTap = (x, y) => {
    const id = tools.active ? null : pickPerson(x, y);
    if (id !== null) crowd.poke(id);
    tools.onTap(x, y);
  };
  rig.onHover = (x, y, mouse) => {
    tools.onHover(x, y, mouse);
    const id = mouse && !tools.active ? pickPerson(x, y) : null, item = mouse && !tools.active && id === null ? pickItem(x, y) : null;
    crowd.setHover(id);
    world.setHighlight(item);
    canvas.classList.toggle('point', id !== null || item !== null);
  };
  canvas.addEventListener('pointerleave', () => { crowd.setHover(null); world.setHighlight(null); });

  // ---- quality
  const pipe = buildPipeline(renderer, scene, rig.camera, wanted ?? (matchMedia('(pointer:coarse)').matches || small ? 'medium' : 'high'), { proxies: true });
  light.key.shadow.autoUpdate = false; // by hand: every frame on high, every second one otherwise
  const resize = (): void => { rig.resize(innerWidth, innerHeight); pipe.resize(innerWidth, innerHeight); };
  addEventListener('resize', resize);
  resize();

  addEventListener('pagehide', () => { if (!leaving) save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && !leaving) save(); });
  setInterval(() => { if (!leaving) save(); }, 20_000);

  // ---- the loop
  const head = new THREE.Vector3();
  let t = 0, real = 0, acc = 0, last = performance.now(), n = 0, frames = 0, span = 0, slow = 0, warm = 0, shown = false;
  /** free play: the doors open once somebody works at a desk, in a gp room and in a room that treats (a level does this by itself) */
  const canOpen = (): boolean => state.desks.some((d) => d.staffId !== null) && (['diagnose', 'treat'] as const).every((stage) => state.rooms.some((r) => r.staffId !== null && ROOMS[r.type].stage === stage));
  const tick = (): void => {
    sim.tick();
    if (crowdTest && state.people.length >= crowdTest && state.arrivalRate > 0) sim.do({ type: 'setArrivalRate', perMinute: 0 });
    if (state.arrivalRate === 0 && !state.level && !crowdTest && canOpen()) sim.do({ type: 'setArrivalRate', perMinute: 8 });
    for (const e of sim.drainEvents()) {
      if (e.type === 'cured' && crowd.headOf(e.personId, head)) bubbles.confetti(head);
      tools.onEvent(e);
    }
  };
  const frame = (now: number): void => {
    const wall = Math.min((now - last) / 1000, 0.5), dt = Math.min(wall, 0.1), sdt = dt * speed;
    last = now; real += dt; t += sdt; acc += sdt;
    while (acc >= STEP) { tick(); acc -= STEP; }
    rig.update(dt);
    light.update(dt);
    canvas.classList.toggle('drag', rig.dragging);
    world.sync(state);
    world.update(real, dt, rig.camera, light.glow, light.evening);
    crowd.sync(state.people, acc / STEP, t, sdt, rig.camera);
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

  window.__game = {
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
  await renderer.setAnimationLoop(frame);
}

interface Debug {
  sim: SimApi; world: ReturnType<typeof buildWorld>; crowd: Awaited<ReturnType<typeof loadCrowd>>; rig: ReturnType<typeof buildCamera>; tools: ReturnType<typeof buildTools>;
  fps: number; info(): object; bench(count?: number, quality?: Quality): Promise<{ ms: number; cpu: number }>;
}
declare global { interface Window { __game: Debug } }

start().catch((e: unknown) => {
  console.error(e);
  document.getElementById('load')?.remove();
  const p = document.createElement('p');
  p.style.cssText = 'position:fixed;inset:auto 0 45% 0;text-align:center;font-weight:700;z-index:9';
  p.textContent = 'Κάτι στράβωσε με τα γραφικά. Δοκίμασε να ανανεώσεις τη σελίδα.';
  document.body.append(p);
});
