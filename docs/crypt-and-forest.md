# The crypt, the forest, and the shore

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
 Cliff Path ◀─ Drowned Bell ─ Field of Anchors ─ Broken Hold ─ Ships' Graveyard ─ Widow's Reef ★
```

- ★ marks a champion. Those rooms are optional, their gates carry a sign, and each
  champion is worth a skill point.
- Each side wing is a ring. Its last gate opens from the boss's side, once the seal
  is taken.
- The wing left for last has 30% more health and hits 25% harder, except for its
  champion. This follows from the seals, so nothing about it is stored.

- The crypt and the forest are one journey, and the shore is the other. `JOURNEYS` in
  `src/game/world-rules.js` says where each begins and ends. Only the one the hero is on
  is loaded; the next is built while they are in the village.

## The story

Ravenrest once cast two bells from one mold. One hangs in the crypt and keeps the dead
asleep. The other went down with the ship that carried it, and its drowned captain has
begun to ring it. The crypt bell answers.

| Chapter (`state.chapter`) | What the player learns | What moves it on |
| --- | --- | --- |
| `crypt` | The bell below the hill rings, and nobody pulls the rope. Seawater stands in the east wing, far from any shore. The Warden kept a torn sea chart. | Reaching the end of the road home |
| `shore` | A second bell answers from the sea. Vale reads the chart (`chartRead`), and Elin opens the coast road. Every toll calls up more of the crew. | The captain's chest, then the cliff path home |
| `home` | Both bells are silent. | Telling Rowan, which wins the run |

`storyRole` and `storyStep` in the shared rules decide who in the village matters next
and what talking to them does. What people say is in `src/main.js`.

## Who lives there

| Place | Lives there | Boss | Champion |
| --- | --- | --- | --- |
| All of the crypt | Husks, guards, reavers, shieldbearers, ringers, menders | | |
| West | Imps that blaze out, fiends with fire lances | The Ashen Tyrant | Slagheart |
| East | Toads that pounce, spitters | Old Gulper | Greedmaw |
| North | Wraiths that appear behind you, spiders, callers who raise the dead | The Crypt Warden | Broodmother |
| Forest | Thornstalkers, spiders, tribal shamans, ogres | Gloamwing | |
| Shore, up to the pier | Crabs, shellbacks behind their shields, toads, spitters, wreckers and their brutes | Mother Gall, Old Fathom | Old Barnacle, Blackpowder Bram |
| Shore, past the pier | The drowned crew: deckhands, bosuns, gunners, and the tide singers who mend them; wraiths | Captain Morrow | The Lantern Widow |

## Levels

Rooms pay about 40 experience each, whichever group was drawn. A Standard run reaches
level 15: four points by the first seal, seven by the second, ten when the forest
begins, twelve back in the village, and fourteen at the end. Each of the six champions
adds one more, and fifteen fill the tree.

## Adding things

- **A group.** Add an entry to `encounters.<room>`: a name and
  `[enemy, x, z, wave]` for everyone in it, measured from the middle of the room. A
  test keeps the groups of a room within four experience of each other, and another
  walks to everyone in it.
- **An enemy.** Add a profile to `enemyProfiles`, a model to `assets`, and, if the
  model is new, its clips in `src/foe-bodies.js`, where its colors go too. Moves are described at the top of
  `src/game/foes.js`. A cast that key 2 can break has to leave every hero 0.4 seconds
  to react, which a test checks.
- **A trap.** Add it to its room's `traps`. It warns first, and hurts enemies more
  than it hurts the hero.
- **Furniture.** `src/game/room-decorations.js`. Run `node --test
  tests/crypt-builder.test.mjs` afterwards, because the headless game knows no
  furniture. Then look at it: `npm run scene -- shoreHarbor --bare`.
