// Sounds and music. Since 0.3.0 the effects and the six tunes are ElevenLabs recordings (assets/audio/sfx and
// assets/audio/music, made in the flow "Squeakshot sounds and music"); they are decoded after the first tap and swapped
// in. Everything is also worked out in code here, as the fallback if a recording fails to decode: toy-gun pops,
// squishy hits, candy pops, a level-up fanfare, Biscuit's squeak, and looping tunes. The crumb blip, the menu tick and
// PALAX's three-bell chime stay made in code.

import { type Buf, SR, amp, decay, fade, filt, fm, grains, hump, mix, noise, norm, osc, pluck, rng, slide } from './palaxdsp';
import { menuTick, menuChime, CHIME_LEVEL } from './chimes';

export type Sfx = 'cork' | 'pea' | 'seed' | 'bubble' | 'rocket' | 'boom' | 'hit' | 'pop' | 'popBig' | 'crumb' | 'level' | 'hurt' | 'roll' |
  'wave' | 'boss' | 'slam' | 'spit' | 'heal' | 'win' | 'lose' | 'tick' | 'chime' | 'bonk' | 'card' |
  'zap' | 'squirt' | 'champ' | 'reload' | 'swap' | 'squawk' | 'pffft' | 'whirl' | 'windup' | 'sizzle';
import type { Track } from '../data';
export type { Track };

