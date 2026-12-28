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
averaged frame time; a computer that stays slow at the lowest resolution also
loses the village's grass and the crypt's moonbeams, which are only decoration.
Rooms and the village are shaded once at startup, and characters by a single
instanced blob-shadow pass.
Ravenrest is an autumn village at dusk, with lantern light, falling leaves, and a
forest past the fences. Each wing of the crypt has its own light: embers in the
west, deep water in the east, gold in the Reliquary, violet in the north, and
magenta around the Warden. Every ability has its own effect, and big ones light up
the room.
The western and eastern seals open the northern route. Clear Catacomb Crossing
and the Silent Archive to claim the key to the Warden's Keep. At half health,
the Warden enters a second phase, accelerates, changes the crypt lighting, and
casts a Soul Collapse at whoever is closest, which must be dodged. A schematic minimap, selected-target frame,
action-bar cooldowns, projected enemy nameplates and cast bars, combat status, and
floating feedback keep the larger delve readable. Four heroes play the same delve
differently: the Knight, Mage, Berserker, and Beastmaster each have their own model,
weapon, abilities, and skill trees, and the Beastmaster's wolf, bull, and stag fight on
their own.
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
choose a hero and optionally turn on **Heroic Crypt** (`+75%` foe HP, `+50%`
foe damage, and `+50%` experience), then use camera-relative `WASD` — or right-click / `Shift`+click the
floor — to move through the hub and three branches, drag with the mouse to orbit
the view, and scroll to zoom. Press a number key or click the matching
action-bar slot, and the hero goes for the closest enemy, walking up to it first
when needed. Hold `1` or `Space` to keep attacking. Click an enemy to go for that
one instead:

| Key | Knight | Mage | Berserker | Beastmaster |
| --- | --- | --- | --- | --- |
| `1` attack | Sword | Fire | Axe Swing | Crossbow Shot |
| `2` interrupt | Shield Bash | Frostbolt | Skullcrack | Silencing Shot |
| `3` learned | Blade Rush | Flame Wall | War Cry | Go for the Throat |
| `4` | Heal | Heal | Heal | Heal |
| `5` | Ward | Ward | Bloodthirst | Ward |
| `6` | Whirlwind Cleave | Pyroclasm or Glacial Nova | Blood Frenzy | Call the Pack |
| `7` learned | Shield Wall | Blizzard | Thrown Axe | Thorn Snare |
| `8` learned | War Banner | Blink | Earthsplitter | Volley |

The hero is locked once a run starts. Key `6` is earned by clearing the first
guarded room. Every kill gives experience, and every level restores some vitality
and gives a point for the hero's skill tree, which `K` opens at any time while the
game waits. A tree has three branches of four skills, learned from the top down. The
second skill of a branch is a new ability on key `3`, `7`, or `8`, and the last one
costs two points. A full Standard run earns about ten of the fifteen points a tree
costs, and every run starts fresh. Enemies attack whoever is closest, so the
Beastmaster's beasts can hold them; a fallen beast returns when it is called with
`6` or when the room is clear.

Press `Esc` or click empty ground to let go of a target you clicked. Using `2` during a glowing enemy ground
cast interrupts it. Press `E` to open gates
and reliquaries or collect drops manually (walk-over auto-loot is enabled by
default, leaves relics you already carry on the floor, and can be toggled in
Pause settings). Gates remain sealed until the current room is clear. Entering
the revealed room closes the gate and hides the chamber behind. Blob shadows are
always enabled while render resolution adapts to frame time. Click a backpack
item to consume or equip it, and press its × or right-click it to drop it. Once all guardians are defeated and the Warden's
spoils are claimed, return through the southern entrance to finish. Room caches
provide small recovery and cooldown relief.

Press `P` or the pause button to pause; `P` or `Esc` resumes, `K` opens or
closes the hero screen, and `M` toggles sound. The pause screen includes **Settings**
(Heroic Crypt difficulty toggle in town, frame-rate cap `Auto / 60 / 30`,
Reduced Motion, walk-over auto-loot, audio, and GPU/scale status), an
**Encounter Journal** (including the heroes), and **Delve Deeds** (including
`Heroic Cryptwalker` and `Four Lanterns`) persisted in `localStorage`. Defeat
and victory screens show a run breakdown (plus a Death Recap on defeat). The
browser saves a checkpoint in `localStorage` when you enter a chamber, open a
reliquary, learn a skill, or leave the page, and reloading resumes the delve
from it. A checkpoint keeps your vitality, hero, key `6` ability, skills,
summoned beasts, difficulty, backpack, objectives, cleared enemies, dropped
loot, gate placement, and run time and stats; enemies still alive return to
their posts. After a defeat, **Retry from checkpoint** resumes the last
checkpoint with full vitality, and the failed attempt still counts toward the
run's time and deeds. **New game** on the pause or end screen discards it, and
victory clears it. Your last hero is remembered separately, and so are the skills
you learned in your last run with each hero, which the skill tree marks. A run
saved before the heroes existed resumes as the Knight (Vanguard) or the Mage
(Pyromancy and Rimeguard).
Pages opened with `?e2e` never read or write checkpoints, heroes, or preferences.

