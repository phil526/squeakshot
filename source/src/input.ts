// Keyboard, mouse, touch and controller, turned into a few things: a move direction, an aim turn, SHOOT, ROLL and pause,
// plus menu moves. Built on Sloggers' input (from Powder Panic and RUSH HOUR), including the Edge-on-Xbox handling:
// the controller can arrive as "Gamepad..." keys, and B is the browser's Back button.

export type PadNav = 'up' | 'down' | 'left' | 'right' | 'accept' | 'back';
export type Action = 'up' | 'down' | 'left' | 'right' | 'turnL' | 'turnR' | 'fire' | 'roll' | 'pause';

export const ACTIONS: { id: Action; label: string }[] = [
  { id: 'up', label: 'Run forward' },
  { id: 'down', label: 'Run back' },
  { id: 'left', label: 'Run left' },
  { id: 'right', label: 'Run right' },
  { id: 'turnL', label: 'Aim left' },
  { id: 'turnR', label: 'Aim right' },
  { id: 'fire', label: 'Shoot' },
  { id: 'roll', label: 'Roll' },
  { id: 'pause', label: 'Pause' },
];

export type Bindings = Record<Action, string[]>;
export const DEFAULT_BINDINGS: Bindings = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  turnL: ['KeyQ'], turnR: ['KeyE'], fire: ['KeyJ', 'KeyF'],
  roll: ['Space', 'ShiftLeft', 'ShiftRight', 'KeyK'],
  pause: ['Escape', 'KeyP'],
};

export function keyLabel(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const names: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R Shift', Escape: 'Esc', Enter: 'Enter' };
  return names[code] ?? code;
}

export const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, ls: 10, rs: 11, up: 12, down: 13, left: 14, right: 15 };
export const IS_XBOX = /\bXbox\b/i.test(navigator.userAgent) || /[?&]xbox\b/.test(location.search);

try { (navigator as unknown as { gamepadInputEmulation?: string }).gamepadInputEmulation = 'gamepad'; } catch { /* not there */ }

export class Input {
  bindings: Bindings = structuredClone(DEFAULT_BINDINGS);
  enabled = false;
  onPause: () => void = () => {};
  onNav: (d: PadNav) => void = () => {};
  onGesture: () => void = () => {};
  onDevice: () => void = () => {};
  captureKey: ((code: string) => void) | null = null;
  padActive = false; padSeen = false; touchSeen = false;
  /** Touch move from the on-screen stick or D-pad, -1..1 (x right, y forward). */
  touchX = 0; touchY = 0;
  /** Aim turn gathered from mouse or finger drags since the last read (radians). */
  private dragTurn = 0;
  /** 0.9.0 aim and shoot: the trigger held by mouse, touch FIRE button or controller; mouse look sensitivity */
  mouseFire = false; touchFire = false; private padFire = false; sens = 1;
  /** true while the mouse is pointer-locked to the game view (mouse look) */
  locked = false;
  vibrate = true;

  private held = new Set<string>();
  private rollEdge = false;
  private padWas: boolean[] = [];
  private padMove = { x: 0, y: 0 }; private padTurn = 0;
  private padDir = { left: false, right: false, up: false, down: false };
  private rep = { dir: '' as PadNav | '', at: 0, polls: 0 };
  private keyAt = -1e9; private padAt = -1e9;
  private mouseTravel = 0;

  constructor() {
    window.addEventListener('keydown', e => this.keyDown(e));
    window.addEventListener('keyup', e => { this.held.delete(e.code); if (e.key?.startsWith('Gamepad')) this.held.delete(e.key); });
    window.addEventListener('blur', () => { this.held.clear(); this.touchX = this.touchY = 0; });
    window.addEventListener('pointerdown', e => { this.onGesture(); if (e.pointerType === 'touch') this.touchSeen = true; this.notPad(); }, { capture: true });
    window.addEventListener('mousemove', e => { if (!this.padActive) return; this.mouseTravel += Math.abs(e.movementX) + Math.abs(e.movementY); if (this.mouseTravel > 24) { this.mouseTravel = 0; this.notPad(); } });
    if (IS_XBOX) {
      const guard = () => { try { history.pushState({ sq: 1 }, ''); } catch { /* ignore */ } };
      window.addEventListener('pointerdown', guard, { once: true });
      window.addEventListener('keydown', guard, { once: true });
      window.addEventListener('popstate', () => { guard(); this.onNav('back'); });
    }
  }

