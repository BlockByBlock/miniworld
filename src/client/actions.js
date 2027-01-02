// Using an ability: walking up to the target first, and doing it as soon as possible.
import { playSfx } from '../audio.js';
import { WHIRL_SECONDS } from '../effects/combat-show.js';
import { setText, setVariable } from '../ui/dom.js';
import { canFill, needsTarget, SLOT_KEYS } from '../game/heroes.js';
import { formOf, leastForUltimate, ULTIMATE_LEVEL } from '../game/skill-tree.js';
import { formSlots, slotParts } from './page.js';
import { MOVE_KEYS, PRACTICE_DISTANCE } from './world.js';
import { isSpell, keys, kit, state } from './session.js';
import { dungeonLights } from './stage.js';
import { canPlay } from './playing.js';
import { setToast } from './messages.js';
import { giantToCome, heroProgress, openNow, player, showUnlock, syncBody } from './hero.js';
import { bladeTrail, spellShow, townDummy } from './building.js';
import {
  clearSelectedTarget, isTargetableDummy, isTargetableEnemy, selectedTarget, selectTarget, targetClicked,
} from './targeting.js';
import { updateActionUi, updateHealthUi } from './hud.js';
import { weaponColor } from './gear.js';
import { startHop } from './ability-visuals.js';
import { combat } from './combat-effects.js';
import { BOUNCE_HEIGHT, heroWalker, JUMP_HEIGHT, walkToward } from './motion.js';
import { clearClickMove, heldAttackKey } from './input.js';

// An ability that was pressed too far away or too early: { slot, target }. The
// hero walks up to the target and uses it as soon as possible.
export let approach = null;

export function flashRoom(position, color, strength) {
  if (state.mode === 'dungeon') dungeonLights.flash(position, color, strength);
}

export function cancelApproach() {
  approach = null;
  heroWalker.reset();
}

// The practice target, once the hero is near enough to mean it.
export function practiceTarget() {
  if (state.mode !== 'town' || state.teleporting || !townDummy) return null;
  const near = townDummy.root.position.distanceTo(player.root.position) < PRACTICE_DISTANCE;
  return near || selectedTarget === townDummy ? townDummy : null;
}

// Who an ability goes for: the enemy the player clicked, or else whoever
// combat.js picks.
export function aimFor(slot) {
  if (combat.reachFor(slot) === null) return null;
  if (state.mode === 'town') return practiceTarget();
  if (slot === 'attack' && state.combat.prey) return combat.pickTarget(slot);
  const current = isTargetableEnemy(selectedTarget) ? selectedTarget : null;
  return targetClicked && current ? current : combat.pickTarget(slot, current);
}

// What a spell sounds like while it gathers strength.
const CAST_SOUNDS = {
  heal: 'heal', entangle: 'thorn', thornHedge: 'hedge', brambles: 'thorn', crushingRoots: 'hedge', healingGrove: 'heal', fireball: 'fire', iceSpear: 'frost', blizzard: 'frost', chainFrost: 'frost', arcaneBlast: 'pulse', rewind: 'pulse', tomorrow: 'pulse',
};
const EARLY_PRESS_SECONDS = 0.45;

const steeredByHand = () => MOVE_KEYS.some((key) => keys.has(key));

