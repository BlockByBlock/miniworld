Not to be merged.

# Handover: Boulder fills the Tremor, and Rubble (Earthshaker)

The work is in the commit before this one, "WIP: Boulder fills the Tremor, Rubble" (49e2dd4), on top of
b4c0167. The rules, data, effects, and numbers are written. The tests are not adapted, and nothing has
been looked at in the real game. This file and `handover/` are a commit of their own, to be left out.

## What the owner decided (the coordinator's message, in full)

> BUILD EXACTLY THIS
> 1. Boulder fills the Tremor: every enemy the rock rolls over adds a step, a boss adds three, up to the usual 5. So you throw first and can jump right after it. It should be worth learning on its own.
> 2. Two Boulders goes. Boulder itself throws two rocks from level 2 on, the second at somebody else if there is anybody. Keep two level-3 versions of Boulder that play differently and are equally good; you may take ideas from Three Boulders and Rock After Rock.
> 3. The rock shatters at the end of its way, or at the first boss it meets: everyone within 3 metres takes half of its damage. Decide simply what happens to somebody who was rolled over and stands at the end, and say it in the text. The burst should look like one, with the existing effects.
> 4. New skill in the free place (same row): RUBBLE, without a key. Every jump leaves stones standing around for about 6 seconds. Your next bash smashes those near you, and the splinters hit everyone around them. Two level-3 versions that play differently. The stones have to be seen on the floor and go away when they are used: instanced or through the existing effects, no new mesh, material, or allocation per jump. They block nobody's way, and the client and the headless core use the same rules. With Second Jump, say how many stones there can be at most.
> Clean out Two Boulders completely (data, fields, checks, icon if nobody uses it, tests, texts, README if it names it). A saved game with it gives the points back (src/save-game.js, hasLostSkills; test it). src/game/style-berserker.js is also being changed for Blood by another helper: touch only what you need. Two saved-game versions may be bumped at the same time by several helpers; do it the way the file does it now, and I put them together.
>
> TARGETS. The path as a whole stays as strong as now (Heroic: 1 of 48 lost, boss 39.3 s, crowd 17.4 s; within 4%, and not safer on Standard than now, so that Time keeps its 7th place in health lost). Left out on its own, each of Boulder, Rubble, and Second Jump makes the path at least 3% slower or costs at least 8% more health, and none is a must. Above all: Boulder learned without Rubble, and Rubble learned without Boulder, are both better than neither.
> The simulated player should throw the rock when it makes sense for the Tremor (src/game/delve-route.js, only if needed and without changing other paths).
>
> Checks, pictures, commit, and report as the first time. Run simulations as `taskset -c 0,1 node ...`, one at a time.

Old numbers, Heroic: with both old skills 1 of 48 lost, boss 39.3 s, crowd 17.4 s. With only the old
Boulder the boss took 44.5 s, with neither 42.1 s, so Boulder alone was a trap.

"Checks, pictures, commit, and report as the first time" means: quick tests, lint, build, browser tests
`heroes` and `skills`, play it after `.claude/skills/verify/SKILL.md`, look at the skill panels at
1280x720, commit in the worktree without a push, and report old and new numbers.

## Done

- `src/data/heroes/berserker.json`: new Boulder, Rubble in place of Two Boulders, all numbers (below).
- `src/game/style-berserker.js`: `bashed`, `leaveStones`, `smashStones`, `tickStones`, `hurl`,
  `throwBoulder`, and the events `rolled-over`, `boulder-shatters`, `next-boulder`. `MOST_STONES = 12`.
  `shakeGround` does nothing without `style.tremor`, because Blood and Thrower can learn Boulder, too.
- `src/game/combat.js` (1,573 lines, may not pass 1,600): a bash calls `styles.bashed`, `leaveBehind` clears
  the stones, and `damagePct` of a blow is gone, here, in `src/game/lasting.js`, and in `src/hero-data.js`.
- `field.room()` is new in `src/client/combat-effects.js`, `src/game/game-core.js`, and
  `tests/support/arena.mjs` (option `room`, null unless given).
- `src/hero-data.js`: checks for `bossTremor`, `shatter`, and `rubble`.
- `src/effects/berserker-props.js`: the stones are in the same instanced mesh as the rocks (2 + 12), drawn from
  `state.combat.stones`, which `src/client/ability-visuals.js` passes on.
- `src/effects/berserker-show.js` and `combat-show.js`: `boulderShattered` and `stoneSmashed`, from existing
  strokes, with the sounds `meteor` and `crash`.
- `src/ui/skill-icons.js`: `twoBoulders` is gone, `rubble` is new.

