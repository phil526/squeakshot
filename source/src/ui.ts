// Menus, the HUD, level-up cards and the touch controls: plain HTML over the 3D view. Every menu works with a mouse,
// a finger, the keyboard and a controller (the highlight moves with the stick or D-pad, A picks, B goes back).

import * as THREE from 'three';
import './ui.css';
import { type Input, type PadNav, IS_XBOX } from './input';
import type { Audio } from './audio/audio';
import type { Game, Card, RunStats } from './game';
import { GUNS, BOSS_WAVE, AREAS, areaIndex, gunLevelText, MAX_GUN_LV, magOf, type AreaKey } from './data';
import { Game as GameCls } from './game';
import { ICONS } from './icons';
import { KINDS, type Kind } from './data';

// 0.5.0: critter, boss and Biscuit pictures rendered from the game's own models (tools: ?portraits, render/portrait.ts)
const PORTRAITS = Object.fromEntries(Object.entries(import.meta.glob('../assets/ui/portraits/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>).map(([k, u]) => [k.split('/').pop()!.replace('.webp', ''), u]));
const pic = (k: string) => PORTRAITS[k.replace(':', '_')] ?? '';
// a painted logo, if one has been made (assets/ui/logo.webp); else the logo is drawn in type
const LOGO = Object.values(import.meta.glob('../assets/ui/logo.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)[0];
const CANDY = ['#ff5a7a', '#ffc83d', '#7ddb8a', '#4fb2f0', '#9c7be8', '#ff9a5c'];


/** "Back to arcade" shows only on the arcade site (or with ?arcade), never on the Claude link. */
export const ARCADE = /^(phil526\.github\.io|(www\.)?trocaderoarcade\.com)$/.test(location.hostname) || /[?&]arcade\b/.test(location.search);
export function goToArcade(): void { setTimeout(() => { location.href = (/trocaderoarcade\.com$/.test(location.hostname) ? location.origin + '/' : 'https://www.trocaderoarcade.com/'); }, 200); }

export interface Settings { sound: number; music: number; vibration: boolean; touch: 'joystick' | 'dpad'; autoCam: boolean; numbers: boolean; aimSpeed?: number }
const DEFAULTS: Settings = { sound: 8, music: 6, vibration: true, touch: 'joystick', autoCam: true, numbers: true };

const h = (tag: string, cls = '', html = ''): HTMLElement => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };

interface Num { el: HTMLElement; p: THREE.Vector3; t: number; vy: number; n: number; key?: object; crit: boolean }

export class UI {
  root = h('div', 'ui in-menu');
  settings: Settings = { ...DEFAULTS };
  private hud = h('div', 'hud');
  private hpFill!: HTMLElement; private hpText!: HTMLElement; private xpFill!: HTMLElement; private lvText!: HTMLElement; private waveText!: HTMLElement; private killText!: HTMLElement; private gunsEl!: HTMLElement;
  private bossEl = h('div', 'bossbar', '<div class="name"></div><div class="bar"><i></i><b class="notch" style="left:33.3%"></b><b class="notch" style="left:66.6%"></b><em class="shield"></em></div>');
  private hazeEl = h('div', 'haze', '');
  private bannerEl = h('div', 'banner');
  private numbersEl = h('div', 'numbers');
  private touchEl = h('div', 'touch');
  private hintEl = h('div', 'hint');
  private crossEl = h('div', 'cross', '<i class="t"></i><i class="r"></i><i class="b"></i><i class="l"></i><b></b>');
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
    this.root.append(this.numbersEl, this.hazeEl, this.hud, this.bossEl, this.bannerEl, this.crossEl, this.touchEl, this.hintEl, this.menuEl);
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
    this.input.sens = [0.6, 0.8, 1, 1.25, 1.6][s.aimSpeed ?? 2];
  }

  // ---------------------------------------------------------------- HUD

  private buildHud(): void {
    // a picnic HUD: Biscuit's face beside a cheese-block health bar (nibbled as he is hurt), a raspberry-jelly level bar,
    // bunting that counts the waves, a candy-wrapper popped counter and the guns in little toy crates
    this.hud.innerHTML = `
      <div class="hp"><span class="face" style="background-image:url(${pic('hero_head')})"></span><div class="bar"><i><s></s></i></div><b></b></div>
      <div class="xp"><div class="lv">LV <b>1</b></div><div class="bar"><i><s></s></i></div></div>
      <div class="wave"><div class="bunting"></div><div class="sign"></div></div>
      <div class="kills"></div>
      <div class="guns"></div>`;
    this.hpFill = this.hud.querySelector('.hp i')!; this.hpText = this.hud.querySelector('.hp b')!;
    this.xpFill = this.hud.querySelector('.xp i')!; this.lvText = this.hud.querySelector('.lv b')!;
    this.waveText = this.hud.querySelector('.wave .sign')!; this.killText = this.hud.querySelector('.kills')!;
    this.gunsEl = this.hud.querySelector('.guns')!;
    this.buntingEl = this.hud.querySelector('.bunting')!;
    this.buntingEl.innerHTML = Array.from({ length: BOSS_WAVE }, (_, i) => `<i style="--c:${CANDY[i % CANDY.length]};--d:${(i % 3) * 0.3}s"></i>`).join('');
    const pause = h('button', 'pause-btn', '<i></i><i></i>');
    pause.addEventListener('click', () => this.game.phase === 'play' && this.pause());
    this.hud.append(pause);
    this.root.append(this.hurtEl, this.fxEl);
  }

  private buntingEl!: HTMLElement;
  private hurtEl = h('div', 'hurtflash');
  private fxEl = h('div', 'uifx');
  private gunsKey = '';
  private ammoEls: { box: HTMLElement; bar: HTMLElement | null; txt: HTMLElement | null }[] = [];
  private lastHp = -1; private lastKills = -1; private lastLevel = 1; private lastWave = -1;
  /** restart a one-shot CSS animation */
  private kick(el: Element, cls: string): void { el.classList.remove(cls); void (el as HTMLElement).offsetWidth; el.classList.add(cls); }
  updateHud(): void {
    const g = this.game;
    const k = Math.max(0, g.hp / g.maxHp);
    this.hpFill.style.width = `${k * 100}%`;
    this.hpText.textContent = `${Math.ceil(g.hp)}`;
    this.hud.classList.toggle('low', k < 0.3);
    if (this.lastHp >= 0 && g.hp < this.lastHp - 0.5) { this.kick(this.hud.querySelector('.hp')!, 'ouch'); this.kick(this.hurtEl, 'on'); }
    this.lastHp = g.hp;
    this.xpFill.style.width = `${Math.min(1, g.xp / g.need) * 100}%`;
    this.lvText.textContent = String(g.level);
    if (g.level > this.lastLevel) { this.starBurst(this.hud.querySelector('.xp .lv')!, 14); this.kick(this.hud.querySelector('.xp')!, 'up'); }
    this.lastLevel = g.level;
    if (g.wave !== this.lastWave) {
      this.lastWave = g.wave;
      this.waveText.innerHTML = g.wave === BOSS_WAVE ? '<b>BOSS!</b>' : g.wave ? `WAVE <b>${g.wave}</b>` : '';
      [...this.buntingEl.children].forEach((f, i) => { f.classList.toggle('done', i < g.wave - 1); f.classList.toggle('now', i === g.wave - 1); });
      this.hud.querySelector('.wave')!.classList.toggle('boss', g.wave === BOSS_WAVE);
      if (g.wave) this.kick(this.hud.querySelector('.wave .sign')!, 'swing');
    }
    if (g.kills !== this.lastKills) {
      this.killText.innerHTML = `<b>${g.kills}</b><small>POPPED</small>`;
      if (this.lastKills >= 0 && g.kills > this.lastKills) this.kick(this.killText, 'bump');
      this.lastKills = g.kills;
    }
    const key = g.guns.map(x => x.id + x.lv).join();
    if (key !== this.gunsKey) {
      const grew = this.gunsKey && key.length > this.gunsKey.length;
      this.gunsKey = key;
      this.gunsEl.innerHTML = g.guns.map(x => `<div class="gun"><span class="ic">${ICONS[x.id]}</span><span class="pips">${'<i class="on"></i>'.repeat(x.lv)}${'<i></i>'.repeat(MAX_GUN_LV - x.lv)}</span>${GUNS[x.id].mag ? '<em class="ammo"><i></i><u></u></em>' : ''}</div>`).join('');
      if (grew) this.kick(this.gunsEl.lastElementChild!, 'arrive');
      this.ammoEls = [...this.gunsEl.children].map(c => ({ box: c as HTMLElement, bar: c.querySelector<HTMLElement>('.ammo i'), txt: c.querySelector<HTMLElement>('.ammo u') }));
    }
    // ammo left in each magazine, a reload sweep when it is empty, and a glow on the gun in his paws
    g.guns.forEach((x, i) => {
      const a = this.ammoEls[i]; if (!a) return;
      a.box.classList.toggle('held', x.id === g.held);
      if (!a.bar || !a.txt) return;
      const mag = magOf(x.id, x.lv), rl = x.rl > 0;
      a.box.classList.toggle('reloading', rl);
      a.bar.style.width = `${(rl ? 1 - x.rl / GUNS[x.id].reload : x.ammo / mag) * 100}%`;
      const t = rl ? 'RELOAD' : `${x.ammo}/${mag}`;
      if (a.txt.textContent !== t) a.txt.textContent = t;
    });
  }

  /** Small gold stars that burst out of an element (level up, a pick, a grade stamp). */
  starBurst(from: Element, n = 12, colours = ['#ffc83d', '#ffe680', '#fff4c2']): void {
    const r = from.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (let i = 0; i < n; i++) {
      const st = h('i', 'star');
      const a = Math.random() * Math.PI * 2, d = 50 + Math.random() * 80;
      st.style.cssText = `left:${cx}px;top:${cy}px;--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d}px;--c:${colours[i % colours.length]};--s:${0.6 + Math.random() * 0.7};animation-delay:${Math.random() * 0.08}s`;
      this.fxEl.append(st);
      setTimeout(() => st.remove(), 900);
    }
  }

  /** Reset the HUD's memory at the start of a run (so the first frame does not shake or burst). */
  private resetHud(): void { this.lastHp = -1; this.lastKills = -1; this.lastLevel = 1; this.lastWave = -1; this.gunsKey = ''; }

  /** King Dustbunny's dust storm closing in round the edges of the screen (0.7.0). */
  haze(k: number): void { this.hazeEl.style.opacity = String(k); }

  /** A bubble shield over the boss bar (Admiral Quackers, 0.7.0): k is what is left of it, 0 hides it. */
  bossShield(k: number): void { const e = this.bossEl.querySelector('.shield') as HTMLElement; e.style.width = `${k * 100}%`; e.style.opacity = k > 0 ? '1' : '0'; }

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
    // waves and "get ready" hang on a wooden sign that swings down on two ropes; the rest pop in as big type
    const sign = /^(WAVE|GET READY)/.test(big);
    this.bannerEl.className = 'banner' + (sign ? ' sign' : '');
    this.bannerEl.innerHTML = sign
      ? `<div class="board"><i class="rope l"></i><i class="rope r"></i>${gold ? `<div class="gold">${gold}</div>` : ''}<div class="big">${big}</div>${small ? `<div class="small">${small}</div>` : ''}</div>`
      : `${gold ? `<div class="gold">${gold}</div>` : ''}<div class="big">${big}</div>${small ? `<div class="small">${small}</div>` : ''}`;
    void this.bannerEl.offsetWidth; this.bannerEl.classList.add('on');
    clearTimeout(this.bannerT); this.bannerT = window.setTimeout(() => this.bannerEl.classList.remove('on'), 2300);
  }

  // ---------------------------------------------------------------- damage numbers

  /** Chunky damage numbers (0.6.0): hits on the same critter in quick succession stack into one growing number. */
  dmg(p: THREE.Vector3, n: number, crit: boolean, key?: object): void {
    if (key && !crit) {
      const o = this.nums.find(x => x.key === key && !x.crit && x.t < 0.42);
      if (o) { o.n += n; o.t = Math.min(o.t, 0.12); o.vy = Math.max(o.vy, 0.8); this.numText(o); o.el.classList.remove('bump'); void o.el.offsetWidth; o.el.classList.add('bump'); return; }
    }
    if (this.nums.length > 70) { const o = this.nums.shift()!; o.el.style.display = 'none'; this.numFree.push(o.el); }
    const el = this.numFree.pop() ?? this.numbersEl.appendChild(h('div', 'num'));
    el.className = crit ? 'num crit' : 'num';
    el.style.display = '';
    const o: Num = { el, p: p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5)), t: 0, vy: 1.6, n, key, crit };
    this.numText(o);
    this.nums.push(o);
  }
  private numText(o: Num): void {
    const v = Math.round(o.n);
    o.el.textContent = (v >= 10000 ? `${Math.round(v / 1000)}K` : v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(v)) + (o.crit ? '!' : '');
    // bigger numbers come up bigger
    o.el.style.setProperty('--s', String(Math.min(1.9, 0.85 + Math.log10(Math.max(1, v)) * 0.32)));
  }

  /** A gun's name in big gold letters over the action, like a trailer title (0.6.0). */
  /** Callouts wait their turn (0.7.0: boss fights can fire two at once), and only two at most stay queued. */
  private calloutFree = 0; private calloutWaiting = 0;
  callout(title: string, sub: string, colour: string): void {
    const now = performance.now(), at = Math.max(now, this.calloutFree);
    if (at > now && this.calloutWaiting >= 2) return;
    this.calloutFree = at + 1700;
    const show = () => {
      const el = h('div', 'callout', `<b>${title}</b><small style="--c:${colour}">${sub}</small>`);
      this.root.append(el);
      setTimeout(() => el.remove(), 1900);
      this.audio.play('card', 0.5);
    };
    if (at <= now) show(); else { this.calloutWaiting++; setTimeout(() => { this.calloutWaiting--; show(); }, at - now); }
  }

  private v = new THREE.Vector3();
  frame(dt: number): void {
    const w = innerWidth, hgt = innerHeight;
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i]; n.t += dt;
      if (n.t > 0.75) { n.el.style.display = 'none'; this.numFree.push(n.el); this.nums.splice(i, 1); continue; }
      n.p.y += n.vy * dt; n.vy *= 0.92;
      this.v.copy(n.p).project(this.camera);
      if (this.v.z > 1) { n.el.style.display = 'none'; continue; }
      const k = n.t < 0.08 ? 0.5 + n.t * 12 : n.t < 0.16 ? 1.46 - (n.t - 0.08) * 5.75 : 1;
      n.el.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * w}px, ${(-this.v.y * 0.5 + 0.5) * hgt}px) translate(-50%, -50%) scale(${k})`;
      n.el.style.opacity = String(n.t > 0.5 ? 1 - (n.t - 0.5) / 0.25 : 1);
    }
    const playing = this.game.phase === 'play';
    if (playing) this.updateHud();
    // the crosshair sits on the aim point; pink and tight when it is on a critter
    const showX = playing && this.game.introBusy() === false;
    this.crossEl.classList.toggle('on', showX);
    if (showX) {
      this.v.copy(this.game.aimPoint).project(this.camera);
      this.crossEl.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * w}px, ${(-this.v.y * 0.5 + 0.5) * hgt}px)`;
      this.crossEl.classList.toggle('lock', this.game.aimLock);
    }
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
    const fire = h('button', 'tbtn fire', 'FIRE');
    const turn = h('div', 'turnhint', '◀ HOLD FIRE AND DRAG TO AIM ▶');
    el.append(stick, dpad, roll, fire, turn);
    // FIRE: hold to shoot, and drag the same finger to aim
    let fid = -1, fx0 = 0;
    fire.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); fid = e.pointerId; fx0 = e.clientX; try { fire.setPointerCapture(fid); } catch { /* ignore */ } fire.classList.add('down'); this.input.touchFire = true; this.input.onGesture(); });
    fire.addEventListener('pointermove', e => { if (e.pointerId !== fid) return; this.input.addTurn(-(e.clientX - fx0) * 0.0085); fx0 = e.clientX; });
    const fUp = (e: PointerEvent) => { if (e.pointerId !== fid) return; fid = -1; fire.classList.remove('down'); this.input.touchFire = false; };
    fire.addEventListener('pointerup', fUp); fire.addEventListener('pointercancel', fUp);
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
    b.addEventListener('click', () => { this.audio.unlock(); this.audio.play('chime'); this.game?.heroWave(); this.kick(b, 'squash'); fn(); });
    b.addEventListener('pointerenter', () => { const i = this.focusList.indexOf(b); if (i >= 0 && i !== this.focusI) { this.focusI = i; this.paintFocus(); } });
    return b;
  }

  private open(name: string, el: HTMLElement, back: (() => void) | null): void {
    this.screen = name;
    this.menuEl.innerHTML = ''; this.menuEl.append(el); this.menuEl.className = 'menu on ' + name;
    this.kick(el, 'enter');
    this.focusList = [...el.querySelectorAll<HTMLElement>('.btn, .card, .opt')];
    this.focusI = 0; this.paintFocus();
    this.back = back;
  }
  close(): void { this.menuEl.className = 'menu'; this.menuEl.innerHTML = ''; this.focusList = []; this.screen = ''; this.back = null; }

  private paintFocus(): void {
    this.focusList.forEach((b, i) => b.classList.toggle('focus', i === this.focusI && (this.input.padActive || this.keyNav)));
    this.onFocus?.(this.focusI);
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

  // ---------------------------------------------------------------- transitions

  private irisEl = h('div', 'iris');
  private irisBusy = false;
  /** A mouse-hole wipe: the screen closes to a hole round the middle, `mid` runs, then it opens again. */
  wipe(mid: () => void): void {
    if (this.irisBusy) { mid(); return; }
    this.irisBusy = true;
    if (!this.irisEl.parentNode) this.root.append(this.irisEl);
    const el = this.irisEl, t0 = performance.now(), close = 340, open = 460;
    this.audio.play('tick', 0.5, 0.8);
    const step = (now: number) => {
      const t = now - t0;
      if (t < close) { const k = t / close; el.style.setProperty('--r', `${(1 - k * k) * 140}vmax`); requestAnimationFrame(step); return; }
      if (!el.dataset.mid) { el.style.setProperty('--r', '0vmax'); el.dataset.mid = '1'; requestAnimationFrame(() => requestAnimationFrame(() => { mid(); el.dataset.t = String(performance.now()); requestAnimationFrame(step); })); return; }
      const k = Math.min(1, (now - Number(el.dataset.t)) / open), e = 1 - Math.pow(1 - k, 3);
      el.style.setProperty('--r', `${e * 140}vmax`);
      if (k < 1) { requestAnimationFrame(step); return; }
      delete el.dataset.mid; el.classList.remove('on'); this.irisBusy = false;
    };
    el.classList.add('on'); el.style.setProperty('--r', '140vmax');
    requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------- title

  title(): void {
    this.audio.music('menu');
    const el = h('div', 'panel title');
    const word = (t: string, cls = '') => `<span class="w ${cls}">${[...t].map((c, i) => `<span style="--i:${i}">${c}</span>`).join('')}</span>`;
    el.append(h('div', 'logo', LOGO ? `<img class="logo-img" src="${LOGO}" alt="Squeakshot">`
      : `<div class="logo-art"><i class="cork"></i><i class="crumb c1"></i><i class="crumb c2"></i><i class="crumb c3"></i><div class="logo-word">${word('SQUEAK')}${word('SHOT', 'g')}</div></div><div class="logo-sub">ONE TINY MOUSE · ONE BIG PICNIC</div>`));
    const col = h('div', 'col');
    col.append(this.btn('PLAY', () => { (el.querySelector('.logo') as HTMLElement).classList.add('popped'); this.areaPicker(() => this.title()); }, 'big'));
    col.append(this.btn('SCRAPBOOK', () => this.scrapbookMenu(() => this.title())));
    col.append(this.btn('HOW TO PLAY', () => this.howTo(() => this.title()), 'alt'));
    col.append(this.btn('SETTINGS', () => this.settingsMenu(() => this.title()), 'alt'));
    if (ARCADE) col.append(this.btn('BACK TO ARCADE', goToArcade, 'danger'));
    el.append(col);
    const cleared = AREAS.filter(a => GameCls.bestOf(a.key) > BOSS_WAVE).length;
    if (cleared) el.append(h('div', 'best', `AREAS CLEARED: <b>${cleared} / ${AREAS.length}</b>`));
    else if (this.game.best) el.append(h('div', 'best', `BEST: <b>WAVE ${this.game.best}</b>`));
    if (IS_XBOX && !this.input.padSeen) el.append(h('div', 'xbox', 'XBOX: HOLD THE MENU BUTTON, THEN CHOOSE <b>USE GAME CONTROLS</b> · HOLD VIEW FOR FULL SCREEN'));
    this.open('title', el, null);
  }

  // ---------------------------------------------------------------- the house map

  /** Where each area sits on the storybook map of the house (percent of the map), in the order Biscuit goes. */
  private static SPOTS: Record<AreaKey, [number, number]> = { meadow: [3, 52], doorstep: [26, 52], kitchen: [52, 52], toys: [52, 21], bath: [76, 21], cellar: [64, 80] };

  /** The six areas on a cut-away storybook house: garden, front step, kitchen, upstairs toy room and bathroom, basement. */
  areaPicker(back: () => void): void {
    const el = h('div', 'panel areas map');
    el.append(h('h2', '', 'WHERE TO, BISCUIT?'));
    const map = h('div', 'housemap');
    map.innerHTML = HOUSE_SVG;
    const seen = GameCls.seen();
    const cur = this.game.area;
    AREAS.forEach((a, i) => {
      const best = GameCls.bestOf(a.key), cleared = best > BOSS_WAVE, met = seen.has('boss:' + a.key) || cleared;
      const [x, y] = UI.SPOTS[a.key];
      const tag = cleared ? '★ CLEARED' : best ? `WAVE ${best}` : 'NEW!';
      const room = h('button', `card room ${cleared ? 'cleared' : ''} ${met ? 'met' : ''}`, `
        <div class="inside" style="background-image:url(${pic('boss_' + a.key)})"></div>
        <div class="door"><i></i></div>
        <div class="nm">${a.name}</div>
        <div class="sticker">${tag}</div>
        <div class="key">${i + 1}</div>`);
      room.style.cssText = `left:${x}%;top:${y}%;--ac:${a.colour};animation-delay:${i * 0.06}s`;
      room.title = a.blurb;
      room.addEventListener('click', () => this.pickRoom(a.key, room, map));
      room.addEventListener('pointerenter', () => { const j = this.focusList.indexOf(room); if (j >= 0) { this.focusI = j; this.paintFocus(); } });
      map.append(room);
    });
    // Biscuit's token waits at the last area played
    const tok = h('div', 'token', `<i style="background-image:url(${pic('hero_head')})"></i>`);
    const [tx, ty] = UI.SPOTS[cur];
    tok.style.left = `${tx + 10.5}%`; tok.style.top = `${ty - 4}%`;
    map.append(tok);
    el.append(map);
    el.append(h('div', 'mapblurb', AREAS[areaIndex(cur)].blurb));
    el.append(this.btn('BACK', back, 'alt small'));
    this.open('areas', el, back);
    const ci = areaIndex(cur);
    if (ci > 0) { this.focusI = ci; this.paintFocus(); }
    // the blurb follows the highlight
    const blurb = el.querySelector('.mapblurb') as HTMLElement;
    map.querySelectorAll<HTMLElement>('.room').forEach((r, i) => { const show = () => { blurb.textContent = AREAS[i].blurb; }; r.addEventListener('pointerenter', show); r.addEventListener('focus', show); });
    this.onFocus = i => { if (this.screen === 'areas' && i < AREAS.length) blurb.textContent = AREAS[i].blurb; };
  }
  private onFocus: ((i: number) => void) | null = null;

  /** Biscuit hops along the dotted path to the room, its door swings open, and the screen wipes into it. */
  private pickRoom(k: AreaKey, room: HTMLElement, map: HTMLElement): void {
    if (this.menuEl.classList.contains('busy')) return;
    this.menuEl.classList.add('busy');
    this.audio.unlock(); this.audio.play('chime');
    const tok = map.querySelector('.token') as HTMLElement;
    const [x, y] = UI.SPOTS[k];
    tok.classList.add('hop');
    tok.style.left = `${x + 10.5}%`; tok.style.top = `${y - 4}%`;
    setTimeout(() => { room.classList.add('open'); this.audio.play('card', 0.7); }, 420);
    setTimeout(() => this.goArea(k), 900);
  }

  /** Build the area behind a mouse-hole wipe, then start. */
  goArea(k: AreaKey): void {
    this.wipe(() => {
      this.close();
      if (this.game.area !== k) this.loadArea(k);
      this.play(true);
    });
  }

  play(noWipe = false): void {
    if (!noWipe && this.game.phase !== 'menu') { this.wipe(() => this.play(true)); return; }
    this.close();
    this.resetHud();
    this.game.start();
    this.apply();
    this.banner('GET READY!', this.game.A.name.toUpperCase());
    const t = this.input.padActive || IS_XBOX ? 'LEFT STICK RUN · RIGHT STICK AIM · RT SHOOT · Ⓐ ROLL'
      : (this.input.touchSeen || matchMedia('(pointer: coarse)').matches) ? 'STICK TO RUN · HOLD FIRE AND DRAG TO AIM · ROLL TO DODGE'
      : 'WASD RUN · MOUSE AIM · CLICK TO SHOOT · SPACE ROLL';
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
  /** Pause is a scrapbook on the picnic blanket: the buttons on the left page, the critters met so far on the right. */
  private pauseMenu(): void {
    const el = h('div', 'panel book');
    const left = h('div', 'page left');
    left.append(h('h2', '', 'PAUSED'));
    const col = h('div', 'col');
    const resume = () => { this.close(); this.game.phase = 'play'; this.input.enabled = true; };
    col.append(this.btn('RESUME', resume, 'big'));
    col.append(this.btn('SETTINGS', () => this.settingsMenu(() => this.pauseMenu()), 'alt'));
    col.append(this.btn('HOW TO PLAY', () => this.howTo(() => this.pauseMenu()), 'alt'));
    col.append(this.btn('QUIT TO TITLE', () => this.wipe(() => { this.game.reset(); this.game.phase = 'menu'; this.bossBar(false, 0); this.title(); })));
    if (ARCADE) col.append(this.btn('BACK TO ARCADE', goToArcade, 'danger'));
    left.append(col);
    el.append(left, this.scrapbookPage());
    this.open('pause', el, resume);
  }

  /** The critters and bosses Biscuit has met: taped-in photos, the rest are question marks. */
  private scrapbookPage(): HTMLElement {
    const seen = GameCls.seen();
    const page = h('div', 'page right');
    const all: { k: string; name: string; boss: boolean }[] = [
      ...(Object.keys(KINDS) as Kind[]).map(k => ({ k, name: KINDS[k].name, boss: false })),
      ...AREAS.map(a => ({ k: 'boss:' + a.key, name: a.boss.name, boss: true })),
    ];
    const n = all.filter(x => seen.has(x.k)).length;
    page.append(h('h3', '', `CRITTER SCRAPBOOK <small>${n} / ${all.length}</small>`));
    const grid = h('div', 'photos');
    all.forEach((x, i) => {
      const met = seen.has(x.k);
      const ph = h('div', `photo ${met ? 'met' : ''} ${x.boss ? 'boss' : ''}`, `<i class="tape"></i><div class="snap" style="${met ? `background-image:url(${pic(x.k)})` : ''}">${met ? '' : '?'}</div><div class="cap">${met ? x.name : '???'}</div>`);
      ph.style.setProperty('--tilt', `${((i * 37) % 9) - 4}deg`);
      grid.append(ph);
    });
    page.append(grid);
    return page;
  }

  scrapbookMenu(back: () => void): void {
    const el = h('div', 'panel book solo');
    const page = this.scrapbookPage();
    el.append(page);
    page.append(this.btn('BACK', back, 'alt small'));
    this.open('scrap', el, back);
  }

  onPause(): void {
    if (this.game.phase === 'play') this.pause();
    else if (this.game.phase === 'paused' && this.back) { this.audio.play('tick'); this.back(); }
  }

  howTo(back: () => void): void {
    const el = h('div', 'panel how');
    el.append(h('h2', '', 'HOW TO PLAY'));
    el.append(h('div', 'rows', `
      <div><b>Aim</b> with the crosshair and <b>shoot</b>: every gun you carry fires where you aim. It turns pink when it's on a critter. Red arrows at your feet point at critters sneaking up behind.</div>
      <div><b>Roll</b> to dodge: you can't be hurt mid-roll, even by Sir Wobblesworth's shock rings.</div>
      <div><b>Cheese crumbs</b> fill your level bar. Each level, pick one of three cards: a <b>new gun</b>, a <b>gun upgrade</b> or a <b>perk</b>. Up to six guns at once.</div>
      <div>Strawberries heal. Survive <b>ten waves</b>; the last is the area's boss. Clear an area and Biscuit chases the critters on: up to the front door, through the house and down to the basement.</div>
      <div class="keys"><b>Mouse + keyboard</b> WASD run · mouse aims (click the game to lock it, Esc frees it) · hold left click (or J) to shoot · Space roll · Q / E turn</div>
      <div class="keys"><b>Controller</b> left stick run · right stick aim · RT (or X) shoot · A (or LB / RB) roll · Menu pause</div>
      <div class="keys"><b>Touch</b> stick (or D-pad) run · hold FIRE and drag it to aim (or drag on the right) · ROLL button</div>`));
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
    opt('Aim speed', () => ['SLOWEST', 'SLOW', 'NORMAL', 'FAST', 'FASTEST'][st.aimSpeed ?? 2], () => { st.aimSpeed = ((st.aimSpeed ?? 2) + 1) % 5; });
    opt('Aim help', () => st.autoCam ? 'ON' : 'OFF', () => { st.autoCam = !st.autoCam; });
    opt('Damage numbers', () => st.numbers ? 'ON' : 'OFF', () => { st.numbers = !st.numbers; });
    el.append(grid);
    el.append(this.btn('BACK', back));
    this.open('settings', el, back);
  }

  // ---------------------------------------------------------------- level up

  levelUp(cards: Card[]): void {
    const el = h('div', 'panel levelup');
    el.append(h('h2', 'lvl', `LEVEL <b>${this.game.level}</b>!`));
    el.append(h('div', 'sub', 'PICK A CARD'));
    const row = h('div', 'cards');
    cards.forEach((c, i) => {
      const lvText = c.type === 'gun' ? (c.isNew ? 'NEW GUN' : `LEVEL ${c.lv}`) : (c.id === 'snack' ? 'TREAT' : c.isNew ? 'NEW PERK' : `LEVEL ${c.lv}`);
      const text = c.type === 'gun' && !c.isNew ? gunLevelText(c.id as keyof typeof GUNS, c.lv) : c.text;
      // rarity: a new gun is a gold foil card, a gun upgrade silver, a perk purple, a treat green
      const rare = c.id === 'snack' ? 'treat' : c.type === 'gun' ? (c.isNew ? 'gold' : 'silver') : 'perk';
      const lv = c.lv ?? 1, max = c.type === 'gun' ? MAX_GUN_LV : 5;
      const stars = c.id === 'snack' ? '' : `<div class="lvstars">${'<i class="on"></i>'.repeat(Math.min(lv, max))}${'<i></i>'.repeat(Math.max(0, max - lv))}</div>`;
      const card = h('button', `card tcard ${c.type} ${rare} ${c.isNew ? 'new' : ''}`, `
        <div class="flip">
          <div class="face back"><i></i></div>
          <div class="face front">
            <div class="ribbon">${lvText}</div>
            <div class="art"><span class="ic">${ICONS[c.id]}</span><i class="shine"></i></div>
            <div class="nm">${c.name}</div>
            <div class="tx">${text}</div>
            ${stars}
          </div>
        </div>
        <div class="key">${i + 1}</div>`);
      card.style.setProperty('--d', `${0.1 + i * 0.12}s`);
      card.addEventListener('click', () => { this.audio.unlock(); this.flyCard(card, c); this.close(); this.game.pick(c); });
      card.addEventListener('pointerenter', () => { const j = this.focusList.indexOf(card); if (j >= 0) { this.focusI = j; this.paintFocus(); } });
      // tilt towards the pointer, like holding a real card
      card.addEventListener('pointermove', e => { const r = card.getBoundingClientRect(); card.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - 0.5) * -14}deg`); card.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 16}deg`); });
      card.addEventListener('pointerleave', () => { card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); });
      row.append(card);
    });
    el.append(row);
    this.open('levelup', el, null);
    this.audio.play('card');
    cards.forEach((_, i) => setTimeout(() => this.audio.play('tick', 0.4, 1.2 + i * 0.15), 150 + i * 120));
    const keys = (e: KeyboardEvent) => { if (this.screen !== 'levelup') { removeEventListener('keydown', keys); return; } const n = Number(e.key); if (n >= 1 && n <= cards.length) { removeEventListener('keydown', keys); (row.children[n - 1] as HTMLElement).click(); } };
    addEventListener('keydown', keys);
  }

  /** The picked card's picture flies into the gun crates (or the level badge for a perk). */
  private flyCard(card: HTMLElement, c: Card): void {
    const art = card.querySelector('.art .ic') as HTMLElement | null;
    if (!art) return;
    const r = art.getBoundingClientRect();
    const fly = h('div', 'flyer', ICONS[c.id]);
    fly.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    this.fxEl.append(fly);
    let target: Element = this.hud.querySelector('.xp .lv')!;
    if (c.type === 'gun') {
      const i = this.game.guns.findIndex(g => g.id === c.id);
      target = (i >= 0 ? this.gunsEl.children[i] : this.gunsEl.lastElementChild) ?? this.gunsEl;
      if (c.isNew && this.gunsEl.lastElementChild) target = this.gunsEl.lastElementChild;
    }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const t = target.getBoundingClientRect();
      fly.style.transform = `translate(${t.left + t.width / 2 - r.left - r.width / 2}px, ${t.top + t.height / 2 - r.top - r.height / 2}px) scale(${Math.max(0.3, 44 / r.width)}) rotate(360deg)`;
      fly.style.opacity = '0.2';
    }));
    setTimeout(() => { fly.remove(); this.starBurst(target, 8); this.audio.play('crumb', 0.5); }, 560);
  }

  // ---------------------------------------------------------------- the end

  end(s: RunStats): void {
    const el = h('div', 'panel end ' + (s.won ? 'won' : 'lost'));
    el.append(h('h2', '', s.won ? 'YOU DID IT!' : 'OH, CRUMBS!'));
    el.append(h('div', 'sub', s.won ? AREAS[areaIndex(s.area)].boss.beaten : `BISCUIT WAS BOPPED ON WAVE ${s.wave}`));
    // a grade stamped on the result: S for a win with most of his health, down to D for an early bop
    const grade = s.won ? (s.hp >= 0.75 ? 'S' : s.hp >= 0.45 ? 'A' : 'B') : (s.wave >= 7 ? 'C' : 'D');
    const m = Math.floor(s.time / 60), sec = Math.floor(s.time % 60);
    const stats = h('div', 'stats', `<div><b data-n="${s.kills}">0</b>POPPED</div><div><b data-n="${s.level}">0</b>LEVEL</div><div><b data-t="${Math.floor(s.time)}">0:00</b>TIME</div>`);
    const card = h('div', 'resultcard');
    card.append(stats, h('div', 'endguns', s.guns.map(g => `<span class="ic" title="${GUNS[g.id].name}">${ICONS[g.id]}<i>${g.lv}</i></span>`).join('')));
    const stamp = h('div', `stamp g${grade}`, `<small>GRADE</small><b>${grade}</b>`);
    card.append(stamp);
    el.append(card);
    const col = h('div', 'col');
    const next = AREAS[areaIndex(s.area) + 1];
    if (s.won && next) col.append(this.btn(`NEXT: ${next.name.toUpperCase()}`, () => this.goArea(next.key), 'big'));
    col.append(this.btn(s.won ? 'PLAY AGAIN' : 'ONE MORE GO!', () => this.play(), s.won && next ? '' : 'big'));
    col.append(this.btn('PICK AN AREA', () => this.wipe(() => { this.game.reset(); this.game.phase = 'menu'; this.areaPicker(() => this.title()); }), 'alt'));
    col.append(this.btn('TITLE', () => this.wipe(() => { this.game.reset(); this.game.phase = 'menu'; this.title(); }), 'alt'));
    if (ARCADE) col.append(this.btn('BACK TO ARCADE', goToArcade, 'danger'));
    el.append(col);
    this.open('end', el, null);
    // the numbers tick up one after another, then the grade stamps down
    const nums = [...stats.querySelectorAll<HTMLElement>('b')];
    nums.forEach((b, i) => {
      const goal = Number(b.dataset.n ?? b.dataset.t), isT = b.dataset.t !== undefined, t0 = performance.now() + 250 + i * 380, dur = 600;
      const tick = (now: number) => {
        const k = Math.max(0, Math.min(1, (now - t0) / dur)), v = Math.round(goal * (1 - Math.pow(1 - k, 2)));
        b.textContent = isT ? `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}` : String(v);
        if (k < 1) requestAnimationFrame(tick); else { this.kick(b, 'bump'); this.audio.play('tick', 0.5, 1 + i * 0.2); }
      };
      requestAnimationFrame(tick);
    });
    setTimeout(() => { stamp.classList.add('down'); this.audio.play(s.won ? 'popBig' : 'hurt', 0.6); if (s.won) this.starBurst(stamp, 16); }, 250 + nums.length * 380 + 400);
  }
}

