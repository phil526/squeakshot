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

0.3.0 (11 Dec): ElevenLabs sound. Philip: "Can we use 11 Labs, replace the sound effects and put some background music".
- 21 effects (eleven_text_to_sound_v3, 4 takes each) + 6 tunes (eleven_music_v2_5, ~60 s, checked free of singing with
  Scribe) made in his ElevenLabs flow "Squeakshot sounds and music" (H0xO4N5ZlNhhVFbDbFSs; prompts + all takes there).
- assets/audio/sfx/<name>.mp3 (mono 64k, trimmed + levelled to the made-in-code peak) and assets/audio/music/music_<track>.mp3
  (stereo 96k seamless loops, -16 dBFS). Made by tools/audio/proc.py and mloop.py from the raw takes (see tools/audio/README.md).
- audio.ts decodes them after the first tap (import.meta.glob, data: links read by hand) and swaps them in; the made-in-code
  sounds and tunes stay as the fallback. crumb, tick and chime stay made in code. Page ~4.6 MB of the 16 MB Claude-link cap.

0.4.0 (11 Dec): Philip asked 10 visual ideas, then "Add all 10."
1 Biscuit is a Tripo model: concept sheet made in Nano Banana (art in project files squeakshot/art/gemini), Tripo image-to-3D
  Best Quality in his account (70 credits), cut to 13.7k tris + rigged by tools/blender/rig_biscuit.py (pip bpy, bind_mesh heat
  weights). assets/models/biscuit.glb (no pictures) + biscuit.jpg (colour map), loaded by src/render/tripoMouse.ts and swapped in
  when decoded (game.setHero); every bone is driven in code (run, ears, tail, roll, cheer, recoil, hurt); the popper follows a
  paw vertex. `?codemouse` keeps the made-in-code mouse (render/mouse.ts), which is also the fallback.
2 critters: jelly() material (toon.ts) with candy highlight, blinks, > < ouch eyes, squash on hop/hit, contact shadows.
3 pops: sprinkles, floor splats, hit-stop (freeze-frame) on big kills. 4 per-gun muzzle effects, trails and camera kick.
5 painted floors from Nano Banana in assets/tex (grass, kitchen, planks, bathtiles), made seamless by tools/tex/tileable.py,
  loaded by render/paint.ts; concrete, paving and bricks are still the made-in-code canvases (add a jpg of that name to swap).
6 render/life.ts: light shafts, dust motes, bees, butterflies, leaves, kitchen clock, bath drips + steam, toy-room nightlight.
7+10 render/post.ts: depth blur, grade and vignette per area (GRADES; off with ?low or ?nopost).
8 boss entrances: camera sweep + title card (ui.bossCard). 9 paw prints, roll dust, sparkles.

0.5.0 (11 Dec): Philip asked 10 menu/UI ideas, then "add all 10."
- Title stage (game.ts menuIdle/heroWave): Biscuit twirls the popper, sniffs, looks about, waves when a button is pressed;
  4 critters bounce behind him (game.pets); camera drifts. Logo: letters drop in and jiggle, cork + crumbs (ui.css);
  a painted assets/ui/logo.webp replaces the type logo when present.
- Buttons: Blender renders tools/blender/make_buttons.py -> assets/ui/sq_btn_{candy,cheese,block}.webp (.btn.big = candy,
  default = cheese, .btn.alt = toy block), squash on press.
- HUD: Biscuit's face + cheese health bar with bites, jelly XP bar, bunting per wave + swinging sign, candy popped
  counter, guns in toy crates; hit shake + red edge flash, star bursts on level up, wave/get-ready banners hang on ropes.
- Level up: trading cards (gold = new gun, silver = gun level, purple = perk, green = treat) flip in, foil shine,
  tilt to the pointer; the pick flies into its crate.
- Area picker: storybook cut-away house (HOUSE_SVG in ui.ts, UI.SPOTS), boss portraits as silhouettes until met,
  best-wave stickers, Biscuit token hops to the room, door opens, wipe in.
