# Hemovore

**[Play it in your browser](https://joshmar.github.io/Hemovore/)**

A top-down survival game about a blood virus, written in [Blood](https://github.com/anomalyco/blood).
Everything that is game logic lives in Blood and is compiled to WebAssembly: movement, the immune
system's AI, spawning and waves, collisions, feeding, leveling, mutations and abilities.
The browser (`web/game.js`) only forwards input and draws the list of shapes Blood hands it.

## Play

- Online: **https://joshmar.github.io/Hemovore/** (rebuilt and deployed from `main` by `.github/workflows/pages.yml`)
- Double-click `dist/hemovore.html` (after `./build.ps1`), or
- serve `web/` over http (`python -m http.server 8765 --directory web`) and open http://localhost:8765

WASD/arrows to swim. Spores fire automatically at the nearest immune cell; press F or right-click
to switch to manual aim (spores fire at your mouse). Eat red cells and blood drops to level up and
pick mutations (1/2/3). Q = Hemorrhage Burst, Space = Cytokine Dash, E = Clone Swarm (once mutated).
Esc/P opens the pause menu; M/N mute music and sound effects.

The main menu has **Strains** (unlockable cosmetic virus skins), **High scores** (top 10 runs plus
lifetime stats) and **Settings** (music and sound volume, default aim, reset progress). Progress is
saved in the browser's localStorage, so it is kept per browser.

| Strain | Unlocked by |
|---|---|
| Hemovore | Default |
| Crimson Phage | Survive 3 minutes in one run |
| Prion Coil | Reach level 10 in one run |
| Plague Bloom | Eat 500 red blood cells in total |
| Filament | Destroy 1,000 immune cells in total |
| Void Strain | Defeat a Natural Killer cell |
| Gilded Capsid | Score 15,000 points in one run |
| Prismatic Mutant | Survive 10 minutes in one run |

## Build

```powershell
./build.ps1
```

This runs `blood test`, builds `web/virus.wasm` (`wasm32-unknown-unknown` cdylib) and inlines it into
`dist/hemovore.html`. It needs Blood 0.0.28+ and LLVM (clang + wasm-ld) on PATH.

## Layout

| File | What |
|---|---|
| `game.blood` | The whole simulation: `Game`, `step`, enemies, mutations, the draw list |
| `main.blood` | `@export` wasm surface (`game_new/step/choose/draw/hud/free`) and tests |
| `web/game.js` | Canvas renderer, menus, HUD and input |
| `web/save.js` | Settings, high scores, stats and unlocks (localStorage) |
| `web/skins.js` | The unlockable strains and how each is drawn |
| `web/audio.js` | Synthesised sound effects and generative music (Web Audio, no sample files) |
| `tools/balance_bot.mjs` | Headless bot that plays the wasm in Node, to check difficulty |
