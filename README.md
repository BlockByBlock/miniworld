# Forgotten Crypt

![Forgotten Crypt — Knight, Mage, Berserker, and Beastmaster standing before the mossy crypt archway and golden crown](public/assets/key-art.jpg)

`Forgotten Crypt` is a standalone Three.js action game that runs in the browser.
Choose a hero in Ravenrest Village, follow Ranger Rowan down into the crypt,
defeat its Warden, and walk home through the forest. But the dead still walk, so the
coast road leads on to Saltgrave Shore and to the last hero who went below. By the time
the two come home, the dead are in the village, and they want something returned. A run
takes about half an hour.

- **Six heroes** play the same run differently: the Knight, Mage, Berserker,
  Beastmaster, Druid, and Rogue each have their own model, weapon, abilities, vitality, and skill tree.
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
  drops a poor weapon and a draft. Then the bell wakes five weak husks, and five more,
  for another skill point each and four more drafts. One after the other, the buttons for
  all of that glow until you have used them. Ranger Rowan comes along as far as the bell and
  says what each of them is for.
- **Nothing heals or shields everyone.** Each way to fight has skills of its own for that,
  and you can carry twenty drafts.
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
choose a hero and optionally turn on **Heroic Crypt** (`+40%` foe HP, `+70%`
foe damage, and `+50%` experience), then use camera-relative `WASD` — or right-click / `Shift`+click the
floor — to move around, drag with the mouse to orbit
the view, and scroll to zoom. Press a number key or click the matching
action-bar slot, and the hero goes for the closest enemy, walking up to it first
when needed. Hold `1` or `Space` to keep attacking. Click an enemy to go for that
one instead:

| Key | Knight | Mage | Berserker | Beastmaster | Rogue |
| --- | --- | --- | --- | --- | --- |
| `1` attack | A chain of moves | A chain of moves | A chain of moves | A chain of shots | A chain of moves |
| `2` interrupt | Shield Bash (a Duelist: Parry) | Frostbolt | Skullcrack | Silencing Shot | Cheap Steal |
| `F` | What a good parry is used for (a Duelist) | | | | Bombs go off (an Assassin) |
| `3` earned | Whirlwind Cleave | Gravity Well | Blood Frenzy | Call the Pack | Nightshade |
| `4` | | Heal | Bloodthirst | | |
| learned | Perfect Moment | Dragon's Breath | Go Mad | The Alpha | Blade Waltz |
| learned | Iron Giant | Blizzard | Axe Frenzy | Storm Ray | Shadow Realm |
| learned | Sanctuary | Tomorrow | Boulder | Giant Crossbow | Dark End |
| learned | | Chain Frost | | | Assassinate |
| `R` one of three | Storm of Swords, Hammer from Heaven, Avenging Angel | The Sky Falls, Endless Winter, Time Stop | Blood Moon, The Giant's Axe, World Breaker | The Wild Hunt, Jaws of the Storm, The Perfect Shot | Curtain Call, The Abyss, Asura Strike |

A Duelist parries with `2`, picks with `F`, and strikes with `1`. After a good parry, the next
press of `1` within 8 seconds is whichever of these three is lit above the skill bar. `F` moves
on to the next, or click on one:

- Perfect Blow, right away, wherever the chain is. It is lit when a run starts.
- Spell Breaker, which stops the spell of somebody up to 8 metres away. While nobody casts
  anything, `1` goes on with the chain, and the Spell Breaker waits.
- Shield Slam, a rush that stuns for longer and breaks a shield, but no spell.

Learned skills go on the next free keys, in the order you learn them: from `4` on for the Knight,
the Beastmaster, and the Rogue, and from `5` on for the others.

The hero is locked once a run starts. Key `3` is earned by clearing the first
guarded room. The Berserker has the most vitality (180), then the Knight (135) and the Rogue
(130), and the Beastmaster (108) and the Mage (90) have to keep their distance. Every run starts fresh.

The Druid (130) starts on two feet, with thorns, roots, and healing. Two of the three branches
have animals to turn into:

| Branch | First animal, one point | Ancient animal, an egg of 16 points | Ultimate, a level after the egg hatched |
| --- | --- | --- | --- |
| Predator | Key `5`, wolf: wild in a full room, and strongest against the last enemy | Key `7`, raptor: pins one enemy down and shreds it, faster and faster | T. rex: made to end a boss |
| Guardian | Key `6`, bull: goes for one enemy, and fights best when it is hurt | Key `7`, Triceratops: hardly anything gets past its crest from in front | Stegosaurus: hits a whole room, pins the big ones down, and outlasts a boss |

A key turns you into its animal, and the same key turns you back. Each animal has a health of its
own, far more than the human's. One that falls leaves you on two feet, as healthy as you were
before, and rests for 90 seconds. The others get half of theirs back after every fight, and healing
gives an animal as much as it gives a human. You can change every three
seconds, and the keys of each body go on getting ready while you are in another. What you cast
on two feet goes on under an animal, too, such as the Healing Grove, which only a human can plant.
So do the passives of the third branch, Nature. An animal has two keys: `1`, with a stronger
blow every third time (every second for the T. rex), and `2` for a skill of its own.
Animals run 10 to 40% faster than you, and grow stronger with your level.

