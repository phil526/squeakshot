// Living rooms and light (0.4.0, visual ideas 6 and 7): the little things that move in each area and the light that
// sets its mood. Sun shafts slanting in through windows or between the trees, dust drifting in the light, butterflies
// and bees over the meadow and the doorstep, a ticking kitchen clock, a dripping bath tap and steam, a star nightlight
// and a turning mobile in the toy room, dust round the cellar bulb and light falling down the cellar stairs.
// Everything is made in code and animated through World.anims.

import * as THREE from 'three';
import type { AreaKey } from '../data';
import { type World, ARENA_R, SPH_LO, rng } from './world';
import { toon } from './toon';

type V3 = [number, number, number];
const W = 56, H = 34;

// ------------------------------------------------------------------------------------------------ light shafts

const shaftVert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const shaftFrag = `uniform vec3 col; uniform float op; uniform float t; varying vec2 vUv;
  void main(){
    float along = smoothstep(0.0, 0.15, vUv.y) * mix(0.2, 1.0, vUv.y) * (1.0 - smoothstep(0.93, 1.0, vUv.y) * 0.6);
    float edge = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
    float streak = 0.75 + 0.25 * sin(vUv.x * 23.0 + t * 0.4) * sin(vUv.x * 7.0 - t * 0.25);
    gl_FragColor = vec4(col * op * along * edge * streak, 1.0);
  }`;

/** A soft beam of light from `a` (bright end) to `b`, `w` wide: two crossed planes, added on top of the scene. */
function shaft(w: World, a: V3, b: V3, wd: number, col: number, op: number): void {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const mat = new THREE.ShaderMaterial({ vertexShader: shaftVert, fragmentShader: shaftFrag, uniforms: { col: { value: new THREE.Color(col) }, op: { value: op }, t: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const g = new THREE.Group(); g.userData.keep = true;
  for (let i = 0; i < 2; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(wd, len), mat);
    p.rotation.y = i * Math.PI / 2; p.renderOrder = 3; p.raycast = () => {};
    g.add(p);
  }
  // the plane's +y runs to A (uv.y = 1 at the bright end)
  g.position.copy(A).add(B).multiplyScalar(0.5);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), A.clone().sub(B).normalize());
  w.group.add(g);
  const k = Math.random() * 6;
  w.anims.push(t => { mat.uniforms.t.value = t; mat.uniforms.op.value = op * (0.88 + 0.12 * Math.sin(t * 0.35 + k)); });
}

// ------------------------------------------------------------------------------------------------ dust motes

