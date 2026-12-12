// The area bosses. Each is one ordinary model about 5 units tall (the game scales its `jelly` group by 1.25 and
// squashes it as it lands, crouches and spits), facing +z, with a footprint about the size of its BossDef.r.
// Sir Wobblesworth lives in critters.ts; the other five are here.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toon, ownToon, outline } from './toon';
import { makeJellyKnight } from './critters';
import type { AreaKey } from '../data';

export interface BossModel { root: THREE.Group; jelly: THREE.Group; mats: THREE.MeshToonMaterial[] }
type V3 = [number, number, number];
const SPH = new THREE.SphereGeometry(1, 22, 16);
const SPH_S = new THREE.SphereGeometry(1, 12, 8);

function put(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, p: V3, s: V3 = [1, 1, 1], r: V3 = [0, 0, 0], ink = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...p); m.scale.set(...s); m.rotation.set(...r);
  m.castShadow = true;
  if (!ink) m.userData.noOutline = true;
  parent.add(m);
  return m;
}

/** Cartoon eyes: white, big pupil, a shine; optional brows angled in a scowl. */
function face(g: THREE.Object3D, y: number, z: number, gap: number, size: number, brow: number | null, pupil = 0x1e1420): void {
  for (const sx of [-1, 1]) {
    put(g, SPH, toon(0xffffff), [sx * gap, y, z], [size * 0.8, size, size * 0.45], [0, sx * 0.3, 0], false);
    put(g, SPH, toon(pupil, { rim: false }), [sx * gap * 0.97, y - size * 0.08, z + size * 0.3], [size * 0.46, size * 0.6, size * 0.3], [0, sx * 0.3, 0], false);
    put(g, SPH_S, toon(0xffffff, { rim: false }), [sx * gap * 0.97 + size * 0.16, y + size * 0.16, z + size * 0.5], [size * 0.15, size * 0.17, size * 0.1], [0, 0, 0], false);
    if (brow !== null) put(g, SPH_S, toon(brow), [sx * gap, y + size * 1.1, z + size * 0.1], [size * 0.85, size * 0.18, size * 0.22], [0, 0, sx * 0.42], false);
  }
}

function crown(parent: THREE.Object3D, p: V3, r: number, gem: number): THREE.Group {
  const c = new THREE.Group(); c.position.set(...p); parent.add(c);
  put(c, new THREE.CylinderGeometry(r, r, r * 0.6, 20, 1, true), toon(0xffc83d, { side: THREE.DoubleSide }), [0, 0, 0]);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    put(c, new THREE.ConeGeometry(r * 0.26, r * 0.75, 6), toon(0xffc83d), [Math.cos(a) * r * 0.95, r * 0.6, Math.sin(a) * r * 0.95]);
    put(c, SPH_S, toon(gem), [Math.cos(a) * r * 1.0, 0, Math.sin(a) * r * 1.0], [r * 0.14, r * 0.14, r * 0.14], [0, 0, 0], false);
  }
  return c;
}