- Portraits: assets/ui/portraits/*.webp rendered from the game models with ?portraits (render/portrait.ts, window.__portrait).
- Pause = scrapbook: buttons on the left page, critter photos on the right (Game.seen(), localStorage 'squeakshot.seen');
  SCRAPBOOK on the title too. Settings and how-to look hand drawn.
- Win: cheese-wheel podium + confetti; lose: Biscuit sits dazed with stars (Hero.sits); panel on the left with stats
  ticking up and a grade stamp (S/A/B on a win by health left, C/D on a loss by wave).
- Transitions: ui.wipe() mouse-hole iris; music crossfades slower (audio.ts).

- Build: `npm install && npm run build && node scripts/artifact.mjs out/squeakshot-artifact.html` (Claude link page).
- Test switches: `?autostart`, `?god`, `?bot` (runs in circles), `?wave=N` (start at wave N with N-1 random cards), `?test` (fixed 1/30 s steps), `?xbox`, `?arcade`, `?low`, `?nopost`, `?codemouse`, `?portraits`.
  `window.__sq` = { game, ui, input, audio, world, renderer, scene, camera }.
- Code: src/game.ts (rules, guns, waves, boss, camera), src/data.ts (all tuning: critters, waves, guns, perks),
  src/render/mouse.ts (procedural hero + animation), src/render/critters.ts (instanced critters + boss model),
  src/render/world.ts + house.ts (the areas; static parts baked into 2 draw calls by toon.bakeStatic), src/render/fx.ts (gold hit stars,
  confetti, puffs, rings, instanced pools), src/render/toon.ts (cel shading, rim light, ink outlines), src/ui.ts + ui.css,
  src/input.ts (keyboard/mouse drag/touch/pad, Edge-on-Xbox keys), src/audio/audio.ts (ElevenLabs recordings since 0.3.0, made-in-code fallback).
- Art: mostly made in code; Biscuit is a Tripo model and some floors are Nano Banana paintings (0.4.0); sound + music are ElevenLabs (Philip's credits, 0.3.0). Arcade buttons = the Blender plate/round renders from Powder Panic.

## 0.5.1 (11 Dec 2026)
- Painted Gemini logo: assets/ui/logo.webp (title screen picks it up automatically; type logo stays as the fallback). Original art/gemini/03-logo.jpg.
- Painted Gemini floors/walls: assets/tex/concrete.jpg (Basement), paving.jpg (Front Doorstep floor), bricks.jpg (Front Doorstep house wall), made tileable with tools/tex/tileable.py <src> <out> 512 0.12. Originals in art/gemini/tex/.

## 0.6.0 (12 Dec 2026): guns and hits (Philip's "add all of them" to G1-G10)
- G1 src/render/guns.ts makeGun(id): a toy model per gun (paw guns x1.45, shoulder guns x1.2); TripoMouse.setGun(id) swaps it, outlines it, takes its muzzle. game.held = the gun in his paws; another gun that fires takes over after 1.4 s held (holdGun: flip-in swap anim). ?guns=a,b,c gives guns at start (test).
- G2 pose.aimPitch (tips up at tall targets), pose.kick = GunDef.kick recoil; shoulder guns rock him back; rocket/champ shove Biscuit back.
- G3 GunDef.mag/reload, magOf(id,lv) (+25%/level), Gun.ammo/rl; reload twirl (pose.reload); HUD crates show ammo bar + n/m, RELOAD sweep, held crate raised. Fire rate x1.12 to make up for reloads.
- G4 hooks.callout(title, sub, colour): after a card pick, the gun's name in gold (ui .callout).
- G5 hpBg/hpFg instanced bars over hurt critters. G6 ui.dmg(p,n,crit,key): same-critter hits stack for 0.42 s, size grows with log10, K for thousands, crits orange with "!".
- G7 Enemy.spin/spinV/stun (big ones stagger), heavier knockback on small ones; streak pool behind shots. G9 game.poof() cloud clusters (rocket boom has a flash + white shockwave + sprinkles; heavy boss hits, big crits). G10 pickRing = crumb magnet radius.
- G8 new guns: chilli (stream, L5 burn), zap (chain lightning, bolts drawn with boltPool, L5 zaps twice), champ (huge piercing cork, foam splash from L3). Icons in icons.ts.
- Sounds: zap/squirt/champ from ElevenLabs (flow H0xO4N5ZlNhhVFbDbFSs, sessions in tools/audio/sessions.txt, proc.py PICK; `python3 proc.py raw ../../assets/audio/sfx zap,squirt,champ`); reload/swap synth.

## 0.7.0 (12 Dec 2026): boss fights (Philip's "add all of them" to B1-B10)
- Bigger bosses: BossDef.r x1.35, hp x1.15, jelly scale JS = 1.7 (game.ts), grows 6% per phase (bossGrow/bossR). Camera pulls back during a boss (bossCam: dist +2.2, height +1.2); intro sweep widened.
- B8 markings: Tele list (circle or line; lines use r as width) drawn by telePools; fill grows to the moment it goes off, then fire(). RED = boss attack, AMBER = room hazard (also hurts the boss). Lobbed blob landing rings (markerPool). follow = tracks Biscuit until the boss commits (jumpTele, mvTele).
- Moves per area in Game.MOVES [name, weight, min phase]; pickMove() never repeats the last one; startMove(m) sets up teles and state. States: meadow aim/dash (lance, named 'lance' in makeJellyKnight; phase 3 charges twice), phase 2 split = 2 Kid clones (addKid: boss.root.clone, s 0.45, 5% hp each). Doorstep pots (arc drops) and dig/tunnel/under/popup (bossHide: no hits, no targeting, dirt mound). Kitchen tip/rolling/untip (wheel: jelly rot (spin,0,PI/2), offsets from bossTop/bossW; plate named 'plate' hidden; icing puddles slow x0.45) and cherries. Toys bcrouch/bhop x3-4, paim/pout/phold/pback (glove + Helix spring, gloveLen 14), dduck/dshuffle/dwait decoys (Kid decoy, popped by a hit; hitting the real one = FOUND HIM + dizzy). Bath wave (rings, roll through), taim duckling torpedo lanes (shot kind 'duck' via later[] queue), shield (6% hp bubble, hooks.bossShield bar, popped = dizzy). Cellar hoover (pull + tele), storm (hooks.haze overlay + minis), phase 3 burst into 10 minis.
- B7 phases at 2/3 and 1/3 hp (hitBoss -> phaseUp -> 'roar'): callout, cracks (raycast-placed in prepBoss, 3 then 6), red tint, red pupils in phase 3 (own material), steam, audio.musicRate 1.08/1.16, faster and new moves. Boss bar has notches at 1/3 and 2/3.
- B9 tired() after charge, burrow, roll, boing, wave, hoover: bullseye, x2 damage; 4.5% of max hp in the window = dizzy (x1.5, star ring). B10 updateHazards every 7-10 s (minus phase): apple, big pot, hob ring (Zone), toy blocks, bath drain (pull), steam vent line; roomHit() = 3.5% hp + daze + BONK! callout.
- UI: callouts queue 1.7 s apart (max 2 waiting). Tests: ~/sqtest bossmoves.cjs <area>, bossrun.cjs <area> (bot+god beats each in 48-90 game s), bosspreview.cjs.

## 0.8.0 (12 Dec 2026): five wacky weapons (Philip's "Yeah, add all 5")
- New GunIds chicken, spoon, cushion, windup, glass (data.ts GUNS + gunLevelText, icons.ts). Held models in render/guns.ts (chicken launcher, wooden spoon, magnifying glass); flying/floor toys in render/wacky.ts (vertex-coloured merged meshes: chickenGeo, spoonGeo, cushionGeo, windupGeo, truckGeo) drawn as instanced pools.
- Rubber Chicken Launcher (shot kind 'chicken', game.toyShot): hops with gravity, on a hit squawks + feathers and redirects to the nearest unhit critter within 7.5 (pierce = bounces, 3 +1 at L2); off a boss it pops up and drops back onto it (later[] queue). L4 two chickens, L5 chickenEnd feather burst stuns within 2.5 for 0.9 s.
- Boomerang Spoon ('spoon', toyShot): velocity turns by curl (+-1.6 rad/s) for out = range/speed*0.85 s, then steers back to Biscuit at 1.15x and is caught within 0.9; hit lists (hits, kh, bossHit) reset when it turns, so it hits on both legs. L3 bigger, L4 +3 range and 1.25x speed, L5 two spoons curling opposite ways.
- Whoopee Cushions (hold none, updateWacky): mines[] dropped behind Biscuit (max 4, +2 and 1.4x faster at L4), armed after 0.4 s, set off by a critter/kid/grounded boss: pffft() = damage + knockback 7 + Enemy.airV (small ones fly up; Enemy.air/airV added to e.y). L5 stinks[] 2.5 s: critters inside get Enemy.fear (run away from Biscuit, green coughs).
- Wind-up Mouse Squad (hold none): walkers[] waddle (speed 5, 6 at L2) to nearest() from their own spot, mousePop() within reach or after 7 s (radius 1.8, confetti). Max 2/+1 L2/+2 L4 (L4 lets 2 go at once). L5 every 6th release is the cheese truck (truck: true): straight line at 9 for 3.4 s, each critter once x3 damage + knock + air, boss once x4.
- Magnifying Glass (paw, mag = ticks, reload = cool-down): sun{x,z,on,k} spot slides to the target at 6 (9 at L5); each tick in updateGuns burns what is under it (r 0.9, 1.3 at L3) incl. kids/boss; scorches[] every 0.45 m, last 3.5 s, critters steer round them (updateEnemies), L4 they burn (quiet ticks). beam = additive cone from hero.muzzle (or above Biscuit) to sunSpot.
- Sounds: squawk, pffft, whirl, windup, sizzle from ElevenLabs (sessions.txt, PICK in proc.py); synth fallbacks in audio.ts make().
- Tests: ~/sqtest wacky.cjs <prefix> <lv> [area] (all five at a level, counts), wackyshot.cjs <prefix> (close-ups); bossrun.cjs <area> "&guns=chicken,spoon,cushion,windup,glass" beat toys/bath/cellar in 43-51 game s.

## 0.9.0 (15 Dec 2026): aim and shoot (Philip: "I dont want this game to be an auto shooter anymore I want this to be an aim and shoot at enemies gameplay")
- Guns fire only while the trigger is held (game.trigger = input.fire() or ?bot), at game.aimYaw = camYaw + PI (Biscuit always faces it, strafes). aimAt(range, cone) = the critter/kid/boss nearest the aim line (cone 0.04 + 0.1 x assist, plus its size); lock is used if in a gun's range, else freeAim(range) (Tgt.free). The zapper snaps to anything within 0.3 rad; a free zap is a miss bolt. Glass spot goes to the lock or 6.5 ahead; wind-up mice are let go only while shooting, toward the crosshair. Cushions and acorns stay automatic (traps/orbit).
- Aim help (Settings "Aim help", was "Camera follows turns"; autoCam): on controller and touch the camera eases onto a locked critter while aiming/shooting/moving. Mouse gets only the narrow lock cone. Settings "Aim speed" (input.sens 0.6-1.6).
- Input: attachAim (was attachDrag): mouse click = pointer lock + trigger (movementX x 0.0024, jumps over 250 px ignored; losing the lock = pause; lock released whenever input is disabled); without a lock, drag with the button held aims. Fire action J/F (remappable list). Pad: right stick aim (curve ^1.7), RT or X shoot, A/LB/RB/LT roll; Edge-on-Xbox GamepadRightTrigger/GamepadX held as keys. Touch: FIRE button (yellow) holds the trigger and aims when dragged; right-half drag still aims; ROLL moved left of it.
- Camera over the right shoulder (dist 6, h 3.3, shoulder 0.8; boss +2.6/+1.5/+0.4), follows at 20/s. Crosshair div (.cross, pink + tight when locked) on the projected game.aimPoint; hidden during the boss intro (game.introBusy()). threatPool: red arrows at Biscuit's feet toward critters within 9 that are over 0.95 rad off the aim.
- ?bot turns the aim onto the nearest target and holds the trigger, so all the old test scripts still work (bossrun beat meadow 63 s, kitchen 41 s).

## 0.9.1 (16 Dec 2026): harder enemies
Philip: "Make the enemies a little bit harder, increase difficulty at least 20%".
- `HARD` table in src/data.ts multiplies everything: critter hp x1.2, speed x1.12, all damage Biscuit takes x1.2 (applied in `hurt()`), critters per wave x1.15 (same wave time, so they arrive faster), Spitzy fire gap x0.8, boss time between moves x0.85.
- Boss hp raised 20% in AREAS (5820/6900/7980/9120/10200/11580); boss kids and shields scale off it.
- Tune difficulty from that one table from now on.
