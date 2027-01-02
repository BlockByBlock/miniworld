// The hero's beasts: building their bodies, and moving them along.
import * as THREE from 'three';
import { carveOutOf, wearOwnCoat } from '../bodies/character-fx.js';
import { dye } from '../bodies/village-folk.js';
import { bodiesOf } from '../game/heroes.js';
import { HEROES } from './world.js';
import { companionActors, enemies, state } from './session.js';
import { dungeonScene } from './stage.js';
import { spawnActor, townDummy } from './building.js';
import { isEnemyAccessible, selectedTarget } from './targeting.js';
import { combat, companionBodies } from './combat-effects.js';

// Enough actors for every beast that can be out at once, built at startup so
// summoning one never compiles a shader or uploads a model during a fight.
// In the village, only beasts that need no skill are ever seen.
export function* buildCompanionActors({ early }) {
  const heroes = Object.values(HEROES.roster);
  const skills = heroes.flatMap((hero) => hero.tree).flatMap((branch) => branch.skills)
    .flatMap(({ levels, versions }) => [...levels, ...versions.flatMap((version) => version.levels)]);
  const first = heroes.flatMap((hero) => hero.companions ?? []);
  const used = new Set([...first, ...skills.flatMap(({ companions = [] }) => companions)]);
  // Who comes on top of those that are always there, and how many at most.
  const visitors = {};
  const forms = heroes.flatMap((hero) => hero.tree).flatMap(bodiesOf);
  for (const { extraBeasts } of [...heroes, ...forms].flatMap(({ abilities = {} }) => Object.values(abilities))) {
    if (extraBeasts) visitors[extraBeasts.kind] = Math.max(visitors[extraBeasts.kind] ?? 0, extraBeasts.count);
  }
  // Nobody has a soldier from the start, and a Bastion may call two at once.
  const calls = skills.flatMap(({ passives }) => passives?.reinforcement ?? []);
  visitors[calls.find(({ kind }) => kind).kind] = Math.max(...calls.map(({ count = 1 }) => count)) - 1;
  // How many copies of somebody a skill may have standing at once.
  const named = skills.flatMap(({ passives = {} }) => Object.entries(passives));
  for (const [name, { kind }] of named) {
    if (!used.has(kind) || name === 'reinforcement') continue;
    visitors[kind] = Math.max(...named.map(([other, { most = 1 }]) => (other === name ? most : 1))) - 1;
  }
  for (const kind of used) {
    if (first.includes(kind) !== early) continue;
    const {
      assetKey, name, height, color, tint, holds, grows, leaves,
    } = HEROES.companions[kind];
    const coats = new Map();
    for (let index = 0; index < 1 + (visitors[kind] ?? 0); index += 1) {
      const actor = spawnActor({
        assetKey, type: 'companion', name, x: 0, z: 0, height, sceneRoot: dungeonScene, weapons: holds && { main: { assetKey: holds } },
      });
      actor.kind = kind;
      actor.builtHeight = height;
      actor.ground = actor.visual.position.y;
      actor.leap = null;
      actor.companion = null;
      // Every tree that the game has is an autumn tree.
      if (grows && !leaves) dye(actor, new THREE.Color(color));
      else if (tint) carveOutOf(actor, { color: tint, glow: color, light: 0.03 });
      // Dark coats vanish against the crypt floor without a little light of their own.
      else wearOwnCoat(actor, coats, { glow: color });
      actor.root.visible = false;
      companionActors.push(actor);
      yield;
    }
  }
}

export function updateCompanions(delta) {
  const foes = state.mode === 'town'
    ? (townDummy && selectedTarget === townDummy && state.weaponReadyTimer > 0 ? [townDummy] : [])
    : enemies.filter((enemy) => !enemy.dead && enemy.awake && isEnemyAccessible(enemy));
  combat.updateCompanions(delta, foes);
  companionBodies.update(delta);
}
