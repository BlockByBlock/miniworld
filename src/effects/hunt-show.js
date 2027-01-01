import { TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, alongLine, at, random, turnOf,
} from './spell-strokes.js';

// What the skills of a Beastmaster look like, keyed like the other effects by an
// ability's `icon`, and what they leave behind. hunt-props.js moves the bolts and
// the herd; this is the dust, the sparks, and the fire. sea-show.js has the rest.

const WILD = 0xffa050;
const GOLD = 0xffd890;
const PALE = 0xfff4d8;
const BRASS = 0xc08830;
const DUST = 0x9d8f7c;
const GHOST = 0xb8ffdc;
const DEEP_GHOST = 0x178a5c;
const CHEST = 1.1;
// Where the weak spot of an enemy is, as a share of its height.
const SPOT_HEIGHT = 0.62;

export function createHuntShow({ sprite, decal, volume }, strokes, { flash }) {
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, rocks, sigil, underfoot, shockwave, burst, gather, streak,
  } = strokes;

  const quick = (color, count = 6) => (hero, hand, windup) => gather(hand, windup, color, { count, reach: 0.9, tile: TILE.star });

  const CHARGES = {
    howl: (hero, hand, windup) => gather(at(hero, 1.5), windup, WILD, { count: 8, reach: 1.3 }),
    stampede: (hero, hand, windup) => gather(at(hero, 0.6), windup, GHOST, { count: 14, reach: 2.4 }),
    alpha: (hero, hand, windup) => gather(at(hero, 1.4), windup, GOLD, { count: 14, reach: 1.8, tile: TILE.star }),
    bigBolt: quick(GOLD, 12),
    giantCrossbow: (hero, hand, windup) => gather(at(hero, 1.4), windup, GOLD, { count: 14, reach: 1.8, tile: TILE.star }),
  };

  const RELEASES = {
    // The wolf itself has more to show, see `grewHuge`.
    alpha({ hero }) {
      underfoot(1.8, SIGIL.pack, 0xffa030, { appear: 0.15, life: 0.9, core: PALE, alpha: 0.6 });
      ring(hero, 2.4, GOLD, { life: 0.4 });
      sparks(at(hero, 1.6), 10, GOLD, { speed: 4, lift: 6 });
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

    // --- shots ---

    // It leaves a line of light behind.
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
    // Stuck. Right in the weak spot, it goes off like a shot of its own.
    boltStuck(position, height, isWeak) {
      const body = at(position, isWeak ? height * SPOT_HEIGHT : CHEST);
      const size = isWeak ? 1.9 : 1;
      flare(body, 2.2 * size, 0xffffff, { tile: TILE.burst, life: 0.12 + size * 0.05 });
      burst(body, 0.75 * size, PALE, isWeak ? 0xe0301c : 0xd08020, { life: 0.24 + size * 0.04 });
      sparks(body, isWeak ? 26 : 8, isWeak ? 0xffc890 : GOLD, { speed: 6 * size, lift: 4 * size, fade: isWeak ? 0xe02814 : 0xd06a10 });
      ring(position, 1.1 * size, GOLD, { life: 0.28 });
      if (!isWeak) return;
      sprite({ tile: TILE.arcs, ...body, life: 0.34, size: 0.8, end: 3.4, turn: random(0, TAU), color: 0xffd0a0, fade: 0xe02814 });
      shockwave(position, 2.8, 0xffe0b0, 0xb02810, { height: 0.9 });
      flash(body, 0xffa060, 1.5);
    },
    // The weak spot of one enemy, drawn again about 20 times a second: a crosshair that
    // closes in with every step, and burns once it is wide open. It floats in front of the
    // enemy, on the way to the camera, or the body would hide it.
    weakSpot(position, height, share, elapsed, camera) {
      const middle = at(position, height * SPOT_HEIGHT);
      const [x, y, z] = [camera.x - middle.x, camera.y - middle.y, camera.z - middle.z];
      const near = (0.5 + height * 0.45) / Math.hypot(x, y, z);
      const spot = { x: middle.x + x * near, y: middle.y + y * near, z: middle.z + z * near };
      const isOpen = share >= 1;
      const reach = isOpen ? 0.46 + Math.sin(elapsed * 11) * 0.05 : 1.25 - share * 0.75;
      const look = { ...spot, life: 0.1, color: isOpen ? 0xff5a30 : 0xffd890, alpha: 0.45 + share * 0.45 };
      sprite({ tile: TILE.ring, size: reach * 2.3, ...look });
      for (const turn of [0, TAU / 4]) sprite({ tile: TILE.streak, turn, size: 0.16, stretch: reach * 18, ...look });
      if (isOpen) sprite({ tile: TILE.flare, ...spot, life: 0.12, size: 0.9, end: 1.1, spin: 2, color: 0xffb080 });
    },
    // One more step.
    aimed(position, height, isOpen) {
      const spot = at(position, height * SPOT_HEIGHT);
      sprite({ tile: TILE.ring, ...spot, life: 0.2, size: 2.4, end: isOpen ? 0.7 : 1.2, color: isOpen ? 0xff7a40 : GOLD });
      if (!isOpen) return;
      flare(spot, 3, 0xffb080, { life: 0.3, spin: 2 });
      sparks(spot, 10, 0xffc890, { speed: 4, lift: 3, fade: 0xe02814 });
    },
    // A twin of straw comes, or falls to pieces.
    strawFlew(position) {
      const middle = at(position, 1);
      smoke({ ...middle }, 7, DUST, { size: 1.1, push: 1.8, alpha: 0.36 });
      sparks(middle, 18, 0xffe08a, { speed: 3.8, lift: 3.4, fade: 0xb07820 });
      ring(position, 1.4, GOLD, { life: 0.35 });
    },
    // Its feet slide over the floor.
    shoved(position) {
      smoke(at(position, 0.1), 4, DUST, { size: 0.7, push: 1.6, alpha: 0.4 });
    },
    // It bursts where the hero stood, and hides everyone who is in it.
    smokeBomb(position, radius) {
      flare(at(position, 0.5), 1.6, 0xfff0c8, { life: 0.2 });
      shockwave(position, radius, 0xd8d2c4, 0x8f897e, { height: 0.5, alpha: 0.5 });
      smoke(at(position, 0.2), 12, 0xb9b4ab, { radius: radius * 0.6, size: 2, push: radius * 1.2, rise: 0.6, alpha: 0.42, life: 1.1 });
    },

    hoppedBack({ x, z }) {
      smoke({ x, y: 0.1, z }, 6, DUST, { size: 0.9, push: 2.2, alpha: 0.34 });
      ring({ x, z }, 1.2, GOLD, { life: 0.26 });
    },
    headshot(position, height) {
      const head = at(position, height * 0.92);
      flare(head, 3.4, 0xffffff, { tile: TILE.burst, life: 0.18 });
      sprite({ tile: TILE.arcs, ...head, life: 0.3, size: 0.8, end: 2, turn: random(0, TAU), color: 0xffe0a0 });
      sparks(head, 14, 0xffd890, { speed: 6.5, lift: 5, fade: 0xe06a20 });
      flash(head, GOLD, 0.8);
    },
  };

  return {
    CHARGES, RELEASES, effects,
  };
}