With the first animal of a branch you find an egg. Every point you
feed it makes you a little stronger: 1% more damage for the raptor's, 1% less damage taken for
the Triceratops's. With the last one it hatches, and that bonus ends. You can raise only one egg
in a run. An ancient animal is far stronger than the first, but you can only fight as it for 40
seconds. They come back while you are in another body, all of them in four minutes, and the key
says how many there are. Once they run out, the animal rests for a minute. The giant, which is
the ultimate of the branch, comes with the next level after that, from
level 13 on.

Every kill gives experience, and every level restores some vitality, adds 4% to the
vitality and damage a hero started with, and gives two points for the skill tree. `K`
opens the tree at any time while the game waits. It has three branches. Each is a way to
fight, and the one with the most points in it decides what key `1` does. Each says on the
hero screen how much it asks of you: Easy, Normal, or Expert. Nature is at its best together
with an animal. Every press is the next move of a chain, which the dots on the key count:

| Hero | Branch | Key `1`, press by press | What it is about |
| --- | --- | --- | --- |
| Berserker | Blood | Cut, cut, Bloodfeast | Cuts cost health, and the less you have left, the harder you hit. Bloodfeast wins back most of it, and every enemy it kills a little more. Expert. |
| Berserker | Thrower | Throw, throw, Recall | Axes stay where they land, and all come home at once through whoever is in the way. |
| Berserker | Earthshaker | Bash, bash, Jump | Every enemy a bash hits makes the Tremor under you stronger, up to five. It fades when you stop hitting. The jump stuns, lets all of it loose, and leaves cracks that shake twice more. |
| Knight | Duelist | Stab, slash, Perfect Blow | One huge blow against one enemy, and a Parry on key `2`: the sword is up for 0.7 seconds, and whatever lands meanwhile does nothing. Only about a third of what a boss marks on the floor gets through. Until you have parried, key `1` waits. Each good parry heals a little and earns one special blow, which hits harder for every good parry in a row. Good against bosses, slow against crowds. |
| Knight | Bastion | Bash, bash, Slam | Your shield fills with Counterforce by itself, faster in a crowd. The fuller it is, the weaker blows are, the slower everyone near you is, and the harder each bash echoes. Once it is full, your next hit is one huge slam. Hardly anything kills you. Easy. |
| Knight | Paladin | Swing, swing, Pillar of Light | Every hit feeds your light, and the more of it you have, the harder you hit. Blows take some of it, it goes out when you stop hitting, and without any you are badly exposed. Expert. |
| Mage | Fire | Bolt, bolt, Fireball | Every hit sets a flame on somebody, which you can count. The fireball blows up every flame in the room. |
| Mage | Frost | Shard, shard, Ice Spear | Every hit fills a cold bar on the enemy. The fuller it is, the slower and weaker they are, and once it is full they freeze solid for a second, bosses too. The spear hits ice three times as hard, and the ice stays. Your skills bring the cold to the rest of the room. |
| Mage | Time | Pulse, pulse, Rewind | Everything you did to the room in the last seconds happens to it again, at once. It starts slowly, and remembers more with every Rewind of a fight. Easy. |
| Beastmaster | Pack Leader | Shot, shot, howl | The howl makes your animals wild: for a moment they bite twice as fast. Easy. |
| Beastmaster | Aqua Master | Shot, shot, Shark Bite | An electric shark at your side instead of the wolf, and a ray and a dolphin that come and go. Every attack leaves a Charge, and the Storm Ray spends them. You have to stay close. |
| Beastmaster | Sniper | Quick shots, then one big bolt | Every quick shot at the same enemy opens its weak spot a step. After five, a big bolt goes right into it. Shooting at somebody else closes it, and a blow closes one step. A twin of straw and a sturdy wolf can draw the blows, quick shots can slow, steady hands shove enemies back, and with Hop Back they leap out of a crowd and leave a smoke bomb in it. Made for bosses, not for a crowd. Expert. |
| Rogue | Blade Dancer | Cut, cut, Rising Spin | You dance from enemy to enemy through a crowd. The spin leaps into the middle of them, and a Lotus, a twin dancer, and blows that miss keep you alive there. Expert. |
| Rogue | Shadow | Cut, cut, Backstab | The Backstab always comes from behind. Shadows that you steal fight for you, and those you take in are counted on the right of the screen, up to ten. Each makes you stronger, and Dark End throws all of them at one enemy. Expert. |
| Rogue | Assassin | Stab, stab, Savage Blow | Six stabs at once into one enemy. Critical hits drop bombs, and `F` or a click on their counter sets off every bomb in the room. Assassinate strikes from behind, heals, and is back before anybody has seen it. Made for bosses. Expert. |

