// Estimates what a skill build does in a one-on-one fight, using the shared
// rules and the rendered client's recovery times. It presses every ability the
// moment it is ready and ignores movement, relics, and other enemies, so use it
// to compare builds with each other, not to predict real clear times.

import {
  computeSkillModifiers,
  consumeEmpowerForAction,
  createProcState,
  evaluateProcEvent,
  tickProcState,
} from '../../src/game/skill-tree.js';
import {
  advanceBurn,
  attackDamage,
  effectiveActionCooldown,
  effectiveFreezeDuration,
  effectiveWardDuration,
  igniteTarget,
  playerDamage,
} from '../../src/game/world-rules.js';
import { WORLD_DATA } from '../../src/world-data.js';

const STEP = 0.05;
// The longer of attackLock and attackCooldown for each action in src/main.js.
const RECOVERY = {
  sword: 0.67, fire: 0.78, freeze: 0.78, buff: 0.65, whirlwind: 0.46, pyroclasm: 0.72, glacialNova: 0.52,
};
const PRIORITY = ['buff', 'freeze', 'signature', 'fire', 'sword'];

// `allocation: null` measures the knight without any skills or signature.
export function simulateBuild(classTree, allocation, { seconds = 90, profileKey = 'warden' } = {}) {
  const mods = allocation ? computeSkillModifiers(classTree, allocation) : null;
  const signature = mods?.signature ?? null;
  const procs = createProcState();
  const cooldowns = { sword: 0, fire: 0, freeze: 0, buff: 0, signature: signature ? 0 : Infinity };
  const foe = { burnTimer: 0, burnDps: 0 };
  const mod = (action) => mods?.abilities[action] ?? {};
  let ward = 0;
  let frozen = 0;
  let recovery = 0;
  let damage = 0;
  let wardedSeconds = 0;

  const shave = (actions, amount) => {
    for (const action of actions ?? []) cooldowns[action] = Math.max(0, cooldowns[action] - amount);
  };
  const emit = (event) => {
    for (const { shaveActions, shaveSeconds } of evaluateProcEvent(mods, procs, event)) shave(shaveActions, shaveSeconds);
  };

  function attack(action) {
    const am = mod(action);
    const empower = consumeEmpowerForAction(procs, action);
    const wasFrozen = frozen > 0;
    let hit = playerDamage(attackDamage(action, profileKey, signature), {
      buffed: ward > 0,
      action,
      skillMods: mods,
      targetState: { frozen: wasFrozen, burning: foe.burnTimer > 0, isolated: true, hpRatio: 1 - elapsed / seconds },
      empowerDmgPct: empower?.dmgPct ?? 0,
    });
    if (action === 'signature' && am.doubleStrikePct) hit += Math.round(hit * am.doubleStrikePct);
    const detonatePct = (action === 'signature' ? am.detonateBurnPct : empower && am.empoweredDetonateBurnPct) || 0;
    const detonated = foe.burnTimer > 0 && detonatePct > 0;
    if (detonated) hit += Math.round(foe.burnTimer * foe.burnDps * detonatePct);
    damage += hit;

    const fire = mod('fire');
    if (action === 'fire' && (fire.burnDamage > 0 || detonated)) {
      igniteTarget(foe, fire.burnDamage || signature.burnDamage, fire.burnDuration || signature.burnDuration);
    }
    if (action === 'signature' && signature.burnDamage) {
      igniteTarget(foe, Math.max(signature.burnDamage, fire.burnDamage), signature.burnDuration);
    }
    if (action === 'freeze' || (action === 'signature' && signature.freezeDuration)) {
      frozen = Math.max(frozen, effectiveFreezeDuration(action, profileKey, mods, signature));
    }
    if (action === 'signature') ward = Math.max(ward, signature.microWardDuration ?? 0);
    if (wasFrozen && action !== 'freeze' && am.vsFrozenDmgPct > 0) emit({ type: 'shatter' });
    if (action !== 'signature') emit({ type: 'cast', action });
  }

  let elapsed = 0;
  for (; elapsed < seconds; elapsed += STEP) {
    for (const action of Object.keys(cooldowns)) cooldowns[action] = Math.max(0, cooldowns[action] - STEP);
    tickProcState(procs, STEP);
    recovery -= STEP;
    frozen -= STEP;
    ward = Math.max(0, ward - STEP);
    if (ward > 0) wardedSeconds += STEP;
    damage += advanceBurn(foe, STEP);
    if (recovery > 0) continue;
    // Hold a frost signature that would only refresh a Ward already running.
    const action = PRIORITY.find((candidate) => cooldowns[candidate] <= 0
      && !(candidate === 'signature' && signature.microWardDuration && ward > 0.2));
    if (!action) continue;
    const base = action === 'signature' ? signature.cooldown : WORLD_DATA.actions[action].cooldown;
    cooldowns[action] = effectiveActionCooldown(base, action, null, mods);
    recovery = RECOVERY[action === 'signature' ? signature.id : action];
    if (action === 'buff') {
      ward = effectiveWardDuration(mods);
      shave(['sword', 'fire', 'freeze', 'signature'], mod('buff').wardOtherCooldownShave ?? 0);
    } else {
      attack(action);
    }
  }
  return { dps: damage / seconds, wardUptime: wardedSeconds / seconds };
}
