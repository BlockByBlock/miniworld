import { FACING, TILE } from './spell-fx.js';
import { FORM, SIGIL } from './spell-shapes.js';
import {
  TAU, at, random, spotIn,
} from './spell-strokes.js';

// What lies on the floor for a while, on an enemy, or on the hero, whoever put it there.
// spell-show.js has the abilities every hero starts with, and each hero has a file for
// their fighting styles. `zones` are those that belong to such a style.

export function createSkillShow({ sprite, chunk, volume }, strokes, { flash, zones }) {
  const {
    times, ring, flare, sparks, motes, smoke, rocks, shards, pillar, sigil, underfoot, shockwave, burst, gather, streak,
  } = strokes;

  const CHARGES = {
    gravityWell: (hero, hand, windup, target) => {
      gather(hand, windup, 0xb48cff, { count: 14, tile: TILE.star });
      underfoot(1.3, SIGIL.void, 0x9a5cff, { appear: windup * 0.8, life: windup + 0.3, spin: -1.4, alpha: 0.8, core: 0xf0e4ff });
      if (target) ring(target, 1.4, 0xa87cff, { life: windup, from: 1.6 });
    },
  };

  // `begin` when it appears, `linger` about twenty times a second after that, and
  // `finale` for its last blow.
  const ZONES = {
    ...zones,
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
        flash(at({ x: zone.x, y: 0, z: zone.z }, 1.4), 0x9a5cff, 1.6);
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
  };

  return {
    CHARGES,
    zone(look, zone, ability) {
      ZONES[look]?.begin(zone, ability);
    },
    linger(look, zone, ability) {
      ZONES[look]?.linger(zone, ability);
    },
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
    // A relic's work: a blow that jumps on to the next enemy, and the guard that
    // throws everyone back.
    forked(from, to) {
      streak({ x0: from.x, z0: from.z, x1: to.x, z1: to.z }, 0xffe6a8, { life: 0.3, width: 0.5 });
      flare(at(to, 1), 2, 0xffe6a8, { tile: TILE.burst });
      sparks(at(to, 1), 6, 0xffe6a8, { speed: 4.5 });
    },
    gusted(position, radius) {
      volume({ form: FORM.dome, x: position.x, z: position.z, radius: 1, end: radius * 1.05, height: 0.7, life: 0.5, coarseness: 3, thickness: 0.8, rim: 1, color: 0xf0e4ff, deep: 0x7a40f0, alpha: 0.85 });
      shockwave(position, radius, 0xe4d0ff, 0x6a30e0, { height: 1.4 });
      shards(at(position, 1), 18, { out: 8, up: [1, 6], life: [0.5, 0.9], width: 0.2, height: 0.42, gravity: 9, spin: [6, 14], color: 0xc9a6ff });
      for (const delay of [0, 0.12]) ring(position, radius, 0xb890ff, { delay });
      flash(at(position, 1), 0xa87cff, 1.7);
    },
    // A stag's touch: a thread of light from it to whoever it heals.
    soothed(from, to) {
      streak({ x0: from.x, z0: from.z, x1: to.x, z1: to.z }, 0xc8ffb0, { y: 1.1, life: 0.45, width: 0.34 });
      motes(at(to, 0.3), 12, 0xc8ffa0, { radius: 0.7, rise: 2, tile: TILE.flame, size: 0.2, spin: 3 });
      ring(to, 1.2, 0x9be86a);
    },
    leveledUp(position, color) {
      underfoot(2.2, SIGIL.glory, 0xffc040, { appear: 0.4, life: 1.7, spin: 0.6, core: 0xffffff, alpha: 0.8 });
      volume({ follow: true, radius: 1.3, end: 0.9, height: 4.6, top: 0.8, twist: 4, spin: 3, rise: 1.4, coarseness: 3, thickness: 0.45, life: 1.4, delay: 0.1, color: 0xfff4d0, deep: color, alpha: 0.65 });
      pillar(position, 0xffdf94, { height: 7, width: 2, life: 1.2, alpha: 0.6 });
      for (const delay of [0, 0.2]) ring(position, 2.8, 0xffd98a, { life: 0.8, delay });
      motes(at(position, 0.2), 30, 0xffeab8, { radius: 1.4, rise: 3, life: 1.5, tile: TILE.star, size: 0.3, stagger: 0.6, spin: 2 });
      flash(at(position, 1.2), 0xffd070, 1.2);
    },

    // --- what lies on an enemy, about 20 times a second --------------------------

    bleeding(position) {
      if (Math.random() < 0.3) sparks(at(position, 1), 1, 0xff4a4a, { speed: 1, lift: 0.8, life: 0.6, size: 0.08, fade: 0x8a0a10 });
    },
    heldFast(position) {
      if (Math.random() < 0.12) ring(position, 0.8, 0xe8d8b0, { life: 0.4, from: 1, alpha: 0.5 });
    },
    exposed(position) {
      if (Math.random() < 0.08) sprite({ tile: TILE.crescent, ...at(position, 1.1), life: 0.35, size: 0.7, end: 1.1, turn: random(0, TAU), color: 0xffb070, alpha: 0.8 });
    },
    // Someone wading through frost or rubble.
    slowed(position) {
      if (Math.random() < 0.3) smoke(at(position, 0.1), 1, 0xa8c4e0, { size: 0.7, alpha: 0.3, rise: 0.3, push: 0.5 });
    },
  };
}
