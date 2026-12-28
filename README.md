# Forgotten Crypt

`Forgotten Crypt` is a standalone Three.js preview with two mutually exclusive
scenes: the small Ravenrest Village hub and a hub-and-branches crypt. Ravenrest
has a few WoC NPCs and a hunter-class ranger; speak with Ranger Rowan at the
archery yard to teleport into the dungeon entrance. The town and dungeon are
separate `THREE.Scene` instances, so only the active scene is rendered.

The crypt's central hub opens into three connected branches with
eleven large rooms, 36 initial enemies, branch progression, and reliquary caches.
Every room has four times the floor area of the original layout and its own
prop arrangement, lighting treatment, and combat formation. Burial debris,
broken floors, flooded storage, an actual furnished archive, and a gilded
reliquary give the branches distinct silhouettes. Solid corridor
floors bridge every doorway, while interactive gates unload chambers behind
the player and keep only the active room, its approaches, and an opened
destination rendered. Chests, tombs, and columns block movement.
An adaptive quality controller lowers or restores render resolution using
averaged frame time; the renderer uses a single instanced blob-shadow pass for
lightweight, consistent shadows.
The western and eastern seals open the northern route. Clear Catacomb Crossing
and the Silent Archive to claim the key to the Warden's Keep. At half health,
the Warden enters a second phase, accelerates, changes the crypt lighting, and
casts a player-targeted Soul Collapse that must be dodged. A schematic minimap, selected-target frame,
action-bar cooldowns, projected enemy nameplates and cast bars, combat status, and
floating feedback keep the larger delve readable. Fire and Frostbolt use
distinct cast clips, travelling projectiles, and impact timing; Heal resolves
after its cast, while Ward wraps the knight in an orbiting protective shell.
Enemies leave physical loot
drops for a six-slot backpack; consumables can be used in place, while one
relic at a time modifies damage or cooldowns. The knight automatically sheathes
the sword outside combat, with procedural Web Audio cues and restrained camera
feedback adding impact without additional media dependencies.
It uses a focused
selection of the CC0 character and dungeon assets recorded in World of
ClaudeCraft's asset register, but does not copy the game's runtime, branding,
UI, or server.

## Run locally

```sh
npm install
npm run dev
```

Open the local Vite URL, speak with the hunter using `E` (or click the Archery
Target in Ravenrest Village to test abilities and live DPS first), press `K` to
open the **Skill Tree & Oaths** modal (30 nodes across Shared Core and three
Knight Oaths — **Vanguard**, **Pyromancy**, and **Rimeguard** — with 15 talent
points, saved loadouts, Base64 build sharing, and an optional **Heroic Crypt**
toggle for `+75%` foe HP and `+50%` foe damage before descending), then use
camera-relative `WASD` — or right-click / `Shift`+click the floor — to move
through the hub and three branches, drag with the mouse to orbit the view, and
scroll to zoom. Click an enemy to select it, then press `1`–`6` or click the
matching action-bar slot for `Sword`, `Fire`, `Frostbolt`, `Heal`, `Ward`, or
your active Oath Signature (`Whirlwind Cleave`, `Pyroclasm`, or `Glacial Nova`).
Press `Space` to use `Sword` on the selected target, and press `Esc` or click
empty ground to clear the target. Casting `Frostbolt` (`3`) or `Glacial Nova`
(`6`) during a glowing enemy ground cast interrupts it. Press `E` to open gates
and reliquaries or collect drops manually (walk-over auto-loot is enabled by
default, leaves relics you already carry on the floor, and can be toggled in
Pause settings). Gates remain sealed until the current room is clear. Entering
the revealed room closes the gate and hides the chamber behind. Blob shadows are
always enabled while render resolution adapts to frame time. Click a backpack
item to consume or equip it. Once all guardians are defeated and the Warden's
spoils are claimed, return through the southern entrance to finish. Room caches
provide small recovery and cooldown relief.

