import * as THREE from 'three/webgpu';
import { Fn, If, diffuseColor, float, interleavedGradientNoise, mix, normalView, positionLocal, screenCoordinate, screenUV, texture, uniform, vec3, vogelDiskSample } from 'three/tsl';

export interface Mood {
  key: number; keyI: number; sky: number; ground: number; hemiI: number; env: number; lamp: number; glow: number;
  top: number; bottom: number; shadowTint: number; exposure: number;
}
const DAY: Mood = {
  key: 0xfff9f0, keyI: 2.9, sky: 0xfcf9fb, ground: 0xf0e0ea, hemiI: 0.85, env: 0.42, lamp: 0, glow: 1,
  top: 0xa9d8f7, bottom: 0xfff1dc, shadowTint: 0x3c3a80, exposure: 1,
};
const EVENING: Mood = {
  key: 0x9fa8ff, keyI: 0.75, sky: 0x7f8ce8, ground: 0x7d5fa8, hemiI: 0.62, env: 0.16, lamp: 1, glow: 1.9,
  top: 0x454a90, bottom: 0xd98fa0, shadowTint: 0x2b2a66, exposure: 1.05,
};

export interface Lighting {
  update(dt: number): void;
  setEvening(on: boolean, instant?: boolean): void;
  /** 0..1, clouds in front of the sun */ setGloom(v: number): void;
  readonly glow: number;
  /** 0 = day, 1 = evening */
  readonly evening: number;
  key: THREE.DirectionalLight;
  /** Only with `follow`: fits the sun's shadow to what the camera sees of `area`, in steps so it does not shimmer. Call every frame. */
  follow(camera: THREE.PerspectiveCamera, area: { x0: number; x1: number; z0: number; z1: number }, dt: number): void;
  /** Only with `follow`: all places that have a lamp. The few real lights go to those nearest the view. */
  setLampSpots(spots: readonly THREE.Vector3[]): void;
}
export interface LightingOptions { /** shadow and lamps follow the view (big maps); off = the fixed set-up of the sample */ follow?: boolean; /** number of real lamps */ lamps?: number; /** strength of a real lamp */ lampPower?: number; /** samples of the soft shadow edge */ taps?: number; /** pixels of the shadow map, one side */ shadowSize?: number }

/**
 * A point light the shader steps over while all lamps are off: by day three lamps would cost as much as the sun and its shadow.
 * `matte` leaves out its faint highlight, which halves the price in the evening.
 */
const uLamps = uniform(0), REACH = 11;
class Lamp extends THREE.PointLight { matte = false; }
class LampNode extends (THREE as any).PointLightNode {
  static get type(): string { return 'LampNode'; }
  setup(builder: any): void {
    const me = this as any;
    If(uLamps.greaterThan(0), () => {
      if (!me.light.matte) { super.setup(builder); return; }
      const v = me.getLightVector(builder).toVar(), d2 = v.dot(v).toVar(), r2 = d2.div(REACH * REACH), edge = r2.mul(r2).oneMinus().clamp();
      const light = me.colorNode.mul((normalView as any).dot(v).max(0)).mul(edge.mul(edge)).div(d2.mul(d2.sqrt()).max(0.01));
      builder.context.reflectedLight.directDiffuse.addAssign(light.mul(diffuseColor.rgb).mul(0.96 / Math.PI));
    });
  }
}
(Lamp as unknown as { registerNode(n: unknown): void }).registerNode(LampNode);

/** Image-based light: a soft pastel studio, so vinyl gets gentle highlights and no black sides. */
function studio(renderer: THREE.WebGPURenderer): THREE.Texture {
  const s = new THREE.Scene();
  const dome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  const up = positionLocal.normalize().y.mul(0.5).add(0.5).smoothstep(0.25, 0.85);
  dome.colorNode = mix(vec3(0.74, 0.66, 0.76), vec3(0.86, 0.9, 1.0), up);
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), dome));
  const panel = (x: number, y: number, z: number, w: number, h: number, c: number, i: number): void => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(4, 12, 6, 9, 7, 0xfff0dc, 5);
  panel(-12, 6, 5, 6, 8, 0xdcecff, 2.4);
  panel(12, 4, -4, 5, 7, 0xffe0ea, 1.8);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.05);
  return rt.texture;
}

