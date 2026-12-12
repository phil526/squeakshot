// The gummy critters, drawn in bulk: each kind is one vertex-coloured mesh (body, eyes, ears, wings all merged)
// shown with instancing, plus an instanced ink outline of its body and a soft blob shadow. Two or three draw calls
// per kind however many are on screen. Sir Wobblesworth, the boss, is one ordinary model.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toon, ownToon, outlineMat, hullGeo, outline, jelly } from './toon';
import { KINDS, type Kind } from '../data';

type V3 = [number, number, number];
const SPH = new THREE.SphereGeometry(1, 22, 16);
const SPH_S = new THREE.SphereGeometry(1, 10, 8);

function part(g: THREE.BufferGeometry, colour: number, p: V3, s: V3, r: V3 = [0, 0, 0]): THREE.BufferGeometry {
  let x = g.index ? g.toNonIndexed() : g.clone();
  x.deleteAttribute('uv');
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
  x.applyMatrix4(m);
  const c = new THREE.Color(colour);
  const n = x.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  x.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return x;
}

/** Two big cute eyes looking forward (+z): white, dark pupil, two shines. Angry adds little brows. */
function eyes(y: number, z: number, gap: number, size: number, angry = false): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    out.push(part(SPH_S, 0xffffff, [sx * gap, y, z], [size * 0.8, size, size * 0.5], [0, sx * 0.3, 0]));
    out.push(part(SPH_S, 0x1e1420, [sx * gap * 0.96, y - size * 0.1, z + size * 0.32], [size * 0.5, size * 0.66, size * 0.3], [0, sx * 0.3, 0]));
    out.push(part(SPH_S, 0xffffff, [sx * gap * 0.96 + size * 0.18, y + size * 0.15, z + size * 0.55], [size * 0.16, size * 0.18, size * 0.1]));
    if (angry) out.push(part(SPH_S, 0x3a2418, [sx * gap, y + size * 1.05, z + size * 0.2], [size * 0.75, size * 0.16, size * 0.2], [0, 0, sx * 0.45]));
  }
  return out;
}

/** Eyes squeezed shut, like > <, for the moment a critter is hit. */
function ouchEyes(y: number, z: number, gap: number, size: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const rod = new THREE.CapsuleGeometry(0.16, 0.9, 2, 6);
  for (const sx of [-1, 1]) {
    for (const up of [1, -1]) out.push(part(rod, 0x1e1420, [sx * gap + sx * size * 0.12, y + up * size * 0.28, z + size * 0.35], [size * 0.55, size * 0.62, size * 0.5], [0, 0, (Math.PI / 2 - up * 0.55) * sx]));
  }
  return out;
}

interface Built { geo: THREE.BufferGeometry; hull: THREE.BufferGeometry; eyes: THREE.BufferGeometry; ouch: THREE.BufferGeometry; eyeY: number }

