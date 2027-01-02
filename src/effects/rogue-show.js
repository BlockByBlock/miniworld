import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, alongLine, at, random,
} from './spell-strokes.js';

// What the moves of a Rogue look like, keyed like the other effects by an ability's `icon`:
// the silk and flowers of a Blade Dancer, the shadows, and the red lines of an Assassin.

const SUNSET = 0xff8f5c;
const SILK = 0xffc46b;
const PETAL = 0xff9ec4;
const SHADE = 0x9b6bff;
const DEEP_SHADE = 0x2a1458;
const BLACK = 0x120a22;
const PALE_SHADE = 0xd8c4ff;
const BLOOD = 0xff2f2f;
const DEEP_BLOOD = 0x8a0a10;
const POISON = 0x9fe05a;
const DEEP_POISON = 0x3c6a1c;
const SMOKE = 0x8f86a8;
const CHEST = 1.1;
// A pile goes off in no more flashes than this, however many bombs there are.
const MOST_FLASHES = 14;
// Meters. Bombs this close to one another share a flash.
const ONE_FLASH = 1.3;

export function createRogueShow({ sprite, volume }, strokes, { flash }) {
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, sigil, underfoot, shockwave, burst, streak, slash, gather, scorch,
  } = strokes;

  // A thin line of light right through a spot, at any slant.
  function line({ x, y, z }, yaw, slant, length, color, { life = 0.16, width = 0.16, delay = 0, fade = color, alpha = 1 } = {}) {
    const flat = Math.cos(slant) * 0.02;
    sprite({
      tile: TILE.streak, facing: FACING.travel, x, y, z, vx: Math.sin(yaw) * flat, vy: Math.sin(slant) * 0.02, vz: Math.cos(yaw) * flat,
      life, delay, size: width, end: width * 0.35, stretch: length / width, color, fade, alpha,
    });
  }

  // Stabs that all cross in one spot, the white ones in the middle of the red.
  function stabs(body, yaw, count, { length = 2.6, every = 0, life = 0.17 } = {}) {
    times(count, (index) => {
      const slant = random(-1.1, 1.1);
      const around = yaw + random(-0.9, 0.9);
      const spot = { x: body.x + random(-0.25, 0.25), y: body.y + random(-0.35, 0.35), z: body.z + random(-0.25, 0.25) };
      const long = length * random(0.75, 1.25);
      const delay = index * every;
      line(spot, around, slant, long, BLOOD, { width: 0.36, life, delay, fade: DEEP_BLOOD });
      line(spot, around, slant, long * 0.92, 0xffffff, { width: 0.13, life, delay });
    });
  }

  const petals = (spot, count, { radius = 1, rise = 1.8, life = 1.1 } = {}) => motes(spot, count, PETAL, {
    radius, rise, life, tile: TILE.crescent, size: 0.3, spin: 4, fade: SILK,
  });

  // Somebody is suddenly no longer there.
  const puff = (spot, color, count = 4) => smoke(at(spot, 0.5), count, color, { radius: 0.7, size: 1.1, alpha: 0.5, push: 1.4, life: 0.7 });

  // Shadows that come loose and go to the hero.
  function drawnIn(from, to, count, color = SHADE, seconds = 0.45) {
    const body = at(from, CHEST);
    const [dx, dy, dz] = [(to.x - from.x) / seconds, 0.1, (to.z - from.z) / seconds];
    times(count, () => sprite({
      tile: TILE.smoke, x: body.x + random(-0.4, 0.4), y: body.y + random(-0.6, 0.5), z: body.z + random(-0.4, 0.4),
      vx: dx, vy: dy, vz: dz, delay: random(0, 0.14), life: seconds, size: 0.8, end: 0.25, turn: random(0, TAU), spin: random(-3, 3), color, alpha: 0.6, additive: 0.25,
    }));
    streak({ x0: from.x, z0: from.z, x1: to.x, z1: to.z }, color, { y: CHEST, width: 0.4, life: seconds * 0.7, alpha: 0.7 });
  }

  const CHARGES = {
    nightshade: (hero, hand, windup) => gather(hand, windup, POISON, { count: 8, reach: 0.9 }),
    bladeWaltz: (hero, hand, windup) => gather(at(hero, 1), windup, SILK, { count: 12, reach: 1.7, tile: TILE.crescent }),
    shadowRealm: (hero, hand, windup) => gather(at(hero, 1), windup, SHADE, { count: 14, reach: 2.1, tile: TILE.smoke }),
    darkEnd: (hero, hand, windup) => gather(hand, windup, PALE_SHADE, { count: 14, reach: 1.8, tile: TILE.smoke }),
  };

  const RELEASES = {
    dancerCut({ hero, yaw, ability }) {
      const side = ability.clip.endsWith('Horizontal') ? -1 : 1;
      slash(hero, yaw, { size: ability.range * 1.25, side, color: 0xfff2d8, fade: SUNSET, life: 0.22 });
      slash(hero, yaw, { size: ability.range * 1, side, color: SILK, fade: PETAL, life: 0.28, delay: 0.04 });
    },
    redStab({ hero, yaw }) {
      stabs(ahead(hero, yaw, 1.5, CHEST), yaw, 1, { length: 2.4 });
    },
    shadowCut({ hero, yaw, ability }) {
      const side = ability.clip.endsWith('Horizontal') ? -1 : 1;
      slash(hero, yaw, { size: ability.range * 0.95, side, color: PALE_SHADE, fade: SHADE, life: 0.2 });
      smoke(ahead(hero, yaw, 1.3, CHEST), 1, DEEP_SHADE, { size: 0.8, alpha: 0.4, push: 0.6, life: 0.5 });
    },
    // A flask at the hero's own feet.
    nightshade({ hero, yaw }) {
      sparks(ahead(hero, yaw, 0.6, 0.6), 8, POISON, { speed: 3.5, lift: 3, life: 0.4 });
      sigil(hero, 1.1, SIGIL.thorns, POISON, { appear: 0.1, life: 0.5, core: 0xf0ffd0, alpha: 0.7 });
    },
    bladeWaltz({ hero }) {
      ring(hero, 1.8, SILK, { life: 0.4 });
      sigil(hero, 1.7, SIGIL.glory, SUNSET, { appear: 0.1, life: 0.6, spin: 3, core: 0xfff2d8 });
      petals(at(hero, 0.4), 12, { radius: 1.2 });
    },
    shadowRealm({ hero }) {
      sigil(hero, 2.2, SIGIL.void, SHADE, { appear: 0.1, life: 0.8, spin: -3, core: PALE_SHADE });
      puff(hero, BLACK, 5);
    },
    darkEnd({ hero, yaw }) {
      flare(ahead(hero, yaw, 0.8, CHEST), 3.4, SHADE, { tile: TILE.burst, life: 0.3 });
      sigil(hero, 1.8, SIGIL.void, SHADE, { appear: 0.08, life: 0.6, spin: 5, core: 0xffffff });
    },
    cheapSteal({ hero }) {
      puff(hero, SMOKE, 3);
      ring(hero, 1, 0xfff0d0, { life: 0.24 });
      sigil(hero, 0.9, SIGIL.hush, 0xffe08a, { appear: 0.06, life: 0.3, core: 0xffffff, alpha: 0.6 });
    },
    assassinate({ hero }) {
      puff(hero, DEEP_BLOOD, 3);
      sigil(hero, 1, SIGIL.blood, BLOOD, { appear: 0.06, life: 0.5, core: 0xffffff, alpha: 0.7 });
    },
  };

  // Poison or smoke that hangs over the floor for a while.
  function haze(color, deep, design) {
    return {
      begin(zone, { radius, seconds }) {
        sigil(zone, radius, design, color, { appear: 0.3, life: seconds, spin: 0.2, alpha: 0.42, core: color });
        volume({ form: FORM.dome, x: zone.x, z: zone.z, y: 0, radius: radius * 0.5, end: radius, height: 0.32, life: Math.min(seconds, 1.2), spin: 0.6, rise: 0.3, coarseness: 3, thickness: 0.6, color, deep, alpha: 0.4, additive: 0.15 });
        smoke(at({ x: zone.x, y: 0, z: zone.z }, 0.2), 7, color, { radius, size: 1.7, push: radius * 0.9, alpha: 0.3, life: 1.3 });
      },
      // About twenty times a second, so only now and then.
      linger(zone, { radius }) {
        if (Math.random() > 0.3) return;
        const angle = random(0, TAU);
        const distance = Math.sqrt(Math.random()) * radius;
        smoke({ x: zone.x + Math.sin(angle) * distance, y: 0.15, z: zone.z + Math.cos(angle) * distance }, 1, color, { radius: 0.3, size: 1.5, push: 0.25, rise: 0.5, alpha: 0.24, life: 1.5 });
      },
    };
  }
  const ZONES = { mist: haze(POISON, DEEP_POISON, SIGIL.thorns), cloud: haze(SMOKE, 0x3a3450, SIGIL.void) };

  const effects = {
    // --- every Rogue -------------------------------------------------------------------

    // Gone from one spot, and there in another.
    stepped(from, to, color = SHADE) {
      puff(from, color, 3);
      puff(to, color, 2);
      streak({ x0: from.x, z0: from.z, x1: to.x, z1: to.z }, color, { y: CHEST, width: 0.5, life: 0.2, alpha: 0.7 });
    },
    // From one side of somebody to another, and a stab right through them from there.
    circled(from, to, { x, z }) {
      const yaw = Math.atan2(x - to.x, z - to.z);
      const through = { x0: to.x, z0: to.z, x1: x + Math.sin(yaw) * 1.8, z1: z + Math.cos(yaw) * 1.8 };
      puff(from, DEEP_BLOOD, 2);
      streak({ x0: from.x, z0: from.z, x1: to.x, z1: to.z }, BLOOD, { y: CHEST, width: 0.5, life: 0.24, alpha: 0.7 });
      streak(through, BLOOD, { y: CHEST, width: 0.8, life: 0.26 });
      streak(through, 0xffffff, { y: CHEST, width: 0.24, life: 0.2 });
    },
    struckFromBehind(position, yaw, height) {
      const head = { x: position.x, y: height * 0.85, z: position.z };
      flare(head, 2.6, 0xffe9a8, { tile: TILE.burst, life: 0.26, turn: random(0, TAU) });
      sparks(head, 12, 0xffe08a, { speed: 6, lift: 3, yaw, spread: 2 });
      ring(position, 1.3, 0xffe08a, { life: 0.3 });
    },
    // The flask breaks, or, on top of somebody stunned, everything in it goes off at once.
    flaskBroke(position, radius, isBurst) {
      burst(at(position, 0.9), radius * (isBurst ? 0.62 : 0.4), 0xe8ffb0, DEEP_POISON, { life: isBurst ? 0.5 : 0.36, additive: 0.4, rise: 1 });
      sparks(at(position, 1), isBurst ? 24 : 10, POISON, { speed: radius * 2, lift: 4, fade: DEEP_POISON });
      ring(position, radius, POISON, { life: 0.45 });
      if (!isBurst) return;
      shockwave(position, radius, 0xd8ff90, DEEP_POISON, { height: 1.1, life: 0.45 });
      flash(at(position, 1), POISON, 1.3);
    },
    smokeRose({ x, z }, radius) {
      shockwave({ x, z }, radius, 0xd8d0e8, 0x3a3450, { height: 0.8, life: 0.5, additive: 0.2 });
      smoke({ x, y: 0.3, z }, 8, SMOKE, { radius, size: 2, push: radius, alpha: 0.34, life: 1.4 });
    },
    // About twenty times a second, for as long as it hangs there.
    smokeHangs(smoke) {
      ZONES.cloud.linger(smoke, smoke);
    },
    wentWide(position, height) {
      smoke({ x: position.x, y: height * 0.7, z: position.z }, 2, 0xc8c0d8, { size: 0.8, push: 0.8, alpha: 0.4, life: 0.5 });
    },

    // --- Blade Dancer ------------------------------------------------------------------

    roseSpinning(position, radius, isLifted) {
      const isHigh = isLifted ? 1 : 0.7;
      volume({ x: position.x, z: position.z, radius: radius * 0.35, end: radius * 0.8, height: 2.6 * isHigh, top: 1.5, twist: 2.6, spin: 11, rise: 1, coarseness: 4, thickness: 0.42, life: 0.4, color: 0xffe2b0, deep: 0xe0502c, alpha: 0.5, additive: 0.7 });
      for (const [size, turn, delay] of [[2.1, 0, 0], [1.7, 2.1, 0.05], [1.9, 4.2, 0.1]]) {
        sprite({ tile: TILE.crescent, facing: FACING.floor, x: position.x, y: 0.7 + delay * 9 * isHigh, z: position.z, delay, life: 0.28, size: radius * size * 0.55, end: radius * size, turn, spin: 11, color: 0xfff2d8, fade: SUNSET });
      }
      ring(position, radius, SUNSET, { life: 0.36 });
      petals(at(position, 0.5), 7, { radius: radius * 0.6, rise: 2.6 });
    },
    // Up in the air goes whoever was leapt at.
    tossedUp(position) {
      motes(at(position, 0.2), 6, SILK, { radius: 0.5, rise: 4, life: 0.5, tile: TILE.streak, size: 0.3 });
      ring(position, 0.9, SILK, { life: 0.3 });
    },
    thrownDown({ x, z }, radius) {
      const spot = { x, y: 0, z };
      shockwave(spot, radius, 0xffe2b0, 0xa8401c, { height: 0.8, life: 0.4 });
      sigil(spot, radius * 0.7, SIGIL.cracks, SUNSET, { reveal: REVEAL.spread, appear: 0.1, life: 0.9, turn: random(0, TAU), core: 0xfff2d8 });
      smoke(at(spot, 0.1), 4, 0xa89a94, { size: 1.3, push: radius * 1.2, alpha: 0.3 });
    },
    lotusOpened(position, seconds) {
      sigil(position, 1.5, SIGIL.thorns, PETAL, { appear: 0.3, life: seconds, spin: 0.3, core: 0xfff0f6, alpha: 0.5 });
      petals(at(position, 0.3), 14, { radius: 1.2, rise: 2.2 });
      flare(at(position, 0.9), 2.6, PETAL, { life: 0.4 });
    },
    petalsFlew(position, radius) {
      times(16, (index, total) => {
        const angle = (index / total) * TAU + random(-0.15, 0.15);
        const pace = radius * random(1.6, 2.3);
        sprite({
          tile: TILE.crescent, x: position.x, y: 0.7, z: position.z, vx: Math.sin(angle) * pace, vy: random(0.4, 1.4), vz: Math.cos(angle) * pace, drag: 1.4,
          life: random(0.5, 0.75), size: 0.42, end: 0.2, turn: angle, spin: 8, color: 0xfff0f6, fade: PETAL,
        });
      });
      ring(position, radius, PETAL, { life: 0.5 });
      burst(at(position, 0.8), 1.3, 0xfff0f6, 0xd0487c, { life: 0.36, alpha: 0.6 });
    },
    petalsFell(position, count = 12) {
      petals(at(position, 0.6), count, { radius: 0.7, rise: 1.2 });
      if (count > 6) ring(position, 1.2, PETAL, { life: 0.35 });
    },
    envenomed(position) {
      motes(at(position, 0.7), 5, POISON, { radius: 0.4, rise: 1.2, life: 0.7 });
    },
    // About twenty times a second, for as long as the poison lasts.
    stillPoisoned(position) {
      if (Math.random() < 0.16) motes(at(position, 0.6), 1, POISON, { radius: 0.45, rise: 1.3, life: 0.8, size: 0.16, fade: DEEP_POISON });
    },
    twinCame(position) {
      ring(position, 1.6, SILK, { life: 0.5 });
      petals(at(position, 0.3), 16, { radius: 0.9, rise: 3 });
      flare(at(position, 1.2), 3, SILK, { life: 0.35 });
    },
    // A wave that leaves the hero, or comes back.
    crescentFlew(hero, radius, isBack) {
      const [near, far] = [radius * 0.5, radius * 2.2];
      for (const turn of [0, TAU / 3, (TAU * 2) / 3]) {
        sprite({ tile: TILE.crescent, facing: FACING.floor, x: hero.x, y: 0.8, z: hero.z, life: 0.45, size: isBack ? far : near, end: isBack ? near : far, turn, spin: isBack ? -5 : 5, color: 0xfff2d8, fade: isBack ? PETAL : SUNSET });
      }
      ring(hero, radius, isBack ? PETAL : SILK, { life: 0.45 });
    },
    // From one enemy to the next, nearly too fast to see.
    waltzed(from, to) {
      const path = { x0: from.x, z0: from.z, x1: to.x, z1: to.z };
      streak(path, 0xfff2d8, { y: CHEST, width: 0.7, life: 0.3 });
      streak(path, SUNSET, { y: CHEST, width: 1.3, life: 0.42, alpha: 0.6 });
      const body = at(to, CHEST);
      const yaw = Math.atan2(to.x - from.x, to.z - from.z);
      for (const slant of [-0.7, 0.7]) line(body, yaw + Math.PI / 2, slant, 2.6, 0xfff2d8, { life: 0.24, width: 0.34, fade: SUNSET });
      alongLine(path, 4, (spot) => petals(at(spot, CHEST), 1, { radius: 0.3, rise: 0.8, life: 0.8 }));
    },
    waltzEnded(hero, radius) {
      petals(at(hero, 0.4), 12, { radius: 1.2, rise: 2.4 });
      if (!(radius > 0)) return;
      effects.petalsFlew(hero, radius);
      shockwave(hero, radius, 0xffe2b0, 0xc0402c, { height: 1.2, life: 0.5 });
      flash(at(hero, 1), SILK, 1.5);
    },
    sidestepped(hero) {
      petals(at(hero, 0.6), 7, { radius: 0.7, rise: 1.6, life: 0.7 });
      ring(hero, 1.1, SILK, { life: 0.25 });
    },
    feinted(hero) {
      flare(at(hero, 1.2), 2, SILK, { life: 0.22 });
      petals(at(hero, 0.5), 5, { radius: 0.5 });
    },

    // --- Shadow ------------------------------------------------------------------------

    shadowsTaken(hero, gained) {
      motes(at(hero, 0.2), Math.min(10, 3 + gained * 2), SHADE, { radius: 0.7, rise: 2, life: 0.7, tile: TILE.smoke, size: 0.5, spin: 3 });
    },
    backstabbed(position, yaw, isAmbush) {
      const body = at(position, CHEST);
      const through = { x0: position.x - Math.sin(yaw) * 1.4, z0: position.z - Math.cos(yaw) * 1.4, x1: position.x + Math.sin(yaw) * 2.2, z1: position.z + Math.cos(yaw) * 2.2 };
      streak(through, 0xffffff, { y: CHEST, width: 0.5, life: 0.2 });
      streak(through, SHADE, { y: CHEST, width: 1.1, life: 0.3 });
      burst(body, isAmbush ? 1.3 : 0.8, PALE_SHADE, DEEP_SHADE, { life: 0.3, additive: 0.3 });
      sparks(body, isAmbush ? 18 : 9, PALE_SHADE, { speed: 7, lift: 3, yaw, spread: 1.3 });
      if (isAmbush) flash(body, SHADE, 1.2);
    },
    // One out of the enemy, and one out of every shade that stood around.
    shadowsTorn(places, hero) {
      for (const place of places) {
        drawnIn(place, hero, 5);
        sigil(place, 1, SIGIL.void, SHADE, { appear: 0.08, life: 0.5, spin: -4, core: PALE_SHADE });
      }
      volume({ x: hero.x, z: hero.z, radius: 1.6, end: 0.5, height: 2.8, top: 0.7, twist: 3, spin: -7, rise: 1.4, coarseness: 3, thickness: 0.5, life: 0.7, color: PALE_SHADE, deep: DEEP_SHADE, alpha: 0.6, additive: 0.35 });
    },
    // Everything that was taken in goes back out, and into one enemy.
    darkEnded(hero, position, shadows) {
      const size = 1.2 + Math.min(14, shadows) * 0.14;
      drawnIn(hero, position, 3 + Math.min(10, shadows), SHADE, 0.22);
      burst(at(position, 1), size, SHADE, BLACK, { life: 0.55, additive: 0.15, thickness: 0.95 });
      burst(at(position, 1), size * 0.6, 0xffffff, SHADE, { life: 0.24 });
      shockwave(position, size * 1.5, PALE_SHADE, DEEP_SHADE, { height: 1.6, life: 0.5, additive: 0.5 });
      sigil(position, size * 1.2, SIGIL.void, SHADE, { appear: 0.08, life: 1, spin: 2, core: 0xffffff });
      times(4 + Math.min(10, shadows), () => line(at(position, CHEST), random(0, TAU), random(-1, 1), size * 2.4, PALE_SHADE, { width: 0.24, life: 0.28, fade: SHADE, delay: random(0, 0.12) }));
      flash(at(position, 1.2), SHADE, 1 + Math.min(10, shadows) * 0.12);
    },
    terrified(position, height) {
      motes({ x: position.x, y: height, z: position.z }, 5, PALE_SHADE, { radius: 0.4, rise: 1.4, life: 0.7, tile: TILE.smoke, size: 0.5 });
      sigil(position, 0.9, SIGIL.hush, SHADE, { appear: 0.06, life: 0.5, core: PALE_SHADE, alpha: 0.7 });
    },
    stillScared(position, height) {
      if (Math.random() < 0.2) motes({ x: position.x, y: height * 0.95, z: position.z }, 1, PALE_SHADE, { radius: 0.35, rise: 1, life: 0.6, tile: TILE.smoke, size: 0.4 });
    },
    // A dark one gets up beside whoever it was taken from.
    shadeRose(position) {
      puff(position, BLACK, 4);
      sigil(position, 0.9, SIGIL.void, SHADE, { appear: 0.1, life: 0.6, core: PALE_SHADE, alpha: 0.7 });
    },
    shadeFaded(position) {
      smoke(at(position, 0.6), 4, BLACK, { radius: 0.5, size: 1, push: 0.7, rise: 1.5, alpha: 0.55, life: 0.8 });
      motes(at(position, 0.4), 4, SHADE, { radius: 0.5, rise: 1.8, life: 0.7 });
    },
    nightSpread(position, radius) {
      ring(position, radius, SHADE, { life: 0.34, alpha: 0.6 });
      floorGlow(position, radius * 0.6, DEEP_SHADE, { life: 0.4, alpha: 0.5 });
    },
    shadowWentOff({ x, z }, radius) {
      const spot = { x, y: 0, z };
      burst(at(spot, 0.8), radius * 0.6, SHADE, BLACK, { life: 0.42, additive: 0.25 });
      shockwave(spot, radius, PALE_SHADE, DEEP_SHADE, { height: 0.9, life: 0.4, additive: 0.5 });
      sparks(at(spot, 0.8), 10, PALE_SHADE, { speed: 6, lift: 3 });
    },
    wentUnseen(hero) {
      puff(hero, BLACK, 7);
      ring(hero, 1.8, SHADE, { life: 0.5 });
      flare(at(hero, 1.1), 2.6, SHADE, { life: 0.3 });
    },
    // About twenty times a second, for as long as nobody sees the hero.
    stillUnseen(hero) {
      if (Math.random() < 0.35) smoke(at(hero, 0.3), 1, BLACK, { radius: 0.5, size: 0.9, push: 0.4, rise: 1.2, alpha: 0.4, life: 0.8 });
    },
    readyToVanish(hero) {
      underfoot(1, SIGIL.void, SHADE, { appear: 0.2, life: 0.9, spin: 2, core: PALE_SHADE, alpha: 0.6 });
    },

    // --- Assassin ---------------------------------------------------------------

    // One of the stabs of a Savage Blow, or what they all leave behind.
    savaged(position, yaw, isLast) {
      const body = at(position, CHEST);
      stabs(body, yaw + Math.PI / 2, isLast ? 5 : 2, { length: isLast ? 3.2 : 2.5, every: isLast ? 0.02 : 0 });
      flare(body, isLast ? 2.8 : 1.3, isLast ? 0xffd0c8 : BLOOD, { tile: TILE.burst, life: 0.16, turn: random(0, TAU) });
      if (!isLast) return;
      sparks(body, 14, BLOOD, { speed: 7, lift: 4, yaw, spread: 2.4, fade: DEEP_BLOOD });
      ring(position, 1.3, BLOOD, { life: 0.3 });
    },
    struckTrue(position, height, isHuge) {
      const body = { x: position.x, y: height * 0.7, z: position.z };
      flare(body, isHuge ? 5 : 2.4, 0xffffff, { life: isHuge ? 0.3 : 0.18 });
      flare(body, isHuge ? 3.8 : 1.9, BLOOD, { tile: TILE.burst, life: 0.24, turn: random(0, TAU) });
      if (isHuge) sparks(body, 24, 0xffb0a0, { speed: 9, lift: 5, fade: BLOOD });
    },
    bombRolled({ x, z }) {
      const spot = { x, y: 0, z };
      ring(spot, 0.45, BLOOD, { life: 0.3 });
      sparks(at(spot, 0.3), 3, 0xffb0a0, { speed: 2, lift: 2, life: 0.3, size: 0.07 });
    },
    // `bombs` are the places. Those that lie together go off in one flash, so a pile of a
    // hundred costs no more to draw than a handful.
    bombsWentOff(bombs, radius) {
      const flashes = [];
      for (const { x, z } of bombs) {
        const near = flashes.find((spot) => Math.hypot(spot.x - x, spot.z - z) < ONE_FLASH) ?? (flashes.length >= MOST_FLASHES ? flashes[bombs.length % MOST_FLASHES] : null);
        if (near) near.count += 1;
        else flashes.push({ x, y: 0, z, count: 1 });
      }
      for (const spot of flashes) {
        const force = Math.min(1, 0.45 + spot.count * 0.06);
        const delay = random(0, 0.1);
        burst(at(spot, 0.7), radius * force * 0.62, 0xfff0c0, 0xd01c10, { life: 0.42, delay, additive: 0.7 });
        sparks(at(spot, 0.5), 5 + Math.min(12, spot.count), 0xffb060, { speed: 8 * force + 2, lift: 5, fade: BLOOD, delay });
        smoke(at(spot, 0.3), 1, 0x4a3c40, { size: 1.6 * force + 0.6, push: 1, alpha: 0.4, delay: delay + 0.12 });
        scorch(spot, radius * force * 0.4, { life: 3, alpha: 0.5 });
      }
      const biggest = flashes.toSorted((one, other) => other.count - one.count).slice(0, 4);
      for (const spot of biggest) shockwave(spot, radius, 0xffd080, 0xa01808, { height: 0.7 + Math.min(1.4, spot.count * 0.1), life: 0.42 });
      if (biggest.length > 0) flash(at(biggest[0], 1.2), 0xff7a40, Math.min(3, 1 + bombs.length * 0.12));
    },
    fizzled(hero) {
      smoke(at(hero, 0.4), 2, SMOKE, { size: 0.7, alpha: 0.3, life: 0.5 });
    },
    // Out of the way, or back where the strike began.
    sidledBack(position) {
      puff(position, DEEP_BLOOD, 2);
      ring(position, 1, BLOOD, { life: 0.24, alpha: 0.6 });
    },
    // In and out again before anybody has turned around.
    assassinated(from, position, yaw, height, isHidden) {
      const body = { x: position.x, y: height * 0.6, z: position.z };
      const through = { x0: from.x, z0: from.z, x1: position.x + Math.sin(yaw) * 1.6, z1: position.z + Math.cos(yaw) * 1.6 };
      streak(through, DEEP_BLOOD, { y: body.y, width: 1.3, life: 0.45 });
      streak(through, 0xffffff, { y: body.y, width: 0.34, life: 0.3 });
      line(body, yaw + Math.PI / 2, 0.9, 5, BLOOD, { width: 0.6, life: 0.3, fade: DEEP_BLOOD });
      line(body, yaw + Math.PI / 2, 0.9, 4.6, 0xffffff, { width: 0.2, life: 0.26 });
      sigil(position, isHidden ? 1.8 : 1.3, SIGIL.blood, BLOOD, { appear: 0.06, life: 0.7, core: 0xffffff });
      flash(body, BLOOD, isHidden ? 2 : 1.4);
    },
  };

  return { CHARGES, RELEASES, ZONES, effects };
}
