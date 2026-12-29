/** The decorations that points open (src/prizes.ts), made here in code and hung into the scenes of props.glb and park.glb before anybody looks for them. */
import * as THREE from 'three/webgpu';
import { rbox } from '../geo';
import { P } from '../palette';

export type Vec = [number, number, number];
const mats = new Map<string, THREE.MeshStandardMaterial>();
export const mat = (color: number, o: { glow?: boolean; see?: number; rough?: number; /** of the material, see park-toy.ts */ name?: string } = {}): THREE.MeshStandardMaterial => {
  const key = `${color} ${o.glow} ${o.see} ${o.rough} ${o.name}`; let m = mats.get(key);
  if (!m) { mats.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.62, metalness: 0 }))); m.name = o.name ?? (o.glow ? 'glow_prize' : 'prize'); if (o.see) { m.transparent = true; m.opacity = o.see; } }
  return m;
};
const GOLD = 0xffc23d, GOLD_DARK = 0xe89a1f; export const RAINBOW = [P.red, P.orange, P.yellow, P.green, P.blue, P.purple];
export class Maker {
  readonly g = new THREE.Group();
  constructor(name: string) { this.g.name = name; }
  add(geo: THREE.BufferGeometry, m: THREE.Material, at: Vec = [0, 0, 0], turn: Vec = [0, 0, 0], size: number | Vec = 1): this {
    const o = new THREE.Mesh(geo, m); o.position.set(...at); o.rotation.set(...turn); if (typeof size === 'number') o.scale.setScalar(size); else o.scale.set(...size);
    this.g.add(o); return this;
  }
  ball(r: number, m: THREE.Material, at: Vec, size: number | Vec = 1): this { return this.add(new THREE.SphereGeometry(r, 28, 20), m, at, [0, 0, 0], size); }
  /** turned on a lathe: [radius, height] from below */
  lathe(rows: Vec2[], m: THREE.Material, at: Vec = [0, 0, 0]): this { return this.add(new THREE.LatheGeometry(rows.map(([x, y]) => new THREE.Vector2(x, y)), 40), m, at); }
}
type Vec2 = [number, number];
/** round disc with soft edges */
export const disc = (r: number, h: number, b = 0.06): Vec2[] => [[0, 0], [r - b * 0.4, 0], [r, b * 0.5], [r, h - b], [r - b * 0.3, h - b * 0.3], [r - b, h], [0, h]];

