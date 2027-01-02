// Health, level, the target, the abilities, and the cast bar.
import * as THREE from 'three';
import { setHtml, setLabel, setShare, setText, setVariable } from '../ui/dom.js';
import { SLOT_KEYS } from '../game/heroes.js';
import { exposureOf } from '../game/statuses.js';
import { isInterruptibleAttack, isRunUnderWay } from '../game/world-rules.js';
import { powerMeter } from '../game/power-meter.js';
import { ABILITY_ICONS } from '../ui/hud-fx.js';
import { createPowerMeter } from '../ui/power-meter.js';
import {
  abilitySlots, castBar, castBarFill, castBarLabel, castBarTime, healthFill, healthName, healthValue, humanFill,
  humanLine, humanValue, levelFill, levelLine, levelValue, movePips, playerStatus, powerMeterRoot, slotParts, targetCard, targetFill,
  targetName, targetStatus,
} from './page.js';
import { isSpell, kit, practiceMeter, state } from './session.js';
import { isRunActive } from './playing.js';
import { heroProgress, player } from './hero.js';
import { isTargetableDummy, isTargetableEnemy, selectedTarget } from './targeting.js';
import { combat } from './combat-effects.js';
import { aimFor } from './actions.js';
import { updateParryPicks } from './parry-picks.js';
import { updateCounters } from './counters.js';

// What the human has left, also while they are an animal.
export const humanHp = () => (state.combat.animal ? Math.max(1, Math.round(combat.vitalityOf(null) * kit.humanMaxHp)) : state.playerHp);

const showPower = createPowerMeter(powerMeterRoot);

export function updateHealthUi() {
  const ratio = Math.max(0, state.playerHp / state.playerMaxHp);
  // Every body of a Druid has its own, so the bar says whose it is.
  const isAnimal = Boolean(state.combat.animal);
  setText(healthName, isAnimal ? kit.form.name.toUpperCase() : kit.hero.forms ? 'HUMAN' : 'VITALITY');
  humanLine.classList.toggle('is-hidden', !isAnimal);
  if (isAnimal) {
    setText(humanValue, `${humanHp()} / ${kit.humanMaxHp}`);
    setShare(humanFill, combat.vitalityOf(null));
  }
  setText(healthValue, `${Math.ceil(state.playerHp)} / ${state.playerMaxHp}`);
  setShare(healthFill, ratio);
  healthFill.classList.toggle('is-low', ratio < 0.3);
  const chips = [];
  if (state.difficulty === 'heroic') {
    chips.push('<span class="status-chip is-danger">HEROIC</span>');
  }
  const { combat: effect } = state;
  const timed = [
    ['frenzy', kit.abilities.signature?.name ?? '', 'is-danger'],
    ['redTimer', `Seeing Red ×${effect.red}`, 'is-danger'],
    ['hideTimer', `Ancient Hide ×${effect.hide}`],
    ['wildTimer', 'Still Wild', 'is-speed'],
    ['openerTimer', 'Head Start'],
    ['landedTimer', 'Safe Landing'],
    ['lifesteal', kit.abilities.extra?.name ?? '', 'is-danger'],
    ['wild', 'Wild', 'is-speed'],
    ['alpha', kit.abilities.skill1?.name ?? '', 'is-speed'],
    ['bow', kit.abilities.skill3?.name ?? '', 'is-light'],
    ['moment', 'Perfect Moment', 'is-light'],
    ['giant', 'Iron Giant', 'is-light'],
    ['dome', 'Snow Queen', 'is-frozen'],
    ['snared', 'Webbed', 'is-danger'],
    ['vanished', 'Vanished', 'is-light'],
  ];
  const counted = [
    ['ALPHA', kit.passives.alphaWolf ? Math.min(kit.passives.alphaWolf.most, effect.crowd) : 0],
    ['LONE TARGET', kit.passives.loneTarget && effect.crowd === 1 ? 1 : 0],
    ['MADNESS', effect.mad?.left ?? 0],
    ['FASTER', effect.tempo],
    ['AXES OUT', effect.axes.length],
    ['AXES CAUGHT', kit.passives.axes?.grip ? Math.min(kit.passives.axes.grip.max, effect.flown.length) : 0],
    ['TIME STOLEN', effect.thieved],
    ['HARDER BITES', kit.passives.neverEnough ? effect.wildKills : 0],
    ['STEADY', kit.passives.steady ? effect.steady : 0],
    ['HEAVY', effect.weight],
    ['NEXT BLOW MISSES', kit.passives.lightFeet ? effect.feet : 0],
    ['DUEL', kit.passives.duel ? Math.min(kit.passives.duel.max, effect.streak) : 0],
  ];
  if (effect.plates) chips.push(`<span class="status-chip is-danger">BLOOD PLATES ${effect.plates.left.toFixed(1)}s</span>`);
  if (effect.owed > 0) chips.push(`<span class="status-chip is-danger">BLOOD OWED ${effect.owed}</span>`);
  for (const [label, count] of counted) if (count > 0) chips.push(`<span class="status-chip is-danger">${label} ×${count}</span>`);
  for (const [timer, label, className = 'is-light'] of timed) {
    if (effect[timer] > 0) chips.push(`<span class="status-chip ${className}">${label.toUpperCase()} ${effect[timer].toFixed(1)}s</span>`);
  }
  for (const { definition, hp, maxHp, down, remaining } of state.companions) {
    if (remaining !== null || !definition) continue;
    chips.push(`<span class="status-chip is-companion${down ? ' is-danger' : ''}">${definition.name.toUpperCase()} ${down ? 'DOWN' : `${Math.ceil((hp / maxHp) * 100)}%`}</span>`);
  }
  setHtml(playerStatus, chips.join(''));
  showPower(isRunUnderWay(state) ? powerMeter(kit, effect) : null);
  updateCounters();
}

