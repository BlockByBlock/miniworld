import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, alongLine, at, random, turnOf,
} from './spell-strokes.js';

// What the moves of a Knight look like, keyed like the other effects by an ability's
// `icon`, and what they leave behind. knight-props.js moves the shields of light, the
// guardians, and the hammer themselves; this is the light and the dust around them.

const STEEL = 0xdfe9ff;
const GOLD = 0xffc64a;
const PALE_GOLD = 0xfff0c0;
const DEEP_GOLD = 0xd08a20;
const IRON = 0xb9c4d8;
const DUST = 0x9d96b4;
const CHEST = 1.1;

export function createKnightShow({ sprite, decal, volume }, strokes, { flash }) {
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, flames, rocks, pillar, sigil, underfoot, fissure, shockwave, burst, gather, streak, slash,
  } = strokes;

  // The point goes in, and light comes out the other side.
  function thrust(from, yaw, { reach = 2.4, width = 0.42, side = 0, delay = 0, color = 0xffffff } = {}) {
    const across = yaw + Math.PI / 2;
    const [x, z] = [from.x + Math.sin(across) * side, from.z + Math.cos(across) * side];
    const line = { x0: x + Math.sin(yaw) * 0.5, z0: z + Math.cos(yaw) * 0.5, x1: x + Math.sin(yaw) * reach, z1: z + Math.cos(yaw) * reach };
    streak(line, color, { y: CHEST, life: 0.16, width, delay });
    flare({ x: line.x1, y: from.y + CHEST, z: line.z1 }, 1.1, STEEL, { life: 0.14, delay });
  }

  // A shield as big as a door, made of light.
  function shieldOfLight(spot, yaw, { size = 1.6, end = 2.6, life = 0.34, delay = 0, color = GOLD } = {}) {
    decal({ design: SIGIL.shield, ...spot, upright: true, turn: yaw, reveal: REVEAL.whole, delay, life, size, end, color, core: 0xfff6d0 });
  }

  const CHARGES = {
    perfect: (hero, hand, windup) => gather(hand, windup, PALE_GOLD, { count: 10, reach: 1.3, tile: TILE.star }),
    perfectMoment: (hero, hand, windup) => gather(at(hero, 1), windup, PALE_GOLD, { count: 14, reach: 1.9, tile: TILE.star }),
    charge: (hero, hand, windup) => {
      gather(hand, windup, 0xffb35a, { count: 8, reach: 1.4 });
      smoke(at(hero, 0.1), 3, DUST, { size: 0.9, push: 1.4, alpha: 0.3 });
    },
    groundSlam: (hero, hand, windup) => gather(at(hero, 2.2), windup, 0xffd08a, { count: 14, reach: 1.6 }),
    ironGiant: (hero, hand, windup) => gather(at(hero, 1), windup, IRON, { count: 14, reach: 1.9 }),
    pillar: (hero, hand, windup, target) => {
      gather(hand, windup, PALE_GOLD, { count: 9, reach: 1.3, tile: TILE.star });
      if (target) sigil(target, 1.6, SIGIL.glory, GOLD, { appear: windup, life: windup + 0.12, spin: 2, core: 0xffffff, alpha: 0.75 });
    },
    lightHammer: (hero, hand, windup) => gather(hand, windup, 0xffe08a, { count: 14, reach: 1.7, tile: TILE.star }),
    sanctuary: (hero, hand, windup) => gather(at(hero, 1.6), windup, PALE_GOLD, { count: 14, reach: 2, tile: TILE.star }),
  };
  CHARGES.twicePerfect = CHARGES.perfect;
  CHARGES.chargeAgain = CHARGES.charge;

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
      shieldOfLight(front, yaw, { size: isWide ? 1.7 : 1.2, end: isWide ? 3 : 2 });
      shockwave(isAround ? hero : ahead(hero, yaw, isWide ? 1 : 1.5, 0), isAround ? ability.range : isWide ? 2.9 : 1.6, 0xffe09a, 0xb07018, { height: 0.7, life: 0.32, alpha: 0.65 });
      sparks(front, isWide ? 14 : 8, 0xffd070, { speed: 6.5, lift: 3, yaw, spread: isAround ? TAU : isWide ? 2.6 : 1.2 });
      smoke({ ...front, y: 0.1 }, 2, DUST, { size: 1, alpha: 0.26, push: 2 });
    },
    charge({ hero }) {
      ring(hero, 1.4, 0xffb35a, { life: 0.3 });
      smoke(at(hero, 0.1), 4, DUST, { size: 1.2, push: 2.2, alpha: 0.34 });
    },
    groundSlam({ hero }) {
      flare(at(hero, 0.6), 3, 0xffe0a0, { tile: TILE.burst });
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
  RELEASES.chargeAgain = RELEASES.charge;
  RELEASES.parry = RELEASES.stab;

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
    encored(position) {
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

    // --- Juggernaut ------------------------------------------------------------------

    ranThrough(line, width, count) {
      const turn = turnOf(line);
      const end = { x: line.x1, y: 0, z: line.z1 };
      streak(line, 0xffd89a, { life: 0.34, width });
      streak(line, 0xffffff, { life: 0.24, width: width * 0.4, y: 1.2 });
      alongLine(line, 6, (spot, share) => {
        smoke(at(spot, 0.1), 1, DUST, { size: 1.3, push: 1.4, alpha: 0.36, delay: share * 0.1 });
        sparks(at(spot, 0.3), 2, 0xffc070, { speed: 5, lift: 3, yaw: turn, spread: 2.4, delay: share * 0.1 });
      });
      shieldOfLight(at(end, 1.15), turn, { size: 1.5, end: 2.8 });
      shockwave(end, 1.8 + Math.min(5, count) * 0.25, 0xffd89a, 0xb06018, { height: 0.9, life: 0.34, alpha: 0.7 });
      flash(at(end, 1), 0xffc070, 0.9 + Math.min(5, count) * 0.15);
    },
    slammedDown(position) {
      shockwave(position, 2.2, 0xffd89a, 0x9a4c14, { height: 0.8, life: 0.4 });
      fissure(position, 1.4, { hot: 0xffe8c0, color: 0xffa040, life: 1.2 });
      smoke(at(position, 0.1), 4, DUST, { size: 1.3, push: 2.6, alpha: 0.36 });
    },
    // The shield goes into the floor, and everything on it jumps.
    groundShook(position, radius) {
      for (const [share, delay] of [[0.55, 0], [1, 0.08]]) shockwave(position, radius * share, 0xffe0a0, 0xa8580c, { height: 1.5, life: 0.5, delay });
      fissure(position, Math.min(radius, 6) * 0.8, { hot: 0xfff0c0, color: 0xffa030, life: 2.2 });
      ring(position, radius, 0xffc860, { life: 0.5 });
      rocks(position, 22, { speed: radius * 1.5, lift: 7.5, size: 0.2 });
      smoke(at(position, 0.1), 8, DUST, { size: 1.7, push: radius * 1.2, alpha: 0.34 });
      flash(at(position, 1), 0xffd080, 1.8);
    },
    // What a giant does to the floor with every blow.
    trembled(position, radius) {
      shockwave(position, radius, 0xd8e4ff, 0x46567a, { height: 1, life: 0.42, alpha: 0.75 });
      ring(position, radius, IRON, { life: 0.4 });
      rocks(position, 10, { speed: radius * 1.3, lift: 5.5, size: 0.18 });
      sigil(position, radius * 0.55, SIGIL.cracks, 0xcad8ff, { reveal: REVEAL.spread, appear: 0.1, life: 0.9, turn: random(0, TAU), grow: 1, core: 0xffffff, alpha: 0.7 });
    },
    rang(position, radius) {
      sprite({ tile: TILE.arcs, ...at(position, 1.3), life: 0.35, size: 0.8, end: 2.4, color: 0xffe8b0 });
      ring(position, Math.max(1.4, radius), 0xffe08a, { life: 0.5 });
      if (radius > 0) ring(position, radius * 0.7, 0xffe08a, { life: 0.5, delay: 0.12 });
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
    // One layer less. It may go off like a bomb.
    lightBroke(position, radius) {
      strokes.shards(at(position, 1), radius > 0 ? 18 : 9, { out: 6.5, up: [1, 5], life: [0.4, 0.8], width: 0.16, height: 0.34, gravity: 9, spin: [6, 14], color: 0xffe08a });
      ring(position, 1.6, GOLD, { life: 0.35 });
      if (radius === 0) return;
      volume({ form: FORM.dome, x: position.x, z: position.z, radius: 0.6, end: radius, height: 0.7, life: 0.5, coarseness: 3, thickness: 0.75, rim: 1, color: 0xfff6d8, deep: 0xe0901c, alpha: 0.8 });
      shockwave(position, radius * 1.05, 0xffe8b0, 0xe08a1c, { height: 1.3 });
      pillar(position, 0xffe0a0, { height: 8, width: 2.6, life: 0.7, alpha: 0.6 });
      flash(at(position, 1.2), 0xffe0a0, 1.7);
    },
    // A guardian's sword comes down.
    guardStruck(position, index) {
      sprite({ tile: TILE.crescent, ...at(position, 1.3), life: 0.24, size: 1.4, end: 3, turn: Math.PI / 2 + [0.6, -0.6, 0][index % 3], color: 0xffffff, fade: 0xffd070 });
      sparks(at(position, CHEST), 6, 0xffe8b0, { speed: 5, lift: 2.6, life: 0.35 });
    },
    hammerPassed(position) {
      burst(at(position, 1), 1.2, 0xfff6d8, 0xe0a030, { life: 0.26, rim: 1, thickness: 0.6, alpha: 0.6 });
      sparks(at(position, CHEST), 9, 0xffe08a, { speed: 6.5, lift: 4 });
    },
    hammerFlies(line, width, seconds) {
      for (const delay of [0, seconds]) streak(line, 0xffe0a0, { y: 1, life: seconds + 0.1, width: width * 0.5, alpha: 0.55, delay });
    },
    haloBurned(position, radius) {
      ring(position, radius, 0xffb84a, { life: 0.5, from: 0.8, alpha: 0.7 });
      floorGlow(position, radius * 0.7, 0xffa030, { life: 0.55, alpha: 0.22 });
      times(6, (index, total) => {
        const angle = (index / total) * TAU + random(0, 0.8);
        flames({ x: position.x + Math.sin(angle) * radius * 0.9, y: 0.15, z: position.z + Math.cos(angle) * radius * 0.9 }, 1, { radius: 0.2, rise: 2, size: 0.8, color: 0xffd070, fade: 0xe07a18 });
      });
    },
    blinded(position, height) {
      sprite({ tile: TILE.flare, facing: FACING.camera, x: position.x, y: height * 0.9, z: position.z, life: 0.4, size: 1, end: 2.4, color: 0xffffff, fade: 0xffe08a });
    },
  };

  return { CHARGES, RELEASES, ZONES, effects };
}