/** GNORMAN: a grumpy garden gnome in a blue coat, a cloud of white beard and a tall red hat. */
function gnome(): BossModel {
  const root = new THREE.Group(), g = new THREE.Group(); root.add(g);
  const coat = ownToon(0x3f7fd8), hat = ownToon(0xe8453c);
  const prof = [0, 0.4, 0.9, 1.4, 1.9, 2.4, 2.7].map(y => new THREE.Vector2(Math.max(0.001, 2.1 - y * 0.36 + (y < 0.2 ? -0.2 : 0)), y));
  prof.unshift(new THREE.Vector2(0.001, 0)); prof.push(new THREE.Vector2(0.001, 2.75));
  put(g, new THREE.LatheGeometry(prof, 36), coat, [0, 0, 0]);
  put(g, new THREE.TorusGeometry(1.72, 0.16, 8, 36), toon(0x6a4020), [0, 1.2, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
  put(g, new THREE.BoxGeometry(0.6, 0.45, 0.2), toon(0xffc83d), [0, 1.2, 1.76]);
  for (const sx of [-1, 1]) {
    put(g, SPH, toon(0x5a3a22), [sx * 0.85, 0.3, 0.9], [0.62, 0.36, 0.9]);
    put(g, new THREE.CylinderGeometry(0.34, 0.44, 1.7, 12), coat, [sx * 1.7, 2.0, 0.35], [1, 1, 1], [0.5, 0, sx * 0.55]);
    put(g, SPH, toon(0xffd2b0), [sx * 2.2, 1.35, 0.85], [0.42, 0.42, 0.42]);
  }
  // head, beard, nose
  put(g, SPH, toon(0xffd2b0), [0, 3.25, 0.1], [1.05, 1.0, 1.0]);
  put(g, SPH, toon(0xfaf6f0), [0, 2.65, 0.55], [1.25, 1.15, 0.85]);
  put(g, SPH, toon(0xfaf6f0), [-0.65, 2.95, 0.65], [0.6, 0.55, 0.5]);
  put(g, SPH, toon(0xfaf6f0), [0.65, 2.95, 0.65], [0.6, 0.55, 0.5]);
  put(g, SPH, toon(0xfaf6f0), [0, 1.85, 0.95], [0.6, 0.55, 0.45]);
  put(g, SPH, toon(0xff8f8f), [0, 3.25, 1.12], [0.34, 0.3, 0.3]);
  put(g, SPH_S, toon(0xffa3a3, { rim: false }), [-0.6, 3.15, 0.85], [0.18, 0.1, 0.08], [0, -0.5, 0], false);
  put(g, SPH_S, toon(0xffa3a3, { rim: false }), [0.6, 3.15, 0.85], [0.18, 0.1, 0.08], [0, 0.5, 0], false);
  put(g, SPH_S, toon(0x6a1a2a), [0, 2.85, 1.22], [0.22, 0.08, 0.06], [0, 0, 0], false);
  face(g, 3.62, 0.88, 0.4, 0.2, 0xfaf6f0);
  // the hat, bent back a little at the tip
  put(g, new THREE.CylinderGeometry(1.1, 1.1, 0.22, 28), hat, [0, 3.85, 0.0]);
  const cone = new THREE.ConeGeometry(1.05, 2.6, 28, 6); cone.translate(0, 1.3, 0);
  const pos = cone.getAttribute('position');
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); pos.setZ(i, pos.getZ(i) - Math.pow(y / 2.6, 2) * 0.9); }
  cone.computeVertexNormals();
  put(g, cone, hat, [0, 3.95, 0.0]);
  outline(g, 0.05);
  return { root, jelly: g, mats: [coat, hat] };
}

