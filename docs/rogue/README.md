# The Rogue's two looks

Chosen for the class in [issue 21](https://github.com/BlockByBlock/miniworld/issues/21).
Nothing in the game uses them yet.

| Path | Model | Its colors | How it looks |
| --- | --- | --- | --- |
| Blade Dancer | `rogue.glb` | `rogue-blade-dancer.webp` | [blade-dancer.webp](./blade-dancer.webp) |
| Shadow | `rogue_hooded.glb` | `rogue-shadow.webp` | [shadow.webp](./shadow.webp) |

The models and the color files are in `public/assets/models/chars/players/`.

- Each color file takes the place of the whole picture on the model. Both models read
  that picture the same way, so nothing else about them changes.
- Load it with `flipY = false` and `colorSpace = SRGBColorSpace`, as a picture inside a
  model is. Otherwise the colors land on the wrong parts.
- Put it on a copy of the material. Tinker Vale wears `rogue.glb`, and Wren, the
  Wreckers, and Mother Gall wear `rogue_hooded.glb`. Make the copy before a fight, as
  `prepareIron()` in `src/bodies/character-fx.js` does.
- The purple glow around the Shadow's edges is not in the colors. The game has to add it.
- The two pictures here were drawn outside the game, so its light will look a little
  different.
