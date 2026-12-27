/**
 * Clothes that points open (src/prizes.ts): a hat that moves with the head and, for heroes, a cape that moves with the chest.
 * Modelled round a plain head: `y` = 0 is where the hat sits, 1 = the radius of the head there. FIT says where that is on each look.
 */
import * as THREE from 'three/webgpu';
import type { Outfit } from '../prizes';
import { P } from '../palette';
import { Clay, lathe, orb } from './clay';

/** height of the brim in model units, size, and how far back the hat sits */
export type Fit = [y: number, size: number, z: number];
const FIT: Record<string, Fit> = { nurse: [2.06, 0.54, -0.02], handyman: [2.2, 0.54, -0.02], cleaner: [2.17, 0.54, -0.02], visitor_boy: [2.1, 0.52, -0.02], visitor_grandma: [2.14, 0.54, -0.02], vip: [0, 0, 0] /* keeps the tall hat, takes only the cape */ };
const PLAIN: Fit = [2.02, 0.5, -0.02];
export const fitOf = (look: string): Fit => FIT[look] ?? PLAIN;
/** sick people have something on their heads already; they get their hat once they are well */
export const wears = (o: Outfit, look: string, cured: boolean): boolean => (!look.startsWith('patient_') || cured) && !(o === 'party' && look === 'mascot'); // the bear is always at a party

