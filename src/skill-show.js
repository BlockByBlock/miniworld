import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, at, random,
} from './spell-strokes.js';

// What the skills from the hero trees look like, keyed like the other effects by
// an ability's `icon`. spell-show.js has the abilities every hero starts with.

// Points along a line on the floor, from its start to its end.
function alongLine({ x0, z0, x1, z1 }, count, visit) {
  for (let index = 0; index < count; index += 1) {
    const share = count === 1 ? 1 : index / (count - 1);
    visit({ x: x0 + (x1 - x0) * share, y: 0, z: z0 + (z1 - z0) * share }, share, index);
  }
}
const turnOf = ({ x0, z0, x1, z1 }) => Math.atan2(x1 - x0, z1 - z0);

export function createSkillShow({ sprite, chunk, decal, volume }, strokes, { flash }) {
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, flames, rocks, spikes, pillar, scorch, sigil, underfoot, fissure, shockwave, burst, gather,
  } = strokes;

  // A blade of light lying along a line.
  function streak(line, color, { y = 0.9, life = 0.28, width = 0.5, alpha = 1, delay = 0 } = {}) {
    const turn = turnOf(line);
    const length = Math.hypot(line.x1 - line.x0, line.z1 - line.z0);
    sprite({
      tile: TILE.streak, facing: FACING.travel, x: (line.x0 + line.x1) / 2, y, z: (line.z0 + line.z1) / 2,
      vx: Math.sin(turn) * 0.02, vz: Math.cos(turn) * 0.02, life, delay, size: width, end: width * 0.3, stretch: length / width, color, alpha,
    });
  }

  // A small meteor's rock, fire, and tail, on its way down.
  function fall({ x, z }, seconds) {
    const drop = { x: -2.6, y: 8, z: -2.9 };
    const start = { x: x + drop.x, y: drop.y + 0.4, z: z + drop.z };
    const speed = { vx: -drop.x / seconds, vy: -drop.y / seconds, vz: -drop.z / seconds };
    volume({ form: FORM.sphere, ...start, ...speed, life: seconds * 1.4, spin: 8, radius: 0.55, coarseness: 1, thickness: 0.95, rise: -1.6, color: 0xffb040, deep: 0xd02c06, additive: 0.7 });
    times(12, (index, total) => {
      const share = index / total;
      sprite({
        tile: TILE.blast, x: start.x - drop.x * share, y: start.y - drop.y * share, z: start.z - drop.z * share, delay: seconds * share,
        life: random(0.25, 0.45), size: 0.95, end: 0.25, turn: random(0, TAU), spin: random(-3, 3), color: 0xff8a2a, fade: 0x8a1405, alpha: 0.85, additive: 0.7,
      });
    });
  }

  const CHARGES = {
    bladeRush: (hero, hand, windup) => gather(hand, windup, 0xffd9a0, { count: 9, tile: TILE.star }),
    shieldWall: (hero, hand, windup) => gather(at(hero, 1.1), windup, 0xffe08a, { count: 14, reach: 1.5 }),
    warBanner: (hero, hand, windup) => gather(at(hero, 1.9), windup, 0xffb070, { count: 12, reach: 1.2 }),
    flameWall: (hero, hand, windup) => {
      gather(hand, windup, 0xff8a2c, { tile: TILE.flame, count: 14 });
      underfoot(1.2, SIGIL.fire, 0xff6a1c, { appear: windup * 0.8, life: windup + 0.3, spin: 1.2, alpha: 0.8, core: 0xffe0a0 });
    },
    blizzard: (hero, hand, windup) => {
      gather(hand, windup, 0xbfeaff, { tile: TILE.star, count: 18, reach: 1.6 });
      underfoot(1.3, SIGIL.frost, 0x5fc4ff, { appear: windup * 0.8, life: windup + 0.3, spin: -1, alpha: 0.8, core: 0xeafaff });
    },
    blink: (hero) => underfoot(1.2, SIGIL.mirror, 0xa98aff, { appear: 0.06, life: 0.35, spin: 2, alpha: 0.8, core: 0xf0e8ff }),
    warCry: (hero, hand, windup) => gather(at(hero, 1.5), windup, 0xff7a3c, { count: 16, reach: 1.7, tile: TILE.flame }),
    thrownAxe: (hero, hand, windup) => gather(hand, windup, 0xffb46a, { count: 8 }),
    earthsplitter: (hero, hand, windup) => {
      gather(at(hero, 0.3), windup, 0xff8f4a, { count: 14, reach: 1.8, tile: TILE.flame });
      underfoot(1.5, SIGIL.cracks, 0xff7a34, { reveal: REVEAL.spread, appear: windup, life: windup + 0.5, core: 0xffd090, alpha: 0.8 });
    },
    throat: (hero, hand, windup) => gather(at(hero, 1), windup, 0x8fe0b0, { count: 12, reach: 1.6 }),
    thornSnare: (hero, hand, windup) => gather(hand, windup, 0x9be86a, { count: 12, tile: TILE.flame }),
    volley: (hero, hand, windup) => gather(hand, windup, 0xf0e2c4, { count: 10, tile: TILE.star }),
  };

  const RELEASES = {
    shieldWall({ hero, ability }) {
      // Five shields of light stand around the hero for as long as it lasts.
      for (let index = 0; index < 5; index += 1) {
        const angle = (index / 5) * TAU + 0.3;
        decal({
          design: SIGIL.shield, x: Math.sin(angle) * 1.75, y: 1.25, z: Math.cos(angle) * 1.75, upright: true, turn: angle, follow: true,
          reveal: REVEAL.whole, delay: index * 0.05, life: ability.seconds, size: 0.9, end: 1.95, color: 0xffb93a, core: 0xfff2c8, alpha: 0.8,
        });
      }
      underfoot(2.4, SIGIL.glory, 0xffb93a, { appear: 0.25, life: ability.seconds, spin: 0.4, core: 0xfff0c0, alpha: 0.55 });
      volume({ form: FORM.dome, x: hero.x, z: hero.z, radius: 0.5, end: 3.4, height: 0.7, life: 0.5, coarseness: 3, thickness: 0.7, rim: 1, color: 0xfff0c0, deep: 0xd08a20, alpha: 0.6 });
      ring(hero, ability.radius * 0.6, 0xffd070, { life: 0.6 });
      sparks(at(hero, 0.8), 22, 0xffd070, { speed: 6, lift: 4 });
      flash(at(hero, 1), 0xffc860, 1.4);
    },
    warCry({ hero, ability }) {
      const { radius } = ability;
      times(3, (index) => volume({
        form: FORM.dome, x: hero.x, z: hero.z, radius: 0.5, end: radius * 1.1, height: 0.5, life: 0.55, delay: index * 0.1, spin: 2, coarseness: 3, thickness: 0.7, rim: 1,
        color: 0xffb080, deep: 0xc02c10, alpha: 0.7 - index * 0.15,
      }));
      shockwave(hero, radius, 0xff9a60, 0xa01c0c, { height: 1.1, life: 0.45, alpha: 0.7 });
      for (const delay of [0, 0.1, 0.2]) ring(hero, radius, 0xff7a40, { life: 0.5, delay, alpha: 0.7 });
      sprite({ tile: TILE.arcs, x: hero.x, y: 1.6, z: hero.z, life: 0.45, size: 1.6, end: 5.4, color: 0xffb070 });
      fissure(hero, 2, { hot: 0xffd0a0, color: 0xff4a1c, life: 1.6 });
      rocks(hero, 14, { speed: radius * 1.3, lift: 4.5, size: 0.15 });
      smoke(at(hero, 0.1), 12, 0x9d96b4, { radius: 1.4, size: 1.6, push: radius * 1.5, alpha: 0.32 });
      underfoot(1.4, SIGIL.blood, 0xff4a24, { appear: 0.3, life: 6, spin: 0.8, alpha: 0.45, core: 0xffa070 });
      flash(at(hero, 1), 0xff6a30, 1.7);
    },
    throat({ hero, target }) {
      const body = at(target, 1);
      times(5, (index) => sprite({
        tile: TILE.crescent, ...body, delay: index * 0.06, life: 0.26, size: 1.1, end: 2.5, turn: random(0, TAU), color: 0xeafff2, fade: 0x3fd68c,
      }));
      sigil(target, 1.8, SIGIL.pack, 0x2fc47e, { appear: 0.15, life: 1.1, core: 0x8ff0bc, alpha: 0.5 });
      shockwave(target, 2.2, 0xa9ffd0, 0x1f9a68, { height: 0.8 });
      streak({ x0: hero.x, z0: hero.z, x1: target.x, z1: target.z }, 0x8fffc4, { life: 0.3, width: 0.7 });
      sparks(body, 24, 0x9dffce, { speed: 6.5, lift: 5 });
      flare(body, 3, 0xa9ffd0, { tile: TILE.burst });
      flash(body, 0x63e6a4, 1.2);
    },
  };

  // Skills that run along the floor, as the lines they follow.
  const LINES = {
    bladeRush({ lines: [line] }) {
      const turn = turnOf(line);
      streak(line, 0xffe6b8, { life: 0.34, width: 0.8 });
      streak(line, 0xffffff, { y: 1.3, life: 0.24, width: 0.35 });
      alongLine(line, 7, (spot, share) => {
        const side = share * 7 % 2 < 1 ? 1 : -1;
        sprite({
          tile: TILE.crescent, x: spot.x, y: 1.1, z: spot.z, delay: share * 0.16, life: 0.26, size: 1.2, end: 2.9, turn: side * random(0.4, 1.2) + (side < 0 ? Math.PI : 0),
          color: 0xfff4dc, fade: 0xff9a4a,
        });
        sparks(at(spot, 0.9), 4, 0xffd090, { speed: 6, lift: 2.5, delay: share * 0.16, yaw: turn, spread: 2.4 });
        smoke(at(spot, 0.1), 1, 0x9d96b4, { size: 0.9, alpha: 0.3, delay: share * 0.12, push: 1.4 });
      });
      const end = { x: line.x1, y: 0, z: line.z1 };
      ring(end, 1.9, 0xffc070, { life: 0.45, delay: 0.14 });
      sigil(end, 1.3, SIGIL.cracks, 0xff9a4a, { reveal: REVEAL.spread, appear: 0.1, delay: 0.14, life: 0.9, grow: 1, core: 0xfff0d0, alpha: 0.8 });
      flash(at(end, 1), 0xffc070, 1.2);
    },
    thrownAxe({ lines: [line], ability }) {
      axeFlight(line, ability.returnsAfter);
      const hand = { x: line.x0, y: 0, z: line.z0 };
      flare(ahead(hand, turnOf(line), 0.8, 1.2), 2, 0xffc890, { tile: TILE.burst });
      flash(at(hand, 1), 0xffa050, 0.8);
    },
    earthsplitter({ lines, ability }) {
      const steps = 8;
      for (const line of lines) {
        const turn = turnOf(line);
        alongLine(line, steps, (spot, share, index) => {
          if (index === 0) return;
          const delay = share * 0.3;
          sigil(spot, 1.35, SIGIL.cracks, 0x08040a, { reveal: REVEAL.spread, appear: 0.1, delay, life: 3.4, turn: random(0, TAU), grow: 1, additive: 0, alpha: 0.85, core: 0x08040a });
          sigil(spot, 1.35, SIGIL.cracks, 0xff6a24, { reveal: REVEAL.spread, appear: 0.1, delay, life: ability.burn ? 3.6 : 1.9, turn: random(0, TAU), grow: 1, core: 0xffd890 });
          // Slabs of floor pushed up on both sides.
          for (const side of [-1, 1]) {
            chunk({
              x: spot.x + Math.cos(turn) * side * 0.5, y: 0.1, z: spot.z - Math.sin(turn) * side * 0.5, delay, life: random(0.7, 1.2), width: random(0.3, 0.5), height: random(0.7, 1.5),
              leanX: Math.sin(turn) * side, leanZ: Math.cos(turn) * side, lean: random(0.3, 0.6), glow: 0.15, color: 0xa08a86,
            });
          }
          smoke(at(spot, 0.1), 1, 0x8d8696, { size: 1.3, alpha: 0.34, delay, push: 1.8, rise: 1.2 });
          sparks(at(spot, 0.2), 3, 0xffa050, { speed: 2.5, lift: 6, delay, life: 0.7, fade: 0xc02c0c });
        });
        const end = { x: line.x1, y: 0, z: line.z1 };
        burst(at(end, 0.5), 1.3, 0xffb060, 0xb02408, { life: 0.4, delay: 0.3 });
        rocks(end, 6, { speed: 3.4, lift: 6, size: 0.2, color: 0xa08a86, glow: 0.2 });
      }
      const [line] = lines;
      flash({ x: (line.x0 + line.x1) / 2, y: 1, z: (line.z0 + line.z1) / 2 }, 0xff7a30, 1.7);
    },
  };

  // The wheel of light around the flying axe. The axe itself is a real model.
  function axeFlight(line, seconds) {
    const speed = { vx: (line.x1 - line.x0) / seconds, vz: (line.z1 - line.z0) / seconds };
    const from = { x: line.x0, y: 1.05, z: line.z0 };
    sprite({ tile: TILE.swirl, facing: FACING.floor, ...from, ...speed, life: seconds, size: 1.9, end: 2.3, spin: -26, color: 0xffc080, fade: 0xff6a24, alpha: 0.9 });
    volume({ ...from, y: 0.8, ...speed, life: seconds, radius: 0.95, height: 0.5, top: 1.1, spin: -20, rise: 0.2, coarseness: 3, thickness: 0.5, color: 0xffe0b0, deep: 0xe0701c, alpha: 0.6, additive: 0.8 });
    alongLine(line, 8, (spot, share) => {
      sparks(at(spot, 1), 2, 0xffb060, { speed: 3, lift: 2, delay: seconds * share, life: 0.35 });
      floorGlow(spot, 0.7, 0xe06a1c, { life: 0.35, delay: seconds * share, alpha: 0.3 });
    });
  }

  // What lies on the floor for a while: `begin` when it appears, and `linger`
  // about twenty times a second after that.
  const wallSpot = (zone, ability, share) => {
    const across = zone.turn + Math.PI / 2;
    const offset = (share - 0.5) * ability.length;
    return { x: zone.x + Math.sin(across) * offset, y: 0, z: zone.z + Math.cos(across) * offset };
  };
  const inCircle = ({ x, z }, radius) => {
    const angle = random(0, TAU);
    const distance = Math.sqrt(Math.random()) * radius;
    return { x: x + Math.sin(angle) * distance, y: 0, z: z + Math.cos(angle) * distance };
  };
  const ZONES = {
    flameWall: {
      begin(zone, ability) {
        const parts = 5;
        for (let index = 0; index < parts; index += 1) {
          const share = (index + 0.5) / parts;
          const spot = wallSpot(zone, ability, share);
          const delay = Math.abs(share - 0.5) * 0.4;
          volume({ x: spot.x, z: spot.z, delay, life: ability.seconds, radius: 0.5, end: 0.86, height: 2.5, top: 0.5, bulge: 0.15, twist: 0.7, spin: 0.8, rise: 1.9, coarseness: 2, thickness: 0.55, color: 0xffb040, deep: 0xc02204, alpha: 0.85, additive: 0.8 });
          scorch(spot, 1.1, { life: ability.seconds + 2, alpha: 0.6 });
          flames(at(spot, 0.1), 8, { radius: 0.7, rise: 5, size: 1.2, life: 0.7, delay });
          floorGlow(spot, 1.3, 0xff4a10, { life: ability.seconds, delay, alpha: 0.26 });
        }
        const half = wallSpot(zone, ability, 0);
        const other = wallSpot(zone, ability, 1);
        streak({ x0: half.x, z0: half.z, x1: other.x, z1: other.z }, 0xffd080, { y: 0.4, life: 0.4, width: 0.8 });
        flash(at({ x: zone.x, y: 0, z: zone.z }, 1.2), 0xff7a24, 1.9);
      },
      linger(zone, ability) {
        const spot = wallSpot(zone, ability, Math.random());
        flames(at(spot, 0.1), 1, { radius: 0.4, rise: 3.6, size: 1.1, life: 0.6 });
        if (Math.random() < 0.35) sparks(at(spot, 0.6), 1, 0xffb050, { speed: 1, lift: 5, gravity: 3, life: 0.9 });
        if (Math.random() < 0.1) smoke(at(spot, 2), 1, 0x2a2128, { size: 1.4, alpha: 0.3, rise: 1.6 });
      },
    },
    blizzard: {
      begin(zone, ability) {
        const { radius, seconds } = ability;
        sigil(zone, radius, SIGIL.frost, 0x5fc4ff, { appear: 0.4, life: seconds, spin: -0.5, grow: 1, alpha: 0.6, core: 0xcdeeff });
        sigil(zone, radius * 0.98, SIGIL.rime, 0x9fe0ff, { reveal: REVEAL.spread, appear: 0.5, life: seconds + 1.5, turn: random(0, TAU), grow: 1, additive: 0.3, alpha: 0.6, core: 0xc8ecff });
        for (const [share, height, spin, alpha] of [[0.98, 2.4, 2.6, 0.34], [0.6, 3.6, -3.4, 0.26]]) {
          volume({ x: zone.x, z: zone.z, radius: radius * 0.3 * share, end: radius * share, height, top: 1.1, twist: 1.6, spin, rise: 0.5, coarseness: 4, thickness: 0.4, life: seconds, color: 0xd8f4ff, deep: 0x3a8ae0, alpha, additive: 0.7 });
        }
        smoke({ x: zone.x, y: 3.4, z: zone.z }, 10, 0x8fb4d8, { radius: radius * 1.4, size: 2.6, rise: 0.1, push: 1.2, alpha: 0.24, life: seconds * 0.8 });
        ring(zone, radius, 0x8fdcff, { life: 0.6 });
        flash(at({ x: zone.x, y: 0, z: zone.z }, 1.4), 0x8fdcff, 1.5);
      },
      linger(zone, ability) {
        times(3, () => {
          const { x, z } = inCircle(zone, ability.radius);
          const turn = Math.atan2(x - zone.x, z - zone.z);
          sprite({
            tile: TILE.star, x, y: random(2, 3.6), z, vx: Math.cos(turn) * 3.4, vy: random(-3.4, -2), vz: -Math.sin(turn) * 3.4, life: random(0.7, 1.1),
            size: random(0.14, 0.3), end: 0.08, spin: random(-5, 5), color: 0xeafaff, fade: 0x8fd4ff,
          });
        });
        if (Math.random() < 0.25) {
          const spot = inCircle(zone, ability.radius * 0.9);
          chunk({ x: spot.x, y: 4.2, z: spot.z, vy: -9, life: 0.45, width: 0.13, height: 0.6, leanX: 0.2, leanZ: 1, lean: 0.2, color: 0xbfeeff });
          spikes(spot, 2, 0.2, { height: 0.6, width: 0.14, life: 0.6, delay: 0.4 });
        }
        if (Math.random() < 0.2) smoke(at(inCircle(zone, ability.radius), 0.2), 1, 0xc4e8ff, { size: 1.6, alpha: 0.2, rise: 0.3 });
      },
    },
    volley: {
      begin(zone, ability) {
        sigil(zone, ability.radius, SIGIL.arrows, 0xffcf7a, { appear: 0.25, life: ability.seconds + 0.3, spin: 0.25, grow: 1, alpha: 0.75, core: 0xfff4d8 });
        floorGlow(zone, ability.radius * 0.6, 0xd09a40, { life: ability.seconds, alpha: 0.2 });
        ring(zone, ability.radius, 0xffe0a0, { life: 0.4 });
      },
      linger(zone, ability) {
        times(3, () => {
          const { x, z } = inCircle(zone, ability.radius);
          const seconds = 0.26;
          const lean = { x: -0.9, z: -1.1 };
          sprite({
            tile: TILE.streak, facing: FACING.travel, x: x + lean.x * 1.6, y: 7.2, z: z + lean.z * 1.6, vx: (-lean.x * 1.6) / seconds, vy: -7 / seconds, vz: (-lean.z * 1.6) / seconds,
            life: seconds, size: 0.22, end: 0.2, stretch: 7, color: 0xfff0d0, fade: 0xffd080,
          });
          // The arrow stays in the floor for a moment.
          chunk({ x, y: 0.12, z, delay: seconds, life: random(0.8, 1.3), width: 0.07, height: 0.85, leanX: lean.x, leanZ: lean.z, lean: 0.24, glow: 0.35, color: 0xe8d2a4 });
          sparks({ x, y: 0.2, z }, 1, 0xffe0a0, { speed: 2.4, lift: 2.4, life: 0.3, size: 0.07, delay: seconds });
          if (Math.random() < 0.3) smoke({ x, y: 0.1, z }, 1, 0x9d96b4, { size: 0.6, alpha: 0.26, delay: seconds, push: 0.6 });
        });
      },
    },
    thornSnare: {
      begin(zone, ability) {
        const { radius, seconds } = ability;
        sigil(zone, radius * 1.15, SIGIL.thorns, 0x49c04a, { appear: 0.3, life: seconds, spin: 0.2, grow: 1, alpha: 0.85, core: 0xd8ffb0 });
        for (const [count, share, height, delay] of [[7, 0.25, 1.3, 0], [12, 0.62, 1, 0.06], [16, 0.98, 0.8, 0.12]]) {
          spikes(zone, count, radius * share, { height, width: 0.17, life: seconds * 0.85, delay, turn: share * 5, spread: 0.12, color: 0x5c8a34 });
        }
        rocks(zone, 10, { speed: 3, lift: 5, size: 0.14, color: 0x6a5a48 });
        smoke(at({ x: zone.x, y: 0, z: zone.z }, 0.1), 6, 0x6f7a60, { radius, size: 1.2, push: 1.8, alpha: 0.3 });
        motes(at({ x: zone.x, y: 0, z: zone.z }, 0.3), 20, 0xb6ff8a, { radius, rise: 2.2, life: 1.3, tile: TILE.flame, size: 0.2, spin: 3 });
        ring(zone, radius, 0x8fe86a, { life: 0.5 });
        flash(at({ x: zone.x, y: 0, z: zone.z }, 1), 0x86e060, 1.1);
      },
      linger(zone, ability) {
        if (Math.random() < 0.35) motes(at(inCircle(zone, ability.radius), 0.2), 1, 0xb6ff8a, { radius: 0.2, rise: 1, tile: TILE.flame, size: 0.16, spin: 3 });
      },
    },
    warBanner: {
      begin(zone, ability) {
        const { radius, seconds } = ability;
        sigil(zone, radius, SIGIL.glory, 0xff9a4a, { appear: 0.5, life: seconds, spin: 0.18, grow: 1, alpha: 0.6, core: 0xffe6b8 });
        volume({ x: zone.x, z: zone.z, radius: radius * 0.5, end: radius * 0.99, height: 0.7, top: 1, twist: 0.4, spin: 0.5, rise: 0.8, coarseness: 6, thickness: 0.5, life: seconds, color: 0xffd8a0, deep: 0xd0601c, alpha: 0.4, additive: 0.85 });
        const spot = { x: zone.x, y: 0, z: zone.z };
        ring(spot, radius, 0xffc080, { life: 0.7 });
        rocks(spot, 8, { speed: 3, lift: 4, size: 0.14 });
        smoke(at(spot, 0.1), 6, 0x9d96b4, { size: 1.2, push: 2.4, alpha: 0.3 });
        flash(at(spot, 1.6), 0xffa860, 1.3);
        if (!ability.impact) return;
        // The hammer: a column of dawn that breaks the floor.
        pillar(spot, 0xffc860, { height: 12, width: 2.6, life: 1, alpha: 0.42 });
        volume({ x: spot.x, z: spot.z, radius: 1.5, end: 1.1, height: 9, top: 1.5, twist: 1.5, spin: 3, rise: -2.6, coarseness: 3, thickness: 0.6, life: 0.8, color: 0xffe09a, deep: 0xd86a10, alpha: 0.6, additive: 0.6 });
        burst(at(spot, 0.4), 2.3, 0xffd890, 0xd86a10, { life: 0.4, additive: 0.45, alpha: 0.7, thickness: 0.5 });
        shockwave(spot, radius * 1.2, 0xffe8b0, 0xe0801c, { height: 1.4, life: 0.5 });
        fissure(spot, radius * 0.8, { hot: 0xfff0c0, color: 0xffa030, life: 3 });
        sparks(at(spot, 0.6), 36, 0xffe0a0, { speed: 9, lift: 8, life: 0.8 });
        flash(at(spot, 1.6), 0xffd890, 1.6);
      },
      linger(zone, ability) {
        if (Math.random() < 0.6) motes(at(inCircle(zone, ability.radius), 0.2), 1, 0xffd090, { radius: 0.2, rise: 1.6, life: 1.4, tile: TILE.star, size: 0.2, spin: 2 });
      },
    },
    // The whirlwind that keeps going around the Knight.
    whirlwind: {
      begin(zone, ability) {
        const wind = { y: 0.15, follow: true, life: ability.spin.seconds, coarseness: 4, rise: 0.6 };
        volume({ ...wind, radius: ability.radius * 0.6, end: ability.radius * 0.95, height: 1.7, top: 1.2, twist: 2.2, spin: 13, thickness: 0.46, color: 0xffe6c4, deep: 0xc8763a, alpha: 0.5, additive: 0.7 });
        volume({ ...wind, radius: ability.radius * 0.3, end: ability.radius * 0.55, height: 2.5, top: 1.5, twist: 3.2, spin: 17, thickness: 0.4, color: 0xfff4e0, deep: 0xe59866, alpha: 0.42, additive: 0.8 });
      },
      linger(zone, ability) {
        const spot = inCircle(zone, ability.radius * 0.9);
        const turn = Math.atan2(spot.x - zone.x, spot.z - zone.z);
        sprite({
          tile: TILE.streak, facing: FACING.travel, x: spot.x, y: random(0.4, 1.8), z: spot.z, vx: Math.cos(turn) * 9, vy: 0.4, vz: -Math.sin(turn) * 9,
          life: 0.3, size: 0.13, end: 0.04, stretch: 6, color: 0xfff0d0, fade: 0xe59866,
        });
        if (Math.random() < 0.2) smoke(at(spot, 0.1), 1, 0x9a93a6, { size: 0.9, alpha: 0.26, push: 1.6 });
      },
    },
  };

  return {
    CHARGES,
    RELEASES,
    lines(look, context) {
      LINES[look]?.(context);
    },
    // The axe on its way back to the hand.
    lineBack(line, seconds) {
      axeFlight(line, seconds);
    },
    zone(look, zone, ability) {
      ZONES[look]?.begin(zone, ability);
    },
    linger(look, zone, ability) {
      ZONES[look]?.linger(zone, ability);
    },
    meteorFalling(position, seconds) {
      sigil(position, 1.7, SIGIL.fire, 0xff5a1c, { appear: seconds * 0.7, life: seconds + 0.15, spin: 1.4, grow: 1, core: 0xffe0a0, alpha: 0.8 });
      fall(position, seconds);
    },
    meteorLanded(position, radius) {
      burst(at(position, 0.6), radius * 0.95, 0xffc060, 0xb02a08, { life: 0.5, additive: 0.55 });
      shockwave(position, radius * 1.2, 0xffb060, 0xb02408, { height: 0.9 });
      flames(at(position, 0.1), 10, { radius: 0.9, rise: 3.4, size: 1 });
      sparks(at(position, 0.4), 16, 0xffb050, { speed: 6, lift: 6, fade: 0xe03408 });
      rocks(position, 6, { speed: 3.6, lift: 5, size: 0.15, color: 0x8a3a18, glow: 0.5 });
      scorch(position, radius * 0.7, { life: 3.4 });
      ring(position, radius, 0xff8a34, { life: 0.4 });
      flash(at(position, 1), 0xff7a24, 1.3);
    },
    aftershock(position, radius) {
      fissure(position, radius, { hot: 0xffe0a0, color: 0xff6a24, life: 2.4 });
      shockwave(position, radius * 1.1, 0xffb070, 0xa8240c, { height: 1.5, life: 0.45 });
      spikes(position, 9, radius * 0.6, { height: 1.2, width: 0.36, life: 0.8, color: 0xa08a86 });
      rocks(position, 18, { speed: radius * 1.8, lift: 7, size: 0.2, glow: 0.15 });
      smoke(at(position, 0.1), 9, 0x8d8696, { radius: 1, size: 1.6, push: radius * 1.4, alpha: 0.34 });
      flash(at(position, 1), 0xff8a3a, 1.4);
    },
    // A frozen enemy flying apart.
    iceBurst(position, radius) {
      burst(at(position, 0.9), radius * 0.7, 0xffffff, 0x3a94e8, { life: 0.4, rim: 1, thickness: 0.8, alpha: 0.8 });
      shockwave(position, radius * 1.1, 0xd8f4ff, 0x2f86e0, { height: 1, life: 0.45 });
      spikes(position, 11, radius * 0.55, { height: 1.1, width: 0.28, life: 0.9 });
      times(22, () => chunk({
        ...at(position, 0.9), vx: random(-7, 7), vy: random(2, 8), vz: random(-7, 7), life: random(0.6, 1.1), width: 0.16, height: 0.5,
        gravity: 13, spin: random(6, 16), leanX: random(-1, 1), leanZ: random(-1, 1), color: 0xb8ecff,
      }));
      ring(position, radius, 0x9be4ff);
      flash(at(position, 1), 0x9be4ff, 1.4);
    },
    wardBurst(position, radius) {
      volume({ form: FORM.dome, x: position.x, z: position.z, radius: 1, end: radius * 1.05, height: 0.7, life: 0.5, coarseness: 3, thickness: 0.8, rim: 1, color: 0xf0e4ff, deep: 0x7a40f0, alpha: 0.85 });
      shockwave(position, radius, 0xe4d0ff, 0x6a30e0, { height: 1.4 });
      times(18, () => chunk({
        ...at(position, 1), vx: random(-8, 8), vy: random(1, 6), vz: random(-8, 8), life: random(0.5, 0.9), width: 0.2, height: 0.42,
        gravity: 9, spin: random(6, 14), leanX: random(-1, 1), leanZ: random(-1, 1), glow: 1, color: 0xc9a6ff,
      }));
      for (const delay of [0, 0.12]) ring(position, radius, 0xb890ff, { delay });
      flash(at(position, 1), 0xa87cff, 1.7);
    },
    // Out of one place and into another, with a shattered mirror in between.
    blinked(from, to) {
      for (const [spot, delay] of [[from, 0], [to, 0.05]]) {
        decal({ design: SIGIL.mirror, x: spot.x, y: 1.1, z: spot.z, upright: true, turn: Math.PI / 4, spin: 3, reveal: REVEAL.whole, delay, life: 0.5, size: 0.8, end: 2.6, color: 0xa98aff, core: 0xffffff });
        volume({ x: spot.x, z: spot.z, delay, radius: 0.9, end: 0.25, height: 2.8, top: 0.8, twist: 4, spin: 14, rise: 2, coarseness: 3, thickness: 0.5, life: 0.5, color: 0xeadcff, deep: 0x5a2ce0, alpha: 0.85, additive: 0.85 });
        motes(at(spot, 0.4), 16, 0xd4bcff, { radius: 0.8, rise: 2.4, delay, tile: TILE.star, size: 0.26, spin: 4 });
      }
      streak({ x0: from.x, z0: from.z, x1: to.x, z1: to.z }, 0xb89aff, { life: 0.35, width: 0.6 });
      ring(to, 1.6, 0xb89aff);
      flash(at(to, 1), 0xa87cff, 1.2);
    },
    // About twenty times a second, for as long as a mirror image stands.
    shimmering(position) {
      if (Math.random() < 0.5) motes(at(position, 0.4), 1, 0xcdb4ff, { radius: 0.6, rise: 1.4, tile: TILE.star, size: 0.2, spin: 3 });
    },
    riposted(hero, enemy) {
      const turn = Math.atan2(enemy.x - hero.x, enemy.z - hero.z);
      decal({ design: SIGIL.shield, ...ahead(hero, turn, 0.9, 1.15), upright: true, turn, reveal: REVEAL.whole, life: 0.3, size: 0.9, end: 1.9, color: 0xffc04a, core: 0xffffff });
      sparks(at(enemy, 1.1), 12, 0xffd070, { speed: 6, lift: 3, yaw: turn, spread: 1.6 });
    },
    stoodFast(position) {
      underfoot(2, SIGIL.shield, 0xffc04a, { appear: 0.15, life: 1.6, core: 0xffffff });
      pillar(position, 0xffe0a0, { height: 9, width: 2.4, life: 1.2, alpha: 0.8 });
      volume({ form: FORM.dome, x: position.x, z: position.z, radius: 0.5, end: 4, height: 0.7, life: 0.6, coarseness: 3, thickness: 0.7, rim: 1, color: 0xfff6d8, deep: 0xe09a30, alpha: 0.8 });
      for (const delay of [0, 0.15, 0.3]) ring(position, 3.4, 0xffd070, { delay });
      flash(at(position, 1.2), 0xffd890, 2);
    },
    pierced(from, turn, length) {
      const to = ahead({ ...from, y: 0 }, turn, length, 0);
      streak({ x0: from.x, z0: from.z, x1: to.x, z1: to.z }, 0xffe6b0, { y: 1.1, life: 0.2, width: 0.34 });
      sparks(at({ ...from, y: 0 }, 1.1), 5, 0xffe0a0, { speed: 6, lift: 1, yaw: turn, spread: 0.5, life: 0.3 });
    },
    marked(position) {
      sigil(position, 1.15, SIGIL.arrows, 0xff5a4a, { appear: 0.18, life: 1.8, spin: 0.8, grow: 1, core: 0xffe0d0 });
      ring(position, 1.3, 0xff6a5a);
    },
    // Someone wading through frost or rubble.
    slowed(position) {
      if (Math.random() < 0.3) smoke(at(position, 0.1), 1, 0xa8c4e0, { size: 0.7, alpha: 0.3, rise: 0.3, push: 0.5 });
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
  };
}
