// The game itself: Biscuit runs about the meadow with the camera behind, every gun fires by itself at the nearest
// critter, crumbs give experience, each level offers three cards (a new gun, a gun upgrade or a perk), ten waves with
// Sir Wobblesworth on the last. Rendering lives in src/render; this file owns the rules, the camera and the flow.

import * as THREE from 'three';
import { KINDS, WAVES, HARD, AREAS, BOSS_WAVE, GUNS, PERKS, MAX_GUNS, MAX_GUN_LV, areaIndex, magOf, type AreaKey, type AreaDef, type BossDef, type Kind, type GunId, type PerkId } from './data';
import { ARENA_R, type World } from './render/world';
import { MouseModel, type Hero } from './render/mouse';
import { Critters } from './render/critters';
import { makeBoss } from './render/bosses';
import { Fx, Pool } from './render/fx';
import { toon, ownToon, outline } from './render/toon';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { chickenGeo, spoonGeo, cushionGeo, windupGeo, truckGeo } from './render/wacky';
import type { Input } from './input';
import type { Audio } from './audio/audio';

export type Phase = 'menu' | 'play' | 'levelup' | 'paused' | 'over' | 'won';

interface Enemy { kind: Kind; x: number; z: number; y: number; vx: number; vz: number; hp: number; max: number; r: number; yaw: number; t: number; flash: number; spawn: number; cd: number; acorn: number; dead: boolean; kx: number; kz: number;
  /** 0.6.0 hit reactions: a spin from the hit, a stagger (big ones), chilli burn */ spin: number; spinV: number; stun: number; burn: number; burnD: number; burnT: number;
  /** 0.8.0: scared by a stink cloud (seconds left); thrown in the air by a whoopee cushion */ fear: number; air: number; airV: number }
interface Shot { kind: GunId | 'spit' | 'blob' | 'duck'; age?: number; x: number; y: number; z: number; vx: number; vz: number; vy: number; dmg: number; life: number; r: number; pierce: number; hits: Enemy[]; foe: boolean; blast: number; s: number;
  /** 0.8.0 toys: spoon curl + outward time + coming back, base speed, kids/boss already hit, a short no-hit gap */ curl?: number; out?: number; back?: boolean; base?: number; kh?: Kid[]; bossHit?: boolean; cool?: number }
/** 0.7.0 boss fights: floor markings before attacks, things dropped onto them, room hazards, clones of the boss */
interface Drop { kind: 'pot' | 'apple' | 'cherry' | 'block'; sx: number; sz: number; arc: boolean; s: number; c: number }
interface Tele { kind: 'circle' | 'line'; x: number; z: number; r: number; x2: number; z2: number; t: number; max: number; fire?: () => void; follow?: boolean; col?: number; drop?: Drop }
interface Zone { kind: 'hob' | 'drain' | 'vent'; x: number; z: number; r: number; x2: number; z2: number; t: number; max: number; tick: number; bossHit: boolean }
interface Kid { root: THREE.Object3D; jelly: THREE.Object3D; x: number; z: number; y: number; vy: number; hp: number; max: number; r: number; s: number; t: number; decoy: boolean; dead: boolean }
/** something to shoot at: a critter (e), a boss clone or decoy (k), the boss (neither), or empty air along the aim (free) */
type Tgt = { x: number; z: number; y: number; e: Enemy | null; k?: Kid; free?: boolean };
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
  /** King Dustbunny's dust storm round the screen edges, 0 to 1 (0.7.0) */
  haze?(k: number): void;
  /** Admiral Quackers' bubble shield over the boss bar, 0 to 1 (0.7.0) */
  bossShield?(k: number): void;
}

