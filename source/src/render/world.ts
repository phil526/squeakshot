// The world Biscuit runs about in. World.build(area) clears the last area and makes the next one: the lights, sky or
// ceiling, the floor and everything on it (blocks are what the hero and critters bump into). Picnic Meadow is made
// here: a sunny clearing seen from a mouse's height, a gingham blanket, a giant teapot and teacup, an apple, a cheese
// wedge, a jam jar, a sandwich and a wicker basket, a wall of tall grass, giant daisies, tulips and toadstools, with
// lollipop trees, rolling hills and puffy clouds beyond. The five house areas are made in house.ts.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toon, outline, bakeStatic } from './toon';
import type { AreaKey } from '../data';
import { buildHouseArea } from './house';
import { painted } from './paint';
import { addLife } from './life';

export const ARENA_R = 30;
export interface Block { x: number; z: number; r: number }

export const SPH = new THREE.SphereGeometry(1, 20, 14);
export const SPH_LO = new THREE.SphereGeometry(1, 12, 8);

export function rng(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = 1): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

export function mesh(geo: THREE.BufferGeometry, colour: number, p: [number, number, number], s: [number, number, number] = [1, 1, 1], r: [number, number, number] = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(colour));
  m.position.set(...p); m.scale.set(...s); m.rotation.set(...r);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export interface Env {
  bg: number; fog: [number, number, number];
  hemi: [number, number, number]; sun: [number, number]; sunAt: [number, number, number]; shadow: boolean;
}

export class World {
  group = new THREE.Group();
  blocks: Block[] = [];
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  area: AreaKey | null = null;
  /** things that move every frame (clouds, bubbles, a swinging bulb) */
  anims: ((t: number, dt: number) => void)[] = [];
  private clouds: THREE.Group[] = [];
  private flowers: THREE.Object3D[] = [];
  private t = 0;
  private sunAt = new THREE.Vector3(14, 26, 10);

  constructor(private scene: THREE.Scene, public quality: 'high' | 'low') {
    scene.add(this.group);
    this.hemi = new THREE.HemisphereLight(0xdff3ff, 0x7cc25a, 1.15);
    this.sun = new THREE.DirectionalLight(0xfff4dc, 2.1);
    this.sun.castShadow = quality === 'high';
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera; sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    scene.add(this.hemi, this.sun, this.sun.target);
  }

