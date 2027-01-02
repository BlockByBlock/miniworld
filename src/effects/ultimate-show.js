import { FACING, TILE } from './spell-fx.js';
import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import {
  TAU, ahead, alongLine, at, createStrokes, random, spotIn,
} from './spell-strokes.js';
import { ROGUE_LIGHTS, createRogueUltimates } from './ultimate-rogue.js';

// What the ultimates look like, keyed by an ability's `look`. The room goes
// dark and takes on the ultimate's own light, the camera steps back, and something
// far too big for the room comes into it. src/game/ultimate.js says when each blow
// falls; nothing here affects a fight, and nothing is left on the floor afterwards.

const TICK_SECONDS = 0.05;
// How long something takes to fall out of the sky, and how high up it starts.
const FALL_SECONDS = 0.42;
const FALL_HEIGHT = 17;
// Nothing higher than this is in the picture while the camera has stepped back.
const SHARK_TOP = 7;

// The light of the room while each of them lasts, and of the lamps in it.
const LIGHTS = {
  ...ROGUE_LIGHTS,
  skyFalls: { sky: 0xff3210, ground: 0x4a0a04, fill: 0.55, moon: 0xff5a1c, key: 0.7, fog: 0x2c0502, lamp: 0xff5a1c, power: 46 },
  endlessWinter: { sky: 0x7fc4ff, ground: 0x16364a, fill: 0.42, moon: 0xaee0ff, key: 0.36, fog: 0x0c2a40, lamp: 0x8fd8ff, power: 34 },
  timeStop: { sky: 0x7a5cc8, ground: 0x181030, fill: 0.6, moon: 0xcdb4ff, key: 0.45, fog: 0x0e0720, lamp: 0xa070ff, power: 34 },
  swordStorm: { sky: 0x7c9cf0, ground: 0x141a30, fill: 0.5, moon: 0xcfe0ff, key: 0.55, fog: 0x070b1a, lamp: 0xb8d0ff, power: 36 },
  angel: { sky: 0xe8b860, ground: 0x3a2408, fill: 0.42, moon: 0xffe2a0, key: 0.5, fog: 0x1c1204, lamp: 0xffd884, power: 52 },
  heavenHammer: { sky: 0x7c8cb0, ground: 0x2a1408, fill: 0.5, moon: 0xd8e2ff, key: 0.6, fog: 0x070a12, lamp: 0xffa060, power: 50 },
  bloodMoon: { sky: 0xff0c18, ground: 0x3c0006, fill: 0.55, moon: 0xff2430, key: 0.66, fog: 0x240004, lamp: 0xff2430, power: 40 },
  giantsAxe: { sky: 0xc0601c, ground: 0x2c1208, fill: 0.45, moon: 0xffa860, key: 0.5, fog: 0x120702, lamp: 0xff8a3a, power: 46 },
  worldBreaker: { sky: 0x8a2c08, ground: 0xff4208, fill: 0.75, moon: 0xff6a2c, key: 0.35, fog: 0x1c0601, lamp: 0xff5a14, power: 50 },
  wildHunt: { sky: 0x4a88e0, ground: 0x0c1a34, fill: 0.45, moon: 0xb4dcff, key: 0.62, fog: 0x050e20, lamp: 0x8fc8ff, power: 34 },
  jawsOfTheStorm: { sky: 0x3a8ae0, ground: 0x06202c, fill: 0.4, moon: 0xb8f0ff, key: 0.44, fog: 0x031420, lamp: 0x6fe0ff, power: 28 },
  forestWrath: { sky: 0x3cb858, ground: 0x143412, fill: 0.42, moon: 0xb8ff98, key: 0.45, fog: 0x041408, lamp: 0x7fe860, power: 40 },
  trex: { sky: 0xe06a30, ground: 0x2c1208, fill: 0.5, moon: 0xffb070, key: 0.55, fog: 0x160803, lamp: 0xff8a3c, power: 44 },
  stegosaurus: { sky: 0xc8a040, ground: 0x202c0c, fill: 0.48, moon: 0xffe0a0, key: 0.55, fog: 0x0e1004, lamp: 0xffc860, power: 42 },
  perfectShot: { sky: 0x4a5270, ground: 0x0a0a12, fill: 0.3, moon: 0xfff0c8, key: 0.2, fog: 0x020205, lamp: 0xfff0c0, power: 30 },
};

// The way that runs from left to right in the picture, so that something flat shows
// its broad side.
const ACROSS_VIEW = Math.atan2(12.2, -10.6);

const ground = ({ x, z }) => ({ x, y: 0, z });
const easeOut = (share) => 1 - (1 - share) ** 3;
const clamp01 = (value) => Math.min(1, Math.max(0, value));

