// One hero against a few enemies, without a level or a clock around them. For
// tests of what abilities and skills do.
import { createCombat, createCombatState } from '../../src/game/combat.js';
import { emptyGear, resolveGear } from '../../src/game/gear.js';
import { ABILITY_SLOTS, resolveKit } from '../../src/game/heroes.js';
import { experienceFrom, findSkill, pathTo, progressFrom } from '../../src/game/skill-tree.js';
import { clearStatuses, tickStatuses } from '../../src/game/statuses.js';
import { WORLD_DATA } from '../../src/world-data.js';

export const { heroes } = WORLD_DATA;

// A hero who has learned one skill, such as 'riposte' or 'riposte.always_ready', and
// whatever it needs.
export function upTo(heroId, entry, level = entry.includes('.') ? 3 : 1) {
  const hero = heroes.roster[heroId];
  const [skillId, versionId] = entry.split('.');
  const version = findSkill(hero, skillId).versions.find(({ id }) => id === versionId);
  if (versionId && !version) throw new Error(`${skillId} has no version ${versionId}`);
  return { heroId, learned: pathTo(hero, skillId, level, version) };
}

let counter = 0;

export function foe(x, z, fields = {}) {
  counter += 1;
  return {
    id: `foe-${counter}`, x, z, hp: 100, maxHp: 100, dead: false, awake: false, roomId: 'room', profileKey: 'guard',
    ...clearStatuses({}), pendingEnemyAttack: null, ...fields,
  };
}

// One hero at the origin facing the given foes. Bolts land at once.
// `launch` and `canReach` stand in for bolts in flight and closed gates, and `gear`
// is what the hero wears, by kind. `room` is how far the floor goes, if anything needs to know.
export function arena(choice, enemies, fields = {}, {
  launch = (slot, ability, target, arrive) => arrive(), canReach = () => true, gear = {}, wall = Infinity, room = null,
} = {}) {
  const bonuses = resolveGear({ ...emptyGear(), ...gear }, WORLD_DATA.items);
  let kit = resolveKit(heroes, choice);
  const state = {
    playerHp: kit.maxHp,
    playerMaxHp: kit.maxHp,
    level: choice.level ?? 1,
    learned: choice.learned ?? [],
    currentRoomId: 'room',
    actionCooldowns: Object.fromEntries(ABILITY_SLOTS.map((slot) => [slot, 0])),
    difficulty: 'standard',
    signatureUnlocked: true,
    companions: [],
    combat: createCombatState(),
    drafts: 0,
    ...fields,
  };
  const hero = { x: 0, z: 0, turn: 0 };
  const events = [];
  const combat = createCombat({
    getState: () => state,
    getKit: () => kit,
    renewKit: () => { kit = resolveKit(heroes, { ...choice, learned: state.learned, level: state.level, combat: state.combat }); },
    getGear: () => bonuses,
    getLevel: () => Math.max(choice.level ?? 1, progressFrom(heroes, experienceFrom(enemies, WORLD_DATA)).level),
    difficulties: WORLD_DATA.difficulties,
    listEnemies: () => enemies,
    canReach,
    positionOf: (entity) => (entity === 'hero' ? hero : entity),
    launch,
    companionHost: {
      move(companion, dx, dz) {
        companion.x += dx;
        companion.z += dz;
        return Math.hypot(dx, dz);
      },
      warp: (companion) => Object.assign(companion, hero),
      act() {},
    },
    placeCompanion: (companion) => Object.assign(companion, hero),
    field: {
      moveHero: (x, z) => Object.assign(hero, { x, z }),
      blinkHero: (x, z) => Object.assign(hero, { x, z }),
      freeSpot: (x, z) => ({ x, z }),
      pushHero: (dx, dz) => Object.assign(hero, { x: hero.x + dx, z: hero.z + dz }),
      heroTurn: () => hero.turn ?? 0,
      turnHero(turn) { hero.turn = turn; },
      steering: () => hero.steer ?? null,
      // `wall` is how far north anyone can go.
      pushEnemy(enemy, dx, dz) {
        enemy.x += dx;
        enemy.z = Math.min(wall, enemy.z + dz);
      },
      putCompanion: (companion, x, z) => Object.assign(companion, { x, z }),
      runCompanion: (companion, dx, dz) => Object.assign(companion, { x: companion.x + dx, z: companion.z + dz }),
      isInRoom: () => true,
      room: () => room,
    },
    // Whoever arrives or strikes moves on, so note where they were.
    emit: (type, payload = {}) => events.push({ type, ...payload, at: payload.companion && { x: payload.companion.x, z: payload.companion.z } }),
  });
  combat.resetCompanions();
  const use = (slot, target) => {
    const reason = combat.blockReason(slot, target);
    if (reason) return reason;
    combat.begin(slot);
    combat.release(slot, target);
    return 'used';
  };
  const learn = (...learned) => {
    state.learned = learned;
    kit = resolveKit(heroes, { ...choice, learned, combat: state.combat });
    combat.kitChanged();
  };
  // Time goes by for the hero, for wounds, and for the beasts.
  const pass = (seconds) => {
    for (let step = 0; step < Math.round(seconds * 20); step += 1) {
      combat.tick(0.05);
      combat.tickWounds(0.05);
      for (const enemy of enemies) if (!enemy.dead) tickStatuses(enemy, 0.05 * combat.foePace());
      combat.updateCompanions(0.05, enemies.filter(({ dead }) => !dead));
    }
  };
  const count = (type) => events.filter((event) => event.type === type).length;
  return {
    combat, count, events, hero, get kit() { return kit; }, learn, pass, state, use,
  };
}

export const lost = (enemy) => enemy.maxHp - enemy.hp;
export const damageOf = (heroId, slot) => heroes.roster[heroId].abilities[slot].damage;
