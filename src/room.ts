import * as THREE from 'three/webgpu';
import { color, mix, positionWorld, smoothstep } from 'three/tsl';
import { P } from './palette';
import { DOOR, ROOM } from './layout';
import { mergeAll, rbox, rng, roundedSlab, shade, vinyl } from './geo';

const { x0, x1, z0, z1, corridorZ, wallH, lowH, thick } = ROOM;

function add(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, cast = true, receive = true): THREE.Mesh {
  const mesh = shade(new THREE.Mesh(g, m), cast, receive);
  parent.add(mesh);
  return mesh;
}
const at = (g: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry => g.translate(x, y, z);

/** Straight wall between two points on an axis, sunk a little so its lower rounding is hidden. */
function wall(ax: number, az: number, bx: number, bz: number, h: number, t = thick): THREE.BufferGeometry {
  const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
  const len = (alongX ? Math.abs(bx - ax) : Math.abs(bz - az)) + t;
  const g = alongX ? rbox(len, h + 0.3, t, 0.11, 5) : rbox(t, h + 0.3, len, 0.11, 5);
  return at(g, (ax + bx) / 2, -0.3, (az + bz) / 2);
}

function tiles(parent: THREE.Object3D, o: {
  x0: number; x1: number; z0: number; z1: number; size: number; pick: (i: number, j: number, r: () => number) => number; seed: number;
}): void {
  const nx = Math.round((o.x1 - o.x0) / o.size), nz = Math.round((o.z1 - o.z0) / o.size);
  const g = rbox(o.size - 0.035, 0.16, o.size - 0.035, 0.045, 2);
  g.translate(0, -0.16, 0);
  const mesh = new THREE.InstancedMesh(g, vinyl(0xffffff, 0.5), nx * nz);
  const r = rng(o.seed), m = new THREE.Matrix4(), c = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const k = i * nz + j;
    m.makeTranslation(o.x0 + (i + 0.5) * o.size, -r() * 0.012, o.z0 + (j + 0.5) * o.size);
    mesh.setMatrixAt(k, m);
    c.setHex(o.pick(i, j, r)).getHSL(hsl);
    c.setHSL(hsl.h, hsl.s, hsl.l + (r() - 0.5) * 0.022);
    mesh.setColorAt(k, c);
  }
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  parent.add(mesh);
}

