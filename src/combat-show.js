// How what combat.js reports looks and sounds, where that is all there is to it.
// Whatever also changes the run, the panels, or an actor stays in main.js.

// About as long as the axe took to fly out.
const AXE_RETURN_SECONDS = 0.45;
const IMPACT_SOUNDS = { silence: 'arrow-impact', shield: 'bash', axe: 'axe' };
const STATUS_COLORS = { frozen: '#bfe7fa', stunned: '#ffe08a', afraid: '#d8a8ff', pinned: '#f0e2c4' };

// Two full turns while the whirlwind lasts.
export const WHIRL_SECONDS = 0.5;
// A version of a skill may have a look of its own.
export const lookOf = (ability) => ability.look ?? ability.icon;

// `props` are the axe and the banner, `spin` turns the hero for some seconds, and
// `spotOf` says where the hero, a beast, or an enemy stands.
export function createCombatShow({
  show, props, text, playSfx, shake, spin, hero, kit, spotOf,
}) {
  const at = () => hero().root.position;

  return {
    lines({ ability, lines }) {
      show.lines(lookOf(ability), { lines, ability });
      if (ability.returnsAfter) props.throwAxe(lines[0], ability.returnsAfter, hero().handWeapon);
      shake(0.2, 1.7);
    },

    'line-back'({ line }) {
      show.lineBack(line, AXE_RETURN_SECONDS);
      props.throwAxe(line, AXE_RETURN_SECONDS, hero().handWeapon);
      playSfx('thrown-axe');
    },

    zone({ zone, ability, rules }) {
      show.zone(zone.part ?? lookOf(ability), zone, rules);
      if (ability.icon === 'warBanner') props.plantBanner(zone, ability.seconds, zone.follow === 'hero' ? at() : null);
      if (lookOf(ability) === 'orbitingAxe') props.orbitAxe(at(), ability, hero().handWeapon);
      // The whirlwind keeps its Knight spinning.
      if (zone.part === 'spin') spin(rules.seconds);
    },

    // The skill behind it is gone, or its time is up.
    'zone-over'({ zone }) {
      const ability = kit().abilities[zone.slot];
      if (zone.part === 'spin') spin(0);
      if (!ability || lookOf(ability) === 'orbitingAxe') props.catchAxe();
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

    // What a relic adds. It chimes, so nobody misses that it did something.
    knell({ ability, target }) {
      if (ability.kind === 'melee') show.slashed(target.root.position, 1);
      else show.impact(ability.projectile, target.root.position);
      text(target.root.position, 'KNELL', '#d7a6ff', target.height + 0.5);
      playSfx('toll');
      shake(0.1, 0.8);
    },

    forked({ ability, from, to }) {
      show.bounced([from.root.position, to.root.position], ability.color);
      playSfx('toll');
    },

    gust({ radius }) {
      show.wardBurst(at(), radius);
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

    shockwave({ line, ability }) {
      show.wave(line, ability.wave.width);
      playSfx('lance');
      shake(0.16, 1.3);
    },

    spikes({ x, z, radius }) {
      show.rockSpikes({ x, y: 0, z }, radius);
      playSfx('spikes');
      shake(0.2, 1.6);
    },

    lodged({ target, seconds }) {
      props.stickAxe(target.root, seconds, hero().handWeapon);
    },

    stomp({ radius }) {
      show.stomped(at(), radius);
      shake(0.14, 1);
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

    aftershock({ x, z, radius }) {
      show.aftershock({ x, y: 0, z }, radius);
      playSfx('earthsplitter');
      shake(0.24, 1.8);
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
      shake(projectile === 'frost' ? 0.1 : ['shield', 'axe'].includes(projectile) ? 0.16 : 0.06, 0.8);
    },

    'enemy-status'({ enemy, status }) {
      text(enemy.root.position, status.toUpperCase(), STATUS_COLORS[status], enemy.height + 0.55);
    },
  };
}
