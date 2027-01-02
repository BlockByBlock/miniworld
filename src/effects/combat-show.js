// How what combat.js reports looks and sounds, where that is all there is to it.
// Whatever also changes the run, the panels, or an actor is in client/combat-effects.js.

import { createRogueEvents } from './rogue-events.js';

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
const UNDO_CLOCK = 1.8;
// Where an animal would stand to strike an enemy, in meters from it.
const BEAST_STANDS = 1.8;
// Two full turns while the whirlwind lasts.
export const WHIRL_SECONDS = 0.5;

// `arms` are the axes and rocks of a Berserker, `light` the hammer of
// a Knight, `magic` the spirits and the clock of a Mage, `dome` what stands around one, `hunt` the herd and the bolts of a
// Beastmaster, `sea` the ray, the shark, and the dolphin, and `bombs` those of a Rogue. `spin` turns the hero for some
// seconds, and `spotOf` says where the hero, a beast, or an enemy stands.
export function createCombatShow({
  show, arms, light, magic, dome, hunt, sea, bombs, text, playSfx, shake, spin, hero, grown, spotOf,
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
    ...createRogueEvents({
      show, bombs, text, playSfx, shake, spotOf, at, yawTo, shout, saysAgain,
    }),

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
      else if (ability.icon === 'shieldBash') show.echoed(target.root.position);
      else if (ability.arcDegrees) show.slashed(target.root.position, index);
      else show.stabbed(at(), yawTo(target.root.position), index);
      playSfx(ability.icon === 'fangs' ? 'wolf-bite' : isAnimal ? 'claws' : ability.icon === 'shieldBash' ? 'bash' : 'sword');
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

    'third-blow'({ ability, target }) {
      show.thirdBlow(at(), target.root.position, ability);
      playSfx(ability.sound);
    },

    // What another skill brings after the third press. Nobody swings for it, so it is heard.
    'comes-along'({ ability }) {
      playSfx(ability.sound);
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

    tremor({ isFull }) {
      show.groundStirred(at(), isFull);
      playSfx(isFull ? 'tremor-full' : 'tremor');
    },

    aftershock({ x, z, radius }) {
      show.shookAgain({ x, y: 0, z }, radius);
      playSfx('tremor');
      shake(0.09, 1.2);
    },

    'jump-landed'({ x, z, radius, tremor, isFull }) {
      show.jumpLanded({ x, y: 0, z }, radius, { tremor, isFull });
      playSfx(isFull ? 'meteor' : 'crash');
      shake(0.16 + tremor * 0.03 + (isFull ? 0.12 : 0), 1.6 + tremor * 0.2);
    },

    'leap-landed'({ x, z, radius }) {
      show.jumpLanded({ x, y: 0, z }, radius, { tremor: 0, isFull: false });
      playSfx('crash');
      shake(0.16, 1.6);
    },

    'stone-skin'({ seconds }) {
      show.stoneOn(at(), seconds);
      playSfx('tremor');
    },

    'stone-crumbled'() {
      show.stoneOff(at());
    },

    'blow-caught'() {
      show.axesCaught(at(), 4);
      text(at(), 'CAUGHT!', '#ffd08a', hero().height + 0.6);
      playSfx('caught');
      shake(0.12, 1);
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

    'boulder-shattered'({ x, z, radius }) {
      show.boulderShattered({ x, y: 0, z }, radius);
      playSfx('meteor');
      shake(0.22, 1.8);
    },

    'stones-smashed'({ stones, radius }) {
      for (const { x, z } of stones) show.stoneSmashed({ x, y: 0, z }, radius);
      playSfx('crash');
      shake(0.08 + stones.length * 0.01, 1.2);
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

    bravo({ count }) {
      show.cheered(at());
      shout(count > 1 ? `BRAVO ×${count}!` : 'BRAVO!', '#ffe08a', 0.9);
      playSfx('light');
    },

    // One that was timed, or one that was only luck.
    parried({ enemy, isTimed }) {
      const yaw = enemy ? yawTo(enemy.root.position) : hero().root.rotation.y;
      if (!isTimed) {
        show.parried(at(), yaw);
        shout('LUCKY', '#dfe9ff', 0.4);
        playSfx('parry');
        shake(0.06, 0.6);
        return;
      }
      show.parriedInTime(at(), yaw);
      shout('PARRY!', '#ffe08a', 0.9, 'boss');
      playSfx('good-parry');
      shake(0.2, 1.5);
    },

    blinded({ enemy }) {
      show.blinded(enemy.root.position, enemy.height);
      text(enemy.root.position, 'MISSED YOU', '#fff0b8', enemy.height + 0.5);
    },

    'shrugged-off'() {
      show.shruggedOff(at(), light.isGiant());
      if (saysAgain('nothing')) shout('NOTHING!', light.isGiant() ? '#cad8ff' : '#fff0b8', 0.4);
      playSfx('shield-struck');
    },

    faith() {
      show.faithHealed(at());
    },

    sprung() {
      show.cheered(at());
      shout('SPRUNG!', '#fff0b8', 0.9);
    },

    'wide-answer'({ reach }) {
      show.answeredWide(at(), hero().root.rotation.y, reach);
    },

    dazzled({ enemy }) {
      show.shone(enemy.root.position, enemy.height);
    },

    'grand-entrance'() {
      show.entered(at());
      shout('GRAND ENTRANCE!', '#ffe08a', 0.9);
      playSfx('light');
    },

    'shield-full'() {
      show.shieldFilled(at(), hero().root.rotation.y);
      shout('SHIELD FULL!', '#cad8ff', 0.3);
      playSfx('shield-struck');
    },

    'echo-blow'({ enemy }) {
      show.echoed(enemy.root.position);
    },

    slam({ radius, share, isOwn, isLast }) {
      show.groundShook(at(), radius, share, isLast);
      if (isLast) playSfx('crash');
      if (isOwn) shout('COUNTERFORCE!', '#cad8ff', 1.7, 'boss');
      shake(0.14 + share * 0.2, 1.4 + share);
    },

    reflected({ enemy, radius }) {
      show.reflected(at(), enemy.root.position, radius);
      if (saysAgain('reflected')) playSfx('parry');
    },

    soldiers() {
      shout('REINFORCEMENT!', '#cad8ff', 0.9, 'boss');
      playSfx('giant');
    },

    giant({ ability }) {
      shout(`${ability.name.toUpperCase()}!`, '#cad8ff', 1.1, 'boss');
      shake(0.2, 1.8);
    },

    'light-full'() {
      show.lightRose(at());
      shout('FULL LIGHT!', '#ffe08a', 0.6);
      playSfx('light');
    },

    'first-light'() {
      show.lightRose(at());
      playSfx('light');
    },

    'light-out'({ isFighting }) {
      show.lightWentOut(at());
      if (!isFighting) return;
      shout('NO LIGHT!', '#f19b87', 0.6);
      playSfx('shatter');
    },

    judged({ enemy, count, radius }) {
      show.judged(enemy.root.position, count, radius);
      if (count > 2) text(enemy.root.position, `JUDGED ×${count}`, '#ffe08a', enemy.height + 0.8);
      playSfx('perfect');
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

    // --- the spells of a Mage, see style-mage.js ---

    // In a jump ahead, several land on the same spot in the same moment.
    fireball({ x, z, radius, isRepeat }) {
      if (isRepeat) return;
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

    // A Wildfire, see style-wildfire.js.
    'set-ablaze'({ enemy }) {
      show.caughtFire(enemy.root.position);
      playSfx('fire-impact');
    },

    wildfire({ enemies }) {
      for (const { root } of enemies) show.flared(root.position);
      playSfx('wildfire');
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

    splinter({ from, target }) {
      show.splinterFlew(from.root.position, target.root.position);
      playSfx('splinter');
    },

    'ice-struck'({ target, isClean }) {
      show.iceStruck(target.root.position, isClean);
      if (isClean) text(target.root.position, 'CLEAN BREAK!', '#d8f4ff', target.height + 0.9, 'boss');
      playSfx('shatter');
      shake(isClean ? 0.2 : 0.14, 1.4);
    },

    'flash-freeze'({ enemy, radius }) {
      show.flashFroze(enemy.root.position, radius);
      text(enemy.root.position, 'FLASH FREEZE!', '#ffffff', enemy.height + 0.9, 'boss');
      playSfx('glacial-nova');
      shake(0.14, 1.4);
    },

    'ball-lands'({ target, index }) {
      show.ballLanded(target.root.position, index);
      playSfx('iceBall-impact');
      shake(0.08 + Math.min(10, index) * 0.008, 1);
    },

    'ball-jumps'({ from, to, index, seconds }) {
      show.ballJumped(from.root.position, to.root.position, seconds, index);
    },

    'ball-bursts'({ target }) {
      show.ballBurst(target.root.position);
      playSfx('glacial-nova');
      playSfx('shatter');
      shake(0.34, 2.4);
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

    'dome-closes'({ seconds }) {
      dome.close();
      show.domeClosed(at(), seconds);
      shout('SNOW QUEEN', '#cdeeff', 0.8, 'boss');
      playSfx('dome-closes');
      shake(0.14, 1.2);
    },

    'dome-melts'({ amount }) {
      show.domeMelted(at(), amount);
      playSfx('ward-burst');
    },

    rewind({ enemies, isRepeat }) {
      if (isRepeat) return;
      magic.turnBack(at(), REWIND_CLOCK);
      show.rewound(at(), enemies.map(({ root }) => root.position));
      shake(0.14, 1.3);
    },

    'jumps-ahead'({ ability, target, seconds }) {
      show.jumpedAhead(at(), target.root.position, ability.radius, seconds);
      shake(0.1, 1);
    },

    'from-ahead'({ enemies, index }) {
      show.fromAhead(enemies.map(({ root }) => root.position), index);
      if (index % 2 === 0) playSfx('pulse-impact');
    },

    'is-ahead'({ ability }) {
      show.arrivedAhead(at());
      shout(`${ability.times} COMBOS AT ONCE`, '#e4d2ff', 0.9, 'boss');
      playSfx('seconds-later');
      shake(0.24, 2);
    },

    'self-stands'({ companion: { actor } }) {
      show.selfStood(actor.root.position);
    },

    'self-throws'({ companion: { actor, definition }, target }) {
      actor.play([definition.clips.attack], { once: true, force: true, speed: 2.9 });
      show.selfThrew(actor.root.position, target.root.position);
    },

    'warm-spark'({ enemy }) {
      show.warmSparked(enemy.root.position, at());
    },

    // Undo, away from Rewind: a small clock turns back around the hero.
    undone() {
      magic.turnBack(at(), UNDO_CLOCK);
      show.undid(at());
      shout('UNDONE', '#e4d2ff', 0.8);
      playSfx('rewind');
    },

    'paid-back'({ enemy }) {
      show.paidBack(at(), enemy.root.position);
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

    'big-bolt'({ ability, line, seconds, isWeak }) {
      hunt.shoot({ line, seconds, width: ability.width * (isWeak ? 1.6 : 1) });
      show.boltFlew(line, ability.width, seconds);
      shake(0.12 + (isWeak ? 0.08 : 0), 1.2);
    },

    'bolt-lands'({ target, isWeak }) {
      show.boltStuck(target.root.position, target.height, isWeak);
      playSfx(isWeak ? 'weak-spot' : 'bolt-lands');
      if (!isWeak) return;
      text(target.root.position, 'WEAK SPOT!', '#ffb070', target.height + 0.9, 'boss');
      shake(0.26, 1.9);
    },

    'bolt-blocked'({ target }) {
      if (target && saysAgain('blocked')) text(target.root.position, 'IN THE WAY!', '#ffe0a0', target.height + 0.7);
    },

    // --- the weak spot of a Sniper, see style-sniper.js ---

    aimed({ enemy, aim, most }) {
      const isOpen = aim >= most;
      show.aimed(enemy.root.position, enemy.height, isOpen);
      playSfx(isOpen ? 'wide-open' : 'aimed');
      if (isOpen && saysAgain('wide open')) text(enemy.root.position, 'WIDE OPEN!', '#ff9a60', enemy.height + 0.9);
    },

    'aim-shaken'() {
      if (saysAgain('shaken')) shout('AIM SHAKEN', '#f1a08c', 0.7);
    },

    'twin-stands'({ companion: { actor } }) {
      show.strawFlew(actor.root.position);
      text(actor.root.position, 'STRAW TWIN!', '#ffe08a', actor.height + 1.2);
      playSfx('straw');
    },

    shoved({ enemy }) {
      show.shoved(enemy.root.position);
    },

    'smoke-bomb'({ x, z, radius }) {
      show.smokeBomb({ x, y: 0, z }, radius);
      playSfx('smoke');
    },

    // The shot at the end of a leap back.
    'back-shot'({ ability, target }) {
      const { position } = hero().root;
      hero().face(target.root.position);
      hero().play([ability.clip], { once: true, force: true, speed: ability.clipSpeed });
      show.release(ability.icon, { hero: position, yaw: Math.atan2(target.root.position.x - position.x, target.root.position.z - position.z), target: target.root.position, ability });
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

    // The small ray takes a blow for the hero.
    'ray-saves'({ enemy }) {
      if (enemy) show.zapped(at(), enemy.root.position);
      shout('SAVED BY THE RAY', '#9fe8ff', 0.4);
      playSfx('shield-struck');
    },

    'dolphin-dives'({ target, from, seconds }) {
      sea.dive({ target, from, seconds });
      show.dolphinRose(from, target.root.position, seconds);
      playSfx('dolphin');
    },

    'dolphin-lands'({ x, z, radius, enemies }) {
      show.dolphinLanded({ x, y: 0, z }, radius);
      if (enemies.length > 0 && saysAgain('soaked')) text({ x, y: 0, z }, 'SOAKED!', '#8fdcff', 2.4);
      playSfx('small-splash');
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

    rampages() {
      shout('STAMPEDE!', '#ffcf80', 0.9, 'boss');
      playSfx('stampede');
    },
    hoofbeat({ turn }) {
      show.hoofbeat(at(), turn);
      shake(0.05, 0.9);
    },
    'run-over'({ target }) {
      show.runOver(target.root.position);
      playSfx('headbutt');
      shake(0.2, 1.6);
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

    // Whoever cannot see the hero anymore wonders where they went.
    'blood-plates'({ ability, blind }) {
      show.plated(at(), ability.seconds);
      for (const enemy of blind) text(enemy.root.position, '?', '#ffd0c0', enemy.height + 0.6);
      shake(0.12, 1);
    },
    awed({ enemies }) {
      for (const enemy of enemies) text(enemy.root.position, '!', '#ffe0a0', enemy.height + 0.6);
    },

    impales({ target }) {
      show.impaled(target.root.position);
      if (!target.boss) text(target.root.position, 'IMPALED!', '#ff9a6a', target.height + 0.9);
      shake(0.24, 1.6);
    },

    'parting-roots'({ x, z, radius }) {
      show.partedRoots({ x, y: 0, z }, radius);
      playSfx('roots');
    },
    // The same as if the animal stood right in front of them.
    'strikes-along'({ ability, target }) {
      const { position } = target.root;
      const yaw = yawTo(position);
      const beast = { x: position.x - Math.sin(yaw) * BEAST_STANDS, y: position.y, z: position.z - Math.cos(yaw) * BEAST_STANDS };
      show.release(ability.icon, { hero: beast, yaw, target: position, ability, color: ability.color });
      playSfx(ability.sound);
    },
    'tree-grows'({ companion: { actor } }) {
      show.treeGrew(actor.root.position);
      text(actor.root.position, 'OLD TREE!', '#b8f090', actor.height + 1, 'boss');
      playSfx('grove');
    },
    'tree-grips'({ x, z, radius }) {
      show.partedRoots({ x, y: 0, z }, radius);
      playSfx('roots');
      shake(0.12, 1);
    },
    'tree-crashes'({ x, z, radius }) {
      show.treeCrashed({ x, y: 0, z }, radius);
      text({ x, y: 0, z }, 'TIMBER!', '#e0b070', 2.4, 'boss');
      playSfx('collapse');
      shake(0.34, 2.2);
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
