import { FORM, REVEAL, SIGIL } from './spell-shapes.js';
import { TILE } from './spell-fx.js';
import {
  TAU, ahead, alongLine, at, random, turnOf,
} from './spell-strokes.js';

// What enemies, traps, and bosses look like when they strike. Which of these is
// shown, and when, is decided in foe-show.js.
export function createFoeEffects({ chunk, decal, volume }, strokes, { flash }) {
  const {
    times, ring, floorGlow, sparks, motes, smoke, flames, rocks, spikes, pillar, scorch, sigil, fissure, shockwave, burst, streak,
  } = strokes;

  return {
    // A lane goes off along its whole length, from whoever struck outward.
    swept(line, color, { boss = false, fire = false } = {}) {
      const turn = turnOf(line);
      streak(line, color, { life: boss ? 0.42 : 0.3, width: line.width * 0.8 });
      streak(line, 0xffffff, { y: 1.1, life: 0.2, width: line.width * 0.28 });
      const length = Math.hypot(line.x1 - line.x0, line.z1 - line.z0);
      alongLine(line, Math.ceil(length / (boss ? 1.5 : 2.2)), (spot, share) => {
        const delay = share * 0.16;
        floorGlow(spot, line.width * 0.6, color, { life: 0.5, delay, alpha: 0.4 });
        sparks(at(spot, 0.4), boss ? 4 : 2, color, { speed: 3.5, lift: 3, delay, yaw: turn, spread: 2.2 });
        if (fire) flames(at(spot, 0.1), boss ? 4 : 2, { radius: line.width * 0.42, rise: 2.4, size: boss ? 1.1 : 0.7, delay });
        else motes(at(spot, 0.3), 2, color, { radius: line.width * 0.4, rise: 1.4, delay });
        if (fire && boss) scorch(spot, line.width * 0.5, { life: 2.6 });
      });
      flash(at({ x: line.x0, y: 0, z: line.z0 }, 1), color, boss ? 1 : 0.5);
    },
    // A wave rolls outward from a safe middle.
    tolled({ x, z, inner, radius }, color) {
      const spot = { x, y: 0, z };
      for (const delay of [0, 0.09, 0.18]) ring(spot, radius, color, { life: 0.6, delay, from: inner / radius });
      volume({ x, z, radius: inner, end: radius, height: 2.2, top: 1.05, life: 0.55, spin: 3, rise: 0.8, coarseness: 5, thickness: 0.6, color: 0xffffff, deep: color, alpha: 0.7, additive: 0.85 });
      times(16, (index, total) => {
        const angle = (index / total) * TAU;
        const reach = random(inner + 0.4, radius - 0.3);
        const place = { x: x + Math.sin(angle) * reach, y: 0, z: z + Math.cos(angle) * reach };
        sparks(at(place, 0.2), 2, color, { speed: 2, lift: 6, delay: (reach - inner) / radius * 0.4 });
      });
      sigil(spot, inner * 0.95, SIGIL.ward, 0xffffff, { appear: 0.1, life: 0.9, spin: 0.8, alpha: 0.35, core: color });
      flash(at(spot, 1), color, 1.2);
    },
    // An imp gives all it has.
    blazedOut(position, radius) {
      burst(at(position, 0.7), radius, 0xffd890, 0xe04008, { life: 0.42, additive: 0.7 });
      flames(at(position, 0.2), 12, { radius: radius * 0.6, rise: 3, size: 1.2 });
      shockwave(position, radius, 0xffe0a0, 0xe05010, { height: 1 });
      scorch(position, radius * 0.8, { life: 4 });
      sparks(at(position, 0.8), 16, 0xffb050, { speed: 7, lift: 6 });
      flash(at(position, 1), 0xff8a30, 1.4);
    },
    // Traps in the floor.
    vented({ x, z, radius }, kind) {
      const spot = { x, y: 0, z };
      if (kind === 'vent') {
        flames(at(spot, 0.1), 16, { radius: radius * 0.7, rise: 5, life: 0.8, size: 1.2 });
        volume({ x, z, radius: radius * 0.7, end: radius * 0.45, height: 4.4, top: 0.7, twist: 2, spin: 5, rise: 3, coarseness: 3, thickness: 0.62, life: 0.75, color: 0xffd070, deep: 0xe03a08, alpha: 0.8, additive: 0.8 });
        scorch(spot, radius * 0.9, { life: 3 });
        flash(at(spot, 1), 0xff7a28, 1);
      } else if (kind === 'geyser') {
        volume({ x, z, radius: radius * 0.55, end: radius * 0.75, height: 4.8, top: 1.2, twist: 1.4, spin: 3, rise: 3.4, coarseness: 3, thickness: 0.6, life: 0.85, color: 0xe8fcff, deep: 0x2a9ac0, alpha: 0.75, additive: 0.6 });
        sparks(at(spot, 0.6), 18, 0xbfeeff, { speed: 3.4, lift: 10, life: 0.8 });
        ring(spot, radius * 1.2, 0x9ae6ff, { life: 0.7 });
        smoke(at(spot, 0.3), 6, 0xa8dcec, { radius, size: 1.4, rise: 1.6, alpha: 0.35 });
        flash(at(spot, 1), 0x4ac8e8, 0.7);
      } else {
        spikes(spot, 9, radius * 0.55, { height: 1.5, width: 0.2, life: 0.75, color: 0xc8ccd8 });
        spikes(spot, 4, radius * 0.18, { height: 1.8, width: 0.22, life: 0.75, color: 0xe0e4ee });
        sparks(at(spot, 0.3), 9, 0xe8ecff, { speed: 3, lift: 4 });
        smoke(at(spot, 0.1), 4, 0x8a86a0, { radius, size: 1, alpha: 0.35 });
      }
    },
    // Threads fall and stay for a moment.
    webbed({ x, z, radius }) {
      const spot = { x, y: 0, z };
      sigil(spot, radius, SIGIL.thorns, 0xdfe4f4, { reveal: REVEAL.spread, appear: 0.12, life: 2, grow: 1, core: 0xffffff, alpha: 0.75 });
      times(9, () => streak({
        x0: x + random(-radius, radius), z0: z + random(-radius, radius), x1: x + random(-radius, radius), z1: z + random(-radius, radius),
      }, 0xeef0ff, { y: random(0.15, 0.7), life: random(0.7, 1.4), width: 0.09 }));
      ring(spot, radius, 0xe4e8ff);
    },
    // Heavy feet, or a heavy belly.
    crashed({ x, z, radius }, color, { wet = false, boss = false } = {}) {
      const spot = { x, y: 0, z };
      shockwave(spot, radius, 0xffffff, color, { height: boss ? 1.5 : 0.8 });
      ring(spot, radius, color, { life: 0.5 });
      if (wet) {
        sparks(at(spot, 0.3), boss ? 30 : 12, 0xbfeeff, { speed: radius * 2.2, lift: 7, life: 0.7 });
        smoke(at(spot, 0.2), boss ? 9 : 4, 0xa0d4e4, { radius, size: 1.4, push: radius, alpha: 0.35 });
      } else {
        rocks(spot, boss ? 18 : 7, { speed: radius * 1.6, lift: 6, size: boss ? 0.24 : 0.15 });
        smoke(at(spot, 0.1), boss ? 9 : 4, 0x8a8298, { radius, size: 1.5, push: radius * 1.2, alpha: 0.42 });
      }
      if (boss) {
        fissure(spot, radius * 0.9, { hot: 0xffffff, color, life: 2 });
        flash(at(spot, 0.8), color, 1.1);
      }
    },
    // Dust and light behind someone who ran through the room.
    charged(from, to, color) {
      const line = { x0: from.x, z0: from.z, x1: to.x, z1: to.z };
      streak(line, color, { life: 0.4, width: 1 });
      alongLine(line, 7, (spot, share) => {
        smoke(at(spot, 0.1), 2, 0x8f889c, { size: 1.3, alpha: 0.4, delay: share * 0.12, push: 1.6 });
        sparks(at(spot, 0.3), 3, color, { speed: 3, lift: 3, delay: share * 0.12 });
      });
    },
    // A ghost is here, and then it is there.
    ghosted(from, to) {
      for (const [spot, delay] of [[from, 0], [to, 0.08]]) {
        volume({ x: spot.x, z: spot.z, delay, radius: 0.7, end: 0.25, height: 2.6, top: 0.7, twist: 3, spin: 7, rise: 1.5, coarseness: 3, thickness: 0.5, life: 0.55, color: 0xe4dcff, deep: 0x4a30c0, alpha: 0.7, additive: 0.85 });
        motes(at(spot, 0.3), 9, 0xc8b8ff, { radius: 0.7, rise: 2, delay });
      }
    },
    shieldRaised(position, height) {
      decal({ design: SIGIL.shield, ...at(position, height * 0.6), upright: true, turn: Math.PI / 4, reveal: REVEAL.whole, life: 0.7, size: height * 0.5, end: height * 1.1, color: 0x6fb4ff, core: 0xffffff });
      motes(at(position, 0.3), 12, 0x9accff, { radius: 0.9, rise: 2, tile: TILE.star, size: 0.24, spin: 3 });
      ring(position, 1.6, 0x7abaff);
    },
    shieldStruck(position, from) {
      const turn = Math.atan2(from.x - position.x, from.z - position.z);
      decal({ design: SIGIL.shield, ...ahead(position, turn, 0.75, 1.1), upright: true, turn, reveal: REVEAL.whole, life: 0.22, size: 0.9, end: 1.35, color: 0x6fb4ff, core: 0xffffff, alpha: 0.8 });
      sparks(at(position, 1.1), 5, 0xa8d4ff, { speed: 4, lift: 2, yaw: turn, spread: 1.6 });
    },
    shieldBroken(position, height) {
      times(16, () => chunk({
        ...at(position, height * 0.55), vx: random(-6, 6), vy: random(1, 6), vz: random(-6, 6), life: random(0.5, 0.9), width: 0.18, height: 0.4,
        gravity: 11, spin: random(6, 14), leanX: random(-1, 1), leanZ: random(-1, 1), glow: 1, color: 0x8ac4ff,
      }));
      shockwave(position, 2.2, 0xe0f0ff, 0x3a80e0, { height: 1.2 });
      ring(position, 2.2, 0x8ac4ff);
      flash(at(position, 1), 0x6ab0ff, 1.1);
    },
    // Someone climbs out of the floor.
    emerged(position, color) {
      fissure(position, 1.15, { hot: 0xffffff, color, life: 1.4 });
      rocks(position, 8, { speed: 2.4, lift: 4.5, size: 0.15 });
      smoke(at(position, 0.1), 4, 0x5a5468, { size: 1.2, alpha: 0.45 });
      motes(at(position, 0.2), 6, color, { radius: 0.7, rise: 2 });
    },
    crumbled(position) {
      rocks(position, 7, { speed: 1.8, lift: 2.6, size: 0.14, color: 0xcfc8b8 });
      smoke(at(position, 0.4), 4, 0x6a6478, { size: 1.1, alpha: 0.5, rise: 0.6 });
    },
    // A boss shows what it was hiding.
    transformed(position, color, height) {
      for (const delay of [0, 0.18, 0.36]) ring(position, 6.5, color, { life: 0.9, delay });
      volume({ form: FORM.dome, x: position.x, z: position.z, radius: 1, end: 7.5, height: 0.6, life: 0.9, coarseness: 3, thickness: 0.72, rim: 1, color: 0xffffff, deep: color, alpha: 0.75 });
      volume({ x: position.x, z: position.z, radius: height * 0.5, end: height * 0.4, height: height * 2, top: 0.6, twist: 4, spin: 6, rise: 2, coarseness: 3, thickness: 0.5, life: 1.3, color: 0xffffff, deep: color, alpha: 0.7, additive: 0.85 });
      pillar(position, color, { height: 10, width: 2.4, life: 1.4, alpha: 0.6 });
      sigil(position, 3.6, SIGIL.void, color, { appear: 0.35, life: 2.2, spin: 1, core: 0xffffff });
      fissure(position, 4, { hot: 0xffffff, color, life: 4 });
      sparks(at(position, 1.2), 30, color, { speed: 8, lift: 8, life: 1 });
      flash(at(position, 1.4), color, 2);
    },
    // The bell gives everything back.
    bellRung({ x, z }) {
      const spot = { x, y: 0, z };
      for (const delay of [0, 0.22, 0.44, 0.66]) ring(spot, 9, 0xffe0a0, { life: 1.3, delay });
      for (const delay of [0, 0.4]) {
        volume({ form: FORM.dome, x, z, radius: 1, end: 10, height: 0.5, life: 1.3, delay, coarseness: 3, thickness: 0.8, rim: 1, color: 0xfff4d8, deep: 0xc08a30, alpha: 0.55 });
      }
      sigil(spot, 4.2, SIGIL.glory, 0xffc860, { appear: 0.6, life: 2.6, spin: 0.4, core: 0xffffff });
      motes(at(spot, 0.4), 44, 0xffe8b0, { radius: 4, rise: 2.6, life: 2, tile: TILE.star, size: 0.3, stagger: 0.9, spin: 2 });
      flash(at(spot, 2), 0xffd890, 1.8);
    },
  };
}
