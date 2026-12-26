import * as THREE from 'three/webgpu';
import { cameraProjectionMatrix, normalLocal, positionLocal, positionView, uniform, vec3, vec4 } from 'three/tsl';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { WALK, type CharacterPlace } from './layout';
import { placeholderCharacter, prepare } from './loader';
import { P } from './palette';
import { rng } from './geo';

export interface Character {
  place: CharacterPlace;
  root: THREE.Group;
  real: boolean;
  head: THREE.Vector3;          // world position just above the head
  update(t: number, dt: number): void;
  poke(): void;
  hover(on: boolean): void;
}

const smooth = (x: number): number => { const v = Math.min(1, Math.max(0, x)); return v * v * (3 - 2 * v); };

/** Position and heading on the stadium loop after walking `s` units. */
function stadium(s: number, out: THREE.Vector3): number {
  const { x0, x1, z, radius: r } = WALK, L = x1 - x0, A = Math.PI * r;
  s = ((s % (2 * L + 2 * A)) + 2 * L + 2 * A) % (2 * L + 2 * A);
  if (s < L) { out.set(x0 + s, 0, z + r); return Math.PI / 2; }
  s -= L;
  if (s < A) { const a = s / r; out.set(x1 + Math.sin(a) * r, 0, z + Math.cos(a) * r); return Math.PI / 2 + a; }
  s -= A;
  if (s < L) { out.set(x1 - s, 0, z - r); return Math.PI * 1.5; }
  s -= L;
  const a = s / r;
  out.set(x0 - Math.sin(a) * r, 0, z - Math.cos(a) * r);
  return Math.PI * 1.5 + a;
}

