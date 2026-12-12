// A toy model for every gun Biscuit can carry (0.6.0), all built from soft round shapes in the house toon look.
// Each points down +Z with its grip at the origin and an empty `muzzle` at the tip. Paw guns are pistol sized;
// shoulder guns (rocket tube, champagne cannon) are bigger and sit on his right shoulder.

import * as THREE from 'three';
import { toon } from './toon';
import { makePopper } from './mouse';
import type { GunId } from '../data';

const sphere = new THREE.SphereGeometry(1, 16, 12);

function mesh(geo: THREE.BufferGeometry, colour: number, p: [number, number, number] = [0, 0, 0], r: [number, number, number] = [0, 0, 0], s: number | [number, number, number] = 1, ink = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(colour));
  m.position.set(...p); m.rotation.set(...r);
  if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(...s);
  m.castShadow = true;
  if (!ink) m.userData.noOutline = true;
  return m;
}
const tube = (r0: number, r1: number, len: number, seg = 16) => new THREE.CylinderGeometry(r1, r0, len, seg); // r0 at the back, r1 at the front once turned
const ALONG: [number, number, number] = [Math.PI / 2, 0, 0];   // a cylinder turned to lie along +Z

export interface GunModel { group: THREE.Group; muzzle: THREE.Object3D; hold: 'paw' | 'shoulder' }

