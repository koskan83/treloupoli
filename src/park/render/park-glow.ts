import * as THREE from 'three/webgpu';
import { normalWorld, positionWorld, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import { U } from '../../render/world-toy';

/** Evening light of all lamps, stalls and rides for the price of one texture read: a small map of the park from above says how warm each spot is (as in render/world-glow.ts, without walls). */
const uRect = uniform(new THREE.Vector4(0, 0, 1, 1)), uFill = uniform(new THREE.Vector3());
const blank = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
blank.needsUpdate = true;
const map = texture(blank);
class ParkGlowLight extends THREE.Light { constructor() { super(0xffffff, 1); this.name = 'park_glow'; } }
class ParkGlowNode extends (THREE as any).AnalyticLightNode {
  static get type(): string { return 'ParkGlowNode'; }
  setup(builder: any): void {
    const n = normalWorld as any, p = positionWorld as any;
    const amount = map.sample(p.xz.add(n.xz.mul(0.4)).sub((uRect as any).xy).div((uRect as any).zw)).r.mul(smoothstep(9, 1.5, p.y).mul(0.8).add(0.2)).mul(n.y.mul(0.25).add(0.75));
    builder.context.irradiance.addAssign(vec3(1, 0.58, 0.25).mul(amount).mul(U.evening).mul(3.0));
    // sides that face the camera away from the sun stay friendly
    builder.context.irradiance.addAssign(vec3(1, 0.95, 0.9).mul(n.dot(uFill as any).max(0)).mul((U.evening as any).mul(-0.75).add(1)));
  }
}
(ParkGlowLight as unknown as { registerNode(n: unknown): void }).registerNode(ParkGlowNode);

export interface Pool { x: number; z: number; r: number; k: number }
export function buildParkGlow(scene: THREE.Scene): { rebuild(w: number, d: number, pools: readonly Pool[]): void; update(camera: THREE.Camera): void; dispose(): void } {
  const light = new ParkGlowLight(), sun = new THREE.Vector2(6.8, 14).normalize(), M = 4;
  scene.add(light);
  let tex: THREE.DataTexture | null = null;
  return {
    rebuild(mw, md, pools) {
      const w = mw + M * 2, h = md + M * 2, f = new Float32Array(w * h), data = new Uint8Array(w * h);
      for (const l of pools) for (let j = Math.max(0, Math.floor(l.z - l.r + M)); j <= Math.min(h - 1, l.z + l.r + M); j++) for (let i = Math.max(0, Math.floor(l.x - l.r + M)); i <= Math.min(w - 1, l.x + l.r + M); i++) {
        const v = Math.max(0, 1 - ((i + 0.5 - M - l.x) ** 2 + (j + 0.5 - M - l.z) ** 2) / (l.r * l.r));
        f[j * w + i] += l.k * (0.25 * v + 0.75 * v * v);
      }
      for (let i = 0; i < f.length; i++) data[i] = (1 - Math.exp(-1.6 * f[i])) * 255;
      // refilled, not replaced: destroying a texture that a frame still uses freezes the picture
      if (tex && tex.image.width === w && tex.image.height === h) (tex.image.data as Uint8Array).set(data);
      else { const old = tex; tex = new THREE.DataTexture(data, w, h, THREE.RedFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; map.value = tex; if (old) setTimeout(() => old.dispose(), 2000); }
      tex.unpackAlignment = 1; tex.needsUpdate = true;
      (uRect.value as THREE.Vector4).set(-M, -M, w, h);
    },
    update(camera) { const e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, x = e[8] / l, z = e[10] / l; (uFill.value as THREE.Vector3).set(x, 0.35, z).multiplyScalar((0.5 - 0.5 * (x * sun.x + z * sun.y)) * 1.5); },
    dispose() { light.removeFromParent(); tex?.dispose(); map.value = blank; },
  };
}
