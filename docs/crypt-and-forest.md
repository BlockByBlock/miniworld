# The crypt, the forest, the shore, and the village

What stands where, why, and how to add to it. All of it is data in
`src/data/world.json`; `src/world-data.js` checks that data and says what is wrong.

## The map

```
                    Warden's Keep ──── stairs ───▶ the Gloamwood
                          │
 Silent Archive ─── Hall of Echoes ─── Web Cellar ★
       │                  │ (opens from the Hall)
       └─────────── Catacomb Crossing
                          │  both seals
 Cinder Court ──────▶ The Bell Hub ◀────── Tidal Court
       │                  │     │                 │
   Ossuary ─ ★ Slag Pit   │     │  Reliquary ★ ─ Cistern
       │                  │     │                 │
 Ember Nave ─ Burial Hall ┘     └ Flooded Hall ─ Drowned Gallery

 The Gloamwood: grave ─ Howling Glade ─ Raiders' Camp ─ Old Stones ─ Road Home
```

```
 Coast Road ─ Whispering Dunes ─ Kelp Flats
                                     │
 Barnacle's Burrow ★ ────────── Tide Pools
                                     │
                              Wreckers' Camp ─ Lantern Palms ─ Old Harbor ─ Powder Store ★
                                                                   │ the pier
 Cliff Path ◀─ Captain's Wreck ─ Field of Anchors ─ Broken Hold ─ Ships' Graveyard ─ Widow's Reef ★
```

```
                          The Well Square
                                │  everyone safe
 The Buried Market ─────── Hearth Street ─────── Vale's Forge
                                │
                     Behind the Broken Gate ─── Rowan's Archery Yard
                                │
                       The Road to Ravenrest
```

- ★ marks a champion. Those rooms are optional, their gates carry a sign, and each
  champion is worth a skill point.
- Each side wing is a ring. Its last gate opens from the boss's side, once the seal
  is taken.
- The wing left for last has 30% more health and hits 25% harder, except for its
  champion. This follows from the seals, so nothing about it is stored.

- The crypt and the forest are one journey, the shore is the second, and Ravenrest full of
  the dead is the third. `JOURNEYS` in `src/game/world-rules.js` says where each begins
  and ends. Only the one the hero is on is loaded. The shore is built while they are in the
  village, and the overrun village behind a loading card, because nobody stops on the way
  there (`needsNoStop`).

## The story

The Crypt Warden's crown keeps the dead asleep. Wren, the last hero of Ravenrest, broke
half of it off for glory, and the dead got up. Wren ran, threw their half off the harbor
pier, and a drowned captain found it. In Ravenrest everybody blames the Warden, so the
player kills the Warden and takes the other half, as in any game. What the dead want is
their Warden's crown whole again.

Nothing may give this away before the forest.

| Chapter (`state.chapter`) | What the player learns | What moves it on |
| --- | --- | --- |
| `crypt` | Rowan says to end the Warden. Half a note in the hub says so too: "…kill the Warden." The other half of the note lies at the top of the stairs: "…whatever you do, do not…" | Reaching the end of the road home |
| `shore` | The Warden is dead, and the dead still walk. Vale knows the crown and reads Wren's chart (`chartRead`), and Elin opens the coast road. Wren comes out in the harbor and says what they did. | The captain's chest with the other half, then the cliff path |
| `ravenrest` | The dead are in the village, and they are after the crown. Rowan, Elin, and Vale are still in it. | The risen Warden, and then its grave (`crown-rest`), where both halves go back |
| `home` | The dead lie down where they stand, and it is morning. | Speaking with Wren, which wins the run |

Nobody has to sit on a throne: the crown only has to be whole and with the Warden.

The gate to the square opens once the yard, the market, and the forge are clear. A tale
with a `gift` is somebody who hides in one of them. As soon as that room is clear they
come out and help for the rest of the night, whether or not the hero speaks with them:
12% more damage, 12% less damage taken, or abilities 12% sooner (`GIFT_EFFECTS`). That
follows from who is still standing, so nothing is stored.

`storyRole` and `storyStep` in the shared rules decide who in the village matters next
and what talking to them does. What people in the village say is in `src/main.js`, and a
villager with a `chapter` is only there while it lasts.

`tales` in `world.json` holds the notes and Wren in the harbor, with their words. Nobody
has to find them: Vale and the objectives say what matters. `src/tales.js` shows them.
Nobody speaks in a fight, except Rowan in the hub, who teaches it.

## Who lives there

