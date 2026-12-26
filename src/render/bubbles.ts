/** Thought bubbles over people's heads and the confetti for cured patients. Icons as in src/effects.ts, all in one texture. */
import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, float, floor, mod, texture, uv, vec2, vec4 } from 'three/tsl';
import type { Person, Thought } from '../core/types';
import type { Crowd } from './crowd';
import { P, css } from '../palette';

type Ctx = CanvasRenderingContext2D;
const ICONS: readonly Thought[] = ['heart', 'spaghetti', 'pin', 'rainbow', 'pill', 'star', 'clock', 'question',
  'ice', 'bolt', 'flower', 'carrot', 'spots', 'nose', 'magnet', 'cloud', 'jam', 'scan', 'toilet', 'sleep', 'wrench', 'book', 'idea'];
const S = 256, COLS = 6, ROWS = 4;
const SIZE = 1.15;                 // world units
const MAX_PX = 120;               // and never taller than this, in css pixels
const MAX = 28;                    // bubbles on screen at once
const SHOW = 4.8, PAUSE = 8;       // seconds a thought is shown, and hidden before it comes back
const FADE_PX: [number, number] = [20, 32]; // gone below, fully visible above this height in css pixels

function drawIcon(g: Ctx, icon: Thought): void {
  g.lineCap = g.lineJoin = 'round';
  if (icon === 'heart') {
    const s = 46;
    g.fillStyle = css('coral'); g.beginPath(); g.moveTo(0, s * 0.95);
    g.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.75, -s * 1.2, 0, -s * 0.4);
    g.bezierCurveTo(s * 0.75, -s * 1.2, s * 1.5, -s * 0.1, 0, s * 0.95); g.closePath(); g.fill();
    g.fillStyle = css('pink'); g.beginPath(); g.ellipse(-22, -18, 9, 6, -0.7, 0, 7); g.fill();
  } else if (icon === 'spaghetti') {
    g.strokeStyle = css('yellow'); g.lineWidth = 10;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(0, -2 - i * 9, 42 - i * 9, 15 - i * 2, 0, Math.PI, Math.PI * 2); g.stroke(); }
    g.fillStyle = css('red'); g.beginPath(); g.arc(0, -42, 13, 0, 7); g.fill();
    g.fillStyle = css('blue'); g.beginPath(); g.moveTo(-58, 4); g.lineTo(58, 4); g.quadraticCurveTo(50, 46, 20, 46); g.lineTo(-20, 46); g.quadraticCurveTo(-50, 46, -58, 4); g.fill();
  } else if (icon === 'pin') {
    g.fillStyle = css('coral'); g.beginPath(); g.ellipse(-14, -10, 33, 38, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(-14, 24); g.lineTo(-23, 37); g.lineTo(-5, 37); g.fill();
    g.fillStyle = css('pink'); g.beginPath(); g.ellipse(-27, -24, 7, 11, 0.5, 0, 7); g.fill();
    g.strokeStyle = css('greyDark'); g.lineWidth = 6; g.beginPath(); g.moveTo(24, 2); g.lineTo(52, 30); g.stroke();
    g.fillStyle = css('teal'); g.beginPath(); g.arc(54, 32, 11, 0, 7); g.fill();
  } else if (icon === 'rainbow') {
    (['coral', 'yellow', 'green', 'blue'] as const).forEach((c, i) => { g.strokeStyle = css(c); g.lineWidth = 12; g.beginPath(); g.arc(0, 26, 58 - i * 12, Math.PI, 0); g.stroke(); });
    g.fillStyle = css('greyLight');
    for (const x of [-42, 42]) { g.beginPath(); g.arc(x - 12, 30, 12, 0, 7); g.arc(x + 12, 30, 12, 0, 7); g.arc(x, 21, 15, 0, 7); g.fill(); }
  } else if (icon === 'pill') {
    g.rotate(-0.7);
    g.fillStyle = css('teal'); g.beginPath(); g.roundRect(-50, -21, 100, 42, 21); g.fill();
    g.fillStyle = css('yellow'); g.beginPath(); g.roundRect(0, -21, 50, 42, [0, 21, 21, 0]); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.65)'; g.lineWidth = 6; g.beginPath(); g.moveTo(-34, -9); g.lineTo(-8, -9); g.stroke();
  } else if (icon === 'star') {
    g.fillStyle = css('yellow'); g.strokeStyle = css('yellow'); g.lineWidth = 14; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 20 : 42; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill(); g.stroke();
  } else if (icon === 'clock') {
    g.fillStyle = css('teal'); for (const x of [-34, 34]) { g.beginPath(); g.arc(x, -38, 13, 0, 7); g.fill(); }
    g.fillStyle = css('cream'); g.strokeStyle = css('teal'); g.lineWidth = 13; g.beginPath(); g.arc(0, 0, 44, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = css('navy'); g.lineWidth = 9; g.beginPath(); g.moveTo(0, -25); g.lineTo(0, 0); g.lineTo(19, 11); g.stroke();
  } else if (icon === 'ice') {
    // a cube seen from a corner, with a smile of light on it
    const face = (c: string, pts: number[][]): void => { g.fillStyle = g.strokeStyle = c; g.lineWidth = 10; g.beginPath(); for (const [x, y] of pts) g.lineTo(x, y); g.closePath(); g.fill(); g.stroke(); };
    face(css('sky'), [[-40, -20], [0, 0], [0, 44], [-40, 24]]); face(css('blue'), [[40, -20], [0, 0], [0, 44], [40, 24]]); face('#e6f6ff', [[0, -40], [40, -20], [0, 0], [-40, -20]]);
    g.strokeStyle = '#ffffff'; g.lineWidth = 8; g.beginPath(); g.moveTo(-30, -2); g.lineTo(-30, 14); g.stroke();
  } else if (icon === 'bolt') {
    // hexagon nut
    g.fillStyle = g.strokeStyle = css('grey'); g.lineWidth = 14; g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(Math.cos(i * Math.PI / 3) * 44, Math.sin(i * Math.PI / 3) * 44); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = css('greyLight'); g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 34, Math.PI * 1.05, Math.PI * 1.6); g.stroke();
    g.fillStyle = css('greyDark'); g.beginPath(); g.arc(0, 0, 22, 0, 7); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 3, 17, 0, 7); g.fill();
  } else if (icon === 'flower') {
    g.strokeStyle = css('green'); g.lineWidth = 10; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(4, 30, 0, 56); g.stroke();
    g.fillStyle = css('green'); g.beginPath(); g.ellipse(19, 40, 18, 9, -0.5, 0, 7); g.fill();
    g.fillStyle = css('pink'); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.beginPath(); g.arc(Math.cos(a) * 25, -16 + Math.sin(a) * 25, 17, 0, 7); g.fill(); }
    g.fillStyle = css('yellow'); g.beginPath(); g.arc(0, -16, 16, 0, 7); g.fill();
  } else if (icon === 'carrot') {
    g.rotate(0.6);
    g.strokeStyle = css('green'); g.lineWidth = 11; for (const x of [-20, 0, 20]) { g.beginPath(); g.moveTo(0, -26); g.lineTo(x, -54); g.stroke(); }
    g.fillStyle = css('orange'); g.beginPath(); g.moveTo(-23, -18); g.quadraticCurveTo(-22, -32, 0, -32); g.quadraticCurveTo(22, -32, 23, -18); g.quadraticCurveTo(18, 24, 0, 56); g.quadraticCurveTo(-18, 24, -23, -18); g.fill();
    g.strokeStyle = css('coral'); g.lineWidth = 6; for (const [x, y] of [[-16, -10], [15, 2], [-10, 16]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x * 0.3, y + 2); g.stroke(); }
  } else if (icon === 'spots') {
    // a face full of dots
    g.fillStyle = css('peach'); g.beginPath(); g.arc(0, 0, 48, 0, 7); g.fill();
    ([[-26, -22, 12, 'coral'], [10, -32, 10, 'blue'], [32, -8, 11, 'green'], [-34, 12, 9, 'purple'], [26, 24, 12, 'yellow'], [-14, 34, 9, 'blue']] as const).forEach(([x, y, r, c]) => { g.fillStyle = css(c); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
    g.fillStyle = css('navy'); for (const x of [-13, 13]) { g.beginPath(); g.arc(x, -4, 6, 0, 7); g.fill(); }
    g.strokeStyle = css('navy'); g.lineWidth = 5; g.beginPath(); g.arc(0, 6, 11, 0.4, Math.PI - 0.4); g.stroke();
  } else if (icon === 'nose') {
    g.fillStyle = css('peach'); g.beginPath(); g.arc(0, 0, 50, 0, 7); g.fill();
    g.fillStyle = css('navy'); for (const x of [-22, 22]) { g.beginPath(); g.arc(x, -22, 7, 0, 7); g.fill(); }
    g.fillStyle = css('red'); g.beginPath(); g.arc(0, 8, 27, 0, 7); g.fill();
    g.fillStyle = css('pink'); g.beginPath(); g.ellipse(-9, -2, 9, 6, -0.6, 0, 7); g.fill();
  } else if (icon === 'magnet') {
    g.rotate(0.5); g.lineCap = 'butt';
    g.strokeStyle = css('red'); g.lineWidth = 25; g.beginPath(); g.moveTo(-28, -18); g.lineTo(-28, 8); g.arc(0, 8, 28, Math.PI, 0, true); g.lineTo(28, -18); g.stroke();
    g.strokeStyle = css('grey'); for (const x of [-28, 28]) { g.beginPath(); g.moveTo(x, -40); g.lineTo(x, -17); g.stroke(); }
    g.lineCap = 'round'; g.strokeStyle = css('yellow'); g.lineWidth = 7; for (const [x, y, u, v] of [[-34, -52, -40, -62], [34, -52, 40, -62], [0, -40, 0, -54]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.stroke(); }
  } else if (icon === 'cloud') {
    g.strokeStyle = css('blue'); g.lineWidth = 9; for (const [x, y] of [[-26, 24], [2, 32], [28, 24]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x - 6, y + 17); g.stroke(); }
    g.fillStyle = css('grey'); g.beginPath(); for (const [x, y, r] of [[-28, -4, 21], [2, -20, 29], [31, -4, 20]]) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); } g.fill(); g.beginPath(); g.roundRect(-49, -14, 100, 31, 15); g.fill();
  } else if (icon === 'jam') {
    g.fillStyle = css('red'); g.beginPath(); g.roundRect(-36, -24, 72, 76, 17); g.fill();
    g.fillStyle = css('cream'); g.beginPath(); g.roundRect(-36, -2, 72, 32, 3); g.fill();
    g.fillStyle = css('red'); g.beginPath(); g.moveTo(0, 26); g.bezierCurveTo(-24, 10, -11, -6, 0, 5); g.bezierCurveTo(11, -6, 24, 10, 0, 26); g.fill();
    g.fillStyle = css('teal'); g.beginPath(); g.roundRect(-40, -46, 80, 24, 9); g.fill();
  } else if (icon === 'scan') {
    // magnifying glass over a bone
    g.strokeStyle = css('wood'); g.lineWidth = 17; g.beginPath(); g.moveTo(26, 26); g.lineTo(48, 48); g.stroke();
    g.fillStyle = css('navy'); g.strokeStyle = css('teal'); g.lineWidth = 11; g.beginPath(); g.arc(-8, -8, 41, 0, 7); g.fill(); g.stroke();
    g.save(); g.translate(-8, -8); g.rotate(-0.7); g.fillStyle = css('cream'); g.beginPath(); g.roundRect(-18, -6, 36, 12, 4); g.fill(); for (const x of [-19, 19]) for (const y of [-7, 7]) { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); } g.restore();
  } else if (icon === 'toilet') {
    g.fillStyle = css('greyLight'); g.beginPath(); g.roundRect(-42, -52, 34, 56, 8); g.fill(); g.fillStyle = css('teal'); g.beginPath(); g.roundRect(-36, -44, 14, 8, 4); g.fill();
    g.fillStyle = css('greyLight'); g.beginPath(); g.roundRect(-24, 24, 40, 28, 8); g.fill();
    g.fillStyle = css('grey'); g.beginPath(); g.moveTo(-42, 4); g.lineTo(46, 4); g.quadraticCurveTo(42, 36, 8, 36); g.lineTo(-24, 36); g.quadraticCurveTo(-42, 30, -42, 4); g.fill();
    g.strokeStyle = css('teal'); g.lineWidth = 13; g.beginPath(); g.moveTo(-14, 1); g.lineTo(44, 1); g.stroke();
  } else if (icon === 'sleep') {
    // moon and stars
    g.fillStyle = css('yellow'); g.beginPath(); g.arc(-4, 2, 46, 0.55, 5.1); g.quadraticCurveTo(-22, 0, 35.2, 26); g.fill();
    g.fillStyle = css('purple'); for (const [x, y, r] of [[30, -28, 15], [48, 2, 9]]) { g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? r * 0.4 : r; g.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q); } g.closePath(); g.fill(); }
  } else if (icon === 'wrench') {
    g.rotate(0.75);
    g.fillStyle = css('orange'); g.beginPath(); g.roundRect(-12, -12, 24, 72, 12); g.fill();
    g.strokeStyle = css('greyDark'); g.lineCap = 'butt'; g.lineWidth = 20; g.beginPath(); g.arc(0, -32, 21, -0.95, Math.PI + 0.95); g.stroke();
  } else if (icon === 'book') {
    g.fillStyle = css('blue'); g.beginPath(); g.roundRect(-58, -32, 116, 74, 9); g.fill();
    for (const s of [-1, 1]) { g.fillStyle = css('cream'); g.beginPath(); g.moveTo(0, -28); g.quadraticCurveTo(s * 26, -46, s * 50, -34); g.lineTo(s * 50, 28); g.quadraticCurveTo(s * 26, 18, 0, 34); g.closePath(); g.fill(); g.strokeStyle = css('sand'); g.lineWidth = 6; for (const y of [-14, 3]) { g.beginPath(); g.moveTo(s * 13, y); g.quadraticCurveTo(s * 26, y - 10, s * 39, y - 6); g.stroke(); } }
    g.strokeStyle = css('sand'); g.lineWidth = 5; g.beginPath(); g.moveTo(0, -26); g.lineTo(0, 32); g.stroke();
  } else if (icon === 'idea') {
    // light bulb
    g.strokeStyle = css('orange'); g.lineWidth = 8; for (let i = 0; i < 5; i++) { const a = Math.PI * (1.0 + i * 0.25); g.beginPath(); g.moveTo(Math.cos(a) * 48, -12 + Math.sin(a) * 48); g.lineTo(Math.cos(a) * 60, -12 + Math.sin(a) * 60); g.stroke(); }
    g.fillStyle = css('yellow'); g.beginPath(); g.arc(0, -10, 36, 0, 7); g.fill(); g.beginPath(); g.roundRect(-17, 14, 34, 20, 4); g.fill();
    g.fillStyle = css('greyDark'); g.beginPath(); g.roundRect(-17, 32, 34, 10, 5); g.fill(); g.beginPath(); g.roundRect(-12, 45, 24, 9, 4); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 7; g.beginPath(); g.arc(0, -10, 24, Math.PI * 1.05, Math.PI * 1.45); g.stroke();
  } else {
    g.strokeStyle = css('purple'); g.lineWidth = 17; g.beginPath(); g.arc(0, -20, 25, Math.PI, Math.PI * 2.35); g.quadraticCurveTo(1, 5, 0, 20); g.stroke();
    g.fillStyle = css('purple'); g.beginPath(); g.arc(0, 45, 11, 0, 7); g.fill();
  }
}

function atlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = S * COLS; c.height = S * ROWS;
  const g = c.getContext('2d')!;
  ICONS.forEach((icon, i) => {
    g.save(); g.translate((i % COLS) * S, Math.floor(i / COLS) * S);
    const cloud = (): void => {
      g.beginPath();
      for (const [x, y, r] of [[128, 104, 84], [66, 112, 46], [190, 112, 46], [92, 66, 46], [160, 62, 48], [92, 150, 40], [164, 150, 42]]) { g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); }
      g.moveTo(130, 212); g.arc(116, 212, 14, 0, 7); g.moveTo(112, 240); g.arc(104, 240, 8, 0, 7);
    };
    g.shadowColor = 'rgba(70,60,130,.30)'; g.shadowBlur = 14; g.shadowOffsetY = 5;
    g.fillStyle = '#ffffff'; cloud(); g.fill();
    g.shadowColor = 'transparent'; cloud(); g.fill();
    g.translate(S / 2, 104); drawIcon(g, icon); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.flipY = false;
  return t;
}

/** One person's thought: when it was opened, when it may come next. */
class Bubble { id = 0; stamp = 0; icon = -1; next = 0; opened = -1; closing = -1; x = 0; y = 0; z = 0; depth = 0 }

export interface Bubbles {
  readonly group: THREE.Group;
  /** Call right after `crowd.sync` with the same time. */
  sync(people: readonly Person[], t: number, dt: number, camera: THREE.Camera): void;
  /** a small burst over a cured patient, e.g. at crowd.headOf(id) */
  confetti(at: THREE.Vector3): void;
  dispose(): void;
}

