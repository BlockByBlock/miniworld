import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, alongLine, at, random, spotIn, turnOf,
} from './spell-strokes.js';

// What the skills of a Beastmaster look like, keyed like the other effects by an
// ability's `icon`, and what they leave behind. hunt-props.js moves the hawk, the bolts,
// and the herd; this is the wind, the dust, the sparks, and the lightning.

const WILD = 0xffa050;
const GOLD = 0xffd890;
const PALE = 0xfff4d8;
const BRASS = 0xc08830;
const DUST = 0x9d8f7c;
const SPARK = 0xe4f4ff;
const STORM = 0x7cc4ff;
const DEEP_STORM = 0x2a62d8;
const WIND = 0xd8ecff;
// How long one piece of a tornado goes before the next.
const WIND_SECONDS = 0.18;
const GHOST = 0xb8ffdc;
const DEEP_GHOST = 0x178a5c;
const CHEST = 1.1;

export function createHuntShow({ sprite, decal, volume }, strokes, { flash }) {
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, flames, rocks, scorch, sigil, underfoot, shockwave, burst, gather, streak, fallingArrow, shards,
  } = strokes;

  const quick = (color, count = 6) => (hero, hand, windup) => gather(hand, windup, color, { count, reach: 0.9, tile: TILE.star });

  const CHARGES = {
    howl: (hero, hand, windup) => gather(at(hero, 1.5), windup, WILD, { count: 8, reach: 1.3 }),
    stampede: (hero, hand, windup) => gather(at(hero, 0.6), windup, GHOST, { count: 14, reach: 2.4 }),
    alpha: (hero, hand, windup) => gather(at(hero, 1.4), windup, GOLD, { count: 14, reach: 1.8, tile: TILE.star }),
    hawkStrike: quick(GOLD, 8),
    tornado: (hero, hand, windup) => gather(at(hero, 1.2), windup, WIND, { count: 14, reach: 2, tile: TILE.swirl }),
    bigBolt: quick(GOLD, 12),
    giantCrossbow: (hero, hand, windup) => gather(at(hero, 1.4), windup, GOLD, { count: 14, reach: 1.8, tile: TILE.star }),
    rainOfBolts: (hero, hand, windup) => gather(at(hero, 1.8), windup, GOLD, { count: 14, reach: 1.4, tile: TILE.star }),
  };

  const RELEASES = {
    // The wolf itself has more to show, see `grewHuge`.
    alpha({ hero }) {
      underfoot(1.8, SIGIL.pack, 0xffa030, { appear: 0.15, life: 0.9, core: PALE, alpha: 0.6 });
      ring(hero, 2.4, GOLD, { life: 0.4 });
      sparks(at(hero, 1.6), 10, GOLD, { speed: 4, lift: 6 });
    },
    // An arm goes up, and the hawk has seen it.
    hawkStrike({ hero, yaw }) {
      flare(ahead(hero, yaw, 0.7, 1.5), 1.1, GOLD, { life: 0.14 });
    },
    tornado({ hero }) {
      ring(hero, 3, WIND, { life: 0.45, alpha: 0.7 });
      flash(at(hero, 1.6), STORM, 0.8);
    },
    // It lands in front of the hero a moment later.
    giantCrossbow({ hero, yaw, ability }) {
      const front = ahead(hero, yaw, 0.95, 0);
      const delay = 0.18;
      underfoot(2.1, SIGIL.arrows, 0xffb84a, { appear: 0.3, life: ability.seconds, spin: 0.5, core: PALE, alpha: 0.6 });
      shockwave(front, 2.6, PALE, BRASS, { delay, height: 1 });
      ring(front, 2.4, GOLD, { delay });
      smoke(at(front, 0.1), 7, DUST, { size: 1.3, push: 3.2, alpha: 0.32, delay });
      sparks(at(front, 0.3), 14, GOLD, { speed: 6, lift: 5, delay });
      flash(at(front, 1), GOLD, 1.2);
    },
    // Straight up, and they come down on everybody.
    rainOfBolts({ hero, yaw }) {
      const hand = ahead(hero, yaw, 0.4, 1.7);
      flare(hand, 2, PALE, { tile: TILE.burst, life: 0.18 });
      times(9, () => sprite({
        tile: TILE.streak, facing: FACING.travel, x: hand.x, y: hand.y, z: hand.z, vx: random(-4, 4), vy: random(26, 34), vz: random(-4, 4),
        delay: random(0, 0.08), life: 0.3, size: 0.24, end: 0.16, stretch: 7, color: PALE, fade: GOLD,
      }));
    },
  };

  const effects = {

    // --- the pack ---

    // The voice races through the room, and the fire is in their eyes.
    howled(position, heals) {
      for (const delay of [0, 0.09, 0.18]) ring(position, 4.6, WILD, { life: 0.5, delay, alpha: 0.7 });
      volume({ form: FORM.dome, x: position.x, z: position.z, radius: 0.6, end: 4.4, height: 0.5, life: 0.5, spin: 1, coarseness: 3, thickness: 0.6, rim: 1, color: 0xffd0a0, deep: 0xd0501c, alpha: 0.45 });
      flash(at(position, 1.3), WILD, 0.8);
      if (heals) motes(at(position, 0.2), 10, 0x9fffc0, { radius: 1.4, rise: 2.2, tile: TILE.star, size: 0.24, spin: 3 });
    },
    // Fire in the eyes of an animal gone wild, about 20 times a second.
    feral(position) {
      motes(at(position, 0.4), 1, WILD, { radius: 0.5, rise: 1.5, life: 0.5, size: 0.17, fade: 0xc02808 });
      if (Math.random() < 0.16) floorGlow(position, 0.7, 0xff6a24, { life: 0.4, alpha: 0.4 });
    },
    enormous(position) {
      motes(at(position, 0.4), 2, GOLD, { radius: 1.5, rise: 2.4, life: 0.8, tile: TILE.star, size: 0.22, spin: 3, fade: 0xe07820 });
      if (Math.random() < 0.14) floorGlow(position, 1.7, 0xffa030, { life: 0.6, alpha: 0.4 });
      if (Math.random() < 0.12) smoke(at(position, 0.1), 1, DUST, { radius: 1.4, size: 1.1, alpha: 0.24, push: 1 });
    },
    grewHuge(position, seconds) {
      sigil(position, 2.6, SIGIL.pack, 0xffa030, { appear: 0.2, life: Math.min(2.4, seconds), core: PALE, alpha: 0.75 });
      volume({ x: position.x, z: position.z, radius: 0.8, end: 2.2, height: 4, top: 0.8, twist: 4, spin: 6, rise: 1.6, coarseness: 3, thickness: 0.5, life: 0.8, color: PALE, deep: 0xd07014, alpha: 0.75 });
      shockwave(position, 4, 0xffe0a0, 0xc06010, { height: 1.4 });
      for (const delay of [0, 0.12]) ring(position, 4, GOLD, { delay });
      rocks(position, 10, { speed: 5, lift: 5, size: 0.16 });
      flash(at(position, 1.4), 0xffb850, 1.6);
    },
    hugeBite(position, radius) {
      const body = at(position, 0.9);
      times(4, (index) => sprite({
        tile: TILE.crescent, ...body, delay: index * 0.03, life: 0.24, size: 1.6, end: 3.6, turn: (index / 4) * TAU + random(-0.3, 0.3), color: 0xffffff, fade: 0xff9a34,
      }));
      shockwave(position, radius, 0xffe0a0, 0xb05010, { height: 0.9, alpha: 0.6 });
      sparks(body, 12, GOLD, { speed: 7, lift: 4, fade: 0xe05a10 });
      rocks(position, 5, { speed: 4, lift: 5, size: 0.14 });
    },
    leapt(from, to) {
      const line = { x0: from.x, z0: from.z, x1: to.x, z1: to.z };
      streak(line, GHOST, { y: 0.8, life: 0.26, width: 0.5, alpha: 0.7 });
      smoke(at(from, 0.1), 3, DUST, { size: 0.8, push: 1.6, alpha: 0.3 });
      times(3, (index) => sprite({
        tile: TILE.crescent, ...at(to, 0.9), delay: 0.24 + index * 0.03, life: 0.22, size: 0.9, end: 2.2, turn: random(0, TAU), color: 0xeafff2, fade: 0x3fd68c,
      }));
    },
    // Up it goes, over the horns.
    tossed(position) {
      burst(at(position, 0.7), 0.9, PALE, 0xb06a30, { life: 0.26, additive: 0.6 });
      sparks(at(position, 0.7), 10, 0xffd8a0, { speed: 4, lift: 8 });
      smoke(at(position, 0.1), 3, DUST, { size: 1, push: 2, alpha: 0.32 });
      ring(position, 1.3, 0xffc890, { life: 0.3 });
    },
    // The floor shakes before them, and dust hangs in the air behind them.
    stampeded({ x, z }, { turn, from, seconds, pace }) {
      const [aheadX, aheadZ] = [Math.sin(turn), Math.cos(turn)];
      times(22, (index, total) => {
        const along = from + (index / total) * 24;
        const across = random(-4.6, 4.6);
        const spot = { x: x + aheadX * along + aheadZ * across, y: 0.15, z: z + aheadZ * along - aheadX * across };
        const delay = seconds + (along - from) / pace;
        smoke(spot, 1, 0x7fae98, { size: 2, alpha: 0.32, push: 1.4, rise: 1, delay });
        if (index % 2 === 0) motes(at(spot, 0.5), 1, GHOST, { radius: 0.6, rise: 1.6, size: 0.26, delay, fade: DEEP_GHOST });
      });
      const start = { x: x + aheadX * from, z: z + aheadZ * from };
      shockwave(start, 5, 0xd8ffec, DEEP_GHOST, { height: 1.4, delay: seconds * 0.5, alpha: 0.6 });
      flash({ x, y: 1.2, z }, 0x7dffc0, 1.6);
    },
    trampled(position) {
      const body = at(position, 0.8);
      burst(body, 1.15, 0xf0fff8, DEEP_GHOST, { life: 0.3 });
      ring(position, 1.5, GHOST, { life: 0.35 });
      rocks(position, 5, { speed: 4.6, lift: 6, size: 0.15 });
      sparks(body, 9, GHOST, { speed: 6, lift: 6, fade: DEEP_GHOST });
    },

    // --- the hawk and the storm ---

    // A line of light where it came down, and feathers.
    struckFromAbove(position, isBig) {
      const body = at(position, 0.9);
      const size = isBig ? 1.5 : 1;
      times(3, (index) => sprite({
        tile: TILE.crescent, ...body, delay: index * 0.03, life: 0.22, size: 0.9 * size, end: 2.3 * size, turn: (index / 3) * TAU + random(-0.3, 0.3), color: 0xffffff, fade: 0xffb050,
      }));
      burst(body, 0.5 * size, PALE, 0xc07828, { life: 0.2, additive: 0.3 });
      sparks(body, 10, GOLD, { speed: 6, lift: 5, fade: 0xd06a10 });
      ring(position, 1.5 * size, GOLD, { life: 0.3 });
      smoke(at(position, 0.1), 3, DUST, { size: 0.9, push: 2.2, alpha: 0.28 });
      shards(body, 5, { out: 2.4, up: [1.5, 4], life: [0.6, 1.1], width: 0.05, height: 0.3, gravity: 5, spin: [4, 10], color: 0xc98a44 });
      if (isBig) flash(body, GOLD, 0.7);
    },
    // From the clouds down to the floor, thicker at its foot.
    lightning(position, size = 1) {
      const { x, z } = position;
      for (const [y, height, width] of [[2.3, 4.6, 2.4], [6.8, 4.6, 1.9]]) {
        for (const [life, wide, color] of [[0.26, 1.5, STORM], [0.17, 0.8, 0xffffff]]) {
          sprite({ tile: TILE.bolt, facing: FACING.upright, x, y, z, life, size: width * wide * size, end: width * wide * size * 0.8, stretch: height / (width * wide * size), color, fade: DEEP_STORM });
        }
      }
      const body = at(position, 0.9);
      flare(body, 2.8 * size, 0xffffff, { tile: TILE.burst, life: 0.14 });
      sprite({ tile: TILE.arcs, ...body, life: 0.34, size: 1.2 * size, end: 2.4 * size, turn: random(0, TAU), color: STORM });
      sigil(position, 1.5 * size, SIGIL.cracks, STORM, { reveal: REVEAL.spread, appear: 0.06, life: 0.6, turn: random(0, TAU), core: 0xffffff });
      ring(position, 1.7 * size, SPARK, { life: 0.3 });
      sparks(body, 9, SPARK, { speed: 7, lift: 6, fade: DEEP_STORM });
    },
    thundered(position) {
      effects.lightning(position);
      flash(at(position, 2.4), STORM, 1.6);
    },
    // A small bolt from one body to another.
    arc(from, to) {
      const [dx, dz] = [to.x - from.x, to.z - from.z];
      const length = Math.hypot(dx, dz) || 1;
      for (const [life, width, color] of [[0.24, 1.1, STORM], [0.16, 0.6, 0xffffff]]) {
        sprite({
          tile: TILE.bolt, facing: FACING.travel, x: from.x + dx / 2, y: 0.95, z: from.z + dz / 2, vx: (dx / length) * 0.02, vz: (dz / length) * 0.02,
          life, size: width, end: width * 0.7, stretch: length / width, color, fade: DEEP_STORM,
        });
      }
      sprite({ tile: TILE.arcs, ...at(to, 0.95), life: 0.26, size: 0.7, end: 1.5, turn: random(0, TAU), color: SPARK, fade: DEEP_STORM });
      sparks(at(to, 0.9), 4, SPARK, { speed: 4, lift: 4, life: 0.35, fade: DEEP_STORM });
    },
    // The wind comes from the hero, and has something sharp in it.
    windCut(hero, position) {
      const turn = Math.atan2(position.x - hero.x, position.z - hero.z);
      const body = at(position, 0.9);
      sprite({
        tile: TILE.streak, facing: FACING.travel, x: body.x - Math.sin(turn) * 0.9, y: body.y, z: body.z - Math.cos(turn) * 0.9, vx: Math.sin(turn) * 8, vz: Math.cos(turn) * 8,
        life: 0.22, size: 0.16, end: 0.06, stretch: 8, color: 0xffffff, fade: WIND,
      });
      sprite({ tile: TILE.crescent, ...body, life: 0.2, size: 0.5, end: 1.2, turn: random(0, TAU), color: WIND, alpha: 0.8 });
    },
    // It blows past them all the time, a few streaks a second.
    windInTheFace(hero, position) {
      if (Math.random() > 0.16) return;
      const [dx, dz] = [position.x - hero.x, position.z - hero.z];
      const length = Math.hypot(dx, dz) || 1;
      sprite({
        tile: TILE.streak, facing: FACING.travel, x: position.x - (dx / length) * 1.3 + random(-0.6, 0.6), y: random(0.4, 1.8), z: position.z - (dz / length) * 1.3 + random(-0.6, 0.6), vx: (dx / length) * 6, vz: (dz / length) * 6,
        life: 0.4, size: 0.1, end: 0.05, stretch: 9, color: WIND, alpha: 0.5,
      });
    },
    // Something flies into the wall of wind around the hero, on the side it came from.
    windWall(hero, from, isStopped) {
      volume({
        follow: true, radius: 1.5, end: 1.9, height: 2.3, top: 1.1, twist: 1.6, spin: 9, rise: 0.4, coarseness: 3, thickness: isStopped ? 0.6 : 0.42, life: 0.45, color: 0xf4fbff, deep: 0x5a94d8, alpha: isStopped ? 0.75 : 0.5,
      });
      if (!from) return;
      const turn = Math.atan2(from.x - hero.x, from.z - hero.z);
      const spot = ahead(hero, turn, 1.6, 1.1);
      sprite({ tile: TILE.swirl, ...spot, life: 0.35, size: 0.7, end: 2, spin: 9, color: WIND });
      sparks(spot, 6, WIND, { speed: 6, lift: 3, yaw: turn, spread: 1.6 });
    },
    blownBack(from, to) {
      const line = { x0: from.x, z0: from.z, x1: to.x, z1: to.z };
      streak(line, WIND, { y: 1.1, life: 0.26, width: 0.5 });
      flare(at(to, 1), 1.8, WIND, { tile: TILE.burst, life: 0.16 });
    },

    // --- shots ---

    // Black powder: fire first, and a dark cloud after it.
    powderBurst(position, radius) {
      const body = at(position, 0.8);
      flare(body, radius * 0.9, 0xfff0d0, { tile: TILE.burst, life: 0.16 });
      burst(body, radius * 0.55, 0xffe0a0, 0xe05a14, { life: 0.34, additive: 0.8, thickness: 1 });
      burst(body, radius * 0.8, 0xff9a40, 0x4a1a10, { life: 0.55, from: 0.4, additive: 0.3, vy: 0.9 });
      shockwave(position, radius, 0xffc880, 0xa03c10, { height: 1 });
      ring(position, radius, 0xffa050, { life: 0.35 });
      flames(at(position, 0.2), 5, { radius: radius * 0.4, rise: 3 });
      sparks(body, 16, 0xffd080, { speed: 7.5, lift: 7, fade: 0xe04a10 });
      smoke(at(position, 0.7), 5, 0x3a3238, { radius: 1.2, size: 1.9, rise: 2, life: 1.3, alpha: 0.42, delay: 0.12, push: 1.8 });
      scorch(position, radius * 0.45, { life: 3, alpha: 0.6 });
      flash(body, 0xff9a40, 1.3);
    },
    // It leaves a line of light through the whole room.
    boltFlew(line, width, seconds) {
      const turn = turnOf(line);
      const muzzle = at({ x: line.x0 + Math.sin(turn) * 1.1, y: 0, z: line.z0 + Math.cos(turn) * 1.1 }, 1.15);
      const thick = width / 1.4;
      flare(muzzle, 2.6 * thick, PALE, { tile: TILE.burst, life: 0.16 });
      decal({ design: SIGIL.arrows, ...muzzle, upright: true, turn, spin: 3, reveal: REVEAL.whole, life: 0.3, size: 0.8 * thick, end: 2 * thick, color: 0xffc860, core: 0xffffff });
      smoke(muzzle, 3, 0xcfc6b4, { size: 0.9, alpha: 0.3, push: 1.4 });
      streak(line, GOLD, { y: 1.15, life: 0.42, width: 0.5 * thick });
      streak(line, 0xffffff, { y: 1.15, life: 0.24, width: 0.2 * thick });
      alongLine(line, 9, (spot, share) => {
        sprite({ tile: TILE.ring, x: spot.x, y: 1.15, z: spot.z, delay: share * seconds, life: 0.28, size: 0.3 * thick, end: 1.3 * thick, color: 0xffe0a0, alpha: 0.5 });
      });
      flash(muzzle, GOLD, 1);
    },
    // Harder with every body it has been through.
    boltPassed(position, index) {
      const body = at(position, CHEST);
      const size = Math.min(2, 1 + index * 0.16);
      flare(body, 2.2 * size, 0xffffff, { tile: TILE.burst, life: 0.15 });
      burst(body, 0.75 * size, PALE, 0xd08020, { life: 0.24 });
      sparks(body, 8 + index * 2, GOLD, { speed: 6 + index * 0.6, lift: 4, fade: 0xd06a10 });
      ring(position, 1.1 * size, GOLD, { life: 0.28 });
    },
    headshot(position, height) {
      const head = at(position, height * 0.92);
      flare(head, 3.4, 0xffffff, { tile: TILE.burst, life: 0.18 });
      sprite({ tile: TILE.arcs, ...head, life: 0.3, size: 0.8, end: 2, turn: random(0, TAU), color: 0xffe0a0 });
      sparks(head, 14, 0xffd890, { speed: 6.5, lift: 5, fade: 0xe06a20 });
      flash(head, GOLD, 0.8);
    },
    boltsFell(position, isMeant) {
      times(isMeant ? 3 : 1, (index) => {
        const spot = isMeant ? spotIn(position, 0.6) : position;
        fallingArrow(spot, { seconds: 0.2, size: isMeant ? 1.35 : 1, delay: index * 0.03 });
        sparks(at({ ...spot, y: 0 }, 0.3), 2, GOLD, { speed: 3, lift: 3, life: 0.3, size: 0.08, delay: 0.2 });
      });
      if (isMeant) flare(at(position, 1), 1.6, PALE, { delay: 0.18 });
    },
    // The sky over the whole room turns to iron.
    skyDrew(position, seconds) {
      sigil(position, 7.5, SIGIL.arrows, 0xffc860, { appear: 0.3, life: seconds + 0.2, spin: 0.4, grow: 1, alpha: 0.4, core: PALE });
      ring(position, 7.5, GOLD, { life: 0.5, alpha: 0.6 });
      flash(at(position, 2), GOLD, 1);
    },
  };

  // Where every tornado was a moment ago.
  const lastSeen = new WeakMap();
  const ZONES = {
    // Short pieces of wind follow one another, each moving on the way the last one went.
    tornado: {
      begin(zone, { radius }) {
        const spot = { x: zone.x, y: 0, z: zone.z };
        shockwave(spot, radius * 1.4, WIND, 0x5a94d8, { height: 1.2 });
        smoke(at(spot, 0.1), 8, DUST, { radius, size: 1.5, push: 3, alpha: 0.3 });
      },
      linger(zone, { radius }) {
        if (!lastSeen.has(zone)) lastSeen.set(zone, { x: zone.x, z: zone.z, remaining: zone.remaining, vx: 0, vz: 0, piece: 0 });
        const was = lastSeen.get(zone);
        const passed = was.remaining - zone.remaining;
        if (passed >= WIND_SECONDS) {
          Object.assign(was, { x: zone.x, z: zone.z, remaining: zone.remaining, vx: (zone.x - was.x) / passed, vz: (zone.z - was.z) / passed, piece: was.piece + 1 });
          const wind = {
            x: zone.x, z: zone.z, vx: was.vx, vz: was.vz, height: 5 + radius, twist: 11, spin: 10, rise: 0.5, coarseness: 2, life: 0.95, color: 0xf0f7ff, deep: 0x4c6c94,
          };
          volume({ ...wind, radius: 0.4, top: radius / 0.4, bulge: -radius * 0.55, thickness: 0.68, alpha: 0.8, additive: 0.15 });
          if (was.piece % 2 === 0) volume({ ...wind, radius: 0.24, top: radius * 1.7, bulge: -radius * 0.7, spin: 16, thickness: 0.6, alpha: 0.55, additive: 0.5 });
          if (was.piece % 2 === 1) volume({ ...wind, radius: radius * 0.75, end: radius * 1.15, height: 0.9, top: 1.25, spin: 6, coarseness: 4, thickness: 0.4, color: 0xd8ccb4, deep: DUST, alpha: 0.26, additive: 0.2, life: 0.6 });
        }
        const turn = random(0, TAU);
        const reach = radius * random(0.3, 0.8);
        const pace = random(5, 8);
        sprite({
          tile: TILE.streak, facing: FACING.travel, x: zone.x + Math.sin(turn) * reach, y: random(0.3, 3.2), z: zone.z + Math.cos(turn) * reach, vx: -Math.cos(turn) * pace, vy: random(0.5, 2), vz: Math.sin(turn) * pace,
          life: 0.3, size: 0.12, end: 0.05, stretch: 8, color: WIND, alpha: 0.7,
        });
        if (Math.random() < 0.5) smoke({ x: zone.x + Math.sin(turn) * radius * 0.4, y: 0.15, z: zone.z + Math.cos(turn) * radius * 0.4 }, 1, DUST, { size: 1.1, push: 2.4, rise: 1.2, alpha: 0.3, life: 0.8 });
        if (Math.random() < 0.25) shards({ x: zone.x, y: 0.4, z: zone.z }, 1, { out: 3, up: [4, 8], life: [0.6, 1], width: 0.1, height: 0.16, gravity: 6, spin: [6, 14], color: 0x9d8f7c });
        if (Math.random() < 0.1) sprite({ tile: TILE.arcs, x: zone.x, y: random(1, 3), z: zone.z, life: 0.2, size: radius * 0.8, end: radius * 1.2, turn, color: STORM });
      },
    },
  };

  return {
    CHARGES, RELEASES, ZONES, effects,
  };
}
