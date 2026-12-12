// SQUEAKSHOT (working title): Biscuit the mouse against the gummy critters, from Picnic Meadow through the house.
// Test switches: ?test (fixed 1/30 s steps), ?autostart, ?bot (runs in circles), ?god, ?wave=N, ?area=kitchen, ?xbox,
// ?arcade, ?low.

import * as THREE from 'three';
import { Input, IS_XBOX } from './input';
import { Audio } from './audio/audio';
import { World } from './render/world';
import { Game } from './game';
import { UI } from './ui';
import { AREAS, type AreaKey } from './data';
import { Post } from './render/post';
import { loadTripoMouse } from './render/tripoMouse';
import { installPortraits } from './render/portrait';

const Q = new URLSearchParams(location.search);
const app = document.getElementById('app')!;

const low = Q.has('low') || IS_XBOX || /iPhone|Android.+Mobile/.test(navigator.userAgent);
const renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !low;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
app.append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.1, 900);

const post = new Post(renderer, !low && !Q.has('nopost'));
const input = new Input();
const audio = new Audio();
const world = new World(scene, low ? 'low' : 'high');
const keys = AREAS.map(a => a.key) as string[];
let saved = '';
try { saved = localStorage.getItem('squeakshot.area') || ''; } catch { /* ignore */ }
const firstArea = (keys.includes(Q.get('area') || '') ? Q.get('area') : keys.includes(saved) ? saved : 'meadow') as AreaKey;
world.build(firstArea);
const ui = new UI(app, input, audio, camera);
const game = new Game(scene, camera, world, input, audio, {
  dmg: (p, n, c, k) => ui.dmg(p, n, c, k),
  callout: (t, s, c) => ui.callout(t, s, c),
  banner: (a, b, c) => ui.banner(a, b, c),
  levelUp: cards => ui.levelUp(cards),
  end: s => ui.end(s),
  bossBar: (s, k, n) => ui.bossBar(s, k, n),
  shake: () => game.shake(),
  bossCard: (n, t, c) => ui.bossCard(n, t, c),
  haze: k => ui.haze(k),
  bossShield: k => ui.bossShield(k),
});
ui.game = game;
game.setArea(firstArea);
post.setArea(firstArea, true);
// the Tripo-made Biscuit replaces the code-made one as soon as it has decoded (?codemouse keeps the old one)
if (!Q.has('codemouse')) void loadTripoMouse().then(h => { if (h) game.setHero(h); });
ui.loadArea = k => { world.build(k); game.setArea(k); post.setArea(k, true); try { localStorage.setItem('squeakshot.area', k); } catch { /* ignore */ } };
ui.apply();
input.attachDrag(renderer.domElement);
input.onGesture = () => audio.unlock();
input.onPause = () => ui.onPause();
input.onDevice = () => {};
addEventListener('visibilitychange', () => { if (document.hidden) ui.onPause(); });

function resize(): void {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 70 : 56;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

document.getElementById('preboot')?.remove();
if (Q.has('autostart')) ui.play(); else ui.title();

const fixed = Q.has('test');
let last = performance.now();
if (Q.has('portraits')) installPortraits(game);
(window as unknown as { __sq: unknown }).__sq = { game, ui, input, audio, world, renderer, scene, camera, post };
function frame(now: number): void {
  const dt = fixed ? 1 / 30 : Math.min(0.05, (now - last) / 1000);
  last = now;
  game.update(dt);
  ui.frame(dt);
  post.render(scene, camera, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