/** Specks of dust (or pollen) drifting slowly in a box, glinting as they turn. */
function motes(w: World, c: V3, size: V3, col: number, n: number, s = 0.12): void {
  const m = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), n);
  m.frustumCulled = false; m.userData.keep = true; m.renderOrder = 4; w.group.add(m);
  const r = rng(n * 7 + 3), d = new THREE.Object3D();
  const ps = Array.from({ length: n }, () => ({ x: (r() - 0.5) * size[0], y: (r() - 0.5) * size[1], z: (r() - 0.5) * size[2], k: r() * 10, s: s * (0.5 + r()) }));
  w.anims.push(t => {
    ps.forEach((p, i) => {
      const x = c[0] + p.x + Math.sin(t * 0.21 + p.k) * 1.4, y = c[1] + ((p.y + t * 0.25 + size[1] * 0.5) % size[1]) - size[1] * 0.5, z = c[2] + p.z + Math.cos(t * 0.17 + p.k * 1.3) * 1.4;
      d.position.set(x, y, z); d.rotation.set(t + p.k, t * 0.7, 0); d.scale.setScalar(p.s * (0.6 + 0.4 * Math.sin(t * 2 + p.k * 3))); d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
}

// ------------------------------------------------------------------------------------------------ creatures

function wingGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.bezierCurveTo(0.4, 0.9, 1.3, 1.0, 1.2, 0.3); s.bezierCurveTo(1.15, -0.1, 0.9, -0.2, 0.6, -0.15);
  s.bezierCurveTo(0.9, -0.5, 0.7, -0.95, 0.35, -0.8); s.bezierCurveTo(0.15, -0.6, 0.05, -0.3, 0, 0);
  const g = new THREE.ShapeGeometry(s, 10); g.rotateX(-Math.PI / 2);
  return g;
}

/** Butterflies fluttering in lazy loops round the play space. */
function butterflies(w: World, n: number, cols: number[], y: [number, number], r: [number, number]): void {
  const wg = wingGeo(), rr = rng(41 + n);
  for (let i = 0; i < n; i++) {
    const b = new THREE.Group(); b.userData.keep = true; w.group.add(b);
    const mat = toon(cols[i % cols.length], { side: THREE.DoubleSide });
    const L = new THREE.Mesh(wg, mat), R = new THREE.Mesh(wg, mat); R.scale.x = -1;
    const body = new THREE.Mesh(SPH_LO, toon(0x3a2418)); body.scale.set(0.12, 0.12, 0.5);
    b.add(L, R, body); b.scale.setScalar(1.3);
    const a0 = rr() * Math.PI * 2, rad = r[0] + rr() * (r[1] - r[0]), h = y[0] + rr() * (y[1] - y[0]), sp = 0.12 + rr() * 0.1, k = rr() * 9;
    const prev = new THREE.Vector3();
    w.anims.push(t => {
      const a = a0 + t * sp;
      const x = Math.cos(a) * rad + Math.sin(t * 0.9 + k) * 2.5, z = Math.sin(a * 1.3) * rad * 0.8 + Math.cos(t * 0.7 + k) * 2.5, yy = h + Math.sin(t * 2.3 + k) * 0.8;
      prev.copy(b.position); b.position.set(x, yy, z);
      b.rotation.y = Math.atan2(x - prev.x, z - prev.z);
      const f = Math.sin(t * 16 + k) * 0.9;
      L.rotation.z = f; R.rotation.z = -f;
    });
  }
}

/** Round striped bees buzzing in little figure-eights, each round its own flower spot. */
function bees(w: World, n: number, spots: V3[]): void {
  const wingM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide });
  const wingG = new THREE.CircleGeometry(0.35, 12); wingG.scale(1, 0.55, 1);
  for (let i = 0; i < n; i++) {
    const b = new THREE.Group(); b.userData.keep = true; w.group.add(b);
    const body = new THREE.Mesh(SPH_LO, toon(0xffd23f)); body.scale.set(0.42, 0.38, 0.55); b.add(body);
    for (const z of [-0.12, 0.12]) { const s = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.07, 6, 16), toon(0x3a2418)); s.position.z = z; s.scale.set(1.05, 0.95, 1); b.add(s); }
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(SPH_LO, toon(0x1e1420)); e.scale.setScalar(0.07); e.position.set(sx * 0.15, 0.1, 0.5); b.add(e); }
    const wl = new THREE.Mesh(wingG, wingM), wr = new THREE.Mesh(wingG, wingM);
    wl.position.set(-0.22, 0.38, -0.05); wr.position.set(0.22, 0.38, -0.05); b.add(wl, wr);
    const c = spots[i % spots.length], k = i * 2.1;
    const prev = new THREE.Vector3();
    w.anims.push(t => {
      const a = t * 1.4 + k;
      prev.copy(b.position);
      b.position.set(c[0] + Math.sin(a) * 2.2, c[1] + Math.sin(a * 2) * 0.4 + Math.sin(t * 9 + k) * 0.08, c[2] + Math.sin(a * 2) * 1.2);
      b.rotation.y = Math.atan2(b.position.x - prev.x, b.position.z - prev.z);
      const f = Math.sin(t * 60 + k) * 0.7;
      wl.rotation.set(0.4, 0, 0.5 + f); wr.rotation.set(0.4, 0, -0.5 - f);
    });
  }
}

/** Leaves drifting down and spinning, wrapping back to the top. */
function leaves(w: World, n: number, cols: number[]): void {
  const g = new THREE.CircleGeometry(0.5, 7); g.scale(1, 0.55, 1);
  const r = rng(91);
  for (let i = 0; i < n; i++) {
    const l = new THREE.Mesh(g, toon(cols[i % cols.length], { side: THREE.DoubleSide })); l.userData.keep = true; w.group.add(l);
    const x0 = (r() - 0.5) * 70, z0 = (r() - 0.5) * 70, k = r() * 20, sp = 0.8 + r() * 0.6;
    w.anims.push(t => {
      const y = 24 - ((t * sp + k * 3) % 24);
      l.position.set(x0 + Math.sin(t * 0.8 + k) * 3, y, z0 + Math.cos(t * 0.6 + k) * 3);
      l.rotation.set(t * 1.7 + k, t * 1.1, Math.sin(t * 2 + k));
    });
  }
}

// ------------------------------------------------------------------------------------------------ room things