export function buildBubbles(crowd: Crowd): Bubbles {
  const group = new THREE.Group(); group.name = 'bubbles';

  // ---- bubbles: camera-facing quads
  const map = atlas(), quad = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', quad.getAttribute('position')); geo.setAttribute('uv', quad.getAttribute('uv')); geo.setIndex(quad.index);
  const data = new Float32Array(MAX * 2 * 8), buf = new THREE.InstancedInterleavedBuffer(data, 8); buf.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('bPos', new THREE.InterleavedBufferAttribute(buf, 4, 0)); // x y z size
  geo.setAttribute('bLook', new THREE.InterleavedBufferAttribute(buf, 4, 4)); // icon, opacity
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
  const at = attribute('bPos', 'vec4') as any, look = attribute('bLook', 'vec4') as any, q = uv() as any;
  const corner = vec2(q.x.sub(0.42), q.y).mul(at.w) as any; // the little puffs point at the head
  mat.vertexNode = cameraProjectionMatrix.mul((cameraViewMatrix.mul(vec4(at.xyz, 1)) as any).add(vec4(corner, 0, 0)));
  const c = texture(map, vec2(q.x.add(mod(look.x, COLS)).div(COLS), float(1).sub(q.y).add(floor(look.x.div(COLS))).div(ROWS)) as any) as any;
  mat.colorNode = vec4(c.rgb, c.a.mul(look.y));
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.visible = false; group.add(mesh);

  const all = new Map<number, Bubble>(), pool: Bubble[] = [], open: Bubble[] = [];
  const pv = new THREE.Matrix4(), v = new THREE.Vector3(), clip = new THREE.Vector4();
  const pop = (x: number): number => { const k = Math.min(1, Math.max(0, x)) - 1; return 1 + 2.7 * k * k * k + 1.7 * k * k; };
  const shut = (b: Bubble, t: number): void => { b.opened = -1; b.closing = -1; b.next = t + PAUSE + Math.random() * 5; };
  let stamp = 0;

  // ---- confetti
  const M = 360, BURST = 36;
  const conf = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.016, 0.065), new THREE.MeshStandardNodeMaterial({ roughness: 0.6 }), M);
  conf.frustumCulled = false; conf.visible = false; conf.receiveShadow = true; conf.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(conf);
  const colors = [P.coral, P.yellow, P.teal, P.blue, P.pink, P.purple, P.green], tmp = new THREE.Color(), o = new THREE.Object3D();
  const bits = Array.from({ length: M }, (_, i) => { conf.setColorAt(i, tmp.setHex(colors[i % colors.length])); return { p: new THREE.Vector3(), v: new THREE.Vector3(), floor: 0, a: 0, life: 0, spin: 4 + Math.random() * 9, ph: Math.random() * 6 }; });
  let cursor = 0;

  return {
    group,
    sync(people, t, dt, camera) {
      stamp++;
      const pc = camera as THREE.PerspectiveCamera, k5 = pc.projectionMatrix.elements[5], half = innerHeight / 2;
      pv.multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse);
      // ---- who is thinking what
      for (let i = 0; i < people.length; i++) {
        const p = people[i]; let b = all.get(p.id);
        if (!b) { if (!p.thought) continue; b = pool.pop() ?? new Bubble(); b.id = p.id; b.icon = -1; b.opened = -1; b.closing = -1; all.set(p.id, b); }
        b.stamp = stamp;
        const icon = p.thought ? ICONS.indexOf(p.thought) : -1;
        if (b.next > t + 60) b.next = t; // time was reset
        if (icon !== b.icon) {
          if (b.opened >= 0) { if (b.closing < 0) b.closing = t; if (t - b.closing > 0.2) shut(b, t); }
          if (b.opened < 0) { b.icon = icon; b.next = t + Math.random() * 0.8; } // a new thought comes soon
        }
        if (b.opened < 0 && (b.icon < 0 || t < b.next || open.length >= MAX)) continue;
        if (!crowd.headOf(p.id, v)) continue;
        b.x = v.x; b.y = v.y; b.z = v.z;
        clip.set(v.x, v.y, v.z, 1).applyMatrix4(pv); b.depth = clip.w;
        if (b.opened >= 0) continue;
        if (Math.abs(clip.x) > clip.w || Math.abs(clip.y) > clip.w || clip.w <= 0) { b.next = t + 0.5; continue; }
        let free = true;
        for (const n of open) if (Math.hypot(n.x - b.x, n.z - b.z) < 1.5) { free = false; break; }
        if (!free) { b.next = t + 0.4 + Math.random(); continue; }
        b.opened = t; b.closing = -1; open.push(b);
      }
      if (all.size) for (const b of all.values()) if (b.stamp !== stamp) { all.delete(b.id); b.opened = -1; pool.push(b); }
      // ---- draw, far ones first
      let n = 0;
      for (let i = 0; i < open.length; i++) { const b = open[i]; if (b.opened >= 0 && (t - b.opened > SHOW || t < b.opened)) shut(b, t); if (b.opened >= 0) open[n++] = b; }
      open.length = n;
      if (n > 1) open.sort((x, y) => y.depth - x.depth);
      for (let i = 0; i < n; i++) {
        const b = open[i], age = t - b.opened, px = (SIZE * k5 * half) / b.depth;
        const out = Math.max((age - SHOW + 0.25) / 0.25, b.closing < 0 ? 0 : (t - b.closing) / 0.2);
        const j = i * 8, u = Math.min(1, Math.max(0, (px - FADE_PX[0]) / (FADE_PX[1] - FADE_PX[0])));
        data[j] = b.x; data[j + 1] = b.y + Math.sin(t * 1.8 + b.id) * 0.04; data[j + 2] = b.z;
        data[j + 3] = SIZE * Math.min(1, MAX_PX / px) * Math.max(0.001, Math.min(pop(age / 0.4), 1 - Math.min(1, Math.max(0, out))));
        data[j + 4] = b.icon; data[j + 5] = u;
      }
      mesh.visible = n > 0; geo.instanceCount = n;
      if (n) { buf.clearUpdateRanges(); buf.addUpdateRange(0, n * 8); buf.needsUpdate = true; }

      if (!conf.visible) return;
      let alive = 0;
      for (const b of bits) {
        if (b.life <= 0) continue;
        b.life -= dt; b.v.y -= 7.5 * dt; b.v.multiplyScalar(Math.exp(-dt * 1.7)); b.p.addScaledVector(b.v, dt);
        const lies = b.p.y < b.floor + 0.03;
        if (lies) { b.p.y = b.floor + 0.03; b.v.set(0, 0, 0); } else { b.a += b.spin * dt; b.p.x += Math.sin(b.a + b.ph) * dt * 0.3; }
        o.position.copy(b.p); o.rotation.set(lies ? 0 : b.a, b.ph + b.a * 0.4, 0); o.scale.setScalar(Math.max(0, Math.min(1, b.life * 2)));
        tmp.setHex(colors[b.ph * 7 % colors.length | 0]);
        o.updateMatrix(); conf.setMatrixAt(alive, o.matrix); conf.setColorAt(alive, tmp); alive++;
      }
      conf.count = Math.max(1, alive); conf.instanceMatrix.needsUpdate = true; if (conf.instanceColor) conf.instanceColor.needsUpdate = true;
      if (!alive) conf.visible = false;
    },
    confetti(p) {
      for (let k = 0; k < BURST; k++) {
        const b = bits[cursor++ % M], a = Math.random() * 6.283, sp = 0.6 + Math.random() * 1.9;
        b.p.copy(p); b.p.y -= 0.35; b.floor = 0;
        b.v.set(Math.cos(a) * sp, 2.8 + Math.random() * 2.6, Math.sin(a) * sp);
        b.life = 2.2 + Math.random() * 0.8; b.a = Math.random() * 6;
      }
      conf.visible = true;
    },
    dispose() { geo.dispose(); quad.dispose(); mat.dispose(); map.dispose(); conf.geometry.dispose(); (conf.material as THREE.Material).dispose(); conf.dispose(); all.clear(); open.length = 0; group.removeFromParent(); },
  };
}
