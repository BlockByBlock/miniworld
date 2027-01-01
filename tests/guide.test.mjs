import { strict as assert } from 'node:assert';
import test from 'node:test';

import { createGuide, GUIDE_LINES, isStillTrue, nextMoment } from '../src/bodies/guide.js';
import { WORLD_DATA } from '../src/world-data.js';
import { createWalkable } from './support/dungeon-map.mjs';

const { lines, spots } = WORLD_DATA.guide;

// What goes on around Rowan at each step of the lesson.
const AT_THE_GATE = { isAtBell: false, knowsBell: false, isAnyoneUp: false, isClear: false, lesson: null };
const KEEPER = { isAtBell: true, knowsBell: true, isKeeperUp: true, isAnyoneUp: true, isFight: true, isClear: false, lesson: null };
const FIRST_POINT = { ...KEEPER, isKeeperUp: false, isAnyoneUp: false, lesson: 'learn' };
const FIRST_WAVE = { ...FIRST_POINT, isAnyoneUp: true, isFirstWaveUp: true };
const SECOND_WAVE = { ...FIRST_WAVE, isFirstWaveUp: false };
const CLEAR = { ...FIRST_POINT, isFight: false, isClear: true, lesson: null };

const next = (facts, ...said) => nextMoment(facts, new Set(said))?.id ?? null;

test('Rowan has one line for every step of the lesson, and says each of them once', () => {
  const said = new Set();
  const heard = [AT_THE_GATE, KEEPER, FIRST_POINT, FIRST_WAVE, SECOND_WAVE, { ...CLEAR, lesson: 'pick-up', hasNewDrafts: true }, { ...CLEAR, lesson: 'look' }, CLEAR].map((facts) => {
    const line = nextMoment(facts, said)?.id ?? null;
    if (line) said.add(line);
    return line;
  });
  assert.deepEqual(heard, ['arrive', 'keeper', 'point', 'husks', null, 'drafts', 'gear', 'goodbye']);
  assert.deepEqual(heard.filter(Boolean).sort(), [...GUIDE_LINES].sort());
});

test('what is over is dropped, and what is done is not said again', () => {
  // Straight through the gate and past everything.
  assert.equal(next(KEEPER), 'keeper');
  assert.equal(isStillTrue('arrive', KEEPER), false);
  assert.equal(isStillTrue('keeper', FIRST_POINT), false);
  assert.equal(isStillTrue('point', FIRST_WAVE), false, 'nobody learns a skill in the middle of a fight');
  assert.equal(next(FIRST_WAVE), 'husks');
  // After a reload Rowan only knows what can be seen.
  assert.equal(next({ ...AT_THE_GATE, knowsBell: true }), null, 'back at the entrance');
  assert.equal(next(SECOND_WAVE), null, 'the first five have fallen');
  assert.equal(next({ ...FIRST_POINT, lesson: null }), null, 'the point is spent');
  assert.equal(next(CLEAR), 'goodbye');
  // Whoever leaves hears the goodbye and nothing else.
  assert.equal(next({ ...CLEAR, lesson: 'learn', isLeaving: true }), 'goodbye');
  assert.equal(next({ ...CLEAR, lesson: 'learn' }, 'goodbye'), null);
});

test('a hero who is hurt hears about the drafts at once', () => {
  assert.equal(nextMoment({ ...KEEPER, lesson: 'drink' }, new Set()).id, 'drafts');
  assert.equal(nextMoment({ ...KEEPER, lesson: 'drink' }, new Set()).isUrgent, true);
  assert.equal(next({ ...KEEPER, lesson: 'drink' }, 'drafts'), 'keeper');
});

test('Rowan can stand and walk everywhere they go', () => {
  const canStand = createWalkable();
  for (const [x, z] of Object.values(spots).flat()) assert.equal(canStand(x, z), true, `(${x}, ${z})`);
});

