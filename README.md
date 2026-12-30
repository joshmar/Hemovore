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
pick mutations (1/2/3, R or the button for a random pick; hold the key to keep picking through a
backlog). Q = Hemorrhage Burst, Space = Cytokine Dash, E = Clone Swarm (once mutated).
Esc/P opens the pause menu; M/N mute music and sound effects.

**Mutations** stack additively in ranks up to a cap per mutation, so no upgrade compounds forever.
Each offer has a grade: Common (+1 rank), Rare (+2), Epic (+3) or Legendary (+4). Once every
mutation is maxed you're offered Transfusions (heal and points). Feeding upgrades are the rarest.

**The immune system** sends clusters of cells, an encirclement ring every 40 seconds (a mixed ring,
a macrophage/T-cell phalanx, or a double ring with B-cells outside), a boss every 2½ minutes
(Natural Killer, then alternating with the eosinophil, which sprays granule spirals and charges),
and a pack of bosses every 10 levels.

The main menu has **Strains**, **High scores**, **Stats** (this run's build and kills from the pause
menu, plus lifetime totals) and **Settings** (music and sound volume, default aim, reset progress).
Progress is saved in the browser's localStorage, so it is kept per browser.

**Strains** are unlockable viruses with their own look and a signature perk. Every run earns
**plasma** (score, time survived, bosses), which levels a strain up: more base damage, health, fire
rate and speed, plus higher mutation caps and better grade odds every other level. A strain's level
cap is the level of the newest strain you've unlocked, so each unlock raises every strain's cap and
older strains stay useful. New strains start at their place in the ladder (Crimson Phage at level 2,
and so on).

Underneath, the immune system **adapts**: cells arriving later carry armor that takes a flat amount
off every hit, and they move faster. The armor grows exponentially, so every build eventually stops
hurting them and gets caught. That puts a ceiling on how long each strain level can survive, and each
unlock goal (a survival time) sits just past the ceiling of the strain level below it. The HUD
shows the current immune armor.

| Strain | Goal (one run) | Perk |
|---|---|---|
| Hemovore | Default | None |
| Crimson Phage | Survive 4 minutes | Starts with Spore Volley |
| Prion Coil | Survive 8 minutes | Starts with 2 Orbitals, Orbital cap +2 |
| Plague Bloom | Survive 11 minutes | Toxic Aura rank 2, red cells heal double |
| Filament | Survive 13 minutes | Cytokine Dash and Flagella 2 |
| Void Strain | Survive 15 minutes | Hemorrhage Burst 2 and Piercing |
| Gilded Capsid | Survive 18 minutes | Hardened Capsid 2, +25% score |
| Prismatic Mutant | Survive 22 minutes | Virulence, Rapid Replication, Volley and Clone Swarm |

`tools/balance_bot.mjs` measures this: `GOD=1` starts a run with every mutation at its cap (a strain
level's ceiling), `STRAIN`/`TIER` pick the strain and its level, `SEEDS`/`MAXS` bound the runs.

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