export function buildRoom(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'room';

  // ---- floors
  const grout = roundedSlab(x1 - x0 + 0.5, corridorZ - z0 + 0.55, 0.28, -0.05, 0.4, 0.06);
  add(g, at(grout, 0, 0, (corridorZ + z0) / 2 + 0.02), vinyl(P.greyLight, 0.8), false);
  tiles(g, { x0, x1, z0, z1, size: 1, seed: 7, pick: (i, j) => ((i + j) % 2 ? P.white : 0xcfeaf6) });
  tiles(g, { x0, x1, z0: z1, z1: corridorZ, size: 2, seed: 21, pick: (i, j) => ((i + j) % 2 ? P.mint : 0xd6f3ea) });
  // friendly guide line along the corridor
  add(g, at(rbox(x1 - x0 - 0.5, 0.02, 0.16, 0.009, 2), 0, -0.003, 6.62), vinyl(P.yellow, 0.6), false);
  add(g, at(rbox(x1 - x0 - 0.5, 0.02, 0.09, 0.009, 2), 0, -0.003, 6.42), vinyl(P.coral, 0.6), false);

  // ---- walls
  const paint = vinyl(P.cream, 0.82);
  paint.colorNode = mix(color(0xffe9cf), color(P.cream), smoothstep(0.6, 2.4, positionWorld.y));
  const dl = DOOR.x - DOOR.width / 2 - 0.12, dr = DOOR.x + DOOR.width / 2 + 0.12;
  add(g, mergeAll([
    wall(x0, z0, x1, z0, wallH),
    wall(x0, z0, x0, corridorZ, wallH),
    wall(x1, z0 + 0.02, x1, z1, lowH),
    wall(x0 + 0.02, z1, dl - thick / 2, z1, lowH),
    wall(dr + thick / 2, z1, x1, z1, lowH),
  ]), paint);

  // wide soft caps on top of every wall: this is what makes the cut look deliberate
  const cap = (ax: number, az: number, bx: number, bz: number, h: number): THREE.BufferGeometry => {
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az), t = thick + 0.1;
    const len = Math.abs(bx - ax) + Math.abs(bz - az) + t;
    return at(alongX ? rbox(len, 0.13, t, 0.062, 5) : rbox(t, 0.13, len, 0.062, 5), (ax + bx) / 2, h - 0.05, (az + bz) / 2);
  };
  add(g, mergeAll([
    cap(x0, z0, x1, z0, wallH), cap(x0, z0, x0, corridorZ, wallH),
    cap(x1, z0, x1, z1, lowH), cap(x0 + 0.03, z1, dl - 0.15, z1, lowH), cap(dr + 0.15, z1, x1, z1, lowH),
  ]), vinyl(P.white, 0.6));

  // ---- wainscot, rail and skirting on the inner faces
  const inner = thick / 2;
  type Run = { a: number; b: number; axis: 'x' | 'z'; face: number; dir: 1 | -1; h: number };
  const full: Run[] = [
    { a: x0 + inner, b: x1 - inner, axis: 'x', face: z0 + inner, dir: 1, h: 0 },
    { a: z0 + inner, b: z1 - inner, axis: 'z', face: x0 + inner, dir: 1, h: 0 },
    { a: z1 + inner, b: corridorZ + inner, axis: 'z', face: x0 + inner, dir: 1, h: 0 },
  ];
  const low: Run[] = [
    { a: x0 + inner, b: dl, axis: 'x', face: z1 + inner, dir: 1, h: 0 },
    { a: dr, b: x1, axis: 'x', face: z1 + inner, dir: 1, h: 0 },
    { a: x0 + inner, b: dl, axis: 'x', face: z1 - inner, dir: -1, h: 0 },
    { a: dr, b: x1 - inner, axis: 'x', face: z1 - inner, dir: -1, h: 0 },
    { a: z0 + inner, b: z1 - inner, axis: 'z', face: x1 - inner, dir: -1, h: 0 },
    { a: z0, b: z1, axis: 'z', face: x1 + inner, dir: 1, h: 0 },
  ];
  const strip = (r: Run, y: number, h: number, t: number, rad: number): THREE.BufferGeometry => {
    const len = r.b - r.a, mid = (r.a + r.b) / 2, off = r.face + r.dir * (t / 2 - 0.05);
    return r.axis === 'x' ? at(rbox(len, h, t + 0.1, rad, 4), mid, y, off) : at(rbox(t + 0.1, h, len, rad, 4), off, y, mid);
  };
  add(g, mergeAll(full.map((r) => strip(r, -0.1, 1.12, 0.04, 0.02))), vinyl(P.peach, 0.75));
  add(g, mergeAll(full.map((r) => strip(r, 1.0, 0.13, 0.1, 0.06))), vinyl(P.white, 0.6));
  add(g, mergeAll([...full, ...low].map((r) => strip(r, -0.1, 0.32, 0.075, 0.035))), vinyl(P.aqua, 0.65));

  // kerb along the open front and right edge of the corridor
  add(g, mergeAll([
    at(rbox(x1 - x0 + 0.46, 0.3, 0.24, 0.09, 4), 0, -0.2, corridorZ + 0.14),
    at(rbox(0.24, 0.3, 0.8, 0.09, 4), x1 + 0.12, -0.2, corridorZ - 0.15),
  ]), vinyl(P.white, 0.65));
  return g;
}

