// What `?e2e` pages may read and do. See diagnostics.js.
import { installDiagnostics } from '../diagnostics.js';
import { app, E2E_ENABLED, objective, objectiveDetail } from './page.js';
import { enemies, lootDrops, practiceMeter, runTracker, settings, state, zoneRenderGroups } from './session.js';
import { camera, dungeonLights, gpuRendererName, renderer, softwareRenderer } from './stage.js';
import { renderingPaused } from './playing.js';
import { setDifficulty, updateSetting } from './options.js';
import {
  getHeroState, learnSkill, player, setHero, setHeroScreenOpen, takeBackSkill, unlockUltimate,
} from './hero.js';
import { guide, restoreShade, townDummy, townNpcs } from './building.js';
import { countLivingEnemies, isOpened, updateZoneVisibility } from './zones.js';
import { enterDungeon } from './journeys.js';
import { talkToTownNpc } from './town-talk.js';
import {
  isTargetableEnemy, isWalkable, moveActorWithinMap, runObjectivesComplete, selectTarget,
} from './targeting.js';
import { updateProgression } from './progression.js';
import { createLootVisual, nearestLootDrop, updateLootDrops } from './loot.js';
import { clearEnemies, findGate, openGate } from './places.js';
import { interact } from './interactions.js';
import { combat, foes } from './combat-effects.js';
import { useAction } from './actions.js';
import { damagePlayer, walkToward } from './motion.js';
import { clearClickMove, clearInputState, clickMoveActive } from './input.js';

function getRenderMetrics() {
  if (!renderer) return null;
  const info = renderer.info;
  return {
    mode: state.mode,
    roomId: state.currentRoomId,
    calls: info.render.calls,
    triangles: info.render.triangles,
    programs: info.programs?.length ?? 0,
    geometries: info.memory.geometries,
    textures: info.memory.textures,
    activeLights: dungeonLights.countLit(),
    resolutionScale: state.resolutionScale,
    pixelRatio: renderer.getPixelRatio() * state.resolutionScale,
    shadowMapEnabled: renderer.shadowMap.enabled,
    softwareRenderer,
    gpuRendererName,
  };
}

// Installed before start() so load-time errors reach the published snapshot.
export const diagnostics = E2E_ENABLED ? installDiagnostics({
  getRenderer: () => renderer,
  app,
  state,
  camera,
  get townNpcs() {
    return townNpcs;
  },
  zoneRenderGroups,
  enemies,
  lootDrops,
  objective,
  objectiveDetail,
  get player() {
    return player;
  },
  get renderingPaused() {
    return renderingPaused;
  },
  get townDummy() {
    return townDummy;
  },
  getRenderMetrics,
  getSettings: () => ({ ...settings }),
  updateSetting,
  getRunStats: () => runTracker.getStats(state.elapsed),
  getDeathRecap: () => runTracker.getDeathRecap(),
  getPracticeSummary: () => practiceMeter.summary(state.elapsed),
  getHeroState,
  getGuide: () => (guide.isHere && guide.actor.root.visible ? { x: guide.actor.root.position.x, z: guide.actor.root.position.z } : null),
  setHeroScreenOpen,
  setHero,
  learnSkill,
  takeBackSkill,
  unlockUltimate,
  setDifficulty,
  selectTownDummy: () => selectTarget(townDummy),
  selectEnemyByName: (name) => {
    const enemy = enemies.find((candidate) => candidate.name === name && isTargetableEnemy(candidate));
    if (enemy) selectTarget(enemy);
    return Boolean(enemy);
  },
  selectEnemyById: (id) => selectTarget(enemies.find((candidate) => candidate.id === id)),
  clearClickMove,
  isClickMoving: () => clickMoveActive,
  countLivingEnemies,
  getThreats: () => foes.threats(),
  getSwings: () => foes.swings(),
  runObjectivesComplete,
  isOpened,
  updateZoneVisibility,
  restoreShade,
  enterDungeon,
  talkToTownNpc,
  updateProgression,
  isWalkable,
  moveActorWithinMap,
  walkToward,
  createLootVisual,
  nearestLootDrop,
  updateLootDrops,
  findGate,
  clearEnemies,
  openGate,
  interact,
  clearInputState,
  useAction,
  damagePlayer,
  // Leaves the boss of this room with this share of its health.
  woundBoss: (share) => {
    const boss = enemies.find((enemy) => (enemy.boss || enemy.champion) && enemy.roomId === state.currentRoomId);
    Object.assign(boss, { hp: Math.ceil(boss.maxHp * share), shield: 0, awake: true });
  },
  damageBeasts: (amount) => { for (const beast of [...state.companions]) combat.hurt(beast, amount, { source: 'Crypt Husk' }); },
}) : null;