export function makeGun(id: GunId): GunModel {
  const G = new THREE.Group(), muzzle = new THREE.Object3D();
  let hold: 'paw' | 'shoulder' = 'paw';
  const grip = (c: number) => { const g = mesh(sphere, c, [0, -0.1, -0.05], [0.35, 0, 0], [0.045, 0.1, 0.06]); G.add(g); };
  switch (id) {
    case 'cork': default: makePopper(G, muzzle); return { group: G, muzzle, hold };
    case 'pea': {
      // a long green drinking-straw shooter with a pea pod hopper on top
      G.add(mesh(tube(0.04, 0.035, 0.56), 0x7bd45a, [0, 0, 0.18], ALONG));
      G.add(mesh(new THREE.TorusGeometry(0.042, 0.014, 6, 14), 0xffffff, [0, 0, 0.46]));
      G.add(mesh(new THREE.CapsuleGeometry(0.05, 0.16, 4, 10), 0x5cb83e, [0, 0.07, 0.08], ALONG));
      for (let i = 0; i < 3; i++) G.add(mesh(sphere, 0x9be86a, [0, 0.105, 0.0 + i * 0.075], [0, 0, 0], 0.03, false));
      grip(0xf2e4c4);
      muzzle.position.set(0, 0, 0.48);
      break;
    }
    case 'seed': {
      // a little wooden blunderbuss with a flared bell and a sunflower badge
      G.add(mesh(new THREE.CapsuleGeometry(0.075, 0.14, 4, 12), 0xb07a48, [0, 0, 0.02], ALONG));
      G.add(mesh(tube(0.05, 0.12, 0.26), 0x8a5a34, [0, 0, 0.24], ALONG));
      G.add(mesh(new THREE.TorusGeometry(0.115, 0.018, 6, 18), 0xf2c84a, [0, 0, 0.37]));
      G.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.015, 12), 0xffc83d, [0.08, 0.02, 0.02], [0, 0, Math.PI / 2]));
      G.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 10), 0x5a3a1c, [0.088, 0.02, 0.02], [0, 0, Math.PI / 2], 1, false));
      grip(0x8a5a34);
      muzzle.position.set(0, 0, 0.38);
      break;
    }
    case 'bubble': {
      // a candy-pink wand with a big bubble ring at the end
      G.add(mesh(tube(0.025, 0.02, 0.36), 0xff8fc0, [0, 0.02, 0.14], ALONG));
      G.add(mesh(new THREE.TorusGeometry(0.1, 0.022, 8, 22), 0x8fd8ff, [0, 0.02, 0.4]));
      const film = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), new THREE.MeshBasicMaterial({ color: 0xd8f4ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
      film.position.set(0, 0.02, 0.4); film.userData.noOutline = true; G.add(film);
      G.add(mesh(sphere, 0xffffff, [0, 0.02, -0.04], [0, 0, 0], [0.05, 0.05, 0.05]));
      grip(0xff8fc0);
      muzzle.position.set(0, 0.02, 0.42);
      break;
    }
    case 'chilli': {
      // an orange squirt pistol with a red chilli tank on top
      G.add(mesh(new THREE.CapsuleGeometry(0.075, 0.18, 4, 12), 0xff9a3c, [0, 0, 0.06], ALONG));
      G.add(mesh(tube(0.035, 0.022, 0.16), 0xffe08a, [0, 0, 0.26], ALONG));
      const tank = mesh(new THREE.CapsuleGeometry(0.05, 0.16, 4, 10), 0xe8321e, [0, 0.11, 0.04], [Math.PI / 2 - 0.15, 0, 0]); G.add(tank);
      G.add(mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.07, 6), 0x5cb83e, [0, 0.14, -0.08], [-0.9, 0, 0]));
      grip(0xff9a3c);
      muzzle.position.set(0, 0, 0.35);
      break;
    }
    case 'zap': {
      // a yellow-and-teal toy ray gun: round body, three rings on the barrel, a crackling ball at the tip
      G.add(mesh(sphere, 0xffd84a, [0, 0.01, 0.0], [0, 0, 0], [0.09, 0.08, 0.11]));
      G.add(mesh(tube(0.035, 0.03, 0.24), 0x5ec9bd, [0, 0.01, 0.18], ALONG));
      for (let i = 0; i < 3; i++) G.add(mesh(new THREE.TorusGeometry(0.05 - i * 0.006, 0.014, 6, 14), 0xffd84a, [0, 0.01, 0.12 + i * 0.06]));
      G.add(mesh(sphere, 0xbff6ff, [0, 0.01, 0.32], [0, 0, 0], 0.04, false));
      G.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6), 0x3a2418, [0, 0.11, -0.02]));
      G.add(mesh(sphere, 0xff5a7a, [0, 0.16, -0.02], [0, 0, 0], 0.022, false));
      grip(0x5ec9bd);
      muzzle.position.set(0, 0.01, 0.34);
      break;
    }
    case 'rocket': {
      // a red launcher tube with white stripes, a sherbet rocket peeking out of the front
      hold = 'shoulder';
      G.add(mesh(tube(0.1, 0.1, 0.72), 0xff6b6b, [0, 0, 0.08], ALONG));
      for (const z of [-0.18, 0.08, 0.34]) G.add(mesh(new THREE.TorusGeometry(0.1, 0.018, 6, 20), 0xffffff, [0, 0, z]));
      G.add(mesh(new THREE.ConeGeometry(0.075, 0.14, 12), 0xffd84a, [0, 0, 0.48], [Math.PI / 2, 0, 0]));
      G.add(mesh(new THREE.BoxGeometry(0.035, 0.06, 0.08), 0x3a2418, [0, 0.12, 0.06]));
      G.add(mesh(sphere, 0xf2e4c4, [0, -0.13, 0.1], [0.3, 0, 0], [0.04, 0.09, 0.05]));
      muzzle.position.set(0, 0, 0.56);
      break;
    }
    case 'champ': {
      // a big green champagne bottle on the shoulder: gold foil, a cream label and a cork ready to fly
      hold = 'shoulder';
      G.add(mesh(tube(0.13, 0.13, 0.46), 0x2f7a4a, [0, 0, -0.02], ALONG));
      G.add(mesh(new THREE.SphereGeometry(0.13, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0x2f7a4a, [0, 0, 0.21], [Math.PI / 2, 0, 0]));
      G.add(mesh(tube(0.05, 0.045, 0.2), 0xf2c84a, [0, 0, 0.36], ALONG));
      G.add(mesh(tube(0.132, 0.132, 0.16, 18), 0xfff4dc, [0, 0, -0.04], ALONG));
      G.add(mesh(new THREE.TorusGeometry(0.133, 0.012, 6, 22), 0xe5484a, [0, 0, 0.04]));
      G.add(mesh(tube(0.048, 0.055, 0.08), 0xd9a36a, [0, 0, 0.5], ALONG));
      G.add(mesh(sphere, 0xf2e4c4, [0, -0.15, 0.06], [0.3, 0, 0], [0.04, 0.09, 0.05]));
      muzzle.position.set(0, 0, 0.55);
      break;
    }
    case 'chicken': {
      // a sky-blue launcher tube with a rubber chicken's head and floppy red comb poking out of the front
      G.add(mesh(tube(0.07, 0.08, 0.36), 0x5ab4ff, [0, 0, 0.1], ALONG));
      G.add(mesh(new THREE.TorusGeometry(0.08, 0.018, 6, 18), 0xffffff, [0, 0, 0.28]));
      G.add(mesh(sphere, 0xffd23a, [0, 0.02, 0.33], [0, 0, 0], [0.06, 0.07, 0.06]));
      G.add(mesh(new THREE.ConeGeometry(0.025, 0.07, 8), 0xff9a2a, [0, 0.01, 0.4], [Math.PI / 2, 0, 0]));
      for (let i = 0; i < 3; i++) G.add(mesh(sphere, 0xe8321e, [0, 0.09 + (i === 1 ? 0.012 : 0), 0.3 + i * 0.025], [0, 0, 0], 0.02, false));
      for (const x of [-0.03, 0.03]) G.add(mesh(sphere, 0x2a1a12, [x, 0.04, 0.38], [0, 0, 0], 0.009, false));
      G.add(mesh(sphere, 0xfff4dc, [0, 0, -0.1], [0, 0, 0], [0.075, 0.075, 0.04]));
      grip(0x5ab4ff);
      muzzle.position.set(0, 0.02, 0.42);
      break;
    }
    case 'spoon': {
      // a big wooden spoon held like a club, ready to fling
      G.add(mesh(tube(0.022, 0.018, 0.34), 0xd9a36a, [0, 0, 0.12], ALONG));
      const bowl = mesh(sphere, 0xc98f58, [0, 0.0, 0.36], [0, 0, 0], [0.075, 0.025, 0.11]); G.add(bowl);
      G.add(mesh(sphere, 0xb07a48, [0, 0.012, 0.36], [0, 0, 0], [0.058, 0.016, 0.088], false));
      G.add(mesh(new THREE.TorusGeometry(0.024, 0.008, 6, 12), 0xe5484a, [0, 0, -0.02]));
      grip(0xd9a36a);
      muzzle.position.set(0, 0, 0.42);
      break;
    }
    case 'glass': {
      // a magnifying glass: wooden handle, gold ring, a glinting lens facing forward
      G.add(mesh(tube(0.028, 0.024, 0.2), 0x8a5a34, [0, 0, 0.0], ALONG));
      G.add(mesh(tube(0.03, 0.03, 0.03), 0xf2c84a, [0, 0, 0.11], ALONG));
      G.add(mesh(new THREE.TorusGeometry(0.11, 0.018, 8, 26), 0xf2c84a, [0, 0, 0.24]));
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.105, 24), new THREE.MeshBasicMaterial({ color: 0xcff0ff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
      lens.position.set(0, 0, 0.24); lens.userData.noOutline = true; G.add(lens);
      G.add(mesh(sphere, 0xffffff, [0.04, 0.04, 0.245], [0, 0, 0], [0.025, 0.012, 0.004], false));
      muzzle.position.set(0, 0, 0.26);
      break;
    }
  }
  G.add(muzzle);
  return { group: G, muzzle, hold };
}
