import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, alongLine, at, random, turnOf,
} from './spell-strokes.js';

// What the Druid's skills look like, keyed like the other effects by an ability's
// `icon`, and what they leave behind: thorns and roots with two hands, and teeth and
// horns as an animal. druid-body.js has the animals themselves.

const LEAF = 0xa6e05a;
const PALE_LEAF = 0xe8ffc0;
const DEEP_LEAF = 0x2f7a24;
const VINE = 0x5c9a2c;
const ROOT = 0x8a6238;
const CANE = 0xa9835a;
const BERRY = 0xc08af0;
const DEEP_BERRY = 0x4a1a7a;
const GOLD = 0xffd27a;
const PALE_GOLD = 0xfff0c0;
const DEEP_GOLD = 0xc07a1e;
// A hedge is black wood with red thorns.
const WOOD = 0x3d2618;
const THORN = 0xe03a40;
const MOON = 0xd8e6ff;
const BLOOM = 0xffb8e0;
const DEEP_MOON = 0x3a5cc0;
const BONE = 0xfff2dc;
const EMBER = 0xff8a34;
const DUST = 0x9d8f7c;
const CHEST = 1;

export function createDruidShow({ sprite, chunk, decal, volume }, strokes, { flash }) {
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, rocks, spikes, pillar, scorch, sigil, underfoot, shockwave, burst, gather, streak, slash,
  } = strokes;

  const leaves = (spot, count, { radius = 0.8, rise = 1.6, life = 1, delay = 0 } = {}) => (
    motes(spot, count, LEAF, { radius, rise, life, delay, tile: TILE.flame, size: 0.24, spin: 4, fade: DEEP_LEAF }));

  // Something growing out of the floor, or out of whatever stands on it. `lean` above 0
  // leans away from the middle, and below 0 closes in on it. `isSideways` leans along the
  // circle instead.
  const grow = ({ x, z }, angle, distance, { y = 0.1, lean = 0.3, isSideways = false, ...look }) => chunk({
    x: x + Math.sin(angle) * distance, y, z: z + Math.cos(angle) * distance,
    leanX: isSideways ? Math.sin(angle) : Math.cos(angle), leanZ: isSideways ? Math.cos(angle) : -Math.sin(angle), lean, ...look,
  });

  // Bramble canes shoot out of the floor and are gone again, full of dark berries.
  function brambles(spot, radius, { height = 1.2, life = 0.8, count = 12 } = {}) {
    times(count, (index, total) => grow(spot, (index / total) * TAU + random(-0.2, 0.2), radius * random(0.25, 0.7), {
      height: height * random(0.7, 1.2), width: random(0.14, 0.22), lean: random(0.5, 0.95), glow: 0.25, life: life * random(0.85, 1.1), color: CANE,
    }));
    sparks(at(spot, 0.7), count, BERRY, { speed: radius * 1.6, lift: 4, life: 0.5, fade: DEEP_BERRY });
    rocks(spot, 5, { speed: radius * 1.3, lift: 5, size: 0.14, color: 0x6a5a48 });
    smoke(at(spot, 0.1), 3, DUST, { size: 1.1, push: 1.6, alpha: 0.28 });
  }

  // Five round petals lying around a golden heart. They wilt a little after the rest is gone.
  function blossom(spot, size, seconds, delay = 0) {
    const first = random(0, TAU);
    const petal = { facing: FACING.floor, tile: TILE.glow, y: spot.y, delay, life: seconds * 1.35, additive: 0.25 };
    for (let index = 0; index < 5; index += 1) {
      const { x, z } = ahead(spot, first + (index / 5) * TAU, size * 0.3, 0);
      sprite({ ...petal, x, z, size: size * 0.6, end: size, color: BLOOM, fade: 0xff8ac8 });
    }
    sprite({ ...petal, x: spot.x, y: spot.y + 0.03, z: spot.z, size: size * 0.36, end: size * 0.5, color: PALE_GOLD, fade: GOLD });
  }

  // Green roots race over the floor, from the middle out to the edge.
  function runners(spot, radius, count = 9) {
    times(count, (index, total) => {
      const angle = (index / total) * TAU + random(-0.12, 0.12);
      for (let step = 1; step <= 4; step += 1) {
        grow(spot, angle + random(-0.09, 0.09), (radius * step) / 4.6, {
          height: 0.7 + step * 0.16, width: 0.26, lean: 1.15, glow: 0.5, life: 0.55, delay: step * 0.035, color: step % 2 === 0 ? VINE : LEAF,
        });
      }
    });
    // The floor breaks open ahead of them, for a moment only.
    decal({ design: SIGIL.cracks, x: spot.x, z: spot.z, life: 0.7, size: radius * 2.1, end: radius * 2.2, reveal: REVEAL.spread, appear: 0.16, turn: random(0, TAU), additive: 0.2, alpha: 0.75, color: 0x3f7a1e, core: LEAF });
    rocks(spot, 9, { speed: radius, lift: 5, size: 0.15, color: 0x6a5a48 });
    leaves(at(spot, 0.4), 10, { radius: radius * 0.8 });
  }

  // What holds somebody, for as long as it does: green vines, brown roots, or black thorns.
  const GRIPS = { vines: [VINE, LEAF], roots: [ROOT, 0xb08a58], thorns: [WOOD, THORN] };
  function gripped({ x, y, z }, height, seconds, grip) {
    const [dark, bright] = GRIPS[grip];
    const wide = 0.36 + height * 0.18;
    times(7, (index, total) => grow({ x, z }, (index / total) * TAU + 0.3, wide, {
      height: height * random(0.75, 1.05), width: 0.24, lean: -random(0.3, 0.46), glow: 0.35, life: seconds, color: index % 2 === 0 ? dark : bright,
    }));
    if (grip !== 'vines') return;
    // Three thorny coils, tighter the higher they are.
    for (const [share, size] of [[0.2, 1], [0.46, 0.84], [0.72, 0.7]]) {
      decal({ design: SIGIL.thorns, x, y: y + height * share, z, life: seconds, size: wide * 2.9 * size, end: wide * 2.6 * size, turn: share * 9, reveal: REVEAL.sweep, appear: 0.3 + share * 0.2, additive: 0.15, color: LEAF, core: PALE_LEAF });
    }
    leaves({ x, y: y + height * 0.5, z }, 4, { radius: wide, rise: 0.8 });
  }

  // Two rows of teeth closing on somebody.
  function teeth(position, { size = 1, color = BONE, fade = 0xff7a4a, delay = 0 } = {}) {
    const body = at(position, 0.95);
    for (const side of [0, Math.PI]) {
      sprite({ tile: TILE.crescent, ...body, delay, life: 0.2, size: 1.1 * size, end: 1.9 * size, turn: side + random(-0.2, 0.2), color, fade });
    }
    sparks(body, 5, fade, { speed: 4.4, lift: 2.6, life: 0.34, delay });
  }

  // Three claws side by side, through everybody in front.
  function raked(hero, yaw, index) {
    const front = ahead(hero, yaw, 1.7, 1);
    const slant = (index % 2 === 0 ? 1 : -1) * 0.7;
    const [dx, dz] = [Math.cos(yaw), -Math.sin(yaw)];
    for (const side of [-0.55, 0, 0.55]) {
      const [x, z] = [front.x + Math.sin(yaw) * side, front.z + Math.cos(yaw) * side];
      streak({ x0: x - dx * 1.7, z0: z - dz * 1.7, x1: x + dx * 1.7, z1: z + dz * 1.7 }, side === 0 ? 0xffffff : 0xffc8a0, { y: 1 + side * slant, life: 0.2, width: 0.34 });
    }
    slash(hero, yaw, { size: 4.4, side: index % 2 === 0 ? 1 : -1, color: BONE, fade: 0xe0402a, life: 0.18 });
    sparks(front, 5, 0xe03a28, { speed: 5, lift: 2.6, life: 0.36, yaw, spread: 2, fade: 0x5a0808 });
  }

  const quick = (hero, hand, windup) => gather(hand, windup, LEAF, { count: 6, reach: 0.9 });
  // The floor stirs under somebody, before something comes out of it.
  const stirring = (color) => (hero, hand, windup, target) => {
    gather(hand, windup, color, { count: 10 });
    if (target) smoke(at(target, 0.1), 3, DUST, { size: 0.9, push: 0.8, alpha: 0.34, delay: windup * 0.2 });
  };

  const CHARGES = {
    thorn: quick,
    brambles: stirring(BERRY),
    // Green out of the staff, gold and petals, or black wood and red sparks: whoever sees the
    // first moment of a spell knows which one it is.
    entangle: (hero, hand, windup) => gather(hand, windup, LEAF, { count: 14, reach: 1.6, tile: TILE.flame }),
    healingGrove: (hero, hand, windup) => {
      gather(at(hero, 1), windup, GOLD, { count: 14, reach: 1.8 });
      motes(at(hero, 0.2), 8, BLOOM, { radius: 1.2, rise: 2, life: 0.8, tile: TILE.flame, size: 0.2, spin: 3 });
    },
    thornHedge: (hero, hand, windup) => {
      gather(at(hero, 0.4), windup, THORN, { count: 10, reach: 1.4 });
      times(8, (index, total) => smoke(at(ahead(hero, (index / total) * TAU, 4.3, 0), 0.1), 1, 0x3a2c24, { size: 1, push: 0.4, alpha: 0.5, delay: windup * 0.2 }));
    },
    fangs: (hero, hand, windup) => gather(at(hero, 1), windup, 0xff5a3a, { count: 12, reach: 1.4 }),
    claws: (hero, hand, windup) => gather(at(hero, 1), windup, BONE, { count: 6, reach: 1 }),
    packHowl: (hero, hand, windup) => gather(at(hero, 1), windup, MOON, { count: 16, reach: 2, tile: TILE.star }),
    rakingClaws: (hero, hand, windup) => smoke(at(hero, 0.1), 3, DUST, { size: 0.9, push: 2, alpha: 0.32, delay: windup * 0.2 }),
    tailSwipe: (hero, hand, windup) => ring(hero, 2.6, BONE, { life: windup, from: 1.3 }),
    pinDown: (hero, hand, windup, target) => { if (target) ring(target, 1.6, 0xff9a70, { life: windup, from: 1.5 }); },
    rexRoar: (hero, hand, windup) => gather(at(hero, 2.6), windup, EMBER, { count: 16, reach: 2.6 }),
    rexStomp: (hero, hand, windup) => ring(hero, 6, EMBER, { life: windup, from: 1.2 }),
    rexDevour: (hero, hand, windup, target) => { if (target) ring(target, 2, 0xff7a5a, { life: windup, from: 1.6 }); },
    tailHammer: (hero, hand, windup) => ring(hero, 8, 0xffd08a, { life: windup, from: 1.2 }),
    hardPlates: (hero, hand, windup) => ring(hero, 3, BONE, { life: windup, from: 1.4 }),
    skewer: (hero, hand, windup, target) => { if (target) ring(target, 1.8, 0xff9a6a, { life: windup, from: 1.6 }); },
    hornSlam: (hero, hand, windup) => gather(at(hero, 1.6), windup, 0xffb060, { count: 14, reach: 2 }),
    threeHorns: (hero, hand, windup) => gather(at(hero, 1.4), windup, BONE, { count: 9, reach: 1.4 }),
    ram: (hero, hand, windup, target) => {
      if (target) ring(target, 1.9, 0xffc080, { life: windup, from: 1.6 });
      smoke(at(hero, 0.1), 7, DUST, { size: 1.6, push: 3, alpha: 0.4, delay: windup * 0.2 });
    },
    hoofStomp: (hero, hand, windup) => ring(hero, 4, BONE, { life: windup, from: 1.3 }),
    standGround: (hero, hand, windup) => gather(at(hero, 0.8), windup, 0xffd890, { count: 10, reach: 1.6 }),
    hornCharge: (hero, hand, windup) => {
      gather(at(hero, 0.9), windup, 0xff9a5a, { count: 12, reach: 1.6 });
      smoke(at(hero, 0.1), 6, DUST, { size: 1.3, push: 2.8, alpha: 0.38, delay: windup * 0.2 });
    },
    pounce: (hero, hand, windup) => smoke(at(hero, 0.1), 2, DUST, { size: 0.8, push: 1.8, alpha: 0.3, delay: windup * 0.4 }),
    hornRush: (hero, hand, windup) => {
      gather(at(hero, 0.9), windup, BONE, { count: 8, reach: 1.2 });
      smoke(at(hero, 0.1), 4, DUST, { size: 1.1, push: 2.4, alpha: 0.34, delay: windup * 0.3 });
    },
  };

  const RELEASES = {
    thorn({ hero, yaw }) {
      flare(ahead(hero, yaw, 0.7, 1.15), 1.3, PALE_LEAF, { life: 0.16 });
    },
    brambles({ target, ability }) {
      brambles(target, ability.radius);
      shockwave(target, ability.radius, 0xe8d0ff, DEEP_BERRY, { height: 0.7, alpha: 0.5 });
    },
    // The roots run out to everybody, and what is left of them belongs to whoever they hold.
    entangle({ hero, ability }) {
      runners(hero, ability.radius);
      flash(at(hero, 0.8), LEAF, 1);
    },
    // The zones below say it all.
    thornHedge() {},
    crushingRoots() {},
    healingGrove() {},
    bite({ hero, yaw }) {
      teeth(ahead(hero, yaw, 1.6, 0));
    },
    fangs({ target }) {
      if (!target) return;
      teeth(target, { size: 2, color: 0xffffff, fade: 0xff3a24 });
      teeth(target, { size: 1.5, color: 0xffd0b0, fade: 0xc01810, delay: 0.07 });
      sparks(at(target, CHEST), 18, 0xe02a1c, { speed: 6.4, lift: 4, life: 0.5, fade: 0x5a0808 });
      shockwave(target, 2, 0xff8a64, 0x7a1008, { height: 0.9, life: 0.34 });
      flash(at(target, 1), 0xff5a3a, 1.2);
    },
    claws({ hero, yaw, ability }) {
      raked(hero, yaw, 0);
      // Only the ones that come in a burst reach the floor.
      if (ability.flurry) shockwave(ahead(hero, yaw, 1.4, 0), 1.9, 0xffd0b0, 0x7a1c10, { height: 0.6, life: 0.3, alpha: 0.6 });
    },
    // Teeth that go in, and a head that shakes.
    tear({ hero, yaw }) {
      const front = ahead(hero, yaw, 1.8, 0);
      teeth(front, { size: 1.5, fade: 0xe0402a });
      sparks(at(front, CHEST), 8, 0xe03a28, { speed: 5.4, lift: 3, life: 0.42, fade: 0x5a0808 });
    },
    // Both feet first.
    rakingClaws({ hero, yaw }) {
      raked(hero, yaw, 0);
      const front = ahead(hero, yaw, 1.6, 0);
      shockwave(front, 2.6, BONE, 0x8a5a2c, { height: 0.9, life: 0.34 });
      rocks(front, 6, { speed: 4, lift: 4, size: 0.13, color: 0x6a5a48 });
      smoke(at(front, 0.1), 4, DUST, { size: 1.2, push: 2.2, alpha: 0.34 });
    },
    // The tail goes all the way around.
    tailSwipe({ hero, yaw, ability }) {
      const { radius } = ability;
      times(4, (index) => slash(hero, yaw + (index * TAU) / 4, { size: radius * 1.5, side: 1, color: BONE, fade: 0x8fae5a, life: 0.2, delay: index * 0.05 }));
      shockwave(hero, radius, BONE, 0x5a6a34, { height: 0.9, life: 0.4 });
      ring(hero, radius, 0xe8ffc0, { life: 0.35 });
      times(6, (index) => smoke(at(ahead(hero, yaw + (index * TAU) / 6, radius * 0.7, 0), 0.1), 1, DUST, { size: 1.3, push: 2, alpha: 0.34 }));
    },
    pinDown({ hero, target }) {
      const spot = target ?? hero;
      shockwave(spot, 2.2, BONE, 0x7a1c10, { height: 0.8, life: 0.34 });
      scorch(spot, 1.3, { life: 1.6, color: 0x2a0a08, alpha: 0.6 });
      rocks(spot, 7, { speed: 3.4, lift: 5, size: 0.14, color: 0x6a5a48 });
      teeth(spot, { size: 1.4 });
      flash(at(spot, 1), 0xffb080, 1);
    },
    // A voice from very long ago goes through the whole room.
    rexRoar({ hero }) {
      times(4, (index) => {
        ring(hero, 4 + index * 3.4, index % 2 === 0 ? 0xffd090 : EMBER, { life: 0.6, delay: index * 0.09 });
        shockwave(hero, 4 + index * 3.4, 0xffd8a0, 0x8a3a10, { height: 1.6, life: 0.55, delay: index * 0.09 });
      });
      burst(at(hero, 2.4), 2.4, 0xfff0c8, 0xd05a18, { life: 0.4, from: 0.4, additive: 0.7 });
      rocks(hero, 10, { speed: 6, lift: 7, size: 0.18, color: 0x5a4a3c });
      flash(at(hero, 2.4), EMBER, 2);
    },
    rexStomp({ hero, ability }) {
      const { radius } = ability;
      sigil(hero, radius, SIGIL.cracks, 0xffa050, { reveal: REVEAL.spread, appear: 0.1, life: 1.2, grow: 1, core: 0xffe0a0 });
      shockwave(hero, radius, 0xffd8a0, 0x7a3a12, { height: 1.8, life: 0.5 });
      ring(hero, radius, BONE, { life: 0.45 });
      rocks(hero, 18, { speed: radius, lift: 8, size: 0.24, color: 0x5a4a3c });
      times(8, (index) => smoke(at(ahead(hero, (index * TAU) / 8, radius * 0.6, 0), 0.1), 1, DUST, { size: 1.8, push: 2.4, alpha: 0.4 }));
      flash(at(hero, 0.8), 0xffb060, 1.8);
    },
    spikedTail({ hero, yaw, ability }) {
      slash(hero, yaw, { size: ability.range * 1.5, side: 1, color: 0xffffff, fade: 0xe0a050, life: 0.28 });
      shockwave(ahead(hero, yaw, 2.4, 0), 2.4, BONE, 0x9a6a2c, { height: 0.8, life: 0.3, alpha: 0.6 });
    },
    tailHammer({ hero, ability }) {
      const { radius } = ability;
      sigil(hero, radius, SIGIL.cracks, 0xe0a050, { reveal: REVEAL.spread, appear: 0.12, life: 1.2, grow: 1, core: 0xffe0a0 });
      shockwave(hero, radius, 0xffe0b0, 0x8a4a18, { height: 1.9, life: 0.55 });
      rocks(hero, 20, { speed: radius, lift: 8, size: 0.24, color: 0x6a5a48 });
      times(8, (index) => smoke(at(ahead(hero, (index * TAU) / 8, radius * 0.5, 0), 0.1), 1, DUST, { size: 1.8, push: 2.6, alpha: 0.4 }));
      flash(at(hero, 1), 0xffb060, 1.4);
    },
    hardPlates({ hero }) {
      shockwave(hero, 3, BONE, 0x7a5a30, { height: 1, life: 0.32 });
      smoke(at(hero, 0.2), 4, DUST, { size: 1.3, push: 2, alpha: 0.32 });
    },
    skewer({ hero, yaw }) {
      shockwave(ahead(hero, yaw, 1.5, 0), 2, BONE, 0x9a5a2c, { height: 0.8, life: 0.28 });
    },
    hornSlam({ hero }) {
      shockwave(hero, 2.8, BONE, 0x7a5a30, { height: 1, life: 0.34 });
      flash(at(hero, 1), 0xffa050, 1);
    },
    threeHorns({ hero, yaw }) {
      shockwave(ahead(hero, yaw, 1.2, 0), 1.6, BONE, 0x9a5a2c, { height: 0.6, life: 0.26 });
      slash(hero, yaw, { size: 4, side: 1, color: 0xffffff, fade: 0xe0b060, life: 0.2 });
    },
    heavyHeadbutt({ hero, yaw, ability }) {
      const front = ahead(hero, yaw, 2, 0);
      slash(hero, yaw, { size: ability.range * 1.3, side: 1, color: 0xffffff, fade: 0xe08a40, life: 0.26 });
      shockwave(front, 2.8, BONE, 0x9a5a2c, { height: 1.1, life: 0.36 });
      sparks(at(front, CHEST), 16, 0xffd890, { speed: 7, lift: 3.4, yaw, spread: 2 });
      rocks(front, 5, { speed: 3.4, lift: 5, size: 0.17, color: 0x6a5a48 });
    },
    ram({ hero, target }) {
      if (target) teeth(target, { size: 1.5, fade: 0xe0a050 });
      shockwave(hero, 2.4, BONE, 0x9a5a2c, { height: 0.9, life: 0.3 });
      smoke(at(hero, 0.1), 6, DUST, { size: 1.7, push: 3, alpha: 0.4 });
    },
    hoofStomp({ hero, ability }) {
      const { radius } = ability;
      sigil(hero, radius, SIGIL.cracks, 0xc8a060, { reveal: REVEAL.spread, appear: 0.08, life: 0.9, grow: 1, core: BONE });
      shockwave(hero, radius, BONE, 0x7a5a30, { height: 1.2, life: 0.42 });
      rocks(hero, 12, { speed: radius, lift: 6, size: 0.18, color: 0x6a5a48 });
      times(6, (index) => smoke(at(ahead(hero, (index * TAU) / 6, radius * 0.55, 0), 0.1), 1, DUST, { size: 1.4, push: 2, alpha: 0.36 }));
    },
    standGround({ hero }) {
      shockwave(hero, 1.8, 0xffe0a0, 0x7a5a30, { height: 0.7, life: 0.3 });
      sparks(at(hero, 0.8), 6, 0xffd890, { speed: 3, lift: 3 });
    },
    hornCharge({ hero }) {
      ring(hero, 2.4, 0xffc080, { life: 0.35 });
      shockwave(hero, 2.4, BONE, 0x9a5a2c, { height: 0.9, life: 0.35 });
      smoke(at(hero, 0.1), 7, DUST, { size: 1.6, push: 3, alpha: 0.4 });
    },
    rexDevour({ hero, target }) {
      shockwave(target ?? hero, 2.2, 0xffb080, 0x7a1008, { height: 0.8, life: 0.3 });
      sparks(at(target ?? hero, 1), 8, 0xff8a5a, { speed: 5, lift: 3 });
    },
    // The moon comes out over the wolf, and its voice goes through the room.
    packHowl({ hero, ability }) {
      underfoot(2.2, SIGIL.pack, 0x7aa4ff, { appear: 0.12, life: 1.6, spin: 0.8, core: 0xffffff, alpha: 0.7 });
      pillar(hero, MOON, { height: 8, width: 1.8, life: 0.6, alpha: 0.6 });
      times(3, (index) => ring(hero, ability.radius * (0.5 + index * 0.25), MOON, { life: 0.55, delay: index * 0.1 }));
      shockwave(hero, ability.radius, 0xffffff, DEEP_MOON, { height: 1.1, life: 0.6 });
      motes(at(hero, 0.3), 14, MOON, { radius: 1.2, rise: 2.4, tile: TILE.star, size: 0.28, spin: 3, fade: DEEP_MOON });
      flash(at(hero, 1.4), MOON, 1.6);
    },
    pounce({ hero }) {
      smoke(at(hero, 0.1), 3, DUST, { size: 0.9, push: 2, alpha: 0.32 });
    },
    headbutt({ hero, yaw, ability }) {
      const front = ahead(hero, yaw, 1.7, 0);
      slash(hero, yaw, { size: ability.range * 1.15, side: ability.id === 'butt2' ? -1 : 1, color: 0xffffff, fade: 0xe0b060, life: 0.22 });
      shockwave(front, 1.6, BONE, 0x9a6a2c, { height: 0.7, life: 0.3, alpha: 0.6 });
      sparks(at(front, CHEST), 8, 0xffe0a0, { speed: 5.6, lift: 2.6, yaw, spread: 1.8 });
    },
    hornRush({ hero }) {
      ring(hero, 1.8, BONE, { life: 0.3 });
      smoke(at(hero, 0.1), 5, DUST, { size: 1.4, push: 2.6, alpha: 0.36 });
    },
  };

  const ZONES = {
    // Warm light, and blossoms that open in it. Nothing here has a point.
    healingGrove: {
      begin(zone, { radius, seconds, follow }) {
        const life = seconds + 0.2;
        const spot = { x: zone.x, y: 0, z: zone.z };
        flash(at(spot, 1.2), GOLD, 1.4);
        shockwave(spot, radius, PALE_GOLD, DEEP_GOLD, { height: 0.7, alpha: 0.6 });
        floorGlow(spot, radius, GOLD, { life: 2, alpha: 0.5 });
        motes(at(spot, 0.3), 14, BLOOM, { radius: radius * 0.7, rise: 2.2, life: 1.3, tile: TILE.flame, size: 0.24, spin: 3 });
        // A garden that walks leaves nothing behind.
        if (follow) {
          underfoot(radius, SIGIL.life, GOLD, { appear: 0.5, life, core: BLOOM, alpha: 0.7 });
          volume({ follow: true, radius: radius * 0.9, end: radius, height: 0.6, life, spin: 0.2, rise: 0.5, coarseness: 3, thickness: 0.28, color: PALE_GOLD, deep: DEEP_GOLD, alpha: 0.3 });
          return;
        }
        sigil(zone, radius, SIGIL.life, GOLD, { reveal: REVEAL.spread, appear: 0.5, life, grow: 1, spin: 0.08, core: BLOOM, alpha: 0.6 });
        times(11, (index, total) => {
          const flower = ahead(spot, (index / total) * TAU + random(-0.2, 0.2), radius * (index % 2 === 0 ? 0.82 : 0.48), 0.3);
          blossom(flower, random(0.75, 1.1), seconds, index * 0.04);
        });
        // A veil of light that rises along the edge.
        volume({ x: zone.x, z: zone.z, radius: radius * 0.94, end: radius * 0.98, height: 2, life, spin: 0.15, rise: 0.9, coarseness: 3, thickness: 0.5, color: PALE_GOLD, deep: DEEP_GOLD, alpha: 0.3 });
        volume({ form: FORM.dome, x: zone.x, z: zone.z, radius: radius * 0.9, end: radius, height: 0.5, life, spin: 0.2, rise: 0.4, coarseness: 3, thickness: 0.28, rim: 1, color: PALE_GOLD, deep: DEEP_GOLD, alpha: 0.32 });
      },
      linger(zone, { radius }) {
        const spot = { x: zone.x, y: 0.2, z: zone.z };
        motes(spot, 1, Math.random() < 0.5 ? GOLD : PALE_GOLD, { radius, rise: 2.2, life: 1.3, size: 0.34 });
        // The light on the floor breathes.
        if (Math.random() < 0.2) sprite({ tile: TILE.disc, facing: FACING.floor, x: zone.x, y: 0.2, z: zone.z, life: 1.6, size: radius * 2, end: radius * 2.3, turn: random(0, TAU), color: GOLD, fade: 0xff9a5a, alpha: 0.2 });
        if (Math.random() < 0.4) motes(spot, 1, BLOOM, { radius, rise: 1.5, life: 1.4, tile: TILE.flame, size: 0.32, spin: 3 });
      },
    },
    // A wall of black wood, higher than anybody, and red thorns all over it. The hero is safe
    // in the middle, where there is nothing at all.
    thornHedge: {
      begin(zone, { inner, radius, seconds }) {
        const life = seconds + 0.2;
        const middle = (inner + radius) / 2;
        const half = (radius - inner) / 2;
        times(44, (index, total) => grow(zone, (index / total) * TAU + random(-0.04, 0.04), middle + random(-0.45, 0.45) * half, {
          height: random(1.9, 2.8), width: random(0.55, 0.78), lean: random(-0.2, 0.2), glow: 0, delay: random(0, 0.12), life, color: [WOOD, 0x2c1a12, 0x523522][index % 3],
        }));
        // Branches grow across the gaps, one way and the other.
        times(24, (index, total) => grow(zone, (index / total) * TAU, middle, {
          y: random(0.1, 0.5), height: random(1.9, 2.4), width: 0.34, lean: (index % 2 === 0 ? 1 : -1) * random(0.7, 1), isSideways: true, glow: 0, delay: random(0.06, 0.2), life, color: 0x5e3e28,
        }));
        // Outside they point at whoever comes, and the rest stand on top.
        times(34, (index, total) => grow(zone, (index / total) * TAU + random(-0.06, 0.06), index % 3 === 0 ? inner + half * 0.4 : radius - half * 0.5, {
          y: random(0.4, 1.7), height: random(0.6, 0.85), width: 0.17, lean: index % 3 === 0 ? -random(0.7, 1.1) : random(0.8, 1.25), glow: 0.7, delay: random(0.14, 0.26), life, color: THORN,
        }));
        rocks(zone, 10, { speed: radius, lift: 5, size: 0.16, color: 0x4a3a30 });
        shockwave({ x: zone.x, z: zone.z }, radius, 0xff9a80, 0x5a1010, { height: 1.2, alpha: 0.6 });
        flash({ x: zone.x, y: 1, z: zone.z }, THORN, 0.8);
      },
      linger(zone, { inner, radius }) {
        const turn = random(0, TAU);
        if (Math.random() < 0.6) motes(at(ahead({ x: zone.x, y: 0, z: zone.z }, turn, random(inner, radius), 0), 1), 1, THORN, { radius: 0.3, rise: 0.8, life: 0.9, size: 0.12 });
      },
    },
  };

  const effects = {

    // --- two hands ---

    // They close over everybody, and what they press out comes back to the hero.
    rootsCrushed(position, radius, hero) {
      times(16, (index, total) => grow(position, (index / total) * TAU, radius * random(0.55, 0.85), {
        height: random(1.6, 2.4), width: random(0.3, 0.42), lean: -random(0.35, 0.7), glow: 0.1, life: 0.9, color: index % 2 === 0 ? ROOT : 0x6a4a2c,
      }));
      rocks(position, 10, { speed: radius, lift: 6, size: 0.2, color: 0x6a5a48 });
      smoke(at(position, 0.1), 5, DUST, { size: 1.5, push: 2, alpha: 0.36 });
      shockwave(position, radius, 0xffe0b0, 0x6a4020, { height: 1 });
      motes(at(hero, 0.3), 8, GOLD, { radius: 0.7, rise: 2.2 });
      flash(at(position, 1), 0xe0b070, 0.8);
    },
    gripped,

    // --- four feet ---

    // One body gone, and another one there.
    changedShape(position, size) {
      volume({ x: position.x, z: position.z, radius: size * 0.75, end: size * 0.35, height: size * 1.5, top: 0.6, twist: 4, spin: 8, rise: 1.6, coarseness: 3, thickness: 0.6, life: 0.5, color: PALE_LEAF, deep: DEEP_LEAF, alpha: 0.85, additive: 0.7 });
      burst(at(position, size * 0.5), size * 0.75, PALE_LEAF, DEEP_LEAF, { life: 0.32, from: 0.5, additive: 0.7 });
      shockwave(position, size * 1.2, PALE_LEAF, DEEP_LEAF, { height: 0.8 });
      leaves(at(position, 0.4), 16, { radius: size * 0.7, rise: 2.6, life: 1.1 });
      smoke(at(position, 0.1), 4, 0x6f7a60, { size: 1.2, push: 2, alpha: 0.3 });
      flash(at(position, 1), LEAF, 1);
    },
    // An egg breaks: pieces of shell fly off, and the light that was in it goes up.
    hatched(position) {
      const middle = at(position, 1);
      pillar(position, PALE_GOLD, { height: 8, width: 2.8, life: 1.5, alpha: 0.75 });
      volume({ x: position.x, z: position.z, radius: 0.8, end: 2.6, height: 5, top: 0.7, twist: 3, spin: 3, rise: 1.6, coarseness: 3, thickness: 0.5, life: 1.3, color: PALE_GOLD, deep: DEEP_GOLD, alpha: 0.8 });
      burst(middle, 1.8, PALE_GOLD, DEEP_GOLD, { life: 0.5, from: 0.3, additive: 0.8 });
      shockwave(position, 4.6, PALE_GOLD, DEEP_GOLD, { height: 1 });
      rocks(middle, 18, { speed: 5.5, lift: 6, size: 0.22, color: 0xf0e4c8 });
      motes(at(position, 0.3), 34, PALE_GOLD, { radius: 1.7, rise: 3, life: 1.7, tile: TILE.star, size: 0.32, spin: 2 });
      flash(middle, PALE_GOLD, 1.6);
    },
    // Dust where it left the floor.
    leaptAt(from, to) {
      streak({ x0: from.x, z0: from.z, x1: to.x, z1: to.z }, 0xffe0b0, { y: 0.8, life: 0.22, width: 0.5, alpha: 0.7 });
      smoke({ x: from.x, y: 0.1, z: from.z }, 2, DUST, { size: 0.8, push: 1.6, alpha: 0.3 });
    },
    leapLanded(position) {
      teeth(position, { size: 1.4 });
      ring(position, 1.3, 0xffc890, { life: 0.28 });
    },
    devoured(position, isWhole) {
      for (const [size, delay] of [[3, 0], [2.4, 0.08], [1.8, 0.16]]) teeth(position, { size, color: 0xffffff, fade: 0xff4a24, delay });
      sparks(at(position, 1.2), 24, 0xe02a1c, { speed: 7, lift: 6, life: 0.6, fade: 0x5a0808 });
      shockwave(position, 3, 0xffa070, 0x7a1008, { height: 1.4 });
      if (isWhole) burst(at(position, 1), 1.6, 0xffe0c0, 0xc02a10, { life: 0.3, from: 1, additive: 0.7 });
      flash(at(position, 1.2), 0xff7a4a, 1.8);
    },
    // Hooves deep in the floor, and light that gathers with every second.
    planted(position, seconds) {
      underfoot(2, SIGIL.cracks, 0xe0a050, { appear: 0.15, life: seconds, core: 0xffe0a0 });
      rocks(position, 8, { speed: 2.6, lift: 4, size: 0.16, color: 0x6a5a48 });
      volume({ x: position.x, z: position.z, radius: 1.5, end: 1.3, height: 2, top: 0.8, spin: 1.5, rise: 0.8, coarseness: 3, thickness: 0.4, life: seconds, color: 0xffd890, deep: 0x8a4a18, alpha: 0.45 });
    },
    // Everything they did to it, all at once.
    paidBack(position, radius, share) {
      shockwave(position, radius, 0xffe0a0, 0xb03a10, { height: 1.1 + share * 1.4, life: 0.5 });
      ring(position, radius, BONE, { life: 0.4 });
      burst(at(position, 1), 1.4 + share * 1.6, 0xfff0c8, 0xd0481c, { life: 0.36, from: 0.4, additive: 0.7 });
      rocks(position, 10 + Math.round(share * 12), { speed: radius, lift: 7, size: 0.2, color: 0x6a5a48 });
      flash(at(position, 1), 0xffa050, 1 + share * 1.4);
    },
    // One horn after the other, and the big one last.
    hornsStab(position, turn, index, isLast) {
      const side = isLast ? 0 : (index % 2 === 0 ? -0.6 : 0.6);
      const from = ahead(position, turn, 1, 1);
      const to = ahead(position, turn, isLast ? 6 : 4.8, 1);
      const [dx, dz] = [Math.cos(turn) * side, -Math.sin(turn) * side];
      const line = { x0: from.x + dx, z0: from.z + dz, x1: to.x + dx, z1: to.z + dz };
      streak(line, BONE, { y: 1.1, life: 0.2, width: isLast ? 1.1 : 0.55 });
      streak(line, 0xffffff, { y: 1.1, life: 0.14, width: isLast ? 0.4 : 0.2 });
      sparks({ x: line.x1, y: 1.1, z: line.z1 }, isLast ? 14 : 6, 0xffd890, { speed: isLast ? 7 : 4.5, lift: 3, life: 0.36, yaw: turn, spread: 1.4 });
      if (isLast) shockwave({ x: line.x1, y: 0, z: line.z1 }, 2.2, BONE, 0x9a5a2c, { height: 0.8, life: 0.3 });
    },
    // The floor opens along the way, a little later the farther it is.
    floorCracked(line, width) {
      streak(line, 0xff9a4a, { life: 0.6, width: width * 0.45, y: 0.12 });
      streak(line, 0xffe8c0, { life: 0.4, width: width * 0.16, y: 0.16 });
      alongLine(line, 7, (spot, share) => {
        sigil(spot, width * 0.62, SIGIL.cracks, 0xe0a050, { reveal: REVEAL.spread, appear: 0.06 + share * 0.2, life: 1, turn: random(0, TAU), grow: 1, core: 0xffe0a0 });
        rocks(spot, 3, { speed: 2.6, lift: 6.5, size: 0.22, color: 0x6a5a48 });
        smoke(at(spot, 0.1), 1, DUST, { size: 1.4, push: 1.4, alpha: 0.36, delay: share * 0.18 });
      });
    },
    rammed(position, isWall) {
      burst(at(position, 1.1), isWall ? 1.7 : 1.3, 0xfff0c8, 0xb06a30, { life: 0.32, from: 0.5, additive: 0.6 });
      shockwave(position, isWall ? 4 : 3, BONE, 0x7a5a30, { height: 1.2, life: 0.4 });
      rocks(position, isWall ? 16 : 8, { speed: 5, lift: 7, size: 0.22, color: 0x7a6a58 });
      smoke(at(position, 0.4), 5, DUST, { size: 1.8, push: 2.6, alpha: 0.42 });
    },
    // Slabs of bone all around, standing still. No light.
    hardPlates(position, seconds) {
      underfoot(2.8, SIGIL.cracks, 0xc8a878, { appear: 0.12, life: seconds, core: BONE });
      spikes(position, 14, 2.5, { height: 1.7, width: 0.5, life: seconds, color: 0xb87040, spread: 0.06 });
      rocks(position, 8, { speed: 3, lift: 4, size: 0.18, color: 0x7a6a58 });
    },
    thrownBack(position, to) {
      streak({ x0: position.x, z0: position.z, x1: to.x, z1: to.z }, BONE, { y: 1.2, life: 0.2, width: 0.3 });
      sparks(at(to, 1), 8, 0xffd8a0, { speed: 5, lift: 3, life: 0.34 });
    },
    spiked(position) {
      spikes(position, 4, 0.5, { height: 1.2, width: 0.18, life: 0.35, color: BONE });
      sparks(at(position, 0.8), 6, 0xe03a28, { speed: 4, lift: 3, life: 0.36, fade: 0x5a0808 });
    },
    skewered(position) {
      spikes(position, 5, 0.6, { height: 2.4, width: 0.24, life: 0.4, color: BONE });
      sparks(at(position, 1), 16, 0xe03a28, { speed: 6, lift: 5, life: 0.5, fade: 0x5a0808 });
      shockwave(position, 2, BONE, 0x9a4a2c, { height: 0.9, life: 0.3 });
    },
    thrown(line, seconds) {
      streak(line, BONE, { y: 1.6, life: seconds, width: 0.9 });
      alongLine(line, 5, (spot, share) => smoke(at(spot, 1.2), 1, DUST, { size: 1, push: 1, alpha: 0.32, delay: share * seconds }));
    },
    thrownLanded(position, radius) {
      shockwave(position, radius, BONE, 0x7a5a30, { height: 1.2, life: 0.42 });
      sigil(position, radius * 0.8, SIGIL.cracks, 0xc8a060, { reveal: REVEAL.spread, appear: 0.08, life: 0.9, grow: 1, core: BONE });
      rocks(position, 12, { speed: radius, lift: 6, size: 0.2, color: 0x6a5a48 });
    },
    // What is left behind when the Druid changes, or comes back.
    partedRoots(spot, radius) {
      runners(spot, radius);
      shockwave(spot, radius, PALE_LEAF, DEEP_LEAF, { height: 0.9 });
    },
    sprouted(position, seconds) {
      underfoot(1.6, SIGIL.life, LEAF, { appear: 0.2, life: seconds, core: PALE_LEAF });
      volume({ form: FORM.dome, x: position.x, z: position.z, radius: 1, end: 1.5, height: 1.4, life: seconds, spin: 0.8, rise: 0.8, coarseness: 3, thickness: 0.4, rim: 1, color: PALE_LEAF, deep: DEEP_LEAF, alpha: 0.6 });
      leaves(at(position, 0.4), 16, { radius: 1, rise: 2.2, life: 1.2 });
      flash(at(position, 1), LEAF, 1.4);
    },
    grownBack(position, radius) {
      if (radius > 0) brambles(position, radius, { height: 2.2, life: 1.2, count: 18 });
      pillar(position, PALE_LEAF, { height: 6, width: 1.6, life: 0.6, alpha: 0.7 });
      shockwave(position, Math.max(3, radius), PALE_LEAF, DEEP_LEAF, { height: 1.4 });
      leaves(at(position, 0.3), 22, { radius: 1.2, rise: 3, life: 1.3 });
      flash(at(position, 1), PALE_LEAF, 1.8);
    },
    flowerGrew(spot) {
      ring(spot, 0.8, BLOOM, { life: 0.4 });
      motes(at(spot, 0.2), 4, BLOOM, { radius: 0.4, rise: 1.2, tile: TILE.flame, size: 0.2, spin: 3 });
    },
    flowerGlows(spot, seconds) {
      const life = seconds * 1.6;
      sprite({ tile: TILE.star, ...at(spot, 0.45), life, size: 0.75, end: 0.75, turn: 0.4, color: BLOOM, fade: BLOOM });
      sprite({ tile: TILE.flame, ...at(spot, 0.2), life, size: 0.5, end: 0.5, color: GOLD, fade: DEEP_GOLD });
      motes(at(spot, 0.4), 1, BLOOM, { radius: 0.3, rise: 1.2, life: 0.9, size: 0.14 });
    },
    flowerPicked(spot, hero) {
      streak({ x0: spot.x, z0: spot.z, x1: hero.x, z1: hero.z }, BLOOM, { y: 0.7, life: 0.3, width: 0.3 });
      motes(at(hero, 0.5), 8, BLOOM, { radius: 0.7, rise: 2, life: 0.8, size: 0.2 });
    },
    // Splinters of light where a spell met the bone.
    brokeOnCrest(position, turn, height) {
      const front = ahead(position, turn, 1.8, height * 0.55);
      sprite({ tile: TILE.crescent, ...front, life: 0.28, size: 2, end: 3.2, turn: Math.PI / 2, color: 0xffffff, fade: 0x9ac8ff });
      sparks(front, 14, 0xc8e0ff, { speed: 6, lift: 2.6, life: 0.42, yaw: turn, spread: 2.2, fade: 0x4a6ac0 });
      flash(front, 0xc8e0ff, 0.7);
    },
    clawed: raked,
    // On top of somebody who cannot get up.
    torn(position, index) {
      teeth(position, { size: 1.2 + (index % 2) * 0.3, fade: 0xe0402a });
      sparks(at(position, 0.7), 8, 0xe03a28, { speed: 5, lift: 4, life: 0.45, fade: 0x5a0808 });
    },
    // The floor shakes along the way, and whoever stood there is flat.
    hornsWentThrough(line, width, count) {
      const turn = turnOf(line);
      const end = { x: line.x1, y: 0, z: line.z1 };
      streak(line, BONE, { life: 0.34, width });
      streak(line, 0xffffff, { life: 0.24, width: width * 0.4, y: 1.1 });
      alongLine(line, 8, (spot, share) => {
        smoke(at(spot, 0.1), 2, DUST, { size: 1.5, push: 1.8, alpha: 0.38, delay: share * 0.12 });
        rocks(spot, 2, { speed: 3.4, lift: 4.5, size: 0.17, color: 0x8a7a68 });
      });
      sprite({ tile: TILE.crescent, facing: FACING.floor, ...ahead(end, turn, 0.6, 0.9), life: 0.3, size: width * 0.7, end: width * 1.4, turn, color: 0xffffff, fade: 0xe0b060 });
      shockwave(end, 2 + Math.min(5, count) * 0.25, BONE, 0x9a6a2c, { height: 1, life: 0.36, alpha: 0.75 });
      flash(at(end, 1), 0xffe0a0, 0.9 + Math.min(5, count) * 0.15);
    },
  };

  return {
    CHARGES, RELEASES, ZONES, effects,
  };
}