export function buildLighting(scene: THREE.Scene, renderer: THREE.WebGPURenderer, opts: LightingOptions = {}): Lighting {
  const following = !!opts.follow;
  scene.environment = studio(renderer);

  const key = new THREE.DirectionalLight(DAY.key, DAY.keyI);
  key.position.set(6.8, 15.5, 14);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  const sc = key.shadow.camera;
  sc.left = -11.5; sc.right = 11.5; sc.top = 10.5; sc.bottom = -10.5; sc.near = 4; sc.far = 48;
  key.shadow.mapSize.setScalar(opts.shadowSize ?? 2048);
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.035;
  // Wide, noise-rotated PCF. The shadow lets some violet through instead of going to black.
  const uTint = uniform(new THREE.Color(DAY.shadowTint));
  const TAPS = following ? opts.taps ?? 12 : 20;
  const uSoft = uniform(new THREE.Vector2(0.0075, 0.0075));
  const softness: any = following ? uSoft : 0.0075; // of the shadow map width: about 0.17 world units
  (key.shadow as unknown as { filterNode: unknown }).filterNode = Fn(({ depthTexture, shadowCoord }: { depthTexture: THREE.DepthTexture; shadowCoord: any }, builder: any) => {
    const phi = interleavedGradientNoise(screenCoordinate.xy).mul(6.28318);
    let sum: any = float(0);
    for (let i = 0; i < TAPS; i++) {
      sum = sum.add((texture(depthTexture, shadowCoord.xy.add((vogelDiskSample as any)(i, TAPS, phi).mul(softness))) as any).compare(shadowCoord.z));
    }
    // Contact shade also dims direct sun a little (violet, not grey), so objects sit on the floor even in full light.
    const occ = builder.context.ao;
    const contact = occ ? mix(vec3(0.42, 0.36, 0.66), vec3(1), occ) : vec3(1);
    return mix(vec3(uTint as any), vec3(1), sum.div(TAPS)).mul(contact);
  });
  scene.add(key, key.target);

  const hemi = new THREE.HemisphereLight(DAY.sky, DAY.ground, DAY.hemiI);
  scene.add(hemi);

  // Warm evening lamps. Always in the scene (intensity 0 by day) so toggling never recompiles shaders.
  const fixed = ([
    [-2.2, 2.15, -6.05, 0xffc27a, 13], [-1.5, 2.7, 0.2, 0xffd9a0, 18], [-2.5, 2.6, 5.4, 0xffcf96, 11],
  ] as readonly (readonly [number, number, number, number, number])[]);
  const plan = following ? Array.from({ length: opts.lamps ?? 3 }, () => [0, -50, 0, 0xffcf96, opts.lampPower ?? 12] as const) : fixed;
  const lamps: [THREE.PointLight, number][] = plan.map(([x, y, z, c, i]) => {
    const l = new Lamp(c, 0, REACH, 2);
    l.matte = following;
    l.position.set(x, y, z);
    scene.add(l);
    return [l, i];
  });

  const uTop = uniform(new THREE.Color(DAY.top)), uBottom = uniform(new THREE.Color(DAY.bottom));
  const n = screenUV.x.mul(5).sin().mul(0.035); // a gentle wave so the gradient is not a ruler-straight ramp
  scene.backgroundNode = mix(vec3(uTop as any), vec3(uBottom as any), screenUV.y.add(n).smoothstep(0.0, 0.95)) as any;

  let k = 0, goal = 0, glow = 1, gloom = 0;
  const a = new THREE.Color(), b = new THREE.Color();
  const lc = (x: number, y: number, out: THREE.Color): void => { out.copy(a.setHex(x)).lerp(b.setHex(y), k); };
  const ln = (x: number, y: number): number => x + (y - x) * k;
  const apply = (): void => {
    lc(DAY.key, EVENING.key, key.color); key.intensity = ln(DAY.keyI, EVENING.keyI) * (1 - 0.42 * gloom);
    lc(DAY.sky, EVENING.sky, hemi.color); lc(DAY.ground, EVENING.ground, hemi.groundColor); hemi.intensity = ln(DAY.hemiI, EVENING.hemiI);
    scene.environmentIntensity = ln(DAY.env, EVENING.env);
    lc(DAY.top, EVENING.top, uTop.value as THREE.Color); lc(DAY.bottom, EVENING.bottom, uBottom.value as THREE.Color);
    if (gloom) { const d = gloom * (1 - k * 0.7); (uTop.value as THREE.Color).lerp(a.setHex(0x8fa6c6), d * 0.8); (uBottom.value as THREE.Color).lerp(a.setHex(0xd7dfe9), d * 0.8); hemi.color.lerp(a.setHex(0xdfe8f6), d * 0.5); }
    lc(DAY.shadowTint, EVENING.shadowTint, uTint.value as THREE.Color);
    if (!following) for (const [l, i] of lamps) l.intensity = i * k;
    uLamps.value = k;
    glow = ln(DAY.glow, EVENING.glow);
    renderer.toneMappingExposure = ln(DAY.exposure, EVENING.exposure);
  };
  apply();

  // ---- following the view
  if (following) key.shadow.camera.layers.enable(1); // layer 1: simplified shadow casters, see render/world-toy.ts
  const sun = new THREE.Vector3(6.8, 15.5, 14).normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(sun).normalize(), upv = sun.clone().cross(right);
  const STEP = Math.log(1.18), FAR = 70, half = { u: 0, v: 0 };
  const ray = new THREE.Vector3(), eye = new THREE.Vector3(), pt = new THREE.Vector3(), mid = new THREE.Vector3();
  /** Rounds an extent up to a coarse step, and keeps the old one while it still fits reasonably. */
  const fitStep = (need: number, old: number): number => (need <= old && need > old * 0.68 ? old : Math.exp(Math.ceil(Math.log(need) / STEP) * STEP));
  const follow: Lighting['follow'] = (camera, area, dt) => {
    if (!following) return;
    eye.setFromMatrixPosition(camera.matrixWorld);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const y = i & 4 ? 3 : 0;
      ray.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, 0.5).unproject(camera).sub(eye);
      const s = ray.y < -1e-3 ? Math.min((y - eye.y) / ray.y, 400) : 400;
      pt.copy(eye).addScaledVector(ray, s);
      pt.x = Math.min(area.x1 + 1, Math.max(area.x0 - 1, pt.x)); pt.z = Math.min(area.z1 + 1, Math.max(area.z0 - 1, pt.z)); pt.y = y;
      const u = pt.dot(right), v = pt.dot(upv);
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const c = key.shadow.camera;
    const hu = fitStep((u1 - u0) / 2 + 1.2, half.u), hv = fitStep((v1 - v0) / 2 + 1.2, half.v);
    if (hu !== half.u || hv !== half.v) {
      half.u = hu; half.v = hv;
      c.left = -hu; c.right = hu; c.top = hv; c.bottom = -hv; c.near = 5; c.far = FAR * 2;
      c.updateProjectionMatrix();
      (uSoft.value as THREE.Vector2).set(0.0864 / hu, 0.0864 / hv); // always the same softness in world units
      const texel = (2 * Math.max(hu, hv)) / key.shadow.mapSize.x;
      key.shadow.bias = -(0.014 + texel * 0.9) / (c.far - c.near);
      key.shadow.normalBias = Math.max(0.028, texel * 1.4);
    }
    // move in whole texels only, otherwise shadow edges crawl while panning
    const tu = (2 * hu) / key.shadow.mapSize.x, tv = (2 * hv) / key.shadow.mapSize.y;
    mid.set(0, 0, 0).addScaledVector(right, Math.round((u0 + u1) / 2 / tu) * tu).addScaledVector(upv, Math.round((v0 + v1) / 2 / tv) * tv);
    key.target.position.copy(mid);
    key.position.copy(mid).addScaledVector(sun, FAR);
    key.target.updateMatrixWorld(); key.updateMatrixWorld();

    // real lamps: each spot near the view gets one; a lamp fades out before it moves to another spot
    if (k < 0.001 || !spots.length) { for (const [l] of lamps) l.intensity = 0; return; }
    const cx = camera.matrixWorld.elements;
    const s = -eye.y / Math.min(-0.05, -cx[9]);
    pt.set(eye.x - cx[8] * s, 0, eye.z - cx[10] * s);
    const near01 = Math.min(1, Math.max(0, 1.25 - s / 72)); // from far away three brighter spots would only look patchy
    const near = spots.map((p) => ({ p, d: (p.x - pt.x) ** 2 + (p.z - pt.z) ** 2 })).sort((p, q) => p.d - q.d).slice(0, lamps.length).map((o) => o.p);
    const free = near.filter((p) => !slots.some((sl) => sl.spot === p));
    lamps.forEach(([l, i], n) => {
      const sl = slots[n], keep = !!sl.spot && near.includes(sl.spot);
      sl.on += ((keep ? 1 : 0) - sl.on) * (1 - Math.exp(-dt * 6));
      if (!keep && sl.on < 0.02 && free.length) { sl.spot = free.shift()!; sl.on = 0; l.position.copy(sl.spot); }
      l.intensity = i * k * sl.on * near01;
    });
  };
  let spots: readonly THREE.Vector3[] = [];
  const slots = lamps.map(() => ({ spot: null as THREE.Vector3 | null, on: 0 }));
  return {
    key,
    follow,
    setLampSpots(s) { spots = s; slots.forEach((sl) => { sl.spot = s.find((p) => sl.spot && p.distanceToSquared(sl.spot) < 0.01) ?? null; }); },
    get glow() { return glow; },
    get evening() { return k; },
    setEvening(on, instant) { goal = on ? 1 : 0; if (instant) { k = goal; apply(); } },
    setGloom(v) { if (Math.abs(v - gloom) < 0.004 && v !== 0 || v === gloom) return; gloom = v < 0.004 ? 0 : v; apply(); },
    update(dt) {
      if (k === goal) return;
      k = Math.abs(goal - k) < 0.002 ? goal : k + (goal - k) * (1 - Math.exp(-dt * 3.5));
      apply();
    },
  };
}
