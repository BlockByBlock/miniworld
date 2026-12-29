# The crypt and the forest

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

- ★ marks a champion. Those rooms are optional, their gates carry a sign, and each
  champion is worth a skill point.
- Each side wing is a ring. Its last gate opens from the boss's side, once the seal
  is taken.
- The wing left for last has 30% more health and hits 25% harder, except for its
  champion. This follows from the seals, so nothing about it is stored.

## Who lives there

| Place | Lives there | Boss | Champion |
| --- | --- | --- | --- |
| All of the crypt | Husks, guards, reavers, shieldbearers, ringers, menders | | |
| West | Imps that blaze out, fiends with fire lances | The Ashen Tyrant | Slagheart |
| East | Toads that pounce, spitters | Old Gulper | Greedmaw |
| North | Wraiths that appear behind you, spiders, callers who raise the dead | The Crypt Warden | Broodmother |
| Forest | Thornstalkers, spiders, tribal shamans, ogres | Gloamwing | |

## Levels

Rooms pay about 40 experience each, whichever group was drawn. A Standard run reaches
level 13: four points by the first seal, seven by the second, ten when the forest
begins, and twelve at the end. Champions add three more, and all fifteen fill the tree.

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
  furniture.