/** The toy base: sandy plinth, grass, bushes, a tree, stepping stones. */
export function buildGarden(): { group: THREE.Group; sway: THREE.Object3D[] } {
  const g = new THREE.Group();
  g.name = 'garden';
  const sway: THREE.Object3D[] = [];
  const W = 15.7, D = 17.3, cz = 0.1;
  add(g, at(roundedSlab(W, D, 2.2, -0.62, 0.75, 0.2), 0, 0, cz), vinyl(P.sand, 0.8));
  add(g, at(roundedSlab(W - 0.7, D - 0.7, 2, -1.3, 0.35, 0.12), 0, 0, cz), vinyl(P.wood, 0.8));
  const grass = vinyl(P.green, 0.9);
  const n = positionWorld.x.mul(0.9).sin().mul(positionWorld.z.mul(0.75).add(positionWorld.x.mul(0.3)).sin()).mul(0.5).add(0.5);
  grass.colorNode = mix(color(0x7dc279), color(0x6ab16b), n);
  add(g, at(roundedSlab(W + 0.16, D + 0.16, 2.28, -0.14, 0.62, 0.26), 0, 0, cz), grass, false);

  const r = rng(99);
  const inside = (x: number, z: number, m: number): boolean => x > x0 - m && x < x1 + m && z > z0 - m && z < corridorZ + m;
  const spots: [number, number][] = [];
  while (spots.length < 90) {
    const x = (r() - 0.5) * (W - 0.8), z = (r() - 0.5) * (D - 0.8) + cz;
    if (inside(x, z, 0.42) || (x > 5.5 && Math.abs(z - 5) < 1.2)) continue;
    if (Math.hypot(Math.max(Math.abs(x) - W / 2 + 2.2, 0), Math.max(Math.abs(z - cz) - D / 2 + 2.2, 0)) > 1.7) continue;
    spots.push([x, z]);
  }
  // grass tufts: three fat little blades
  const blade = (rot: number, tilt: number, h: number): THREE.BufferGeometry => {
    const b = new THREE.CapsuleGeometry(0.035, h, 3, 6);
    b.scale(1, 1, 0.7); b.translate(0, h / 2, 0); b.rotateZ(tilt); b.rotateY(rot);
    return b;
  };
  const tuftG = mergeAll([blade(0, 0.35, 0.17), blade(2.1, 0.35, 0.2), blade(4.2, 0.3, 0.15), blade(1, 0, 0.23)]);
  const tufts = new THREE.InstancedMesh(tuftG, vinyl(P.greenDark, 0.85), 62);
  tufts.material = vinyl(0x5fb35e, 0.85);
  const flowers = new THREE.InstancedMesh(
    mergeAll([0, 1, 2, 3, 4].map((i) => {
      const s = new THREE.SphereGeometry(0.062, 8, 6); s.scale(1, 0.55, 1);
      return s.translate(Math.cos(i * 1.2566) * 0.07, 0.15, Math.sin(i * 1.2566) * 0.07);
    })), vinyl(0xffffff, 0.7), 28);
  const hearts = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6).translate(0, 0.17, 0), vinyl(P.yellow, 0.7), 28);
  const o = new THREE.Object3D(), c = new THREE.Color(), fl = [P.white, P.pink, P.coral, P.lilac];
  spots.forEach(([x, z], i) => {
    o.position.set(x, -0.15, z); o.rotation.set(0, r() * 6.28, 0); o.scale.setScalar(0.8 + r() * 0.6); o.updateMatrix();
    if (i < 62) tufts.setMatrixAt(i, o.matrix);
    else { flowers.setMatrixAt(i - 62, o.matrix); hearts.setMatrixAt(i - 62, o.matrix); flowers.setColorAt(i - 62, c.setHex(fl[i % 4])); }
  });
  for (const m of [tufts, flowers, hearts]) { m.receiveShadow = true; m.castShadow = m !== hearts; g.add(m); }

  // bushes: clusters of soft blobs, rounder and darker below
  const leaf = vinyl(0xffffff, 0.85);
  leaf.colorNode = mix(color(P.greenDark), color(P.green), smoothstep(-0.15, 0.75, positionWorld.y));
  const blob = (x: number, y: number, z: number, s: number): THREE.BufferGeometry => {
    const b = new THREE.IcosahedronGeometry(s, 4); b.scale(1, 0.88, 1);
    return b.translate(x, y, z);
  };
  const bush = (x: number, z: number, s: number, rot: number): void => {
    const m = add(g, mergeAll([blob(0, 0.36, 0, 0.5), blob(0.46, 0.24, 0.1, 0.36), blob(-0.42, 0.25, 0.12, 0.38), blob(0.05, 0.2, 0.36, 0.33)]), leaf);
    m.position.set(x, -0.18, z); m.scale.setScalar(s); m.rotation.y = rot;
    sway.push(m);
  };
  bush(6.95, -6.7, 0.8, 0.4); bush(6.98, -1.9, 0.66, 1.2); bush(6.95, 1.9, 0.78, 2.4);
  bush(-4.9, 7.95, 0.68, 0.1); bush(1.2, 7.98, 0.58, 3); bush(5.6, 7.9, 0.66, 0.9);

  // tree peeking over the back corner
  const tree = new THREE.Group();
  const trunk = new THREE.CapsuleGeometry(0.24, 2.2, 6, 14); trunk.translate(0, 1.1, 0);
  add(tree, trunk, vinyl(P.wood, 0.8));
  const crown = vinyl(0xffffff, 0.85);
  crown.colorNode = mix(color(0x57ab5f), color(0x9bdc84), smoothstep(2.2, 5, positionWorld.y));
  add(tree, mergeAll([blob(0, 3.3, 0, 1.15), blob(0.75, 2.8, 0.3, 0.8), blob(-0.75, 2.85, 0.2, 0.85), blob(0.1, 4.15, 0, 0.8), blob(0, 2.75, 0.7, 0.75)]), crown);
  tree.position.set(6.95, -0.15, -4.5); tree.scale.setScalar(0.56);
  g.add(tree); sway.push(tree);

  // stepping stones to the corridor entrance
  const stone = vinyl(P.greyLight, 0.8);
  [[6.75, 5.1, 0.42], [7.35, 5.6, 0.3]].forEach(([x, z, s]) => {
    const b = new THREE.SphereGeometry(s, 20, 12); b.scale(1.15, 0.22, 0.9);
    add(g, at(b, x, -0.13, z), stone, false);
  });
  return { group: g, sway };
}
