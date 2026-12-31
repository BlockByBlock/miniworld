# Forgotten Crypt

![Forgotten Crypt — Knight, Mage, Berserker, and Beastmaster standing before the mossy crypt archway and golden crown](public/assets/key-art.jpg)

`Forgotten Crypt` is a standalone Three.js action game that runs in the browser.
Choose a hero in Ravenrest Village, follow Ranger Rowan's trail into the crypt,
defeat its Warden, and walk home through the forest. But the dead still walk, so the
coast road leads on to Saltgrave Shore and to the last hero who went below. By the time
the two come home, the dead are in the village, and they want something returned. A run
takes about half an hour.

- **Five heroes** play the same run differently: the Knight, Mage, Berserker,
  Beastmaster, and Druid each have their own model, weapon, abilities, vitality, and skill tree.
- **Every skill has a few levels,** and at the third it becomes one of two different things
  for the rest of the run. Nobody can afford them all, so two runs with the same hero differ.
- **One ultimate per run** ends a fight on its own: the sky falls, time stops, or a pack of
  ghosts runs through the room. Each hero has three, and unlocks one of them at level 13.
- **The Druid turns into animals** in the middle of a fight: a wolf, a bull, and a raptor or a
  Triceratops out of an egg, each with keys of its own.
- **The Bell Hub** opens into two side wings. Take them in either order; the one
  you leave for last grows stronger. Each ends with a boss, a seal, and a gate
  back to the hub, and both seals open the north and the Warden's Keep.
- **The Gloamwood** starts at the top of the Warden's stairs. Its last fight waits
  among the old stones, and its road leads to Ravenrest, where Tinker Vale knows what
  the hero took from the Warden.
- **Saltgrave Shore** is as long as the crypt: from cove to cove, through the wreckers'
  camp and the Old Harbor, and across the pier to the wreck where Captain Pell keeps
  what the sea gave him.
- **Ravenrest, overrun,** is the way back. Rowan, Elin, and Vale each hide behind a yard
  full of the dead, and each helps once they are safe. The risen Warden waits in the square.
- **Every run is different.** Rooms stay where they are, and each draws its fight
  from a few hand-made groups.
- **Champions** guard six side rooms that nobody has to enter. A sign over the
  gate says who waits, and each one is worth a skill point.
- **Marks on the floor** show where an attack will land. Step out of them, or
  break a glowing cast with key `2`, which also shatters shields.
- **The Bell Keeper,** a single enemy in the hub, is worth your first skill point, and
  drops a poor weapon and a draft. One after the other, the buttons for them glow until
  you have used them.
- **The bell** gives every skill point back, as often as somebody rings it.

The village, the crypt with the forest, the shore, and the overrun village are drawn one at a time, along with only the
rooms the hero can see. An adaptive quality controller lowers or restores render
resolution using averaged frame time. The canvas keeps its size and only a corner of it is
drawn, because a canvas that changes its size can flash black. A computer that stays slow at the lowest
resolution also loses grass and moonbeams, which are only decoration. Still things
are shaded once while loading, and characters by a single instanced blob-shadow pass.
The village and the crypt are fetched and built behind the first loading card, so nothing
is left to do once the hero takes a step. The shore is built behind another one, when the
hero comes home from the forest and the crypt has been taken down, and the overrun village
behind a third at the end of the cliff path. The picture on a card stays for at least four
seconds, on every way out of the village as well, and any key or a tap goes on once the
place is ready.
The game uses a focused selection of the CC0 character and dungeon assets recorded in
World of ClaudeCraft's asset register, but does not copy the game's runtime,
branding, UI, or server.

[docs/crypt-and-forest.md](./docs/crypt-and-forest.md) has the maps, the story,
the enemies, and how to add more of each.

## Run locally

```sh
npm install
npm run dev
```

Open the local Vite URL, speak with the hunter using `E` (or click the Archery
Target in Ravenrest Village to test abilities and live DPS first), press `K` to
choose a hero and optionally turn on **Heroic Crypt** (`+15%` foe HP, `+15%`
foe damage, and `+50%` experience), then use camera-relative `WASD` — or right-click / `Shift`+click the
floor — to move around, drag with the mouse to orbit
the view, and scroll to zoom. Press a number key or click the matching
action-bar slot, and the hero goes for the closest enemy, walking up to it first
when needed. Hold `1` or `Space` to keep attacking. Click an enemy to go for that
one instead:

