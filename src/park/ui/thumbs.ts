/** Pictures for the cards: every model once, on a private little canvas that is thrown away afterwards. */
import { OUTFITS } from '../../prizes';
import { dress } from '../../render/outfits';
import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { loadGlb, placeholderCharacter, prepare } from '../../loader';
import { ATTRACTIONS, SCENERY } from '../core/catalog';
import type { ParkLook } from '../core/types';
import type { ThumbKey } from './html';
import type { What } from './spots';

const LOOKS: ParkLook[] = ['cleaner', 'handyman', 'mascot', 'visitor_boy', 'visitor_girl', 'visitor_dad', 'visitor_grandma'];
export async function renderThumbs(model: (w: What) => THREE.Object3D, base: string, done: (k: ThumbKey, url: string) => void): Promise<void> {
  const SIZE = 256, canvas = document.createElement('canvas'), flat = document.createElement('canvas');
  canvas.width = canvas.height = flat.width = flat.height = SIZE;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true });
  await renderer.init();
  renderer.setPixelRatio(1); renderer.setSize(SIZE, SIZE, false); renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(16, 1, 0.5, 400), g2 = flat.getContext('2d')!;
  const sun = new THREE.DirectionalLight(0xfff6ea, 2.7); sun.position.set(3, 7, 6);
  const rim = new THREE.DirectionalLight(0xdcecff, 0.9); rim.position.set(-6, 3, 1);
  scene.add(sun, rim, new THREE.HemisphereLight(0xffffff, 0xe6d6ea, 1.9));
  const box = new THREE.Box3(), sph = new THREE.Sphere(), dir = new THREE.Vector3(), v = new THREE.Vector3(), trash: THREE.Material[] = [], half = Math.tan((8 * Math.PI) / 180);
  const shoot = (key: ThumbKey, o: THREE.Object3D, yaw: number, pitch: number, frame?: { y: number; r: number }): void => {
    o.traverse((m) => { // own copies: the game's renderer keeps its materials to itself
      if (!(m instanceof THREE.Mesh)) return;
      const c = (x: THREE.Material): THREE.Material => { const n = x.clone(); trash.push(n); return n; };
      m.material = Array.isArray(m.material) ? m.material.map(c) : c(m.material as THREE.Material);
      m.frustumCulled = false;
    });
    scene.add(o); o.updateMatrixWorld(true);
    dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    if (frame) sph.set(new THREE.Vector3(0, frame.y, 0), frame.r); else box.setFromObject(o).getBoundingSphere(sph);
    const aim = (dist: number): void => { cam.position.copy(sph.center).addScaledVector(dir, dist); cam.lookAt(sph.center); cam.updateMatrixWorld(); };
    let dist = sph.radius / Math.sin((8 * Math.PI) / 180);
    aim(dist);
    if (!frame) { // fill the picture: project the corners and move closer, centred
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (let i = 0; i < 8; i++) { v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      sph.center.addScaledVector(v.setFromMatrixColumn(cam.matrixWorld, 0), ((x0 + x1) / 2) * half * dist).addScaledVector(v.setFromMatrixColumn(cam.matrixWorld, 1), ((y0 + y1) / 2) * half * dist);
      dist *= Math.max(x1 - x0, y1 - y0) / 2 / 0.98;
      aim(dist);
    }
    renderer.render(scene, cam);
    g2.clearRect(0, 0, SIZE, SIZE); g2.drawImage(canvas, 0, 0);
    done(key, flat.toDataURL('image/png'));
    scene.remove(o);
  };
  const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  try {
    const bodies = LOOKS.map((l) => loadGlb(`${base}characters/${l}.glb`));
    for (const w of [...Object.keys(ATTRACTIONS), ...Object.keys(SCENERY)] as What[]) { shoot(`item:${w}`, model(w), 0.62, 0.36); await breathe(); }
    for (let i = 0; i < LOOKS.length; i++) {
      const b = await bodies[i]; if (b) prepare(b.scene);
      const o = b ? cloneSkinned(b.scene) : placeholderCharacter('nurse'), idle = b?.animations.find((a) => a.name === 'Idle');
      if (idle) { const mixer = new THREE.AnimationMixer(o); mixer.clipAction(idle).play(); mixer.setTime(0.3); }
      shoot(`look:${LOOKS[i]}`, o, 0.35, 0.1, LOOKS[i] === 'mascot' ? { y: 1.65, r: 1.1 } : { y: 1.55, r: 0.95 });
      await breathe();
    }
    const girl = await bodies[LOOKS.indexOf('visitor_girl')];
    if (girl) for (const [i, w] of OUTFITS.entries()) { // the clothes that points open
      const o = cloneSkinned(girl.scene), idle = girl.animations.find((a) => a.name === 'Idle'); dress(o, w, 'visitor_girl', i);
      if (idle) { const mixer = new THREE.AnimationMixer(o); mixer.clipAction(idle).play(); mixer.setTime(0.3); }
      shoot(`wear:${w}`, o, 0.35, 0.1, { y: 1.8, r: 1.25 }); await breathe();
    }
  } finally {
    for (const m of trash) m.dispose();
    renderer.dispose();
  }
}