/** A round wall clock whose second hand ticks once a second. */
function clock(w: World, p: V3, ry: number, R: number): void {
  const c = new THREE.Group(); c.position.set(...p); c.rotation.y = ry; c.userData.keep = true; w.group.add(c);
  const face = new THREE.Mesh(new THREE.CircleGeometry(R, 32), toon(0xfffaf0, { rim: false })); c.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, R * 0.1, 10, 40), toon(0xff8f8f)); c.add(rim);
  for (let i = 0; i < 12; i++) { const d = new THREE.Mesh(SPH_LO, toon(0x3a2418, { rim: false })); const a = i / 12 * Math.PI * 2; d.position.set(Math.sin(a) * R * 0.8, Math.cos(a) * R * 0.8, 0.05); d.scale.setScalar(i % 3 ? R * 0.04 : R * 0.08); c.add(d); }
  const hand = (len: number, wd: number, col: number, z: number) => { const h = new THREE.Group(); h.position.z = z; const m = new THREE.Mesh(new THREE.BoxGeometry(wd, len, 0.05), toon(col, { rim: false })); m.position.y = len * 0.4; h.add(m); c.add(h); return h; };
  const hr = hand(R * 0.5, R * 0.09, 0x3a2418, 0.08), mn = hand(R * 0.75, R * 0.06, 0x3a2418, 0.12), sc = hand(R * 0.85, R * 0.025, 0xe5484a, 0.16);
  const pin = new THREE.Mesh(SPH_LO, toon(0xe5484a)); pin.scale.setScalar(R * 0.07); pin.position.z = 0.2; c.add(pin);
  const now = new Date(), base = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  w.anims.push(t => {
    const s = base + t, tick = Math.floor(s) - 1 + Math.min(1, (s % 1) / 0.08);
    sc.rotation.z = -(tick % 60) / 60 * Math.PI * 2;
    mn.rotation.z = -(s / 3600 % 1) * Math.PI * 2;
    hr.rotation.z = -(s / 43200 % 1) * Math.PI * 2;
  });
}

/** A tap that drips: each drop falls, then a little ring spreads where it lands. */
function drips(w: World, from: V3, toY: number, every = 1.7): void {
  const drop = new THREE.Mesh(SPH_LO, new THREE.MeshToonMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.85, emissive: 0x2a5a7a })); drop.scale.set(0.35, 0.5, 0.35); drop.userData.keep = true; w.group.add(drop);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.set(from[0], toY + 0.05, from[2]); ring.userData.keep = true; w.group.add(ring);
  const fall = Math.sqrt(2 * (from[1] - toY) / 30);
  w.anims.push(t => {
    const k = t % every;
    const grow = Math.min(1, k / 0.5);
    drop.scale.set(0.35 * grow, 0.5 * grow, 0.35 * grow);
    const f = k - 0.5;
    if (f < 0) { drop.position.set(...from); drop.visible = true; } else if (f < fall) { drop.position.set(from[0], from[1] - 15 * f * f, from[2]); drop.visible = true; } else drop.visible = false;
    const rk = (f - fall) / 0.6;
    ring.visible = rk > 0 && rk < 1;
    if (ring.visible) { ring.scale.setScalar(0.3 + rk * 2.2); (ring.material as THREE.MeshBasicMaterial).opacity = (1 - rk) * 0.8; }
  });
}

function softTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Wisps of steam rising and swelling over a spot. */
function steam(w: World, c: V3, spread: number, n: number, col = 0xffffff): void {
  const tex = softTex();
  for (let i = 0; i < n; i++) {
    const m = new THREE.SpriteMaterial({ map: tex, color: col, transparent: true, depthWrite: false, opacity: 0 });
    const s = new THREE.Sprite(m); s.userData.keep = true; w.group.add(s);
    const k = i / n * 6, ox = (Math.random() - 0.5) * spread, oz = (Math.random() - 0.5) * spread * 0.6;
    w.anims.push(t => {
      const p = ((t * 0.16 + k / 6) % 1);
      s.position.set(c[0] + ox + Math.sin(t * 0.5 + k) * 1.5 * p, c[1] + p * 12, c[2] + oz);
      s.scale.setScalar(3 + p * 7);
      m.opacity = Math.sin(p * Math.PI) * 0.45;
    });
  }
}