// fx      sprites, chunks, decals and volumes, from spell-fx.js
// props   from ultimate-props.js
// wolves  the ghost pack
// sea     the ray, the shark, and the dolphins, from sea-props.js
// show    the other spell effects
// stage   the red dusk of Asura Strike, from asura-stage.js
export function createUltimateShow({
  fx, props, wolves, sea, show, stage, flash, shake, playSfx, isReducedMotion,
}) {
  const { sprite, chunk, decal, volume } = fx;
  const strokes = createStrokes(fx);
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, flames, rocks, spikes, pillar, sigil, underfoot, shockwave, burst, streak,
  } = strokes;
  // What is under way, or null: { look, ability, hero, center, reach, turn, time }.
  let now = null;
  let sinceTick = 0;

  // Within the walls.
  const inside = ({ x, z }) => {
    const { minX, maxX, minZ, maxZ } = now.room;
    return { x: Math.min(maxX - 0.8, Math.max(minX + 0.8, x)), y: 0, z: Math.min(maxZ - 0.8, Math.max(minZ + 0.8, z)) };
  };
  const somewhere = (inner = 0) => inside(spotIn(now.center, now.reach, inner));

  // --- what several of them share ---------------------------------------------------

  // The greatest blow of all: everything in the room jumps.
  function quake(strength = 1) {
    shake(0.55 * strength, 3.4 * strength);
    playSfx('ultimate-hit');
  }

  function blast(spot, reach, light, dark) {
    burst(at(spot, 1), reach * 0.5, 0xffffff, light, { life: 0.34, from: 0.25, additive: 0.8, thickness: 0.9 });
    burst(at(spot, 0.8), reach * 0.85, light, dark, { life: 0.75, from: 0.3, additive: 0.5, thickness: 0.85, rise: 1.1 });
    for (const [share, height, delay] of [[1.3, 2.2, 0], [1, 3.4, 0.07], [1.6, 1.2, 0.14]]) shockwave(spot, reach * share, light, dark, { height, delay, life: 0.6 });
    for (const delay of [0, 0.1, 0.22]) ring(spot, reach * 1.25, light, { delay, life: 0.6 });
    flare(at(spot, 1.4), reach * 1.5, light, { tile: TILE.burst, life: 0.24 });
    flash(at(spot, 2), light, 3);
  }

  // Everything loose in the room is thrown up.
  function upheaval(spot, reach, color) {
    rocks(spot, 34, { speed: reach * 1.1, lift: 9, size: 0.3, color, glow: 0.2 });
    smoke(at(spot, 0.1), 16, 0x6a6276, { radius: reach * 0.8, size: 2.6, push: reach * 0.8, alpha: 0.26, life: 1.2, delay: 0.3 });
  }

  // `heavy` falls so that it lands `lands` seconds from now, and stays a while.
  function drop(kind, { lands, size, stays = 0.8, tilt = 0, turn = 0, spot = now.center, ...look }) {
    props.start(kind, {
      ...look,
      delay: Math.max(0, lands - FALL_SECONDS),
      life: Math.min(lands, FALL_SECONDS) + stays,
      fade: 0.5,
      pose(place, index, time) {
        const share = clamp01(time / Math.min(lands, FALL_SECONDS));
        // It bites a little way into the floor, and trembles there.
        const after = Math.max(0, time - Math.min(lands, FALL_SECONDS));
        const tremble = Math.sin(after * 46) * 0.05 * Math.max(0, 1 - after * 4);
        place.position.set(spot.x, 0.05 + (1 - share * share) * FALL_HEIGHT, spot.z);
        place.rotation.set(0, turn, tilt * (1 - share) + tremble);
        place.scale.setScalar(size);
      },
    });
  }

  // Light gathering on the hero before anything happens.
  function summon(color, core, design) {
    const { hero, ability } = now;
    underfoot(3, design, color, { appear: 0.45, life: ability.first + 0.3, spin: 1.6, core });
    pillar(hero, color, { height: 11, width: 2.4, life: ability.first + 0.2, alpha: 0.7 });
    times(36, () => {
      const angle = random(0, TAU);
      const seconds = random(0.35, 0.75);
      const reach = random(4, 8);
      sprite({
        tile: TILE.streak, facing: FACING.travel, x: hero.x + Math.sin(angle) * reach, y: random(0.2, 4), z: hero.z + Math.cos(angle) * reach,
        vx: -Math.sin(angle) * (reach / seconds), vy: 0, vz: -Math.cos(angle) * (reach / seconds), delay: random(0, 0.35), life: seconds, size: 0.2, end: 0.06, stretch: 8, color, fade: core,
      });
    });
    ring(hero, 6, color, { life: 0.6, from: 1.6 });
    flash(at(hero, 1.6), color, 2);
  }

  const secondsOfBlows = ({ first, count = 0, every = 0 }) => first + Math.max(0, count - 1) * every;
  const lastBlow = () => secondsOfBlows(now.ability) + (now.ability.finale?.after ?? 0);

  // --- each of them ----------------------------------------------------------------

  const SHOWS = {
    ...createRogueUltimates({
      now: () => now, strokes, fx, props, show, stage, flash, shake, playSfx, isReducedMotion, summon, blast, quake, somewhere, inside, lastBlow,
    }),

    skyFalls: {
      begin({ ability }) {
        summon(0xff4a14, 0xffe0a0, SIGIL.fire);
        this.meteor(ability.first, 1);
      },
      meteor(lands, side) {
        const { center, reach } = now;
        const seconds = Math.min(lands, 1.05);
        const size = reach * 0.42;
        const from = { x: -10 * side, y: 21, z: -12 };
        sigil(center, now.fit * 0.98, SIGIL.fire, 0xff3a0c, { appear: lands * 0.8, life: lands + 0.1, spin: 0.8 * side, grow: 1, core: 0xffd890, alpha: 0.9 });
        floorGlow(center, reach * 0.8, 0xff3a0c, { life: lands, alpha: 0.5 });
        props.start('orb', {
          delay: lands - seconds, life: seconds + 0.18, fade: 0.18, color: 0x8a4630, deep: 0x1c0806, vein: 0xff9a28, veins: 1, grain: 0.3,
          pose(place, index, time) {
            const left = 1 - clamp01(time / seconds);
            place.position.set(center.x + from.x * left, size * 0.4 + from.y * left, center.z + from.z * left);
            place.rotation.set(time * 2.4, 0, time * 1.7);
            place.scale.setScalar(size);
          },
        });
        const speed = { vx: -from.x / seconds, vy: -from.y / seconds, vz: -from.z / seconds };
        const start = { x: center.x + from.x, y: size * 0.4 + from.y, z: center.z + from.z, delay: lands - seconds, life: seconds * 1.25 };
        volume({ form: FORM.sphere, ...start, ...speed, radius: size * 1.2, height: 1.1, coarseness: 2, thickness: 0.6, rise: -2.2, spin: 3, color: 0xffb040, deep: 0xd02c06, additive: 0.9, alpha: 0.9 });
        times(46, (index, total) => {
          const along = index / total;
          sprite({
            tile: TILE.blast, x: start.x - from.x * along + random(-1.4, 1.4), y: start.y - from.y * along + random(-1, 1.4), z: start.z - from.z * along + random(-1.4, 1.4),
            vy: 1.4, delay: start.delay + seconds * along, life: random(0.4, 0.8), size: size * 1.1, end: 0.6, turn: random(0, TAU), spin: random(-2, 2), color: 0xff8a2a, fade: 0x8a1405, alpha: 0.7, additive: 0.7,
          });
        });
      },
      tick() {
        // Burning sky: embers come down everywhere, and what burns goes on burning.
        times(4, () => {
          const { x, z } = somewhere();
          sprite({ tile: TILE.streak, facing: FACING.travel, x: x - 2, y: random(7, 11), z: z - 2, vx: 3, vy: -10, vz: 3, life: 0.9, size: 0.16, end: 0.08, stretch: 6, color: 0xffa040, fade: 0xff3a0c });
        });
        if (now.time > now.ability.first) flames(at(somewhere(), 0.1), 3, { radius: 1.2, rise: 4.4, size: 1.5, life: 0.7 });
      },
      blow({ part }) {
        const { center, reach, ability } = now;
        blast(center, reach, 0xffa040, 0xb01c04);
        upheaval(center, reach, 0x8a3a18);
        for (const [radius, height] of [[0.9, 3.4], [0.5, 6]]) {
          volume({ x: center.x, z: center.z, radius: reach * radius * 0.6, end: reach * radius, height, top: 0.85, twist: 0.7, spin: 1.4, rise: 2.2, coarseness: 6, thickness: 0.55, life: 1.3, color: 0xffb040, deep: 0xc01e04, alpha: 0.85, additive: 0.7 });
        }
        flames(at(center, 0.2), 34, { radius: reach * 0.8, rise: 7, size: 2, life: 1 });
        sparks(at(center, 1), 60, 0xffc060, { speed: 15, lift: 14, life: 1.1, size: 0.16, fade: 0xe03408 });
        quake();
        if (part === 'blow' && ability.again) this.meteor(ability.again.after, -1);
      },
    },

    endlessWinter: {
      begin({ ability, reach }) {
        summon(0x8fd8ff, 0xffffff, SIGIL.frost);
        const { center, fit } = now;
        const storm = { x: center.x, z: center.z, delay: ability.first * 0.6, life: lastBlow() + 0.6 };
        for (const [share, height, spin, alpha] of [[1.05, 6, 2.4, 0.62], [0.68, 7.5, -3.2, 0.42], [0.3, 9, 5, 0.42]]) {
          volume({ ...storm, radius: reach * share * 0.4, end: reach * share, height, top: 1.15, twist: 2, spin, rise: 0.6, coarseness: 5, thickness: 0.44, color: 0xe4f6ff, deep: 0x3a8ae0, alpha, additive: 0.7 });
        }
        sigil(center, fit, SIGIL.rime, 0x8fd8ff, { reveal: REVEAL.spread, appear: 1.4, delay: ability.first * 0.6, life: lastBlow() + 0.4, turn: random(0, TAU), grow: 1, additive: 0.4, alpha: 0.7, core: 0xd8f2ff });
      },
      tick() {
        if (now.time < now.ability.first * 0.6) return;
        times(13, (index) => {
          const spot = somewhere(1.5);
          const turn = Math.atan2(spot.x - now.center.x, spot.z - now.center.z);
          const isFlake = index % 3 > 0;
          sprite({
            tile: isFlake ? TILE.star : TILE.streak, facing: isFlake ? FACING.camera : FACING.travel, x: spot.x, y: random(0.3, 6), z: spot.z,
            vx: Math.cos(turn) * 13, vy: random(-4, -1), vz: -Math.sin(turn) * 13, life: random(0.5, 0.9), size: isFlake ? random(0.26, 0.6) : 0.16, end: 0.1, spin: random(-5, 5), stretch: isFlake ? 1 : 7,
            color: 0xffffff, fade: 0xb8e6ff,
          });
        });
        // White gusts, so thick that the room is gone for a moment.
        if (Math.random() < 0.7) {
          const spot = somewhere(2);
          const turn = Math.atan2(spot.x - now.center.x, spot.z - now.center.z);
          sprite({
            tile: TILE.smoke, x: spot.x, y: random(0.6, 3), z: spot.z, vx: Math.cos(turn) * 8, vy: 0.3, vz: -Math.sin(turn) * 8, life: 1.1, size: 2.4, end: 6, turn: random(0, TAU), spin: random(-1, 1), color: 0xd0ecff, alpha: 0.3, additive: 0.8,
          });
        }
        if (Math.random() < 0.6) {
          const spot = somewhere();
          chunk({ x: spot.x, y: 8, z: spot.z, vy: -17, life: 0.46, width: 0.24, height: 1.2, leanX: 0.2, leanZ: 1, lean: 0.2, color: 0xcdf0ff });
          spikes(spot, 3, 0.35, { height: 1.1, width: 0.24, life: 0.8, delay: 0.42 });
        }
      },
      blow({ part, index, enemies }) {
        const { center: hero, reach } = now;
        if (part === 'again') {
          // Every bit of ice in the room breaks at once.
          blast(hero, reach, 0xd8f4ff, 0x2f86e0);
          times(70, () => chunk({
            ...at(somewhere(), random(0.4, 2)), vx: random(-10, 10), vy: random(3, 12), vz: random(-10, 10), life: random(0.7, 1.2), width: random(0.16, 0.34), height: random(0.5, 1.2),
            gravity: 15, spin: random(6, 16), leanX: random(-1, 1), leanZ: random(-1, 1), color: 0xcdf0ff,
          }));
          quake();
          return;
        }
        ring(hero, reach, 0xbfeaff, { life: 0.7 });
        const isLoud = index % 3 === 0;
        for (const enemy of enemies) spikes(enemy, 6, 0.9, { height: 1.3, width: 0.3, life: 0.8 });
        shake(isLoud ? 0.22 : 0.08, isLoud ? 1.6 : 0.5);
        playSfx(isLoud ? 'glacial-nova' : 'frost-impact');
        if (!isLoud) return;
        shockwave(hero, reach, 0xd8f4ff, 0x2f86e0, { height: 2, life: 0.6 });
        flash(at(hero, 2), 0xaee4ff, 2);
      },
    },

    timeStop: {
      begin({ hero, ability, reach, seconds }) {
        underfoot(3, SIGIL.mirror, 0xb890ff, { appear: 0.3, life: 1, spin: 2, core: 0xffffff });
        for (const delay of [0, 0.12, 0.24]) {
          volume({ form: FORM.dome, x: hero.x, z: hero.z, delay, radius: 0.5, end: reach * 1.4, height: 0.6, life: 0.9, coarseness: 3, thickness: 0.8, rim: 1, color: 0xf0e4ff, deep: 0x7a40f0, alpha: 0.7 - delay });
        }
        // A clock as big as the room. Its hands stand still in jerks.
        const face = now.fit * 0.86;
        const stopped = ability.first + ability.stop.seconds;
        const { center } = now;
        sigil(center, face * 1.1, SIGIL.ward, 0x9a6cff, { appear: 0.5, life: seconds - 0.3, spin: 0.05, grow: 1, alpha: 0.6, core: 0xf4ecff });
        for (let hour = 0; hour < 12; hour += 1) {
          const turn = (hour / 12) * TAU;
          const big = hour % 3 === 0;
          chunk({ x: center.x + Math.sin(turn) * face, y: 0.1, z: center.z + Math.cos(turn) * face, delay: hour * 0.03, life: stopped, width: big ? 0.5 : 0.3, height: big ? 2.2 : 1.1, leanX: 0, leanZ: 0, glow: 1, color: 0xd8c0ff });
        }
        props.start('hand', {
          life: stopped + 0.35, count: 2, fade: 0.5, color: 0xf4ecff, deep: 0x8a5cf0, vein: 0xe0ccff, veins: 0.35,
          pose(place, index, time) {
            // Once a second it jumps, and at the end it races.
            const second = Math.floor(time) + easeOut(clamp01((time % 1) * 6));
            const rush = Math.max(0, time - stopped + 0.5) ** 2 * 40;
            const isLong = index === 0;
            // Never quite nothing, or its light would have no direction.
            const long = face * (isLong ? 0.95 : 0.6) * Math.max(0.01, easeOut(clamp01(time * 2.5)));
            place.position.set(center.x, isLong ? 0.62 : 0.44, center.z);
            place.rotation.set(0, -(second * (isLong ? 0.52 : 0.09) + rush * (isLong ? 1 : 0.2)) + (isLong ? 0 : 2.1), 0);
            place.scale.set(long * 0.85, 1, long);
          },
        });
      },
      tick() {
        // Dust that hangs in the air and does not move.
        times(2, () => sprite({ tile: TILE.star, ...at(somewhere(), random(0.3, 3.6)), life: 1.6, size: random(0.1, 0.26), end: 0.08, color: 0xe4d4ff, fade: 0x9a70ff }));
        const second = Math.floor(now.time);
        if (second === now.second || now.time > now.ability.first + now.ability.stop.seconds) return;
        now.second = second;
        ring(now.center, now.fit, 0xb890ff, { life: 0.9, alpha: 0.6 });
        playSfx('time-tick');
      },
      blow({ enemies }) {
        const { center: hero, reach } = now;
        props.end('hand', 0.3);
        blast(hero, reach, 0xe8d8ff, 0x6a28f0);
        for (const enemy of enemies) {
          burst(at(enemy, 1), 1.7, 0xffffff, 0x8a4cff, { life: 0.5, delay: 0.05 });
          times(4, (index) => sprite({ tile: TILE.crescent, ...at(enemy, 1), delay: index * 0.05, life: 0.26, size: 1.3, end: 3, turn: random(0, TAU), color: 0xffffff, fade: 0x9a5cff }));
        }
        // The air itself comes apart like a mirror.
        times(60, () => chunk({
          ...at(somewhere(), random(0.5, 4)), vx: random(-7, 7), vy: random(0, 7), vz: random(-7, 7), life: random(0.7, 1.2), width: random(0.15, 0.45), height: random(0.4, 1), gravity: 12, spin: random(5, 14),
          leanX: random(-1, 1), leanZ: random(-1, 1), glow: 1, color: 0xdcc8ff,
        }));
        quake();
      },
    },

    swordStorm: {
      begin({ hero, ability, reach }) {
        summon(0xbcd2ff, 0xffffff, SIGIL.glory);
        const over = lastBlow();
        const wide = Math.min(reach * 0.62, 6);
        const COUNT = 10;
        props.start('sword', {
          life: over + 0.25, count: COUNT, fade: 0.25, color: 0xe4eeff, deep: 0x34509c, vein: 0xb8d4ff, veins: 0.5, grain: 0.35,
          pose(place, index, time) {
            const turn = (index / COUNT) * TAU;
            const risen = easeOut(clamp01((time - index * 0.04) / (ability.first * 0.8)));
            const flying = clamp01((time - ability.first * 0.85) / 0.5);
            const inner = index % 2 === 0;
            const angle = turn + flying * (time - ability.first * 0.85) * (inner ? 5.2 : -4.1);
            const distance = 2.4 + flying * ((inner ? wide * 0.55 : wide) - 2.4 + Math.sin(time * 2.6 + index) * 0.8);
            place.position.set(hero.x + Math.sin(angle) * distance, -3 + risen * 4 + flying * (inner ? 0.3 : 0.7), hero.z + Math.cos(angle) * distance);
            // They stand up around the hero, then lie down and cut.
            place.rotation.set((inner ? 1 : -1) * flying * 1.5, angle + Math.PI / 2, 0);
            place.scale.setScalar(1.5 + flying * 0.35);
          },
        });
        const wind = { follow: true, delay: ability.first * 0.8, life: over - ability.first * 0.8 + 0.2, coarseness: 5, rise: 0.6 };
        volume({ ...wind, radius: wide * 0.5, end: wide * 1.1, height: 2.6, top: 1.2, twist: 2.4, spin: 9, thickness: 0.46, color: 0xe4eeff, deep: 0x4a70e0, alpha: 0.5, additive: 0.8 });
        volume({ ...wind, radius: wide * 0.3, end: wide * 0.6, height: 5, top: 1.7, twist: 3.4, spin: -12, thickness: 0.4, color: 0xf4f8ff, deep: 0x7090f0, alpha: 0.4, additive: 0.8 });
      },
      tick() {
        if (now.time < now.ability.first || now.time > lastBlow()) return;
        times(5, () => {
          const angle = random(0, TAU);
          const distance = random(2, now.reach * 0.7);
          sprite({
            tile: TILE.streak, facing: FACING.travel, x: now.hero.x + Math.sin(angle) * distance, y: random(0.4, 2.4), z: now.hero.z + Math.cos(angle) * distance, vx: Math.cos(angle) * 17, vy: 0, vz: -Math.sin(angle) * 17,
            life: 0.3, size: 0.24, end: 0.05, stretch: 9, color: 0xf0f6ff, fade: 0x7090ff,
          });
        });
      },
      blow({ part, enemies, index }) {
        const { hero, reach, turn, ability } = now;
        if (part === 'blow') {
          for (const enemy of enemies) show.slashed(enemy, index);
          shake(0.12, 0.7);
          playSfx('blade-rush');
          return;
        }
        if (part === 'finale') {
          // One cut through everything, from wall to wall.
          sprite({ tile: TILE.swirl, facing: FACING.floor, x: hero.x, y: 1.1, z: hero.z, life: 0.45, size: reach * 1.4, end: reach * 3, spin: -20, color: 0xffffff, fade: 0x80a4ff });
          for (const [height, delay] of [[0.9, 0], [1.5, 0.05]]) {
            sprite({ tile: TILE.crescent, facing: FACING.floor, x: hero.x, y: height, z: hero.z, delay, life: 0.4, size: reach, end: reach * 3, turn, spin: 14, color: 0xf0f6ff, fade: 0x6088ff });
          }
          blast(hero, reach, 0xdce8ff, 0x3a5cd0);
          for (const enemy of enemies) show.slashed(enemy, 3);
          quake(0.85);
          if (ability.again) this.rain(ability.again.after, enemies);
          return;
        }
        for (const spot of now.marks) {
          shockwave(spot, 2.6, 0xe4eeff, 0x4a70e0, { height: 1.2 });
          sparks(at(spot, 0.3), 8, 0xdce8ff, { speed: 6, lift: 6 });
        }
        blast(hero, reach * 0.8, 0xe8f0ff, 0x4060d0);
        upheaval(hero, reach * 0.7, 0x9d96b4);
        quake();
      },
      // Point first out of the sky, one into everybody and the rest all around.
      rain(lands, enemies) {
        const { center, reach } = now;
        const COUNT = 12;
        now.marks = Array.from({ length: COUNT }, (_, index) => {
          if (enemies[index]) return ground(enemies[index]);
          const angle = (index / COUNT) * TAU;
          return inside({ x: center.x + Math.sin(angle) * reach * 0.6, z: center.z + Math.cos(angle) * reach * 0.6 });
        });
        const { marks } = now;
        props.start('sword', {
          delay: lands - FALL_SECONDS, life: FALL_SECONDS + 0.75, count: COUNT, fade: 0.4, color: 0xe4eeff, deep: 0x34509c, vein: 0xb8d4ff, veins: 0.5, grain: 0.35,
          pose(place, index, time) {
            const share = clamp01(time / FALL_SECONDS);
            place.position.set(marks[index].x, 3.4 + (1 - share * share) * FALL_HEIGHT, marks[index].z);
            place.rotation.set(Math.PI, index * 1.7, 0);
            place.scale.setScalar(1.45);
          },
        });
      },
    },

    angel: {
      begin({ hero, ability, seconds, heroBody }) {
        summon(0xffd070, 0xffffff, SIGIL.glory);
        const open = ability.first * 0.55;
        const over = ability.first + ability.form.seconds;
        const EACH = 11;
        props.start('feather', {
          delay: open, life: over - open + 0.35, count: EACH * 2, fade: 0.6, color: 0xfff6e0, deep: 0xc88a28, vein: 0xffe8a8, veins: 0.3, solid: 0.8,
          pose(place, index, time) {
            const side = index < EACH ? 1 : -1;
            const along = (index % EACH) / (EACH - 1);
            const spread = easeOut(clamp01(time / 0.55));
            const beat = Math.sin(time * 3.4 + along * 0.9) * 0.16;
            // The long ones reach out to the side, the short ones hang down.
            const fan = side * (0.25 + along * 2 * spread + beat * spread);
            const yaw = heroBody.rotation.y;
            const back = -0.42;
            const out = side * (0.2 + along * 0.25);
            place.position.set(
              hero.x + Math.sin(yaw) * back + Math.cos(yaw) * out, 2.05 + along * 0.55, hero.z + Math.cos(yaw) * back - Math.sin(yaw) * out,
            );
            place.rotation.set(0.32, yaw, Math.PI + fan);
            const long = (1.7 + Math.sin(along * Math.PI * 0.82) * 2.6) * (0.3 + spread * 0.7);
            place.scale.set(long * 0.62, long, long * 0.9);
          },
        });
        underfoot(2.6, SIGIL.glory, 0xffc850, { delay: ability.first * 0.8, appear: 0.5, life: seconds - ability.first, spin: 0.5, core: 0xffffff, alpha: 0.85 });
        volume({ follow: true, delay: ability.first * 0.7, life: ability.form.seconds, radius: 1.3, end: 1.7, height: 7, top: 1.5, twist: 1.4, spin: 0.9, rise: 1.2, coarseness: 3, thickness: 0.44, color: 0xfff4d0, deep: 0xe0a030, alpha: 0.42 });
      },
      tick() {
        const { hero } = now;
        motes(at(hero, 0.3), 2, 0xffe8a8, { radius: 1.7, rise: 3, life: 1.2, tile: TILE.star, size: 0.28, spin: 3 });
        if (Math.random() < 0.5) {
          const spot = somewhere();
          sprite({ tile: TILE.flame, x: spot.x, y: 6, z: spot.z, vx: random(-0.7, 0.7), vy: -2, vz: random(-0.7, 0.7), life: 2.4, size: 0.4, end: 0.3, turn: random(0, TAU), spin: random(-1.4, 1.4), color: 0xffffff, fade: 0xffd070, alpha: 0.8 });
        }
        // The halo.
        sprite({ tile: TILE.ring, facing: FACING.floor, x: hero.x, y: 2.95 * (now.heroBody.scale.y || 1), z: hero.z, life: 0.12, size: 1.1, end: 1.15, color: 0xfff0b8 });
      },
      blow({ part, enemies }) {
        const { hero, reach } = now;
        if (part !== 'again') return;
        blast(hero, reach, 0xfff0c0, 0xe0901c);
        for (const enemy of enemies) pillar(enemy, 0xffe8a8, { height: 12, width: 2.2, life: 0.9 });
        quake();
      },
      sweep({ turn, enemies }) {
        const { hero, reach } = now;
        const seconds = 0.42;
        // A wave of light as wide as the room goes out from the swing.
        for (const [offset, size, delay] of [[0, 1, 0], [0, 0.7, 0.05], [0.7, 0.8, 0.03], [-0.7, 0.8, 0.03]]) {
          sprite({
            tile: TILE.crescent, facing: FACING.floor, x: hero.x, y: 0.9, z: hero.z, vx: Math.sin(turn + offset) * (reach / seconds), vz: Math.cos(turn + offset) * (reach / seconds), delay, life: seconds,
            size: 3 * size, end: reach * 1.3 * size, turn: turn + offset - Math.PI / 2, color: 0xfff8e0, fade: 0xffb83a,
          });
        }
        shockwave(hero, reach, 0xfff2c8, 0xe0a02c, { height: 1.6, life: 0.5, alpha: 0.7 });
        for (const enemy of enemies) {
          pillar(enemy, 0xffe8a8, { height: 6, width: 1.4, life: 0.5, delay: 0.12 });
          flare(at(enemy, 1.1), 2.6, 0xfff0c0, { tile: TILE.burst, delay: 0.12 });
        }
        flash(at(hero, 1.6), 0xffe0a0, 1.5);
        shake(0.2, 1.6);
        playSfx('ward-burst');
      },
    },

    heavenHammer: {
      begin({ center, reach, ability }) {
        summon(0xa8b8d8, 0xffffff, SIGIL.shield);
        sigil(center, now.fit * 0.95, SIGIL.shield, 0xcad8ff, { appear: ability.first * 0.8, life: ability.first + 0.1, spin: 0.9, grow: 1, core: 0xffffff });
        pillar(center, 0xcad8ff, { height: 20, width: reach * 0.7, life: ability.first, alpha: 0.4 });
        this.strike(ability.first);
      },
      strike(lands) {
        drop('hammer', { lands, size: Math.min(now.fit * 0.26, 2.4), stays: 0.95, tilt: 0.5, turn: 0.75, color: 0xb4c0d6, deep: 0x1c2230, vein: 0xff8a34, veins: 0.7, grain: 0.17 });
      },
      tick() {
        if (now.time < now.ability.first) return;
        motes(at(somewhere(), 0.2), 2, 0xffa050, { radius: 1, rise: 3, life: 1.2, tile: TILE.star, size: 0.32, spin: 3 });
      },
      blow({ part }) {
        const { hero, center, reach, ability } = now;
        blast(center, reach, 0xa8b6d4, 0x3a4664);
        upheaval(center, reach, 0x8a90a0);
        sigil(center, now.fit, SIGIL.cracks, 0xff8a34, { reveal: REVEAL.spread, appear: 0.15, life: 1.2, turn: random(0, TAU), grow: 1, core: 0xffe8d0 });
        sparks(at(center, 1), 60, 0xffa050, { speed: 14, lift: 13, life: 1, size: 0.16 });
        // Its light heals whoever it does not hit.
        volume({ follow: true, radius: 1.2, end: 0.9, height: 4.6, top: 0.8, twist: 4, spin: 3, rise: 1.4, coarseness: 3, thickness: 0.45, life: 1.3, color: 0xf4ffd0, deep: 0x8fc040, alpha: 0.7 });
        motes(at(hero, 0.3), 22, 0xe0ffb0, { radius: 1.2, rise: 3, tile: TILE.star, size: 0.3 });
        quake(1.1);
        if (part === 'blow' && ability.again) this.strike(ability.again.after);
      },
    },

    bloodMoon: {
      begin({ hero, ability, seconds }) {
        summon(0xff2430, 0xffc0a0, SIGIL.blood);
        const { form, again, first } = ability;
        const falls = first + form.seconds;
        // It hangs low behind the room, wherever the hero goes.
        props.start('orb', {
          life: falls + (again ? 0.4 : 0.2), fade: again ? 0.16 : 0.8, color: 0xff5a48, deep: 0x6a0410, vein: 0xb01820, veins: 0.4, grain: 0.2,
          pose(place, index, time) {
            const risen = easeOut(clamp01(time / 1.4));
            const fall = again ? clamp01((time - falls + 0.45) / 0.55) ** 2 : 0;
            place.position.set(hero.x - 10 * (1 - fall), (-7 + risen * 9) * (1 - fall) + fall * 1.5, hero.z - 11.4 * (1 - fall));
            place.rotation.set(0.4, time * 0.07, 0);
            place.scale.setScalar(4.4 + fall * 1.2);
          },
        });
        underfoot(3, SIGIL.blood, 0xff1c28, { delay: first * 0.8, appear: 0.6, life: seconds - first, spin: 0.7, core: 0xff9080, alpha: 0.8 });
        volume({ follow: true, delay: first * 0.7, life: form.seconds, radius: 0.9, end: 1.35, height: 4.4, top: 0.4, bulge: 0.24, twist: 1.4, spin: 2.4, rise: 1.6, coarseness: 2, thickness: 0.52, color: 0xff5040, deep: 0xa80410, alpha: 0.6, additive: 0.85 });
        for (const delay of [0.7, 0.85, 1]) volume({ form: FORM.dome, x: hero.x, z: hero.z, delay, radius: 0.6, end: 9, height: 0.6, life: 0.7, coarseness: 3, thickness: 0.72, rim: 1, color: 0xff7060, deep: 0xb00410, alpha: 0.6 });
      },
      tick() {
        const { hero } = now;
        flames(at(hero, 0.2), 1, { radius: 1, rise: 4, size: 1.3, color: 0xff2a24, fade: 0x700010 });
        times(2, () => {
          const spot = somewhere();
          sprite({ tile: TILE.glow, x: spot.x, y: 0.2, z: spot.z, vx: (hero.x - spot.x) * 0.5, vy: 1.3, vz: (hero.z - spot.z) * 0.5, life: 1.4, size: 0.24, end: 0.06, color: 0xff3a40, fade: 0x8a0410 });
        });
      },
      blow({ part }) {
        const { hero, reach } = now;
        if (part !== 'again') return;
        blast(hero, reach, 0xff6050, 0x9a0410);
        upheaval(hero, reach, 0x8a2a28);
        quake(1.1);
      },
      sweep({ turn, enemies }) {
        const { hero, reach } = now;
        sprite({ tile: TILE.swirl, facing: FACING.floor, x: hero.x, y: 1, z: hero.z, life: 0.36, size: reach, end: reach * 2.3, turn, spin: -16, color: 0xff8070, fade: 0xb00414, alpha: 0.9 });
        for (const [height, delay] of [[0.7, 0], [1.7, 0.05]]) {
          sprite({ tile: TILE.crescent, facing: FACING.floor, x: hero.x, y: height, z: hero.z, delay, life: 0.34, size: reach * 0.6, end: reach * 2, turn: turn - 1.2, spin: 9, color: 0xffd0c0, fade: 0xff1c28 });
        }
        shockwave(hero, reach, 0xff7060, 0x9a0410, { height: 1.4, life: 0.45, alpha: 0.7 });
        for (const enemy of enemies) {
          show.slashed(enemy, random(0, 6));
          show.drained(at(enemy, 0), hero);
        }
        rocks(hero, 8, { speed: 7, lift: 6, size: 0.22, color: 0x8a5a58 });
        flash(at(hero, 1.6), 0xff2a30, 1.5);
        shake(0.24, 1.8);
        playSfx('axe');
      },
    },

    giantsAxe: {
      begin({ ability }) {
        summon(0xff8a3a, 0xffe0b0, SIGIL.blood);
        this.chop(ability.first, ACROSS_VIEW - 0.4);
      },
      chop(lands, turn) {
        const { center, reach } = now;
        now.cut = turn;
        const half = { x: Math.sin(turn) * reach, z: Math.cos(turn) * reach };
        // Its shadow, from wall to wall.
        streak({ x0: center.x - half.x, z0: center.z - half.z, x1: center.x + half.x, z1: center.z + half.z }, 0xff7a2c, { y: 0.24, life: lands, width: 1.1, alpha: 0.8 });
        drop('axe', { lands, size: Math.min(now.fit * 0.27, 2.5), stays: 0.95, tilt: 0.7, turn: turn - Math.PI / 2, color: 0xb8a8a4, deep: 0x32242a, vein: 0xff9a3c, veins: 1, grain: 0.17 });
      },
      tick() {
        if (now.time > now.ability.first) flames(at(somewhere(), 0.1), 1, { radius: 0.5, rise: 3.4, size: 1.1 });
      },
      blow({ part }) {
        const { center, reach, cut, ability } = now;
        const half = { x: Math.sin(cut) * reach * 1.15, z: Math.cos(cut) * reach * 1.15 };
        const line = { x0: center.x - half.x, z0: center.z - half.z, x1: center.x + half.x, z1: center.z + half.z };
        // The room comes apart along the edge, and fire stands in the gap.
        alongLine(line, 13, (spot, share, index) => {
          const delay = Math.abs(share - 0.5) * 0.22;
          sigil(spot, 1.9, SIGIL.cracks, 0xff6a24, { reveal: REVEAL.spread, appear: 0.1, delay, life: 1.2, turn: random(0, TAU), grow: 1, core: 0xffe0a0 });
          if (index % 2 === 0) volume({ x: spot.x, z: spot.z, delay, life: 0.95, radius: 0.6, end: 1, height: 5, top: 0.5, bulge: 0.2, twist: 1, spin: 2, rise: 2.6, coarseness: 2, thickness: 0.6, color: 0xffb050, deep: 0xc02c08, alpha: 0.95, additive: 0.7 });
          for (const side of [-1, 1]) {
            chunk({
              x: spot.x + Math.cos(cut) * side * 1.1, y: 0.1, z: spot.z - Math.sin(cut) * side * 1.1, delay, life: random(0.9, 1.4), width: random(0.7, 1.1), height: random(1.3, 2.4),
              leanX: Math.sin(cut) * side, leanZ: Math.cos(cut) * side, lean: random(0.4, 0.7), glow: 0.12, color: 0xa08a86,
            });
          }
        });
        blast(center, reach * 0.85, 0xffc080, 0xb8340c);
        upheaval(center, reach, 0xa08a86);
        sparks(at(center, 1), 50, 0xffb060, { speed: 13, lift: 12, life: 0.9, size: 0.15, fade: 0xd03408 });
        quake(1.1);
        if (part === 'blow' && ability.again) this.chop(ability.again.after, cut + 0.95);
      },
    },

    worldBreaker: {
      begin({ center, reach, ability, seconds }) {
        summon(0xff6a1c, 0xffe0a0, SIGIL.cracks);
        // Cracks run from the hero to every wall, and glow until it is over.
        now.vents = Array.from({ length: 18 }, (_, index) => {
          const angle = index * 2.39996;
          const distance = reach * Math.sqrt((index + 0.6) / 18);
          return inside({ x: center.x + Math.sin(angle) * distance, z: center.z + Math.cos(angle) * distance });
        });
        const glow = { reveal: REVEAL.spread, grow: 1, life: seconds - 0.6 };
        sigil(center, now.fit * 1.1, SIGIL.cracks, 0x060204, { ...glow, appear: ability.first, turn: 1, additive: 0, alpha: 0.9, core: 0x060204 });
        sigil(center, now.fit * 1.1, SIGIL.cracks, 0xff5a14, { ...glow, appear: ability.first, turn: 1, core: 0xffe090 });
        now.vents.forEach((spot, index) => {
          if (index % 2 === 0) sigil(spot, 2.8, SIGIL.cracks, 0xff5a14, { ...glow, delay: 0.2 + index * 0.05, appear: 0.4, life: seconds - 1.2, turn: random(0, TAU), core: 0xffe090 });
        });
      },
      tick() {
        rocks(somewhere(), 1, { speed: 1, lift: 5, size: 0.2, color: 0x8a5a48, glow: 0.3 });
        const spot = now.vents[Math.floor(Math.random() * now.vents.length)];
        flames(at(spot, 0.1), 2, { radius: 0.5, rise: 3.6, size: 1.1 });
        if (Math.random() < 0.3) shake(0.07, 0);
      },
      blow({ part, index }) {
        const { center, reach, vents } = now;
        const isLast = part === 'again';
        const strength = isLast ? 4 : index + 1;
        // More of them each time, and higher.
        vents.slice(0, isLast ? 18 : 5 + index * 4).forEach((spot, number) => {
          const delay = number * 0.014;
          if (number < 11) {
            volume({
              x: spot.x, z: spot.z, delay, radius: 0.6, end: 0.8 + strength * 0.14, height: 3.6 + strength * 1.5, top: 1.4, bulge: -0.2, twist: 2.4, spin: 4, rise: 2.8, coarseness: 2, thickness: 0.6, life: 0.85,
              color: 0xffb040, deep: 0xc82404, alpha: 0.95, additive: 0.7,
            });
          }
          sparks(at(spot, 0.4), 3 + strength, 0xffc060, { speed: 4, lift: 9 + strength * 2, life: 0.9, delay, size: 0.14, fade: 0xe03408 });
          flames(at(spot, 0.2), 2, { radius: 0.7, rise: 6 + strength, size: 1.7, delay });
          floorGlow(spot, 1.6, 0xff4a10, { life: 0.8, delay });
        });
        if (isLast) {
          blast(center, reach, 0xffb050, 0xb82404);
          upheaval(center, reach, 0xa06a50);
        } else {
          shockwave(center, reach * (0.7 + strength * 0.18), 0xffb060, 0xb02408, { height: 1 + strength * 0.4, life: 0.6 });
          rocks(center, 10 * strength, { speed: reach * 0.9, lift: 6 + strength, size: 0.26, color: 0xa06a50, glow: 0.3 });
          flash(at(center, 2), 0xff7a24, 1.2 + strength * 0.5);
        }
        quake(isLast ? 1.1 : 0.4 + strength * 0.18);
      },
    },

    wildHunt: {
      begin({ hero, turn, reach, ability }) {
        summon(0x8fc8ff, 0xffffff, SIGIL.pack);
        for (const delay of [0, 0.18, 0.36]) {
          volume({ form: FORM.dome, x: hero.x, z: hero.z, delay, radius: 0.6, end: reach, height: 0.4, life: 0.9, coarseness: 2, thickness: 0.62, rim: 1, color: 0xcfe8ff, deep: 0x3a78d0, alpha: 0.6 });
        }
        wolves.pour(now.center, turn, reach, { delay: ability.first - 0.35, seconds: lastBlow() - ability.first + 0.5 });
        playSfx('horn');
      },
      tick() {
        // A cold mist that they come out of.
        if (Math.random() < 0.7) {
          const spot = somewhere();
          sprite({
            tile: TILE.smoke, x: spot.x, y: 0.5, z: spot.z, vx: Math.sin(now.turn) * 3, vz: Math.cos(now.turn) * 3, life: 1.5, size: 1.8, end: 3.4, turn: random(0, TAU), spin: random(-0.4, 0.4), color: 0x8fc4ff, alpha: 0.16, additive: 0.8,
          });
        }
        if (now.time < now.ability.first || now.time > lastBlow()) return;
        times(3, () => {
          const { x, z } = somewhere();
          sprite({ tile: TILE.streak, facing: FACING.travel, x, y: random(0.4, 1.7), z, vx: Math.sin(now.turn) * 17, vz: Math.cos(now.turn) * 17, life: 0.36, size: 0.17, end: 0.05, stretch: 9, color: 0xdcf0ff, fade: 0x5a9cf0 });
        });
      },
      blow({ part, enemies }) {
        const { center, reach, turn, ability } = now;
        if (part === 'again') {
          blast(ahead(ground(center), turn, 1, 0), reach, 0xcfe8ff, 0x2a68c8);
          upheaval(center, reach, 0x8a94b0);
          for (const enemy of enemies) show.bitten(enemy, 0x8fc8ff);
          quake(1.1);
          return;
        }
        for (const enemy of enemies) {
          show.bitten(enemy, 0x8fc8ff);
          times(2, () => sprite({ tile: TILE.crescent, ...at(enemy, random(0.6, 1.4)), life: 0.22, size: 0.9, end: 2.1, turn: random(0, TAU), color: 0xffffff, fade: 0x5a9cf0 }));
        }
        shake(0.09, 0.4);
        playSfx('bite');
        // The one they follow sets off as the last of them bites.
        if (now.time >= secondsOfBlows(ability) - 0.01 && ability.again) wolves.lead(center, turn, reach, ability.again.after);
      },
    },

    jawsOfTheStorm: {
      begin({ reach, ability, middle, sharkSize = 1 }) {
        summon(0x5fe0ff, 0xffffff, SIGIL.ward);
        // Where everyone is dragged to. It moves, see `update` and src/game/ultimate.js.
        const eye = inside(middle ?? now.center);
        now.eye = eye;
        fx.moveEye(eye);
        const delay = ability.first * 0.4;
        const bite = lastBlow() + ability.again.after;
        // It is gone when the shark comes, so that nothing hides that.
        const wall = { followEye: true, delay, life: bite - delay - 0.15, coarseness: 4 };
        // Thin at its foot and as wide as the room at the top, with a second one inside.
        volume({ ...wall, radius: reach * 0.16, end: reach * 0.34, height: 9, top: 2.4, twist: 5, spin: 7, rise: 0.8, thickness: 0.62, rim: 0.4, color: 0xd0f2fc, deep: 0x1c74c0, alpha: 0.85, additive: 0.25 });
        volume({ ...wall, radius: reach * 0.1, end: reach * 0.18, height: 10, top: 2.8, twist: 7, spin: -10, rise: 1, thickness: 0.5, color: 0xaef0ff, deep: 0x2a58d8, alpha: 0.5, additive: 0.4 });
        volume({ ...wall, radius: reach * 0.4, end: reach, height: 1.7, top: 1.05, twist: 4, spin: 4, rise: 0.3, thickness: 0.56, color: 0xc0ecfa, deep: 0x0e4a88, alpha: 0.7, additive: 0.2 });
        sigil({ x: 0, z: 0 }, now.fit, SIGIL.cracks, 0x5fe0ff, { followEye: true, delay, appear: 0.8, reveal: REVEAL.spread, life: bite, spin: 0.6, grow: 1, alpha: 0.4, core: 0xffffff });
        // The ray and the dolphins go round and round with it, higher and closer all the time.
        const circle = (kind, start, { far, high, pace, size }) => sea.swim(kind, bite + 0.1, (place, age) => {
          const here = clamp01((age - delay) / 0.6) * clamp01((bite + 0.1 - age) / 0.35);
          const angle = start + age * pace;
          const out = far * reach * (1 - 0.3 * clamp01(age / bite));
          place.position.set(eye.x + Math.sin(angle) * out, high + Math.sin(age * 2.6 + start) * 0.5, eye.z + Math.cos(angle) * out);
          place.rotation.set(-Math.cos(age * 2.6 + start) * 0.22, angle + Math.PI / 2, 0.42);
          place.scale.setScalar(size * here);
        });
        circle('ray', 0, { far: 0.42, high: 4.2, pace: 2, size: 4.6 });
        circle('dolphin', 2.1, { far: 0.5, high: 2, pace: 2.6, size: 2.6 });
        circle('dolphin', 4.2, { far: 0.46, high: 2.9, pace: 2.6, size: 2.6 });
        // It comes straight up through the middle with its mouth open, and falls back.
        const size = Math.min(now.fit, 8.5) * (0.78 + sharkSize * 0.22);
        // The camera looks down from not much higher, so a bigger one keeps its tail below.
        const top = Math.min(size * 0.33, SHARK_TOP - size / 2);
        const [early, up] = [0.4, 1.9];
        now.towersFrom = bite - early;
        sea.swim('shark', bite + up, (place, age) => {
          const share = clamp01((age - bite + early) / (up + early));
          const rise = Math.sin(Math.min(1, share * 1.15) * Math.PI);
          place.position.set(eye.x, -size * 0.62 + rise * (size * 0.62 + top), eye.z);
          place.rotation.set(-Math.PI / 2 + share * share * 1.5, ACROSS_VIEW, share * 1.1);
          // Below the floor until it is its turn.
          place.scale.setScalar(share > 0 ? size : 0.001);
        });
        sigil({ x: 0, z: 0 }, Math.min(now.fit, size * 0.75), SIGIL.ward, 0x9ff0ff, { followEye: true, delay: lastBlow(), appear: ability.again.after * 0.8, life: ability.again.after + 0.1, spin: 3, grow: 1, core: 0xffffff });
      },
      // Spray, foam and lightning, all of it on the way to the middle.
      tick() {
        const { eye, reach, ability, time } = now;
        if (time < ability.first * 0.4 || time > lastBlow() + ability.again.after) return;
        times(10, (index) => {
          const angle = random(0, TAU);
          const far = random(1.6, reach);
          const [x, z] = [eye.x + Math.sin(angle) * far, eye.z + Math.cos(angle) * far];
          const pace = random(9, 14);
          const [vx, vz] = [Math.cos(angle) * pace - Math.sin(angle) * far * 0.9, -Math.sin(angle) * pace - Math.cos(angle) * far * 0.9];
          if (index < 8) {
            sprite({
              tile: TILE.streak, facing: FACING.travel, x, y: random(0.2, 3.4), z, vx, vy: random(0.4, 2.4), vz, life: 0.4, size: 0.16, end: 0.05, stretch: 8, color: 0xe8fbff, fade: 0x3aa0e0,
            });
          } else {
            sprite({ tile: TILE.smoke, x, y: 0.4, z, vx: vx * 0.6, vy: 0.5, vz: vz * 0.6, life: 0.7, size: 1, end: 2.4, turn: random(0, TAU), spin: 2, color: 0xc8f0ff, alpha: 0.3, additive: 0.6 });
          }
        });
        if (Math.random() < 0.5) {
          const angle = random(0, TAU);
          const [from, to] = [random(2, 4), random(5, reach)];
          const along = (turn, far) => ({ x: eye.x + Math.sin(turn) * far, y: 0, z: eye.z + Math.cos(turn) * far });
          show.arc(along(angle, from), inside(along(angle + random(-0.4, 0.4), to)));
        }
      },
      blow({ part, index, enemies }) {
        const { eye, reach } = now;
        if (part === 'again') {
          // Water and light along the floor and all around, but nothing in front of the shark.
          for (const [share, height, delay] of [[1.3, 1.5, 0], [1, 2.2, 0.08], [0.7, 1.6, 0.16]]) shockwave(eye, reach * share, 0xd8f8ff, 0x1c6ad0, { height, delay, life: 0.7, additive: 0.35 });
          for (const delay of [0, 0.12, 0.26]) ring(eye, reach * 1.2, 0x9fe8ff, { delay, life: 0.6 });
          sigil(eye, now.fit, SIGIL.cracks, 0x5fe0ff, { reveal: REVEAL.spread, appear: 0.15, life: 1.4, turn: random(0, TAU), grow: 1, alpha: 0.7, core: 0xe8fbff });
          rocks(eye, 26, { speed: reach * 1.1, lift: 9, size: 0.28, color: 0x7c98a8, glow: 0.2 });
          sparks(at(eye, 0.4), 60, 0xe4faff, { speed: 13, lift: 13, life: 1.1, size: 0.16, fade: 0x3aa0e0 });
          flash(at(eye, 2), 0x7fd8ff, 1);
          for (const enemy of enemies) show.gulped(enemy);
          playSfx('shark-bite');
          playSfx('swallowed');
          quake(1.15);
          return;
        }
        enemies.forEach((enemy, number) => {
          if ((index + number) % 2 === 0) show.lightning(enemy, 1, { isBlinding: false });
          else show.arc(eye, enemy);
        });
        flash(at(eye, 2.4), 0x9fe8ff, 0.6);
        shake(0.12, 0.8);
        playSfx(index % 2 === 0 ? 'thunder' : 'spark');
      },
    },

    forestWrath: {
      begin({ center, reach, ability, enemies }) {
        summon(0x7fe860, 0xf0ffd0, SIGIL.thorns);
        const over = lastBlow() + 0.6;
        const COUNT = 16;
        // Two around everybody, and the rest wherever there is room.
        now.roots = Array.from({ length: COUNT }, (_, index) => {
          const enemy = enemies[Math.floor(index / 2)];
          const angle = index * 2.39996;
          const distance = reach * (0.35 + 0.55 * ((index * 0.37) % 1));
          const spot = enemy ? { x: enemy.x + Math.sin(index * 2.6) * 1.1, z: enemy.z + Math.cos(index * 2.6) * 1.1 }
            : inside({ x: center.x + Math.sin(angle) * distance, z: center.z + Math.cos(angle) * distance });
          return { x: spot.x, y: 0, z: spot.z, aim: enemy ? Math.atan2(enemy.x - spot.x, enemy.z - spot.z) - Math.PI / 2 : angle, size: random(0.95, 1.45) };
        });
        const { roots } = now;
        const squeeze = { at: -1 };
        now.squeeze = squeeze;
        props.start('root', {
          delay: ability.first * 0.6, life: over - ability.first * 0.6 + (ability.again ? ability.again.after : 0), count: COUNT, fade: 0.7, color: 0x8a9a4c, deep: 0x26301a, vein: 0xb8ff60, veins: 0.7, grain: 0.32,
          pose(place, index, time) {
            const root = roots[index];
            const risen = easeOut(clamp01((time - index * 0.03) / 0.45));
            const pressed = squeeze.at < 0 ? 0 : Math.exp(-(now ? now.time - squeeze.at : 9) * 4.5);
            place.position.set(root.x, (risen - 1) * 3.4, root.z);
            place.rotation.set(Math.sin(time * 1.9 + index) * 0.07, root.aim, Math.sin(time * 2.3 + index * 2) * 0.09 - pressed * 0.42);
            place.scale.set(root.size, root.size * (1 - pressed * 0.12), root.size);
          },
        });
        sigil(center, now.fit, SIGIL.thorns, 0x4fc040, { delay: ability.first * 0.5, appear: 0.8, life: over, spin: 0.12, grow: 1, alpha: 0.7, core: 0xe0ffb0 });
      },
      tick() {
        motes(at(somewhere(), 0.2), 2, 0xb8ff80, { radius: 1, rise: 2, life: 1.5, tile: TILE.flame, size: 0.26, spin: 3 });
        if (now.time < now.ability.first && now.time > now.ability.first * 0.6) {
          const root = now.roots[Math.floor(Math.random() * now.roots.length)];
          rocks(root, 4, { speed: 3, lift: 6, size: 0.22, color: 0x6a5a48 });
          smoke(at(root, 0.1), 1, 0x6f7a60, { size: 1.6, alpha: 0.34, push: 2 });
        }
      },
      blow({ part, enemies }) {
        const { hero, center, reach, roots, squeeze, time } = now;
        squeeze.at = time;
        if (part === 'again') {
          for (const root of roots) spikes(root, 7, 1, { height: 2.6, width: 0.4, life: 0.9, color: 0x9ae050 });
          blast(center, reach, 0xc8ff90, 0x2c7a20);
          quake();
          return;
        }
        for (const enemy of enemies) {
          burst(at(enemy, 0.9), 1.2, 0xd8ffa0, 0x3a8a24, { life: 0.35 });
          show.drained(at(enemy, 0), hero, 0xa8ff70, 0x3a9a30);
        }
        ring(hero, 2.4, 0x9bf06a, { life: 0.5 });
        shockwave(center, reach * 0.8, 0xc8ff90, 0x2c7a20, { height: 0.8, life: 0.5, alpha: 0.5 });
        shake(0.18, 1.2);
        playSfx('roots');
      },
    },
    // The hero is the ultimate: the client puts them into the body of it.
    trex: {
      begin({ hero, ability, seconds }) {
        summon(0xff7a34, 0xffe0b0, SIGIL.cracks);
        underfoot(2.6, SIGIL.cracks, 0xff6a24, { delay: ability.first * 0.8, appear: 0.5, life: seconds - ability.first, core: 0xffd0a0, alpha: 0.6 });
        this.roar(at(hero, 0), ability.first);
      },
      // Rings of air, and dust shaken off the walls.
      roar(hero, delay = 0) {
        for (const later of [0, 0.14, 0.28]) {
          volume({ form: FORM.dome, x: hero.x, z: hero.z, delay: delay + later, radius: 1, end: now.reach * 1.3, height: 0.6, life: 0.7, coarseness: 3, thickness: 0.7, rim: 1, color: 0xffe0c0, deep: 0xb04a14, alpha: 0.6 });
          ring(hero, now.reach, 0xffb070, { delay: delay + later, life: 0.6 });
        }
        smoke(at(now.center, 0.2), 12, 0x8a7868, { radius: now.reach, size: 2, push: 2, alpha: 0.26, delay: delay + 0.2 });
      },
      tick() {
        const { hero } = now;
        if (Math.random() < 0.5) smoke(at(hero, 0.1), 1, 0x8a7868, { radius: 1.2, size: 1.1, push: 1.4, alpha: 0.28 });
        motes(at(somewhere(), 0.2), 1, 0xff9a50, { radius: 1, rise: 2, size: 0.18, fade: 0x8a2008 });
      },
      blow({ part }) {
        const { hero, reach } = now;
        if (part !== 'again') return;
        this.roar(hero);
        blast(hero, reach, 0xffc080, 0xa83c0c);
        upheaval(hero, reach, 0x8a6a50);
        quake(1.1);
      },
      // The jaws come down on one of them.
      sweep({ turn, enemies }) {
        const { hero } = now;
        const front = ahead(hero, turn, 3, 0);
        shockwave(enemies[0] ?? front, 3.6, 0xffc890, 0x9a3c10, { height: 1.3, life: 0.45, alpha: 0.7 });
        for (const side of [0, Math.PI]) sprite({ tile: TILE.crescent, ...at(front, 1.1), life: 0.28, size: 2.4, end: 4.6, turn: side, color: 0xffffff, fade: 0xff7a34 });
        for (const enemy of enemies) show.hugeBite(enemy, 1.4);
        rocks(front, 12, { speed: 7, lift: 6, size: 0.24, color: 0x8a6a50 });
        flash(at(front, 1.1), 0xff8a3c, 1.4);
        shake(0.26, 1.9);
        playSfx('huge-bite');
      },
    },
    stegosaurus: {
      begin({ hero, ability, seconds }) {
        summon(0xe8b04a, 0xfff0c0, SIGIL.thorns);
        underfoot(2.8, SIGIL.thorns, 0xd89a34, { delay: ability.first * 0.8, appear: 0.5, life: seconds - ability.first, spin: 0.3, core: 0xfff0c0, alpha: 0.6 });
        shockwave(hero, now.reach * 0.7, 0xffe0a0, 0x8a5a14, { delay: ability.first, height: 1.4 });
      },
      tick() {
        const { hero } = now;
        if (Math.random() < 0.5) smoke(at(hero, 0.1), 1, 0x8a7a60, { radius: 1.4, size: 1.2, push: 1.3, alpha: 0.28 });
        motes(at(hero, 0.3), 1, 0xb8f080, { radius: 1.8, rise: 2, tile: TILE.flame, size: 0.24, spin: 3 });
      },
      blow({ part }) {
        const { hero, reach } = now;
        if (part !== 'again') return;
        spikes(hero, 26, reach * 0.6, { height: 2.4, width: 0.44, life: 1, color: 0xd8843c, spread: 0.45 });
        blast(hero, reach, 0xffe0a0, 0x9a6410);
        upheaval(hero, reach, 0x8a7450);
        quake(1.1);
      },
      // The tail goes all the way around. What it does to somebody big is in druid-show.js.
      sweep({ turn, enemies, isSingle }) {
        const { hero, reach } = now;
        if (isSingle) {
          shake(0.34, 2.2);
          return;
        }
        for (const [height, delay] of [[0.5, 0], [1, 0.06]]) {
          sprite({ tile: TILE.crescent, facing: FACING.floor, x: hero.x, y: height, z: hero.z, delay, life: 0.4, size: reach * 0.7, end: reach * 1.9, turn: turn + 2.2, spin: 11, color: 0xfff0d0, fade: 0xd8842c });
        }
        shockwave(hero, reach, 0xffe0a0, 0x8a5a14, { height: 1.2, life: 0.45, alpha: 0.7 });
        for (const enemy of enemies) {
          show.slashed(enemy, random(0, 6));
          show.drained(at(enemy, 0), hero, 0xc8ff90, 0x3a8a24);
        }
        rocks(hero, 9, { speed: 7, lift: 6, size: 0.22, color: 0x8a7450 });
        flash(at(hero, 1.6), 0xffc860, 1.3);
        shake(0.24, 1.8);
        playSfx('crash');
      },
    },
    perfectShot: {
      begin({ hero, turn, ability, reach }) {
        const hand = ahead(ground(hero), turn, 1.1, 1.3);
        underfoot(2.4, SIGIL.arrows, 0xffe8a8, { appear: 0.9, life: ability.first, spin: 0.7, core: 0xffffff });
        // All the light that is left goes into the arrow.
        times(60, () => {
          const angle = random(0, TAU);
          const slope = random(-0.3, 1.2);
          const far = random(3, 9);
          const seconds = random(0.4, 0.9);
          sprite({
            tile: TILE.streak, facing: FACING.travel, x: hand.x + Math.sin(angle) * far, y: hand.y + slope * 3, z: hand.z + Math.cos(angle) * far, vx: -Math.sin(angle) * (far / seconds), vy: (-slope * 3) / seconds, vz: -Math.cos(angle) * (far / seconds),
            delay: random(0, 0.45), life: seconds, size: 0.14, end: 0.05, stretch: 9, color: 0xfff4d0, fade: 0xffd070,
          });
        });
        sprite({ tile: TILE.glow, ...hand, life: ability.first, size: 0.3, end: 3.4, color: 0xffe8b0 });
        sprite({ tile: TILE.flare, ...hand, life: ability.first, size: 0.3, end: 3, spin: 1.4, color: 0xffffff });
        const far = ahead(ground(hero), turn, reach * 2, 0);
        streak({ x0: hand.x, z0: hand.z, x1: far.x, z1: far.z }, 0xffe8b0, { y: 0.3, life: ability.first + 0.05, width: 0.24, alpha: 0.7 });
        this.fly(ability.first - 0.06, ground(hero), turn);
      },
      fly(delay, from, turn) {
        const seconds = 0.5;
        const width = Math.min(now.reach * 0.62, 5.4);
        const way = now.reach * 2.6;
        props.start('arrow', {
          delay, life: seconds, fade: 0.12, color: 0xfff6d8, deep: 0xe09a28, vein: 0xffffff, veins: 0.5, grain: 0.3,
          pose(place, index, time) {
            const spot = (time / seconds) * way;
            place.position.set(from.x + Math.sin(turn) * spot, 1.1, from.z + Math.cos(turn) * spot);
            place.rotation.set(0, turn, 0);
            place.scale.set(width * 0.62, 1.4, width * 0.8);
          },
        });
      },
      tick() {},
      blow({ part, enemies }) {
        const { hero, reach, turn: aim, ability } = now;
        // Back again, it starts from the far wall.
        const isBack = part === 'again';
        const turn = isBack ? aim + Math.PI : aim;
        const from = isBack ? ahead(ground(hero), aim, reach * 1.6, 0) : ground(hero);
        const across = { x: Math.cos(turn), z: -Math.sin(turn) };
        const wide = Math.min(reach * 0.75, 6.5);
        // A river of light behind it, from wall to wall.
        times(13, (index, total) => {
          const side = ((index + 0.5) / total - 0.5) * 2;
          const start = { x: from.x + across.x * side * wide, z: from.z + across.z * side * wide };
          const end = ahead({ ...start, y: 0 }, turn, reach * 2.4, 0);
          streak({ x0: start.x, z0: start.z, x1: end.x, z1: end.z }, index % 2 ? 0xffffff : 0xffd880, { y: random(0.4, 2.2), life: 0.5, width: 1.7 - Math.abs(side) * 0.9, delay: Math.abs(side) * 0.08 });
        });
        sprite({ tile: TILE.burst, ...at(from, 1.3), life: 0.3, size: 5, end: 11, spin: 3, color: 0xfff6d8 });
        for (const [distance, delay] of [[2, 0], [7, 0.1], [12, 0.2]]) {
          const spot = ahead(from, turn, distance, 1.3);
          decal({ design: SIGIL.arrows, ...spot, upright: true, turn, spin: 5, reveal: REVEAL.whole, delay, life: 0.5, size: 2, end: 7, color: 0xffd880, core: 0xffffff });
          burst(ahead(from, turn, distance, 1), 3, 0xffffff, 0xffb838, { life: 0.4, delay });
          sparks(ahead(from, turn, distance, 1), 16, 0xffe8b0, { speed: 14, lift: 5, delay, yaw: turn, spread: 1.4, size: 0.15 });
        }
        for (const enemy of enemies) blastOff(enemy);
        flash(at(ahead(from, turn, 4, 0), 2), 0xffe8b0, 3);
        quake();
        if (!isBack && ability.again) this.fly(ability.again.after - 0.06, ahead(ground(hero), aim, reach * 1.6, 0), aim + Math.PI);
      },
    },
  };

  function blastOff(enemy) {
    burst(at(enemy, 1), 1.8, 0xffffff, 0xffc040, { life: 0.4 });
    flare(at(enemy, 1.1), 4, 0xfff0c8, { tile: TILE.burst });
  }

  return {
    // Whether something stands so high that it needs the top of the picture.
    get isTowering() {
      return Boolean(now?.towersFrom) && now.time > now.towersFrom;
    },
    // What the room is lit with, or null when it has its own light.
    get light() {
      return now ? LIGHTS[now.look] : null;
    },
    // How far the camera has stepped back, from 0 to 1.
    get distance() {
      return now && !isReducedMotion() ? 1 : 0;
    },
    // Where the camera looks instead of at a hero who is on every side of somebody, or null.
    get focus() {
      return now?.around ?? null;
    },
    // `hero` is the hero's root and `room` where its walls are.
    begin({
      ability, turn, seconds, middle, sharkSize, main,
    }, hero, room, enemies) {
      strokes.setDensity(isReducedMotion() ? 0.45 : 1);
      const { x, z } = hero.position;
      const { minX, maxX, minZ, maxZ } = room;
      const [halfX, halfZ] = [(maxX - minX) / 2, (maxZ - minZ) / 2];
      const reach = Math.min(12, Math.max(8, halfX, halfZ));
      // As near the hero as it can be without going through a wall.
      const nearest = (value, min, max, half) => {
        const margin = Math.min(half, reach * 0.75);
        return Math.min(max - margin, Math.max(min + margin, value));
      };
      now = {
        look: ability.id, ability, turn, seconds, middle, sharkSize, main: main && { x: main.x, y: 0, z: main.z }, room, reach, enemies, heroBody: hero, hero: hero.position, time: 0,
        center: { x: nearest(x, minX, maxX, halfX), y: 0, z: nearest(z, minZ, maxZ, halfZ) },
        // How big something flat can be.
        fit: Math.min(reach, Math.max(halfX, halfZ), Math.min(halfX, halfZ) * 1.25),
      };
      sinceTick = 0;
      SHOWS[now.look].begin(now);
      playSfx('ultimate');
    },
    // `enemies` are the places of everyone who is hit.
    blow(details) {
      if (now) SHOWS[now.look].blow(details);
    },
    sweep(details) {
      if (now) SHOWS[now.look].sweep(details);
    },
    over() {
      stage.lift();
      now = null;
    },
    clear() {
      now = null;
      props.clear();
      stage.clear();
    },
    // `middle` is where a storm that drags everyone along is by now.
    update(delta, middle = null) {
      props.update(delta);
      stage.update(delta);
      if (!now) return;
      if (middle && now.eye) {
        Object.assign(now.eye, inside(middle));
        fx.moveEye(now.eye);
      }
      now.time += delta;
      sinceTick += delta;
      if (sinceTick < TICK_SECONDS) return;
      sinceTick = 0;
      SHOWS[now.look].tick(now);
    },
  };
}