Skills add moves to the chain, up to six, or make it stronger. They stand in three rows of
three, and the second and third row open with 4 and 10 points in the branch. One skill in
every second row is a new ability on a key of its own, and Frost has another in the third. Each skill has three levels, for 1,
2, and 3 points, and at the third it becomes one of two things. Click on anything in the
tree, and the panel beside it says what it does, with what the next level changes in bold.
The first row helps whichever branch leads: some of its skills then do something else, and
the panel says what. New keys always work, too, and so does at least one of the two
other skills in every second row, and at least one skill in every third row, though a few of
those need another skill first. Any other that only fits its own way to fight sleeps until
its branch leads, and its panel says so.

A whole run reaches level 30 and earns 58 points, and one more each for the three
fights at the bell and the six champions.
A single branch costs 54. Ring the bell in the hub to take all points back, or give
single levels back while you are home in the village. Anywhere else a choice stands once
you close the tree.

At level 13, a branch with 8 points in it unlocks its ultimate on key `R`, with its bar
already full. If more than one branch is that far, you say which. It costs nothing, stays for
the run, and closes the other two. Its bar fills again by dealing and taking damage, over
two or three rooms, and stays full until you need it. It kills ordinary enemies, takes half the
health of big ones, and a fifth of a boss's.

Enemies attack whoever is closest, so the Beastmaster's beasts can hold them; a fallen
beast returns when it is called with `3` or when the room is clear.

Press `Esc` or click empty ground to let go of a target you clicked. Using `2` during a glowing enemy ground
cast interrupts it; a Duelist parries it, just before it lands. Press `E`, or click on a chest, to open gates
and reliquaries. Gates remain sealed until the current room is clear. Entering
the revealed room closes the gate and hides the chamber behind. Room caches
provide small recovery and cooldown relief. The Warden's spoils open the stairs to the
forest. In the village, all wounds heal, and skill points can wait to be spent.

You wear one weapon, one armour, and one relic, and there is no backpack. The last enemy
of every room drops one piece. Each has a single bonus with a number of its own, which
grows the deeper you go, and bosses and champions leave the best. Your first three finds
are one of each kind. Walk over a weapon or armour, and it goes on if it is better than
yours; a weaker one stays on the floor. Relics are your choice, because most of them
do something that no other piece does: a card compares the one on the floor with yours, `E` swaps
them, and the old one stays where you stand. Drafts restore 35% of your vitality, and of your beasts'. You carry up to
twenty, and `Q` drinks one without a wait, even in the middle of a swing. `I` shows all of it
while the game waits. Point the mouse at an item on the floor to see what it does.
**Put down** on that screen lays what you wear at your feet, where it stays until you
press `E` for it.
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

## Where things are

`npm run map` lists every file with its length and what it is for, and
`npm run map -- gate` only the files that have to do with gates. The folders:

| Folder | What is in it |
| --- | --- |
| `src/data/` | Everything that is data and not code: the map, enemies, items, the village, what can be read, and one file for each hero. `index.js` puts them together, `src/world-data.js` checks them, and asset keys point to files under `public/assets`. |
| `src/game/` | The rules. Nothing here draws or reads the keyboard, so the rendered game and the headless one share all of it. |
| `src/client/` | The rendered game: one file for each thing the player sees or does. `src/main.js` starts it and says what happens in each frame. |
| `src/effects/` | What abilities, blows, and ultimates look like. |
| `src/bodies/` | Characters: heroes, enemies, companions, and villagers. |
| `src/scenery/` | Places, and what stands in them. |
| `src/ui/` | Panels, cards, and icons over the game. |
| `src/styles/` | The styles, in the order that `src/style.css` lists them. |
| `tests/`, `tests/browser/` | Quick tests of the rules, and tests that play the rendered game. |
| `tools/` | The commands below. |

What a listing does not tell:

- `src/game/world-rules.js` holds decisions such as whether a gate opens, and `src/game/combat.js` what an ability does. They change plain state and report events. The client turns those events into effects and sound, and the headless core records them.
- An enemy, an item, or a companion is mostly data. `src/game/foes.js`, `gear.js`, and `companions.js` say what the data can ask for.
- Experience is worked out from the fallen enemies, never stored. The seed of a run picks one group of enemies for every room, so the same seed always gives the same crypt.
- `src/game/game-core.js` is a fully deterministic headless simulation (`createGameCore({ worldData, seed })`). Agents drive it with actions such as `talkTo`, `moveTo`, `openGate`, `useAction`, and `learnSkill`, move time with `tick(delta)`, and read it with `describe()` and an event log. `clearRoom()` clears a room at once, to keep tests fast.
- `src/effects/spell-fx.js` draws every spark and `spell-shapes.js` every large shape, each kind in one draw call. The `*-show.js` files script effects with them, and the `*-props.js` files draw the things that come along, such as axes or a shark.
- While the game loads, `src/scenery/baked-shade.js` projects every wall and prop onto the floor from many directions, which gives soft shadows for the price of one picture lookup. `stone-finish.js` is the cheap material that reads them, so a new prop is shaded without further work.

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

`npm run lint` finds misspelled, missing, and unused names in under a second. The quick
tests run it too.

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
