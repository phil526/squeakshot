// Biscuit, the hero: a chibi mouse built from soft round shapes (big head, big ears, shiny eyes, red scarf, a long
// pink tail) holding a chunky toy cork popper. Everything is animated in code: run cycle from the distance covered,
// idle breathing and blinks, ear flop, tail sway, a forward roll, recoil and a hurt squash.

import * as THREE from 'three';
import { toon, outline } from './toon';
import type { GunId } from '../data';

// colours from the Nano Banana concept sheet (0.4.0): soft dove grey, cream belly and muzzle, rose pink ears and paws
export const FUR = 0xa9a9ae;
const BELLY = 0xf3ead8, PINK = 0xf4a3ac, NOSE = 0xf08aa0, EYE = 0x1a1418, SCARF = 0xe5484a, FOOT = 0xf2b0b4;

const sphere = new THREE.SphereGeometry(1, 28, 20);
const smallSphere = new THREE.SphereGeometry(1, 14, 10);

function blob(color: number, s: [number, number, number], p: [number, number, number], geo = sphere): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color));
  m.scale.set(...s); m.position.set(...p);
  m.castShadow = true;
  return m;
}

/** The toy cork popper (teal body, cream barrel, a cork in the end), built into `G`, with `muzzle` at its tip. */
export function makePopper(G: THREE.Group, muzzle: THREE.Object3D): void {
  const gb = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.2, 6, 14), toon(0x5ec9bd)); gb.rotation.x = Math.PI / 2; gb.castShadow = true; G.add(gb);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.24, 16), toon(0xf2e4c4)); barrel.rotation.x = Math.PI / 2; barrel.position.z = 0.24; barrel.castShadow = true; G.add(barrel);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 8, 18), toon(0x5ec9bd)); ring.position.z = 0.36; G.add(ring);
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.052, 0.08, 12), toon(0xc8955a)); cork.rotation.x = Math.PI / 2; cork.position.z = 0.39; G.add(cork);
  const grip = blob(0xf2e4c4, [0.045, 0.1, 0.06], [0, -0.1, -0.05]); grip.rotation.x = 0.35; G.add(grip);
  const dial = blob(0xffffff, [0.035, 0.035, 0.02], [0.085, 0.02, 0], smallSphere); dial.rotation.y = Math.PI / 2; dial.userData.noOutline = true; G.add(dial);
  muzzle.position.set(0, 0, 0.42); G.add(muzzle);
}

export interface MousePose {
  dt: number; speed: number; moving: boolean;
  roll: number;          // 0..1 through a roll, or -1
  hurt: number;          // seconds of hurt flash left
  fired: boolean;        // a shot went this frame
  lean: number;          // sideways lean (-1..1)
  cheer?: boolean;
  twirl?: number;        // 0..1 through a popper twirl (title screen), or -1
  wave?: number;         // 0..1 through a wave hello, or -1
  sniff?: number;        // 0..1 through a sniff, or -1
  dazed?: boolean;       // sat down with stars round his head (lost)
  aimPitch?: number;     // radians up to the target (0.6.0)
  kick?: number;         // how hard the shot that went this frame shoves (gun weight)
  reload?: number;       // 0..1 through a reload, or -1
  swap?: number;         // 0..1 through flipping a new gun into his paws, or -1
}

/** What the game needs from a hero model (the code-made one or the Tripo one). */
export interface Hero { root: THREE.Group; gun: THREE.Group; muzzle: THREE.Object3D; update(p: MousePose): void; /** can sit down dazed (else he tips over) */ sits?: boolean; /** put another gun model in his paws (0.6.0) */ setGun?(id: GunId): void }

export class MouseModel implements Hero {
  root = new THREE.Group();
  private pivot = new THREE.Group();      // turns for the roll, about the middle of the body
  private body = new THREE.Group();       // bob and lean
  private head = new THREE.Group();
  private earL = new THREE.Group(); private earR = new THREE.Group();
  private footL: THREE.Mesh; private footR: THREE.Mesh;
  private armL = new THREE.Group(); private armR = new THREE.Group();
  gun = new THREE.Group();
  muzzle = new THREE.Object3D();
  private eyes: THREE.Mesh[] = [];
  private tail: THREE.Mesh[] = [];
  private mats: THREE.MeshToonMaterial[] = [];
  private phase = 0; private t = 0; private blinkAt = 2; private recoil = 0; private earSwing = 0; private earVel = 0;