| Place | Lives there | Boss | Champion |
| --- | --- | --- | --- |
| The Bell Hub | The Bell Keeper, alone, and then two groups of five weak husks that the bell wakes | | |
| All of the crypt | Husks, guards, reavers, shieldbearers, ringers, menders | | |
| West | Imps that blaze out, fiends with fire lances | The Ashen Tyrant | Slagheart |
| East | Toads that pounce, spitters | Old Gulper | Greedmaw |
| North | Wraiths that appear behind you, spiders, callers who raise the dead | The Crypt Warden | Broodmother |
| Forest | Thornstalkers, spiders, tribal shamans, ogres | Gloamwing | |
| Shore, up to the pier | Crabs, shellbacks behind their shields, toads, spitters, wreckers and their brutes | Mother Gall, Old Fathom | Old Barnacle, Blackpowder Bram |
| Shore, past the pier | The drowned crew: deckhands, bosuns, gunners, and the tide singers who mend them; wraiths | Captain Pell | The Lantern Widow |
| Ravenrest | The dead of the crypt and the drowned crew, side by side | The Crypt Warden, risen | |

## Levels and skills

Rooms pay about 40 experience each, whichever group was drawn. A Standard run reaches
level 30, and every level gives two points (`pointsPerLevel`): 10 by the first seal, 18 by
the second, 32 back in the village, 50 after the shore, and 58 at the end. Each of the six
champions adds one more, and so does each of the three fights in the hub: the Bell Keeper, and
the two groups of husks that the bell wakes.

The Bell Keeper is there to teach, before the first real fight. `teaches` in its profile
makes it worth a skill point. It also drops one draft and its `treasure`, the Rusted Blade,
which is weaker than any other weapon, so the next one replaces it by itself. It gives no
experience and no key `3`, and counts for nothing in `findIn()`, so everything after it
stays as it was. `nextLesson()` in the shared rules says what the player is shown next, one
thing at a time: the glowing hero button and skills until a skill is learned, what lies on
the floor, the weapon slot until the gear screen (`I`) was open, and the draft slot (`Q`)
the first time the hero is badly hurt.

Rowan walks with the hero from the entrance to the bell and puts each lesson into words.
`src/bodies/guide.js` decides which line comes, and `src/data/guide.json` has the words and
the spots where Rowan stands. Nobody can hit them, nothing waits for them, and the headless
game knows nothing about them. They are there as long as the hero has seen only the entrance
and the hub, so a reload needs nothing extra in the save. A line whose moment has passed is
dropped, and a message that would say the same as Rowan is left out.

Every level also adds 4% (`growth`) to the vitality and the damage a hero starts with.

Enemies grow with the hero. `foeGrowth()` in `src/game/world-rules.js` says what the numbers
in `enemyProfiles` are multiplied by at every level, for ordinary enemies and for bosses:
their health, what a blow costs the hero, what it costs a beast, whose health never grows,
how often they attack, and how much harder still they hit with marks on the floor. The first
four levels are gentle, and between the fifth and the seventh ordinary enemies catch up with
the hero's skills. From then on a fight should cost about half of the hero's health, and some
of the beasts. One blow never takes more than a fifth of the hero's health, or two fifths
if it comes from a boss (`mostFromOneBlow()`), before the difficulty counts. An animal goes by the
health of its human there, so its own bigger health is worth something. An enemy takes its strength from the hero's level at the moment the
hero walks into a room, so nobody grows in the middle of a fight. What makes fights endless grows half as fast:
the health of whoever is called again and again, and how much healers heal. That also makes the
second wing harder than the first, whichever it is. A room with a `strength` (health) and a
`might` (damage) of its own does not grow. Only the last one, the Well Square, has them.

A skill has three levels: two in `levels`, and the last in each of its two `versions`, of
which the hero picks one. Every level only names what it changes about the one before. The
words of a skill are one `text`, whose `{blanks}` are filled with the numbers of the level
on show, so words and numbers cannot disagree.

Every branch is a way to fight, its `style`. Its `moves` are the chain of key 1, in the order
of `at`, so a skill can put a new move between two others. `src/game/styles.js` runs the
chain, and the other `style-*.js` files beside it know what the moves do. The branch with the most points leads
(`styleBranch()`), and a hero without one fights with the `style` of the hero. Its nine
skills stand in `row` 0, 1, and 2, which open with 0, 4, and 10 points in the branch
(`ROW_POINTS`). One that brings an ability on a key cannot stand in the first row, because
it would make the first few rooms too easy. A skill with `onlyWith` sleeps while another branch leads, unless the hero
has one of the skills it names.
What a skill does instead while another branch leads stands in its `elsewhere`, for the `paths`
named there, and then it is awake (`skillAs()`). In the first row no skill may sleep. A whole
move that comes along after the third press of key 1 stands in `comesAlong` of the style, see
`src/game/style-along.js`.

`learned` is a list in the order things were learned, such as `['wildfire', 'wildfire',
'wildfire.everything_burns']`: one entry per level, and the third says which version it is.

