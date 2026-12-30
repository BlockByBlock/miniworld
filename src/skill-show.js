import { TILE } from './spell-fx.js';
import { FORM, SIGIL } from './spell-shapes.js';
import { createVersionShow } from './version-show.js';
import {
  TAU, at, random, spotIn, turnOf,
} from './spell-strokes.js';

// What the skills from the hero trees look like, keyed like the other effects by
// an ability's `icon`. spell-show.js has the abilities every hero starts with, and
// `zones` are those that belong to a fighting style.

export function createSkillShow({ sprite, chunk, decal, volume }, strokes, { flash, zones }) {
  const {
    times, ring, floorGlow, flare, sparks, motes, smoke, rocks, spikes, pillar, sigil, underfoot, shockwave, burst, gather, streak, fallingArrow,
  } = strokes;

  const versions = createVersionShow({ sprite, chunk, decal, volume }, strokes, { flash });

  const CHARGES = {
    throat: (hero, hand, windup) => gather(at(hero, 1), windup, 0x8fe0b0, { count: 12, reach: 1.6 }),
    thornSnare: (hero, hand, windup) => gather(hand, windup, 0x9be86a, { count: 12, tile: TILE.flame }),
    volley: (hero, hand, windup) => gather(hand, windup, 0xf0e2c4, { count: 10, tile: TILE.star }),
  };

  const RELEASES = {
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

  // What lies on the floor for a while: `begin` when it appears, and `linger`
  // about twenty times a second after that.
  const ZONES = {
    ...versions.ZONES,
    ...zones,
    volley: {
      begin(zone, ability) {
        sigil(zone, ability.radius, SIGIL.arrows, 0xffcf7a, { appear: 0.25, life: ability.seconds + 0.3, spin: 0.25, grow: 1, alpha: 0.75, core: 0xfff4d8 });
        floorGlow(zone, ability.radius * 0.6, 0xd09a40, { life: ability.seconds, alpha: 0.2 });
        ring(zone, ability.radius, 0xffe0a0, { life: 0.4 });
      },
      linger(zone, ability) {
        times(3, () => {
          const { x, z } = spotIn(zone, ability.radius);
          const seconds = 0.26;
          fallingArrow({ x, z }, { seconds });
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
        if (Math.random() < 0.35) motes(at(spotIn(zone, ability.radius), 0.2), 1, 0xb6ff8a, { radius: 0.2, rise: 1, tile: TILE.flame, size: 0.16, spin: 3 });
      },
    },
  };

  const { CHARGES: VERSION_CHARGES, RELEASES: VERSION_RELEASES, ZONES: _, ...versionEffects } = versions;
  return {
    ...versionEffects,
    CHARGES: { ...CHARGES, ...VERSION_CHARGES },
    RELEASES: { ...RELEASES, ...VERSION_RELEASES },
    // The axe on its way back to the hand.
    zone(look, zone, ability) {
      ZONES[look]?.begin(zone, ability);
    },
    linger(look, zone, ability) {
      ZONES[look]?.linger(zone, ability);
    },
    // About twenty times a second, for as long as a mirror image stands.
    shimmering(position) {
      if (Math.random() < 0.5) motes(at(position, 0.4), 1, 0xcdb4ff, { radius: 0.6, rise: 1.4, tile: TILE.star, size: 0.2, spin: 3 });
    },
    stoodFast(position) {
      underfoot(2, SIGIL.shield, 0xffc04a, { appear: 0.15, life: 1.6, core: 0xffffff });
      pillar(position, 0xffe0a0, { height: 9, width: 2.4, life: 1.2, alpha: 0.8 });
      volume({ form: FORM.dome, x: position.x, z: position.z, radius: 0.5, end: 4, height: 0.7, life: 0.6, coarseness: 3, thickness: 0.7, rim: 1, color: 0xfff6d8, deep: 0xe09a30, alpha: 0.8 });
      for (const delay of [0, 0.15, 0.3]) ring(position, 3.4, 0xffd070, { delay });
      flash(at(position, 1.2), 0xffd890, 2);
    },
    pierced(line) {
      streak(line, 0xffe6b0, { y: 1.1, life: 0.2, width: 0.34 });
      sparks(at({ x: line.x0, y: 0, z: line.z0 }, 1.1), 5, 0xffe0a0, { speed: 6, lift: 1, yaw: turnOf(line), spread: 0.5, life: 0.3 });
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
