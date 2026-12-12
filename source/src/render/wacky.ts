// Models for the five wacky weapons (0.8.0): the rubber chicken, the boomerang spoon, the whoopee cushion, the
// clockwork mouse and the cheese truck. Each is one merged mesh with its colours baked into the vertices, so a whole
// flock can be drawn as one instanced pool in the house toon look.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type V3 = [number, number, number];
function part(geo: THREE.BufferGeometry, colour: number, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: number | V3 = 1): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
  const out = geo.clone().applyMatrix4(m);
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal') out.deleteAttribute(k);
  const c = new THREE.Color(colour), n = out.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}
const ball = new THREE.SphereGeometry(1, 14, 10);
const cyl = (r0: number, r1: number, h: number, seg = 12) => new THREE.CylinderGeometry(r1, r0, h, seg);
const ALONG: V3 = [Math.PI / 2, 0, 0];

/** A floppy yellow rubber chicken, nose along +Z, about 0.8 long. */
export function chickenGeo(): THREE.BufferGeometry {
  return mergeGeometries([
    part(ball, 0xffd23a, [0, 0, 0], [0, 0, 0], [0.22, 0.2, 0.3]),
    part(cyl(0.07, 0.06, 0.26), 0xffd23a, [0, 0.14, 0.22], [0.9, 0, 0]),
    part(ball, 0xffd23a, [0, 0.26, 0.36], [0, 0, 0], 0.12),
    part(new THREE.ConeGeometry(0.05, 0.16, 8), 0xff9a2a, [0, 0.24, 0.52], [Math.PI / 2, 0, 0]),
    part(ball, 0xe8321e, [0, 0.38, 0.33], [0, 0, 0], 0.05),
    part(ball, 0xe8321e, [0, 0.39, 0.39], [0, 0, 0], 0.045),
    part(ball, 0xe8321e, [0, 0.37, 0.28], [0, 0, 0], 0.04),
    part(ball, 0x2a1a12, [0.08, 0.3, 0.42], [0, 0, 0], 0.025),
    part(ball, 0x2a1a12, [-0.08, 0.3, 0.42], [0, 0, 0], 0.025),
    part(ball, 0xffe27a, [0.2, 0.02, -0.02], [0, 0, 0.5], [0.05, 0.12, 0.18]),
    part(ball, 0xffe27a, [-0.2, 0.02, -0.02], [0, 0, -0.5], [0.05, 0.12, 0.18]),
    part(cyl(0.025, 0.025, 0.24, 6), 0xff9a2a, [0.08, -0.24, -0.06], [0.3, 0, 0]),
    part(cyl(0.025, 0.025, 0.24, 6), 0xff9a2a, [-0.08, -0.24, -0.06], [0.3, 0, 0]),
    part(ball, 0xffd23a, [0, 0.06, -0.3], [0, 0, 0], [0.1, 0.12, 0.08]),
  ])!;
}

/** A wooden spoon lying flat, handle along -Z, bowl at +Z; spins round Y in flight. */
export function spoonGeo(): THREE.BufferGeometry {
  return mergeGeometries([
    part(cyl(0.045, 0.04, 0.8), 0xd9a36a, [0, 0, -0.2], ALONG),
    part(ball, 0xc98f58, [0, 0, 0.32], [0, 0, 0], [0.2, 0.06, 0.26]),
    part(ball, 0xa8743f, [0, 0.03, 0.32], [0, 0, 0], [0.15, 0.04, 0.2]),
    part(new THREE.TorusGeometry(0.05, 0.016, 6, 12), 0xe5484a, [0, 0, -0.5], ALONG),
  ])!;
}

/** A pink whoopee cushion lying on the floor, nozzle at -Z; about 0.9 wide. */
export function cushionGeo(): THREE.BufferGeometry {
  return mergeGeometries([
    part(ball, 0xff7ab0, [0, 0.14, 0], [0, 0, 0], [0.42, 0.15, 0.38]),
    part(ball, 0xffa8cc, [0, 0.27, 0.04], [0, 0, 0], [0.24, 0.05, 0.2]),
    part(cyl(0.09, 0.06, 0.2), 0xff5a96, [0, 0.1, -0.44], ALONG),
    part(new THREE.TorusGeometry(0.065, 0.02, 6, 12), 0xffffff, [0, 0.1, -0.54], [0, 0, 0]),
  ])!;
}

