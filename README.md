# WOBBLEHOOK

**Grapple. Swing. Splat.** A physics grappling-hook arena shooter starring very wobbly jelly people, built for
[CrazyGames](https://www.crazygames.com) with the CrazyGames HTML5 SDK v3.

It is an original game in the grapple-shooter genre. There are no external assets: every texture, model and
sound is generated in code at load time. The upload zip is about 280 KB.

## Play

```bash
npm install
npm run dev        # http://localhost:5173
```

The game drops you straight into a live match. Bots are already fighting when loading finishes, and your
first click starts the clock. Menus only appear when you leave gameplay: press Esc, lose focus, or reach the
end of a match.

| Action | Key |
| --- | --- |
| Shoot | Left mouse |
| Grapple (hold) | Right mouse / E |
| Reel in | Shift |
| Jump · double jump · fling off the rope | Space |
| Slide | Ctrl / C |
| Aim / scope | Z / Alt |
| Reload · swap · weapon slots | R · Q or wheel · 1 / 2 |
| Slap (melee) · grenade | F or middle mouse · G |
| First / third person | V |
| Scoreboard | Tab |
| Pause | Esc / P |

Touch devices get a virtual stick and buttons automatically.

## Features

- **Grapple movement:** a momentum-preserving rope with reel-in, swing assist, flinging and aim assist
  toward anchors. Hooking an enemy yanks them toward you. Movement also has slides, coyote time, double
  jump and rocket jumps.
- **Weapons:** 9 guns: pistol, SMG, rifle, shotgun, sniper, rocket launcher, minigun,
  rail gun and grenade launcher. They have recoil springs, spread bloom, headshots, damage falloff, pierce,
  projectile physics and knockback. Ejected shells and animated mags, slides, pumps and bolts appear in a
  first-person viewmodel. You also get thrown grenades, a slap melee and explosive barrels that chain-react.
- **Jelly characters:** soft-body springs (squash, lean, jiggle, hit wobble) on a glossy subsurface jelly
  material. Characters have googly eyes, hats, sneakers and a grapple gauntlet, and burst into goo chunks
  and bouncing eyeballs when splatted.
- **Rendering:**
  - lighting: physically based materials, image-based lighting from the sky dome, height fog with sun
    in-scattering, soft shadows
  - post-processing: ambient occlusion (GTAO), bloom, ACES tone mapping and a colour grade with speed lines,
    damage vignette and chromatic aberration
  - performance: dynamic resolution and four quality presets, auto-detected and auto-downgraded
- **Three arenas:**
  - Skyline: golden-hour rooftops, a tower crane, skybridges and a blimp
  - Dockyard: gantry cranes, a cargo ship, container canyons and a lighthouse
  - Sky Ruins: floating temple islands, rope bridges, a waterfall and a sea of clouds
- **Modes:** Wobble Royale (free-for-all), Team Jelly (4 vs 4) and Rocket Party. Bots come in three skill
  levels; they swing on grapple plans, lead their shots, yank, slap and throw grenades.
- **Progression:**
  - XP and levels, coins and a cosmetic locker (colours, hats, eyes, rope colours)
  - three daily challenges
  - 15+ medals: headshot, YEETED!, swing kill, multi-kills, streaks, revenge, shutdown and more
  - an end-of-match results screen with a rewarded ad that doubles your coins

## CrazyGames SDK integration

All SDK calls live in `src/game/sdk.js`. Every call is defensive, so the game runs identically without the
SDK (locally or on other portals).

| SDK feature | When it is used |
| --- | --- |
| `SDK.init()` | At boot, with a 6 s timeout so a blocked SDK never stalls loading |
| `game.loadingStart` / `loadingStop` | Around asset generation |
| `game.gameplayStart` / `gameplayStop` | When a match starts or resumes, and on pause, results or ads |
| `game.happytime` | On a match win |
| `ad.requestAd('midgame')` | Between matches, spaced at least 90 s apart |
| `ad.requestAd('rewarded')` | "Double coins" on the results screen |
| `ad.hasAdblock` | Checked at boot |
| `data.getItem` / `setItem` | Save game, with a `localStorage` fallback |
| `game.settings.muteAudio` and the settings listener | Mutes all audio |

Audio is muted and gameplay stopped while an ad plays, then restored afterwards. Before submitting, check the
build with the CrazyGames SDK QA tool in the developer portal.

## Build & upload

```bash
npm run package    # vite build + release/wobblehook-crazygames.zip
```

Upload `release/wobblehook-crazygames.zip` in the CrazyGames developer portal. The build uses relative paths
(`base: './'`), so it works from any folder.

## Project layout

```
src/
  main.js              boot + loading screen
  styles.css           HUD / menus / loading / touch UI
  engine/              renderer + post FX, sky & fog, procedural textures, BVH physics,
                       synthesized audio, input (mouse lock + touch), particle systems
  game/
    game.js            orchestration: match flow, frame loop, pause/lock, rewards, locker
    fighter.js         movement, grapple, weapons simulation (shared by player and bots)
    player.js          camera, input mapping, screen shake, audio listener
    viewmodel.js       first-person hands + weapon animation
    bot.js             AI: perception, goals, grapple traversal, aiming
    character.js       jelly character model + soft-body animation
    weapons.js         weapon stats + procedural gun models + HUD icons
    combat.js          hitscan, projectiles, explosions
    effects.js         muzzle flashes, tracers, impacts, goo, decals, explosions
    pickups.js         weapon pads, health/armor/power-ups, explosive barrels
    hud.js, menu.js    DOM UI
    match.js           modes, scoring, medals
    progression.js     XP, coins, unlocks, challenges, settings (saved)
    sdk.js             CrazyGames SDK v3 wrapper
    maps/              Skyline, Dockyard, Sky Ruins
```
