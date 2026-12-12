// The game itself: Biscuit runs about the meadow with the camera behind, every gun fires by itself at the nearest
// critter, crumbs give experience, each level offers three cards (a new gun, a gun upgrade or a perk), ten waves with
// Sir Wobblesworth on the last. Rendering lives in src/render; this file owns the rules, the camera and the flow.

import * as THREE from 'three';
import { KINDS, WAVES, AREAS, BOSS_WAVE, GUNS, PERKS, MAX_GUNS, MAX_GUN_LV, areaIndex, magOf, type AreaKey, type AreaDef, type BossDef, type Kind, type GunId, type PerkId } from './data';
import { ARENA_R, type World } from './render/world';
import { MouseModel, type Hero } from './render/mouse';
import { Critters } from './render/critters';
import { makeBoss } from './render/bosses';
import { Fx, Pool } from './render/fx';
import { toon, ownToon } from './render/toon';
import type { Input } from './input';
import type { Audio } from './audio/audio';

export type Phase = 'menu' | 'play' | 'levelup' | 'paused' | 'over' | 'won';

interface Enemy { kind: Kind; x: number; z: number; y: number; vx: number; vz: number; hp: number; max: number; r: number; yaw: number; t: number; flash: number; spawn: number; cd: number; acorn: number; dead: boolean; kx: number; kz: number;
  /** 0.6.0 hit reactions: a spin from the hit, a stagger (big ones), chilli burn */ spin: number; spinV: number; stun: number; burn: number; burnD: number; burnT: number }
interface Shot { kind: GunId | 'spit' | 'blob'; age?: number; x: number; y: number; z: number; vx: number; vz: number; vy: number; dmg: number; life: number; r: number; pierce: number; hits: Enemy[]; foe: boolean; blast: number; s: number }
interface Crumb { x: number; z: number; y: number; v: number; t: number; pull: boolean; berry: boolean; vy: number }
export interface Gun { id: GunId; lv: number; cd: number; ammo: number; rl: number }
export interface Card { type: 'gun' | 'perk'; id: GunId | PerkId; lv: number; name: string; text: string; isNew: boolean }
export interface RunStats { wave: number; kills: number; level: number; time: number; guns: Gun[]; won: boolean; best: number; area: AreaKey; hp: number }

export interface Hooks {
  dmg(p: THREE.Vector3, n: number, crit: boolean, key?: object): void;
  /** a gun's name, big and gold, over the action (0.6.0) */
  callout?(title: string, sub: string, colour: string): void;
  banner(big: string, small?: string, gold?: string): void;
  levelUp(cards: Card[]): void;
  end(s: RunStats): void;
  bossBar(show: boolean, k: number, name?: string): void;
  shake(): void;
  bossCard?(name: string, title: string, colour: number): void;
}

const Q = new URLSearchParams(location.search);
const TAU = Math.PI * 2;
const wrap = (a: number) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const v3 = new THREE.Vector3();

export class Game {
  phase: Phase = 'menu';
  hero: Hero = new MouseModel();
  critters = new Critters();
  boss = makeBoss('meadow');
  area: AreaKey = 'meadow';
  get A(): AreaDef { return AREAS[areaIndex(this.area)]; }
  get B(): BossDef { return this.A.boss; }
  fx: Fx;
  // player
  px = 0; pz = 6; pvx = 0; pvz = 0; facing = Math.PI; hp = 100; maxHp = 100; inv = 0; hurtT = 0;
  roll = -1; rollCd = 0; rollDx = 0; rollDz = 0;
  xp = 0; level = 1; need = 6; pendingLevels = 0;
  guns: Gun[] = [];
  perks: Partial<Record<PerkId, number>> = {};
  kills = 0; time = 0;
  // world
  enemies: Enemy[] = []; shots: Shot[] = []; crumbs: Crumb[] = [];
  wave = 0; waveT = 0; queue: Kind[] = []; spawnEvery = 1; spawnT = 0; breather = 0;
  bossOn = false; bossHp = 0; bossX = 0; bossZ = -14; bossY = 0; bossState = 'idle'; bossT = 0; bossFlash = 0; bossVy = 0; bossTx = 0; bossTz = 0; bossMove = 0; bossSquash = 0; bossYaw = 0;
  // camera
  camYaw = 0; camShake = 0; autoCam = 1; slowMo = 1; slowT = 0;
  /** a split-second freeze on big hits (hit-stop), and the gun's push on the camera */
  hitStop = 0; camKick = 0;
  private stepDist = 0; private stepSide = 1;
  camOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private introT = 0; private introMax = 3.3;
  showNumbers = true;
  endT = -1;
  /** the title stage (0.5.0): idle bits on a timer, a wave hello when a menu button is pressed */
  private idleKind: 'twirl' | 'sniff' | 'look' | '' = ''; private idleT = 0; private idleNext = 2.5; private helloT = -1;
  private podium = new THREE.Group(); private stars = new THREE.Group(); private pets: { a: number; r: number; k: Kind; ph: number }[] = [];
  private stageT = 0;
  private fired = false;
  private grid = new Map<number, Enemy[]>();
  private shotPools: Record<string, Pool>;
  private crumbPool: Pool; private berryPool: Pool; private acornPool: Pool; private markerPool: Pool;
  private bossRing: THREE.Mesh;
  private ringGeoBossShock: THREE.Mesh;
  private shockR = -1;
  // 0.6.0: the gun in Biscuit's paws, its reload and swap, lightning bolts, health bars, trails, the pickup ring
  held: GunId = 'cork'; private holdT = 0; private swapT = -1; private reloadT = -1; private heldKick = 0; private aimPitch = 0;
  private bolts: { pts: THREE.Vector3[]; t: number; max: number; w: number }[] = [];
  private callQ: { t: string; s: string; c: string }[] = [];
  private quiet = false;
  private hpBg: Pool; private hpFg: Pool; private streaks: Pool; private boltPool: Pool;
  private pickRing: THREE.Group;
  private zapAgain: { t: number; lv: number }[] = [];
  best = 0;
  god = Q.has('god');

