// Key E: what it would do here, and doing it.
import { playSfx } from '../audio.js';
import { createChestLid } from '../scenery/chest-lid.js';
import { setHtml } from '../ui/dom.js';
import { MOST_DRAFTS, pieceNumber, verdictOn } from '../game/gear.js';
import {
  applyChestRewards, bellBlock, closeOpenGates, hasBranchSeals, INTERACT_RADII, passageBlock,
} from '../game/world-rules.js';
import { WORLD_DATA } from '../world-data.js';
import { interaction } from './page.js';
import { ITEM_DEFS, regionOf, ZONE_BY_ID } from './world.js';
import { state, zoneRenderGroups } from './session.js';
import { camera, controls } from './stage.js';
import { canPlay, isRunActive } from './playing.js';
import { setToast } from './messages.js';
import { growFoes } from './options.js';
import { changeSkills, player, skillsLearned, syncHeroPresentation, unsettle } from './hero.js';
import {
  applyFinish, createStatic, finishFor, foeShow, gateFrames, landmarks, moodLighting, sceneries, spellFx, spellShow,
  syncRimMood, tales,
} from './building.js';
import { isOpened, updateZoneVisibility } from './zones.js';
import { npcInReach, takeLastLook, updateModeUi } from './journeys.js';
import { rememberPlace, saveCheckpoint } from './checkpoint.js';
import { talkToTownNpc } from './town-talk.js';
import { clearSelectedTarget } from './targeting.js';
import { updateProgression } from './progression.js';
import { sayBreaker, updateHealthUi } from './hud.js';
import { findCard } from './gear.js';
import { collectLootDrop, nearestLootDrop } from './loot.js';
import {
  chestBlockReason, gateOpenVerdict, livingIn, nearestClosedChest, nearestClosedGate, openGate, showClosed,
} from './places.js';
import { updateQuestUi } from './goals.js';
import { stopHeroAction } from './ability-visuals.js';
import { spawnCombatText } from './overhead.js';
import { combat, companionBodies, foes } from './combat-effects.js';
import { addCameraFeedback } from './camera.js';
import { clearClickMove } from './input.js';

const isNear = ({ roomId, position: [x, z] }, reach) => roomId === state.currentRoomId
  && Math.hypot(player.root.position.x - x, player.root.position.z - z) <= reach;
const nearbyPassage = () => WORLD_DATA.passages.find((passage) => isNear(passage, INTERACT_RADII.passage)) ?? null;
const passageBlockReason = (passage) => passageBlock({
  passage, living: livingIn(state.currentRoomId), isOpened,
});

// The prompt and E key use the same interaction priority.
function interactionCandidate() {
  const wanted = nearestLootDrop(INTERACT_RADII.loot, 2);
  if (wanted) return { kind: 'loot', item: wanted };
  // A relic that was put down here waits until there is nothing else to do.
  const loot = nearestLootDrop(INTERACT_RADII.loot, 1);
  const chest = nearestClosedChest(INTERACT_RADII.chest);
  if (chest && (!loot || !chestBlockReason(chest))) return { kind: 'chest', item: chest };
  const gate = nearestClosedGate(INTERACT_RADII.gate);
  if (gate && (!loot || gateOpenVerdict(gate).ok)) return { kind: 'gate', item: gate };
  const passage = nearbyPassage();
  if (passage && (!loot || !passageBlockReason(passage))) return { kind: 'passage', item: passage };
  if (isNear(WORLD_DATA.bell, INTERACT_RADII.bell) && (!loot || !bellBlock(state))) return { kind: 'bell', item: WORLD_DATA.bell };
  const tale = tales.nearest(player.root.position);
  if (tale) return { kind: 'tale', item: tale };
  return loot ? { kind: 'loot', item: loot } : null;
}

// Whether E was pressed once at the bell. The second press rings it.
let bellAsked = false;

// Why the hero leaves something lying in front of them, or null.
function leftoverHint() {
  const drop = nearestLootDrop(INTERACT_RADII.loot, 0);
  if (!drop) return null;
  const { name, kind } = ITEM_DEFS[drop.itemId];
  if (kind === 'draft') return `You carry ${MOST_DRAFTS} drafts. Press <kbd>Q</kbd> to drink one.`;
  const worn = state.gear[kind];
  return `${name} ${pieceNumber(ITEM_DEFS[drop.itemId], drop.value)}: no better than your ${pieceNumber(ITEM_DEFS[worn.itemId], worn.value)}`;
}

