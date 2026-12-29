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
player kills the Warden and takes the other half, as in any game. From the first room
on, the dead have been asking for one thing: "Put it back."

Nothing may give this away before the forest. On a second run, the first room and the
Warden's greeting mean something else.

| Chapter (`state.chapter`) | What the player learns | What moves it on |
| --- | --- | --- |
| `crypt` | Rowan says to end the Warden. Half a note in the hub says so too: "…kill the Warden." The Warden asks whether the hero brought it. The other half of the note lies at the top of the stairs: "…whatever you do, do not…" | Reaching the end of the road home |
| `shore` | The Warden is dead, and the dead still walk. Vale knows the crown and reads Wren's chart (`chartRead`), and Elin opens the coast road. Wren comes out in the harbor and says what they did. | The captain's chest with the other half, then the cliff path |
| `ravenrest` | The dead are in the village, and they are after the crown. Rowan, Elin, and Vale are still in it. | The risen Warden, and then its grave (`crown-rest`), where both halves go back |
| `home` | The dead lie down where they stand, and it is morning. | Speaking with Wren, which wins the run |

Nobody has to sit on a throne: the crown only has to be whole and with the Warden.

The gate to the square opens once the yard, the market, and the forge are clear. A tale
with a `gift` is somebody who hides in one of them. As soon as that room is clear they
come out and help for the rest of the night, whether or not the hero speaks with them:
12% more damage, 12% less damage taken, or abilities 12% sooner (`GIFT_EFFECTS`). Like the
strength of the wings, that follows from who is still standing, so nothing is stored.

`storyRole` and `storyStep` in the shared rules decide who in the village matters next
and what talking to them does. What people in the village say is in `src/main.js`, and a
villager with a `chapter` is only there while it lasts.

`tales` in `world.json` holds the notes and Wren in the harbor, with their words. Nobody
has to find them: Vale and the objectives say what matters. An enemy with `mutters` is
one of the dead, and a boss with a `greeting` says it when the fight begins.
`src/tales.js` shows all of that.

## Who lives there

| Place | Lives there | Boss | Champion |
| --- | --- | --- | --- |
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
champions adds one more.

Every level also adds 4% (`growth`) to the vitality and the damage a hero starts with. A
room's `strength` multiplies the health of whoever lives in it, and its `might` the damage
they deal. Both rise along the way.

A skill has two levels in `levels`, and the rest in each of its two `versions`: at level 3
the hero picks one. There are five in all, or three in a branch with a `style`. Every level only names what it changes about
the one before. The words of a skill are one `text`, whose `{blanks}` are filled with the
numbers of the level on show, so words and numbers cannot disagree. A skill `needs` a level of the first
one in its branch, and only that. Two skills that want the same key are `rivals` through
`claims`: whoever has Pyroclasm cannot learn Glacial Nova.

A branch with a `style` is a way to fight. Its `moves` are the chain of key 1, in the order
of `at`, so a skill can put a new move between two others. `src/game/styles.js` runs the
chain, and `style-berserker.js` and `style-knight.js` know what the moves do. The branch with the most points leads (`styleBranch()`), and a hero without one
fights with the `style` of the hero. Its nine skills stand in `row` 0, 1, and 2, which open
with 0, 4, and 10 points in the branch (`ROW_POINTS`). A skill with `onlyWith` sleeps while
another branch leads, unless the hero has one of the skills it names. So far only the
Berserker and the Knight have such branches.

`learned` is a list in the order things were learned, such as `['shatter', 'shatter',
'shatter.deep_freeze']`: one entry per level, and the third says which version it is.

Every branch ends in an `ultimate`. One of the three unlocks at level 13 (`ULTIMATE_LEVEL`),
in a branch with 8 points in it (`ULTIMATE_POINTS`), and stays for the run as `ultimateId`.
With one open it unlocks by itself once the room is quiet; with more, the player says which.
Its bar starts full, and it goes off once for show, which hurts nobody. `share` in its data says how
much health it takes from an ordinary enemy, a big one (`TOUGH_HP` or more), and a boss, all
its blows together. When each blow falls is in `src/game/ultimate.js`, and what it looks
like in `src/ultimate-show.js`.

Vitality is part of the choice of hero: 180 for the Berserker, 135 for the Knight, 95 for
the Beastmaster, and 80 for the Mage. A test plays the whole run with every branch first,
and fails if somebody falls or if the slowest takes 1.75 times as long as the fastest.

## Adding things

- **A group.** Add an entry to `encounters.<room>`: a name and
  `[enemy, x, z, wave]` for everyone in it, measured from the middle of the room. A
  test keeps the groups of a room within four experience of each other, and another
  walks to everyone in it.
- **An enemy.** Add a profile to `enemyProfiles`, a model to `assets`, and, if the
  model is new, its clips in `src/foe-bodies.js`, where its colors go too. Moves are described at the top of
  `src/game/foes.js`. A cast that key 2 can break has to leave every hero 0.4 seconds
  to react, which a test checks.
- **A skill, or a version of one.** Add it to a branch in `world.json`. `src/hero-data.js`
  knows which numbers an ability may have, and refuses the rest. An ability that should look
  different names a `look`, which is drawn in `src/skill-show.js` or `src/version-show.js`; a
  test uses every one of them and fails if there is nothing to see.
- **A note, or somebody to meet.** Add it to `tales`: a room, a position, and one text
  for every press of E. A person needs a model, a height, and a role, and comes out of
  hiding at `from` once the room is clear.
- **A trap.** Add it to its room's `traps`. It warns first, and hurts enemies more
  than it hurts the hero.
- **Furniture.** `src/game/room-decorations.js`. Run `node --test
  tests/crypt-builder.test.mjs` afterwards, because the headless game knows no
  furniture. Then look at it: `npm run scene -- shoreHarbor --bare`.
