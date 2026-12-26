import * as THREE from 'three/webgpu';
import { normalWorld, positionWorld, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import { U } from './world-toy';
import type { Plan } from './world-shell';

/**
 * Evening light of any number of lamps, for the price of one texture read: a small map of the hospital seen from above
 * holds how much lamp light reaches each spot (it stops at walls). Every lit material gets it, people included.
 * The same light also lifts sides that face the camera away from the sun, so a room looks friendly from all round.
 */
const uRect = uniform(new THREE.Vector4(0, 0, 1, 1)), uFill = uniform(new THREE.Vector3());
const blank = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
blank.needsUpdate = true;
const map = texture(blank);

class RoomGlowLight extends THREE.Light { constructor() { super(0xffffff, 1); this.name = 'room_glow'; } }
class RoomGlowNode extends (THREE as any).AnalyticLightNode {
  static get type(): string { return 'RoomGlowNode'; }
  setup(builder: any): void {
    const n = normalWorld as any, p = positionWorld as any;
    // looked up a little in front of the surface, so each side of a wall gets the light of its own room
    const at = p.xz.add(n.xz.mul(0.3)).sub((uRect as any).xy).div((uRect as any).zw);
    const amount = map.sample(at).r.mul(smoothstep(4.6, 1.6, p.y)).mul(n.y.mul(0.3).add(0.7));
    builder.context.irradiance.addAssign(vec3(1, 0.58, 0.25).mul(amount).mul(U.evening).mul(3.1));
    builder.context.irradiance.addAssign(vec3(1, 0.95, 0.9).mul(n.dot(uFill as any).max(0)).mul((U.evening as any).mul(-0.75).add(1)));
  }
}
(RoomGlowLight as unknown as { registerNode(n: unknown): void }).registerNode(RoomGlowNode);

export interface Glow { spots: THREE.Vector3[]; rebuild(plan: Plan, rooms: readonly { id: number; rect: { x: number; z: number; w: number; d: number } }[]): void; update(camera: THREE.Camera): void; dispose(): void }

const SUN = new THREE.Vector2(6.8, 14).normalize();
export function buildGlow(scene: THREE.Scene): Glow {
  const light = new RoomGlowLight();
  scene.add(light);
  let tex: THREE.DataTexture | null = null;
  const glow: Glow = {
    spots: [],
    rebuild(plan, rooms) {
      const B = plan.building, R = 2, M = 4, w = (B.w + M * 2) * R, h = (B.d + M * 2) * R;
      const lamps: { x: number; z: number; o: number; r: number }[] = [];
      for (const r of rooms) {
        const nx = Math.max(1, Math.round(r.rect.w / 9)), nz = Math.max(1, Math.round(r.rect.d / 9));
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) lamps.push({ x: r.rect.x + (i + 0.5) * r.rect.w / nx, z: r.rect.z + (j + 0.5) * r.rect.d / nz, o: r.id, r: Math.hypot(r.rect.w / nx, r.rect.d / nz) * 0.62 });
      }
      for (let x = B.x + 3; x < B.x + B.w; x += 6) for (let z = B.z + 3; z < B.z + B.d; z += 6) if (plan.owner(x, z) === 0) lamps.push({ x, z, o: 0, r: 5.6 });
      const data = new Uint8Array(w * h);
      const f = new Float32Array(w * h);
      for (const l of lamps) {
        const i0 = Math.max(0, Math.floor((l.x - l.r - B.x + M) * R)), i1 = Math.min(w - 1, Math.ceil((l.x + l.r - B.x + M) * R));
        const j0 = Math.max(0, Math.floor((l.z - l.r - B.z + M) * R)), j1 = Math.min(h - 1, Math.ceil((l.z + l.r - B.z + M) * R));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = B.x - M + (i + 0.5) / R, z = B.z - M + (j + 0.5) / R;
          if (plan.owner(x, z) !== l.o) continue;
          const d = Math.hypot(x - l.x, z - l.z) / l.r, v = Math.max(0, 1 - d * d);
          f[j * w + i] += 0.22 * v + 0.78 * v * v;
        }
      }
      // a warm puddle in front of the entrance
      const e = plan.doors.find((d) => d.entrance)!;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const x = B.x - M + (i + 0.5) / R, z = B.z - M + (j + 0.5) / R;
        if (plan.owner(x, z) === -1) f[j * w + i] += Math.max(0, 1 - Math.hypot(x - e.x, z - e.z) / 3.9) ** 1.3;
        data[j * w + i] = Math.min(1, f[j * w + i]) * 235;
      }
      // The same texture is refilled: materials keep it bound, and destroying one that a frame still uses freezes the picture.
      if (tex && tex.image.width === w && tex.image.height === h) (tex.image.data as Uint8Array).set(data);
      else {
        const old = tex;
        tex = new THREE.DataTexture(data, w, h, THREE.RedFormat);
        tex.magFilter = tex.minFilter = THREE.LinearFilter;
        map.value = tex;
        if (old) setTimeout(() => old.dispose(), 2000);
      }
      tex.needsUpdate = true;
      (uRect.value as THREE.Vector4).set(B.x - M, B.z - M, B.w + M * 2, B.d + M * 2);
      glow.spots = lamps.map((l) => new THREE.Vector3(l.x, 3.5, l.z));
    },
    update(camera) {
      const e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, x = e[8] / l, z = e[10] / l;
      const away = 0.5 - 0.5 * (x * SUN.x + z * SUN.y); // 0 = sun behind the camera, 1 = against the sun
      (uFill.value as THREE.Vector3).set(x, 0.35, z).multiplyScalar(away * 1.5);
    },
    dispose() { light.removeFromParent(); tex?.dispose(); map.value = blank; },
  };
  return glow;
}