Press `P` or the pause button to pause; `P` or `Esc` resumes, `K` opens or
closes the Skill Tree (freely editable in Ravenrest Village and any cleared
crypt chamber), and `M` toggles sound. The pause screen includes **Settings**
(Heroic Crypt difficulty toggle in town, frame-rate cap `Auto / 60 / 30`,
Reduced Motion, walk-over auto-loot, audio, and GPU/scale status), an
**Encounter Journal** (including Knight Oaths), and **Delve Deeds** (including
`Heroic Cryptwalker` and `Oathmaster`) persisted in `localStorage`. Defeat
and victory screens show a run breakdown (plus a Death Recap on defeat). The
browser saves a checkpoint in `localStorage` when you enter a chamber, open a
reliquary, apply a skill build, or leave the page, and reloading resumes the
delve from it. A checkpoint keeps your vitality, active Oath & skill build,
difficulty, backpack, objectives, cleared enemies, dropped loot, gate placement,
and run time and stats; enemies still alive return to their posts. After a
defeat, **Retry from checkpoint** resumes the last checkpoint with full
vitality, and the failed attempt still counts toward the run's time and deeds.
**New game** on the pause or end screen discards it, and victory clears it.
The last skill build you applied is remembered separately, so every new run
starts with it.
Pages opened with `?e2e` never read or write checkpoints, skill builds, or
preferences.

## Build

```sh
npm run build
```

Stable world content lives in [src/data/world.json](./src/data/world.json) and is validated by `npm test`; its asset keys point to files under `public/assets`.

The game rules are split from the 3D presentation:

- `src/game/world-rules.js` — pure, shared gameplay decisions (gate/chest gating, chest rewards, loot table, difficulty and skill-modified damage/cooldown/vitality math, respec lock, win condition). Both the rendered game and the headless core import these, so there is one definition of each rule.
- `src/game/skill-tree.js` — pure Skill Tree DAG validation, dormant-not-destroyed refunding, Oath switching, precomputed flat modifiers, deterministic zero-RNG proc engine, and versioned Base64 build string codec.
- `src/game/game-core.js` — a fully deterministic headless simulation (`createGameCore({ worldData })`). Agents drive it through semantic actions (`talkTo`, `moveTo`, `interact`, `openGate`, `useAction`, `equip`, `setDifficulty`, `applySkillBuild`) instead of keyboard or mouse input, advance time explicitly with `tick(delta)`, save/restore checkpoints mid-run for controlled start states, and read structured state via `describe()` and an event log. Room-clearing during agent routes may use the explicit `clearRoom()` test affordance (an accelerated stand-in for combat); the warden fight itself is fought through semantic `useAction` calls.
- `src/main.js` — the rendered client's frame loop, combat presentation, input, and UI; it delegates gameplay decisions to the shared rules. Supporting client modules: `actor.js` (animated characters and nameplates), `crypt-builder.js` (static models, walls, floors, and room dressing), `minimap.js`, `models.js` (the loaded glTF registry), `save-game.js` (checkpoint validation and storage), `skill-tree-view.js` & `skill-tree-ui.js` (4-column SVG talent tree modal), `skill-loadouts.js` (named loadout persistence), `audio.js`, and `diagnostics.js` (the `?e2e` browser checks and `__cryptRun` profiler).

Run a full New Game-to-victory delve headlessly (no browser) with `npm run test:headless`.
The headless model omits furniture collisions and simplifies combat timing,
enemy movement, and status effects. Completing its route verifies progression;
the browser tests verify movement and combat.

Headless time advances in 0.1-second steps. Shorter increments carry over to
the next tick. Load checkpoints into a core using the same world. Start a fresh
game before running the full scripted delve.

`npm run test:browser` plays the rendered game with real keys and clicks: it
walks the whole delve, fights the Warden, and checks gates, checkpoints, and
rendering. `npm run test:playthrough` fights every other room as well. Both need
a browser: run `npx playwright install chromium`, install Chrome, or point
`CHROMIUM_PATH` at a Chromium executable.

`bash scripts/check.sh` runs every check except the playthrough, and installs
what is missing first. Pull requests run it along with the playthrough.

See [ASSET_CREDITS.md](./ASSET_CREDITS.md) for the exact source commit and
license record for the bundled models.
