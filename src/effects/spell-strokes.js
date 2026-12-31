import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';

// The strokes every spell effect is painted with: rings, sparks, smoke, flames,
// spikes, circles on the floor, and balls and walls of force.

export const TAU = Math.PI * 2;
export const FLOOR = 0.2;
export const random = (min, max) => min + Math.random() * (max - min);

export const at = (position, y) => ({ x: position.x, y: position.y + y, z: position.z });
export const ahead = (position, yaw, distance, y = 1) => ({
  x: position.x + Math.sin(yaw) * distance, y: position.y + y, z: position.z + Math.cos(yaw) * distance,
});

// Points along a line on the floor, from its start to its end.
export function alongLine({ x0, z0, x1, z1 }, count, visit) {
  for (let index = 0; index < count; index += 1) {
    const share = count === 1 ? 1 : index / (count - 1);
    visit({ x: x0 + (x1 - x0) * share, y: 0, z: z0 + (z1 - z0) * share }, share, index);
  }
}
export const turnOf = ({ x0, z0, x1, z1 }) => Math.atan2(x1 - x0, z1 - z0);

// A random spot on the floor, no nearer to the middle than `inner`.
export function spotIn({ x, z }, radius, inner = 0) {
  const angle = random(0, TAU);
  const distance = inner + Math.sqrt(Math.random()) * (radius - inner);
  return { x: x + Math.sin(angle) * distance, y: 0, z: z + Math.cos(angle) * distance };
}

