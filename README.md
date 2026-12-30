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

WASD/arrows to swim. Spores fire automatically at the nearest immune cell, or at bosses first, or at
your mouse with manual aim (all under Settings → Aim; T swaps auto aim's target during a run). Eat red cells and blood drops to level up and
pick mutations (1/2/3, R or the button for a random pick; hold the key to keep picking through a
backlog). Q = Hemorrhage Burst, Space = Cytokine Dash, E = Clone Swarm (once mutated),
C or right-click = your strain's signature ability. The virus turns to face your mouse.
Esc/P opens the pause menu; M/N mute music and sound effects.

**Mutations** stack additively in ranks up to a cap per mutation, so no upgrade compounds forever.
Each offer has a grade: Common (+1 rank), Rare (+2), Epic (+3) or Legendary (+4). Once every
mutation is maxed you're offered Transfusions (heal and points). Feeding upgrades are the rarest.

**Map levels** drive the difficulty. Destroy a quota of immune cells to clear a map level; every
fifth map level is a boss level (Natural Killers and eosinophils, more of them deeper in), cleared
by killing every boss. Each map level makes immune cells about 16% tougher, 9% harder-hitting and
faster, so every build eventually falls behind. Staying on one map level doesn't help: every 30
seconds there counts as one more level for new arrivals. Encirclement rings (mixed, phalanx, or a
double ring) still close in every 40 seconds.

Character levels follow a set pace: steady for two minutes, a feeding frenzy from two to four
minutes, then slow for good, so maxing every mutation takes a long, strong run.

The main menu has **Play** (with a starting checkpoint: map level 1, 10, 25, 50, then every 50, once
reached; you start fresh at character level 1), **Strains**, **High scores**, **Stats** (from the pause
menu: your damage, fire rate, speed, health and ability numbers, the build and kills; plus lifetime totals) and **Settings** (music and sound volume, default aim, reset progress).
Progress is saved in the browser's localStorage, so it is kept per browser.

**Strains** are unlockable viruses with their own look and a signature perk. Clearing map levels
earns **plasma**, which levels strains up: +8% damage, +5% health, +2% fire rate and a little speed
per level (compounding), and every ten levels +1 to every mutation cap. Strains can reach level 10
per strain you've unlocked, and new strains start higher (Crimson Phage at 6, Prion Coil at 11, ...).

| Strain | Unlocked by | Perk | Signature (C / right-click) |
|---|---|---|---|
| Hemovore | Default | None | Blood Surge: heal 25%, replicate 60% faster |
| Crimson Phage | Reach map level 10 | Starts with Spore Volley | Injection Barrage: fan of 14 heavy piercing spores |
| Prion Coil | Reach map level 25 | Starts with 2 Orbitals, Orbital cap +2 | Misfold: orbitals swing wide and hit twice as hard |
| Plague Bloom | Reach map level 50 | Toxic Aura rank 2, red cells heal double | Pandemic: a huge, far more toxic aura |
| Filament | Reach map level 75 | Cytokine Dash and Flagella 2 | Tendril Lash: cone strike that hurls cells back |
| Void Strain | Special: clear boss level 30+ without a hit | Hemorrhage Burst 2 and Piercing | Singularity: a vortex at the mouse that pulls cells in |
| Gilded Capsid | Special: earn 1,500 plasma in one run | Hardened Capsid 2, +25% score | Gilded Shell: untouchable, contact burns cells |
| Prismatic Mutant | Reach map level 150 | Virulence, Rapid Replication, Volley and Clone Swarm | Spectrum: a random other strain's signature |

`tools/balance_bot.mjs` measures this: `GOD=1` starts a run with every mutation at its cap (a strain
level's ceiling), `STRAIN`/`TIER` pick the strain and its level, `START` the map level, `SEEDS`/`MAXS`
bound the runs. It reports the character level at 2, 4 and 10 minutes and when each map level fell.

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