// Rowan and a hero without bodies, and a card that shows what is said.
function meet(facts, { startsAt = [0, 26.8], drafts = 0 } = {}) {
  const place = (x, z) => ({ root: { visible: true, position: { x, z, copy(from) { this.x = from.x; this.z = from.z; } } } });
  const hero = place(...startsAt);
  const rowan = Object.assign(place(0, 0), { faceDirection() {}, face() {}, play() {}, update() {} });
  const card = { shown: null, isTaken: false };
  const now = { isHere: true, hasStarted: true, drafts, ...facts };
  const guide = createGuide({
    lines,
    spots,
    hero: () => hero,
    look: (seen) => Object.assign(seen, now, { dangers: [hero] }),
    isSeen: () => true,
    canStand: () => true,
    move(actor, dx, dz) {
      actor.root.position.x += dx;
      actor.root.position.z += dz;
    },
    card: { say: (line) => { card.shown = line; }, hush: () => { card.shown = null; }, words: () => card.shown, isTaken: () => card.isTaken },
  });
  guide.build(rowan);
  guide.arrive({ drafts });
  const wait = (seconds) => { for (let time = 0; time < seconds; time += 0.05) guide.update(0.05); };
  return { guide, rowan, hero, card, now, wait };
}

test('Rowan speaks only while nobody else does, and stops as soon as it is over', () => {
  const { guide, card, now, wait } = meet(AT_THE_GATE);
  assert.equal(guide.willSay('arrive'), true);
  wait(1);
  assert.equal(card.shown, lines.arrive);
  assert.equal(guide.willSay('arrive'), false);
  Object.assign(now, KEEPER);
  wait(1);
  assert.equal(card.shown, lines.keeper);
  // It ends with the fight, and nothing follows a point that is spent.
  Object.assign(now, FIRST_POINT, { lesson: null });
  wait(0.4);
  assert.equal(card.shown, null);
  // Somebody else has the word, or something else needs the place.
  card.shown = 'A torn note.';
  Object.assign(now, FIRST_POINT);
  wait(2);
  assert.equal(card.shown, 'A torn note.');
  card.shown = null;
  wait(1);
  assert.equal(card.shown, lines.point);
  card.isTaken = true;
  wait(0.4);
  assert.equal(card.shown, null);
  // A wound cannot wait for the end of another line.
  card.isTaken = false;
  Object.assign(now, FIRST_WAVE);
  wait(1);
  assert.equal(card.shown, lines.husks);
  now.lesson = 'drink';
  wait(1);
  assert.equal(card.shown, lines.drafts);
});

test('drafts that came with a saved run are no news', () => {
  const { card, now, wait } = meet({ ...CLEAR, lesson: 'pick-up' }, { startsAt: [0, 16], drafts: 2 });
  wait(2);
  assert.equal(card.shown, null);
  now.drafts = 3;
  wait(1);
  assert.equal(card.shown, lines.drafts);
});

test('Rowan leads the way, makes room, comes along when the gate shuts, and is gone in a wing', () => {
  const { guide, rowan, hero, now, wait } = meet(AT_THE_GATE);
  const isAt = ([x, z]) => Math.hypot(rowan.root.position.x - x, rowan.root.position.z - z) < 0.3;
  wait(4);
  assert.ok(isAt(spots.gate[0]), 'waits by the gate');
  Object.assign(hero.root.position, { x: 2.5, z: 21.5 });
  wait(4);
  assert.ok(isAt(spots.gate[1]), 'on the other side, when the hero comes too close');
  Object.assign(hero.root.position, { x: 0, z: 16 });
  Object.assign(now, KEEPER, { isCutOff: true });
  wait(0.25);
  now.isCutOff = false;
  assert.ok(Math.hypot(rowan.root.position.x, rowan.root.position.z - 16) < 4, 'nobody is left behind');
  wait(4);
  assert.ok(isAt(spots.aside[0]), 'out of the way of the fight');
  Object.assign(now, CLEAR);
  wait(6);
  assert.ok(isAt(spots.bell[0]), 'at the bell');
  // After the goodbye they stay, wherever the hero goes.
  Object.assign(now, { isAtBell: false, isClear: false, isCutOff: true });
  wait(1);
  assert.ok(isAt(spots.bell[0]), 'they said goodbye');
  now.isHere = false;
  wait(0.3);
  assert.equal(rowan.root.visible, false);
  assert.equal(guide.isHere, false);
  assert.equal(guide.willSay('gear'), false);
});
