import * as THREE from 'three/webgpu';
import type { Shot } from './layout';

type Range = [number, number];
const YAW: Range = [4, 86];    // stay on the open side of the diorama
const PITCH: [number, number] = [16, 62];
const DIST: [number, number] = [9, 95];
const FOV = 20;
const RAD = Math.PI / 180;
const clamp = (v: number, [a, b]: [number, number]): number => Math.min(b, Math.max(a, v));

export interface CameraRig {
  camera: THREE.PerspectiveCamera;
  update(dt: number): void;
  resize(w: number, h: number): void;
  goTo(s: Shot, instant?: boolean): void;
  onTap: (x: number, y: number) => void;
  onHover: (x: number, y: number, mouse: boolean) => void;
  readonly dragging: boolean;
  /** New limits, e.g. after the map size is known. Only the given fields change. */
  setLimits(l: CameraLimits): void;
  /** false: one finger or the left button no longer pans (a tool is using them). Taps, two fingers, right button, wheel and keys still work. */
  setDragEnabled(on: boolean): void;
  /** Glides to a point on the ground, same distance and angles. */
  focus(x: number, z: number): void;
  /** What the camera is heading for: ground point, distance, angles in degrees. */
  readonly view: Readonly<{ x: number; y: number; z: number; dist: number; yaw: number; pitch: number }>;
}
/** All optional; the defaults are those of the phase 0 sample. */
export interface CameraLimits {
  /** degrees, null = turn all the way round */ yaw?: [number, number] | null;
  pitch?: [number, number]; dist?: [number, number];
  /** where the point looked at may go */ x?: [number, number]; z?: [number, number];
  /** how far (units) things reach towards / away from the camera, for the near and far planes */ reach?: [number, number];
}

