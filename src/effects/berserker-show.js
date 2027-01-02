import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, alongLine, at, random, turnOf,
} from './spell-strokes.js';

// What the moves of a Berserker look like, keyed like the other effects by an ability's
// `icon`, and what they leave behind. berserker-props.js moves the axes and the
// rocks themselves; this is the light, the blood, and the dust around them.

const BLOOD = 0xff2f3f;
const DARK_BLOOD = 0x8a0a14;
const EMBER = 0xffb46a;
const CHEST = 1.1;

export function createBerserkerShow({ sprite, volume }, strokes, { flash }) {
  const {
    times, ring, flare, sparks, smoke, flames, rocks, spikes, scorch, sigil, underfoot, fissure, shockwave, burst, gather, streak, motes, slash: anySlash,
  } = strokes;

  const slash = (hero, yaw, look) => anySlash(hero, yaw, { color: 0xffd0c0, fade: BLOOD, ...look });

  // Drops that fly in one direction and fall.
  const bleed = (position, count, yaw, { speed = 5, spread = 1.3 } = {}) => sparks(at(position, 1.05), count, 0xff4a4a, { speed, lift: 3, life: 0.5, size: 0.12, yaw, spread, fade: DARK_BLOOD });

  const CHARGES = {
    bloodfeast: (hero, hand, windup) => gather(hand, windup, BLOOD, { count: 10, reach: 1.7 }),
    goMad: (hero, hand, windup) => gather(at(hero, 1), windup, 0xff4a24, { count: 14, reach: 1.8, tile: TILE.flame }),
    lastThrow: (hero, hand, windup) => gather(hand, windup, 0xffa04a, { count: 14, reach: 1.7, tile: TILE.star }),
    recall: (hero, hand, windup) => gather(hand, windup, EMBER, { count: 8, reach: 1.5, tile: TILE.star }),
    boulder: (hero, hand, windup) => {
      underfoot(1.6, SIGIL.cracks, 0xff9a5a, { reveal: REVEAL.spread, appear: windup, life: windup + 0.5, core: 0xffd8a0, alpha: 0.8 });
      rocks(hero, 6, { speed: 1.4, lift: 4, size: 0.14, color: 0xa08a86 });
    },
  };

  const RELEASES = {
    cut({ hero, yaw, ability }) {
      const side = ability.id === 'cut2' ? -1 : 1;
      slash(hero, yaw, { size: 4.4, side, life: 0.24 });
      slash(hero, yaw, { size: 3.4, side, life: 0.2, color: 0xffffff, fade: 0xff8070, delay: 0.02 });
      sprite({ tile: TILE.crescent, ...ahead(hero, yaw, 1.5, 1.1), life: 0.2, size: 1.6, end: 3.1, turn: side * 0.7 + (side < 0 ? Math.PI : 0), color: 0xfff0e8, fade: BLOOD });
      bleed(ahead(hero, yaw, 1.4, 0), 10, yaw + side * 0.9);
    },
    // Two rows of teeth snap shut, and everything red comes to the hero.
    bloodfeast({ hero, yaw, ability }) {
      const front = ahead(hero, yaw, 1.6, 0);
      for (const [y, turn, vy] of [[2.25, Math.PI, -4.2], [0.25, 0, 4.2]]) {
        sprite({ tile: TILE.crescent, x: front.x, y, z: front.z, vy, drag: 3.4, life: 0.3, size: 3, end: 3.4, turn: turn + Math.PI / 2, color: 0xffd8d0, fade: BLOOD });
      }
      volume({ x: hero.x, z: hero.z, radius: ability.range * 0.92, end: 0.7, height: 1.3, top: 0.6, twist: 2.8, spin: -12, rise: 0.7, coarseness: 3, thickness: 0.52, life: 0.5, color: 0xff4a50, deep: 0x5a0210, alpha: 0.8, additive: 0.65 });
      times(16, () => {
        const angle = random(0, TAU);
        const reach = random(1.6, ability.range);
        const seconds = random(0.25, 0.45);
        sprite({
          tile: TILE.streak, facing: FACING.travel, x: hero.x + Math.sin(angle) * reach, y: random(0.5, 1.3), z: hero.z + Math.cos(angle) * reach,
          vx: -Math.sin(angle) * (reach / seconds), vy: 0.6, vz: -Math.cos(angle) * (reach / seconds), life: seconds, size: 0.2, end: 0.08, stretch: 4, color: 0xff4a50, fade: DARK_BLOOD,
        });
      });
      ring(hero, ability.range, BLOOD, { life: 0.35 });
      flash(at(hero, 1), 0xff2038, 1.3);
    },
    axeBash({ hero, yaw }) {
      const front = ahead(hero, yaw, 1.6, 0.2);
      sprite({ tile: TILE.crescent, ...ahead(hero, yaw, 1.4, 1.2), life: 0.18, size: 1.6, end: 2.8, turn: Math.PI / 2, color: 0xffe8c8, fade: 0xe0701c });
      shockwave(front, 1.9, EMBER, 0xa8240c, { height: 0.7, life: 0.32, alpha: 0.65 });
      sigil(front, 1.25, SIGIL.cracks, 0xff7a2c, { reveal: REVEAL.spread, appear: 0.08, life: 0.8, turn: random(0, TAU), grow: 1, core: 0xffd8a0, alpha: 0.8 });
      rocks(front, 7, { speed: 3.4, lift: 4.6, size: 0.17, color: 0xa08a86 });
      smoke({ ...front, y: 0.1 }, 3, 0x9d96b4, { size: 1.1, alpha: 0.28, push: 2 });
    },
    thirdBash({ hero, yaw }) {
      const front = ahead(hero, yaw, 1.7, 0.2);
      for (const side of [-1, 1]) sprite({ tile: TILE.crescent, ...ahead(hero, yaw, 1.5, 1.2), life: 0.22, size: 2, end: 3.6, turn: Math.PI / 2 + side * 0.5, color: 0xfff0d0, fade: 0xe0701c });
      fissure(front, 2.1, { hot: 0xffe0a0, color: 0xff6a24, life: 1.5 });
      shockwave(front, 3, 0xffc080, 0xa8240c, { height: 1.1, life: 0.4 });
      rocks(front, 14, { speed: 5, lift: 6, size: 0.2, color: 0xa08a86 });
      smoke({ ...front, y: 0.1 }, 5, 0x9d96b4, { size: 1.3, alpha: 0.32, push: 3 });
      flash(at(front, 1), 0xff9a4a, 1.2);
    },
    throwAxe({ hero, yaw }) {
      slash(hero, yaw, { size: 2.3, color: 0xffe8c8, fade: 0xe0701c, distance: 0.8 });
      sparks(ahead(hero, yaw, 0.9, 1.15), 4, 0xffc080, { speed: 6, lift: 1.4, yaw, spread: 0.9, life: 0.3 });
    },
    lastThrow({ hero, yaw, ability }) {
      const front = ahead(hero, yaw, 0.9, 1.15);
      flare(front, 3.2, 0xffc890, { tile: TILE.burst });
      slash(hero, yaw, { size: 3.4, color: 0xffe8c8, fade: 0xff6a24, distance: 0.9 });
      sparks(front, 14, 0xffb060, { speed: 9, lift: 2, yaw, spread: 0.8 });
      ring(hero, 1.8, 0xffa050, { life: 0.35 });
      if (ability.through) {
        streak({ x0: hero.x, z0: hero.z, x1: hero.x + Math.sin(yaw) * ability.through.length, z1: hero.z + Math.cos(yaw) * ability.through.length }, 0xffd8a0, { life: 0.35, width: ability.through.width * 0.5 });
      }
      flash(front, 0xffa050, 1.4);
    },
    boulder({ hero }) {
      fissure(hero, 1.7, { hot: 0xffe0b0, color: 0xff8a3a, life: 1.8 });
      smoke(at(hero, 0.1), 5, 0x9d96b4, { size: 1.4, push: 2.6, alpha: 0.34 });
      flash(at(hero, 1), 0xffa050, 1.1);
    },
    axeFrenzy({ hero: position, ability: { seconds } }) {
      underfoot(2, SIGIL.arrows, 0xff9a3d, { appear: 0.2, life: seconds, spin: 4, core: 0xffe0b0, alpha: 0.6 });
      volume({ follow: true, y: 0.5, radius: 1.1, end: 1.7, height: 1.5, top: 1.1, twist: 2.6, spin: 15, rise: 0.4, coarseness: 4, thickness: 0.44, life: seconds, color: 0xffe0b0, deep: 0xe0701c, alpha: 0.42, additive: 0.75 });
      ring(position, 3.2, 0xffa050, { life: 0.45 });
      flash(at(position, 1), 0xffa050, 1.4);
    },
    // The moment before the first cut.
    goMad({ hero: position }) {
      for (const [radius, delay] of [[4, 0], [2.8, 0.08]]) {
        volume({ form: FORM.dome, x: position.x, z: position.z, radius: radius * 0.2, end: radius, height: 0.7, life: 0.4, delay, spin: 4, coarseness: 3, thickness: 0.7, rim: 1, color: 0xff6a40, deep: 0xa01008, alpha: 0.6 });
      }
      sprite({ tile: TILE.arcs, x: position.x, y: 1.5, z: position.z, life: 0.35, size: 1.8, end: 4, color: 0xff6a50 });
      ring(position, 3.4, 0xff3d2a, { life: 0.4 });
      flash(at(position, 1), 0xff3020, 1.6);
    },
  };
  const ZONES = {
    // The floor cracks open under somebody, and keeps on shaking.
    earthquake: {
      begin(zone, { radius, seconds }) {
        const spot = { x: zone.x, y: 0, z: zone.z };
        fissure(spot, radius * 0.9, { hot: 0xffe0a0, color: 0xff6a24, life: seconds });
        ring(spot, radius, 0xff9a4a, { life: 0.4 });
        rocks(spot, 7, { speed: radius, lift: 4, size: 0.17, color: 0xa08a86 });
      },
      linger(zone, { radius }) {
        if (Math.random() > radius / 12) return;
        const spot = { x: zone.x + random(-0.6, 0.6) * radius, y: 0, z: zone.z + random(-0.6, 0.6) * radius };
        rocks(spot, 1, { speed: 1.2, lift: 3.4, size: 0.13, color: 0xa08a86 });
        smoke(at(spot, 0.1), 1, 0x9d96b4, { size: 0.9, push: 1, alpha: 0.24 });
      },
    },
  };
  RELEASES.thirdAxe = RELEASES.throwAxe;
  RELEASES.madness = RELEASES.goMad;

  const effects = {
    // The third blow that comes by itself, crosswise over the two before it.
    thirdBlow(hero, target, { kind }) {
      const yaw = Math.atan2(target.x - hero.x, target.z - hero.z);
      if (kind === 'throw') {
        slash(hero, yaw, { size: 2.9, color: 0xfff0d0, fade: 0xff8a2a, distance: 0.8 });
        sparks(ahead(hero, yaw, 0.9, 1.3), 8, 0xffc080, { speed: 7, lift: 2, yaw, spread: 0.9, life: 0.3 });
        return;
      }
      for (const side of [-1, 1]) slash(hero, yaw, { size: 4.8, side, life: 0.26, color: 0xffffff, fade: 0xff3a3a });
      sprite({ tile: TILE.crescent, ...ahead(hero, yaw, 1.6, 1.2), life: 0.22, size: 2, end: 3.8, turn: Math.PI / 2, color: 0xfff0e8, fade: BLOOD });
      bleed(ahead(hero, yaw, 1.5, 0), 14, yaw);
    },

    // The skin snaps to stone, and a moment later falls off again.
    stoneOn(position, seconds) {
      volume({ follow: true, radius: 1.5, end: 0.8, height: 2.2, top: 0.7, twist: 0.6, spin: 1, coarseness: 5, thickness: 0.62, rim: 1, life: seconds, color: 0xd8d0c8, deep: 0x6a6270, alpha: 0.65, additive: 0.35 });
      underfoot(1.5, SIGIL.cracks, 0xd8c8b0, { appear: 0.06, life: seconds, core: 0xfff0d8, alpha: 0.75 });
      ring(position, 1.6, 0xd8d0c8, { life: 0.22 });
      rocks(position, 10, { speed: 1.6, lift: 3.4, size: 0.14, color: 0xa8a0ac, y: 1 });
    },
    stoneOff(position) {
      rocks(position, 16, { speed: 3, lift: 2, size: 0.17, color: 0x8c8494, y: 1.3 });
      smoke(at(position, 0.4), 4, 0x9d96b4, { size: 0.9, push: 1.4, alpha: 0.3 });
    },
    // About twenty times a second, while a blow can be caught.
    fistReady({ x, z }, yaw) {
      sprite({ tile: TILE.glow, x: x + Math.cos(yaw) * 0.55, y: 1.05, z: z - Math.sin(yaw) * 0.55, life: 0.14, size: 0.42, end: 0.28, color: 0xffd060, alpha: 0.7 });
    },
    // Health spent on a cut.
    bloodPaid(position) {
      sparks(at(position, 1), 3, 0xff4a4a, { speed: 1.6, lift: 2, life: 0.45, size: 0.09, fade: DARK_BLOOD });
    },
    // About twenty times a second, for as long as it lasts.
    mad(position) {
      flames(at(position, 0.1), 1, { radius: 0.7, rise: 3.6, size: 0.9, color: 0xff3a24, fade: 0x90081c });
      sprite({
        tile: TILE.crescent, facing: FACING.floor, x: position.x, y: random(0.7, 1.4), z: position.z, life: 0.16, size: 2.2, end: 4, turn: random(0, TAU), spin: random(0, 1) < 0.5 ? -9 : 9, color: 0xffc0b0, fade: BLOOD, alpha: 0.65,
      });
    },
    madCut(position, index) {
      const turn = index * 2.4;
      sprite({ tile: TILE.crescent, ...at(position, 1.1), life: 0.17, size: 1.3, end: 2.7, turn, color: 0xffe0d8, fade: BLOOD });
      bleed(position, 4, turn, { speed: 5.5, spread: 2 });
    },
    lunged(from, to) {
      streak({ x0: from.x, z0: from.z, x1: to.x, z1: to.z }, 0xff7a60, { life: 0.26, width: 0.8 });
    },
    fed(position) {
      underfoot(1.9, SIGIL.blood, 0xff3a30, { appear: 0.25, life: 1.6, spin: 0.8, core: 0xffb0a0, alpha: 0.8 });
      volume({ follow: true, radius: 1.6, end: 0.7, height: 2.8, top: 0.6, twist: 3.4, spin: -6, rise: 1.4, coarseness: 3, thickness: 0.5, life: 0.8, color: 0xff6a50, deep: 0x7a0410, alpha: 0.75, additive: 0.7 });
      motes(at(position, 0.2), 14, 0xff8a70, { radius: 0.9, rise: 2.6, tile: TILE.star, size: 0.2 });
    },
    sprayed(position, radius) {
      burst(at(position, 0.9), radius * 0.5, 0xffb0a0, 0xa00818, { life: 0.3, rim: 1, thickness: 0.6, alpha: 0.65 });
      sparks(at(position, 1.1), 26, 0xff3a44, { speed: radius * 2.3, lift: 4.5, life: 0.6, size: 0.14, fade: DARK_BLOOD });
      ring(position, radius, BLOOD, { life: 0.35 });
    },

    // An axe reaches somebody, once in a while with everything behind it.
    axeStruck(position, isLucky) {
      sparks(at(position, CHEST), isLucky ? 18 : 5, 0xffd8a0, { speed: isLucky ? 8 : 4.5, lift: 3, life: 0.35 });
      if (!isLucky) return;
      flare(at(position, 1.4), 4.2, 0xffe0b0, { tile: TILE.burst, life: 0.3 });
      sprite({ tile: TILE.crescent, ...at(position, 1.3), life: 0.24, size: 2, end: 4, turn: Math.PI / 2, color: 0xffffff, fade: 0xff6a24 });
      ring(position, 2, 0xffa050, { life: 0.35 });
      flash(at(position, 1), 0xffb060, 1.1);
    },
    axeStuck(position) {
      sparks(at(position, 0.3), 3, 0xffc890, { speed: 2, lift: 3, life: 0.3, size: 0.08 });
    },
    // One short line of light for each axe on its way, up to a few.
    axesFly(axes, hero, { seconds, isHome, width = 1.5 }) {
      const step = Math.max(1, Math.ceil(axes.length / 10));
      for (let index = 0; index < axes.length; index += step) {
        const { x, z } = axes[index];
        const line = isHome ? { x0: x, z0: z, x1: hero.x, z1: hero.z } : { x0: hero.x, z0: hero.z, x1: x, z1: z };
        streak(line, 0xffc080, { y: 0.9, life: seconds + 0.08, width: 0.28 * width });
      }
      if (isHome) ring(hero, 1.5, EMBER, { life: 0.3, delay: seconds * 0.8 });
    },
    axesCaught(position, count) {
      flare(at(position, 1.25), Math.min(4, 1.6 + count * 0.12), 0xffe0b0, { tile: TILE.burst });
      sparks(at(position, 1.25), Math.min(16, 3 + count), 0xffc880, { speed: 5, lift: 3 });
    },

    // The Tremor grows, and then it cannot grow any more.
    groundStirred(position, isFull) {
      smoke(at(position, 0.5), 2, 0x9d96b4, { size: 0.7, push: 1, alpha: 0.25 });
      if (!isFull) return;
      ring(position, 1.6, 0xffc080, { life: 0.4 });
      underfoot(1.5, SIGIL.cracks, 0xffa050, { reveal: REVEAL.spread, appear: 0.2, life: 1.2, core: 0xffe0b0, alpha: 0.7 });
    },
    // The wider and heavier, the more of the floor comes along.
    jumpLanded(position, radius, { tremor, isFull }) {
      shockwave(position, radius, 0xffc080, 0xa8240c, { height: 0.9 + tremor * 0.12, life: 0.45 });
      // Short, because the next jump comes before two seconds are over, and cracks on top of
      // cracks cost far more than they show.
      fissure(position, radius * 0.6, { hot: 0xffe0a0, color: 0xff6a24, life: 1.5 });
      ring(position, radius, 0xff9a4a, { life: 0.4 });
      rocks(position, 8 + tremor * 3, { speed: radius * 1.7, lift: 5.5 + tremor * 0.4, size: 0.2, color: 0xa08a86 });
      smoke(at(position, 0.1), 5 + tremor, 0x9d96b4, { size: 1.5, push: radius * 1.4, alpha: 0.32 });
      flash(at(position, 1), 0xff9a4a, isFull ? 2 : 1.2);
      if (!isFull) return;
      // A crater: broken floor standing up all around it.
      shockwave(position, radius * 1.25, 0xffe0b0, 0xd0501c, { height: 2.2, life: 0.6, delay: 0.05, alpha: 0.6 });
      spikes(position, 16, radius * 0.72, { height: 1.4, width: 0.5, life: 1.6, color: 0xa08a86 });
      scorch(position, radius * 0.7, { life: 4, alpha: 0.7 });
      burst(at(position, 0.4), radius * 0.6, 0xffd8a0, 0xc03408, { life: 0.4 });
      sparks(at(position, 0.4), 26, 0xffc060, { speed: radius * 1.8, lift: 8, life: 0.8 });
    },
    // The cracks open once more, without the crater.
    shookAgain(position, radius) {
      ring(position, radius, 0xff9a4a, { life: 0.35 });
      fissure(position, radius * 0.55, { hot: 0xffe0a0, color: 0xff6a24, life: 0.7 });
      rocks(position, 6, { speed: radius, lift: 3.6, size: 0.15, color: 0xa08a86 });
      smoke(at(position, 0.1), 2, 0x9d96b4, { size: 1.2, push: radius, alpha: 0.24 });
    },
    skullBashed(position, radius) {
      flare(at(position, 1.6), 4.4, 0xfff0c0, { tile: TILE.burst, life: 0.32 });
      sprite({ tile: TILE.arcs, ...at(position, 1.9), life: 0.4, size: 1.2, end: 3.2, color: 0xffe08a });
      shockwave(position, Math.max(2, radius), 0xffe0a0, 0xc0601c, { height: 1.1, life: 0.4, alpha: 0.7 });
      if (radius > 0) for (const delay of [0, 0.1]) ring(position, radius, 0xffe08a, { life: 0.5, delay });
      sparks(at(position, 1.5), 14, 0xffe0a0, { speed: 6, lift: 5 });
      flash(at(position, 1.2), 0xffd080, 1.3);
    },
    // The dust and the cracks where a rock as big as the hero rolls by.
    boulderRolls(line, { width, seconds, isHot }) {
      const turn = turnOf(line);
      alongLine(line, 9, (spot, share) => {
        const delay = share * seconds;
        smoke(at(spot, 0.1), 2, isHot ? 0x6a4a44 : 0x9d96b4, { size: width * 0.6, radius: width * 0.4, push: 1.8, alpha: 0.34, delay });
        sigil(spot, width * 0.42, SIGIL.cracks, isHot ? 0xff5a1c : 0xc08a5a, { reveal: REVEAL.spread, appear: 0.1, delay, life: isHot ? 3 : 1.4, turn: random(0, TAU), grow: 1, core: 0xffd8a0, alpha: 0.75 });
        sparks(at(spot, 0.2), 3, EMBER, { speed: 3, lift: 4.5, delay, yaw: turn, spread: 2.6 });
        if (isHot) flames(at(spot, 0.1), 3, { radius: width * 0.35, rise: 3, size: 1, life: 0.7, delay });
      });
    },
    // It breaks into pieces that fly as far as they hurt.
    boulderShattered(position, radius) {
      burst(at(position, 0.9), radius * 0.55, 0xffe0b0, 0xa8480c, { life: 0.34, rim: 1, thickness: 0.6, alpha: 0.7 });
      shockwave(position, radius, 0xffc080, 0xa8240c, { height: 1.2, life: 0.45 });
      ring(position, radius, 0xffb070, { life: 0.4 });
      fissure(position, radius * 0.7, { hot: 0xffe0a0, color: 0xff6a24, life: 1.6 });
      rocks(position, 12, { speed: radius * 2.2, lift: 6, size: 0.42, color: 0xa08a86, y: 0.8 });
      rocks(position, 16, { speed: radius * 2.8, lift: 7.5, size: 0.2, color: 0xa08a86, y: 0.8 });
      smoke(at(position, 0.3), 8, 0x9d96b4, { size: 1.8, push: radius * 1.3, alpha: 0.36 });
      flash(at(position, 1), 0xffa050, 1.5);
    },
    // There can be a dozen of these at once.
    stoneSmashed(position, radius) {
      rocks(position, 6, { speed: radius * 2, lift: 4.5, size: 0.2, color: 0xa08a86, y: 0.5 });
      sparks(at(position, 0.6), 4, 0xffd8a0, { speed: radius * 2.4, lift: 2.4, life: 0.35 });
      smoke(at(position, 0.2), 1, 0x9d96b4, { size: 1.1, push: radius * 0.6, alpha: 0.28 });
      ring(position, radius, 0xffa860, { life: 0.3, alpha: 0.5 });
    },
    rolledOver(position) {
      burst(at(position, 0.8), 1.1, 0xffe0b0, 0xa8480c, { life: 0.28, rim: 1, thickness: 0.6, alpha: 0.6 });
      rocks(position, 5, { speed: 4, lift: 5, size: 0.16, color: 0xa08a86 });
    },
  };

  return { CHARGES, RELEASES, ZONES, effects };
}
