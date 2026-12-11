// Menus, the HUD, level-up cards and the touch controls: plain HTML over the 3D view. Every menu works with a mouse,
// a finger, the keyboard and a controller (the highlight moves with the stick or D-pad, A picks, B goes back).

import * as THREE from 'three';
import './ui.css';
import { type Input, type PadNav, IS_XBOX } from './input';
import type { Audio } from './audio/audio';
import type { Game, Card, RunStats } from './game';
import { GUNS, BOSS_WAVE, AREAS, areaIndex, gunLevelText, MAX_GUN_LV, type AreaKey } from './data';
import { Game as GameCls } from './game';
import { ICONS } from './icons';

/** "Back to arcade" shows only on the arcade site (or with ?arcade), never on the Claude link. */
export const ARCADE = /^(phil526\.github\.io|(www\.)?trocaderoarcade\.com)$/.test(location.hostname) || /[?&]arcade\b/.test(location.search);
export function goToArcade(): void { setTimeout(() => { location.href = 'https://phil526.github.io/'; }, 200); }

export interface Settings { sound: number; music: number; vibration: boolean; touch: 'joystick' | 'dpad'; autoCam: boolean; numbers: boolean }
const DEFAULTS: Settings = { sound: 8, music: 6, vibration: true, touch: 'joystick', autoCam: true, numbers: true };

const h = (tag: string, cls = '', html = ''): HTMLElement => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };

interface Num { el: HTMLElement; p: THREE.Vector3; t: number; vy: number }

export class UI {
  root = h('div', 'ui in-menu');
  settings: Settings = { ...DEFAULTS };
  private hud = h('div', 'hud');
  private hpFill!: HTMLElement; private hpText!: HTMLElement; private xpFill!: HTMLElement; private lvText!: HTMLElement; private waveText!: HTMLElement; private killText!: HTMLElement; private gunsEl!: HTMLElement;
  private bossEl = h('div', 'bossbar', '<div class="name"></div><div class="bar"><i></i></div>');
  private bannerEl = h('div', 'banner');
  private numbersEl = h('div', 'numbers');
  private touchEl = h('div', 'touch');
  private hintEl = h('div', 'hint');
  private menuEl = h('div', 'menu');
  private nums: Num[] = []; private numFree: HTMLElement[] = [];
  private focusList: HTMLElement[] = []; private focusI = 0;
  private back: (() => void) | null = null;
  private screen = '';
  game!: Game;
  /** set by main: rebuild the world for an area (takes a moment) */
  loadArea: (k: AreaKey) => void = () => {};