export function updateProgressUi() {
  const { level, share } = heroProgress();
  levelLine.classList.toggle('is-hidden', !isRunUnderWay(state));
  levelValue.textContent = `LEVEL ${level}`;
  setShare(levelFill, share);
}

const STATUS_CHIPS = [
  ['frozenTimer', 'FROZEN', 'is-frozen'],
  ['stunTimer', 'STUNNED', ''],
  ['rootTimer', 'HELD', ''],
  ['slowTimer', 'SLOWED', 'is-frozen'],
  ['angryTimer', 'ANGRY', 'is-danger'],
  ['burnTimer', 'BURN', 'is-burning'],
  ['bleedTimer', 'BLEED', 'is-danger'],
  ['poisonTimer', 'POISON', 'is-poison'],
  ['fearTimer', 'TERRIFIED', 'is-light'],
];

// What the hero has left on an enemy.
function statusChips(enemy) {
  const counted = [['FLAMES', enemy.flames, 'is-burning'], ['BRITTLE', enemy.brittle, 'is-frozen'], ['SHOCKS', enemy.shocks, 'is-frozen'], ['MARKS', enemy.guilt, 'is-light']].filter(([, count]) => count > 0)
    .map(([label, count, className]) => `<span class="status-chip ${className}">${label} ×${count}</span>`);
  const chips = STATUS_CHIPS.filter(([timer]) => enemy[timer] > 0)
    .map(([timer, label, className]) => `<span class="status-chip ${className}">${label} ${enemy[timer].toFixed(1)}s</span>`);
  const exposed = exposureOf(enemy);
  if (exposed > 0) chips.push(`<span class="status-chip is-danger">${kit.passives.dive ? 'SOAKED' : 'TAKES'} +${Math.round(exposed * 100)}%</span>`);
  if (enemy.impaled) chips.push('<span class="status-chip is-danger">IMPALED</span>');
  if (enemy.cold > 0 && !(enemy.frozenTimer > 0)) chips.push(`<span class="status-chip is-frozen">COLD ${Math.floor(enemy.cold * 100)}%</span>`);
  return [...counted, ...chips];
}

