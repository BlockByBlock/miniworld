import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, alongLine, at, random, spotIn, turnOf,
} from './spell-strokes.js';

// What the skills of a Beastmaster look like, keyed like the other effects by an
// ability's `icon`, and what they leave behind. hunt-props.js moves the traps, the log,
// the bolts, and the herd; this is the dust, the sparks, and the smoke around them.

const WILD = 0xffa050;
const GOLD = 0xffd890;
const PALE = 0xfff4d8;
const BRASS = 0xc08830;
const DUST = 0x9d8f7c;
const IRON = 0xdfe4f4;
const GHOST = 0xb8ffdc;
const DEEP_GHOST = 0x178a5c;
const VENOM = 0xa8f04a;
const DEEP_VENOM = 0x3f8a10;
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
    bearTrap: quick(IRON),
    swingingLog: quick(0xd8a868, 8),
    bigNet: quick(PALE, 14),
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
    bearTrap({ hero, yaw }) {
      flare(ahead(hero, yaw, 0.8, 1), 1.1, IRON, { life: 0.14 });
    },
    swingingLog({ hero, yaw }) {
      flare(ahead(hero, yaw, 0.8, 1.6), 1.3, GOLD, { life: 0.16 });
    },
    bigNet({ hero }) {
      ring(hero, 5, PALE, { life: 0.5, alpha: 0.6 });
      sigil(hero, 2.2, SIGIL.thorns, 0xe8d0a0, { appear: 0.12, life: 0.7, spin: 1.6, core: 0xffffff, alpha: 0.5 });
      sparks(at(hero, 2), 14, PALE, { speed: 7, lift: 6, life: 0.4 });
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

    // --- traps ---

    trapSnapped(position) {
      ring(position, 1.4, IRON, { life: 0.3 });
      sparks(at(position, 0.5), 16, 0xffe0b0, { speed: 6, lift: 5, life: 0.4, fade: 0xe08030 });
      flare(at(position, 0.6), 2.2, 0xffffff, { tile: TILE.burst, life: 0.14 });
      smoke(at(position, 0.1), 3, DUST, { size: 0.9, push: 2, alpha: 0.3 });
      floorGlow(position, 1, 0xffb060, { life: 0.4, alpha: 0.4 });
    },
    // It has lain there all along.
    steppedIn(position) {
      sigil(position, 1.2, SIGIL.thorns, 0xff9040, { reveal: REVEAL.whole, life: 0.7, grow: 1.2, core: PALE });
      rocks(position, 5, { speed: 3.4, lift: 4, size: 0.12 });
      effects.trapSnapped(position);
    },
    netFell(enemies) {
      const delay = 0.22;
      for (const enemy of enemies) {
        ring(enemy, 1.5, PALE, { life: 0.35, delay });
        smoke(at(enemy, 0.1), 3, DUST, { size: 1, push: 2, alpha: 0.32, delay });
        sparks(at(enemy, 0.4), 5, PALE, { speed: 4, lift: 2, delay });
      }
    },
    // The end of a log that weighs as much as a horse.
    logHit(position, radius, turn) {
      const body = at(position, 1);
      const size = radius > 0 ? 1.5 : 1;
      flare(body, 3.4 * size, PALE, { tile: TILE.burst, life: 0.18 });
      burst(body, 1.15 * size, PALE, 0x9a5a20, { life: 0.3, additive: 0.6 });
      shockwave(position, Math.max(2.2, radius), 0xf0d0a0, 0x7a4a1c, { height: 1.1 });
      shards(body, 14, { out: 6, up: [1.5, 7], life: [0.5, 0.9], width: 0.07, height: 0.42, gravity: 13, spin: [6, 16], color: 0xc89a60 });
      sparks(body, 10, 0xffe0b0, { speed: 8, lift: 4, yaw: turn, spread: 1.6 });
      rocks(position, 6, { speed: 5, lift: 5, size: 0.17 });
      smoke(at(position, 0.1), 5, DUST, { size: 1.4, push: 3.4, alpha: 0.32 });
      flash(body, 0xffc880, 0.9 * size);
    },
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
    // Iron teeth fly out of it, and into whoever is near.
    teethFlew(position, radius) {
      shards(at(position, 0.4), 16, { out: radius * 2, up: [2, 6], life: [0.4, 0.7], width: 0.09, height: 0.3, gravity: 13, spin: [8, 18], color: 0xd8dcea });
    },
    venomSpread(from, targets) {
      const line = { x0: from.x, z0: from.z, x1: 0, z1: 0 };
      burst(at(from, 0.7), 1.3, 0xe0ff9a, DEEP_VENOM, { life: 0.4, additive: 0.4 });
      smoke(at(from, 0.4), 4, 0x7fc040, { size: 1.6, alpha: 0.4, push: 2 });
      for (const { x, z } of targets) {
        streak(Object.assign(line, { x1: x, z1: z }), VENOM, { y: 0.8, life: 0.4, width: 0.5 });
        motes(at({ x, y: 0, z }, 0.7), 5, VENOM, { radius: 0.5, rise: 1.4, size: 0.2, fade: DEEP_VENOM, delay: 0.1 });
      }
    },
    // Nobody can see what is in there.
    vanished(position, seconds) {
      const cloud = { follow: true, life: seconds, coarseness: 3, thickness: 0.92, additive: 0, rise: 0.35 };
      volume({ ...cloud, radius: 0.5, end: 1.9, height: 1.9, top: 0.7, spin: 0.7, color: 0xb0a8bc, deep: 0x5a5468, alpha: 0.5 });
      burst(at(position, 0.9), 2.2, 0xd8d2e0, 0x4a4456, { life: 0.5, additive: 0 });
      smoke(at(position, 0.6), 14, 0x8f889c, { radius: 1.6, size: 2.2, push: 3.4, rise: 1.2, life: 1.4, alpha: 0.55 });
      shockwave(position, 3, 0xe0dae8, 0x5a5468, { height: 1, additive: 0.2 });
    },
    hiding(position) {
      if (Math.random() < 0.7) smoke(at(position, random(0.1, 1.2)), 1, 0x8f889c, { radius: 1.6, size: 1.7, push: 0.5, rise: 0.5, life: 1, alpha: 0.4 });
    },
    strawFlew(position, count = 6) {
      shards(at(position, 1.2), count, { out: 3.4, up: [1, 5], life: [0.5, 1], width: 0.035, height: 0.4, gravity: 8, spin: [4, 12], color: 0xf0d080 });
      if (count > 10) smoke(at(position, 0.4), 5, 0xc8b080, { size: 1.4, push: 2, alpha: 0.35 });
    },

    // --- shots ---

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

  return { CHARGES, RELEASES, effects };
}
