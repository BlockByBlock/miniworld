// Hooks the shared rules of a fight up to the game: what combat.js and foes.js report, and what
// that does to the run, the panels, and whoever is in the room.
import * as THREE from 'three';
import { playSfx } from '../audio.js';
import { WHIRL_SECONDS } from '../effects/combat-show.js';
import { createCompanionBodies } from '../bodies/companion-bodies.js';
import { moodFor } from '../scenery/crypt-moods.js';
import { actFoe, tossFoe } from '../bodies/foe-bodies.js';
import { createCombat } from '../game/combat.js';
import { COMPANION_PADDING, stoodIn } from '../game/companions.js';
import { createFoes } from '../game/foes.js';
import { SLOT_KEYS } from '../game/heroes.js';
import { giftBonus } from '../game/world-rules.js';
import { DUNGEON_ACTOR_PADDING } from '../movement-contracts.js';
import { WORLD_DATA } from '../world-data.js';
import { abilitySlots } from './page.js';
import { ENEMY_PROFILES, ITEM_DEFS, ZONE_BY_ID } from './world.js';
import {
  behind, companionActors, enemies, kit, practiceMeter, renewKit, runTracker, settings, state,
} from './session.js';
import { dungeonLights, dungeonScene, movementDirection, tempColor, tempVector, townScene } from './stage.js';
import { queueToast, setToast } from './messages.js';
import { heroProgress, player, pointsLeft, skipRehearsal, syncBody, syncHeroPresentation } from './hero.js';
import {
  combatShow, foeShow, ghostPack, guide, hitFlash, moodKeyFor, moodLighting, snowDome, spellShow, syncRimMood, townDummy,
  ultimateShow,
} from './building.js';
import { isEnemyAccessible, livingEnemiesInRoom, moveActorWithinMap } from './targeting.js';
import { updateActionUi, updateHealthUi, updateProgressUi, updateTargetUi } from './hud.js';
import { gearBonuses, showGear } from './gear.js';
import { createLootVisual, spawnFind, spawnLootDrop } from './loot.js';
import { livingIn } from './places.js';
import { spawnBurst, spawnSpellProjectile, spinHero, startHop } from './ability-visuals.js';
import { spawnCombatText } from './overhead.js';
import { cancelApproach } from './actions.js';
import { blinkHero, clearSpotNear, moveHero, steerByHand, walkInSteps } from './motion.js';
import { freeSpot } from './foes.js';
import { addCameraFeedback } from './camera.js';
import { finishRun } from './endings.js';
import { clickMoveActive, clickMoveTarget } from './input.js';

//
// combat.js decides what happens; everything here shows it.

const ACTOR_OF = (entity) => (entity === 'hero' ? player : entity.actor ?? entity);
// A plain { x, z } is a place already.
export const positionOf = (entity) => ACTOR_OF(entity).root?.position ?? entity;

export const companionBodies = createCompanionBodies({
  bodies: companionActors,
  hero: () => player,
  sceneNow: () => (state.mode === 'town' ? townScene : dungeonScene),
  moveWithinMap: moveActorWithinMap,
  definitionOf: (kind) => kit.companions[kind],
  growthOf: (companion) => (combat.isAlpha(companion) ? kit.abilities.skill1.size : 1),
  positionOf,
});

