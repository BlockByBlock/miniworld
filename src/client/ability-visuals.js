// What an ability leaves on the hero and in the room while it lasts.
import * as THREE from 'three';
import { chargeShield, wearIron } from '../bodies/character-fx.js';
import { WHIRL_SECONDS } from '../effects/combat-show.js';
import { growToward } from '../bodies/companion-bodies.js';
import { createSpellFlight } from '../effects/spell-flight.js';
import { ITEM_DEFS, ZONE_BY_ID } from './world.js';
import { companionActors, enemies, kit, lootDrops, settings, state, visibleZoneIds } from './session.js';
import { camera, combatFxRoot, dungeonLights } from './stage.js';
import { isRunActive } from './playing.js';
import { player } from './hero.js';
import {
  berserkerProps, bladeTrail, frostCages, ghostPack, huntProps, knightProps, mageProps, moodLighting, projectilePool,
  rogueProps, seaProps, snowDome, spellShow, townDummy, ultimateShow,
} from './building.js';
import { isDisguised } from './overhead.js';
import { combat } from './combat-effects.js';
import { cancelApproach, updateForm } from './actions.js';

export function spawnBurst(position, color = 0xf0c071, count = 12) {
  spellShow.sparkle(position, color, count);
}

export const { launch: spawnSpellProjectile, update: updateSpellProjectiles, clear: clearSpellProjectiles } = createSpellFlight({
  hero: () => player,
  pool: () => projectilePool,
  show: () => spellShow,
  effects: combatFxRoot,
  isCalm: () => settings.reducedMotion,
  isGoing: () => isRunActive(),
});

// The numbers behind a zone, which can be one part of an ability. See lasting.js.
const rulesOfZone = ({ part }, ability) => (part ? { radius: ability.radius, ...ability[part] } : ability);

// Everyone a spell can leave something on.
const dummyShown = [];
function foesShown() {
  if (state.mode === 'dungeon') return enemies;
  dummyShown.length = 0;
  if (townDummy) dummyShown.push(townDummy);
  return dummyShown;
}

const LASTING_EFFECT_SECONDS = 0.05;
let lastingEffectTimer = 0;

// Effects that last as long as a buff or a status, topped up 20 times a second.

