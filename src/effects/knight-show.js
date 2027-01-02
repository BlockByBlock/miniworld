import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, at, random,
} from './spell-strokes.js';

// What the moves of a Knight look like, keyed like the other effects by an ability's
// `icon`, and what they leave behind. knight-props.js moves the plates, the blades of light,
// and the hammer themselves; this is the light and the dust around them.

const STEEL = 0xdfe9ff;
const GOLD = 0xffc64a;
const PALE_GOLD = 0xfff0c0;
const DEEP_GOLD = 0xd08a20;
const IRON = 0xb9c4d8;
const HOT_IRON = 0xff9a4a;
const DUST = 0x9d96b4;
const CHEST = 1.1;

export function createKnightShow({ sprite, decal, volume }, strokes, { flash }) {
  const {
    ring, floorGlow, flare, sparks, motes, smoke, rocks, pillar, sigil, underfoot, fissure, shockwave, burst, gather, streak, slash,
  } = strokes;

  // The point goes in, and light comes out the other side.
  function thrust(from, yaw, { reach = 2.4, width = 0.42, side = 0, delay = 0, color = 0xffffff } = {}) {
    const across = yaw + Math.PI / 2;
    const [x, z] = [from.x + Math.sin(across) * side, from.z + Math.cos(across) * side];
    const line = { x0: x + Math.sin(yaw) * 0.5, z0: z + Math.cos(yaw) * 0.5, x1: x + Math.sin(yaw) * reach, z1: z + Math.cos(yaw) * reach };
    streak(line, color, { y: CHEST, life: 0.16, width, delay });
    flare({ x: line.x1, y: from.y + CHEST, z: line.z1 }, 1.1, STEEL, { life: 0.14, delay });
  }

  // A shield as big as a door.
  function greatShield(spot, yaw, { size = 1.6, end = 2.6, life = 0.34, delay = 0, color = IRON } = {}) {
    decal({ design: SIGIL.shield, ...spot, upright: true, turn: yaw, reveal: REVEAL.whole, delay, life, size, end, color, core: 0xffffff });
  }

  const CHARGES = {
    perfect: (hero, hand, windup) => gather(hand, windup, PALE_GOLD, { count: 10, reach: 1.3, tile: TILE.star }),
    perfectMoment: (hero, hand, windup) => gather(at(hero, 1), windup, PALE_GOLD, { count: 14, reach: 1.9, tile: TILE.star }),
    groundSlam: (hero, hand, windup) => gather(at(hero, 2.2), windup, HOT_IRON, { count: 12, reach: 1.6 }),
    ironGiant: (hero, hand, windup) => gather(at(hero, 1), windup, IRON, { count: 14, reach: 1.9 }),
    pillar: (hero, hand, windup, target) => {
      gather(hand, windup, PALE_GOLD, { count: 9, reach: 1.3, tile: TILE.star });
      if (target) sigil(target, 1.6, SIGIL.glory, GOLD, { appear: windup, life: windup + 0.12, spin: 2, core: 0xffffff, alpha: 0.75 });
    },
    lightHammer: (hero, hand, windup) => gather(hand, windup, 0xffe08a, { count: 14, reach: 1.7, tile: TILE.star }),
    sanctuary: (hero, hand, windup) => gather(at(hero, 1.6), windup, PALE_GOLD, { count: 14, reach: 2, tile: TILE.star }),
  };
  CHARGES.twicePerfect = CHARGES.perfect;

  const RELEASES = {
    stab({ hero, yaw }) {
      thrust(hero, yaw);
      sparks(ahead(hero, yaw, 2, CHEST), 6, STEEL, { speed: 5, lift: 1.4, life: 0.28, yaw, spread: 0.8 });
    },
    threeStabs({ hero, yaw }) {
      thrust(hero, yaw, { side: 0.2 });
    },
    threeSlashes({ hero, yaw, ability }) {
      slash(hero, yaw, { size: ability.range * 1.2, color: 0xffffff, fade: 0x9ab4ff, life: 0.22 });
    },
    holySwing({ hero, yaw, ability }) {
      const side = ability.id === 'swing2' ? -1 : 1;
      slash(hero, yaw, { size: ability.range * 1.25, side, color: 0xfff6d8, fade: GOLD, life: 0.24 });
      sparks(ahead(hero, yaw, 1.6, CHEST), 8, 0xffdf90, { speed: 5, lift: 2.4, yaw: yaw + side * 0.8, spread: 1.4, life: 0.4 });
    },
    // One wide sweep for everyone around, or a push for whoever is in front.
    shieldBash({ hero, yaw, ability }) {
      const front = ahead(hero, yaw, 1.2, CHEST);
      const isWide = ability.arcDegrees > 0;
      const isAround = ability.arcDegrees >= 360;
      greatShield(front, yaw, { size: isWide ? 1.7 : 1.2, end: isWide ? 3 : 2 });
      shockwave(isAround ? hero : ahead(hero, yaw, isWide ? 1 : 1.5, 0), isAround ? ability.range : isWide ? 2.9 : 1.6, 0xdfe6f4, 0x4a5878, { height: 0.7, life: 0.32, alpha: 0.65 });
      sparks(front, isWide ? 14 : 8, HOT_IRON, { speed: 6.5, lift: 3, yaw, spread: isAround ? TAU : isWide ? 2.6 : 1.2 });
      smoke({ ...front, y: 0.1 }, 2, DUST, { size: 1, alpha: 0.26, push: 2 });
    },
    // Light runs along the floor, and whatever was being cast goes out.
    spellBreaker({ hero, yaw, target }) {
      slash(hero, yaw, { size: 3.6, color: 0xffffff, fade: 0x5fa8ff, life: 0.22 });
      if (!target) return;
      streak({ x0: hero.x, z0: hero.z, x1: target.x, z1: target.z }, 0x9fd0ff, { y: CHEST, width: 0.7, life: 0.26 });
      decal({ design: SIGIL.hush, ...at(target, CHEST), upright: true, turn: yaw, reveal: REVEAL.whole, life: 0.34, size: 0.8, end: 2.2, color: 0x6fb4ff, core: 0xffffff });
      sparks(at(target, CHEST), 12, 0xbfe2ff, { speed: 6, lift: 3, yaw, spread: 2.6 });
    },
    groundSlam({ hero }) {
      flare(at(hero, 0.6), 3, IRON, { tile: TILE.burst });
    },
    // Heavy all of a sudden: the floor cracks under every step.
    ironGiant({ hero, ability }) {
      underfoot(2.1, SIGIL.cracks, IRON, { reveal: REVEAL.spread, appear: 0.3, life: ability.seconds, core: 0xffffff, alpha: 0.5 });
      shockwave(hero, 3.6, 0xe4ecff, 0x4a5878, { height: 1.4, life: 0.5 });
      volume({ follow: true, radius: 1.5, end: 1, height: 3.4, top: 0.8, twist: 2.4, spin: -5, rise: 1.4, coarseness: 3, thickness: 0.5, life: 0.7, color: 0xe4ecff, deep: 0x48587c, alpha: 0.7 });
      rocks(hero, 14, { speed: 4.4, lift: 6, size: 0.2 });
      smoke(at(hero, 0.1), 6, DUST, { size: 1.5, push: 3, alpha: 0.36 });
      flash(at(hero, 1.4), 0xcad8ff, 1.5);
    },
    lightHammer({ hero, yaw }) {
      const front = ahead(hero, yaw, 0.9, CHEST);
      flare(front, 3.4, PALE_GOLD, { tile: TILE.burst });
      slash(hero, yaw, { size: 3.4, color: 0xfff6d8, fade: GOLD, distance: 0.9 });
      flash(front, 0xffe0a0, 1.2);
    },
    perfectMoment({ hero, ability }) {
      underfoot(1.9, SIGIL.glory, 0xffe08a, { appear: 0.25, life: ability.seconds, spin: 1.2, core: 0xffffff, alpha: 0.7 });
      volume({ follow: true, radius: 0.7, end: 1.1, height: 3.2, top: 0.7, twist: 3, spin: 6, rise: 1.6, coarseness: 3, thickness: 0.44, life: ability.seconds, color: 0xfffbe8, deep: 0xe0b040, alpha: 0.34, additive: 0.8 });
      flare(at(hero, 1.5), 5, 0xffffff, { life: 0.4 });
      for (const delay of [0, 0.12]) ring(hero, 3, 0xffe8a0, { life: 0.5, delay });
      flash(at(hero, 1.2), 0xfff0c0, 1.8);
    },
    pillar() {},
    perfect() {},
  };
  RELEASES.twicePerfect = RELEASES.perfect;
  RELEASES.parry = ({ hero, yaw, ability }) => {
    greatShield(ahead(hero, yaw, 0.8, 1.15), yaw, { size: 0.7, end: 1.5, life: 0.2, color: STEEL });
    ring(hero, 1.3, STEEL, { life: 0.25 });
    flare(ahead(hero, yaw, 0.8, 1.5), 1.6, 0xffffff, { life: 0.16 });
    underfoot(1.15, SIGIL.ward, STEEL, { appear: 0.08, life: ability.seconds, spin: 1.5, core: 0xffffff, alpha: 0.6 });
  };

  const ZONES = {
    // A dome that goes wherever the hero goes.
    sanctuary: {
      begin(zone, { radius, seconds }) {
        const hero = { x: zone.x, y: 0, z: zone.z };
        volume({ form: FORM.dome, follow: true, y: 0, radius: radius * 0.94, end: radius, height: 0.8, life: seconds, spin: 0.25, rise: 0.3, coarseness: 3, thickness: 0.34, rim: 1, color: 0xfff6d8, deep: 0xe0a030, alpha: 0.5 });
        underfoot(radius, SIGIL.glory, GOLD, { appear: 0.35, life: seconds, spin: 0.3, core: 0xffffff, alpha: 0.6 });
        shockwave(hero, radius * 1.2, 0xfff0c0, DEEP_GOLD, { height: 1.4, life: 0.5 });
        pillar(hero, 0xffe8a8, { height: 9, width: 2.6, life: 0.8, alpha: 0.6 });
        flash(at(hero, 1.4), 0xffe8b0, 1.8);
      },
      linger(zone, { radius }) {
        motes(at({ x: zone.x, y: 0, z: zone.z }, 0.2), 1, PALE_GOLD, { radius, rise: 1.8, life: 1.2, tile: TILE.star, size: 0.24, spin: 3 });
      },
    },
  };

  // Holy ground: what a pillar leaves behind.
  ZONES.holy = {
    begin(zone, { radius, seconds }) {
      sigil(zone, radius, SIGIL.glory, GOLD, { appear: 0.25, life: seconds, spin: 0.25, core: 0xffffff, alpha: 0.6 });
      floorGlow(zone, radius * 0.85, 0xffb84a, { life: seconds, alpha: 0.24 });
    },
    linger(zone, { radius }) {
      if (Math.random() < radius / 5) motes(at({ x: zone.x, y: 0, z: zone.z }, 0.1), 1, PALE_GOLD, { radius: radius * 0.8, rise: 1.8, life: 1, tile: TILE.star, size: 0.22, spin: 3 });
    },
  };

  const effects = {
    // --- Duelist ---------------------------------------------------------------------

    // Everything at once in one spot: a cross of light, and a cut straight through.
    perfectBlow(position, yaw, { isLast = false, isAgain = false } = {}) {
      const body = at(position, CHEST);
      const through = { x0: position.x - Math.sin(yaw) * 2.2, z0: position.z - Math.cos(yaw) * 2.2, x1: position.x + Math.sin(yaw) * 2.8, z1: position.z + Math.cos(yaw) * 2.8 };
      streak(through, 0xffffff, { y: CHEST, life: 0.26, width: 0.9 });
      sprite({ tile: TILE.crescent, ...body, life: 0.26, size: 2.2, end: 4.4, turn: Math.PI / 2 + (isAgain ? -0.7 : 0.7), color: 0xffffff, fade: GOLD });
      flare(body, isLast ? 7 : 5, 0xffffff, { life: 0.3 });
      flare(body, 3.2, PALE_GOLD, { tile: TILE.burst, life: 0.24, turn: random(0, TAU) });
      sparks(body, 22, 0xffe08a, { speed: 9, lift: 4, yaw, spread: 1.7, size: 0.13 });
      ring(position, 1.7, GOLD, { life: 0.35 });
      flash(body, 0xffe8b0, isLast ? 2 : 1.3);
      if (!isLast) return;
      pillar(position, 0xffe8a8, { height: 8, width: 1.8, life: 0.6 });
      sigil(position, 1.7, SIGIL.glory, GOLD, { appear: 0.1, life: 0.7, core: 0xffffff });
    },
    // One of many stabs, each a little beside the last.
    stabbed(from, yaw, index) {
      thrust(from, yaw, { side: index % 2 === 0 ? 0.22 : -0.22, width: 0.36 });
    },
    // A hand's breadth, and the blow goes past.
    parried(hero, yaw) {
      const spot = ahead(hero, yaw, 0.8, 1.2);
      sprite({ tile: TILE.arcs, ...spot, life: 0.22, size: 0.9, end: 2.2, turn: random(0, TAU), color: 0xffffff, fade: STEEL });
      flare(spot, 2, 0xffffff, { life: 0.18 });
      sparks(spot, 12, 0xffe8b0, { speed: 7, lift: 3, yaw: yaw + 1.2, spread: 1.4, life: 0.35 });
    },
    // The same in time: it rings, and everything stops for a moment.
    parriedInTime(hero, yaw) {
      const spot = ahead(hero, yaw, 0.9, 1.25);
      greatShield(spot, yaw, { size: 1.3, end: 3, life: 0.4, color: GOLD });
      flare(spot, 5.5, 0xffffff, { life: 0.3 });
      flare(spot, 3.4, PALE_GOLD, { tile: TILE.burst, life: 0.24, turn: random(0, TAU) });
      sparks(spot, 26, 0xffe08a, { speed: 9, lift: 4, yaw, spread: 2.6, size: 0.13 });
      ring(hero, 2.4, GOLD, { life: 0.4 });
      flash(spot, 0xffe8b0, 1.5);
    },
    // About twenty times a second, for as long as the sword is up.
    swordIsUp(hero, yaw, hasTurned) {
      greatShield(ahead(hero, yaw, 0.8, 1.15), yaw, { size: 1.45, end: 1.5, life: 0.12, color: hasTurned ? GOLD : STEEL });
    },
    cheered(position) {
      motes(at(position, 0.4), 12, 0xffe08a, { radius: 0.9, rise: 3, tile: TILE.star, size: 0.24, spin: 4 });
      ring(position, 1.6, 0xffe08a, { life: 0.4 });
    },
    // A blow against somebody who cannot be hurt right now.
    shruggedOff(hero, isIron) {
      const color = isIron ? IRON : PALE_GOLD;
      burst(at(hero, 1), 1.25, 0xffffff, color, { life: 0.24, rim: 1, thickness: 0.6, alpha: 0.4 });
      sparks(at(hero, 1.2), 8, color, { speed: 5.5, lift: 3, life: 0.35 });
    },
    // About twenty times a second, for as long as nothing hurts.
    untouched(position) {
      if (Math.random() < 0.4) motes(at(position, 0.3), 1, PALE_GOLD, { radius: 0.6, rise: 2.2, life: 0.7, tile: TILE.star, size: 0.18, spin: 3 });
    },

    // The answer that reaches everyone in front.
    answeredWide(hero, yaw, reach) {
      slash(hero, yaw, { size: reach * 1.4, color: 0xffffff, fade: GOLD, life: 0.26 });
    },
    // Too bright to see, and then for as long as it lasts, about twenty times a second.
    shone(position, height) {
      flare({ x: position.x, y: height * 0.9, z: position.z }, 1.8, 0xfff6d8, { life: 0.22 });
    },
    stillDazzled(position, height) {
      if (Math.random() < 0.3) motes({ x: position.x, y: height * 0.9, z: position.z }, 1, PALE_GOLD, { radius: 0.35, rise: 0.4, life: 0.5, tile: TILE.star, size: 0.24, spin: 5 });
    },
    // A grand entrance, and the glow that stays for as long as it lasts.
    entered(position) {
      ring(position, 2, GOLD, { life: 0.5 });
      flare(at(position, 1.4), 4, 0xffffff, { life: 0.35 });
      flash(at(position, 1.2), 0xffe8b0, 1.3);
    },
    entering(position) {
      motes(at(position, 0.6), 2, 0xffd060, { radius: 0.55, rise: 2.4, life: 0.5, tile: TILE.star, size: 0.28, spin: 4 });
    },
    faithHealed(position) {
      sigil(position, 1.3, SIGIL.glory, GOLD, { appear: 0.08, life: 0.5, core: 0xffffff, alpha: 0.7 });
      motes(at(position, 0.3), 6, PALE_GOLD, { radius: 0.6, rise: 2.4, tile: TILE.star, size: 0.2, spin: 3 });
    },

    // --- Bastion ---------------------------------------------------------------------

    // The shield goes into the floor, and everything on it jumps. `share` is how hard.
    groundShook(position, radius, share, isLast) {
      const force = 0.45 + share * 0.55;
      for (const [reach, delay] of [[0.55, 0], [1, 0.08]]) shockwave(position, radius * reach, 0xf0f5ff, isLast ? 0x46567a : 0x3a62b0, { height: 0.8 + force * 0.8, life: 0.45, delay });
      fissure(position, Math.min(radius, 6) * 0.75 * force, { hot: 0xffffff, color: 0x86aaff, life: 0.8 + force });
      ring(position, radius, IRON, { life: 0.45 });
      rocks(position, Math.round(6 + force * 12), { speed: radius * 1.5, lift: 4 + force * 3, size: 0.2 });
      smoke(at(position, 0.1), Math.round(2 + force * 4), DUST, { size: 1.5, push: radius * 1.2, alpha: 0.3 });
      flash(at(position, 1), 0xbcd0ff, 0.7 + force);
    },
    // No more goes in: it shows on the shield, and on the floor for a moment.
    shieldFilled(hero, yaw) {
      sparks(ahead(hero, yaw, 0.8, 1.1), 10, IRON, { speed: 5, lift: 3, yaw, spread: 1.6, life: 0.3 });
      ring(hero, 1.9, IRON, { life: 0.4 });
    },
    // The push that comes after a bash.
    echoed(position) {
      burst(at(position, 1), 0.95, 0xffffff, 0x6f95f0, { life: 0.22, rim: 1, thickness: 0.6, alpha: 0.5 });
      ring(position, 1.1, IRON, { life: 0.26 });
    },
    // About twenty times a second, under everyone who stands against the force.
    pressed({ x, z }, hero) {
      if (Math.random() > 0.05) return;
      const [dx, dz] = [x - hero.x, z - hero.z];
      const far = Math.hypot(dx, dz) || 1;
      streak({ x0: x - (dx / far) * 0.9, z0: z - (dz / far) * 0.9, x1: x + (dx / far) * 0.5, z1: z + (dz / far) * 0.5 }, IRON, { y: 0.25, life: 0.4, width: 0.3 });
    },
    // The blow goes back the way it came.
    reflected(hero, position, radius) {
      streak({ x0: hero.x, z0: hero.z, x1: position.x, z1: position.z }, STEEL, { y: CHEST, life: 0.16, width: 0.3 });
      flare(at(position, CHEST), 1.4, 0xffffff, { life: 0.16 });
      if (radius > 0) ring(hero, radius, IRON, { life: 0.4 });
    },
    // Something red over somebody's head.
    angry(position, height) {
      if (Math.random() < 0.35) motes({ x: position.x, y: height + 0.1, z: position.z }, 1, 0xff4a30, { radius: 0.3, rise: 1.6, life: 0.5, size: 0.22 });
    },

    // --- Paladin ---------------------------------------------------------------------

    // Light out of the sky, right through whoever stands there.
    lightFell({ x, z }, radius) {
      const spot = { x, y: 0, z };
      pillar(spot, 0xffdf90, { height: 11, width: radius * 0.62, life: 0.6, alpha: 0.42 });
      volume({ x, z, radius: radius * 0.3, end: radius * 0.4, height: 9, top: 1, twist: 1.2, spin: 3, rise: -2.4, coarseness: 3, thickness: 0.5, life: 0.5, color: 0xfff0c0, deep: 0xe09a20, alpha: 0.42, additive: 0.7 });
      shockwave(spot, radius, 0xfff0c0, DEEP_GOLD, { height: 0.9, life: 0.42 });
      sigil(spot, radius * 0.8, SIGIL.glory, GOLD, { appear: 0.1, life: 0.8, spin: 0.8, core: 0xffffff, alpha: 0.8 });
      motes(at(spot, 0.3), 12, 0xffeeb0, { radius: radius * 0.6, rise: 2.8, tile: TILE.star, size: 0.24, spin: 3 });
      flash(at(spot, 1.5), 0xffe8b0, 1.5);
    },
    lightRose(position) {
      ring(position, 1.5, 0xffe08a, { life: 0.4 });
      motes(at(position, 0.3), 10, PALE_GOLD, { radius: 0.9, rise: 2.4, tile: TILE.star, size: 0.22, spin: 3 });
    },
    lightWentOut(position) {
      strokes.shards(at(position, 1.6), 7, { out: 3, up: [1, 3], life: [0.4, 0.7], width: 0.12, height: 0.3, gravity: 9, spin: [6, 14], color: 0xc8a860 });
      smoke(at(position, 1), 2, DUST, { size: 1, alpha: 0.24 });
    },
    // Every mark on somebody goes off at once.
    judged(position, count, radius) {
      const size = 1.1 + Math.min(6, count) * 0.16;
      burst(at(position, 1), size, 0xffffff, 0xe0a030, { life: 0.28, rim: 1, thickness: 0.6, alpha: 0.7 });
      sigil(position, size, SIGIL.glory, GOLD, { appear: 0.06, life: 0.45, core: 0xffffff });
      sparks(at(position, CHEST), 5 + count * 2, 0xffe08a, { speed: 7, lift: 4, life: 0.4 });
      if (radius > 0) ring(position, radius, 0xffe08a, { life: 0.35 });
    },
    hammerPassed(position) {
      burst(at(position, 1), 1.2, 0xfff6d8, 0xe0a030, { life: 0.26, rim: 1, thickness: 0.6, alpha: 0.6 });
      sparks(at(position, CHEST), 9, 0xffe08a, { speed: 6.5, lift: 4 });
    },
    hammerFlies(line, width, seconds) {
      for (const delay of [0, seconds]) streak(line, 0xffe0a0, { y: 1, life: seconds + 0.1, width: width * 0.5, alpha: 0.55, delay });
    },
    blinded(position, height) {
      sprite({ tile: TILE.flare, facing: FACING.camera, x: position.x, y: height * 0.9, z: position.z, life: 0.4, size: 1, end: 2.4, color: 0xffffff, fade: 0xffe08a });
    },
  };

  return { CHARGES, RELEASES, ZONES, effects };
}
