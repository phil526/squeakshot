// Biscuit as a real 3D model (0.4.0): made in Tripo from the Nano Banana concept sheet, cut down to ~13.7k triangles
// and rigged in Blender (tools/blender/rig_biscuit.py: hips, spine, head, ears, arms, hands, legs, feet, 4 tail bones).
// No baked clips: every bone is driven in code like the old code-made mouse (run from the distance covered, ear lag,
// tail sway, roll, cheer, recoil, hurt flash). The model is a GLB without pictures plus its colour map as a JPEG,
// both inside the page as data: links (decoded by hand; the picture goes through an <img>). If anything fails to
// load, the game keeps the code-made MouseModel.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toon } from './toon';
import { type Hero, type MousePose } from './mouse';
import { makeGun } from './guns';
import { outline } from './toon';
import type { GunId } from '../data';

const files = import.meta.glob('../../assets/models/biscuit.{glb,jpg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const url = (ext: string) => Object.entries(files).find(([k]) => k.endsWith('.' + ext))?.[1];

async function bytes(u: string): Promise<ArrayBuffer> {
  if (u.startsWith('data:')) {
    const bin = atob(u.slice(u.indexOf(',') + 1));
    const b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return b.buffer;
  }
  const r = await fetch(u);
  if (!r.ok) throw new Error(u + ': ' + r.status);
  return r.arrayBuffer();
}
const image = (u: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });

/** Load the Tripo Biscuit, or null if it is missing or broken. */
export async function loadTripoMouse(): Promise<TripoMouse | null> {
  const g = url('glb'), j = url('jpg');
  if (!g || !j) return null;
  try {
    const [buf, img] = await Promise.all([bytes(g), image(j)]);
    const gltf = await new GLTFLoader().parseAsync(buf, '');
    const tex = new THREE.Texture(img);
    tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
    return new TripoMouse(gltf.scene, tex);
  } catch (e) { console.warn('Tripo Biscuit did not load', e); return null; }
}

/** The ink outline for a skinned mesh: pushed out along the skinned (welded) normal. */
function skinnedOutline(w: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0x3a2418, side: THREE.BackSide });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      mvPosition.xyz += normalize(normalMatrix * objectNormal) * ${w.toFixed(4)};
      gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'sq-skin-outline';
  return m;
}

/** Same vertices, but normals averaged over seam-split copies so the outline hull does not tear at UV seams. */
function weldedNormals(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const c = new THREE.BufferGeometry();
  c.setAttribute('position', g.getAttribute('position'));
  if (g.index) c.setIndex(g.index);
  const w = mergeVertices(c.clone(), 1e-4); w.computeVertexNormals();
  // map each welded normal back to the original vertices by position
  const key = (x: number, y: number, z: number) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
  const wp = w.getAttribute('position'), wn = w.getAttribute('normal');
  const map = new Map<string, number>();
  for (let i = 0; i < wp.count; i++) map.set(key(wp.getX(i), wp.getY(i), wp.getZ(i)), i);
  const p = g.getAttribute('position'), n = new Float32Array(p.count * 3), on = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    const k = map.get(key(p.getX(i), p.getY(i), p.getZ(i)));
    if (k === undefined) { n[i * 3] = on.getX(i); n[i * 3 + 1] = on.getY(i); n[i * 3 + 2] = on.getZ(i); }
    else { n[i * 3] = wn.getX(k); n[i * 3 + 1] = wn.getY(k); n[i * 3 + 2] = wn.getZ(k); }
  }
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) out.setAttribute(name, g.getAttribute(name));
  out.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  out.setIndex(g.index);
  return out;
}

interface Rest { bone: THREE.Bone; q: THREE.Quaternion; parentQ: THREE.Quaternion; head: THREE.Vector3; dir: THREE.Vector3 }

const SIZE = 1.7;   // the model is 1 unit tall; the code-made Biscuit stood about 1.7 with his ears
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), e3 = new THREE.Euler(), va = new THREE.Vector3();

export class TripoMouse implements Hero {
  sits = true;
  root = new THREE.Group();
  private pivot = new THREE.Group();
  private body = new THREE.Group();
  gun = new THREE.Group();
  muzzle = new THREE.Object3D();
  private model: THREE.Object3D;
  private bones = new Map<string, Rest>();
  private mat: THREE.MeshToonMaterial;
  private phase = 0; private t = 0; private recoil = 0; private earSwing = 0; private earVel = 0; private tailT = 0;
  private aim = new THREE.Vector3();
  private gunMats: THREE.MeshToonMaterial[] = [];
  private skin: THREE.SkinnedMesh | null = null; private pawVert = -1;
  private gunAt = new THREE.Vector3(); private grip = new THREE.Vector3();