/** BARON VON BUNDT: a fluted bundt cake with icing drips, three candles, a monocle and a moustache. */
function bundt(): BossModel {
  const root = new THREE.Group(), g = new THREE.Group(); root.add(g);
  const cake = ownToon(0xc98a4a), icing = ownToon(0xfff6ea);
  put(g, new THREE.CylinderGeometry(3.0, 2.8, 0.22, 40), toon(0xeef4ff), [0, 0.11, 0]).name = 'plate';   // hidden while he rolls (0.7.0)
  // the cake's cross-section, spun round and fluted
  const pts: THREE.Vector2[] = [];
  const outline2: [number, number][] = [[0.75, 0.2], [2.55, 0.2], [2.6, 0.9], [2.45, 1.8], [2.1, 2.55], [1.6, 2.9], [1.1, 2.85], [0.8, 2.6], [0.75, 0.2]];
  for (const [x, y] of outline2) pts.push(new THREE.Vector2(x, y));
  const lg = new THREE.LatheGeometry(pts, 72);
  const p = lg.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); if (r < 1.0) continue;
    const a = Math.atan2(z, x), k = 1 + 0.07 * Math.cos(a * 12) * Math.min(1, (r - 1) / 1.2);
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  lg.computeVertexNormals();
  put(g, lg, cake, [0, 0, 0]);
  // icing ring on top and drips down the flutes
  put(g, new THREE.TorusGeometry(1.45, 0.42, 12, 40), icing, [0, 2.78, 0], [1, 1, 0.55], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) / 12 * Math.PI * 2, len = 0.5 + ((i * 7) % 5) * 0.18;
    put(g, new THREE.CapsuleGeometry(0.17, len, 4, 8), icing, [Math.cos(a) * 2.05, 2.45 - len / 2, Math.sin(a) * 2.05], [1, 1, 1], [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5]);
  }
  // candles with flames, and glacé cherries
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + 0.5;
    put(g, new THREE.CylinderGeometry(0.14, 0.14, 1.1, 10), toon([0xff8fb8, 0x8fd8ff, 0xb8f08f][i]), [Math.cos(a) * 1.35, 3.4, Math.sin(a) * 1.35]);
    put(g, SPH_S, toon(0xffd23f, { emissive: 0xff9a2a, rim: false }), [Math.cos(a) * 1.35, 4.1, Math.sin(a) * 1.35], [0.13, 0.24, 0.13], [0, 0, 0], false);
    put(g, SPH, toon(0xd8162e), [Math.cos(a + 1) * 1.45, 3.05, Math.sin(a + 1) * 1.45], [0.25, 0.25, 0.25]);
  }
  // face on the front of the cake
  face(g, 1.75, 2.38, 0.62, 0.3, 0x5a2a14);
  put(g, new THREE.TorusGeometry(0.33, 0.05, 6, 20), toon(0xffc83d), [0.6, 1.7, 2.6]);
  put(g, new THREE.CylinderGeometry(0.015, 0.015, 0.8, 4), toon(0xffc83d), [0.88, 1.25, 2.55], [1, 1, 1], [0, 0, 0.3], false);
  put(g, new THREE.TorusGeometry(0.42, 0.1, 8, 16, Math.PI), toon(0x5a2a14), [0, 1.12, 2.55], [1, 1, 1], [0, 0, Math.PI]);
  put(g, SPH, toon(0x6a1a2a), [0, 0.8, 2.5], [0.45, 0.16, 0.18], [0, 0, 0], false);
  outline(g, 0.05);
  return { root, jelly: g, mats: [cake, icing] };
}

