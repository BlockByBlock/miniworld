import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, at, random, spotIn,
} from './spell-strokes.js';

// What the spells of a Mage look like, keyed like the other effects by an ability's
// `icon`, and what they leave behind. mage-props.js moves the flames on every enemy,
// the spirits, and the clock; this is the light, the fire, and the frost around them.

const EMBER = 0xff8a2c;
const HOT = 0xffd890;
const DEEP_FIRE = 0xc02408;
const ICE = 0x9fe0ff;
const PALE_ICE = 0xeafaff;
const DEEP_ICE = 0x2f86e0;
const VIOLET = 0xc39bff;
const PALE_VIOLET = 0xf0e6ff;
const DEEP_VIOLET = 0x6a34e0;
const CHEST = 1.1;
// How long the breath of a dragon takes to the end of its reach.
const BREATH_SECONDS = 0.5;

export function createMageShow({ sprite, chunk, decal, volume }, strokes, { flash }) {
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, flames, rocks, spikes, pillar, sigil, underfoot, fissure, shockwave, burst, gather, streak, shards,
  } = strokes;

  // A circle of light in front of the hands, and what comes out of it.
  function muzzle({ hero, yaw }, color, { size = 1.5, design = null, core = 0xffffff } = {}) {
    const front = ahead(hero, yaw, 0.75, 1.15);
    flare(front, size, color, { tile: TILE.burst, life: 0.18 });
    if (design !== null) decal({ design, ...front, upright: true, turn: yaw, spin: 3, reveal: REVEAL.whole, life: 0.28, size: size * 0.4, end: size * 1.1, color, core });
    return front;
  }

  const quick = (color, tile) => (hero, hand, windup) => gather(hand, windup, color, { count: 6, reach: 0.8, tile });

  const CHARGES = {
    fire: quick(EMBER, TILE.flame),
    fireball: (hero, hand, windup) => {
      gather(hand, windup, EMBER, { tile: TILE.flame, count: 15, reach: 1.5 });
      underfoot(1.2, SIGIL.fire, 0xff6a1c, { appear: windup * 0.8, life: windup + 0.3, spin: 2, alpha: 0.8, core: 0xffe0a0 });
    },
    // It goes for the sky, so both hands go up.
    meteor: (hero, hand, windup) => {
      gather(at(hero, 2.2), windup, 0xff6a1f, { tile: TILE.flame, count: 16, reach: 1.8 });
      underfoot(1.5, SIGIL.fire, 0xff5a1c, { appear: windup * 0.7, life: windup + 0.4, spin: 1.4, alpha: 0.85, core: 0xffe0a0 });
    },
    dragonBreath: (hero, hand, windup) => {
      gather(at(hero, 1.5), windup, HOT, { tile: TILE.flame, count: 18, reach: 2 });
      underfoot(1.5, SIGIL.fire, 0xff6a1c, { appear: windup * 0.8, life: windup + 0.4, spin: 2.6, core: 0xffe0a0 });
    },
    shard: quick(0xbfeaff, TILE.star),
    iceSpear: (hero, hand, windup) => {
      gather(hand, windup, 0xbfeaff, { tile: TILE.star, count: 15, reach: 1.5 });
      underfoot(1.2, SIGIL.frost, 0x5fc4ff, { appear: windup * 0.8, life: windup + 0.3, spin: -1.2, alpha: 0.8, core: PALE_ICE });
    },
    blizzard: (hero, hand, windup) => {
      gather(at(hero, 1), windup, 0xbfeaff, { tile: TILE.star, count: 20, reach: 2.6 });
      underfoot(1.5, SIGIL.frost, 0x5fc4ff, { appear: windup * 0.8, life: windup + 0.3, spin: -1, alpha: 0.8, core: PALE_ICE });
    },
    pulse: quick(0xd9c2ff, TILE.star),
    arcaneBlast: (hero, hand, windup) => gather(hand, windup, 0xd9c2ff, { count: 12, reach: 1.4, tile: TILE.star }),
    rewind: (hero, hand, windup) => gather(at(hero, 1.3), windup, PALE_VIOLET, { count: 14, reach: 1.8, tile: TILE.star }),
    fastForward: (hero, hand, windup) => {
      gather(at(hero, 1.2), windup, PALE_VIOLET, { count: 14, reach: 1.6, tile: TILE.star });
      underfoot(1.4, SIGIL.ward, 0xa07aff, { appear: windup, life: windup + 0.2, spin: 4, core: 0xffffff });
    },
  };
  CHARGES.tripleBolt = CHARGES.fire;

  const RELEASES = {
    fire: (cast) => { muzzle(cast, 0xffb050); },
    fireball(cast) {
      const front = muzzle(cast, 0xffc060, { size: 2.6, design: SIGIL.fire, core: 0xfff0c0 });
      burst(front, 0.8, 0xffe0a0, 0xe04a10, { life: 0.24, coarseness: 1 });
      flash(front, 0xff8430, 0.8);
    },
    shard: (cast) => { muzzle(cast, 0xa9e6ff); },
    iceSpear(cast) {
      const front = muzzle(cast, 0xa9e6ff, { size: 2.6, design: SIGIL.frost });
      sparks(front, 8, PALE_ICE, { speed: 5, lift: 2, yaw: cast.yaw, spread: 1.4, life: 0.3 });
      flash(front, 0x7fd8ff, 0.7);
    },
    pulse: (cast) => { muzzle(cast, 0xd4b8ff); },
    arcaneBlast({ target, ability }) {
      if (!target) return;
      burst(at(target, 0.9), ability.radius * 0.75, PALE_VIOLET, DEEP_VIOLET, { life: 0.4, additive: 0.8 });
      shockwave(target, ability.radius, 0xe0c8ff, 0x5a1ce0, { height: 1 });
      sparks(at(target, 1), 14, 0xd8b8ff, { speed: 6, lift: 4, fade: DEEP_VIOLET });
      flash(at(target, 1), 0xa870ff, 1);
    },
    fastForward({ hero, ability }) {
      underfoot(1.7, SIGIL.ward, 0xa07aff, { appear: 0.15, life: ability.seconds, spin: 7, core: 0xffffff, alpha: 0.75 });
      volume({ follow: true, radius: 0.8, end: 1, height: 2.9, top: 0.8, twist: 5, spin: 15, rise: 1.8, coarseness: 3, thickness: 0.42, life: ability.seconds, color: PALE_VIOLET, deep: DEEP_VIOLET, alpha: 0.4, additive: 0.85 });
      for (const delay of [0, 0.1, 0.2]) ring(hero, 3.2, 0xc8a8ff, { life: 0.4, delay });
      flash(at(hero, 1.2), 0xb48cff, 1.6);
    },
  };
  RELEASES.tripleBolt = RELEASES.fire;

  const ZONES = {
    // It goes wherever the hero goes. The wall of wind stands where nobody gets through.
    blizzard: {
      begin(zone, { radius, seconds }) {
        const hero = { x: zone.x, y: 0, z: zone.z };
        underfoot(radius, SIGIL.frost, 0x5fc4ff, { appear: 0.4, life: seconds, spin: -0.5, alpha: 0.6, core: 0xcdeeff });
        for (const [share, height, spin, alpha] of [[0.98, 2.5, 4.4, 0.42], [0.72, 3.6, -5.6, 0.24]]) {
          volume({ follow: true, life: seconds, radius: radius * 0.3, end: radius * share, height, top: 1.12, twist: 1.8, spin, rise: 0.5, coarseness: 4, thickness: 0.42, color: 0xe4f8ff, deep: 0x3a8ae0, alpha, additive: 0.7 });
        }
        shockwave(hero, radius * 1.2, 0xd8f4ff, DEEP_ICE, { height: 1.6 });
        for (const delay of [0, 0.12]) ring(hero, radius, 0x8fdcff, { delay });
        flash(at(hero, 1.4), 0x8fdcff, 1.6);
      },
      linger(zone, { radius }) {
        times(4, () => {
          const angle = random(0, TAU);
          const reach = radius * random(0.55, 1);
          sprite({
            tile: Math.random() < 0.7 ? TILE.star : TILE.streak, x: zone.x + Math.sin(angle) * reach, y: random(0.3, 2.8), z: zone.z + Math.cos(angle) * reach,
            vx: Math.cos(angle) * 8, vy: 0.3, vz: -Math.sin(angle) * 8, life: random(0.35, 0.6), size: random(0.18, 0.34), end: 0.06, spin: random(-5, 5), color: PALE_ICE, fade: 0x8fd4ff,
          });
        });
        if (Math.random() < 0.3) spikes(spotIn(zone, radius, radius * 0.6), 2, 0.2, { height: 0.8, width: 0.16, life: 0.5 });
        if (Math.random() < 0.15) smoke(at(spotIn(zone, radius, radius * 0.5), 0.2), 1, 0xc4e8ff, { size: 1.6, alpha: 0.18, rise: 0.3 });
      },
    },
    // The floor where a fireball has landed.
    scorch: {
      begin(zone, { radius, seconds }) {
        sigil(zone, radius, SIGIL.scorch, 0xff5a14, { reveal: REVEAL.spread, appear: 0.2, life: seconds, turn: random(0, TAU), grow: 1, core: 0xffd080, alpha: 0.75 });
        floorGlow(zone, radius * 0.8, 0xff4a10, { life: seconds, alpha: 0.32 });
      },
      linger(zone, { radius }) {
        if (Math.random() < radius / 4) flames(at(spotIn(zone, radius * 0.85), 0.1), 1, { radius: 0.3, rise: 2.4, size: 0.9, life: 0.55 });
        if (Math.random() < 0.1) sparks(at(spotIn(zone, radius * 0.8), 0.2), 1, 0xffb050, { speed: 1, lift: 5, gravity: 3, life: 0.8 });
      },
    },
  };

  // Burning rock, the fire around it, and the glow around that, on their way down.
  function fall({ x, z }, seconds, size) {
    const drop = { x: -4 * Math.sqrt(size), y: 10, z: -4.4 * Math.sqrt(size) };
    const start = { x: x + drop.x, y: drop.y + 0.4, z: z + drop.z };
    const falling = { form: FORM.sphere, ...start, vx: -drop.x / seconds, vy: -drop.y / seconds, vz: -drop.z / seconds, life: seconds * 1.5, spin: 7 };
    volume({ ...falling, radius: 0.75 * size, coarseness: 1, thickness: 1, rise: 0.2, color: 0xffa030, deep: 0x2a0a06, additive: 0 });
    volume({ ...falling, radius: 1.15 * size, height: 1.15, coarseness: 2, thickness: 0.62, rise: -2.2, color: 0xffb040, deep: 0xd02c06, additive: 0.85 });
    times(20, (index, total) => {
      const along = index / total;
      sprite({
        tile: TILE.blast, x: start.x - drop.x * along + random(-0.3, 0.3) * size, y: start.y - drop.y * along, z: start.z - drop.z * along + random(-0.3, 0.3) * size, delay: seconds * along,
        life: random(0.3, 0.55), size: 1.6 * size, end: 0.5 * size, turn: random(0, TAU), spin: random(-3, 3), color: 0xff8a2a, fade: 0x8a1405, alpha: 0.85, additive: 0.7,
      });
    });
  }

  const effects = {

    // --- fire ---

    fireballLanded(position, radius) {
      burst(at(position, 0.9), radius * 0.62, 0xffe0a0, 0xe84a10, { life: 0.36, thickness: 1, additive: 0.8 });
      burst(at(position, 1), radius * 0.95, 0xff8a2c, 0x7a1204, { life: 0.6, from: 0.4, additive: 0.4, thickness: 0.7, vy: 0.8 });
      shockwave(position, radius * 1.1, 0xffc070, DEEP_FIRE, { height: 1.1 });
      ring(position, radius, 0xff8a34, { life: 0.4 });
      flames(at(position, 0.2), 9, { radius: radius * 0.5, rise: 3.6, size: 1.1 });
      sparks(at(position, 0.8), 18, 0xffc060, { speed: 7, lift: 6, fade: 0xe03408 });
      sigil(position, radius * 0.75, SIGIL.scorch, 0x0a0406, { reveal: REVEAL.spread, appear: 0.1, life: 3.4, turn: random(0, TAU), grow: 1, additive: 0, alpha: 0.75, core: 0x0a0406 });
      flash(at(position, 1), 0xff7a24, 1.5);
    },
    // All the flames on one enemy, at once.
    flamesBlown(position, count) {
      const body = at(position, 1);
      const size = 0.7 + Math.min(10, count) * 0.13;
      burst(body, size, HOT, 0xd83208, { life: 0.34, thickness: 0.95, delay: 0.04 });
      sprite({ tile: TILE.blast, ...body, delay: 0.04, life: 0.3, size, end: size * 2.2, turn: random(0, TAU), color: 0xffb050, fade: 0xa01c04 });
      sparks(body, 4 + count, 0xffc060, { speed: 5 + count * 0.4, lift: 5, fade: 0xe03408 });
      flames(at(position, 0.4), Math.min(5, count), { radius: 0.5, rise: 3.6, size: 0.9 });
    },
    // One flame leaps through the air.
    fireJumped(from, to) {
      const seconds = 0.26;
      const speed = { vx: (to.x - from.x) / seconds, vz: (to.z - from.z) / seconds };
      sprite({ tile: TILE.flame, ...at(from, CHEST), ...speed, vy: 2.6, gravity: 20, life: seconds, size: 0.8, end: 0.7, spin: 5, color: 0xffb050, fade: 0xff6a1c });
      times(5, (index, total) => {
        const share = index / total;
        sprite({
          tile: TILE.blast, x: from.x + (to.x - from.x) * share, y: CHEST + Math.sin(share * Math.PI) * 0.4, z: from.z + (to.z - from.z) * share,
          delay: share * seconds, life: 0.28, size: 0.5, end: 0.15, turn: random(0, TAU), color: EMBER, fade: 0x9a1c04, alpha: 0.8,
        });
      });
    },
    tooHot(position) {
      burst(at(position, 0.9), 0.95, HOT, 0xd03208, { life: 0.32 });
      flames(at(position, 0.2), 8, { radius: 0.5, rise: 4.2, size: 1 });
      sparks(at(position, 0.9), 10, 0xffc060, { speed: 6, lift: 4, fade: 0xe03408 });
      flash(at(position, 1), 0xff7a24, 0.7);
    },
    // One gulp of it, four times a second. Together they are one long stream.
    breathed(hero, turn, { length, arcDegrees }) {
      const half = (arcDegrees / 2) * (Math.PI / 180);
      const isAround = arcDegrees >= 360;
      const pace = length / BREATH_SECONDS;
      const mouth = (yaw, reach) => ahead(hero, yaw, reach, 1.35);
      times(isAround ? 34 : 26, (index, total) => {
        const yaw = turn + random(-half, half) * (isAround ? 1 : 0.85);
        const speed = pace * random(0.7, 1.05);
        sprite({
          tile: index % 4 === 0 ? TILE.flame : TILE.blast, ...mouth(yaw, 0.6), vx: Math.sin(yaw) * speed, vy: random(-1.5, 0.5), vz: Math.cos(yaw) * speed, delay: (index / total) * 0.25,
          life: BREATH_SECONDS * random(0.9, 1.25), size: 0.7, end: random(1.9, 2.8), turn: random(0, TAU), spin: random(-4, 4), color: 0xffb648, fade: 0xc82a06, additive: 0.8,
        });
      });
      // The body of the fire: clouds that swell the farther they are from the mouth.
      const clouds = isAround ? 5 : 3;
      times(clouds, (index) => {
        const share = isAround ? 0.55 : (index + 0.7) / clouds;
        const yaw = isAround ? turn + (index / clouds) * TAU + random(-0.4, 0.4) : turn + random(-half, half) * 0.35;
        const size = 0.5 + share * length * 0.17;
        volume({
          form: FORM.sphere, ...ahead(hero, yaw, 0.6 + share * length * 0.85, 1.2), radius: size * 0.6, end: size, life: 0.42, delay: share * BREATH_SECONDS * 0.7,
          spin: 5, rise: 1.6, coarseness: 2, thickness: 0.72, color: 0xffc058, deep: 0xc02606, alpha: 0.8, additive: 0.8,
        });
      });
      times(isAround ? 8 : 5, () => {
        const yaw = turn + random(-half, half);
        sprite({
          tile: TILE.streak, facing: FACING.travel, ...mouth(yaw, 0.6), vx: Math.sin(yaw) * pace * 1.2, vy: random(-1, 1), vz: Math.cos(yaw) * pace * 1.2, delay: random(0, 0.25),
          life: BREATH_SECONDS * 0.7, size: 0.16, end: 0.06, stretch: 6, color: 0xfff0c0, fade: 0xff7a20,
        });
      });
      const middle = ahead(hero, turn, isAround ? 0 : length * 0.45, 0);
      floorGlow(middle, length * (isAround ? 0.7 : 0.4), 0xff5a14, { life: 0.5, alpha: 0.35 });
      if (!isAround) flare(mouth(turn, 0.7), 1.6, 0xffe0a0, { tile: TILE.burst, life: 0.25 });
      flash({ ...middle, y: 1.2 }, 0xff7a24, 1);
    },
    meteorFalling(position, seconds, radius) {
      const size = radius / 4;
      sigil(position, radius * 0.85, SIGIL.fire, 0xff5a1c, { appear: seconds * 0.7, life: seconds + 0.15, spin: 1.4, grow: 1, core: 0xffe0a0, alpha: 0.85 });
      floorGlow(position, radius * 0.5, 0xff4a10, { life: seconds + 0.2, alpha: 0.4 });
      fall(position, seconds, size);
    },
    meteorLanded(position, radius) {
      const size = radius / 4;
      const core = at(position, 0.7);
      flare(core, 6 * size, HOT, { tile: TILE.flare, life: 0.16 });
      burst(core, radius * 0.7, 0xffd880, 0xf05a10, { life: 0.42, additive: 0.8, thickness: 1 });
      burst(at(position, 0.9), radius * 0.98, 0xff9430, 0x8a1604, { life: 0.8, from: 0.35, additive: 0.35, thickness: 0.8, vy: 0.9, rise: 1.1 });
      shockwave(position, radius * 1.35, 0xffc070, 0xc02c08, { height: 1.3, life: 0.5 });
      volume({ x: position.x, z: position.z, radius: 0.5 * size, end: size, height: 6 * size, top: 1.5, bulge: -0.25, twist: 3.2, spin: 5, rise: 2.4, coarseness: 3, thickness: 0.52, life: 0.9, delay: 0.06, color: 0xffa838, deep: 0x9a1804, alpha: 0.9, additive: 0.7 });
      ring(position, radius * 1.1, 0xffa040, { life: 0.4 });
      fissure(position, radius * 0.95, { hot: 0xffe08a, color: 0xff5a14, life: 2.6 });
      sparks(core, 26, 0xffc060, { speed: 8.5, lift: 9, life: 0.9, size: 0.12, fade: 0xe03408 });
      rocks(position, 12, { speed: 5.5, lift: 7.5, size: 0.19 * size, color: 0x8a3a18, glow: 0.5 });
      smoke(at(position, 0.9), 5, 0x2a2128, { radius: 1.8, size: 2.2, rise: 2.4, life: 1.6, alpha: 0.45, delay: 0.25, push: 1.6 });
      flash(at(position, 1.2), 0xff7a24, 2);
    },
    // About to go off by itself.
    glowed(position) {
      flare(at(position, 1), 2.6, 0xfff6e0, { tile: TILE.glow, life: 0.12, alpha: 0.7 });
    },
    whiteHot(position, radius) {
      const body = at(position, 1);
      flare(body, 4.4, 0xffffff, { tile: TILE.burst, life: 0.2 });
      burst(body, radius * 0.42, 0xffe6b0, 0xff7414, { life: 0.34, thickness: 0.7 });
      shockwave(position, radius, 0xfff0c8, 0xe85a10, { height: 1.4 });
      ring(position, radius, 0xffe0a0, { life: 0.4 });
      sparks(body, 20, 0xfff0c0, { speed: 8.5, lift: 7, fade: 0xff6a18 });
      flash(body, 0xffd8a0, 1.6);
    },
    // From a spirit to whoever it goes for.
    spiritThrew(from, to) {
      const seconds = 0.12;
      sprite({
        tile: TILE.streak, facing: FACING.travel, x: from.x, y: from.y, z: from.z, vx: (to.x - from.x) / seconds, vy: (CHEST - from.y) / seconds, vz: (to.z - from.z) / seconds,
        life: seconds, size: 0.4, end: 0.34, stretch: 3.4, color: 0xffe0a0, fade: 0xff7a20,
      });
      flare(at(to, CHEST), 1.4, 0xffb050, { tile: TILE.burst, delay: seconds });
      flames(at(to, 0.8), 3, { radius: 0.3, size: 0.7, delay: seconds });
    },
    // Embers off the hero, whom nobody should touch.
    hotToTouch(position) {
      if (Math.random() < 0.4) flames(at(position, 0.1), 1, { radius: 0.8, rise: 2, size: 0.5, life: 0.5 });
      if (Math.random() < 0.1) sparks(at(position, 0.4), 1, 0xffb050, { speed: 1, lift: 3.4, gravity: 3, life: 0.7, size: 0.08 });
    },

    // --- frost ---

    splinterFlew(from, to, index) {
      const line = { x0: from.x, z0: from.z, x1: to.x, z1: to.z };
      streak(line, 0xd8f4ff, { y: CHEST + ((index % 3) - 1) * 0.16, life: 0.14, width: 0.16 });
      shards(at(to, CHEST), 2, { out: 2.6, up: [1, 3.6], life: [0.3, 0.5], width: 0.07, height: 0.24, gravity: 11, spin: [6, 14], color: 0xc4eeff });
    },
    // A crack runs through the ice.
    cracked(position) {
      sprite({ tile: TILE.arcs, ...at(position, 1), life: 0.22, size: 0.9, end: 1.5, turn: random(0, TAU), color: 0xffffff, fade: 0x8fdcff });
    },
    // The ice flies apart. Every crack in it makes that louder.
    iceBurst(position, radius, cracks = 0) {
      const body = at(position, 0.9);
      const more = Math.min(1, cracks / 8);
      flare(body, 3.4 + more * 2.4, PALE_ICE, { tile: TILE.burst, life: 0.22 });
      burst(body, radius * (0.55 + more * 0.3), 0xffffff, 0x3a94e8, { life: 0.4, rim: 1, thickness: 0.8, alpha: 0.85 });
      shockwave(position, radius * 1.1, 0xd8f4ff, DEEP_ICE, { height: 1 + more * 0.6, life: 0.45 });
      spikes(position, 9, radius * 0.5, { height: 1.1, width: 0.28, life: 0.7 });
      shards(body, 16 + Math.round(more * 16), { out: 7 + more * 3, up: [2, 8], life: [0.6, 1.1], width: 0.16, height: 0.5, gravity: 13, spin: [6, 16], color: 0xb8ecff });
      ring(position, radius, 0x9be4ff);
      flash(body, 0x9be4ff, 1.2 + more);
    },
    iceRing(position, radius) {
      const isHuge = radius > 6;
      const height = isHuge ? 1.7 : 1;
      sigil(position, radius, SIGIL.rime, ICE, { reveal: REVEAL.spread, appear: 0.25, life: 2.6, turn: random(0, TAU), grow: 1, additive: 0.3, core: 0xc8ecff, alpha: 0.75 });
      shockwave(position, radius * 1.05, 0xb8eaff, DEEP_ICE, { height: 1.5, life: 0.5, alpha: 0.6 });
      ring(position, radius, 0x7fd4ff, { life: 0.5 });
      // Waves of ice racing outward.
      spikes(position, 9, radius * 0.42, { height: 1.1 * height, width: 0.32, life: 0.8, delay: 0.02 });
      spikes(position, 16, radius * 0.86, { height: 1.8 * height, width: 0.46, life: 1.1, delay: 0.1, turn: 0.2, color: 0x7fccff });
      if (isHuge) spikes(position, 13, radius * 0.64, { height: 2.6, width: 0.6, life: 1.2, delay: 0.06, turn: 0.4 });
      motes(at(position, 0.5), 16, 0xe2f7ff, { radius, rise: 0.9, tile: TILE.star, size: 0.24, life: 1.4, spin: 2 });
      flash(at(position, 1), 0x7fd8ff, 1.6);
    },
    // Whoever hits armor of ice gets cold hands, and then the rest of it.
    iceArmored(hero, enemy, radius) {
      const turn = Math.atan2(enemy.x - hero.x, enemy.z - hero.z);
      const front = ahead(hero, turn, 0.8, 1.15);
      decal({ design: SIGIL.frost, ...front, upright: true, turn, spin: 2, reveal: REVEAL.whole, life: 0.3, size: 0.9, end: 2.1, color: 0x7fd4ff, core: 0xffffff });
      shards(front, 6, { out: 3, up: [1, 4], life: [0.4, 0.7], width: 0.1, height: 0.3, gravity: 11, spin: [6, 14], color: 0xc4eeff });
      ring(enemy, radius || 1.2, 0x9be4ff, { life: 0.4 });
      if (radius > 0) shockwave(enemy, radius, 0xd8f4ff, DEEP_ICE, { height: 0.9 });
    },
    // The cold comes for all of them at once.
    allFroze(position, enemies) {
      ring(position, 9, 0xbfeaff, { life: 0.8 });
      shockwave(position, 9, 0xd8f4ff, DEEP_ICE, { height: 1.6, life: 0.6, alpha: 0.5 });
      for (const enemy of enemies) spikes(enemy, 6, 0.8, { height: 1.2, width: 0.26, life: 0.7 });
      flash(at(position, 1.6), 0xaee4ff, 1.6);
    },
    frostbitten(position) {
      if (Math.random() < 0.06) motes(at(position, 0.9), 1, 0xcfefff, { radius: 0.5, rise: -0.4, life: 1, tile: TILE.star, size: 0.2, spin: 2 });
    },
    // A block of ice around the hero, see mage-props.js.
    iceShell(position, seconds) {
      spikes(position, 11, 1.25, { height: 1.1, width: 0.4, life: seconds, spread: 0.1, color: 0xaee4ff });
      underfoot(1.9, SIGIL.frost, 0x5fc4ff, { appear: 0.2, life: seconds, spin: 0.4, core: 0xffffff });
      shockwave(position, 3, 0xd8f4ff, DEEP_ICE, { height: 1.2 });
      flash(at(position, 1), 0x9be4ff, 1.6);
    },

    // --- time ---

    // Everything runs back to where it was, and then it happens again.
    rewound(hero, enemies) {
      for (const delay of [0, 0.07, 0.14]) ring(hero, 4, 0xb890ff, { life: 0.32, from: 2.4, delay, alpha: 0.6 });
      volume({ form: FORM.dome, x: hero.x, z: hero.z, radius: 5.5, end: 0.6, height: 0.55, life: 0.32, spin: -6, coarseness: 3, thickness: 0.7, rim: 1, color: PALE_VIOLET, deep: DEEP_VIOLET, alpha: 0.5 });
      for (const enemy of enemies) {
        const body = at(enemy, 1);
        times(3, (index) => sprite({ tile: TILE.crescent, ...body, delay: index * 0.045, life: 0.24, size: 1, end: 2.5, turn: random(0, TAU), color: 0xffffff, fade: 0x9a5cff }));
        burst(body, 1.15, 0xffffff, 0x8a4cff, { life: 0.36, delay: 0.05, additive: 0.85 });
        sparks(body, 8, 0xe0ccff, { speed: 6, lift: 4, fade: DEEP_VIOLET, delay: 0.05 });
        ring(enemy, 1.4, 0xc8a8ff, { life: 0.35, delay: 0.05 });
      }
      flash(at(hero, 1.4), 0xa870ff, 1.3);
    },
    racing(position) {
      const angle = random(0, TAU);
      sprite({
        tile: TILE.streak, facing: FACING.travel, x: position.x + Math.sin(angle) * 1, y: random(0.3, 2.2), z: position.z + Math.cos(angle) * 1, vx: Math.cos(angle) * 9, vy: 0.4, vz: -Math.sin(angle) * 9,
        life: 0.22, size: 0.12, end: 0.04, stretch: 5, color: PALE_VIOLET, fade: 0x8a4cff,
      });
    },
    // Death did not happen.
    timeJumped(position) {
      underfoot(2.4, SIGIL.mirror, 0xb890ff, { appear: 0.15, life: 1.4, spin: -3, core: 0xffffff });
      pillar(position, 0xd8c0ff, { height: 9, width: 2.4, life: 1.1, alpha: 0.8 });
      volume({ form: FORM.dome, x: position.x, z: position.z, radius: 7, end: 0.5, height: 0.6, life: 0.5, spin: -8, coarseness: 3, thickness: 0.8, rim: 1, color: PALE_VIOLET, deep: DEEP_VIOLET, alpha: 0.8 });
      for (const delay of [0, 0.12, 0.24]) ring(position, 3.4, 0xc8a8ff, { from: 2, delay });
      shards(at(position, 1.2), 22, { out: 7, up: [1, 6], life: [0.5, 1], width: 0.2, height: 0.5, gravity: 10, spin: [5, 14], color: 0xdcc8ff });
      flash(at(position, 1.2), 0xc8a0ff, 2);
    },
    // Whoever stands near a Mage whose time runs slower.
    slowTime(position) {
      if (Math.random() < 0.05) sprite({ tile: TILE.swirl, facing: FACING.floor, x: position.x, y: 0.22, z: position.z, life: 0.9, size: 1.7, end: 1.3, spin: -1.2, color: 0xa884ff, alpha: 0.4 });
    },
    // A few of the golem's own splinters.
    iceCold(position) {
      if (Math.random() < 0.12) motes(at(position, 1.2), 1, 0xdff4ff, { radius: 0.6, rise: -0.6, life: 1, tile: TILE.star, size: 0.2, spin: 2 });
      if (Math.random() < 0.05) chunk({ x: position.x + random(-0.4, 0.4), y: 1.2, z: position.z + random(-0.4, 0.4), vy: 0.6, life: 0.7, width: 0.06, height: 0.16, gravity: 6, spin: 6, leanX: 1, leanZ: random(-1, 1), color: 0xc4eeff });
    },
  };

  return { CHARGES, RELEASES, ZONES, effects };
}
