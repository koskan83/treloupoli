import * as THREE from 'three/webgpu';
import { P } from './palette';

/** Moves the named parts of the deflator, pulses glow_ materials, swings the door. */
export function buildMachine(root: THREE.Object3D, glows: THREE.MeshStandardMaterial[]): (t: number, glow: number, evening: number) => void {
  const get = (n: string): THREE.Object3D | null => root.getObjectByName(n) ?? null;
  const needle = get('deflator_needle'), lever = get('deflator_lever'), bellows = get('deflator_bellows'), leaf = get('door_leaf');
  // each bulb needs its own material so they can blink in turn
  const bulbs: THREE.MeshStandardMaterial[][] = [1, 2, 3].map((i) => {
    const own: THREE.MeshStandardMaterial[] = [];
    get(`deflator_bulb_${i}`)?.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
      const m = (o.material as THREE.MeshStandardMaterial).clone();
      if (m.emissive && m.emissive.getHex() === 0) m.emissive.copy(m.color);
      o.material = m; own.push(m);
    });
    return own;
  });
  // evening: the lamp shade lights up, the view through the windows goes dark
  const shades: THREE.MeshStandardMaterial[] = [], skies: { m: THREE.MeshStandardMaterial; day: THREE.Color }[] = [];
  const NIGHT = new THREE.Color(P.navy);
  root.traverse((o) => {
    if (o.name === 'wall_lamp' || o.name === 'window') {
      const own = new Map<THREE.Material, THREE.MeshStandardMaterial>();
      o.traverse((c) => {
        if (!(c instanceof THREE.Mesh) || Array.isArray(c.material)) return;
        const src = c.material as THREE.MeshStandardMaterial, lamp = o.name === 'wall_lamp';
        if (lamp ? !/yellow/.test(src.name) : !/sky|green|glass/.test(src.name)) return;
        let m = own.get(src);
        if (!m) {
          own.set(src, (m = src.clone())); m.name = src.name.replace('glow_', 'view_');
          if (lamp) { m.emissive = new THREE.Color(0xffb54a); shades.push(m); } else skies.push({ m, day: m.color.clone() });
        }
        c.material = m;
      });
    }
  });
  const pulse = glows.map((m, i) => ({ m, base: Math.min(m.emissiveIntensity || 1, 1.2), ph: i * 1.7 }));
  return (t, glow, evening) => {
    // one slow pumping cycle drives everything, so lever, bellows and needle clearly belong together
    const pump = 0.5 - 0.5 * Math.cos(t * 1.9);
    if (needle) needle.rotation.z = -0.55 + Math.sin(t * 0.95 - 0.6) * 1.55 + Math.sin(t * 7.1) * 0.05;
    if (lever) lever.rotation.x = pump * 0.95;
    if (bellows) bellows.scale.y = 1 - pump * 0.42;
    if (leaf) leaf.rotation.y = -1.15 + Math.sin(t * 0.6) * 0.06;
    bulbs.forEach((ms, i) => { const k = Math.max(0, Math.sin(t * 3 - i * 1.05)) ** 2; for (const m of ms) m.emissiveIntensity = (0.12 + k * 0.95) * glow; });
    for (const m of shades) m.emissiveIntensity = evening * 1.1;
    for (const s of skies) { s.m.color.copy(s.day).lerp(NIGHT, evening * 0.72); s.m.emissiveIntensity = 0.45 * (1 - evening * 0.85); }
    for (const p of pulse) p.m.emissiveIntensity = p.base * glow * (0.45 + (p.m.name === 'glow_sky' ? 0 : 0.16) * Math.sin(t * 2.1 + p.ph));
  };
}
