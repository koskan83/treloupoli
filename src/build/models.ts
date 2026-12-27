import { OUTFITS, type Outfit } from '../prizes';
import { dress } from '../render/outfits';
import * as THREE from 'three/webgpu';
import { mix, output, uniform, vec3, vec4 } from 'three/tsl';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { ITEMS } from '../core/catalog';
import type { ItemType, Look, RoomType } from '../core/types';
import { loadGlb, placeholderCharacter, placeholderProp, prepare } from '../loader';
import { rbox, vinyl } from '../geo';
import { P } from '../palette';
import { wellOf } from '../render/well';

export interface Models {
  /** The item in its own frame: origin = centre of the footprint, front = +Z. Geometry is shared, never dispose it. */
  item(type: ItemType): THREE.Group;
  prop(name: string): THREE.Object3D;
  /** Same, see-through and tinted with `tint` */
  ghost(type: ItemType): THREE.Group;
  /** height of the item above the floor */
  height(type: ItemType): number;
  readonly tint: THREE.Color;
  dispose(): void;
}

export function buildModels(props: THREE.Object3D | null): Models {
  const uTint = uniform(new THREE.Color(P.green)), heights = new Map<ItemType, number>();
  const ghosts = new Map<string, THREE.Material>();
  const ghostOf = (m: THREE.Material): THREE.Material => {
    let g = ghosts.get(m.uuid);
    if (!g) {
      const n = new THREE.MeshStandardNodeMaterial(), src = m as THREE.MeshStandardMaterial;
      n.color.copy(src.color); n.map = src.map; n.vertexColors = src.vertexColors; n.roughness = 0.8; n.metalness = 0;
      n.transparent = true; n.opacity = src.transparent ? 0.35 : 0.86;
      n.outputNode = vec4(mix(output.rgb, vec3(uTint as any), 0.55), output.a);
      ghosts.set(m.uuid, (g = n));
    }
    return g;
  };
  const prop = (name: string): THREE.Object3D => {
    const o = props?.getObjectByName(name)?.clone(true) ?? placeholderProp(name);
    o.position.set(0, 0, 0);
    return o;
  };
  const item = (type: ItemType): THREE.Group => {
    const g = new THREE.Group();
    for (const p of ITEMS[type].parts) {
      const h = new THREE.Group();
      h.add(prop(p.prop));
      h.position.set(p.x, p.y, p.z); h.rotation.y = ((p.rot ?? 0) * Math.PI) / 2; h.scale.setScalar(p.scale ?? 1);
      g.add(h);
    }
    return g;
  };
  return {
    item, prop,
    ghost(type) {
      const g = item(type);
      g.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.material = Array.isArray(o.material) ? o.material.map(ghostOf) : ghostOf(o.material as THREE.Material);
        o.receiveShadow = false; o.renderOrder = 3;
      });
      return g;
    },
    height(type) {
      if (!heights.has(type)) heights.set(type, new THREE.Box3().setFromObject(item(type)).max.y);
      return heights.get(type)!;
    },
    get tint() { return uTint.value as THREE.Color; },
    dispose() { for (const m of ghosts.values()) m.dispose(); },
  };
}

export type ThumbKey = `item:${ItemType}` | `room:${RoomType}` | `look:${Look}` | `well:${Look}` | `wear:${Outfit}`;
export const LOOKS: Look[] = ['doctor', 'nurse', 'receptionist', 'handyman', 'patient_balloon', 'patient_spaghetti', 'patient_rainbow', 'patient_nose', 'patient_flower', 'patient_jam', 'patient_ice', 'patient_cloud', 'patient_robot', 'patient_magnet', 'patient_spots', 'patient_bunny', 'vip'];
type Body = { scene: THREE.Object3D; animations: THREE.AnimationClip[] };
/** for as long as a model is missing: a plain doll */
export const standIn = (l: Look): THREE.Object3D => placeholderCharacter(l === 'doctor' || l === 'nurse' || l === 'patient_balloon' || l === 'patient_spaghetti' || l === 'patient_rainbow' ? l : l === 'receptionist' ? 'nurse' : l === 'handyman' || l === 'vip' ? 'doctor' : 'patient_spaghetti');