export function updateTargetUi() {
  if (state.mode === 'town') {
    if (!isTargetableDummy(selectedTarget)) {
      targetCard.classList.add('is-hidden');
      return;
    }
    targetCard.classList.remove('is-hidden');
    setText(targetName, selectedTarget.name);
    setShare(targetFill, 1);
    const summary = practiceMeter.summary(state.elapsed);
    const chips = [`<span class="status-chip">PRACTICE · ${summary.dps} DPS</span>`];
    if (summary.lastHit) {
      chips.push(`<span class="status-chip">LAST ${summary.lastHit.damage}</span>`);
    } else {
      chips.push('<span class="status-chip">PRESS 1 OR 2</span>');
    }
    chips.push(...statusChips(selectedTarget));
    setHtml(targetStatus, chips.join(''));
    return;
  }
  if (!state.started) {
    targetCard.classList.add('is-hidden');
    return;
  }
  const target = isTargetableEnemy(selectedTarget) ? selectedTarget : null;
  if (!target) {
    targetCard.classList.add('is-hidden');
    return;
  }
  targetCard.classList.remove('is-hidden');
  setText(targetName, target.name);
  setShare(targetFill, target.hp / target.maxHp);
  const statuses = [];
  if (target.phase > 0) statuses.push(`<span class="status-chip is-danger">PHASE ${'I'.repeat(target.phase + 1)}</span>`);
  if (target.shield > 0) statuses.push(`<span class="status-chip is-interruptible">${kit.loaned.shieldSlam ? 'SHIELD · SHIELD SLAM' : `SHIELD · BREAK IT WITH [${breaker({ isShield: true })}]`}</span>`);
  statuses.push(...statusChips(target));
  if (target.pendingEnemyAttack?.label) {
    if (isInterruptibleAttack(target.pendingEnemyAttack)) {
      statuses.push(`<span class="status-chip is-interruptible">${kit.loaned.spellBreaker ? 'SPELL BREAKER' : `INTERRUPT [${breaker()}]`} · ${target.pendingEnemyAttack.label}</span>`);
    } else {
      statuses.push(`<span class="status-chip is-danger">${target.pendingEnemyAttack.label}</span>`);
    }
  }
  setHtml(targetStatus, statuses.join(''));
}

// What stops a spell: key 2, or for most animals the last move of key 1. A Duelist
// breaks a spell, or a shield at once, with what a good parry earns.
export const breaker = ({ isShield = false } = {}) => (kit.loaned.spellBreaker ? isShield ? 'Shield Slam' : 'Spell Breaker' : kit.abilities.interrupt?.interrupts ? '2' : kit.chain?.find(({ interrupts }) => interrupts)?.name ?? '2');

// What is said to everybody, for whoever has something else on key 2.
const BREAKS_A_CAST = /break (.*cast.*) with key 2/;
export function sayBreaker(text) {
  if (!kit.loaned.shieldSlam) return text;
  return BREAKS_A_CAST.test(text) ? text.replace(BREAKS_A_CAST, 'parry $1 with key 2')
    : text.replaceAll('Key 2', 'A Shield Slam').replaceAll('key 2', 'a Shield Slam');
}

const ACTION_HINTS = {
  locked: ' Clear a room in a wing to earn it.',
  'invalid-target': ' There is no enemy here.',
  'out-of-range': ' Walks up to the enemy first.',
  'hp-full': ' Vitality is already full.',
  'nobody-here': ' There is no enemy here.',
  parrying: ' Your sword is up.',
};

// The ultimate waits for its bar, not for a clock.
function updateUltimateSlot(slot, ability) {
  const { charge, ultimate } = state.combat;
  const percent = Math.floor(charge * 100);
  const isFull = charge >= 1;
  slot.classList.toggle('is-charged', isFull && !ultimate);
  slot.classList.toggle('is-under-way', Boolean(ultimate));
  setVariable(slot, '--charge', (ultimate ? 0 : charge).toFixed(3));
  setText(slotParts.get(slot).state, ultimate ? 'NOW' : isFull ? 'READY' : `${percent}%`);
  setLabel(slot, `${ability.name}. ${isFull ? `Press ${SLOT_KEYS.ultimate}.` : `${percent}% full. Fighting fills it.`}`);
}

// Key 1 shows the move that comes next, and where in the chain that is.
// Every icon and dot is there before the first blow, so a fight only turns them on.
let shownMove = null;
let shownStep = 0;
let chainIcons = [];

export function buildChain(slot) {
  const { chain, loaned: { shieldSlam, spellBreaker, perfect, pierce, shred, giantSlam, leap } } = kit;
  shownMove = null;
  // These may come in between, whether they are among the others or not.
  chainIcons = [...chain, ...[shieldSlam, spellBreaker, perfect, pierce, shred, giantSlam, leap].filter((move) => move && !chain.includes(move))];
  // A Bastion's moves follow the shield and a Sniper's the weak spot, and the bar says it all.
  movePips.replaceChildren(...(kit.style.shield || kit.style.aim ? [] : chain).map(() => document.createElement('i')));
  slot.querySelector('.ability-icon').innerHTML = chainIcons.map(({ icon }) => ABILITY_ICONS[icon]).join('');
}