// What key E would do here, or why it would not.
function interactionHint(candidate) {
  const press = (what) => `Press <kbd>E</kbd> ${what}`;
  if (state.mode === 'town') {
    if (state.teleporting) return state.chapter === 'shore' ? 'Elin is opening the coast road…' : 'The hunter is opening the crypt path…';
    const npc = npcInReach();
    return npc && press(`to speak with ${npc.name}`);
  }
  const { kind, item } = candidate ?? {};
  if (kind !== 'bell') bellAsked = false;
  switch (kind) {
    case undefined:
      return leftoverHint();
    case 'loot':
      return press(verdictOn(item, state, ITEM_DEFS) === 'ask' && state.gear[ITEM_DEFS[item.itemId].kind]
        ? `to wear ${ITEM_DEFS[item.itemId].name} instead`
        : `to pick up ${ITEM_DEFS[item.itemId].name}`);
    case 'chest':
      return press(item.id === 'crown-rest' ? 'to put the crown back' : `to open ${item.name.toLowerCase()}`);
    case 'passage':
      return passageBlockReason(item) ?? press(`to take ${item.name}`);
    case 'bell':
      if (bellBlock(state)) return null;
      return press(bellAsked
        ? `again to take back every point in ${skillsLearned()} ${skillsLearned() === 1 ? 'skill' : 'skills'}`
        : 'to ring the bell and learn your skills anew');
    case 'tale': {
      const { kind: tale, name, told, lines } = item;
      return press(tale === 'person' ? `to speak with ${name}` : told > 0 && told < lines.length ? 'to turn it over' : `to read the ${name.toLowerCase()}`);
    }
    default: {
      const verdict = gateOpenVerdict(item);
      if (!verdict.ok) return verdict.message;
      const destinationId = item.roomIds.find((id) => id !== state.currentRoomId);
      const { sign } = item.corridor;
      const way = press(`to open the way to ${(ZONE_BY_ID.get(destinationId)?.label ?? 'the next chamber').toLowerCase()}`);
      return sign && livingIn(destinationId) > 0
        ? `${way}<span class="interaction-warning">HARD FIGHT · ${sign.name}. ${sayBreaker(sign.detail)} Worth a skill point, and you may skip it.</span>`
        : way;
    }
  }
}

export function updateInteractionUi() {
  const candidate = isRunActive() && state.mode === 'dungeon' ? interactionCandidate() : null;
  const hint = isRunActive() ? interactionHint(candidate) : null;
  interaction.classList.toggle('is-hidden', !hint);
  if (hint) setHtml(interaction, hint);
  // Key E would swap what the hero wears there for this one.
  if (candidate?.kind === 'loot' && verdictOn(candidate.item, state, ITEM_DEFS) === 'ask') findCard.show(candidate.item, state.gear[ITEM_DEFS[candidate.item.itemId].kind]);
  else findCard.hide();
}

const STORY_CHESTS = {
  'warden-spoils': {
    words: 'HALF A CROWN',
    note: 'You take half a broken crown, and a torn sea chart. Night air drifts down the stairs.',
    then: () => landmarks.openStairs(),
  },
  'captain-chest': {
    words: 'THE OTHER HALF',
    note: 'Both halves of the crown are yours, and the captain’s bell falls still. Take them home.',
    then: () => sceneries.shore.silence(),
  },
  'crown-rest': {
    words: 'BOTH HALVES',
    note: 'The crown is whole again. All over Ravenrest, the dead lie down.',
    then() {
      takeLastLook();
      sceneries.ravenrest.layToRest();
      syncRimMood();
      playSfx('earned');
      playSfx('ships-bell');
    },
  },
};

export function openChest(chest) {
  if (!chest || chest.opened) return;
  const blockReason = chestBlockReason(chest);
  if (blockReason) {
    setToast(blockReason, 2200);
    return;
  }
  showChestOpened(chest);
  spellShow.unsealed(chest.position, chest.kind === 'archive' ? 0x9a5cff : 0xe09020);
  applyChestRewards(state, chest);
  if (chest.kind === 'seal') {
    syncHeroPresentation();
    spawnCombatText(chest.position, `${chest.branch.toUpperCase()} SEAL`, '#f2cf7c', 1.8);
    setToast(hasBranchSeals(state.seals)
      ? 'Both seals are yours. The northern gate in the Bell Hub will open.'
      : `The ${chest.branch}ern seal is yours. Across the hub, the other wing wakes up.`, 3200);
  } else if (chest.kind === 'archive') {
    spawnCombatText(chest.position, 'ARCHIVE KEY', '#c9b2f0', 1.8);
    setToast('The Archive key hums toward the eastern door.', 2400);
  } else if (chest.kind === 'final') {
    const { words, note, then } = STORY_CHESTS[chest.id];
    spawnCombatText(chest.position, words, '#f2cf7c', 1.8);
    setToast(note, 3600);
    then();
  } else {
    spawnCombatText(chest.position, 'RENEWED', '#9fe1bb', 1.8);
    setToast(`${chest.name} restores vitality and hastens your abilities.`);
  }
  updateHealthUi();
  updateProgression();
  updateQuestUi();
  saveCheckpoint();
}

