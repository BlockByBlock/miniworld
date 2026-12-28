import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';

// What every ability looks like. Each effect is a short script of sprites,
// chunks, ground sigils, and volumes; nothing here affects a fight.
//
// Looks are keyed by an ability's `icon`, which is already unique per ability.

const TAU = Math.PI * 2;
const FLOOR = 0.2;
const random = (min, max) => min + Math.random() * (max - min);

// `flash(position, color, strength)` lights the room for a moment.
export function createSpellShow({ sprite, chunk, decal, volume }, { flash }) {
  // Reduced motion keeps the shape of every effect with fewer moving parts.
  let density = 1;
  const times = (count, run) => {
    const total = Math.max(1, Math.round(count * density));
    for (let index = 0; index < total; index += 1) run(index, total);
  };

  // --- Building blocks -----------------------------------------------------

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

  function rune({ x, z }, radius, color, { life = 0.9, delay = 0, spin = 1.6, alpha = 1 } = {}) {
    sprite({
      tile: TILE.rune, facing: FACING.floor, x, y: FLOOR + 0.01, z, life, delay, size: radius * 1.5, end: radius * 2.4, spin, color, alpha,
    });
    sprite({
      tile: TILE.rune, facing: FACING.floor, x, y: FLOOR + 0.01, z, life, delay, size: radius * 1.1, end: radius * 1.6, turn: 0.63, spin: -spin * 1.4, color, alpha: alpha * 0.8,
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

  const at = (position, y) => ({ x: position.x, y: position.y + y, z: position.z });
  const ahead = (position, yaw, distance, y = 1) => ({
    x: position.x + Math.sin(yaw) * distance, y: position.y + y, z: position.z + Math.cos(yaw) * distance,
  });

  // --- Wind-ups: energy gathering before the ability goes off --------------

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

  const CHARGES = {
    bash: (hero, hand, windup) => gather(hand, windup, 0xffd060, { count: 7 }),
    skullcrack: (hero, hand, windup) => gather(hand, windup, 0xff7a34, { count: 9, tile: TILE.flame }),
    bloodthirst: (hero, hand, windup) => underfoot(2, SIGIL.blood, 0xff2034, { appear: windup, life: windup + 0.9, core: 0xffa090, spin: -0.6 }),
    frenzy: (hero, hand, windup) => gather(at(hero, 1), windup, 0xff4a24, { count: 14, reach: 1.6, tile: TILE.flame }),
    fire: (hero, hand, windup) => {
      gather(hand, windup, 0xff8a2c, { tile: TILE.flame });
      underfoot(1.05, SIGIL.fire, 0xff6a1c, { appear: windup * 0.8, life: windup + 0.35, spin: 1, alpha: 0.8, core: 0xffe0a0 });
    },
    freeze: (hero, hand, windup) => {
      gather(hand, windup, 0x8edcff, { tile: TILE.star, count: 14 });
      underfoot(1.15, SIGIL.frost, 0x5fc4ff, { appear: windup * 0.8, life: windup + 0.4, spin: -0.8, alpha: 0.85, core: 0xeafaff });
    },
    heal: (hero, hand, windup) => {
      underfoot(1.7, SIGIL.life, 0x4fe88c, { appear: windup, life: windup + 1.3, spin: 0.5, core: 0xeaffd8 });
      gather(at(hero, 1.1), windup, 0xa9ffc4, { count: 10 });
    },
    ward: (hero, hand, windup) => {
      underfoot(1.55, SIGIL.ward, 0xa07aff, { appear: windup, life: windup + 0.3, spin: 0.35, core: 0xffffff });
      gather(at(hero, 1.1), windup, 0xcfaeff, { count: 10, reach: 1.4 });
    },
    glacialNova: (hero, hand, windup) => underfoot(1.8, SIGIL.frost, 0x5fc4ff, { appear: windup, life: windup + 0.2, core: 0xffffff }),
    pack: (hero, hand, windup) => {
      // The wolf's head is solid, so it must stay dim enough to be recognised.
      underfoot(3, SIGIL.pack, 0x2fc47e, { appear: windup * 1.1, life: windup + 1.5, core: 0x8ff0bc, alpha: 0.6 });
      gather(at(hero, 0.6), windup, 0x7dffc0, { count: 14, reach: 2.4 });
    },
    // The meteor falls while the hero chants, so it lands as the spell goes off.
    pyroclasm: (hero, hand, windup, target) => {
      gather(hand, windup, 0xff6a1f, { tile: TILE.flame, count: 8 });
      underfoot(1.2, SIGIL.fire, 0xff5a1c, { appear: windup * 0.7, life: windup + 0.5, spin: 1.4, alpha: 0.8, core: 0xffe0a0 });
      if (!target) return;
      sigil(target, 3.1, SIGIL.fire, 0xff4a10, { appear: windup * 0.85, life: windup + 0.3, spin: 0.7, grow: 1, core: 0xfff0b0 });
      floorGlow(target, 2, 0xff4a10, { life: windup + 0.3, alpha: 0.4 });
      const drop = { x: -4.2, y: 9.5, z: -4.6 };
      const fall = windup * 1.02;
      const speed = { vx: -drop.x / fall, vy: -drop.y / fall, vz: -drop.z / fall };
      const start = { x: target.x + drop.x, y: target.y + 0.5 + drop.y, z: target.z + drop.z };
      const falling = { form: FORM.sphere, ...start, ...speed, life: fall * 1.5, delay: 0, spin: 7 };
      // Burning rock, the fire around it, and the glow around that.
      volume({ ...falling, radius: 0.72, coarseness: 1, thickness: 1, rise: 0.2, color: 0xffa030, deep: 0x2a0a06, additive: 0 });
      volume({ ...falling, radius: 1.1, height: 1.15, coarseness: 2, thickness: 0.62, rise: -2.2, color: 0xffb040, deep: 0xd02c06, additive: 0.85 });
      volume({ ...falling, radius: 1.7, coarseness: 1, thickness: 0.9, rim: 0, rise: -1, color: 0xff6a1a, deep: 0xa01c04, alpha: 0.4 });
      times(34, (index, total) => {
        const along = index / total;
        sprite({
          tile: TILE.blast,
          x: start.x - drop.x * along + random(-0.3, 0.3), y: start.y - drop.y * along + random(-0.3, 0.3), z: start.z - drop.z * along + random(-0.3, 0.3),
          vy: 0.9, delay: fall * along, life: random(0.35, 0.7), size: 1.7, end: 0.5, turn: random(0, TAU), spin: random(-3, 3), color: 0xff8a2a, fade: 0x8a1405, alpha: 0.85, additive: 0.7,
        });
      });
    },
  };

  // --- The moment each ability goes off -------------------------------------

  const RELEASES = {
    sword({ hero, yaw, color }) {
      sparks(ahead(hero, yaw, 1.5), 7, color, { speed: 4.6, lift: 1.8, life: 0.32, yaw, spread: 1.6 });
    },
    bash({ hero, yaw }) {
      const front = ahead(hero, yaw, 1.35, 1.15);
      // A shield of light slams forward, with two echoes behind it.
      times(3, (index) => {
        const reach = ahead(hero, yaw, 0.95 + index * 0.55, 1.2);
        decal({
          design: SIGIL.glory, ...reach, upright: true, turn: yaw, spin: 1.4, reveal: REVEAL.whole, delay: index * 0.045,
          life: 0.55 - index * 0.08, size: 1.5, end: 2.9 + index * 0.35, color: 0xffb22e, core: 0xfff6d0, alpha: 1 - index * 0.28,
        });
      });
      flare(front, 3.2, 0xffd070, { tile: TILE.burst, life: 0.26 });
      shockwave(front, 2.4, 0xffe09a, 0xc07818, { height: 0.8 });
      fissure(front, 1.5, { hot: 0xfff0c0, color: 0xffa030, life: 1.3 });
      ring(front, 2.3, 0xffb83a, { life: 0.45 });
      sparks(front, 26, 0xffcf60, { speed: 8.5, lift: 4, yaw, spread: 2.4, size: 0.13 });
      rocks(front, 9, { speed: 4 });
      smoke({ ...front, y: 0.2 }, 6, 0x9d96b4, { size: 1.1, alpha: 0.3, push: 2.4 });
      flash(front, 0xffc65a, 1.1);
    },
    whirlwind({ hero, ability, color }) {
      const { radius } = ability;
      const wind = { y: 0.15, follow: true, life: 0.62, coarseness: 4, rise: 0.5 };
      volume({ ...wind, radius: radius * 0.5, end: radius * 0.98, height: 1.9, top: 1.22, twist: 2.4, spin: 17, thickness: 0.5, color: 0xffe6c4, deep: 0xc8763a, alpha: 0.62, additive: 0.7 });
      volume({ ...wind, radius: radius * 0.25, end: radius * 0.62, height: 2.7, top: 1.5, twist: 3.4, spin: 21, thickness: 0.42, delay: 0.04, color: 0xfff4e0, deep: 0xe59866, alpha: 0.5, additive: 0.8 });
      sprite({ tile: TILE.swirl, facing: FACING.floor, x: hero.x, y: FLOOR, z: hero.z, life: 0.5, size: radius * 1.3, end: radius * 2.2, spin: -15, color: 0xf0a870, fade: color, alpha: 0.55 });
      ring(hero, radius, color, { life: 0.45, alpha: 0.7 });
      times(26, () => {
        const angle = random(0, TAU);
        const x = hero.x + Math.sin(angle) * radius * 0.55;
        const z = hero.z + Math.cos(angle) * radius * 0.55;
        sprite({
          tile: TILE.streak, facing: FACING.travel, x, y: random(0.4, 1.9), z, vx: Math.cos(angle) * 9 + Math.sin(angle) * 3, vy: random(0, 1.8), vz: -Math.sin(angle) * 9 + Math.cos(angle) * 3,
          life: random(0.25, 0.5), size: 0.13, end: 0.04, stretch: 6, drag: 2.5, color: 0xfff0d0, fade: color,
        });
      });
      smoke(at(hero, 0.1), 9, 0x9a93a6, { radius: radius * 0.8, size: 1.3, push: 4, alpha: 0.3 });
      rocks(hero, 8, { speed: 5, lift: 5, size: 0.13 });
      flash(at(hero, 1), color, 0.9);
    },
    axe({ hero, yaw }) {
      const front = ahead(hero, yaw, 1.6, 0.3);
      shockwave(front, 1.7, 0xffa050, 0xa01c0c, { height: 0.55, life: 0.32, alpha: 0.6 });
      sparks(front, 16, 0xff9a48, { speed: 7, lift: 4, yaw, spread: 2.3, fade: 0xb81c0c, size: 0.12 });
      sigil(front, 1.2, SIGIL.cracks, 0xff5a20, { reveal: REVEAL.spread, appear: 0.08, life: 0.8, turn: random(0, TAU), grow: 1, core: 0xffc080, alpha: 0.8 });
      smoke({ ...front, y: 0.1 }, 4, 0x9d96b4, { size: 1, alpha: 0.26, push: 2 });
      rocks(front, 5, { speed: 3, lift: 4, size: 0.16 });
    },
    skullcrack({ hero, yaw, target, ability }) {
      const hit = target ?? ahead(hero, yaw, 1.3);
      const leap = Boolean(ability.splash);
      const size = leap ? ability.splash.radius : 2.1;
      flare(at(hit, 1.3), leap ? 4.5 : 3.6, 0xff9a3c, { tile: TILE.burst, life: 0.3 });
      fissure(hit, size * 1.15, { hot: 0xffe0a0, color: 0xff5a1c, life: 2.2 });
      shockwave(hit, size * 1.15, 0xffb060, 0xa8240c, { height: 1.2 });
      shockwave(hit, size * 0.7, 0xffe0b0, 0xe05a18, { height: 1.8, life: 0.34, alpha: 0.4 });
      ring(hit, size, 0xff7a2c, { life: 0.45 });
      floorGlow(hit, size * 0.7, 0xe04a18, { life: 0.8 });
      rocks(hit, leap ? 26 : 16, { speed: size * 1.9, lift: 6.5, size: 0.22 });
      smoke(at(hit, 0.1), leap ? 11 : 7, 0x9d96b4, { size: 1.4, push: size * 1.6, alpha: 0.32 });
      sparks(at(hit, 1), 24, 0xffa850, { speed: 7.5, lift: 5, size: 0.13, fade: 0xc02c0c });
      if (leap) scorch(hit, size * 0.7, { life: 3, alpha: 0.5 });
      flash(at(hit, 1), 0xff8a3a, leap ? 1.7 : 1.2);
    },
    // Everything is pulled inward: the ability feeds the hero.
    bloodthirst({ hero }) {
      const pull = { follow: true, life: 0.85, coarseness: 3, rise: 0.8 };
      volume({ ...pull, radius: 3, end: 0.75, height: 1.6, top: 0.5, twist: 3.4, spin: -11, thickness: 0.55, color: 0xff3848, deep: 0x5a0210, alpha: 0.85, additive: 0.6 });
      volume({ ...pull, radius: 1.9, end: 0.5, height: 3, top: 0.7, twist: 4.6, spin: -14, thickness: 0.48, delay: 0.12, color: 0xff6a60, deep: 0x8a0418, alpha: 0.8, additive: 0.75 });
      times(34, () => {
        const angle = random(0, TAU);
        const seconds = random(0.4, 0.75);
        const reach = random(1.8, 3);
        sprite({
          tile: TILE.streak, facing: FACING.travel, x: hero.x + Math.sin(angle) * reach, y: 0.3, z: hero.z + Math.cos(angle) * reach,
          vx: -Math.sin(angle) * (reach / seconds), vy: 1 / seconds, vz: -Math.cos(angle) * (reach / seconds),
          life: seconds, size: 0.2, end: 0.08, stretch: 4, color: 0xff3a48, fade: 0xb00a20,
        });
      });
      pillar(hero, 0xe01830, { height: 5, width: 1.9, life: 0.8, delay: 0.3 });
      ring(hero, 2.2, 0xff3a48, { life: 0.5, delay: 0.4 });
      flash(at(hero, 1), 0xff2038, 1.3);
    },
    frenzy({ hero, ability }) {
      // The roar, then a cloak of flame for as long as the rage lasts.
      for (const [radius, delay] of [[4.2, 0], [3, 0.12]]) {
        volume({ form: FORM.dome, x: hero.x, z: hero.z, radius: radius * 0.2, end: radius, height: 0.8, life: 0.5, delay, spin: 3, coarseness: 3, thickness: 0.7, rim: 1, color: 0xff7a40, deep: 0xb01808, alpha: 0.6 });
      }
      volume({ follow: true, radius: 0.5, end: 0.72, height: 2.5, top: 0.3, bulge: 0.22, twist: 1.2, spin: 2.6, rise: 1.5, coarseness: 2, thickness: 0.5, life: ability.seconds, color: 0xff9a30, deep: 0xc81c08, alpha: 0.72, additive: 0.85 });
      underfoot(1.3, SIGIL.blood, 0xff3a20, { appear: 0.3, life: ability.seconds, spin: 1.1, alpha: 0.7, core: 0xffb080 });
      fissure(hero, 2.4, { hot: 0xffc080, color: 0xff3a18, life: 2.6 });
      flames(at(hero, 0.1), 30, { radius: 1.1, rise: 4.8, size: 1.35, life: 0.8, color: 0xff4a24, fade: 0x90081c });
      ring(hero, 3.4, 0xff3d2a, { life: 0.5 });
      sprite({ tile: TILE.arcs, x: hero.x, y: 1.3, z: hero.z, life: 0.4, size: 2.6, end: 4.4, color: 0xff5a40 });
      pillar(hero, 0xff3418, { height: 6, width: 2.2, life: 0.7 });
      sparks(at(hero, 0.8), 34, 0xff7a3c, { speed: 6.5, lift: 8, life: 0.8, fade: 0xa00818, size: 0.13 });
      rocks(hero, 10, { speed: 3.6, lift: 6 });
      flash(at(hero, 1), 0xff3a20, 1.8);
    },
    pack({ hero }) {
      // The howl spreads out in rings.
      times(3, (index) => volume({
        form: FORM.dome, x: hero.x, z: hero.z, radius: 0.6, end: 5.4, height: 0.42, life: 0.8, delay: index * 0.16, coarseness: 2, thickness: 0.62, rim: 1,
        color: 0x9dffd0, deep: 0x1f9a68, alpha: 0.5 - index * 0.1,
      }));
      for (const delay of [0, 0.16, 0.32]) ring(hero, 4.4, 0x7dffc0, { life: 0.7, delay, alpha: 0.6 });
      motes(at(hero, 0.2), 24, 0x9dffce, { radius: 2.8, rise: 2.2, life: 1.2 });
      smoke(at(hero, 0.1), 7, 0x3fbf88, { radius: 2.2, size: 1.8, rise: 0.4, push: 3.4, alpha: 0.2 });
      flash(at(hero, 1), 0x63e6a4, 1.1);
    },
    pyroclasm({ target, ability }) {
      const { radius } = ability;
      const core = at(target, 0.7);
      flash(at(target, 1.2), 0xff7a24, 2.4);
      flare(core, 6.5, 0xffd090, { tile: TILE.flare, life: 0.16 });
      burst(core, radius * 0.72, 0xffd880, 0xf05a10, { life: 0.42, additive: 0.8, thickness: 1 });
      burst(at(target, 0.9), radius * 1.02, 0xff9430, 0x8a1604, { life: 0.85, from: 0.35, additive: 0.35, thickness: 0.8, vy: 0.9, rise: 1.1 });
      shockwave(target, radius * 1.5, 0xffc070, 0xc02c08, { height: 1.3, life: 0.5 });
      // A ring of fire that keeps burning, and the column it feeds.
      volume({ x: target.x, z: target.z, radius: radius * 0.6, end: radius * 0.92, height: 1.9, top: 0.86, twist: 0.6, spin: 0.9, rise: 1.9, coarseness: 5, thickness: 0.5, life: 1.7, delay: 0.1, color: 0xffb040, deep: 0xb81e04, alpha: 0.9, additive: 0.75 });
      volume({ x: target.x, z: target.z, radius: 0.5, end: 1, height: 6.5, top: 1.5, bulge: -0.25, twist: 3.2, spin: 5, rise: 2.4, coarseness: 3, thickness: 0.52, life: 0.95, delay: 0.06, color: 0xffa838, deep: 0x9a1804, alpha: 0.9, additive: 0.7 });
      ring(target, radius * 1.15, 0xffa040, { life: 0.4 });
      floorGlow(target, radius, 0xff4a10, { life: 1.6, alpha: 0.4 });
      sigil(target, radius * 1.15, SIGIL.scorch, 0x0a0406, { reveal: REVEAL.spread, appear: 0.1, life: 7, turn: random(0, TAU), grow: 1, additive: 0, alpha: 0.85, core: 0x0a0406 });
      fissure(target, radius * 1.05, { hot: 0xffe08a, color: 0xff5a14, life: 4.2 });
      sparks(core, 38, 0xffc060, { speed: 8.5, lift: 9, life: 0.95, size: 0.12, fade: 0xe03408 });
      rocks(target, 16, { speed: 5.5, lift: 7.5, size: 0.19, color: 0x8a3a18, glow: 0.5 });
      smoke(at(target, 0.9), 8, 0x2a2128, { radius: 1.8, size: 2.2, rise: 2.4, life: 1.9, alpha: 0.5, delay: 0.3, push: 1.6 });
      motes(at(target, 0.3), 16, 0xffa040, { radius: radius * 0.9, rise: 2.4, life: 2, size: 0.1, stagger: 1.4, fade: 0xc02808 });
    },
    glacialNova({ hero, ability }) {
      const { radius } = ability;
      flash(at(hero, 1), 0x7fd8ff, 1.8);
      flare(at(hero, 1.1), 4.5, 0xa8e2ff, { life: 0.22 });
      // The floor freezes over, and stays frozen for a while.
      sigil(hero, radius * 1.02, SIGIL.rime, 0x9fe0ff, { reveal: REVEAL.spread, appear: 0.32, life: 4.5, turn: random(0, TAU), grow: 1, additive: 0.3, core: 0xc8ecff, alpha: 0.75 });
      sigil(hero, radius * 0.6, SIGIL.frost, 0x3f9cf0, { appear: 0.2, life: 1.3, spin: 0.5, core: 0x8fd0ff, alpha: 0.35 });
      shockwave(hero, radius * 1.05, 0xb8eaff, 0x2f86e0, { height: 1.5, life: 0.55, alpha: 0.6 });
      shockwave(hero, radius * 0.75, 0x9fdcff, 0x1f5fd0, { height: 2.5, life: 0.4, alpha: 0.3 });
      volume({ form: FORM.dome, x: hero.x, z: hero.z, radius: 0.6, end: radius * 0.98, height: 0.55, life: 0.6, coarseness: 3, thickness: 0.75, rim: 1, color: 0xc8f2ff, deep: 0x2a74e0, alpha: 0.4 });
      ring(hero, radius, 0x7fd4ff, { life: 0.5 });
      floorGlow(hero, radius * 0.75, 0x1f74e0, { life: 1.5, alpha: 0.22 });
      // Three waves of ice racing outward.
      spikes(hero, 7, radius * 0.34, { height: 0.9, width: 0.3, life: 0.8, delay: 0.02 });
      spikes(hero, 12, radius * 0.63, { height: 1.3, width: 0.36, life: 1.05, delay: 0.09, turn: 0.3 });
      spikes(hero, 18, radius * 0.94, { height: 1.75, width: 0.44, life: 1.3, delay: 0.16, turn: 0.1, color: 0x7fccff });
      smoke(at(hero, 0.1), 12, 0x8fc4ee, { radius: 2, size: 1.7, rise: 0.4, push: 7.5, alpha: 0.16, life: 1.3 });
      motes(at(hero, 0.6), 30, 0xe2f7ff, { radius, rise: 0.9, tile: TILE.star, size: 0.24, life: 1.8, spin: 2, stagger: 0.9 });
    },
    heal({ hero }) {
      const climb = { follow: true, life: 1.25, coarseness: 2, rise: 1.1, twist: 5, additive: 0.9 };
      volume({ ...climb, radius: 1.05, end: 0.85, height: 3.6, top: 0.7, spin: 3.4, thickness: 0.42, color: 0xb0ffc0, deep: 0x1f9a50, alpha: 0.75 });
      volume({ ...climb, radius: 0.7, end: 0.6, height: 4.6, top: 0.9, spin: -4, thickness: 0.36, delay: 0.1, color: 0xf0ffd0, deep: 0x4fd070, alpha: 0.6 });
      pillar(hero, 0x3fe07c, { height: 6, width: 2.2, life: 1.2, alpha: 0.7 });
      ring(hero, 2.4, 0x5cf094, { life: 0.7 });
      floorGlow(hero, 1.5, 0x4fd483, { life: 1.1 });
      // Petals carried up around the hero.
      times(16, (index, total) => {
        const angle = (index / total) * TAU;
        sprite({
          tile: TILE.flame, x: hero.x + Math.sin(angle) * 1.1, y: 0.3, z: hero.z + Math.cos(angle) * 1.1,
          vx: Math.cos(angle) * 1.5, vy: random(1.2, 2.4), vz: -Math.sin(angle) * 1.5, delay: random(0, 0.4), life: random(0.9, 1.4),
          size: 0.3, end: 0.14, turn: random(0, TAU), spin: random(2, 5), color: 0xd8ffc0, fade: 0x58d080, alpha: 1.4, additive: 0.4,
        });
      });
      motes(at(hero, 0.2), 28, 0x8dffb0, { radius: 1.2, rise: 2.6, life: 1.2, tile: TILE.star, size: 0.3 });
      flash(at(hero, 1), 0x4fe88c, 1.3);
    },
    ward({ hero }) {
      volume({ form: FORM.dome, x: hero.x, z: hero.z, radius: 0.4, end: 2.3, height: 0.8, life: 0.45, coarseness: 3, thickness: 0.7, rim: 1, color: 0xe0ccff, deep: 0x6a3ce0, alpha: 0.6 });
      ring(hero, 2, 0xc39cff, { life: 0.5 });
      motes(at(hero, 0.3), 16, 0xd9c2ff, { radius: 1.1, rise: 2 });
      flash(at(hero, 1), 0xa87cff, 0.9);
    },
    fire({ hero, yaw }) {
      const muzzle = ahead(hero, yaw, 0.75, 1.15);
      flare(muzzle, 1.7, 0xffb050, { tile: TILE.burst });
      burst(muzzle, 0.5, 0xffd080, 0xe04a10, { life: 0.2, coarseness: 1 });
    },
    freeze({ hero, yaw }) {
      const muzzle = ahead(hero, yaw, 0.75, 1.15);
      flare(muzzle, 1.8, 0xa9e6ff);
      decal({ design: SIGIL.frost, ...muzzle, upright: true, turn: yaw, spin: 2, reveal: REVEAL.whole, life: 0.3, size: 0.6, end: 1.6, color: 0x5fc4ff, core: 0xffffff });
    },
    crossbow({ hero, yaw }) {
      const front = ahead(hero, yaw, 0.8, 1.15);
      flare(front, 1, 0xfff0cf, { life: 0.12 });
      sparks(front, 5, 0xffe0a0, { speed: 5, lift: 0.6, life: 0.2, yaw, spread: 0.6, size: 0.07 });
      smoke(front, 2, 0xcfc6b4, { size: 0.45, alpha: 0.25, life: 0.45, push: 0.5 });
    },
    silence({ hero, yaw }) {
      const front = ahead(hero, yaw, 0.8, 1.15);
      flare(front, 1.4, 0x7dffd8, { tile: TILE.swirl, spin: -14, life: 0.3 });
      decal({ design: SIGIL.hush, ...front, upright: true, turn: yaw, reveal: REVEAL.whole, life: 0.3, size: 0.5, end: 1.5, color: 0x46e8c0, core: 0xeafff8 });
    },
  };

  // --- Projectiles landing ---------------------------------------------------

  const IMPACTS = {
    fire(position) {
      burst(position, 1.15, 0xffc860, 0xd03208, { life: 0.4, thickness: 0.95 });
      burst(position, 1.5, 0xff7a20, 0x6a0c04, { life: 0.55, additive: 0.4, thickness: 0.62, delay: 0.04 });
      flames(position, 5, { radius: 0.4, size: 0.8, life: 0.45 });
      sparks(position, 14, 0xffb050, { speed: 5.4, lift: 4.5, fade: 0xd42a08 });
      sigil(position, 0.95, SIGIL.scorch, 0x0a0406, { reveal: REVEAL.spread, appear: 0.1, life: 2.6, turn: random(0, TAU), grow: 1, additive: 0, alpha: 0.7, core: 0x0a0406 });
      ring(position, 1.3, 0xff8a34, { life: 0.35 });
      flash(position, 0xff8430, 0.8);
    },
    frost(position) {
      flare(position, 2.6, 0xc8f0ff);
      burst(position, 1.2, 0xeafaff, 0x3a94e8, { life: 0.4, rim: 1, thickness: 0.8, alpha: 0.9 });
      sigil(position, 1.5, SIGIL.rime, 0x8fd8ff, { reveal: REVEAL.spread, appear: 0.18, life: 2.8, turn: random(0, TAU), grow: 1, additive: 0.55, core: 0xffffff });
      spikes(position, 6, 0.75, { height: 0.75, width: 0.2, life: 0.8 });
      times(9, () => chunk({
        ...position, vx: random(-3.4, 3.4), vy: random(1, 4.5), vz: random(-3.4, 3.4), life: random(0.5, 0.85), width: 0.11, height: 0.32,
        gravity: 11, spin: random(6, 14), leanX: random(-1, 1), leanZ: random(-1, 1), color: 0xaee8ff,
      }));
      smoke(position, 5, 0xc4e8ff, { size: 1.1, alpha: 0.34, life: 0.9 });
      motes(position, 8, 0xe2f7ff, { tile: TILE.star, size: 0.22, rise: 0.8 });
      flash(position, 0x7fd4ff, 0.8);
    },
    arrow(position) {
      flare(position, 1.4, 0xffe9bd, { life: 0.16 });
      sparks(position, 9, 0xffdfa0, { speed: 4.8, life: 0.35 });
    },
    silence(position) {
      // The voice is caught and pulled into nothing.
      volume({ x: position.x, z: position.z, y: 0.15, radius: 1.7, end: 0.5, height: 2.4, top: 0.5, twist: 4, spin: -12, rise: 0.4, coarseness: 3, thickness: 0.48, life: 0.65, color: 0xc0fff0, deep: 0x107a68, alpha: 0.8, additive: 0.7 });
      sigil(position, 1.4, SIGIL.hush, 0x3fe8bc, { appear: 0.18, life: 1.5, spin: -0.5, core: 0xeafff8 });
      flare(position, 1.8, 0xc8fff0);
      sparks(position, 10, 0x8affdc);
      flash(position, 0x5fe0bc, 0.7);
    },
  };

  // --- Things that happen to enemies and the hero ----------------------------

  return {
    setDensity(value) {
      density = value;
    },
    charge(look, hero, yaw, windup, target) {
      CHARGES[look]?.(hero, ahead(hero, yaw, 0.5, 1.15), windup, target);
    },
    release(look, context) {
      RELEASES[look]?.(context);
    },
    impact(projectile, position) {
      IMPACTS[projectile]({ x: position.x, y: position.y + 1, z: position.z });
    },
    // Left behind by a projectile on every frame of its flight.
    trail(projectile, { x, y, z }) {
      if (projectile === 'fire') {
        volume({ form: FORM.sphere, x, y, z, radius: 0.3, end: 0.12, life: 0.16, spin: 9, coarseness: 1, thickness: 0.9, rise: 2, color: 0xffd070, deep: 0xf04a0c, alpha: 0.7 });
        sprite({ tile: Math.random() < 0.5 ? TILE.flame : TILE.blast, x: x + random(-0.07, 0.07), y, z: z + random(-0.07, 0.07), vy: 0.5, life: 0.34, size: 0.62, end: 0.18, turn: random(0, TAU), spin: random(-4, 4), color: 0xffab42, fade: 0xc82406 });
        if (Math.random() < 0.5) sparks({ x, y, z }, 1, 0xffc060, { speed: 1.2, lift: 1, life: 0.5, size: 0.07, gravity: 5 });
      } else if (projectile === 'frost') {
        sprite({ tile: TILE.smoke, x, y, z, life: 0.45, size: 0.3, end: 0.7, turn: random(0, TAU), color: 0x9adcff, alpha: 0.4, additive: 0.7 });
        sprite({ tile: TILE.star, x: x + random(-0.15, 0.15), y: y + random(-0.15, 0.15), z: z + random(-0.15, 0.15), vy: -0.5, life: 0.5, size: 0.24, end: 0.05, spin: 6, color: 0xd8f5ff });
      } else if (projectile === 'silence') {
        sprite({ tile: TILE.swirl, x, y, z, life: 0.3, size: 0.55, end: 0.15, turn: random(0, TAU), spin: -18, color: 0x62e8c0 });
      } else if (Math.random() < 0.5) {
        sprite({ tile: TILE.glow, x, y, z, life: 0.22, size: 0.16, end: 0.03, color: 0xffe2a8, alpha: 0.7 });
      }
    },
    struck(position, color, { heavy = false } = {}) {
      const body = at(position, 1);
      if (heavy) burst(body, 1.1, 0xffffff, color, { life: 0.24, rim: 1, thickness: 0.6, alpha: 0.35 });
      flare(body, heavy ? 2.3 : 1.5, color, { tile: heavy ? TILE.burst : TILE.star, life: 0.18, turn: random(0, TAU) });
      sparks(body, heavy ? 12 : 7, color, { speed: heavy ? 6 : 4.4, life: 0.4 });
    },
    bitten(position, color) {
      const body = at(position, 0.8);
      for (const turn of [-0.5, 0.5]) {
        sprite({ tile: TILE.crescent, ...body, life: 0.2, size: 0.7, end: 1.2, turn: turn + (turn > 0 ? Math.PI : 0), color: 0xffffff, fade: color });
      }
      sparks(body, 4, color, { speed: 3, life: 0.3 });
    },
    burned(position) {
      flames(at(position, 0.6), 3, { radius: 0.35, size: 0.6, life: 0.4 });
    },
    shattered(position) {
      const body = at(position, 0.9);
      flare(body, 3.4, 0xe0f7ff, { life: 0.26 });
      ring(position, 1.8, 0x9be4ff);
      times(14, () => chunk({
        ...body, vx: random(-5, 5), vy: random(1.5, 6), vz: random(-5, 5), life: random(0.6, 1), width: 0.14, height: 0.42,
        gravity: 13, spin: random(6, 16), leanX: random(-1, 1), leanZ: random(-1, 1), color: 0xb8ecff,
      }));
      flash(body, 0x9be4ff, 0.8);
    },
    interrupted(position) {
      const head = at(position, 1.7);
      flare(head, 3, 0xffe27a, { tile: TILE.burst, life: 0.35, spin: 5 });
      sprite({ tile: TILE.arcs, ...head, life: 0.35, size: 1.2, end: 2.6, color: 0xfff0a8 });
      ring(position, 2, 0xffd75a);
      sparks(head, 12, 0xffe48a, { speed: 5 });
    },
    // The guardian's stolen light leaves the bones and rises.
    fell(position, { boss = false } = {}) {
      const scale = boss ? 2.4 : 1;
      const [light, dark] = boss ? [0xffc8ff, 0x9a2ac8] : [0xd8f2ff, 0x2f6ad0];
      smoke(at(position, 0.2), 5 * scale, 0x232034, { size: 1.3 * scale, alpha: 0.5, rise: 1, delay: 0.4 });
      volume({ x: position.x, z: position.z, radius: 0.55 * scale, end: 0.3 * scale, height: 3 * scale, top: 0.35, bulge: 0.2, twist: 3, spin: 2.4, rise: 1.3, coarseness: 2, thickness: 0.44, life: 1.2 * Math.sqrt(scale), delay: 0.35, color: light, deep: dark, alpha: 0.7, additive: 0.9 });
      motes(at(position, 0.4), 12 * scale, boss ? 0xff8ac0 : 0x8fd6ff, { radius: 0.6 * scale, rise: 2.6, life: 1.5, size: 0.17 * scale, delay: 0.35, stagger: 0.6 });
      if (!boss) return;
      pillar(position, 0xd070ff, { height: 11, width: 2.2, life: 2.6, alpha: 0.6, delay: 0.35 });
      times(3, (index) => volume({
        form: FORM.dome, x: position.x, z: position.z, radius: 0.8, end: 8.5, height: 0.6, life: 1.1, delay: index * 0.32, coarseness: 3, thickness: 0.75, rim: 1,
        color: 0xffd0ff, deep: 0xa030d0, alpha: 0.7,
      }));
      for (const delay of [0, 0.25, 0.5, 0.8]) ring(position, 5.5, 0xd98aff, { life: 1, delay });
      fissure(position, 5.5, { hot: 0xffe0ff, color: 0xd040ff, life: 5 });
      sigil(position, 4.2, SIGIL.void, 0xe060ff, { appear: 0.5, life: 3.4, spin: 0.8, core: 0xffffff });
      sparks(at(position, 1.2), 50, 0xf0a8ff, { speed: 9, lift: 10, life: 1.4 });
      rocks(position, 24, { speed: 6, lift: 9, size: 0.2, color: 0x5a4a78, glow: 0.3 });
      flash(at(position, 1.4), 0xd98aff, 2.6);
    },
    // Blood drawn from a struck enemy back to the Berserker.
    drained(from, hero) {
      times(7, () => {
        const seconds = random(0.35, 0.6);
        const start = { x: from.x + random(-0.3, 0.3), y: random(0.7, 1.5), z: from.z + random(-0.3, 0.3) };
        sprite({
          tile: TILE.streak, facing: FACING.travel, ...start, vx: (hero.x - start.x) / seconds, vy: (1.1 - start.y) / seconds + seconds * 3, vz: (hero.z - start.z) / seconds,
          gravity: 6, life: seconds, size: 0.17, end: 0.1, stretch: 3.4, color: 0xff4a55, fade: 0xb00820,
        });
      });
    },
    wounded(position) {
      sparks(at(position, 1.1), 7, 0xff6a58, { speed: 3.6, life: 0.35, fade: 0x9c1010 });
      sprite({ tile: TILE.crescent, ...at(position, 1.1), life: 0.2, size: 1, end: 1.7, turn: random(0, TAU), color: 0xff8a70, alpha: 0.75 });
    },
    // An enemy circle going off.
    erupted(position, radius, color, { boss = false } = {}) {
      ring(position, radius, color, { life: 0.45 });
      floorGlow(position, radius * 0.8, color, { life: 0.8 });
      volume({
        x: position.x, z: position.z, radius: radius * 0.75, end: radius * 0.98, height: boss ? 3 : 1.7, top: 1.05, twist: 1, spin: 2, rise: 1.8, coarseness: boss ? 5 : 4, thickness: 0.55,
        life: boss ? 0.75 : 0.5, color: 0xffffff, deep: color, alpha: 0.75,
      });
      pillar(position, color, { height: boss ? 6 : 3.4, width: radius * 0.6, life: 0.55, alpha: 0.35 });
      sparks(at(position, 0.3), boss ? 26 : 12, color, { speed: radius * 2.4, lift: 5 });
      motes(at(position, 0.2), boss ? 20 : 9, color, { radius: radius * 0.8, rise: 2 });
      if (!boss) return;
      fissure(position, radius * 0.95, { hot: 0xffffff, color, life: 2.4 });
      rocks(position, 18, { speed: radius * 1.7, lift: 7, size: 0.2 });
      smoke(at(position, 0.1), 10, 0x6a6276, { radius, size: 2, push: radius * 1.5, alpha: 0.4 });
      flash(at(position, 1), color, 1);
    },
    mended(position) {
      motes(at(position, 0.3), 10, 0x8fd8a8, { radius: 0.6, rise: 1.8 });
      ring(position, 1.1, 0x7ad29a);
    },
    arrived(position, color) {
      sigil(position, 1.35, SIGIL.pack, color, { appear: 0.25, life: 1.3, core: color, alpha: 0.5 });
      volume({ x: position.x, z: position.z, radius: 1.1, end: 0.7, height: 2.6, top: 0.6, twist: 3, spin: 5, rise: 1.2, coarseness: 3, thickness: 0.48, life: 0.8, color: 0xe8fff0, deep: color, alpha: 0.75 });
      motes(at(position, 0.2), 12, color, { radius: 0.8, rise: 2.4 });
      flash(at(position, 0.8), color, 0.6);
    },
    // The shield's circle turns under the hero for as long as it holds.
    warded(seconds) {
      underfoot(1.5, SIGIL.ward, 0x9a70ff, { appear: 0.3, life: seconds, spin: 0.35, alpha: 0.85, core: 0xffffff });
    },
    // Key 6 or a talent earned: the brightest moment outside a fight.
    earned(position, color) {
      underfoot(2.7, SIGIL.glory, 0xffc040, { appear: 0.5, life: 2.4, spin: 0.5, core: 0xffffff });
      volume({ follow: true, radius: 1.5, end: 1.1, height: 6, top: 0.8, twist: 4, spin: 2.6, rise: 1.2, coarseness: 3, thickness: 0.45, life: 1.9, delay: 0.2, color: 0xfff4d0, deep: 0xd08a20, alpha: 0.7 });
      pillar(position, 0xffdf94, { height: 8, width: 2.6, life: 1.7, alpha: 0.7 });
      pillar(position, color, { height: 7, width: 1.3, life: 1.5 });
      for (const delay of [0, 0.2, 0.45]) ring(position, 3.4, 0xffd98a, { life: 0.9, delay });
      motes(at(position, 0.2), 40, 0xffeab8, { radius: 1.8, rise: 3, life: 1.8, tile: TILE.star, size: 0.32, stagger: 0.8, spin: 2 });
      flash(at(position, 1.2), 0xffd070, 1.4);
    },
    // A gate's seal breaks, and the dust of years comes down with it.
    parted(position, facesNorth, color) {
      decal({
        design: SIGIL.ward, x: position.x, y: 1.55, z: position.z, upright: true, turn: facesNorth ? 0 : Math.PI / 2, spin: 1.2, reveal: REVEAL.whole,
        life: 1.1, size: 2, end: 3.1, color, core: 0xffffff,
      });
      sparks(at(position, 1.6), 20, color, { speed: 4, lift: 3, life: 0.8 });
      smoke(at(position, 0.1), 9, 0x9a93a6, { radius: 1.4, size: 1.6, push: 2.2, alpha: 0.32, life: 1.4 });
      smoke(at(position, 2.6), 5, 0x857f92, { radius: 1.2, size: 1.2, rise: -1.1, alpha: 0.28, life: 1.3 });
      flash(at(position, 1.4), color, 1);
    },
    // The last enemy of a room is down, and the wing breathes out.
    cleared(position, color) {
      volume({ form: FORM.dome, x: position.x, z: position.z, radius: 0.8, end: 9, height: 0.35, life: 1.1, coarseness: 3, thickness: 0.66, rim: 1, color: 0xffffff, deep: color, alpha: 0.42 });
      for (const delay of [0, 0.18]) ring(position, 7, color, { life: 1, delay, alpha: 0.6 });
      motes(at(position, 0.2), 26, color, { radius: 5, rise: 1.6, life: 1.9, stagger: 0.8, size: 0.16 });
    },
    // A chest gives up what it kept.
    unsealed(position, color) {
      sigil(position, 1.9, SIGIL.glory, 0xffc048, { appear: 0.35, life: 2.6, spin: 0.6, core: 0xffffff });
      volume({ x: position.x, z: position.z, radius: 0.75, end: 0.5, height: 5, top: 1.3, twist: 3, spin: 2.2, rise: 1.4, coarseness: 2, thickness: 0.46, life: 1.8, color: 0xfff4d0, deep: color, alpha: 0.75 });
      pillar(position, 0xffd878, { height: 7, width: 2, life: 1.6, alpha: 0.6 });
      ring(position, 3, 0xffd98a, { life: 0.7 });
      // Coins thrown up and scattered.
      times(22, () => {
        const angle = random(0, TAU);
        const pace = random(0.8, 2.8);
        chunk({
          x: position.x, y: 0.9, z: position.z, vx: Math.sin(angle) * pace, vy: random(4, 7.5), vz: Math.cos(angle) * pace, life: random(1, 1.5),
          width: 0.17, height: 0.07, gravity: 13, spin: random(8, 18), leanX: random(-1, 1), leanZ: random(-1, 1), glow: 0.3, color: 0xffc23a,
        });
      });
      motes(at(position, 0.6), 26, 0xffeab0, { radius: 1, rise: 2.8, life: 1.7, tile: TILE.star, size: 0.3, stagger: 0.7, spin: 2 });
      flash(at(position, 1.1), 0xffcc60, 1.4);
    },
    sparkle(position, color, count) {
      motes(at(position, 0.5), count, color, { radius: 0.7, rise: 1.8, tile: TILE.star, size: 0.22, stagger: 0.12, spin: 3 });
      sparks(at(position, 0.6), count / 2, color, { speed: 2.6, lift: 3 });
    },

    // --- Lasting effects, a few sprites at a time ----------------------------
    // Each is called about 20 times a second while its effect lasts.

    raging(position) {
      flames(at(position, 0.1), 1, { radius: 0.6, rise: 3.2, size: 0.8, color: 0xff4a24, fade: 0x90081c });
      if (Math.random() < 0.3) sparks(at(position, 0.4), 1, 0xff9a50, { speed: 1.4, lift: 5, gravity: 4 });
      if (Math.random() < 0.12) floorGlow(position, 1, 0xd02a18, { life: 0.6, alpha: 0.4 });
    },
    thirsting(position) {
      const angle = random(0, TAU);
      sprite({
        tile: TILE.glow, x: position.x + Math.sin(angle) * 0.9, y: random(0.2, 0.6), z: position.z + Math.cos(angle) * 0.9,
        vx: Math.cos(angle) * 2.2, vy: 1.7, vz: -Math.sin(angle) * 2.2, drag: 1.4, life: 0.8, size: 0.2, end: 0.06, color: 0xff3a4a, fade: 0x8a0a1c,
      });
    },
    hurried(position) {
      smoke(at(position, 0.1), 1, 0xf0d0a0, { size: 0.5, alpha: 0.3, life: 0.5, push: 0.3 });
      motes(at(position, 0.6), 1, 0xffd9a0, { radius: 0.4, rise: 0.6, life: 0.5 });
    },
    // Light streaming off the spectral wolves.
    haunted({ x, y, z }) {
      sprite({ tile: TILE.smoke, x: x + random(-0.2, 0.2), y: y + random(0.4, 0.9), z: z + random(-0.2, 0.2), life: 0.5, size: 0.7, end: 1.1, turn: random(0, TAU), color: 0x5cf0b0, fade: 0x0f7a50, alpha: 0.35, additive: 0.9 });
      if (Math.random() < 0.5) sprite({ tile: TILE.star, x, y: y + random(0.3, 1.1), z, vy: 0.6, life: 0.6, size: 0.22, end: 0.05, spin: 4, color: 0xc8ffe4 });
    },
    mist({ x, z }, color) {
      sprite({
        tile: TILE.smoke, x, y: 0.5, z, vx: random(-0.35, 0.35), vz: random(-0.35, 0.35), life: 6.5, size: 2.2, end: 4.4,
        turn: random(0, TAU), spin: random(-0.12, 0.12), color, alpha: 0.13, additive: 0.55,
      });
    },
    sheltered(position) {
      motes(at(position, 0.2), 1, 0x8ff0b2, { radius: 0.7, rise: 1.7, life: 0.9 });
    },
    burning(position) {
      flames(at(position, 0.3), 1, { radius: 0.4, rise: 2, size: 0.75, life: 0.5 });
      if (Math.random() < 0.15) smoke(at(position, 1.4), 1, 0x2a2228, { size: 0.8, alpha: 0.3, rise: 1.4 });
    },
    freezing(position) {
      if (Math.random() < 0.3) motes(at(position, 0.2), 1, 0xdaf4ff, { radius: 0.8, rise: 0.5, tile: TILE.star, size: 0.2, life: 1.1 });
      if (Math.random() < 0.12) smoke(at(position, 0.1), 1, 0xbfe6ff, { size: 0.9, rise: 0.3, alpha: 0.24 });
    },
    // Something on the floor worth picking up. Called about twice a second.
    glimmer({ x, z }, color) {
      sprite({ tile: TILE.streak, facing: FACING.upright, x, y: 0.2, z, life: 0.95, size: 0.55, end: 0.65, stretch: -4.2, color, alpha: 0.55 });
      sprite({ tile: TILE.glow, facing: FACING.floor, x, y: FLOOR, z, life: 0.95, size: 1.5, end: 1.9, color, alpha: 0.45 });
      motes({ x, y: 0.3, z }, 2, color, { radius: 0.4, rise: 1.3, life: 1.1, tile: TILE.star, size: 0.2, spin: 2 });
    },
    // The dark that hangs around the Warden. Called about twice a second.
    looming(position, enraged) {
      const [light, dark] = enraged ? [0xff6a90, 0x7a0620] : [0xc07aff, 0x32105a];
      volume({ x: position.x, z: position.z, radius: 1.25, end: 1.05, height: enraged ? 3.4 : 2.7, top: 0.45, bulge: 0.15, twist: 2, spin: enraged ? 3 : 1.4, rise: 0.9, coarseness: 2, thickness: 0.42, life: 1.3, color: light, deep: dark, alpha: enraged ? 0.6 : 0.42, additive: 0.55 });
      smoke(at(position, 0.1), 2, enraged ? 0x3a0818 : 0x1c1030, { radius: 1.3, size: 1.8, rise: 0.4, push: 0.8, alpha: 0.4, life: 1.6 });
      motes(at(position, 0.2), enraged ? 5 : 3, light, { radius: 1.4, rise: 1.7, life: 1.4, size: 0.12 });
    },
    // Stars circling a stunned head.
    dazed(position, height, elapsed) {
      const angle = elapsed * 5.5 + (Math.random() < 0.5 ? Math.PI : 0);
      sprite({ tile: TILE.star, x: position.x + Math.sin(angle) * 0.45, y: height + 0.18, z: position.z + Math.cos(angle) * 0.45, life: 0.28, size: 0.34, end: 0.1, spin: 6, color: 0xffe07a });
    },
    feral(position) {
      motes(at(position, 0.3), 1, 0x7dffb8, { radius: 0.5, rise: 1.3, life: 0.6, fade: 0x188a58 });
      if (Math.random() < 0.15) floorGlow(position, 0.6, 0x2fbf7c, { life: 0.5, alpha: 0.4 });
    },
    // Light drawn into an enemy that is casting.
    casting(position, color) {
      const angle = random(0, TAU);
      const x = Math.sin(angle) * 0.9;
      const z = Math.cos(angle) * 0.9;
      sprite({ tile: TILE.glow, x: position.x + x, y: random(0.4, 2.2), z: position.z + z, vx: -x * 2.4, vz: -z * 2.4, life: 0.4, size: 0.2, end: 0.05, color });
    },
  };
}
