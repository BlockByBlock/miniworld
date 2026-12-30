import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, at, random, spotIn,
} from './spell-strokes.js';

// What a skill looks like once it has turned into one of its two versions, keyed
// by an ability's `look`, and what the parts of a skill look like that only come
// with a version. skill-show.js has the skills themselves.

const ground = ({ x, z }) => ({ x, y: 0, z });

export function createVersionShow({ sprite, chunk, decal, volume }, strokes, { flash }) {
  const {
    times, ring, flare, sparks, motes, smoke, rocks, spikes, sigil, underfoot, fissure, shockwave, burst, gather, streak, fallingArrow,
  } = strokes;

  const CHARGES = {
    gravityWell: (hero, hand, windup, target) => {
      gather(hand, windup, 0xb48cff, { count: 14, tile: TILE.star });
      underfoot(1.3, SIGIL.void, 0x9a5cff, { appear: windup * 0.8, life: windup + 0.3, spin: -1.4, alpha: 0.8, core: 0xf0e4ff });
      if (target) ring(target, 1.4, 0xa87cff, { life: windup, from: 1.6 });
    },
    hedge: (hero, hand, windup) => gather(at(hero, 0.3), windup, 0x9be86a, { count: 16, reach: 2.4, tile: TILE.flame }),
    huntingRain: (hero, hand, windup) => gather(hand, windup, 0xf0e2c4, { count: 12, tile: TILE.star }),
    bigBolt: (hero, hand, windup, target) => {
      gather(hand, windup, 0xffe0a0, { count: 16, tile: TILE.star });
      // It is on its way down while the hero still aims.
      if (!target) return;
      sigil(target, 2.8, SIGIL.arrows, 0xffcf7a, { appear: windup, life: windup + 0.3, spin: 1.4, grow: 1, core: 0xfff4d8 });
      const seconds = windup * 0.6;
      const lean = { x: -3.4, z: -3.8 };
      const bolt = { x: target.x + lean.x, z: target.z + lean.z, vx: -lean.x / seconds, vz: -lean.z / seconds, delay: windup - seconds };
      sprite({ tile: TILE.streak, facing: FACING.travel, ...bolt, y: 13, vy: -12.4 / seconds, life: seconds, size: 1.5, end: 1.6, stretch: 5, color: 0xfff0d0, fade: 0xffc060 });
      sprite({ tile: TILE.flare, ...bolt, y: 13, vy: -12.4 / seconds, life: seconds, size: 2.4, end: 3.2, color: 0xffd890 });
    },
  };

  const RELEASES = {
    bigBolt({ target, ability }) {
      const { radius } = ability;
      burst(at(target, 0.5), radius * 0.7, 0xfff0c8, 0xc07820, { life: 0.4 });
      shockwave(target, radius * 1.3, 0xffe0a0, 0xb06a18, { height: 1.4 });
      fissure(target, radius, { hot: 0xfff0c8, color: 0xffb040, life: 1.8 });
      // The bolt itself, as tall as a man, stuck in the floor.
      chunk({ x: target.x, y: 0.1, z: target.z, life: 1.7, width: 0.3, height: 3.4, leanX: -0.7, leanZ: -0.8, lean: 0.24, glow: 0.8, color: 0xffd890 });
      chunk({ x: target.x - 0.55, y: 2.6, z: target.z - 0.62, life: 1.7, width: 0.75, height: 1.1, leanX: -0.7, leanZ: -0.8, lean: 0.24, glow: 0.9, color: 0xfff0d0 });
      sparks(at(target, 0.6), 30, 0xffe0a0, { speed: 8, lift: 7, life: 0.7 });
      rocks(target, 16, { speed: 5, lift: 7, size: 0.2 });
      smoke(at(target, 0.1), 8, 0x9d96b4, { size: 1.5, push: 3.6, alpha: 0.34 });
      flash(at(target, 1), 0xffd890, 1.8);
    },
  };

  const ZONES = {
    // Light is drawn in and goes out in the middle.
    gravityWell: {
      begin(zone, { radius, seconds }) {
        const size = Math.max(0.75, radius * 0.2);
        const heart = { x: zone.x, y: 1.25, z: zone.z, life: seconds + 0.1 };
        volume({ form: FORM.sphere, ...heart, radius: size * 0.5, end: size, spin: 5, coarseness: 1, thickness: 1, rise: 0.3, color: 0x1c0a3c, deep: 0x04000c, additive: 0 });
        volume({ form: FORM.sphere, ...heart, radius: size * 0.8, end: size * 1.35, spin: -7, coarseness: 2, thickness: 0.8, rim: 1, color: 0xe8d4ff, deep: 0x7a34ff, alpha: 1 });
        volume({ x: zone.x, z: zone.z, y: 0.6, life: seconds, radius: radius * 0.98, end: size * 0.9, height: 1.3, top: 0.7, twist: 3.4, spin: -9, rise: 0.5, coarseness: 4, thickness: 0.5, color: 0xd0a8ff, deep: 0x4a18c0, alpha: 0.7, additive: 0.8 });
        sprite({ tile: TILE.swirl, facing: FACING.floor, ...heart, y: 0.24, size: radius * 2.1, end: radius * 1.3, spin: 9, color: 0xa070ff, fade: 0x5a20e0, alpha: 0.65 });
        sigil(zone, radius, SIGIL.void, 0x8a4cff, { appear: 0.18, life: seconds + 0.1, spin: -1.6, grow: 0.8, core: 0xf0e0ff, alpha: 0.65 });
        flash(at(ground(zone), 1.4), 0x9a5cff, 1.6);
      },
      linger(zone, { radius }) {
        times(4, () => {
          const from = spotIn(zone, radius, radius * 0.55);
          const seconds = random(0.3, 0.5);
          sprite({
            tile: TILE.streak, facing: FACING.travel, x: from.x, y: random(0.2, 2.4), z: from.z, vx: (zone.x - from.x) / seconds, vy: 0, vz: (zone.z - from.z) / seconds,
            life: seconds, size: 0.16, end: 0.05, stretch: 6, color: 0xe0c8ff, fade: 0x7a34ff,
          });
        });
        if (Math.random() < 0.3) {
          const from = spotIn(zone, radius * 0.8, radius * 0.4);
          chunk({ x: from.x, y: 0.2, z: from.z, vx: (zone.x - from.x) * 1.6, vy: 1.6, vz: (zone.z - from.z) * 1.6, life: 0.55, width: 0.16, height: 0.2, spin: 9, leanX: 1, leanZ: 1, color: 0x8a80a8 });
        }
      },
      finale(position, radius) {
        flare(at(position, 1.2), 5.4, 0xf0e0ff, { tile: TILE.burst, life: 0.22 });
        burst(at(position, 1.1), radius * 0.85, 0xf4e8ff, 0x6a24f0, { life: 0.45, additive: 0.8 });
        shockwave(position, radius * 1.15, 0xe0c8ff, 0x5a1ce0, { height: 1.7 });
        for (const delay of [0, 0.1]) ring(position, radius * 1.05, 0xb48cff, { delay });
        sparks(at(position, 1.1), 26, 0xd8b8ff, { speed: 9, lift: 5, fade: 0x6a24f0 });
        rocks(position, 10, { speed: 6, lift: 6, size: 0.16 });
        flash(at(position, 1.2), 0xa870ff, 1.8);
      },
    },
    hedge: {
      begin(zone, { radius, seconds }) {
        const around = Math.round(radius * 7);
        for (const [share, height, delay] of [[0.98, 1.9, 0], [0.84, 1.5, 0.08]]) {
          spikes(zone, around, radius * share, { height, width: 0.24, life: seconds * 0.95, delay, turn: share * 5, spread: 0.05, color: 0x4f8a34 });
        }
        sigil(zone, radius * 1.1, SIGIL.thorns, 0x49c04a, { appear: 0.35, life: seconds, spin: 0.15, grow: 1, alpha: 0.85, core: 0xd8ffb0 });
        volume({ x: zone.x, z: zone.z, life: seconds, radius: radius * 0.7, end: radius * 0.95, height: 1.1, top: 1.02, twist: 0.5, spin: 0.3, rise: 0.5, coarseness: 6, thickness: 0.5, color: 0xa8ff80, deep: 0x1f7a30, alpha: 0.42, additive: 0.5 });
        rocks(zone, 14, { speed: radius * 1.2, lift: 5, size: 0.15, color: 0x6a5a48 });
        ring(zone, radius, 0x8fe86a);
        flash(at(ground(zone), 1), 0x86e060, 1.3);
      },
      linger(zone, { radius }) {
        if (Math.random() < 0.4) motes(at(spotIn(zone, radius, radius * 0.8), 0.3), 1, 0xb6ff8a, { radius: 0.2, rise: 1.2, tile: TILE.flame, size: 0.18, spin: 3 });
      },
    },
    // It walks after its prey, so its mark on the floor is drawn again and again.
    huntingRain: {
      begin(zone, { radius }) {
        ring(zone, radius, 0xffe0a0, { life: 0.4 });
        sigil(zone, radius, SIGIL.arrows, 0xffcf7a, { appear: 0.15, life: 1.1, spin: 0.8, grow: 1, core: 0xfff4d8 });
        flash(at(ground(zone), 1), 0xffd890, 0.9);
      },
      linger(zone, { radius }) {
        if (Math.random() < 0.3) sigil(zone, radius, SIGIL.arrows, 0xffb04a, { reveal: REVEAL.whole, life: 0.5, turn: random(0, TAU), grow: 1, alpha: 0.4, core: 0xfff4d8 });
        times(3, () => {
          const spot = spotIn(zone, radius);
          fallingArrow(spot);
          sparks(at(spot, 0.2), 1, 0xffe0a0, { speed: 2.4, lift: 2.4, life: 0.3, size: 0.07, delay: 0.26 });
        });
      },
    },
  };

  return {
    CHARGES,
    RELEASES,
    ZONES,
    // The last blow of a zone.
    finale(look, position, radius) {
      ZONES[look]?.finale(position, radius);
    },
    // One cut of many, each from another side.
    slashed(position, index) {
      const turn = index * 2.3;
      sprite({ tile: TILE.crescent, ...at(position, 1.1), life: 0.2, size: 1.3, end: 2.8, turn, color: 0xfff6e0, fade: 0xff9a4a });
      streak({
        x0: position.x - Math.sin(turn) * 1.5, z0: position.z - Math.cos(turn) * 1.5, x1: position.x + Math.sin(turn) * 1.5, z1: position.z + Math.cos(turn) * 1.5,
      }, 0xffffff, { y: 1.1, life: 0.16, width: 0.3 });
      sparks(at(position, 1.1), 6, 0xffd090, { speed: 6, lift: 3 });
    },
    // The beasts grow, all at once.
    grown(position, seconds) {
      underfoot(2.4, SIGIL.life, 0x7fe08a, { appear: 0.4, life: seconds, spin: 0.4, alpha: 0.5, core: 0xe8ffd0 });
      volume({ follow: true, radius: 1.2, end: 0.9, height: 4.4, top: 0.8, twist: 4, spin: 3, rise: 1.4, coarseness: 3, thickness: 0.45, life: 1.2, color: 0xe0ffc0, deep: 0x3fa850, alpha: 0.65 });
      for (const delay of [0, 0.18]) ring(position, 4, 0x9be86a, { life: 0.8, delay });
      flash(at(position, 1), 0x9be86a, 1.3);
    },

    // --- what lies on an enemy, about 20 times a second --------------------------

    bleeding(position) {
      if (Math.random() < 0.3) sparks(at(position, 1), 1, 0xff4a4a, { speed: 1, lift: 0.8, life: 0.6, size: 0.08, fade: 0x8a0a10 });
    },
    poisoned(position) {
      if (Math.random() < 0.3) motes(at(position, 0.8), 1, 0xa8f04a, { radius: 0.4, rise: 0.9, life: 0.9, size: 0.18, fade: 0x3f8a10 });
      if (Math.random() < 0.06) smoke(at(position, 0.4), 1, 0x7fc040, { size: 0.9, alpha: 0.25, rise: 0.7, push: 0.3 });
    },
    heldFast(position) {
      if (Math.random() < 0.12) ring(position, 0.8, 0xe8d8b0, { life: 0.4, from: 1, alpha: 0.5 });
    },
    exposed(position) {
      if (Math.random() < 0.08) sprite({ tile: TILE.crescent, ...at(position, 1.1), life: 0.35, size: 0.7, end: 1.1, turn: random(0, TAU), color: 0xffb070, alpha: 0.8 });
    },
  };
}