  constructor(private scene: THREE.Scene, public camera: THREE.PerspectiveCamera, public world: World, public input: Input, public audio: Audio, public hooks: Hooks) {
    scene.add(this.hero.root, this.critters.group, this.boss.root);
    this.boss.root.visible = false;
    this.fx = new Fx(scene, camera);
    const g = this.fx.group;
    const sphere = new THREE.SphereGeometry(1, 12, 8);
    const corkG = new THREE.CylinderGeometry(0.1, 0.12, 0.26, 10); corkG.rotateX(Math.PI / 2);
    const rocketG = new THREE.CapsuleGeometry(0.11, 0.34, 4, 10); rocketG.rotateX(Math.PI / 2);
    const seedG = new THREE.SphereGeometry(1, 8, 6); seedG.scale(0.07, 0.05, 0.13);
    const bubbleMat = new THREE.MeshToonMaterial({ color: 0xcfefff, transparent: true, opacity: 0.5, emissive: 0x2a5a7a, depthWrite: false });
    // soap-film rainbow sliding round the edge of every bubble
    bubbleMat.onBeforeCompile = sh => {
      sh.uniforms.uT = this.bubbleT;
      sh.fragmentShader = 'uniform float uT;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
        float bf = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        vec3 film = 0.5 + 0.5 * cos(6.2832 * (bf * 1.6 + normal.y * 0.4 + uT * 0.3 + vec3(0.0, 0.33, 0.67)));
        outgoingLight = mix(outgoingLight, film * 1.1, smoothstep(0.3, 0.9, bf) * 0.75);
        outgoingLight += vec3(1.0) * smoothstep(0.96, 0.98, dot(normal, normalize(vec3(-0.4, 0.6, 0.7))));
        diffuseColor.a = mix(diffuseColor.a, 0.9, smoothstep(0.5, 1.0, bf));
        #include <opaque_fragment>`);
    };
    this.shotPools = {
      cork: new Pool(corkG, toon(0xd9a36a), 120, g, 0.02),
      pea: new Pool(sphere, toon(0x7bd45a), 260, g),
      seed: new Pool(seedG, toon(0x4a3426), 200, g),
      bubble: new Pool(sphere, bubbleMat, 60, g),
      rocket: new Pool(rocketG, toon(0xff6b6b), 30, g, 0.02),
      spit: new Pool(sphere, toon(0xff9a3c), 80, g, 0.02),
      blob: new Pool(sphere, ownToon(0xff5a7a), 120, g, 0.025),
      chilli: new Pool(sphere, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), 260, g),
      champ: new Pool(corkG, toon(0xd9a36a), 12, g, 0.02),
    };
    this.shotPools.chilli.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(260 * 3).fill(1), 3);
    // health bars over hurt critters: a dark back and a coloured fill, both facing the camera
    const bar = new THREE.PlaneGeometry(1, 1);
    this.hpBg = new Pool(bar, new THREE.MeshBasicMaterial({ color: 0x3a2418, depthWrite: false, toneMapped: false, fog: false }), 260, g);
    this.hpFg = new Pool(bar, new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: false, toneMapped: false, fog: false }), 260, g);
    this.hpFg.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(260 * 3).fill(1), 3);
    this.hpBg.mesh.renderOrder = 7; this.hpFg.mesh.renderOrder = 8;
    // short streaks behind every shot, and the static zapper's lightning
    const unit = new THREE.BoxGeometry(1, 1, 1); unit.translate(0, 0, -0.5);
    this.streaks = new Pool(unit, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }), 420, g);
    this.streaks.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(420 * 3).fill(1), 3);
    this.boltPool = new Pool(unit, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }), 240, g);
    this.boltPool.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(240 * 3).fill(1), 3);
    this.boltPool.mesh.renderOrder = 6;
    // the pickup ring: a soft glow under Biscuit showing how far crumbs get pulled in
    this.pickRing = new THREE.Group();
    const pr = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xb8f07a, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
    const pd = new THREE.Mesh(new THREE.CircleGeometry(0.93, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xd8ff9a, transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false }));
    pr.renderOrder = pd.renderOrder = 1; this.pickRing.add(pd, pr); this.pickRing.visible = false; g.add(this.pickRing);
    const crumbG = new THREE.CylinderGeometry(0.2, 0.2, 0.16, 3); crumbG.rotateY(0.3);
    this.crumbPool = new Pool(crumbG, toon(0xffffff, { emissive: 0x332200 }), 500, g, 0.02);
    this.crumbPool.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(500 * 3).fill(1), 3);
    this.berryPool = new Pool(sphere, toon(0xf2364e), 20, g, 0.02);
    const acornG = new THREE.SphereGeometry(1, 12, 10); acornG.scale(0.24, 0.3, 0.24);
    this.acornPool = new Pool(acornG, toon(0xc98a3c), 12, g, 0.025);
    const markG = new THREE.RingGeometry(0.75, 1, 40); markG.rotateX(-Math.PI / 2);
    this.markerPool = new Pool(markG, new THREE.MeshBasicMaterial({ color: 0xff4f6b, transparent: true, opacity: 0.6, depthWrite: false }), 4, g);
    this.bossRing = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff2a55, transparent: true, opacity: 0.4, depthWrite: false }));
    const edge = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false })); edge.position.y = 0.01; this.bossRing.add(edge);
    this.bossRing.visible = false; g.add(this.bossRing);
    this.ringGeoBossShock = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    this.ringGeoBossShock.visible = false; g.add(this.ringGeoBossShock);
    this.reset();
  }

  /** Best wave reached in an area (11 = cleared). The meadow keeps its 0.1.0 key. */
  static bestKey(k: AreaKey): string { return k === 'meadow' ? 'squeakshot.best' : 'squeakshot.best.' + k; }
  /** The scrapbook (0.5.0): every critter kind and boss Biscuit has met, kept between visits. */
  private static seenSet: Set<string> | null = null;
  static seen(): Set<string> {
    if (!Game.seenSet) { Game.seenSet = new Set(); try { for (const k of JSON.parse(localStorage.getItem('squeakshot.seen') || '[]')) Game.seenSet.add(String(k)); } catch { /* ignore */ } }
    return Game.seenSet;
  }
  static see(k: string): void { const s = Game.seen(); if (s.has(k)) return; s.add(k); try { localStorage.setItem('squeakshot.seen', JSON.stringify([...s])); } catch { /* ignore */ } }

  static bestOf(k: AreaKey): number { try { return Number(localStorage.getItem(Game.bestKey(k)) || 0); } catch { return 0; } }

  /** Swap in an area's boss and its volley colour (the world itself is rebuilt by World.build). */
  setArea(k: AreaKey): void {
    this.area = k;
    this.scene.remove(this.boss.root);
    this.boss.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    this.boss = makeBoss(k); this.boss.root.visible = false; this.scene.add(this.boss.root);
    (this.shotPools.blob.mesh.material as THREE.MeshToonMaterial).color.setHex(this.B.blob);
    this.best = Game.bestOf(k);
    this.critters.setShadow(k === 'meadow' || k === 'doorstep' ? 0x1d4a1a : 0x2a2030);
    this.fx.printColour = ({ meadow: 0x2f5a1f, doorstep: 0x4a3a2a, kitchen: 0x6a4a30, toys: 0x5a3a5a, bath: 0x3a6a8a, cellar: 0x141018 } as Record<AreaKey, number>)[k];
    this.fx.clear();
    this.buildStage();
  }

  /** The winner's podium (a cheese wheel with a rosette) and the dizzy stars for a loss. */
  private buildStage(): void {
    const P = this.podium;
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.0, 0.5, 40), toon(0xffd25c));
    wheel.position.y = 0.25; wheel.castShadow = wheel.receiveShadow = true; P.add(wheel);
    const rind = new THREE.Mesh(new THREE.TorusGeometry(0.97, 0.05, 8, 40), toon(0xe8a93a)); rind.rotation.x = Math.PI / 2; rind.position.y = 0.5; P.add(rind);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + (i % 2) * 0.2, y = 0.13 + (i % 3) * 0.12;
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.05 + (i % 3) * 0.025, 14), toon(0xd8962a, { rim: false }));
      hole.position.set(Math.sin(a) * 0.985, y, Math.cos(a) * 0.985); hole.lookAt(hole.position.x * 2, y, hole.position.z * 2); P.add(hole);
    }
    for (let i = 0; i < 5; i++) { const t = new THREE.Mesh(new THREE.CircleGeometry(0.06 + (i % 2) * 0.03, 12), toon(0xd8962a, { rim: false })); t.rotation.x = -Math.PI / 2; t.position.set(Math.sin(i * 2.4) * 0.6, 0.502, Math.cos(i * 2.4) * 0.6); P.add(t); }
    // the rosette on the front, with a gold "1"
    const ros = new THREE.Group(); ros.position.set(0, 0.28, 1.02); P.add(ros);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 20), toon(0xff5a7a)); disc.rotation.x = Math.PI / 2; ros.add(disc);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 20), toon(0xffc83d)); inner.rotation.x = Math.PI / 2; inner.position.z = 0.01; ros.add(inner);
    for (const sx of [-1, 1]) { const tail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.26, 0.02), toon(0xff5a7a)); tail.position.set(sx * 0.07, -0.24, -0.01); tail.rotation.z = sx * 0.25; ros.add(tail); }
    P.visible = false; this.scene.add(P);
    // three little gold stars that circle a dazed head
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.05 : 0.12, a = i / 10 * Math.PI * 2; if (i) shape.lineTo(Math.sin(a) * r, Math.cos(a) * r); else shape.moveTo(0, r); }
    const sg = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1 }); sg.center();
    for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(sg, toon(0xffd84a, { emissive: 0x5a3a00 })); this.stars.add(st); }
    this.stars.visible = false; this.scene.add(this.stars);
    // a few critters bounce about behind Biscuit on the title screen
    this.pets = [{ a: -0.9, r: 3.2, k: 'gummy', ph: 0 }, { a: 0.4, r: 3.8, k: 'buzz', ph: 1.3 }, { a: 1.3, r: 3.0, k: 'mini', ph: 2.1 }, { a: -0.2, r: 4.6, k: 'chomper', ph: 0.7 }];
  }

  /** A wave hello (title screen, when a menu button is pressed). */
  heroWave(): void { if (this.phase === 'menu' && this.helloT < 0) this.helloT = 0; }

  // ------------------------------------------------------------------ flow

  reset(): void {
    this.px = 0; this.pz = 8; this.pvx = this.pvz = 0; this.facing = Math.PI; this.camYaw = 0;
    this.hp = this.maxHp = 100; this.inv = 0; this.hurtT = 0; this.roll = -1; this.rollCd = 0;
    this.xp = 0; this.level = 1; this.need = 6; this.pendingLevels = 0;
    this.guns = [{ id: 'cork', lv: 1, cd: 0.3, ammo: magOf('cork', 1), rl: 0 }]; this.perks = {};
    this.held = 'cork'; this.holdT = 0; this.swapT = -1; this.reloadT = -1; this.bolts = []; this.callQ = []; this.zapAgain = []; this.hero.setGun?.('cork');
    this.kills = 0; this.time = 0;
    this.enemies = []; this.shots = []; this.crumbs = [];
    this.wave = 0; this.queue = []; this.breather = 1.2; this.bossOn = false; this.boss.root.visible = false; this.hooks.bossBar(false, 0);
    this.slowMo = 1; this.endT = -1; this.shockR = -1; this.hitStop = 0; this.camKick = 0; this.fx?.clear(); this.ringGeoBossShock.visible = false; this.bossRing.visible = false;
    this.podium.visible = false; this.stars.visible = false; this.stageT = 0;
    const sw = Number(Q.get('wave') || 0);
    if (sw > 1) { this.wave = sw - 1; this.quiet = true; for (let i = 1; i < Math.min(sw, 8); i++) this.applyCard(this.offer()[0]); this.quiet = false; }
    const gq = Q.get('guns'); if (gq) { this.quiet = true; for (const id of gq.split(',') as GunId[]) if (GUNS[id]) this.applyCard({ type: 'gun', id, lv: 1, name: '', text: '', isNew: true }); this.quiet = false; }
  }

  start(): void { this.reset(); this.phase = 'play'; this.input.enabled = true; this.audio.music(this.A.music); }

  private mult(p: PerkId, per: number): number { return 1 + (this.perks[p] ?? 0) * per; }
  get speed(): number { return 6.2 * this.mult('paws', 0.12); }
  get dmgMult(): number { return this.mult('teeth', 0.15); }
  get rateMult(): number { return this.mult('quick', 0.12); }
  get magnet(): number { return 2.6 * this.mult('whiskers', 0.4); }

  // ------------------------------------------------------------------ level-up cards

  offer(): Card[] {
    const pool: Card[] = [];
    for (const g of this.guns) if (g.lv < MAX_GUN_LV) pool.push({ type: 'gun', id: g.id, lv: g.lv + 1, name: GUNS[g.id].name, text: '', isNew: false });
    if (this.guns.length < MAX_GUNS) for (const id of Object.keys(GUNS) as GunId[]) if (!this.guns.some(g => g.id === id)) pool.push({ type: 'gun', id, lv: 1, name: GUNS[id].name, text: GUNS[id].blurb, isNew: true });
    for (const id of Object.keys(PERKS) as PerkId[]) { const n = this.perks[id] ?? 0; if (id !== 'snack' && n < PERKS[id].max) pool.push({ type: 'perk', id, lv: n + 1, name: PERKS[id].name, text: PERKS[id].blurb, isNew: n === 0 }); }
    // new guns are a bit more likely early on
    const weight = (c: Card) => c.type === 'gun' && c.isNew ? (this.guns.length < 3 ? 3 : 1.6) : c.type === 'gun' ? 1.4 : 1;
    const out: Card[] = [];
    while (out.length < 3 && pool.length) {
      const tot = pool.reduce((s, c) => s + weight(c), 0);
      let r = Math.random() * tot, i = 0;
      for (; i < pool.length - 1; i++) { r -= weight(pool[i]); if (r <= 0) break; }
      out.push(pool.splice(i, 1)[0]);
    }
    while (out.length < 3) out.push({ type: 'perk', id: 'snack', lv: 1, name: PERKS.snack.name, text: PERKS.snack.blurb, isNew: false });
    return out;
  }

  applyCard(c: Card): void {
    if (c.type === 'gun') {
      const g = this.guns.find(x => x.id === c.id);
      if (g) { g.lv = c.lv; g.ammo = magOf(g.id, g.lv); g.rl = 0; } else this.guns.push({ id: c.id as GunId, lv: 1, cd: 0.2, ammo: magOf(c.id as GunId, 1), rl: 0 });
      // its name goes up in lights once play carries on
      const G = GUNS[c.id as GunId];
      if (!this.quiet) this.callQ.push({ t: G.name.toUpperCase(), s: c.isNew || !g ? 'NEW GUN!' : `LEVEL ${c.lv}`, c: G.colour });
    } else {
      const id = c.id as PerkId;
      this.perks[id] = (this.perks[id] ?? 0) + 1;
      if (id === 'cheese') { this.maxHp += 25; this.hp = Math.min(this.maxHp, this.hp + 25); }
      if (id === 'snack') this.hp = Math.min(this.maxHp, this.hp + 40);
    }
  }

  pick(c: Card): void {
    this.applyCard(c);
    this.audio.play('chime');
    this.pendingLevels--;
    if (this.pendingLevels > 0) { this.hooks.levelUp(this.offer()); return; }
    this.phase = 'play'; this.input.enabled = true;
    this.flushCallouts();
  }

  private flushCallouts(): void {
    if (!this.callQ.length || !this.hooks.callout) { this.callQ = []; return; }
    const q = this.callQ.slice(-2); this.callQ = [];
    q.forEach((c, i) => setTimeout(() => this.hooks.callout!(c.t, c.s, c.c), 250 + i * 1500));
    // the newest gun goes straight into his paws
    const last = this.guns.find(g => GUNS[g.id].name.toUpperCase() === q[q.length - 1].t);
    if (last && GUNS[last.id].hold !== 'none') this.holdGun(last.id);
  }

  /** Flip another gun into Biscuit's paws. */
  private holdGun(id: GunId): void {
    if (id === this.held) return;
    this.held = id; this.holdT = 0; this.swapT = 0; this.reloadT = -1;
    this.hero.setGun?.(id);
    this.audio.play('swap', 0.45);
  }

  // ------------------------------------------------------------------ the frame

  update(rawDt: number): void {
    const frozen = this.hitStop > 0;
    if (frozen) this.hitStop -= rawDt;
    const dt = frozen ? 0 : rawDt * this.slowMo;
    if (this.slowT > 0) { this.slowT -= rawDt; if (this.slowT <= 0) this.slowMo = 1; }
    this.input.poll(performance.now());
    const playing = this.phase === 'play';
    if (playing && !frozen) this.step(dt);
    else if (this.phase === 'menu') this.menuIdle(rawDt);
    if (this.endT >= 0 && this.phase === 'play') { this.endT -= rawDt; if (this.endT < 0) this.finish(); }
    this.draw(playing ? dt : 0, rawDt);
    this.updateCamera(rawDt);
  }

  private menuIdle(dt: number): void {
    this.time += dt;
    this.px = 0; this.pz = 8;
    this.camYaw = Math.PI + 0.5 + Math.sin(this.time * 0.15) * 0.25;
    this.facing = this.camYaw + 0.35 + Math.sin(this.time * 0.5) * 0.15;
    // idle bits: twirl the popper, sniff the air, look about
    if (this.idleKind) { this.idleT += dt / (this.idleKind === 'twirl' ? 1.1 : this.idleKind === 'sniff' ? 0.9 : 1.6); if (this.idleT >= 1) { this.idleKind = ''; this.idleNext = 2.5 + Math.random() * 3; } }
    else if ((this.idleNext -= dt) <= 0) { const r = Math.random(); this.idleKind = r < 0.45 ? 'twirl' : r < 0.75 ? 'sniff' : 'look'; this.idleT = 0; if (this.idleKind === 'twirl') this.audio.play('tick', 0.25, 1.6); }
    if (this.idleKind === 'look') this.facing += Math.sin(this.idleT * Math.PI) * 0.6;
    if (this.helloT >= 0) { this.helloT += dt / 1.2; if (this.helloT >= 1) this.helloT = -1; }
  }

  private step(dt: number): void {
    this.time += dt;
    const inp = this.input;
    // ---- move
    const m = inp.move();
    const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw), rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw);
    let dx = fx * m.y + rx * m.x, dz = fz * m.y + rz * m.x;
    if (Q.has('bot')) { const a = this.time * 0.6; dx = Math.cos(a); dz = Math.sin(a); }
    const mag = Math.min(1, Math.hypot(dx, dz));
    this.camYaw += inp.turn(dt);
    if (this.endT < 0) this.camYaw -= m.x * 0.85 * dt * this.autoCam * (m.y < -0.3 ? 0.3 : 1);
    this.rollCd -= dt;
    if (inp.takeRoll() && this.rollCd <= 0 && this.roll < 0) {
      const l = Math.hypot(dx, dz);
      if (l > 0.2) { this.rollDx = dx / l; this.rollDz = dz / l; } else { this.rollDx = Math.sin(this.facing); this.rollDz = Math.cos(this.facing); }
      this.roll = 0; this.rollCd = 0.75; this.audio.play('roll', 0.8); this.fx.puff(this.px, 0.2, this.pz, 0.5, 0xf0e6d0);
    }
    if (this.roll >= 0) {
      this.roll += dt / 0.36;
      // a trail of dust and a scuff on the floor through the roll
      if (Math.random() < 0.7) this.fx.puff(this.px - this.rollDx * 0.3 + rand(-0.2, 0.2), 0.15, this.pz - this.rollDz * 0.3 + rand(-0.2, 0.2), rand(0.22, 0.36), this.dustColour(), 0.4, 0.5);
      this.pvx = this.rollDx * 14; this.pvz = this.rollDz * 14;
      if (this.roll >= 1) { this.roll = -1; }
    } else {
      const tx = dx * this.speed, tz = dz * this.speed;
      const k = 1 - Math.exp(-dt * 14);
      this.pvx += (tx - this.pvx) * k; this.pvz += (tz - this.pvz) * k;
    }
    if (this.endT >= 0 && this.hp <= 0) { this.pvx = this.pvz = 0; }
    this.px += this.pvx * dt; this.pz += this.pvz * dt;
    this.collide();
    // paw prints behind Biscuit, left and right
    if (this.roll < 0) {
      this.stepDist += Math.hypot(this.pvx, this.pvz) * dt;
      if (this.stepDist > 0.42) {
        this.stepDist = 0; this.stepSide = -this.stepSide;
        const yaw = Math.atan2(this.pvx, this.pvz), ox = Math.cos(yaw) * 0.15 * this.stepSide, oz = -Math.sin(yaw) * 0.15 * this.stepSide;
        this.fx.print(this.px + ox, this.pz + oz, yaw);
      }
    }
    this.inv -= dt; this.hurtT -= dt;

    // ---- facing: at the target when shooting, else where we run
    const tgt = this.nearest(this.px, this.pz, 18, true);
    let want = this.facing;
    if (tgt) want = Math.atan2(tgt.x - this.px, tgt.z - this.pz);
    else if (mag > 0.1) want = Math.atan2(dx, dz);
    this.facing += wrap(want - this.facing) * (1 - Math.exp(-dt * 14));
    // the gun tips up at a tall target (the boss), and the swap and reload animations run on
    const pitchWant = tgt ? Math.atan2(Math.max(0, tgt.y - 0.75), Math.max(1.5, Math.hypot(tgt.x - this.px, tgt.z - this.pz))) : 0;
    this.aimPitch += (pitchWant - this.aimPitch) * (1 - Math.exp(-dt * 10));
    this.holdT += dt;
    if (this.swapT >= 0) { this.swapT += dt / 0.32; if (this.swapT >= 1) this.swapT = -1; }
    if (this.reloadT >= 0) { const g = this.guns.find(x => x.id === this.held); this.reloadT += dt / Math.max(0.3, (g ? GUNS[g.id].reload : 0.6)); if (this.reloadT >= 1 || !g || g.rl <= 0) this.reloadT = -1; }

    this.updateGuns(dt);
    this.updateShots(dt);
    this.updateEnemies(dt);
    if (this.bossOn) this.updateBoss(dt);
    this.updateCrumbs(dt);
    this.updateWaves(dt);
  }

  private dustColour(): number { return ({ meadow: 0xe8f0d0, doorstep: 0xf0e6d0, kitchen: 0xfff6ea, toys: 0xfff0f6, bath: 0xe8f6ff, cellar: 0xb8aec8 } as Record<AreaKey, number>)[this.area]; }

  /** The camera gets a small push back with every shot, harder for the big guns. */
  private kick(n: number): void { this.camKick = Math.min(0.5, this.camKick + n); }

  private collide(): void {
    for (const b of this.world.blocks) {
      const dx = this.px - b.x, dz = this.pz - b.z, d = Math.hypot(dx, dz), min = b.r + 0.45;
      if (d < min && d > 1e-4) { this.px = b.x + dx / d * min; this.pz = b.z + dz / d * min; }
    }
    const d = Math.hypot(this.px, this.pz), lim = ARENA_R - 1;
    if (d > lim) { this.px *= lim / d; this.pz *= lim / d; }
  }

  // ------------------------------------------------------------------ guns

  private nearest(x: number, z: number, range: number, front = false): { x: number; z: number; y: number; e: Enemy | null } | null {
    let best: Enemy | null = null, bs = 1e9;
    const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw);
    for (const e of this.enemies) {
      if (e.dead || e.spawn < 1) continue;
      const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz);
      if (d > range) continue;
      const s = d * (front && (dx * fx + dz * fz) / (d || 1) < -0.2 ? 1.7 : 1);
      if (s < bs) { bs = s; best = e; }
    }
    if (this.bossOn && this.bossHp > 0) {
      const d = Math.hypot(this.bossX - x, this.bossZ - z) - this.B.r * 0.6;
      if (d < range && d < bs) return { x: this.bossX, z: this.bossZ, y: this.bossY + 1.8, e: null };
    }
    return best ? { x: best.x, z: best.z, y: best.y + best.r * 0.8, e: best } : null;
  }

  private shoot(kind: GunId, ang: number, dmg: number, speed: number, range: number, o: Partial<Shot> = {}): void {
    const sx = this.px + Math.sin(this.facing) * 0.55, sz = this.pz + Math.cos(this.facing) * 0.55;
    const life = range / speed;
    this.shots.push({ kind, x: sx, y: 0.7, z: sz, vx: Math.sin(ang) * speed, vz: Math.cos(ang) * speed, vy: 0, dmg: dmg * this.dmgMult, life, r: 0.25, pierce: 0, hits: [], foe: false, blast: 0, s: 1, ...o });
  }

  private updateGuns(dt: number): void {
    this.fired = false;
    // a second zap from a level 5 static zapper, a beat after the first
    for (let i = this.zapAgain.length - 1; i >= 0; i--) { const z = this.zapAgain[i]; z.t -= dt; if (z.t <= 0) { this.zapAgain.splice(i, 1); const t = this.nearest(this.px, this.pz, GUNS.zap.range, true); if (t) this.zap(t, z.lv); } }
    for (const g of this.guns) {
      const G = GUNS[g.id], L = g.lv;
      if (g.id === 'acorn') continue;
      // reloading: no shots till the magazine is full again
      if (g.rl > 0) { g.rl -= dt * this.rateMult; if (g.rl <= 0) { g.rl = 0; g.ammo = magOf(g.id, L); } continue; }
      g.cd -= dt * this.rateMult * 1.12;
      if (g.cd > 0) continue;
      let rate = G.rate;
      if (g.id === 'cork' && L >= 4) rate *= 1.3;
      if (g.id === 'pea' && L >= 2) rate *= 1.25;
      const range = G.range + (g.id === 'seed' && L >= 4 ? 3 : 0) + (g.id === 'chilli' && L >= 4 ? G.range * 0.25 : 0);
      const t = this.nearest(this.px, this.pz, range, true);
      if (!t) { g.cd = 0.05; continue; }
      g.cd += 1 / rate;
      if (g.cd < 0) g.cd = 0;
      const ang = Math.atan2(t.x - this.px, t.z - this.pz);
      const dist = Math.hypot(t.x - this.px, t.z - this.pz);
      switch (g.id) {
        case 'cork': {
          const n = L >= 5 ? 3 : L >= 3 ? 2 : 1, dmg = G.dmg * (L >= 2 ? 1.3 : 1);
          for (let i = 0; i < n; i++) this.shoot('cork', ang + (i - (n - 1) / 2) * 0.13, dmg, G.speed, range + 2);
          this.audio.play('cork', 0.7);
          break;
        }
        case 'pea': {
          const n = L >= 4 ? 2 : 1, dmg = G.dmg * (L >= 3 ? 1.3 : 1) * (L >= 5 ? 1.3 : 1);
          for (let i = 0; i < n; i++) this.shoot('pea', ang + (n > 1 ? (i - 0.5) * 0.16 : 0) + rand(-0.05, 0.05), dmg, G.speed, range + 2, { r: 0.18, s: 0.12 });
          this.audio.play('pea', 0.45);
          break;
        }
        case 'seed': {
          const n = 5 + (L >= 2 ? 2 : 0) + (L >= 4 ? 2 : 0), dmg = G.dmg * (L >= 3 ? 1.3 : 1) * (L >= 5 ? 1.4 : 1);
          for (let i = 0; i < n; i++) this.shoot('seed', ang + (i - (n - 1) / 2) * 0.12 + rand(-0.03, 0.03), dmg, G.speed * rand(0.9, 1.1), range, { r: 0.2 });
          this.audio.play('seed', 0.6);
          break;
        }
        case 'bubble': {
          const n = L >= 4 ? 2 : 1, dmg = G.dmg * (L >= 3 ? 1.3 : 1);
          const pierce = 3 + (L >= 2 ? 2 : 0) + (L >= 5 ? 3 : 0), size = L >= 3 ? 0.75 : 0.55;
          for (let i = 0; i < n; i++) this.shoot('bubble', ang + (n > 1 ? (i - 0.5) * 0.35 : 0), dmg, G.speed, range, { r: size, s: size, pierce, y: 0.8 });
          this.audio.play('bubble', 0.6);
          break;
        }
        case 'rocket': {
          const n = L >= 4 ? 2 : 1, dmg = G.dmg * (L >= 3 ? 1.4 : 1), blast = 2.6 * (L >= 2 ? 1.3 : 1) * (L >= 5 ? 1.4 : 1);
          for (let i = 0; i < n; i++) this.shoot('rocket', ang + (n > 1 ? (i - 0.5) * 0.3 : 0), dmg, G.speed, Math.max(dist + 1, 4), { blast, r: 0.35, y: 0.9 });
          this.audio.play('rocket', 0.6);
          break;
        }
        case 'chilli': {
          // a stream of sauce blobs that grow and fade; each can go through one critter
          const dmg = G.dmg * (L >= 2 ? 1.3 : 1), spread = L >= 3 ? 0.34 : 0.22, n = L >= 3 ? 3 : 2;
          for (let i = 0; i < n; i++) this.shoot('chilli', ang + rand(-spread, spread), dmg, G.speed * rand(0.85, 1.1), range, { r: 0.3, s: 0.16, pierce: 1, y: 0.65, age: 0 });
          if (g.ammo % 3 === 0) this.audio.play('squirt', 0.35, rand(0.9, 1.15));
          break;
        }
        case 'zap': {
          this.zap(t, L);
          if (L >= 5) this.zapAgain.push({ t: 0.16, lv: L });
          break;
        }
        case 'champ': {
          const n = L >= 4 ? 2 : 1, dmg = G.dmg * (L >= 2 ? 1.3 : 1) * (L >= 5 ? 1.4 : 1);
          for (let i = 0; i < n; i++) this.shoot('champ', ang + (n > 1 ? (i - 0.5) * 0.12 : 0), dmg, G.speed, range, { r: 0.55, s: 2.4, pierce: 99, y: 0.85, blast: L >= 3 ? (L >= 5 ? 3.2 : 2.4) : 0 });
          this.audio.play('champ', 0.85);
          // the cork's kick shoves Biscuit back a step
          this.pvx -= Math.sin(this.facing) * 7; this.pvz -= Math.cos(this.facing) * 7;
          break;
        }
      }
      if (g.id === 'rocket') { this.pvx -= Math.sin(this.facing) * 4; this.pvz -= Math.cos(this.facing) * 4; }
      // every shot uses one from the magazine; empty means a reload
      g.ammo--;
      if (g.ammo <= 0) {
        g.rl = G.reload;
        this.audio.play('reload', g.id === this.held ? 0.5 : 0.25);
        if (g.id === this.held) this.reloadT = 0;
      }
      // the gun in his paws kicks; a different gun that fires takes over his paws once he has held this one a while
      if (g.id !== this.held && this.holdT > 1.4 && this.swapT < 0 && this.reloadT < 0 && G.hold !== 'none') this.holdGun(g.id);
      const isHeld = g.id === this.held;
      if (isHeld) { this.fired = true; this.heldKick = G.kick; }
      // a muzzle puff in the gun's own colours, and a push on the camera to match the gun's weight
      let mx = this.px + Math.sin(this.facing) * 0.75, my = 0.7, mz = this.pz + Math.cos(this.facing) * 0.75;
      if (isHeld && this.swapT < 0) { this.hero.muzzle.getWorldPosition(v3); mx = v3.x; my = v3.y; mz = v3.z; }
      const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
      switch (g.id) {
        case 'cork': this.fx.puff(mx, my, mz, 0.18, 0xfff6ea, 0.2, 0.25); this.fx.hitStars(mx, my + 0.05, mz, 1, 0.6); this.kick(0.05); break;
        case 'pea': this.fx.puff(mx, my, mz, 0.1, 0xc8f5a8, 0.14, 0.15); this.kick(0.015); break;
        case 'seed': for (let i = 0; i < 3; i++) this.fx.puff(mx + rand(-0.2, 0.2), my - 0.05, mz + rand(-0.2, 0.2), 0.14, 0xe8d6b0, 0.25, 0.3); this.kick(0.07); break;
        case 'bubble': this.fx.sparkle(mx, my + 0.1, mz, 3, 0.3, [0xbfe8ff, 0xffc6e8, 0xd8ffd0, 0xfff2b0]); this.kick(0.02); break;
        case 'rocket': this.fx.puff(mx, my, mz, 0.4, 0xffd08a, 0.3, 0.3); this.fx.puff(this.px - fx * 0.5, my + 0.1, this.pz - fz * 0.5, 0.45, 0xe8e4dc, 0.5, 0.6); this.kick(0.16); this.camShake = Math.min(0.5, this.camShake + 0.05); break;
        case 'chilli': if (Math.random() < 0.5) this.fx.puff(mx, my, mz, 0.12, 0xffb03a, 0.12, 0.1); this.kick(0.008); break;
        case 'zap': this.fx.sparkle(mx, my, mz, 4, 0.25, [0xfff27a, 0xbff6ff, 0xffffff]); this.kick(0.04); break;
        case 'champ': this.poof(mx + fx * 0.3, my, mz + fz * 0.3, 0.7, 0xfff8e8); for (let i = 0; i < 6; i++) this.fx.puff(mx + fx * rand(0.2, 1.2), my + rand(-0.1, 0.2), mz + fz * rand(0.2, 1.2), rand(0.12, 0.22), 0xfffbe8, 0.5, 0.6); this.kick(0.26); this.camShake = Math.min(0.5, this.camShake + 0.1); this.hitStop = Math.max(this.hitStop, 0.03); break;
      }
    }
  }

  /** The static zapper: a crackle from the muzzle to the target, then jumping on to the nearest critters. */
  private zap(t: { x: number; z: number; y: number; e: Enemy | null }, L: number): void {
    const G = GUNS.zap;
    let dmg = G.dmg * (L >= 3 ? 1.3 : 1) * this.dmgMult;
    const jumps = 3 + (L >= 2 ? 1 : 0) + (L >= 4 ? 2 : 0);
    this.hero.muzzle.getWorldPosition(v3);
    let from = v3.clone();
    const hit = new Set<Enemy>();
    let cur: { x: number; y: number; z: number; e: Enemy | null } | null = t;
    for (let j = 0; j <= jumps && cur; j++) {
      const to = new THREE.Vector3(cur.x, cur.e ? cur.e.y + cur.e.r : Math.min(3, this.bossY + 2), cur.z);
      this.bolt(from, to, j === 0 ? 0.07 : 0.055);
      if (cur.e) { hit.add(cur.e); this.damage(cur.e, dmg, 0, 0); cur.e.stun = Math.max(cur.e.stun, 0.12); }
      else this.hitBoss(dmg, to.x, to.y, to.z);
      this.fx.sparkle(to.x, to.y, to.z, 3, 0.3, [0xfff27a, 0xbff6ff]);
      dmg *= 0.85; from = to;
      // the next jump: the nearest critter not yet zapped within a few steps
      let best: Enemy | null = null, bd = 4.8;
      for (const e of this.enemies) { if (e.dead || e.spawn < 1 || hit.has(e)) continue; const d = Math.hypot(e.x - to.x, e.z - to.z); if (d < bd) { bd = d; best = e; } }
      cur = best ? { x: best.x, y: best.y, z: best.z, e: best } : null;
    }
    this.audio.play('zap', 0.55, rand(0.9, 1.1));
  }

  /** A jagged line of light between two points, gone in a blink. */
  private bolt(a: THREE.Vector3, b: THREE.Vector3, w: number): void {
    const pts = [a.clone()], n = 6, d = a.distanceTo(b);
    for (let i = 1; i < n; i++) { const p = a.clone().lerp(b, i / n); p.x += rand(-1, 1) * d * 0.06; p.y += rand(-1, 1) * d * 0.05; p.z += rand(-1, 1) * d * 0.06; pts.push(p); }
    pts.push(b.clone());
    this.bolts.push({ pts, t: 0, max: 0.16, w });
  }

  /** A cartoon cloud: a cluster of soft round puffs, for heavy hits (0.6.0). */
  private poof(x: number, y: number, z: number, s: number, c = 0xfff6ea): void {
    this.fx.puff(x, y, z, s * 0.75, c, 0.55, 0.35);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + rand(-0.3, 0.3); this.fx.puff(x + Math.cos(a) * s * 0.6, y + rand(-0.15, 0.25) * s, z + Math.sin(a) * s * 0.6, s * rand(0.45, 0.6), c, rand(0.45, 0.65), 0.3); }
  }

  private acorns(): { n: number; r: number; spin: number; dmg: number } | null {
    const g = this.guns.find(x => x.id === 'acorn'); if (!g) return null;
    const L = g.lv;
    return { n: 2 + (L >= 2 ? 1 : 0) + (L >= 4 ? 1 : 0) + (L >= 5 ? 1 : 0), r: 2.2 + (L >= 5 ? 0.8 : 0), spin: 3.2 * (L >= 4 ? 1.35 : 1) * this.rateMult, dmg: GUNS.acorn.dmg * (L >= 3 ? 1.3 : 1) * this.dmgMult };
  }

  // ------------------------------------------------------------------ shots

  private buildGrid(): void {
    this.grid.clear();
    for (const e of this.enemies) {
      if (e.dead) continue;
      const k = this.cell(e.x, e.z);
      let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(e);
    }
  }
  private cell(x: number, z: number): number { return (Math.floor(x / 2.5) + 100) * 1000 + (Math.floor(z / 2.5) + 100); }
  private near(x: number, z: number, out: Enemy[]): Enemy[] {
    out.length = 0;
    const cx = Math.floor(x / 2.5) + 100, cz = Math.floor(z / 2.5) + 100;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = this.grid.get((cx + i) * 1000 + cz + j); if (l) for (const e of l) out.push(e); }
    return out;
  }

  damage(e: Enemy, n: number, kx = 0, kz = 0, quiet = false): void {
    if (e.dead) return;
    const crit = !quiet && Math.random() < 0.08; if (crit) n *= 2;
    e.hp -= n; e.flash = Math.max(e.flash, quiet ? 0.4 : 1);
    // hit reactions (0.6.0): knocked back (less for the big ones), spun round a little, the big ones stagger
    const big = e.r >= 0.6, heft = big ? 0.6 : 1.25;
    e.kx += kx * heft; e.kz += kz * heft;
    const push = Math.hypot(kx, kz);
    if (!quiet) { e.spinV += (Math.random() < 0.5 ? -1 : 1) * Math.min(14, 3 + push * 3 + n * 0.15) * (big ? 0.4 : 1); if (big && n >= 8) e.stun = Math.max(e.stun, Math.min(0.25, 0.06 + n * 0.004)); }
    if (this.showNumbers) this.hooks.dmg(v3.set(e.x, e.y + e.r * 2 + 0.55, e.z), n, crit, e);
    if (!quiet) this.fx.hitStars(e.x, e.y + e.r, e.z, crit ? 4 : 2, crit ? 1.3 : 1);
    if (crit && big) this.poof(e.x, e.y + e.r, e.z, 0.6);
    if (e.hp <= 0) this.kill(e);
  }

  private hitBoss(n: number, x: number, y: number, z: number): void {
    if (!this.bossOn || this.bossHp <= 0) return;
    const crit = Math.random() < 0.08; if (crit) n *= 2;
    this.bossHp -= n; this.bossFlash = 1;
    if (this.showNumbers) this.hooks.dmg(v3.set(x, y + 0.5, z), n, crit, this.boss);
    this.fx.hitStars(x, y, z, crit ? 4 : 2, crit ? 1.4 : 1.1);
    if (n >= 25 || crit) this.poof(x, y, z, n >= 45 ? 1.1 : 0.75);
    if (this.bossHp <= 0) this.bossDown();
  }

  private kill(e: Enemy): void {
    e.dead = true; this.kills++;
    const K = KINDS[e.kind];
    this.fx.pop(e.x, e.y, e.z, K.colour, e.r * 2);
    this.audio.play(e.kind === 'bruiser' ? 'popBig' : 'pop', 0.55, e.kind === 'bruiser' ? 0.8 : 1);
    if (e.kind === 'bruiser') { this.hooks.shake(); this.input.rumble(0.4, 0.4, 120); this.hitStop = Math.max(this.hitStop, 0.09); }
    const n = K.xp >= 6 ? 6 : K.xp;
    for (let i = 0; i < n; i++) this.crumbs.push({ x: e.x + rand(-0.4, 0.4), z: e.z + rand(-0.4, 0.4), y: 0.5, v: K.xp / n, t: 0, pull: false, berry: false, vy: rand(2, 4) });
    if (Math.random() < 0.025 + (e.kind === 'bruiser' ? 0.6 : 0)) this.crumbs.push({ x: e.x, z: e.z, y: 0.6, v: 0, t: 0, pull: false, berry: true, vy: 4 });
  }

  private updateShots(dt: number): void {
    this.buildGrid();
    const near: Enemy[] = [];
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt;
      s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
      if (s.age !== undefined) { s.age += dt; if (s.kind === 'chilli') { s.vx *= Math.exp(-dt * 1.5); s.vz *= Math.exp(-dt * 1.5); s.r = 0.3 + s.age * 0.9; } }
      if (s.foe) {
        if (s.kind === 'blob') { s.vy -= 14 * dt; if (s.y < 0.3) { s.life = 0; this.fx.puff(s.x, 0.2, s.z, 0.35, 0xff8fa3); } }
        if (Math.hypot(s.x - this.px, s.z - this.pz) < s.r + 0.4 && s.y < 1.4) { this.hurt(s.dmg); s.life = 0; this.fx.puff(s.x, s.y, s.z, 0.4, s.kind === 'blob' ? 0xff8fa3 : 0xffb46a); }
      } else {
        let gone = false;
        for (const e of this.near(s.x, s.z, near)) {
          if (e.dead || e.spawn < 1 || s.hits.includes(e)) continue;
          const dy = s.y - (e.y + e.r);
          if (Math.hypot(e.x - s.x, e.z - s.z) < e.r + s.r && Math.abs(dy) < e.r + 0.6) {
            if (s.blast && s.kind !== 'champ') { this.explode(s); gone = true; break; }
            const sp = Math.hypot(s.vx, s.vz) || 1, push = s.kind === 'champ' ? 4 : s.kind === 'chilli' ? 0.3 : 1.2;
            this.damage(e, s.dmg, s.vx / sp * push, s.vz / sp * push);
            s.hits.push(e);
            if (s.kind === 'chilli') { const cl = this.guns.find(x => x.id === 'chilli'); if (cl && cl.lv >= 5) { e.burn = 2.2; e.burnD = Math.max(e.burnD, GUNS.chilli.dmg * 4 * this.dmgMult); } }
            if (s.kind === 'champ') { this.poof(e.x, e.y + e.r, e.z, 0.45, 0xfffbe8); this.audio.play('bonk', 0.5, 0.7); }
            if (s.kind === 'cork' || s.kind === 'seed' || s.kind === 'pea') this.audio.play('hit', 0.35);
            if (s.pierce-- <= 0) { gone = true; if (s.kind === 'bubble') this.fx.puff(s.x, s.y, s.z, s.s, 0xd8f4ff, 0.2); break; }
          }
        }
        if (!gone && this.bossOn && this.bossHp > 0 && Math.hypot(this.bossX - s.x, this.bossZ - s.z) < this.B.r * this.bossScale() + s.r) {
          if (s.blast) this.explode(s); else { this.hitBoss(s.dmg, s.x, s.y + 0.6, s.z); this.audio.play('hit', 0.4, 0.8); }
          if (s.kind === 'champ' && !s.blast) this.poof(s.x, s.y + 0.4, s.z, 1, 0xfffbe8);
          gone = true;
        }
        if (gone) s.life = 0;
        else if (s.life <= 0 && s.blast) this.explode(s);
      }
      if (s.life <= 0) this.shots.splice(i, 1);
    }
  }

  private explode(s: Shot): void {
    const r = s.blast;
    if (s.kind === 'champ') {
      // champagne foam: a big creamy splash that soaks everything round it
      this.poof(s.x, 0.6, s.z, r * 0.55, 0xfffbe8);
      this.fx.ring(s.x, s.z, 0.3, r, 0xfff2c0, 0.4);
      this.fx.sparkle(s.x, 1, s.z, 16, r * 0.6, [0xfff2b0, 0xffffff, 0xf2d27a]);
      this.audio.play('popBig', 0.5, 1.3);
    } else {
      // a proper cartoon boom: a bright flash, a cloud, a fast white shockwave behind the gold ring
      this.fx.puff(s.x, 0.8, s.z, r * 0.35, 0xfff8d0, 0.12, 0.1);
      this.fx.ring(s.x, s.z, 0.3, r, 0xffc83d, 0.35);
      this.fx.ring(s.x, s.z, 0.2, r * 1.6, 0xfff6ea, 0.45);
      this.fx.puff(s.x, 0.6, s.z, r * 0.45, 0xffe08a, 0.35, 1);
      this.fx.puff(s.x, 0.4, s.z, r * 0.3, 0xff9a5c, 0.3, 0.6);
      this.poof(s.x, 0.7, s.z, r * 0.4);
      this.fx.sprinkle(s.x, 0.8, s.z, 14, 1.4);
      this.audio.play('boom', 0.55);
    }
    this.fx.hitStars(s.x, 0.8, s.z, 5, 1.2);
    const before = this.kills;
    for (const e of this.enemies) if (!e.dead && Math.hypot(e.x - s.x, e.z - s.z) < r + e.r) { const d = Math.hypot(e.x - s.x, e.z - s.z) || 1; this.damage(e, s.dmg, (e.x - s.x) / d * 3, (e.z - s.z) / d * 3); }
    this.camShake = Math.min(0.5, this.camShake + 0.08);
    if (this.kills - before >= 3) this.hitStop = Math.max(this.hitStop, 0.06);
    for (let i = 0; i < 5; i++) this.fx.puff(s.x + rand(-r, r) * 0.4, 0.5, s.z + rand(-r, r) * 0.4, rand(0.3, 0.5), 0xd8d2c8, 0.7, 1.2);
    if (this.bossOn && Math.hypot(this.bossX - s.x, this.bossZ - s.z) < r + this.B.r) this.hitBoss(s.dmg, s.x, 2, s.z);
    s.blast = 0; s.life = 0;
  }

  // ------------------------------------------------------------------ critters

  private spawn(kind: Kind, x?: number, z?: number): void {
    const K = KINDS[kind];
    if (x === undefined || z === undefined) {
      for (let tries = 0; tries < 12; tries++) {
        const a = Math.random() * TAU, d = rand(15, 22);
        x = this.px + Math.cos(a) * d; z = this.pz + Math.sin(a) * d;
        const l = Math.hypot(x, z);
        if (l > ARENA_R - 2) { x *= (ARENA_R - 2) / l; z *= (ARENA_R - 2) / l; }
        if (Math.hypot(x - this.px, z - this.pz) < 9) continue;
        if (this.world.blocks.some(b => Math.hypot(b.x - x!, b.z - z!) < b.r + K.r)) continue;
        break;
      }
    }
    const hp = K.hp * this.A.hp * (1 + (this.wave - 1) * 0.12);
    Game.see(kind);
    this.enemies.push({ kind, x: x!, z: z!, y: 0, vx: 0, vz: 0, hp, max: hp, r: K.r, yaw: 0, t: Math.random() * 10, flash: 0, spawn: 0, cd: rand(1.5, 3), acorn: 0, dead: false, kx: 0, kz: 0, spin: 0, spinV: 0, stun: 0, burn: 0, burnD: 0, burnT: 0 });
    this.fx.puff(x!, 0.3, z!, K.r * 1.2, 0xfff6ea, 0.4, 0.4);
  }

  private hurt(n: number): void {
    if (this.inv > 0 || this.roll >= 0 || this.god || this.hp <= 0) return;
    this.hp -= n; this.inv = 0.7; this.hurtT = 0.45;
    this.audio.play('hurt', 0.7); this.input.rumble(0.6, 0.3, 150); this.hooks.shake();
    if (this.hp <= 0) { this.hp = 0; this.slowMo = 0.3; this.slowT = 1.2; this.endT = 1.4; this.audio.play('lose', 0.7); this.audio.music(null); }
  }

  private updateEnemies(dt: number): void {
    const near: Enemy[] = [];
    const ac = this.acorns();
    for (const e of this.enemies) {
      if (e.dead) continue;
      const K = KINDS[e.kind];
      e.t += dt; e.flash = Math.max(0, e.flash - dt * 6);
      if (e.spawn < 1) { e.spawn = Math.min(1, e.spawn + dt * 2.2); continue; }
      // a spin from the last hit, springing back
      e.spinV += -e.spin * 60 * dt; e.spinV *= Math.exp(-dt * 7); e.spin += e.spinV * dt;
      // chilli burn: a little damage every quarter second and a lick of flame
      if (e.burn > 0) {
        e.burn -= dt; e.burnT -= dt;
        if (Math.random() < dt * 10) this.fx.puff(e.x + rand(-0.2, 0.2), e.y + e.r * 1.6, e.z + rand(-0.2, 0.2), 0.12, Math.random() < 0.5 ? 0xff7a2a : 0xffc83d, 0.3, 0.8);
        if (e.burnT <= 0) { e.burnT = 0.25; this.damage(e, e.burnD * 0.25, 0, 0, true); if (e.dead) continue; }
      }
      // a stagger: the big ones stop dead for a moment after a heavy hit
      if (e.stun > 0) { e.stun -= dt; e.x += e.kx * dt; e.z += e.kz * dt; e.kx *= Math.exp(-dt * 8); e.kz *= Math.exp(-dt * 8); continue; }
      let dx = this.px - e.x, dz = this.pz - e.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      let sp = K.speed * (1 + (this.wave - 1) * 0.02);
      let mx = dx, mz = dz;
      if (e.kind === 'gummy' || e.kind === 'mini') sp *= 0.55 + Math.abs(Math.sin(e.t * 5)) * 0.9;
      if (e.kind === 'buzz') { const s = Math.sin(e.t * 3) * 0.8; mx = dx - dz * s; mz = dz + dx * s; }
      if (e.kind === 'spitter') {
        if (d < 8) { mx = -dx; mz = -dz; sp *= 0.8; } else if (d < 12) { mx = -dz; mz = dx; sp *= 0.5; }
        e.cd -= dt;
        if (e.cd <= 0 && d < 16) {
          e.cd = rand(2.2, 3.2);
          const s = 9;
          this.shots.push({ kind: 'spit', x: e.x + dx * 0.6, y: 0.5, z: e.z + dz * 0.6, vx: dx * s, vz: dz * s, vy: 0, dmg: 7, life: 2.2, r: 0.25, pierce: 0, hits: [], foe: true, blast: 0, s: 0.22 });
          this.audio.play('spit', 0.4);
          e.flash = 0.4;
        }
      }
      // keep apart from neighbours
      let sx = 0, sz = 0;
      for (const o of this.near(e.x, e.z, near)) {
        if (o === e || o.dead) continue;
        const ox = e.x - o.x, oz = e.z - o.z, od = Math.hypot(ox, oz), min = e.r + o.r;
        if (od < min && od > 1e-4) { const k = (min - od) / min; sx += ox / od * k; sz += oz / od * k; }
      }
      const ml = Math.hypot(mx, mz) || 1;
      e.vx = mx / ml * sp + sx * 4 + e.kx; e.vz = mz / ml * sp + sz * 4 + e.kz;
      e.kx *= Math.exp(-dt * 8); e.kz *= Math.exp(-dt * 8);
      e.x += e.vx * dt; e.z += e.vz * dt;
      for (const b of this.world.blocks) {
        const bx = e.x - b.x, bz = e.z - b.z, bd = Math.hypot(bx, bz), min = b.r + e.r * 0.8;
        if (bd < min && bd > 1e-4) { e.x = b.x + bx / bd * min; e.z = b.z + bz / bd * min; }
      }
      const ld = Math.hypot(e.x, e.z); if (ld > ARENA_R + 2) { e.x *= (ARENA_R + 2) / ld; e.z *= (ARENA_R + 2) / ld; }
      e.yaw = Math.atan2(dx, dz);
      e.y = K.fly ? K.fly + Math.sin(e.t * 4) * 0.2 : (e.kind === 'gummy' || e.kind === 'mini' ? Math.abs(Math.sin(e.t * 5)) * 0.35 : 0);
      // touch damage
      if (d < e.r + 0.4 && e.y < 1.6) this.hurt(K.dmg);
      // acorns
      if (ac) {
        e.acorn -= dt;
        if (e.acorn <= 0) for (let i = 0; i < ac.n; i++) {
          const a = this.time * ac.spin + i / ac.n * TAU;
          const ax = this.px + Math.cos(a) * ac.r, az = this.pz + Math.sin(a) * ac.r;
          if (Math.hypot(ax - e.x, az - e.z) < e.r + 0.35) { this.damage(e, ac.dmg, (e.x - this.px) * 0.6, (e.z - this.pz) * 0.6); e.acorn = 0.45; this.audio.play('bonk', 0.4); break; }
        }
      }
    }
    if (ac && this.bossOn && this.bossHp > 0) {
      for (let i = 0; i < ac.n; i++) {
        const a = this.time * ac.spin + i / ac.n * TAU;
        if (Math.hypot(this.px + Math.cos(a) * ac.r - this.bossX, this.pz + Math.sin(a) * ac.r - this.bossZ) < this.B.r + 0.3 && (this.bossT % 0.5) < dt) this.hitBoss(ac.dmg, this.bossX, 2, this.bossZ);
      }
    }
    this.enemies = this.enemies.filter(e => !e.dead);
  }

  // ------------------------------------------------------------------ crumbs

  private updateCrumbs(dt: number): void {
    const mag = this.magnet;
    for (let i = this.crumbs.length - 1; i >= 0; i--) {
      const c = this.crumbs[i]; c.t += dt;
      if (c.y > 0.25 || c.vy > 0) { c.vy -= 14 * dt; c.y += c.vy * dt; if (c.y < 0.25) { c.y = 0.25; c.vy = 0; } }
      const dx = this.px - c.x, dz = this.pz - c.z, d = Math.hypot(dx, dz);
      if (d < mag || c.pull || (this.endT >= 0 && this.hp > 0)) c.pull = true;
      if (c.pull) { const s = Math.min(d, (8 + c.t * 4) * dt * 2); c.x += dx / (d || 1) * s; c.z += dz / (d || 1) * s; }
      if (d < 0.6) {
        this.crumbs.splice(i, 1);
        if (c.berry) { this.hp = Math.min(this.maxHp, this.hp + 25); this.audio.play('heal', 0.6); this.fx.hitStars(this.px, 1, this.pz, 4); this.fx.sparkle(this.px, 0.9, this.pz, 10, 0.6, [0xff8fa3, 0xffc6d4, 0xffffff]); continue; }
        if (Math.random() < 0.5) this.fx.sparkle(this.px, 0.7, this.pz, 1, 0.4, [0xffe066, 0xfff2b0]);
        this.xp += c.v; this.audio.play('crumb', 0.35, 1 + Math.min(0.5, this.xp / this.need * 0.5));
        if (this.xp >= this.need) {
          this.xp -= this.need; this.level++; this.need = Math.round(5 + (this.level - 1) * 3 + Math.pow(this.level - 1, 1.35));
          this.pendingLevels++;
        }
      }
    }
    if (this.pendingLevels > 0 && this.phase === 'play' && this.endT < 0) {
      this.phase = 'levelup'; this.input.enabled = false;
      this.audio.play('level', 0.7);
      this.fx.sparkle(this.px, 0.8, this.pz, 30, 1.1); this.fx.ring(this.px, this.pz, 0.4, 3, 0xffe066, 0.5);
      this.hooks.levelUp(this.offer());
    }
  }

  // ------------------------------------------------------------------ waves

  private updateWaves(dt: number): void {
    if (this.endT >= 0) return;
    if (this.breather > 0) {
      this.breather -= dt;
      if (this.breather <= 0) this.nextWave();
      return;
    }
    if (this.wave === BOSS_WAVE) {
      // the boss calls in help now and then
      return;
    }
    this.waveT += dt;
    this.spawnT -= dt;
    while (this.spawnT <= 0 && this.queue.length) { this.spawn(this.queue.shift()!); this.spawnT += this.spawnEvery; }
    if (!this.queue.length && (this.enemies.length <= 3 || this.waveT > WAVES[this.wave - 1].time + 18)) {
      this.breather = 2.5;
      // wave over: every crumb left lying about flies home
      for (const c of this.crumbs) c.pull = true;
    }
  }

  private nextWave(): void {
    this.wave++;
    if (this.wave === BOSS_WAVE) { this.startBoss(); return; }
    const W = WAVES[this.wave - 1];
    const q: Kind[] = [];
    for (const [k, n] of Object.entries(W.mix) as [Kind, number][]) for (let i = 0; i < n; i++) q.push(k);
    for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
    // big ones come in the second half
    q.sort((a, b) => (a === 'bruiser' ? 1 : 0) - (b === 'bruiser' ? 1 : 0));
    this.queue = q; this.spawnEvery = W.time / q.length; this.spawnT = 0.3; this.waveT = 0;
    this.hooks.banner(`WAVE ${this.wave}`, `OF ${BOSS_WAVE}`);
    this.audio.play('wave', 0.6);
  }

  // ------------------------------------------------------------------ the boss

  private bossScale(): number { return 1 + this.bossSquash * 0.1; }

  private startBoss(): void {
    Game.see('boss:' + this.area);
    this.bossOn = true; this.bossHp = this.B.hp; this.boss.root.visible = true;
    const a = Math.atan2(-this.pz, -this.px);
    this.bossX = Math.cos(a) * 10; this.bossZ = Math.sin(a) * 10; this.bossY = 30; this.bossVy = -10;
    if (Math.hypot(this.bossX - this.px, this.bossZ - this.pz) < 9) { this.bossX = -this.bossX; this.bossZ = -this.bossZ; }
    this.bossState = 'drop'; this.bossT = 0;
    if (this.hooks.bossCard) this.hooks.bossCard(this.B.name, this.B.title, this.B.blob); else this.hooks.banner(this.B.name, this.B.title, 'BOSS');
    this.hooks.bossBar(true, 1, this.B.name);
    this.audio.play('boss', 0.8); this.audio.music('boss');
    this.introT = this.introMax = 3.3;
  }

  private updateBoss(dt: number): void {
    this.bossT += dt; this.bossFlash = Math.max(0, this.bossFlash - dt * 5);
    const dx = this.px - this.bossX, dz = this.pz - this.bossZ, d = Math.hypot(dx, dz) || 1;
    const enraged = this.bossHp < this.B.hp * 0.5;
    this.bossYaw += wrap(Math.atan2(dx, dz) - this.bossYaw) * (1 - Math.exp(-dt * 4));
    this.bossSquash *= Math.exp(-dt * 5);
    const go = (s: string) => { this.bossState = s; this.bossT = 0; };
    switch (this.bossState) {
      case 'drop':
        this.bossVy -= 30 * dt; this.bossY += this.bossVy * dt;
        if (this.bossY <= 0) { this.bossY = 0; this.land(); go('chase'); }
        break;
      case 'chase': {
        const sp = enraged ? 3.2 : 2.4;
        this.bossX += dx / d * sp * dt; this.bossZ += dz / d * sp * dt;
        this.bossY = Math.abs(Math.sin(this.bossT * 4)) * 0.3;
        if (d < this.B.r + 0.5) this.hurt(18);
        if (this.bossT > (enraged ? 2.2 : 3)) {
          const B = this.B, r = Math.random() * (B.jump + B.spit + B.call);
          go(r < B.jump ? 'crouch' : r < B.jump + B.spit ? 'spit' : 'call');
        }
        break;
      }
      case 'crouch':
        this.bossSquash = Math.min(1, this.bossT / 0.7) * -2.2;
        this.bossTx = this.px; this.bossTz = this.pz;
        if (this.bossT > 0.75) { go('jump'); this.bossMove = 0; this.audio.play('roll', 0.8, 0.5); }
        break;
      case 'jump': {
        const T = 0.95, k = Math.min(1, this.bossT / T);
        if (this.bossT < dt * 1.5) { this.bossTx = this.px; this.bossTz = this.pz; this.jx = this.bossX; this.jz = this.bossZ; }
        this.bossX = this.jx + (this.bossTx - this.jx) * k; this.bossZ = this.jz + (this.bossTz - this.jz) * k;
        this.bossY = Math.sin(k * Math.PI) * 7;
        if (k >= 1) { this.bossY = 0; this.land(); go(enraged && Math.random() < 0.5 ? 'crouch' : 'chase'); }
        break;
      }
      case 'spit': {
        this.bossY = 0;
        const shots = enraged ? 3 : 2;
        const every = 0.55;
        const i = Math.floor(this.bossT / every);
        if (this.bossT % every < dt && i < shots) {
          const n = enraged ? 14 : 10;
          for (let k = 0; k < n; k++) {
            const a = k / n * TAU + i * 0.3;
            this.shots.push({ kind: 'blob', x: this.bossX + Math.sin(a) * 2, y: 3, z: this.bossZ + Math.cos(a) * 2, vx: Math.sin(a) * 7, vz: Math.cos(a) * 7, vy: 5, dmg: 10, life: 3, r: 0.4, pierce: 0, hits: [], foe: true, blast: 0, s: 0.38 });
          }
          this.bossSquash = 0.8; this.audio.play('spit', 0.8, 0.6); this.bossFx(this.bossX, this.bossZ, false);
        }
        if (this.bossT > shots * every + 0.6) go('chase');
        break;
      }
      case 'call':
        this.bossSquash = Math.sin(this.bossT * 12) * 0.6;
        if (this.bossT > 0.6 && this.bossT - dt <= 0.6) {
          const n = enraged ? 8 : 6;
          for (let k = 0; k < n; k++) { const a = k / n * TAU; this.spawn('mini', this.bossX + Math.cos(a) * 3.2, this.bossZ + Math.sin(a) * 3.2); }
          if (enraged) this.spawn('buzz'); this.spawn('gummy');
          this.audio.play('boss', 0.5, 1.3);
        }
        if (this.bossT > 1.2) go('chase');
        break;
      case 'down':
        this.bossSquash = -Math.min(3, this.bossT * 2);
        break;
    }
    // the shock ring rolling out from a landing: roll through it or be well away
    if (this.shockR >= 0) {
      this.shockR += dt * 11;
      const pd = Math.hypot(this.px - this.shockX, this.pz - this.shockZ);
      if (Math.abs(pd - this.shockR) < 0.6) this.hurt(12);
      this.ringGeoBossShock.visible = true; this.ringGeoBossShock.position.set(this.shockX, 0.08, this.shockZ); this.ringGeoBossShock.scale.setScalar(this.shockR);
      (this.ringGeoBossShock.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - this.shockR / 13);
      if (this.shockR > 13) { this.shockR = -1; this.ringGeoBossShock.visible = false; }
    }
    this.bossRing.visible = this.bossState === 'crouch' || this.bossState === 'jump';
    if (this.bossRing.visible) { this.bossRing.position.set(this.bossTx, 0.07, this.bossTz); this.bossRing.scale.setScalar(this.B.r + 1.2); }
    this.hooks.bossBar(true, Math.max(0, this.bossHp / this.B.hp), this.B.name);
    // the critters' crumbs from the boss phase still give levels; keep the boss inside
    const l = Math.hypot(this.bossX, this.bossZ); if (l > ARENA_R - 2) { this.bossX *= (ARENA_R - 2) / l; this.bossZ *= (ARENA_R - 2) / l; }
  }
  private shockX = 0; private shockZ = 0; private jx = 0; private jz = 0;

  /** Each boss throws up its own stuff when it lands or spits. */
  private bossFx(x: number, z: number, big: boolean): void {
    const n = big ? 1 : 0.4;
    switch (this.area) {
      case 'meadow': this.fx.pop(x, 0.5, z, this.B.blob, 1.4 * n + 0.6); break;
      case 'doorstep': for (let i = 0; i < 10 * n; i++) this.fx.puff(x + rand(-3, 3), 0.4, z + rand(-3, 3), rand(0.4, 0.8), 0x8a6a48, 0.7, 0.8); this.fx.sprinkle(x, 1, z, Math.round(14 * n), 1.4); break;
      case 'kitchen': for (let i = 0; i < 8 * n; i++) this.fx.puff(x + rand(-3, 3), 0.5, z + rand(-3, 3), rand(0.6, 1.1), 0xfffaf0, 0.9, 1.4); this.fx.sprinkle(x, 1.5, z, Math.round(30 * n), 1.6); break;
      case 'toys': this.fx.sparkle(x, 2, z, Math.round(24 * n), 3); this.fx.sprinkle(x, 2, z, Math.round(26 * n), 1.8); break;
      case 'bath': this.fx.ring(x, z, 1, this.B.r + 4, 0x7fd6f2, 0.6); this.fx.sparkle(x, 1, z, Math.round(26 * n), 3, [0xbfe8ff, 0xffffff, 0x7fd6f2]); for (let i = 0; i < 6 * n; i++) this.fx.puff(x + rand(-3, 3), 0.4, z + rand(-3, 3), rand(0.5, 0.9), 0xe8f8ff, 0.5, 1); break;
      case 'cellar': for (let i = 0; i < 14 * n; i++) this.fx.puff(x + rand(-4, 4), 0.6, z + rand(-4, 4), rand(0.8, 1.5), 0x8a8494, 1.2, 1.6); break;
    }
  }

  private land(): void {
    this.bossSquash = -3;
    this.bossFx(this.bossX, this.bossZ, true);
    this.fx.ring(this.bossX, this.bossZ, 1, this.B.r + 2, 0xffffff, 0.4);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; this.fx.puff(this.bossX + Math.cos(a) * this.B.r, 0.4, this.bossZ + Math.sin(a) * this.B.r, 0.9, 0xf0e6d0, 0.5, 0.5); }
    this.audio.play('slam', 0.9); this.input.rumble(1, 0.8, 260); this.hooks.shake(); this.hooks.shake();
    if (Math.hypot(this.px - this.bossX, this.pz - this.bossZ) < this.B.r + 1.2) this.hurt(20);
    this.shockR = this.B.r; this.shockX = this.bossX; this.shockZ = this.bossZ;
  }

  private bossDown(): void {
    this.bossHp = 0; this.bossState = 'down'; this.bossT = 0; this.hitStop = 0.22;
    this.hooks.bossBar(false, 0);
    this.slowMo = 0.25; this.slowT = 1.6;
    for (let i = 0; i < 4; i++) setTimeout(() => { this.fx.pop(this.bossX + rand(-2, 2), 1 + rand(0, 3), this.bossZ + rand(-2, 2), this.B.blob, 3); this.audio.play('popBig', 0.8, 0.7 + i * 0.1); }, i * 220);
    for (const e of this.enemies) this.kill(e);
    for (let i = 0; i < 24; i++) this.crumbs.push({ x: this.bossX + rand(-3, 3), z: this.bossZ + rand(-3, 3), y: 2, v: 2, t: 0, pull: false, berry: false, vy: rand(3, 8) });
    this.endT = 3.2;
    this.audio.music(null); setTimeout(() => this.audio.play('win', 0.8), 700);
    this.hooks.banner('HOORAY!', this.A.safe, '');
  }

  private finish(): void {
    const won = this.hp > 0;
    this.phase = won ? 'won' : 'over'; this.input.enabled = false;
    this.stageT = 0;
    // face the camera on a stage: the winner on a cheese-wheel podium, the loser sat down dazed
    this.camYaw = this.facing - 0.35;
    if (won) { this.podium.position.set(this.px, 0, this.pz); this.podium.rotation.y = this.facing; this.podium.visible = true; this.fx.ring(this.px, this.pz, 0.4, 2.4, 0xffd25c, 0.6); this.fx.sparkle(this.px, 0.6, this.pz, 24, 1.4); }
    else { this.stars.visible = this.hero.sits === true; this.enemies = this.enemies.filter(e => Math.hypot(e.x - this.px, e.z - this.pz) > 5); }
    const reached = won ? BOSS_WAVE + 1 : this.wave;
    if (reached > this.best) { this.best = reached; try { localStorage.setItem(Game.bestKey(this.area), String(reached)); } catch { /* ignore */ } }
    this.hooks.end({ wave: this.wave, kills: this.kills, level: this.level, time: this.time, guns: this.guns.map(g => ({ ...g })), won, best: this.best, area: this.area, hp: Math.max(0, this.hp / this.maxHp) });
  }

  /** Swap in another hero model (the Tripo Biscuit once it has loaded), in the same place. */
  setHero(h: Hero): void {
    const old = this.hero.root;
    h.root.position.copy(old.position); h.root.rotation.copy(old.rotation);
    old.parent?.add(h.root); old.removeFromParent();
    this.hero = h;
    h.setGun?.(this.held);
  }

  // ------------------------------------------------------------------ drawing and camera

  private draw(dt: number, rawDt: number): void {
    const H = this.hero;
    const onStage = this.phase === 'won' || this.phase === 'over';
    if (onStage) this.stageT += rawDt;
    H.root.position.set(this.px, this.phase === 'won' && this.podium.visible ? Math.min(0.5, this.stageT * 3) : 0, this.pz);
    H.root.rotation.y = this.facing;
    const sp = Math.hypot(this.pvx, this.pvz);
    const side = (this.pvx * Math.cos(this.facing) - this.pvz * Math.sin(this.facing)) / 6.5;
    const animDt = this.phase === 'play' ? dt : rawDt;
    H.update({ dt: animDt, speed: this.phase === 'menu' ? 0 : sp, moving: this.phase === 'play' && sp > 0.5 && this.roll < 0, roll: this.roll, hurt: Math.max(0, this.hurtT), fired: this.fired, lean: Math.max(-1, Math.min(1, side)), cheer: this.phase === 'won' || (this.endT >= 0 && this.hp > 0),
      twirl: this.phase === 'menu' && this.idleKind === 'twirl' ? this.idleT : -1, sniff: this.phase === 'menu' && this.idleKind === 'sniff' ? this.idleT : -1,
      wave: this.phase === 'menu' ? this.helloT : -1, dazed: this.phase === 'over' && H.sits === true,
      aimPitch: this.phase === 'play' ? this.aimPitch : 0, kick: this.heldKick, reload: this.reloadT, swap: this.swapT });
    if (this.stars.visible) {
      const t = performance.now() / 1000;
      this.stars.position.set(this.px, 1.55 + Math.sin(t * 2) * 0.04, this.pz);
      this.stars.children.forEach((st, i) => { const a = t * 2.4 + i / 3 * TAU; st.position.set(Math.cos(a) * 0.5, Math.sin(a * 2) * 0.06, Math.sin(a) * 0.5); st.rotation.set(0, this.camYaw + Math.sin(t * 5 + i) * 0.5, Math.sin(t * 3 + i) * 0.4); st.scale.setScalar(1.3); });
    }
    // winner's confetti
    if (this.phase === 'won' && Math.random() < rawDt * 4) { const c = [0xff5a7a, 0xffc83d, 0x7ddb8a, 0x4fb2f0, 0x9c7be8][Math.floor(Math.random() * 5)]; this.fx.pop(this.px + rand(-2.5, 2.5), 2.5 + rand(0, 1.5), this.pz + rand(-2.5, 2.5), c, 0.6); }
    if (this.hp <= 0 && this.phase !== 'menu' && !(this.phase === 'over' && H.sits)) { H.root.rotation.z = Math.min(1.4, H.root.rotation.z + rawDt * 3); } else H.root.rotation.z = 0;
    this.fired = false;

    const C = this.critters; C.begin();
    for (const e of this.enemies) {
      const hopper = e.kind === 'gummy' || e.kind === 'mini';
      // jelly: a wobble as it goes, a squash when a hopper lands, a squish and jiggle when it is hit
      let pulse = hopper ? Math.sin(e.t * 10) * 0.08 : Math.sin(e.t * 6) * 0.04;
      if (hopper) { const h = Math.abs(Math.sin(e.t * 5)); pulse += Math.pow(1 - h, 6) * 0.22; }
      const jig = e.flash * (0.6 + 0.4 * Math.sin(e.flash * 30));
      const sp2 = e.spawn < 1 ? 1 - Math.pow(1 - e.spawn, 3) * Math.cos(e.spawn * 9) * 0.9 : 1;
      const blink = ((e.t * 0.37 + e.max * 0.13) % 1) < 0.035 ? 0.12 : 1;
      C.add({ kind: e.kind, x: e.x, y: e.y, z: e.z, yaw: e.yaw + e.spin, sx: sp2 * (1 + pulse * 0.6 + jig * 0.22), sy: sp2 * (1 - pulse - jig * 0.28), flash: e.flash, blink });
    }
    if (this.phase === 'menu') {
      const t = performance.now() / 1000;
      for (const p of this.pets) {
        // behind Biscuit as the camera sees him, bobbing about a home spot
        const a = this.camYaw + p.a * 0.8 + Math.sin(t * 0.4 + p.ph) * 0.25, r = p.r + Math.sin(t * 0.7 + p.ph) * 0.4;
        const x = this.px - Math.sin(a) * r, z = this.pz - Math.cos(a) * r;
        const hop = Math.abs(Math.sin(t * 3.2 + p.ph)), fly = p.k === 'buzz';
        const y = fly ? 1.1 + Math.sin(t * 2 + p.ph) * 0.2 : hop * 0.55;
        const sq = fly ? 0 : Math.pow(1 - hop, 6) * 0.3;
        C.add({ kind: p.k, x, y, z, yaw: Math.atan2(this.px - x, this.pz - z) + Math.sin(t + p.ph) * 0.4, sx: 1 + sq * 0.6, sy: 1 - sq, flash: 0, blink: ((t * 0.3 + p.ph) % 1) < 0.04 ? 0.12 : 1 });
      }
    }
    C.shadow(this.px, this.pz, 0.5);
    if (this.bossOn) C.shadow(this.bossX, this.bossZ, this.B.r * (1 - Math.min(0.5, this.bossY / 14)));
    C.end();

    // boss model
    if (this.bossOn) {
      const B = this.boss;
      B.root.position.set(this.bossX, this.bossY, this.bossZ);
      B.root.rotation.y = this.bossYaw;
      const t = performance.now() / 1000;
      const sq = this.bossSquash * 0.1 + Math.sin(t * 5) * 0.03;
      B.jelly.scale.set(1.25 * (1 - sq * 0.6), 1.25 * (1 + sq), 1.25 * (1 - sq * 0.6));
      B.jelly.rotation.z = Math.sin(t * 3) * 0.04;
      for (const m of B.mats) m.emissive.setScalar(this.bossFlash * 0.5);
      if (this.bossState === 'down') { B.root.visible = this.bossT < 1.4; }
    }

    // bullets
    for (const p of Object.values(this.shotPools)) p.begin();
    const q = new THREE.Euler();
    for (const s of this.shots) {
      const pool = this.shotPools[s.kind];
      const ang = Math.atan2(s.vx, s.vz);
      if (s.kind === 'cork' || s.kind === 'rocket' || s.kind === 'seed') pool.add(s.x, s.y, s.z, 1, q.set(0, ang, 0));
      else if (s.kind === 'champ') pool.add(s.x, s.y, s.z, s.s, q.set((s.age ?? 0) * 0, ang, this.time * 20));
      else if (s.kind === 'chilli') { const k = Math.min(1, (s.age ?? 0) / 0.5); pool.add(s.x, s.y + k * 0.2, s.z, s.s * (1 + k * 2.2) * (1 - Math.max(0, s.life < 0.12 ? 1 - s.life / 0.12 : 0)), undefined, k < 0.3 ? 0xffe08a : k < 0.65 ? 0xff8a2a : 0xe8321e); }
      else if (s.kind === 'pea') pool.add(s.x, s.y, s.z, s.s);
      else if (s.kind === 'bubble') pool.add(s.x, s.y + Math.sin(s.life * 10) * 0.08, s.z, s.s * (1 + Math.sin(s.life * 14) * 0.05));
      else pool.add(s.x, s.y, s.z, s.s);
    }
    for (const p of Object.values(this.shotPools)) p.end();
    // trails: sherbet and smoke behind rockets, a whisk of air behind corks, a green streak behind peas
    if (dt > 0) for (const s of this.shots) {
      if (s.kind === 'rocket') { if (Math.random() < 0.7) this.fx.puff(s.x, s.y, s.z, 0.18, 0xfff0b0, 0.3, 0.2); if (Math.random() < 0.5) this.fx.puff(s.x, s.y + 0.1, s.z, 0.26, 0xe6e2da, 0.7, 0.5); if (Math.random() < 0.25) this.fx.sparkle(s.x, s.y, s.z, 1, 0.1, [0xffd08a, 0xff9a5c]); }
      else if (s.kind === 'cork' && Math.random() < 0.45) this.fx.puff(s.x, s.y, s.z, 0.09, 0xfff6ea, 0.16, 0.05);
      else if (s.kind === 'pea' && Math.random() < 0.25) this.fx.puff(s.x, s.y, s.z, 0.06, 0xc8f5a8, 0.12, 0.02);
    }

    // streaks behind the shots, in each gun's colour (0.6.0)
    const st = this.streaks; st.begin();
    const sv = new THREE.Vector3(), sq = new THREE.Quaternion(), fwd = new THREE.Vector3(0, 0, 1);
    for (const s of this.shots) {
      if (s.foe || s.kind === 'chilli' || s.kind === 'bubble') continue;
      const sp = Math.hypot(s.vx, s.vz); if (sp < 1) continue;
      const len = Math.min(s.kind === 'champ' ? 2.6 : 1.3, sp * 0.045), w = s.kind === 'champ' ? 0.22 : s.kind === 'rocket' ? 0.12 : s.kind === 'pea' ? 0.05 : 0.07;
      sq.setFromUnitVectors(fwd, sv.set(s.vx / sp, 0, s.vz / sp));
      st.add(s.x, s.y, s.z, sv.set(w, w, len), sq, s.kind === 'pea' ? 0xc8f5a8 : s.kind === 'seed' ? 0xf2e2c0 : s.kind === 'rocket' ? 0xffd08a : s.kind === 'champ' ? 0xfff6d8 : 0xfff2d8);
    }
    st.end();
    // the static zapper's lightning: a thick yellow line with a white core
    const bl = this.boltPool; bl.begin();
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]; b.t += rawDt;
      if (b.t >= b.max) { this.bolts.splice(i, 1); continue; }
      const fade = 1 - b.t / b.max;
      for (let j = 1; j < b.pts.length; j++) {
        const a = b.pts[j - 1], c = b.pts[j], d = a.distanceTo(c);
        sq.setFromUnitVectors(fwd, sv.copy(c).sub(a).normalize());
        bl.add(c.x, c.y, c.z, sv.set(b.w * fade * 1.8, b.w * fade * 1.8, d), sq, 0xffd84a);
        bl.add(c.x, c.y, c.z, sv.set(b.w * fade * 0.7, b.w * fade * 0.7, d), sq, 0xffffff);
      }
    }
    bl.end();
    // health bars over critters that have been hurt
    const hb = this.hpBg, hf = this.hpFg; hb.begin(); hf.begin();
    const camQ = this.camera.quaternion, right = new THREE.Vector3(1, 0, 0).applyQuaternion(camQ);
    if (this.phase === 'play' || this.phase === 'levelup' || this.phase === 'paused') for (const e of this.enemies) {
      if (e.dead || e.spawn < 1 || e.hp >= e.max) continue;
      const k = Math.max(0, e.hp / e.max), w = Math.max(0.6, e.r * 1.7), hgt = e.r >= 1 ? 0.16 : 0.12, y = e.y + e.r * 1.9 + 0.12;
      hb.add(e.x, y, e.z, sv.set(w + 0.06, hgt + 0.05, 1), camQ);
      const off = -(1 - k) * w / 2;
      hf.add(e.x + right.x * off, y + right.y * off, e.z + right.z * off, sv.set(Math.max(0.001, w * k), hgt, 1), camQ, k > 0.5 ? 0x7ddb5a : k > 0.25 ? 0xffc83d : 0xff5a5a);
    }
    hb.end(); hf.end();
    // the pickup ring under Biscuit, breathing gently, as wide as the crumb magnet
    this.pickRing.visible = this.phase === 'play' || this.phase === 'levelup' || this.phase === 'paused';
    if (this.pickRing.visible) { this.pickRing.position.set(this.px, 0.05, this.pz); this.pickRing.scale.setScalar(this.magnet * (1 + Math.sin(performance.now() / 300) * 0.02)); }

    // crumbs and berries
    const cp = this.crumbPool, bp = this.berryPool; cp.begin(); bp.begin();
    const tt = performance.now() / 1000;
    for (const c of this.crumbs) {
      if (c.berry) bp.add(c.x, c.y + 0.1 + Math.sin(tt * 4 + c.x) * 0.08, c.z, 0.28);
      else cp.add(c.x, c.y + Math.sin(tt * 5 + c.x * 3) * 0.06, c.z, 0.8 + c.v * 0.25, q.set(0.3, tt * 3 + c.z, 0), c.v >= 2 ? 0xffe066 : 0xffc83d);
    }
    cp.end(); bp.end();
    // acorns
    const ap = this.acornPool; ap.begin();
    const ac = this.acorns();
    if (ac && this.phase !== 'menu') for (let i = 0; i < ac.n; i++) { const a = this.time * ac.spin + i / ac.n * TAU; ap.add(this.px + Math.cos(a) * ac.r, 0.7 + Math.sin(a * 2) * 0.1, this.pz + Math.sin(a) * ac.r, 1, q.set(0, -a, 0.5)); }
    ap.end();
    const mp = this.markerPool; mp.begin(); mp.end();

    this.fx.update(rawDt * (this.phase === 'play' ? (this.hitStop > 0 ? 0.08 : this.slowMo) : this.phase === 'menu' || this.phase === 'won' || this.phase === 'over' ? 1 : 0.0001));
    this.bubbleT.value += rawDt;
    this.world.update(rawDt, this.hero.root.position);
  }

  private bubbleT = { value: 0 };
  private camPos = new THREE.Vector3(0, 4, 14);
  private camLook = new THREE.Vector3();
  shake(): void { this.camShake = Math.min(0.5, this.camShake + 0.22); }

  private updateCamera(dt: number): void {
    const cam = this.camera;
    const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw);
    const stage = this.phase === 'menu' || this.phase === 'won' || this.phase === 'over';
    const won = this.phase === 'won';
    const dist = this.phase === 'menu' ? 4.2 + Math.sin(this.time * 0.11) * 0.35 : stage ? (won ? 5.2 : 4.4) : 7.6, h = this.phase === 'menu' ? 1.6 + Math.sin(this.time * 0.17) * 0.15 : stage ? (won ? 2.1 : 1.5) : 4.0;
    let pos = v3.set(this.px - fx * dist, h, this.pz - fz * dist);
    let look = new THREE.Vector3(this.px + fx * 4.5, 0.9, this.pz + fz * 4.5);
    if (stage) { const rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw); const side = innerWidth > 700 ? (this.phase === 'menu' ? 1.75 : 1.5) : 0; look.set(this.px - rx * side, won ? 1.3 : 0.95, this.pz - rz * side); }
    if (this.introT > 0 && this.bossOn) {
      this.introT -= dt;
      const bx = this.bossX, bz = this.bossZ;
      // a sweep round the boss as it lands: from low on one side, rising round to face it from Biscuit's side
      const k = 1 - this.introT / this.introMax, e = k * k * (3 - 2 * k);
      const base = Math.atan2(this.px - bx, this.pz - bz), a = base - 1.3 + e * 1.3;
      const r = 15 - e * 4;
      pos = new THREE.Vector3(bx + Math.sin(a) * r, 1.6 + e * 2.2, bz + Math.cos(a) * r);
      look = new THREE.Vector3(bx, Math.max(2.5, this.bossY + 2.5), bz);
      if (this.introT <= 0) this.camYaw = Math.atan2(-(bx - this.px), -(bz - this.pz));
    }
    if (this.camOverride) { pos = this.camOverride.pos; look = this.camOverride.look; }
    const k = 1 - Math.exp(-dt * (this.introT > 0 ? 6 : stage ? 3 : 12));
    this.camPos.lerp(pos, k); this.camLook.lerp(look, k);
    // keep the camera inside the clearing's grass wall (and the clutter round the house rooms): pull it in and up
    const cr = Math.hypot(this.camPos.x, this.camPos.z), lim = ARENA_R + 0.5;
    if (cr > lim && !this.camOverride && !stage) { this.camPos.x *= lim / cr; this.camPos.z *= lim / cr; this.camPos.y = Math.max(this.camPos.y, 4 + (cr - lim) * 0.5); }
    cam.position.copy(this.camPos);
    if (this.camKick > 0) { cam.position.addScaledVector(v3.copy(this.camPos).sub(this.camLook).normalize(), this.camKick); this.camKick = Math.max(0, this.camKick - dt * 2.5); }
    if (this.camShake > 0) { cam.position.x += (Math.random() - 0.5) * this.camShake; cam.position.y += (Math.random() - 0.5) * this.camShake; this.camShake = Math.max(0, this.camShake - dt * 1.6); }
    cam.lookAt(this.camLook);
  }
}