  /** Aiming on the game view. Mouse: click locks the pointer for mouse look and holds the trigger while the button is
   *  down; where the page can't lock the pointer, dragging with the button held aims instead. Touch: drag on the right. */
  attachAim(el: HTMLElement): void {
    let id = -1, lx = 0;
    el.addEventListener('pointerdown', e => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') {
        if (e.button !== 0) return;
        this.mouseFire = true;
        if (!this.locked) { try { const r = (el.requestPointerLock as unknown as () => Promise<void> | void)?.call(el); if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => {}); } catch { /* not allowed here */ } }
      } else if (e.clientX < innerWidth * 0.4) return;
      id = e.pointerId; lx = e.clientX; try { el.setPointerCapture(id); } catch { /* ignore */ }
    });
    el.addEventListener('pointermove', e => {
      if (this.locked && e.pointerType === 'mouse') { if (this.enabled && Math.abs(e.movementX) < 250) this.dragTurn -= e.movementX * 0.0024 * this.sens; return; }  // big jumps are browser glitches right after the lock
      if (e.pointerId !== id) return;
      this.dragTurn -= (e.clientX - lx) * (e.pointerType === 'touch' ? 0.009 : 0.006) * this.sens; lx = e.clientX;
    });
    const end = (e: PointerEvent) => { if (e.pointerType === 'mouse') this.mouseFire = false; if (e.pointerId === id) id = -1; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    window.addEventListener('mouseup', e => { if (e.button === 0) this.mouseFire = false; });
    el.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === el;
      if (was && !this.locked) { this.mouseFire = false; if (this.enabled) this.onPause(); }
    });
  }

  /** A finger dragging the FIRE button aims too. */
  addTurn(r: number): void { this.dragTurn += r * this.sens; }

  private notPad(): void { if (this.padActive) { this.padActive = false; this.onDevice(); } }

  private actionFor(code: string): Action | null {
    for (const a of ACTIONS) if (this.bindings[a.id].includes(code)) return a.id;
    return null;
  }

  private keyDown(e: KeyboardEvent): void {
    this.onGesture();
    if (e.key && e.key.startsWith('Gamepad')) { e.preventDefault(); this.gamepadKey(e.key, e.repeat); return; }
    if (performance.now() - this.padAt < 120) { e.preventDefault(); return; }
    this.keyAt = performance.now();
    this.notPad();
    if (this.captureKey) { e.preventDefault(); const fn = this.captureKey; this.captureKey = null; fn(e.code); return; }
    const a = this.actionFor(e.code);
    if (a && (this.enabled || a === 'pause')) e.preventDefault();
    if (e.repeat) return;
    this.held.add(e.code);
    if (!this.enabled) {
      const nav: Record<string, PadNav> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'accept', Space: 'accept', Escape: 'back', Backspace: 'back' };
      const n = nav[e.code];
      if (n) { e.preventDefault(); this.onNav(n); return; }
    }
    if (a === 'pause') { this.onPause(); return; }
    if (this.enabled && a === 'roll') this.rollEdge = true;
  }

  private gamepadKey(key: string, repeat: boolean): void {
    this.padAt = performance.now();
    if (!this.padActive) { this.padActive = true; this.padSeen = true; this.onDevice(); }
    const map: Record<string, string> = { GamepadDPadLeft: 'left', GamepadDPadRight: 'right', GamepadDPadUp: 'up', GamepadDPadDown: 'down', GamepadLeftThumbstickLeft: 'left', GamepadLeftThumbstickRight: 'right', GamepadLeftThumbstickUp: 'up', GamepadLeftThumbstickDown: 'down' };
    const dir = map[key];
    if (this.enabled) {
      if (dir) { this.held.add('pad-' + dir); setTimeout(() => this.held.delete('pad-' + dir), 260); }
      if (key === 'GamepadRightThumbstickLeft') { this.held.add('pad-turnL'); setTimeout(() => this.held.delete('pad-turnL'), 260); }
      if (key === 'GamepadRightThumbstickRight') { this.held.add('pad-turnR'); setTimeout(() => this.held.delete('pad-turnR'), 260); }
      if (repeat) return;
      if (key === 'GamepadRightTrigger' || key === 'GamepadX') { this.held.add(key); return; }
      if (key === 'GamepadA' || key === 'GamepadRightShoulder' || key === 'GamepadLeftShoulder') this.rollEdge = true;
      else if (key === 'GamepadMenu' || key === 'GamepadY') this.onPause();
      return;
    }
    if (dir) { this.onNav(dir as PadNav); return; }
    if (repeat) return;
    if (key === 'GamepadA') this.onNav('accept');
    else if (key === 'GamepadB') this.onNav('back');
    else if (key === 'GamepadMenu' || key === 'GamepadY') this.onPause();
  }

  /** The on-screen ROLL button. */
  pressRoll(): void { this.onGesture(); if (this.enabled) this.rollEdge = true; }

  private firstPad(): Gamepad | null {
    let pads: (Gamepad | null)[] = [];
    try { pads = navigator.getGamepads ? [...((globalThis as typeof globalThis & { TrocaderoPad?: { read(): ReturnType<Navigator['getGamepads']> } }).TrocaderoPad?.read() ?? navigator.getGamepads())] : []; } catch { return null; }
    let any: Gamepad | null = null;
    for (const g of pads) { if (!g || !g.connected || g.buttons.length < 4) continue; if (g.mapping === 'standard') return g; any ??= g; }
    return any;
  }

  rumble(strong: number, weak: number, ms: number): void {
    if (!this.vibrate) return;
    const pad = this.firstPad() as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } }) | null;
    try { void pad?.vibrationActuator?.playEffect?.('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => {}); } catch { /* no */ }
    try { if (!pad && this.touchSeen && navigator.vibrate) navigator.vibrate(Math.min(60, ms / 3)); } catch { /* no */ }
  }

  /** Read the controller once a frame. */
  poll(now: number): void {
    const pad = this.firstPad();
    if (!this.enabled && this.locked) { try { document.exitPointerLock(); } catch { /* ignore */ } }
    if (!pad) { this.padMove.x = this.padMove.y = 0; this.padTurn = 0; this.padFire = false; this.padWas.length = 0; return; }
    const down = (i: number) => { const b = pad.buttons[i]; return !!b && (b.pressed || b.value > 0.5); };
    const was = this.padWas;
    const hit = (i: number) => down(i) && !was[i];
    const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0, rx = pad.axes[2] ?? 0;
    const dz = (v: number, d = 0.2) => Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d);
    this.padMove.x = Math.max(-1, Math.min(1, dz(ax) + (down(PAD.right) ? 1 : 0) - (down(PAD.left) ? 1 : 0)));
    this.padMove.y = Math.max(-1, Math.min(1, -dz(ay) + (down(PAD.up) ? 1 : 0) - (down(PAD.down) ? 1 : 0)));
    // aiming wants fine control near the middle of the stick and a fast whip at the edge
    const tr = dz(rx, 0.18); this.padTurn = -Math.sign(tr) * Math.pow(Math.abs(tr), 1.7) * 1.45;
    this.padFire = down(PAD.rt) || down(PAD.x);
    const lean = (v: number, h: boolean) => v > (h ? 0.35 : 0.6);
    const d = this.padDir;
    const next = { left: down(PAD.left) || lean(-ax, d.left), right: down(PAD.right) || lean(ax, d.right), up: down(PAD.up) || lean(-ay, d.up), down: down(PAD.down) || lean(ay, d.down) };
    let used = next.left || next.right || next.up || next.down || Math.abs(rx) > 0.4, fresh = false;
    for (let i = 0; i < pad.buttons.length; i++) if (down(i)) { used = true; if (!was[i]) fresh = true; }
    if (used && !this.padActive) { this.padActive = true; this.padSeen = true; this.mouseTravel = 0; this.onDevice(); }
    if (fresh) this.onGesture();
    const echo = used && performance.now() - this.keyAt < 120;
    const act = () => { this.padAt = performance.now(); };
    if (!echo) {
      if (this.captureKey) {
        if (hit(PAD.b)) { act(); const fn = this.captureKey; this.captureKey = null; fn('Escape'); }
      } else if (this.enabled) {
        if (hit(PAD.a) || hit(PAD.b) || hit(PAD.rb) || hit(PAD.lb) || hit(PAD.lt)) { this.rollEdge = true; act(); }
        if (hit(PAD.menu) || hit(PAD.y) || (down(PAD.ls) && down(PAD.rs) && (hit(PAD.ls) || hit(PAD.rs)))) { act(); this.onPause(); }
      } else {
        let go: PadNav | '' = '';
        const turned = (k: 'left' | 'right' | 'up' | 'down') => next[k] && !d[k];
        for (const k of ['up', 'down', 'left', 'right'] as const) if (turned(k)) go = k;
        const heldDir = (['up', 'down', 'left', 'right'] as const).find(k => next[k]) ?? '';
        const rep = this.rep;
        if (go) { rep.dir = go; rep.at = now + 420; rep.polls = 8; }
        else if (heldDir && heldDir === rep.dir) { if (--rep.polls <= 0 && now >= rep.at) { go = heldDir; rep.at = now + 150; rep.polls = 3; } }
        else rep.dir = '';
        if (hit(PAD.a)) go = 'accept'; else if (hit(PAD.b)) go = 'back';
        if (go) { act(); this.onNav(go); }
        else if (hit(PAD.menu) || hit(PAD.y)) { act(); this.onPause(); }
      }
    }
    d.left = next.left; d.right = next.right; d.up = next.up; d.down = next.down;
    for (let i = 0; i < pad.buttons.length; i++) was[i] = down(i);
  }

  private key(a: Action): boolean { for (const c of this.bindings[a]) if (this.held.has(c)) return true; return this.held.has('pad-' + a); }

  /** Where the player wants to run, relative to the camera: x right, y forward, length up to 1. */
  move(): { x: number; y: number } {
    let x = (this.key('right') ? 1 : 0) - (this.key('left') ? 1 : 0);
    let y = (this.key('up') ? 1 : 0) - (this.key('down') ? 1 : 0);
    if (Math.hypot(this.padMove.x, this.padMove.y) > Math.hypot(x, y) * 0.99 && (this.padMove.x || this.padMove.y)) { x = this.padMove.x; y = this.padMove.y; }
    if (this.touchX || this.touchY) { x = this.touchX; y = this.touchY; }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }

  /** Aim turn this frame: a rate from keys/stick (radians per second) and a one-off amount from drags and mouse look. */
  turn(dt: number): number {
    const rate = ((this.key('turnL') ? 1 : 0) - (this.key('turnR') ? 1 : 0)) * 2.4 + this.padTurn * 2.6 * this.sens;
    const d = this.dragTurn; this.dragTurn = 0;
    return rate * dt + d;
  }

  /** Is the trigger held (mouse button, J/F, touch FIRE, controller RT or X)? */
  fire(): boolean { return this.enabled && (this.mouseFire || this.touchFire || this.padFire || this.key('fire') || this.held.has('GamepadRightTrigger') || this.held.has('GamepadX')); }
  /** How much aim help suits the device in use: controller and touch get more than the mouse. */
  assist(): number { return this.padActive ? 1 : this.touchSeen && !this.locked ? 1 : 0.35; }
  /** The stick is being used to aim right now (for aim help). */
  aiming(): boolean { return Math.abs(this.padTurn) > 0.02; }

  takeRoll(): boolean { const r = this.rollEdge; this.rollEdge = false; return r; }
}