export function useAction(slot, aimed = aimFor(slot)) {
  // A Spell Breaker may be for somebody else, and the one who was clicked stays selected.
  const target = combat.meantTarget(slot, aimed);
  if (!canPlay()) return;
  if (combat.halt(slot)) return;
  const ability = combat.abilityFor(slot);
  if (!ability) {
    if (kit.form && slot === 'extra') setToast('An animal cannot plant a grove. Plant it first, and it stays when you change.', 2200);
    // An ultimate is unlocked in any body.
    else if (kit.form && slot !== 'ultimate') setToast('An animal has everything on keys 1 and 2.', 1600);
    else if (slot !== 'ultimate' && slot !== 'signature' && !canFill(kit.hero, slot)) return;
    else if (slot !== 'ultimate') setToast(`Nothing on key ${kit.keys[slot]} yet. Learn a skill for it with K.`, 1600);
    else if (openNow.length > 0) showUnlock();
    else if (giantToCome()) {
      const { name } = giantToCome().ultimate;
      setToast(state.hatchedAt === null ? `Hatch the egg first. The ${name} comes with the level after that.`
        : `The ${name} comes with ${heroProgress().level < ULTIMATE_LEVEL ? `level ${ULTIMATE_LEVEL}` : 'your next level'}.`, 2200);
    } else if (heroProgress().level < ULTIMATE_LEVEL) setToast(`Your ultimate for key ${SLOT_KEYS.ultimate} unlocks at level ${ULTIMATE_LEVEL}.`, 1800);
    else setToast(`Put ${leastForUltimate(kit.hero)} points into one branch to unlock its ultimate. Press K.`, 2200);
    return;
  }
  const inTown = state.mode === 'town';
  if (inTown) {
    if (state.teleporting) return;
    if (slot === 'extra' || slot === 'ultimate') {
      setToast(slot === 'ultimate' ? `Save ${ability.name} for a real fight.` : `${ability.name} is available inside the crypt.`, 1200);
      return;
    }
    if (combat.reachFor(slot) !== null && !isTargetableDummy(target)) {
      setToast('Practice on the Archery Target in the archery yard.', 1400);
      return;
    }
  }
  if (aimed && aimed !== selectedTarget) selectTarget(aimed, { clicked: false });
  switch (combat.blockReason(slot, target)) {
    case 'locked':
      setToast(`Clear a room in a wing to earn ${ability.name}.`, 1500);
      return;
    case 'invalid-target':
      if (target && target !== player) clearSelectedTarget({ silent: true });
      setToast('There is no enemy here.', 1100);
      return;
    case 'cooldown':
      // Someone hammering the key means the next blow.
      if (target && state.actionCooldowns[slot] < EARLY_PRESS_SECONDS) {
        approach = { slot, target };
        return;
      }
      setToast(`${ability.name} is ready in ${state.actionCooldowns[slot].toFixed(1)}s.`, 1000);
      return;
    case 'hp-full':
      setToast('Vitality is already full.', 1000);
      return;
    case 'not-charged':
      setToast(`${ability.name} is ${Math.floor(state.combat.charge * 100)}% full. Fighting fills it.`, 1400);
      return;
    case 'nobody-here':
      setToast(`Save ${ability.name} until there is somebody to use it on.`, 1400);
      return;
    case 'no-tomorrow':
      setToast(`There is no ${ability.name} while time stands still.`, 1400);
      return;
    case 'under-way':
      return;
    case 'parrying':
      setToast('You cannot strike while your sword is up.', 900);
      return;
    case 'rooted':
      setToast('You cannot leave this spot right now.', 1100);
      return;
    case 'out-of-range':
      if (steeredByHand()) {
        setToast(`${target.name} is out of range.`, 1100);
        return;
      }
      clearClickMove();
      approach = { slot, target };
      return;
    default:
  }
  if (ability.kind === 'parry') {
    raiseSword(slot, ability);
    return;
  }
  if (player.attackLock > 0 || player.attackCooldown > 0) {
    // Pressed a moment too early: use it when the hero has recovered.
    if (target) approach = { slot, target };
    else setToast(`The ${kit.hero.name.toLowerCase()} is still recovering.`, 1000);
    return;
  }
  cancelApproach();
  const windup = combat.windupFor(slot);
  const recovery = combat.recoveryFor(slot);
  if (target) {
    player.face(target.root.position);
    if (!inTown) state.combatStarted = true;
  }
  if (!ability.healPct) {
    state.weaponReadyTimer = 4.5;
    player.setWeaponSheathed(false);
    if (['burst', 'ultimate', 'rampage'].includes(ability.kind)) state.combatStarted = true;
  }
  player.play([ability.clip], {
    once: true, force: true, speed: (ability.clipSpeed ?? 1) * (ability.windup / windup), landsIn: windup,
  });
  clearClickMove();
  // The hero may walk again shortly after the blow lands, but not act.
  player.attackLock = Math.min(recovery, windup + Math.min(windup, 0.3));
  player.attackCooldown = recovery;
  player.attackTimer = windup;
  player.currentCastDuration = windup;
  player.attackTarget = needsTarget(ability) ? target : null;
  player.pendingAction = slot;
  spellShow.charge(ability.icon, player.root.position, player.root.rotation.y, windup, needsTarget(ability) ? target.root.position : null);
  if (!player.shape && (ability.kind === 'melee' || ability.icon === 'whirlwind')) {
    const foundColor = slot === 'attack' ? weaponColor() : null;
    bladeTrail.swing(windup + (ability.icon === 'whirlwind' ? WHIRL_SECONDS : 0.12), foundColor ?? ability.color, 1.2);
  }
  if (isSpell(ability)) {
    playSfx(`cast-${CAST_SOUNDS[ability.icon] ?? ability.projectile ?? 'fire'}`);
  }
  if (ability.kind === 'jump' || ability.kind === 'leap') startHop(ability.follows ? BOUNCE_HEIGHT : JUMP_HEIGHT, windup);
  // An animal goes for somebody in one leap.
  if (ability.rush && player.shape && target) startHop(1.4, windup);
  combat.begin(slot);
  if (!inTown) state.started = true;
}