const GOLD = 0xffc23d;
const star = (r: number): THREE.BufferGeometry => {
  const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5, k = i % 2 ? r * 0.45 : r; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * k, Math.cos(a) * k); } s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false });
};
/** own = 1: takes the colour of the person */
export function hat(o: Outfit): THREE.BufferGeometry {
  const c = new Clay();
  if (o === 'party') {
    const cone = (y: number): number => 0.56 * (1 - y / 1.35);
    for (let i = 0; i < 5; i++) { const a = i * 0.25, b = a + 0.25; c.put(lathe([[cone(a), a], [cone(b), b]], 20), i % 2 ? P.white : P.yellow, 0, 0, 0, i % 2 ? 0 : 1); }
    c.put(new THREE.TorusGeometry(0.56, 0.06, 6, 20).rotateX(Math.PI / 2), P.white, 0, 0.02, 0).put(orb(0.17, 10, 8), P.yellow, 0, 1.3, 0);
  } else if (o === 'crown') {
    c.put(lathe([[0.68, 0], [0.74, 0], [0.78, 0.3], [0.72, 0.3], [0.68, 0]], 24), GOLD, 0, 0, 0).put(new THREE.TorusGeometry(0.72, 0.06, 6, 24).rotateX(Math.PI / 2), 0xe89a1f, 0, 0.03, 0);
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, x = Math.sin(a) * 0.75, z = Math.cos(a) * 0.75; c.put(new THREE.ConeGeometry(0.2, 0.46, 4).scale(1, 1, 0.4).rotateY(a), GOLD, x, 0.46, z).put(orb(0.09, 8, 6), [P.red, P.blue, P.green, P.purple][i % 4], x * 1.02, 0.72, z * 1.02).put(orb(0.07, 8, 6), [P.blue, P.red][i % 2], x * 1.05, 0.15, z * 1.05); }
  } else if (o === 'wizard') {
    c.put(lathe([[0.6, 0.02], [1.18, 0.02], [1.22, 0.07], [1.16, 0.12], [0.72, 0.12], [0.56, 0.5], [0.36, 1.05], [0.2, 1.5]], 24), P.purple, 0, 0, 0).put(new THREE.ConeGeometry(0.21, 0.6, 14).rotateX(-0.55), P.purple, 0, 1.68, -0.13);
    c.put(lathe([[0.75, 0.1], [0.78, 0.12], [0.71, 0.3], [0.66, 0.3]], 24), P.yellow, 0, 0, 0);
    for (const [a, y, r] of [[0, 0.62, 0.17], [1.9, 0.72, 0.13], [-1.9, 0.6, 0.14], [0.75, 1.05, 0.1], [-0.7, 1.12, 0.09], [3.1, 0.75, 0.15]] as const) { const w = 0.6 - (y - 0.4) * 0.36; c.put(star(r).rotateX(-0.33).rotateY(a), P.yellow, Math.sin(a) * w, y, Math.cos(a) * w); }
    c.put(orb(0.09, 8, 6), P.yellow, 0, 1.94, -0.3);
  } else if (o === 'pirate') {
    // three corners: the brim is turned up towards them
    const brim = lathe([[0.62, 0], [0.98, 0.04], [1.06, 0.4], [0.98, 0.42], [0.86, 0.14], [0.6, 0.12]], 36), p = brim.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(x, z), k = 1 + 0.2 * Math.cos(3 * (a - Math.PI)) * ((r - 0.6) / 0.4); p.setXYZ(i, x * k, p.getY(i), z * k); }
    brim.computeVertexNormals();
    c.put(brim, P.navy, 0, 0, 0).put(lathe([[0.74, 0.05], [0.72, 0.4], [0.55, 0.66], [0, 0.74]], 20), P.navy, 0, 0, 0);
    c.put(new THREE.SphereGeometry(0.15, 12, 9).scale(1, 0.95, 0.45), P.white, 0, 0.36, 0.89).put(new THREE.BoxGeometry(0.15, 0.1, 0.08), P.white, 0, 0.21, 0.9);
    for (const s of [-1, 1]) c.put(orb(0.04, 6, 5), P.navy, s * 0.06, 0.37, 0.955).put(new THREE.CapsuleGeometry(0.03, 0.42, 3, 6).rotateZ(s * 1.05), P.white, 0, 0.17, 0.88);
    c.put(new THREE.SphereGeometry(0.16, 10, 8).scale(0.4, 2.1, 1).rotateX(-0.5), P.red, 0.72, 0.72, -0.2);
  } else { // hero: a hood with ears of a bolt, open in front
    c.put(new THREE.SphereGeometry(1.16, 26, 12, 0, Math.PI * 2, 0, Math.PI * 0.42).scale(1, 1.02, 1.05), P.red, 0, -0.42, -0.05, 1).put(new THREE.TorusGeometry(1.13, 0.07, 6, 28).rotateX(Math.PI / 2), P.yellow, 0, -0.12, -0.05);
    for (const s of [-1, 1]) c.put(new THREE.ConeGeometry(0.17, 0.52, 12).rotateZ(s * -0.35), P.yellow, s * 0.7, 0.58, -0.05);
    c.put(star(0.22).rotateX(-0.5), P.yellow, 0, 0.26, 0.93);
  }
  return c.done();
}
/** in model units, behind the shoulders; wider and further out towards the floor */
export function cape(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 10, 8), p = g.getAttribute('position'), c = new Clay();
  for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = 0.5 - p.getY(i), w = 0.62 + v * 0.62; p.setXYZ(i, u * w, 1.24 - v * 0.98, -0.27 - v * 0.24 + Math.pow(Math.abs(u) * 2, 2) * 0.16 + Math.sin(u * 16) * 0.025 * v); }
  g.computeVertexNormals();
  const back = g.clone(); const n = back.getAttribute('normal'); // seen from both sides: once more, the other way round
  const ix = back.index!.array as Uint16Array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  c.put(g, P.red, 0, 0, 0, 1).put(back, P.red, 0, 0, -0.012, 1);
  c.put(new THREE.TorusGeometry(0.3, 0.05, 6, 18).rotateX(Math.PI / 2), P.yellow, 0, 1.25, 0);
  return c.done();
}
/** the colours a hero or a party hat may have */
export const DYES = [P.red, P.blue, P.green, P.purple, P.orange, P.teal];
/** For pictures: puts them on a model that stands in its rest pose; they follow its bones from then on. */
export function dress(o: THREE.Object3D, outfit: Outfit, look: string, dye = 0): void {
  const g = dressed(outfit, look, dye), [head, back] = g.children as THREE.Mesh[]; o.add(g); o.updateMatrixWorld(true);
  o.getObjectByName('head')?.attach(head); if (back) o.getObjectByName('chest')?.attach(back);
}
/** For pictures: the clothes as plain meshes in the space of the undressed model. */
function dressed(o: Outfit, look: string, dye = 0): THREE.Group {
  const g = new THREE.Group(), [y, s, z] = fitOf(look);
  const mesh = (geo: THREE.BufferGeometry): THREE.Mesh => {
    const a = geo.getAttribute('color'), rgb = new Float32Array(a.count * 3), d = new THREE.Color(DYES[dye]);
    for (let i = 0; i < a.count; i++) { const own = a.getW(i) > 0.5; rgb[i * 3] = own ? d.r : a.getX(i); rgb[i * 3 + 1] = own ? d.g : a.getY(i); rgb[i * 3 + 2] = own ? d.b : a.getZ(i); }
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 }));
  };
  const h = mesh(hat(o)); h.position.set(0, y, z); h.scale.setScalar(s); g.add(h); if (o === 'hero') g.add(mesh(cape()));
  return g;
}