How I filled what the message left open:

- Whoever was rolled over and stands at the end takes both. The text says so.
- A throw makes the jump the next blow (`prime`), unless the next move is one that follows a jump. This is
  my addition, so that "jump right after it" is true. The text says so. Mention it in the report.
- The rock stops at the wall of the room and at the first boss. Nobody behind that boss is rolled over.
- At level 2 and up, if there is nobody else, the second rock goes for the same enemy.
- Boulder's versions keep their ids, so saves with them stay valid: `landslide` (wide and heavy, every 12 s)
  and `fire_rock` (weaker, burns, every 7 s).
- Rubble's versions: `hail` (4 stones a jump, splinters fly 4 m) and `solid_ground` (every smashed stone also
  adds a Tremor step). At most 9 stones, 12 with `hail`; the oldest go first. Every jump of a Second Jump
  leaves stones, too. An enemy near several stones is hit once, with the damage of all of them.

## Left, file by file

- `tests/skills.test.mjs`
  - about 1753-1775: the boulder test still uses `two_boulders` and `three_boulders`. Needed: a step for
    each enemy, three for a boss, the second rock at somebody else, shattering at the wall and at a boss,
    both hits, and that Blood or Thrower can throw it without a Tremor.
  - about 2015: `upTo('berserker', 'two_boulders')` needs another skill with `improves`.
  - new: Rubble (stones, the most there can be, gone after 6 s, smashed by a bash, both versions).
- `tests/save-game.test.mjs`, about 196: copy the Stormhawk example for Two Boulders. Unknown skills are
  dropped and their points given back already, so I expect no new save version is needed. Not tested.
- `tests/world-data.test.mjs`, about 476: bad values for `shatter`, `bossTremor`, and `rubble`.
- `tests/hero-props.test.mjs`, about 77-95: stones are drawn and go away; a boulder now vanishes at the end
  of its way instead of sinking.
- `src/game/delve-route.js` is unchanged. See "a2" below.
- `README.md`: does not name Two Boulders. Whether the Earthshaker row (about line 148) still fits is open.

My only run of the quick tests, before the last changes: 487 of 491 passed. Failed: 356 (the boulder test),
364 (the keys test), 389 "whatever happens in a fight of any hero can be drawn", and 400 (lint). Lint named a
second handler called `shattered` in `combat-show.js`, which Frost already has. I renamed mine to
`boulder-shattered`, which should mend 400 and probably 389. Neither has been run since.

## Numbers in the commit (damage / against bosses)

| What | Old | New |
| --- | --- | --- |
| Bash 1 and 2 | 30/19 | 29/18 |
| First jump | 26/21 | 22/17 |
| Rock Hard, per step: levels 1, 2, `solid_rock`, `sharp_edges` | .09, .12, .15, .12 | .08, .11, .14, .11 |
| Boulder 1 | 85/61, stun .8/.33 | 70/40, stun .6/.25 |
| Boulder 2 | 130/94, one rock | 100/55, two rocks |
| `landslide` | 200/144, stun 1.2/.45 | 220/120, stun .9/.35 |
| `fire_rock` | 180/130, burn 100, stun .9, 12 s | 90/50, burn 60, stun .6, 7 s |
| Rubble 1, 2 | - | 18/6, 30/9, 3 stones |
| `hail` | - | 34/9, 4 stones, 4 m |
| `solid_ground` | - | 50/18, +1 step a stone |

## What I measured

"v1" and "v2" take the first or second version of every skill. "Hurt" is the health lost.

f2 is the commit, but with the longer stuns (.8/.33 and 1.2/.45). Heroic, 24 crypts:

| | boss | crowd | hurt | lost | time, hurt against all |
| --- | --- | --- | --- | --- | --- |
| all | 39.0 | 17.1 | 17.0 | 0/48 | |
| without Boulder | 41.6 | 18.1 | 19.7 | 4/48 | +5%, +17% |
| without Rubble | 42.1 | 17.6 | 17.8 | 0/48 | +6%, +5% |
| with neither | 44.7 | 19.0 | 21.2 | 2/48 | +12%, +27% |
| without Second Jump | 40.8 | 18.3 | 20.5 | 1/48 | +5%, +21% |

- By version, all skills: v1 39.7 / 16.6 / 21.0, v2 38.3 / 17.6 / 12.9, none lost. Without Rubble: v1 +8%, +6%;
  v2 +5%, +3%. So f2 meets the targets on time, but Rubble alone lost 4 of 48 and neither lost 2, which I take for
  chance, not proof.
