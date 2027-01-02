import { FACING, TILE } from './spell-fx.js';
import { REVEAL, SIGIL } from './spell-shapes.js';
import { TAU, at, random } from './spell-strokes.js';

// What the three ultimates of a Rogue look like. ultimate-show.js adds them to those of every
// other hero, and asura-stage.js is the red dusk of the last one.

export const ROGUE_LIGHTS = {
  curtainCall: { sky: 0x382048, ground: 0x0c060c, fill: 0.16, moon: 0xffc080, key: 0.08, fog: 0x060307, lamp: 0xffb060, power: 44 },
  abyss: { sky: 0x4a22a0, ground: 0x0a0418, fill: 0.34, moon: 0xa078ff, key: 0.2, fog: 0x050210, lamp: 0x8a4cff, power: 32 },
  asuraStrike: { sky: 0xc05050, ground: 0x401418, fill: 1.1, moon: 0xffb0a0, key: 1.3, fog: 0x1c0406, lamp: 0xff4a34, power: 44 },
};

const HANDS = 14;
// How high a hand reaches out of the floor, in its own meters.
const HAND_HEIGHT = 3;
// A character lights up with every fifth stab.
const STABS_PER_LETTER = 5;

const easeOut = (share) => 1 - (1 - share) ** 3;
const clamp01 = (value) => Math.min(1, Math.max(0, value));