/** item, x, z, quarter turns */
type Corner = [ItemType, number, number, number];
const machine = (t: ItemType, x = -0.4): Corner[] => [[t, x, -1.1, 0], ['cabinet', 2.8, -2.4, 0], ['plant_small', 3.2, 0.9, 0]];
/** floor colour and furniture of the little room on each card */
const CORNERS: Record<RoomType, [number, Corner[]]> = {
  gp: [0xcfeaf6, [['desk_set', -2.2, 0.4, 1], ['chair_patient', 1, 0.4, 3], ['cabinet', -1.4, -2.4, 0], ['skeleton_model', 1.6, -2.4, 0], ['plant_small', 3.2, -2.3, 0]]],
  scanner: [0xcbe3f7, machine('scanner')],
  deflation: [0xffdfe4, [['deflator', 1.8, -1.2, 0], ['deflator_pad', -1.6, 0.8, 0], ['sink', -2.4, -2.4, 0]]],
  pharmacy: [0xd9f0d2, [['pharmacy_counter', -1.5, -0.9, 0], ['cabinet', 2.4, -2.4, 0], ['plant_small', 3.2, 0.6, 0]]],
  salon: [0xffe9ae, machine('fork_machine')],
  wash: [0xe2d8f7, machine('color_washer')],
  thaw: [0xffe0c2, machine('giant_dryer')],
  workshop: [0xdce3ea, machine('robot_bench')],
  toilet: [0xbfebdd, [['toilet_stall', -2.4, -1.8, 0], ['toilet_stall', 0, -1.8, 0], ['sink', 2.5, -2.4, 0], ['plant_small', 3.2, 0.9, 0]]],
  staffroom: [0xffd9b8, [['rug_round', 0, 0.6, 0], ['sofa', -1.2, -1.8, 0], ['coffee_corner', 2.2, -2.4, 0], ['plant_big', 3, 0.8, 0]]],
  training: [0xd3ecca, [['blackboard', 0, -2.4, 0], ['school_desk', -1.6, 0.6, 2], ['school_desk', 1.6, 0.6, 2], ['skeleton_model', 3.2, -2.2, 0]]],
  research: [0xdcd5ee, [['idea_machine', -0.4, -1.1, 0], ['plant_big', 2.8, -1.8, 0], ['skeleton_model', 3.2, 0.9, 0]]],
};
/** height of the middle of the portrait, and its radius; the ones with something on their head need more */
const FACE: Partial<Record<Look, [number, number]>> = {
  patient_balloon: [1.35, 1.15], patient_flower: [1.75, 1.1], patient_cloud: [1.9, 1.25], patient_magnet: [1.8, 1.15], patient_bunny: [1.85, 1.2], patient_robot: [1.7, 1.05], patient_ice: [1.45, 1.05],
};

/**
 * Pictures for the cards, rendered once from the real models on a private little canvas, then the renderer is thrown away.
 * `done` is called as each picture becomes ready.
 */