  constructor(scene: THREE.Object3D, tex: THREE.Texture) {
    this.model = scene;
    this.root.add(this.pivot);
    this.pivot.position.y = 0.5 * SIZE * 0.5;
    this.pivot.add(this.body);
    this.body.position.y = -this.pivot.position.y;
    this.body.add(scene);
    scene.scale.setScalar(SIZE);

    // his own copy of the toon material, so the hurt flash lights only Biscuit
    const base = toon(0xffffff, { map: tex });
    this.mat = base.clone();
    this.mat.onBeforeCompile = base.onBeforeCompile; this.mat.customProgramCacheKey = base.customProgramCacheKey;
    scene.traverse(o => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      this.skin = m;
      m.material = this.mat; m.castShadow = true; m.frustumCulled = false;
      const ol = new THREE.SkinnedMesh(weldedNormals(m.geometry), skinnedOutline(0.022));
      ol.bind(m.skeleton, m.bindMatrix); ol.castShadow = false; ol.frustumCulled = false; ol.userData.outline = true;
      m.parent!.add(ol);
    });

    // rest pose of each bone, in model space, so code can turn bones about the model's own axes
    // (+X = Biscuit's left, +Y up, +Z forwards)
    scene.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(scene.matrixWorld).invert();
    const m4 = new THREE.Matrix4(), tq = new THREE.Quaternion(), tv = new THREE.Vector3(), ts = new THREE.Vector3();
    scene.traverse(o => {
      const b = o as THREE.Bone;
      if (!b.isBone) return;
      m4.multiplyMatrices(inv, b.matrixWorld).decompose(tv, tq, ts);
      const head = tv.clone();
      const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(tq).normalize();
      const pq = new THREE.Quaternion();
      if (b.parent) { m4.multiplyMatrices(inv, b.parent.matrixWorld).decompose(va, pq, ts); }
      this.bones.set(b.name, { bone: b, q: b.quaternion.clone(), parentQ: pq.normalize(), head, dir });
    });

    // the vertex in the middle of his right paw: the popper's grip follows it (the skinned mesh, not the bone,
    // since his stubby arms are partly weighted to the body)
    const hr = this.bones.get('handR');
    if (hr && this.skin) {
      const want = hr.head.clone().addScaledVector(hr.dir, 0.035), pos = this.skin.geometry.getAttribute('position');
      let best = 1e9;
      for (let i = 0; i < pos.count; i++) { const d = va.fromBufferAttribute(pos, i).distanceToSquared(want); if (d < best) { best = d; this.pawVert = i; } }
    }