// `now` returns what is under way, and the rest is what ultimate-show.js paints with.
export function createRogueUltimates({
  now, strokes, fx, props, show, stage, flash, shake, playSfx, isReducedMotion, summon, blast, quake, somewhere, inside, lastBlow,
}) {
  const { sprite, volume } = fx;
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, pillar, sigil, shockwave, burst, streak,
  } = strokes;

  const ground = ({ x, z }) => ({ x, y: 0, z });

  // One line across the picture of Asura Strike. Most go through the middle.
  function crossScreen({ isWild = false } = {}) {
    const spread = isWild ? 0.75 : 0.2;
    stage.stab({
      x: random(-spread, spread), y: random(-spread, spread) * 0.6, turn: random(0, TAU), long: random(0.7, 1.7), wide: random(0.012, 0.05), life: random(0.12, 0.26),
    });
  }

  return {
    // Dark but for one light, lines from enemy to enemy, and then nothing, until it all lands.
    curtainCall: {
      begin({ hero, ability, seconds }) {
        const spot = ground(hero);
        now().last = spot;
        sigil(spot, 2.3, SIGIL.glory, 0xffc46b, { appear: 0.3, life: seconds, spin: 0.5, grow: 1, core: 0xfff2d8, alpha: 0.75 });
        floorGlow(spot, 2.2, 0xffd89a, { life: seconds, alpha: 0.55 });
        volume({ x: spot.x, z: spot.z, radius: 2.1, height: 11, top: 0.28, life: seconds, rise: 0.15, coarseness: 2, thickness: 0.35, color: 0xffe8c0, deep: 0xffa040, alpha: 0.3, additive: 0.9 });
        motes(at(spot, 0.3), 30, 0xff9ec4, { radius: 2.4, rise: 3, life: 1.3, tile: TILE.crescent, size: 0.34, spin: 5, fade: 0xffc46b });
        ring(spot, 5, 0xffc46b, { life: ability.first, from: 1.6 });
        flash(at(hero, 2), 0xffc880, 2);
      },
      tick() {
        const { hero } = now();
        const angle = random(0, TAU);
        const far = random(0.4, 2);
        sprite({ tile: TILE.crescent, x: hero.x + Math.sin(angle) * far, y: random(2.5, 6), z: hero.z + Math.cos(angle) * far, vx: random(-0.5, 0.5), vy: -1.5, vz: random(-0.5, 0.5), life: 1.5, size: 0.3, end: 0.2, turn: angle, spin: random(-4, 4), color: 0xffd0e0, fade: 0xff9a5c });
      },
      blow({ part, index, enemies }) {
        const { hero, last, reach } = now();
        if (part === 'blow') {
          // To somebody, or to a wall and back while nobody is there.
          const goal = enemies.length > 0 ? ground(enemies[index % enemies.length]) : somewhere(3);
          const turn = Math.atan2(goal.x - last.x, goal.z - last.z);
          const beyond = inside({ x: goal.x + Math.sin(turn) * 1.8, z: goal.z + Math.cos(turn) * 1.8 });
          show.waltzed(last, beyond);
          flare(at(goal, 1.1), 2.4, 0xfff2d8, { tile: TILE.burst, life: 0.16, turn: random(0, TAU) });
          now().last = beyond;
          shake(0.08, 0.6);
          playSfx('dagger');
          return;
        }
        // The blades go in, and every cut lands.
        flare(at(hero, 1.1), 3.4, 0xffffff, { life: 0.3 });
        playSfx('blade-rush');
        for (const enemy of enemies) {
          times(7, (cut) => sprite({ tile: TILE.crescent, ...at(enemy, random(0.6, 1.6)), delay: cut * 0.025, life: 0.3, size: 1.5, end: 3.6, turn: random(0, TAU), color: 0xffffff, fade: cut % 2 ? 0xff8f5c : 0xff9ec4 }));
          burst(at(enemy, 1), 1.7, 0xfff2d8, 0xe0502c, { life: 0.4, delay: 0.06 });
          sparks(at(enemy, 1), 16, 0xffd8a0, { speed: 9, lift: 5, fade: 0xff7a4c });
        }
        for (const delay of [0, 0.08, 0.16]) ring(hero, reach * 1.2, 0xffc46b, { delay, life: 0.6 });
        times(44, () => {
          const angle = random(0, TAU);
          const pace = random(4, 13);
          sprite({ tile: TILE.crescent, x: hero.x, y: random(0.5, 2), z: hero.z, vx: Math.sin(angle) * pace, vy: random(1, 5), vz: Math.cos(angle) * pace, drag: 1.3, gravity: 3, life: random(0.8, 1.4), size: 0.46, end: 0.24, turn: angle, spin: random(-8, 8), color: 0xfff0f6, fade: 0xff8f9c });
        });
        flash(at(hero, 2), 0xffc080, 3);
        quake(0.9);
      },
    },

    // The floor is gone, and there are hands in it.
    abyss: {
      begin({ center, reach, fit, ability, enemies, seconds }) {
        summon(0x9b6bff, 0xe4d4ff, SIGIL.void);
        const life = seconds - 0.2;
        for (const [share, spin] of [[1, 0.5], [0.62, -0.9], [0.3, 1.6]]) {
          sigil(center, fit * share, SIGIL.void, 0x7a3cff, { reveal: REVEAL.spread, appear: 0.9, life, spin, grow: 1, alpha: 0.85, core: 0xd8c0ff });
        }
        for (const [size, delay] of [[1, 0], [0.8, 0.15]]) {
          sprite({ tile: TILE.disc, facing: FACING.floor, ...at(center, 0.18), delay, life, size: reach * 0.4, end: reach * 2.5 * size, color: 0x04010c, alpha: 0.8, additive: 0 });
        }
        // One for everybody, and the rest wherever there is room.
        const hands = Array.from({ length: HANDS }, (_, index) => {
          const enemy = enemies[index % Math.max(1, enemies.length)];
          const isHolding = enemy && index < enemies.length * 3;
          const angle = index * 2.39996;
          const far = isHolding ? 0.8 : reach * (0.3 + 0.55 * ((index * 0.37) % 1));
          const middle = isHolding ? enemy : center;
          const spot = inside({ x: middle.x + Math.sin(angle) * far, z: middle.z + Math.cos(angle) * far });
          return { ...spot, turn: isHolding ? Math.atan2(enemy.x - spot.x, enemy.z - spot.z) : angle, size: random(0.75, isHolding ? 1.05 : 1.5) };
        });
        const pull = { at: -9 };
        Object.assign(now(), { hands, pull });
        const begins = ability.first * 0.6;
        props.start('claw', {
          delay: begins, life: seconds - begins - 0.1, count: HANDS, fade: 0.5, color: 0x3c2470, deep: 0x07030f, vein: 0xb48cff, veins: 0.75, grain: 0.3, solid: 0.97,
          pose(place, index, time) {
            const hand = hands[index];
            const risen = easeOut(clamp01((time - index * 0.04) / 0.5));
            const grabbed = Math.exp(-Math.max(0, time + begins - pull.at) * 5);
            place.position.set(hand.x, (risen - 1) * HAND_HEIGHT * hand.size - grabbed * 0.5 - 0.1, hand.z);
            place.rotation.set(Math.sin(time * 2.2 + index) * 0.12 + grabbed * 0.5, hand.turn, Math.sin(time * 1.7 + index * 2) * 0.14);
            place.scale.setScalar(hand.size);
          },
        });
      },
      tick() {
        times(3, () => smoke(at(somewhere(), 0.1), 1, 0x0c0420, { radius: 1, size: 2.2, push: 0.5, rise: 1.4, alpha: 0.5, life: 1.2 }));
        motes(at(somewhere(), 0.2), 2, 0xb48cff, { radius: 1.4, rise: 2.6, life: 1 });
      },
      blow({ part, index, enemies }) {
        const { center, reach, hero, pull, time } = now();
        pull.at = time;
        if (part === 'again') {
          // Everything that was dragged under comes back up through the hero.
          for (const enemy of enemies) show.shadowsTorn([ground(enemy)], ground(hero));
          times(12, () => show.shadowsTaken(ground(somewhere()), 3));
          blast(center, reach, 0xa070ff, 0x1a0640);
          pillar(hero, 0x9b6bff, { height: 11, width: 3, life: 0.9 });
          props.end('claw', 0.5);
          quake();
          return;
        }
        for (const enemy of enemies) {
          burst(at(enemy, 0.8), 1.4, 0x9b6bff, 0x0a0418, { life: 0.4, additive: 0.2 });
          times(3, (cut) => sprite({ tile: TILE.crescent, ...at(enemy, 1), delay: cut * 0.03, life: 0.22, size: 1.2, end: 2.7, turn: random(-0.5, 0.5) + cut * 0.35, color: 0xe4d4ff, fade: 0x6a28f0 }));
        }
        ring(center, reach, 0x9b6bff, { life: 0.5, alpha: 0.6 });
        shake(0.1 + index * 0.03, 0.8 + index * 0.15);
        playSfx(index % 2 ? 'shade-bursts' : 'shade');
      },
    },

    // A red dusk, stabs from every side, and the words between them.
    asuraStrike: {
      begin({ hero, main }) {
        const foe = main ?? ground(hero);
        sigil(hero, 1.6, SIGIL.blood, 0xff2f2f, { appear: 0.1, life: 0.6, core: 0xffffff });
        flare(at(hero, 1.2), 4, 0xff4030, { life: 0.3 });
        now().foe = ground(foe);
        now().around = main ? now().foe : null;
        now().letters = 0;
      },
      tick() {
        const { ability, time, foe, isLit } = now();
        // Dim shortly before the first stab, and until the last one.
        if (!stage.isDark && !isLit && time > ability.first * 0.45) stage.begin(foe);
        if (time < ability.first || time > lastBlow() - 0.45) return;
        times(isReducedMotion() ? 1 : 2, (index) => crossScreen({ isWild: index === 1 }));
      },
      blow({ part, index, enemies }) {
        const { hero, reach, foe } = now();
        if (part === 'blow') {
          crossScreen();
          if (index % STABS_PER_LETTER === 0 && now().letters < 4) {
            stage.light(now().letters);
            now().letters += 1;
            playSfx('assassinate');
          } else if (index % 2 === 0) playSfx('savage-blow');
          shake(0.07, 0.5);
          return;
        }
        // The last one goes through everybody, and the light comes back.
        now().isLit = true;
        stage.light(4);
        for (const turn of [0.5, -0.5]) stage.stab({ turn, long: 2.6, wide: 0.1, life: 0.4 });
        stage.lift();
        for (const enemy of enemies) {
          show.struckTrue(enemy, 1.8, true);
          const turn = random(0, TAU);
          streak({ x0: enemy.x - Math.sin(turn) * 3, z0: enemy.z - Math.cos(turn) * 3, x1: enemy.x + Math.sin(turn) * 3, z1: enemy.z + Math.cos(turn) * 3 }, 0xffffff, { y: 1.1, width: 0.6, life: 0.4 });
          burst(at(enemy, 1), 1.6, 0xffd0c0, 0xb00810, { life: 0.5 });
        }
        for (const delay of [0, 0.1]) ring(hero, reach * 1.2, 0xff3a30, { delay, life: 0.6 });
        shockwave(foe, reach, 0xff8a70, 0x8a0810, { height: 2, life: 0.6 });
        sigil(foe, 3, SIGIL.blood, 0xff2f2f, { appear: 0.1, life: 1.1, core: 0xffd0c0 });
        flash(at(hero, 2), 0xff4a30, 2.4);
        quake();
      },
    },
  };
}
