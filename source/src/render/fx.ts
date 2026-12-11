// Effects: small gold hit stars (Philip's house style: little gold stars, never big white bursts or speed lines),
// candy confetti when a critter pops, soft puffs, expanding rings for slams and blasts, and instanced pools that the
// game fills each frame for bullets and pickups.

import * as THREE from 'three';
import { toon, outlineMat, hullGeo } from './toon';

const dummy = new THREE.Object3D();
const col = new THREE.Color();

/** An instanced mesh refilled from scratch every frame. */
export class Pool {
  mesh: THREE.InstancedMesh;
  private n = 0;
  ink: THREE.InstancedMesh | null = null;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, max: number, parent: THREE.Object3D, ink = 0) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    parent.add(this.mesh);
    if (ink > 0) { this.ink = new THREE.InstancedMesh(hullGeo(geo), outlineMat(ink), max); this.ink.frustumCulled = false; this.ink.count = 0; parent.add(this.ink); }
  }
  begin(): void { this.n = 0; }
  add(x: number, y: number, z: number, s: number | THREE.Vector3, q?: THREE.Quaternion | THREE.Euler, c?: THREE.ColorRepresentation): void {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    dummy.position.set(x, y, z);
    if (q instanceof THREE.Quaternion) dummy.quaternion.copy(q); else if (q) dummy.rotation.copy(q); else dummy.rotation.set(0, 0, 0);
    if (typeof s === 'number') dummy.scale.setScalar(s); else dummy.scale.copy(s);
    dummy.updateMatrix();
    this.mesh.setMatrixAt(this.n, dummy.matrix);
    this.ink?.setMatrixAt(this.n, dummy.matrix);
    if (c !== undefined) this.mesh.setColorAt(this.n, col.set(c));
    this.n++;
  }
  end(): void {
    this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    if (this.ink) { this.ink.count = this.n; this.ink.instanceMatrix.needsUpdate = true; }
  }
}

function starTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const star = (r1: number, r2: number) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? r2 : r1; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } g.closePath(); };
  star(29, 13); g.fillStyle = '#7a4a10'; g.fill();
  star(24, 10.5); g.fillStyle = '#ffcf33'; g.fill();
  star(13, 6); g.fillStyle = '#fff2a8'; g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Star { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; s: number; spin: number }
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; c: number; s: number; rx: number; ry: number }
interface Puff { x: number; y: number; z: number; life: number; max: number; s: number; c: number; rise: number }
interface Ring { m: THREE.Mesh; life: number; max: number; r0: number; r1: number }

