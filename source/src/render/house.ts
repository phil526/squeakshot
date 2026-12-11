// The five house areas, seen from a mouse's height (1 unit is about 7 cm, so a door is 29 units tall and a kitchen
// table top is 11 units up). Each is a ring of play space 30 units across with props to dodge round, a ring of
// clutter just past the edge that marks where Biscuit can't go, and the room beyond. Everything is made in code and
// baked into a few draw calls; glowing things (window panes, flames, the cellar bulb) use plain unlit materials.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { painted } from './paint';
import { toon } from './toon';
import type { AreaKey } from '../data';
import { type World, ARENA_R, SPH, SPH_LO, rng, canvasTex, mesh } from './world';

type V3 = [number, number, number];
type Maker = (g: THREE.Group, r: () => number) => void;

const W = 56, H = 34;           // room half-width and ceiling height

function glow(colour: number, p: V3, s: V3, geo: THREE.BufferGeometry = SPH): THREE.Mesh {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colour }));
  m.position.set(...p); m.scale.set(...s);
  return m;
}
const flat = (m: THREE.Mesh): THREE.Mesh => { m.userData.noOutline = true; m.castShadow = false; return m; };
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, n = 20) => new THREE.CylinderGeometry(rt, rb, h, n);

// ------------------------------------------------------------------------------------------------ textures

function tiles(a: string, b: string, grout: string, n = 2, rep = 13): THREE.CanvasTexture {
  return canvasTex(256, 256, g => {
    const s = 256 / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? b : a; g.fillRect(i * s, j * s, s, s); }
    g.strokeStyle = grout; g.lineWidth = 4;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, 256); g.moveTo(0, i * s); g.lineTo(256, i * s); g.stroke(); }
  }, rep);
}

function planks(base: string, dark: string, rep: number): THREE.CanvasTexture {
  const r = rng(5);
  return canvasTex(256, 256, g => {
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.06})`; g.fillRect(0, i * 64, 256, 64);
      g.strokeStyle = dark; g.lineWidth = 3; g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke();
      const cut = r() * 256; g.beginPath(); g.moveTo(cut, i * 64); g.lineTo(cut, i * 64 + 64); g.stroke();
      g.strokeStyle = 'rgba(90,50,20,0.18)'; g.lineWidth = 1.5;
      for (let k = 0; k < 5; k++) { const y = i * 64 + 8 + r() * 48; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + r() * 6 - 3, 170, y + r() * 6 - 3, 256, y); g.stroke(); }
    }
  }, rep);
}

function wallpaper(base: string, ink: string, kind: 'dots' | 'stars' | 'stripes' | 'tilesTop' | 'bricks' | 'stone', rep: [number, number]): THREE.CanvasTexture {
  const r = rng(9);
  const t = canvasTex(256, 256, g => {
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    g.fillStyle = ink; g.strokeStyle = ink;
    if (kind === 'dots') for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.beginPath(); g.arc(x * 32 + (y % 2) * 16 + 8, y * 32 + 16, 4, 0, 7); g.fill(); }
    if (kind === 'stripes') for (let x = 0; x < 256; x += 32) g.fillRect(x, 0, 12, 256);
    if (kind === 'stars') for (let i = 0; i < 14; i++) {
      const cx = r() * 256, cy = r() * 256, R = 6 + r() * 8;
      g.beginPath(); for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 - Math.PI / 2, rr = k % 2 ? R * 0.45 : R; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.fill();
    }
    if (kind === 'tilesTop') {   // white tiles on the lower half, paint above
      g.fillStyle = '#f6fbff'; g.fillRect(0, 128, 256, 128);
      g.strokeStyle = '#bcd6e0'; g.lineWidth = 3;
      for (let y = 128; y <= 256; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
      for (let x = 0; x <= 256; x += 32) { g.beginPath(); g.moveTo(x, 128); g.lineTo(x, 256); g.stroke(); }
      g.fillStyle = '#7fd6f2'; g.fillRect(0, 122, 256, 10);
    }
    if (kind === 'bricks' || kind === 'stone') {
      const bh = kind === 'bricks' ? 16 : 32, bw = kind === 'bricks' ? 48 : 64;
      for (let y = 0; y < 256; y += bh) for (let x = -bw; x < 256; x += bw) {
        const ox = (y / bh) % 2 ? bw / 2 : 0;
        g.fillStyle = `rgba(0,0,0,${r() * 0.16})`; g.fillRect(x + ox + 2, y + 2, bw - 4, bh - 4);
      }
      g.strokeStyle = ink; g.lineWidth = kind === 'bricks' ? 3 : 4;
      for (let y = 0; y <= 256; y += bh) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); for (let x = 0; x < 256 + bw; x += bw) { const ox = (y / bh) % 2 ? bw / 2 : 0; g.beginPath(); g.moveTo(x + ox, y); g.lineTo(x + ox, y + bh); g.stroke(); } }
    }
  }, 1);
  t.repeat.set(...rep);
  return t;
}

function concrete(): THREE.CanvasTexture {
  const r = rng(3);
  return canvasTex(512, 512, g => {
    g.fillStyle = '#8f8b94'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '60,55,70' : '170,165,175'},${0.08 + r() * 0.12})`; g.beginPath(); g.ellipse(r() * 512, r() * 512, 20 + r() * 70, 14 + r() * 50, r() * 3, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(50,45,55,0.5)'; g.lineWidth = 2;
    for (let i = 0; i < 6; i++) { let x = r() * 512, y = r() * 512; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 60; y += (r() - 0.5) * 60; g.lineTo(x, y); } g.stroke(); }
    g.strokeStyle = 'rgba(60,55,65,0.35)'; g.lineWidth = 3;
    for (let x = 0; x <= 512; x += 256) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.moveTo(0, x); g.lineTo(512, x); g.stroke(); }
  }, 6);
}

