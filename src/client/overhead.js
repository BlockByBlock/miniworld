// Names, health, and numbers over everybody, and the bar of a boss.
import { playSfx } from '../audio.js';
import { colorOf, createBossCard } from '../ui/boss-card.js';
import { setShare, setText } from '../ui/dom.js';
import { coldShare } from '../game/style-frost.js';
import { isInterruptibleAttack, storyRole } from '../game/world-rules.js';
import {
  $, bossBar, bossCold, bossFill, bossName, bossNote, bossPortrait, bossShield, gateSign, gateSignName,
} from './page.js';
import { ENEMY_PROFILES } from './world.js';
import { combatTextPool, companionActors, enemies, state } from './session.js';
import { camera, nameplates, viewport } from './stage.js';
import { player } from './hero.js';
import { tales, townDummy, townNpcs, ultimateShow } from './building.js';
import { showPicture, showsPictures } from './journeys.js';
import { isEnemyAccessible, selectedTarget } from './targeting.js';
import { breaker } from './hud.js';
import { livingIn } from './places.js';

export const bossCard = createBossCard({
  root: $('#boss-card'),
  picture: (src) => showPicture($('#boss-card-picture'), src),
  name: $('#boss-card-name'),
  title: $('#boss-card-title'),
  pictureOf: ({ profileKey }) => `/assets/images/bosses/large/${profileKey}.webp`,
});

export function spawnCombatText(position, text, color = '#f3d093', height = 1.55, kind = 'callout') {
  combatTextPool.spawn(position, text, color, height, kind);
}

export function updateCombatTexts(delta) {
  combatTextPool.update(delta, camera, viewport);
}

// Every boss and champion has a picture. A test checks that.
const portraitOf = ({ profileKey }) => `/assets/images/bosses/${profileKey}.webp`;

let bossShown = null;
export function forgetBoss() {
  bossShown = null;
}

// A boss or champion who has seen the hero gets a bar of their own.
export function updateBossBar() {
  const boss = state.mode === 'dungeon' && !state.finished
    ? enemies.find((enemy) => (enemy.boss || enemy.champion) && !enemy.dead && enemy.awake && isEnemyAccessible(enemy)) ?? null
    : null;
  if (boss !== bossShown) {
    bossShown = boss;
    bossBar.classList.toggle('is-hidden', !boss);
    if (boss) {
      playSfx('growl');
      bossName.textContent = boss.name;
      showPicture(bossPortrait, portraitOf(boss));
      const { title, moves, phases = [] } = ENEMY_PROFILES[boss.profileKey];
      if (showsPictures()) bossCard.show({ id: boss.id, profileKey: boss.profileKey, name: boss.name, title, color: colorOf({ moves }) });
      // A stripe where each phase begins.
      bossBar.querySelectorAll('i').forEach((mark, index) => {
        mark.classList.toggle('is-hidden', !phases[index]);
        if (phases[index]) mark.style.left = `${phases[index].below * 100}%`;
      });
    }
  }
  if (!boss) return;
  setShare(bossFill, boss.hp / boss.maxHp);
  setShare(bossShield, boss.maxShield > 0 ? boss.shield / boss.maxShield : 0);
  setShare(bossCold, coldShare(boss));
  bossBar.classList.toggle('is-frozen', boss.frozenTimer > 0);
  const attack = boss.pendingEnemyAttack;
  const note = attack?.shapes ? (isInterruptibleAttack(attack) ? `${attack.label} · break it with ${breaker()}` : attack.label)
    : boss.shield > 0 ? `Shielded · break it with ${breaker({ isShield: true })}` : boss.frozenTimer > 0 ? 'Frozen · hit it now' : boss.stunTimer > 0 ? 'Dazed · hit it now' : '';
  setText(bossNote, note);
  bossBar.classList.toggle('is-casting', Boolean(attack?.shapes));
  bossBar.classList.toggle('is-faint', ultimateShow.isTowering);
}

// A chest that has not bitten anyone looks like any other chest.
export const isDisguised = (enemy) => ENEMY_PROFILES[enemy.profileKey].disguised === true && !enemy.awake;

// The gate to a champion says what waits behind it, before anyone opens it.
export function updateGateSign() {
  const near = state.mode === 'dungeon' && state.gates.find(({ open, position, corridor: { sign, connects } }) => (
    sign && !open && state.currentRoomId === connects[0] && livingIn(connects[1]) > 0 && player.root.position.distanceTo(position) < 9));
  // Someone who turned the camera away sees no sign.
  if (!near) gateSign.classList.add('is-hidden');
  else if (nameplates.sign(gateSign, near.position)) setText(gateSignName, near.corridor.sign.name);
}

export function updateNameplates() {
  const isNear = ({ root }, reach) => root.visible && player.root.position.distanceTo(root.position) <= reach;
  const namePerson = (person, isWanted, reach = 15) => {
    if (isNear(person, reach)) nameplates.person(person, isWanted);
    else nameplates.hide(person);
  };
  if (state.mode === 'town') {
    const wanted = storyRole(state);
    for (const npc of townNpcs) namePerson(npc, npc.role === wanted);
    namePerson(townDummy, selectedTarget === townDummy, 16);
    return;
  }
  for (const enemy of enemies) {
    // Whoever is still asleep behind an open gate has no name yet.
    // A boss has the bar at the top of the screen.
    if (enemy.dead || enemy === bossShown || !isNear(enemy, 11) || !isEnemyAccessible(enemy) || isDisguised(enemy)) nameplates.hide(enemy);
    else nameplates.enemy(enemy, {
      breaker: breaker(), isAlerted: enemy.awake && state.combatStarted, isSelected: selectedTarget === enemy });
  }
  for (const beast of companionActors) {
    if (!beast.companion || beast.companion.down || !beast.root.visible) nameplates.hide(beast);
    else nameplates.companion(beast);
  }
  for (const person of tales.people) namePerson(person, true);
}