export function buildCharacter(place: CharacterPlace, gltf: GLTF | null, still: boolean, seed: number): Character {
  const root = new THREE.Group(), squash = new THREE.Group();
  root.name = place.name;
  root.position.set(...place.pos);
  const baseRot = ((place.rot ?? 0) * Math.PI) / 180;
  root.rotation.y = baseRot;
  root.add(squash);
  const model = gltf ? gltf.scene : placeholderCharacter(place.name);
  prepare(model);
  squash.add(model);

  // ---- hover outline: the same meshes again, pushed out along their normals, back faces only
  const uWidth = uniform(0);
  const hull = new THREE.MeshBasicNodeMaterial({ color: P.white, side: THREE.BackSide, transparent: true, depthWrite: false });
  hull.positionNode = positionLocal.add(normalLocal.mul(uWidth));
  // pushed back in depth, so only the outer silhouette shows and no lines cross the face
  const near = cameraProjectionMatrix.mul(vec4(positionView, 1)), far = cameraProjectionMatrix.mul(vec4(positionView.add(vec3(0, 0, -0.45)), 1));
  hull.vertexNode = vec4(near.xy, far.z.div(far.w).mul(near.w), near.w);
  hull.colorNode = vec3(1.0, 0.97, 0.86);
  const hulls: THREE.Mesh[] = [], cycle: THREE.MeshStandardMaterial[] = [], morphs: THREE.Mesh[] = [];
  const sources: THREE.Mesh[] = [];
  model.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      sources.push(o);
      o.frustumCulled = false;
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) if (m.name === 'cycle' && !cycle.includes(m)) cycle.push(m);
      if (o.morphTargetDictionary) morphs.push(o);
    }
  });
  for (const o of sources) {
    const c = o.clone(false) as THREE.Mesh;
    c.material = hull; c.castShadow = c.receiveShadow = false; c.visible = false; c.name = 'hover_hull';
    if (o instanceof THREE.SkinnedMesh) (c as THREE.SkinnedMesh).bind(o.skeleton, o.bindMatrix);
    o.parent!.add(c); hulls.push(c);
  }

  // ---- clips
  const mixer = gltf?.animations.length ? new THREE.AnimationMixer(model) : null;
  const clip = (n: string): THREE.AnimationClip | undefined => {
    const all = gltf?.animations ?? [];
    return all.find((a) => a.name === n) ?? all.find((a) => a.name.toLowerCase().includes(n.toLowerCase()));
  };
  let base: THREE.AnimationAction | null = null, once: THREE.AnimationAction | null = null;
  if (mixer) {
    const c = clip(place.clip) ?? clip('Idle');
    if (!clip(place.clip)) console.warn(`[models] ${place.name}: clip ${place.clip} not found`);
    if (c) { base = mixer.clipAction(c); base.play(); base.time = (seed * 0.37) % c.duration; if (place.act === 'walk') base.timeScale = WALK.speed / 1.15; }
    mixer.addEventListener('finished', () => { if (once && base) { base.reset().fadeIn(0.3); once.fadeOut(0.3); once = null; } });
  }
  if (gltf && still && mixer) mixer.update(0.8);

  // ---- hands: a few steps of inverse kinematics bend the arms towards a point after the clip has run
  const arms = (place.hands ?? []).flatMap((target, i) => {
    const side = i === 0 ? 'l' : 'r', bone = (n: string): THREE.Object3D | undefined => model.getObjectByName(`${n}${side}`) ?? model.getObjectByName(`${n}.${side}`);
    const upper = bone('upperarm'), lower = bone('lowerarm'), hand = bone('hand');
    return upper && lower && hand ? [{ chain: [lower, upper], hand, target: new THREE.Vector3(...target) }] : [];
  });
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
  const reach = (): void => {
    for (const { chain, hand, target } of arms) {
      for (let n = 0; n < 4; n++) for (const b of chain) {
        b.updateWorldMatrix(true, true);
        b.getWorldPosition(vA); hand.getWorldPosition(vB).sub(vA).normalize(); vC.copy(target).sub(vA).normalize();
        qA.setFromUnitVectors(vB, vC);               // world-space correction ...
        b.parent!.getWorldQuaternion(qB);
        b.quaternion.premultiply(qB.clone().invert().multiply(qA).multiply(qB)); // ... in the parent's frame
      }
    }
  };

  // ---- face
  const morph = (n: string, v: number): void => {
    for (const m of morphs) {
      const i = m.morphTargetDictionary![n];
      if (i !== undefined && m.morphTargetInfluences) m.morphTargetInfluences[i] = v;
    }
  };
  const r = rng(seed * 977 + 13);
  let nextBlink = 1 + r() * 3, blinkT = -1, joy = 0;

  const head = new THREE.Vector3();
  let bounce = 99, hoverK = 0, hovered = false;
  const pos = new THREE.Vector3();

  return {
    place, root, real: !!gltf, head,
    hover(on) { hovered = on; },
    poke() {
      bounce = 0; joy = 2.4;
      const c = clip('Cheer');
      if (mixer && c && base && !once && !place.clip.startsWith('Sit')) {
        once = mixer.clipAction(c); once.reset(); once.setLoop(THREE.LoopOnce, 1); once.clampWhenFinished = true;
        once.fadeIn(0.15).play(); base.fadeOut(0.15);
      }
    },
    update(t, dt) {
      mixer?.update(dt);
      if (place.act === 'walk') {
        const yaw = stadium(t * WALK.speed - 3.4, pos);
        root.position.copy(pos); root.rotation.y = yaw;
      }
      let sx = 1, sy = 1;
      if (place.act === 'float') {
        root.position.y = place.pos[1] + Math.sin(t * 1.5) * 0.16;
        root.position.x = place.pos[0] + Math.sin(t * 0.7) * 0.07;
        root.rotation.set(Math.sin(t * 0.9) * 0.05, baseRot + Math.sin(t * 0.45) * 0.28, Math.sin(t * 1.1 + 1) * 0.07);
        const s = smooth(Math.sin(t * 0.55) * 0.5 + 0.5);
        sx = 0.97 + s * 0.09; sy = 0.98 + s * 0.05;
      } else if (!gltf) sy = 1 + Math.sin(t * 2.2 + seed) * 0.012;
      if (bounce < 1.6) {
        bounce += dt;
        const e = Math.exp(-bounce * 4.2) * Math.sin(bounce * 17) * 0.3;
        sy *= 1 - e; sx *= 1 + e * 0.6;
        squash.position.y = Math.max(0, Math.sin(Math.min(1, bounce / 0.45) * Math.PI)) * (place.clip.startsWith('Sit') ? 0.12 : 0.4);
      } else squash.position.y = 0;
      squash.scale.set(sx, sy, sx);
      if (arms.length) reach();

      hoverK += ((hovered ? 1 : 0) - hoverK) * (1 - Math.exp(-dt * 14));
      uWidth.value = hoverK * 0.05;
      for (const h of hulls) h.visible = hoverK > 0.03;

      for (const m of cycle) m.color.setHSL((t * 0.09 + 0.02) % 1, 0.68, 0.66);

      if (morphs.length) {
        if (t > nextBlink) { blinkT = 0; nextBlink = t + 1.8 + r() * 3.6; }
        if (blinkT >= 0) { blinkT += dt; if (blinkT > 0.2) blinkT = -1; }
        joy = Math.max(0, joy - dt);
        const j = smooth(joy * 2);
        // blink + happy together make a closed-eye laugh
        morph('blink', Math.max(j, blinkT < 0 ? 0 : Math.sin(Math.min(1, blinkT / 0.2) * Math.PI)));
        morph('happy', Math.max(place.mood === 'happy' ? 0.55 : 0, j));
        morph('sad', place.mood === 'sad' ? 0.8 * (1 - j) : 0);
      }
      const sit = place.clip.startsWith('Sit') && gltf ? (place.name === 'patient_spaghetti' ? 2.45 : 2.1) : 2.45;
      head.set(root.position.x, root.position.y + squash.position.y + sit * sy, root.position.z);
    },
  };
}