export function showChestOpened(chest, { atOnce = false } = {}) {
  chest.opened = true;
  // The grave stays what it is.
  if (chest.id === 'crown-rest') return;
  chest.root.visible = false;
  chest.rewardRoot = applyFinish(createStatic('chestGold', {
    x: chest.position.x,
    z: chest.position.z,
    width: 1.35,
    height: 1.05,
    parent: zoneRenderGroups.get(chest.roomId),
    colliderWidth: 1.25,
    colliderDepth: 0.9,
  }), finishFor(chest.roomId));
  chest.lid = createChestLid(chest.rewardRoot);
  if (atOnce) chest.lid.openAtOnce();
}

// Stairs lead where no corridor does: the hero, the beasts, and the camera go
// there at once.
function takePassage(passage) {
  const reason = passageBlockReason(passage);
  if (reason) {
    setToast(reason, 2000);
    return false;
  }
  const { roomId, position: [x, z] } = passage.to;
  stopHeroAction();
  clearClickMove();
  clearSelectedTarget({ silent: true });
  combat.leaveBehind();
  spellFx.clear();
  showClosed(closeOpenGates(state.gates));
  const { x: fromX, z: fromZ } = player.root.position;
  player.root.position.set(x, 0, z);
  player.root.rotation.y = Math.PI;
  camera.position.x += x - fromX;
  camera.position.z += z - fromZ;
  controls.target.set(x, 0.8, z);
  state.currentRoomId = roomId;
  growFoes();
  state.currentZoneId = roomId;
  state.discoveredRooms.add(roomId);
  gateFrames.mountAll(state.gates, roomId);
  updateZoneVisibility(roomId, true);
  foes.enterRoom();
  foeShow.clear();
  syncRimMood();
  moodLighting.settle();
  state.companions.filter(({ down }) => !down).forEach(companionBodies.placeBesideHero);
  rememberPlace(x, z);
  saveCheckpoint();
  updateModeUi();
  playSfx('stairs');
  spellShow.arrived(player.root.position, regionOf(roomId) === 'forest' ? 0x9fe0b0 : 0xb890ff);
  setToast(regionOf(roomId) === 'forest'
    ? 'You climb out into the Gloamwood. Ravenrest lies on the far side.'
    : 'You climb back down into the crypt.', 3200);
  return true;
}

function ringBell() {
  const reason = bellBlock(state);
  if (reason) {
    setToast(reason, 1800);
    return false;
  }
  if (!bellAsked) {
    bellAsked = true;
    return false;
  }
  bellAsked = false;
  const count = skillsLearned();
  unsettle();
  stopHeroAction();
  changeSkills([]);
  landmarks.ringBell();
  spellShow.bellRung(player.root.position);
  playSfx('bell');
  addCameraFeedback(0.12, 1);
  setToast(`The bell gives back ${count} ${count === 1 ? 'skill' : 'skills'}, and every point in them. Press K to choose again.`, 4200);
  return true;
}

export function interact() {
  if (!canPlay()) return;
  if (state.mode === 'town') {
    const nearbyNpc = npcInReach();
    if (nearbyNpc && !state.teleporting) {
      state.interactionCount += 1;
      state.lastInteraction = { kind: 'npc', id: nearbyNpc.name };
    }
    talkToTownNpc(nearbyNpc);
    return;
  }
  state.started = true;
  const candidate = interactionCandidate();
  if (!candidate) return;
  if (candidate.kind === 'loot') collectLootDrop(candidate.item, setToast);
  else if (candidate.kind === 'chest') openChest(candidate.item);
  else if (candidate.kind === 'gate') openGate(candidate.item);
  else if (candidate.kind === 'tale') tales.tell(candidate.item);
  const done = (candidate.kind === 'passage' && takePassage(candidate.item)) || (candidate.kind === 'bell' && ringBell());

  const resolved = {
    loot: () => (candidate.item.collected ? { kind: 'loot', id: candidate.item.itemId } : null),
    chest: () => (candidate.item.opened ? { kind: 'chest', id: candidate.item.id } : null),
    gate: () => (candidate.item.open ? { kind: 'gate', id: candidate.item.corridorId } : null),
    passage: () => (done ? { kind: 'passage', id: candidate.item.id } : null),
    bell: () => (done ? { kind: 'bell', id: 'bell' } : null),
    tale: () => ({ kind: 'tale', id: candidate.item.id }),
  }[candidate.kind]();
  if (resolved) {
    state.interactionCount += 1;
    state.lastInteraction = resolved;
  }
}