- f1 (as f2, but bashes 30/19): boss 38.8, crowd 17.1, hurt 17.4, 0/48. v2 without Rubble only +3%, 0%.

Standard, health lost, mean of v1 and v2, in crypts 1-12 and 13-24:

| | 1-12 | 13-24 |
| --- | --- | --- |
| old (b4c0167) | 9.6 | 9.35 |
| f1 | 9.4 | 9.35 |
| f2 | 9.25 | 9.35 |
| s7, exactly the numbers in the commit | 9.7 | 9.75 |

That is why I shortened the stuns. **The commit's numbers have no Heroic run of 24 crypts yet.** I had started
it (f3) and stopped it for this handover. The nearest is h3, 12 crypts, with Rock Hard still at the old values:
v1 39.4 / 16.5 / 21.4, 2 of 12 lost; v2 37.9 / 17.1 / 13.0, 0 of 12.

Other tries:

- a0, first guess (Boulder 60/43, 80/58, 140/101, 80/58 + 50; Rubble 14/10, 22/16, 24/17, 32/23), 6 crypts: boss
  34.7, too fast. Rubble was +8% time, mostly against bosses, so its damage against bosses came down.
- a1 and b1, steps on the way: first jump 24/18 and bashes 30/19 gave boss 38.2, crowd 16.8 in b1.
- a2, a player who keeps the rock while the Tremor is at 4 or more and the enemy is within 7 m: boss 37.3 with and
  without it, hurt 15.9 instead of 16.7 in 6 crypts. Little gain, so I left `delve-route.js` alone. It would
  need `tremor` in the `effects` of `describeFight()` in `game-core.js`.

Blood and Thrower can learn Boulder. Heroic, 24 crypts, with a0's Boulder, not the final one: Blood the same as
before (v1 31.3 / 16.6 / 36.1, 3 of 24; v2 41.5 / 22.8 / 54.8, 7 of 24). Thrower v1 33.6 / 22.7 / 27.3, v2 36.5 /
20.3 / 22.9, 1 of 24 each; before 33.4 / 22.5 / 27.2 and 35.9 / 20.1 / 22.5, 1 of 24 each.

## Checks still to run

1. Heroic, 24 crypts, for the numbers in the commit, with the skills left out.
2. Blood and Thrower again with the final Boulder.
3. `node --test tests/*.test.mjs` (takes more than two minutes here), `npm run lint`, `npm run build`, `git diff --check`.
4. `BROWSER_PAGES=2 npm run test:browser -- heroes skills`.
5. The real game: both versions, no page errors, stones on the floor, smashing them, the rock shattering, and the
   panels of Boulder and Rubble at 1280x720. Boulder's text is long and may not fit.
6. The coordinator said that the main session runs `tests/full/hero-balance.test.mjs`, not the helper.

## Good to know

- Time is rated Easy and must be among the 7 least hurt on Standard. It is 7th with 8.9, the Earthshaker was 8th with
  9.6. In the first round the Earthshaker fell to 7.4, which would have pushed Time to 8th. So keep the
  Earthshaker at about 9.6 or more on Standard. Time was not measured again after the merge.
- What moves that number: stuns, Rock Hard, and the protection after a landing (Second Jump: `landed`, half damage for
  1.5 s). That protection is what makes Second Jump worth it: a second jump lands in the middle of the
  enemies and uses up the Tremor, and with it the armour of Rock Hard.
- On key 1 a jump deals about 1,100 to 1,560 damage a second and a bash about 300 (measured before this change). So
  whatever brings the next jump sooner is strong, and the rock's own damage had to come down.
- Six crypts are too few: lost games and 3% of time jump around. Use 8 to 12 to search and 24 to report.
- Every `damage` and `wardenDamage` in the data grows with the hero's level, wherever it stands.

## Scripts in handover/

Their paths to our scratch folder and to this worktree have to be changed first.

- `vary.sh <tag> <python> <paths> <heroic|standard> <crypts> <from> [split]` copies the worktree, changes numbers in the
  copy, and plays it. `LOO=boulder,rubble,boulder+rubble,second_jump` leaves skills out, `a+b` both at once.
  `"pass"` changes nothing.
- `pre.py`: the short names for changing numbers, read by `vary.sh` (`bo`, `bow`, `bst` Boulder; `ru`, `ruw` Rubble; `base`
  first jump; `bash`; `ro` Rock Hard; `la`, `sj` Second Jump; `fw` Full Weight).
- `loo.mjs` and `role.mjs`: the two players that `vary.sh` starts. `role.mjs` also works alone on any folder.
- `look.mjs`: pictures of panels, landing, and boulder. It still clicks `two_boulders`; make that `rubble`.