| Key | Knight | Mage | Berserker | Beastmaster |
| --- | --- | --- | --- | --- |
| `1` attack | A chain of moves | A chain of moves | A chain of moves | A chain of shots |
| `2` interrupt | Shield Bash | Frostbolt | Skullcrack | Silencing Shot |
| `3` | Heal | Heal | Heal | Heal |
| `4` | Ward | Ward | Bloodthirst | Ward |
| `5` earned | Whirlwind Cleave | Gravity Well | Blood Frenzy | Call the Pack |
| `6` learned | Perfect Moment | Dragon's Breath | Go Mad | The Alpha |
| `7` learned | Iron Giant | Blizzard | Axe Frenzy | Storm Ray |
| `8` learned | Sanctuary | Fast Forward | Boulder | Giant Crossbow |
| `R` one of three | Storm of Swords, Hammer from Heaven, Avenging Angel | The Sky Falls, Endless Winter, Time Stop | Blood Moon, The Giant's Axe, World Breaker | The Wild Hunt, Jaws of the Storm, The Perfect Shot |

The hero is locked once a run starts. Key `5` is earned by clearing the first
guarded room. The Berserker has the most vitality (180), then the Knight (135), and the
Beastmaster (95) and the Mage (80) have to keep their distance. Every run starts fresh.

The Druid (130) starts on two feet, with thorns, roots, and healing. Two of the three branches
have animals to turn into:

| Branch | First animal, one point | Ancient animal, an egg of 16 points | Ultimate, a level after the egg hatched |
| --- | --- | --- | --- |
| Predator | Key `6`, wolf: wild in a full room, and strongest against the last enemy | Key `8`, raptor: pins one enemy down and shreds it, faster and faster | T. rex: made to end a boss |
| Guardian | Key `7`, bull: goes for one enemy, and fights best when it is hurt | Key `8`, Triceratops: hardly anything gets past its crest from in front | Stegosaurus: hits a whole room, pins the big ones down, and outlasts a boss |

A key turns you into its animal, and the same key turns you back. Each animal has a health of its
own, far more than the human's. One that falls leaves you on two feet, as healthy as you were
before, and rests for two fights. The others get half of theirs back after every fight, and healing
gives an animal as much as it gives a human. You can change every three
seconds, and the keys of each body go on getting ready while you are in another. What you cast
on two feet goes on under an animal, too, such as the Healing Grove, which only a human can plant.
So do the passives of the third branch, Nature. An animal has two keys: `1`, with a stronger
blow every third time (every second for the T. rex), and `2` for a skill of its own.
Animals run 10 to 40% faster than you, and grow stronger with your level.

With the first animal of a branch you find an egg. Every point you
feed it makes you a little stronger: 1% more damage for the raptor's, 1% less damage taken for
the Triceratops's. With the last one it hatches, and that bonus ends. You can raise only one egg
in a run. An ancient animal is far stronger than the first, but it lasts for one fight, 40
seconds at most, and then rests for one. The giant, which is the ultimate of the branch, comes
with the next level after that, from level 13 on.

Every kill gives experience, and every level restores some vitality, adds 4% to the
vitality and damage a hero started with, and gives two points for the skill tree. `K`
opens the tree at any time while the game waits. It has three branches. Each is a way to
fight, and the one with the most points in it decides what key `1` does. Every press is the
next move of a chain, which the dots on the key count:

| Hero | Branch | Key `1`, press by press | What it is about |
| --- | --- | --- | --- |
| Berserker | Blood | Cut, cut, Devour | Cuts cost health. Devour gives all of it back, and a little more. |
| Berserker | Thrower | Throw, throw, Recall | Axes stay where they land, and all come home at once through whoever is in the way. |
| Berserker | Earthshaker | Bash, bash, Jump | Every enemy a bash hits adds a stone to you, up to five. The jump spends them all. |
| Knight | Duelist | Stab, slash, Perfect Blow | One huge blow against one enemy. Nothing is better against bosses. |
| Knight | Juggernaut | Bash, bash, Charge | Bashes stun, and the charge hits whoever is stunned more than twice as hard. |
| Knight | Paladin | Swing, swing, Pillar of Light | The pillar heals, and what is too much becomes a shield of light. |
| Mage | Fire | Bolt, bolt, Fireball | Every hit sets a flame on somebody, which you can count. The fireball blows up every flame in the room. |
| Mage | Frost | Shard, shard, Ice Spear | Two shards freeze an enemy solid. The spear shatters the ice, and the pieces hit everyone near. |
| Mage | Time | Pulse, pulse, Rewind | Everything you did to the room in the last seconds happens to it again, at once. |
| Beastmaster | Pack Leader | Shot, shot, howl | The howl makes your animals wild: for a moment they bite twice as fast. |
| Beastmaster | Aqua Master | Shot, shot, Shark Bite | An electric shark, a ray, and a dolphin fight for you. Every attack leaves a Charge, and the Storm Ray spends them. |
| Beastmaster | Sniper | Quick shot, quick shot, big bolt | The big bolt goes through everybody in its way. |