## Build

```sh
npm run build
```

Stable world content lives in [src/data/world.json](./src/data/world.json) and is validated by `npm test`; its asset keys point to files under `public/assets`.

The game rules are split from the 3D presentation:

- `src/game/world-rules.js` — pure, shared gameplay decisions (gate/chest gating, chest rewards, loot table, difficulty, enemy timing, win condition). Both the rendered game and the headless core import these, so there is one definition of each rule.
- `src/game/heroes.js` — turns a hero from `world.json`, with the chosen key 6 ability and learned skills, into one flat set of abilities.
- `src/game/skill-tree.js` — experience, levels, and which skill can be learned next. Experience is worked out from the fallen enemies, never stored.
- `src/game/combat.js` — the shared combat engine: what each ability does, damage, healing, status effects, and companions being hurt or called. It changes plain state and reports events; the client turns those into effects and sound, and the headless core records them.
- `src/game/companions.js` — how a companion follows, picks targets, and returns after falling, and which victim an enemy goes for. New companions are data plus, if needed, a role here.
- `src/game/game-core.js` — a fully deterministic headless simulation (`createGameCore({ worldData })`). Agents drive it through semantic actions (`talkTo`, `moveTo`, `interact`, `openGate`, `useAction`, `equip`, `setDifficulty`, `setHero`, `learnSkill`) instead of keyboard or mouse input, advance time explicitly with `tick(delta)`, save/restore checkpoints mid-run for controlled start states, and read structured state via `describe()` and an event log. Room-clearing during agent routes may use the explicit `clearRoom()` test affordance (an accelerated stand-in for combat); the warden fight itself is fought through semantic `useAction` calls.
- `src/spell-fx.js`, `src/spell-shapes.js`, and `src/spell-show.js` — how abilities look. The first draws every spark and crystal, and the second every ground sigil and volume of fire, ice, or wind, each kind in one draw call. The third scripts each ability's effect with them, using the strokes in `spell-strokes.js`; `skill-show.js` does the same for learned skills, and `skill-props.js` moves the Knight's banner and the thrown axe. `blade-trail.js` follows the real weapon through a swing, and `ghost-pack.js` runs the spectral wolves.
- `src/baked-shade.js` and `src/stone-finish.js` — light on everything that stands still. At startup the first projects every wall and prop onto the floor from many directions, which gives soft shadows for the price of one picture lookup; the second is the cheap material that reads them. A new prop is shaded without further work.
- `src/main.js` — the rendered client's frame loop, combat presentation, input, and UI; it delegates gameplay decisions to the shared rules. Supporting client modules: `actor.js` (animated characters and nameplates), `crypt-builder.js` (static models, walls, floors, and room dressing), `crypt-moods.js` (the light in each wing), `crypt-scenery.js` (moonlight, glowing cracks, and the cavern around the rooms), `town-scenery.js` (the village's ground, grass, forest, and lanterns), `static-merge.js` and `character-merge.js` (join props, and the parts of a character, into few draw calls), `minimap.js`, `models.js` (the loaded glTF registry), `save-game.js` (checkpoint validation and storage), `hero-screen.js` (choosing a hero and spending skill points), `hero-prefs.js` (the remembered hero and skills), `hero-data.js` (hero data checks), `audio.js`, and `diagnostics.js` (the `?e2e` browser checks and `__cryptRun` profiler).

Run a full New Game-to-victory delve headlessly (no browser) with `npm run test:headless`.
The headless model omits furniture collisions and simplifies combat timing,
enemy movement, and status effects. Completing its route verifies progression;
the browser tests verify movement and combat.

Headless time advances in 0.1-second steps. Shorter increments carry over to
the next tick. Load checkpoints into a core using the same world. Start a fresh
game before running the full scripted delve.

`npm run test:browser` plays the rendered game with real keys and clicks: it
walks the whole delve, fights the Warden, and checks gates, checkpoints, and
rendering. `npm run test:playthrough` fights every room as each hero. Both need
a browser: run `npx playwright install chromium`, install Chrome, or point
`CHROMIUM_PATH` at a Chromium executable.

`bash scripts/check.sh` runs every check except the playthrough, and installs
what is missing first. Pull requests run it along with the playthrough.

See [ASSET_CREDITS.md](./ASSET_CREDITS.md) for the exact source commit and
license record for the bundled models.
