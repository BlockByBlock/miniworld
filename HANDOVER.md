Not to be merged.

# Druid: Still Wild, Old Tree, a weaker Healing Grove

Base 4c1a5e6. The WIP commit before this one has all code. All three parts are built and work in
the game. What is left is the numbers of Still Wild and the Grove, and the checks after that.

## The task, word for word (the owner decided 1 to 3)

The Druid is the easy class: none of its three paths (Nature, Predator, Guardian) lost a game of 48 on Heroic, and hardly drinks. So its many safety skills can't be felt. The Druid's skills are shared by the three paths, see src/data/heroes/druid.json and src/game/style-druid.js. The owner decided the following; build exactly this.

1. Thick-skinned goes. In its place: STILL WILD. For about 5 seconds after you turn human again you keep a part of the animal: your spells hit about 30% harder, and the claws, horns, or teeth of the animal you were strike along with key 1. Attack instead of more safety. Use the forms' own words (wolf, bull, cat, and whatever the other paths turn into) and existing effects. Two different level-3 versions.
2. Evergreen (a deadly blow turns you into a sprout that grows back; never needed in 18 games) goes. In its place: OLD TREE. When you fall below about 30% of your health, a tree grows beside you for about 10 seconds. It draws the enemies and holds them with its roots. Needs a fair wait (for example once in 45 to 60 seconds). Like the other companions that draw enemies, it should have health of its own. No new mesh or material built in a fight: look at what the game already has (the Druid's thorns, roots, spell-shapes, the treant or tree models already loaded) and build it once, prewarmed. Two different level-3 versions.
3. In Bloom (bigger, stronger Healing Grove) stays as it is. Instead, the Healing Grove itself gets weaker, so that In Bloom is felt: without the skill the Grove heals clearly less, and with it at level 3 about as much as today. Measure what each level gives. Remember: nothing in this game heals by itself after a fight except this Grove, and the Druid must stay the easy class.
Seedlings, Deep Reserves, Quick Change, Parting Roots, and Held Tight stay as they are.

Clean out completely what you remove (fields, checks, effects, sounds, tests, texts). A saved game with the old skills gives the points back (src/save-game.js, hasLostSkills; test it).

TARGETS, each of the three paths: label Easy, 0 to 4 of 48 lost on Heroic; boss and crowd seconds within 6% of now (Heroic: Nature 47.6 / 26.7, Predator 43.3 / 27.3, Guardian 56 / 30.7); Standard always won. Leaving out Still Wild makes each path at least 3% slower; leaving out In Bloom costs clearly more health or drafts (at least 15%); Old Tree may be needed rarely, but show how often it comes up in a game. tests/support/druid-player.mjs plays the Druid in simulations; teach it only what the changes need.

Also asked: a separate commit for each of the three. Report: worktree path, commit hashes, every
number changed (old to new), results before and after (Heroic of 48, boss and crowd seconds), what
each check said, what the pictures show and the path of the best one, what failed or was not
checked, the leave-one-out rows of the three skills for each path, and their final texts.
Rules of the brief: no push, nothing on GitHub; never commit node_modules (a link, untracked);
denied and not to be worked around: git --hard, git checkout -- / ., git restore, git clean, git
stash drop/clear, force pushes, edits to .claude/hooks, .claude/settings*.json, scripts/check.sh.
Never loosen a check. Do not run tests/full/hero-balance.test.mjs (the main session does).
Simulations: one at a time, `taskset -c 0,1`. 48 games for what is reported, fewer to find the way.

## Done

- Still Wild: src/game/style-druid.js (`wildTimer`, `wildAs`, `wildness`, `followUp`), `remains` in
  src/game/heroes.js, `stillWild` in src/hero-data.js, HUD chip, icon, effects `strikes-along`.
  The strike is a blow of its own, `strike: { damage, wardenDamage }`, not a share of the animal's.
  Versions: Tooth and Claw (harder strike), Running Wild (longer, and everyone within 3 m).
- Old Tree: passive `treeHelp` and companion `oldTree` (src/data/heroes/shared.json, role decoy,
  field `grows`), `callTree`/`closeRoots`/`tickTree` in style-druid.js. In an animal form the kit now
  keeps companions, or the tree would go when the hero changes. The body is the pine the game has
  loaded, dyed green once when it is built (src/client/companions.js). Versions: Deep Roots (holds
  again every 3.5 s), Timber (crashes down when felled or over).
- Thick-skinned and Evergreen are gone from rules, data, effects, tests. Old saves get the points
  back (tested in tests/save-game.test.mjs).

## Left, file by file

- src/data/heroes/druid.json: still holds the numbers of run f, NOT the best set. Put in set i (below).
- tests/support/druid-player.mjs: `staysHuman` is the newest habit ("does not wait in the grove,
  unless the human still needs it"). Run j used it, with set i, and it is the one to keep. Its
  header comment (Nature is human while there is a grove to stand in) has to match what you keep.
- README.md: not compared with the changes yet.
- The three commits: handover/still-wild-only.patch (from base, `patch -p1`) is Still Wild alone, with
  the numbers of run f and the old `isInGrove || isGroveReady` habit. 92 tests of druid, world-data,
  and save-game passed on it. Then Old Tree, then `healPct` of the Grove.

## Numbers tried (Heroic, boss/crowd seconds; all rows in handover/log.txt)

Written as level 1, level 2, Tooth and Claw, Running Wild. Strike = damage/wardenDamage.
Level 1 lasts 4 s, level 2 lasts 5 s. Grove = healPct per half second (was 0.035).

| Run, games | Still Wild | Grove | Nature | Predator | Guardian |
| --- | --- | --- | --- | --- | --- |
| before, 48 | | .035 | 47.6/26.7, lost 0, drafts 6.2 | 43.3/27.3, 0, 5.7 | 56.0/30.7, 0, 3.8 |
| a, 12 | pct .2 .3, strike 30% 50% of the animal's, 100%, 8 s | .035 | 42.5/26.5 | 39.3/25.6 | 47.7/29.4 |
| f, 48 | pct .15 .25, strike 8/5 12/8, 24/16, 7 s | .022 | 45.8/26.9, 4, 8.5 | 40.7/26.1, 1, 5.0 | 51.9/29.8, 0, 3.3 |
| g, 48 | pct .2 .3 (Tooth .4), strike 6/4 8/5, 16/10, 7 s | .027 | 45.9/26.8, 2, 8.2 | 40.9/26.0, 1, 5.6 | 52.2/29.7, 1, 3.8 |
| i, 24+24 | pct .15 .25, strike 5/3 7/5, 14/9, 6 s | .027 | 43.9/26.6, 1, 5.0 | 41.35/26.3, 2, 6.2 | 52.9/29.75, 1, 3.75 |
| j, 48 | as i, with the habit that is in the file now | .027 | 45.5/26.8, 0, 7.3 | not run | not run |

Run i is the mean of crypts 1-12 and 13-24 (the second half was not written to log.txt), and its
Nature used another habit: with Still Wild it never waits in the grove. a, f, g used the old habit.

Leave one out, run f, 48 games (boss/crowd, all fight time, health lost, drafts, games lost):

| Left out | Nature | Predator | Guardian |
| --- | --- | --- | --- |
| Still Wild | 47.3/26.9, time +2.1%, lost 2 | 43.2/27.0, +5.3%, lost 1 | 55.6/30.7, +5.1%, lost 0 |
| In Bloom | 45.8/27.4, health -19%, drafts 8.5 to 14.4, lost 3 | 41.0/26.3, +6%, 5.0 to 10.3, lost 1 | 52.8/30.2, +3%, 3.3 to 8.9, lost 2 |

Old Tree comes up 0.23 (Nature), 0.48 (Predator), 0.42 (Guardian) times a game in run f. Old Tree
was never left out in a simulation, and Standard was never simulated.

**Best so far: set i with the habit that is in the file now** (run j), also as an edit in
handover/i.py. Boss and crowd are within 6% for all three paths: Nature -4.4% and 0%, Predator -4.5%
and -4%, Guardian -5.5% and -3%. The habit only changes Nature, so the run i rows of the other two
should hold. Not shown yet: that each path is 3% slower without Still Wild. Against the run f rows
without it, bosses take Nature 4%, Predator 4%, and Guardian 5% longer, but Nature's crowds are no
slower, so over all fights Nature may stay below 3%.

## What saves time

- Nature gains little with the old habit because only 12% of its damage falls into the wild seconds
  (Guardian 22%): it stays human in the grove long after they are over. pct hardly moves it.
- The habit alone is worth a lot. Nature with Still Wild's numbers near zero: 45.9/27.4 with the
  habit of run i (24 games), and 41.6/25.2 when it changes back and forth as often as it can (16
  games). So a Nature player who keeps changing was already faster than the test player shows.
  With real numbers (run h: as g, Tooth without .4) that one gets to 35.8/21.8. Worth telling the owner.
- Guardian gains about 3% just by staying human for the wild seconds (run c2, numbers near zero).
- In Bloom gives 8.8%, 10.6%, and 12% (Great Garden) of vitality a second, unchanged. The Grove
  alone gave 7%; .027 gives 5.4%, .022 gives 4.4%.
- Nature has `"challenge": "normal"` in druid.json, and had it before. The task says Easy for each path.
- Level-3 versions must differ from level 2 in the text's rounded numbers, or the data check fails.
- A hero beside the tree still dies from a boss's area attack; the tree only draws blows aimed at them.
- bash handover/run.sh <tag> "<python edit>" <crypts> <from> heroic|standard <skills left out|none>
  "<paths>" "<events to count>" copies the worktree, edits the copy, and plays it. 24 crypts = 48
  games; three paths take 4 to 8 minutes while others use the computer.
- **Paths to our scratch folder (/tmp/claude-0/s/137143294820/scratchpad/druid3) and to this worktree
  in handover/*.sh and *.mjs have to be changed.** sim.mjs reads the copies in its folder v/.

## Checks

Run on the code with run f's numbers and the old habit: all 492 quick tests passed, lint clean, build
fine, browser tests heroes and skills 22 of 22. After that only a comment in druid-show.js and the
habit in druid-player.mjs changed. All of them have to run again with the final numbers.

Played in the harbor on Heroic: the wolf and the bull strike along (the number and a bite or a ring at
the enemy, easy to miss), the tree grows, holds, draws blows, withers, and as Timber crashes for 472;
it does not come a second time while it waits (43 s left). No page errors, no new programs or geometries.
Texts of Still Wild, Old Tree, and In Bloom in version one fit the panel; the longest one, Timber,
was not looked at. Pictures: shots/ in the scratch folder, best t-crash0.png and shoreHarbor-2-tree1.png.

Still to run: set i with the final habit on 24 crypts with still_wild, in_bloom, old_tree left out;
Standard, 48 games; all checks above; the Timber panel; README.
