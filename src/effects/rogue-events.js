// How what the styles of a Rogue report looks and sounds, see style-rogue.js and the three
// beside it. combat-show.js adds these to those of every other hero.

// Shadows that go into one Dark End, and bombs in one pile, before it is worth a word.
const MANY_SHADOWS = 6;
const MANY_BOMBS = 5;

// `bombs` are those on the floor, from rogue-props.js. The rest is what combat-show.js has.
export function createRogueEvents({
  show, bombs, text, playSfx, shake, spotOf, at, yawTo, shout, saysAgain,
}) {
  const spot = ({ x, z }) => ({ x, y: 0, z });
  const over = (enemy, words, color, height = 0.8, kind = 'callout') => text(enemy.root.position, words, color, enemy.height + height, kind);

  return {
    // --- every Rogue ---

    blinked({ from, to }) {
      show.stepped(spot(from), spot(to));
    },
    circled({ from, to, target }) {
      show.circled(spot(from), spot(to), target.root.position);
    },
    'cheap-steal'({ target }) {
      show.struckFromBehind(target.root.position, yawTo(target.root.position), target.height);
      over(target, 'CHEAP STEAL!', '#ffe08a');
      shake(0.14, 1.1);
    },
    nightshade({ center, isBurst, radius }) {
      show.flaskBroke(spot(center), radius, isBurst);
      if (!isBurst) return;
      text(spot(center), 'NIGHTSHADE!', '#c8ff80', 2.6, 'boss');
      playSfx('bomb');
      shake(0.24, 1.8);
    },
    smoke({ x, z, radius }) {
      show.smokeRose({ x, z }, radius);
      playSfx('smoke');
    },
    'missed-in-smoke'({ enemy }) {
      show.wentWide(enemy.root.position, enemy.height);
      if (saysAgain('missed')) over(enemy, 'MISSED YOU', '#d8d0e8', 0.5);
      playSfx('slipped');
    },
    poisoned({ enemy }) {
      show.envenomed(enemy.root.position);
    },

    // --- Blade Dancer ---

    'rising-spin'({ ability, target, isLifted, x, z }) {
      show.roseSpinning(spot({ x, z }), ability.radius, isLifted);
      if (isLifted) show.tossedUp(target.root.position);
      shake(0.12, 1);
    },
    'encore-spin'({ target }) {
      show.roseSpinning(target.root.position, 2.6, true);
      if (saysAgain('encore')) over(target, 'ENCORE!', '#ffc46b');
      playSfx('rising-spin');
    },
    'thrown-down'({ x, z, radius }) {
      show.thrownDown({ x, z }, radius);
      playSfx('bash');
      shake(0.2, 1.5);
    },
    lotus({ x, z, seconds }) {
      show.lotusOpened(spot({ x, z }), seconds);
      playSfx('lotus');
    },
    petals({ x, z, radius }) {
      show.petalsFlew(spot({ x, z }), radius);
      playSfx('lotus');
    },
    troupe() {
      show.twinCame(at());
      shout('ALL TOGETHER!', '#ffc46b', 0.9, 'boss');
      playSfx('waltz');
    },
    crescent({ radius, isBack }) {
      show.crescentFlew(at(), radius, isBack);
      playSfx('rising-spin');
    },
    waltz() {
      shout('BLADE WALTZ!', '#ffc46b', 0.9, 'boss');
    },
    'waltz-leap'({ target, from, to }) {
      show.waltzed(spot(from), spot(to));
      if (target) show.slashed(target.root.position, 1);
      playSfx('dagger');
      shake(0.08, 0.7);
    },
    'waltz-over'({ radius }) {
      show.waltzEnded(at(), radius);
      if (!(radius > 0)) return;
      shout('GRAND FINALE!', '#ff9ec4', 0.9, 'boss');
      playSfx('blade-rush');
      shake(0.28, 2);
    },
    'danced-aside'() {
      show.sidestepped(at());
      if (saysAgain('aside')) shout('DODGED', '#ffc46b', 0.5);
      playSfx('slipped');
    },
    feinted({ share }) {
      show.feinted(at());
      if (saysAgain('feint')) shout(share < 1 ? 'GRAZED' : 'FEINT!', '#ffc46b', 0.5);
      playSfx('slipped');
    },

    // --- Shadow ---

    shadows({ gained }) {
      show.shadowsTaken(at(), gained);
    },
    backstab({ target, isAmbush }) {
      show.backstabbed(target.root.position, yawTo(target.root.position), isAmbush);
      if (isAmbush) over(target, 'AMBUSH!', '#d8c4ff', 0.9, 'boss');
      shake(isAmbush ? 0.24 : 0.14, 1.2);
    },
    'shadow-realm'({ from }) {
      show.shadowsTorn(from.map(spot), at());
      shake(0.14, 1);
    },
    'dark-end'({ target, shadows }) {
      show.darkEnded(at(), target.root.position, shadows);
      if (shadows >= MANY_SHADOWS) over(target, `DARK END ×${shadows}`, '#c9a2ff', 0.9, 'boss');
      shake(0.2 + Math.min(10, shadows) * 0.02, 2);
    },
    scared({ enemy }) {
      show.terrified(enemy.root.position, enemy.height);
      if (saysAgain('scared')) over(enemy, 'TERRIFIED!', '#d8c4ff', 0.6);
    },
    'shadow-stolen'({ enemy, companion }) {
      show.shadeRose(companion ? spotOf(companion) : enemy.root.position);
      playSfx('shade');
    },
    nightfall({ enemy, radius }) {
      show.nightSpread(enemy.root.position, radius);
    },
    'shadow-burst'({ x, z, radius }) {
      show.shadowWentOff({ x, z }, radius);
      playSfx('shade-bursts');
      shake(0.1, 0.8);
    },
    'vanish-ready'() {
      show.readyToVanish(at());
    },
    vanished() {
      show.wentUnseen(at());
      shout('VANISHED!', '#d8c4ff', 0.8, 'boss');
      playSfx('vanish');
    },
    'struck-at-nothing'({ enemy }) {
      show.wentWide(enemy.root.position, enemy.height);
      if (saysAgain('nothing')) over(enemy, '?', '#d8c4ff', 0.6);
      playSfx('slipped');
    },
    'traded-places'() {
      shout('TRADED PLACES!', '#d8c4ff', 0.8);
      playSfx('vanish');
    },

    // --- Assassin ---

    'savage-blow'() {
      shake(0.1, 0.9);
    },
    stab({ ability, target, index }) {
      const isLast = index === (ability.count ?? 1) - 1;
      show.savaged(target.root.position, yawTo(target.root.position), isLast);
      if (index > 0) playSfx('dagger');
    },
    'critical-hit'({ enemy, isHuge }) {
      show.struckTrue(enemy.root.position, enemy.height, isHuge);
      if (isHuge || saysAgain('critical')) over(enemy, 'CRITICAL!', isHuge ? '#ff6b5c' : '#ffb0a0', isHuge ? 1.1 : 0.8, isHuge ? 'boss' : 'callout');
      if (isHuge) shake(0.34, 2.2);
      else playSfx('critical');
    },
    'bomb-dropped'({ bomb, enemy }) {
      bombs.drop(bomb, enemy.root.position);
      show.bombRolled(bomb);
      playSfx('bomb-drops');
    },
    'bombs-off'({ bombs: gone, radius }) {
      bombs.clear();
      show.bombsWentOff(gone, radius);
      if (gone.length >= MANY_BOMBS) shout(`${gone.length} BOMBS!`, '#ff9a6a', 1, 'boss');
      playSfx(gone.length >= MANY_BOMBS ? 'many-bombs' : 'bomb');
      shake(Math.min(0.5, 0.14 + gone.length * 0.03), Math.min(3, 1 + gone.length * 0.15));
    },
    'bombs-gone'() {
      bombs.clear();
      show.fizzled(at());
    },
    assassinate({ target, from, isHidden }) {
      const yaw = Math.atan2(target.root.position.x - from.x, target.root.position.z - from.z);
      show.assassinated(spot(from), target.root.position, yaw, target.height, isHidden);
      if (isHidden) over(target, 'FROM THE SMOKE!', '#ffb0a0', 1.7);
    },
    'back-again'({ x, z }) {
      show.sidledBack(spot({ x, z }));
    },
    'boomerang-step'({ target }) {
      show.waltzed(at(), target.root.position);
    },
    'stepped-through'({ target }) {
      show.savaged(target.root.position, yawTo(target.root.position), true);
      playSfx('savage-blow');
    },
    shifted() {
      show.sidledBack(at());
      if (saysAgain('shifted')) shout('SHIFTED', '#ffb0a0', 0.5);
      playSfx('slipped');
    },
  };
}
