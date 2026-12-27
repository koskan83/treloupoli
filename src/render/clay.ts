import * as THREE from 'three/webgpu';

/** Collects low, soft shapes with vertex colours; `own` marks those that take the colour of the instance. */
export class Clay {
  pos: number[] = []; nor: number[] = []; col: number[] = []; index: number[] = [];
  put(g: THREE.BufferGeometry, colour: number, x: number, y: number, z: number, own = 0): this {
    const o = this.pos.length / 3, p = g.getAttribute('position'), n = g.getAttribute('normal'), c = new THREE.Color(colour);
    for (let i = 0; i < p.count; i++) { this.pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); this.nor.push(n.getX(i), n.getY(i), n.getZ(i)); this.col.push(c.r, c.g, c.b, own); }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.index.push(g.index.getX(i) + o); else for (let i = 0; i < p.count; i++) this.index.push(i + o);
    g.dispose(); return this;
  }
  /** `move` places the finished thing */
  done(move?: THREE.Matrix4): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); if (move) g.applyMatrix4(move);
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4)); g.setIndex(this.index); return g;
  }
}
export const lathe = (rows: [number, number][], n = 10, from = 0, part = Math.PI * 2): THREE.BufferGeometry => new THREE.LatheGeometry(rows.map(([r, y]) => new THREE.Vector2(r, y)), n, from, part);
export const orb = (r: number, n = 8, m = 6): THREE.BufferGeometry => new THREE.SphereGeometry(r, n, m);
