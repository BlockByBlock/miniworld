# Crypt redesign: the plan

Not built yet. This records what was agreed and how it is meant to work, so the
work can continue from here. The new models under `public/assets/models` are not
registered in `src/data/world.json`, so the game does not load them.

## Agreed

- Each side wing is a ring that ends at a shortcut back into the Bell Hub. The
  player picks which wing to do first, and the second one is always harder.
- The map stays the same. Each room draws its enemies from a few hand-made groups.
- One champion room per wing is optional and earns an extra skill point. Only its
  gate carries a warning sign.
- Skeletons live everywhere, and each wing adds its own creatures: fire demons in
  the west, frogs and fish-folk in the east, ghosts and spiders in the north.
- The bell in the hub takes back every learned skill, once per run.
- A run should take a person about 15 minutes. Levels keep their current pace.

## Rooms

| Wing | Rooms, in order | Champion room |
| --- | --- | --- |
| West | Burial Hall, Ember Nave, Ossuary, Cinder Court (boss) | Slag Pit, off the Ossuary |
| East | Flooded Hall, Drowned Gallery, Cistern, Tidal Court (boss) | Reliquary, off the Cistern |
| North | Crossing, Silent Archive (key), Hall of Echoes, Warden's Keep | Web Cellar, off the Hall of Echoes |

The way out opens in the Keep after the Warden falls. A run saved on the old map
cannot continue on the new one.

## How enemies should fight

Swarms for skills that hit groups, shields that key 2 breaks, imps that run up and
explode, toads that leap at a marked spot, spitters that shoot along a line, ghosts
that appear behind the hero, and summoners worth interrupting. The rules belong in
one shared module, so the rendered game and the headless core cannot drift apart.
