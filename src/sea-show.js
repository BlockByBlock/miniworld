import { DIVE_METERS } from './sea-props.js';
import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, alongLine, at, random, spotIn, turnOf,
} from './spell-strokes.js';

// What the skills of an Aqua Master look like, keyed like the other effects by an ability's
// `icon`, and what they leave behind. sea-props.js moves the ray, the shark, and the
// dolphin; this is the water they come out of and the lightning on them.

const SPARK = 0xe8fbff;
const BOLT = 0x7fe8ff;
const DEEP_BOLT = 0x1f62d8;
const FOAM = 0xdcf8ff;
const WATER = 0x58c4e8;
const DEEP_WATER = 0x12588c;

export function createSeaShow({ sprite, decal, volume }, strokes, { flash }) {
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, sigil, underfoot, shockwave, burst, gather, streak, pillar,
  } = strokes;

  // Drops thrown up in a crown, and a wave that runs out over the floor.
  function splash(position, size = 1, delay = 0) {
    shockwave(position, 1.9 * size, FOAM, DEEP_WATER, { height: 1.1 * size, delay, alpha: 0.7, additive: 0.35 });
    sparks(at(position, 0.2), 9 * size, FOAM, { speed: 3.6 * size, lift: 8, life: 0.7, size: 0.13, delay, fade: WATER });
    ring(position, 1.7 * size, WATER, { life: 0.5, delay, alpha: 0.7 });
  }
  // Short arcs that jump around a body.
  function crackle(body, size = 1) {
    sprite({ tile: TILE.arcs, ...body, life: 0.28, size: 0.7 * size, end: 1.6 * size, turn: random(0, TAU), color: SPARK, fade: DEEP_BOLT });
  }

  const effects = {

    // --- lightning ---

    // From the clouds down to the floor, thicker at its foot. Where many of them fall at
    // once they must not be blinding, or the room is nothing but white.
    lightning(position, size = 1, { isBlinding = true } = {}) {
      const { x, z } = position;
      for (const [y, height, width] of [[2.3, 4.6, 2.4], [6.8, 4.6, 1.9]]) {
        for (const [life, wide, color] of [[0.26, 1.5, BOLT], [0.17, 0.8, 0xffffff]]) {
          sprite({ tile: TILE.bolt, facing: FACING.upright, x, y, z, life, size: width * wide * size, end: width * wide * size * 0.8, stretch: height / (width * wide * size), color, fade: DEEP_BOLT });
        }
      }
      const body = at(position, 0.9);
      crackle(body, 1.5 * size);
      if (isBlinding) {
        flare(body, 2.8 * size, 0xffffff, { tile: TILE.burst, life: 0.14 });
        sigil(position, 1.5 * size, SIGIL.cracks, BOLT, { reveal: REVEAL.spread, appear: 0.06, life: 0.6, turn: random(0, TAU), core: 0xffffff });
      }
      ring(position, 1.7 * size, SPARK, { life: 0.3 });
      sparks(body, 9, SPARK, { speed: 7, lift: 6, fade: DEEP_BOLT });
    },
    // A small bolt from one body to another.
    arc(from, to) {
      const [dx, dz] = [to.x - from.x, to.z - from.z];
      const length = Math.hypot(dx, dz) || 1;
      for (const [life, width, color] of [[0.24, 1.1, BOLT], [0.16, 0.6, 0xffffff]]) {
        sprite({
          tile: TILE.bolt, facing: FACING.travel, x: from.x + dx / 2, y: 0.95, z: from.z + dz / 2, vx: (dx / length) * 0.02, vz: (dz / length) * 0.02,
          life, size: width, end: width * 0.7, stretch: length / width, color, fade: DEEP_BOLT,
        });
      }
      crackle(at(to, 0.95), 0.9);
      sparks(at(to, 0.9), 4, SPARK, { speed: 4, lift: 4, life: 0.35, fade: DEEP_BOLT });
    },
    // What every hit by one of the animals leaves on a body.
    shocked(position) {
      const body = at(position, 1);
      crackle(body, 1);
      sparks(body, 5, SPARK, { speed: 5, lift: 4, life: 0.4, fade: DEEP_BOLT });
    },
    overloaded(position, radius) {
      const body = at(position, 0.9);
      burst(body, radius * 0.6, 0xffffff, BOLT, { life: 0.3, additive: 0.9 });
      shockwave(position, radius, SPARK, DEEP_BOLT, { height: 0.9 });
      times(4, (index) => {
        const turn = (index / 4) * TAU + random(-0.4, 0.4);
        effects.arc(position, { x: position.x + Math.sin(turn) * radius * 0.85, y: 0, z: position.z + Math.cos(turn) * radius * 0.85 });
      });
      flash(body, BOLT, 0.8);
    },
    // Light runs over the hero, more of it with every Charge. About 20 times a second.
    electrified(position, charges) {
      // From the first one, which is easy to see already, to all five.
      const full = Math.min(1, (charges - 1) / 4);
      // A light at their feet that can be seen on any floor.
      if (Math.random() < 0.35 + full * 0.1) floorGlow(position, 1.1 + full * 0.4, BOLT, { life: 0.4, alpha: 0.45 + full * 0.1 });
      if (Math.random() > 0.6 + full * 0.3) return;
      const turn = random(0, TAU);
      const [x, z] = [position.x + Math.sin(turn) * 0.45, position.z + Math.cos(turn) * 0.45];
      sprite({ tile: TILE.arcs, x, y: random(0.4, 1.8), z, life: 0.26, size: 0.7, end: 1.25 + full * 0.45, turn, color: 0xffffff, fade: BOLT });
      if (Math.random() < 0.2 + full * 0.2) sprite({ tile: TILE.bolt, facing: FACING.upright, x, y: random(0.7, 1.2), z, life: 0.18, size: 0.7, end: 0.5, stretch: 2, color: SPARK, fade: DEEP_BOLT });
    },
    fullyCharged(position) {
      underfoot(1.3, SIGIL.ward, BOLT, { appear: 0.2, life: 0.7, spin: 1.4, core: 0xffffff, alpha: 0.6 });
      ring(position, 1.8, BOLT, { life: 0.4 });
      crackle(at(position, 1.1), 1.4);
    },

    // --- the shark ---

    // The floor turns to water where it comes up and where it goes down again.
    sharkRose(line, seconds, size) {
      const turn = turnOf(line);
      const start = ahead({ x: line.x0, y: 0, z: line.z0 }, turn, 1.4, 0);
      splash(start, 0.9 * size);
      sigil(start, 1.5 * size, SIGIL.cracks, BOLT, { reveal: REVEAL.spread, appear: 0.08, life: 0.7, turn: random(0, TAU), core: 0xffffff });
      const end = { x: line.x0 + (line.x1 - line.x0) * 0.8, y: 0, z: line.z0 + (line.z1 - line.z0) * 0.8 };
      splash(end, 0.8 * size, seconds * 2.2);
      streak(line, BOLT, { y: 0.35, life: 0.4, width: 1.6 * size, alpha: 0.6 });
      alongLine(line, 5, (spot, share) => floorGlow(spot, 1.3, WATER, { life: 0.6, delay: share * seconds * 2 }));
      flash(at(start, 1), BOLT, 0.8);
    },
    // Two rows of teeth that meet.
    seaBite(position, size = 1) {
      const body = at(position, 1);
      for (const [turn, spin] of [[0, 7], [Math.PI, -7]]) {
        sprite({ tile: TILE.crescent, ...body, life: 0.22, size: 2.3 * size, end: 1.1 * size, turn: turn + random(-0.2, 0.2), spin, color: 0xffffff, fade: BOLT });
      }
      effects.shocked(position);
      flare(body, 1.7 * size, FOAM, { tile: TILE.burst, life: 0.14 });
    },
    // Nothing is left of whoever was there.
    gulped(position) {
      const body = at(position, 0.9);
      volume({ x: position.x, z: position.z, radius: 1.5, end: 0.3, height: 2.2, top: 0.6, twist: 5, spin: -11, rise: -0.6, coarseness: 3, thickness: 0.56, life: 0.45, color: FOAM, deep: DEEP_WATER, alpha: 0.85, additive: 0.5 });
      sparks(body, 12, FOAM, { speed: 5, lift: 7, fade: WATER });
      splash(position, 1);
    },
    torpedoShot(line, width, seconds) {
      const turn = turnOf(line);
      const muzzle = ahead({ x: line.x0, y: 0, z: line.z0 }, turn, 1, 1.1);
      flare(muzzle, 2.4, SPARK, { tile: TILE.burst, life: 0.16 });
      decal({ design: SIGIL.ward, ...muzzle, upright: true, turn, spin: 4, reveal: REVEAL.whole, life: 0.3, size: 0.8, end: 1.2 + width * 0.6, color: BOLT, core: 0xffffff });
      streak(line, BOLT, { y: 0.9, life: 0.5, width: 0.7 * width, alpha: 0.7 });
      // Its wake: foam, and rings that it has swum through.
      alongLine(line, 10, (spot, share) => {
        const delay = share * seconds;
        sprite({ tile: TILE.ring, x: spot.x, y: 1.05, z: spot.z, delay, life: 0.35, size: 0.3 * width, end: 1.1 * width, color: FOAM, alpha: 0.55 });
        motes(at(spot, 0.7), 1, FOAM, { radius: 0.5 * width, rise: 1.4, size: 0.2, delay, stagger: 0.1, fade: WATER });
      });
      flash(muzzle, BOLT, 0.7);
    },

    // --- the ray ---

    // Its shadow runs over the floor, and lightning rains out of it.
    rayGlided(line, width, seconds) {
      alongLine(line, 12, (spot, share) => {
        const delay = share * seconds;
        floorGlow(spot, width * 0.36, BOLT, { life: 0.4, delay, alpha: 0.5 });
        const { x, z } = spotIn(spot, width * 0.45);
        sprite({ tile: TILE.bolt, facing: FACING.upright, x, y: 1.2, z, delay, life: 0.2, size: 1.1, end: 0.8, stretch: 2.2, color: SPARK, fade: DEEP_BOLT });
      });
      const start = { x: line.x0, y: 0, z: line.z0 };
      ring(start, width * 0.4, BOLT, { life: 0.4 });
    },
    stunnedByRay(position) {
      effects.shocked(position);
      sigil(position, 1.1, SIGIL.ward, BOLT, { appear: 0.1, life: 0.6, spin: 2, core: 0xffffff, alpha: 0.7 });
    },
    zapped(hero, position) {
      effects.arc(hero, position);
    },
    // Rain and lightning under it, on everyone and on the floor between them.
    stormRayStruck(hero, positions) {
      positions.forEach((position, index) => {
        if (index < 4) effects.lightning(position, 0.7, { isBlinding: false });
        else effects.shocked(position);
      });
      const { x, z } = spotIn(hero, 7, 1.5);
      sprite({ tile: TILE.bolt, facing: FACING.upright, x, y: 2, z, life: 0.2, size: 1.7, end: 1.2, stretch: 2.4, color: SPARK, fade: DEEP_BOLT });
      times(9, () => {
        const spot = spotIn(hero, 8);
        sprite({
          tile: TILE.streak, facing: FACING.travel, x: spot.x, y: random(3, 6), z: spot.z, vy: -17, delay: random(0, 0.3), life: 0.28, size: 0.08, end: 0.05, stretch: 9, color: FOAM, fade: WATER,
        });
      });
      flash(at(hero, 3), BOLT, 0.3);
    },

    // --- the dolphin ---

    // The floor turns to water on the side of whoever it is after that it comes `from`. Its
    // shadow runs over the floor under it, and light and spray stay behind it in the air.
    dolphinRose(from, prey, seconds) {
      const turn = Math.atan2(prey.x - from.x, prey.z - from.z);
      const spot = ahead({ x: prey.x, y: 0, z: prey.z }, turn, -DIVE_METERS, 0);
      splash(spot, 1.2);
      for (const [size, color, delay] of [[1.6, WATER, 0], [1.1, BOLT, 0.05]]) ring(spot, size, color, { life: 0.5, delay });
      times(10, (index, total) => {
        const share = (index + 0.5) / total;
        const [x, z] = [spot.x + (prey.x - spot.x) * share, spot.z + (prey.z - spot.z) * share];
        const y = Math.max(0.2, Math.sin(share * Math.PI) * 3 - 0.2);
        const delay = share * seconds;
        sprite({ tile: TILE.glow, facing: FACING.floor, x, y: 0.04, z, delay: Math.max(0, delay - 0.05), life: 0.2, size: 1.7, end: 1.3, color: 0x02141f, alpha: 0.6, additive: 0 });
        sprite({ tile: TILE.arcs, x, y, z, delay, life: 0.36, size: 1.5, end: 2, turn: random(0, TAU), color: SPARK, fade: DEEP_BOLT });
        sparks({ x, y, z }, 3, FOAM, { speed: 1.4, lift: 1, life: 0.5, size: 0.14, delay, fade: WATER });
      });
      // Where it will come down.
      sigil(prey, 1.6, SIGIL.ward, BOLT, { appear: seconds * 0.5, life: seconds, spin: 2, core: 0xffffff, alpha: 0.6 });
      sigil(spot, 1.2, SIGIL.cracks, BOLT, { reveal: REVEAL.spread, appear: 0.08, life: 0.6, turn: random(0, TAU), core: 0xffffff });
    },
    dolphinLanded(position, radius) {
      splash(position, radius * 0.5);
      shockwave(position, radius, SPARK, DEEP_BOLT, { height: 1.2 });
      ring(position, radius, BOLT, { life: 0.4 });
      times(4, (index) => {
        const turn = (index / 4) * TAU + random(-0.4, 0.4);
        effects.arc(position, { x: position.x + Math.sin(turn) * radius * 0.85, y: 0, z: position.z + Math.cos(turn) * radius * 0.85 });
      });
      effects.shocked(position);
      flash(at(position, 0.9), BOLT, 0.9);
    },

    // Water runs down whoever takes more damage, and a blue light stands around their feet.
    // About 20 times a second for each of them.
    soaked(position, height) {
      if (Math.random() < 0.4) {
        const { x, z } = spotIn(position, 0.45);
        sprite({ tile: TILE.streak, facing: FACING.travel, x, y: random(0.4, 0.95) * height, z, vy: -1.6, gravity: 5, life: 0.36, size: 0.12, end: 0.07, stretch: 2.6, color: FOAM, fade: WATER });
      }
      if (Math.random() < 0.2) floorGlow(position, 0.95, WATER, { life: 0.4, alpha: 0.5 });
      if (Math.random() < 0.08) sprite({ tile: TILE.arcs, ...at(position, height * 0.55), life: 0.2, size: 0.6, end: 1.1, turn: random(0, TAU), color: BOLT, fade: DEEP_BOLT });
    },

    // --- the trident ---

    tridentFell(position, radius) {
      const size = radius / 3.5;
      effects.lightning(position, 1.35 * size);
      pillar(position, BOLT, { height: 9, width: 1.7 * size, life: 0.5 });
      shockwave(position, radius, SPARK, DEEP_BOLT, { height: 1.5 });
      ring(position, radius, BOLT, { life: 0.5 });
      sigil(position, radius * 0.8, SIGIL.cracks, BOLT, { reveal: REVEAL.spread, appear: 0.1, life: 1.1, turn: random(0, TAU), grow: 1, core: 0xffffff });
      times(5, (index) => {
        const turn = (index / 5) * TAU + random(-0.3, 0.3);
        effects.arc(position, { x: position.x + Math.sin(turn) * radius * 0.9, y: 0, z: position.z + Math.cos(turn) * radius * 0.9 });
      });
      splash(position, size);
      flash(at(position, 1.4), BOLT, 1.6);
    },
  };

  const CHARGES = {
    sharkBite: (hero, hand, windup) => gather(at(hero, 0.5), windup, BOLT, { count: 9, reach: 1.4, tile: TILE.star }),
    stormRay: (hero, hand, windup) => gather(at(hero, 1.5), windup, BOLT, { count: 16, reach: 2.2, tile: TILE.star }),
  };

  const RELEASES = {
    // An arm points, and the ground answers, see `sharkRose`.
    sharkBite({ hero, yaw }) {
      flare(ahead(hero, yaw, 0.7, 1.3), 1.2, SPARK, { tile: TILE.arcs, life: 0.18 });
    },
    // A shadow falls on the whole room.
    stormRay({ hero, ability }) {
      underfoot(2.4, SIGIL.ward, BOLT, { appear: 0.3, life: 1.2, spin: 1.2, core: 0xffffff });
      sigil(hero, 7, SIGIL.cracks, BOLT, { reveal: REVEAL.spread, appear: 0.7, life: ability.seconds + 0.6, turn: random(0, TAU), grow: 1, alpha: 0.2, core: BOLT });
      volume({ form: FORM.dome, x: hero.x, z: hero.z, radius: 0.6, end: 7, height: 0.6, life: 0.7, coarseness: 3, thickness: 0.6, rim: 1, color: BOLT, deep: DEEP_BOLT, alpha: 0.35 });
      pillar(hero, BOLT, { height: 9, width: 2, life: 0.6 });
      smoke(at(hero, 3.6), 6, 0x7fa8c8, { radius: 4, size: 2.6, rise: 0.2, push: 1.4, alpha: 0.2, life: 1.6 });
      ring(hero, 6, BOLT, { life: 0.7 });
      flash(at(hero, 2.4), BOLT, 0.9);
    },
  };

  return { CHARGES, RELEASES, effects };
}