/** Pan / zoom-to-cursor / rotate, all eased. Mouse, keyboard and touch. */
export function buildCamera(el: HTMLElement, limits: CameraLimits = {}): CameraRig {
  const lim = { yaw: YAW as Range | null, pitch: PITCH, dist: DIST, x: [-6.5, 6.5] as Range, z: [-7.5, 7.5] as Range, reach: [32, 45] as Range, ...limits };
  const camera = new THREE.PerspectiveCamera(FOV, 1, 2, 160);
  const goal = { x: 0, y: 0.3, z: 0, dist: 50, yaw: 42, pitch: 35 };
  const cur = { ...goal };
  let w = 1, h = 1, shot: Shot | null = null, touched = false;
  const keys = new Set<string>();

  const place = (s: typeof cur): void => {
    const cy = Math.cos(s.pitch * RAD);
    camera.position.set(s.x + Math.sin(s.yaw * RAD) * cy * s.dist, s.y + Math.sin(s.pitch * RAD) * s.dist, s.z + Math.cos(s.yaw * RAD) * cy * s.dist);
    camera.lookAt(s.x, s.y, s.z);
    camera.near = Math.max(1, s.dist - lim.reach[0]); camera.far = s.dist + lim.reach[1];
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };
  const limit = (): void => {
    goal.x = clamp(goal.x, lim.x); goal.z = clamp(goal.z, lim.z);
    goal.y = clamp(goal.y, [0, 2]);
    if (lim.yaw) goal.yaw = clamp(goal.yaw, lim.yaw);
    goal.pitch = clamp(goal.pitch, lim.pitch); goal.dist = clamp(goal.dist, lim.dist);
  };
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** Point under the cursor on the horizontal plane through the target, for a given camera state. */
  const ground = (px: number, py: number, s: typeof cur): THREE.Vector3 | null => {
    place(s);
    const r = el.getBoundingClientRect();
    ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    plane.constant = -s.y;
    const p = ray.ray.intersectPlane(plane, new THREE.Vector3());
    place(cur);
    return p;
  };
  const panBy = (x0: number, y0: number, x1: number, y1: number): void => {
    const a = ground(x0, y0, goal), b = ground(x1, y1, goal);
    if (!a || !b) return;
    goal.x += a.x - b.x; goal.z += a.z - b.z; limit();
  };
  const zoomAt = (px: number, py: number, factor: number): void => {
    const a = ground(px, py, goal);
    goal.dist = clamp(goal.dist * factor, lim.dist);
    // Close up, tilt down gently towards eye level: faces matter more than floor.
    const b = ground(px, py, goal);
    if (a && b) { goal.x += a.x - b.x; goal.z += a.z - b.z; }
    limit();
  };

  const ptr = new Map<number, { x: number; y: number }>();
  let mode: 'pan' | 'rotate' | null = null, moved = 0, dragging = false, dragPans = true;
  /** where the press began: a fingertip rolls a little during a tap, a mouse does not */
  let from = { x: 0, y: 0 }, slop = 6;
  let pinch: { d: number; a: number; x: number; y: number } | null = null;
  const two = (): { d: number; a: number; x: number; y: number } => {
    const [p, q] = [...ptr.values()];
    return { d: Math.hypot(p.x - q.x, p.y - q.y), a: Math.atan2(q.y - p.y, q.x - p.x), x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  };
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
    ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptr.size === 1) { mode = e.button === 2 || e.button === 1 ? 'rotate' : 'pan'; moved = 0; from = { x: e.clientX, y: e.clientY }; slop = e.pointerType === 'touch' ? 11 : 6; }
    else if (ptr.size === 2) { pinch = two(); moved = 99; }
  });
  el.addEventListener('pointermove', (e) => {
    const p = ptr.get(e.pointerId);
    if (!p) { rig.onHover(e.clientX, e.clientY, e.pointerType === 'mouse'); return; }
    const ox = p.x, oy = p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (ptr.size === 2 && pinch) {
      const n = two();
      let da = n.a - pinch.a;
      if (da > Math.PI) da -= Math.PI * 2; else if (da < -Math.PI) da += Math.PI * 2;
      panBy(pinch.x, pinch.y, n.x, n.y);
      if (n.d > 10) zoomAt(n.x, n.y, pinch.d / n.d);
      goal.yaw += da / RAD * 0.9; limit();
      pinch = n; touched = true;
      return;
    }
    moved = Math.max(moved, Math.hypot(p.x - from.x, p.y - from.y)); // the furthest it got, so that shaking on the spot stays a tap
    if (moved < slop) return;
    if (mode === 'pan' && !dragPans) return;
    dragging = true; touched = true;
    if (mode === 'pan') panBy(ox, oy, p.x, p.y);
    else { goal.yaw -= (p.x - ox) * 0.22; goal.pitch += (p.y - oy) * 0.16; limit(); }
  });
  const up = (e: PointerEvent): void => {
    if (!ptr.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && ptr.size === 0 && moved < slop && mode === 'pan') rig.onTap(e.clientX, e.clientY);
    pinch = null;
    if (ptr.size === 0) { mode = null; dragging = false; } else moved = 99;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    touched = true;
    const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    zoomAt(e.clientX, e.clientY, Math.exp(Math.max(-240, Math.min(240, px)) * 0.0016));
  }, { passive: false });
  const MOVE = ['KeyQ', 'KeyE', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract'];
  addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey && MOVE.includes(e.code) && !(e.target as HTMLElement).closest?.('input')) {
    // a quick tap already turns a noticeable step; holding keeps turning
    if (!e.repeat && (e.code === 'KeyQ' || e.code === 'KeyE')) { goal.yaw += e.code === 'KeyE' ? 12 : -12; limit(); }
    keys.add(e.code); touched = true;
  } });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const fit = (s: Shot): number => {
    const v = Math.tan((FOV / 2) * RAD);
    return Math.max(s.height / 2 / v, s.width / 2 / (v * (w / h)));
  };

  const rig: CameraRig = {
    camera,
    onTap: () => {},
    onHover: () => {},
    get dragging() { return dragging; },
    get view() { return goal; },
    setDragEnabled(on) { dragPans = on; if (!on && mode === 'pan') dragging = false; },
    focus(x, z) { goal.x = x; goal.z = z; touched = true; limit(); },
    setLimits(l) { Object.assign(lim, l); limit(); },
    goTo(s, instant) {
      shot = s; touched = false;
      [goal.x, goal.y, goal.z] = s.target;
      goal.yaw = lim.yaw ? s.yaw : s.yaw + Math.round((goal.yaw - s.yaw) / 360) * 360; goal.pitch = s.pitch; goal.dist = fit(s);
      if (instant) { Object.assign(cur, goal); place(cur); }
    },
    resize(nw, nh) {
      w = nw; h = nh; camera.aspect = w / h;
      if (shot && !touched) { goal.dist = fit(shot); cur.dist = goal.dist; }
      place(cur);
    },
    update(dt) {
      const has = (...c: string[]): number => (c.some((k) => keys.has(k)) ? 1 : 0);
      if (keys.size) {
        goal.yaw += (has('KeyE') - has('KeyQ')) * 75 * dt;
        const f = goal.dist * 0.32 * dt, sx = has('ArrowRight', 'KeyD') - has('ArrowLeft', 'KeyA'), sz = has('ArrowDown', 'KeyS') - has('ArrowUp', 'KeyW');
        const c = Math.cos(goal.yaw * RAD), s = Math.sin(goal.yaw * RAD);
        goal.x += (sx * c + sz * s) * f; goal.z += (-sx * s + sz * c) * f;
        goal.dist *= Math.exp((has('Minus', 'NumpadSubtract') - has('Equal', 'NumpadAdd')) * dt * 1.4);
        limit();
      }
      const e = 1 - Math.exp(-dt * 11);
      for (const k of Object.keys(cur) as (keyof typeof cur)[]) cur[k] += (goal[k] - cur[k]) * e;
      place(cur);
    },
  };
  return rig;
}
