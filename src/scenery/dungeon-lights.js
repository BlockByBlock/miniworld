import * as THREE from 'three';
import { PERFORMANCE_BUDGET, collectDungeonLightRecipes } from '../optimization-contracts.js';

// The lamps below the hill and beyond it. There are always the same few, and they
// move to the rooms in view: one light more or less would recompile every material.

export const DUNGEON_LIGHT_POOL_SIZE = PERFORMANCE_BUDGET.dungeonLightPoolSize;

export function createDungeonLights(scene, { visibleZoneIds, isCalm }) {
  const lamps = new Map();
  const lights = Array.from({ length: DUNGEON_LIGHT_POOL_SIZE }, () => {
    const light = new THREE.PointLight(0xffbd74, 0, 13, 1.65);
    light.position.set(0, -50, 0);
    scene.add(light);
    // How bright it is when it does not flicker.
    return { light, base: 0 };
  });
  // A big spell lights the room for a moment by borrowing the light farthest from it.
  const flash = { light: null, life: 0, strength: 0 };

  function apply() {
    const recipes = collectDungeonLightRecipes(visibleZoneIds, lamps, DUNGEON_LIGHT_POOL_SIZE);
    flash.light = null;
    flash.life = 0;
    lights.forEach((lamp, index) => {
      const recipe = recipes[index];
      lamp.base = recipe ? recipe.intensity * 1.25 : 0;
      lamp.light.intensity = lamp.base;
      if (recipe) {
        lamp.light.color.set(recipe.color);
        lamp.light.position.set(recipe.x, 2.2, recipe.z);
      } else lamp.light.position.set(0, -50, 0);
    });
  }

  function endFlash() {
    if (flash.light) apply();
  }

  // An ultimate dims every lamp in the room, gives them all its own color, and hangs
  // one of them over the hero.
  function lightForUltimate({ lamp, power }, elapsed, hero) {
    for (let index = 0; index < lights.length; index += 1) {
      const { light, base } = lights[index];
      if (light === flash.light) continue;
      light.color.set(lamp);
      if (index > 0) {
        light.intensity = base * 0.4;
        continue;
      }
      light.position.set(hero.x, 4.2, hero.z);
      light.intensity = power * (isCalm() ? 1 : 0.9 + Math.sin(elapsed * 9) * 0.1);
    }
  }

  return {
    apply,
    endFlash,
    countLit: () => lights.filter(({ light }) => light.intensity > 0).length,
    record(zoneId, { x, z, color = 0xffbd74, intensity = 2.4 }) {
      if (!lamps.has(zoneId)) lamps.set(zoneId, []);
      lamps.get(zoneId).push({ x, z, color, intensity });
    },
    forget(zoneIds) {
      for (const zoneId of zoneIds) lamps.delete(zoneId);
    },
    flicker(elapsed, ultimate, hero) {
      if (ultimate) {
        lightForUltimate(ultimate, elapsed, hero);
        return;
      }
      if (isCalm()) return;
      for (let index = 0; index < lights.length; index += 1) {
        const { light, base } = lights[index];
        if (base <= 0 || light === flash.light) continue;
        const phase = index * 1.9;
        light.intensity = base * (0.94 + Math.sin(elapsed * 6.4 + phase) * 0.055 + Math.sin(elapsed * 11.7 + phase * 1.7) * 0.025);
      }
    },
    flash(position, color, strength) {
      if (isCalm() || flash.strength * flash.life > strength) return;
      endFlash();
      let farthest = -1;
      for (const { light, base } of lights) {
        const distance = base > 0 ? light.position.distanceToSquared(position) : Infinity;
        if (distance <= farthest) continue;
        farthest = distance;
        flash.light = light;
      }
      flash.life = 1;
      flash.strength = strength;
      flash.light.color.set(color);
      flash.light.position.set(position.x, Math.max(1.6, position.y + 0.8), position.z);
    },
    updateFlash(delta) {
      if (!flash.light) return;
      flash.life -= delta * 2.4;
      if (flash.life <= 0) endFlash();
      else flash.light.intensity = 38 * flash.strength * flash.life ** 2;
    },
  };
}