Every branch ends in an `ultimate`. One of the three unlocks at level 13 (`ULTIMATE_LEVEL`),
in a branch with 8 points in it (`ULTIMATE_POINTS`), and stays for the run as `ultimateId`.
With one open it unlocks by itself once the room is quiet; with more, the player says which.
In a branch with an egg it comes a level after the egg has hatched instead (`hatchedAt` in the state, and
`hatchLevel()`), and while a giant is still ahead (`giantAhead()`) no other one unlocks by itself.
Its bar starts full, and it goes off once for show, which hurts nobody. `share` in its data says how
much health it takes from an ordinary enemy, a big one (`TOUGH_HP` or more), and a boss, all
its blows together. When each blow falls is in `src/game/ultimate.js`, and what it looks
like in `src/ultimate-show.js`. About three fights fill the bar again, whichever hero it is:
`charge` in `world.json` has the share that a whole ordinary enemy, a big one, a boss, and all
of the hero's own health are worth.

A branch can have `forms` instead of skills: the animals a hero can turn into, one after the
other. Each has its `key`, its `cost` in points, `speedPct` (how much faster it runs), `abilities`, `traits` (passives with a name),
and sometimes a `style`, an `egg` (what every point gives until it hatches), and `lasts` (how
many seconds of fighting there are, how many it takes until all of them are back, and how many
it rests once they have run out). `learned` holds the name of
its body once for every point paid. The one `great` form is the body the ultimate of the branch
gives the hero. What the bodies look like is in `forms` of the hero, with a `stride`: the metres its run covers in a second, so that its feet do not slide. `state.combat.animal` says
which one the hero is in, and `changeForm()` in `src/game/combat.js` changes it. The abilities of the other bodies
wait on in `state.combat.resting`.

A hero with `forms` has one branch of skills instead of three, with seven to nine of them, because
animals take the place of the rest. An animal keeps what its human has learned: every passive.
The abilities on its keys are its own, and it cannot heal itself with one. Each body
keeps its own health: `combat.vitality` has how full those are that the hero is not in, and `animals`
in the data says how much comes back after a fight and how long a fallen one rests. An ultimate with
a `fillPace` fills its bar more slowly than others, which is how a giant body stays rare.

Vitality is part of the choice of hero: 180 for the Berserker, 135 for the Knight, 108 for
the Beastmaster, 130 for the Druid, and 90 for the Mage. `tests/full/hero-balance.test.mjs` plays the whole run
with every branch first, and guards what each is good at and how often it may lose.

## Adding things

- **A group.** Add an entry to `encounters.<room>`: a name and
  `[enemy, x, z, wave]` for everyone in it, measured from the middle of the room. A
  test keeps the groups of a room within four experience of each other, and another
  walks to everyone in it.
- **An enemy.** Add a profile to `enemyProfiles`, a model to `assets`, and, if the
  model is new, its clips in `src/foe-bodies.js`, where its colors go too. A boss or a champion needs a `title`, and two pictures
  named after its profile: 256 pixels in `public/assets/bosses`, for the health bar, and 512 in
  `large`, for the card before the fight. Moves are described at the top of
  `src/game/foes.js`. A cast that key 2 can break has to leave every hero 0.4 seconds
  to react, which a test checks.
- **A piece of gear.** Add it to `items`: a kind, an `effect` from `src/game/gear.js`, and
  the weakest and strongest it can be. `found` says where it turns up; without one, it is
  the `treasure` of a boss or champion. An epic or legendary one also turns up in one of four
  ordinary rooms on the shore, where no room holds anything worse than what the hero wears
  (`findIn()`). No piece changes how the hero looks. It needs a picture in
  `public/assets/items`, of its own or shared (`src/item-pictures.js`). Nothing it
  does may let one hero win much faster than another, which
  `tests/hero-balance.test.mjs` checks.
- **A skill, or a version of one.** Add it to a branch in `world.json`. `src/hero-data.js`
  knows which numbers an ability may have, and refuses the rest. How it looks is in the
  file of its hero, such as `src/hunt-show.js` for the Beastmaster, or `src/sea-show.js` for the Aqua Master; a test uses every
  ability and fails if there is nothing to see.
- **A note, or somebody to meet.** Add it to `tales`: a room, a position, and one text
  for every press of E. A person needs a model, a height, and a role, and comes out of
  hiding at `from` once the room is clear.
- **A trap.** Add it to its room's `traps`. It warns first, and hurts enemies more
  than it hurts the hero.
- **Furniture.** `src/game/room-decorations.js`. Run `node --test
  tests/crypt-builder.test.mjs` afterwards, because the headless game knows no
  furniture. Then look at it: `npm run scene -- shoreHarbor --bare`.
