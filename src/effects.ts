import * as THREE from 'three/webgpu';
import { uv, vec4 } from 'three/tsl';
import { P, css } from './palette';
import { rng } from './geo';
import type { Character } from './characters';
import type { ThoughtIcon } from './layout';

type Ctx = CanvasRenderingContext2D;
const S = 256;

function drawIcon(g: Ctx, icon: ThoughtIcon): void {
  g.save();
  g.translate(S / 2, 104);
  g.lineCap = g.lineJoin = 'round';
  const heart = (s: number): void => {
    g.beginPath(); g.moveTo(0, s * 0.95);
    g.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.75, -s * 1.2, 0, -s * 0.4);
    g.bezierCurveTo(s * 0.75, -s * 1.2, s * 1.5, -s * 0.1, 0, s * 0.95); g.closePath();
  };
  if (icon === 'heart') {
    g.fillStyle = css('coral'); heart(46); g.fill();
    g.fillStyle = css('pink'); g.beginPath(); g.ellipse(-22, -18, 9, 6, -0.7, 0, 7); g.fill();
  } else if (icon === 'spaghetti') {
    g.strokeStyle = css('yellow'); g.lineWidth = 10;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(0, -2 - i * 9, 42 - i * 9, 15 - i * 2, 0, Math.PI, Math.PI * 2.0); g.stroke(); }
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
  } else {
    g.fillStyle = css('yellow'); g.strokeStyle = css('yellow'); g.lineWidth = 14; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 20 : 42; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill(); g.stroke();
  }
  g.restore();
}

function bubbleTexture(icon: ThoughtIcon): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const cloud = (): void => {
    g.beginPath();
    for (const [x, y, r] of [[128, 104, 84], [66, 112, 46], [190, 112, 46], [92, 66, 46], [160, 62, 48], [92, 150, 40], [164, 150, 42]]) { g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); }
    g.moveTo(130, 212); g.arc(116, 212, 14, 0, 7); g.moveTo(112, 240); g.arc(104, 240, 8, 0, 7);
  };
  g.shadowColor = 'rgba(70,60,130,.30)'; g.shadowBlur = 14; g.shadowOffsetY = 5;
  g.fillStyle = '#ffffff'; cloud(); g.fill();
  g.shadowColor = 'transparent'; cloud(); g.fill();
  drawIcon(g, icon);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export interface Effects { update(t: number, dt: number, camera: THREE.Camera, evening: number): void; confetti(at: THREE.Vector3): void }