/** A glowing star nightlight on the floor by the wall with its own warm light, and a slow mobile overhead. */
function nightlight(w: World, p: V3): void {
  const g = new THREE.Group(); g.position.set(...p); g.userData.keep = true; w.group.add(g);
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 1.4 : 3; (i ? s.lineTo : s.moveTo).call(s, Math.cos(a) * r, -Math.sin(a) * r); }
  const star = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 1.2, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3, bevelSegments: 3 }), new THREE.MeshBasicMaterial({ color: 0xffe6a0 }));
  star.position.set(0, 4.2, 0); g.add(star);
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2, 1.2, 16), toon(0x9fd0ff)));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), color: 0xffd68a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 }));
  halo.scale.setScalar(16); halo.position.y = 4.4; g.add(halo);
  const light = new THREE.PointLight(0xffc878, 90, 45, 1.6); light.position.set(0, 5, 2); g.add(light);
  w.anims.push(t => { const f = 0.9 + 0.1 * Math.sin(t * 1.3); light.intensity = 90 * f; (halo.material as THREE.SpriteMaterial).opacity = 0.5 * f; star.rotation.z = Math.sin(t * 0.5) * 0.08; });
  // the mobile: a moon and stars on threads, turning slowly over the middle of the room
  const mob = new THREE.Group(); mob.position.set(0, H - 1, 0); mob.userData.keep = true; w.group.add(mob);
  const cols = [0xffd23f, 0xff9ac0, 0x9fd0ff, 0xb8f0a0, 0xc59bff];
  const starG = new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false }); starG.center();
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2, len = 5 + (i % 2) * 3;
    const th = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 4), toon(0xfff6ea)); th.position.set(Math.cos(a) * 6, -len / 2, Math.sin(a) * 6); mob.add(th);
    const st = new THREE.Mesh(starG, toon(cols[i])); st.position.set(Math.cos(a) * 6, -len - 1.5, Math.sin(a) * 6); st.scale.setScalar(0.7); mob.add(st);
  }
  const bar = new THREE.Mesh(new THREE.TorusGeometry(6, 0.18, 6, 32), toon(0xffffff)); bar.rotation.x = Math.PI / 2; mob.add(bar);
  w.anims.push(t => { mob.rotation.y = t * 0.15; mob.children.forEach((c, i) => { if (c.type === 'Mesh' && i % 2) c.rotation.y = t * 0.6 + i; }); });
}

// ------------------------------------------------------------------------------------------------ per area

export function addLife(w: World, k: AreaKey): void {
  const hi = w.quality === 'high';
  switch (k) {
    case 'meadow':
      // late-morning sun slanting between the trees beyond the clearing
      for (const [x, z] of [[-34, -40], [-8, -52], [26, -44], [44, -12]] as [number, number][]) shaft(w, [x + 18, 70, z - 22], [x * 0.6, 0, z * 0.6], 9, 0xfff2c0, 0.16);
      butterflies(w, hi ? 6 : 3, [0xffd23f, 0xff9ac0, 0x9fd0ff, 0xffffff], [1.5, 5], [8, ARENA_R - 4]);
      bees(w, hi ? 4 : 2, [[-24, 4, -12], [20, 3.5, 16], [-10, 3, 26], [26, 4, -20]]);
      motes(w, [0, 5, 0], [70, 10, 70], 0xfff6c0, hi ? 70 : 30, 0.08);
      break;
    case 'doorstep':
      shaft(w, [40, 70, 30], [8, 0, 4], 14, 0xffe0b0, 0.14); shaft(w, [-30, 70, 40], [-16, 0, 10], 10, 0xffe0b0, 0.1);
      butterflies(w, hi ? 4 : 2, [0xffffff, 0xffd23f, 0xc59bff], [1.5, 5], [10, ARENA_R - 4]);
      bees(w, 2, [[-30, 5, -38], [30, 5, -38]]);
      leaves(w, hi ? 14 : 6, [0xe8a03a, 0xd8622a, 0xc8b040]);
      motes(w, [0, 6, 0], [60, 12, 60], 0xfff0d0, hi ? 40 : 20, 0.08);
      break;
    case 'kitchen':
      shaft(w, [W - 1, 21, -8], [16, 0, -2], 16, 0xfff0c8, 0.2);
      motes(w, [W - 20, 12, -6], [36, 20, 18], 0xfff0c8, hi ? 60 : 25);
      clock(w, [-18, 29, -W + 0.4], 0, 3.6);
      break;
    case 'toys':
      shaft(w, [-W + 1, 21, 6], [-16, 0, 10], 15, 0xfff0d8, 0.18);
      motes(w, [-W + 20, 12, 8], [36, 20, 18], 0xfff0d8, hi ? 50 : 20);
      nightlight(w, [ARENA_R + 6, 0, -ARENA_R + 2]);
      break;
    case 'bath':
      shaft(w, [-W + 1, 22, 10], [-18, 0, 14], 12, 0xe0f6ff, 0.2);
      motes(w, [-W + 20, 12, 12], [36, 20, 16], 0xe8faff, hi ? 40 : 18);
      drips(w, [-1.6, 15.6, -W + 5], 11.6, 1.6);
      if (hi) steam(w, [-14, 13, -W + 9], 14, 10);
      { const p = new THREE.PointLight(0x9fe6ff, 70, 50, 1.4); p.position.set(-14, 16, -W + 16); w.group.add(p); w.anims.push(t => { p.intensity = 70 + Math.sin(t * 1.7) * 10; }); }
      break;
    case 'cellar':
      shaft(w, [W - 6, H - 0.5, -W + 6], [W - 16, 0, -W + 30], 10, 0xfff0c8, 0.22);
      motes(w, [0, 18, -2], [30, 22, 30], 0xffe0a0, hi ? 80 : 30, 0.1);
      motes(w, [W - 10, 18, -W + 16], [14, 26, 24], 0xfff0c8, hi ? 30 : 12, 0.1);
      break;
  }
}
