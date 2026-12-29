import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, alongLine, at, random, turnOf,
} from './spell-strokes.js';

// What a skill looks like once it has turned into one of its two versions, keyed
// by an ability's `look`, and what the parts of a skill look like that only come
// with a version. skill-show.js has the skills themselves.

const ground = ({ x, z }) => ({ x, y: 0, z });

function spotIn({ x, z }, radius, inner = 0) {
  const angle = random(0, TAU);
  const distance = inner + Math.sqrt(Math.random()) * (radius - inner);
  return { x: x + Math.sin(angle) * distance, y: 0, z: z + Math.cos(angle) * distance };
}

export function createVersionShow({ sprite, chunk, decal, volume }, strokes, { flash }) {
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, flames, rocks, spikes, pillar, sigil, underfoot, fissure, shockwave, burst, gather, streak,
  } = strokes;

  // One arrow or bolt dropping out of the sky at a slant.
  function fallingArrow({ x, z }, { seconds = 0.26, size = 1, color = 0xfff0d0, fade = 0xffd080, delay = 0 } = {}) {
    const lean = { x: -0.9 * size, z: -1.1 * size };
    sprite({
      tile: TILE.streak, facing: FACING.travel, x: x + lean.x * 1.6, y: 7.2, z: z + lean.z * 1.6, vx: (-lean.x * 1.6) / seconds, vy: -7 / seconds, vz: (-lean.z * 1.6) / seconds,
      delay, life: seconds, size: 0.22 * size, end: 0.2 * size, stretch: 7, color, fade,
    });
    chunk({ x, y: 0.12, z, delay: delay + seconds, life: random(0.8, 1.3), width: 0.07 * size, height: 0.85 * size, leanX: lean.x, leanZ: lean.z, lean: 0.24, glow: 0.35, color: 0xe8d2a4 });
  }

  const CHARGES = {
    gravityWell: (hero, hand, windup, target) => {
      gather(hand, windup, 0xb48cff, { count: 14, tile: TILE.star });
      underfoot(1.3, SIGIL.void, 0x9a5cff, { appear: windup * 0.8, life: windup + 0.3, spin: -1.4, alpha: 0.8, core: 0xf0e4ff });
      if (target) ring(target, 1.4, 0xa87cff, { life: windup, from: 1.6 });
    },
    fireLance: (hero, hand, windup) => {
      gather(hand, windup, 0xffc050, { tile: TILE.flame, count: 20, reach: 1.7 });
      underfoot(1.4, SIGIL.fire, 0xff6a1c, { appear: windup * 0.8, life: windup + 0.3, spin: 2.4, core: 0xffe0a0 });
    },
    ringOfFire: (hero, hand, windup) => gather(at(hero, 0.8), windup, 0xff8a2c, { tile: TILE.flame, count: 18, reach: 2.4 }),
    frostBomb: (hero, hand, windup) => gather(hand, windup, 0xbfeaff, { tile: TILE.star, count: 18, reach: 1.4 }),
    eyeOfTheStorm: (hero, hand, windup) => {
      gather(at(hero, 1), windup, 0xbfeaff, { tile: TILE.star, count: 20, reach: 2.6 });
      underfoot(1.3, SIGIL.frost, 0x5fc4ff, { appear: windup * 0.8, life: windup + 0.3, spin: -1, alpha: 0.8, core: 0xeafaff });
    },
    duel: (hero, hand, windup, target) => {
      gather(hand, windup, 0xffd9a0, { count: 9, tile: TILE.star });
      if (target) sigil(target, 1.5, SIGIL.glory, 0xffb05a, { appear: windup, life: windup + 0.9, spin: 1.2, grow: 1, core: 0xfff2d0 });
    },
    shieldThrow: (hero, hand, windup) => gather(hand, windup, 0xffd060, { count: 12, tile: TILE.star }),
    bannerBearer: (hero, hand, windup) => gather(at(hero, 1.9), windup, 0xffb070, { count: 14, reach: 1.4 }),
    orbitingAxe: (hero, hand, windup) => gather(hand, windup, 0xffb46a, { count: 10 }),
    stuckAxe: (hero, hand, windup) => gather(hand, windup, 0xff7a50, { count: 10 }),
    groundPound: (hero, hand, windup) => gather(at(hero, 0.3), windup, 0xff8f4a, { count: 14, reach: 2, tile: TILE.flame }),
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
    fireLance({ hero, yaw }) {
      const muzzle = ahead(hero, yaw, 0.85, 1.15);
      flare(muzzle, 3.4, 0xffc060, { tile: TILE.burst });
      burst(muzzle, 1, 0xffd880, 0xe04a10, { life: 0.28 });
      decal({ design: SIGIL.fire, ...muzzle, upright: true, turn: yaw, spin: 5, reveal: REVEAL.whole, life: 0.45, size: 0.8, end: 2.6, color: 0xff7a24, core: 0xfff0c0 });
      flash(muzzle, 0xff8430, 1.4);
    },
    frostBomb({ target, ability }) {
      const { radius } = ability;
      sigil(target, radius, SIGIL.rime, 0x9fe0ff, { reveal: REVEAL.spread, appear: 0.25, life: 3.4, turn: random(0, TAU), grow: 1, additive: 0.3, core: 0xc8ecff, alpha: 0.75 });
      burst(at(target, 0.9), radius * 0.8, 0xeafaff, 0x2a74e0, { life: 0.5, rim: 1, thickness: 0.8, alpha: 0.8 });
      shockwave(target, radius, 0xb8eaff, 0x2f86e0, { height: 1.4, life: 0.5, alpha: 0.6 });
      spikes(target, 10, radius * 0.42, { height: 1.8, width: 0.42, life: 1.2, delay: 0.03 });
      spikes(target, 15, radius * 0.85, { height: 1.3, width: 0.36, life: 1.2, delay: 0.1, turn: 0.2, color: 0x7fccff });
      ring(target, radius, 0x7fd4ff, { life: 0.5 });
      motes(at(target, 0.6), 22, 0xe2f7ff, { radius, rise: 1, tile: TILE.star, size: 0.24, life: 1.5, spin: 2 });
      flash(at(target, 1), 0x7fd8ff, 1.8);
    },
    duel({ hero, target }) {
      streak({ x0: hero.x, z0: hero.z, x1: target.x, z1: target.z }, 0xffe6b8, { life: 0.3, width: 0.7 });
      flare(at(target, 1.1), 2.6, 0xfff0d0, { tile: TILE.burst });
    },
    shieldThrow({ hero, yaw }) {
      const front = ahead(hero, yaw, 0.9, 1.15);
      flare(front, 2.2, 0xffd070, { tile: TILE.burst });
      sparks(front, 10, 0xffcf60, { speed: 6, lift: 2, yaw, spread: 1.4 });
      decal({ design: SIGIL.shield, ...front, upright: true, turn: yaw, reveal: REVEAL.whole, life: 0.3, size: 0.8, end: 2, color: 0xffb93a, core: 0xfff6d0 });
    },
    stuckAxe({ hero, yaw }) {
      const front = ahead(hero, yaw, 0.9, 1.15);
      flare(front, 2, 0xff9a60, { tile: TILE.burst });
      sparks(front, 8, 0xffa060, { speed: 6, lift: 2, yaw, spread: 1.2 });
      burst(front, 0.9, 0xfff0d0, 0xff6a2c, { life: 0.22, rim: 1, thickness: 0.6, alpha: 0.45 });
    },
    groundPound({ hero, ability }) {
      const { radius } = ability;
      fissure(hero, radius * 0.9, { hot: 0xffe0a0, color: 0xff5a1c, life: 2 });
      for (const [share, height, delay] of [[1.05, 1.3, 0], [0.7, 2, 0.05]]) shockwave(hero, radius * share, 0xffb060, 0xa8240c, { height, delay });
      spikes(hero, 9, radius * 0.45, { height: 1.1, width: 0.42, life: 0.8, color: 0xa08a86 });
      spikes(hero, 14, radius * 0.85, { height: 0.9, width: 0.4, life: 0.8, delay: 0.08, color: 0xa08a86 });
      ring(hero, radius, 0xff7a2c, { life: 0.45 });
      rocks(hero, 26, { speed: radius * 1.6, lift: 7, size: 0.22, color: 0xa08a86 });
      smoke(at(hero, 0.1), 11, 0x9d96b4, { size: 1.5, push: radius * 1.3, alpha: 0.32 });
      flash(at(hero, 1), 0xff8a3a, 1.8);
    },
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
    ringOfFire: {
      begin(zone, { radius, seconds }) {
        for (const [height, spin, alpha] of [[2.1, 1.6, 0.8], [1.3, -2.2, 0.6]]) {
          volume({ follow: true, life: seconds, radius: radius * 0.4, end: radius * 0.94, height, top: 0.92, twist: 0.8, spin, rise: 1.9, coarseness: 6, thickness: 0.52, color: 0xffb040, deep: 0xc02204, alpha, additive: 0.8 });
        }
        underfoot(radius, SIGIL.fire, 0xff5a1c, { appear: 0.4, life: seconds, spin: 0.7, core: 0xffe0a0, alpha: 0.7 });
        for (const delay of [0, 0.12]) ring(zone, radius * 1.2, 0xff8a34, { delay });
        flash(at(ground(zone), 1.2), 0xff7a24, 1.8);
      },
      linger(zone, { radius }) {
        const angle = random(0, TAU);
        const spot = { x: zone.x + Math.sin(angle) * radius * 0.9, y: 0, z: zone.z + Math.cos(angle) * radius * 0.9 };
        flames(at(spot, 0.1), 2, { radius: 0.4, rise: 3.4, size: 1.1, life: 0.55 });
        if (Math.random() < 0.4) sparks(at(spot, 0.6), 1, 0xffb050, { speed: 1, lift: 5, gravity: 3, life: 0.8 });
      },
    },
    eyeOfTheStorm: {
      begin(zone, { radius, seconds }) {
        underfoot(radius, SIGIL.frost, 0x5fc4ff, { appear: 0.4, life: seconds, spin: -0.5, alpha: 0.65, core: 0xcdeeff });
        for (const [share, height, spin, alpha] of [[0.98, 2.6, 3.2, 0.4], [0.7, 3.8, -4.2, 0.26]]) {
          volume({ follow: true, life: seconds, radius: radius * 0.3, end: radius * share, height, top: 1.12, twist: 1.8, spin, rise: 0.5, coarseness: 4, thickness: 0.42, color: 0xe4f8ff, deep: 0x3a8ae0, alpha, additive: 0.7 });
        }
        for (const delay of [0, 0.12]) ring(zone, radius, 0x8fdcff, { delay });
        flash(at(ground(zone), 1.4), 0x8fdcff, 1.5);
      },
      linger(zone, { radius }) {
        times(3, () => {
          const angle = random(0, TAU);
          const reach = radius * random(0.65, 1);
          sprite({
            tile: TILE.star, x: zone.x + Math.sin(angle) * reach, y: random(0.3, 2.8), z: zone.z + Math.cos(angle) * reach, vx: Math.cos(angle) * 6, vy: 0.3, vz: -Math.sin(angle) * 6,
            life: random(0.4, 0.7), size: random(0.18, 0.34), end: 0.06, spin: random(-5, 5), color: 0xeafaff, fade: 0x8fd4ff,
          });
        });
        if (Math.random() < 0.25) spikes(spotIn(zone, radius, radius * 0.6), 2, 0.2, { height: 0.7, width: 0.16, life: 0.6 });
      },
    },
    bannerBearer: {
      begin(zone, { radius, seconds }) {
        underfoot(radius, SIGIL.glory, 0xff9a4a, { appear: 0.5, life: seconds, spin: 0.25, alpha: 0.6, core: 0xffe6b8 });
        volume({ follow: true, radius: radius * 0.5, end: radius * 0.99, height: 0.7, top: 1, twist: 0.4, spin: 0.6, rise: 0.8, coarseness: 6, thickness: 0.5, life: seconds, color: 0xffd8a0, deep: 0xd0601c, alpha: 0.4, additive: 0.85 });
        ring(zone, radius, 0xffc080, { life: 0.7 });
        flash(at(ground(zone), 1.6), 0xffa860, 1.3);
      },
      linger(zone, { radius }) {
        if (Math.random() < 0.6) motes(at(spotIn(zone, radius), 0.2), 1, 0xffd090, { radius: 0.2, rise: 1.6, life: 1.4, tile: TILE.star, size: 0.2, spin: 2 });
      },
    },
    orbitingAxe: {
      begin(zone, { radius, seconds }) {
        volume({ follow: true, y: 0.7, life: seconds, radius: radius * 0.5, end: radius * 0.92, height: 0.55, top: 1.05, twist: 1.4, spin: -12, rise: 0.3, coarseness: 5, thickness: 0.46, color: 0xffd0a0, deep: 0xe0601c, alpha: 0.6, additive: 0.8 });
        ring(zone, radius, 0xffa060, { life: 0.4 });
        flash(at(ground(zone), 1), 0xffa050, 1);
      },
      linger(zone, { radius }) {
        // The arc that the blade cuts on its way around.
        sprite({ tile: TILE.crescent, facing: FACING.floor, x: zone.x, y: 0.95, z: zone.z, life: 0.26, size: radius * 2.6, end: radius * 2.8, turn: random(0, TAU), spin: -13, color: 0xffb878, fade: 0xd0501c, alpha: 0.3 });
        const angle = random(0, TAU);
        sprite({
          tile: TILE.streak, facing: FACING.travel, x: zone.x + Math.sin(angle) * radius * 0.85, y: random(0.8, 1.3), z: zone.z + Math.cos(angle) * radius * 0.85, vx: -Math.cos(angle) * 9, vy: 0, vz: Math.sin(angle) * 9,
          life: 0.28, size: 0.15, end: 0.04, stretch: 6, color: 0xffe0b0, fade: 0xe0701c,
        });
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
    // A patch of floor that a fireball has set alight.
    scorch: {
      begin(zone, { radius, seconds }) {
        sigil(zone, radius, SIGIL.scorch, 0xff5a14, { reveal: REVEAL.spread, appear: 0.15, life: seconds, turn: random(0, TAU), grow: 1, core: 0xffd080, alpha: 0.7 });
        floorGlow(zone, radius * 0.8, 0xff4a10, { life: seconds, alpha: 0.3 });
      },
      linger(zone, { radius }) {
        if (Math.random() < 0.7) flames(at(spotIn(zone, radius * 0.8), 0.1), 1, { radius: 0.25, rise: 2.2, size: 0.75, life: 0.5 });
      },
    },
    volcano: {
      begin(zone, { radius, seconds }) {
        const crater = Math.min(1.5, radius * 0.4);
        spikes(zone, 12, crater, { height: 1.5, width: 0.62, life: seconds, color: 0x5c4640, spread: 0.1 });
        volume({ x: zone.x, z: zone.z, life: seconds, radius: crater * 0.5, end: crater * 0.8, height: 3.4, top: 0.55, bulge: 0.12, twist: 1.6, spin: 1.8, rise: 2.4, coarseness: 2, thickness: 0.6, color: 0xffb040, deep: 0xc02204, alpha: 0.95, additive: 0.7 });
        sigil(zone, radius, SIGIL.cracks, 0xff5a1c, { reveal: REVEAL.spread, appear: 0.4, life: seconds, turn: random(0, TAU), grow: 1, core: 0xffd890 });
        flash(at(ground(zone), 1), 0xff7a24, 1.9);
      },
      linger(zone, { radius }) {
        const spot = spotIn(zone, radius);
        const seconds = 0.8;
        // Lumps of fire thrown out in an arc.
        if (Math.random() < 0.5) {
          sprite({
            tile: TILE.blast, x: zone.x, y: 1.8, z: zone.z, vx: (spot.x - zone.x) / seconds, vy: 4.4, vz: (spot.z - zone.z) / seconds, gravity: 15, life: seconds,
            size: 0.8, end: 0.5, spin: 4, color: 0xffa040, fade: 0xd02c06, alpha: 0.95, additive: 0.8,
          });
          floorGlow(spot, 0.6, 0xff5a14, { life: 0.4, delay: seconds });
        }
        flames(at(ground(zone), 1.5), 1, { radius: 0.4, rise: 4, size: 1.2 });
      },
    },
    // The whole floor trembles for a while.
    quake: {
      begin(zone) {
        for (const [reach, delay] of [[6, 0], [11, 0.2]]) shockwave(zone, reach, 0xffb070, 0x8a240c, { height: 0.8, life: 0.7, delay, alpha: 0.5 });
      },
      linger(zone) {
        const spot = spotIn(zone, 9);
        if (Math.random() < 0.6) rocks(spot, 2, { speed: 1, lift: 4.5, size: 0.17, color: 0xa08a86 });
        if (Math.random() < 0.3) smoke(at(spot, 0.1), 1, 0x8d8696, { size: 1.3, alpha: 0.3, push: 0.8 });
        if (Math.random() < 0.12) fissure(spot, 1.6, { life: 1 });
      },
    },
    spin: {
      begin(zone, { radius, seconds, pull }) {
        const wind = { y: 0.15, follow: true, life: seconds, coarseness: 4, rise: 0.6 };
        volume({ ...wind, radius: radius * 0.6, end: radius * 0.95, height: 1.7, top: 1.2, twist: 2.2, spin: 13, thickness: 0.46, color: 0xffe6c4, deep: 0xc8763a, alpha: 0.5, additive: 0.7 });
        volume({ ...wind, radius: radius * 0.3, end: radius * 0.55, height: pull ? 4.4 : 2.5, top: pull ? 2.2 : 1.5, twist: 3.2, spin: 17, thickness: 0.4, color: 0xfff4e0, deep: 0xe59866, alpha: 0.42, additive: 0.8 });
      },
      linger(zone, { radius, pull, pullRadius }) {
        const spot = spotIn(zone, radius * 0.9);
        const turn = Math.atan2(spot.x - zone.x, spot.z - zone.z);
        sprite({
          tile: TILE.streak, facing: FACING.travel, x: spot.x, y: random(0.4, 1.8), z: spot.z, vx: Math.cos(turn) * 9, vy: 0.4, vz: -Math.sin(turn) * 9,
          life: 0.3, size: 0.13, end: 0.04, stretch: 6, color: 0xfff0d0, fade: 0xe59866,
        });
        if (!pull) return;
        // Wind from all around, for a cleave that draws everyone in.
        const from = spotIn(zone, pullRadius, radius);
        const seconds = 0.45;
        sprite({
          tile: TILE.smoke, x: from.x, y: random(0.3, 1.2), z: from.z, vx: ((zone.x - from.x) / seconds) * 0.7, vy: 0, vz: ((zone.z - from.z) / seconds) * 0.7,
          life: seconds, size: 0.9, end: 0.4, turn: random(0, TAU), spin: 5, color: 0xe8d8c4, alpha: 0.3, additive: 0.4,
        });
      },
    },
  };

  return {
    CHARGES,
    RELEASES,
    ZONES,
    // The last blow of a zone. A wall goes up along its whole length.
    finale(look, position, radius, { turn = 0, length = 0 } = {}) {
      const parts = Math.max(1, Math.round(length / 3));
      times(parts, (index, total) => {
        const offset = ((index + 0.5) / total - 0.5) * length;
        (ZONES[look]?.finale ?? endInFlames)(ahead(ground(position), turn + Math.PI / 2, offset, 0), radius);
      });
    },
    // A hammer of dawn, falling on one spot.
    hammerFell(spot, radius) {
      pillar(spot, 0xffc860, { height: 12, width: 2.6, life: 1, alpha: 0.42 });
      volume({ x: spot.x, z: spot.z, radius: 1.5, end: 1.1, height: 9, top: 1.5, twist: 1.5, spin: 3, rise: -2.6, coarseness: 3, thickness: 0.6, life: 0.8, color: 0xffe09a, deep: 0xd86a10, alpha: 0.6, additive: 0.6 });
      burst(at(spot, 0.4), 2.3, 0xffd890, 0xd86a10, { life: 0.4, additive: 0.45, alpha: 0.7, thickness: 0.5 });
      shockwave(spot, radius * 1.2, 0xffe8b0, 0xe0801c, { height: 1.4, life: 0.5 });
      fissure(spot, radius * 0.8, { hot: 0xfff0c0, color: 0xffa030, life: 2.4 });
      sparks(at(spot, 0.6), 36, 0xffe0a0, { speed: 9, lift: 8, life: 0.8 });
      flash(at(spot, 1.6), 0xffd890, 1.6);
    },
    // A sword of light flying out of a whirlwind.
    blade(line) {
      const seconds = 0.32;
      const turn = turnOf(line);
      const speed = { vx: (line.x1 - line.x0) / seconds, vz: (line.z1 - line.z0) / seconds };
      sprite({ tile: TILE.streak, facing: FACING.travel, x: line.x0, y: 1, z: line.z0, ...speed, life: seconds, size: 0.5, end: 0.4, stretch: 4.5, color: 0xf4f8ff, fade: 0xb0c8ff });
      sprite({ tile: TILE.crescent, facing: FACING.floor, x: line.x0, y: 1, z: line.z0, ...speed, life: seconds, size: 1.6, end: 1.9, turn: turn + Math.PI / 2, color: 0xe0eaff, fade: 0x90a8ff, alpha: 0.8 });
    },
    bounced(path, color) {
      for (let index = 1; index < path.length; index += 1) {
        const [from, to] = [path[index - 1], path[index]];
        const delay = (index - 1) * 0.08;
        streak({ x0: from.x, z0: from.z, x1: to.x, z1: to.z }, color, { life: 0.3, width: 0.5, delay });
        flare(at(to, 1), 2, color, { tile: TILE.burst, delay });
        sparks(at(to, 1), 6, color, { speed: 4.5, delay });
      }
    },
    // Every third swing goes all the way around.
    flourish(position, radius, color) {
      sprite({ tile: TILE.swirl, facing: FACING.floor, x: position.x, y: 0.9, z: position.z, life: 0.3, size: radius * 1.2, end: radius * 2.1, spin: -18, color: 0xfff0d0, fade: color, alpha: 0.9 });
      volume({ follow: true, y: 0.5, radius: radius * 0.5, end: radius * 0.96, height: 0.9, top: 1.1, twist: 1.4, spin: 16, rise: 0.3, coarseness: 4, thickness: 0.5, life: 0.36, color: 0xfff0d8, deep: 0xd08a4a, alpha: 0.7 });
      ring(position, radius, color, { life: 0.35 });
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
    // A wave of force that runs away from an axe.
    wave(line, width) {
      const seconds = 0.38;
      const turn = turnOf(line);
      const speed = { vx: (line.x1 - line.x0) / seconds, vz: (line.z1 - line.z0) / seconds };
      for (const [size, delay] of [[1, 0], [0.75, 0.05]]) {
        sprite({ tile: TILE.crescent, facing: FACING.floor, x: line.x0, y: 0.5, z: line.z0, ...speed, delay, life: seconds, size: width * size, end: width * 1.5 * size, turn: turn - Math.PI / 2, color: 0xffd0a0, fade: 0xff5a24 });
      }
      alongLine(line, 6, (spot, share) => {
        rocks(spot, 3, { speed: 2.4, lift: 4, size: 0.15 });
        smoke(at(spot, 0.1), 1, 0x9d96b4, { size: 1.1, alpha: 0.3, delay: share * seconds, push: 1.4 });
      });
    },
    rockSpikes(position, radius) {
      spikes(position, 7, radius * 0.35, { height: 2.4, width: 0.6, life: 1.1, color: 0xa08a86 });
      spikes(position, 12, radius * 0.8, { height: 1.7, width: 0.5, life: 1.1, delay: 0.05, color: 0x8d7a78 });
      shockwave(position, radius, 0xffb070, 0xa8240c, { height: 1 });
      rocks(position, 14, { speed: radius * 1.6, lift: 6, size: 0.18 });
      smoke(at(position, 0.1), 6, 0x8d8696, { size: 1.4, push: radius, alpha: 0.34 });
      flash(at(position, 1), 0xffa060, 1.1);
    },
    stomped(position, radius) {
      shockwave(position, radius, 0xff9a80, 0x9a1408, { height: 0.7, life: 0.36, alpha: 0.6 });
      ring(position, radius, 0xff5a3a, { life: 0.35 });
      rocks(position, 6, { speed: radius, lift: 3.4, size: 0.15 });
      smoke(at(position, 0.1), 3, 0x9d96b4, { size: 1.1, push: 2.6, alpha: 0.28 });
    },
    // A block of ice around the hero.
    iceShell(position, seconds) {
      volume({ form: FORM.dome, follow: true, y: 0, radius: 1.1, end: 1.25, height: 2, life: seconds, spin: 0.2, coarseness: 2, thickness: 0.9, rim: 1, color: 0xeafaff, deep: 0x4aa0f0, alpha: 0.95 });
      spikes(position, 11, 1.15, { height: 2.3, width: 0.5, life: seconds, spread: 0.1, color: 0xaee4ff });
      underfoot(1.7, SIGIL.frost, 0x5fc4ff, { appear: 0.2, life: seconds, spin: 0.4, core: 0xffffff });
      flash(at(position, 1), 0x9be4ff, 1.3);
    },
    lightBurst(position, radius) {
      volume({ form: FORM.dome, x: position.x, z: position.z, radius: 0.6, end: radius, height: 0.7, life: 0.55, coarseness: 3, thickness: 0.75, rim: 1, color: 0xfff6d8, deep: 0xe0901c, alpha: 0.8 });
      shockwave(position, radius * 1.05, 0xffe8b0, 0xe08a1c, { height: 1.3 });
      pillar(position, 0xffe0a0, { height: 8, width: 2.6, life: 0.9, alpha: 0.6 });
      motes(at(position, 0.3), 20, 0xfff0c0, { radius: radius * 0.7, rise: 2.6, tile: TILE.star, size: 0.26, spin: 3 });
      flash(at(position, 1.2), 0xffe0a0, 1.7);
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
    scared(position, height) {
      if (Math.random() < 0.2) sprite({ tile: TILE.arcs, x: position.x, y: height + 0.3, z: position.z, vy: 0.5, life: 0.5, size: 0.4, end: 0.9, color: 0xd8a8ff });
    },
    heldFast(position) {
      if (Math.random() < 0.12) ring(position, 0.8, 0xe8d8b0, { life: 0.4, from: 1, alpha: 0.5 });
    },
    exposed(position) {
      if (Math.random() < 0.08) sprite({ tile: TILE.crescent, ...at(position, 1.1), life: 0.35, size: 0.7, end: 1.1, turn: random(0, TAU), color: 0xffb070, alpha: 0.8 });
    },
  };

  function endInFlames(position, radius) {
    burst(at(position, 0.7), radius * 0.85, 0xffc860, 0xc02c08, { life: 0.55 });
    burst(at(position, 1.1), radius * 0.6, 0xffe8b0, 0xff7a20, { life: 0.4, delay: 0.04 });
    shockwave(position, radius * 1.2, 0xffb060, 0xb02408, { height: 1.6 });
    flames(at(position, 0.2), 20, { radius: radius * 0.7, rise: 5.5, size: 1.4, life: 0.8 });
    sparks(at(position, 0.6), 26, 0xffc060, { speed: 8, lift: 8, life: 0.8, fade: 0xe03408 });
    ring(position, radius, 0xff8a34);
    flash(at(position, 1.2), 0xff7a24, 2);
  }
}