/** bands of a rainbow from foot to foot, clouds at both ends */
function rainbow(name: string, outer: number, band: number, deep: number, cloud: number): THREE.Group {
  const m = new Maker(name);
  RAINBOW.forEach((c, i) => m.add(new THREE.TorusGeometry(outer - band * (i + 0.5), band * 0.56, 12, 48, Math.PI), mat(c), [0, cloud * 0.55, 0], [0, 0, 0], [1, 1, deep]));
  const foot = outer - band * 3;
  for (const s of [-1, 1]) for (const [x, y, z, r] of [[0, 0.62, 0, 1], [-0.75, 0.45, 0.06, 0.72], [0.75, 0.45, 0.06, 0.72], [0.1, 0.42, 0.3, 0.7]] as const) m.ball(cloud * r * 0.62, mat(P.white), [s * foot + x * cloud * 0.62, y * cloud * 0.62, z * cloud], [1, 0.86, 0.8]);
  return m.g;
}
/** a rubber duck of gold on a round stand */
export function duck(name: string, k: number): THREE.Group {
  const m = new Maker(name), gold = mat(GOLD, { rough: 0.24 }), y = 0.62 * k, at = (x: number, h: number, z: number): Vec => [x * k, y + h * k, z * k];
  m.lathe(disc(0.8 * k, 0.2 * k, 0.07 * k), mat(P.white)).lathe(disc(0.62 * k, 0.3 * k, 0.05 * k), mat(P.purple), [0, 0.2 * k, 0]).lathe(disc(0.7 * k, 0.12 * k, 0.05 * k), mat(P.white), [0, 0.5 * k, 0]);
  m.ball(0.56 * k, gold, at(0, 0.36, -0.04), [0.92, 0.72, 1.08]).ball(0.24 * k, gold, at(0, 0.56, -0.56), [0.9, 0.75, 1]).ball(0.38 * k, gold, at(0, 0.98, 0.2));
  for (const s of [-1, 1]) m.ball(0.3 * k, gold, at(s * 0.45, 0.42, -0.08), [0.42, 0.68, 1.1]).ball(0.055 * k, mat(P.navy, { rough: 0.2 }), at(s * 0.15, 1.08, 0.53)).ball(0.018 * k, mat(P.white, { rough: 0.2 }), at(s * 0.15 + 0.015, 1.1, 0.582));
  m.ball(0.17 * k, mat(P.orange), at(0, 0.93, 0.57), [1.1, 0.42, 1]);
  // a star on the stand
  const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5, r = i % 2 ? 0.055 : 0.12; star[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r * k, Math.cos(a) * r * k); } star.closePath();
  m.add(new THREE.ExtrudeGeometry(star, { depth: 0.03 * k, bevelEnabled: true, bevelSize: 0.012 * k, bevelThickness: 0.012 * k, bevelSegments: 2 }), mat(GOLD, { rough: 0.3 }), [0, 0.35 * k, 0.61 * k]);
  return m.g;
}
function gumball(): THREE.Group {
  const m = new Maker('gumball');
  m.lathe(disc(0.3, 0.09), mat(P.red)).lathe([[0, 0.09], [0.13, 0.09], [0.1, 0.2], [0.1, 0.5], [0.16, 0.6], [0, 0.6]], mat(P.white)).lathe([[0, 0.58], [0.2, 0.58], [0.27, 0.64], [0.25, 0.9], [0.21, 0.98], [0, 0.98]], mat(P.red));
  const all: Vec[] = []; for (let i = 0; i < 46; i++) { const h = 1 - (i + 0.5) / 34; if (h < -0.98) break; const r = Math.sqrt(1 - h * h), a = i * 2.4; all.push([Math.cos(a) * r * 0.235, 1.22 - h * 0.2, Math.sin(a) * r * 0.235]); }
  all.filter((p) => p[1] < 1.36).forEach((p, i) => m.add(new THREE.SphereGeometry(0.062, 10, 8), mat([...RAINBOW, P.pink, P.white][i % 8], { rough: 0.3 }), p));
  m.ball(0.31, mat(P.sky, { see: 0.32, rough: 0.12 }), [0, 1.24, 0]).lathe([[0.2, 1.48], [0.22, 1.5], [0.2, 1.56], [0.08, 1.62], [0.055, 1.68], [0, 1.7]], mat(P.red));
  m.add(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 20), mat(P.greyLight, { rough: 0.3 }), [0, 0.8, 0.26], [Math.PI / 2, 0, 0]).add(rbox(0.12, 0.03, 0.03, 0.012, 2, false), mat(P.grey, { rough: 0.3 }), [0, 0.8, 0.3], [0, 0, 0.6]).add(rbox(0.13, 0.08, 0.05, 0.02, 2, false), mat(P.greyDark), [0, 0.665, 0.262]);
  return m.g;
}
function aquarium(): THREE.Group {
  const m = new Maker('aquarium'), W = 3.5, D = 1.3;
  m.add(rbox(W, 0.72, D, 0.12), mat(P.teal)).add(rbox(W + 0.1, 0.12, D + 0.1, 0.05), mat(P.white), [0, 0.7, 0]).add(rbox(W + 0.1, 0.14, D + 0.1, 0.05), mat(P.white), [0, 2.02, 0]);
  for (const s of [-1, 1]) m.add(rbox(1.45, 0.42, 0.05, 0.02, 2), mat(P.aqua), [s * 0.84, 0.16, D / 2]).ball(0.045, mat(P.yellow), [s * 0.2, 0.38, D / 2 + 0.05]);
  m.add(rbox(W - 0.1, 0.16, D - 0.1, 0.05), mat(P.sand), [0, 0.8, 0]).add(rbox(W - 0.14, 1.1, 0.04, 0.01, 1), mat(0x6cc4ee, { glow: true }), [0, 0.9, -D / 2 + 0.08]);
  const fish = (c: number, stripe: number, x: number, y: number, z: number, k: number, way: number): void => {
    m.ball(0.17 * k, mat(c, { rough: 0.4 }), [x, y, z], [1.3, 0.92, 0.6]).ball(0.158 * k, mat(stripe, { rough: 0.4 }), [x + way * 0.02 * k, y, z], [0.42, 1.06, 0.72]);
    m.add(new THREE.ConeGeometry(0.13 * k, 0.17 * k, 16), mat(c, { rough: 0.4 }), [x - way * 0.27 * k, y, z], [0, 0, way * -Math.PI / 2], [1, 1, 0.4]);
    m.ball(0.04 * k, mat(P.white), [x + way * 0.14 * k, y + 0.03 * k, z + 0.075 * k]).ball(0.022 * k, mat(P.navy), [x + way * 0.155 * k, y + 0.03 * k, z + 0.108 * k]);
  };
  fish(P.orange, P.white, -0.9, 1.5, 0.22, 1.15, 1); fish(P.yellow, P.purple, 0.35, 1.72, 0.05, 0.9, -1); fish(P.pink, P.coral, 1.05, 1.3, 0.25, 1, -1); fish(P.purple, P.yellow, -0.15, 1.2, 0.3, 0.75, 1);
  for (const [x, z, n, c] of [[-1.45, -0.1, 5, P.greenDark], [-1.25, 0.1, 3, P.green], [0.7, -0.2, 4, P.green], [1.42, 0, 5, P.greenDark]] as const) for (let i = 0; i < n; i++) m.ball(0.1, mat(c), [x + (i % 2 ? 0.05 : -0.05), 1 + i * 0.16, z], [0.75, 1.15, 0.55]);
  // a little castle, a starfish and bubbles
  for (const s of [-1, 1]) m.add(new THREE.CylinderGeometry(0.1, 0.11, 0.36, 16), mat(P.lilac), [0.25 + s * 0.2, 1.12, -0.25]).add(new THREE.ConeGeometry(0.14, 0.2, 16), mat(P.coral), [0.25 + s * 0.2, 1.39, -0.25]);
  m.add(rbox(0.34, 0.26, 0.16, 0.03), mat(P.lilac), [0.25, 0.94, -0.25]).ball(0.09, mat(P.red), [-0.5, 0.98, 0.42], [1, 0.4, 1]);
  for (let i = 0; i < 7; i++) m.add(new THREE.SphereGeometry(0.03 + (i % 3) * 0.012, 10, 8), mat(P.white), [-0.52 + Math.sin(i * 2) * 0.06, 1.1 + i * 0.13, 0.1]);
  return m.add(rbox(W, 1.2, D, 0.06, 2), mat(P.sky, { see: 0.26, rough: 0.1 }), [0, 0.82, 0]).g;
}
function rocket(): THREE.Group {
  const m = new Maker('rocket'), body = mat(P.white, { rough: 0.4 }), red = mat(P.red, { rough: 0.4 });
  m.lathe(disc(1.6, 0.22, 0.08), mat(P.greyLight)).lathe(disc(1.25, 0.12, 0.05), mat(P.yellow), [0, 0.2, 0]);
  m.lathe([[0, 1], [0.5, 1], [0.66, 1.25], [0.82, 1.9], [0.86, 2.5], [0.78, 3.2], [0.56, 4], [0, 4]], body).lathe([[0.6, 3.84], [0.64, 3.87], [0.62, 3.96], [0.44, 4.38], [0.2, 4.78], [0.06, 5], [0, 5.02]], red).ball(0.12, mat(P.yellow, { glow: true }), [0, 5.08, 0]);
  m.lathe([[0.835, 1.92], [0.875, 1.95], [0.89, 2.1], [0.85, 2.12]], red).lathe([[0, 0.72], [0.42, 0.72], [0.52, 1.02], [0, 1.02]], mat(P.greyDark));
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + Math.PI / 3, s = new THREE.Shape(); s.moveTo(0.5, 1.9); s.quadraticCurveTo(1.35, 1.5, 1.4, 0.32); s.lineTo(1.16, 0.32); s.quadraticCurveTo(1, 0.95, 0.5, 1.05); s.closePath();
    m.add(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 12 }).translate(0, 0, -0.06), red, [0, 0, 0], [0, a - Math.PI / 2 + Math.PI, 0]);
  }
  m.add(new THREE.TorusGeometry(0.3, 0.075, 12, 32), mat(P.yellow), [0, 2.9, 0.78], [-0.12, 0, 0]).ball(0.29, mat(P.blue, { rough: 0.2 }), [0, 2.9, 0.72], [1, 1, 0.42]);
  // somebody looks out
  m.ball(0.17, mat(P.green), [0, 2.85, 0.8], [1, 1, 0.5]); for (const s of [-1, 1]) m.ball(0.035, mat(P.navy), [s * 0.065, 2.89, 0.885]);
  for (const [x, z, r] of [[0, 0, 0.42], [0.45, 0.25, 0.3], [-0.42, 0.3, 0.32], [0.1, -0.5, 0.3], [-0.1, 0.55, 0.26]] as const) m.ball(r, mat(P.cream), [x, 0.42, z], [1, 0.75, 1]);
  return m.g;
}
function colorFountain(): THREE.Group {
  const m = new Maker('color_fountain'), stone = mat(P.white);
  m.lathe([[0, 0], [2.7, 0], [2.8, 0.1], [2.8, 0.58], [2.7, 0.68], [2.5, 0.68], [2.42, 0.58], [2.42, 0.2], [0, 0.2]], stone);
  RAINBOW.forEach((c, i) => m.add(new THREE.TorusGeometry(0.48 + i * 0.355, 0.2, 10, 48).rotateX(Math.PI / 2).scale(1, 0.55, 1), mat(c, { glow: true, rough: 0.2 }), [0, 0.42, 0]));
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; m.ball(0.17, mat(RAINBOW[i % 6]), [Math.cos(a) * 2.62, 0.72, Math.sin(a) * 2.62]); }
  m.lathe([[0, 0.2], [0.5, 0.2], [0.34, 0.5], [0.26, 1.2], [0.4, 1.5], [1.3, 1.74], [1.36, 1.84], [1.26, 1.88], [0.3, 1.72], [0.2, 2.1], [0.2, 2.6], [0.62, 2.84], [0.66, 2.92], [0.58, 2.95], [0, 2.86]], stone);
  m.add(new THREE.SphereGeometry(1.24, 32, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.08, 1), mat(P.aqua, { glow: true, rough: 0.2 }), [0, 1.82, 0]).ball(0.24, mat(P.yellow, { glow: true }), [0, 3.12, 0]);
  // jets of every colour from the edge into the upper bowl
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, c = Math.cos(a), s = Math.sin(a), at = (r: number, y: number): THREE.Vector3 => new THREE.Vector3(c * r, y, s * r);
    m.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(2.15, 0.5), at(1.95, 1.7), at(1.5, 2.35), at(1.05, 2.2), at(0.85, 1.82)]), 24, 0.07, 8), mat(RAINBOW[i], { glow: true, rough: 0.2 })).ball(0.12, stone, [c * 2.15, 0.56, s * 2.15]);
  }
  return m.g;
}

/** Hangs them into the scene of a model file; where the file is missing, its placeholders stand in for everything. */
export function addPrizes(gltf: { scene: THREE.Object3D } | null, game: 'hospital' | 'park'): void {
  if (gltf) gltf.scene.add(...(game === 'hospital' ? [gumball(), aquarium(), rainbow('rainbow', 1.72, 0.15, 1.5, 0.62), duck('gold_duck', 1)] : [rainbow('rainbow', 3.7, 0.3, 1.5, 1.15), rocket(), colorFountain(), duck('gold_duck', 2)]));
}