// The storybook house: garden on the left, the front step, a cut-away house (kitchen downstairs, toy room and
// bathroom upstairs) and the basement underground, joined by a dotted path in the order Biscuit visits them.
const HOUSE_SVG = `<svg class="house" viewBox="0 0 1000 560" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
  <defs><pattern id="hm-roof" width="40" height="20" patternUnits="userSpaceOnUse"><rect width="40" height="20" fill="#e2675a"/><path d="M0 20 q20-16 40 0" fill="#cf5448" stroke="#3a2418" stroke-width="2"/></pattern>
  <pattern id="hm-earth" width="60" height="60" patternUnits="userSpaceOnUse"><rect width="60" height="60" fill="#a77a55"/><circle cx="12" cy="18" r="4" fill="#956a48"/><circle cx="42" cy="44" r="6" fill="#956a48"/><circle cx="48" cy="12" r="3" fill="#b88b63"/></pattern></defs>
  <rect width="1000" height="430" fill="#bfe6ff"/>
  <circle cx="110" cy="80" r="44" fill="#ffe27a" stroke="#3a2418" stroke-width="4"/>
  <path d="M40 160 q40-30 90 0 q40-20 70 10 h-160z" fill="#fff" stroke="#3a2418" stroke-width="3"/>
  <rect y="400" width="1000" height="160" fill="url(#hm-earth)"/>
  <path d="M0 400 h1000" stroke="#3a2418" stroke-width="5"/>
  <path d="M0 400 h470 v-6 h-470z" fill="#6fcf5a"/>
  <path d="M0 396 q30-16 60 0 q30-16 60 0 q30-16 60 0 q30-16 60 0 q30-16 60 0 q30-16 60 0 q30-16 60 0 q30-16 60 0" fill="#7ddb6a" stroke="#3a2418" stroke-width="3"/>
  <g stroke="#3a2418" stroke-width="3"><circle cx="40" cy="380" r="8" fill="#ff8fb8"/><circle cx="150" cy="384" r="7" fill="#fff"/><circle cx="210" cy="378" r="8" fill="#ffc83d"/><path d="M40 388 v12 M150 391 v9 M210 386 v14" /></g>
  <path d="M470 140 L715 30 L960 140 z" fill="url(#hm-roof)" stroke="#3a2418" stroke-width="5" stroke-linejoin="round"/>
  <rect x="490" y="140" width="450" height="260" fill="#fff3dc" stroke="#3a2418" stroke-width="5"/>
  <path d="M490 270 h450" stroke="#3a2418" stroke-width="5"/>
  <rect x="780" y="58" width="40" height="60" fill="#c98a5c" stroke="#3a2418" stroke-width="4"/>
  <path d="M770 280 l40 0 0 -10 40 0 0 -10 40 0 0 -10 40 0" fill="none" stroke="#3a2418" stroke-width="4" stroke-dasharray="0"/>
  <rect x="560" y="420" width="330" height="125" rx="10" fill="#6a4b3a" stroke="#3a2418" stroke-width="5"/>
  <path d="M880 400 l-20 20 m-20 0 l-10 0" stroke="#3a2418" stroke-width="4" fill="none"/>
  <path d="M135 330 C 200 350, 230 350, 300 330 S 430 330, 560 330 S 600 200, 560 170 S 700 150, 800 170 S 830 300, 780 420 S 760 470, 740 470" fill="none" stroke="#3a2418" stroke-width="5" stroke-dasharray="2 14" stroke-linecap="round" opacity="0.65"/>
</svg>`;