export async function renderThumbs(models: Models, base: string, bodies: Promise<Partial<Record<Look, Body>>>, done: (k: ThumbKey, url: string) => void, alive: () => boolean): Promise<void> {
  const SIZE = 208, canvas = document.createElement('canvas'), flat = document.createElement('canvas');
  canvas.width = canvas.height = flat.width = flat.height = SIZE;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true });
  await renderer.init();
  renderer.setPixelRatio(1); renderer.setSize(SIZE, SIZE, false); renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(16, 1, 0.5, 200), g2 = flat.getContext('2d')!;
  const sun = new THREE.DirectionalLight(0xfff6ea, 2.7); sun.position.set(3, 7, 6);
  const rim = new THREE.DirectionalLight(0xdcecff, 0.9); rim.position.set(-6, 3, 1);
  scene.add(sun, rim, new THREE.HemisphereLight(0xffffff, 0xe6d6ea, 1.9));
  const box = new THREE.Box3(), sph = new THREE.Sphere(), dir = new THREE.Vector3(), v = new THREE.Vector3();
  const trash: THREE.Material[] = [];

  const shoot = (key: ThumbKey, o: THREE.Object3D, yaw: number, pitch: number, frame?: { at: THREE.Vector3; r: number }, fill = 0.94): void => {
    o.traverse((m) => { // own copies: the game's renderer keeps its materials to itself
      if (!(m instanceof THREE.Mesh)) return;
      const c = (x: THREE.Material): THREE.Material => { const n = x.clone(); trash.push(n); return n; };
      m.material = Array.isArray(m.material) ? m.material.map(c) : c(m.material as THREE.Material);
      m.frustumCulled = false;
    });
    scene.add(o); o.updateMatrixWorld(true);
    dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    if (frame) { sph.center.copy(frame.at); sph.radius = frame.r; } else box.setFromObject(o).getBoundingSphere(sph);
    const aim = (dist: number): void => { cam.position.copy(sph.center).addScaledVector(dir, dist); cam.lookAt(sph.center); cam.updateMatrixWorld(); };
    let dist = sph.radius / Math.sin((8 * Math.PI) / 180);
    aim(dist);
    if (!frame) { // fill the picture: project the corners and move closer, centred
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (let i = 0; i < 8; i++) { v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      const half = Math.tan((8 * Math.PI) / 180) * dist;
      sph.center.addScaledVector(v.setFromMatrixColumn(cam.matrixWorld, 0), ((x0 + x1) / 2) * half).addScaledVector(v.setFromMatrixColumn(cam.matrixWorld, 1), ((y0 + y1) / 2) * half);
      dist *= Math.max(x1 - x0, y1 - y0) / 2 / fill;
      aim(dist);
    }
    renderer.render(scene, cam);
    g2.clearRect(0, 0, SIZE, SIZE); g2.drawImage(canvas, 0, 0);
    done(key, flat.toDataURL('image/png'));
    scene.remove(o);
  };
  const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  try {
    for (const type of Object.keys(ITEMS) as ItemType[]) {
      if (!alive()) return;
      shoot(`item:${type}`, models.item(type), 0.62, 0.42);
      await breathe();
    }
    // rooms: a corner of the finished room
    const room = (list: Corner[], tile: number): THREE.Group => {
      const g = new THREE.Group();
      const add = (geo: THREE.BufferGeometry, c: number, x: number, y: number, z: number): void => { const m = new THREE.Mesh(geo, vinyl(c)); m.position.set(x, y, z); g.add(m); };
      add(rbox(8.4, 0.3, 6.4, 0.12), P.white, 0, -0.32, 0);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) add(rbox(1.96, 0.06, 1.96, 0.02, 2), (i + j) % 2 ? P.white : tile, -3 + i * 2, -0.03, -2 + j * 2);
      add(rbox(8.4, 3, 0.3, 0.1), P.cream, 0, 0, -3.15); add(rbox(0.3, 3, 6.4, 0.1), P.cream, -4.1, 0, 0);
      add(rbox(7.9, 1, 0.1, 0.04), tile, 0.1, 0, -2.98); add(rbox(0.1, 1, 6, 0.04), tile, -3.93, 0, 0.1);
      for (const [t, x, z, r] of list) { const o = models.item(t); o.position.set(x, 0.03, z); o.rotation.y = (r * Math.PI) / 2; g.add(o); }
      return g;
    };
    for (const [t, [tile, list]] of Object.entries(CORNERS) as [RoomType, [number, Corner[]]][]) {
      if (!alive()) return;
      shoot(`room:${t}`, room(list, tile), 0.72, 0.5, undefined, 1.02);
      await breathe();
    }
    const got = await bodies;
    for (const look of LOOKS) {
      if (!alive()) return;
      const b = got[look], o = b ? cloneSkinned(b.scene) : standIn(look), idle = b?.animations.find((a) => a.name === 'Idle');
      if (idle) { const mixer = new THREE.AnimationMixer(o); mixer.clipAction(idle).play(); mixer.setTime(0.3); }
      const [y, r] = FACE[look] ?? [1.55, 0.92];
      shoot(`look:${look}`, o, 0.35, 0.1, { at: new THREE.Vector3(0, y, 0), r });
      await breathe();
    }
    for (const [i, w] of OUTFITS.entries()) { // the nurse tries on the clothes that points open
      const b = got.nurse; if (!b || !alive()) break;
      const o = cloneSkinned(b.scene), idle = b.animations.find((a) => a.name === 'Idle'); dress(o, w, 'nurse', i);
      if (idle) { const mixer = new THREE.AnimationMixer(o); mixer.clipAction(idle).play(); mixer.setTime(0.3); }
      shoot(`wear:${w}`, o, 0.35, 0.1, { at: new THREE.Vector3(0, 1.8, 0), r: 1.25 });
      await breathe();
    }
    // the cured, for their card: the healthy twin, or the patient without the symptom
    for (const look of LOOKS) if (look.startsWith('patient')) {
      if (!alive()) return;
      const twin = wellOf(look), g = twin ? await loadGlb(`${base}characters/${twin}.glb`) : null; if (g) prepare(g.scene);
      const b = g ?? got[look]; if (!b) continue;
      const o = cloneSkinned(b.scene), idle = b.animations.find((a) => a.name === 'Idle'), ill: THREE.Object3D[] = [];
      o.traverse((m) => { if (m.name.startsWith('symptom')) ill.push(m); }); for (const m of ill) m.removeFromParent();
      if (idle) { const mixer = new THREE.AnimationMixer(o); mixer.clipAction(idle).play(); mixer.setTime(0.3); }
      shoot(`well:${look}`, o, 0.35, 0.1, { at: new THREE.Vector3(0, 1.55, 0), r: 0.95 });
      await breathe();
    }
  } finally {
    for (const m of trash) m.dispose();
    renderer.dispose();
  }
}

export async function loadBodies(base: string): Promise<Partial<Record<Look, Body>>> {
  const out: Partial<Record<Look, Body>> = {};
  await Promise.all(LOOKS.map(async (l) => { const g = await loadGlb(`${base}characters/${l}.glb`); if (g) { prepare(g.scene); out[l] = g; } }));
  return out;
}