export function createStrokes({ sprite, chunk, decal, volume }) {
  // Reduced motion keeps the shape of every effect with fewer moving parts.
  let density = 1;
  const times = (count, run) => {
    const total = Math.max(1, Math.round(count * density));
    for (let index = 0; index < total; index += 1) run(index, total);
  };

  function ring({ x, z }, radius, color, { life = 0.5, delay = 0, from = 0.3, alpha = 0.9, tile = TILE.ring } = {}) {
    sprite({
      tile, facing: FACING.floor, x, y: FLOOR, z, life, delay, size: radius * 2 * from, end: radius * 2.3, color, alpha: alpha * 0.8,
    });
  }

  function floorGlow({ x, z }, radius, color, { life = 0.7, delay = 0, alpha = 0.34 } = {}) {
    sprite({
      tile: TILE.glow, facing: FACING.floor, x, y: FLOOR, z, life, delay, size: radius * 2.4, end: radius * 3, color, alpha,
    });
  }

  function flare({ x, y, z }, size, color, { tile = TILE.star, life = 0.24, delay = 0, turn = 0, spin = 0, alpha = 1 } = {}) {
    sprite({ tile, x, y, z, life, delay, size: size * 0.5, end: size, turn, spin, color, alpha });
  }

  // Bright streaks thrown outward that arc back to the floor.
  function sparks({ x, y, z }, count, color, {
    speed = 5, lift = 3, life = 0.5, size = 0.1, gravity = 12, fade = color, delay = 0, yaw = null, spread = TAU,
  } = {}) {
    times(count, () => {
      const angle = yaw === null ? random(0, TAU) : yaw + random(-spread / 2, spread / 2);
      const pace = random(0.4, 1) * speed;
      sprite({
        tile: TILE.streak, facing: FACING.travel, x, y, z, delay,
        vx: Math.sin(angle) * pace, vy: random(0.15, 1) * lift, vz: Math.cos(angle) * pace,
        life: random(0.6, 1.1) * life, size, end: size * 0.35, stretch: 4.5, gravity, drag: 1.2, color, fade,
      });
    });
  }

  // Slow motes that drift upward.
  function motes({ x, y, z }, count, color, {
    radius = 0.8, rise = 1.4, life = 1.1, size = 0.14, tile = TILE.glow, delay = 0, stagger = 0.35, fade = color, spin = 0, inward = 0,
  } = {}) {
    times(count, () => {
      const angle = random(0, TAU);
      const distance = Math.sqrt(Math.random()) * radius;
      sprite({
        tile, x: x + Math.sin(angle) * distance, y: y + random(-0.1, 0.35), z: z + Math.cos(angle) * distance,
        vx: -Math.sin(angle) * inward, vy: random(0.6, 1.2) * rise, vz: -Math.cos(angle) * inward,
        delay: delay + random(0, stagger), life: random(0.6, 1.1) * life, size: random(0.7, 1.3) * size, end: size * 0.3,
        color, fade, spin,
      });
    });
  }

  function smoke({ x, y, z }, count, color, { radius = 0.8, rise = 0.9, life = 1.1, size = 0.9, alpha = 0.42, delay = 0, push = 1.2 } = {}) {
    times(count, () => {
      const angle = random(0, TAU);
      sprite({
        tile: TILE.smoke, x: x + Math.sin(angle) * radius * 0.4, y: y + random(0, 0.3), z: z + Math.cos(angle) * radius * 0.4,
        vx: Math.sin(angle) * push, vy: random(0.5, 1) * rise, vz: Math.cos(angle) * push, drag: 2.4,
        delay: delay + random(0, 0.08), life: random(0.7, 1.15) * life, size: size * 0.5, end: size * random(1.2, 1.7),
        turn: random(0, TAU), spin: random(-0.8, 0.8), color, alpha, additive: 0,
      });
    });
  }

  function flames({ x, y, z }, count, { radius = 0.6, rise = 2.2, life = 0.55, size = 0.8, delay = 0, color = 0xff8a2a, fade = 0xb81f06 } = {}) {
    times(count, () => {
      const angle = random(0, TAU);
      const distance = Math.sqrt(Math.random()) * radius;
      sprite({
        tile: Math.random() < 0.2 ? TILE.flame : TILE.blast,
        x: x + Math.sin(angle) * distance, y: y + random(0, 0.3), z: z + Math.cos(angle) * distance,
        vx: Math.sin(angle) * 0.4, vy: random(0.5, 1) * rise, vz: Math.cos(angle) * 0.4,
        delay: delay + random(0, 0.12), life: random(0.7, 1.2) * life, size: size * 0.7, end: size * random(0.9, 1.3),
        turn: random(-0.5, 0.5), spin: random(-1.6, 1.6), color, fade, alpha: 0.9, additive: 0.9,
      });
    });
  }

  function rocks({ x, z }, count, { speed = 3.2, lift = 4.5, size = 0.2, color = 0x9d96b4, glow = 0, y = 0.3 } = {}) {
    times(count, () => {
      const angle = random(0, TAU);
      const pace = random(0.4, 1) * speed;
      const width = random(0.6, 1.4) * size;
      chunk({
        x, y, z, vx: Math.sin(angle) * pace, vy: random(0.5, 1) * lift, vz: Math.cos(angle) * pace,
        life: random(0.7, 1.1), width, height: width * random(1.1, 1.8), gravity: 13, spin: random(5, 13),
        leanX: random(-1, 1), leanZ: random(-1, 1), glow, color,
      });
    });
  }

  // Crystals bursting out of the floor, leaning away from the middle.
  function spikes({ x, z }, count, radius, { height = 1.1, width = 0.24, life = 0.9, color = 0x9fe2ff, spread = 0.18, delay = 0, turn = 0 } = {}) {
    times(count, (index, total) => {
      const angle = turn + (index / total) * TAU + random(-0.12, 0.12);
      const distance = radius * random(1 - spread, 1 + spread);
      chunk({
        x: x + Math.sin(angle) * distance, y: 0.12, z: z + Math.cos(angle) * distance, delay,
        life: life * random(0.85, 1.1), width: width * random(0.7, 1.3), height: height * random(0.65, 1.2),
        leanX: Math.cos(angle), leanZ: -Math.sin(angle), lean: random(0.2, 0.5), color,
      });
    });
  }

  // A beam rising from the floor: a soft column around a bright core.
  function pillar({ x, z }, color, { height = 5, width = 1.3, life = 0.9, alpha = 0.7, delay = 0 } = {}) {
    const beam = { facing: FACING.upright, x, y: 0.1, z, life, delay, color };
    sprite({ ...beam, tile: TILE.glow, y: -height * 0.35, size: width * 1.5, end: width * 1.9, stretch: (height / width) * 0.75, alpha: alpha * 0.7 });
    // Turned upside down, so the bright end stands on the floor.
    sprite({ ...beam, tile: TILE.streak, size: width * 1.2, end: width * 1.5, stretch: (-height / width) * 0.75, alpha });
  }

  function scorch({ x, z }, radius, { life = 5, color = 0x0a0508, alpha = 0.75 } = {}) {
    sprite({
      tile: TILE.smoke, facing: FACING.floor, x, y: FLOOR - 0.01, z, life, size: radius * 2.2, end: radius * 2.5, turn: random(0, TAU), color, alpha, additive: 0,
    });
  }

  // A design drawn in light on the ground.
  function sigil({ x, z }, radius, design, color, { grow = 1.08, ...look } = {}) {
    decal({ design, x, z, y: FLOOR + 0.02, size: radius * 2, end: radius * 2 * grow, color, ...look });
  }

  // The same, under the hero's feet wherever they go.
  function underfoot(radius, design, color, look = {}) {
    sigil({ x: 0, z: 0 }, radius, design, color, { grow: 1, follow: true, ...look });
  }

  // The floor breaking open, still hot inside.
  function fissure(spot, radius, { hot = 0xffd080, color = 0xff6a24, life = 2.4 } = {}) {
    const turn = random(0, TAU);
    sigil(spot, radius, SIGIL.cracks, 0x08040a, { reveal: REVEAL.spread, appear: 0.12, life: life * 1.5, turn, grow: 1, additive: 0, alpha: 0.85, core: 0x08040a });
    sigil(spot, radius, SIGIL.cracks, color, { reveal: REVEAL.spread, appear: 0.12, life, turn, grow: 1, core: hot });
  }

  // A wall of force racing outward.
  function shockwave({ x, z }, radius, color, deep, { height = 0.9, life = 0.42, delay = 0, alpha = 0.8, additive = 0.85 } = {}) {
    volume({
      x, z, radius: radius * 0.25, end: radius * 1.05, height, top: 1.1, life, delay, spin: 2, rise: 0.4, coarseness: 5, thickness: 0.72,
      color, deep, alpha, additive,
    });
  }

  // A ball of churning fire, frost, or light.
  function burst({ x, y, z }, radius, color, deep, { life = 0.5, from = 0.3, delay = 0, additive = 0.75, thickness = 0.85, rise = 0.7, coarseness = 2, rim = 0, alpha = 1, vy = 0 } = {}) {
    volume({ form: FORM.sphere, x, y, z, vy, radius: radius * from, end: radius, height: 1, life, delay, spin: 1.4, rise, coarseness, thickness, rim, color, deep, alpha, additive });
  }

  // A blade of light lying along a line.
  function streak(line, color, { y = 0.9, life = 0.28, width = 0.5, alpha = 1, delay = 0 } = {}) {
    const turn = turnOf(line);
    const length = Math.hypot(line.x1 - line.x0, line.z1 - line.z0);
    sprite({
      tile: TILE.streak, facing: FACING.travel, x: (line.x0 + line.x1) / 2, y, z: (line.z0 + line.z1) / 2,
      vx: Math.sin(turn) * 0.02, vz: Math.cos(turn) * 0.02, life, delay, size: width, end: width * 0.3, stretch: length / width, color, alpha,
    });
  }

  // One stroke of a blade through the air in front of the hero, from one side or the other.
  function slash(hero, yaw, { size = 3.2, color, fade, side = 1, distance = 1.25, delay = 0, life = 0.2 }) {
    sprite({
      tile: TILE.crescent, facing: FACING.floor, ...ahead(hero, yaw, distance, 1.05), delay, life, size: size * 0.62, end: size, turn: yaw + Math.PI / 2 - side * 0.5, spin: side * 5, color, fade, alpha: 0.95,
    });
  }

  // Energy gathering in a hand before an ability goes off.
  function gather(hand, windup, color, { tile = TILE.glow, count = 12, reach = 1.1 } = {}) {
    times(count, () => {
      const angle = random(0, TAU);
      const slope = random(-0.7, 0.9);
      const seconds = windup * random(0.5, 0.95);
      const dx = Math.sin(angle) * reach;
      const dz = Math.cos(angle) * reach;
      sprite({
        tile, x: hand.x + dx, y: hand.y + slope, z: hand.z + dz,
        vx: -dx / seconds, vy: -slope / seconds, vz: -dz / seconds,
        delay: random(0, windup * 0.3), life: seconds, size: 0.2, end: 0.06, spin: 5, color,
      });
    });
    sprite({ tile: TILE.glow, ...hand, life: windup * 1.15, size: 0.2, end: 0.85, color });
    sprite({ tile: TILE.burst, ...hand, life: windup * 1.15, size: 0.15, end: 0.7, spin: 4, color });
  }

  // One arrow or bolt dropping out of the sky at a slant, to stay in the floor.
  function fallingArrow({ x, z }, { seconds = 0.26, size = 1, color = 0xfff0d0, fade = 0xffd080, delay = 0 } = {}) {
    const lean = { x: -0.9 * size, z: -1.1 * size };
    sprite({
      tile: TILE.streak, facing: FACING.travel, x: x + lean.x * 1.6, y: 7.2, z: z + lean.z * 1.6, vx: (-lean.x * 1.6) / seconds, vy: -7 / seconds, vz: (-lean.z * 1.6) / seconds,
      delay, life: seconds, size: 0.22 * size, end: 0.2 * size, stretch: 7, color, fade,
    });
    chunk({ x, y: 0.12, z, delay: delay + seconds, life: random(0.8, 1.3), width: 0.07 * size, height: 0.85 * size, leanX: lean.x, leanZ: lean.z, lean: 0.24, glow: 0.35, color: 0xe8d2a4 });
  }

  // Pieces of something that broke, thrown every way and tumbling.
  function shards({ x, y, z }, count, { out, up, life, width, height, gravity, spin, color }) {
    times(count, () => chunk({
      x, y, z, vx: random(-out, out), vy: random(...up), vz: random(-out, out), life: random(...life), width, height,
      gravity, spin: random(...spin), leanX: random(-1, 1), leanZ: random(-1, 1), color,
    }));
  }

  return {
    times,
    fallingArrow,
    shards,
    ring,
    floorGlow,
    flare,
    sparks,
    motes,
    smoke,
    flames,
    rocks,
    spikes,
    pillar,
    scorch,
    sigil,
    underfoot,
    fissure,
    shockwave,
    burst,
    gather,
    streak,
    slash,
    setDensity(value) {
      density = value;
    },
  };
}
