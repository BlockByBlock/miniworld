import { FACING, TILE } from './spell-fx.js';

// What every ability looks like. Each effect is a short script of sprites and
// chunks for spell-fx.js; nothing here affects a fight.
//
// Looks are keyed by an ability's `icon`, which is already unique per ability.

const TAU = Math.PI * 2;
const FLOOR = 0.2;
const random = (min, max) => min + Math.random() * (max - min);

// `flash(position, color, strength)` lights the room for a moment.
export function createSpellShow({ sprite, chunk }, { flash }) {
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
    fire: (hero, hand, windup) => gather(hand, windup, 0xff8a2c, { tile: TILE.flame }),
    freeze: (hero, hand, windup) => {
      gather(hand, windup, 0x8edcff, { tile: TILE.star, count: 14 });
      ring(hero, 0.9, 0x6fc9ff, { life: windup * 1.3, alpha: 0.5 });
    },
    heal: (hero, hand, windup) => {
      rune(hero, 1.1, 0x6fe39b, { life: windup + 0.7 });
      gather(at(hero, 1.1), windup, 0xa9ffc4, { count: 10 });
    },
    ward: (hero, hand, windup) => {
      rune(hero, 1.2, 0xb58cff, { life: windup + 0.6, spin: 2.6 });
      gather(at(hero, 1.1), windup, 0xcfaeff, { count: 10, reach: 1.4 });
    },
    // The meteor falls while the hero chants, so it lands as the spell goes off.
    pyroclasm: (hero, hand, windup, target) => {
      gather(hand, windup, 0xff6a1f, { tile: TILE.flame, count: 8 });
      if (!target) return;
      rune(target, 2.6, 0xff5a1c, { life: windup + 0.35, spin: 2.4 });
      ring(target, 3.1, 0xff7a2a, { life: windup + 0.1, from: 1.4, alpha: 0.7 });
      const drop = { x: -3.4, y: 8.5, z: -3.4 };
      const speed = { vx: -drop.x / windup, vy: -drop.y / windup, vz: -drop.z / windup };
      const start = { x: target.x + drop.x, y: target.y + 0.5 + drop.y, z: target.z + drop.z };
      sprite({ tile: TILE.glow, ...start, ...speed, life: windup * 1.6, size: 2.6, end: 3.2, color: 0xff5a14, alpha: 0.6 });
      times(12, () => sprite({
        tile: TILE.blast, x: start.x + random(-0.2, 0.2), y: start.y + random(-0.2, 0.2), z: start.z + random(-0.2, 0.2), ...speed,
        life: windup * 1.6, size: random(0.9, 1.4), end: 1.5, turn: random(0, TAU), spin: random(-9, 9), color: 0xff8a2c, fade: 0xf04410, alpha: 0.6,
      }));
      times(4, (index) => chunk({
        ...start, ...speed, y: start.y + index * 0.12, life: windup * 1.02, width: 0.85, height: 0.95, spin: 9 + index, lean: index * 1.5,
        leanX: random(-1, 1), leanZ: random(-1, 1), glow: 0.5, color: 0x7a3316,
      }));
      // The tail stays in the air behind it.
      times(26, (index, total) => {
        const along = index / total;
        sprite({
          tile: TILE.blast,
          x: start.x - drop.x * along + random(-0.25, 0.25), y: start.y - drop.y * along + random(-0.25, 0.25), z: start.z - drop.z * along + random(-0.25, 0.25),
          vy: 0.7, delay: windup * along, life: random(0.35, 0.6), size: 1.3, end: 0.5, turn: random(0, TAU), spin: random(-3, 3), color: 0xff8a2a, fade: 0x8a1405, additive: 0.7,
        });
      });
    },
  };

  // --- The moment each ability goes off -------------------------------------

  const RELEASES = {
    sword({ hero, yaw, color }) {
      sparks(ahead(hero, yaw, 1.5), 5, color, { speed: 4, lift: 1.6, life: 0.3, yaw, spread: 1.6 });
    },
    bash({ hero, yaw }) {
      const front = ahead(hero, yaw, 1.3);
      flare(front, 3.4, 0xffc040, { tile: TILE.burst, life: 0.32 });
      sprite({ tile: TILE.crescent, facing: FACING.floor, x: front.x, y: 1, z: front.z, life: 0.3, size: 2, end: 4.4, turn: yaw, color: 0xffd060, fade: 0xd07818, alpha: 0.9 });
      ring(front, 2.3, 0xffb83a, { life: 0.45 });
      ring(front, 1.4, 0xfff0b0, { life: 0.3 });
      sparks(front, 26, 0xffcf60, { speed: 8.5, lift: 4, yaw, spread: 2.4, size: 0.13 });
      rocks(front, 9, { speed: 4 });
      smoke({ ...front, y: 0.2 }, 6, 0x9d96b4, { size: 1.1, alpha: 0.3, push: 2.4 });
      flash(front, 0xffc65a, 1);
    },
    whirlwind({ hero, ability, color }) {
      const { radius } = ability;
      for (const [turn, delay] of [[0, 0], [Math.PI, 0], [Math.PI / 2, 0.08]]) {
        sprite({
          tile: TILE.swirl, facing: FACING.floor, x: hero.x, y: 1.05 - delay * 3, z: hero.z, delay, life: 0.42,
          size: radius * 1.4, end: radius * 2.2, turn, spin: -15, color: 0xf0a870, fade: color, alpha: 0.5,
        });
      }
      ring(hero, radius, color, { life: 0.45, alpha: 0.7 });
      times(22, () => {
        const angle = random(0, TAU);
        const x = hero.x + Math.sin(angle) * radius * 0.55;
        const z = hero.z + Math.cos(angle) * radius * 0.55;
        sprite({
          tile: TILE.streak, facing: FACING.travel, x, y: random(0.5, 1.5), z, vx: Math.cos(angle) * 9 + Math.sin(angle) * 3, vy: random(0, 1.4), vz: -Math.sin(angle) * 9 + Math.cos(angle) * 3,
          life: random(0.25, 0.45), size: 0.13, end: 0.04, stretch: 6, drag: 2.5, color: 0xfff0d0, fade: color,
        });
      });
      smoke(at(hero, 0.1), 9, 0x9a93a6, { radius: radius * 0.8, size: 1.3, push: 4, alpha: 0.3 });
      flash(at(hero, 1), color, 0.8);
    },
    axe({ hero, yaw }) {
      const front = ahead(hero, yaw, 1.7, 0.3);
      sprite({ tile: TILE.crescent, facing: FACING.floor, x: front.x, y: FLOOR + 0.5, z: front.z, life: 0.28, size: 3, end: 5, turn: yaw, color: 0xff8a3c, fade: 0xb01c14 });
      sprite({ tile: TILE.arcs, facing: FACING.floor, x: front.x, y: FLOOR, z: front.z, life: 0.7, size: 2, end: 2.6, turn: random(0, TAU), color: 0xff7a34, fade: 0x7a1008, alpha: 0.7 });
      sparks(front, 16, 0xff9a48, { speed: 7, lift: 4, yaw, spread: 2.3, fade: 0xb81c0c, size: 0.12 });
      smoke({ ...front, y: 0.1 }, 4, 0x9d96b4, { size: 1, alpha: 0.26, push: 2 });
      rocks(front, 5, { speed: 3, lift: 4, size: 0.16 });
    },
    skullcrack({ hero, yaw, target, ability }) {
      const hit = target ?? ahead(hero, yaw, 1.3);
      const leap = Boolean(ability.splash);
      const size = leap ? ability.splash.radius : 2.1;
      flare(at(hit, 1.3), leap ? 4.5 : 3.6, 0xff9a3c, { tile: TILE.burst, life: 0.32 });
      ring(hit, size, 0xff7a2c, { life: 0.45 });
      ring(hit, size * 1.35, 0xc23018, { life: 0.65, delay: 0.05 });
      floorGlow(hit, size * 0.7, 0xe04a18, { life: 0.8 });
      for (const turn of [0, 1.3]) {
        sprite({ tile: TILE.arcs, facing: FACING.floor, x: hit.x, y: FLOOR, z: hit.z, life: 1.4, size: size * 1.7, end: size * 2.1, turn: turn + random(0, 1), color: 0xff8a3a, fade: 0x8a1c08 });
      }
      rocks(hit, leap ? 26 : 14, { speed: size * 1.9, lift: 6.5, size: 0.22 });
      smoke(at(hit, 0.1), leap ? 11 : 7, 0x9d96b4, { size: 1.4, push: size * 1.6, alpha: 0.32 });
      sparks(at(hit, 1), 24, 0xffa850, { speed: 7.5, lift: 5, size: 0.13, fade: 0xc02c0c });
      if (leap) scorch(hit, size * 0.7, { life: 3, alpha: 0.5 });
      flash(at(hit, 1), 0xff8a3a, leap ? 1.7 : 1.2);
    },
    bloodthirst({ hero }) {
      for (const [turn, size] of [[0, 5.4], [2.1, 4.2], [4.2, 3]]) {
        sprite({ tile: TILE.swirl, facing: FACING.floor, x: hero.x, y: FLOOR, z: hero.z, life: 0.75, size, end: 0.8, turn, spin: -10, color: 0xff2034, fade: 0x7a0416, alpha: 0.85 });
      }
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
      pillar(hero, 0xe01830, { height: 5, width: 1.9, life: 0.8, delay: 0.25 });
      ring(hero, 2.2, 0xff3a48, { life: 0.5, delay: 0.35 });
      flash(at(hero, 1), 0xff2038, 1.3);
    },
    frenzy({ hero }) {
      flames(at(hero, 0.1), 34, { radius: 1.1, rise: 4.8, size: 1.35, life: 0.8, color: 0xff4a24, fade: 0x90081c });
      for (const [radius, delay] of [[3.6, 0], [2.6, 0.1], [1.7, 0.2]]) ring(hero, radius, 0xff3d2a, { life: 0.55, delay });
      floorGlow(hero, 2, 0xd01c14, { life: 1, alpha: 0.5 });
      sprite({ tile: TILE.arcs, x: hero.x, y: 1.3, z: hero.z, life: 0.4, size: 2.6, end: 4.4, color: 0xff5a40 });
      pillar(hero, 0xff3418, { height: 6, width: 2.2, life: 0.7 });
      sparks(at(hero, 0.8), 34, 0xff7a3c, { speed: 6.5, lift: 8, life: 0.8, fade: 0xa00818, size: 0.13 });
      rocks(hero, 10, { speed: 3.6, lift: 6 });
      flash(at(hero, 1), 0xff3a20, 1.8);
    },
    pack({ hero }) {
      rune(hero, 2.8, 0x63e6a4, { life: 1.3, spin: 1.1 });
      for (const delay of [0, 0.14, 0.28]) ring(hero, 4.2, 0x7dffc0, { life: 0.7, delay, alpha: 0.6 });
      motes(at(hero, 0.2), 18, 0x9dffce, { radius: 2.6, rise: 2.2, life: 1.2 });
      flash(at(hero, 1), 0x63e6a4, 0.8);
    },
    pyroclasm({ target, ability }) {
      const { radius } = ability;
      const core = at(target, 0.7);
      flash(at(target, 1.2), 0xff7a24, 2.2);
      flare(core, 6, 0xffc070, { tile: TILE.flare, life: 0.16 });
      sprite({ tile: TILE.disc, ...core, life: 0.2, size: 2, end: 5, color: 0xff8a30, alpha: 0.55 });
      times(11, () => sprite({
        tile: TILE.blast, x: core.x + random(-0.6, 0.6), y: core.y + random(0, 0.7), z: core.z + random(-0.6, 0.6),
        vx: random(-2.4, 2.4), vy: random(0.8, 3), vz: random(-2.4, 2.4), drag: 3, life: random(0.45, 0.8),
        size: 1.2, end: random(2.2, 3.3), turn: random(0, TAU), spin: random(-2, 2), color: 0xff7820, fade: 0x941a06, alpha: 0.75, additive: 0.6,
      }));
      ring(target, radius * 1.15, 0xffa040, { life: 0.4 });
      ring(target, radius * 1.45, 0xff5a1c, { life: 0.62, delay: 0.05, alpha: 0.6 });
      floorGlow(target, radius, 0xff4a10, { life: 1.6, alpha: 0.4 });
      scorch(target, radius);
      sprite({ tile: TILE.arcs, facing: FACING.floor, x: target.x, y: FLOOR, z: target.z, life: 2.4, size: radius * 1.7, end: radius * 1.9, turn: random(0, TAU), color: 0xffa03a, fade: 0xa01c04 });
      times(9, (index, total) => {
        const angle = (index / total) * TAU;
        flames({ x: target.x + Math.sin(angle) * radius * 0.72, y: 0.1, z: target.z + Math.cos(angle) * radius * 0.72 }, 3, { radius: 0.25, delay: 0.08, rise: 2.6, size: 1.1, life: 0.8 });
      });
      sparks(core, 34, 0xffc060, { speed: 8.5, lift: 9, life: 0.95, size: 0.12, fade: 0xe03408 });
      rocks(target, 14, { speed: 5.5, lift: 7.5, size: 0.17, color: 0x8a3a18, glow: 0.5 });
      smoke(at(target, 0.5), 8, 0x2a2128, { radius: 1.8, size: 2.2, rise: 2, life: 1.7, alpha: 0.5, delay: 0.16, push: 2 });
    },
    glacialNova({ hero, ability }) {
      const { radius } = ability;
      flash(at(hero, 1), 0x7fd8ff, 1.7);
      flare(at(hero, 1.1), 4.5, 0xa8e2ff, { life: 0.22 });
      ring(hero, radius, 0x7fd4ff, { life: 0.5 });
      ring(hero, radius * 1.2, 0x4fb4ff, { life: 0.75, delay: 0.06, alpha: 0.6 });
      rune(hero, radius * 0.8, 0x5cc0ff, { life: 1.3, spin: 0.5, alpha: 0.7 });
      floorGlow(hero, radius * 0.75, 0x1f74e0, { life: 1.5 });
      // Three waves of ice racing outward.
      spikes(hero, 7, radius * 0.34, { height: 0.9, width: 0.3, life: 0.8, delay: 0.02 });
      spikes(hero, 12, radius * 0.63, { height: 1.3, width: 0.36, life: 1.05, delay: 0.09, turn: 0.3 });
      spikes(hero, 18, radius * 0.94, { height: 1.75, width: 0.44, life: 1.3, delay: 0.16, turn: 0.1, color: 0x7fccff });
      smoke(at(hero, 0.1), 12, 0x8fc4ee, { radius: 2, size: 1.7, rise: 0.4, push: 7.5, alpha: 0.16, life: 1.3 });
      motes(at(hero, 0.6), 26, 0xe2f7ff, { radius, rise: 0.9, tile: TILE.star, size: 0.24, life: 1.4, spin: 2 });
    },
    heal({ hero }) {
      pillar(hero, 0x3fe07c, { height: 6, width: 2.2, life: 1.2, alpha: 0.85 });
      for (const [radius, delay] of [[2.4, 0], [1.8, 0.15]]) ring(hero, radius, 0x5cf094, { life: 0.7, delay });
      rune(hero, 1.4, 0x6fe39b, { life: 1.2 });
      floorGlow(hero, 1.5, 0x4fd483, { life: 1.1 });
      motes(at(hero, 0.2), 32, 0x8dffb0, { radius: 1.2, rise: 2.6, life: 1.2, tile: TILE.star, size: 0.3 });
      flash(at(hero, 1), 0x4fe88c, 1.3);
    },
    ward({ hero }) {
      ring(hero, 2, 0xc39cff, { life: 0.5 });
      floorGlow(hero, 1.3, 0x8a5cf0, { life: 1 });
      motes(at(hero, 0.3), 14, 0xd9c2ff, { radius: 1.1, rise: 2 });
      flash(at(hero, 1), 0xa87cff, 0.9);
    },
    fire({ hero, yaw }) {
      flare(ahead(hero, yaw, 0.7, 1.15), 1.5, 0xffb050, { tile: TILE.burst });
    },
    freeze({ hero, yaw }) {
      flare(ahead(hero, yaw, 0.7, 1.15), 1.6, 0xa9e6ff);
    },
    crossbow({ hero, yaw }) {
      const front = ahead(hero, yaw, 0.8, 1.15);
      flare(front, 0.9, 0xfff0cf, { life: 0.12 });
      smoke(front, 2, 0xcfc6b4, { size: 0.45, alpha: 0.25, life: 0.45, push: 0.5 });
    },
    silence({ hero, yaw }) {
      flare(ahead(hero, yaw, 0.8, 1.15), 1.4, 0x7dffd8, { tile: TILE.swirl, spin: -14, life: 0.3 });
    },
  };

  // --- Projectiles landing ---------------------------------------------------

  const IMPACTS = {
    fire(position) {
      sprite({ tile: TILE.blast, ...position, life: 0.4, size: 0.9, end: 2.2, turn: random(0, TAU), color: 0xffc060, fade: 0xe03a08 });
      flames(position, 6, { radius: 0.4, size: 0.8, life: 0.45 });
      sparks(position, 12, 0xffb050, { speed: 5, lift: 4.5, fade: 0xd42a08 });
      ring(position, 1.2, 0xff8a34, { life: 0.35 });
      smoke(position, 2, 0x2c2228, { size: 1, alpha: 0.35, delay: 0.1 });
      flash(position, 0xff8430, 0.7);
    },
    frost(position) {
      flare(position, 2.6, 0xc8f0ff);
      ring(position, 1.5, 0x7fd4ff, { life: 0.45 });
      times(9, () => chunk({
        ...position, vx: random(-3.4, 3.4), vy: random(1, 4.5), vz: random(-3.4, 3.4), life: random(0.5, 0.85), width: 0.11, height: 0.32,
        gravity: 11, spin: random(6, 14), leanX: random(-1, 1), leanZ: random(-1, 1), color: 0xaee8ff,
      }));
      smoke(position, 5, 0xc4e8ff, { size: 1.1, alpha: 0.34, life: 0.9 });
      motes(position, 8, 0xe2f7ff, { tile: TILE.star, size: 0.22, rise: 0.8 });
      flash(position, 0x7fd4ff, 0.7);
    },
    arrow(position) {
      flare(position, 1.3, 0xffe9bd, { life: 0.16 });
      sparks(position, 8, 0xffdfa0, { speed: 4.5, life: 0.35 });
    },
    silence(position) {
      sprite({ tile: TILE.swirl, ...position, life: 0.5, size: 2.4, end: 0.6, spin: -16, color: 0x6cf5cc, fade: 0x128a70 });
      ring(position, 1.5, 0x66e8c0, { life: 0.45 });
      flare(position, 1.6, 0xc8fff0);
      sparks(position, 10, 0x8affdc);
      flash(position, 0x5fe0bc, 0.6);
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
      smoke(at(position, 0.2), 5 * scale, 0x232034, { size: 1.3 * scale, alpha: 0.5, rise: 1, delay: 0.4 });
      motes(at(position, 0.4), 12 * scale, boss ? 0xff8ac0 : 0x8fd6ff, { radius: 0.6 * scale, rise: 2.6, life: 1.5, size: 0.17 * scale, delay: 0.35, stagger: 0.6 });
      pillar(position, boss ? 0xd070ff : 0x6fb8ff, { height: 4.5 * scale, width: 0.9 * scale, life: 1.1 * scale, alpha: 0.5, delay: 0.35 });
      if (!boss) return;
      for (const delay of [0, 0.25, 0.5, 0.8]) ring(position, 5.5, 0xd98aff, { life: 1, delay });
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
      pillar(position, color, { height: boss ? 6 : 3.4, width: radius * 0.6, life: 0.55, alpha: 0.4 });
      sparks(at(position, 0.3), boss ? 26 : 12, color, { speed: radius * 2.4, lift: 5 });
      motes(at(position, 0.2), boss ? 20 : 9, color, { radius: radius * 0.8, rise: 2 });
      if (boss) {
        rocks(position, 18, { speed: radius * 1.7, lift: 7, size: 0.2 });
        smoke(at(position, 0.1), 10, 0x6a6276, { radius, size: 2, push: radius * 1.5, alpha: 0.4 });
        sprite({ tile: TILE.arcs, facing: FACING.floor, x: position.x, y: FLOOR, z: position.z, life: 1.6, size: radius * 1.7, end: radius * 1.9, turn: random(0, TAU), color });
        flash(at(position, 1), color, 1);
      }
    },
    mended(position) {
      motes(at(position, 0.3), 10, 0x8fd8a8, { radius: 0.6, rise: 1.8 });
      ring(position, 1.1, 0x7ad29a);
    },
    arrived(position, color) {
      rune(position, 1.1, color, { life: 0.9, spin: 2.4 });
      pillar(position, color, { height: 4, width: 1.3, life: 0.7 });
      motes(at(position, 0.2), 12, color, { radius: 0.8, rise: 2.4 });
      flash(at(position, 0.8), color, 0.6);
    },
    // Key 6 or a talent earned: the brightest moment outside a fight.
    earned(position, color) {
      pillar(position, 0xffdf94, { height: 8, width: 2.6, life: 1.7, alpha: 0.8 });
      pillar(position, color, { height: 7, width: 1.3, life: 1.5 });
      rune(position, 2.2, 0xffd070, { life: 1.8, spin: 1.2 });
      for (const delay of [0, 0.2, 0.45]) ring(position, 3.4, 0xffd98a, { life: 0.9, delay });
      motes(at(position, 0.2), 40, 0xffeab8, { radius: 1.8, rise: 3, life: 1.8, tile: TILE.star, size: 0.32, stagger: 0.8, spin: 2 });
      flash(at(position, 1.2), 0xffd070, 1.4);
    },
    sparkle(position, color, count) {
      motes(at(position, 0.5), count, color, { radius: 0.7, rise: 1.8, tile: TILE.star, size: 0.22, stagger: 0.12, spin: 3 });
      sparks(at(position, 0.6), count / 2, color, { speed: 2.6, lift: 3 });
    },

    // --- Lasting effects, a few sprites at a time ----------------------------
    // Each is called about 20 times a second while its effect lasts.

    raging(position) {
      flames(at(position, 0.1), 3, { radius: 0.6, rise: 3.2, size: 0.95, color: 0xff4a24, fade: 0x90081c });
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
