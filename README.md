# VANTA

A neon-noir open-world third-person shooter that runs entirely in your browser.
Hand-built with Three.js — no AI-generated assets, no external files, no build
step. Every texture is painted in code, every sound is synthesized live with
WebAudio, and all of the lore is written by hand.

## Play

The game is plain static files. Serve the folder with any static server and
open it in a desktop Chromium/Firefox browser:

```bash
cd vanta-game
python3 -m http.server 8000
# open http://localhost:8000
```

Or with VS Code: install the *Live Server* extension → right-click
`index.html` → *Open with Live Server*.

Three.js r160 is vendored in `vendor/`, so it works fully offline.
Desktop + mouse + keyboard only.

## What's in it

- **An open city** — 8×8 blocks of procedural towers, neon signage, roaming
  traffic, pedestrians, rain, and the 150m Axiom spire at its heart.
- **A 6-mission campaign** with a full story: Kess, an ex-corporate data
  courier with an undelivered record in her skull, takes jobs from the fixer
  Marrow and the netrunner Juno, and pulls the attention of something the
  tower should have left asleep. Mission finale is a boss fight against the
  Warden, a 9-ton enforcement chassis.
- **Combat** — four weapons (pistol / SMG / shotgun / DMR), headshots,
  hitscan tracers, enemies with line-of-sight AI, health regen.
- **Driving** — steal any car (parked or moving), arcade physics, crashes
  that cost you frame and flesh.
- **A street kiosk** — buy weapons, dermal weave, extended mags, ammo and
  medkits with credits earned from kills and missions.
- **8 hidden data shards** that unlock the world's lore, plus an in-game
  codex.
- **Saves** — autosave on every mission, manual save in the pause menu
  (localStorage).

## Controls

| Key | Action |
| --- | --- |
| W A S D | Move |
| Mouse | Look — click the city to lock the pointer |
| LMB / RMB | Fire / aim |
| Shift / Space | Sprint / jump |
| R / 1 2 3 4 | Reload / switch weapons |
| F (hold) | Interact, hack |
| E | Enter / exit vehicle |
| Esc | Pause |

## Project layout

```
index.html          entry point + UI styling
vendor/three.module.js  Three.js r160 (vendored)
src/
  main.js           game loop, input, effects, shop, saves
  world.js          city generation, colliders, rain, landmarks
  player.js         movement, camera, shooting
  npc.js            enemies, civilians, pickups, rockets, the Warden
  vehicles.js       car physics + traffic
  missions.js       the campaign engine and all 6 missions
  lore.js           every line of dialogue, codex and shard text
  ui.js             HUD, minimap, menus, dialogue, shop, codex
  audio.js          WebAudio synthesis (guns, engine, rain, score)
  figures.js        procedural humanoids, guns, cars
  weapons.js        weapon + shop data
  save.js           localStorage persistence
  utils.js          seeded RNG and math helpers
```