function build(kind: Kind): Built {
  const K = KINDS[kind];
  const p: THREE.BufferGeometry[] = [];
  const ey: THREE.BufferGeometry[] = [], oy: THREE.BufferGeometry[] = [];
  let eyeY = 0.5;
  const face = (y: number, z: number, gap: number, size: number, angry = false) => { ey.push(...eyes(y, z, gap, size, angry)); oy.push(...ouchEyes(y, z, gap, size)); eyeY = y; };
  let body: THREE.BufferGeometry[] = [];
  switch (kind) {
    case 'gummy': case 'mini': {
      const c = kind === 'mini' ? 0xff5a7a : K.colour, lt = kind === 'mini' ? 0xff9fb3 : 0xffc2d6;
      body = [part(SPH, c, [0, 0.42, 0], [0.5, 0.42, 0.5]), part(SPH_S, c, [-0.26, 0.8, -0.02], [0.13, 0.13, 0.1]), part(SPH_S, c, [0.26, 0.8, -0.02], [0.13, 0.13, 0.1])];
      p.push(...body, part(SPH, lt, [0, 0.32, 0.3], [0.32, 0.24, 0.2]));
      face(0.55, 0.38, 0.17, 0.12);
      p.push(part(SPH_S, 0x6a2236, [0, 0.4, 0.47], [0.07, 0.04, 0.03]));
      p.push(part(SPH_S, 0xff6f9a, [-0.32, 0.43, 0.33], [0.07, 0.04, 0.03], [0, -0.6, 0]), part(SPH_S, 0xff6f9a, [0.32, 0.43, 0.33], [0.07, 0.04, 0.03], [0, 0.6, 0]));
      break;
    }
    case 'buzz': {
      body = [part(SPH, K.colour, [0, 0.45, 0], [0.42, 0.38, 0.46])];
      p.push(...body);
      p.push(part(SPH, 0x5a3a22, [0, 0.45, -0.1], [0.425, 0.385, 0.09]), part(SPH, 0x5a3a22, [0, 0.45, -0.3], [0.33, 0.3, 0.08]));
      p.push(part(SPH_S, 0xffffff, [-0.3, 0.88, -0.05], [0.26, 0.05, 0.15], [0, 0, 0.5]), part(SPH_S, 0xffffff, [0.3, 0.88, -0.05], [0.26, 0.05, 0.15], [0, 0, -0.5]));
      p.push(part(new THREE.ConeGeometry(0.07, 0.18, 8), 0x5a3a22, [0, 0.42, -0.52], [1, 1, 1], [-Math.PI / 2, 0, 0]));
      p.push(part(SPH_S, 0x5a3a22, [-0.12, 0.95, 0.22], [0.05, 0.05, 0.05]), part(SPH_S, 0x5a3a22, [0.12, 0.95, 0.22], [0.05, 0.05, 0.05]));
      face(0.52, 0.36, 0.15, 0.11);
      p.push(part(SPH_S, 0xff8a5c, [0, 0.38, 0.44], [0.05, 0.035, 0.03]));
      break;
    }
    case 'chomper': {
      body = [part(SPH, K.colour, [0, 0.48, 0], [0.62, 0.48, 0.6]), part(SPH_S, K.colour, [-0.24, 0.86, 0.2], [0.17, 0.15, 0.15]), part(SPH_S, K.colour, [0.24, 0.86, 0.2], [0.17, 0.15, 0.15])];
      p.push(...body, part(SPH, 0xc8f5b8, [0, 0.36, 0.32], [0.42, 0.26, 0.28]));
      p.push(part(SPH, 0x6a2236, [0, 0.42, 0.5], [0.4, 0.1, 0.16]), part(SPH_S, 0xff7d9e, [0, 0.38, 0.6], [0.16, 0.05, 0.08]));
      face(0.9, 0.3, 0.24, 0.11);
      break;
    }
    case 'spitter': {
      body = [part(SPH, K.colour, [0, 0.5, 0], [0.5, 0.5, 0.5])];
      p.push(...body);
      p.push(part(new THREE.CylinderGeometry(0.11, 0.15, 0.3, 14), 0xf07c34, [0, 0.42, 0.52], [1, 1, 1], [Math.PI / 2, 0, 0]));
      p.push(part(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 12), 0x5a2414, [0, 0.42, 0.675], [1, 1, 1], [Math.PI / 2, 0, 0]));
      p.push(part(SPH_S, 0x6cc04a, [0.05, 1.05, 0], [0.2, 0.05, 0.1], [0, 0, 0.4]), part(new THREE.CylinderGeometry(0.02, 0.025, 0.14, 6), 0x4a8a2a, [0, 0.98, 0], [1, 1, 1]));
      face(0.7, 0.38, 0.17, 0.11, true);
      break;
    }
    case 'bruiser': {
      body = [part(SPH, K.colour, [0, 1.0, 0], [1.1, 0.95, 1.05])];
      p.push(...body, part(SPH, 0xc8b6ff, [0, 0.8, 0.62], [0.7, 0.55, 0.42]));
      p.push(part(new THREE.ConeGeometry(0.16, 0.42, 12), 0xfff1d6, [-0.5, 1.85, 0.05], [1, 1, 1], [0, 0, 0.35]), part(new THREE.ConeGeometry(0.16, 0.42, 12), 0xfff1d6, [0.5, 1.85, 0.05], [1, 1, 1], [0, 0, -0.35]));
      p.push(part(SPH, 0x4a1e3a, [0, 0.72, 0.98], [0.36, 0.12, 0.1]));
      p.push(part(new THREE.ConeGeometry(0.06, 0.12, 6), 0xffffff, [-0.14, 0.8, 1.04], [1, 1, 1], [Math.PI, 0, 0]), part(new THREE.ConeGeometry(0.06, 0.12, 6), 0xffffff, [0.14, 0.8, 1.04], [1, 1, 1], [Math.PI, 0, 0]));
      face(1.28, 0.8, 0.34, 0.2, true);
      break;
    }
  }
  return { geo: mergeGeometries(p)!, hull: hullGeo(mergeGeometries(body)!), eyes: mergeGeometries(ey)!, ouch: mergeGeometries(oy)!, eyeY };
}

export interface CritterView { kind: Kind; x: number; y: number; z: number; yaw: number; sx: number; sy: number; flash: number; blink?: number }

const MAX = 260;
const dummy = new THREE.Object3D();
const white = new THREE.Color();
const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
const eyeM = new THREE.Matrix4(), sM = new THREE.Matrix4(), tM = new THREE.Matrix4();