function updateLastingEffects(delta) {
  lastingEffectTimer -= delta;
  if (lastingEffectTimer > 0) return;
  lastingEffectTimer = LASTING_EFFECT_SECONDS;
  const { position } = player.root;
  const { combat: effect } = state;
  if (effect.frenzy > 0) spellShow.raging(position);
  if (effect.lifesteal > 0) spellShow.thirsting(position);
  if (effect.safe > 0) spellShow.untouched(position);
  if (effect.swordUp > 0) spellShow.swordIsUp(position, player.root.rotation.y, effect.turned);
  if (effect.entrance > 0) spellShow.entering(position);
  if (effect.mad) spellShow.mad(position);
  if (kit.passives.catching && effect.catchWait === 0) spellShow.fistReady(position, player.root.rotation.y);
  if (effect.plates) spellShow.regrowing(position);
  if (effect.wildTimer > 0) spellShow.stillWild(position);
  if (kit.passives.tooHot && state.combatStarted) spellShow.hotToTouch(position);
  for (const { companion, root } of companionActors) {
    if (!companion || companion.down) continue;
    if (combat.isAlpha(companion)) spellShow.enormous(root.position);
    else if (effect.wild > 0) spellShow.feral(root.position);
    if (companion.definition.shelter) spellShow.sheltered(root.position);
    if (companion.definition.grows && !companion.definition.leaves) spellShow.treeStands(root.position);
  }
  for (const smoke of effect.smokes) spellShow.smokeHangs(smoke);
  if (effect.vanished > 0) spellShow.stillUnseen(position);
  for (const zone of effect.zones) {
    const ability = combat.abilityFor(zone.slot, zone.move);
    if (ability) spellShow.linger(zone.part ?? ability.icon, zone, rulesOfZone(zone, ability));
  }
  const { whiteHot } = kit.style;
  for (const enemy of foesShown()) {
    if (enemy.dead || !enemy.root.visible) continue;
    if (effect.dazzled[enemy.id]) spellShow.stillDazzled(enemy.root.position, enemy.height);
    if (whiteHot && enemy.flames >= whiteHot.at) spellShow.glowed(enemy.root.position);
    if (enemy.cold > 0 && !(enemy.frozenTimer > 0)) spellShow.chilled(enemy.root.position, enemy.cold);
    if (enemy.awake && kit.passives.slowWorld && combat.paceOf(enemy) < 1) spellShow.slowTime(enemy.root.position);
    if (enemy.awake && kit.style.shield && combat.paceOf(enemy) < 0.95) spellShow.pressed(enemy.root.position, position);
    if (enemy.burnTimer > 0) spellShow.burning(enemy.root.position);
    if (enemy.ablaze > 0) spellShow.ablaze(enemy.root.position);
    if (enemy.poisonTimer > 0) spellShow.stillPoisoned(enemy.root.position);
    if (enemy.fearTimer > 0) spellShow.stillScared(enemy.root.position, enemy.height);
    if (enemy.bleedTimer > 0) spellShow.bleeding(enemy.root.position);
    if (enemy.rootTimer > 0 && !kit.hero.forms) spellShow.heldFast(enemy.root.position);
    if (enemy.exposeTimer > 0 && kit.passives.dive) spellShow.soaked(enemy.root.position, enemy.height);
    else if (enemy.exposeTimer > 0) spellShow.exposed(enemy.root.position);
    if (enemy.frozenTimer > 0) spellShow.freezing(enemy.root.position);
    if (enemy.id === effect.aimId && effect.aim > 0) spellShow.weakSpot(enemy.root.position, enemy.height, combat.aimShare(), state.elapsed, camera.position);
    if (enemy.angryTimer > 0) spellShow.angry(enemy.root.position, enemy.height);
    if (enemy.slowTimer > 0) spellShow.slowed(enemy.root.position);
    if (enemy.stunTimer > 0) spellShow.dazed(enemy.root.position, enemy.height, state.elapsed);
    if (enemy.pendingEnemyAttack?.kind === 'cast') spellShow.casting(enemy.root.position, enemy.pendingEnemyAttack.color);
  }
}

const SLOW_EFFECT_SECONDS = 0.5;
let slowEffectTimer = 0;

// What marks a place rather than a moment: loot on the floor, and a boss.
export function updateSlowEffects(delta) {
  slowEffectTimer -= delta;
  if (slowEffectTimer > 0) return;
  slowEffectTimer = SLOW_EFFECT_SECONDS;
  for (const drop of lootDrops) {
    if (!drop.collected && visibleZoneIds.has(drop.zoneId)) spellShow.glimmer(drop.position, ITEM_DEFS[drop.itemId].color);
  }
  for (const enemy of enemies) {
    if (enemy.impaled && !enemy.dead && enemy.root.visible) spellShow.spikeStays(enemy.root.position, enemy.height);
    if (enemy.boss && !enemy.dead && enemy.root.visible && !isDisguised(enemy)) spellShow.looming(enemy.root.position, enemy.body.aura, enemy.phase > 0);
  }
}

let mistTimer = 0;

// Low mist drifting through the room the hero is in.
export function updateMist(delta) {
  mistTimer -= delta;
  if (mistTimer > 0 || settings.reducedMotion) return;
  mistTimer = 0.38;
  const room = ZONE_BY_ID.get(state.currentRoomId);
  spellShow.mist({
    x: THREE.MathUtils.lerp(room.minX + 1.5, room.maxX - 1.5, Math.random()),
    z: THREE.MathUtils.lerp(room.minZ + 1.5, room.maxZ - 1.5, Math.random()),
  }, moodLighting.mist);
}

// Only the model turns, not the hero.
let whirlSeconds = 0;