export const combat = createCombat({
  getState: () => state,
  getKit: () => kit,
  renewKit,
  getGear: () => gearBonuses,
  getLevel: () => heroProgress().level,
  difficulties: WORLD_DATA.difficulties,
  listGone: () => behind.foes,
  listEnemies: () => (state.mode === 'dungeon' ? enemies : townDummy ? [townDummy] : []),
  canReach: (enemy) => (state.mode === 'dungeon' ? isEnemyAccessible(enemy) : enemy === townDummy),
  positionOf,
  launch: (...shot) => spawnSpellProjectile(...shot),
  giftOf: (effect) => giftBonus(effect, { chapter: state.chapter, tales: WORLD_DATA.tales, livingIn }),
  companionHost: {
    move(companion, dx, dz) {
      const { actor } = companion;
      const { x, z } = actor.root.position;
      moveActorWithinMap(actor, dx, dz, COMPANION_PADDING);
      actor.faceDirection(tempVector.set(dx, 0, dz));
      return Math.hypot(actor.root.position.x - x, actor.root.position.z - z);
    },
    warp(companion) {
      companionBodies.leap(companion.actor);
      companionBodies.placeBesideHero(companion);
    },
    act: companionBodies.act,
  },
  placeCompanion: companionBodies.place,
  field: {
    moveHero,
    blinkHero,
    freeSpot: (x, z) => (state.mode === 'dungeon' ? freeSpot(ZONE_BY_ID.get(state.currentRoomId), x, z) : clearSpotNear(x, z)),
    pushHero: (dx, dz) => walkInSteps(player, dx, dz),
    heroTurn: () => player.root.rotation.y,
    turnHero(turn) { player.root.rotation.y = turn; },
    // By hand, or toward the spot that was clicked.
    steering() {
      if (steerByHand()) return Math.atan2(movementDirection.x, movementDirection.z);
      return clickMoveActive ? Math.atan2(clickMoveTarget.x - player.root.position.x, clickMoveTarget.z - player.root.position.z) : null;
    },
    pushEnemy: (enemy, dx, dz) => walkInSteps(enemy, dx, dz),
    runCompanion: ({ actor }, dx, dz) => walkInSteps(actor, dx, dz, COMPANION_PADDING),
    putCompanion(companion, x, z) {
      companion.actor.root.position.set(x, 0, z);
    },
    room: () => (state.mode === 'dungeon' ? ZONE_BY_ID.get(state.currentRoomId) : null),
    isInRoom: ({ actor }) => Boolean(actor) && state.mode === 'dungeon' && stoodIn(ZONE_BY_ID.get(state.currentRoomId), actor.root.position),
  },
  emit: (type, payload) => (COMBAT_EFFECTS[type] ?? combatShow?.[type])?.(payload),
});

const isDecoy = ({ definition }) => definition.role === 'decoy';
// What is left of one that only stood in for somebody: petals, dark smoke, or straw. A tree
// withers, and somebody from the past fades away, who is the only one a Mage ever has.
function comesApart({ actor: { root }, definition }, { quiet = false } = {}) {
  const { leaves } = definition;
  if (leaves) {
    if (leaves === 'smoke') spellShow.shadeFaded(root.position);
    else spellShow.petalsFell(root.position);
    if (!quiet) playSfx(leaves === 'smoke' ? 'shade' : 'lotus');
    return;
  }
  if (definition.role !== 'decoy') return;
  const isSelf = kit.heroId === 'mage';
  if (definition.grows) spellShow.treeWithered(root.position);
  else if (isSelf) spellShow.selfFaded(root.position);
  else spellShow.strawFlew(root.position);
  if (!quiet) playSfx(definition.grows ? 'crash' : isSelf ? 'self-fades' : 'straw');
}
const foesHere = () => livingEnemiesInRoom(state.currentRoomId).map(({ root }) => root.position);

// How high a Sniper leaps after the big bolt.
const HOP_HEIGHT = 0.8;
const WOUND_COLORS = { burn: '#ff8c42', bleed: '#ff5a5a', poison: '#9fe05a' };