// A parry waits for nothing: it goes up at once, and a blow of key 1 on its way never comes.
// Anything else that has begun still goes off.
function raiseSword(slot, ability) {
  cancelApproach();
  clearClickMove();
  if (player.pendingAction === 'attack') Object.assign(player, { pendingAction: null, attackTarget: null, attackTimer: 0 });
  if (!player.pendingAction) {
    const foe = combat.pickTarget('attack', isTargetableEnemy(selectedTarget) ? selectedTarget : null);
    if (foe) player.face(foe.root.position);
    player.play([ability.clip], { once: true, force: true, speed: ability.clipSpeed });
    player.attackLock = ability.recovery;
    player.attackCooldown = 0;
  }
  state.weaponReadyTimer = 4.5;
  player.setWeaponSheathed(false);
  combat.begin(slot);
  combat.release(slot, null);
  if (state.mode === 'dungeon') state.started = true;
}

// Between two bodies, and pressed in the middle of a blow, it waits for the end of that.
const FORM_PATIENCE_SECONDS = 1.2;
let formAhead = null;

export function useForm(body) {
  if (!canPlay()) return;
  if (state.mode === 'town') {
    setToast('Not in the village. You would scare the chickens.', 1600);
    return;
  }
  const block = combat.changeBlock(body);
  if (block === 'resting') {
    setToast(`The ${kit.hero.forms[body].name} rests for ${Math.ceil(combat.restOf(body))} more seconds.`, 1600);
    return;
  }
  if (block === 'cooldown') {
    setToast(`You can change again in ${state.combat.changeWait.toFixed(1)}s.`, 1000);
    return;
  }
  formAhead = { body, left: FORM_PATIENCE_SECONDS };
}

// What stands under the key of an animal. The ancient ones do not last, so it says how much is left.
function formWords(body) {
  const form = formOf(kit.hero, body);
  if (!form) return '';
  const { ancientLeft, animal } = state.combat;
  const rest = combat.restOf(body);
  if (rest > 0) return `IN ${Math.ceil(rest)}s`;
  if (form.lasts && ancientLeft !== null) return animal === body ? `${Math.ceil(ancientLeft)}s LEFT` : `USE ${Math.floor(ancientLeft)}s`;
  return animal === body ? 'BACK' : 'CHANGE';
}

export function updateForm(delta) {
  if (formAhead) {
    formAhead.left -= delta;
    if (formAhead.left <= 0 || (!player.pendingAction && combat.changeForm(formAhead.body) === null)) formAhead = null;
  }
  for (const slot of formSlots) {
    const wait = state.combat.changeWait;
    slot.classList.toggle('is-cooling', wait > 0);
    setVariable(slot, '--cd-fill', `${(wait / combat.changeSeconds()) * 100}%`);
    setText(slotParts.get(slot).count, wait > 0 ? wait.toFixed(1) : '');
    setText(slotParts.get(slot).state, formWords(slot.dataset.form));
    // How much health that animal has, or the hero has under it.
    const { form } = slot.dataset;
    if (form) setVariable(slot, '--charge', combat.vitalityOf(state.combat.animal === form ? null : form));
  }
  syncBody();
}

export function applyPlayerAction() {
  const slot = player.pendingAction;
  const target = player.attackTarget;
  player.pendingAction = null;
  player.attackTarget = null;
  if (!slot) return;
  combat.release(slot, target);
  updateHealthUi();
  updateActionUi();
}

// Uses an ability that was pressed too far away or too early, once it is ready.
// Returns false while the target is still out of range.
export function finishApproach() {
  const { slot, target } = approach;
  const reason = combat.blockReason(slot, target);
  if (reason === 'out-of-range') return false;
  if (reason === 'cooldown' || (reason === null && (player.attackLock > 0 || player.attackCooldown > 0))) return true;
  cancelApproach();
  if (reason === null) useAction(slot, target);
  return true;
}

export function updateApproach(step) {
  if (finishApproach()) return;
  const { slot, target } = approach;
  if (walkToward(target.root.position, combat.reachFor(slot) * 0.9, step)) return;
  cancelApproach();
  setToast(`There is no way to ${target.name}.`, 1100);
}

// Holding the attack key keeps attacking.
export function updateHeldAttack() {
  if (!heldAttackKey || approach || player.attackLock > 0 || player.attackCooldown > 0) return;
  const target = aimFor('attack');
  const reason = combat.blockReason('attack', target);
  if (reason === null || (reason === 'out-of-range' && !steeredByHand())) useAction('attack', target);
}