function showMove(slot, ability) {
  const { step } = state.combat;
  if (shownMove === ability && shownStep === step) return;
  shownMove = ability;
  shownStep = step;
  const { children: icons } = slot.querySelector('.ability-icon');
  chainIcons.forEach((move, index) => icons[index].classList.toggle('is-hidden', move !== ability));
  // A blow in between leaves the chain where it was.
  const now = step % kit.chain.length;
  [...movePips.children].forEach((pip, index) => {
    pip.className = index === now ? 'is-now' : index < now ? 'is-done' : '';
  });
  slot.style.setProperty('--ability-color', ability.color);
  setText(slot.querySelector('small'), ability.short ?? ability.name);
}

// The next Bloodfeast is the one that ends in madness.
const isMadNext = () => Boolean(kit.loaned.madness) && !state.combat.mad && state.combat.feasts >= kit.loaned.madness.feasts - 1;

// And the next Bloodfeast or Recall the one that cracks skulls.
const isSkullNext = () => {
  const { secondSkull } = kit.passives;
  return Boolean(secondSkull) && state.combat.thirds % secondSkull.every === secondSkull.every - 1;
};

export function updateActionUi() {
  updateParryPicks();
  const inTown = state.mode === 'town';
  for (const slot of abilitySlots) {
    const action = slot.dataset.ability;
    const ability = combat.abilityFor(action);
    if (!ability) continue;
    if (action === 'attack') showMove(slot, ability);
    if (action === 'ultimate') {
      updateUltimateSlot(slot, ability);
      continue;
    }
    const remaining = state.actionCooldowns[action];
    const cdFill = remaining > 0
      ? THREE.MathUtils.clamp((remaining / combat.cooldownFor(action)) * 100, 0, 100)
      : 0;
    const townOnly = inTown && action === 'extra';
    const reason = combat.blockReason(action, player ? aimFor(action) : null);
    const locked = reason === 'locked';
    slot.classList.toggle('is-cooling', remaining > 0);
    slot.classList.toggle('is-locked', locked);
    slot.classList.toggle('is-unusable', townOnly || !['cooldown', 'out-of-range', null].includes(reason));
    slot.classList.toggle('is-casting', player?.pendingAction === action);
    slot.classList.toggle('is-empowered', (action === 'attack' && (state.combat.frenzy > 0 || state.combat.crowd > 1 || state.combat.prey !== null || state.combat.crit > 0 || state.combat.reward > 0 || isMadNext() || isSkullNext()))
      || (action === 'interrupt' && state.combat.swordUp > 0)
      || (action === 'extra' && state.combat.lifesteal > 0));
    setVariable(slot, '--cd-fill', `${cdFill.toFixed(1)}%`);
    const { count, state: label } = slotParts.get(slot);
    setText(count, remaining > 0 ? remaining.toFixed(1) : '');
    // How often the claws have gone in, because every time makes them faster.
    setText(label, action === state.combat.rampage?.slot ? 'STOP' : action === 'interrupt' && state.combat.swordUp > 0 ? 'UP' : action === 'attack' && state.combat.crit > 0 ? `CRIT ×${state.combat.crit}` : action === 'attack' && state.combat.prey ? `×${state.combat.prey.shreds + 1}` : action === 'attack' && isMadNext() ? 'MAD NEXT' : action === 'attack' && isSkullNext() ? 'SKULL NEXT' : locked ? 'LOCKED' : remaining > 0 ? `${remaining.toFixed(1)}s` : 'READY');
    const hint = townOnly ? ' Available inside the crypt.' : ACTION_HINTS[reason] ?? '';
    setLabel(slot, `${ability.name}. Press ${slot.dataset.key}.${hint}`);
  }
}

export function updateCastBar() {
  const ability = combat.abilityFor(player?.pendingAction);
  // The moves of key 1 are too quick for it.
  if (!isRunActive() || !ability || !isSpell(ability) || player.pendingAction === 'attack' || player.attackTimer <= 0) {
    castBar.classList.add('is-hidden');
    return;
  }
  const total = Math.max(0.01, player.currentCastDuration);
  const remaining = Math.max(0, player.attackTimer);
  const progress = THREE.MathUtils.clamp(1 - remaining / total, 0, 1);
  castBar.classList.remove('is-hidden');
  setVariable(castBar, '--cast-color', ability.color);
  setText(castBarLabel, ability.name.toUpperCase());
  setText(castBarTime, `${remaining.toFixed(1)}s`);
  setShare(castBarFill, progress);
}