/** MISTER SPRINGLES: a jack-in-the-box: a red box with gold trim, a coiled spring and a clown head in a jester hat. */
function jack(): BossModel {
  const root = new THREE.Group(), g = new THREE.Group(); root.add(g);
  const box = ownToon(0xe8453c), headM = ownToon(0xfff3e6);
  const S = 3.3;
  put(g, new THREE.BoxGeometry(S, 2.6, S), box, [0, 1.3, 0]);
  const gold = toon(0xffc83d);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(g, new THREE.BoxGeometry(0.28, 2.7, 0.28), gold, [x * S / 2, 1.3, z * S / 2]);
  for (const y of [0.05, 2.6]) for (const [w, d] of [[S + 0.3, 0.28], [0.28, S + 0.3]]) for (const o of [-1, 1]) put(g, new THREE.BoxGeometry(w, 0.24, d), gold, [w > 1 ? 0 : o * S / 2, y, w > 1 ? o * S / 2 : 0]);
  // a big star on the front and a moon on the side
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 0.42 : 0.95; const x = Math.cos(a) * r, y = -Math.sin(a) * r; if (i) star.lineTo(x, y); else star.moveTo(x, y); }
  put(g, new THREE.ExtrudeGeometry(star, { depth: 0.08, bevelEnabled: false }), gold, [0, 1.3, S / 2 + 0.01]);
  put(g, new THREE.CylinderGeometry(0.75, 0.75, 0.08, 24), toon(0x6aa8ff), [S / 2 + 0.03, 1.3, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
  // crank on the side
  put(g, new THREE.CylinderGeometry(0.08, 0.08, 0.6, 8), toon(0x8a8a9a), [-S / 2 - 0.3, 1.5, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
  put(g, new THREE.CylinderGeometry(0.08, 0.08, 0.7, 8), toon(0x8a8a9a), [-S / 2 - 0.6, 1.2, 0]);
  put(g, SPH, toon(0xffc83d), [-S / 2 - 0.6, 0.85, 0], [0.18, 0.18, 0.18]);
  // the open lid flopped back
  put(g, new THREE.BoxGeometry(S + 0.2, 0.18, S + 0.2), box, [0, 3.0 + S / 2 * 0.6, -S / 2 - 0.4], [1, 1, 1], [-1.2, 0, 0]);
  // the spring
  const coil: THREE.Vector3[] = []; for (let i = 0; i <= 120; i++) { const t = i / 120, a = t * Math.PI * 2 * 5; coil.push(new THREE.Vector3(Math.cos(a) * 0.55, 2.55 + t * 1.25, Math.sin(a) * 0.55)); }
  put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 160, 0.1, 6, false), toon(0xc8ccd8), [0, 0, 0]);
  // ruff, head and hat
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; put(g, SPH, toon(i % 2 ? 0xfff6ea : 0xffd23f), [Math.cos(a) * 0.95, 3.85, Math.sin(a) * 0.95], [0.45, 0.22, 0.32], [0, -a, 0]); }
  put(g, SPH, headM, [0, 4.75, 0], [1.05, 1.0, 1.0]);
  put(g, SPH, toon(0xe8162e), [0, 4.7, 1.08], [0.3, 0.3, 0.3]);
  put(g, SPH_S, toon(0xff8fb8, { rim: false }), [-0.62, 4.5, 0.8], [0.2, 0.14, 0.08], [0, -0.6, 0], false);
  put(g, SPH_S, toon(0xff8fb8, { rim: false }), [0.62, 4.5, 0.8], [0.2, 0.14, 0.08], [0, 0.6, 0], false);
  put(g, new THREE.TorusGeometry(0.45, 0.07, 8, 20, Math.PI), toon(0xc8162e), [0, 4.38, 0.95], [1, 1, 1], [0.2, 0, Math.PI]);
  face(g, 5.05, 0.82, 0.36, 0.22, null);
  for (const sx of [-1, 1]) put(g, SPH, toon(0xff8a3c), [sx * 0.95, 4.65, -0.1], [0.4, 0.45, 0.5]);
  for (const sx of [-1, 1]) {
    const c = new THREE.ConeGeometry(0.42, 1.5, 14); c.translate(0, 0.75, 0);
    put(g, c, toon(sx < 0 ? 0x8f6cf0 : 0x4fc17a), [sx * 0.42, 5.45, 0], [1, 1, 1], [0, 0, -sx * 0.75]);
    put(g, SPH, toon(0xffc83d), [sx * 1.45, 6.4, 0], [0.18, 0.18, 0.18]);
  }
  outline(g, 0.05);
  return { root, jelly: g, mats: [box, headM] };
}

/** ADMIRAL QUACKERS: a giant rubber duck in a captain's hat. */
function duck(): BossModel {
  const root = new THREE.Group(), g = new THREE.Group(); root.add(g);
  const yel = ownToon(0xffd23f);
  put(g, SPH, yel, [0, 1.65, -0.2], [2.4, 1.6, 2.7]);
  put(g, SPH, yel, [0, 2.6, -2.4], [0.9, 0.9, 0.7], [0.7, 0, 0]);
  for (const sx of [-1, 1]) put(g, SPH, yel, [sx * 2.1, 1.95, -0.4], [0.5, 0.9, 1.4], [0.3, 0, sx * 0.3]);
  put(g, SPH, yel, [0, 3.95, 1.0], [1.35, 1.3, 1.3]);
  // beak: two flat orange halves, slightly open
  put(g, SPH, toon(0xff9a2a), [0, 3.75, 2.25], [0.85, 0.22, 0.75], [-0.1, 0, 0]);
  put(g, SPH, toon(0xf07c1a), [0, 3.45, 2.1], [0.7, 0.16, 0.6], [0.15, 0, 0]);
  put(g, SPH_S, toon(0xff8fb8, { rim: false }), [-0.95, 3.7, 1.75], [0.24, 0.15, 0.08], [0, -0.6, 0], false);
  put(g, SPH_S, toon(0xff8fb8, { rim: false }), [0.95, 3.7, 1.75], [0.24, 0.15, 0.08], [0, 0.6, 0], false);
  face(g, 4.3, 2.08, 0.5, 0.27, 0x3a2418);
  // the captain's hat
  const navy = toon(0x23336a);
  put(g, new THREE.CylinderGeometry(1.25, 1.25, 0.12, 28), navy, [0, 5.15, 0.9]);
  put(g, new THREE.CylinderGeometry(1.05, 0.95, 0.65, 28), navy, [0, 5.5, 0.9]);
  put(g, new THREE.CylinderGeometry(1.08, 1.08, 0.18, 28), toon(0xfff6ea), [0, 5.85, 0.9]);
  put(g, new THREE.CylinderGeometry(0.9, 0.9, 0.08, 20, 1, false, -Math.PI / 2, Math.PI), toon(0x1e1420), [0, 5.15, 1.35], [1, 1, 0.75], [0.15, 0, 0]);
  put(g, SPH_S, toon(0xffc83d), [0, 5.5, 1.98], [0.22, 0.22, 0.08]);
  put(g, new THREE.TorusGeometry(1.08, 0.06, 6, 28), toon(0xffc83d), [0, 5.22, 0.9], [1, 1, 1], [Math.PI / 2, 0, 0]);
  outline(g, 0.05);
  return { root, jelly: g, mats: [yel] };
}