const Q = new URLSearchParams(location.search);
const TAU = Math.PI * 2;
const wrap = (a: number) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const v3 = new THREE.Vector3();
/** the bosses' jelly group scale (0.7.0: bigger bosses) */
const JS = 1.7;
const RED = 0xff2a4a, AMBER = 0xff9a1a;
/** distance from a point to a line segment, on the floor */
function segD(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const lx = x2 - x1, lz = z2 - z1, l2 = lx * lx + lz * lz || 1;
  const k = Math.max(0, Math.min(1, ((px - x1) * lx + (pz - z1) * lz) / l2));
  return Math.hypot(px - x1 - lx * k, pz - z1 - lz * k);
}
/** A rubber duckling: a body and a head in one piece (its beak is a second pool). */
function duckGeo(): THREE.BufferGeometry {
  const b = new THREE.SphereGeometry(1, 14, 10); b.scale(0.42, 0.34, 0.5);
  const h = new THREE.SphereGeometry(0.24, 12, 8); h.translate(0, 0.38, 0.26);
  const t = new THREE.ConeGeometry(0.16, 0.3, 8); t.rotateX(-1.2); t.translate(0, 0.16, -0.48);
  return mergeGeometries([b, h, t])!;
}
class Helix extends THREE.Curve<THREE.Vector3> {
  constructor() { super(); }
  getPoint(t: number, out = new THREE.Vector3()): THREE.Vector3 { return out.set(Math.cos(t * TAU * 26) * 0.26, Math.sin(t * TAU * 26) * 0.26, t); }
}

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
  camYaw = 0; camShake = 0; autoCam = 1;
  /** 0.9.0 aim and shoot: where Biscuit aims (= the camera's forward), what the crosshair is on, the trigger */
  aimYaw = 0; aimPoint = new THREE.Vector3(); aimLock = false; private lock: Tgt | null = null; private trigger = false; slowMo = 1; slowT = 0;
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
  // 0.8.0 wacky weapons: whoopee cushions on the floor, clockwork mice and the cheese truck, stink clouds, the sunbeam
  private mines: { x: number; z: number; t: number; yaw: number }[] = [];
  private walkers: { x: number; z: number; yaw: number; t: number; truck: boolean; hits: Enemy[]; kh: Kid[]; bossHit: boolean; life: number }[] = [];
  private stinks: { x: number; z: number; t: number; r: number }[] = [];
  private scorches: { x: number; z: number; t: number }[] = [];
  private sun = { x: 0, z: 0, on: false, k: 0, snd: 0, burn: 0 };
  private windN = 0;
  private minePool!: Pool; private walkerPool!: Pool; private truckPool!: Pool; private scorchPool!: Pool; private beam!: THREE.Mesh; private sunSpot = new THREE.Group(); private threatPool!: Pool;
  // 0.7.0 boss fights
  bossPhase = 1; private bossLast = ''; private bossN = 0; private bossDx = 0; private bossDz = 0; private bossLen = 0; private bossRun = 0;
  private bossWin = 0; private bossHide = false; private bossSpin = 0; private bossTip = 0; private bossLance = 0; bossShield = 0; private bossShieldMax = 1;
  private bossDizzy = 0; private tips = 0; private gloveK = 0; private gloveLen = 14; private gloveHit = false;
  private bossTop = 5; private bossW = 2.4; private decoyC = { x: 0, z: 0, a: 0, real: 0 };
  private tele: Tele[] = []; private zones: Zone[] = []; private kids: Kid[] = []; private waves: { x: number; z: number; r: number }[] = [];
  private puddles: { x: number; z: number; r: number; t: number }[] = []; private later: { t: number; fn: () => void }[] = [];
  private hazardT = 9; private jumpTele: Tele | null = null; private mvTele: Tele | null = null;
  private telePools!: Record<'disc' | 'fill' | 'edge' | 'line' | 'lineFill' | 'lineEdge', Pool>;
  private dropPools!: Record<Drop['kind'], Pool>;
  private puddlePool!: Pool; private wavePool!: Pool; private foamPool!: Pool; private moundPool!: Pool; private swirlPool!: Pool; private beakPool!: Pool;
  private glove = new THREE.Group(); private spring!: THREE.Mesh; private gloveHead = new THREE.Group();
  private bullseye = new THREE.Group(); private shieldMesh!: THREE.Mesh; private bossStars = new THREE.Group();
  private cracks: THREE.Object3D[] = []; private pupils: THREE.MeshToonMaterial[] = []; private lance: THREE.Object3D | null = null; private plate: THREE.Object3D | null = null;
  private bossCam = 0;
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
      duck: new Pool(duckGeo(), toon(0xffd23a), 40, g, 0.03),
      chicken: new Pool(chickenGeo(), toon(0xffffff, { vertexColors: true }), 40, g, 0.02),
      spoon: new Pool(spoonGeo(), toon(0xffffff, { vertexColors: true }), 16, g, 0.02),
    };
    this.beakPool = new Pool(new THREE.ConeGeometry(0.09, 0.22, 8).rotateX(Math.PI / 2).translate(0, 0.36, 0.5), toon(0xff8a2a), 40, g);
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
    this.markerPool = new Pool(markG, new THREE.MeshBasicMaterial({ color: 0xff4f6b, transparent: true, opacity: 0.6, depthWrite: false }), 64, g);
    this.buildFightBits(g, sphere, bubbleMat);
    this.buildWacky(g);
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
    this.clearFight();
    this.boss = makeBoss(k); this.boss.root.visible = false; this.scene.add(this.boss.root);
    this.prepBoss();
    (this.shotPools.blob.mesh.material as THREE.MeshToonMaterial).color.setHex(this.B.blob);
    this.best = Game.bestOf(k);
    this.critters.setShadow(k === 'meadow' || k === 'doorstep' ? 0x1d4a1a : 0x2a2030);
    this.fx.printColour = ({ meadow: 0x2f5a1f, doorstep: 0x4a3a2a, kitchen: 0x6a4a30, toys: 0x5a3a5a, bath: 0x3a6a8a, cellar: 0x141018 } as Record<AreaKey, number>)[k];
    this.fx.clear();
    this.buildStage();
    if (!this.bossStars.children.length && this.stars.children.length) for (let i = 0; i < 5; i++) this.bossStars.add(this.stars.children[0].clone());
  }

  /** 0.7.0: the pools and props the boss fights need (markings, dropped things, water rings, the spring glove...). */
  private buildFightBits(g: THREE.Group, sphere: THREE.SphereGeometry, bubbleMat: THREE.Material): void {
    const flat = (o: number) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const disc = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
    const ring = new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2);
    const lane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    const mk = (geo: THREE.BufferGeometry, o: number, n: number) => {
      const p = new Pool(geo, flat(o), n, g); p.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); p.mesh.renderOrder = 1; return p;
    };
    this.telePools = { disc: mk(disc, 0.22, 64), fill: mk(disc, 0.42, 64), edge: mk(ring, 0.9, 64), line: mk(lane, 0.22, 24), lineFill: mk(lane, 0.42, 24), lineEdge: mk(lane, 0.9, 48) };
    // a flowerpot with a rim, an apple, a cherry, a toy block
    const pot = mergeGeometries([new THREE.CylinderGeometry(0.62, 0.45, 0.95, 16), new THREE.CylinderGeometry(0.72, 0.72, 0.22, 16).translate(0, 0.5, 0)])!;
    const block = new THREE.BoxGeometry(1, 1, 1);
    this.dropPools = { pot: new Pool(pot, toon(0xd2774a), 16, g, 0.04), apple: new Pool(sphere, toon(0xe8322e), 4, g, 0.04), cherry: new Pool(sphere, toon(0xc8102e), 24, g, 0.03), block: new Pool(block, toon(0xffffff), 12, g, 0.04) };
    this.dropPools.block.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(12 * 3).fill(1), 3);
    const pud = new THREE.SphereGeometry(1, 24, 8); pud.scale(1, 0.07, 1);
    this.puddlePool = new Pool(pud, toon(0xffcfe2), 40, g);
    this.wavePool = new Pool(new THREE.CylinderGeometry(1, 1, 1, 56, 1, true).translate(0, 0.5, 0), toon(0x7fd6f2, { transparent: true, opacity: 0.72, side: THREE.DoubleSide }), 6, g);
    this.wavePool.mesh.renderOrder = 3;
    this.foamPool = new Pool(new THREE.TorusGeometry(1, 0.07, 6, 56).rotateX(Math.PI / 2), toon(0xffffff), 6, g);
    const mound = new THREE.SphereGeometry(1, 18, 10); mound.scale(1.7, 0.75, 1.7);
    this.moundPool = new Pool(mound, toon(0x7a5232), 1, g, 0.05);
    this.swirlPool = new Pool(new THREE.RingGeometry(0.55, 0.68, 24, 1, 0, Math.PI * 0.75).rotateX(-Math.PI / 2), flat(0.75), 8, g);
    this.swirlPool.mesh.renderOrder = 2;
    // Mister Springles' spring glove
    const red = toon(0xe8322e);
    const fist = new THREE.Mesh(sphere, red); fist.scale.set(0.85, 0.75, 0.95);
    const thumb = new THREE.Mesh(sphere, red); thumb.scale.setScalar(0.32); thumb.position.set(0.66, 0.12, -0.15);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.45, 16), toon(0xffffff)); cuff.rotation.x = Math.PI / 2; cuff.position.z = -0.8;
    this.gloveHead.add(fist, thumb, cuff); outline(this.gloveHead, 0.04);
    this.spring = new THREE.Mesh(new THREE.TubeGeometry(new Helix(), 640, 0.06, 5, false), toon(0xc8ccd6));
    this.glove.add(this.spring, this.gloveHead); this.glove.visible = false; g.add(this.glove);
    // the weak spot: a red and white bullseye with a gold middle
    for (const [r0, r1, c] of [[0.75, 1, 0xff2a4a], [0.5, 0.75, 0xffffff], [0.25, 0.5, 0xff2a4a], [0, 0.25, 0xffd84a]] as const) {
      const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 36), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
      m.renderOrder = 8; this.bullseye.add(m);
    }
    const back = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.12, 36), new THREE.MeshBasicMaterial({ color: 0x3a1420, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    back.renderOrder = 8; this.bullseye.add(back);
    this.bullseye.visible = false; g.add(this.bullseye);
    this.shieldMesh = new THREE.Mesh(sphere, bubbleMat); this.shieldMesh.visible = false; this.shieldMesh.renderOrder = 4; g.add(this.shieldMesh);
    this.bossStars.visible = false; this.scene.add(this.bossStars);
  }

  /** Measure the area's boss, give it its own pupils (they glow red in the last phase) and hide cracks on it (B7). */
  private prepBoss(): void {
    const J = this.boss.jelly;
    this.boss.root.updateMatrixWorld(true);
    const box = new THREE.Box3(), body: THREE.Mesh[] = [];
    J.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.outline && !m.userData.noCrack && m.name !== 'plate') { body.push(m); box.expandByObject(m); } });
    this.bossTop = box.max.y; this.bossW = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z);
    this.lance = J.getObjectByName('lance') ?? null; this.plate = J.getObjectByName('plate') ?? null;
    const pupil = toon(0x1e1420, { rim: false }), own = ownToon(0x1e1420, { rim: false });
    this.pupils = [own];
    J.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.material === pupil) m.material = own; });
    this.cracks = [];
    const rc = new THREE.Raycaster(), mat = new THREE.MeshBasicMaterial({ color: 0x3a1420 }), seg = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 6; i++) {
      const a = (i - 2.5) * 0.42 + rand(-0.1, 0.1), h = this.bossTop * (0.2 + (i % 3) * 0.2 + rand(0, 0.08));
      rc.set(new THREE.Vector3(Math.sin(a) * 14, h, Math.cos(a) * 14), new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a)));
      const hit = rc.intersectObjects(body, false)[0];
      if (!hit || !hit.face) continue;
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      const c = new THREE.Group(); c.position.copy(hit.point).addScaledVector(n, 0.03); c.lookAt(c.position.clone().add(n));
      let x = 0, y = 0, ang = rand(0, TAU);
      for (let k = 0; k < 4; k++) {
        const L = rand(0.24, 0.4); ang += rand(-0.9, 0.9);
        const m = new THREE.Mesh(seg, mat); m.scale.set(L, 0.06, 0.03); m.position.set(x + Math.cos(ang) * L / 2, y + Math.sin(ang) * L / 2, 0); m.rotation.z = ang; c.add(m);
        x += Math.cos(ang) * L; y += Math.sin(ang) * L;
        if (k === 1) { const b = new THREE.Mesh(seg, mat), ba = ang + 1.1; b.scale.set(0.22, 0.05, 0.03); b.position.set(x + Math.cos(ba) * 0.11, y + Math.sin(ba) * 0.11, 0); b.rotation.z = ba; c.add(b); }
      }
      c.visible = false; c.traverse(o => { o.userData.noCrack = true; o.userData.noOutline = true; }); J.add(c); this.cracks.push(c);
    }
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
    this.held = 'cork'; this.holdT = 0; this.swapT = -1; this.reloadT = -1; this.bolts = []; this.callQ = []; this.zapAgain = [];
    this.mines = []; this.walkers = []; this.stinks = []; this.scorches = []; this.sun.on = false; this.sun.k = 0; this.windN = 0; this.hero.setGun?.('cork');
    this.kills = 0; this.time = 0;
    this.enemies = []; this.shots = []; this.crumbs = [];
    this.wave = 0; this.queue = []; this.breather = 1.2; this.bossOn = false; this.boss.root.visible = false; this.hooks.bossBar(false, 0);
    this.clearFight(); this.puddles = [];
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
    // ---- aim: Biscuit aims where the camera looks; the crosshair settles on whatever sits on that line
    if (Q.has('bot')) { const b = this.nearest(this.px, this.pz, 20); if (b) this.camYaw += wrap(Math.atan2(b.x - this.px, b.z - this.pz) + Math.PI - this.camYaw) * Math.min(1, dt * 8); }
    this.aimYaw = this.camYaw + Math.PI;
    const help = inp.assist() * this.autoCam;
    this.lock = this.aimAt(22, 0.04 + 0.1 * help);
    // aim help on controller and touch: a gentle pull onto the critter under the crosshair while aiming or shooting
    if (this.lock && help >= 1 && (inp.aiming() || inp.fire() || mag > 0.1)) {
      const off = wrap(Math.atan2(this.lock.x - this.px, this.lock.z - this.pz) - this.aimYaw);
      this.camYaw += off * Math.min(1, dt * 5); this.aimYaw = this.camYaw + Math.PI;
    }
    this.trigger = inp.fire() || Q.has('bot');
    this.aimLock = !!this.lock;
    if (this.lock) this.aimPoint.set(this.lock.x, this.lock.y, this.lock.z);
    else this.aimPoint.set(this.px + Math.sin(this.aimYaw) * 9, 0.8, this.pz + Math.cos(this.aimYaw) * 9);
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
      // Baron Von Bundt's icing puddles are sticky
      const sticky = this.puddles.some(p => Math.hypot(this.px - p.x, this.pz - p.z) < p.r) ? 0.45 : 1;
      const tx = dx * this.speed * sticky, tz = dz * this.speed * sticky;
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

    // ---- facing: always where he aims (he strafes when running sideways)
    const tgt = this.lock;
    this.facing += wrap(this.aimYaw - this.facing) * (1 - Math.exp(-dt * 22));
    // the gun tips up at a tall target (the boss), and the swap and reload animations run on
    const pitchWant = tgt ? Math.atan2(Math.max(0, tgt.y - 0.75), Math.max(1.5, Math.hypot(tgt.x - this.px, tgt.z - this.pz))) : 0;
    this.aimPitch += (pitchWant - this.aimPitch) * (1 - Math.exp(-dt * 10));
    this.holdT += dt;
    if (this.swapT >= 0) { this.swapT += dt / 0.32; if (this.swapT >= 1) this.swapT = -1; }
    if (this.reloadT >= 0) { const g = this.guns.find(x => x.id === this.held); this.reloadT += dt / Math.max(0.3, (g ? GUNS[g.id].reload : 0.6)); if (this.reloadT >= 1 || !g || g.rl <= 0) this.reloadT = -1; }

    this.updateGuns(dt);
    this.updateShots(dt);
    this.updateWacky(dt);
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

  private nearest(x: number, z: number, range: number, front = false): { x: number; z: number; y: number; e: Enemy | null; k?: Kid } | null {
    let best: Enemy | null = null, bs = 1e9;
    const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw);
    for (const e of this.enemies) {
      if (e.dead || e.spawn < 1) continue;
      const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz);
      if (d > range) continue;
      const s = d * (front && (dx * fx + dz * fz) / (d || 1) < -0.2 ? 1.7 : 1);
      if (s < bs) { bs = s; best = e; }
    }
    let kid: Kid | null = null;
    for (const k of this.kids) {
      if (k.dead) continue;
      const d = Math.hypot(k.x - x, k.z - z) - k.r * 0.6;
      if (d < range && d < bs) { bs = d; kid = k; }
    }
    if (this.bossOn && this.bossHp > 0 && !this.bossHide) {
      const d = Math.hypot(this.bossX - x, this.bossZ - z) - this.bossR * 0.6;
      if (d < range && d < bs) return { x: this.bossX, z: this.bossZ, y: this.bossY + 2.6, e: null };
    }
    if (kid) return { x: kid.x, z: kid.z, y: kid.y + 2.6 * kid.s, e: null, k: kid };
    return best ? { x: best.x, z: best.z, y: best.y + best.r * 0.8, e: best } : null;
  }

  /** What the crosshair is on: the critter, clone or boss nearest the aim line within `cone` radians (wider for big ones). */
  private aimAt(range: number, cone: number): Tgt | null {
    let best: Tgt | null = null, bs = 1e9;
    const a0 = this.aimYaw;
    const test = (x: number, z: number, r: number, mk: () => Tgt) => {
      const dx = x - this.px, dz = z - this.pz, d = Math.hypot(dx, dz);
      if (d - r > range || d < 0.05) return;
      const off = Math.abs(wrap(Math.atan2(dx, dz) - a0));
      if (off > cone + Math.atan2(r * 0.85, d)) return;
      const sc = off * 6 + d * 0.05;
      if (sc < bs) { bs = sc; best = mk(); }
    };
    for (const e of this.enemies) if (!e.dead && e.spawn >= 1) test(e.x, e.z, e.r, () => ({ x: e.x, z: e.z, y: e.y + e.r * 0.8, e }));
    for (const k of this.kids) if (!k.dead) test(k.x, k.z, k.r * 0.6, () => ({ x: k.x, z: k.z, y: k.y + 2.6 * k.s, e: null, k }));
    if (this.bossOn && this.bossHp > 0 && !this.bossHide) test(this.bossX, this.bossZ, this.bossR * this.bossScale() * 0.8, () => ({ x: this.bossX, z: this.bossZ, y: this.bossY + 2.6, e: null }));
    return best;
  }
  /** Empty air straight down the aim, `range` away. */
  private freeAim(range: number): Tgt { return { x: this.px + Math.sin(this.aimYaw) * range, z: this.pz + Math.cos(this.aimYaw) * range, y: 0.75, e: null, free: true }; }

  private shoot(kind: GunId, ang: number, dmg: number, speed: number, range: number, o: Partial<Shot> = {}): void {
    const sx = this.px + Math.sin(this.facing) * 0.55, sz = this.pz + Math.cos(this.facing) * 0.55;
    const life = range / speed;
    this.shots.push({ kind, x: sx, y: 0.7, z: sz, vx: Math.sin(ang) * speed, vz: Math.cos(ang) * speed, vy: 0, dmg: dmg * this.dmgMult, life, r: 0.25, pierce: 0, hits: [], foe: false, blast: 0, s: 1, ...o });
  }

  private updateGuns(dt: number): void {
    this.fired = false;
    // a second zap from a level 5 static zapper, a beat after the first
    for (let i = this.zapAgain.length - 1; i >= 0; i--) { const z = this.zapAgain[i]; z.t -= dt; if (z.t <= 0) { this.zapAgain.splice(i, 1); const t = this.aimAt(GUNS.zap.range, 0.3); if (t) this.zap(t, z.lv); } }
    for (const g of this.guns) {
      const G = GUNS[g.id], L = g.lv;
      if (g.id === 'acorn' || g.id === 'cushion' || g.id === 'windup') continue;
      // reloading: no shots till the magazine is full again
      if (g.rl > 0) { g.rl -= dt * this.rateMult; if (g.rl <= 0) { g.rl = 0; g.ammo = magOf(g.id, L); } continue; }
      g.cd -= dt * this.rateMult * 1.12;
      if (g.cd > 0) continue;
      // 0.9.0: guns only fire while the trigger is held
      if (!this.trigger) { g.cd = 0; continue; }
      let rate = G.rate;
      if (g.id === 'cork' && L >= 4) rate *= 1.3;
      if (g.id === 'pea' && L >= 2) rate *= 1.25;
      const range = G.range + (g.id === 'seed' && L >= 4 ? 3 : 0) + (g.id === 'chilli' && L >= 4 ? G.range * 0.25 : 0) + (g.id === 'spoon' && L >= 4 ? 3 : 0);
      // at the critter under the crosshair if it is in range (the zapper's crackle jumps to one near the line), else straight ahead
      const lk = this.lock && Math.hypot(this.lock.x - this.px, this.lock.z - this.pz) <= range + 1 ? this.lock : null;
      const t: Tgt = (g.id === 'zap' ? (lk ?? this.aimAt(range, 0.3)) : lk) ?? this.freeAim(range);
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
        case 'chicken': {
          // a rubber chicken that bounces from critter to critter
          const n = L >= 4 ? 2 : 1, dmg = G.dmg * (L >= 3 ? 1.3 : 1), b = 3 + (L >= 2 ? 1 : 0);
          for (let i = 0; i < n; i++) this.shoot('chicken', ang + (n > 1 ? (i - 0.5) * 0.45 : 0), dmg, G.speed, range + 3, { r: 0.4, s: 1, pierce: b, y: 0.9, vy: 3.5, age: 0, base: G.speed });
          this.audio.play('squawk', 0.35, rand(1.15, 1.4));
          break;
        }
        case 'spoon': {
          // a wooden spoon that curls out and comes back, hitting on the way out and on the way home
          const n = L >= 5 ? 2 : 1, dmg = G.dmg * (L >= 2 ? 1.3 : 1), sp = G.speed * (L >= 4 ? 1.25 : 1), out = range / sp * 0.85;
          for (let i = 0; i < n; i++) {
            const c = (n > 1 ? (i === 0 ? 1 : -1) : (Math.random() < 0.5 ? 1 : -1)) * 1.6;
            this.shoot('spoon', ang - c * out * 0.5, dmg, sp, 99, { r: L >= 3 ? 0.65 : 0.5, s: L >= 3 ? 1.35 : 1, pierce: 99, y: 0.8, age: 0, curl: c, out, base: sp });
          }
          this.audio.play('whirl', 0.5, rand(0.9, 1.1));
          break;
        }
        case 'glass': {
          // the sunbeam burns whatever sits under its spot (the spot itself moves in updateWacky)
          const S = this.sun; if (!S.on) break;
          const dmg = G.dmg * (L >= 2 ? 1.3 : 1) * (L >= 5 ? 1.4 : 1) * this.dmgMult, R = L >= 3 ? 1.3 : 0.9;
          for (const e of this.enemies) if (!e.dead && e.spawn >= 1 && Math.hypot(e.x - S.x, e.z - S.z) < R + e.r * 0.6) { this.damage(e, dmg, 0, 0); if (Math.random() < 0.3) this.fx.puff(e.x, e.y + e.r * 1.5, e.z, 0.12, 0x9a8a7a, 0.4, 0.8); }
          for (const k of this.kids) if (!k.dead && Math.hypot(k.x - S.x, k.z - S.z) < R + k.r) this.hitKid(k, dmg);
          if (this.bossOn && this.bossHp > 0 && !this.bossHide && Math.hypot(this.bossX - S.x, this.bossZ - S.z) < this.bossR * this.bossScale() + R) this.hitBoss(dmg, S.x, 1, S.z);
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
        case 'chicken': this.feathers(mx, my, mz, 2); this.fx.puff(mx, my, mz, 0.16, 0xfff6ea, 0.2, 0.2); this.kick(0.06); break;
        case 'spoon': this.fx.puff(mx, my, mz, 0.12, 0xfff2d8, 0.18, 0.1); this.kick(0.05); break;
        case 'glass': if (Math.random() < 0.3) this.fx.sparkle(mx, my, mz, 1, 0.1, [0xfff6c0, 0xffffff]); break;
        case 'champ': this.poof(mx + fx * 0.3, my, mz + fz * 0.3, 0.7, 0xfff8e8); for (let i = 0; i < 6; i++) this.fx.puff(mx + fx * rand(0.2, 1.2), my + rand(-0.1, 0.2), mz + fz * rand(0.2, 1.2), rand(0.12, 0.22), 0xfffbe8, 0.5, 0.6); this.kick(0.26); this.camShake = Math.min(0.5, this.camShake + 0.1); this.hitStop = Math.max(this.hitStop, 0.03); break;
      }
    }
  }

  /** The static zapper: a crackle from the muzzle to the target, then jumping on to the nearest critters. */
  private zap(t: Tgt, L: number): void {
    const G = GUNS.zap;
    if (t.free) { this.hero.muzzle.getWorldPosition(v3); this.bolt(v3.clone(), new THREE.Vector3(t.x, 0.9, t.z), 0.06); this.audio.play('zap', 0.45, rand(1, 1.15)); return; }
    let dmg = G.dmg * (L >= 3 ? 1.3 : 1) * this.dmgMult;
    const jumps = 3 + (L >= 2 ? 1 : 0) + (L >= 4 ? 2 : 0);
    this.hero.muzzle.getWorldPosition(v3);
    let from = v3.clone();
    const hit = new Set<Enemy>();
    let cur: { x: number; y: number; z: number; e: Enemy | null; k?: Kid } | null = t;
    for (let j = 0; j <= jumps && cur; j++) {
      const to = new THREE.Vector3(cur.x, cur.e ? cur.e.y + cur.e.r : cur.k ? cur.k.y + 2 * cur.k.s : Math.min(4, this.bossY + 2.8), cur.z);
      this.bolt(from, to, j === 0 ? 0.07 : 0.055);
      if (cur.e) { hit.add(cur.e); this.damage(cur.e, dmg, 0, 0); cur.e.stun = Math.max(cur.e.stun, 0.12); }
      else if (cur.k) this.hitKid(cur.k, dmg);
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

  // ------------------------------------------------------------------ 0.8.0 wacky weapons

  private buildWacky(g: THREE.Object3D): void {
    const vc = toon(0xffffff, { vertexColors: true });
    this.minePool = new Pool(cushionGeo(), vc, 8, g, 0.02);
    this.walkerPool = new Pool(windupGeo(), vc, 8, g, 0.02);
    this.truckPool = new Pool(truckGeo(), vc, 2, g, 0.04);
    this.scorchPool = new Pool(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }), 90, g);
    this.scorchPool.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(90 * 3).fill(1), 3);
    this.scorchPool.mesh.renderOrder = 1;
    // the sunbeam: a soft cone of light from the lens down to a white-hot spot on the floor
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide } as const;
    const bg = new THREE.CylinderGeometry(0.11, 0.035, 1, 16, 1, true).translate(0, -0.5, 0);
    this.beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xfff0a0, opacity: 0.35, ...add }));
    this.beam.renderOrder = 5; this.beam.visible = false; g.add(this.beam);
    const spot = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe27a, opacity: 0.55, ...add }));
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.4, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, opacity: 0.9, ...add }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff9a2a, opacity: 0.8, ...add }));
    core.position.y = ring.position.y = 0.005;
    this.sunSpot.add(spot, core, ring); this.sunSpot.visible = false; this.sunSpot.renderOrder = 5; g.add(this.sunSpot);
    // 0.9.0: little red arrows round Biscuit's feet pointing at critters close behind him or off to the side
    const arrow = new THREE.ConeGeometry(0.2, 0.46, 3).rotateX(Math.PI / 2).scale(1, 0.25, 1);
    this.threatPool = new Pool(arrow, new THREE.MeshBasicMaterial({ color: 0xff3a5c, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }), 10, g);
    this.threatPool.mesh.renderOrder = 4;
  }

  /** A few floaty feathers (the rubber chicken). */
  private feathers(x: number, y: number, z: number, n: number): void {
    const cs = [0xffffff, 0xfff4c0, 0xffd23a];
    for (let i = 0; i < n; i++) this.fx.puff(x + rand(-0.3, 0.3), y + rand(-0.1, 0.3), z + rand(-0.3, 0.3), rand(0.07, 0.13), cs[i % 3], rand(0.5, 0.9), 0.15);
  }

  /** The rubber chicken bounces critter to critter; the spoon curls out and comes back to Biscuit. */
  private toyShot(s: Shot, dt: number, near: Enemy[]): void {
    s.age = (s.age ?? 0) + dt; s.cool = Math.max(0, (s.cool ?? 0) - dt);
    if (s.kind === 'chicken') {
      s.vy -= 22 * dt; s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
      if (s.y < 0.45) { s.y = 0.45; s.vy = Math.abs(s.vy) * 0.5 + 2.5; if (Math.random() < 0.5) this.fx.puff(s.x, 0.2, s.z, 0.15, 0xfff6ea, 0.25, 0.1); }
    } else {
      if (!s.back && s.age > (s.out ?? 0.6)) { s.back = true; s.hits = []; s.kh = []; s.bossHit = false; }
      if (!s.back) {
        const a = (s.curl ?? 0) * dt, c = Math.cos(a), n = Math.sin(a), vx = s.vx * c + s.vz * n;
        s.vz = -s.vx * n + s.vz * c; s.vx = vx;
      } else {
        const dx = this.px - s.x, dz = this.pz - s.z, d = Math.hypot(dx, dz) || 1, want = (s.base ?? 15) * 1.15, k = Math.min(1, dt * 6);
        s.vx += (dx / d * want - s.vx) * k; s.vz += (dz / d * want - s.vz) * k;
        if (d < 0.9) { s.life = 0; this.fx.sparkle(this.px, 0.9, this.pz, 3, 0.3, [0xffe8b0, 0xffffff]); return; }
      }
      s.x += s.vx * dt; s.z += s.vz * dt;
      if (Math.random() < dt * 14) this.fx.puff(s.x, s.y, s.z, 0.1, 0xfff2d8, 0.15, 0.02);
    }
    if (s.cool > 0) return;
    let hit: { x: number; z: number; e?: Enemy; k?: Kid; boss?: boolean } | null = null;
    for (const e of this.near(s.x, s.z, near)) {
      if (e.dead || e.spawn < 1 || s.hits.includes(e)) continue;
      if (Math.hypot(e.x - s.x, e.z - s.z) < e.r + s.r && Math.abs(s.y - (e.y + e.r)) < e.r + 0.7) { hit = { x: e.x, z: e.z, e }; break; }
    }
    if (!hit) for (const k of this.kids) if (!k.dead && !(s.kh ?? []).includes(k) && Math.hypot(k.x - s.x, k.z - s.z) < k.r + s.r) { hit = { x: k.x, z: k.z, k }; break; }
    if (!hit && !s.bossHit && this.bossOn && this.bossHp > 0 && !this.bossHide && Math.hypot(this.bossX - s.x, this.bossZ - s.z) < this.bossR * this.bossScale() + s.r) hit = { x: this.bossX, z: this.bossZ, boss: true };
    if (!hit) return;
    const sp = Math.hypot(s.vx, s.vz) || 1, push = s.kind === 'spoon' ? 2.5 : 1.6;
    if (hit.e) { this.damage(hit.e, s.dmg, s.vx / sp * push, s.vz / sp * push); s.hits.push(hit.e); }
    else if (hit.k) { this.hitKid(hit.k, s.dmg); (s.kh ??= []).push(hit.k); }
    else { this.hitBoss(s.dmg, s.x, s.y + 0.6, s.z); s.bossHit = true; }
    if (s.kind === 'spoon') { this.audio.play('bonk', 0.4, rand(1.2, 1.5)); return; }
    // the chicken: a squawk, a burst of feathers, then off to the next critter
    this.audio.play('squawk', 0.45, rand(0.9, 1.25));
    this.feathers(s.x, s.y, s.z, 4);
    s.cool = 0.12;
    if (s.pierce-- <= 0) { this.chickenEnd(s); s.life = 0; return; }
    let best: Enemy | null = null, bd = 7.5;
    for (const e of this.enemies) { if (e.dead || e.spawn < 1 || s.hits.includes(e)) continue; const d = Math.hypot(e.x - s.x, e.z - s.z); if (d < bd) { bd = d; best = e; } }
    const speed = s.base ?? 18;
    if (best) { const d = bd || 1; s.vx = (best.x - s.x) / d * speed; s.vz = (best.z - s.z) / d * speed; s.vy = 4 + d * 0.5; s.life = Math.max(s.life, d / speed + 0.6); }
    else if (hit.boss || hit.k) {
      // off the boss: up in the air and back down onto it
      const a = Math.atan2(s.x - hit.x, s.z - hit.z) + rand(-0.5, 0.5);
      s.vx = Math.sin(a) * speed * 0.35; s.vz = Math.cos(a) * speed * 0.35; s.vy = 8; s.life = Math.max(s.life, 1.1); s.cool = 0.35;
      if (hit.boss) this.later.push({ t: 0.35, fn: () => { s.bossHit = false; const d = Math.hypot(this.bossX - s.x, this.bossZ - s.z) || 1; s.vx = (this.bossX - s.x) / d * speed * 0.6; s.vz = (this.bossZ - s.z) / d * speed * 0.6; } });
    }
    else { this.chickenEnd(s); s.life = 0; }
  }

  /** The chicken's last bounce: a little poof, or at level 5 a feather burst that leaves critters dazed. */
  private chickenEnd(s: Shot): void {
    const g = this.guns.find(x => x.id === 'chicken');
    if (g && g.lv >= 5) {
      this.feathers(s.x, s.y, s.z, 14); this.poof(s.x, s.y, s.z, 0.9, 0xfffbe8);
      this.fx.ring(s.x, s.z, 0.3, 2.5, 0xfff4c0, 0.35);
      this.audio.play('squawk', 0.5, 0.75);
      for (const e of this.enemies) if (!e.dead && e.spawn >= 1 && Math.hypot(e.x - s.x, e.z - s.z) < 2.5 + e.r) { e.stun = Math.max(e.stun, 0.9); e.spinV += 10; }
    } else this.poof(s.x, s.y, s.z, 0.4, 0xfff6ea);
  }

  private updateWacky(dt: number): void {
    const near: Enemy[] = [];
    const cush = this.guns.find(g => g.id === 'cushion'), wind = this.guns.find(g => g.id === 'windup'), glass = this.guns.find(g => g.id === 'glass');
    const bossUp = this.bossOn && this.bossHp > 0 && !this.bossHide;
    // whoopee cushions: dropped behind Biscuit, armed after a moment, PFFT when stepped on
    if (cush) {
      const L = cush.lv, max = 4 + (L >= 4 ? 2 : 0);
      cush.cd -= dt * this.rateMult * (L >= 4 ? 1.4 : 1);
      if (cush.cd <= 0) {
        if (this.mines.length < max && (this.enemies.some(e => !e.dead) || bossUp)) {
          cush.cd = 1 / GUNS.cushion.rate;
          const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
          const m = { x: this.px - fx * 0.9 + rand(-0.3, 0.3), z: this.pz - fz * 0.9 + rand(-0.3, 0.3), t: 0, yaw: rand(0, TAU) };
          this.mines.push(m); this.audio.play('bonk', 0.2, 0.6); this.fx.puff(m.x, 0.2, m.z, 0.25, 0xffd0e4, 0.3, 0.2);
        } else cush.cd = 0.2;
      }
      const R = GUNS.cushion.range * (L >= 2 ? 1.3 : 1), dmg = GUNS.cushion.dmg * (L >= 3 ? 1.3 : 1) * this.dmgMult;
      for (let i = this.mines.length - 1; i >= 0; i--) {
        const m = this.mines[i]; m.t += dt;
        if (m.t < 0.4) continue;
        let go = false;
        for (const e of this.near(m.x, m.z, near)) if (!e.dead && e.spawn >= 1 && e.y < 1.2 && Math.hypot(e.x - m.x, e.z - m.z) < e.r + 0.5) { go = true; break; }
        if (!go) for (const k of this.kids) if (!k.dead && Math.hypot(k.x - m.x, k.z - m.z) < k.r + 0.4) { go = true; break; }
        if (!go && bossUp && this.bossY < 1 && Math.hypot(this.bossX - m.x, this.bossZ - m.z) < this.bossR * this.bossScale() + 0.4) go = true;
        if (!go) continue;
        this.mines.splice(i, 1);
        this.pffft(m.x, m.z, R, dmg, L >= 5);
      }
    }
    for (let i = this.stinks.length - 1; i >= 0; i--) {
      const S = this.stinks[i]; S.t -= dt;
      if (S.t <= 0) { this.stinks.splice(i, 1); continue; }
      if (Math.random() < dt * 9) { const a = rand(0, TAU), r = rand(0, S.r * 0.8); this.fx.puff(S.x + Math.cos(a) * r, rand(0.2, 0.7), S.z + Math.sin(a) * r, rand(0.25, 0.45), Math.random() < 0.5 ? 0xb8e86a : 0xd8f5a0, rand(0.6, 1), 0.3); }
      for (const e of this.near(S.x, S.z, near)) if (!e.dead && Math.hypot(e.x - S.x, e.z - S.z) < S.r + e.r) e.fear = Math.max(e.fear, 1.4);
    }
    // clockwork mice: wound up and let go, they waddle to the nearest critter and pop like party poppers
    if (wind) {
      const L = wind.lv, max = 2 + (L >= 2 ? 1 : 0) + (L >= 4 ? 2 : 0);
      const dmg = GUNS.windup.dmg * (L >= 3 ? 1.3 : 1) * this.dmgMult, sp = GUNS.windup.speed * (L >= 2 ? 1.2 : 1);
      wind.cd -= dt * this.rateMult * (L >= 2 ? 1.25 : 1);
      if (wind.cd <= 0) {
        const t = this.trigger ? (this.lock ?? this.freeAim(8)) : null;
        if (t && this.walkers.filter(w => !w.truck).length < max) {
          wind.cd = 1 / GUNS.windup.rate; this.windN++;
          const ang = Math.atan2(t.x - this.px, t.z - this.pz);
          if (L >= 5 && this.windN % 6 === 0 && !this.walkers.some(w => w.truck)) {
            this.walkers.push({ x: this.px - Math.sin(ang) * 3, z: this.pz - Math.cos(ang) * 3, yaw: ang, t: 0, truck: true, hits: [], kh: [], bossHit: false, life: 3.4 });
            this.audio.play('windup', 0.6, 0.7); this.audio.play('squawk', 0.55, 0.5);
            this.hooks.callout?.('CHEESE TRUCK!', 'BEEP BEEP', '#ffd23a');
          } else {
            const n = L >= 4 ? 2 : 1;
            for (let i = 0; i < n; i++) { const a = ang + (n > 1 ? (i - 0.5) * 0.9 : 0); this.walkers.push({ x: this.px + Math.sin(a) * 0.6, z: this.pz + Math.cos(a) * 0.6, yaw: a, t: 0, truck: false, hits: [], kh: [], bossHit: false, life: 7 }); }
            this.audio.play('windup', 0.45, rand(0.95, 1.1));
          }
        } else wind.cd = 0.1;
      }
      for (let i = this.walkers.length - 1; i >= 0; i--) {
        const w = this.walkers[i]; w.t += dt; w.life -= dt;
        if (w.truck) {
          // the cheese truck drives straight through, knocking everything flying
          const fx = Math.sin(w.yaw), fz = Math.cos(w.yaw);
          w.x += fx * 9 * dt; w.z += fz * 9 * dt;
          for (const e of this.near(w.x, w.z, near)) {
            if (e.dead || e.spawn < 1 || w.hits.includes(e) || Math.hypot(e.x - w.x, e.z - w.z) > e.r + 1.0) continue;
            w.hits.push(e);
            const side = Math.sign((e.x - w.x) * fz - (e.z - w.z) * fx) || 1;
            this.damage(e, dmg * 3, fx * 6 + fz * side * 4, fz * 6 - fx * side * 4);
            if (!e.dead && e.r < 1) e.airV = 8;
            this.audio.play('bonk', 0.4, rand(0.7, 0.9));
          }
          for (const k of this.kids) if (!k.dead && !w.kh.includes(k) && Math.hypot(k.x - w.x, k.z - w.z) < k.r + 0.9) { w.kh.push(k); this.hitKid(k, dmg * 3); }
          if (!w.bossHit && bossUp && Math.hypot(this.bossX - w.x, this.bossZ - w.z) < this.bossR * this.bossScale() + 1.2) {
            w.bossHit = true; this.hitBoss(dmg * 4, w.x, 1.5, w.z); this.poof(w.x + fx, 1.2, w.z + fz, 1.1); this.camShake = Math.min(0.5, this.camShake + 0.12); this.audio.play('slam', 0.5, 1.2);
          }
          if (Math.random() < dt * 20) this.fx.puff(w.x - fx * 1.4 + rand(-0.6, 0.6), 0.25, w.z - fz * 1.4 + rand(-0.6, 0.6), rand(0.25, 0.4), 0xe8dcc4, 0.5, 0.3);
          if (w.life <= 0) { this.walkers.splice(i, 1); this.poof(w.x, 0.8, w.z, 1.2, 0xffe27a); }
          continue;
        }
        const t = this.nearest(w.x, w.z, 14);
        if (t) w.yaw += Math.max(-7 * dt, Math.min(7 * dt, wrap(Math.atan2(t.x - w.x, t.z - w.z) - w.yaw)));
        w.x += Math.sin(w.yaw) * sp * dt; w.z += Math.cos(w.yaw) * sp * dt;
        const ld = Math.hypot(w.x, w.z); if (ld > ARENA_R) { w.x *= ARENA_R / ld; w.z *= ARENA_R / ld; }
        let pop = w.life <= 0;
        if (t && !pop) {
          const reach = t.e ? t.e.r + 0.45 : t.k ? t.k.r + 0.3 : this.bossR * this.bossScale() + 0.3;
          if (Math.hypot(t.x - w.x, t.z - w.z) < reach) pop = true;
        }
        if (pop) { this.walkers.splice(i, 1); this.mousePop(w.x, w.z, dmg); }
        else if (Math.random() < dt * 6) this.fx.puff(w.x, 0.1, w.z, 0.1, 0xf2ead8, 0.3, 0.1);
      }
    }
    // the magnifying glass: a sunbeam spot that slides toward the nearest critter, leaving a scorch trail
    const S = this.sun;
    if (glass) {
      const L = glass.lv;
      const t = glass.rl > 0 || !this.trigger ? null : this.lock && Math.hypot(this.lock.x - this.px, this.lock.z - this.pz) <= GUNS.glass.range ? this.lock : this.freeAim(6.5);
      if (t) {
        if (!S.on) { const a = Math.atan2(t.x - this.px, t.z - this.pz); S.x = this.px + Math.sin(a) * 1.2; S.z = this.pz + Math.cos(a) * 1.2; S.on = true; }
        const dx = t.x - S.x, dz = t.z - S.z, d = Math.hypot(dx, dz), v = (L >= 5 ? 9 : 6) * dt;
        if (d > v) { S.x += dx / d * v; S.z += dz / d * v; } else { S.x = t.x; S.z = t.z; }
        const last = this.scorches[this.scorches.length - 1];
        if (!last || Math.hypot(last.x - S.x, last.z - S.z) > 0.45) this.scorches.push({ x: S.x, z: S.z, t: 3.5 });
        if (Math.random() < dt * 12) this.fx.puff(S.x + rand(-0.15, 0.15), 0.15, S.z + rand(-0.15, 0.15), rand(0.1, 0.18), 0xd8d0c4, rand(0.5, 0.8), 0.9);
        if (Math.random() < dt * 6) this.fx.sparkle(S.x, 0.2, S.z, 1, 0.2, [0xfff2a0, 0xffb03a]);
        S.snd -= dt; if (S.snd <= 0) { S.snd = 0.5; this.audio.play('sizzle', 0.35, rand(0.9, 1.1)); }
      } else S.on = false;
      if (L >= 4 && this.scorches.length) {
        S.burn -= dt;
        if (S.burn <= 0) {
          S.burn = 0.4;
          const bd = GUNS.glass.dmg * 0.8 * this.dmgMult;
          for (const e of this.enemies) {
            if (e.dead || e.spawn < 1 || KINDS[e.kind].fly) continue;
            for (const c of this.scorches) if (Math.hypot(e.x - c.x, e.z - c.z) < 0.7 + e.r * 0.5) { this.damage(e, bd, 0, 0, true); break; }
          }
        }
      }
    } else S.on = false;
    S.k += ((S.on ? 1 : 0) - S.k) * Math.min(1, dt * 10);
    for (let i = this.scorches.length - 1; i >= 0; i--) { this.scorches[i].t -= dt; if (this.scorches[i].t <= 0) this.scorches.splice(i, 1); }
  }

  /** A whoopee cushion goes off: a green PFFT cloud that throws critters in the air. */
  private pffft(x: number, z: number, R: number, dmg: number, stink: boolean): void {
    for (const e of this.enemies) {
      if (e.dead || e.spawn < 1) continue;
      const d = Math.hypot(e.x - x, e.z - z); if (d > R + e.r) continue;
      const dd = d || 1;
      this.damage(e, dmg * (1 - d / (R + e.r) * 0.4), (e.x - x) / dd * 7, (e.z - z) / dd * 7);
      if (!e.dead && e.r < 1) e.airV = 7 + rand(0, 2);
    }
    for (const k of this.kids) if (!k.dead && Math.hypot(k.x - x, k.z - z) < R + k.r) this.hitKid(k, dmg);
    if (this.bossOn && this.bossHp > 0 && !this.bossHide && Math.hypot(this.bossX - x, this.bossZ - z) < this.bossR * this.bossScale() + R) this.hitBoss(dmg * 1.2, x, 1, z);
    const cs = [0xb8e86a, 0xd8f5a0, 0x9ad04a];
    this.fx.ring(x, z, 0.3, R, 0xb8e86a, 0.35);
    for (let i = 0; i < 10; i++) this.fx.puff(x + rand(-1, 1) * R * 0.5, rand(0.3, 0.9), z + rand(-1, 1) * R * 0.5, rand(0.25, 0.45), cs[i % 3], rand(0.5, 0.9), rand(0.4, 1));
    this.poof(x, 0.5, z, R * 0.35, 0xd8f5a0);
    this.fx.hitStars(x, 0.8, z, 4, 1.1);
    this.audio.play('pffft', 0.65, rand(0.9, 1.15));
    this.camShake = Math.min(0.5, this.camShake + 0.05); this.input.rumble(0.3, 0.2, 90);
    if (stink) this.stinks.push({ x, z, t: 2.5, r: R });
  }

  /** A clockwork mouse pops like a party popper. */
  private mousePop(x: number, z: number, dmg: number): void {
    const R = 1.8;
    for (const e of this.enemies) {
      if (e.dead || e.spawn < 1) continue;
      const d = Math.hypot(e.x - x, e.z - z); if (d > R + e.r) continue;
      const dd = d || 1; this.damage(e, dmg, (e.x - x) / dd * 4, (e.z - z) / dd * 4);
    }
    for (const k of this.kids) if (!k.dead && Math.hypot(k.x - x, k.z - z) < R + k.r) this.hitKid(k, dmg);
    if (this.bossOn && this.bossHp > 0 && !this.bossHide && Math.hypot(this.bossX - x, this.bossZ - z) < this.bossR * this.bossScale() + R) this.hitBoss(dmg, x, 1, z);
    this.fx.sprinkle(x, 0.6, z, 16, 1.2);
    this.fx.sparkle(x, 0.8, z, 8, 0.8, [0xff6b9a, 0xffd23a, 0x5ab4ff, 0x7bd45a, 0xffffff]);
    this.fx.puff(x, 0.5, z, 0.4, 0xfff6ea, 0.3, 0.4);
    this.fx.hitStars(x, 0.7, z, 3, 1);
    this.audio.play('pop', 0.6, 1.25);
  }

  private drawWacky(): void {
    const q = new THREE.Euler(), t = this.time, sv = new THREE.Vector3();
    const mp = this.minePool; mp.begin();
    for (const m of this.mines) { const k = Math.min(1, m.t / 0.4), b = 1 + Math.sin(t * 5 + m.yaw) * 0.04; mp.add(m.x, 0, m.z, sv.set(b, Math.max(0.05, k) * b, b), q.set(0, m.yaw, 0)); }
    mp.end();
    const wp = this.walkerPool, tp = this.truckPool; wp.begin(); tp.begin();
    for (const w of this.walkers) {
      if (w.truck) tp.add(w.x, Math.abs(Math.sin(w.t * 18)) * 0.06, w.z, 0.8, q.set(0, w.yaw, Math.sin(w.t * 13) * 0.03));
      else wp.add(w.x, Math.abs(Math.sin(w.t * 22)) * 0.07, w.z, 1.1, q.set(0, w.yaw, Math.sin(w.t * 22) * 0.12));
    }
    wp.end(); tp.end();
    const sp = this.scorchPool; sp.begin();
    const hot = (this.guns.find(g => g.id === 'glass')?.lv ?? 0) >= 4;
    for (const c of this.scorches) { const k = Math.min(1, c.t / 1.2); sp.add(c.x, 0.04, c.z, 0.55 * (0.4 + 0.6 * k), undefined, hot && c.t > 2.4 ? 0x8a3a12 : 0x3a2418); }
    sp.end();
    // threat arrows: critters within 9 steps that are well off the aim line
    const th = this.threatPool; th.begin();
    if (this.phase === 'play') {
      let n = 0;
      for (const e of this.enemies) {
        if (e.dead || e.spawn < 1 || n >= 10) continue;
        const dx = e.x - this.px, dz = e.z - this.pz, d = Math.hypot(dx, dz);
        if (d > 9 || d < 0.8) continue;
        const a = Math.atan2(dx, dz); if (Math.abs(wrap(a - this.aimYaw)) < 0.95) continue;
        const pulse = 1 + Math.sin(t * 10 + n) * 0.12, near = 1.25 - d / 18;
        th.add(this.px + Math.sin(a) * 1.5, 0.12, this.pz + Math.cos(a) * 1.5, pulse * near, q.set(0, a, 0)); n++;
      }
    }
    th.end();
    // the sunbeam and its spot
    const S = this.sun, on = S.k > 0.02 && this.phase !== 'menu';
    this.beam.visible = this.sunSpot.visible = on;
    if (on) {
      const R = (this.guns.find(g => g.id === 'glass')?.lv ?? 1) >= 3 ? 1.3 : 0.9;
      this.sunSpot.position.set(S.x, 0.06, S.z);
      this.sunSpot.scale.setScalar(R * S.k * (1 + Math.sin(t * 30) * 0.06));
      const from = this.held === 'glass' && this.swapT < 0 ? this.hero.muzzle.getWorldPosition(v3) : v3.set(this.px, 1.3, this.pz);
      const dir = sv.set(S.x - from.x, 0.08 - from.y, S.z - from.z), len = dir.length();
      this.beam.position.copy(from);
      this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.divideScalar(len || 1));
      this.beam.scale.set(0.55 + R * 0.2, len, 0.55 + R * 0.2);
      (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.35 * S.k * (0.85 + Math.sin(t * 40) * 0.15);
    }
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
      if (s.kind === 'chicken' || s.kind === 'spoon') { s.life -= dt; this.toyShot(s, dt, near); if (s.life <= 0) this.shots.splice(i, 1); continue; }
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
        if (!gone) for (const k of this.kids) {
          if (k.dead || Math.hypot(k.x - s.x, k.z - s.z) > k.r + s.r) continue;
          if (s.blast) this.explode(s); else this.hitKid(k, s.dmg);
          gone = true; break;
        }
        if (!gone && this.bossOn && this.bossHp > 0 && !this.bossHide && Math.hypot(this.bossX - s.x, this.bossZ - s.z) < this.bossR * this.bossScale() + s.r) {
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
    for (const k of this.kids) if (!k.dead && Math.hypot(k.x - s.x, k.z - s.z) < r + k.r) this.hitKid(k, s.dmg);
    if (this.bossOn && Math.hypot(this.bossX - s.x, this.bossZ - s.z) < r + this.bossR) this.hitBoss(s.dmg, s.x, 2.5, s.z);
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
    const hp = K.hp * HARD.hp * this.A.hp * (1 + (this.wave - 1) * 0.12);
    Game.see(kind);
    this.enemies.push({ kind, x: x!, z: z!, y: 0, vx: 0, vz: 0, hp, max: hp, r: K.r, yaw: 0, t: Math.random() * 10, flash: 0, spawn: 0, cd: rand(1.5, 3), acorn: 0, dead: false, kx: 0, kz: 0, spin: 0, spinV: 0, stun: 0, burn: 0, burnD: 0, burnT: 0, fear: 0, air: 0, airV: 0 });
    this.fx.puff(x!, 0.3, z!, K.r * 1.2, 0xfff6ea, 0.4, 0.4);
  }

  private hurt(n: number): void {
    if (this.inv > 0 || this.roll >= 0 || this.god || this.hp <= 0) return;
    this.hp -= n * HARD.dmg; this.inv = 0.7; this.hurtT = 0.45;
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
      let sp = K.speed * HARD.speed * (1 + (this.wave - 1) * 0.02);
      let mx = dx, mz = dz;
      if (e.kind === 'gummy' || e.kind === 'mini') sp *= 0.55 + Math.abs(Math.sin(e.t * 5)) * 0.9;
      if (e.kind === 'buzz') { const s = Math.sin(e.t * 3) * 0.8; mx = dx - dz * s; mz = dz + dx * s; }
      if (e.kind === 'spitter') {
        if (d < 8) { mx = -dx; mz = -dz; sp *= 0.8; } else if (d < 12) { mx = -dz; mz = dx; sp *= 0.5; }
        e.cd -= dt;
        if (e.cd <= 0 && d < 16) {
          e.cd = rand(2.2, 3.2) * HARD.spit;
          const s = 9;
          this.shots.push({ kind: 'spit', x: e.x + dx * 0.6, y: 0.5, z: e.z + dz * 0.6, vx: dx * s, vz: dz * s, vy: 0, dmg: 7, life: 2.2, r: 0.25, pierce: 0, hits: [], foe: true, blast: 0, s: 0.22 });
          this.audio.play('spit', 0.4);
          e.flash = 0.4;
        }
      }
      // 0.8.0: scared off by a stink cloud; steering round the magnifying glass's scorch marks
      if (e.fear > 0) { e.fear -= dt; mx = -dx; mz = -dz; sp *= 0.75; if (Math.random() < dt * 3) this.fx.puff(e.x, e.y + e.r * 1.6, e.z, 0.14, 0xb8e86a, 0.5, 0.5); }
      if (this.scorches.length && !K.fly) for (const c of this.scorches) {
        const ox = e.x - c.x, oz = e.z - c.z, od = Math.hypot(ox, oz), keep = 1.2 + e.r;
        if (od < keep && od > 1e-3) { const k = (keep - od) * 2.2; mx += ox / od * k; mz += oz / od * k; }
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
      if (e.airV !== 0 || e.air > 0) { e.airV -= 26 * dt; e.air += e.airV * dt; if (e.air <= 0) { e.air = 0; e.airV = 0; } e.y += e.air; }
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
        if (Math.hypot(this.px + Math.cos(a) * ac.r - this.bossX, this.pz + Math.sin(a) * ac.r - this.bossZ) < this.bossR + 0.3 && (this.time % 0.5) < dt) this.hitBoss(ac.dmg, this.bossX, 2, this.bossZ);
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
    for (const [k, n] of Object.entries(W.mix) as [Kind, number][]) for (let i = 0; i < Math.round(n * HARD.count); i++) q.push(k);
    for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
    // big ones come in the second half
    q.sort((a, b) => (a === 'bruiser' ? 1 : 0) - (b === 'bruiser' ? 1 : 0));
    this.queue = q; this.spawnEvery = W.time / q.length; this.spawnT = 0.3; this.waveT = 0;
    this.hooks.banner(`WAVE ${this.wave}`, `OF ${BOSS_WAVE}`);
    this.audio.play('wave', 0.6);
  }

  // ------------------------------------------------------------------ the boss (0.7.0: every boss has its own moves)

  private bossScale(): number { return 1 + this.bossSquash * 0.1; }
  /** Bosses grow a little with each phase. */
  private bossGrow(): number { return 1 + (this.bossPhase - 1) * 0.06; }
  get bossR(): number { return this.B.r * this.bossGrow(); }

  private static MOVES: Record<AreaKey, [string, number, number][]> = {
    meadow: [['jump', 1, 1], ['spit', 0.8, 1], ['charge', 1.5, 1], ['call', 0.5, 1]],
    doorstep: [['jump', 0.8, 1], ['pots', 1.3, 1], ['burrow', 1.3, 1], ['call', 0.5, 1]],
    kitchen: [['jump', 0.7, 1], ['spit', 0.6, 1], ['roll', 1.5, 1], ['cherries', 1.2, 1]],
    toys: [['boing', 1.3, 1], ['punch', 1.3, 1], ['decoy', 1.4, 2], ['call', 0.5, 1]],
    bath: [['wave', 1.3, 1], ['torpedo', 1.3, 1], ['shield', 1.3, 2], ['spit', 0.6, 1]],
    cellar: [['hoover', 1.3, 1], ['storm', 1.2, 2], ['jump', 0.8, 1], ['call', 0.7, 1]],
  };

  private startBoss(): void {
    Game.see('boss:' + this.area);
    this.clearFight();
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

  /** Everything a boss fight leaves lying about, cleared (a new fight, a reset, the boss beaten). */
  private clearFight(): void {
    this.bossPhase = 1; this.bossLast = ''; this.bossN = 0; this.bossHide = false; this.bossTip = 0; this.bossSpin = 0; this.bossLance = 0;
    this.bossShield = 0; this.gloveK = 0; this.hazardT = 9; this.tips = 0; this.jumpTele = null; this.mvTele = null;
    this.tele = []; this.zones = []; this.waves = []; this.later = [];
    for (const k of this.kids) k.root.removeFromParent();
    this.kids = [];
    this.hooks.haze?.(0); this.hooks.bossShield?.(0); this.audio.musicRate(1);
    for (const c of this.cracks) c.visible = false;
    for (const m of this.pupils) m.emissive.setScalar(0);
    if (this.lance) this.lance.rotation.x = -1.1;
  }

  /** A red marking on the floor that fills up, then goes off (B8). Lines use r as their width. */
  private addTele(t: Partial<Tele> & { kind: Tele['kind']; x: number; z: number; r: number; max: number }): Tele {
    const T: Tele = { x2: t.x, z2: t.z, t: 0, ...t };
    this.tele.push(T); return T;
  }

  /** Something lobbed or dropped onto a marked circle: a flowerpot, an apple, cherries, toy blocks. */
  private dropTele(kind: Drop['kind'], x: number, z: number, r: number, max: number, arc: boolean, dmg: number, room: boolean, s = 1): void {
    const l = Math.hypot(x, z), lim = ARENA_R - 1.5; if (l > lim) { x *= lim / l; z *= lim / l; }
    this.addTele({ kind: 'circle', x, z, r, max, col: room ? AMBER : RED, drop: { kind, sx: this.bossX, sz: this.bossZ, arc, s, c: [0xff5a7a, 0x4fb2f0, 0xffc83d, 0x7ddb8a][Math.floor(Math.random() * 4)] },
      fire: () => this.smash(kind, x, z, r, dmg, room, s) });
  }

  private smash(kind: Drop['kind'], x: number, z: number, r: number, dmg: number, room: boolean, s: number): void {
    switch (kind) {
      case 'pot': this.fx.sprinkle(x, 0.6, z, 16, 1.4 * s); for (let i = 0; i < 6; i++) this.fx.puff(x + rand(-1, 1) * r * 0.6, 0.3, z + rand(-1, 1) * r * 0.6, rand(0.4, 0.7) * s, 0x7a5232, 0.6, 0.6); this.fx.pop(x, 0.5, z, 0xd2774a, 1.2 * s); this.audio.play('bonk', 0.7, 0.6); break;
      case 'apple': this.fx.pop(x, 0.6, z, 0xe8322e, 2.2); this.fx.splat(x, z, 0xfff1c8, 2.4); this.poof(x, 0.6, z, 1.4); this.audio.play('popBig', 0.8, 0.8); break;
      case 'cherry': this.fx.pop(x, 0.4, z, 0xc8102e, 1); this.fx.splat(x, z, 0xb0102a, 1.4); this.audio.play('pop', 0.5, 0.7); break;
      case 'block': this.fx.ring(x, z, 0.3, r + 0.5, 0xffffff, 0.3); this.poof(x, 0.5, z, 0.8); this.audio.play('bonk', 0.8, 0.5); break;
    }
    this.fx.ring(x, z, 0.3, r, room ? 0xffb03a : 0xffffff, 0.35);
    this.camShake = Math.min(0.5, this.camShake + (room ? 0.18 : 0.06));
    if (Math.hypot(this.px - x, this.pz - z) < r + 0.3) this.hurt(dmg);
    if (room && !this.bossHide && Math.hypot(this.bossX - x, this.bossZ - z) < r + this.bossR * 0.6) this.roomHit();
  }

  /** A room hazard caught the boss (B10): a chunk of damage and a short daze. */
  private roomHit(): void {
    if (!this.bossOn || this.bossHp <= 0 || this.bossHide) return;
    this.hitBoss(this.B.hp * 0.035, this.bossX, 3.5, this.bossZ, true);
    if (this.bossHp <= 0) return;
    this.hooks.callout?.('BONK!', 'THE ROOM GOT HIM', '#ffb03a');
    if (['chase', 'tired', 'spit', 'call', 'pots', 'cherries', 'storm', 'shield'].includes(this.bossState)) this.dizzy(2.4, false);
  }

  private pickMove(): void {
    const list = Game.MOVES[this.area].filter(m => m[2] <= this.bossPhase && m[0] !== this.bossLast);
    let r = Math.random() * list.reduce((s, m) => s + m[1], 0), pick = list[0][0];
    for (const m of list) { r -= m[1]; if (r <= 0) { pick = m[0]; break; } }
    this.bossLast = pick; this.bossN = 0; this.startMove(pick);
  }

  private go(s: string): void { this.bossState = s; this.bossT = 0; }

  private startMove(m: string): void {
    const R = this.bossR, dx = this.px - this.bossX, dz = this.pz - this.bossZ, d = Math.hypot(dx, dz) || 1, toP = Math.atan2(dx, dz);
    switch (m) {
      case 'jump': this.jumpTele = this.addTele({ kind: 'circle', x: this.px, z: this.pz, r: R + 1.2, max: 1.7, follow: true }); this.go('crouch'); break;
      case 'spit': case 'call': case 'pots': case 'cherries': case 'wave': this.go(m); break;
      case 'charge':
        this.bossYaw = toP; this.bossLen = Math.max(10, Math.min(20, d + 7));
        this.mvTele = this.addTele({ kind: 'line', x: this.bossX, z: this.bossZ, x2: this.bossX + dx / d * this.bossLen, z2: this.bossZ + dz / d * this.bossLen, r: 2 * R + 0.6, max: 0.9 });
        this.audio.play('boss', 0.5, 1.4); this.go('aim'); break;
      case 'burrow': this.audio.play('roll', 0.8, 0.45); this.go('dig'); break;
      case 'roll':
        this.bossYaw = toP; this.bossLen = Math.max(12, Math.min(24, d + 9)); this.bossRun = 0;
        this.mvTele = this.addTele({ kind: 'line', x: this.bossX, z: this.bossZ, x2: this.bossX + dx / d * this.bossLen, z2: this.bossZ + dz / d * this.bossLen, r: 2 * (R * 0.7 + 0.4), max: 0.85 });
        this.go('tip'); break;
      case 'boing': this.boingCrouch(); break;
      case 'punch': {
        this.bossYaw = toP;
        const sx = this.bossX + dx / d * R * 0.6, sz = this.bossZ + dz / d * R * 0.6;
        this.mvTele = this.addTele({ kind: 'line', x: sx, z: sz, x2: sx + dx / d * this.gloveLen, z2: sz + dz / d * this.gloveLen, r: 1.9, max: 0.8 });
        this.go('paim'); break;
      }
      case 'decoy': this.go('dduck'); break;
      case 'torpedo': {
        const n = this.bossPhase >= 3 ? 5 : 3;
        for (let k = 0; k < n; k++) {
          const a = toP + (k - (n - 1) / 2) * 0.36, fx = Math.sin(a), fz = Math.cos(a), sx = this.bossX + fx * R, sz = this.bossZ + fz * R;
          this.addTele({ kind: 'line', x: sx, z: sz, x2: sx + fx * 20, z2: sz + fz * 20, r: 1.3, max: 0.9 + k * 0.05, fire: () => {
            for (let j = 0; j < 4; j++) this.later.push({ t: j * 0.2, fn: () => {
              this.shots.push({ kind: 'duck', x: sx, y: 0.3, z: sz, vx: fx * 12, vz: fz * 12, vy: 0, dmg: 12, life: 1.9, r: 0.45, pierce: 0, hits: [], foe: true, blast: 0, s: 1 });
              this.audio.play('bonk', 0.25, 1.9);
            } });
          } });
        }
        this.bossSquash = 0.6; this.go('taim'); break;
      }
      case 'shield':
        this.bossShield = this.bossShieldMax = this.B.hp * 0.06; this.hooks.bossShield?.(1);
        for (let k = 0; k < 4; k++) { const a = k / 4 * TAU; this.spawn('mini', this.bossX + Math.cos(a) * (R + 2), this.bossZ + Math.sin(a) * (R + 2)); }
        this.fx.sparkle(this.bossX, 3, this.bossZ, 24, 3, [0xbfe8ff, 0xffffff, 0x7fd6f2]); this.audio.play('bubble', 0.9, 0.6);
        this.go('shield'); break;
      case 'hoover': this.mvTele = this.addTele({ kind: 'circle', x: this.bossX, z: this.bossZ, r: R + 3.2, max: 3 }); this.go('hoover'); break;
      case 'storm':
        this.hooks.haze?.(0.92);
        for (let k = 0; k < 8; k++) { const a = rand(0, TAU), r = rand(9, 13); this.spawn(k < 6 ? 'mini' : 'gummy', this.px + Math.cos(a) * r, this.pz + Math.sin(a) * r); }
        this.audio.play('roll', 0.8, 0.35); this.go('storm'); break;
    }
  }

  private boingCrouch(): void { this.jumpTele = this.addTele({ kind: 'circle', x: this.px, z: this.pz, r: this.bossR + 0.8, max: 1.0, follow: true }); this.go('bcrouch'); }

  /** Worn out after a big move: the weak spot shows and every hit does double (B9). */
  private tired(): void {
    this.bossWin = 0; this.go('tired'); this.audio.play('roll', 0.5, 0.6);
    if (this.tips++ < 2) this.hooks.callout?.('WEAK SPOT!', 'HIT IT NOW FOR DOUBLE', '#ffd84a');
  }

  private dizzy(t: number, say = true): void {
    this.bossDizzy = t; this.go('dizzy'); this.bossY = 0; this.bossTip = 0; this.gloveK = 0;
    this.audio.play('bonk', 0.7, 0.5); this.fx.hitStars(this.bossX, this.bossTop * JS + 0.5, this.bossZ, 6, 1.6);
    if (say) this.hooks.callout?.('DIZZY!', 'BONUS DAMAGE', '#ffd84a');
  }

  /** A new phase (B7): the boss roars, cracks, grows, the music speeds up and it learns new moves. */
  private phaseUp(p: number): void {
    this.bossPhase = p;
    this.bossHide = false; this.bossY = Math.max(0, this.bossY); this.bossTip = 0; this.gloveK = 0; this.jumpTele = null; this.mvTele = null;
    this.tele = this.tele.filter(t => t.drop || t.col === AMBER);
    if (this.bossShield > 0) { this.bossShield = 0; this.hooks.bossShield?.(0); }
    this.popDecoys(true); this.hooks.haze?.(0);
    this.go('roar');
  }

  private popDecoys(minis: boolean): void {
    for (const k of this.kids) if (k.decoy && !k.dead) this.popKid(k, minis ? 2 : 0);
  }

  private popKid(k: Kid, minis: number): void {
    k.dead = true; k.root.removeFromParent();
    this.fx.pop(k.x, 2, k.z, this.B.blob, 3 * k.s); this.poof(k.x, 1.5, k.z, 1.4 * k.s); this.fx.sparkle(k.x, 2, k.z, 18, 2);
    this.audio.play('popBig', 0.8, 1.1);
    for (let i = 0; i < minis; i++) { const a = rand(0, TAU); this.spawn('mini', k.x + Math.cos(a) * 1.5, k.z + Math.sin(a) * 1.5); }
    if (!k.decoy) for (let i = 0; i < 8; i++) this.crumbs.push({ x: k.x + rand(-1, 1), z: k.z + rand(-1, 1), y: 1, v: 2, t: 0, pull: false, berry: false, vy: rand(3, 6) });
  }

  private addKid(x: number, z: number, s: number, decoy: boolean, hp: number): Kid {
    const root = this.boss.root.clone(true);
    root.visible = true; this.scene.add(root);
    const k: Kid = { root, jelly: root.children[0], x, z, y: 0, vy: 0, hp, max: hp, r: this.B.r * s, s, t: rand(0, 3), decoy, dead: false };
    this.kids.push(k); return k;
  }

  hitKid(k: Kid, n: number): void {
    if (k.dead) return;
    if (k.decoy) { this.popKid(k, 3); this.hooks.callout?.('WRONG BOX!', 'FIND THE REAL ONE', '#6aa8ff'); return; }
    k.hp -= n;
    if (this.showNumbers) this.hooks.dmg(v3.set(k.x, k.y + 3.4 * k.s + 0.4, k.z), n, false, k);
    this.fx.hitStars(k.x, k.y + 2 * k.s, k.z, 2, 1);
    if (k.hp <= 0) this.popKid(k, 0);
  }

  private hitBoss(n: number, x: number, y: number, z: number, room = false): void {
    if (!this.bossOn || this.bossHp <= 0 || this.bossHide) return;
    // the bubble shield soaks up hits until it pops, then he is dizzy
    if (this.bossShield > 0 && !room) {
      this.bossShield -= n; this.hooks.bossShield?.(Math.max(0, this.bossShield / this.bossShieldMax));
      this.fx.sparkle(x, y, z, 2, 0.4, [0xbfe8ff, 0xffffff]);
      if (this.bossShield <= 0) {
        this.bossShield = 0; this.hooks.bossShield?.(0);
        this.fx.sparkle(this.bossX, 3, this.bossZ, 40, 4, [0xbfe8ff, 0xffffff, 0x7fd6f2]); this.poof(this.bossX, 3, this.bossZ, 2.4, 0xe8f8ff);
        this.audio.play('popBig', 1, 1.4); this.hooks.callout?.('SHIELD POPPED!', 'BONUS DAMAGE', '#7fd6f2'); this.dizzy(3.5, false);
      }
      return;
    }
    // found the real Mister Springles among the boxes
    if (this.bossState === 'dshuffle' || this.bossState === 'dwait') { this.popDecoys(true); this.hooks.callout?.('FOUND HIM!', 'BONUS DAMAGE', '#6aa8ff'); this.dizzy(3.2, false); }
    const mult = room ? 1 : this.bossState === 'tired' ? 2 : this.bossState === 'dizzy' ? 1.5 : 1;
    const crit = !room && Math.random() < 0.08; if (crit) n *= 2;
    n *= mult;
    this.bossHp -= n; this.bossFlash = 1;
    if (this.showNumbers) this.hooks.dmg(v3.set(x, y + 0.5, z), n, crit || mult > 1, this.boss);
    this.fx.hitStars(x, y, z, crit || mult > 1 ? 4 : 2, crit || mult > 1 ? 1.5 : 1.1);
    if (n >= 25 || crit) this.poof(x, y, z, n >= 45 ? 1.1 : 0.75);
    if (this.bossState === 'tired') {
      this.bossWin += n;
      if (this.bossWin >= this.B.hp * 0.045) this.dizzy(3.2);
    }
    if (this.bossHp <= 0) { this.bossDown(); return; }
    const want = this.bossHp < this.B.hp / 3 ? 3 : this.bossHp < this.B.hp * 2 / 3 ? 2 : 1;
    if (want > this.bossPhase) this.phaseUp(want);
  }

  private updateBoss(dt: number): void {
    this.bossT += dt; this.bossFlash = Math.max(0, this.bossFlash - dt * 5);
    const ph = this.bossPhase, R = this.bossR;
    const dx = this.px - this.bossX, dz = this.pz - this.bossZ, d = Math.hypot(dx, dz) || 1, toP = Math.atan2(dx, dz);
    const turns = !['aim', 'dash', 'tip', 'rolling', 'untip', 'paim', 'pout', 'phold', 'pback', 'dizzy'].includes(this.bossState);
    if (turns) this.bossYaw += wrap(toP - this.bossYaw) * (1 - Math.exp(-dt * 4));
    this.bossSquash *= Math.exp(-dt * 5);
    const once = (t: number) => this.bossT >= t && this.bossT - dt < t;
    const sp = 2.4 * (1 + (ph - 1) * 0.18);
    const fx = Math.sin(this.bossYaw), fz = Math.cos(this.bossYaw);
    for (let i = this.later.length - 1; i >= 0; i--) { const L = this.later[i]; L.t -= dt; if (L.t <= 0) { this.later.splice(i, 1); L.fn(); } }
    this.bossLance += ((this.bossState === 'aim' || this.bossState === 'dash' ? 1 : 0) - this.bossLance) * (1 - Math.exp(-dt * 9));
    switch (this.bossState) {
      case 'drop':
        this.bossVy -= 30 * dt; this.bossY += this.bossVy * dt;
        if (this.bossY <= 0) { this.bossY = 0; this.land(); this.go('chase'); }
        break;
      case 'chase': {
        this.bossX += dx / d * sp * dt; this.bossZ += dz / d * sp * dt;
        this.bossY = Math.abs(Math.sin(this.bossT * 4)) * 0.3;
        if (d < R + 0.5) this.hurt(18);
        if (this.bossT > [3, 2.4, 1.9][ph - 1] * HARD.bossPace && this.introT <= 0) this.pickMove();
        break;
      }
      case 'roar': {
        this.bossY = Math.max(0, this.bossY - dt * 10);
        this.bossSquash = this.bossT < 1.2 ? Math.sin(this.bossT * 22) * 0.6 : 0;
        if (Math.random() < dt * 14) this.fx.puff(this.bossX + rand(-1, 1), this.bossTop * JS * this.bossGrow() + rand(0, 0.5), this.bossZ + rand(-1, 1), rand(0.4, 0.7), ph >= 3 ? 0xffd0d0 : 0xffffff, 0.7, 2);
        if (once(0.2)) {
          this.hooks.callout?.(ph >= 3 ? 'FINAL PHASE!' : 'PHASE 2!', ph >= 3 ? 'HE IS FURIOUS' : 'HE IS CROSS NOW', '#ff5a7a');
          this.audio.play('boss', 0.9, ph >= 3 ? 0.65 : 0.8); this.hooks.shake(); this.hooks.shake(); this.input.rumble(0.9, 0.7, 400);
          this.fx.pop(this.bossX, 3, this.bossZ, this.B.blob, 2.5); this.fx.sprinkle(this.bossX, 3, this.bossZ, 24, 2);
          this.fx.ring(this.bossX, this.bossZ, R, R + 6, 0xff5a7a, 0.6);
          this.cracks.forEach((c, i) => { c.visible = i < (ph >= 3 ? 6 : 3); });
          if (ph >= 3) for (const m of this.pupils) m.emissive.setRGB(0.6, 0.02, 0.06);
          this.audio.musicRate(ph >= 3 ? 1.16 : 1.08);
        }
        if (this.bossT > 1.5) {
          if (this.area === 'meadow' && ph === 2) {
            // Sir Wobblesworth wobbles so hard two little jelly knights split off him
            for (const s of [-1, 1]) { const k = this.addKid(this.bossX + Math.cos(this.bossYaw) * s * (R + 1.5), this.bossZ - Math.sin(this.bossYaw) * s * (R + 1.5), 0.45, false, this.B.hp * 0.05); k.vy = 8; }
            this.hooks.callout?.('HE SPLIT IN THREE!', 'POP THE LITTLE ONES', '#ff5a7a');
          }
          if (this.area === 'cellar' && ph === 3) {
            // King Dustbunny bursts into a crowd of bunnies (and pulls himself together again)
            for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; this.spawn('mini', this.bossX + Math.cos(a) * (R + 1.5), this.bossZ + Math.sin(a) * (R + 1.5)); }
            for (let i = 0; i < 12; i++) this.fx.puff(this.bossX + rand(-4, 4), rand(0.5, 3), this.bossZ + rand(-4, 4), rand(0.8, 1.6), 0x9a94a6, 1, 1.4);
          }
          this.go('chase');
        }
        break;
      }
      case 'crouch':
        this.bossSquash = Math.min(1, this.bossT / 0.7) * -2.2;
        if (this.bossT > 0.75) {
          const T = this.jumpTele; if (T) { T.follow = false; this.bossTx = T.x; this.bossTz = T.z; } else { this.bossTx = this.px; this.bossTz = this.pz; }
          this.jx = this.bossX; this.jz = this.bossZ; this.go('jump'); this.audio.play('roll', 0.8, 0.5);
        }
        break;
      case 'jump': {
        const T = 0.95, k = Math.min(1, this.bossT / T);
        this.bossX = this.jx + (this.bossTx - this.jx) * k; this.bossZ = this.jz + (this.bossTz - this.jz) * k;
        this.bossY = Math.sin(k * Math.PI) * 7;
        if (k >= 1) { this.bossY = 0; this.land(); this.jumpTele = null; if (ph >= 2 && this.bossN++ < ph - 2 + (Math.random() < 0.5 ? 1 : 0)) this.startMove('jump'); else this.go('chase'); }
        break;
      }
      case 'spit': {
        this.bossY = 0;
        const shots = ph >= 2 ? 3 : 2, every = 0.55, i = Math.floor(this.bossT / every);
        if (this.bossT % every < dt && i < shots) {
          const n = ph >= 3 ? 16 : ph >= 2 ? 14 : 10;
          for (let k = 0; k < n; k++) {
            const a = k / n * TAU + i * 0.3;
            this.shots.push({ kind: 'blob', x: this.bossX + Math.sin(a) * R * 0.8, y: 4.5, z: this.bossZ + Math.cos(a) * R * 0.8, vx: Math.sin(a) * 7, vz: Math.cos(a) * 7, vy: 5, dmg: 10, life: 3, r: 0.4, pierce: 0, hits: [], foe: true, blast: 0, s: 0.38 });
          }
          this.bossSquash = 0.8; this.audio.play('spit', 0.8, 0.6); this.bossFx(this.bossX, this.bossZ, false);
        }
        if (this.bossT > shots * every + 0.6) this.go('chase');
        break;
      }
      case 'call':
        this.bossSquash = Math.sin(this.bossT * 12) * 0.6;
        if (once(0.6)) {
          const n = ph >= 2 ? 8 : 6;
          for (let k = 0; k < n; k++) { const a = k / n * TAU; this.spawn('mini', this.bossX + Math.cos(a) * (R + 1), this.bossZ + Math.sin(a) * (R + 1)); }
          if (ph >= 2) this.spawn('buzz'); this.spawn('gummy');
          this.audio.play('boss', 0.5, 1.3);
        }
        if (this.bossT > 1.2) this.go('chase');
        break;
      // ---- Sir Wobblesworth: the lance charge (B1)
      case 'aim': {
        if (this.bossT < 0.5) {
          this.bossYaw += wrap(toP - this.bossYaw) * (1 - Math.exp(-dt * 10));
          const T = this.mvTele; if (T) { T.x = this.bossX; T.z = this.bossZ; T.x2 = this.bossX + fx * this.bossLen; T.z2 = this.bossZ + fz * this.bossLen; }
        }
        this.bossSquash = -Math.min(1, this.bossT / 0.8) * 1.4;
        if (Math.random() < dt * 10) this.fx.puff(this.bossX - fx * R + rand(-1, 1), 0.3, this.bossZ - fz * R + rand(-1, 1), 0.5, this.dustColour(), 0.4, 0.5);
        if (this.bossT > 0.9) { this.bossDx = fx; this.bossDz = fz; this.go('dash'); this.audio.play('roll', 1, 0.7); this.mvTele = null; }
        break;
      }
      case 'dash': {
        const v = 24 + ph * 2;
        this.bossX += this.bossDx * v * dt; this.bossZ += this.bossDz * v * dt;
        this.bossY = Math.abs(Math.sin(this.bossT * 14)) * 0.3;
        if (Math.random() < dt * 30) this.fx.puff(this.bossX - this.bossDx * R + rand(-1.2, 1.2), 0.3, this.bossZ - this.bossDz * R + rand(-1.2, 1.2), rand(0.4, 0.8), this.dustColour(), 0.5, 0.6);
        if (d < R + 0.5) this.hurt(24);
        if (this.bossT * v >= this.bossLen || Math.hypot(this.bossX, this.bossZ) > ARENA_R - 2.6) {
          for (let i = 0; i < 8; i++) this.fx.puff(this.bossX + this.bossDx * R + rand(-1.5, 1.5), 0.4, this.bossZ + this.bossDz * R + rand(-1.5, 1.5), rand(0.6, 1), this.dustColour(), 0.6, 0.8);
          this.audio.play('slam', 0.6, 1.2); this.hooks.shake();
          if (ph >= 3 && this.bossN++ < 1) this.startMove('charge'); else this.tired();
        }
        break;
      }
      // ---- Gnorman: flowerpots and the burrow (B2)
      case 'pots':
        this.bossSquash = Math.sin(this.bossT * 9) * 0.4;
        if (once(0.3)) {
          const n = [3, 5, 7][ph - 1];
          for (let i = 0; i < n; i++) {
            const a = rand(0, TAU), r = i === 0 ? 0 : rand(2.5, 6.5);
            this.dropTele('pot', this.px + Math.cos(a) * r, this.pz + Math.sin(a) * r, 1.6, 1.05 + i * 0.12, true, 14, false);
          }
          this.audio.play('spit', 0.6, 0.5);
        }
        if (this.bossT > 1.5) this.go('chase');
        break;
      case 'dig':
        this.bossY -= 13 * dt;
        if (Math.random() < dt * 30) this.fx.puff(this.bossX + rand(-R, R), 0.4, this.bossZ + rand(-R, R), rand(0.5, 0.9), 0x7a5232, 0.6, 0.8);
        if (this.bossY < -1.5) this.bossHide = true;
        if (this.bossT > 0.65) { this.go('tunnel'); this.fx.sprinkle(this.bossX, 0.5, this.bossZ, 12, 1.6); }
        break;
      case 'tunnel': {
        const v = 6 + ph * 0.8;
        if (d > 0.3) { this.bossX += dx / d * v * dt; this.bossZ += dz / d * v * dt; }
        if (Math.random() < dt * 22) this.fx.puff(this.bossX + rand(-1.4, 1.4), 0.3, this.bossZ + rand(-1.4, 1.4), rand(0.35, 0.7), 0x7a5232, 0.6, 0.5);
        if (this.bossT % 0.45 < dt) this.audio.play('roll', 0.35, 0.4);
        if (this.bossT > 2 + ph * 0.35) {
          const x = this.bossX, z = this.bossZ;
          this.addTele({ kind: 'circle', x, z, r: R + 0.8, max: 0.75, fire: () => {
            this.bossHide = false; this.bossY = 0; this.bossVy = 15; this.go('popup');
            for (let i = 0; i < 10; i++) this.fx.puff(x + rand(-R, R), 0.5, z + rand(-R, R), rand(0.6, 1.1), 0x7a5232, 0.7, 1.2);
            this.fx.sprinkle(x, 1, z, 24, 2); this.audio.play('boom', 0.6, 0.7); this.hooks.shake();
            if (Math.hypot(this.px - x, this.pz - z) < R + 1.1) this.hurt(22);
          } });
          this.go('under');
        }
        break;
      }
      case 'under': if (Math.random() < dt * 30) this.fx.puff(this.bossX + rand(-R, R), 0.3, this.bossZ + rand(-R, R), rand(0.3, 0.6), 0x7a5232, 0.4, 0.6); break;
      case 'popup':
        this.bossVy -= 34 * dt; this.bossY += this.bossVy * dt;
        if (this.bossY <= 0 && this.bossVy < 0) { this.bossY = 0; this.land(); this.tired(); }
        break;
      // ---- Baron Von Bundt: rolls like a wheel, rains cherries (B3)
      case 'tip': {
        this.bossTip = Math.max(this.bossTip, Math.min(1, this.bossT / 0.6));
        if (this.bossT < 0.45) {
          this.bossYaw += wrap(toP - this.bossYaw) * (1 - Math.exp(-dt * 10));
          const T = this.mvTele; if (T) { T.x = this.bossX; T.z = this.bossZ; T.x2 = this.bossX + fx * this.bossLen; T.z2 = this.bossZ + fz * this.bossLen; }
        }
        if (this.bossT > 0.85) { this.bossDx = fx; this.bossDz = fz; this.bossRun = 0; this.mvTele = null; this.go('rolling'); this.audio.play('roll', 1, 0.6); }
        break;
      }
      case 'rolling': {
        const v = 17 + ph * 1.5, step = v * dt;
        this.bossX += this.bossDx * step; this.bossZ += this.bossDz * step; this.bossRun += step;
        this.bossSpin += step / Math.max(0.5, this.bossW * JS * this.bossGrow());
        if (Math.floor(this.bossRun / 1.1) !== Math.floor((this.bossRun - step) / 1.1)) this.puddles.push({ x: this.bossX - this.bossDx * 0.8, z: this.bossZ - this.bossDz * 0.8, r: rand(1.1, 1.5), t: 0 });
        if (d < R * 0.7 + 0.5) this.hurt(20);
        if (this.bossRun >= this.bossLen || Math.hypot(this.bossX, this.bossZ) > ARENA_R - 2.6) {
          this.audio.play('slam', 0.6, 1.1); this.hooks.shake();
          if (ph >= 3 && this.bossN++ < 1) this.startMove('roll'); else this.go('untip');
        }
        break;
      }
      case 'untip': {
        this.bossTip = Math.max(0, 1 - this.bossT / 0.5);
        const want = Math.round(this.bossSpin / TAU) * TAU; this.bossSpin += (want - this.bossSpin) * Math.min(1, dt * 10);
        if (this.bossT > 0.55) { this.bossTip = 0; this.bossSpin = 0; this.land(); this.tired(); }
        break;
      }
      case 'cherries':
        this.bossSquash = Math.sin(this.bossT * 16) * 0.5;
        if (once(0.35)) {
          const n = [8, 11, 14][ph - 1];
          for (let i = 0; i < n; i++) { const a = rand(0, TAU), r = i === 0 ? 0 : rand(1.5, 7.5); this.dropTele('cherry', this.px + Math.cos(a) * r, this.pz + Math.sin(a) * r, 1.25, 0.95 + i * 0.09, false, 12, false); }
        }
        if (this.bossT > 1.7) this.go('chase');
        break;
      // ---- Mister Springles: boings, the spring glove, the decoy boxes (B4)
      case 'bcrouch':
        this.bossSquash = Math.min(1, this.bossT / 0.4) * -2.4;
        if (this.bossT > 0.45) {
          const T = this.jumpTele; if (T) { T.follow = false; this.bossTx = T.x; this.bossTz = T.z; }
          this.jx = this.bossX; this.jz = this.bossZ; this.go('bhop'); this.audio.play('roll', 0.6, 1.3);
        }
        break;
      case 'bhop': {
        const k = Math.min(1, this.bossT / 0.55);
        this.bossX = this.jx + (this.bossTx - this.jx) * k; this.bossZ = this.jz + (this.bossTz - this.jz) * k;
        this.bossY = Math.sin(k * Math.PI) * 5;
        if (k >= 1) {
          this.bossY = 0; this.jumpTele = null; this.bossN++;
          if (this.bossN >= (ph >= 3 ? 4 : 3)) { this.land(); this.tired(); }
          else {
            this.bossSquash = -2.5; this.bossFx(this.bossX, this.bossZ, false); this.audio.play('slam', 0.5, 1.3); this.hooks.shake();
            if (Math.hypot(this.px - this.bossX, this.pz - this.bossZ) < R + 1) this.hurt(14);
            this.boingCrouch();
          }
        }
        break;
      }
      case 'paim': {
        if (this.bossT < 0.45) {
          this.bossYaw += wrap(toP - this.bossYaw) * (1 - Math.exp(-dt * 10));
          const T = this.mvTele, sx = this.bossX + fx * R * 0.6, sz = this.bossZ + fz * R * 0.6;
          if (T) { T.x = sx; T.z = sz; T.x2 = sx + fx * this.gloveLen; T.z2 = sz + fz * this.gloveLen; }
        }
        this.bossSquash = -Math.min(1, this.bossT / 0.7) * 1.2;
        if (this.bossT > 0.8) { this.mvTele = null; this.gloveHit = false; this.go('pout'); this.audio.play('roll', 0.9, 1.7); }
        break;
      }
      case 'pout': case 'phold': case 'pback': {
        if (this.bossState === 'pout') { this.gloveK = Math.min(1, this.bossT / 0.13); if (this.bossT > 0.13) this.go('phold'); }
        else if (this.bossState === 'phold') { if (once(0)) { this.audio.play('bonk', 0.8, 0.8); this.hooks.shake(); } if (this.bossT > 0.3) this.go('pback'); }
        else { this.gloveK = Math.max(0, 1 - this.bossT / 0.35); if (this.bossT > 0.35) { this.gloveK = 0; if (ph >= 2 && this.bossN++ < 1) this.startMove('punch'); else this.go('chase'); } }
        if (!this.gloveHit && this.gloveK > 0) {
          const sx = this.bossX + fx * R * 0.6, sz = this.bossZ + fz * R * 0.6;
          if (segD(this.px, this.pz, sx, sz, sx + fx * this.gloveLen * this.gloveK, sz + fz * this.gloveLen * this.gloveK) < 1.3) { this.hurt(20); this.gloveHit = true; }
        }
        break;
      }
      case 'dduck':
        this.bossSquash = -Math.min(1, this.bossT / 0.4) * 3;
        if (once(0.45)) {
          const l = Math.hypot(this.bossX, this.bossZ), lim = ARENA_R - 7.5;
          const cx = l > lim ? this.bossX * lim / l : this.bossX, cz = l > lim ? this.bossZ * lim / l : this.bossZ;
          this.decoyC = { x: cx, z: cz, a: rand(0, TAU), real: Math.floor(Math.random() * 3) };
          for (let i = 0; i < 2; i++) this.addKid(cx, cz, 1, true, 1);
          this.fx.sparkle(cx, 2, cz, 30, 3); this.fx.sprinkle(cx, 2, cz, 30, 2); this.poof(cx, 1, cz, 2.5); this.audio.play('popBig', 0.7, 1.4);
          this.hooks.callout?.('WHICH ONE?', 'FIND THE REAL MISTER SPRINGLES', '#6aa8ff');
          this.go('dshuffle');
        }
        break;
      case 'dshuffle': case 'dwait': {
        const t = this.bossState === 'dshuffle' ? this.bossT : 2.4, C = this.decoyC;
        const ang = C.a + t * 2.6 + Math.sin(t * 4) * 0.7;
        const hop = Math.abs(Math.sin(this.bossT * (this.bossState === 'dshuffle' ? 7 : 3))) * (this.bossState === 'dshuffle' ? 0.8 : 0.35);
        const decoys = this.kids.filter(k => k.decoy);
        let j = 0;
        for (let i = 0; i < 3; i++) {
          const x = C.x + Math.cos(ang + i / 3 * TAU) * 5, z = C.z + Math.sin(ang + i / 3 * TAU) * 5;
          if (i === C.real) { this.bossX = x; this.bossZ = z; this.bossY = hop; }
          else { const k = decoys[j++]; if (k && !k.dead) { k.x = x; k.z = z; k.y = hop; } }
        }
        if (this.bossState === 'dshuffle' && this.bossT > 2.4) this.go('dwait');
        if (this.bossState === 'dwait' && this.bossT > 6) { this.popDecoys(true); this.go('chase'); }
        break;
      }
      // ---- Admiral Quackers: waves to roll over, duckling torpedoes, the bubble shield (B5)
      case 'wave': {
        const n = ph >= 2 ? 3 : 2, i = Math.floor(this.bossT);
        if (this.bossT % 1 < dt && i < n) {
          const x = this.bossX, z = this.bossZ;
          this.addTele({ kind: 'circle', x, z, r: R + 1.4, max: 0.6, fire: () => {
            this.waves.push({ x, z, r: R }); this.bossSquash = -2.5; this.bossFx(x, z, true); this.audio.play('slam', 0.7, 0.8); this.audio.play('bubble', 0.6, 0.5); this.hooks.shake();
          } });
        }
        this.bossY = Math.max(0, Math.sin((this.bossT % 1) / 0.6 * Math.PI)) * 1.6 * (this.bossT % 1 < 0.6 ? 1 : 0);
        if (this.bossT > n + 0.6) this.tired();
        break;
      }
      case 'taim': if (this.bossT > 2.1) this.go('chase'); break;
      case 'shield':
        this.bossY = 0.3 + Math.sin(this.bossT * 3) * 0.25;
        if (this.bossT > 7 && this.bossShield > 0) { this.bossShield = 0; this.hooks.bossShield?.(0); this.fx.sparkle(this.bossX, 3, this.bossZ, 20, 3, [0xbfe8ff, 0xffffff]); this.go('chase'); }
        else if (this.bossShield <= 0 && this.bossT > 0.1) this.go('chase');
        break;
      // ---- King Dustbunny: the hoover pull and the dust storm (B6)
      case 'hoover': {
        const pull = 3.2 + ph * 0.6;
        if (d > 0.5) { this.px -= dx / d * pull * dt; this.pz -= dz / d * pull * dt; }
        this.bossSquash = Math.sin(this.bossT * 18) * 0.35;
        // dust streaming into his mouth, closer and closer each frame
        for (let i = 0; i < 3; i++) { const a = rand(0, TAU), r = rand(R + 0.5, R + 9); this.fx.puff(this.bossX + Math.cos(a) * r, rand(0.3, 2.5), this.bossZ + Math.sin(a) * r, rand(0.15, 0.3), 0xb8aec8, 0.25, 0); }
        if (this.bossT % 0.5 < dt) this.audio.play('roll', 0.5, 0.35);
        if (d < R + 0.6) this.hurt(18);
        if (this.bossT > 3) { this.mvTele = null; this.tired(); }
        break;
      }
      case 'storm':
        this.bossX += dx / d * sp * 0.7 * dt; this.bossZ += dz / d * sp * 0.7 * dt;
        if (Math.random() < dt * 12) this.fx.puff(this.px + rand(-8, 8), rand(0.5, 3), this.pz + rand(-8, 8), rand(0.8, 1.6), 0x9a94a6, 1.2, 0.4);
        if (d < R + 0.5) this.hurt(18);
        if (this.bossT > 5.5) { this.hooks.haze?.(0); this.go('chase'); }
        break;
      // ---- worn out, then dizzy (B9)
      case 'tired':
        this.bossY = 0; this.bossSquash = Math.sin(this.bossT * 7) * 0.5;
        if (Math.random() < dt * 4) this.fx.puff(this.bossX + rand(-1, 1), this.bossTop * JS * this.bossGrow() * 0.8, this.bossZ + rand(-1, 1), 0.3, 0xffffff, 0.6, 1);
        if (this.bossT > 2.6) this.go('chase');
        break;
      case 'dizzy':
        this.bossY = 0; this.bossSquash = Math.sin(this.bossT * 5) * 0.3;
        if (this.bossT > this.bossDizzy) this.go('chase');
        break;
      case 'down':
        this.bossSquash = -Math.min(3, this.bossT * 2);
        break;
    }
    if (ph >= 3 && !this.bossHide && Math.random() < dt * 3) this.fx.puff(this.bossX + rand(-1, 1), this.bossY + this.bossTop * JS * this.bossGrow() + 0.2, this.bossZ + rand(-1, 1), rand(0.3, 0.5), 0xffffff, 0.8, 1.6);
    // the shock ring rolling out from a landing: roll through it or be well away
    if (this.shockR >= 0) {
      this.shockR += dt * 11;
      const pd = Math.hypot(this.px - this.shockX, this.pz - this.shockZ);
      if (Math.abs(pd - this.shockR) < 0.6) this.hurt(12);
      this.ringGeoBossShock.visible = true; this.ringGeoBossShock.position.set(this.shockX, 0.08, this.shockZ); this.ringGeoBossShock.scale.setScalar(this.shockR);
      (this.ringGeoBossShock.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - this.shockR / 13);
      if (this.shockR > 13) { this.shockR = -1; this.ringGeoBossShock.visible = false; }
    }
    this.updateTele(dt);
    this.updateFightBits(dt);
    if (this.bossState !== 'down') this.updateHazards(dt);
    this.hooks.bossBar(true, Math.max(0, this.bossHp / this.B.hp), this.B.name);
    // keep the boss inside
    const l = Math.hypot(this.bossX, this.bossZ); if (l > ARENA_R - 2) { this.bossX *= (ARENA_R - 2) / l; this.bossZ *= (ARENA_R - 2) / l; }
  }

  private updateTele(dt: number): void {
    for (let i = this.tele.length - 1; i >= 0; i--) {
      const T = this.tele[i];
      if (T.follow) { T.x = this.px; T.z = this.pz; }
      T.t += dt;
      if (T.t >= T.max) { this.tele.splice(i, 1); T.fire?.(); }
    }
  }

  /** Water rings, icing puddles, the room hazards' zones and the little jelly knights. */
  private updateFightBits(dt: number): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]; w.r += 7.5 * dt;
      if (Math.abs(Math.hypot(this.px - w.x, this.pz - w.z) - w.r) < 0.6) this.hurt(16);
      if (Math.random() < dt * 20) { const a = rand(0, TAU); this.fx.puff(w.x + Math.cos(a) * w.r, 0.9, w.z + Math.sin(a) * w.r, 0.25, 0xffffff, 0.3, 0.4); }
      if (w.r > ARENA_R + 4) this.waves.splice(i, 1);
    }
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const Z = this.zones[i]; Z.t += dt; Z.tick -= dt;
      const tick = Z.tick <= 0; if (tick) Z.tick = 0.35;
      const pd = Math.hypot(this.px - Z.x, this.pz - Z.z), bd = Math.hypot(this.bossX - Z.x, this.bossZ - Z.z);
      if (Z.kind === 'hob') {
        for (let k = 0; k < 2; k++) { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * Z.r; this.fx.puff(Z.x + Math.cos(a) * r, 0.3, Z.z + Math.sin(a) * r, rand(0.2, 0.4), Math.random() < 0.5 ? 0xff7a2a : 0xffc83d, 0.35, 2.2); }
        if (tick && pd < Z.r) this.hurt(10);
        if (!Z.bossHit && bd < Z.r + this.bossR * 0.5) { Z.bossHit = true; this.roomHit(); }
      } else if (Z.kind === 'drain') {
        if (pd < Z.r * 1.5 && pd > 0.4) { const k = 3.2 * dt; this.px -= (this.px - Z.x) / pd * k; this.pz -= (this.pz - Z.z) / pd * k; }
        if (tick && pd < 1.3) this.hurt(8);
        if (Math.random() < dt * 14) { const a = Z.t * 5 + rand(0, TAU), r = rand(0.4, Z.r); this.fx.puff(Z.x + Math.cos(a) * r, 0.15, Z.z + Math.sin(a) * r, rand(0.1, 0.2), 0xe8f8ff, 0.4, 0.2); }
        if (!Z.bossHit && bd < Z.r + this.bossR * 0.4) { Z.bossHit = true; this.roomHit(); }
      } else {
        for (let k = 0; k < 3; k++) { const f = Math.random(); this.fx.puff(Z.x + (Z.x2 - Z.x) * f + rand(-0.4, 0.4), rand(0.3, 1.5), Z.z + (Z.z2 - Z.z) * f + rand(-0.4, 0.4), rand(0.35, 0.6), 0xf0f0f4, 0.5, 2.5); }
        if (tick && segD(this.px, this.pz, Z.x, Z.z, Z.x2, Z.z2) < Z.r / 2 + 0.3) this.hurt(12);
        if (!Z.bossHit && segD(this.bossX, this.bossZ, Z.x, Z.z, Z.x2, Z.z2) < Z.r / 2 + this.bossR * 0.6) { Z.bossHit = true; this.roomHit(); }
      }
      if (Z.t >= Z.max) this.zones.splice(i, 1);
    }
    for (const k of this.kids) {
      if (k.dead) continue;
      k.t += dt;
      if (k.decoy) continue;
      // a little jelly knight hops after Biscuit
      const kx = this.px - k.x, kz = this.pz - k.z, kd = Math.hypot(kx, kz) || 1;
      k.x += kx / kd * 3.3 * dt; k.z += kz / kd * 3.3 * dt;
      k.vy -= 30 * dt; k.y += k.vy * dt; if (k.y <= 0) { k.y = 0; k.vy = 7; }
      if (kd < k.r + 0.4) this.hurt(12);
    }
    this.kids = this.kids.filter(k => !k.dead);
  }

  /** B10: every few seconds the room itself joins in; amber markings, and they hurt the boss too. */
  private updateHazards(dt: number): void {
    if (this.introT > 0 || this.bossState === 'drop' || this.bossState === 'roar' || this.endT >= 0) return;
    this.hazardT -= dt; if (this.hazardT > 0) return;
    this.hazardT = rand(7, 10) - this.bossPhase;
    const under = !this.bossHide && Math.random() < 0.5;
    const x = under ? this.bossX : this.px, z = under ? this.bossZ : this.pz;
    switch (this.area) {
      case 'meadow': this.dropTele('apple', x, z, 2.2, 1.5, false, 16, true, 1.4); break;
      case 'doorstep': this.dropTele('pot', x, z, 2.2, 1.5, false, 16, true, 1.6); break;
      case 'toys': for (let i = 0; i < 3; i++) { const a = rand(0, TAU), r = i ? rand(1.5, 3.5) : 0; this.dropTele('block', x + Math.cos(a) * r, z + Math.sin(a) * r, 1.5, 1.3 + i * 0.15, false, 14, true, 1.4); } break;
      case 'kitchen': this.addTele({ kind: 'circle', x, z, r: 2.6, max: 1.5, col: AMBER, fire: () => { this.zones.push({ kind: 'hob', x, z, r: 2.6, x2: x, z2: z, t: 0, max: 2.4, tick: 0, bossHit: false }); this.audio.play('boom', 0.3, 1.6); } }); break;
      case 'bath': this.addTele({ kind: 'circle', x, z, r: 3.2, max: 1.1, col: AMBER, fire: () => { this.zones.push({ kind: 'drain', x, z, r: 3.2, x2: x, z2: z, t: 0, max: 3.2, tick: 0, bossHit: false }); this.audio.play('bubble', 0.8, 0.4); } }); break;
      case 'cellar': {
        const a = rand(0, TAU), ax = Math.sin(a) * 9, az = Math.cos(a) * 9;
        this.addTele({ kind: 'line', x: x - ax, z: z - az, x2: x + ax, z2: z + az, r: 1.9, max: 1.3, col: AMBER, fire: () => { this.zones.push({ kind: 'vent', x: x - ax, z: z - az, r: 1.9, x2: x + ax, z2: z + az, t: 0, max: 1.4, tick: 0, bossHit: false }); this.audio.play('spit', 0.7, 0.4); } });
        break;
      }
    }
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
      case 'bath': this.fx.ring(x, z, 1, this.bossR + 4, 0x7fd6f2, 0.6); this.fx.sparkle(x, 1, z, Math.round(26 * n), 3, [0xbfe8ff, 0xffffff, 0x7fd6f2]); for (let i = 0; i < 6 * n; i++) this.fx.puff(x + rand(-3, 3), 0.4, z + rand(-3, 3), rand(0.5, 0.9), 0xe8f8ff, 0.5, 1); break;
      case 'cellar': for (let i = 0; i < 14 * n; i++) this.fx.puff(x + rand(-4, 4), 0.6, z + rand(-4, 4), rand(0.8, 1.5), 0x8a8494, 1.2, 1.6); break;
    }
  }

  private land(): void {
    const R = this.bossR;
    this.bossSquash = -3;
    this.bossFx(this.bossX, this.bossZ, true);
    this.fx.ring(this.bossX, this.bossZ, 1, R + 2, 0xffffff, 0.4);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; this.fx.puff(this.bossX + Math.cos(a) * R, 0.4, this.bossZ + Math.sin(a) * R, 0.9, 0xf0e6d0, 0.5, 0.5); }
    this.audio.play('slam', 0.9); this.input.rumble(1, 0.8, 260); this.hooks.shake(); this.hooks.shake();
    if (Math.hypot(this.px - this.bossX, this.pz - this.bossZ) < R + 1.2) this.hurt(20);
    this.shockR = R; this.shockX = this.bossX; this.shockZ = this.bossZ;
  }

  private bossDown(): void {
    this.bossHp = 0; this.bossState = 'down'; this.bossT = 0; this.hitStop = 0.22;
    this.bossHide = false; this.bossTip = 0; this.gloveK = 0; this.bossShield = 0;
    this.tele = []; this.zones = []; this.waves = []; this.later = [];
    for (const k of this.kids) if (!k.dead) this.popKid(k, 0);
    this.kids = [];
    this.hooks.haze?.(0); this.hooks.bossShield?.(0); this.audio.musicRate(1);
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
    if (this.bossOn && !this.bossHide) C.shadow(this.bossX, this.bossZ, this.bossR * (1 - Math.min(0.5, this.bossY / 14)));
    for (const k of this.kids) C.shadow(k.x, k.z, k.r * 0.9);
    C.end();

    this.drawBoss(dt);

    // bullets
    for (const p of Object.values(this.shotPools)) p.begin();
    this.beakPool.begin();
    const q = new THREE.Euler();
    for (const s of this.shots) {
      const pool = this.shotPools[s.kind];
      const ang = Math.atan2(s.vx, s.vz);
      if (s.kind === 'cork' || s.kind === 'rocket' || s.kind === 'seed') pool.add(s.x, s.y, s.z, 1, q.set(0, ang, 0));
      else if (s.kind === 'champ') pool.add(s.x, s.y, s.z, s.s, q.set((s.age ?? 0) * 0, ang, this.time * 20));
      else if (s.kind === 'chilli') { const k = Math.min(1, (s.age ?? 0) / 0.5); pool.add(s.x, s.y + k * 0.2, s.z, s.s * (1 + k * 2.2) * (1 - Math.max(0, s.life < 0.12 ? 1 - s.life / 0.12 : 0)), undefined, k < 0.3 ? 0xffe08a : k < 0.65 ? 0xff8a2a : 0xe8321e); }
      else if (s.kind === 'pea') pool.add(s.x, s.y, s.z, s.s);
      else if (s.kind === 'duck') { const e = q.set(0, ang, Math.sin(this.time * 14 + s.x) * 0.2); const y = s.y + Math.abs(Math.sin(this.time * 9 + s.z)) * 0.12; pool.add(s.x, y, s.z, 0.8, e); this.beakPool.add(s.x, y, s.z, 0.8, e); }
      else if (s.kind === 'bubble') pool.add(s.x, s.y + Math.sin(s.life * 10) * 0.08, s.z, s.s * (1 + Math.sin(s.life * 14) * 0.05));
      else if (s.kind === 'chicken') pool.add(s.x, s.y, s.z, s.s, q.set((s.age ?? 0) * 9, ang, Math.sin((s.age ?? 0) * 17) * 0.5));
      else if (s.kind === 'spoon') pool.add(s.x, s.y, s.z, s.s, q.set(0, (s.age ?? 0) * 24, 0));
      else pool.add(s.x, s.y, s.z, s.s);
    }
    for (const p of Object.values(this.shotPools)) p.end();
    this.beakPool.end();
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
      if (s.foe || s.kind === 'chilli' || s.kind === 'bubble' || s.kind === 'chicken' || s.kind === 'spoon') continue;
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
    this.drawWacky();
    // where the boss's lobbed blobs will land (B8): a small red ring under each, closing in
    const mp = this.markerPool; mp.begin();
    for (const s of this.shots) if (s.foe && s.kind === 'blob') {
      const tl = (s.vy + Math.sqrt(s.vy * s.vy + 28 * Math.max(0, s.y - 0.3))) / 14;
      mp.add(s.x + s.vx * tl, 0.07, s.z + s.vz * tl, 0.45 + Math.min(1, tl) * 0.5);
    }
    mp.end();

    this.fx.update(rawDt * (this.phase === 'play' ? (this.hitStop > 0 ? 0.08 : this.slowMo) : this.phase === 'menu' || this.phase === 'won' || this.phase === 'over' ? 1 : 0.0001));
    this.bubbleT.value += rawDt;
    this.world.update(rawDt, this.hero.root.position);
  }

  /** The boss, its clones, the floor markings and everything else from the 0.7.0 boss fights. */
  private drawBoss(dt: number): void {
    const t = performance.now() / 1000, sv = new THREE.Vector3(), yq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), e = new THREE.Euler();
    const grow = this.bossGrow(), S = JS * grow;
    const fight = this.phase !== 'menu';
    if (this.bossOn) {
      const B = this.boss;
      B.root.visible = !this.bossHide && !(this.bossState === 'down' && this.bossT >= 1.4);
      const yaw = this.bossYaw + (this.bossState === 'dizzy' ? Math.sin(t * 9) * 0.3 : 0);
      B.root.position.set(this.bossX, this.bossY, this.bossZ);
      B.root.rotation.y = yaw;
      if (this.bossTip > 0) {
        // Baron Von Bundt on his side, rolling like a wheel
        const k = this.bossTip;
        B.jelly.scale.setScalar(S);
        B.jelly.rotation.set(this.bossSpin, 0, k * Math.PI / 2);
        B.jelly.position.set(k * this.bossTop * 0.5 * S, 0, 0);
        B.root.position.y = this.bossY + k * this.bossW * S;
      } else {
        const sq = this.bossSquash * 0.1 + Math.sin(t * 5) * 0.03;
        B.jelly.position.set(0, 0, 0);
        B.jelly.scale.set(S * (1 - sq * 0.6), S * (1 + sq), S * (1 - sq * 0.6));
        B.jelly.rotation.set(0, 0, Math.sin(t * 3) * 0.04 + (this.bossState === 'dizzy' ? Math.sin(t * 6) * 0.12 : 0));
      }
      if (this.lance) this.lance.rotation.x = -1.1 + this.bossLance * 1.18;
      if (this.plate) this.plate.visible = this.bossTip < 0.05;
      const f = this.bossFlash * 0.5, tint = (this.bossPhase - 1) * 0.1;
      for (const m of B.mats) m.emissive.setRGB(f + tint, f + tint * 0.08, f + tint * 0.12);
      // the weak spot, the bubble shield and the dizzy stars
      const midY = this.bossY + this.bossTop * S * 0.5;
      this.bullseye.visible = this.bossState === 'tired';
      if (this.bullseye.visible) {
        const cx = this.camera.position.x - this.bossX, cz = this.camera.position.z - this.bossZ, cl = Math.hypot(cx, cz) || 1;
        this.bullseye.position.set(this.bossX + cx / cl * this.bossR * 1.05, midY, this.bossZ + cz / cl * this.bossR * 1.05);
        this.bullseye.quaternion.copy(this.camera.quaternion);
        this.bullseye.scale.setScalar(0.85 + Math.sin(t * 10) * 0.12);
      }
      this.shieldMesh.visible = this.bossShield > 0 && this.bossOn;
      if (this.shieldMesh.visible) { this.shieldMesh.position.set(this.bossX, this.bossY + this.bossTop * S * 0.45, this.bossZ); this.shieldMesh.scale.set(this.bossR * 1.5 * (1 + Math.sin(t * 4) * 0.02), this.bossTop * S * 0.62, this.bossR * 1.5 * (1 + Math.cos(t * 4) * 0.02)); }
      this.bossStars.visible = this.bossState === 'dizzy';
      if (this.bossStars.visible) {
        this.bossStars.position.set(this.bossX, this.bossY + this.bossTop * S + 0.4, this.bossZ);
        this.bossStars.children.forEach((st, i) => { const a = t * 2.6 + i / 5 * TAU; st.position.set(Math.cos(a) * this.bossR * 0.7, Math.sin(a * 2) * 0.2, Math.sin(a) * this.bossR * 0.7); st.rotation.set(0, this.camYaw + Math.sin(t * 5 + i) * 0.5, Math.sin(t * 3 + i) * 0.4); st.scale.setScalar(3); });
      }
      // the spring glove
      this.glove.visible = this.gloveK > 0.001;
      if (this.glove.visible) {
        const fx = Math.sin(this.bossYaw), fz = Math.cos(this.bossYaw), L = this.gloveK * this.gloveLen;
        this.glove.position.set(this.bossX + fx * this.bossR * 0.6, 1.7, this.bossZ + fz * this.bossR * 0.6);
        this.glove.lookAt(this.glove.position.x + fx, 1.62, this.glove.position.z + fz);
        this.spring.scale.set(1.5, 1.5, Math.max(0.01, L)); this.gloveHead.position.z = L + 0.4; this.gloveHead.scale.setScalar(1.6);
      }
    } else { this.bullseye.visible = this.shieldMesh.visible = this.bossStars.visible = this.glove.visible = false; }
    // the little jelly knights and Mister Springles' decoy boxes (clones of the boss model)
    for (const k of this.kids) {
      const kS = JS * k.s * (k.decoy ? grow : 1), sq = Math.sin(t * 6 + k.t) * 0.04 + (k.y < 0.15 ? 0.12 : 0);
      k.root.position.set(k.x, k.y, k.z);
      k.root.rotation.y = Math.atan2(this.px - k.x, this.pz - k.z);
      k.jelly.position.set(0, 0, 0); k.jelly.rotation.set(0, 0, 0);
      k.jelly.scale.set(kS * (1 + sq * 0.6), kS * (1 - sq), kS * (1 + sq * 0.6));
    }
    // floor markings: circles and lanes that fill up red (attacks) or amber (the room)
    const TP = this.telePools;
    for (const p of Object.values(TP)) p.begin();
    for (const T of this.tele) {
      const k = Math.min(1, T.t / T.max), c = T.col ?? RED, pulse = k > 0.75 ? 1 + Math.sin(T.t * 30) * 0.035 : 1;
      if (T.kind === 'circle') {
        TP.disc.add(T.x, 0.06, T.z, T.r, undefined, c);
        TP.fill.add(T.x, 0.065, T.z, Math.max(0.01, T.r * k), undefined, c);
        TP.edge.add(T.x, 0.07, T.z, T.r * pulse, undefined, 0xffffff);
      } else {
        const lx = T.x2 - T.x, lz = T.z2 - T.z, L = Math.hypot(lx, lz) || 1;
        yq.setFromAxisAngle(up, Math.atan2(lx, lz));
        TP.line.add(T.x, 0.06, T.z, sv.set(T.r, 1, L), yq, c);
        TP.lineFill.add(T.x, 0.065, T.z, sv.set(T.r, 1, Math.max(0.01, L * k)), yq, c);
        const nx = lz / L, nz = -lx / L;
        for (const g of [-1, 1]) TP.lineEdge.add(T.x + nx * T.r * 0.5 * g, 0.07, T.z + nz * T.r * 0.5 * g, sv.set(0.12, 1, L), yq, 0xffffff);
      }
    }
    const sw = this.swirlPool; sw.begin();
    for (const Z of this.zones) {
      const fade = Math.min(1, (Z.max - Z.t) / 0.3);
      if (Z.kind === 'hob') { const hot = 0.5 + 0.5 * Math.sin(t * 14); TP.disc.add(Z.x, 0.06, Z.z, Z.r * fade, undefined, hot > 0.5 ? 0xff5a1a : 0xffa02a); TP.fill.add(Z.x, 0.065, Z.z, Z.r * 0.7 * fade, undefined, 0xffc83d); TP.edge.add(Z.x, 0.07, Z.z, Z.r * fade, undefined, 0xff3a1a); }
      else if (Z.kind === 'drain') {
        TP.disc.add(Z.x, 0.06, Z.z, Z.r * fade, undefined, 0x2a6ab8); TP.fill.add(Z.x, 0.065, Z.z, 1.2 * fade, undefined, 0x1a3a6a);
        for (let i = 0; i < 4; i++) sw.add(Z.x, 0.08, Z.z, Z.r * (0.45 + i * 0.17) * fade, e.set(0, Z.t * (5 - i * 0.6) + i * 1.7, 0));
      } else { const lx = Z.x2 - Z.x, lz = Z.z2 - Z.z, L = Math.hypot(lx, lz) || 1; yq.setFromAxisAngle(up, Math.atan2(lx, lz)); TP.lineFill.add(Z.x, 0.065, Z.z, sv.set(Z.r * fade, 1, L), yq, 0xf0f0f4); }
    }
    sw.end();
    for (const p of Object.values(TP)) p.end();
    // things lobbed and dropped onto the markings
    const DP = this.dropPools;
    for (const p of Object.values(DP)) p.begin();
    for (const T of this.tele) {
      const D = T.drop; if (!D) continue;
      const k = T.t / T.max;
      let x = T.x, y: number, z = T.z;
      if (D.arc) { x = D.sx + (T.x - D.sx) * k; z = D.sz + (T.z - D.sz) * k; y = 4.5 * (1 - k) + Math.sin(k * Math.PI) * 6 + 0.45; }
      else { const fk = (k - 0.3) / 0.7; if (fk <= 0) continue; y = 0.5 * D.s + 18 * (1 - fk * fk); }
      const spin = D.kind === 'cherry' ? e.set(0, 0, 0) : e.set(t * 4 + T.x, t * 3, 0);
      const sc = D.kind === 'cherry' ? 0.42 : D.kind === 'apple' ? 0.9 * D.s : D.kind === 'block' ? 1.1 * D.s : D.s;
      DP[D.kind].add(x, y, z, sc, spin, D.kind === 'block' ? D.c : undefined);
    }
    for (const p of Object.values(DP)) p.end();
    // icing puddles, water rings, Gnorman's dirt mound
    const pp = this.puddlePool; pp.begin();
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const P = this.puddles[i]; P.t += dt;
      if (P.t > 7 || !fight) { this.puddles.splice(i, 1); continue; }
      const k = Math.min(1, P.t / 0.2) * Math.min(1, (7 - P.t) / 0.6);
      pp.add(P.x, 0.03, P.z, sv.set(P.r * k, 1, P.r * k));
    }
    pp.end();
    const wp = this.wavePool, fp = this.foamPool; wp.begin(); fp.begin();
    for (const w of this.waves) { const h = 1.0 + Math.sin(w.r * 2) * 0.1; wp.add(w.x, 0, w.z, sv.set(w.r, h, w.r)); fp.add(w.x, h, w.z, sv.set(w.r, 1, w.r)); }
    wp.end(); fp.end();
    const mp = this.moundPool; mp.begin();
    if (this.bossOn && this.bossHide) mp.add(this.bossX, 0, this.bossZ, 1 + Math.sin(t * 12) * 0.06, e.set(0, t * 2, 0));
    mp.end();
  }

  private bubbleT = { value: 0 };
  private camPos = new THREE.Vector3(0, 4, 14);
  private camLook = new THREE.Vector3();
  shake(): void { this.camShake = Math.min(0.5, this.camShake + 0.22); }

  /** The boss intro sweep is running (no crosshair then). */
  introBusy(): boolean { return this.introT > 0 && this.bossOn; }

  private updateCamera(dt: number): void {
    const cam = this.camera;
    const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw);
    const stage = this.phase === 'menu' || this.phase === 'won' || this.phase === 'over';
    const won = this.phase === 'won';
    // the camera pulls back and up for the (bigger) bosses
    this.bossCam += ((this.bossOn && !stage ? 1 : 0) - this.bossCam) * (1 - Math.exp(-dt * 1.5));
    const dist = this.phase === 'menu' ? 4.2 + Math.sin(this.time * 0.11) * 0.35 : stage ? (won ? 5.2 : 4.4) : 6.0 + this.bossCam * 2.6, h = this.phase === 'menu' ? 1.6 + Math.sin(this.time * 0.17) * 0.15 : stage ? (won ? 2.1 : 1.5) : 3.3 + this.bossCam * 1.5;
    // 0.9.0: over the shoulder in play, Biscuit a little left of the crosshair
    const sh = stage ? 0 : 0.8 + this.bossCam * 0.4, srx = Math.cos(this.camYaw), srz = -Math.sin(this.camYaw);
    let pos = v3.set(this.px - fx * dist + srx * sh, h, this.pz - fz * dist + srz * sh);
    let look = new THREE.Vector3(this.px + fx * 6.5 + srx * sh * 0.5, 1.0 + this.bossCam * 0.6, this.pz + fz * 6.5 + srz * sh * 0.5);
    if (stage) { const rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw); const side = innerWidth > 700 ? (this.phase === 'menu' ? 1.75 : 1.5) : 0; look.set(this.px - rx * side, won ? 1.3 : 0.95, this.pz - rz * side); }
    if (this.introT > 0 && this.bossOn) {
      this.introT -= dt;
      const bx = this.bossX, bz = this.bossZ;
      // a sweep round the boss as it lands: from low on one side, rising round to face it from Biscuit's side
      const k = 1 - this.introT / this.introMax, e = k * k * (3 - 2 * k);
      const base = Math.atan2(this.px - bx, this.pz - bz), a = base - 1.3 + e * 1.3;
      const r = 19 - e * 5;
      pos = new THREE.Vector3(bx + Math.sin(a) * r, 2 + e * 3, bz + Math.cos(a) * r);
      look = new THREE.Vector3(bx, Math.max(3.4, this.bossY + 3.4), bz);
      if (this.introT <= 0) this.camYaw = Math.atan2(-(bx - this.px), -(bz - this.pz));
    }
    if (this.camOverride) { pos = this.camOverride.pos; look = this.camOverride.look; }
    const k = 1 - Math.exp(-dt * (this.introT > 0 ? 6 : stage ? 3 : 20));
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
