// Ranger Rowan on the first steps into the crypt: walks with the hero to the bell, says what
// there is to learn there, and stays behind.
import { createWalker } from '../movement-contracts.js';

// data/guide.json holds the words, and the spots where Rowan stands. Nothing ever waits for
// them, nobody can touch them, and the rules of the game know nothing about them.

// What Rowan says, and when it is true. The first one that is true and has not been said is
// next. An `isUrgent` one does not wait until the one before it has been read.
const MOMENTS = [
  { id: 'drafts', isUrgent: true, when: ({ lesson }) => lesson === 'drink' },
  { id: 'goodbye', isUrgent: true, when: ({ isLeaving }) => isLeaving },
  { id: 'arrive', when: ({ isAtBell, knowsBell }) => !isAtBell && !knowsBell },
  { id: 'keeper', when: ({ isAtBell, isKeeperUp }) => isAtBell && isKeeperUp },
  { id: 'husks', when: ({ isFirstWaveUp }) => isFirstWaveUp },
  { id: 'point', when: ({ lesson, isAnyoneUp }) => lesson === 'learn' && !isAnyoneUp },
  { id: 'drafts', when: ({ isClear, hasNewDrafts }) => isClear && hasNewDrafts },
  { id: 'gear', when: ({ lesson }) => lesson === 'look' },
  { id: 'goodbye', when: ({ isClear, lesson }) => isClear && lesson === null },
];
export const GUIDE_LINES = [...new Set(MOMENTS.map(({ id }) => id))];
// Where Rowan stands: by the gate to the bell, out of the way of a fight, and at the bell.
export const GUIDE_SPOTS = ['gate', 'aside', 'bell'];

// What Rowan says next, or null. `said` holds the ids of what they have said. Nothing
// comes after the goodbye.
export function nextMoment(facts, said) {
  if (said.has('goodbye')) return null;
  return MOMENTS.find(({ id, when }) => !said.has(id) && when(facts)) ?? null;
}

// Whether something they said is still true.
export const isStillTrue = (line, facts) => MOMENTS.some(({ id, when }) => id === line && when(facts));

const LOOKS_EVERY = 0.2;
// So that one thing follows the other, and nothing is said that is over at once.
const BREATH = 0.6;
// How long Rowan stands beside a hero who does not take a step.
const WAITS = 3;
// From the hero to Rowan. A wolf stands a little farther back.
const BESIDE = { x: 1.8, z: -0.6 };
// How close somebody comes before Rowan makes room, in a fight and otherwise.
const FIGHT_ROOM = 2.8;
const CALM_ROOM = 1.4;
const WIDE = 5;
const ARRIVED = 0.12;
// A little faster than the hero, or the gate would shut in front of them.
const RUN = 5.6;
const WALK = 2.2;
const RUNS_FROM = 2.5;
const RUNNING = ['running', 'walking'];
const WALKING = ['walking', 'running'];
const STANDING = ['idle', 'idle_combat'];