Skills add moves to the chain, up to six, or make it stronger. They stand in three rows of
three, and the second and third row open with 4 and 10 points in the branch. One skill in
every second row is a new ability on key `6`, `7`, or `8`. Each skill has three levels, for 1,
2, and 3 points, and at the third it becomes one of two things. Click on anything in the
tree, and the panel beside it says what it does, with what the next level changes in bold.
A skill that only fits another way to fight sleeps until its branch leads; the three new
keys always work.

A whole run reaches level 30 and earns 58 points, and one more each for the Bell Keeper
and the six champions.
A single branch costs 54. Ring the bell in the hub to take all points back, or give
single levels back while you are home in the village. Anywhere else a choice stands once
you close the tree.

At level 13, a branch with 8 points in it unlocks its ultimate on key `R`, with its bar
already full. If more than one branch is that far, you say which. It costs nothing, stays for
the run, and closes the other two. Its bar fills again by dealing and taking damage, over
two or three rooms, and stays full until you need it. It kills ordinary enemies, takes half the
health of big ones, and a fifth of a boss's.

Enemies attack whoever is closest, so the Beastmaster's beasts can hold them; a fallen
beast returns when it is called with `5` or when the room is clear.

Press `Esc` or click empty ground to let go of a target you clicked. Using `2` during a glowing enemy ground
cast interrupts it. Press `E`, or click on a chest, to open gates
and reliquaries. Gates remain sealed until the current room is clear. Entering
the revealed room closes the gate and hides the chamber behind. Room caches
provide small recovery and cooldown relief. The Warden's spoils open the stairs to the
forest. In the village, all wounds heal, and skill points can wait to be spent.

You wear one weapon, one armour, and one relic, and there is no backpack. The last enemy
of every room drops one piece. Each has a single bonus with a number of its own, which
grows the deeper you go, and bosses and champions leave the best. Your first three finds
are one of each kind. Walk over a weapon or armour, and it goes on if it is better than
yours; a weaker one stays on the floor. Relics are your choice, because six of them
change what an ability does: a card compares the one on the floor with yours, `E` swaps
them, and the old one stays where you stand. Drafts restore 35% of your vitality, and of your beasts'. You carry up to
six, and `Q` drinks one without a wait, even in the middle of a swing. `I` shows all of it
while the game waits. Point the mouse at an item on the floor to see what it does.
With walk-over auto-loot off in the pause settings, you press `E` for everything.

Press `P` or the pause button to pause; `P` or `Esc` resumes, `K` opens or
closes the hero screen, `I` your gear, and `M` toggles sound. The pause screen includes **Settings**
(Heroic Crypt difficulty toggle in town, frame-rate cap `Auto / 60 / 30`,
Reduced Motion, walk-over auto-loot, audio, and GPU/scale status), an
**Encounter Journal** (including the heroes), and **Delve Deeds** (including
`Heroic Cryptwalker` and `Four Lanterns`) persisted in `localStorage`. Defeat
and victory screens show a run breakdown (plus a Death Recap on defeat). The
browser saves a checkpoint in `localStorage` when you enter a chamber, open a
reliquary, learn a skill, come home, or leave the page, and reloading resumes the run
from it, in the village too. A checkpoint keeps your vitality, hero, skills, ultimate,
summoned beasts, difficulty, gear, drafts, objectives, cleared enemies, dropped
loot, gate placement, and run time and stats; enemies still alive return to
their posts. After a defeat, **Retry from checkpoint** resumes the last
checkpoint with full vitality, and the failed attempt still counts toward the
run's time and deeds. **New game** on the pause or end screen discards it, and
victory clears it. Your last hero is remembered separately, and so are the skills
you learned in your last run with each hero, which the skill tree marks in
green. A run saved before gear was worn cannot continue; the game says so and
starts in town.
Pages opened with `?e2e` never read or write checkpoints, heroes, or preferences.

## Build

```sh
npm run build
```

Stable world content lives in [src/data/world.json](./src/data/world.json) and is validated by `npm test`; its asset keys point to files under `public/assets`.

The game rules are split from the 3D presentation:

