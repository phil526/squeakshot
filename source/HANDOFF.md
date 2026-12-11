# SQUEAKSHOT (working title) — cute mouse wave-survival shooter

Started 11 Dec 2026 for Philip, from an X video of "Rat with a Gun" (genre + look only; nothing copied).
Hero Biscuit the mouse, gummy critters, ten waves per area with a boss on wave 10.

0.2.0 (11 Dec): six areas, played in order (all open; a gold tag marks cleared ones; NEXT button after a win):
Picnic Meadow (Sir Wobblesworth), Front Doorstep (Gnorman the gnome), Kitchen Floor (Baron Von Bundt),
Toy Room (Mister Springles), Bathroom (Admiral Quackers), Basement (King Dustbunny). Philip asked for
"5 more levels ... all around the house" including the front door and the basement.
- Areas: data.ts AREAS (name, critter hp multiplier, music, boss stats + move weights + volley colour + win line).
- World.build(area) in render/world.ts (meadow) and render/house.ts (the five house rooms; 1 unit ~ 7 cm, room
  half-width 56, ceiling 34). Bosses in render/bosses.ts (Sir W still in critters.ts). Tunes per area in audio.ts TUNES.
- Saves: best wave per area 'squeakshot.best' (meadow) / 'squeakshot.best.<key>', last area 'squeakshot.area'.
- Test switch `?area=kitchen` (meadow, doorstep, kitchen, toys, bath, cellar).

- Build: `npm install && npm run build && node scripts/artifact.mjs out/squeakshot-artifact.html` (Claude link page).
- Test switches: `?autostart`, `?god`, `?bot` (runs in circles), `?wave=N` (start at wave N with N-1 random cards), `?test` (fixed 1/30 s steps), `?xbox`, `?arcade`, `?low`.
  `window.__sq` = { game, ui, input, audio, world, renderer, scene, camera }.
- Code: src/game.ts (rules, guns, waves, boss, camera), src/data.ts (all tuning: critters, waves, guns, perks),
  src/render/mouse.ts (procedural hero + animation), src/render/critters.ts (instanced critters + boss model),
  src/render/world.ts + house.ts (the areas; static parts baked into 2 draw calls by toon.bakeStatic), src/render/fx.ts (gold hit stars,
  confetti, puffs, rings, instanced pools), src/render/toon.ts (cel shading, rim light, ink outlines), src/ui.ts + ui.css,
  src/input.ts (keyboard/mouse drag/touch/pad, Edge-on-Xbox keys), src/audio/audio.ts (all sound + 6 tunes made in code).
- Everything is made in code: no bought art, no credits spent. Arcade buttons = the Blender plate/round renders from Powder Panic.