function paving(): THREE.CanvasTexture {
  const r = rng(4);
  return canvasTex(256, 256, g => {
    g.fillStyle = '#9a8f80'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      const v = 200 + Math.floor(r() * 30);
      g.fillStyle = `rgb(${v},${v - 8},${v - 22})`; g.fillRect(x * 128 + 4, y * 128 + 4, 120, 120);
      for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(80,70,60,${r() * 0.15})`; g.fillRect(x * 128 + 4 + r() * 116, y * 128 + 4 + r() * 116, 3, 3); }
    }
  }, 9);
}

function grassTex(rep: number): THREE.CanvasTexture {
  const r = rng(11);
  return canvasTex(256, 256, g => {
    g.fillStyle = '#6cc04a'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 400; i++) { g.fillStyle = r() > 0.5 ? 'rgba(160,230,100,0.45)' : 'rgba(60,140,45,0.4)'; g.fillRect(r() * 256, r() * 256, 2, 5); }
  }, rep);
}

// ------------------------------------------------------------------------------------------------ shared pieces

function texPlane(G: THREE.Group, w: number, h: number, tex: THREE.Texture, p: V3, r: V3, colour = 0xffffff): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), toon(colour, { map: tex, rim: false }));
  m.position.set(...p); m.rotation.set(...r); m.receiveShadow = true; m.userData.noOutline = true;
  G.add(m);
  return m;
}

/** A square room: floor, four walls with a skirting board, and a ceiling. */
function room(G: THREE.Group, floor: THREE.Texture, wall: THREE.Texture, skirting: number, ceiling: number): void {
  texPlane(G, W * 2, W * 2, floor, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  const walls: [V3, number][] = [[[0, H / 2, -W], 0], [[0, H / 2, W], Math.PI], [[-W, H / 2, 0], Math.PI / 2], [[W, H / 2, 0], -Math.PI / 2]];
  for (const [p, ry] of walls) {
    texPlane(G, W * 2, H, wall, p, [0, ry, 0]);
    const sk = mesh(box(W * 2, 2.2, 0.8), skirting, [0, 1.1, 0]);
    sk.position.set(p[0] * 0.993, 1.1, p[2] * 0.993); sk.rotation.y = ry; G.add(sk);
  }
  const c = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, W * 2), new THREE.MeshBasicMaterial({ color: ceiling }));
  c.rotation.x = Math.PI / 2; c.position.y = H; G.add(c);
}

/** A window on a wall: a bright sky in the panes, a white frame, a sill and two curtains. */
function windowOn(G: THREE.Group, p: V3, ry: number, w: number, h: number, curtain: number | null, sky = 0xcdeeff): void {
  const win = new THREE.Group(); win.position.set(...p); win.rotation.y = ry; G.add(win);
  win.add(glow(sky, [0, 0, 0.1], [w, h, 1], new THREE.PlaneGeometry(1, 1)));
  for (const x of [-w / 2, 0, w / 2]) win.add(mesh(box(0.8, h + 0.8, 0.8), 0xffffff, [x, 0, 0.4]));
  for (const y of [-h / 2, 0, h / 2]) win.add(mesh(box(w + 0.8, 0.8, 0.8), 0xffffff, [0, y, 0.4]));
  win.add(mesh(box(w + 3, 0.8, 2.4), 0xffffff, [0, -h / 2 - 0.4, 1.1]));
  if (curtain !== null) for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) win.add(mesh(cyl(0.9, 1.2, h + 4, 10), curtain, [sx * (w / 2 + 1.2 + i * 1.3), 0, 1.4]));
    win.add(mesh(cyl(0.25, 0.25, w + 12, 8), 0xb08850, [0, h / 2 + 2.6, 1.4], [1, 1, 1], [0, 0, Math.PI / 2]));
  }
}

/** Clutter round the edge of the play space, from a list of little prop makers. */
function ringOf(w: World, makers: Maker[], n: number, seed: number, r0 = ARENA_R + 2.2, r1 = ARENA_R + 7, skip?: (a: number) => boolean): void {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = (i + r() * 0.5) / n * Math.PI * 2;
    if (skip && skip(a)) continue;
    const d = r0 + r() * (r1 - r0);
    const g = new THREE.Group(); g.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); g.rotation.y = r() * Math.PI * 2;
    const s = 0.8 + r() * 0.5; g.scale.setScalar(s);
    makers[Math.floor(r() * makers.length)](g, r);
    w.group.add(g);
  }
}

/** Instanced bits scattered over the floor (cereal hoops, leaves, crumbs): one draw call. */
function sprinkle(w: World, geo: THREE.BufferGeometry, colours: number[], n: number, seed: number, rmax = ARENA_R, flatOn = true, size: [number, number] = [0.8, 1.4], lift = 0.06): void {
  const r = rng(seed);
  const im = new THREE.InstancedMesh(geo, toon(0xffffff, { rim: false }), n);
  const d = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * rmax;
    d.position.set(Math.cos(a) * rr, lift, Math.sin(a) * rr);
    d.rotation.order = 'YXZ';
    d.rotation.set(flatOn ? -Math.PI / 2 + (r() - 0.5) * 0.25 : 0, r() * 6, 0);
    d.scale.setScalar(size[0] + r() * (size[1] - size[0])); d.updateMatrix();
    im.setMatrixAt(i, d.matrix); im.setColorAt(i, c.setHex(colours[Math.floor(r() * colours.length)]));
  }
  im.receiveShadow = true;
  w.group.add(im);
}

// little props used in more than one room
const tin: Maker = (g, r) => { const c = [0xe8453c, 0x4f8fe0, 0x5cbf6a, 0xffc83d][Math.floor(r() * 4)]; g.add(mesh(cyl(1.4, 1.4, 3.6, 20), 0xd8dce4, [0, 1.8, 0])); g.add(mesh(cyl(1.42, 1.42, 2.2, 20), c, [0, 1.8, 0])); };
const jar: Maker = (g, r) => { const c = [0xd8233e, 0xff9a2a, 0x8f4cff][Math.floor(r() * 3)]; g.add(mesh(cyl(1.3, 1.3, 3.2, 20), c, [0, 1.6, 0])); g.add(mesh(cyl(1.4, 1.4, 0.6, 20), 0xfff6ea, [0, 3.4, 0])); };
const books: Maker = (g, r) => { let y = 0; for (let i = 0; i < 2 + Math.floor(r() * 3); i++) { const h = 0.8 + r() * 0.6; g.add(mesh(box(5 + r() * 2, h, 3.5 + r()), [0xe8453c, 0x4f8fe0, 0x5cbf6a, 0xffc83d, 0x8f6cf0][Math.floor(r() * 5)], [r() - 0.5, y + h / 2, r() - 0.5], [1, 1, 1], [0, (r() - 0.5) * 0.6, 0])); y += h; } };
const cardboard: Maker = (g, r) => { const w = 5 + r() * 3, h = 4 + r() * 3; g.add(mesh(box(w, h, w * 0.8), 0xc89a62, [0, h / 2, 0])); g.add(flat(mesh(box(w + 0.05, 0.05, 1.4), 0xe6d3a6, [0, h + 0.02, 0]))); };
const ballProp: Maker = (g, r) => { const c = [0xe8453c, 0x4f8fe0, 0xffc83d, 0x5cbf6a][Math.floor(r() * 4)]; const s = 1.5 + r() * 1.2; g.add(mesh(SPH, c, [0, s, 0], [s, s, s])); g.add(mesh(new THREE.TorusGeometry(s * 1.0, s * 0.18, 8, 24), 0xffffff, [0, s, 0], [1, 1, 0.5], [0.4, 0, 0])); };
const bottle: Maker = (g, r) => { const c = [0x4fc1b0, 0xff8fb8, 0x8fd8ff, 0xffd23f][Math.floor(r() * 4)]; g.add(mesh(cyl(1.1, 1.2, 5, 18), c, [0, 2.5, 0])); g.add(mesh(cyl(0.6, 1.1, 1, 18), c, [0, 5.5, 0])); g.add(mesh(cyl(0.55, 0.55, 1, 14), 0xffffff, [0, 6.4, 0])); };

// ------------------------------------------------------------------------------------------------ FRONT DOORSTEP

function doorstep(w: World): void {
  const G = w.group, q = w.quality;
  w.setEnv({ bg: 0xa8d8f8, fog: [0xffe8d0, 80, 280], hemi: [0xfff0dc, 0x8ab05a, 1.1], sun: [0xffe2b8, 2.2], sunAt: [18, 24, 6], shadow: true });
  w.sky([0x4a9ae8, 0xa8d8f8, 0xffe4c4], 12);
  // lawn everywhere, a paved yard in front of the house
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(260, 64), toon(0xa8dc88, { map: painted('grass', grassTex(40), 1.2), rim: false }));
  lawn.rotation.x = -Math.PI / 2; lawn.receiveShadow = true; lawn.userData.noOutline = true; G.add(lawn);
  texPlane(G, 84, 92, painted('paving', paving(), 0.5), [0, 0.02, -4], [-Math.PI / 2, 0, 0]);
  // the front of the house: brick wall, door, steps, windows with flower boxes
  texPlane(G, 260, 120, painted('bricks', wallpaper('#c8654a', '#f0dcc8', 'bricks', [14, 8]), 0.5), [0, 60, -48], [0, 0, 0]);
  const door = new THREE.Group(); door.position.set(0, 0, -47.6); G.add(door);
  door.add(mesh(box(19, 36, 1.2), 0xffffff, [0, 18, 0.2]));
  door.add(mesh(box(14, 29, 1.2), 0x2f8f8a, [0, 17, 0.8]));
  for (const [x, y, ww, hh] of [[-3.4, 24, 5, 9], [3.4, 24, 5, 9], [-3.4, 10, 5, 9], [3.4, 10, 5, 9]]) door.add(mesh(box(ww, hh, 0.5), 0x3aa59f, [x, y, 1.5]));
  door.add(mesh(box(5, 1.2, 0.6), 0xd8a83a, [0, 17.5, 1.6]));
  door.add(mesh(new THREE.TorusGeometry(1.0, 0.22, 8, 18), 0xd8a83a, [0, 27.5, 1.7]));
  door.add(mesh(SPH, 0xd8a83a, [5, 16, 1.9], [0.6, 0.6, 0.6]));
  door.add(glow(0xffe8a8, [0, 33.6, 0.9], [6, 3, 1], new THREE.CircleGeometry(1, 20, 0, Math.PI)));
  door.add(mesh(box(22, 2, 8), 0xd8d2c8, [0, 1, 4]));
  door.add(mesh(box(26, 1, 12), 0xc8c0b4, [0, 0.5, 6]));
  // porch lantern
  door.add(mesh(box(2.4, 3.4, 2.4), 0x2a2a2a, [12, 22, 1.5]));
  door.add(glow(0xffd88a, [12, 22, 1.6], [1.0, 1.4, 1.0]));
  for (const sx of [-1, 1]) {
    windowOn(G, [sx * 34, 22, -47.4], 0, 18, 16, null, 0xbfe2f6);
    const fb = mesh(box(20, 3, 3.5), 0x6a4020, [sx * 34, 12.5, -45.5]); G.add(fb);
    for (let i = 0; i < 7; i++) G.add(mesh(SPH, [0xff5a8a, 0xffc83d, 0xffffff, 0xc77dff][i % 4], [sx * 34 - 8 + i * 2.6, 14.8, -45.3], [1.1, 0.9, 1.1]));
    // bay trees in pots beside the door
    const pot = new THREE.Group(); pot.position.set(sx * 14, 0, -40); G.add(pot);
    pot.add(mesh(cyl(2.6, 2.0, 4.4, 20), 0xc8653a, [0, 2.2, 0]));
    pot.add(mesh(cyl(0.3, 0.4, 8, 8), 0x7a4a2a, [0, 7, 0]));
    pot.add(mesh(SPH, 0x3f8a3a, [0, 13, 0], [4, 4, 4]));
  }
  // a coir doormat on the paving
  const mat = canvasTex(256, 160, g => { g.fillStyle = '#c8955a'; g.fillRect(0, 0, 256, 160); g.strokeStyle = '#8a5a2a'; g.lineWidth = 10; g.strokeRect(10, 10, 236, 140); g.fillStyle = '#6a3a1a'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.fillText('HELLO', 128, 96); }, 1);
  texPlane(G, 12, 7.5, mat, [0, 0.05, -31.5], [-Math.PI / 2, 0, 0]);

  // --- in the play space
  // wellies
  const welly = new THREE.Group(); welly.position.set(-12, 0, -10); welly.rotation.y = 0.4; G.add(welly);
  for (const sx of [-1, 1]) { welly.add(mesh(cyl(1.25, 1.35, 6.5, 18), 0xffc83d, [sx * 1.5, 3.25, 0])); welly.add(mesh(SPH, 0xffc83d, [sx * 1.5, 0.9, 1.2], [1.35, 0.9, 2.2])); welly.add(mesh(cyl(1.32, 1.32, 0.6, 18), 0x2a2a2a, [sx * 1.5, 0.3, 0.4])); }
  w.block(-12, -10, 3);
  // milk bottles
  for (const [x, z] of [[11, -15], [13.2, -14], [12, -12.6]] as const) { G.add(mesh(cyl(0.9, 1.0, 3.6, 18), 0xffffff, [x, 1.8, z])); G.add(mesh(cyl(0.55, 0.9, 0.9, 18), 0xffffff, [x, 4.05, z])); G.add(mesh(cyl(0.6, 0.6, 0.35, 14), 0xc8ccd8, [x, 4.6, z])); }
  w.block(12, -14, 2.4);
  // a parcel
  const parcel = new THREE.Group(); parcel.position.set(16, 0, 7); parcel.rotation.y = 0.5; G.add(parcel);
  parcel.add(mesh(box(6.5, 4.6, 5.4), 0xc89a62, [0, 2.3, 0])); parcel.add(flat(mesh(box(6.55, 4.65, 1.2), 0xe6d3a6, [0, 2.3, 0])));
  w.block(16, 7, 3.6);
  // watering can
  const can = new THREE.Group(); can.position.set(-17, 0, 8); can.rotation.y = -0.6; G.add(can);
  can.add(mesh(cyl(2.0, 2.2, 4, 22), 0x4fb06a, [0, 2, 0]));
  can.add(mesh(cyl(0.3, 0.45, 5, 10), 0x4fb06a, [2.8, 3.6, 0], [1, 1, 1], [0, 0, -0.9]));
  can.add(mesh(cyl(0.7, 0.3, 0.6, 14), 0x3f8f5a, [4.8, 5.2, 0], [1, 1, 1], [0, 0, -0.9]));
  can.add(mesh(new THREE.TorusGeometry(1.6, 0.25, 8, 20, Math.PI), 0x3f8f5a, [0, 4, 0], [1, 1, 1], [0, Math.PI / 2, 0]));
  w.block(-17, 8, 2.6);
  // flower pots
  const potF = (x: number, z: number, c: number) => {
    G.add(mesh(new THREE.LatheGeometry([new THREE.Vector2(0.001, 0), new THREE.Vector2(1.8, 0), new THREE.Vector2(2.4, 3.2), new THREE.Vector2(2.7, 3.4), new THREE.Vector2(2.7, 4.0), new THREE.Vector2(0.001, 3.8)], 24), 0xc8653a, [x, 0, z]));
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; G.add(mesh(cyl(0.12, 0.12, 3, 6), 0x4fa83a, [x + Math.cos(a) * 0.8, 5.3, z + Math.sin(a) * 0.8])); G.add(mesh(SPH, c, [x + Math.cos(a) * 1.0, 7, z + Math.sin(a) * 1.0], [0.8, 0.6, 0.8])); }
    w.block(x, z, 2.7);
  };
  potF(-6, 17, 0xff5a8a); potF(22, -6, 0xffc83d); potF(-22, -12, 0xc77dff);
  // a little stone gnome: a hint of who is coming
  const gn = new THREE.Group(); gn.position.set(5, 0, -19); gn.rotation.y = -0.3; G.add(gn);
  gn.add(mesh(cyl(0.8, 1.1, 2.2, 14), 0x5a8ad8, [0, 1.1, 0])); gn.add(mesh(SPH, 0xffd2b0, [0, 2.6, 0], [0.7, 0.7, 0.7])); gn.add(mesh(SPH, 0xffffff, [0, 2.2, 0.35], [0.7, 0.6, 0.5]));
  gn.add(mesh(new THREE.ConeGeometry(0.75, 2, 14), 0xe8453c, [0, 4, 0]));
  w.block(5, -19, 1.3);
  // a rolled newspaper and fallen leaves
  G.add(mesh(cyl(0.8, 0.8, 6, 14), 0xf4efe4, [9, 0.8, -3], [1, 1, 1], [0, 0.7, Math.PI / 2]));
  const leaf = new THREE.CircleGeometry(0.5, 6); leaf.scale(1, 0.55, 1);
  sprinkle(w, leaf, [0xe8833a, 0xd8562a, 0xf0b23a, 0xb8702a], q === 'high' ? 260 : 120, 15, ARENA_R + 4);

  // --- the edge: little box hedges and pots, open towards the house
  const hedge: Maker = (g, r) => { for (let i = 0; i < 3; i++) g.add(mesh(SPH_LO, [0x3f8a3a, 0x4fa043, 0x37803a][i], [(i - 1) * 2.4, 2.4 + r(), 0], [2.4, 2.6 + r(), 2.4])); };
  const pot: Maker = (g, r) => { g.add(mesh(cyl(2, 1.6, 3.2, 16), 0xc8653a, [0, 1.6, 0])); g.add(mesh(SPH, [0xff5a8a, 0xffc83d, 0xffffff][Math.floor(r() * 3)], [0, 4, 0], [2, 1.4, 2])); };
  const stone: Maker = g => { g.add(mesh(SPH_LO, 0xb8b0a4, [0, 0.8, 0], [2.4, 1.3, 1.8])); };
  ringOf(w, [hedge, hedge, pot, stone], 40, 21, ARENA_R + 2.2, ARENA_R + 6, a => Math.sin(a) < -0.82);
  // fence and trees far off on the garden side
  for (let i = 0; i < 110; i++) {
    const a = i / 110 * Math.PI * 2; if (Math.sin(a) < -0.55) continue;
    const x = Math.cos(a) * 72, z = Math.sin(a) * 72;
    const p = mesh(box(2, 9, 0.6), 0xffffff, [x, 4.5, z]); p.lookAt(0, 4.5, 0); G.add(p);
    const tip = mesh(box(1.42, 1.42, 0.6), 0xffffff, [x, 9, z]); tip.lookAt(0, 9, 0); tip.rotateZ(Math.PI / 4); G.add(tip);
  }
  const r = rng(41);
  const trunkG = new THREE.CylinderGeometry(0.8, 1.2, 10, 8); trunkG.translate(0, 5, 0);
  for (let i = 0; i < 22; i++) {
    const a = Math.PI * (0.05 + r() * 0.9), d = 85 + r() * 50;
    const t = new THREE.Group(); t.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); t.scale.setScalar(1.2 + r() * 0.8);
    t.add(mesh(trunkG, 0x8a5a34, [0, 0, 0]));
    for (let j = 0; j < 4; j++) t.add(mesh(SPH_LO, [0x4fb043, 0x5cbf3a, 0xe8a03a][Math.floor(r() * 3)], [(r() - 0.5) * 6, 11 + r() * 4, (r() - 0.5) * 6], [4 + r() * 2, 3.5 + r() * 2, 4 + r() * 2]));
    G.add(t);
  }
  w.bakeAll();
}

// ------------------------------------------------------------------------------------------------ KITCHEN FLOOR

function kitchen(w: World): void {
  const G = w.group, q = w.quality;
  w.setEnv({ bg: 0xfff6e8, fog: [0xfff1dc, 70, 190], hemi: [0xfff8ee, 0xc8a878, 1.25], sun: [0xfff0d6, 1.8], sunAt: [20, 26, 8], shadow: true });
  room(G, painted('kitchen', tiles('#fff3dc', '#5cc8b8', '#e8dcc4', 2, 13), 0.5), wallpaper('#fff0c8', '#f2c86a', 'dots', [10, 3]), 0xffffff, 0xfffaf0);
  // cupboards along the back wall with an oven in the middle
  const back = new THREE.Group(); back.position.set(0, 0, -W); G.add(back);
  for (let x = -44; x <= 44; x += 11) {
    if (x === 0) continue;
    back.add(mesh(box(10.6, 12.4, 9), 0x8fd8c4, [x, 6.8, 4.5]));
    back.add(mesh(box(8.6, 10, 0.5), 0xa8e6d6, [x, 6.8, 9.1]));
    back.add(mesh(SPH, 0xd8a83a, [x + 3.4, 9.5, 9.6], [0.45, 0.45, 0.45]));
    back.add(mesh(box(10.6, 9, 5), 0x8fd8c4, [x, 26, 2.5]));
    back.add(mesh(box(8.6, 7, 0.5), 0xa8e6d6, [x, 26, 5.1]));
  }
  back.add(mesh(box(100, 1, 10.5), 0xf2e6d0, [0, 13.5, 5]));
  back.add(mesh(box(10.6, 12.4, 9), 0xf4f4f8, [0, 6.8, 4.5]));
  back.add(mesh(box(8, 6, 0.5), 0x2a2a3a, [0, 6.4, 9.1]));
  back.add(mesh(cyl(0.35, 0.35, 8, 10), 0xc8ccd8, [0, 10.6, 9.8], [1, 1, 1], [0, 0, Math.PI / 2]));
  back.add(glow(0xffa04a, [0, 6.4, 9.4], [6, 3.6, 1], new THREE.PlaneGeometry(1, 1)));
  const splash = tiles('#ffffff', '#f4fbff', '#c8dce4', 4, 1); splash.repeat.set(25, 2);
  texPlane(back, 100, 8, splash, [0, 18, 0.2], [0, 0, 0]);
  // a kettle and a toaster on the worktop
  back.add(mesh(SPH, 0xe8453c, [-20, 16, 5], [2.6, 2.4, 2.6])); back.add(mesh(cyl(0.3, 0.5, 2.6, 8), 0xe8453c, [-17.6, 16.6, 5], [1, 1, 1], [0, 0, -0.8]));
  back.add(mesh(box(6, 4.4, 3.6), 0xc8ccd8, [18, 16.2, 5])); back.add(mesh(box(4, 0.6, 0.6), 0x2a2a3a, [18, 18.5, 5]));
  // fridge in the corner and a dresser with plates on the left wall
  G.add(mesh(box(13, 30, 10), 0xf6f6fa, [-W + 7, 15, -W + 6]));
  G.add(mesh(box(0.6, 7, 0.8), 0xc8ccd8, [-W + 12, 20, -W + 11.3])); G.add(mesh(box(0.6, 5, 0.8), 0xc8ccd8, [-W + 12, 8, -W + 11.3]));
  for (let i = 0; i < 4; i++) G.add(mesh(box(1.2, 1.2, 0.4), [0xe8453c, 0xffc83d, 0x4f8fe0, 0x5cbf6a][i], [-W + 3 + i * 2.2, 22 - (i % 2) * 3, -W + 11.2]));
  const dresser = new THREE.Group(); dresser.position.set(-W, 0, 6); dresser.rotation.y = Math.PI / 2; G.add(dresser);
  dresser.add(mesh(box(30, 12, 8), 0xb07a48, [0, 6, 4])); dresser.add(mesh(box(30, 1, 9), 0x8a5a34, [0, 12.5, 4.5]));
  for (let y = 18; y <= 28; y += 10) dresser.add(mesh(box(30, 0.8, 3), 0x8a5a34, [0, y, 1.5]));
  for (let i = 0; i < 5; i++) for (const y of [21.5, 31.5]) dresser.add(mesh(cyl(2.6, 2.6, 0.4, 24), i % 2 ? 0x4f8fe0 : 0xfff6ea, [-11 + i * 5.5, y, 1.8], [1, 1, 1], [Math.PI / 2 - 0.15, 0, 0]));
  windowOn(G, [W - 0.2, 21, -8], -Math.PI / 2, 22, 14, 0xff8f8f);
  // the table and two chairs (their tops are well over Biscuit's head)
  const table = new THREE.Group(); table.position.set(-13, 0, -11); G.add(table);
  table.add(mesh(box(24, 1, 15), 0xc8955a, [0, 11, 0]));
  table.add(flat(mesh(box(25, 0.2, 16), 0xe8453c, [0, 11.6, 0])));
  for (const [x, z] of [[-11, -6.5], [11, -6.5], [-11, 6.5], [11, 6.5]]) { table.add(mesh(cyl(0.7, 0.55, 10.5, 12), 0xa8743e, [x, 5.25, z])); w.block(-13 + x, -11 + z, 0.9); }
  const chair = (x: number, z: number, ry: number) => {
    const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = ry; G.add(c);
    c.add(mesh(box(7.5, 0.7, 7.5), 0xe8b04a, [0, 6.4, 0]));
    for (const [lx, lz] of [[-3.2, -3.2], [3.2, -3.2], [-3.2, 3.2], [3.2, 3.2]]) {
      c.add(mesh(cyl(0.38, 0.32, 6.2, 8), 0xc88a3a, [lx, 3.1, lz]));
      const wx = x + lx * Math.cos(ry) + lz * Math.sin(ry), wz = z - lx * Math.sin(ry) + lz * Math.cos(ry); w.block(wx, wz, 0.6);
    }
    for (const lx of [-3.2, 3.2]) c.add(mesh(cyl(0.38, 0.38, 8, 8), 0xc88a3a, [lx, 10.5, -3.2]));
    c.add(mesh(box(7, 2, 0.6), 0xe8b04a, [0, 13.5, -3.2]));
  };
  chair(-13, 2.5, Math.PI); chair(3, -11, -Math.PI / 2);
  // --- on the floor
  const cereal = new THREE.Group(); cereal.position.set(11, 0, 9); cereal.rotation.y = -0.4; G.add(cereal);
  cereal.add(mesh(box(10, 2.8, 7), 0xe8453c, [0, 1.4, 0])); cereal.add(flat(mesh(box(6, 0.1, 5), 0xffc83d, [0, 2.85, 0]))); cereal.add(flat(mesh(box(10.05, 1.2, 7.05), 0xfff6ea, [0, 1.4, 0])));
  cereal.add(mesh(SPH, 0xffffff, [-1, 2.95, 0], [1.8, 0.1, 1.8])); w.block(11, 9, 4.6);
  const hoop = new THREE.TorusGeometry(0.42, 0.2, 6, 12);
  sprinkle(w, hoop, [0xffc83d, 0xff8fb8, 0x8fd8ff, 0x8fe08f, 0xffa04a], q === 'high' ? 110 : 60, 31, ARENA_R + 3, true, [0.8, 1.1], 0.2);
  // an upside-down mug
  G.add(mesh(cyl(1.9, 1.7, 4, 22), 0x4f8fe0, [17, 2, -5])); G.add(mesh(new THREE.TorusGeometry(1.1, 0.35, 8, 16), 0x4f8fe0, [19, 2, -5], [1, 1, 1], [0, 0, 0]));
  w.block(17, -5, 2.2);
  // eggs, a pepper grinder, a wooden spoon, a mixing bowl upside down
  G.add(mesh(SPH, 0xfff3e0, [-21, 1.2, 9], [1.2, 1.5, 1.2], [0.2, 0, 1.3])); G.add(mesh(SPH, 0xf2d4b0, [-19, 1.2, 11], [1.2, 1.5, 1.2], [0.4, 0, 1.4])); w.block(-20, 10, 2.4);
  G.add(mesh(cyl(1.0, 1.2, 4.5, 16), 0x5a3a22, [21, 2.25, -15])); G.add(mesh(SPH, 0x5a3a22, [21, 4.8, -15], [0.9, 0.9, 0.9])); G.add(mesh(SPH, 0xc8ccd8, [21, 5.8, -15], [0.35, 0.35, 0.35])); w.block(21, -15, 1.4);
  G.add(mesh(cyl(0.3, 0.3, 9, 10), 0xd8a868, [0, 0.35, 15], [1, 1, 1], [Math.PI / 2, 0, 1.2])); G.add(mesh(SPH, 0xd8a868, [3.9, 0.35, 17.2], [1.0, 0.35, 1.5], [0, 1.2, 0]));
  G.add(mesh(new THREE.SphereGeometry(4, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0xfff6ea, [-24, 0, -2], [1, 0.75, 1])); G.add(mesh(cyl(4.05, 4.05, 0.6, 28), 0x8fd8c4, [-24, 0.3, -2])); w.block(-24, -2, 4);
  // banana
  const ban = new THREE.TorusGeometry(3, 0.65, 10, 20, Math.PI * 0.75); G.add(mesh(ban, 0xffd23f, [3, 0.65, -20], [1, 1, 1], [Math.PI / 2, 0, 0.4]));
  // --- the edge
  const bag: Maker = g => { g.add(mesh(box(6, 7, 3.6), 0xf4efe4, [0, 3.5, 0])); g.add(mesh(SPH, 0x5cbf3a, [1, 7.5, 0], [1.4, 1.2, 1.2])); g.add(mesh(SPH, 0xff9a2a, [-1.2, 7.3, 0.4], [1.2, 1.2, 1.2])); };
  const bowl: Maker = g => { g.add(mesh(new THREE.LatheGeometry([new THREE.Vector2(0.001, 0), new THREE.Vector2(2, 0), new THREE.Vector2(2.6, 1.6), new THREE.Vector2(2.4, 1.7), new THREE.Vector2(0.001, 0.6)], 22), 0xe8453c, [0, 0, 0])); g.add(mesh(SPH, 0xc8955a, [0, 1.1, 0], [1.6, 0.6, 1.6])); };
  ringOf(w, [tin, jar, books, bag, bowl, cardboard], 34, 22);
  w.bakeAll();
}

// ------------------------------------------------------------------------------------------------ TOY ROOM

function toys(w: World): void {
  const G = w.group, q = w.quality;
  w.setEnv({ bg: 0xeaf4ff, fog: [0xdcecff, 70, 190], hemi: [0xf4f8ff, 0xd0a878, 1.2], sun: [0xfff4e0, 1.8], sunAt: [-20, 26, 8], shadow: true });
  room(G, painted('planks', planks('#d9a56a', '#a8743e', 14), 0.6), wallpaper('#9fd0ff', '#ffffff', 'stars', [8, 3]), 0xffffff, 0xf4f8ff);
  // a big round rainbow rug under the play space
  const rug = canvasTex(512, 512, g => {
    const cols = ['#ff7a8a', '#ffb05a', '#ffe066', '#8fe08f', '#7fd0ff', '#b49aff', '#ff9ad8'];
    for (let i = 0; i < 14; i++) { g.fillStyle = cols[i % cols.length]; g.beginPath(); g.arc(256, 256, 256 - i * 18, 0, 7); g.fill(); }
    g.fillStyle = '#fff6ea'; g.beginPath(); g.arc(256, 256, 256 - 14 * 18, 0, 7); g.fill();
  }, 1);
  rug.wrapS = rug.wrapT = THREE.ClampToEdgeWrapping; rug.repeat.set(1, 1);
  const rm = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 2, 64), toon(0xffffff, { map: rug, rim: false }));
  rm.rotation.x = -Math.PI / 2; rm.position.y = 0.05; rm.receiveShadow = true; rm.userData.noOutline = true; G.add(rm);
  // the bed against the back wall, a toy chest and a bookcase
  const bed = new THREE.Group(); bed.position.set(-18, 0, -W + 7.5); G.add(bed);
  bed.add(mesh(box(28, 4, 14), 0xffffff, [0, 4, 0])); for (const x of [-13.5, 13.5]) for (const z of [-6.5, 6.5]) bed.add(mesh(cyl(0.6, 0.6, 3, 8), 0xffffff, [x, 1.5, z]));
  bed.add(mesh(box(27, 3, 13), 0xfff6ea, [0, 7.5, 0])); bed.add(mesh(box(20, 1.8, 13.6), 0x6aa8ff, [3.5, 9, 0]));
  for (let i = 0; i < 4; i++) bed.add(flat(mesh(box(0.8, 1.9, 13.7), 0xffffff, [-4 + i * 5, 9, 0])));
  bed.add(mesh(SPH, 0xffffff, [-10.5, 9.8, 0], [2.6, 1.3, 5]));
  bed.add(mesh(box(1.2, 16, 14), 0xffffff, [-14.6, 8, 0]));
  const chest = new THREE.Group(); chest.position.set(16, 0, -W + 5); G.add(chest);
  chest.add(mesh(box(16, 9, 9), 0xe8453c, [0, 4.5, 0])); chest.add(mesh(box(16.6, 1.6, 9.6), 0xffc83d, [0, 9.6, 0]));
  chest.add(mesh(SPH, 0x6aa8ff, [-3, 11, 0], [2, 2, 2])); chest.add(mesh(box(3, 3, 3), 0x5cbf6a, [3, 11.4, 1], [1, 1, 1], [0.3, 0.5, 0]));
  const shelf = new THREE.Group(); shelf.position.set(W - 4, 0, 4); shelf.rotation.y = -Math.PI / 2; G.add(shelf);
  shelf.add(mesh(box(20, 30, 8), 0xf4f4f8, [0, 15, 0]));
  const rb = rng(13);
  for (const y of [2, 10, 18]) { let x = -9; while (x < 8) { const bw = 1 + rb() * 1.4, bh = 5 + rb() * 2; shelf.add(mesh(box(bw, bh, 6), [0xe8453c, 0x4f8fe0, 0x5cbf6a, 0xffc83d, 0x8f6cf0, 0xff8fb8][Math.floor(rb() * 6)], [x + bw / 2, y + bh / 2 + 0.5, 1.2])); x += bw + 0.2; } }
  windowOn(G, [-W + 0.2, 21, 6], Math.PI / 2, 20, 14, 0xffc83d);
  // a big teddy bear sitting just past the edge
  const ted = new THREE.Group(); ted.position.set(-8, 0, -36); ted.rotation.y = 0.2; G.add(ted);
  const fur = 0xc8955a;
  ted.add(mesh(SPH, fur, [0, 5, 0], [4.4, 5, 3.8])); ted.add(mesh(SPH, 0xf0d2a8, [0, 4.6, 2.4], [2.6, 3.2, 1.6]));
  ted.add(mesh(SPH, fur, [0, 12, 0.4], [3.6, 3.2, 3.2])); ted.add(mesh(SPH, 0xf0d2a8, [0, 11.2, 3.2], [1.5, 1.1, 0.9])); ted.add(mesh(SPH, 0x3a2418, [0, 11.7, 4.0], [0.5, 0.35, 0.3]));
  for (const sx of [-1, 1]) {
    ted.add(mesh(SPH, fur, [sx * 2.9, 14.6, 0], [1.3, 1.3, 0.8])); ted.add(mesh(SPH, 0xf0d2a8, [sx * 2.9, 14.6, 0.4], [0.8, 0.8, 0.5]));
    ted.add(mesh(SPH, 0x1e1420, [sx * 1.3, 12.8, 2.95], [0.45, 0.5, 0.3]));
    ted.add(mesh(SPH, fur, [sx * 4.6, 6.5, 1.4], [1.6, 3.6, 1.6], [0.4, 0, sx * 0.4]));
    ted.add(mesh(SPH, fur, [sx * 2.6, 1.8, 3.6], [1.8, 1.8, 3.2]));
  }
  ted.add(mesh(new THREE.TorusGeometry(1.6, 0.5, 8, 18), 0xe8453c, [0, 9.3, 0.6], [1, 1, 0.6], [Math.PI / 2 - 0.2, 0, 0]));
  // --- in the play space
  const block = (x: number, y: number, z: number, c: number, ry = 0) => {
    G.add(mesh(box(3.6, 3.6, 3.6), c, [x, y + 1.8, z], [1, 1, 1], [0, ry, 0]));
    for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { const m = mesh(new THREE.TorusGeometry(0.9, 0.22, 6, 16), 0xffffff, [x + (nx * Math.cos(ry) + nz * Math.sin(ry)) * 1.82, y + 1.8, z + (nz * Math.cos(ry) - nx * Math.sin(ry)) * 1.82], [1, 1, 1], [0, ry + Math.atan2(nx, nz), 0]); m.userData.noOutline = true; G.add(m); }
  };
  block(-15, 0, -10, 0xe8453c, 0.2); block(-15, 3.6, -10, 0x4f8fe0, 0.6); block(-15, 7.2, -10, 0xffc83d, 0.1); block(-11.2, 0, -10.6, 0x5cbf6a, 0.3);
  w.block(-15, -10, 2.7); w.block(-11.2, -10.6, 2.6);
  block(13, 0, -13, 0xff8fb8, 0.7); w.block(13, -13, 2.6); block(-5, 0, 15, 0x8f6cf0, 0.4); w.block(-5, 15, 2.6);
  // a wooden train
  const train = new THREE.Group(); train.position.set(16, 0, 8); train.rotation.y = 0.9; G.add(train);
  train.add(mesh(box(5, 3, 3.4), 0xe8453c, [0, 2.3, 0])); train.add(mesh(box(2.4, 2.6, 3.4), 0xe8453c, [-1.4, 5, 0])); train.add(mesh(cyl(0.7, 0.9, 2, 12), 0x2a2a3a, [1.4, 4.6, 0]));
  for (const x of [-4.5, -10]) { train.add(mesh(box(4.6, 2.6, 3.2), x < -5 ? 0x4f8fe0 : 0xffc83d, [x, 2.1, 0])); train.add(mesh(SPH, 0x5cbf6a, [x, 3.6, 0], [1.4, 0.9, 1.2])); }
  for (const x of [-11.5, -8.5, -6, -3, -1.5, 1.6]) for (const z of [-1.9, 1.9]) train.add(mesh(cyl(0.85, 0.85, 0.5, 14), 0x2a2a3a, [x, 0.85, z], [1, 1, 1], [Math.PI / 2, 0, 0]));
  for (let i = 0; i < 4; i++) { const k = -i * 3.4; w.block(16 + Math.cos(0.9) * k, 8 - Math.sin(0.9) * k, 2.2); }
  // a beach ball, a spinning top, stacking rings, a drum
  G.add(mesh(SPH, 0xe8453c, [-19, 3, 9], [3, 3, 3])); G.add(mesh(new THREE.SphereGeometry(3.02, 24, 16, 0, Math.PI / 3), 0xffffff, [-19, 3, 9])); G.add(mesh(new THREE.SphereGeometry(3.02, 24, 16, Math.PI, Math.PI / 3), 0xffc83d, [-19, 3, 9])); w.block(-19, 9, 3);
  G.add(mesh(new THREE.ConeGeometry(2.4, 2.4, 20), 0x8f6cf0, [5, 1.2, -19], [1, 1, 1], [Math.PI, 0, 0])); G.add(mesh(cyl(2.4, 2.4, 1, 20), 0xff8fb8, [5, 2.9, -19])); G.add(mesh(cyl(0.25, 0.25, 3, 8), 0xffc83d, [5, 4.6, -19])); w.block(5, -19, 2.4);
  for (let i = 0; i < 5; i++) G.add(mesh(new THREE.TorusGeometry(2.2 - i * 0.35, 0.55, 10, 22), [0xe8453c, 0xffa04a, 0xffd23f, 0x5cbf6a, 0x4f8fe0][i], [22, 0.55 + i * 1.05, -4], [1, 1, 1], [Math.PI / 2, 0, 0]));
  G.add(mesh(cyl(0.35, 0.35, 6, 8), 0xc8955a, [22, 3, -4])); w.block(22, -4, 2.6);
  G.add(mesh(cyl(2.6, 2.6, 3.2, 22), 0x4f8fe0, [-24, 1.6, -6])); G.add(mesh(cyl(2.65, 2.65, 0.4, 22), 0xffffff, [-24, 3.3, -6])); G.add(mesh(cyl(2.65, 2.65, 0.4, 22), 0xffffff, [-24, 0.2, -6])); w.block(-24, -6, 2.8);
  const crayon = mergeGeometries([new THREE.CylinderGeometry(0.2, 0.2, 1.5, 8), new THREE.ConeGeometry(0.2, 0.35, 8).translate(0, 0.92, 0)])!; crayon.rotateX(Math.PI / 2);
  sprinkle(w, crayon, [0xe8453c, 0x4f8fe0, 0x5cbf6a, 0xffc83d, 0x8f6cf0, 0xff8fb8], q === 'high' ? 40 : 24, 44, ARENA_R - 2, false, [0.9, 1.1], 0.2);
  // --- the edge
  const blk: Maker = (g, r) => { const c = [0xe8453c, 0x4f8fe0, 0xffc83d, 0x5cbf6a, 0x8f6cf0][Math.floor(r() * 5)]; g.add(mesh(box(3.6, 3.6, 3.6), c, [0, 1.8, 0])); if (r() > 0.5) g.add(mesh(box(3.6, 3.6, 3.6), 0xff8fb8, [0.4, 5.4, 0], [1, 1, 1], [0, 0.6, 0])); };
  const car: Maker = (g, r) => { const c = [0xe8453c, 0x4f8fe0, 0xffc83d][Math.floor(r() * 3)]; g.add(mesh(box(6, 1.8, 3), c, [0, 1.6, 0])); g.add(mesh(box(3.4, 1.6, 2.6), c, [-0.4, 3.2, 0])); for (const x of [-2, 2]) for (const z of [-1.5, 1.5]) g.add(mesh(cyl(0.8, 0.8, 0.5, 12), 0x2a2a3a, [x, 0.8, z], [1, 1, 1], [Math.PI / 2, 0, 0])); };
  ringOf(w, [blk, blk, ballProp, car, books], 36, 23, ARENA_R + 2.5, ARENA_R + 7, a => Math.abs(a - Math.PI * 1.45) < 0.25);
  w.bakeAll();
}

// ------------------------------------------------------------------------------------------------ BATHROOM

function bath(w: World): void {
  const G = w.group, q = w.quality;
  w.setEnv({ bg: 0xf4fbff, fog: [0xeaf6ff, 70, 190], hemi: [0xf8fcff, 0xa8d8e8, 1.3], sun: [0xffffff, 1.6], sunAt: [14, 28, 14], shadow: true });
  room(G, painted('bathtiles', tiles('#ffffff', '#c8f0e8', '#a8d0d8', 4, 14), 0.5), wallpaper('#ffc8dc', '#ffffff', 'tilesTop', [8, 1]), 0xffffff, 0xffffff);
  // the clawfoot bath, full of bubbles
  const tub = new THREE.Group(); tub.position.set(-14, 0, -W + 9); G.add(tub);
  const tubG = new THREE.CapsuleGeometry(1, 2, 8, 24); tubG.rotateZ(Math.PI / 2);
  tub.add(mesh(tubG, 0xffffff, [0, 8, 0], [7.5, 4.6, 7.8]));
  tub.add(mesh(new THREE.CapsuleGeometry(1, 2, 6, 24).rotateZ(Math.PI / 2), 0xbfe9ff, [0, 11.4, 0], [6.8, 0.4, 7.0]));
  for (let i = 0; i < 26; i++) tub.add(mesh(SPH_LO, 0xffffff, [(i % 13 - 6) * 2.6, 12.2 + (i % 3) * 0.8, (Math.floor(i / 13) - 0.5) * 6], [2.4, 1.6, 2.4]));
  for (const x of [-12, 12]) for (const z of [-4.5, 4.5]) tub.add(mesh(SPH, 0xd8a83a, [x, 1.4, z], [1.2, 1.6, 1.2]));
  tub.add(mesh(cyl(0.6, 0.6, 5, 10), 0xd8a83a, [15, 14, -4])); tub.add(mesh(cyl(0.5, 0.5, 3, 10), 0xd8a83a, [14, 16.4, -4], [1, 1, 1], [0, 0, Math.PI / 2]));
  // sink and mirror, towel rail
  const sink = new THREE.Group(); sink.position.set(22, 0, -W + 6); G.add(sink);
  sink.add(mesh(cyl(1.8, 2.6, 13, 18), 0xffffff, [0, 6.5, 0])); sink.add(mesh(SPH, 0xffffff, [0, 13.5, 0], [6, 2, 4.4]));
  sink.add(mesh(cyl(0.35, 0.35, 2.4, 8), 0xd8a83a, [0, 16, -2.4])); sink.add(glow(0xd8f4ff, [0, 24, -5.2], [10, 12, 1], new THREE.PlaneGeometry(1, 1)));
  sink.add(mesh(box(11, 13, 0.6), 0xd8a83a, [0, 24, -5.6]));
  const rail = new THREE.Group(); rail.position.set(W - 0.5, 0, -6); rail.rotation.y = -Math.PI / 2; G.add(rail);
  rail.add(mesh(cyl(0.4, 0.4, 20, 8), 0xd8a83a, [0, 18, 2], [1, 1, 1], [0, 0, Math.PI / 2]));
  rail.add(mesh(box(8, 12, 1.2), 0xff8fb8, [-5, 12.5, 2])); rail.add(mesh(box(8, 10, 1.2), 0x7fd6f2, [5, 13.5, 2]));
  windowOn(G, [-W + 0.2, 22, 10], Math.PI / 2, 14, 12, 0x7fd6f2);
  // a laundry basket by the window
  G.add(mesh(cyl(5, 4.4, 10, 20), 0xd8c09a, [-W + 7, 5, 22])); G.add(mesh(SPH, 0x8fd8ff, [-W + 7, 10, 22], [4, 1.5, 4]));
  // --- on the floor
  const bm = mesh(box(16, 0.4, 10), 0x7fb8f2, [-6, 0.2, -16], [1, 1, 1], [0, 0.2, 0]); bm.userData.noOutline = true; G.add(bm);
  G.add(mesh(new THREE.CapsuleGeometry(1, 2.4, 6, 16).rotateZ(Math.PI / 2), 0xff9ac0, [10, 1.2, -6], [1.6, 1.2, 1.3], [0, 0.6, 0])); w.block(10, -6, 2.8);
  const sponge = new THREE.Group(); sponge.position.set(-14, 0, 4); sponge.rotation.y = 0.3; G.add(sponge);
  sponge.add(mesh(box(5, 3, 3.6), 0xffd23f, [0, 1.5, 0])); sponge.add(mesh(box(5.05, 0.8, 3.65), 0x5cbf6a, [0, 0.4, 0]));
  for (let i = 0; i < 6; i++) sponge.add(flat(mesh(SPH_LO, 0xe8b02a, [-1.8 + (i % 3) * 1.8, 1.8 + Math.floor(i / 3) * 0.8, 1.82], [0.35, 0.3, 0.05])));
  w.block(-14, 4, 3);
  for (const [x, z, c] of [[18, 9, 0x4fc1b0], [20.5, 11, 0xff8fb8], [17, 11.5, 0xffd23f]] as const) { G.add(mesh(cyl(1.3, 1.4, 6, 18), c, [x, 3, z])); G.add(mesh(cyl(0.8, 1.3, 1.2, 18), c, [x, 6.6, z])); G.add(mesh(cyl(0.7, 0.7, 1, 12), 0xffffff, [x, 7.6, z])); }
  w.block(18.6, 10.4, 3);
  G.add(mesh(new THREE.CapsuleGeometry(1, 4, 6, 14).rotateZ(Math.PI / 2), 0xffffff, [3, 0.9, 13], [1, 0.75, 1], [0, 0.4, 0])); G.add(mesh(cyl(0.6, 0.6, 1, 10), 0x4f8fe0, [6.2, 0.9, 11.7], [1, 1, 1], [0, 0, Math.PI / 2]));
  for (let i = 0; i < 3; i++) { G.add(mesh(cyl(2, 2, 2.4, 22), 0xffffff, [-21, 1.2 + i * 2.45, -10])); G.add(flat(mesh(cyl(0.8, 0.8, 2.45, 14), 0xc8a878, [-21, 1.2 + i * 2.45, -10]))); }
  w.block(-21, -10, 2.2);
  // little rubber ducks: a hint of who is coming
  const minidk = (x: number, z: number, ry: number) => { const d = new THREE.Group(); d.position.set(x, 0, z); d.rotation.y = ry; G.add(d); d.add(mesh(SPH, 0xffd23f, [0, 0.9, 0], [1.2, 0.9, 1.4])); d.add(mesh(SPH, 0xffd23f, [0, 2.1, 0.6], [0.7, 0.7, 0.7])); d.add(mesh(SPH, 0xff9a2a, [0, 2.0, 1.3], [0.4, 0.15, 0.35])); w.block(x, z, 1.3); };
  minidk(6, -15, 0.5); minidk(23, -11, -0.8); minidk(-9, 21, 2.5);
  const puddle = new THREE.CircleGeometry(1, 20);
  sprinkle(w, puddle, [0xcdeeff, 0xbfe6fa], 14, 52, ARENA_R - 3, true, [1.4, 3.2]);
  // floating soap bubbles that bob about
  const bn = q === 'high' ? 40 : 22;
  const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshToonMaterial({ color: 0xd8f4ff, transparent: true, opacity: 0.45, emissive: 0x3a6a8a }), bn);
  bubbles.frustumCulled = false; G.add(bubbles);
  const br = rng(61), bd = new THREE.Object3D();
  const bs = Array.from({ length: bn }, () => ({ a: br() * Math.PI * 2, d: 6 + br() * (ARENA_R + 10), y: 3 + br() * 16, s: 0.5 + br() * 1.4, k: br() * 6 }));
  w.anims.push(t => { bs.forEach((b, i) => { bd.position.set(Math.cos(b.a + t * 0.02) * b.d, b.y + Math.sin(t * 0.7 + b.k) * 1.2, Math.sin(b.a + t * 0.02) * b.d); bd.scale.setScalar(b.s); bd.updateMatrix(); bubbles.setMatrixAt(i, bd.matrix); }); bubbles.instanceMatrix.needsUpdate = true; });
  // --- the edge
  const roll: Maker = g => { g.add(mesh(cyl(2, 2, 2.4, 20), 0xffffff, [0, 1.2, 0])); g.add(flat(mesh(cyl(0.8, 0.8, 2.45, 12), 0xc8a878, [0, 1.2, 0]))); };
  const duckP: Maker = g => { g.add(mesh(SPH, 0xffd23f, [0, 1.2, 0], [1.6, 1.2, 1.8])); g.add(mesh(SPH, 0xffd23f, [0, 2.8, 0.8], [0.95, 0.95, 0.95])); g.add(mesh(SPH, 0xff9a2a, [0, 2.65, 1.75], [0.55, 0.2, 0.45])); };
  const soap: Maker = (g, r) => { g.add(mesh(new THREE.CapsuleGeometry(1, 2, 6, 14).rotateZ(Math.PI / 2), [0xff9ac0, 0xbfe9ff, 0xfff1a8][Math.floor(r() * 3)], [0, 1.2, 0], [1.5, 1.1, 1.2])); };
  ringOf(w, [bottle, roll, duckP, soap, bottle], 36, 24);
  w.bakeAll();
}

// ------------------------------------------------------------------------------------------------ BASEMENT

function cellar(w: World): void {
  const G = w.group, q = w.quality;
  w.setEnv({ bg: 0x1e1a28, fog: [0x241e30, 45, 135], hemi: [0x9a96c0, 0x3a3030, 0.75], sun: [0xffd9a0, 1.5], sunAt: [3, 30, 4], shadow: true });
  room(G, painted('concrete', concrete(), 0.7), wallpaper('#6e6878', '#4a4452', 'stone', [10, 3]), 0x5a5462, 0x2a2434);
  // the bare bulb on its cord, swinging a little, with a warm light
  const bulb = new THREE.Group(); bulb.position.set(0, H, -2); G.add(bulb); bulb.userData.keep = true;
  bulb.add(mesh(cyl(0.12, 0.12, 9, 6), 0x2a2a2a, [0, -4.5, 0])); bulb.add(mesh(cyl(0.7, 0.7, 1.2, 12), 0x5a5a5a, [0, -9.4, 0]));
  bulb.add(glow(0xfff0b0, [0, -11, 0], [1.3, 1.6, 1.3]));
  const light = new THREE.PointLight(0xffc878, 260, 110, 1.6); light.position.set(0, -11.5, 0); bulb.add(light);
  w.anims.push(t => { bulb.rotation.z = Math.sin(t * 0.9) * 0.05; bulb.rotation.x = Math.sin(t * 0.63) * 0.03; light.intensity = 260 + Math.sin(t * 13) * 6 + (Math.sin(t * 2.1) > 0.995 ? -120 : 0); });
  // stairs up the back wall to a door with light round it
  const st = new THREE.Group(); st.position.set(W - 6, 0, -W); G.add(st);
  for (let i = 0; i < 12; i++) { st.add(mesh(box(12, 2.6 * (i + 1), 4), 0x8a6a4a, [0, 1.3 * (i + 1), 2 + (11 - i) * 4])); st.add(mesh(box(12.4, 0.5, 4.4), 0xa8845a, [0, 2.6 * (i + 1), 2 + (11 - i) * 4])); }
  st.add(mesh(box(0.8, 0.8, 52), 0x5a3a22, [-6.4, 21.5, 22], [1, 1, 1], [0.58, 0, 0]));
  for (let i = 0; i < 6; i++) st.add(mesh(box(0.6, 4, 0.6), 0x5a3a22, [-6.4, 2.6 * (12 - i * 2) - 1 + 2.2, 2 + i * 8]));
  const hatch = glow(0xfff0c8, [0, H - 0.2, 6], [11, 9, 1], new THREE.PlaneGeometry(1, 1)); hatch.rotation.x = Math.PI / 2; st.add(hatch);
  // the boiler with pipes, a washing machine, shelves of jars and tins
  const boil = new THREE.Group(); boil.position.set(-W + 7, 0, -20); G.add(boil);
  boil.add(mesh(cyl(5, 5, 24, 24), 0xe8e4dc, [0, 12, 0])); boil.add(mesh(cyl(1.5, 1.5, 0.4, 18), 0x2a2a2a, [3.6, 14, 3.6], [1, 1, 1], [Math.PI / 2, 0, -0.8]));
  boil.add(glow(0xff8a2a, [3.2, 6, 3.9], [0.6, 0.6, 0.6]));
  for (let i = 0; i < 3; i++) boil.add(mesh(cyl(0.6, 0.6, 30, 8), [0xb8743a, 0xb8743a, 0x9a9aa8][i], [-3 + i * 1.6, 15, -5], [1, 1, 1], [0, 0, 0]));
  boil.add(mesh(cyl(0.6, 0.6, 50, 8), 0xb8743a, [0, 31, 0], [1, 1, 1], [Math.PI / 2, 0, 0]));
  const wash = new THREE.Group(); wash.position.set(-30, 0, -W + 7); G.add(wash);
  wash.add(mesh(box(12, 12.5, 12), 0xf4f4f8, [0, 6.25, 0])); wash.add(mesh(new THREE.TorusGeometry(3.4, 0.6, 10, 26), 0xc8ccd8, [0, 6, 6.1])); wash.add(mesh(cyl(3, 3, 0.4, 24), 0x4a6aa8, [0, 6, 6.1], [1, 1, 1], [Math.PI / 2, 0, 0]));
  const sh = new THREE.Group(); sh.position.set(W - 5, 0, 28); sh.rotation.y = -Math.PI / 2; G.add(sh);
  for (const y of [0.5, 9, 17.5, 26]) sh.add(mesh(box(30, 0.6, 8), 0x8a6a4a, [0, y, 0]));
  for (const x of [-15, 15]) sh.add(mesh(box(0.8, 27, 0.8), 0x5a4a3a, [x, 13.5, 3.6]));
  const rs = rng(17);
  for (const y of [1, 9.5, 18]) for (let i = 0; i < 6; i++) { const g = new THREE.Group(); g.position.set(-12 + i * 4.8, y, 0); g.scale.setScalar(0.85); (rs() > 0.5 ? jar : tin)(g, rs); sh.add(g); }
  // cobwebs in the top corners of the back and front walls
  const web = new THREE.Group(); G.add(web); web.userData.keep = true;
  const webMat = new THREE.LineBasicMaterial({ color: 0xd8d4e4, transparent: true, opacity: 0.45 });
  for (const cx of [-W, W]) for (const cz of [-W + 0.4, W - 0.4]) {
    const pts: number[] = [], sx = -Math.sign(cx);
    const at = (a: number, rr: number) => [cx + sx * Math.cos(a) * rr, H - Math.sin(a) * rr, cz];
    for (let k = 0; k <= 5; k++) pts.push(...at(0, 0), ...at(k / 5 * Math.PI / 2, 14));
    for (let rr = 4; rr <= 13; rr += 3) for (let k = 0; k < 5; k++) pts.push(...at(k / 5 * Math.PI / 2, rr), ...at((k + 1) / 5 * Math.PI / 2, rr * 0.92));
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    web.add(new THREE.LineSegments(gg, webMat));
  }
  // --- on the floor
  const boxes = (x: number, z: number, ry: number) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; G.add(g); g.add(mesh(box(7.5, 6.5, 6.5), 0xc89a62, [0, 3.25, 0])); g.add(flat(mesh(box(7.55, 0.05, 1.5), 0xe6d3a6, [0, 6.52, 0]))); g.add(mesh(box(5.5, 4.5, 5), 0xb8885a, [0.6, 8.75, 0.3], [1, 1, 1], [0, 0.5, 0])); w.block(x, z, 4.6); };
  boxes(-14, -12, 0.3); boxes(17, -9, -0.4);
  const paint = (x: number, z: number, c: number) => { G.add(mesh(cyl(1.7, 1.7, 2.6, 20), 0xc8ccd8, [x, 1.3, z])); G.add(mesh(cyl(1.72, 1.72, 1.4, 20), c, [x, 1.4, z])); G.add(mesh(cyl(1.75, 1.75, 0.2, 20), c, [x, 2.65, z])); G.add(flat(mesh(new THREE.CircleGeometry(1.4, 16), c, [x + 1.8, 0.04, z + 1.2], [1, 1, 1], [-Math.PI / 2, 0, 0]))); w.block(x, z, 2); };
  paint(10, 13, 0x5cbf6a); paint(13.5, 15, 0xff5a8a); paint(-22, 2, 0x4f8fe0);
  const boot = new THREE.Group(); boot.position.set(-17, 0, 11); boot.rotation.y = 0.8; G.add(boot);
  boot.add(mesh(cyl(1.6, 1.7, 5, 16), 0x5a3a22, [0, 2.5, -1])); boot.add(mesh(SPH, 0x5a3a22, [0, 1.1, 1.2], [1.7, 1.1, 2.8])); boot.add(mesh(box(3.6, 0.5, 6), 0x2a1a12, [0, 0.25, 0.3])); w.block(-17, 11, 2.6);
  G.add(mesh(SPH, 0xd8c09a, [4, 1.5, -19], [1.5, 1.5, 1.5])); G.add(mesh(new THREE.TorusGeometry(1.5, 0.12, 6, 20), 0xb8a07a, [4, 1.5, -19], [1, 1, 1], [0.6, 0.3, 0])); w.block(4, -19, 1.6);
  const suit = new THREE.Group(); suit.position.set(22, 0, 5); suit.rotation.y = 1.2; G.add(suit);
  suit.add(mesh(box(9, 2.8, 6.5), 0x8a4a3a, [0, 1.4, 0])); suit.add(mesh(box(0.6, 2.9, 6.6), 0x5a2a1a, [-2.5, 1.4, 0])); suit.add(mesh(box(0.6, 2.9, 6.6), 0x5a2a1a, [2.5, 1.4, 0])); suit.add(mesh(new THREE.TorusGeometry(1, 0.25, 6, 12, Math.PI), 0x3a2418, [0, 1.4, 3.4], [1, 1, 1], [0, 0, 0]));
  w.block(22, 5, 4.2);
  // little dust bunnies: a hint of who is coming
  const db = new THREE.Group(); G.add(db);
  const dr = rng(71);
  for (let i = 0; i < 12; i++) { const a = dr() * Math.PI * 2, d = 8 + dr() * (ARENA_R - 8); const s = 0.4 + dr() * 0.5; db.add(mesh(SPH_LO, 0x9a94a6, [Math.cos(a) * d, s, Math.sin(a) * d], [s, s * 0.9, s])); }
  const grit = new THREE.CircleGeometry(0.3, 5);
  sprinkle(w, grit, [0x6a6474, 0x7a7484, 0x5a5464], q === 'high' ? 200 : 90, 73, ARENA_R + 4);
  // --- the edge
  const logs: Maker = g => { for (let i = 0; i < 3; i++) g.add(mesh(cyl(1, 1, 7, 10), 0x8a5a34, [0, 1 + (i === 2 ? 1.7 : 0), (i === 2 ? 0 : i * 2.1 - 1)], [1, 1, 1], [Math.PI / 2, 0, Math.PI / 2])); };
  const brick: Maker = g => { g.add(mesh(box(4.4, 1.4, 2.2), 0xb8583a, [0, 0.7, 0])); g.add(mesh(box(4.4, 1.4, 2.2), 0xa84a2a, [0.6, 2.1, 0], [1, 1, 1], [0, 0.4, 0])); };
  ringOf(w, [cardboard, cardboard, tin, jar, logs, brick, bottle], 34, 25);
  w.bakeAll();
}

export function buildHouseArea(w: World, k: AreaKey): void {
  ({ doorstep, kitchen, toys, bath, cellar } as Record<string, (w: World) => void>)[k](w);
}
