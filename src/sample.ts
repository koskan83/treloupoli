import * as THREE from 'three/webgpu';
import { uv, vec4 } from 'three/tsl';
import { CHARACTERS, HOSE, PROPS, SHOTS } from './layout';
import { buildCamera } from './camera';
import { buildCharacter, type Character } from './characters';
import { buildEffects } from './effects';
import { buildGarden, buildRoom } from './room';
import { buildLighting } from './lighting';
import { buildMachine } from './machine';
import { buildPipeline, type Quality } from './pipeline';
import { buildUi } from './ui';
import { loadGlb, mergeStatic, placeholderProp, prepare } from './loader';
import { shade, vinyl } from './geo';
import { P } from './palette';

interface Stats { fps: number; drawCalls: number; triangles: number; quality: Quality; backend: string; ready: boolean; hidden: boolean; real: string[]; placeholders: string[] }
declare global { interface Window { __stats: Stats; __scene: THREE.Scene; __bench(count?: number, quality?: Quality): Promise<{ ms: number; cpu: number }> } }

const q = new URLSearchParams(location.search);
const STILL = q.has('still');
const STILL_TIME = 7.4;
const shotName = (q.get('shot') ?? 'wide') as keyof typeof SHOTS;
// ?cam=x,y,z,width,yaw,pitch overrides the shot, for close inspection
const cam = q.get('cam')?.split(',').map(Number);
const shot = cam?.length === 6 && cam.every(Number.isFinite)
  ? { target: [cam[0], cam[1], cam[2]] as [number, number, number], width: cam[3], height: cam[3] * 0.56, yaw: cam[4], pitch: cam[5] }
  : SHOTS[shotName] ?? SHOTS.wide;
const wanted = (['high', 'medium', 'low'] as const).find((v) => v === q.get('q')) ?? null;

const stats: Stats = (window.__stats = { fps: 0, drawCalls: 0, triangles: 0, quality: 'high', backend: '', ready: false, hidden: document.hidden, real: [], placeholders: [] });

/** Integrated and phone GPUs start one step lower; the automatic check can still move them down. */
async function isSmallGpu(): Promise<boolean> {
  try {
    const info = (await navigator.gpu?.requestAdapter())?.info;
    return !info || /intel|qualcomm|arm|img/i.test(info.vendor);
  } catch { return true; }
}

