// What lies on the floor, and picking it up.
import { playSfx } from '../audio.js';
import {
  AUTO_LOOT_DELAY, findIn, lootFor, MOST_DRAFTS, pieceNumber, pieceText, pullOf, takeOff, takeUp, verdictOn,
} from '../game/gear.js';
import { INTERACT_RADII } from '../game/world-rules.js';
import { createLootModels } from '../scenery/loot-models.js';
import { WORLD_DATA } from '../world-data.js';
import { ENEMY_PROFILES, ITEM_DEFS } from './world.js';
import {
  behind, enemies, kit, lootDrops, settings, state, visibleZoneIds, zoneRenderGroups,
} from './session.js';
import { tempColor } from './stage.js';
import { canPlay } from './playing.js';
import { queueToast } from './messages.js';
import { player } from './hero.js';
import { zoneAtPosition } from './zones.js';
import { isAtBell, lesson, refreshGear, showGear } from './gear.js';
import { spawnBurst } from './ability-visuals.js';
import { spawnCombatText } from './overhead.js';
import { addCameraFeedback } from './camera.js';

export const createLootModel = createLootModels(ITEM_DEFS);

// `value` says how strong a piece of gear is. What the hero has put down is `discarded`.
export function createLootVisual({ itemId, value = 0, discarded = false }, position) {
  const zoneId = zoneAtPosition(position)?.id ?? state.currentRoomId;
  const root = createLootModel(itemId);
  root.position.copy(position);
  root.position.y = 0.36;
  zoneRenderGroups.get(zoneId).add(root);
  const drop = {
    itemId,
    value,
    zoneId,
    root,
    position: position.clone(),
    phase: Math.random() * Math.PI * 2,
    age: 0,
    collected: false,
    discarded,
  };
  lootDrops.push(drop);
  return drop;
}

export function spawnLootDrop(enemy) {
  if (enemy.lootDropped) return;
  enemy.lootDropped = true;
  const itemId = lootFor(enemy, ENEMY_PROFILES);
  if (!itemId) return;
  createLootVisual({ itemId }, enemy.root.position);
  spawnCombatText(enemy.root.position, 'DRAFT', ITEM_DEFS[itemId].color, enemy.height + 0.55);
}

// What the room holds for whoever has cleared it lies where the last enemy fell.
export function spawnFind(enemy) {
  const find = findIn(WORLD_DATA, {
    seed: state.seed, roomId: enemy.roomId, enemies: [...behind.foes, ...enemies], kit, gear: state.gear,
  });
  if (!find) return;
  const { name, color } = ITEM_DEFS[find.itemId];
  createLootVisual(find, enemy.root.position);
  spawnBurst(enemy.root.position, tempColor.set(color).getHex(), 24);
  spawnCombatText(enemy.root.position, name.toUpperCase(), color, enemy.height + 0.9);
}

export const pullOfDrop = (drop) => pullOf(drop, state, ITEM_DEFS);

// `pull` leaves out whatever key E wants more or less than this.
export function nearestLootDrop(maxDistance = Infinity, pull = null) {
  let nearest = null;
  let nearestDistance = maxDistance;
  for (const drop of lootDrops) {
    if (drop.collected || !visibleZoneIds.has(drop.zoneId) || (pull !== null && pullOfDrop(drop) !== pull)) continue;
    const distance = player.root.position.distanceTo(drop.position);
    if (distance < nearestDistance) {
      nearest = drop;
      nearestDistance = distance;
    }
  }
  return nearest;
}

// Whoever pressed E hears about it at once. Otherwise it is news that can wait.
export function collectLootDrop(drop, say = queueToast) {
  if (!drop || drop.collected) return;
  const item = ITEM_DEFS[drop.itemId];
  const worn = state.gear[item.kind];
  drop.collected = true;
  drop.root.removeFromParent();
  const before = takeUp(state, drop, ITEM_DEFS);
  if (before) createLootVisual({ ...before, discarded: true }, drop.position);
  spawnBurst(drop.position, tempColor.set(item.color).getHex(), 16);
  addCameraFeedback(0.025, 0.35);
  if (item.kind === 'draft') {
    showGear();
    playSfx('pickup');
    say(`${item.name} packed: ${state.drafts} of ${MOST_DRAFTS}. Press Q to drink.`, 2200, 'drafts');
    return;
  }
  refreshGear();
  playSfx('equip');
  const was = worn && item.kind !== 'relic' ? ` Before: ${pieceNumber(ITEM_DEFS[worn.itemId], worn.value)}.` : '';
  say(`${item.name}. ${pieceText(item, drop.value)}${was}`, 3200, item.kind);
}

// What the hero wears of this kind goes to the floor at their feet, and stays there until
// they press E for it.
export function putDownGear(kind) {
  if (state.mode !== 'dungeon') return;
  const piece = takeOff(state, kind);
  if (!piece) return;
  createLootVisual({ ...piece, discarded: true }, player.root.position);
  refreshGear();
  playSfx('pickup');
}

export function updateLootDrops(delta) {
  for (const drop of lootDrops) {
    if (drop.collected || !visibleZoneIds.has(drop.zoneId)) continue;
    drop.age += delta;
    drop.phase += delta * 2.2;
    drop.root.position.y = 0.38 + Math.sin(drop.phase) * 0.09;
    drop.root.rotation.y += delta * 0.85;
  }
}

export function updateAutoLoot() {
  if (!settings.autoLoot || !canPlay() || state.mode !== 'dungeon' || !state.started) return;
  for (const drop of lootDrops) {
    if (drop.collected || !visibleZoneIds.has(drop.zoneId)) continue;
    if (drop.age < AUTO_LOOT_DELAY) continue;
    if (player.root.position.distanceTo(drop.position) > INTERACT_RADII.loot) continue;
    // At the bell, one lesson after the other says what it is.
    if (verdictOn(drop, state, ITEM_DEFS) === 'take') collectLootDrop(drop, lesson !== null && isAtBell() ? () => {} : queueToast);
  }
}