/** KING DUSTBUNNY: a huge fluffball of dust with long ears, glowing red eyes, buck teeth and a crown. */
function dust(): BossModel {
  const root = new THREE.Group(), g = new THREE.Group(); root.add(g);
  const fur = ownToon(0x9a94a6), furDk = ownToon(0x7a7488);
  put(g, SPH, fur, [0, 2.2, 0], [2.3, 2.1, 2.2]);
  // tufts all over, merged into one mesh
  const tufts: THREE.BufferGeometry[] = [], tuftsDk: THREE.BufferGeometry[] = [];
  let seed = 3; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 70; i++) {
    const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    const nx = s * Math.cos(a), ny = u, nz = s * Math.sin(a);
    if (ny < -0.7) continue;
    if (nz > 0.55 && ny > -0.2 && ny < 0.55) continue;    // keep the face clear
    const k = 0.45 + r() * 0.4;
    const t = SPH_S.clone(); t.scale(k, k * 0.8, k); t.translate(nx * 2.15, 2.2 + ny * 1.95, nz * 2.05);
    (i % 3 ? tufts : tuftsDk).push(t);
  }
  put(g, mergeGeometries(tufts)!, fur, [0, 0, 0]);
  put(g, mergeGeometries(tuftsDk)!, furDk, [0, 0, 0]);
  for (const sx of [-1, 1]) {
    put(g, SPH, fur, [sx * 0.9, 4.9, -0.3], [0.5, 1.5, 0.32], [0, 0, -sx * 0.3]);
    put(g, SPH, toon(0xffb3c8), [sx * 0.94, 4.9, -0.05], [0.28, 1.15, 0.1], [0, 0, -sx * 0.3], false);
    put(g, SPH, furDk, [sx * 1.5, 0.35, 0.9], [0.7, 0.35, 0.8]);
  }
  face(g, 2.75, 1.85, 0.7, 0.36, 0x3a3046, 0xff2a3a);
  for (const sx of [-1, 1]) put(g, SPH_S, toon(0xff5a5a, { emissive: 0xc81e2e, rim: false }), [sx * 0.68, 2.67, 2.03], [0.12, 0.14, 0.06], [0, 0, 0], false);
  put(g, SPH, toon(0xff8fb8), [0, 2.2, 2.2], [0.3, 0.22, 0.2]);
  for (const sx of [-1, 1]) put(g, new THREE.BoxGeometry(0.34, 0.5, 0.14), toon(0xfff6ea), [sx * 0.19, 1.65, 2.12]);
  crown(g, [0, 4.35, 0.1], 0.95, 0x8f4cff);
  outline(g, 0.05);
  return { root, jelly: g, mats: [fur, furDk] };
}

export function makeBoss(k: AreaKey): BossModel {
  switch (k) {
    case 'doorstep': return gnome();
    case 'kitchen': return bundt();
    case 'toys': return jack();
    case 'bath': return duck();
    case 'cellar': return dust();
    default: return makeJellyKnight();
  }
}
