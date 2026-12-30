// How what combat.js reports looks and sounds, where that is all there is to it.
// Whatever also changes the run, the panels, or an actor stays in main.js.

const IMPACT_SOUNDS = { silence: 'arrow-impact' };
const STATUS_COLORS = {
  frozen: '#bfe7fa', stunned: '#ffe08a', pinned: '#f0e2c4',
};
// Words that would come up with every blow come up no more often than this.
const WORDS_MS = 900;
// So many flames at once are worth a word.
const MANY_FLAMES = 6;
// Meters from the middle of the clock on the floor to its edge.
const REWIND_CLOCK = 3.6;
// Two full turns while the whirlwind lasts.
export const WHIRL_SECONDS = 0.5;

// `arms` are the axes and rocks of a Berserker, `light` the shields, guardians, and
// hammers of a Knight, `magic` the spirits and the clock of a Mage, `hunt` the herd and the
// bolts of a Beastmaster, and `sea` the ray, the shark, and the dolphin. `spin` turns the
// hero for some seconds, and `spotOf` says where the hero, a beast, or an enemy stands.
export function createCombatShow({
  show, arms, light, magic, hunt, sea, text, playSfx, shake, spin, hero, grown, spotOf,
}) {
  const at = () => hero().root.position;
  const yawTo = ({ x, z }) => Math.atan2(x - at().x, z - at().z);
  // When these words came up last.
  const saidAt = new Map();
  function saysAgain(words) {
    if (performance.now() - (saidAt.get(words) ?? -Infinity) < WORDS_MS) return false;
    saidAt.set(words, performance.now());
    return true;
  }
  const shout = (words, color, height = 0.6, kind = 'callout') => text(at(), words, color, hero().height + height, kind);

  return {

    zone({ zone, ability, rules }) {
      show.zone(zone.part ?? ability.icon, zone, rules);
    },

    // A zone ends with a blow of its own.
    finale({ zone, ability, radius }) {
      show.finale(ability.icon, { x: zone.x, y: 0, z: zone.z }, radius);
      playSfx('collapse');
      shake(0.28, 2);
    },

    flurry({ ability, target, index }) {
      const isBite = ['fangs', 'pinDown'].includes(ability.icon);
      const isAnimal = isBite || ability.icon === 'claws';
      if (isBite) show.torn(target.root.position, index);
      else if (isAnimal) show.clawed(at(), yawTo(target.root.position), index);
      else if (ability.arcDegrees) show.slashed(target.root.position, index);
      else show.stabbed(at(), yawTo(target.root.position), index);
      playSfx(ability.icon === 'fangs' ? 'wolf-bite' : isAnimal ? 'claws' : 'sword');
      shake(0.1, 0.8);
    },

    // What a relic adds. It chimes, so nobody misses that it did something.
    knell({ ability, target }) {
      if (ability.projectile) show.impact(ability.projectile, target.root.position);
      else show.slashed(target.root.position, 1);
      text(target.root.position, 'KNELL', '#d7a6ff', target.height + 0.5);
      playSfx('toll');
      shake(0.1, 0.8);
    },

    forked({ from, to }) {
      show.forked(from.root.position, to.root.position);
      playSfx('toll');
    },

    gust({ radius }) {
      show.gusted(at(), radius);
      playSfx('ward-burst');
      shake(0.18, 1.4);
    },

    'frost-heal'({ radius }) {
      show.iceBurst(at(), radius);
      playSfx('shatter');
      shake(0.14, 1.2);
    },

    // A blow while time stands still waits until it goes on.
    'enemy-held'({ enemy, amount }) {
      show.struck(enemy.root.position, '#c9a2ff');
      text(enemy.root.position, `(${Math.round(amount)})`, '#c9a2ff', enemy.height + 0.3, 'damage');
    },

    mended({ companion, patient }) {
      show.soothed(companion.actor.root.position, spotOf(patient));
      if (patient !== 'hero') text(spotOf(patient), 'HEALED', '#9fe1bb', patient.actor.height + 0.2, 'heal');
    },

    // A bolt reached its target. The hit itself follows as 'enemy-hit'.
    landed({ ability, target }) {
      const { projectile } = ability;
      show.impact(projectile, target.root.position);
      playSfx(IMPACT_SOUNDS[projectile] ?? `${projectile}-impact`);
      shake(projectile === 'spear' ? 0.12 : 0.05, 0.8);
    },

    // --- the moves of a style, see styles.js ---

    'blood-paid'() {
      show.bloodPaid(at());
    },

    'blood-spray'({ enemy, radius }) {
      show.sprayed(enemy.root.position, radius);
      playSfx('blood');
      shake(0.12, 1);
    },

    madness({ ability }) {
      shout(`${ability.name.toUpperCase()}!`, '#ff7a60', 0.6, 'boss');
      playSfx('frenzy');
      shake(0.2, 1.6);
    },

    lunge({ target }) {
      show.lunged(at(), target.root.position);
      playSfx('thrown-axe');
    },

    'mad-cut'({ target, index }) {
      show.madCut(target.root.position, index);
      hero().face(target.root.position);
      spin(WHIRL_SECONDS * 0.5);
      playSfx('sword');
      shake(0.07, 0.6);
    },

    bloodlust({ cuts }) {
      shout(`+${cuts} CUTS`, '#ff9a80', 0.9);
    },

    fed() {
      show.fed(at());
      shout('STRONGER!', '#ff9a80', 0.9, 'boss');
      playSfx('fed');
    },

    'axe-thrown'(thrown) {
      arms.axeThrown(thrown, at());
    },

    'axe-hit'({ target, isLucky }) {
      show.axeStruck(target.root.position, isLucky);
      playSfx(isLucky ? 'skull' : 'axe-lands');
      if (!isLucky) return;
      shake(0.18, 1.4);
      // In a hail of axes there would be nothing to read but this.
      if (saysAgain('split')) text(target.root.position, 'SKULL SPLIT!', '#ffd8a0', target.height + 0.9);
    },

    'axe-landed'(axe) {
      arms.axeLanded(axe);
      show.axeStuck({ x: axe.x, y: 0, z: axe.z });
    },

    'axe-gone'(axe) {
      arms.axeGone(axe);
    },

    'axes-home'({ axes, seconds, ability }) {
      arms.axesHome({ axes, seconds });
      if (!ability) return;
      show.axesFly(axes, at(), { seconds, isHome: true, width: ability.width });
      playSfx('axes-home');
    },

    'axes-out'({ axes, seconds, ability }) {
      arms.axesOut({ axes, seconds }, at());
      show.axesFly(axes, at(), { seconds, isHome: false, width: ability.width });
      playSfx('thrown-axe');
      shake(0.12, 1);
    },

    'axes-caught'({ count }) {
      show.axesCaught(at(), count);
      playSfx('caught');
      if (count > 2) shout(`${count} AXES`, '#ffd08a', 0.5);
      shake(Math.min(0.2, 0.06 + count * 0.012), 1.2);
    },

    'axe-storm'({ ability }) {
      spin(ability.seconds);
      shout(`${ability.name.toUpperCase()}!`, '#ffc080', 0.6, 'boss');
      playSfx('frenzy');
    },

    'axe-storm-over'() {
      spin(0);
    },

    stones({ isFull }) {
      show.stoneCaught(at(), isFull);
      playSfx(isFull ? 'stones-full' : 'stone');
    },

    'jump-landed'({ x, z, radius, stones, isFull }) {
      show.jumpLanded({ x, y: 0, z }, radius, { stones, isFull });
      playSfx(isFull ? 'meteor' : 'crash');
      shake(0.16 + stones * 0.03 + (isFull ? 0.12 : 0), 1.6 + stones * 0.2);
    },

    'skull-bash'({ target, radius }) {
      show.skullBashed(target.root.position, radius);
      text(target.root.position, 'SKULL BASH!', '#ffe08a', target.height + 0.9, 'boss');
      playSfx('skull');
      shake(0.2, 1.6);
    },

    boulder({ ability, line, seconds }) {
      const { width } = ability;
      arms.boulder({ line, seconds, width });
      show.boulderRolls(line, { width, seconds, isHot: Boolean(ability.burn) });
      playSfx('boulder');
      shake(0.24, 1.8);
    },

    'rolled-over'({ target }) {
      show.rolledOver(target.root.position);
      playSfx('crash');
      shake(0.14, 1.2);
    },

    // --- the moves of a Knight, see style-knight.js ---

    perfect({ ability, target, isLast }) {
      const spot = target.root.position;
      show.perfectBlow(spot, yawTo(spot), { isLast, isAgain: ability.id !== 'perfect' });
      if (isLast) text(spot, 'FINISHED!', '#ffe08a', target.height + 0.9, 'boss');
      else if (saysAgain('perfect')) text(spot, 'PERFECT!', '#fff0b8', target.height + 0.9);
      shake(isLast ? 0.24 : 0.17, 1.5);
    },

    moment({ ability }) {
      shout(`${ability.name.toUpperCase()}!`, '#fff0b8', 0.6, 'boss');
    },

    encore({ count }) {
      show.encored(at());
      shout(count > 1 ? `ENCORE ×${count}!` : 'ENCORE!', '#ffe08a', 0.9);
      playSfx('light');
    },

    parried({ enemy }) {
      show.parried(at(), enemy ? yawTo(enemy.root.position) : hero().root.rotation.y);
      shout('PARRIED', '#dfe9ff', 0.4);
      playSfx('parry');
      shake(0.06, 0.6);
    },

    blinded({ enemy }) {
      show.blinded(enemy.root.position, enemy.height);
      text(enemy.root.position, 'MISSED YOU', '#fff0b8', enemy.height + 0.5);
    },

    ringing({ enemy, radius }) {
      show.rang(radius > 0 ? at() : enemy.root.position, radius);
      playSfx('bell');
    },

    'shrugged-off'() {
      show.shruggedOff(at(), light.isGiant());
      if (saysAgain('nothing')) shout('NOTHING!', light.isGiant() ? '#cad8ff' : '#fff0b8', 0.4);
      playSfx('shield-struck');
    },

    // The same rush, behind a shield or behind horns.
    charge({ ability, line, count }) {
      if (['hornRush', 'hornCharge'].includes(ability.icon)) show.hornsWentThrough(line, ability.width, count);
      else show.ranThrough(line, ability.width, count);
      if (count > 2) shout(`${count} AT ONCE!`, '#ffcf80', 0.7);
      shake(0.14 + Math.min(5, count) * 0.03, 1.5);
    },

    'slammed-down'({ enemies }) {
      for (const enemy of enemies) show.slammedDown(enemy.root.position);
      playSfx('crash');
      shake(0.2, 1.7);
    },

    slam({ radius }) {
      show.groundShook(at(), radius);
      shake(0.3, 2.2);
    },

    giant({ ability }) {
      shout(`${ability.name.toUpperCase()}!`, '#cad8ff', 1.1, 'boss');
      shake(0.2, 1.8);
    },

    tremor({ radius }) {
      show.trembled(at(), radius);
      playSfx('tremor');
      shake(0.16, 1.5);
    },

    light({ layers }) {
      show.lightRose(at());
      if (layers > 1) shout(`SHIELD ×${layers}`, '#ffe08a', 0.5);
      playSfx('light');
    },

    'light-broken'({ radius }) {
      show.lightBroke(at(), radius);
      playSfx(radius > 0 ? 'ward-burst' : 'shatter');
      shake(radius > 0 ? 0.24 : 0.08, 1.6);
    },

    pillar({ x, z, radius }) {
      show.lightFell({ x, z }, radius);
      shake(0.14, 1.3);
    },

    hammer({ ability, line, seconds }) {
      light.hammer({ line, seconds, width: ability.width });
      show.hammerFlies(line, ability.width, seconds);
      shake(0.12, 1.1);
    },

    'hammer-hits'({ target }) {
      show.hammerPassed(target.root.position);
      playSfx('bash');
      shake(0.09, 0.8);
    },

    'guardian-strikes'({ target, index }) {
      light.guardStrikes(index, target.root.position);
      show.guardStruck(target.root.position, index);
      playSfx('sword');
    },

    halo({ radius }) {
      show.haloBurned(at(), radius);
    },

    // --- the spells of a Mage, see style-mage.js ---

    fireball({ x, z, radius }) {
      show.fireballLanded({ x, y: 0, z }, radius);
      shake(0.12, 1.1);
    },

    // Every flame in the room, and it gets louder with each of them.
    'flames-blown'({ enemies, counts }) {
      enemies.forEach((enemy, index) => show.flamesBlown(enemy.root.position, counts[index]));
      const all = counts.reduce((sum, count) => sum + count, 0);
      if (all >= MANY_FLAMES) shout(`${all} FLAMES!`, '#ffc070', 0.7);
      playSfx('flames-blown');
      shake(Math.min(0.3, 0.1 + all * 0.012), 1.4);
    },

    'fire-jumps'({ from, to }) {
      show.fireJumped(from.root.position, to.root.position);
    },

    'too-hot'({ enemy }) {
      show.tooHot(enemy.root.position);
      playSfx('fire-impact');
    },

    'breath-begins'({ ability }) {
      shout(`${ability.name.toUpperCase()}!`, '#ffb060', 0.7, 'boss');
      if (ability.arcDegrees >= 360) spin(ability.seconds);
    },

    breath({ ability, turn, index }) {
      if (ability.arcDegrees < 360) hero().root.rotation.y = turn;
      show.breathed(at(), turn, ability);
      if (index % 3 === 1) playSfx('breath');
      shake(0.07, 0.8);
    },

    'breath-over'() {
      spin(0);
    },

    'meteor-falling'({ ability, x, z, seconds }) {
      show.meteorFalling({ x, y: 0, z }, seconds, ability.radius);
    },

    'meteor-landed'({ x, z, radius }) {
      show.meteorLanded({ x, y: 0, z }, radius);
      playSfx('meteor');
      shake(radius > 5 ? 0.4 : 0.24, 2);
    },

    'white-hot'({ enemy, radius }) {
      show.whiteHot(enemy.root.position, radius);
      if (saysAgain('white-hot')) text(enemy.root.position, 'WHITE HOT!', '#fff0d0', enemy.height + 0.8, 'boss');
      playSfx('fireball-impact');
      shake(0.15, 1.3);
    },

    'spirit-throws'({ target, index }) {
      show.spiritThrew(magic.throwAt(index, target.root.position), target.root.position);
      if (index === 0) playSfx('fire-launch');
    },

    splinter({ target, index }) {
      const { x, z } = at();
      const turn = yawTo(target.root.position) + (index % 2 === 0 ? 0.6 : -0.6);
      show.splinterFlew({ x: x + Math.sin(turn) * 0.8, z: z + Math.cos(turn) * 0.8 }, target.root.position, index);
      if (target.iceTimer > 0) show.cracked(target.root.position);
      if (index === 0) playSfx('splinter');
    },

    shattered({ target, cracks, isClean, radius }) {
      const spot = target.root.position;
      show.iceBurst(spot, radius, cracks);
      text(spot, isClean ? 'CLEAN BREAK!' : 'SHATTERED!', '#d8f4ff', target.height + 0.9, isClean ? 'boss' : 'callout');
      playSfx('shatter');
      shake(0.16 + Math.min(8, cracks) * 0.015, 1.5);
    },

    'ice-ring'({ radius }) {
      show.iceRing(at(), radius);
      playSfx('glacial-nova');
      shake(0.2, 1.7);
    },

    'ice-armor'({ enemy, radius }) {
      show.iceArmored(at(), enemy.root.position, radius);
      playSfx('frost-impact');
    },

    'all-frozen'({ enemies }) {
      show.allFroze(at(), enemies.map(({ root }) => root.position));
      if (saysAgain('colder')) shout('EVERYTHING FREEZES', '#cdeeff', 0.7);
      playSfx('glacial-nova');
    },

    shell({ seconds }) {
      show.iceShell(at(), seconds);
      shout('BLOCK OF ICE', '#d8f4ff', 0.8, 'boss');
      playSfx('grasp');
      shake(0.18, 1.5);
    },

    rewind({ enemies }) {
      magic.turnBack(at(), REWIND_CLOCK);
      show.rewound(at(), enemies.map(({ root }) => root.position));
      shake(0.14, 1.3);
    },

    forward({ ability }) {
      shout(`${ability.name.toUpperCase()}!`, '#e4d2ff', 0.7, 'boss');
    },

    'time-jumped'() {
      magic.turnBack(at(), REWIND_CLOCK * 1.3);
      show.timeJumped(at());
      shout('THAT DID NOT HAPPEN', '#e4d2ff', 0.9, 'boss');
      playSfx('time-jump');
      shake(0.24, 2);
    },

    // --- the hunt of a Beastmaster, see style-beastmaster.js ---

    howl({ heals }) {
      show.howled(at(), heals);
      if (saysAgain('wild')) shout('GO WILD!', '#ffb070', 0.6);
      shake(0.08, 0.9);
    },

    stampede({ turn, from, seconds, pace }) {
      hunt.run(at(), { turn, from, seconds, pace });
      show.stampeded(at(), { turn, from, seconds, pace });
      if (saysAgain('stampede')) shout('STAMPEDE!', '#b8ffdc', 0.8, 'boss');
      playSfx('stampede');
      shake(0.3, 2);
    },

    trampled({ target }) {
      show.trampled(target.root.position);
      playSfx('trampled');
      shake(0.07, 0.8);
    },

    alpha({ ability }) {
      for (const companion of grown()) show.grewHuge(companion.actor.root.position, ability.seconds);
      shout(`${ability.name.toUpperCase()}!`, '#ffd08a', 0.9, 'boss');
      shake(0.26, 1.9);
    },

    'alpha-bite'({ target, radius }) {
      show.hugeBite(target.root.position, radius);
      playSfx('huge-bite');
      shake(0.12, 1.1);
    },

    'big-bolt'({ ability, line, seconds, count }) {
      hunt.shoot({ line, seconds, width: ability.width });
      show.boltFlew(line, ability.width, seconds);
      if (count > 2 && saysAgain('through')) shout(`THROUGH ${count}!`, '#ffe0a0', 0.8);
      shake(0.12 + (ability.width > 2 ? 0.1 : 0), 1.2);
    },

    'bolt-through'({ target, index }) {
      show.boltPassed(target.root.position, index);
      if (index < 5) playSfx('bolt-through');
    },

    'tip-bursts'({ x, z, radius }) {
      show.powderBurst({ x, y: 0, z }, radius);
      playSfx('powder');
      shake(0.13, 1.2);
    },

    headshot({ target }) {
      show.headshot(target.root.position, target.height);
      text(target.root.position, 'HEADSHOT!', '#ffe0a0', target.height + 0.9);
      playSfx('headshot');
      shake(0.08, 0.8);
    },

    bow({ ability }) {
      shout(`${ability.name.toUpperCase()}!`, '#ffe0a0', 1.1, 'boss');
      shake(0.2, 1.7);
    },

    rain({ seconds }) {
      show.skyDrew(at(), seconds);
    },

    // On everybody, and on the floor between them.
    'rain-falls'({ enemies, index }) {
      for (const { root } of enemies) show.boltsFell(root.position, true);
      for (let bolt = 0; bolt < 8; bolt += 1) {
        const [turn, reach] = [Math.random() * Math.PI * 2, 1.5 + Math.random() * 6];
        show.boltsFell({ x: at().x + Math.sin(turn) * reach, y: 0, z: at().z + Math.cos(turn) * reach }, false);
      }
      if (index > 0) playSfx('rain');
      shake(0.09, 1);
    },

    // --- the animals of an Aqua Master, see style-aqua.js ---

    'fully-charged'({ charges }) {
      show.fullyCharged(at(), charges);
      if (saysAgain('charged')) shout('FULLY CHARGED', '#9fe8ff', 0.7);
      playSfx('charged');
    },

    'shark-bites'({ line, seconds, size }) {
      sea.bite({ line, seconds, size });
      show.sharkRose(line, seconds, size);
      shake(0.1 + size * 0.03, 1.1);
    },

    'jaws-close'({ enemies }) {
      if (enemies.length === 0) return;
      for (const { root } of enemies) show.seaBite(root.position);
      playSfx('shark-bite');
      shake(0.14, 1.2);
    },

    swallowed({ target }) {
      show.gulped(target.root.position);
      if (saysAgain('swallowed')) text(target.root.position, 'SWALLOWED!', '#9fe8ff', target.height + 0.9, 'boss');
      playSfx('swallowed');
      shake(0.14, 1.2);
    },

    torpedo({ line, width, seconds, size }) {
      sea.shoot({ line, seconds, width, size });
      show.torpedoShot(line, width, seconds);
      playSfx('torpedo');
      shake(width > 3 ? 0.2 : 0.11, 1.2);
    },

    'torpedo-through'({ target }) {
      show.seaBite(target.root.position, 0.8);
      playSfx('shark-bite');
    },

    'ray-glides'({ line, width, seconds }) {
      sea.glide({ line, seconds, width });
      show.rayGlided(line, width, seconds);
      playSfx('ray-glides');
    },

    'ray-passes'({ target }) {
      show.stunnedByRay(target.root.position);
      playSfx('spark');
    },

    'ray-zaps'({ enemies }) {
      for (const { root } of enemies) show.zapped(at(), root.position);
      playSfx('spark');
    },

    'dolphin-dives'({ target, from, seconds }) {
      sea.dive({ target, from, seconds });
      show.dolphinRose(from, target.root.position, seconds);
      playSfx('dolphin');
    },

    'dolphin-lands'({ x, z, radius, enemies }) {
      show.dolphinLanded({ x, y: 0, z }, radius);
      if (enemies.length > 0 && saysAgain('soaked')) text({ x, y: 0, z }, 'SOAKED!', '#8fdcff', 2.4);
      playSfx('splash');
      shake(0.12, 1.1);
    },

    'storm-ray'({ ability, charges, comes, seconds }) {
      sea.hover({ comes, seconds });
      shout(charges > 0 ? `${ability.name.toUpperCase()} ×${charges}!` : `${ability.name.toUpperCase()}!`, '#9fe8ff', 0.8, 'boss');
      shake(0.16, 1.4);
    },

    'storm-ray-strikes'({ enemies, index }) {
      show.stormRayStruck(at(), enemies.map(({ root }) => root.position));
      playSfx(index % 2 === 0 ? 'thunder' : 'spark');
      shake(0.07, 0.6);
    },

    overloads({ x, z, radius }) {
      show.overloaded({ x, y: 0, z }, radius);
      if (saysAgain('overload')) text({ x, y: 0, z }, 'OVERLOAD!', '#d8f8ff', 2.4);
      playSfx('overload');
      shake(0.09, 0.9);
    },

    'trident-falls'({ x, z, seconds, radius }) {
      sea.strike({ x, z, seconds, radius });
    },

    'trident-lands'({ x, z, radius }) {
      show.tridentFell({ x, y: 0, z }, radius);
      playSfx('trident');
      shake(radius > 4.5 ? 0.32 : 0.22, 1.9);
    },

    // --- the roots and the animals of a Druid, see style-druid.js ---

    'roots-crush'({ x, z, radius }) {
      show.rootsCrushed({ x, y: 0, z }, radius, at());
      shake(0.16, 1.4);
    },

    gripped({ enemy, grip, seconds }) {
      show.gripped(enemy.root.position, enemy.height, seconds, grip);
    },

    raving() {
      shout('FRENZY!', '#ff7a60', 0.9, 'boss');
      playSfx('frenzy');
    },

    clings({ target }) {
      show.clungTo(target.root.position);
      text(target.root.position, 'PINNED! KEEP PRESSING 1', '#ff9a6a', target.height + 0.9);
    },

    shreds({ target, share }) {
      show.shredded(target.root.position, at(), yawTo(target.root.position), share);
      shake(0.06 + share * 0.08, 0.8);
    },

    'thrown-off'({ target }) {
      show.thrownOff(target.root.position);
      shout('THROWN OFF!', '#ffcf80', 0.7);
      playSfx('crash');
      shake(0.2, 1.6);
    },

    'crit-waits'() {
      shout('NEXT BITE IS CRITICAL', '#ffd070', 0.9, 'boss');
    },
    critical({ target }) {
      show.critical(target.root.position);
      text(target.root.position, 'CRITICAL!', '#ffd070', target.height + 1.2, 'boss');
      playSfx('critical-bite');
      shake(0.36, 2.2);
    },

    planted({ ability }) {
      show.planted(at(), ability.seconds);
      shout('COME ON!', ability.color, 0.9, 'boss');
      shake(0.1, 1);
    },

    'paid-back'({ ability, share }) {
      show.paidBack(at(), ability.radius, share);
      shout('PAYBACK!', '#ff8a5a', 0.9, 'boss');
      playSfx('rex-stomp');
      shake(0.18 + share * 0.2, 2);
    },

    'horns-stab'({ turn, index, isLast }) {
      show.hornsStab(at(), turn, index, isLast);
      if (index > 0) playSfx(isLast ? 'headbutt' : 'three-horns');
      shake(isLast ? 0.2 : 0.09, 1);
    },

    'floor-cracks'({ ability, line }) {
      show.floorCracked(line, ability.width);
      shake(0.24, 1.8);
    },

    'on-the-horns'({ target }) {
      show.leapLanded(target.root.position);
      shake(0.12, 1);
    },

    rammed({ target, wall }) {
      show.rammed(target.root.position, wall);
      playSfx('crash');
      shake(0.3, 2);
      if (wall) shout('AGAINST THE WALL!', '#ffcf80', 0.7);
    },

    // One side takes what it gives.
    'hard-plates'({ ability }) {
      show.hardPlates(at(), ability.seconds);
      shake(0.12, 1);
    },
    'thrown-back'({ attacker }) {
      show.thrownBack(at(), attacker.root.position);
      playSfx('crest-breaks');
    },
    spiked({ attacker }) {
      show.spiked(attacker.root.position);
    },

    skewered({ target }) {
      show.skewered(target.root.position);
      shake(0.24, 1.6);
    },
    thrown({ line, seconds }) {
      show.skewered({ x: line.x0, y: 0, z: line.z0 });
      show.thrown(line, seconds);
    },
    'thrown-lands'({ ability, spot }) {
      show.thrownLanded({ ...spot, y: 0 }, ability.crash.radius);
      playSfx('crash');
      shake(0.3, 2);
    },

    'parting-roots'({ x, z, radius }) {
      show.partedRoots({ x, y: 0, z }, radius);
      playSfx('roots');
    },
    sprouts({ seconds }) {
      show.sprouted(at(), seconds);
      shout('EVERGREEN!', '#b8f090', 0.9, 'boss');
      playSfx('grove');
    },
    'grown-back'({ radius }) {
      show.grownBack(at(), radius);
      playSfx('change-shape');
      shake(radius > 0 ? 0.24 : 0.1, 1.4);
    },
    'flower-grows'({ x, z }) {
      show.flowerGrew({ x, y: 0, z });
    },
    'flower-glows'({ x, z, seconds }) {
      show.flowerGlows({ x, y: 0, z }, seconds);
    },
    'flower-picked'({ x, z }) {
      show.flowerPicked({ x, y: 0, z }, at());
      playSfx('heal-impact');
    },

    // Whoever is swallowed is simply gone.
    devoured({ ability, target, isWhole }) {
      show.devoured(target.root.position, isWhole);
      text(target.root.position, isWhole ? 'SWALLOWED!' : 'CHOMP!', ability.color, target.height + 0.9, 'boss');
      shake(0.3, 2);
    },

    'enemy-status'({ enemy, status }) {
      // A storm freezes everyone over and over, and the ice around them says so.
      if (status === 'frozen' && !saysAgain(status)) return;
      text(enemy.root.position, status.toUpperCase(), STATUS_COLORS[status], enemy.height + 0.55);
    },
  };
}