    // the popper sits against his tummy, under the big head
    this.gun.position.set(0, 0.33 * SIZE, 0.25 * SIZE);
    this.body.add(this.gun);
    this.setGun('cork');
  }

  private hold: 'paw' | 'shoulder' = 'paw';
  private model2: THREE.Group | null = null;
  gunId: GunId = 'cork';
  /** Put another gun in his paws: its own model, its own muzzle (0.6.0). */
  setGun(id: GunId): void {
    this.gunId = id;
    if (this.model2) { this.gun.remove(this.model2); this.model2.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.outline) (m.material as THREE.Material).dispose(); }); }
    const g = makeGun(id);
    outline(g.group, 0.016);
    this.model2 = g.group; this.hold = g.hold;
    // bigger than life, so they read from the camera behind him (like the trailer's chunky guns)
    g.group.scale.setScalar(g.hold === 'shoulder' ? 1.2 : 1.45);
    this.gun.add(g.group);
    this.muzzle = g.muzzle;
    this.gunMats = [];
    g.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.outline && (m.material as THREE.MeshToonMaterial).isMeshToonMaterial) { const b0 = m.material as THREE.MeshToonMaterial, c = b0.clone(); c.onBeforeCompile = b0.onBeforeCompile; c.customProgramCacheKey = b0.customProgramCacheKey; m.material = c; this.gunMats.push(c); } });
  }

  /** Turn bone `name` by `q`, given about the model's axes, on top of its rest pose. */
  private turn(name: string, q: THREE.Quaternion): void {
    const r = this.bones.get(name); if (!r) return;
    // local = P^-1 * Q * P * R  (P = parent's rest rotation in model space)
    qb.copy(r.parentQ).invert().multiply(q).multiply(r.parentQ).multiply(r.q);
    r.bone.quaternion.copy(qb);
  }
  private euler(name: string, x: number, y: number, z: number): void { this.turn(name, qa.setFromEuler(e3.set(x, y, z, 'YXZ'))); }
  /** Point bone `name` at a direction (model space), blended by k. */
  private point(name: string, to: THREE.Vector3, k = 1): void {
    const r = this.bones.get(name); if (!r) return;
    qa.setFromUnitVectors(r.dir, va.copy(to).normalize());
    if (k < 1) qa.slerp(qb.identity(), 1 - k);
    this.turn(name, qa);
  }

  update(p: MousePose): void {
    const dt = p.dt; this.t += dt;
    const run = Math.min(1, p.speed / 6);
    this.phase += p.speed * dt * 2.3;
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    const breathe = Math.sin(this.t * 2.6) * 0.012;
    const mv = p.moving ? run : 0;

    // bob, lean and breathing on the whole body
    this.body.position.y = -this.pivot.position.y + (p.moving ? Math.abs(s) * 0.08 * run : 0);
    this.body.rotation.x = 0.1 * mv;
    this.body.rotation.z = -p.lean * 0.14 + s * 0.05 * mv;
    this.body.scale.set(1 - breathe, 1 + breathe * 1.4, 1 - breathe);

    // legs swing from the hips, feet stay roughly flat
    const sw = 0.75 * mv;
    this.euler('legL', -s * sw, 0, 0); this.euler('legR', s * sw, 0, 0);
    this.euler('footL', s * sw * 0.6 + Math.max(0, s) * 0.3 * mv, 0, 0); this.euler('footR', -s * sw * 0.6 + Math.max(0, -s) * 0.3 * mv, 0, 0);

    // spine and head: lean into the run, look about when idle
    this.euler('spine', 0.08 * mv, -c * 0.06 * mv, 0);
    const idleLook = p.moving ? 0 : Math.sin(this.t * 0.7) * 0.12;
    const sniff = (p.sniff ?? -1) >= 0 ? Math.sin((p.sniff ?? 0) * Math.PI) : 0;
    const hello = (p.wave ?? -1) >= 0 ? Math.sin((p.wave ?? 0) * Math.PI) : 0;
    this.euler('head', -0.06 * mv + (p.cheer ? -0.25 : 0) - sniff * (0.18 + Math.sin(this.t * 38) * 0.05) + hello * 0.08, idleLook, p.moving ? -c * 0.05 * mv : Math.sin(this.t * 1.3) * 0.05 + hello * 0.18);

    // ears lag behind the motion on a spring
    const target = 0.45 * mv + Math.abs(c) * 0.15 * mv + (p.hurt > 0 ? 0.5 : 0) - sniff * 0.35 * (0.5 + 0.5 * Math.sin(this.t * 30)) + (p.dazed ? 0.7 : 0);
    this.earVel += ((target - this.earSwing) * 60 - this.earVel * 9) * dt; this.earSwing += this.earVel * dt;
    this.euler('earL', -this.earSwing, 0, -this.earSwing * 0.35 + Math.sin(this.t * 4.3) * 0.04);
    this.euler('earR', -this.earSwing, 0, this.earSwing * 0.35 - Math.sin(this.t * 3.7) * 0.04);

    // tail: each link swings a little more than the last
    this.tailT += dt * (3 + run * 4);
    for (let i = 0; i < 4; i++) {
      const k = (i + 1) / 4;
      this.euler(`tail${i}`, (i === 0 ? -0.25 * mv : 0) + Math.sin(this.tailT - i * 0.8) * 0.12 * k, Math.sin(this.tailT * 0.8 - i * 0.9) * (0.25 + run * 0.2) * k, 0);
    }

    // recoil (as hard as the gun is heavy), and the arms reach for the gun (or punch the air on a win)
    if (p.fired) this.recoil = Math.max(this.recoil, p.kick ?? 1);
    this.recoil = Math.max(0, this.recoil - dt * (this.recoil > 1 ? 6 : 9));
    const rc = Math.min(1.4, this.recoil);
    const pitch = Math.max(0, Math.min(0.85, p.aimPitch ?? 0));
    const rl = (p.reload ?? -1) >= 0 ? p.reload! : -1, swp = (p.swap ?? -1) >= 0 ? p.swap! : -1;
    // reload: a twirl in the paw (a dip and lift for the big guns); swap: the new gun flips up, growing into his paws
    const rlSpin = rl >= 0 ? (1 - Math.pow(1 - rl, 2.4)) * Math.PI * 2 : 0, rlDip = rl >= 0 ? Math.sin(rl * Math.PI) : 0;
    const swSpin = swp >= 0 ? (1 - Math.pow(1 - swp, 2)) * Math.PI * 2 : 0;
    this.gun.scale.setScalar(swp >= 0 ? 1 - 0.7 * Math.pow(1 - swp, 2) : 1);
    const shoulder = this.hold === 'shoulder';
    if (p.cheer) {
      const hop = Math.abs(Math.sin(this.t * 7));
      this.body.position.y += hop * 0.25;
      this.gun.rotation.set(-1.3, 0, 0);
      this.point('armL', this.aim.set(0.45, 1, 0.1)); this.point('armR', this.aim.set(-0.35, 1, 0.15));
    } else if (p.dazed) {
      // sat on the floor, arms limp, the gun dropped in his lap
      this.gun.rotation.set(0.2, 0.9, 1.4);
      this.point('armR', this.aim.set(-0.45, -1, 0.35)); this.point('armL', this.aim.set(0.45, -1, 0.35));
    } else if (shoulder) {
      // the big guns: held two-handed at his chest, tipped up at the target; a heavy shot rocks him back
      this.gun.rotation.set(-pitch - rc * 0.22 - swSpin + rlDip * 0.7, 0, 0);
      this.body.rotation.x -= rc * 0.09;
      this.point('armR', this.aim.set(-0.25, -0.15 + pitch * 0.7 + rc * 0.15 - rlDip * 0.3, 1));
      this.point('armL', this.aim.set(0.15, -0.05 + pitch * 0.7 + rc * 0.15 + rlDip * 0.5, 1));
    } else {
      // his arms are short, so a paw gun sits in his right paw like a toy pistol, the left paw steadying it
      const tw = (p.twirl ?? -1) >= 0 ? p.twirl! : -1;
      const spin = tw >= 0 ? (1 - Math.pow(1 - tw, 2.2)) * Math.PI * 4 : 0;
      this.gun.rotation.set(-rc * 0.3 - spin - pitch - rlSpin - swSpin, 0.06, 0);
      this.point('armR', this.aim.set(-0.12 - (tw >= 0 ? Math.sin(tw * Math.PI) * 0.25 : 0), -0.3 + pitch * 0.8 + rc * 0.25 - rlDip * 0.25 + (tw >= 0 ? Math.sin(tw * Math.PI) * 0.5 : 0), 1));
      if (hello > 0) this.point('armL', this.aim.set(0.5 + Math.sin(this.t * 14) * 0.35 * hello, 0.3 + hello * 0.9, 0.35));
      else this.point('armL', this.aim.set(0.35 + rlDip * 0.1, -0.3 + pitch * 0.6 + rc * 0.15 + rlDip * 0.35, 1));
    }
    this.euler('handL', 0, 0, 0); this.euler('handR', 0, 0, 0);
    if (shoulder && !p.cheer && !p.dazed) {
      // fixed at the chest on his right, under the big head, pulled back by the kick
      this.gun.position.set(-0.115 * SIZE, 0.31 * SIZE, 0.13 * SIZE - rc * 0.05);
    } else if (this.skin && this.pawVert >= 0) {
      // a paw gun follows the right paw (grip in the paw)
      this.root.updateMatrixWorld(true);
      this.skin.skeleton.update();
      this.skin.getVertexPosition(this.pawVert, this.gunAt);
      this.skin.localToWorld(this.gunAt); this.body.worldToLocal(this.gunAt);
      this.grip.set(0, -0.1, -0.05).multiplyScalar((this.model2?.scale.x ?? 1) * this.gun.scale.x).applyEuler(this.gun.rotation);
      this.gun.position.copy(this.gunAt).sub(this.grip);
      if (!p.cheer) this.gun.position.z -= rc * 0.05;
    }

    // roll: tuck and turn once forwards about the middle of the body
    if (p.roll >= 0) {
      const e = p.roll, tuck = Math.sin(e * Math.PI);
      this.pivot.rotation.x = e * Math.PI * 2;
      this.pivot.scale.set(1 + tuck * 0.06, 1 - tuck * 0.2, 1 + tuck * 0.06);
      this.euler('legL', -1.2 * tuck, 0, 0); this.euler('legR', -1.2 * tuck, 0, 0);
      this.euler('head', 0.4 * tuck, 0, 0);
    } else { this.pivot.rotation.x = 0; this.pivot.scale.set(1, 1, 1); }

    if (p.dazed) {
      this.euler('legL', -1.45, 0.25, 0); this.euler('legR', -1.45, -0.25, 0);
      this.euler('footL', 0.3, 0, 0); this.euler('footR', 0.3, 0, 0);
      this.body.position.y -= 0.17;
      this.body.rotation.set(-0.12, 0, Math.sin(this.t * 2.4) * 0.06);
      this.euler('head', 0.15 + Math.cos(this.t * 2.4) * 0.08, 0, Math.sin(this.t * 2.4) * 0.22);
      this.euler('spine', -0.1, 0, 0);
    }

    // hurt: white flash and a squash
    const f = p.hurt > 0 ? (Math.sin(p.hurt * 40) > 0 ? 0.55 : 0.1) : 0;
    this.mat.emissive.setScalar(f);
    for (const m of this.gunMats) m.emissive.setScalar(f);
    if (p.hurt > 0.25) this.pivot.scale.set(1.12, 0.86, 1.12);
  }
}