export function spinHero(seconds) {
  if (seconds === 0) stopWhirl();
  else if (!settings.reducedMotion) whirlSeconds = seconds;
}

export function stopWhirl() {
  whirlSeconds = 0;
  player.visual.rotation.y = 0;
}

// Only the model leaves the floor. The hero lands exactly when the blow does.
const hop = { height: 0, seconds: 0, age: 0, ground: 0 };

export function startHop(height, seconds) {
  if (hop.height === 0) hop.ground = player.visual.position.y;
  Object.assign(hop, { height, seconds, age: 0 });
}

export function endHop() {
  if (hop.height > 0) player.visual.position.y = hop.ground;
  hop.height = 0;
}

function updateHop(delta) {
  if (hop.height === 0) return;
  hop.age += delta;
  const share = hop.age / hop.seconds;
  if (share >= 1) endHop();
  else player.visual.position.y = hop.ground + hop.height * 4 * share * (1 - share);
}

// Ends whatever the hero was doing, including what is still in the air, so none
// of it carries over to another hero, another place, or the end of the run.
export function stopHeroAction() {
  cancelApproach();
  player.pendingAction = null;
  player.attackTarget = null;
  player.attackTimer = 0;
  player.attackLock = 0;
  player.attackCooldown = 0;
  clearSpellProjectiles();
  bladeTrail.clear();
  ghostPack.clear();
  berserkerProps.clear();
  knightProps.clear();
  mageProps.clear();
  snowDome.clear();
  huntProps.clear();
  seaProps.clear();
  rogueProps.clear();
  wearIron(player, false);
  chargeShield(player, 0, 0);
  player.glide = null;
  player.visual.visible = true;
  stopWhirl();
  endHop();
  dungeonLights.endFlash();
}

function updateWhirl(delta) {
  if (whirlSeconds <= 0) return;
  whirlSeconds = Math.max(0, whirlSeconds - delta);
  const left = whirlSeconds / WHIRL_SECONDS;
  player.visual.rotation.y = -Math.PI * 4 * left * left;
}

export function updateAbilityVisuals(delta) {
  projectilePool.updateTime(state.elapsed);
  updateSpellProjectiles(delta);
  if (!isRunActive()) return;
  updateForm(delta);
  updateWhirl(delta);
  updateHop(delta);
  ghostPack.update(delta, spellShow.haunted);
  ultimateShow.update(delta, state.combat.ultimate?.middle);
  // An ultimate can make a giant of anybody, and some grow with every kill.
  growToward(player.root, combat.size(), delta);
  berserkerProps.throwing(player.flying);
  berserkerProps.update(delta, player.root.position, state.combat.stones);
  knightProps.update(delta, player.root);
  chargeShield(player, combat.filledShield(), state.elapsed);
  mageProps.update(delta, player.root, foesShown(), {
    spirits: kit.passives.spirit?.count ?? 0, isAhead: state.combat.ahead !== null,
  });
  snowDome.update(delta, state.combat.dome, player.root.position);
  huntProps.update(delta, player.root, {
    isBowUp: state.combat.bow > 0,
  });
  seaProps.update(delta, player.root, {
    guards: kit.passives.rayGuard?.count ?? 0, guardRadius: kit.passives.rayGuard?.radius, room: state.mode === 'dungeon' ? ZONE_BY_ID.get(state.currentZoneId) : null, friends: companionActors,
  });
  rogueProps.update(delta, state.combat.bombs.length);
  player.visual.visible = !(state.combat.vanished > 0);
  frostCages.update(delta, state.elapsed, foesShown(), (position) => spawnBurst(position, 0xbfefff, 14));
  wearIron(player, state.combat.giant > 0);
  // The Avenging Angel brings a halo of its own.
  const hasHalo = !combat.form();
  for (const part of player.halo) part.visible = hasHalo;
  bladeTrail.update(delta, player.handWeapon, player.root.position);
  updateLastingEffects(delta);
}
