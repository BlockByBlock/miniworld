// How what combat.js reports looks and sounds, where that is all there is to it.
// Whatever also changes the run, the panels, or an actor stays in main.js.

const IMPACT_SOUNDS = { silence: 'arrow-impact', shield: 'bash' };
const STATUS_COLORS = { frozen: '#bfe7fa', stunned: '#ffe08a', pinned: '#f0e2c4' };

// Two full turns while the whirlwind lasts.
const SPLIT_WORDS_MS = 900;
export const WHIRL_SECONDS = 0.5;
// A version of a skill may have a look of its own.
export const lookOf = (ability) => ability.look ?? ability.icon;

// `props` is the banner, `arms` are the axes and rocks of a style, `spin` turns the
// hero for some seconds, and `spotOf` says where the hero, a beast, or an enemy stands.
export function createCombatShow({
  show, props, arms, text, playSfx, shake, spin, hero, kit, spotOf,
}) {
  const at = () => hero().root.position;
  let lastSplit = -Infinity;
  const shout = (words, color, height = 0.6, kind = 'callout') => text(at(), words, color, hero().height + height, kind);

  return {
    lines({ ability, lines }) {
      show.lines(lookOf(ability), { lines, ability });
      shake(0.2, 1.7);
    },

    zone({ zone, ability, rules }) {
      show.zone(zone.part ?? lookOf(ability), zone, rules);
      if (ability.icon === 'warBanner') props.plantBanner(zone, ability.seconds, zone.follow === 'hero' ? at() : null);
      // The whirlwind keeps its Knight spinning.
      if (zone.part === 'spin') spin(rules.seconds);
    },

    // The skill behind it is gone, or its time is up.
    'zone-over'({ zone }) {
      if (zone.part === 'spin') spin(0);
    },

    impact({ x, z, radius }) {
      show.hammerFell({ x, y: 0, z }, radius);
      playSfx('meteor');
      shake(0.3, 2.2);
    },

    // A zone ends with a blow of its own.
    finale({ zone, ability, radius }) {
      show.finale(lookOf(ability), { x: zone.x, y: 0, z: zone.z }, radius, { turn: zone.turn, length: ability.length });
      playSfx(ability.icon === 'gravityWell' ? 'collapse' : 'meteor');
      shake(0.28, 2);
    },

    blades({ lines }) {
      for (const line of lines) show.blade(line);
      playSfx('sword');
    },

    bounced({ ability, path }) {
      show.bounced(path.map((enemy) => enemy.root.position), ability.color);
    },

    flourish({ ability }) {
      show.flourish(at(), ability.flourish.radius, ability.color);
      spin(WHIRL_SECONDS * 0.7);
      playSfx('whirlwind');
      shake(0.18, 1.5);
    },

    flurry({ target, index }) {
      show.slashed(target.root.position, index);
      playSfx('sword');
      shake(0.1, 0.8);
    },

    // A blow while time stands still waits until it goes on.
    'enemy-held'({ enemy, amount }) {
      show.struck(enemy.root.position, '#c9a2ff');
      text(enemy.root.position, `(${Math.round(amount)})`, '#c9a2ff', enemy.height + 0.3, 'damage');
    },

    shell({ seconds }) {
      show.iceShell(at(), seconds);
      playSfx('grasp');
    },

    nova() {
      show.release('glacialNova', { hero: at(), yaw: 0, target: null, ability: kit().abilities.signature, color: 0x8fdcff });
      playSfx('glacial-nova');
      shake(0.24, 1.8);
    },

    payback({ radius }) {
      show.wardBurst(at(), radius, true);
      playSfx('ward-burst');
      shake(0.28, 2);
    },

    pounce({ target }) {
      show.marked(target.root.position);
    },

    'chain-reaction'({ enemy, radius }) {
      show.meteorLanded(enemy.root.position, radius);
      playSfx('fire-impact');
      shake(0.16, 1.2);
    },

    'light-burst'({ radius }) {
      show.lightBurst(at(), radius);
      playSfx('ward-burst');
      shake(0.24, 1.8);
    },

    'image-burst'({ x, z, radius }) {
      show.wardBurst({ x, y: 0, z }, radius);
      playSfx('ward-burst');
      shake(0.18, 1.4);
    },

    'meteor-falling'({ ability, x, z, seconds }) {
      show.meteorFalling({ x, y: 0, z }, seconds, ability.meteors.radius);
    },

    'meteor-landed'({ x, z, radius }) {
      show.meteorLanded({ x, y: 0, z }, radius);
      playSfx('meteor');
      shake(0.14, 1);
    },

    'icy-death'({ enemy, radius }) {
      show.iceBurst(enemy.root.position, radius);
      playSfx('shatter');
      shake(0.14, 1.2);
    },

    'ward-burst'({ radius }) {
      show.wardBurst(at(), radius);
      playSfx('ward-burst');
      shake(0.2, 1.6);
    },

    riposte({ enemy }) {
      show.riposted(at(), enemy.root.position);
      playSfx('bash');
    },

    pierced({ lines }) {
      for (const line of lines) show.pierced(line);
    },

    marked({ enemy }) {
      show.marked(enemy.root.position);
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
      shake(projectile === 'frost' ? 0.1 : projectile === 'shield' ? 0.16 : 0.06, 0.8);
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
      if (performance.now() - lastSplit < SPLIT_WORDS_MS) return;
      lastSplit = performance.now();
      text(target.root.position, 'SKULL SPLIT!', '#ffd8a0', target.height + 0.9);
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

    'enemy-status'({ enemy, status }) {
      text(enemy.root.position, status.toUpperCase(), STATUS_COLORS[status], enemy.height + 0.55);
    },
  };
}
