# Models that wait for their chapter

These were made for this game in Blender. No chapter shows them yet, so they are not in
`src/data/assets.json` and the game never loads them. Whoever builds the chapter adds the
key there, and gives `src/asset-order.js` the place that shows it.

| Model, in `public/assets/models/` | For | What it is |
| --- | --- | --- |
| `creatures/raiders/digger.glb` | Canyon, issue 28 | Heavy, with a pickaxe |
| `creatures/raiders/blaster.glb` | Canyon, issue 28 | Throws dynamite |
| `creatures/raiders/handler.glb` | Canyon, issue 28 | Leads a dinosaur on a chain |
| `creatures/raiders/paymaster.glb` | Canyon, issue 28 | Keeps the money: a purse, a ledger, a chest |
| `creatures/raiders/foreman.glb` | Canyon, issue 28 | The boss, with a whip for his dinosaur |
| `shared/villagers/harbor_trader.glb` | Harbor, issue 27 | Sells from a big pack |
| `shared/villagers/lost_traveler.glb` | Escort jobs, issue 27 | Somebody to bring home |
| `shared/heroes/necromancer.glb` | Necromancer, issue 31 | The hero |
| `shared/heroes/necromancer_devil.glb` | Necromancer, issue 31 | What the hero rises as: the same crown, hair, and robe in tatters |
| `creatures/undead/bone_giant.glb` | Necromancer, issue 31 | One big helper made of bones |
| `creatures/monsters/strong_demon.glb` | Necromancer, issue 31 | One big helper in broken chains |
| `shared/heroes/dragon_knight_gold.glb` | Dark and Dragon Knight, issue 22 | Before a path leads |
| `shared/heroes/dark_knight.glb` | Dark and Dragon Knight, issue 22 | When the dark path leads: an iron skull with horns, and souls burning in a cage of ribs |
| `shared/heroes/dragon_knight.glb` | Dark and Dragon Knight, issue 22 | When the dragon path leads: the head of a dragon for a helmet, wings, a tail, and claws that burn. The claws are its hands, so it holds no weapon |
| `shared/heroes/rogue_shadow.glb` | Rogue, issue 21 | When Shadow leads: a hood, purple eyes, and a cape that turns to smoke |
| `shared/heroes/rogue_blade_dancer.glb` | Rogue, issue 21 | When the Blade Dancer leads: silk in the colors of a sunset, a lotus, and bare feet |
| `shared/heroes/rogue_master_assassin.glb` | Rogue's third path, issue 21 | An old master with half a mask of iron. The blades at the wrists are part of the body, so it holds no weapon |
| `shared/weapons/dagger.glb` | Rogue, issue 21 | One for each hand |
| `shared/weapons/shadow_dagger.glb`, `shared/weapons/dancer_blade.glb` | Rogue, issue 21 | For Shadow and for the Blade Dancer, one for each hand |
| `shared/weapons/assassin_bomb.glb` | Rogue, issue 21 | The Master Assassin's bomb. Lies on the floor, many at once, so draw all of them as one `InstancedMesh`. Unlike the other weapons it has its origin in the middle of its underside (`tools/kaykit/models/build_assassin_bomb.py`) |
| `shared/weapons/soul_scythe.glb` | Dark and Dragon Knight, issue 22 | For `dark_knight.glb`. Taller than the knight |
| `shared/weapons/scythe.glb` | Dark and Dragon Knight, issue 22 | |
| `shared/weapons/dragon_wings.glb` | Dark and Dragon Knight, issue 22 | Hangs on the `chest` bone. The origin is between the shoulder blades |
| `shared/props/job_board.glb` | Jobs, issue 27 | For the square. An easy, a fair, and a dangerous job, with a green, a gold, and a red seal |
| `shared/props/lotus.glb` | Rogue, issue 21 | The Blade Dancer's Lotus, which draws enemies and poisons them |
| `shared/beasts/dino_collar.glb` | Canyon, issue 28 | An iron collar with a broken chain, for the gang's dinosaurs |
| `shared/weapons/pickaxe.glb`, `shared/weapons/dynamite.glb` | Canyon, issue 28 | To drop, to throw, or to lay on the ground. The digger and the blaster already hold their own |
| `creatures/raiders/outlaw.glb` | Bandit / Outlaw (KayKit-style) | A bandana-masked bandit in a belted vest, wide-brim hat, shoulder cape, and crooked-guard saber (`tools/kaykit/models/build_outlaw.py`) |