const recorded = import.meta.glob('../../assets/audio/*/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
async function fetchBytes(u: string): Promise<ArrayBuffer> {
  if (u.startsWith('data:')) {   // the single-file build inlines everything; Claude's page blocks fetch() on data: links
    const bin = atob(u.slice(u.indexOf(',') + 1)), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  const res = await fetch(u); if (!res.ok) throw new Error(u + ': ' + res.status);
  return res.arrayBuffer();
}
const RECORDED_MUSIC = new Set(Object.keys(recorded).filter(p => p.includes('/music/')).map(p => p.split('/').pop()!.replace(/^music_|\.mp3$/g, '')));

const done = (x: Buf, peak = 0.9, tail = 0.03): Buf => fade(norm(filt(x, 'hp', 30), peak), 0.001, tail);
const nf = (semi: number) => 440 * Math.pow(2, (semi - 9) / 12);   // semitones from C4... C4 = -9 from A4

function make(): Record<Sfx, Buf> {
  const r = rng(77);
  return {
    cork: done(mix([amp(osc(0.12, slide(900, 300, 0.02)), decay(0.025)), 1], [amp(filt(noise(0.05, r), 'bp', 1800, 2), decay(0.008)), 0.7]), 0.55),
    pea: done(mix([amp(osc(0.07, slide(1400, 700, 0.015)), decay(0.018)), 1]), 0.3),
    seed: done(mix([amp(filt(noise(0.12, r), 'bp', 2400, 1.2), decay(0.02)), 1], [amp(osc(0.08, slide(600, 200, 0.02)), decay(0.02)), 0.5]), 0.45),
    bubble: done(mix([amp(osc(0.25, slide(300, 900, 0.08)), hump(0.25, 0.7)), 1]), 0.4, 0.05),
    rocket: done(amp(filt(noise(0.5, r), 'bp', slide(500, 2400, 0.2), 1.4), hump(0.5, 0.6)), 0.4, 0.1),
    boom: done(mix([amp(osc(0.6, slide(140, 40, 0.12)), decay(0.15)), 1], [amp(filt(noise(0.6, r, 'brown'), 'lp', 1200), decay(0.12)), 0.9], [grains(0.5, 30, r, { f0: 1500, f1: 4000 }), 0.25, 0.05]), 0.75, 0.1),
    hit: done(mix([amp(filt(noise(0.08, r), 'lp', 1500), decay(0.015)), 1], [amp(osc(0.08, slide(320, 160, 0.02)), decay(0.02)), 0.6]), 0.35),
    pop: done(mix([amp(osc(0.14, slide(500, 1300, 0.03)), decay(0.035)), 1], [amp(filt(noise(0.05, r), 'hp', 2500), decay(0.006)), 0.5]), 0.45),
    popBig: done(mix([amp(osc(0.4, slide(220, 700, 0.06)), decay(0.08)), 1], [amp(filt(noise(0.3, r), 'lp', 2000), decay(0.05)), 0.7], [grains(0.4, 20, r, { f0: 1200, f1: 3500 }), 0.4]), 0.7),
    crumb: done(mix([amp(osc(0.12, 1568, 'tri'), pluck(0.002, 0.04)), 1], [amp(osc(0.12, 2349, 'tri'), pluck(0.002, 0.05)), 0.6, 0.035]), 0.25),
    level: done(mix(...[0, 4, 7, 12, 16, 19].map((s, i) => [amp(fm(0.7, nf(s + 12), 2, decay(0.2)), pluck(0.003, 0.25)), 0.7, i * 0.07] as [Buf, number, number])), 0.6, 0.2),
    hurt: done(mix([amp(osc(0.22, slide(2400, 1500, 0.05), 'tri'), hump(0.22, 0.5)), 1], [amp(filt(noise(0.1, r), 'lp', 700), decay(0.03)), 0.5]), 0.5),
    roll: done(amp(filt(noise(0.3, r), 'bp', slide(700, 1700, 0.1), 1.2), hump(0.3, 1.2)), 0.35, 0.05),
    wave: done(mix(...[0, 7, 12].map((s, i) => [amp(osc(0.6, nf(s), 'sq'), pluck(0.01, 0.25)), 0.35, i * 0.12] as [Buf, number, number]), [amp(osc(1.0, nf(16), 'sq'), pluck(0.01, 0.5)), 0.35, 0.36]), 0.45, 0.2),
    boss: done(mix([amp(osc(1.4, t => 70 + Math.sin(t * 22) * 14, 'saw'), hump(1.4, 0.5)), 0.6], [amp(filt(noise(1.4, r, 'brown'), 'lp', 400), hump(1.4, 0.6)), 1]), 0.7, 0.3),
    slam: done(mix([amp(osc(0.7, slide(90, 32, 0.1)), decay(0.2)), 1], [amp(filt(noise(0.5, r, 'brown'), 'lp', 600), decay(0.1)), 1]), 0.85, 0.15),
    spit: done(mix([amp(osc(0.18, slide(180, 500, 0.05)), decay(0.05)), 1], [amp(filt(noise(0.12, r), 'lp', 900), decay(0.03)), 0.6]), 0.4),
    heal: done(mix(...[0, 4, 7, 12].map((s, i) => [amp(osc(0.4, nf(s + 12), 'tri'), pluck(0.003, 0.15)), 0.6, i * 0.05] as [Buf, number, number])), 0.4, 0.1),
    win: done(mix(...[0, 4, 7, 12, 16, 19, 24].map((s, i) => [amp(fm(1.2, nf(s + 12), 2, decay(0.3)), pluck(0.003, 0.5)), 0.7, i * 0.1] as [Buf, number, number])), 0.7, 0.4),
    lose: done(mix(...[7, 4, 0, -5].map((s, i) => [amp(osc(0.7, nf(s + 12), 'tri'), pluck(0.01, 0.25)), 0.7, i * 0.18] as [Buf, number, number])), 0.6),
    bonk: done(mix([amp(osc(0.1, slide(700, 350, 0.02)), decay(0.03)), 1], [amp(filt(noise(0.05, r), 'bp', 1200, 3), decay(0.01)), 0.6]), 0.4),
    card: done(amp(filt(noise(0.15, r), 'bp', slide(1500, 3500, 0.05), 1.5), hump(0.15)), 0.3),
    zap: done(mix([amp(filt(noise(0.22, r), 'bp', slide(3200, 1800, 0.1), 2), decay(0.06)), 1], [amp(osc(0.2, t => 220 + Math.sin(t * 900) * 160, 'saw'), decay(0.05)), 0.5]), 0.4),
    squirt: done(amp(filt(noise(0.12, r), 'bp', slide(900, 1600, 0.05), 1.3), hump(0.12)), 0.25),
    champ: done(mix([amp(osc(0.2, slide(700, 180, 0.03)), decay(0.04)), 1], [amp(filt(noise(0.5, r), 'hp', slide(3000, 6000, 0.2)), hump(0.5, 0.4)), 0.6, 0.04]), 0.7, 0.1),
    reload: done(mix([amp(filt(noise(0.04, r), 'bp', 2600, 3), decay(0.008)), 1], [amp(filt(noise(0.04, r), 'bp', 1800, 3), decay(0.01)), 0.9, 0.12]), 0.35),
    swap: done(amp(filt(noise(0.18, r), 'bp', slide(800, 2600, 0.08), 1.6), hump(0.18)), 0.3),
    squawk: done(mix([amp(osc(0.32, t => 900 + Math.sin(t * 60) * 260 + (t < 0.1 ? t * 4000 : 400 - t * 600), 'saw'), hump(0.32, 0.4)), 0.8], [amp(filt(noise(0.3, r), 'bp', 2200, 2), hump(0.3, 0.5)), 0.4]), 0.45, 0.05),
    pffft: done(amp(filt(mix([amp(osc(0.7, t => 90 + Math.sin(t * 38) * 25, 'saw'), hump(0.7, 0.2)), 1], [noise(0.7, r, 'brown'), 0.7]), 'lp', slide(900, 300, 0.6)), hump(0.7, 0.15)), 0.6, 0.12),
    whirl: done(amp(filt(noise(0.35, r), 'bp', t => 1200 + Math.sin(t * 50) * 700, 3), hump(0.35, 0.5)), 0.3, 0.05),
    windup: done(mix(...[0, 1, 2, 3, 4, 5].map(i => [amp(filt(noise(0.03, r), 'bp', 3000 + i * 150, 4), decay(0.006)), 0.9, i * 0.055] as [Buf, number, number])), 0.3),
    sizzle: done(amp(filt(grains(0.5, 80, r, { f0: 3000, f1: 8000 }), 'hp', 2500), hump(0.5, 0.3)), 0.22, 0.1),
    tick: done(menuTick(), CHIME_LEVEL.tick * 2, 0.004),
    chime: done(menuChime(), CHIME_LEVEL.chime * 2.6, 0.15),
  };
}

/** How each tune goes: tempo, seed, chords (semitone root from C, minor?), melody scale, key shift, feel. */
interface TuneDef { bpm: number; seed: number; prog: [number, boolean][]; scale: number[]; key: number; dark: boolean; calm: boolean; rest: number }
const MAJOR5 = [0, 2, 4, 7, 9], MINOR = [0, 2, 3, 5, 7, 8, 10];
const TUNES: Record<Track, TuneDef> = {
  menu:   { bpm: 104, seed: 3, prog: [[0, false], [-3, true], [5, false], [7, false], [0, false], [-3, true], [2, true], [7, false]], scale: MAJOR5, key: 0, dark: false, calm: true, rest: 0.45 },
  meadow: { bpm: 132, seed: 5, prog: [[0, false], [7, false], [-3, true], [5, false], [0, false], [7, false], [5, false], [7, false]], scale: MAJOR5, key: 0, dark: false, calm: false, rest: 0.3 },
  house:  { bpm: 126, seed: 11, prog: [[0, false], [5, false], [7, false], [0, false], [-3, true], [5, false], [2, true], [7, false]], scale: MAJOR5, key: 2, dark: false, calm: false, rest: 0.28 },
  toys:   { bpm: 138, seed: 13, prog: [[0, false], [-3, true], [5, false], [7, false], [0, false], [4, true], [5, false], [7, false]], scale: [0, 2, 4, 5, 7, 9, 11], key: 5, dark: false, calm: false, rest: 0.22 },
  cellar: { bpm: 112, seed: 17, prog: [[-3, true], [-3, true], [-7, false], [-5, false], [-3, true], [2, true], [-1, false], [-1, false]], scale: MINOR, key: -2, dark: true, calm: false, rest: 0.4 },
  boss:   { bpm: 150, seed: 9, prog: [[-3, true], [-3, true], [5, false], [7, false], [-3, true], [2, true], [4, false], [4, false]], scale: MINOR, key: 0, dark: true, calm: false, rest: 0.3 },
};

/** A looping tune: 8 bars of 4 beats. */
function tune(kind: Track): Buf {
  const T = TUNES[kind];
  const r = rng(T.seed);
  const beat = 60 / T.bpm, bars = 8, len = bars * 4 * beat;
  const out = new Float32Array(Math.ceil(len * SR) + SR);
  const put = (b: Buf, g: number, t: number) => { const o = Math.round(t * SR); for (let i = 0; i < b.length; i++) { const k = (o + i) % (out.length - SR); out[k] += b[i] * g; } };
  const marimba = (f: number, d: number) => amp(mix([fm(d, f, 4, decay(0.04)), 0.6], [osc(d, f), 1], [osc(d, f * 3.9), 0.12]), pluck(0.002, T.dark ? 0.12 : 0.18));
  const bell = (f: number, d: number) => amp(mix([fm(d, f, 3.5, decay(0.3)), 0.5], [osc(d, f * 2), 0.3]), pluck(0.002, 0.35));
  const bassN = (f: number, d: number) => amp(filt(osc(d, f, T.dark ? 'saw' : 'tri'), 'lp', T.dark ? 500 : 600), pluck(0.004, 0.22));
  const stab = (fs: number[], d: number) => amp(filt(mix(...fs.map(f => [osc(d, f, 'sq'), 0.3] as [Buf, number])), 'lp', T.dark ? 1200 : 1800), pluck(0.003, 0.09));
  const kick = amp(osc(0.25, slide(150, 45, 0.04)), decay(0.08));
  const hat = amp(filt(noise(0.05, r), 'hp', 7000), decay(0.012));
  const clap = amp(filt(noise(0.15, r), 'bp', 1500, 1), decay(0.04));
  let last = 7;
  for (let bar = 0; bar < bars; bar++) {
    const [root0, minor] = T.prog[bar], root = root0 + T.key;
    const t0 = bar * 4 * beat;
    const third = minor ? 3 : 4;
    for (let b = 0; b < 4; b++) {
      const t = t0 + b * beat;
      put(bassN(nf(root - 24 + (b % 2 ? 7 : 0)), beat * 0.9), 0.55, t);
      if (!T.calm || b % 2 === 0) put(kick, T.calm ? 0.35 : 0.6, t);
      if (b % 2 === 1 && !T.calm) put(clap, kind === 'cellar' ? 0.18 : 0.3, t);
      if (kind !== 'cellar' || b % 2 === 0) put(stab([nf(root), nf(root + third), nf(root + 7)], beat * 0.4), 0.22, t + beat / 2);
      for (let h = 0; h < 2; h++) put(hat, T.calm ? 0.12 : kind === 'cellar' ? 0.1 : 0.18, t + h * beat / 2);
    }
    // melody: eighth notes on a stepping line, rests now and then
    const S = T.scale;
    for (let e = 0; e < 8; e++) {
      if (r() < T.rest) continue;
      last = Math.max(0, Math.min(S.length * 2 - 1, last + Math.round((r() - 0.5) * 3)));
      const semi = S[last % S.length] + 12 * Math.floor(last / S.length) + (kind === 'boss' ? -3 : 0) + T.key;
      put(kind === 'toys' ? bell(nf(semi + 12), beat * 1.2) : marimba(nf(semi + 12), beat * 0.9), kind === 'toys' ? 0.26 : 0.32, t0 + e * beat / 2);
    }
  }
  const loop = out.subarray(0, out.length - SR);
  return norm(filt(loop, 'hp', 40), 0.7);
}

export class Audio {
  ctx: AudioContext | null = null;
  private bufs: Partial<Record<Sfx, AudioBuffer>> = {};
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private songs = new Map<Track, AudioBuffer>();
  private song: { key: Track; src: AudioBufferSourceNode; g: GainNode } | null = null;
  private want: Track | null = 'menu';
  private last: Partial<Record<Sfx, number>> = {};
  volume = 0.8; musicVolume = 0.6;

  unlock(): void {
    try {
      if (!this.ctx) {
        const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new C();
        this.master = this.ctx.createGain(); this.master.gain.value = this.volume; this.master.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = this.musicVolume * 0.7; this.musicGain.connect(this.ctx.destination);
        const raw = make();
        for (const k of Object.keys(raw) as Sfx[]) this.bufs[k] = this.toBuf(raw[k]);
        // recordings first; any tune without one is made in code afterwards, one at a time
        void this.loadRecorded().then(() => {
          const order = (['menu', 'meadow', 'boss', 'house', 'toys', 'cellar'] as Track[]).filter(k => !this.songs.has(k));
          const next = () => { const k = order.shift(); if (!k) return; if (!this.songs.has(k)) this.songs.set(k, this.toBuf(tune(k))); if (this.want === k && this.song?.key !== k) this.music(k, true); setTimeout(next, 30); };
          setTimeout(next, 30);
        });
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch { /* no sound on this device */ }
  }

  private pending = RECORDED_MUSIC;

  /** Decode the ElevenLabs takes and swap them in; anything that fails keeps its made-in-code sound. */
  private async loadRecorded(): Promise<void> {
    const ctx = this.ctx!;
    await Promise.all(Object.entries(recorded).map(async ([path, u]) => {
      const parts = path.split('/'), dir = parts[parts.length - 2], name = parts[parts.length - 1].replace(/\.mp3$/, '');
      try {
        const bytes = await fetchBytes(u);
        const buf = await new Promise<AudioBuffer>((res, rej) => { const p = ctx.decodeAudioData(bytes, res, rej); if (p && p.catch) p.catch(rej); });
        if (dir === 'sfx') { if (name in this.bufs) this.bufs[name as Sfx] = buf; }
        else if (dir === 'music') {
          const k = name.replace(/^music_/, '') as Track;
          this.songs.set(k, buf);
          if (this.want === k) this.music(k, true);
        }
      } catch { /* keep the made-in-code sound */ }
      if (dir === 'music') this.pending.delete(name.replace(/^music_/, ''));
    }));
    this.pending.clear();
  }

  private toBuf(b: Buf): AudioBuffer { const ab = this.ctx!.createBuffer(1, b.length, SR); ab.copyToChannel(b as Float32Array<ArrayBuffer>, 0); return ab; }

  play(k: Sfx, gain = 1, rate = 1): void {
    const ctx = this.ctx, b = this.bufs[k];
    if (!ctx || !b || !this.master || this.volume <= 0) return;
    const now = ctx.currentTime;
    // the same sound many times in one frame only plays once or twice
    if ((this.last[k] ?? -1) > now - 0.03 && k !== 'tick' && k !== 'chime') return;
    this.last[k] = now;
    const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    const g = ctx.createGain(); g.gain.value = gain;
    s.connect(g); g.connect(this.master); s.start();
  }

  music(k: Track | null, force = false): void {
    this.want = k;
    const ctx = this.ctx; if (!ctx || !this.musicGain) return;
    if (!force && this.song?.key === k) return;
    const now = ctx.currentTime;
    if (this.song) { const old = this.song; old.g.gain.setTargetAtTime(0, now, 0.45); setTimeout(() => { try { old.src.stop(); } catch { /* ignore */ } }, 2600); this.song = null; }
    if (!k) return;
    let b = this.songs.get(k);
    if (!b) {
      if (this.pending.has(k)) return;   // its recording is still being decoded; it starts itself when ready
      b = this.toBuf(tune(k)); this.songs.set(k, b);
    }
    const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
    // skip the few milliseconds of mp3 encoder padding at each end so the loop has no gap
    if (b.numberOfChannels && b.duration > 1) { src.loopStart = 0.03; src.loopEnd = b.duration - 0.03; }
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(1, now + 0.15, 0.55);
    src.connect(g); g.connect(this.musicGain); src.start(0, src.loopStart);
    src.playbackRate.value = this.rate;
    this.song = { key: k, src, g };
  }

  /** Speed the tune up a touch (a boss's later phases, 0.7.0); 1 is normal. */
  private rate = 1;
  musicRate(r: number): void {
    this.rate = r;
    if (this.ctx && this.song) this.song.src.playbackRate.setTargetAtTime(r, this.ctx.currentTime, 0.4);
  }

  setVolumes(sfx: number, music: number): void {
    this.volume = sfx; this.musicVolume = music;
    if (this.master) this.master.gain.value = sfx;
    if (this.musicGain) this.musicGain.gain.value = music * 0.7;
  }
}