export class Critters {
  group = new THREE.Group();
  private meshes = new Map<Kind, { body: THREE.InstancedMesh; ink: THREE.InstancedMesh; eyes: THREE.InstancedMesh; ouch: THREE.InstancedMesh; eyeY: number; n: number; no: number }>();
  private shadows: THREE.InstancedMesh;
  private ns = 0;

  constructor() {
    // the bodies are glossy jelly (a hard candy highlight and a soft glow through the edges); faces are plain toon
    const mat = jelly();
    const faceMat = toon(0xffffff, { vertexColors: true });
    for (const k of Object.keys(KINDS) as Kind[]) {
      const b = build(k);
      const body = new THREE.InstancedMesh(b.geo, mat, MAX);
      body.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3).fill(1), 3);
      body.castShadow = false; body.frustumCulled = false;
      const ink = new THREE.InstancedMesh(b.hull, outlineMat(0.035), MAX); ink.frustumCulled = false;
      const eyes = new THREE.InstancedMesh(b.eyes, faceMat, MAX); eyes.frustumCulled = false;
      const ouch = new THREE.InstancedMesh(b.ouch, faceMat, MAX); ouch.frustumCulled = false;
      body.count = ink.count = eyes.count = ouch.count = 0;
      this.group.add(body, ink, eyes, ouch);
      this.meshes.set(k, { body, ink, eyes, ouch, eyeY: b.eyeY, n: 0, no: 0 });
    }
    // soft contact shadows: a blurred round blob, darkest in the middle
    const sg = new THREE.CircleGeometry(1, 24); sg.rotateX(-Math.PI / 2);
    const sc = document.createElement('canvas'); sc.width = sc.height = 64;
    const g2 = sc.getContext('2d')!, grd = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.75)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g2.fillStyle = grd; g2.fillRect(0, 0, 64, 64);
    const st = new THREE.CanvasTexture(sc);
    this.shadows = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: 0x1d4a1a, alphaMap: st, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), MAX + 40);
    this.shadows.frustumCulled = false; this.shadows.renderOrder = -1;
    this.group.add(this.shadows);
  }

  setShadow(c: number): void { (this.shadows.material as THREE.MeshBasicMaterial).color.setHex(c); }

  begin(): void { for (const m of this.meshes.values()) { m.n = 0; m.no = 0; } this.ns = 0; }

  add(v: CritterView): void {
    const m = this.meshes.get(v.kind)!;
    if (m.n >= MAX) return;
    dummy.position.set(v.x, v.y, v.z);
    dummy.rotation.set(0, v.yaw, 0);
    dummy.scale.set(v.sx, v.sy, v.sx);
    dummy.updateMatrix();
    m.body.setMatrixAt(m.n, dummy.matrix);
    m.ink.setMatrixAt(m.n, dummy.matrix);
    const f = 1 + v.flash * 1.6;
    m.body.setColorAt(m.n, white.setRGB(f, f, f));
    // the face: squeezed shut while it smarts, otherwise open (and now and then a blink)
    if (v.flash > 0.3) { m.ouch.setMatrixAt(m.no++, dummy.matrix); m.eyes.setMatrixAt(m.n, hidden); }
    else {
      const bl = v.blink ?? 1;
      if (bl < 1) { eyeM.makeTranslation(0, m.eyeY, 0).multiply(sM.makeScale(1, bl, 1)).multiply(tM.makeTranslation(0, -m.eyeY, 0)); m.eyes.setMatrixAt(m.n, eyeM.premultiply(dummy.matrix)); }
      else m.eyes.setMatrixAt(m.n, dummy.matrix);
    }
    m.n++;
    this.shadow(v.x, v.z, KINDS[v.kind].r * v.sx * 1.05);
  }

  shadow(x: number, z: number, r: number): void {
    if (this.ns >= this.shadows.instanceMatrix.count) return;
    dummy.position.set(x, 0.03, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(r, 1, r); dummy.updateMatrix();
    this.shadows.setMatrixAt(this.ns++, dummy.matrix);
  }

  end(): void {
    for (const m of this.meshes.values()) {
      m.body.count = m.ink.count = m.eyes.count = m.n; m.ouch.count = m.no;
      m.body.instanceMatrix.needsUpdate = m.ink.instanceMatrix.needsUpdate = m.eyes.instanceMatrix.needsUpdate = m.ouch.instanceMatrix.needsUpdate = true;
      if (m.body.instanceColor) m.body.instanceColor.needsUpdate = true;
    }
    this.shadows.count = this.ns; this.shadows.instanceMatrix.needsUpdate = true;
  }
}