- `src/game/world-rules.js` — pure, shared gameplay decisions (gate, chest, and stairs gating, chest rewards, difficulty, the bell, the story and its journeys, win condition). Both the rendered game and the headless core import these, so there is one definition of each rule.
- `src/game/heroes.js` — turns a hero from `world.json`, with their level, learned skills, and ultimate, into one flat set of abilities.
- `src/game/skill-tree.js` — experience, levels, which skill can be learned next, and when an ultimate unlocks. Experience is worked out from the fallen enemies, never stored.
- `src/game/combat.js` — the shared combat engine: what each ability does, damage, healing, status effects, and companions being hurt or called. It changes plain state and reports events; the client turns those into effects and sound, and the headless core records them.
- `src/game/lasting.js`, `src/game/styles.js`, `src/game/ultimate.js`, and `src/game/statuses.js` — parts of that engine: what an ability leaves behind or does a moment later, the chains of moves on key 1 (`style-berserker.js` with axes, stones, and madness, `style-knight.js` with perfect blows, charges, and light, `style-mage.js` with flames, ice, and time, `style-beastmaster.js` with the pack and big bolts, `style-aqua.js` with the electric animals of the sea), the ultimate with its bar, and what can be wrong with an enemy, from burning to frozen.
- `src/game/foes.js` — how enemies fight. Each one is data in `world.json`: how it stands, its ordinary blow, and a list of moves that mark the floor, wait, and strike whoever is still there. Waves, called creatures, shields, boss phases, and traps live here too.
- `src/game/crypt-plan.js` — who waits where in one run. The run's seed picks one group for every room, so the same seed always gives the same crypt.
- `src/game/gear.js` — what each piece of gear does, which one a cleared room gives, what goes on by itself, and how many drafts fit. The items are data in `world.json`.
- `src/game/companions.js` — how a companion follows, picks targets, and returns after falling, and which victim an enemy goes for. New companions are data plus, if needed, a role here.
- `src/game/delve-route.js` and `src/game/scenes.js` — the one route through a whole run, which the tests and the headless runner follow, and the scenes that open the game part of the way along it.
- `src/game/room-decorations.js` — which furniture stands in which room.
- `src/dialogue.js`, `src/spell-flight.js`, and `src/companion-bodies.js` — parts of the rendered client that came out of `src/main.js`: the card for what people say, bolts on their way to a target, and how companions stand, grow, leap, and fall.
- `src/movement-contracts.js` and `src/optimization-contracts.js` — walking and path finding, and the performance budget with the frame pacing and resolution rules. Neither draws anything.
- `src/game/game-core.js` — a fully deterministic headless simulation (`createGameCore({ worldData, seed })`). Agents drive it through semantic actions (`talkTo`, `moveTo`, `interact`, `openGate`, `useAction`, `drink`, `setDifficulty`, `setHero`, `learnSkill`, `unlockUltimate`, `changeForm`) instead of keyboard or mouse input, advance time explicitly with `tick(delta)`, save/restore checkpoints mid-run for controlled start states, and read structured state via `describe()` and an event log. Room-clearing during agent routes may use the explicit `clearRoom()` test affordance (an accelerated stand-in for combat); every boss is fought through semantic `useAction` calls.
- `src/spell-fx.js`, `src/spell-shapes.js`, and `src/spell-show.js` — how abilities look. The first draws every spark and crystal, and the second every ground sigil and volume of fire, ice, or wind, each kind in one draw call. The third scripts each ability's effect with them, using the strokes in `spell-strokes.js`; `skill-show.js` does the same for what lies on the floor or on an enemy, `berserker-show.js`, `berserker-props.js`, `knight-show.js`, `knight-props.js`, `mage-show.js`, `mage-props.js`, `hunt-show.js`, `hunt-props.js`, `sea-show.js`, and `sea-props.js` for the chains of key 1 and what comes with them, `ultimate-show.js` and `ultimate-props.js` for the ultimates, and `foe-effects.js` for enemies. `frozen-pose.js` turns a moving character into one still shape for a crowd. `blade-trail.js` follows the real weapon through a swing, and `ghost-pack.js` runs the spectral wolves.
- `src/baked-shade.js` and `src/stone-finish.js` — light on everything that stands still. While the game loads, the first projects every wall and prop onto the floor from many directions, which gives soft shadows for the price of one picture lookup; the second is the cheap material that reads them. A new prop is shaded without further work.
- `src/main.js` — the rendered client's frame loop, input, and UI, and what combat does to the run and its panels; it delegates gameplay decisions to the shared rules. Supporting client modules: `actor.js` (animated characters and nameplates), `foe-bodies.js` (what each enemy looks like and how it moves), `foe-show.js` (marks on the floor and everything `foes.js` reports), `combat-show.js` (how what `combat.js` reports looks and sounds), `nameplates.js` (the names and health over everybody), `blob-shadows.js`, `dungeon-lights.js` (the five lamps that follow the hero from room to room), `gates.js` (gates and the walls around them), `village-folk.js` (villagers, animals, and the practice target), `loot-models.js`, `click-marker.js`, `tales.js` (Wren and their notes), `drop-label.js` (what an item on the floor is, under the mouse), `item-pictures.js` (the painted picture of every item), `gear-panels.js` (what the hero wears, the card that compares relics, and the gear screen), `crypt-builder.js` (static models, walls, floors, and room dressing), `landmarks.js` (the bell and the stairs), `forest.js` (the Gloamwood), `shore.js` (Saltgrave Shore, with its sea, harbor, and wreck), `overrun.js` (Ravenrest full of the dead), `standing-dead.js` (the crowd behind its fences, in one draw call), `barricade.js` (the gates of both), `chest-lid.js` (what an opened chest looks like), `meadow.js` (ground and grass, for the forest, the shore, and both villages), `crypt-moods.js` (the light in each place), `crypt-scenery.js` (moonlight, glowing cracks, and the cavern around the rooms), `town-scenery.js` (what surrounds the village), `static-merge.js` and `character-merge.js` (join props, and the parts of a character, into few draw calls), `minimap.js`, `models.js` (the loaded glTF registry), `asset-order.js` (which models the village needs first, and which each journey adds), `in-steps.js` (builds the next journey in short steps, so its loading card can say how far it is), `story-picture.js` (keeps the picture on that card until it has been seen), `boss-card.js` (who a boss is, for a second before the fight), `save-game.js` (checkpoint validation and storage), `hero-screen.js` (choosing a hero, spending skill points, and unlocking an ultimate), `hero-prefs.js` (the remembered hero and skills), `hero-data.js` (hero data checks), `run-tracker.js` (run stats, Death Recap, deeds, and the journal), `run-panels.js` (the panels that show those), `dom.js` (helpers that change a panel only when it has something new to say), `settings.js` (remembered preferences), `audio.js`, and `diagnostics.js` (the `?e2e` browser checks and `__cryptRun` profiler).

