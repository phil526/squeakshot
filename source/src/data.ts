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

/** Difficulty (0.9.1, Philip asked for at least 20% harder): every critter and boss number is multiplied by these. */
export const HARD = {
  hp: 1.2,       // critter health
  speed: 1.12,   // critter move speed
  dmg: 1.2,      // all damage Biscuit takes (critters, spit, bosses, hazards)
  count: 1.15,   // critters per wave (same wave length, so they come faster)
  spit: 0.8,     // Spitzy's time between shots
  bossPace: 0.85, // boss time between moves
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

/** The six areas, played in order: out of the meadow, up to the front door, through the house and down to the basement. */
export type AreaKey = 'meadow' | 'doorstep' | 'kitchen' | 'toys' | 'bath' | 'cellar';
export type Track = 'menu' | 'meadow' | 'house' | 'toys' | 'cellar' | 'boss';
export interface BossDef {
  name: string; title: string; hp: number; r: number;
  /** what its volleys are made of (colour), and how often it picks each move after a chase */
  blob: number; jump: number; spit: number; call: number;
  beaten: string;
}
export interface AreaDef { key: AreaKey; name: string; blurb: string; safe: string; hp: number; music: Track; boss: BossDef; colour: string }
export const AREAS: AreaDef[] = [
  { key: 'meadow', name: 'Picnic Meadow', blurb: 'A sunny picnic overrun by gummy critters.', safe: 'THE MEADOW IS SAFE', hp: 1, music: 'meadow', colour: '#74c94a',
    boss: { name: 'SIR WOBBLESWORTH', title: 'THE JELLY KNIGHT', hp: 5820, r: 3.2, blob: 0xff5a7a, jump: 0.45, spit: 0.35, call: 0.2, beaten: 'SIR WOBBLESWORTH IS JELLY ON A PLATE' } },
  { key: 'doorstep', name: 'Front Doorstep', blurb: 'The critters fled up the garden path to the front door.', safe: 'THE DOORSTEP IS SAFE', hp: 1.1, music: 'house', colour: '#e8a25c',
    boss: { name: 'GNORMAN', title: 'THE GRUMPY GARDEN GNOME', hp: 6900, r: 3.1, blob: 0x8a5a34, jump: 0.55, spit: 0.3, call: 0.15, beaten: 'GNORMAN IS BACK ON HIS TOADSTOOL' } },
  { key: 'kitchen', name: 'Kitchen Floor', blurb: 'Under the table, between the crumbs and the cereal.', safe: 'THE KITCHEN IS SAFE', hp: 1.2, music: 'house', colour: '#4fc1b0',
    boss: { name: 'BARON VON BUNDT', title: 'THE CAKE THAT WOULD NOT SET', hp: 7980, r: 3.5, blob: 0xfff1c8, jump: 0.35, spit: 0.45, call: 0.2, beaten: 'BARON VON BUNDT IS JUST DESSERT' } },
  { key: 'toys', name: 'Toy Room', blurb: 'Building blocks, crayons and a rug the size of a field.', safe: 'THE TOY ROOM IS SAFE', hp: 1.3, music: 'toys', colour: '#8f7cff',
    boss: { name: 'MISTER SPRINGLES', title: 'THE JACK IN THE BOX', hp: 9120, r: 3.1, blob: 0x6aa8ff, jump: 0.65, spit: 0.2, call: 0.15, beaten: 'MISTER SPRINGLES IS BACK IN HIS BOX' } },
  { key: 'bath', name: 'Bathroom', blurb: 'Slippery tiles, soap bars and a sea of bubbles.', safe: 'THE BATHROOM IS SAFE', hp: 1.4, music: 'toys', colour: '#7fd6f2',
    boss: { name: 'ADMIRAL QUACKERS', title: 'CAPTAIN OF THE TUB', hp: 10200, r: 3.4, blob: 0xc8f0ff, jump: 0.3, spit: 0.5, call: 0.2, beaten: 'ADMIRAL QUACKERS HAS SUNK' } },
  { key: 'cellar', name: 'Basement', blurb: 'Down the stairs, where the gummy king hides.', safe: 'THE WHOLE HOUSE IS SAFE', hp: 1.5, music: 'cellar', colour: '#6c6488',
    boss: { name: 'KING DUSTBUNNY', title: 'LORD OF THE CELLAR', hp: 11580, r: 3.5, blob: 0x9a94a6, jump: 0.35, spit: 0.3, call: 0.35, beaten: 'KING DUSTBUNNY HAS BEEN HOOVERED UP' } },
];
export const areaIndex = (k: AreaKey) => AREAS.findIndex(a => a.key === k);

export type GunId = 'cork' | 'pea' | 'seed' | 'bubble' | 'rocket' | 'acorn' | 'chilli' | 'zap' | 'champ' | 'chicken' | 'spoon' | 'cushion' | 'windup' | 'glass';
/** mag = shots before a reload, reload = seconds; kick = how hard it shoves (recoil, camera); hold = how Biscuit carries it (0.6.0) */
export interface GunDef { name: string; blurb: string; rate: number; dmg: number; speed: number; range: number; colour: string; mag: number; reload: number; kick: number; hold: 'paw' | 'shoulder' | 'none' }
export const GUNS: Record<GunId, GunDef> = {
  cork:   { name: 'Cork Popper',   blurb: 'Pops a cork wherever you aim.',          rate: 2.4, dmg: 11, speed: 26, range: 17, colour: '#ffc53d', mag: 8,  reload: 0.6, kick: 1,    hold: 'paw' },
  pea:    { name: 'Pea Shooter',   blurb: 'A rapid stream of springy peas.',               rate: 8,   dmg: 3.6, speed: 30, range: 15, colour: '#7bd45a', mag: 48, reload: 0.8, kick: 0.35, hold: 'paw' },
  seed:   { name: 'Seed Scatter',  blurb: 'A close-range spray of five sunflower seeds.',  rate: 1.2, dmg: 6,  speed: 22, range: 9,  colour: '#b07a48', mag: 5,  reload: 0.7, kick: 1.3,  hold: 'paw' },
  bubble: { name: 'Bubble Wand',   blurb: 'Big slow bubbles that burst through critters.', rate: 1.3, dmg: 9,  speed: 11, range: 16, colour: '#8fd8ff', mag: 6,  reload: 0.7, kick: 0.5,  hold: 'paw' },
  rocket: { name: 'Fizz Rocket',   blurb: 'A sherbet rocket that goes off with a BOOM.',   rate: 0.7, dmg: 30, speed: 16, range: 20, colour: '#ff6b6b', mag: 3,  reload: 0.9, kick: 2,    hold: 'shoulder' },
  acorn:  { name: 'Acorn Orbit',   blurb: 'Acorns whirl round you and bonk what they touch.', rate: 0, dmg: 9, speed: 0, range: 2.2, colour: '#c98a3c', mag: 0, reload: 0, kick: 0, hold: 'none' },
  chilli: { name: 'Chilli Squirter', blurb: 'Sprays a short stream of fiery chilli sauce.', rate: 11, dmg: 1.7, speed: 13, range: 6.5, colour: '#ff5a2a', mag: 44, reload: 0.9, kick: 0.25, hold: 'paw' },
  zap:    { name: 'Static Zapper', blurb: 'A crackle of static that jumps from critter to critter.', rate: 1.4, dmg: 10, speed: 0, range: 12, colour: '#ffd84a', mag: 8, reload: 0.8, kick: 0.8, hold: 'paw' },
  champ:  { name: 'Champagne Cannon', blurb: 'One huge cork that smashes through a whole line.', rate: 0.5, dmg: 55, speed: 34, range: 26, colour: '#f2d27a', mag: 2, reload: 1.1, kick: 2.6, hold: 'shoulder' },
  // 0.8.0: the wacky five
  chicken: { name: 'Rubber Chicken Launcher', blurb: 'Squawking rubber chickens that bounce from critter to critter.', rate: 1.1, dmg: 12, speed: 18, range: 15, colour: '#ffd23a', mag: 6, reload: 0.8, kick: 0.7, hold: 'paw' },
  spoon:   { name: 'Boomerang Spoon', blurb: 'A wooden spoon that curves out and comes back, hitting both ways.', rate: 0.9, dmg: 14, speed: 15, range: 10, colour: '#d9a36a', mag: 4, reload: 0.6, kick: 0.5, hold: 'paw' },
  cushion: { name: 'Whoopee Cushions', blurb: 'Drops cushions behind you. Critters that step on one go flying.', rate: 0.8, dmg: 26, speed: 0, range: 2.6, colour: '#ff7ab0', mag: 0, reload: 0, kick: 0, hold: 'none' },
  windup:  { name: 'Wind-up Mouse Squad', blurb: 'Clockwork mice waddle off, grab a critter and go POP.', rate: 0.7, dmg: 22, speed: 5, range: 14, colour: '#c8ccd6', mag: 0, reload: 0, kick: 0, hold: 'none' },
  glass:   { name: 'Magnifying Glass', blurb: 'A sunbeam that sweeps across the floor and burns a line.', rate: 7, dmg: 3.2, speed: 0, range: 11, colour: '#ffe27a', mag: 21, reload: 1.2, kick: 0.1, hold: 'paw' },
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

/** Shots in a full magazine at a gun's level (+25% a level after the first). */
export const magOf = (id: GunId, lv: number): number => Math.round(GUNS[id].mag * (1 + (lv - 1) * 0.25));

/** What a gun's level adds, shown on its card. */
export function gunLevelText(id: GunId, lv: number): string {
  const t: Record<GunId, string[]> = {
    cork:   ['', '+30% damage', 'Pops two corks', '+30% fire rate', 'Pops three corks'],
    pea:    ['', '+25% fire rate', '+30% damage', 'Two streams', '+30% damage'],
    seed:   ['', '+2 seeds', '+30% damage', '+2 seeds, longer reach', '+40% damage'],
    bubble: ['', 'Bubbles go through 2 more', '+30% damage, bigger', 'Two bubbles', 'Bubbles go through 3 more'],
    rocket: ['', '+30% blast size', '+40% damage', 'Two rockets', '+40% blast size'],
    acorn:  ['', '+1 acorn', '+30% damage', '+1 acorn, faster spin', '+1 acorn, wider'],
    chilli: ['', '+30% damage', 'Wider spray', '+25% reach', 'Leaves critters burning'],
    zap:    ['', '+1 jump', '+30% damage', '+2 jumps', 'Zaps twice'],
    champ:  ['', '+30% damage', 'Foam splash where it lands', 'Two corks', '+40% damage, bigger splash'],
    chicken: ['', '+1 bounce', '+30% damage', 'Two chickens', 'Feather burst on the last bounce'],
    spoon:   ['', '+30% damage', 'Bigger spoon', 'Flies further and faster', 'Two spoons that cross over'],
    cushion: ['', 'Bigger PFFT', '+30% damage', 'Drops faster, 2 more out at once', 'The stink cloud lingers and scares critters'],
    windup:  ['', '+1 mouse out at once, faster', '+30% damage', 'Two mice at a time', 'Sometimes sends a giant cheese truck'],
    glass:   ['', '+30% damage', 'Wider beam', 'The scorch trail burns', '+40% damage, sweeps faster'],
  };
  return t[id][lv - 1] ?? '';
}