  /** Throw away the last area and make this one. */
  build(k: AreaKey): void {
    if (this.area === k) return;
    this.area = k;
    const G = this.group;
    G.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.MeshToonMaterial | undefined;
      if (mat && !Array.isArray(mat) && mat.map) { mat.map.dispose(); mat.dispose(); }
    });
    G.clear();
    this.blocks = []; this.anims = []; this.clouds = []; this.flowers = [];
    if (k === 'meadow') {
      this.setEnv({ bg: 0x8fd0f7, fog: [0xbfe6ff, 70, 260], hemi: [0xdff3ff, 0x7cc25a, 1.15], sun: [0xfff4dc, 2.1], sunAt: [14, 26, 10], shadow: true });
      this.sky(); this.ground(this.quality); this.picnic(); this.border(this.quality); this.far();
      // hundreds of parts become a couple of draw calls
      for (const c of this.clouds) bakeStatic(c, 0, false);
      for (const c of this.clouds) c.userData.keep = true;
      bakeStatic(this.group, 0.05, true);
    } else {
      buildHouseArea(this, k);
    }
    addLife(this, k);
  }

  setEnv(e: Env): void {
    this.scene.background = new THREE.Color(e.bg);
    this.scene.fog = new THREE.Fog(e.fog[0], e.fog[1], e.fog[2]);
    this.hemi.color.setHex(e.hemi[0]); this.hemi.groundColor.setHex(e.hemi[1]); this.hemi.intensity = e.hemi[2];
    this.sun.color.setHex(e.sun[0]); this.sun.intensity = e.sun[1];
    this.sunAt.set(...e.sunAt);
    this.sun.castShadow = this.quality === 'high' && e.shadow;
  }

  block(x: number, z: number, r: number): void { this.blocks.push({ x, z, r }); }

  /** Shared with house.ts: the sky dome and its drifting clouds (sky colours top, middle, horizon). */
  sky(cols: [number, number, number] = [0x3d9ff0, 0x8fd0f7, 0xd8f1ff], cloudN = 14): void {
    const g = new THREE.SphereGeometry(420, 32, 16);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(cols[0]) }, mid: { value: new THREE.Color(cols[1]) }, bot: { value: new THREE.Color(cols[2]) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.18 ? mix(mid, top, smoothstep(0.18, 0.7, h)) : mix(bot, mid, smoothstep(-0.02, 0.18, h)); gl_FragColor = vec4(c, 1.0); }',
    });
    const sky = new THREE.Mesh(g, m); sky.renderOrder = -10; sky.frustumCulled = false;
    this.group.add(sky);
    // puffy toon clouds
    const r = rng(7);
    const cm = toon(0xffffff, { emissive: 0x3a4a5a });
    for (let i = 0; i < cloudN; i++) {
      const c = new THREE.Group();
      const n = 4 + Math.floor(r() * 4);
      for (let j = 0; j < n; j++) { const b = new THREE.Mesh(SPH_LO, cm); const s = 6 + r() * 7; b.scale.set(s * 1.2, s * 0.75, s); b.position.set((j - n / 2) * 7 + r() * 3, r() * 3, r() * 4); c.add(b); }
      const a = r() * Math.PI * 2, d = 190 + r() * 120;
      c.position.set(Math.cos(a) * d, 55 + r() * 60, Math.sin(a) * d); c.lookAt(0, c.position.y, 0);
      c.userData.a = a; c.userData.d = d; c.userData.v = 0.004 + r() * 0.004;
      this.group.add(c); this.clouds.push(c);
    }
  }
  /** Bake the clouds on their own (they move), then everything else. */
  bakeAll(ink = 0.05): void {
    for (const c of this.clouds) { bakeStatic(c, 0, false); c.userData.keep = true; }
    bakeStatic(this.group, ink, true);
  }

  private ground(quality: 'high' | 'low'): void {
    const r = rng(11);
    const tex = canvasTex(512, 512, g => {
      g.fillStyle = '#74c94a'; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 90; i++) { g.fillStyle = r() > 0.5 ? 'rgba(140,220,90,0.35)' : 'rgba(92,180,62,0.35)'; g.beginPath(); g.ellipse(r() * 512, r() * 512, 20 + r() * 60, 14 + r() * 40, r() * 3, 0, Math.PI * 2); g.fill(); }
      for (let i = 0; i < 900; i++) { g.fillStyle = r() > 0.5 ? 'rgba(170,235,110,0.5)' : 'rgba(70,150,50,0.4)'; g.fillRect(r() * 512, r() * 512, 2, 5); }
    }, 22);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(260, 64), toon(0xa8dc88, { map: painted('grass', tex, 1.6), rim: false }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    this.group.add(ground);

    // a worn dirt path crossing the meadow (forward only: it runs away from the start)
    const path = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 70), toon(0xdcae6a, { rim: false }));
    path.rotation.x = -Math.PI / 2; path.position.set(5, 0.012, -8); path.rotation.z = 0.35; path.receiveShadow = true; path.userData.noOutline = true;
    this.group.add(path);

    // grass tufts: three blades each, instanced
    const blade = new THREE.ConeGeometry(0.04, 0.3, 3); blade.translate(0, 0.15, 0);
    const parts = [-0.6, 0, 0.6].map((a, i) => blade.clone().rotateZ(a * 0.4).translate((i - 1) * 0.06, 0, (i % 2) * 0.05));
    const tuft = mergeGeometries(parts)!;
    const n = quality === 'high' ? 2600 : 1100;
    const im = new THREE.InstancedMesh(tuft, toon(0xffffff, { rim: false }), n);
    const d = new THREE.Object3D(); const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * (ARENA_R + 6);
      d.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr); d.rotation.set(0, r() * 6, 0); const s = 0.7 + r() * 0.9; d.scale.set(s, s * (0.8 + r() * 0.6), s); d.updateMatrix();
      im.setMatrixAt(i, d.matrix); im.setColorAt(i, c.setHSL(0.27 + r() * 0.05, 0.62, 0.34 + r() * 0.12));
    }
    im.receiveShadow = true;
    this.group.add(im);

    // little daisies and clover dotted about
    const head = mergeGeometries([new THREE.CylinderGeometry(0.06, 0.06, 0.03, 8).translate(0, 0.05, 0)])!;
    const dn = quality === 'high' ? 260 : 120;
    const dm = new THREE.InstancedMesh(head, toon(0xffffff, { rim: false }), dn);
    for (let i = 0; i < dn; i++) {
      const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * ARENA_R;
      d.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr); d.rotation.set(0, 0, 0); d.scale.setScalar(0.8 + r() * 0.8); d.updateMatrix();
      dm.setMatrixAt(i, d.matrix); dm.setColorAt(i, c.set([0xffffff, 0xfff27a, 0xffb3d1, 0xcfe0ff][Math.floor(r() * 4)]));
    }
    this.group.add(dm);
  }

  private picnic(): void {
    const G = new THREE.Group(); this.group.add(G);
    // gingham blanket
    const gingham = canvasTex(256, 256, g => {
      g.fillStyle = '#fff8f0'; g.fillRect(0, 0, 256, 256);
      g.fillStyle = 'rgba(232,69,60,0.55)'; for (let i = 0; i < 8; i += 2) { g.fillRect(i * 32, 0, 32, 256); g.fillRect(0, i * 32, 256, 32); }
      g.fillStyle = 'rgba(200,40,40,0.35)'; for (let i = 0; i < 8; i += 2) for (let j = 0; j < 8; j += 2) g.fillRect(i * 32, j * 32, 32, 32);
    }, 1);
    gingham.repeat.set(4, 3);
    const blanket = new THREE.Mesh(new THREE.PlaneGeometry(14, 10.5, 1, 1), toon(0xffffff, { map: gingham, rim: false }));
    blanket.rotation.set(-Math.PI / 2, 0, 0.28); blanket.position.set(-6, 0.03, -9); blanket.receiveShadow = true; blanket.userData.noOutline = true;
    G.add(blanket);

    // teapot (cream with blue band)
    const pot = new THREE.Group(); pot.position.set(-9, 0, -11);
    pot.add(mesh(SPH, 0xfdf6ea, [0, 1.9, 0], [2.3, 1.9, 2.3]));
    pot.add(mesh(new THREE.TorusGeometry(2.25, 0.16, 8, 32), 0x4f8fe0, [0, 1.9, 0], [1, 1, 1], [Math.PI / 2, 0, 0]));
    pot.add(mesh(SPH, 0xfdf6ea, [0, 3.7, 0], [1.0, 0.35, 1.0]));
    pot.add(mesh(SPH, 0x4f8fe0, [0, 4.1, 0], [0.35, 0.3, 0.35]));
    pot.add(mesh(new THREE.CylinderGeometry(0.25, 0.45, 2.2, 12), 0xfdf6ea, [2.6, 2.5, 0], [1, 1, 1], [0, 0, -0.9]));
    pot.add(mesh(new THREE.TorusGeometry(0.9, 0.2, 8, 20), 0xfdf6ea, [-2.3, 2.2, 0], [1, 1.2, 1], [0, 0, 0]));
    G.add(pot); this.block(-9, -11, 2.4);

    // teacup on a saucer
    const cup = new THREE.Group(); cup.position.set(-2, 0, -12.5);
    const cupProf = [new THREE.Vector2(0.001, 0.2), new THREE.Vector2(0.8, 0.22), new THREE.Vector2(1.3, 0.8), new THREE.Vector2(1.6, 2.0), new THREE.Vector2(1.5, 2.05), new THREE.Vector2(1.2, 0.9), new THREE.Vector2(0.001, 0.5)];
    cup.add(mesh(new THREE.LatheGeometry(cupProf, 28), 0xfdf6ea, [0, 0, 0]));
    cup.add(mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.05, 28), 0xb86a3a, [0, 1.75, 0]));
    cup.add(mesh(new THREE.CylinderGeometry(2.2, 1.6, 0.22, 28), 0xfdf6ea, [0, 0.11, 0]));
    cup.add(mesh(new THREE.TorusGeometry(1.56, 0.07, 6, 28), 0x4f8fe0, [0, 1.75, 0], [1, 1, 1], [Math.PI / 2, 0, 0]));
    cup.add(mesh(new THREE.TorusGeometry(0.5, 0.13, 8, 16), 0xfdf6ea, [1.7, 1.3, 0]));
    G.add(cup); this.block(-2, -12.5, 2.1);

    // apple
    const apple = new THREE.Group(); apple.position.set(9, 0, -4);
    apple.add(mesh(SPH, 0xe8453c, [0, 1.55, 0], [1.75, 1.6, 1.75]));
    apple.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.7, 6), 0x6a4020, [0.1, 3.25, 0], [1, 1, 1], [0, 0, -0.2]));
    apple.add(mesh(SPH, 0x6cc04a, [0.55, 3.25, 0], [0.55, 0.1, 0.28], [0, 0, 0.4]));
    apple.add(mesh(SPH, 0xff8f7a, [-0.8, 2.2, 1.1], [0.35, 0.5, 0.15], [0, -0.6, 0.3]));
    G.add(apple); this.block(9, -4, 1.8);

    // cheese wedge with holes
    const ch = new THREE.Group(); ch.position.set(12, 0, -15); ch.rotation.y = -0.5;
    const wedge = new THREE.Shape(); wedge.moveTo(0, 0); wedge.lineTo(4.2, 0); wedge.lineTo(0, 2.4); wedge.lineTo(0, 0);
    const wg = new THREE.ExtrudeGeometry(wedge, { depth: 2.6, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2 }); wg.translate(-1.6, 0.12, -1.3);
    ch.add(mesh(wg, 0xffd04a, [0, 0, 0]));
    for (const [x, y, s] of [[-0.6, 0.8, 0.35], [0.4, 0.5, 0.25], [-1.1, 1.6, 0.22], [0.9, 1.1, 0.18]] as const) { const hole = mesh(SPH, 0xe0a828, [x, y, 1.36], [s, s, 0.05]); hole.userData.noOutline = true; ch.add(hole); }
    G.add(ch); this.block(12, -15, 2.2);

    // jam jar
    const jar = new THREE.Group(); jar.position.set(-14, 0, -2);
    jar.add(mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.8, 24), 0xd8233e, [0, 1.4, 0]));
    jar.add(mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.4, 24), 0xfff8f0, [0, 3.0, 0]));
    const label = mesh(new THREE.CylinderGeometry(1.32, 1.32, 1.1, 24, 1, true), 0xfff6e0, [0, 1.5, 0]); label.userData.noOutline = true; jar.add(label);
    G.add(jar); this.block(-14, -2, 1.5);

    // sandwich
    const sw = new THREE.Group(); sw.position.set(4, 0, -19); sw.rotation.y = 0.6;
    const bread = new THREE.BoxGeometry(3.6, 0.5, 3.6);
    sw.add(mesh(bread, 0xf2d29a, [0, 0.25, 0]));
    sw.add(mesh(new THREE.BoxGeometry(3.9, 0.18, 3.9), 0x7bd45a, [0, 0.58, 0], [1, 1, 1], [0, 0.2, 0]));
    sw.add(mesh(new THREE.BoxGeometry(3.4, 0.22, 3.4), 0xffcf4a, [0, 0.78, 0], [1, 1, 1], [0, -0.15, 0]));
    sw.add(mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.15, 18), 0xe8453c, [0.6, 0.95, 0.5]));
    sw.add(mesh(bread, 0xf2d29a, [0, 1.25, 0]));
    G.add(sw); this.block(4, -19, 2.4);

    // wicker basket
    const bk = new THREE.Group(); bk.position.set(-16, 0, -16); bk.rotation.y = 0.5;
    const weave = canvasTex(128, 128, g => { g.fillStyle = '#c98a4a'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#a86a32'; for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 32) g.fillRect(x + ((y / 16) % 2) * 16, y, 16, 16); });
    weave.repeat.set(3, 2);
    const box = new THREE.Mesh(new THREE.BoxGeometry(5.5, 3, 4), toon(0xffffff, { map: weave })); box.position.y = 1.5; box.castShadow = box.receiveShadow = true; bk.add(box);
    bk.add(mesh(new THREE.BoxGeometry(5.7, 0.3, 4.2), 0x8a5428, [0, 3.05, 0]));
    bk.add(mesh(new THREE.TorusGeometry(2.4, 0.18, 8, 24, Math.PI), 0x8a5428, [0, 3.1, 0]));
    const cloth = mesh(new THREE.BoxGeometry(3, 0.3, 4.3), 0xe8453c, [-1, 3.25, 0], [1, 1, 1], [0, 0, 0.1]); bk.add(cloth);
    G.add(bk); this.block(-16, -16, 3.2);

    // a little stack of macarons to the right of the start
    const mac = (x: number, y: number, z: number, col: number, ry: number) => {
      const m = new THREE.Group(); m.position.set(x, y, z); m.rotation.set(0, ry, y > 0 ? 0.12 : 0);
      m.add(mesh(SPH, col, [0, 0.32, 0], [1.1, 0.3, 1.1]));
      m.add(mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.22, 24), 0xfff6ea, [0, 0.6, 0]));
      m.add(mesh(SPH, col, [0, 0.88, 0], [1.1, 0.3, 1.1]));
      G.add(m);
    };
    mac(15, 0, 6, 0xffa8c5, 0); mac(15.2, 1.15, 6.1, 0xa8e6c2, 0.5); mac(17.4, 0, 7.6, 0xc9b3ff, 1); mac(14, 0, 8.6, 0xfff09a, 2);
    this.block(15, 6, 1.2); this.block(17.4, 7.6, 1.15); this.block(14, 8.6, 1.15);

    outline(box, 0.05);
  }

  private border(quality: 'high' | 'low'): void {
    const r = rng(23);
    const G = this.group;
    // a wall of tall grass blades
    const blade = new THREE.ConeGeometry(0.5, 1, 4); blade.translate(0, 0.5, 0); blade.scale(1, 1, 0.35);
    const n = quality === 'high' ? 520 : 300;
    const im = new THREE.InstancedMesh(blade, toon(0xffffff), n);
    const d = new THREE.Object3D(); const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, rr = ARENA_R + 1.5 + r() * 9;
      d.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr);
      d.rotation.set((r() - 0.5) * 0.4, r() * 6, (r() - 0.5) * 0.4);
      const h = 3 + r() * 7; d.scale.set(1 + r() * 1.2, h, 1 + r() * 1.2); d.updateMatrix();
      im.setMatrixAt(i, d.matrix); im.setColorAt(i, c.setHSL(0.26 + r() * 0.06, 0.6, 0.3 + r() * 0.14));
    }
    im.castShadow = true;
    G.add(im);

    // giant daisies, tulips and toadstools
    const flower = (x: number, z: number, h: number, kind: number) => {
      const f = new THREE.Group(); f.position.set(x, 0, z);
      f.add(mesh(new THREE.CylinderGeometry(0.16, 0.22, h, 8), 0x4fa83a, [0, h / 2, 0]));
      f.add(mesh(SPH, 0x5cbf3a, [0.6, h * 0.35, 0], [0.9, 0.12, 0.4], [0, 0, 0.5]));
      const head = new THREE.Group(); head.position.y = h; f.add(head);
      if (kind === 0) { // daisy
        head.add(mesh(SPH, 0xffc83d, [0, 0, 0], [0.7, 0.4, 0.7]));
        for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const p = mesh(SPH_LO, 0xffffff, [Math.cos(a) * 1.35, 0, Math.sin(a) * 1.35], [0.8, 0.12, 0.32], [0, -a, 0]); head.add(p); }
        head.rotation.x = 0.9;
      } else if (kind === 1) { // tulip
        const col = [0xff5a8a, 0xffa53d, 0xc77dff][Math.floor(r() * 3)];
        for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; head.add(mesh(SPH, col, [Math.cos(a) * 0.35, 0.7, Math.sin(a) * 0.35], [0.55, 1.0, 0.55], [Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2])); }
      }
      head.rotation.y = r() * 6;
      f.lookAt(0, 0, 0); f.rotation.x += -0.1;
      G.add(f);
    };
    const toadstool = (x: number, z: number, h: number) => {
      const t = new THREE.Group(); t.position.set(x, 0, z);
      t.add(mesh(new THREE.CylinderGeometry(h * 0.18, h * 0.24, h, 12), 0xfff3dc, [0, h / 2, 0]));
      const capR = h * 0.65;
      t.add(mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0xe8453c, [0, h * 0.95, 0], [capR, capR * 0.65, capR]));
      for (let i = 0; i < 6; i++) { const a = r() * 6, e = 0.3 + r() * 0.7; const sp = mesh(SPH_LO, 0xffffff, [Math.cos(a) * capR * Math.sin(e) * 0.95, h * 0.95 + capR * 0.65 * Math.cos(e) * 0.95, Math.sin(a) * capR * Math.sin(e) * 0.95], [capR * 0.13, capR * 0.06, capR * 0.13]); sp.lookAt(t.position.x + sp.position.x * 3, sp.position.y * 3, t.position.z + sp.position.z * 3); sp.userData.noOutline = true; t.add(sp); }
      G.add(t);
    };
    const count = quality === 'high' ? 30 : 18;
    for (let i = 0; i < count; i++) {
      const a = (i + r() * 0.6) / count * Math.PI * 2, rr = ARENA_R + 3 + r() * 6;
      const k = r();
      if (k < 0.45) flower(Math.cos(a) * rr, Math.sin(a) * rr, 6 + r() * 6, 0);
      else if (k < 0.75) flower(Math.cos(a) * rr, Math.sin(a) * rr, 5 + r() * 4, 1);
      else toadstool(Math.cos(a) * rr, Math.sin(a) * rr, 2.5 + r() * 3);
    }
  }

  private far(): void {
    const r = rng(41);
    const G = this.group;
    // lollipop trees
    const trunkG = new THREE.CylinderGeometry(0.8, 1.2, 10, 8); trunkG.translate(0, 5, 0);
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, d = 70 + r() * 60;
      const t = new THREE.Group(); t.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      const s = 1.0 + r() * 0.9; t.scale.setScalar(s);
      t.add(mesh(trunkG, 0x8a5a34, [0, 0, 0]));
      const green = [0x4fb043, 0x5cbf3a, 0x3f9a3a][Math.floor(r() * 3)];
      for (let j = 0; j < 4; j++) t.add(mesh(SPH_LO, green, [(r() - 0.5) * 6, 11 + r() * 4, (r() - 0.5) * 6], [4 + r() * 2, 3.5 + r() * 2, 4 + r() * 2]));
      G.add(t);
    }
    // rolling hills
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2 + r() * 0.3, d = 150 + r() * 60;
      const h = mesh(SPH_LO, [0x6cc04a, 0x5cb043, 0x7bd45a][i % 3], [Math.cos(a) * d, -10, Math.sin(a) * d], [50 + r() * 40, 22 + r() * 18, 40 + r() * 30]);
      h.castShadow = false; h.userData.noOutline = true; G.add(h);
    }
  }

  /** Clouds drift, flower heads nod, bubbles bob; the sun's shadow box follows the hero. */
  update(dt: number, focus: THREE.Vector3): void {
    this.t += dt;
    for (const c of this.clouds) { c.userData.a += c.userData.v * dt; c.position.x = Math.cos(c.userData.a) * c.userData.d; c.position.z = Math.sin(c.userData.a) * c.userData.d; }
    for (let i = 0; i < this.flowers.length; i++) this.flowers[i].rotation.z = Math.sin(this.t * 0.8 + i) * 0.06;
    for (const f of this.anims) f(this.t, dt);
    this.sun.position.set(focus.x + this.sunAt.x, this.sunAt.y, focus.z + this.sunAt.z);
    this.sun.target.position.set(focus.x, 0, focus.z);
  }
}