/** Sir Wobblesworth: a tall ridged jelly mould with a cherry and a little gold crown. Model is 5 units tall. */
export function makeJellyKnight(): { root: THREE.Group; jelly: THREE.Group; mats: THREE.MeshToonMaterial[] } {
  const root = new THREE.Group();
  const jelly = new THREE.Group(); root.add(jelly);
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, y = t * 3.6;
    const ridge = 0.12 * Math.max(0, Math.sin(t * Math.PI * 4));
    const r = (2.4 - t * 0.9 + ridge) * (t > 0.92 ? Math.sqrt(Math.max(0, (1 - t) / 0.08)) : 1);
    prof.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  const bodyMat = ownToon(0xff5a7a);
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), bodyMat); body.castShadow = true;
  jelly.add(body);
  const shine = new THREE.Mesh(SPH, toon(0xffd0da, { rim: false })); shine.scale.set(0.18, 0.7, 0.08); shine.position.set(-1.1, 1.9, 1.35); shine.rotation.set(0, -0.7, 0.1); shine.userData.noOutline = true; jelly.add(shine);
  const cream = new THREE.Mesh(SPH, toon(0xfff6ea)); cream.scale.set(0.85, 0.42, 0.85); cream.position.y = 3.65; jelly.add(cream);
  const cherry = new THREE.Mesh(SPH, toon(0xd8162e)); cherry.scale.setScalar(0.42); cherry.position.set(0, 4.3, 0); jelly.add(cherry);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.6, 6), toon(0x4a8a2a)); stem.position.set(0.12, 4.8, 0); stem.rotation.z = -0.3; jelly.add(stem);
  const crown = new THREE.Group(); crown.position.set(-0.55, 3.95, 0.2); crown.rotation.set(0.2, 0, 0.35); jelly.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.22, 16, 1, true), toon(0xffc83d, { side: THREE.DoubleSide })); crown.add(band);
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; const sp = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 6), toon(0xffc83d)); sp.position.set(Math.cos(a) * 0.33, 0.22, Math.sin(a) * 0.33); crown.add(sp); }
  // face
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(SPH, toon(0xffffff)); w.scale.set(0.42, 0.52, 0.25); w.position.set(sx * 0.62, 2.35, 1.72); w.rotation.y = sx * 0.3; w.userData.noOutline = true; jelly.add(w);
    const pu = new THREE.Mesh(SPH, toon(0x1e1420, { rim: false })); pu.scale.set(0.24, 0.32, 0.15); pu.position.set(sx * 0.6, 2.28, 1.9); pu.rotation.y = sx * 0.3; pu.userData.noOutline = true; jelly.add(pu);
    const hi = new THREE.Mesh(SPH_S, toon(0xffffff, { rim: false })); hi.scale.set(0.08, 0.09, 0.05); hi.position.set(sx * 0.6 + 0.09, 2.42, 2.02); hi.userData.noOutline = true; jelly.add(hi);
    const brow = new THREE.Mesh(SPH_S, toon(0x6a1a2a)); brow.scale.set(0.38, 0.08, 0.1); brow.position.set(sx * 0.62, 2.98, 1.62); brow.rotation.z = sx * 0.35; brow.userData.noOutline = true; jelly.add(brow);
  }
  const mouth = new THREE.Mesh(SPH, toon(0x6a1a2a)); mouth.scale.set(0.5, 0.2, 0.2); mouth.position.set(0, 1.6, 1.95); mouth.userData.noOutline = true; jelly.add(mouth);
  const moust = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.09, 8, 16, Math.PI), toon(0xfff6ea)); moust.position.set(0, 1.92, 2.02); moust.rotation.z = Math.PI; jelly.add(moust);
  // 0.7.0: a candy-striped lance for his charge, held at his side (the game lowers it, by name, as he charges)
  const lance = new THREE.Group(); lance.name = 'lance'; lance.position.set(2.05, 1.75, 0.6); lance.rotation.x = -1.1; jelly.add(lance);
  const segs = 6, len = 4.2;
  for (let i = 0; i < segs; i++) {
    const r0 = 0.36 * (1 - i / segs), r1 = 0.36 * (1 - (i + 1) / segs) + 0.012;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len / segs, 14), toon(i % 2 ? 0xffffff : 0xff4f6b)); c.rotation.x = Math.PI / 2; c.position.z = 0.35 + (i + 0.5) * len / segs; lance.add(c);
  }
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.1, 20), toon(0xffc83d)); guard.rotation.x = Math.PI / 2; guard.position.z = 0.3; lance.add(guard);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.8, 10), toon(0x8a5a34)); grip.rotation.x = Math.PI / 2; grip.position.z = -0.1; lance.add(grip);
  lance.traverse(o => { o.userData.noCrack = true; });
  outline(jelly, 0.05);
  const mats = [bodyMat];
  return { root, jelly, mats };
}
