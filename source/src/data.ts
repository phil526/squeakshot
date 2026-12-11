// What every critter, gun and power-up is. Numbers are the tuning: change them here.

export type Kind = 'gummy' | 'buzz' | 'chomper' | 'spitter' | 'bruiser' | 'mini';

export interface KindDef { name: string; hp: number; speed: number; r: number; dmg: number; xp: number; fly?: number; colour: number }
export const KINDS: Record<Kind, KindDef> = {
  gummy:   { name: 'Gumdrop',   hp: 18,  speed: 3.3, r: 0.5,  dmg: 8,  xp: 1, colour: 0xff8fb8 },
  buzz:    { name: 'Buzzlet',   hp: 12,  speed: 4.8, r: 0.45, dmg: 6,  xp: 1, fly: 1.1, colour: 0xffd45c },
  chomper: { name: 'Chomper',   hp: 48,  speed: 2.7, r: 0.62, dmg: 12, xp: 3, colour: 0x7ddb8a },
  spitter: { name: 'Spitzy',    hp: 30,  speed: 3.0, r: 0.5,  dmg: 8,  xp: 2, colour: 0xffa55c },
  bruiser: { name: 'Big Grape', hp: 260, speed: 2.1, r: 1.1,  dmg: 20, xp: 12, colour: 0x9c7be8 },
  mini:    { name: 'Wobblet',   hp: 14,  speed: 3.8, r: 0.36, dmg: 6,  xp: 1, colour: 0xff5a7a },
};

/** Waves 1-9: how many of each kind come over the wave's spawn time; wave 10 is the boss. */
export const WAVES: { time: number; mix: Partial<Record<Kind, number>> }[] = [
  { time: 22, mix: { gummy: 22 } },
  { time: 24, mix: { gummy: 26, buzz: 10 } },
  { time: 26, mix: { gummy: 26, buzz: 14, chomper: 6 } },
  { time: 26, mix: { gummy: 24, buzz: 12, chomper: 8, spitter: 6 } },
  { time: 28, mix: { gummy: 30, buzz: 18, chomper: 10, spitter: 6, bruiser: 1 } },
  { time: 28, mix: { gummy: 34, buzz: 20, chomper: 12, spitter: 10, bruiser: 1 } },
  { time: 30, mix: { gummy: 40, buzz: 26, chomper: 14, spitter: 10, bruiser: 2 } },
  { time: 30, mix: { gummy: 46, buzz: 30, chomper: 18, spitter: 14, bruiser: 3 } },
  { time: 32, mix: { gummy: 60, buzz: 36, chomper: 20, spitter: 14, bruiser: 4 } },
];
export const BOSS_WAVE = WAVES.length + 1;
export const BOSS = { name: 'SIR WOBBLESWORTH', title: 'THE JELLY KNIGHT', hp: 4200, r: 2.4 };

export type GunId = 'cork' | 'pea' | 'seed' | 'bubble' | 'rocket' | 'acorn';
export interface GunDef { name: string; blurb: string; rate: number; dmg: number; speed: number; range: number; colour: string }
export const GUNS: Record<GunId, GunDef> = {
  cork:   { name: 'Cork Popper',   blurb: 'Pops a cork at the nearest critter.',          rate: 2.4, dmg: 11, speed: 26, range: 17, colour: '#ffc53d' },
  pea:    { name: 'Pea Shooter',   blurb: 'A rapid stream of springy peas.',               rate: 8,   dmg: 3.6, speed: 30, range: 15, colour: '#7bd45a' },
  seed:   { name: 'Seed Scatter',  blurb: 'A close-range spray of five sunflower seeds.',  rate: 1.2, dmg: 6,  speed: 22, range: 9,  colour: '#b07a48' },
  bubble: { name: 'Bubble Wand',   blurb: 'Big slow bubbles that burst through critters.', rate: 1.3, dmg: 9,  speed: 11, range: 16, colour: '#8fd8ff' },
  rocket: { name: 'Fizz Rocket',   blurb: 'A sherbet rocket that goes off with a BOOM.',   rate: 0.7, dmg: 30, speed: 16, range: 20, colour: '#ff6b6b' },
  acorn:  { name: 'Acorn Orbit',   blurb: 'Acorns whirl round you and bonk what they touch.', rate: 0, dmg: 9, speed: 0, range: 2.2, colour: '#c98a3c' },
};
export const MAX_GUNS = 6;
export const MAX_GUN_LV = 5;

export type PerkId = 'paws' | 'cheese' | 'whiskers' | 'teeth' | 'quick' | 'snack';
export const PERKS: Record<PerkId, { name: string; blurb: string; max: number }> = {
  paws:     { name: 'Swift Paws',    blurb: 'Run 12% faster.',                     max: 5 },
  cheese:   { name: 'Big Cheese',    blurb: '+25 max health, and heal 25.',        max: 5 },
  whiskers: { name: 'Whisker Sense', blurb: 'Pick up crumbs from 40% further away.', max: 4 },
  teeth:    { name: 'Sharp Teeth',   blurb: 'Every gun hits 15% harder.',           max: 5 },
  quick:    { name: 'Quick Fingers', blurb: 'Every gun fires 12% faster.',          max: 5 },
  snack:    { name: 'Picnic Snack',  blurb: 'Heal 40 health.',                     max: 99 },
};

/** What a gun's level adds, shown on its card. */
export function gunLevelText(id: GunId, lv: number): string {
  const t: Record<GunId, string[]> = {
    cork:   ['', '+30% damage', 'Pops two corks', '+30% fire rate', 'Pops three corks'],
    pea:    ['', '+25% fire rate', '+30% damage', 'Two streams', '+30% damage'],
    seed:   ['', '+2 seeds', '+30% damage', '+2 seeds, longer reach', '+40% damage'],
    bubble: ['', 'Bubbles go through 2 more', '+30% damage, bigger', 'Two bubbles', 'Bubbles go through 3 more'],
    rocket: ['', '+30% blast size', '+40% damage', 'Two rockets', '+40% blast size'],
    acorn:  ['', '+1 acorn', '+30% damage', '+1 acorn, faster spin', '+1 acorn, wider'],
  };
  return t[id][lv - 1] ?? '';
}