// `look(facts, position)` fills in what goes on around Rowan, a few times a second, and
// `isSeen(position)` says whether that place is drawn. `canStand(x, z)` and
// `move(actor, dx, dz)` know the walls. `card` is what shows their words: `say(line)`,
// `hush()`, `words()` for what anybody says right now, and `isTaken()` for when something else
// needs its place.
export function createGuide({ lines, spots, hero, look, isSeen, canStand, move, card }) {
  const walker = createWalker(canStand);
  const places = Object.fromEntries(GUIDE_SPOTS.map((name) => [name, spots[name].map(([x, z]) => ({ x, z }))]));
  const facts = { dangers: [] };
  const said = new Set();
  const way = { x: 0, z: 0 };
  let actor = null;
  let isHere = false;
  let goal = null;
  let looksIn = 0;
  let stoodFor = 0;
  let draftsBefore = 0;
  // What Rowan said last, and what comes next, for how long already.
  let last = null;
  let next = null;
  let nextFor = 0;

  const distanceTo = ({ x, z }) => Math.hypot(actor.root.position.x - x, actor.root.position.z - z);

  function standBesideHero() {
    actor.root.position.copy(hero().root.position);
    move(actor, BESIDE.x, BESIDE.z);
    walker.reset();
    goal = null;
  }

  function roomAround({ x, z }) {
    let closest = Infinity;
    for (const { root: { position } } of facts.dangers) closest = Math.min(closest, Math.hypot(position.x - x, position.z - z));
    return closest;
  }

  // Stays wherever nobody comes too close.
  function choose(name) {
    const isKept = places[name].includes(goal) && roomAround(goal) >= (facts.isFight ? FIGHT_ROOM : CALM_ROOM);
    if (isKept) return;
    let best = -Infinity;
    for (const spot of places[name]) {
      const worth = Math.min(roomAround(spot), WIDE) - distanceTo(spot) * 0.1;
      if (worth <= best) continue;
      best = worth;
      goal = spot;
    }
  }

  function decide() {
    if (said.has('goodbye')) choose('bell');
    else if (facts.isAtBell) choose(facts.isFight ? 'aside' : 'bell');
    else if (facts.isGateOpen) choose('aside');
    else if (facts.hasStarted || stoodFor > WAITS) choose('gate');
  }

  function speak() {
    const words = card.words();
    const isMine = words !== null && words === lines[last];
    if (card.isTaken()) {
      if (isMine) card.hush();
      return;
    }
    if (words !== null && !isMine) return;
    const moment = nextMoment(facts, said);
    nextFor = moment && moment === next ? nextFor + LOOKS_EVERY : 0;
    next = moment;
    const isOver = !isMine || !isStillTrue(last, facts);
    if (next && nextFor >= BREATH && (isOver || next.isUrgent)) {
      last = next.id;
      said.add(last);
      card.say(lines[last]);
    } else if (isMine && isOver && !next) card.hush();
  }

  function walk(delta) {
    const { position } = actor.root;
    const { x, z } = position;
    const left = goal ? distanceTo(goal) : 0;
    const isRunning = left > RUNS_FROM;
    if (left > ARRIVED) {
      const to = walker.next(position, goal);
      const [dx, dz] = [to.x - x, to.z - z];
      const length = Math.hypot(dx, dz);
      if (length > 1e-3) {
        const share = Math.min(1, ((isRunning ? RUN : WALK) * delta) / length);
        move(actor, dx * share, dz * share);
      }
    }
    way.x = position.x - x;
    way.z = position.z - z;
    if (Math.hypot(way.x, way.z) > 0.002) {
      actor.faceDirection(way);
      actor.play(isRunning ? RUNNING : WALKING);
    } else {
      actor.face(hero().root.position);
      actor.play(STANDING);
    }
    actor.update(delta);
  }

  function lookAround() {
    look(facts, actor.root.position);
    isHere = facts.isHere;
    if (!isHere) {
      actor.root.visible = false;
      return;
    }
    facts.hasNewDrafts = facts.drafts > draftsBefore && !facts.hasDrunk;
    // The gate has shut behind the hero.
    if (facts.isCutOff && !said.has('goodbye')) standBesideHero();
    actor.root.visible = isSeen(actor.root.position);
    decide();
    speak();
  }

  return {
    get actor() { return actor; },
    get isHere() { return isHere; },
    build(body) {
      actor = body;
      actor.root.visible = false;
    },
    clear() {
      actor = null;
      isHere = false;
    },
    // With the hero, who has just come here, or come back to a saved run.
    arrive({ drafts }) {
      if (!actor) return;
      said.clear();
      last = null;
      next = null;
      stoodFor = 0;
      looksIn = LOOKS_EVERY;
      draftsBefore = drafts;
      standBesideHero();
      actor.face(hero().root.position);
      lookAround();
    },
    // Whether they are about to say this, so that nothing else has to.
    willSay: (line) => isHere && !said.has(line) && !said.has('goodbye'),
    update(delta) {
      if (!actor) return;
      looksIn -= delta;
      stoodFor += delta;
      if (looksIn <= 0) {
        looksIn += LOOKS_EVERY;
        lookAround();
      }
      if (isHere && actor.root.visible) walk(delta);
    },
  };
}
