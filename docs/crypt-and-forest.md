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
 Cliff Path ◀─ Captain's Wreck ─ Field of Anchors ─ Broken Hold ─ Ships' Graveyard ─ Widow's Reef ★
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
| `shore` | The Warden is dead, and the dead still walk. Vale knows the crown and reads Wren's chart (`chartRead`), and Elin opens the coast road. Wren comes out in the harbor and says what they did. | The captain's chest with the other half, then the cliff path home |
| `home` | Wren waits by the gate. | Speaking with Wren, which puts the crown back and wins the run |

This ending stands in for a longer one: the dead overrun Ravenrest while the hero is at
the shore, and the Warden, risen, is the last fight.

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
- **A note, or somebody to meet.** Add it to `tales`: a room, a position, and one text
  for every press of E. A person needs a model, a height, and a role, and comes out of
  hiding at `from` once the room is clear.
- **A trap.** Add it to its room's `traps`. It warns first, and hurts enemies more
  than it hurts the hero.
- **Furniture.** `src/game/room-decorations.js`. Run `node --test
  tests/crypt-builder.test.mjs` afterwards, because the headless game knows no
  furniture. Then look at it: `npm run scene -- shoreHarbor --bare`.