Run a full New Game-to-victory delve headlessly (no browser) with `npm run test:headless`; `node tools/crypt-headless.mjs --seed 7` plays another crypt.
The headless model omits furniture collisions and wind-ups; enemies follow the same
rules in both. Completing its route verifies progression;
the browser tests verify movement and combat.

Headless time advances in 0.1-second steps. Shorter increments carry over to
the next tick. Load checkpoints into a core using the same world. Start a fresh
game before running the full scripted delve.

While working, `npm run test:changed` runs only the tests that something changed for
since they last passed. To see one part of the game without playing up to it, open its
scene with `npm run scene -- shoreHarbor`, which saves a picture and prints the state,
or open `?e2e&scene=shoreHarbor` in the browser and play on from there. Every room is a
scene, and so are the stops in the village: `village-chart`, `village-road`, and
`village-end`. `tools/scene.mjs` lists the options, such as another hero, the branch of
skills to put points into first, which of the two things each skill becomes, or a fight.
`npm run play -- open shoreHarbor` keeps that game open, so the commands after it, which
`tools/play.mjs` lists, go on where the last one stopped instead of loading it again.

`npm run balance` plays whole games with every hero, without a browser, and prints how
long each way to play them takes, what they drink, and which rooms hurt. With `-- --save`
it remembers the numbers, and later runs show what a change did to them.

`npm run test:browser` plays the rendered game with real keys and clicks: it
walks the whole run, fights the Warden, and checks gates, checkpoints, and
rendering. `npm run test:browser -- gates` runs one part of that. Pages that only check rules skip all drawing, which is most of the work. `npm run test:playthrough` plays the whole game with all the heroes,
who share the rooms between them and each fight every boss. Both need
a browser: run `npx playwright install chromium`, install Chrome, or point
`CHROMIUM_PATH` at a Chromium executable.

`bash scripts/check.sh` runs every check except the playthrough, and installs
what is missing first. The repository has no GitHub Actions workflow, so nothing
runs either of them for a pull request.

See [ASSET_CREDITS.md](./ASSET_CREDITS.md) for the exact source commit and
license record for the bundled models.