export function buildEffects(scene: THREE.Scene, people: Character[], still: boolean): Effects {
  // ---- thought bubbles
  const cache = new Map<ThoughtIcon, THREE.CanvasTexture>();
  const bubbles = people.map((p, i) => {
    const mats = p.place.thoughts.map((ic) => {
      if (!cache.has(ic)) cache.set(ic, bubbleTexture(ic));
      return new THREE.SpriteMaterial({ map: cache.get(ic)!, transparent: true, depthWrite: false, depthTest: false });
    });
    const s = new THREE.Sprite(mats[0]);
    s.center.set(0.42, 0); s.renderOrder = 10; s.visible = false;
    scene.add(s);
    return { s, mats, p, off: i * 2.6 };
  });
  const PERIOD = 13, SHOW = 5.2;
  const pop = (x: number): number => { const v = Math.min(1, Math.max(0, x)) - 1; return 1 + 2.7 * v * v * v + 1.7 * v * v; };

  // ---- dust motes in the light
  const N = 46, r = rng(5);
  const dotMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const d = uv().sub(0.5).length().mul(2);
  dotMat.colorNode = vec4(1, 0.96, 0.82, d.oneMinus().clamp(0, 1).pow(1.6).mul(0.55));
  const dust = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), dotMat, N);
  dust.frustumCulled = false; dust.renderOrder = 5;
  const seeds = Array.from({ length: N }, () => ({ x: -5.4 + r() * 10.8, y: 0.6 + r() * 2.6, z: -6.4 + r() * 12.6, p: r() * 6.28, s: 0.035 + r() * 0.05 }));
  scene.add(dust);

  // ---- confetti
  const M = 260;
  const cg = new THREE.BoxGeometry(0.1, 0.016, 0.065);
  const conf = new THREE.InstancedMesh(cg, new THREE.MeshStandardNodeMaterial({ roughness: 0.6 }), M);
  conf.frustumCulled = false; conf.castShadow = true; conf.visible = false;
  const col = [P.coral, P.yellow, P.teal, P.blue, P.pink, P.purple, P.green], tmpC = new THREE.Color();
  const bits = Array.from({ length: M }, (_, i) => {
    conf.setColorAt(i, tmpC.setHex(col[i % col.length]));
    return { p: new THREE.Vector3(), v: new THREE.Vector3(), a: 0, life: 0, spin: 4 + r() * 9, ph: r() * 6 };
  });
  scene.add(conf);
  let cursor = 0;

  const o = new THREE.Object3D();
  return {
    confetti(at) {
      for (let k = 0; k < 64; k++) {
        const b = bits[cursor++ % M], a = Math.random() * 6.283, sp = 0.8 + Math.random() * 2.2;
        b.p.copy(at); b.p.y -= 0.35;
        b.v.set(Math.cos(a) * sp, 3.2 + Math.random() * 3, Math.sin(a) * sp);
        b.life = 2.6 + Math.random() * 0.8; b.a = Math.random() * 6;
      }
      conf.visible = true;
    },
    update(t, dt, camera, evening) {
      for (const b of bubbles) {
        const T = still ? 7.4 : t + b.off + 1.5, cyc = Math.floor(T / PERIOD), ph = T - cyc * PERIOD;
        const on = still ? b.p.place.name !== 'nurse' : ph < SHOW;
        b.s.visible = on;
        if (!on) continue;
        b.s.material = b.mats[cyc % b.mats.length];
        const k = still ? 1 : Math.min(pop(ph / 0.4), 1 - Math.min(1, Math.max(0, (ph - SHOW + 0.25) / 0.25)));
        b.s.scale.setScalar(Math.max(0.001, 1.15 * k));
        b.s.position.copy(b.p.head); b.s.position.y += Math.sin(t * 1.8 + b.off) * 0.04 + 0.02;
      }
      const q = camera.quaternion;
      seeds.forEach((s, i) => {
        o.position.set(s.x + Math.sin(t * 0.13 + s.p) * 0.7, s.y + Math.sin(t * 0.21 + s.p * 2) * 0.4, s.z + Math.cos(t * 0.11 + s.p) * 0.6);
        o.quaternion.copy(q);
        o.scale.setScalar(s.s * (0.6 + 0.4 * Math.sin(t * 0.9 + s.p * 3)) * (1 + evening * 0.8));
        o.updateMatrix(); dust.setMatrixAt(i, o.matrix);
      });
      dust.instanceMatrix.needsUpdate = true;
      if (!conf.visible) return;
      let alive = 0;
      bits.forEach((b, i) => {
        if (b.life > 0) {
          alive++; b.life -= dt;
          b.v.y -= 7.5 * dt; b.v.multiplyScalar(Math.exp(-dt * 1.7));
          b.p.addScaledVector(b.v, dt);
          if (b.p.y < 0.03) { b.p.y = 0.03; b.v.set(0, 0, 0); } else { b.a += b.spin * dt; b.p.x += Math.sin(b.a + b.ph) * dt * 0.3; }
          o.position.copy(b.p); o.rotation.set(b.p.y > 0.04 ? b.a : 0, b.ph + b.a * 0.4, 0); o.scale.setScalar(Math.min(1, b.life * 2));
        } else { o.position.set(0, -50, 0); o.scale.setScalar(0); }
        o.updateMatrix(); conf.setMatrixAt(i, o.matrix);
      });
      conf.instanceMatrix.needsUpdate = true;
      if (!alive) conf.visible = false;
    },
  };
}
