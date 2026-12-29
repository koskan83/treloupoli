/**
 * The fun park: joins simulation, world, crowd and menus, as src/main.ts does for the hospital.
 * URL parameters: ?q=high|medium|low  ?evening  ?webgl  ?new=level1|free|demo (level100 = endless)  #levels|#saves|#endless (opens the menu there)  ?crowd=200 (speed test, saves nothing)
 */
import * as THREE from 'three/webgpu';
import '../ui.css';
import { buildCamera } from '../camera';
import { buildLighting } from '../lighting';
import { buildPipeline, type Quality } from '../pipeline';
import { SHADOW, buildGovernor, startQuality, tooSoon } from '../device';
import { loadGlb } from '../loader';
import { PARK_LOOKS, loadCrowd } from '../render/crowd';
import { addPrizes } from '../render/prize-models';
import { wearing } from '../prizes';
import { PARK_THOUGHTS, buildBubbles } from '../render/bubbles';
import { createPark, demoPark, fillPark, loadPark } from './core/index';
import { findParkLevel, parkLevelOf } from './core/levels';
import { played } from '../player';
import { PARK as SAVE, buildDesk, copyOf, goKey } from '../saves';
import { pageIn } from '../build/home';
import { gameName } from './ui/screens';
import { euro } from './ui/texts';
import { TICKS_PER_SECOND, type ParkApi } from './core/types';
import { buildPark } from './render/world';
import { addRides } from './render/new-rides';
import { buildParkTools, type NewPark, type Speed } from './ui/index';
import { calmWanted, noteScore } from './ui/progress';
import { audio } from '../audio/engine';
import { ParkSound } from '../audio/park';
import type { Audio } from '../audio/types';
import '../small.css';
import '../offline';

const q = new URLSearchParams(location.search);
const STEP = 1 / TICKS_PER_SECOND;
/** set just before a new park reloads the page, so that it does not land in the menu again; the main menu may put a kind of park in it */
const FRESH = goKey(SAVE);
const wanted = (['high', 'medium', 'low'] as const).find((v) => v === q.get('q')) ?? null;
const crowdTest = Math.min(Number(q.get('crowd')) || 0, 500);