const COMBAT_EFFECTS = {
  missed({ ability }) {
    setToast(`${ability.name} misses.`, 900);
  },

  // An echo comes out of thin air.
  released({ slot, ability, target, echo }) {
    if (ability.kind === 'ultimate') return;
    const { position, rotation } = player.root;
    const color = tempColor.set(ability.color).getHex();
    spellShow.release(ability.icon, {
      hero: position, yaw: rotation.y, target: target?.root.position ?? null, ability, color,
    });
    if (ability.sound) playSfx(ability.sound);
    if (echo) {
      spellShow.sparkle(position, '#d8c0ff', 8);
      spawnCombatText(position, 'ECHO', '#d8c0ff', player.height + 0.5);
      return;
    }
    if (['whirlwind', 'tailSwipe'].includes(ability.icon)) spinHero(WHIRL_SECONDS);
    if (ability.kind === 'melee') {
      if (slot === 'interrupt') addCameraFeedback(ability.splash ? 0.2 : 0.12, ability.splash ? 1.7 : 1.1);
    } else if (ability.kind === 'burst') {
      addCameraFeedback(0.16, 1.4);
    } else if (ability.kind === 'blast') {
      addCameraFeedback(0.26, 2);
    } else if (['lifesteal', 'frenzy', 'pack'].includes(ability.kind)) {
      spawnCombatText(position, `${ability.name.toUpperCase()}!`, ability.color, player.height + 0.4);
      addCameraFeedback(0.1, 1);
      if (ability.kind === 'lifesteal') playSfx('heal-impact');
      if (ability.kind === 'pack' && ability.icon === 'pack' && !settings.reducedMotion) ghostPack.run(position, rotation.y);
    }
  },

  'ultimate-ready'() {
    const { color, name } = kit.abilities.ultimate;
    playSfx('ultimate-ready');
    spellShow.sparkle(player.root.position, color, 18);
    spawnCombatText(player.root.position, `${name.toUpperCase()} IS READY`, color, player.height + 1);
  },

  ultimate(details) {
    const { ability } = details;
    skipRehearsal();
    ultimateShow.begin({ ...details, sharkSize: combat.sharkSize(), main: details.main?.root.position }, player.root, ZONE_BY_ID.get(state.currentRoomId), foesHere());
    moodLighting.cast(ultimateShow.light);
    spawnCombatText(player.root.position, ability.name.toUpperCase(), ability.color, player.height + 1.4, 'ultimate');
  },

  'ultimate-blow'({ part, index, enemies }) {
    ultimateShow.blow({ part, index, enemies: enemies.map(({ root }) => root.position) });
  },

  // A new stab from every side.
  circled(details) {
    const { clip } = kit.abilities.ultimate;
    player.play([clip], { once: true, force: true, speed: 3 });
    combatShow?.circled(details);
  },

  'ultimate-sweep'({ turn, enemies, isSingle }) {
    ultimateShow.sweep({ turn, isSingle, enemies: enemies.map(({ root }) => root.position) });
  },

  'ultimate-over'() {
    ultimateShow.over();
    moodLighting.cast(null);
    dungeonLights.apply();
  },

  ready({ slot }) {
    const button = abilitySlots.find(({ dataset }) => dataset.ability === slot);
    button?.classList.remove('is-ready-again');
    // Restarts the flash if it is still going.
    void button?.offsetWidth;
    button?.classList.add('is-ready-again');
  },

  'level-up'({ level }) {
    const left = pointsLeft();
    spellShow.leveledUp(player.root.position, kit.hero.color);
    playSfx('level-up');
    spawnCombatText(player.root.position, `LEVEL ${level}`, '#ffe08a', player.height + 1.5, 'boss');
    queueToast(`Level ${level}. ${left === 1 ? 'You have a skill point' : `You have ${left} skill points`} to spend: press K.`, 3800);
    syncHeroPresentation();
    updateProgressUi();
    updateHealthUi();
  },

  'companion-changed'({ companion }) {
    companionBodies.fit(companion);
  },

  'animal-fell'({ body, rest }) {
    const { name } = kit.hero.forms[body];
    queueToast(`Your ${name.toLowerCase()} is down, and rests for ${rest} seconds. You are human again.`, 2600);
    playSfx('hurt');
    addCameraFeedback(0.3, 1.6);
  },

  'changed-form'({ form }) {
    // It is a move of its own, so whatever came before is over.
    cancelApproach();
    Object.assign(player, { attackLock: 0, attackCooldown: 0 });
    syncBody();
    spawnCombatText(player.root.position, (form?.name ?? kit.hero.name).toUpperCase(), kit.hero.color, player.height + 0.4);
    addCameraFeedback(0.1, 1);
    updateHealthUi();
    updateActionUi();
  },

  'enemy-hit'({ enemy, amount, source, slot, ability, definition, tick, staggers }) {
    // Practice in the village is no part of the run.
    if (state.mode === 'dungeon' && source !== 'foe' && source !== 'trap') runTracker.recordPlayerDamageDealt(amount);
    const color = WOUND_COLORS[source] ?? (ability ?? definition)?.color ?? '#ffb070';
    const { position } = enemy.root;
    if (source === 'burn') spellShow.burned(position);
    else if (source in WOUND_COLORS) spellShow.sparkle(position, color, 1);
    else if (source === 'companion') spellShow.bitten(position, color);
    else if (tick) spellShow.sparkle(position, color, 2);
    else if (ability && !ability.projectile) spellShow.struck(position, color, { heavy: slot !== 'attack' || ability.arcDegrees > 0 });
    if (source === 'hero' && state.combat.lifesteal > 0) spellShow.drained(position, player.root.position);
    spawnCombatText(enemy.root.position, `${amount}`, color, enemy.height + 0.2, 'damage');
    if (enemy.isPracticeDummy) {
      practiceMeter.recordHit(state.elapsed, amount, ability?.name ?? definition?.name ?? source);
      if (!(source in WOUND_COLORS)) enemy.recoil = 0.42;
      if (source === 'hero') playSfx('practice');
      updateTargetUi();
      return;
    }
    if (source === 'companion') playSfx('bite');
    if (source !== 'hero' || tick) return;
    const quick = slot === 'attack';
    // Whoever is about to strike, or is too big, does not flinch.
    if (staggers && !enemy.pendingEnemyAttack) actFoe(enemy, 'hit');
    hitFlash?.trigger(enemy);
    const weight = quick ? 0.6 : 1;
    addCameraFeedback((enemy.boss ? 0.16 : 0.08) * weight, (enemy.boss ? 1.5 : 0.75) * weight);
  },

  'shield-hit'({ enemy, amount, source }) {
    if (source === 'hero') {
      spellShow.shieldStruck(enemy.root.position, player.root.position);
      playSfx('shield-struck');
    }
    spawnCombatText(enemy.root.position, `${amount}`, '#a8d4ff', enemy.height + 0.2, 'damage');
  },

  'shield-broken'({ enemy }) {
    spellShow.shieldBroken(enemy.root.position, enemy.height);
    spawnCombatText(enemy.root.position, 'SHIELD BROKEN!', '#d8ecff', enemy.height + 0.7, 'boss');
    playSfx('shatter');
    addCameraFeedback(0.14, 1.2);
  },

  snared({ seconds }) {
    spawnCombatText(player.root.position, 'WEBBED', '#e4e8ff', player.height + 0.5);
    setToast(`Webbed: you walk slowly for ${seconds} seconds. A dash still works.`, 1800);
  },

  interrupted({ enemy, attack }) {
    runTracker.recordInterrupt({
      t: runTracker.getDuration(state.elapsed),
      targetName: enemy.name,
      castLabel: attack.label,
    });
    playSfx('interrupt');
    spellShow.interrupted(enemy.root.position);
    spawnCombatText(enemy.root.position, 'INTERRUPTED!', '#ffe38a', enemy.height + 0.9, 'boss');
    setToast(`Interrupted ${enemy.name}'s ${attack.label.toLowerCase()}!`, 1400);
  },

  'ripped-loose'({ enemy, itemId }) {
    const { color } = ITEM_DEFS[itemId];
    createLootVisual({ itemId }, enemy.root.position);
    spawnBurst(enemy.root.position, tempColor.set(color).getHex(), 14);
    spawnCombatText(enemy.root.position, 'POTION!', color, enemy.height + 0.9);
    playSfx('pickup');
  },

  'enemy-killed'({ enemy }) {
    enemy.deathTimer = 0.95;
    enemy.deathBurstTriggered = false;
    actFoe(enemy, 'death');
    if (!enemy.calledBy) runTracker.recordEnemyDefeated();
    spellShow.fell(enemy.root.position, { boss: enemy.boss });
    if (enemy.profileKey === 'warden') syncRimMood();
    spawnLootDrop(enemy);
    if (enemy.champion) {
      spellShow.earned(player.root.position, '#ffc860');
      playSfx('earned');
      spawnCombatText(player.root.position, '+1 SKILL POINT', '#ffe08a', player.height + 1.1, 'boss');
      queueToast(`${enemy.name} falls. That is worth a skill point: press K.`, 3800);
      syncHeroPresentation();
    } else if (enemy.teaches && !enemies.some(({ teaches, wave, dead }) => teaches && wave === enemy.wave && !dead)) {
      spellShow.earned(player.root.position, '#ffc860');
      playSfx('earned');
      spawnCombatText(player.root.position, '+1 SKILL POINT', '#ffe08a', player.height + 1.1, 'boss');
      if (!guide.willSay('point')) queueToast(enemy.wave > 1 ? 'Another skill point. Press K to use it.' : 'Your first skill point. Press K and learn a skill with it.', 5200);
      syncHeroPresentation();
    } else if (enemy.boss) setToast(`${enemy.name} falls!`, 2600);
  },

  'draft-stolen'({ target, drafts }) {
    spawnCombatText(target.root.position, `+${drafts} DRAFT`, ITEM_DEFS.healingDraft.color, target.height + 1.3);
    showGear();
    playSfx('pickup');
  },

  'draft-drunk'({ swift }) {
    spawnBurst(player.root.position, 0x8ed9a8, 14);
    if (swift > 0) spawnCombatText(player.root.position, 'SWIFT!', '#7fe0a0', player.height + 0.6);
  },

  'room-cleared'({ signatureEarned, last }) {
    spellShow.cleared(player.root.position, moodFor(moodKeyFor(state.currentRoomId)).beam);
    spawnFind(last);
    if (!signatureEarned) return;
    // An animal has another on that key.
    const { name, color } = kit.hero.abilities.signature;
    playSfx('earned');
    spellShow.earned(player.root.position, color);
    spawnCombatText(player.root.position, `${name.toUpperCase()} EARNED`, color, player.height + 0.8, 'boss');
    setToast(`You earned ${name}. Press ${SLOT_KEYS.signature} to use it.`, 3600);
  },

  'hero-healed'({ amount, source, countsForDeed, quiet }) {
    runTracker.recordHeal({
      t: runTracker.getDuration(state.elapsed), source, amount, hpAfter: state.playerHp, countsForDeed,
    });
    if (countsForDeed) {
      playSfx('heal-impact');
      setToast(amount > 0 ? `Vitality restored by ${amount}.` : 'Your beasts are restored.');
    }
    if (amount > 0 && !quiet) spawnCombatText(player.root.position, `+${amount}`, '#9fe1bb', player.height + 0.2, 'heal');
    updateHealthUi();
  },

  // A spell met the crest.
  'spell-broken'() {
    spellShow.brokeOnCrest(player.root.position, player.root.rotation.y, player.height);
    playSfx('crest-breaks');
    spawnCombatText(player.root.position, 'BROKEN', '#f4ecd0', player.height + 0.15);
  },
  'hero-hit'({ amount, absorbed, source = 'Guardian', label = 'Strike', isBossTelegraph = false }) {
    runTracker.recordPlayerHit({
      t: runTracker.getDuration(state.elapsed),
      source,
      attack: label,
      amount,
      hpAfter: state.playerHp,
      absorbed,
      isBossTelegraph,
    });
    if (absorbed) {
      setToast(`${source}'s hit is absorbed.`, 900);
      playSfx('ward-impact');
      spawnCombatText(player.root.position, 'ABSORBED', '#d8b5f0', player.height + 0.15);
      return;
    }
    state.weaponReadyTimer = 4.5;
    player.setWeaponSheathed(false);
    player.play(['hit'], { once: true, force: true });
    hitFlash?.trigger(player, 0.14);
    player.attackLock = Math.max(player.attackLock, 0.32);
    updateHealthUi();
    if (state.combat.dome > 0) snowDome.hit();
    spellShow.wounded(player.root.position);
    spawnCombatText(player.root.position, `-${amount}`, '#f19b87', player.height + 0.2, 'player-hit');
    playSfx('hurt');
    addCameraFeedback(0.22, 1.8);
    setToast(`${source} hits for ${amount}.`, 1050);
  },

  'hero-down'() {
    finishRun(false);
  },

  'companion-up'({ companion }) {
    // Whoever leaves something behind also comes in a way of their own.
    if (!state.loaded || isDecoy(companion) || companion.definition.leaves) return;
    const { position } = companion.actor.root;
    if (companion.definition.swims) spellShow.surfaced(position);
    else spellShow.arrived(position, 0x63e6a4);
  },

  'companion-hit'({ companion, amount }) {
    const { actor, definition } = companion;
    spawnCombatText(actor.root.position, `-${amount}`, '#f0b9a0', actor.height + 0.2, 'damage');
    if (definition.leaves === 'petals') spellShow.petalsFell(actor.root.position, 4);
    else if (definition.grows) spellShow.treeShook(actor.root.position);
    if (!definition.grows && !companion.down && actor.attackLock <= 0) actor.play([definition.clips.hit], { once: true, force: true });
  },

  'companion-down'({ companion }) {
    const { actor, definition } = companion;
    if (!definition.grows) actor.play([definition.clips.death], { once: true, force: true });
    actor.deathTimer = definition.grows || definition.leaves ? 0.4 : 1.4;
    if (isDecoy(companion) || definition.leaves) comesApart(companion);
    else playSfx('beast-down');
    // They come and go all the time.
    if (definition.leaves) return;
    spawnCombatText(actor.root.position, `${definition.name.toUpperCase()} DOWN`, '#f19b87', actor.height + 0.5);
    if (companion.remaining === null) {
      setToast(state.signatureUnlocked
        ? `Your ${definition.name.toLowerCase()} is down. Press ${SLOT_KEYS.signature} to call it back.`
        : `Your ${definition.name.toLowerCase()} is down until this room is clear.`, 2600);
    }
  },

  leapt({ companion: { actor }, target }) {
    companionBodies.leap(actor);
    spellShow.leapt(actor.root.position, positionOf(target));
  },

  'beast-charges'({ companion: { actor, definition }, line }) {
    companionBodies.charge(actor);
    actor.play([definition.clips.run], { force: true, speed: 1.8 });
    spellShow.charged({ x: line.x0, z: line.z0 }, { x: line.x1, z: line.z1 }, 0xd9a27c);
    playSfx('charge');
    addCameraFeedback(0.1, 1);
  },

  tossed({ enemy }) {
    tossFoe(enemy);
    spellShow.tossed(enemy.root.position);
  },

  'hopped-back'({ x, z, seconds }) {
    startHop(HOP_HEIGHT, seconds);
    spellShow.hoppedBack({ x, z });
    playSfx('hop-back');
  },

  // Whoever has parried in time can strike at once.
  parried(details) {
    if (details.isTimed && !player.pendingAction) Object.assign(player, { attackLock: 0, attackCooldown: 0 });
    combatShow?.parried(details);
  },

  // A visiting beast's time is up, or the pack is being rebuilt.
  'companion-left'({ companion }) {
    if (companion.hp > 0) comesApart(companion, { quiet: true });
    if (companion.definition.swims && companion.hp > 0) spellShow.surfaced(companion.actor.root.position);
    companionBodies.release(companion);
  },
};