  constructor() {
    const R = this.root;
    R.add(this.pivot);
    this.pivot.position.y = 0.5;
    this.pivot.add(this.body);
    this.body.position.y = -0.5;

    // body and belly
    this.body.add(blob(FUR, [0.41, 0.45, 0.38], [0, 0.48, 0]));
    this.body.add(blob(FUR, [0.13, 0.12, 0.14], [-0.17, 0.13, 0.02]), blob(FUR, [0.13, 0.12, 0.14], [0.17, 0.13, 0.02])); // stubby legs
    const belly = blob(BELLY, [0.3, 0.35, 0.2], [0, 0.45, 0.21]); belly.userData.noOutline = true;
    this.body.add(belly);
    // scarf: a ring with a knot and two short tails
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.075, 12, 28), toon(SCARF));
    scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.86; scarf.scale.set(1, 0.95, 1); scarf.castShadow = true;
    this.body.add(scarf);
    const knot = blob(SCARF, [0.09, 0.08, 0.07], [0.16, 0.82, 0.19]); this.body.add(knot);
    const flap = blob(SCARF, [0.065, 0.16, 0.035], [0.15, 0.66, 0.27]); flap.rotation.z = 0.12; this.body.add(flap);
    for (let i = 0; i < 4; i++) { const f = blob(SCARF, [0.011, 0.03, 0.011], [0.12 + i * 0.022, 0.49, 0.275], smallSphere); f.userData.noOutline = true; f.castShadow = false; this.body.add(f); }
    { const d = blob(0xffffff, [0.016, 0.016, 0.008], [0.14, 0.7, 0.305], smallSphere); d.userData.noOutline = true; d.castShadow = false; this.body.add(d); const d2 = blob(0xffffff, [0.016, 0.016, 0.008], [0.165, 0.6, 0.3], smallSphere); d2.userData.noOutline = true; d2.castShadow = false; this.body.add(d2); }
    const spot = (x: number, y: number, z: number) => { const d = blob(0xffffff, [0.022, 0.022, 0.012], [x, y, z], smallSphere); d.userData.noOutline = true; d.castShadow = false; d.lookAt(d.position.clone().multiplyScalar(2).setY(y)); this.body.add(d); };
    spot(-0.12, 0.88, 0.29); spot(0.06, 0.86, 0.31); spot(-0.25, 0.85, 0.14); spot(0.27, 0.87, 0.1);

    // feet
    this.footL = blob(FOOT, [0.11, 0.07, 0.17], [-0.16, 0.06, 0.06]);
    this.footR = blob(FOOT, [0.11, 0.07, 0.17], [0.16, 0.06, 0.06]);
    this.body.add(this.footL, this.footR);

    // head
    const H = this.head; H.position.set(0, 1.14, 0.02); this.body.add(H);
    H.add(blob(FUR, [0.42, 0.36, 0.37], [0, 0, 0]));
    // the fluffy bits from the sheet: a little tuft on top and fur points at the cheeks
    for (const [x, z, r] of [[-0.05, 0.02, 0.35], [0.03, 0.0, -0.1], [0.1, -0.03, -0.45]] as [number, number, number][]) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 8), toon(FUR)); t.position.set(x, 0.36, z); t.rotation.set(-0.2, 0, r); t.castShadow = true; H.add(t); }
    for (const sx of [-1, 1]) for (const [y, r] of [[-0.02, 0.9], [-0.1, 1.2]] as [number, number][]) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 8), toon(FUR)); t.position.set(sx * 0.405, y, 0.06); t.rotation.set(0, 0, -sx * (Math.PI / 2 + (r - 1))); t.castShadow = true; H.add(t); }
    const muzzle = blob(BELLY, [0.2, 0.14, 0.17], [0, -0.07, 0.25]); muzzle.userData.noOutline = true; H.add(muzzle);
    const nose = blob(NOSE, [0.058, 0.048, 0.05], [0, -0.03, 0.415], smallSphere); nose.userData.noOutline = true; H.add(nose);
    const noseShine = blob(0xffffff, [0.016, 0.012, 0.01], [-0.016, -0.012, 0.462], smallSphere); noseShine.userData.noOutline = true; noseShine.castShadow = false; H.add(noseShine);
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.011, 6, 14, Math.PI), toon(0x5a2b2b, { rim: false }));
    smile.position.set(0, -0.12, 0.39); smile.rotation.set(0.25, 0, Math.PI); smile.userData.noOutline = true; H.add(smile);
    for (const sx of [-1, 1]) {
      const brow = blob(0x6a6468, [0.045, 0.011, 0.01], [sx * 0.15, 0.185, 0.335], smallSphere); brow.rotation.z = -sx * 0.2; brow.userData.noOutline = true; brow.castShadow = false; H.add(brow);
      const eye = blob(EYE, [0.092, 0.115, 0.06], [sx * 0.15, 0.04, 0.312]); eye.rotation.y = sx * 0.32; eye.userData.noOutline = true; H.add(eye); this.eyes.push(eye);
      const hi = blob(0xffffff, [0.03, 0.034, 0.012], [sx * 0.15 + 0.025, 0.085, 0.366], smallSphere); hi.userData.noOutline = true; hi.castShadow = false; H.add(hi); this.eyes.push(hi);
      const hi2 = blob(0xffffff, [0.014, 0.014, 0.008], [sx * 0.15 - 0.028, 0.0, 0.368], smallSphere); hi2.userData.noOutline = true; hi2.castShadow = false; H.add(hi2); this.eyes.push(hi2);
      const cheek = blob(PINK, [0.07, 0.042, 0.03], [sx * 0.235, -0.07, 0.25]); cheek.rotation.y = sx * 0.6; cheek.userData.noOutline = true; cheek.castShadow = false; H.add(cheek);
      // ears: a big round outer and a pink inner, on a hinge at the head
      const ear = sx < 0 ? this.earL : this.earR;
      ear.position.set(sx * 0.24, 0.24, -0.04); ear.rotation.z = -sx * 0.32; H.add(ear);
      ear.add(blob(FUR, [0.27, 0.27, 0.07], [sx * 0.09, 0.19, 0]));
      const inner = blob(PINK, [0.2, 0.2, 0.04], [sx * 0.09, 0.19, 0.04]); inner.userData.noOutline = true; ear.add(inner);
      // whiskers
      const pts: number[] = [];
      for (let i = 0; i < 3; i++) { const y = -0.05 - i * 0.03; pts.push(sx * 0.13, y, 0.36, sx * 0.36, y + 0.04 - i * 0.04, 0.32); }
      const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      H.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x4a3428 })));
    }

    // arms reach forward to the popper
    for (const sx of [-1, 1]) {
      const arm = sx < 0 ? this.armL : this.armR;
      arm.position.set(sx * 0.3, 0.74, 0.08); this.body.add(arm);
      const up = blob(FUR, [0.075, 0.075, 0.16], [0, 0, 0.1]); arm.add(up);
      const hand = blob(FOOT, [0.065, 0.06, 0.065], [0, 0, 0.24]); arm.add(hand);
      arm.rotation.y = -sx * 0.45;
    }

    // the cork popper
    const G = this.gun; G.position.set(0, 0.68, 0.36); this.body.add(G);
    makePopper(G, this.muzzle);

    // tail: a chain of shrinking beads that sways and curls
    for (let i = 0; i < 18; i++) {
      const r = 0.052 - i * 0.0017;
      const b = new THREE.Mesh(smallSphere, toon(PINK)); b.scale.setScalar(r); b.castShadow = true; b.userData.noOutline = true;
      this.body.add(b); this.tail.push(b);
    }

    outline(this.body, 0.022);
    R.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshToonMaterial; if (m && m.isMeshToonMaterial && !this.mats.includes(m)) this.mats.push(m); });
    // the hero gets its own copies of its materials, so a hurt flash does not light up shared props
    const own = new Map<THREE.Material, THREE.MeshToonMaterial>();
    R.traverse(o => { const m = o as THREE.Mesh; const mat = m.material as THREE.MeshToonMaterial; if (m.isMesh && mat?.isMeshToonMaterial) { let c = own.get(mat); if (!c) { c = mat.clone(); c.onBeforeCompile = mat.onBeforeCompile; c.customProgramCacheKey = mat.customProgramCacheKey; own.set(mat, c); } m.material = c; } });
    this.mats = [...own.values()];
  }

  update(p: MousePose): void {
    const dt = p.dt; this.t += dt;
    const run = Math.min(1, p.speed / 6);
    this.phase += p.speed * dt * 2.3;
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    const breathe = Math.sin(this.t * 2.6) * 0.015;

    // bob and lean
    const bob = p.moving ? Math.abs(s) * 0.09 * run : 0;
    this.body.position.y = -0.5 + bob;
    this.body.rotation.x = p.moving ? 0.16 * run : 0;
    this.body.rotation.z = -p.lean * 0.16 + (p.moving ? s * 0.05 * run : 0);
    this.body.scale.set(1 - breathe, 1 + breathe * 1.5, 1 - breathe);

    // feet swing
    const stride = p.moving ? 0.2 * run : 0;
    this.footL.position.set(-0.16, 0.06 + Math.max(0, s) * 0.1 * run, 0.06 + s * stride);
    this.footR.position.set(0.16, 0.06 + Math.max(0, -s) * 0.1 * run, 0.06 - s * stride);

    // head sway and ears that lag behind the motion
    this.head.rotation.z = p.moving ? -c * 0.05 * run : Math.sin(this.t * 1.3) * 0.04;
    this.head.rotation.x = p.moving ? -0.1 * run : 0;
    const target = (p.moving ? 0.35 * run : 0) + (p.moving ? Math.abs(c) * 0.12 : 0);
    this.earVel += ((target - this.earSwing) * 60 - this.earVel * 9) * dt; this.earSwing += this.earVel * dt;
    this.earL.rotation.set(-this.earSwing, 0, 0.32 + this.earSwing * 0.3 + Math.sin(this.t * 4.3) * 0.02);
    this.earR.rotation.set(-this.earSwing, 0, -0.32 - this.earSwing * 0.3 - Math.sin(this.t * 3.7) * 0.02);

    // blink
    if (this.t > this.blinkAt) { this.blinkAt = this.t + 2 + Math.random() * 3; }
    const blink = this.blinkAt - this.t < 0.12 ? 0.12 : 1;
    for (const e of this.eyes) e.scale.y = (e.userData.sy ??= e.scale.y) * blink;

    // recoil
    if (p.fired) this.recoil = 1;
    this.recoil = Math.max(0, this.recoil - dt * 9);
    this.gun.position.z = 0.36 - this.recoil * 0.07;
    this.gun.rotation.x = -this.recoil * 0.25;
    this.armL.position.z = this.armR.position.z = 0.08 - this.recoil * 0.05;
    if (p.cheer) { this.gun.rotation.x = -1.2; this.gun.position.y = 0.95; this.body.position.y = -0.5 + Math.abs(Math.sin(this.t * 7)) * 0.25; } else this.gun.position.y = 0.68;

    // tail: from the bottom of the back, up and away, swaying
    const sway = Math.sin(this.t * 3 + this.phase * 0.5) * (0.25 + run * 0.35);
    for (let i = 0; i < this.tail.length; i++) {
      const k = i / (this.tail.length - 1);
      const b = this.tail[i];
      b.position.set(Math.sin(k * 2.2 + this.t * 2.5) * sway * k * 0.5, 0.2 + k * 0.32 + Math.sin(k * 3) * 0.12 - run * k * 0.15, -0.34 - k * 0.62 + run * k * 0.05);
    }

    // roll: tuck and turn once forwards
    if (p.roll >= 0) {
      const e = p.roll;
      this.pivot.rotation.x = e * Math.PI * 2;
      const tuck = Math.sin(e * Math.PI);
      this.pivot.scale.set(1 + tuck * 0.06, 1 - tuck * 0.2, 1 + tuck * 0.06);
    } else { this.pivot.rotation.x = 0; this.pivot.scale.set(1, 1, 1); }

    // hurt: white flash and a squash
    const f = p.hurt > 0 ? (Math.sin(p.hurt * 40) > 0 ? 0.55 : 0.1) : 0;
    for (const m of this.mats) m.emissive.setScalar(f);
    if (p.hurt > 0.25) this.pivot.scale.set(1.12, 0.86, 1.12);
  }
}