/** 'level1' -> 1; 0 = not a level that exists */
const levelIn = (kind: string): number => { const n = Number(/^level(\d+)$/.exec(kind)?.[1] ?? 0); return findParkLevel(n) ? n : 0; };
function makePark(kind: NewPark): ParkApi {
  const seed = Date.now() & 0x7fffffff, level = levelIn(kind);
  let sim = level ? createPark({ seed, level }) : createPark({ seed });
  if (kind === 'demo') { demoPark(sim); sim = loadPark(sim.save()); } // what came ready is not something to undo
  if (calmWanted()) sim.do({ type: 'setCalm', on: true });
  return sim;
}
/** The menu comes first: in front of the saved park (`menu`), or of a ready-made one when there is nothing to go on with (`backdrop`). */
function openPark(): { sim: ParkApi; backdrop: boolean; menu?: boolean } {
  let go: string | null = null;
  try { go = sessionStorage.getItem(FRESH); sessionStorage.removeItem(FRESH); } catch { /* blocked */ }
  const chosen = go !== null, asked = q.get('new') ?? go ?? '', kind = asked === 'free' || asked === 'demo' || levelIn(asked) ? (asked as NewPark) : null;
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

  const scene = new THREE.Scene(), light = buildLighting(scene, renderer, { follow: true, taps: SHADOW.taps, shadowSize: SHADOW.size });
  const evening = q.has('evening') || !!parkLevelOf(state)?.evening;
  light.setEvening(evening, true);
  const rig = buildCamera(canvas, { yaw: null });
  const [models, crowd, first] = await Promise.all([loadGlb(import.meta.env.BASE_URL + 'models/park.glb'), loadCrowd(renderer, { looks: PARK_LOOKS }), startQuality()]); addPrizes(models, 'park'); addRides(models); crowd.outfit = wearing('park');
  const world = buildPark(scene, models, { light, rig, headOf: (id, out) => crowd.headOf(id, out), bang: (x, z) => place.boom(x, z) });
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
  let speed: Speed = 1, leaving = false, riding: number | null = null, /** in the hand, on its way to another place */ carried: number | null = null;
  const place = new ParkSound(audio(), () => performance.now() / 1000);
  /** eyes in the front car: they look at the rails ahead and turn a little softer than the car */
  const eye = new THREE.Vector3(), ahead = new THREE.Vector3(), upward = new THREE.Vector3(), turn = new THREE.Matrix4(), want = new THREE.Quaternion(), gaze = new THREE.Quaternion();
  let seated = false;
  const eyes = (dt: number): void => {
    if (riding === null || !world.trainView(riding, eye, ahead, upward)) { seated = false; return; }
    const c = rig.camera; want.setFromRotationMatrix(turn.lookAt(eye, ahead, upward)); if (seated) gaze.slerp(want, 1 - Math.exp(-dt * 9)); else gaze.copy(want); seated = true;
    c.position.copy(eye); c.quaternion.copy(gaze);
    c.fov = innerWidth < innerHeight ? 85 : 62; c.near = 0.2; c.far = 260; c.updateProjectionMatrix(); c.updateMatrixWorld();
  };
  /** The camera beside the rails: once in every run, on the first steep way down. */
  let smiled = false; const ahead2 = new THREE.Vector3(), beside = new THREE.Vector3(), WORLD_UP = new THREE.Vector3(0, 1, 0);
  const portrait = (): boolean => {
    if (riding === null || !world.rideTime(riding)) { smiled = false; return false; }
    if (smiled || !world.trainView(riding, eye, ahead, upward)) return false;
    ahead2.subVectors(ahead, eye).normalize(); if (ahead2.y > -0.55) return false;
    smiled = true; const c = rig.camera; beside.crossVectors(ahead2, WORLD_UP).normalize();
    c.position.copy(eye).addScaledVector(ahead2, 5).addScaledVector(beside, 2.2).addScaledVector(upward, 3.4); turn.lookAt(c.position, eye.addScaledVector(ahead2, -1.6).addScaledVector(upward, -0.6), WORLD_UP); c.quaternion.setFromRotationMatrix(turn);
    c.fov = 46; c.near = 0.2; c.far = 260; c.updateProjectionMatrix(); c.updateMatrixWorld(); return true;
  };
  // Two open tabs share one saved park: only the one played last may write it.
  const me = `${Date.now()}.${Math.random()}`;
  const claim = (): void => { if (crowdTest) return; try { localStorage.setItem(`${SAVE}.owner`, me); } catch { /* blocked */ } };
  claim();
  addEventListener('pointerdown', claim, true);
  addEventListener('keydown', claim, true);
  const save = (): void => {
    if (crowdTest || backdrop || leaving) return;
    try { if (localStorage.getItem(`${SAVE}.owner`) === me) { localStorage.setItem(SAVE, sim.save()); desk.noted(); noteScore(state); } } catch (e) { console.warn('[save]', e); }
  };
  /** the address without what belonged to this park only */
  const kept = (): string => { const to = new URLSearchParams(q); for (const k of ['new', 'crowd']) to.delete(k); return to.size ? `?${to}` : ''; };
  const again = (search = kept()): void => { leaving = true; location.replace(location.pathname + search); };
  let wonAt = state.level?.result === 'won' ? state.tick : 0;
  const opened = pageIn(location.hash); if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  place.backdrop = backdrop; place.menu = !!menu || !!opened;
  const desk = buildDesk({
    key: SAVE, idle: backdrop || !!crowdTest, game: `${state.seed}.${state.level?.id ?? 0}`, canvas,
    json: () => sim.save(), check: (json) => { loadPark(json); },
    label: () => ({ title: gameName(state), note: `${state.stats.happyLeft} χαρούμενοι${state.money === null ? '' : `, ${euro(state.money)}`}` }),
    // a minute of play, or a minute after the win; a lost level is not worth it
    worth: () => state.level?.result !== 'lost' && state.tick - (state.level?.result === 'won' ? wonAt : 0) > 60 * TICKS_PER_SECOND,
    write: (json) => { localStorage.setItem(SAVE, json); sessionStorage.setItem(FRESH, '1'); }, reload: () => again(),
  });
  const count = (): void => { if (!backdrop && !crowdTest) played('park', `${state.seed}.${state.level?.id ?? 0}`); };
  const tools = buildParkTools({
    sim, desk, openPage: opened, scene, camera: rig.camera, canvas, groundAt, pickPerson, pickItem,
    model: (w) => world.model(w), trackModel: (t, id, from) => world.trackModel(t, id, from), draft: (id, t, time) => world.draft(id, t, time),
    ride: (id) => { riding = place.riding = id; canvas.style.pointerEvents = id === null ? '' : 'none'; if (id === null) { rig.camera.fov = 20; rig.update(0); } }, rideTime: (id) => world.rideTime(id),
    hide: (id) => { carried = id; world.setHidden(id); },
    look: (x, z, size) => rig.goTo({ target: [x, 0, z], width: size, height: size * 0.62, yaw: rig.view.yaw, pitch: rig.view.pitch }),
    setCameraDragEnabled: (on) => rig.setDragEnabled(on),
    headOf: (id, out) => crowd.headOf(id, out), duckAt: (x, y) => world.duckAt(aim(x, y)), sparkle: (x, y, z) => world.sparkle(x, y, z),
    setSpeed: (v) => { speed = v; if (v) { place.menu = false; count(); } }, // time runs again: the start menu is gone
    setEvening: (on) => light.setEvening(on), dress: (o) => { crowd.outfit = o; },
    focus: (x, z) => rig.focus(x, z),
    newGame: (kind) => {
      const to = new URLSearchParams(kept());
      desk.setAside();
      try { localStorage.setItem(SAVE, makePark(kind).save()); sessionStorage.setItem(FRESH, '1'); } catch (e) { console.warn('[save]', e); to.set('new', kind); } // no storage: the address carries the choice
      again(to.size ? `?${to}` : '');
    },
    toGames: () => { save(); location.href = `./${kept()}`; },
    startMenu: backdrop, openMenu: !!menu || !!opened, evening,
  });
  if (!menu && !opened) count(); // no menu in front: time runs from the start
  rig.onTap = (x, y) => { const id = tools.active ? null : pickPerson(x, y); if (id !== null) { crowd.poke(id); audio().play('poke'); tools.onMeet(id); } tools.onTap(x, y); };
  rig.onHover = (x, y, mouse) => {
    tools.onHover(x, y, mouse);
    const id = mouse && !tools.active ? pickPerson(x, y) : null, item = mouse && !tools.active && id === null ? pickItem(x, y) : null;
    crowd.setHover(id); world.setHighlight(item);
    canvas.classList.toggle('point', id !== null || item !== null);
  };
  canvas.addEventListener('pointerleave', () => { crowd.setHover(null); world.setHighlight(null); });

  // ---- quality
  const pipe = buildPipeline(renderer, scene, rig.camera, wanted ?? first, { proxies: true });
  const govern = buildGovernor(pipe);
  light.key.shadow.autoUpdate = false; // by hand: every frame on high, every second one otherwise
  const resize = (): void => { rig.resize(innerWidth, innerHeight); pipe.resize(innerWidth, innerHeight); };
  addEventListener('resize', resize);
  resize();
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  setInterval(save, 20_000);

  // ---- the loop
  const head = new THREE.Vector3();
  let t = 0, real = 0, acc = 0, last = performance.now(), n = 0, frames = 0, span = 0, shown = false;
  const tick = (): void => {
    sim.tick();
    for (const e of sim.drainEvents()) {
      if (e.type === 'levelWon') wonAt = state.tick;
      if (e.type === 'leftHappy' && crowd.headOf(e.personId, head)) bubbles.confetti(head);
      place.event(state, e);
      tools.onEvent(e);
    }
  };
  const frame = (now: number): void => {
    if (tooSoon(now - last)) return;
    const wall = Math.min((now - last) / 1000, 0.5), dt = Math.min(wall, 0.1), sdt = dt * speed;
    last = now; real += dt; t += sdt; acc += sdt;
    while (acc >= STEP) { tick(); acc -= STEP; }
    const alpha = acc / STEP;
    if (riding === null) rig.update(dt); light.update(dt);
    canvas.classList.toggle('drag', rig.dragging);
    world.sync(state);
    world.update(real, dt, rig.camera, light.glow, light.evening, alpha);
    const people = carried === null ? state.people : state.people.filter((p) => p.seat === null || p.attractionId !== carried);
    if (portrait()) { // seen from the front first: whoever sits there is drawn for that camera
      world.update(real, 0, rig.camera, light.glow, light.evening, alpha); crowd.sync(people, alpha, t, 0, rig.camera, world.poseOf); renderer.info.reset(); pipe.render(); tools.onPhoto(copyOf(canvas));
    }
    eyes(dt); // the train has just moved
    crowd.sync(people, alpha, t, sdt, rig.camera, world.poseOf); // after world.update: riders sit exactly where the ride is drawn
    bubbles.sync(people, t, sdt, rig.camera);
    tools.update(real, dt);
    place.update(state, rig.view, rig.camera.fov, rig.camera.aspect, speed, light.evening);
    if (pipe.quality === 'high' || (n++ & 1) === 0) light.key.shadow.needsUpdate = true;
    renderer.info.reset();
    pipe.render();
    desk.drawn(riding === null);
    if (!shown) { shown = true; loaded(); }

    frames++; span += wall;
    if (span < 1) return;
    window.__game.fps = Math.round(frames / span);
    frames = 0; span = 0;
    if (!wanted) govern(window.__game.fps);
  };

  (window as unknown as { __game: ParkDebug }).__game = {
    sim, world, crowd, rig, tools, sound: audio(), place, fps: 0,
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
  sim: ParkApi; world: ReturnType<typeof buildPark>; crowd: Awaited<ReturnType<typeof loadCrowd>>; rig: ReturnType<typeof buildCamera>; tools: ReturnType<typeof buildParkTools>; sound: Audio; place: ParkSound;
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