/** A clockwork mouse: grey tin body, round ears, pink nose, a gold key on its back; nose along +Z. */
export function windupGeo(): THREE.BufferGeometry {
  return mergeGeometries([
    part(ball, 0xc8ccd6, [0, 0.22, 0], [0, 0, 0], [0.22, 0.2, 0.32]),
    part(new THREE.ConeGeometry(0.15, 0.3, 12), 0xc8ccd6, [0, 0.2, 0.36], [Math.PI / 2, 0, 0]),
    part(ball, 0xff8fb0, [0, 0.2, 0.52], [0, 0, 0], 0.045),
    part(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 14), 0xb0b6c4, [0.12, 0.38, 0.2], [0, 0, 0.4], [1, 1, 1]),
    part(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 14), 0xb0b6c4, [-0.12, 0.38, 0.2], [0, 0, -0.4], [1, 1, 1]),
    part(new THREE.CylinderGeometry(0.06, 0.06, 0.035, 12), 0xffa8c4, [0.125, 0.385, 0.21], [0, 0, 0.4]),
    part(new THREE.CylinderGeometry(0.06, 0.06, 0.035, 12), 0xffa8c4, [-0.125, 0.385, 0.21], [0, 0, -0.4]),
    part(ball, 0x2a1a12, [0.07, 0.29, 0.38], [0, 0, 0], 0.025),
    part(ball, 0x2a1a12, [-0.07, 0.29, 0.38], [0, 0, 0], 0.025),
    part(cyl(0.02, 0.02, 0.16, 6), 0xf2c84a, [0, 0.47, -0.05]),
    part(new THREE.TorusGeometry(0.06, 0.02, 6, 12), 0xf2c84a, [0.06, 0.57, -0.05], [0, Math.PI / 2, 0]),
    part(new THREE.TorusGeometry(0.06, 0.02, 6, 12), 0xf2c84a, [-0.06, 0.57, -0.05], [0, Math.PI / 2, 0]),
    part(cyl(0.015, 0.01, 0.4, 5), 0xff8fb0, [0, 0.12, -0.42], [Math.PI / 2 + 0.4, 0, 0]),
    part(ball, 0x6a6e7a, [0.12, 0.05, 0.12], [0, 0, 0], [0.04, 0.05, 0.05]),
    part(ball, 0x6a6e7a, [-0.12, 0.05, 0.12], [0, 0, 0], [0.04, 0.05, 0.05]),
    part(ball, 0x6a6e7a, [0.12, 0.05, -0.12], [0, 0, 0], [0.04, 0.05, 0.05]),
    part(ball, 0x6a6e7a, [-0.12, 0.05, -0.12], [0, 0, 0], [0.04, 0.05, 0.05]),
  ])!;
}

/** The giant wind-up cheese truck: a red cab, a holey cheese wedge on the back, big black wheels; front along +Z. */
export function truckGeo(): THREE.BufferGeometry {
  const wedge = new THREE.CylinderGeometry(1, 1, 1.5, 3, 1);   // a three-sided prism = a cheese wedge
  const parts = [
    part(new THREE.BoxGeometry(1.5, 0.35, 3.0), 0x8a5a34, [0, 0.45, -0.1]),
    part(new THREE.BoxGeometry(1.4, 1.0, 0.95), 0xe5484a, [0, 1.05, 1.0]),
    part(new THREE.BoxGeometry(1.2, 0.45, 0.06), 0xbfe8ff, [0, 1.25, 1.48]),
    part(new THREE.BoxGeometry(0.06, 0.4, 0.6), 0xbfe8ff, [0.71, 1.25, 1.0]),
    part(new THREE.BoxGeometry(0.06, 0.4, 0.6), 0xbfe8ff, [-0.71, 1.25, 1.0]),
    part(wedge, 0xffd23a, [0, 1.2, -0.7], [0, 0, Math.PI / 2], [0.85, 1, 1.1]),
    part(ball, 0xf2b42a, [0.76, 1.05, -0.5], [0, 0, 0], [0.04, 0.16, 0.16]),
    part(ball, 0xf2b42a, [-0.76, 1.05, -0.9], [0, 0, 0], [0.04, 0.12, 0.12]),
    part(ball, 0xf2b42a, [0.76, 1.25, -1.2], [0, 0, 0], [0.04, 0.1, 0.1]),
    part(ball, 0xf2b42a, [-0.76, 1.3, -0.3], [0, 0, 0], [0.04, 0.13, 0.13]),
    part(ball, 0xfff4dc, [0.5, 0.95, 1.5], [0, 0, 0], [0.13, 0.13, 0.05]),
    part(ball, 0xfff4dc, [-0.5, 0.95, 1.5], [0, 0, 0], [0.13, 0.13, 0.05]),
    part(cyl(0.05, 0.05, 0.5, 6), 0xf2c84a, [0, 1.9, -0.7]),
    part(new THREE.TorusGeometry(0.22, 0.06, 6, 14), 0xf2c84a, [0.22, 2.25, -0.7], [0, Math.PI / 2, 0]),
    part(new THREE.TorusGeometry(0.22, 0.06, 6, 14), 0xf2c84a, [-0.22, 2.25, -0.7], [0, Math.PI / 2, 0]),
  ];
  for (const x of [0.78, -0.78]) for (const z of [0.95, -1.05]) {
    parts.push(part(cyl(0.38, 0.38, 0.26, 16), 0x2a2420, [x, 0.38, z], [0, 0, Math.PI / 2]));
    parts.push(part(cyl(0.16, 0.16, 0.28, 12), 0xf2f2f2, [x, 0.38, z], [0, 0, Math.PI / 2]));
  }
  return mergeGeometries(parts)!;
}