How they fit in:

- The people have the 23 bones of the heroes, so every clip in `hero_clips.glb` plays. The
  bone giant takes its clips from `skeleton_warrior.glb`.
- Most of the models above are painted with one color chart, and `shared/villagers/vale.glb` carries
  it (run `npm run sync:assets` after adding a model to `assets.json` so `asset-deps.json` pulls
  its lenders automatically). `creatures/raiders/outlaw.glb` carries its own KayKit-style `8×4`
  vertical-gradient atlas so it loads standalone.
- Each is one draw call, or two where something glows.
- Weapons have their grip at the origin and the blade up, like the others in `shared/weapons/`.
  What a person holds in the model is part of the body.

The collar is a ring as wide as a neck. Hang it on a dinosaur's `Neck` bone with these:

| Dinosaur | `position` | `quaternion` | `scale` |
| --- | --- | --- | --- |
| Raptor | `[0, 0, -0.0002]` | `[0, 0.9999, 0, -0.0122]` | `[0.0049, 0.005, 0.0052]` |
| T. rex | `[-0.0033, -0.0002, -0.0267]` | `[0, 1, 0, 0.0002]` | `[0.6533, 0.693, 0.735]` |
| Triceratops | `[-0.0117, 0.2802, 0.1054]` | `[0, 0.9999, 0, -0.0156]` | `[1.0325, 1.0613, 1.0908]` |
| Stegosaurus | `[-0.0057, 0.756, -0.0399]` | `[0, 1, 0, -0.0083]` | `[0.35, 0.4287, 0.525]` |

## What a hero wears for a branch

Once the ultimate of a branch is the hero's, they wear the `look` of that branch in
`src/data/heroes/`: a whole body, a weapon, and something for the other hand. The Knight has
three, `knight_duelist.glb`, `knight_bastion.glb`, and `knight_paladin.glb`. So has the
Berserker: `berserker_blood.glb`, `berserker_thrower.glb`, and `berserker_earthshaker.glb`,
the Mage: `mage_fire.glb`, `mage_frost.glb`, and `mage_time.glb`, the Beastmaster:
`beastmaster_pack_leader.glb`, `beastmaster_aqua_master.glb`, and `beastmaster_sniper.glb`,
and the Druid: `druid_nature.glb`, `druid_predator.glb`, and `druid_guardian.glb`. A branch
without one leaves the hero in their own clothes.

- `height` keeps the person as tall as before, so a helmet, a halo, or a bare head changes it.
  It is the height of the new model times 1.85 / 2.543 for a Knight, 2.0 / 2.398 for a
  Berserker, 1.95 / 2.655 for a Mage, 1.9 / 2.275 for a Beastmaster, and 2.15 / 2.7545 for
  a Druid, the scales of `knight.glb`, `barbarian.glb`, `mage.glb`, `ranger.glb`, and
  `druid.glb`.
- A weapon without `stow` stays in the hand between fights.
- `upright` is for a tall shield. The moves of the heroes turn a shield on its side, and this
  one stays on its feet.
- `flies` is for an axe that is thrown: those in the air and on the floor look like it.
- `halo` says that what shines on the body is a halo, and it goes dark during an ultimate that
  changes the hero's form. Glowing eyes stay lit.

## Making new models in the KayKit style

See [kaykit-style.md](./kaykit-style.md) for measured proportions, shading rules, and color
ramps across all five bundled KayKit packs, `.claude/skills/kaykit-models/SKILL.md` for the
step-by-step workflow, and `tools/kaykit/` for the modular base-character & swappable parts
assembler (`assemble.py`, `character_builder.py`, `parts/`, `recipes/`), low-level Blender
primitives (`kaykit_kit.py`), reference unpacker (`unpack-ref.mjs`), GLB packer
(`pack-model.mjs`), budget validator (`check-model.mjs`), and side-by-side comparison renderer
(`compare-render.py`).