async function start(): Promise<void> {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  let paused = false;
  const evening = q.has('evening');
  const ui = buildUi({
    evening: (v) => light.setEvening(v),
    pause: (v) => { paused = v; },
  }, { evening, still: STILL });

  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL: q.has('webgl') });
  await renderer.init();
  stats.backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps the palette hues, only rolls off the very brightest values
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;

  const scene = (window.__scene = new THREE.Scene());
  const light = buildLighting(scene, renderer);
  light.setEvening(evening, true);
  const rig = buildCamera(canvas);

  scene.add(buildRoom());
  const garden = buildGarden();
  scene.add(garden.group);

  // soft shadow of the whole toy on its table
  const under = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const e = uv().sub(0.5).length().mul(2);
  under.colorNode = vec4(0.2, 0.16, 0.42, e.oneMinus().clamp(0, 1).smoothstep(0, 0.75).mul(0.42));
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(30, 32), under);
  pad.rotation.x = -Math.PI / 2; pad.position.set(0, -1.75, 0);
  scene.add(pad);

  // ---- models
  const base = import.meta.env.BASE_URL + 'models/';
  const [propsGlb, ...bodies] = await Promise.all([loadGlb(base + 'props.glb'), ...CHARACTERS.map((c) => loadGlb(`${base}characters/${c.name}.glb`))]);

  const props = new THREE.Group();
  if (propsGlb) prepare(propsGlb.scene);
  for (const p of PROPS) {
    const src = propsGlb?.scene.getObjectByName(p.name);
    if (!src) { if (propsGlb) console.warn(`[models] props.glb has no node "${p.name}", using a placeholder`); if (!stats.placeholders.includes(p.name)) stats.placeholders.push(p.name); }
    else if (!stats.real.includes(p.name)) stats.real.push(p.name);
    const o = src ? src.clone(true) : placeholderProp(p.name);
    const holder = new THREE.Group();
    holder.add(o);
    holder.position.set(...p.pos);
    holder.rotation.y = ((p.rot ?? 0) * Math.PI) / 180;
    holder.scale.setScalar(p.scale ?? 1);
    props.add(holder);
  }
  if (HOSE) {
    const curve = new THREE.CatmullRomCurve3(HOSE.map((v) => new THREE.Vector3(...v)));
    props.add(shade(new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.085, 12), vinyl(P.coral, 0.6))));
  }
  const glows: THREE.MeshStandardMaterial[] = [];
  props.traverse((o) => {
    if (o instanceof THREE.Mesh) for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) if (m.name.startsWith('glow_') && !glows.includes(m)) glows.push(m);
  });
  const machine = buildMachine(props, glows);
  scene.add(props);
  const merged = mergeStatic(props, (o) => /^deflator_(needle|lever|bellows|bulb)|^door_leaf/.test(o.name));
  scene.add(merged);

  const people: Character[] = CHARACTERS.map((c, i) => {
    const ch = buildCharacter(c, bodies[i], STILL, i + 1);
    (ch.real ? stats.real : stats.placeholders).push(c.name);
    scene.add(ch.root);
    return ch;
  });
  const fx = buildEffects(scene, people, STILL);
  rig.goTo(shot, true);

  // ---- picking: a generous capsule per character, cheap and forgiving for small fingers
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const pick = (x: number, y: number): Character | null => {
    ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, rig.camera);
    let best: Character | null = null, bd = Infinity;
    for (const c of people) {
      a.copy(c.root.position).setY(c.root.position.y + 0.4); b.copy(c.head).setY(c.head.y - 0.75);
      const d2 = ray.ray.distanceSqToSegment(a, b), d = ray.ray.origin.distanceTo(b);
      if (d2 < 0.62 ** 2 && d < bd) { bd = d; best = c; }
    }
    return best;
  };
  const setHover = (h: Character | null): void => { for (const c of people) c.hover(c === h); canvas.classList.toggle('point', !!h); };
  rig.onHover = (x, y, mouse) => { if (mouse) setHover(pick(x, y)); };
  rig.onTap = (x, y) => { const c = pick(x, y); if (c && !paused) { c.poke(); fx.confetti(c.head); } };
  canvas.addEventListener('pointerleave', () => setHover(null));

  // ---- quality
  const coarse = matchMedia('(pointer:coarse)').matches;
  const pipe = buildPipeline(renderer, scene, rig.camera, wanted ?? (coarse || (await isSmallGpu()) ? 'medium' : 'high'));
  light.key.shadow.autoUpdate = false; // refreshed by hand below: every frame on high, every second one otherwise
  const resize = (): void => { rig.resize(innerWidth, innerHeight); pipe.resize(innerWidth, innerHeight); };
  addEventListener('resize', resize);
  resize();

  let t = STILL ? STILL_TIME : 0, last = performance.now(), acc = 0, frames = 0, slow = 0, warm = 0;
  for (const c of people) c.update(t, 0);
  machine(t, light.glow, light.evening);
  let first = true, tick = 0, idle = 0;
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'resize']) addEventListener(ev, () => { idle = -60; }, { passive: true });
  const frame = (now: number): void => {
    if (STILL && ++idle > 24) return; // a still picture needs no more frames; input wakes it up
    const real = Math.min((now - last) / 1000, 0.5), dt = Math.min(real, 0.05);
    last = now;
    const sim = paused || STILL ? 0 : dt;
    t += sim;
    rig.update(dt);
    light.update(dt);
    canvas.classList.toggle('drag', rig.dragging);
    for (const c of people) { c.update(t, sim); if (STILL || paused) c.hover(false); }
    machine(t, light.glow, light.evening);
    garden.sway.forEach((o, i) => { o.rotation.z = Math.sin(t * 0.9 + i * 1.3) * 0.018; });
    fx.update(t, sim, rig.camera, light.evening);
    if (pipe.quality === 'high' || STILL || (tick++ & 1) === 0) light.key.shadow.needsUpdate = true;
    renderer.info.reset();
    pipe.render();

    stats.drawCalls = renderer.info.render.drawCalls;
    stats.triangles = renderer.info.render.triangles;
    stats.quality = pipe.quality;
    stats.hidden = document.hidden;
    if (first) { first = false; ui.ready(); stats.ready = true; }
    acc += real; frames++;
    if (acc >= 1) {
      stats.fps = Math.round(frames / acc);
      acc = 0; frames = 0; warm++;
      // step down only after a steady stretch of slowness, never because the tab was in the background
      if (!wanted && !STILL && warm > 4 && document.visibilityState === 'visible' && document.hasFocus()) {
        slow = stats.fps < 42 ? slow + 1 : 0;
        if (slow >= 4 && pipe.quality !== 'low') { pipe.setQuality(pipe.quality === 'high' ? 'medium' : 'low'); slow = 0; warm = 0; }
      }
    }
  };
  // True cost of a frame in ms (CPU + GPU), independent of requestAnimationFrame throttling.
  window.__bench = async (count = 40, quality?: Quality) => {
    await renderer.setAnimationLoop(null);
    idle = -1e6;
    if (quality) pipe.setQuality(quality);
    const queue = (renderer.backend as unknown as { device?: GPUDevice }).device?.queue;
    let clock = performance.now(), t0 = 0, cpu = 0;
    for (let i = -8; i < count; i++) {
      if (i === 0) { t0 = performance.now(); cpu = 0; }
      const c0 = performance.now();
      renderer.updateFrame();
      frame((clock += 16.7));
      cpu += performance.now() - c0;
      await queue?.onSubmittedWorkDone();
    }
    const ms = (performance.now() - t0) / count;
    last = performance.now();
    await renderer.setAnimationLoop(frame);
    return { ms: Math.round(ms * 10) / 10, cpu: Math.round((cpu / count) * 10) / 10 };
  };
  await renderer.setAnimationLoop(frame);
  setTimeout(() => ui.hideHint(), 14000);
}

start().catch((e: unknown) => {
  console.error(e);
  const p = document.createElement('p');
  p.style.cssText = 'position:fixed;inset:auto 0 45% 0;text-align:center;font-weight:700;z-index:9';
  p.textContent = 'Κάτι στράβωσε με τα γραφικά. Δοκίμασε να ανανεώσεις τη σελίδα.';
  document.body.append(p);
});
