// What a hit leaves on an enemy: ice, daze, wounds that go on hurting. No
// THREE, no DOM. Everything is plain data on the enemy, so it can be saved.

// Wounds that take health for a while.
export const WOUNDS = Object.freeze(['burn', 'bleed', 'poison']);
const WOUND_TICK_SECONDS = 0.5;
const EPSILON = 1e-6;
const TIMERS = [
  'frozenTimer', 'coldTimer', 'stunTimer', 'slowTimer', 'rootTimer', 'exposeTimer', 'dazeTimer', 'flameTimer', 'hotTimer', 'heldTimer', 'angryTimer', 'soakedTimer', 'fearTimer',
];

// Where each wound is kept on an enemy. Made once, because every enemy is asked
// about every wound in every frame.
const FIELDS = Object.fromEntries(WOUNDS.map((kind) => [kind, {
  timer: `${kind}Timer`, dps: `${kind}Dps`, accum: `${kind}TickAccum`, carry: `${kind}Carry`,
}]));

function clearWound(target, kind) {
  const { timer, dps, accum, carry } = FIELDS[kind];
  target[timer] = 0;
  target[dps] = 0;
  target[accum] = 0;
  target[carry] = 0;
}

// Everything a hit can leave behind, with nothing of it there yet.
export function clearStatuses(target) {
  for (const timer of TIMERS) target[timer] = 0;
  // How much more an exposed enemy takes.
  target.exposePct = 0;
  // Blows that wait for time to go on.
  target.held = 0;
  // Whether the hero has cut it before.
  target.wasCut = false;
  // How many potions a raptor has had out of it.
  target.ripped = 0;
  // Pinned to its spot for good.
  target.impaled = false;
  // The flames a Mage has set on it.
  target.flames = 0;
  // How many beats of a Wildfire it still burns for, and which fire it is in.
  target.ablaze = 0;
  target.fireId = 0;
  // How full of cold it is, from 0 to 1, and how often that has frozen it. Whether it was ever
  // frozen, for how long the last time, and how many hits that ice has taken.
  target.cold = 0;
  target.freezes = 0;
  target.wasFrozen = false;
  target.frozenFor = 0;
  target.brittle = 0;
  // The marks of a Paladin's Judgement.
  target.guilt = 0;
  // Hits by the electric animals of an Aqua Master, since the last explosion.
  target.shocks = 0;
  // The health it has lost lately, { at, amount }, for whoever can turn back time.
  target.past = [];
  for (const kind of WOUNDS) clearWound(target, kind);
  return target;
}

// A new wound takes over from the old one. One that adds to it spreads what was
// left of both over its whole time.
export function wound(target, kind, { damage, seconds, adds = false }) {
  if (!target || target.dead || !(damage > 0) || !(seconds > 0)) return;
  const { timer, dps } = FIELDS[kind];
  const left = adds ? target[timer] * target[dps] : 0;
  // Fresh wounds start a new tick; one that is renewed keeps its rhythm.
  if (!(target[timer] > 0)) clearWound(target, kind);
  target[timer] = seconds;
  target[dps] = (damage + left) / seconds;
}

// Most are not, and everyone is asked every frame.
export const isWounded = (target) => !target.dead && (target.burnTimer > 0 || target.bleedTimer > 0 || target.poisonTimer > 0);

// Advances a wound and returns the whole damage due this step (0 between ticks).
// Fractions carry over to the next tick, so a full wound deals exactly the
// damage its description promises.
export function advanceWound(target, kind, delta) {
  const { timer, dps, accum, carry } = FIELDS[kind];
  if (target.dead || !(target[timer] > 0) || !(target[dps] > 0)) return 0;
  const elapsed = Math.min(delta, target[timer]);
  target[timer] -= elapsed;
  target[accum] += elapsed;
  const ended = target[timer] <= EPSILON;
  const due = ended
    ? target[accum]
    : Math.floor((target[accum] + EPSILON) / WOUND_TICK_SECONDS) * WOUND_TICK_SECONDS;
  target[accum] = Math.max(0, target[accum] - due);
  target[carry] += due * target[dps];
  const damage = Math.floor(target[carry] + EPSILON);
  target[carry] -= damage;
  if (ended) clearWound(target, kind);
  return damage;
}

// Counts down the effects that keep an enemy from acting normally.
export function tickStatuses(enemy, delta) {
  for (const timer of TIMERS) if (enemy[timer] > 0) enemy[timer] = Math.max(0, enemy[timer] - delta);
}

// How fast a slowed enemy walks.
export const SLOWED_PACE = 0.45;

export const isHeld = (enemy) => enemy.rootTimer > 0 || enemy.impaled;
export const isDisabled = (enemy) => enemy.frozenTimer > 0 || enemy.stunTimer > 0;
// How much more an enemy takes from everyone right now.
export const exposureOf = (enemy) => (enemy.exposeTimer > 0 ? enemy.exposePct : 0);
