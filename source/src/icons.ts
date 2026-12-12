// Small drawn icons for the guns and perks (inline SVG, so they look the same on every device, Xbox included).

const S = (body: string) => `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><g stroke="#3a2418" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;

export const ICONS: Record<string, string> = {
  cork: S('<rect x="8" y="22" width="30" height="20" rx="10" fill="#ffc53d"/><rect x="34" y="25" width="18" height="14" rx="3" fill="#2fb5a8"/><rect x="50" y="27" width="8" height="10" rx="2" fill="#d9a36a"/><path d="M18 42 l-3 12 h8 l2-12" fill="#e8453c"/>'),
  pea: S('<circle cx="18" cy="38" r="9" fill="#7bd45a"/><circle cx="34" cy="28" r="9" fill="#8fe06a"/><circle cx="50" cy="18" r="9" fill="#7bd45a"/>'),
  seed: S('<path d="M14 40 q8-18 16 0 q-8 10-16 0z" fill="#b07a48"/><path d="M34 30 q8-18 16 0 q-8 10-16 0z" fill="#8a5a34"/><path d="M26 52 q8-18 16 0 q-8 10-16 0z" fill="#b07a48"/>'),
  bubble: S('<circle cx="26" cy="34" r="16" fill="#aee6ff"/><circle cx="46" cy="20" r="9" fill="#cdf0ff"/><path d="M18 28 q4-6 10-6" stroke="#fff" fill="none"/>'),
  rocket: S('<path d="M10 54 l10-4 26-26 q8-8 8-16 q-8 0-16 8 l-26 26z" fill="#ff6b6b"/><path d="M38 16 l10 10" stroke="#fff"/><path d="M14 40 l-6 2 4 8 8 4 2-6" fill="#ffc83d"/>'),
  acorn: S('<path d="M14 26 q18-16 36 0 z" fill="#8a5428"/><path d="M16 26 q0 26 16 30 q16-4 16-30z" fill="#c98a3c"/><path d="M32 10 v6" />'),
  chilli: S('<path d="M12 46 q4-26 28-30 q8 0 10 6 q-2 6-10 6 q-14 2-20 20 q-4 6-8-2z" fill="#ff4a2a"/><path d="M44 16 q4-8 10-8" stroke="#3a2418" fill="none"/><path d="M46 14 q6 0 6 6" fill="#7bd45a"/><path d="M20 40 q2-10 12-14" stroke="#ffb08a" fill="none"/>'),
  zap: S('<path d="M36 6 l-20 30 h14 l-6 22 l24-32 h-14 l8-20z" fill="#ffd84a"/><circle cx="50" cy="44" r="4" fill="#8fe8ff"/><circle cx="12" cy="18" r="3" fill="#8fe8ff"/>'),
  chicken: S('<path d="M14 40 q0-16 16-18 q4-12 12-10 q8 2 6 10 l8 2 -8 4 q2 16-14 22 q-18 2-20-10z" fill="#ffd23a"/><path d="M40 12 q2-6 6-4 q0 4-2 6" fill="#e8322e"/><circle cx="44" cy="18" r="2" fill="#3a2418"/><path d="M54 24 l6 2 -6 2" fill="#ff8a2a"/>'),
  spoon: S('<ellipse cx="44" cy="18" rx="12" ry="9" transform="rotate(-40 44 18)" fill="#d9a36a"/><path d="M36 26 l-24 26" stroke-width="7" stroke="#3a2418"/><path d="M36 26 l-24 26" stroke-width="3.5" stroke="#d9a36a"/><path d="M10 14 q6-8 14-6" stroke="#fff" fill="none"/>'),
  cushion: S('<path d="M10 40 q0-22 24-22 q22 0 22 20 q0 14-22 14 q-24 0-24-12z" fill="#ff7ab0"/><path d="M50 46 l8 8 q2 2-1 4 l-9-6z" fill="#ff7ab0"/><path d="M20 32 q4-4 10-4" stroke="#ffd0e4" fill="none"/>'),
  windup: S('<path d="M10 46 q2-18 22-18 q18 0 22 14 l4 4 -4 2 q-6 6-22 6 q-20 0-22-8z" fill="#c8ccd6"/><circle cx="20" cy="28" r="6" fill="#ffc6d4"/><circle cx="46" cy="40" r="2.5" fill="#3a2418"/><path d="M32 28 v-10 M24 14 h16 M24 14 q-6 0-6 4 M40 14 q6 0 6 4" stroke="#ffc83d" stroke-width="4" fill="none"/>'),
  glass: S('<circle cx="26" cy="26" r="16" fill="#cdeeff"/><circle cx="26" cy="26" r="16" fill="none" stroke="#e8b83a" stroke-width="5"/><path d="M38 38 l16 16" stroke-width="8" stroke="#8a5a34"/><path d="M18 20 q4-6 10-6" stroke="#fff" fill="none"/>'),
  champ: S('<path d="M22 58 h20 v-30 q0-8-6-12 v-8 h-8 v8 q-6 4-6 12z" fill="#2f7a4a"/><rect x="27" y="4" width="10" height="9" rx="2" fill="#f2c84a"/><rect x="22" y="34" width="20" height="12" rx="2" fill="#fff4dc"/><circle cx="48" cy="10" r="3" fill="#fff"/><circle cx="54" cy="18" r="2" fill="#fff"/>'),
  paws: S('<ellipse cx="32" cy="40" rx="13" ry="11" fill="#f5a8b4"/><circle cx="16" cy="24" r="6" fill="#f5a8b4"/><circle cx="27" cy="16" r="6" fill="#f5a8b4"/><circle cx="38" cy="16" r="6" fill="#f5a8b4"/><circle cx="49" cy="24" r="6" fill="#f5a8b4"/>'),
  cheese: S('<path d="M8 46 l46-28 v28z" fill="#ffd04a"/><path d="M8 46 v8 h46 v-8" fill="#ffc22e"/><circle cx="40" cy="38" r="4" fill="#e0a828"/><circle cx="28" cy="44" r="3" fill="#e0a828"/>'),
  whiskers: S('<circle cx="32" cy="34" r="8" fill="#f2789a"/><path d="M24 30 L6 22 M24 34 L4 34 M24 38 L6 46 M40 30 L58 22 M40 34 L60 34 M40 38 L58 46" fill="none"/>'),
  teeth: S('<path d="M14 14 h36 v24 q0 14-8 14 q-4 0-6-10 h-8 q-2 10-6 10 q-8 0-8-14z" fill="#fff"/><path d="M32 14 v20" />'),
  quick: S('<path d="M36 6 L12 36 h16 l-6 22 26-32 h-16z" fill="#ffc83d"/>'),
  snack: S('<path d="M32 58 q-22-14-16-34 q16-6 32 0 q6 20-16 34z" fill="#f2364e"/><path d="M20 22 q12-14 24 0 q-12 4-24 0z" fill="#5cbf3a"/><circle cx="26" cy="34" r="1.5" fill="#fff" stroke="none"/><circle cx="36" cy="40" r="1.5" fill="#fff" stroke="none"/><circle cx="30" cy="46" r="1.5" fill="#fff" stroke="none"/>'),
  heart: S('<path d="M32 54 q-26-16-24-32 q4-12 16-10 q6 2 8 8 q2-6 8-8 q12-2 16 10 q2 16-24 32z" fill="#ff5a7a"/>'),
  // the six areas
  meadow: S('<path d="M8 50 h48" fill="none"/><rect x="28" y="30" width="8" height="20" fill="#8a5a34"/><circle cx="32" cy="24" r="16" fill="#5cbf3a"/><circle cx="14" cy="46" r="4" fill="#ffffff"/><circle cx="50" cy="46" r="4" fill="#ff8fb8"/>'),
  doorstep: S('<rect x="16" y="6" width="32" height="50" rx="3" fill="#ffffff"/><rect x="20" y="12" width="24" height="44" fill="#2f8f8a"/><rect x="26" y="30" width="12" height="3" fill="#d8a83a"/><circle cx="39" cy="38" r="2.5" fill="#d8a83a"/><rect x="8" y="54" width="48" height="6" fill="#d8d2c8"/>'),
  kitchen: S('<path d="M14 26 h30 v16 a12 12 0 0 1 -12 12 h-6 a12 12 0 0 1 -12 -12z" fill="#4f8fe0"/><path d="M44 30 a7 7 0 0 1 0 14" fill="none"/><path d="M22 18 q3-6 0-12 M32 18 q3-6 0-12" fill="none"/>'),
  toys: S('<rect x="8" y="30" width="24" height="24" rx="3" fill="#e8453c"/><rect x="32" y="30" width="24" height="24" rx="3" fill="#4f8fe0"/><rect x="20" y="6" width="24" height="24" rx="3" fill="#ffc83d"/><circle cx="20" cy="42" r="5" fill="none" stroke="#fff"/><circle cx="44" cy="42" r="5" fill="none" stroke="#fff"/><circle cx="32" cy="18" r="5" fill="none" stroke="#fff"/>'),
  bath: S('<ellipse cx="30" cy="42" rx="22" ry="13" fill="#ffd23f"/><circle cx="40" cy="22" r="11" fill="#ffd23f"/><path d="M50 22 l10 2 -10 4z" fill="#ff9a2a"/><circle cx="42" cy="19" r="2.5" fill="#3a2418" stroke="none"/>'),
  cellar: S('<path d="M32 4 v10" fill="none"/><path d="M22 28 a10 10 0 1 1 20 0 q0 8 -5 12 h-10 q-5-4 -5-12z" fill="#fff0b0"/><rect x="26" y="40" width="12" height="7" fill="#8a8a9a"/><path d="M10 54 h44 M14 60 h36" fill="none"/>'),
};