export class Fx {
  group = new THREE.Group();
  private stars: Star[] = []; private bits: Bit[] = []; private puffs: Puff[] = []; private rings: Ring[] = [];
  private starPool: Pool; private bitPool: Pool; private puffPool: Pool;
  private ringFree: THREE.Mesh[] = [];
  constructor(scene: THREE.Scene, private camera: THREE.Camera) {
    scene.add(this.group);
    this.starPool = new Pool(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: starTexture(), transparent: true, alphaTest: 0.4, depthWrite: false, fog: false }), 160, this.group);
    this.starPool.mesh.renderOrder = 5;
    const bitMat = toon(0xffffff);
    this.bitPool = new Pool(new THREE.SphereGeometry(1, 6, 5), bitMat, 400, this.group);
    this.bitPool.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3).fill(1), 3);
    this.puffPool = new Pool(new THREE.SphereGeometry(1, 12, 8), toon(0xffffff, { rim: false }), 120, this.group);
    this.puffPool.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(120 * 3).fill(1), 3);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 2; this.group.add(m); this.ringFree.push(m);
    }
  }

  /** A few little gold stars where a shot lands. */
  hitStars(x: number, y: number, z: number, n = 3, big = 1): void {
    for (let i = 0; i < n; i++) {
      if (this.stars.length > 150) this.stars.shift();
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 3;
      this.stars.push({ x, y, z, vx: Math.cos(a) * sp, vy: 1.5 + Math.random() * 3, vz: Math.sin(a) * sp, life: 0, max: 0.28 + Math.random() * 0.14, s: (0.28 + Math.random() * 0.16) * big, spin: (Math.random() - 0.5) * 10 });
    }
  }

  /** Candy confetti in the critter's colour, and a puff. */
  pop(x: number, y: number, z: number, colour: number, size = 1): void {
    const n = Math.round(9 * Math.min(2.2, size));
    for (let i = 0; i < n; i++) {
      if (this.bits.length > 380) this.bits.shift();
      const a = Math.random() * Math.PI * 2, sp = (2 + Math.random() * 4) * Math.sqrt(size);
      this.bits.push({ x, y: y + 0.3, z, vx: Math.cos(a) * sp, vy: 3 + Math.random() * 4, vz: Math.sin(a) * sp, life: 0.6 + Math.random() * 0.5, c: Math.random() < 0.3 ? 0xffffff : colour, s: (0.07 + Math.random() * 0.08) * Math.sqrt(size), rx: Math.random() * 6, ry: Math.random() * 6 });
    }
    this.puff(x, y + 0.3, z, 0.6 * size, 0xfff6ea);
    this.hitStars(x, y + 0.5, z, 2);
  }

  puff(x: number, y: number, z: number, s: number, c = 0xffffff, life = 0.35, rise = 0.6): void {
    if (this.puffs.length > 110) this.puffs.shift();
    this.puffs.push({ x, y, z, life: 0, max: life, s, c, rise });
  }

  ring(x: number, z: number, r0: number, r1: number, colour: number, life = 0.5): void {
    const m = this.ringFree.pop() ?? this.rings.shift()?.m;
    if (!m) return;
    m.visible = true; (m.material as THREE.MeshBasicMaterial).color.set(colour);
    m.position.set(x, 0.06, z);
    this.rings.push({ m, life: 0, max: life, r0, r1 });
  }

  update(dt: number): void {
    const camQ = this.camera.quaternion;
    const sp = this.starPool; sp.begin();
    const e = new THREE.Euler();
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const s = this.stars[i]; s.life += dt;
      if (s.life >= s.max) { this.stars.splice(i, 1); continue; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.vy -= 9 * dt;
      const k = s.life / s.max, sc = s.s * (k < 0.25 ? k / 0.25 : 1 - (k - 0.25) / 0.75 * 0.8);
      const q = camQ.clone().multiply(new THREE.Quaternion().setFromEuler(e.set(0, 0, s.spin * s.life)));
      sp.add(s.x, s.y, s.z, sc, q);
    }
    sp.end();
    const bp = this.bitPool; bp.begin();
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]; b.life -= dt;
      if (b.life <= 0) { this.bits.splice(i, 1); continue; }
      b.vy -= 16 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < b.s) { b.y = b.s; b.vy *= -0.35; b.vx *= 0.6; b.vz *= 0.6; }
      b.rx += dt * 8;
      bp.add(b.x, b.y, b.z, b.s * Math.min(1, b.life * 3), e.set(b.rx, b.ry, 0), b.c);
    }
    bp.end();
    const pp = this.puffPool; pp.begin();
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]; p.life += dt;
      if (p.life >= p.max) { this.puffs.splice(i, 1); continue; }
      const k = p.life / p.max;
      pp.add(p.x, p.y + k * p.rise, p.z, p.s * (0.5 + k * 0.8) * (1 - k * k), undefined, p.c);
    }
    pp.end();
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.life += dt;
      const k = r.life / r.max;
      if (k >= 1) { r.m.visible = false; this.ringFree.push(r.m); this.rings.splice(i, 1); continue; }
      const rr = r.r0 + (r.r1 - r.r0) * (1 - (1 - k) * (1 - k));
      r.m.scale.setScalar(rr);
      (r.m.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    }
  }
}