export const foes = createFoes({
  getState: () => state,
  profiles: ENEMY_PROFILES,
  boundsOf: (roomId) => ZONE_BY_ID.get(roomId),
  trapsIn: (roomId) => ZONE_BY_ID.get(roomId).traps ?? [],
  listFoes: () => enemies,
  positionOf,
  combat,
  host: {
    move(foe, dx, dz, { ghost = false } = {}) {
      const { position } = foe.root;
      const { x, z } = position;
      if (ghost) {
        // Ghosts pass through columns and tombs, but not out of the room.
        const room = ZONE_BY_ID.get(foe.roomId);
        position.x = THREE.MathUtils.clamp(x + dx, room.minX + 1, room.maxX - 1);
        position.z = THREE.MathUtils.clamp(z + dz, room.minZ + 1, room.maxZ - 1);
      } else moveActorWithinMap(foe, dx, dz, DUNGEON_ACTOR_PADDING);
      foe.faceDirection(tempVector.set(dx, 0, dz));
      return Math.hypot(position.x - x, position.z - z);
    },
    place(foe, x, z) {
      const spot = freeSpot(ZONE_BY_ID.get(foe.roomId), x, z);
      foe.root.position.set(spot.x, 0, spot.z);
    },
    face: (foe, point) => foe.face(point),
    act: actFoe,
  },
  emit: (type, payload) => foeShow.emit(type, payload),
});