  constructor(parent: HTMLElement, private input: Input, private audio: Audio, private camera: THREE.PerspectiveCamera) {
    parent.append(this.root);
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('squeakshot.settings') || '{}')); } catch { /* ignore */ }
    this.buildHud();
    this.root.append(this.numbersEl, this.hud, this.bossEl, this.bannerEl, this.touchEl, this.hintEl, this.menuEl);
    this.buildTouch();
    this.apply();
    input.onNav = d => this.nav(d);
    if (IS_XBOX) document.documentElement.classList.add('tv');
  }

  private save(): void { try { localStorage.setItem('squeakshot.settings', JSON.stringify(this.settings)); } catch { /* ignore */ } this.apply(); }
  apply(): void {
    const s = this.settings;
    this.audio.setVolumes(s.sound / 10, s.music / 10);
    this.input.vibrate = s.vibration;
    this.touchEl.classList.toggle('dpad', s.touch === 'dpad');
    if (this.game) { this.game.autoCam = s.autoCam ? 1 : 0; this.game.showNumbers = s.numbers; }
  }

  // ---------------------------------------------------------------- HUD

  private buildHud(): void {
    this.hud.innerHTML = `
      <div class="hp"><span class="ic">${ICONS.heart}</span><div class="bar"><i></i></div><b></b></div>
      <div class="xp"><div class="lv">LV <b>1</b></div><div class="bar"><i></i></div></div>
      <div class="wave"></div>
      <div class="kills"></div>
      <div class="guns"></div>`;
    this.hpFill = this.hud.querySelector('.hp i')!; this.hpText = this.hud.querySelector('.hp b')!;
    this.xpFill = this.hud.querySelector('.xp i')!; this.lvText = this.hud.querySelector('.lv b')!;
    this.waveText = this.hud.querySelector('.wave')!; this.killText = this.hud.querySelector('.kills')!;
    this.gunsEl = this.hud.querySelector('.guns')!;
    const pause = h('button', 'pause-btn', '<i></i><i></i>');
    pause.addEventListener('click', () => this.game.phase === 'play' && this.pause());
    this.hud.append(pause);
  }

  private gunsKey = '';
  updateHud(): void {
    const g = this.game;
    this.hpFill.style.width = `${Math.max(0, g.hp / g.maxHp) * 100}%`;
    this.hpText.textContent = `${Math.ceil(g.hp)}`;
    this.hud.classList.toggle('low', g.hp / g.maxHp < 0.3);
    this.xpFill.style.width = `${Math.min(1, g.xp / g.need) * 100}%`;
    this.lvText.textContent = String(g.level);
    this.waveText.innerHTML = g.wave === BOSS_WAVE ? '<b>BOSS</b>' : g.wave ? `WAVE <b>${g.wave}</b> / ${BOSS_WAVE}` : '';
    this.killText.innerHTML = `${g.kills} <small>POPPED</small>`;
    const key = g.guns.map(x => x.id + x.lv).join();
    if (key !== this.gunsKey) {
      this.gunsKey = key;
      this.gunsEl.innerHTML = g.guns.map(x => `<div class="gun"><span class="ic">${ICONS[x.id]}</span><span class="pips">${'<i class="on"></i>'.repeat(x.lv)}${'<i></i>'.repeat(MAX_GUN_LV - x.lv)}</span></div>`).join('');
    }
  }

  bossBar(show: boolean, k: number, name = ''): void {
    this.bossEl.classList.toggle('on', show);
    if (name) (this.bossEl.querySelector('.name') as HTMLElement).textContent = name;
    (this.bossEl.querySelector('i') as HTMLElement).style.width = `${k * 100}%`;
  }

  /** A boss's title card: film bars close in, two candy stripes sweep across with the name and the title. */
  private cardEl: HTMLElement | null = null; private cardT = 0;
  bossCard(name: string, title: string, colour: number): void {
    if (!this.cardEl) { this.cardEl = h('div', 'bosscard'); this.root.insertBefore(this.cardEl, this.bannerEl); }
    const c = '#' + colour.toString(16).padStart(6, '0');
    this.cardEl.style.setProperty('--bc', c);
    this.cardEl.innerHTML = `<i class="bar top"></i><i class="bar bot"></i><div class="stripe s1"><span class="tag">BOSS</span><span class="nm">${name}</span></div><div class="stripe s2"><span class="tt">${title}</span></div>`;
    this.cardEl.classList.remove('on'); void this.cardEl.offsetWidth; this.cardEl.classList.add('on');
    clearTimeout(this.cardT); this.cardT = window.setTimeout(() => this.cardEl?.classList.remove('on'), 3300);
  }

  private bannerT = 0;
  banner(big: string, small = '', gold = ''): void {
    this.bannerEl.innerHTML = `${gold ? `<div class="gold">${gold}</div>` : ''}<div class="big">${big}</div>${small ? `<div class="small">${small}</div>` : ''}`;
    this.bannerEl.classList.remove('on'); void this.bannerEl.offsetWidth; this.bannerEl.classList.add('on');
    clearTimeout(this.bannerT); this.bannerT = window.setTimeout(() => this.bannerEl.classList.remove('on'), 2300);
  }

  // ---------------------------------------------------------------- damage numbers

  dmg(p: THREE.Vector3, n: number, crit: boolean): void {
    if (this.nums.length > 70) { const o = this.nums.shift()!; o.el.style.display = 'none'; this.numFree.push(o.el); }
    const el = this.numFree.pop() ?? this.numbersEl.appendChild(h('div', 'num'));
    el.className = crit ? 'num crit' : 'num';
    el.textContent = String(Math.round(n));
    el.style.display = '';
    this.nums.push({ el, p: p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5)), t: 0, vy: 1.6 });
  }

  private v = new THREE.Vector3();
  frame(dt: number): void {
    const w = innerWidth, hgt = innerHeight;
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i]; n.t += dt;
      if (n.t > 0.7) { n.el.style.display = 'none'; this.numFree.push(n.el); this.nums.splice(i, 1); continue; }
      n.p.y += n.vy * dt; n.vy *= 0.92;
      this.v.copy(n.p).project(this.camera);
      if (this.v.z > 1) { n.el.style.display = 'none'; continue; }
      const k = n.t < 0.1 ? 0.6 + n.t * 6 : 1;
      n.el.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * w}px, ${(-this.v.y * 0.5 + 0.5) * hgt}px) translate(-50%, -50%) scale(${k})`;
      n.el.style.opacity = String(n.t > 0.45 ? 1 - (n.t - 0.45) / 0.25 : 1);
    }
    const playing = this.game.phase === 'play';
    if (playing) this.updateHud();
    const touch = (this.input.touchSeen || matchMedia('(pointer: coarse)').matches) && !this.input.padActive;
    this.touchEl.classList.toggle('on', playing && touch);
    this.root.classList.toggle('touching', touch);
    this.root.classList.toggle('in-menu', !playing);
  }

  // ---------------------------------------------------------------- touch

  private buildTouch(): void {
    const el = this.touchEl;
    const stick = h('div', 'stick', '<div class="base"></div><div class="knob"></div>');
    const dpad = h('div', 'dpad-cross', '<div class="arm l"><i></i></div><div class="arm r"><i></i></div><div class="arm u"><i></i></div><div class="arm d"><i></i></div><div class="hub"></div>');
    const roll = h('button', 'tbtn roll', 'ROLL');
    const turn = h('div', 'turnhint', '◀ DRAG HERE TO TURN ▶');
    el.append(stick, dpad, roll, turn);
    const knob = stick.querySelector('.knob') as HTMLElement;
    let sid = -1, sx = 0, sy = 0;
    stick.addEventListener('pointerdown', e => { sid = e.pointerId; const r = stick.getBoundingClientRect(); sx = r.left + r.width / 2; sy = r.top + r.height / 2; stick.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); move(e); });
    const move = (e: PointerEvent) => {
      if (e.pointerId !== sid) return;
      const r = stick.clientWidth * 0.4;
      let dx = e.clientX - sx, dy = e.clientY - sy;
      const l = Math.hypot(dx, dy); if (l > r) { dx *= r / l; dy *= r / l; }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      const dead = r * 0.12;
      this.input.touchX = l < dead ? 0 : dx / r; this.input.touchY = l < dead ? 0 : -dy / r;
    };
    stick.addEventListener('pointermove', move);
    const endStick = (e: PointerEvent) => { if (e.pointerId !== sid) return; sid = -1; knob.style.transform = ''; this.input.touchX = this.input.touchY = 0; };
    stick.addEventListener('pointerup', endStick); stick.addEventListener('pointercancel', endStick);
    const arms: [string, number, number][] = [['l', -1, 0], ['r', 1, 0], ['u', 0, 1], ['d', 0, -1]];
    const heldArms = new Set<string>();
    const setPad = () => { let x = 0, y = 0; for (const [c, ax, ay] of arms) if (heldArms.has(c)) { x += ax; y += ay; } this.input.touchX = x; this.input.touchY = y; };
    for (const [cls] of arms) {
      const a = dpad.querySelector('.arm.' + cls) as HTMLElement;
      a.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); a.classList.add('down'); heldArms.add(cls); setPad(); });
      const up = () => { a.classList.remove('down'); heldArms.delete(cls); setPad(); };
      a.addEventListener('pointerup', up); a.addEventListener('pointercancel', up); a.addEventListener('pointerleave', up);
    }
    roll.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); roll.classList.add('down'); this.input.pressRoll(); });
    const rUp = () => roll.classList.remove('down');
    roll.addEventListener('pointerup', rUp); roll.addEventListener('pointercancel', rUp); roll.addEventListener('pointerleave', rUp);
  }

  // ---------------------------------------------------------------- menus

  private btn(label: string, fn: () => void, cls = ''): HTMLElement {
    const b = h('button', 'btn ' + cls, label);
    b.addEventListener('click', () => { this.audio.unlock(); this.audio.play('chime'); fn(); });
    b.addEventListener('pointerenter', () => { const i = this.focusList.indexOf(b); if (i >= 0 && i !== this.focusI) { this.focusI = i; this.paintFocus(); } });
    return b;
  }

  private open(name: string, el: HTMLElement, back: (() => void) | null): void {
    this.screen = name;
    this.menuEl.innerHTML = ''; this.menuEl.append(el); this.menuEl.className = 'menu on ' + name;
    this.focusList = [...el.querySelectorAll<HTMLElement>('.btn, .card, .opt')];
    this.focusI = 0; this.paintFocus();
    this.back = back;
  }
  close(): void { this.menuEl.className = 'menu'; this.menuEl.innerHTML = ''; this.focusList = []; this.screen = ''; this.back = null; }

  private paintFocus(): void {
    this.focusList.forEach((b, i) => b.classList.toggle('focus', i === this.focusI && (this.input.padActive || this.keyNav)));
  }
  private keyNav = false;

  private nav(d: PadNav): void {
    this.audio.unlock();
    if (!this.focusList.length) return;
    this.keyNav = true;
    if (d === 'accept') { this.focusList[this.focusI]?.click(); return; }
    if (d === 'back') { if (this.back) { this.audio.play('tick'); this.back(); } return; }
    const f = this.focusList[this.focusI] as HTMLElement & { prev?: () => void };
    if (f?.classList.contains('opt') && (d === 'left' || d === 'right')) { if (d === 'left' && f.prev) f.prev(); else f.click(); return; }
    // pick the nearest button in that direction
    const cur = this.focusList[this.focusI].getBoundingClientRect();
    const cx = cur.left + cur.width / 2, cy = cur.top + cur.height / 2;
    let best = -1, bs = 1e9;
    this.focusList.forEach((b, i) => {
      if (i === this.focusI) return;
      const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const dx = x - cx, dy = y - cy;
      const along = d === 'up' ? -dy : d === 'down' ? dy : d === 'left' ? -dx : dx;
      const across = d === 'up' || d === 'down' ? Math.abs(dx) : Math.abs(dy);
      if (along < 4) return;
      const s = along + across * 2;
      if (s < bs) { bs = s; best = i; }
    });
    if (best < 0 && (d === 'up' || d === 'down')) best = (this.focusI + (d === 'down' ? 1 : this.focusList.length - 1)) % this.focusList.length;
    if (best >= 0) { this.focusI = best; this.audio.play('tick'); }
    this.paintFocus();
  }

  title(): void {
    this.audio.music('menu');
    const el = h('div', 'panel title');
    el.append(h('div', 'logo', `<div class="logo-word"><span>SQUEAK</span><span class="g">SHOT</span></div><div class="logo-sub">ONE TINY MOUSE · ONE BIG PICNIC</div>`));
    const col = h('div', 'col');
    col.append(this.btn('PLAY', () => this.areaPicker(() => this.title()), 'big'));
    col.append(this.btn('HOW TO PLAY', () => this.howTo(() => this.title())));
    col.append(this.btn('SETTINGS', () => this.settingsMenu(() => this.title())));
    if (ARCADE) col.append(this.btn('BACK TO ARCADE', goToArcade, 'danger'));
    el.append(col);
    const cleared = AREAS.filter(a => GameCls.bestOf(a.key) > BOSS_WAVE).length;
    if (cleared) el.append(h('div', 'best', `AREAS CLEARED: <b>${cleared} / ${AREAS.length}</b>`));
    else if (this.game.best) el.append(h('div', 'best', `BEST: <b>WAVE ${this.game.best}</b>`));
    if (IS_XBOX && !this.input.padSeen) el.append(h('div', 'xbox', 'XBOX: HOLD THE MENU BUTTON, THEN CHOOSE <b>USE GAME CONTROLS</b> · HOLD VIEW FOR FULL SCREEN'));
    this.open('title', el, null);
  }

  /** The six areas in order. All are open; a gold tag marks the ones already cleared. */
  areaPicker(back: () => void): void {
    const el = h('div', 'panel areas');
    el.append(h('h2', '', 'PICK AN AREA'));
    const row = h('div', 'cards');
    AREAS.forEach((a, i) => {
      const best = GameCls.bestOf(a.key), cleared = best > BOSS_WAVE;
      const tag = cleared ? '★ CLEARED' : best ? `BEST: WAVE ${best}` : `AREA ${i + 1}`;
      const card = h('button', `card area ${cleared ? 'cleared' : ''}`, `<div class="tag">${tag}</div><div class="ic">${ICONS[a.key]}</div><div class="nm">${a.name}</div><div class="tx">${a.blurb}</div><div class="key">${i + 1}</div>`);
      card.style.setProperty('--ac', a.colour);
      card.style.animationDelay = `${i * 0.05}s`;
      card.addEventListener('click', () => { this.audio.unlock(); this.audio.play('chime'); this.goArea(a.key); });
      card.addEventListener('pointerenter', () => { const j = this.focusList.indexOf(card); if (j >= 0) { this.focusI = j; this.paintFocus(); } });
      row.append(card);
    });
    el.append(row);
    el.append(this.btn('BACK', back));
    this.open('areas', el, back);
    const cur = areaIndex(this.game.area);
    if (cur > 0) { this.focusI = cur; this.paintFocus(); }
  }

  /** Build the area (with a short "loading" card while it is made), then start. */
  goArea(k: AreaKey): void {
    this.close();
    if (this.game.area === k) { this.play(); return; }
    const ld = h('div', 'loading-area', `OFF TO THE ${AREAS[areaIndex(k)].name.toUpperCase()}…`);
    this.root.append(ld);
    requestAnimationFrame(() => requestAnimationFrame(() => { this.loadArea(k); ld.remove(); this.play(); }));
  }

  play(): void {
    this.close();
    this.game.start();
    this.apply();
    this.banner('GET READY!', this.game.A.name.toUpperCase());
    const t = this.input.padActive ? 'LEFT STICK RUN · RIGHT STICK TURN · Ⓐ ROLL · YOUR GUNS FIRE BY THEMSELVES'
      : (this.input.touchSeen || matchMedia('(pointer: coarse)').matches) ? 'STICK TO RUN · DRAG ON THE RIGHT TO TURN · ROLL TO DODGE · GUNS FIRE BY THEMSELVES'
      : 'WASD RUN · Q / E OR DRAG TO TURN · SPACE ROLL · YOUR GUNS FIRE BY THEMSELVES';
    this.hint(t, 6000);
  }

  private hintT = 0;
  hint(t: string, ms = 3000): void { this.hintEl.innerHTML = t; this.hintEl.classList.add('on'); clearTimeout(this.hintT); this.hintT = window.setTimeout(() => this.hintEl.classList.remove('on'), ms); }

  pause(): void {
    if (this.game.phase !== 'play') return;
    this.game.phase = 'paused'; this.input.enabled = false;
    this.audio.play('tick');
    this.pauseMenu();
  }
  private pauseMenu(): void {
    const el = h('div', 'panel');
    el.append(h('h2', '', 'PAUSED'));
    const col = h('div', 'col');
    const resume = () => { this.close(); this.game.phase = 'play'; this.input.enabled = true; };
    col.append(this.btn('RESUME', resume, 'big'));
    col.append(this.btn('SETTINGS', () => this.settingsMenu(() => this.pauseMenu())));
    col.append(this.btn('HOW TO PLAY', () => this.howTo(() => this.pauseMenu())));
    col.append(this.btn('QUIT TO TITLE', () => { this.game.reset(); this.game.phase = 'menu'; this.bossBar(false, 0); this.title(); }));
    if (ARCADE) col.append(this.btn('BACK TO ARCADE', goToArcade, 'danger'));
    el.append(col);
    this.open('pause', el, resume);
  }

  onPause(): void {
    if (this.game.phase === 'play') this.pause();
    else if (this.game.phase === 'paused' && this.back) { this.audio.play('tick'); this.back(); }
  }

  howTo(back: () => void): void {
    const el = h('div', 'panel how');
    el.append(h('h2', '', 'HOW TO PLAY'));
    el.append(h('div', 'rows', `
      <div><b>Run</b> about the meadow. Your guns <b>aim and fire by themselves</b> at the nearest critter.</div>
      <div><b>Roll</b> to dodge: you can't be hurt mid-roll, even by Sir Wobblesworth's shock rings.</div>
      <div><b>Cheese crumbs</b> fill your level bar. Each level, pick one of three cards: a <b>new gun</b>, a <b>gun upgrade</b> or a <b>perk</b>. Up to six guns at once.</div>
      <div>Strawberries heal. Survive <b>ten waves</b>; the last is the area's boss. Clear an area and Biscuit chases the critters on: up to the front door, through the house and down to the basement.</div>
      <div class="keys"><b>Keyboard</b> WASD or arrows run · Q / E or mouse drag turn · Space roll · Esc pause</div>
      <div class="keys"><b>Controller</b> left stick run · right stick turn · A (or RB / RT) roll · Menu pause</div>
      <div class="keys"><b>Touch</b> stick (or D-pad) run · drag on the right to turn · ROLL button</div>`));
    el.append(this.btn('BACK', back));
    this.open('how', el, back);
  }

  settingsMenu(back: () => void): void {
    const el = h('div', 'panel settings');
    el.append(h('h2', '', 'SETTINGS'));
    const st = this.settings;
    const grid = h('div', 'opts');
    const opt = (label: string, val: () => string, next: () => void, prev?: () => void) => {
      const o = h('button', 'opt', `<span>${label}</span><b>${val()}</b>`);
      const redraw = () => { (o.querySelector('b') as HTMLElement).textContent = val(); };
      o.addEventListener('click', () => { next(); this.save(); redraw(); this.audio.play('tick'); });
      o.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' && prev) { prev(); this.save(); redraw(); } });
      (o as HTMLElement & { prev?: () => void; redraw?: () => void }).prev = prev ? () => { prev(); this.save(); redraw(); this.audio.play('tick'); } : undefined;
      grid.append(o);
    };
    const lvl = (k: 'sound' | 'music') => [() => `${st[k]}`, () => { st[k] = (st[k] + 1) % 11; }, () => { st[k] = (st[k] + 10) % 11; }] as const;
    opt('Sound', ...lvl('sound'));
    opt('Music', ...lvl('music'));
    opt('Vibration', () => st.vibration ? 'ON' : 'OFF', () => { st.vibration = !st.vibration; });
    opt('Touch controls', () => st.touch === 'joystick' ? 'JOYSTICK' : 'D-PAD', () => { st.touch = st.touch === 'joystick' ? 'dpad' : 'joystick'; });
    opt('Camera follows turns', () => st.autoCam ? 'ON' : 'OFF', () => { st.autoCam = !st.autoCam; });
    opt('Damage numbers', () => st.numbers ? 'ON' : 'OFF', () => { st.numbers = !st.numbers; });
    el.append(grid);
    el.append(this.btn('BACK', back));
    this.open('settings', el, back);
  }

  // ---------------------------------------------------------------- level up

  levelUp(cards: Card[]): void {
    const el = h('div', 'panel levelup');
    el.append(h('h2', 'lvl', `LEVEL <b>${this.game.level}</b>!`));
    el.append(h('div', 'sub', 'PICK ONE'));
    const row = h('div', 'cards');
    cards.forEach((c, i) => {
      const lvText = c.type === 'gun' ? (c.isNew ? 'NEW GUN' : `LEVEL ${c.lv}`) : (c.id === 'snack' ? 'TREAT' : c.isNew ? 'NEW PERK' : `LEVEL ${c.lv}`);
      const text = c.type === 'gun' && !c.isNew ? gunLevelText(c.id as keyof typeof GUNS, c.lv) : c.text;
      const card = h('button', `card ${c.type} ${c.isNew ? 'new' : ''}`, `<div class="tag">${lvText}</div><div class="ic">${ICONS[c.id]}</div><div class="nm">${c.name}</div><div class="tx">${text}</div><div class="key">${i + 1}</div>`);
      card.style.animationDelay = `${i * 0.08}s`;
      card.addEventListener('click', () => { this.audio.unlock(); this.close(); this.game.pick(c); });
      card.addEventListener('pointerenter', () => { const j = this.focusList.indexOf(card); if (j >= 0) { this.focusI = j; this.paintFocus(); } });
      row.append(card);
    });
    el.append(row);
    this.open('levelup', el, null);
    this.audio.play('card');
    const keys = (e: KeyboardEvent) => { if (this.screen !== 'levelup') { removeEventListener('keydown', keys); return; } const n = Number(e.key); if (n >= 1 && n <= cards.length) { removeEventListener('keydown', keys); (row.children[n - 1] as HTMLElement).click(); } };
    addEventListener('keydown', keys);
  }

  // ---------------------------------------------------------------- the end

  end(s: RunStats): void {
    const el = h('div', 'panel end ' + (s.won ? 'won' : 'lost'));
    el.append(h('h2', '', s.won ? 'YOU DID IT!' : 'OH, CRUMBS!'));
    el.append(h('div', 'sub', s.won ? AREAS[areaIndex(s.area)].boss.beaten : `BISCUIT WAS BOPPED ON WAVE ${s.wave}`));
    const m = Math.floor(s.time / 60), sec = Math.floor(s.time % 60);
    el.append(h('div', 'stats', `<div><b>${s.kills}</b>POPPED</div><div><b>${s.level}</b>LEVEL</div><div><b>${m}:${String(sec).padStart(2, '0')}</b>TIME</div>`));
    el.append(h('div', 'endguns', s.guns.map(g => `<span class="ic" title="${GUNS[g.id].name}">${ICONS[g.id]}<i>${g.lv}</i></span>`).join('')));
    const col = h('div', 'col');
    const next = AREAS[areaIndex(s.area) + 1];
    if (s.won && next) col.append(this.btn(`NEXT: ${next.name.toUpperCase()}`, () => this.goArea(next.key), 'big'));
    col.append(this.btn(s.won ? 'PLAY AGAIN' : 'TRY AGAIN', () => this.play(), s.won && next ? '' : 'big'));
    col.append(this.btn('PICK AN AREA', () => { this.game.reset(); this.game.phase = 'menu'; this.areaPicker(() => this.title()); }));
    col.append(this.btn('TITLE', () => { this.game.reset(); this.game.phase = 'menu'; this.title(); }));
    if (ARCADE) col.append(this.btn('BACK TO ARCADE', goToArcade, 'danger'));
    el.append(col);
    this.open('end', el, null);
  }
}
