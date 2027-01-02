import { assetUrl } from '../asset-url.js';
import { element } from './dom.js';
import { eggPicture } from './egg-picture.js';
import { ABILITY_ICONS } from './hud-fx.js';
import {
  ABILITY_SLOTS, SLOT_KEYS, keysOf, newSlotOf, resolveKit, skillText, styleText, traitText, ultimatePicture, ultimateText,
} from '../game/heroes.js';
import {
  ROW_POINTS, ULTIMATE_LEVEL, VERSION_LEVEL, basisOf, entryFor, findUltimate, formBefore, giantAhead, hasForm, isAsleep, isMastered,
  learnBlock, nextCost, nextEntries, pointsForUltimate, pointsIn, pointsToOpen, skillAs, skillLevel, styleBranch, ultimateBlock, versionOf,
} from '../game/skill-tree.js';

const countOf = (points) => `${points} ${points === 1 ? 'point' : 'points'}`;
const morePoints = (points) => `${points} more ${points === 1 ? 'point' : 'points'}`;
const percent = (share) => `${Math.round(share * 1000) / 10}%`;
// How much a way to fight asks of whoever plays it: its label, and what that means.
const CHALLENGE = {
  easy: ['Easy', 'It keeps you safe, so it is good for a first run.'],
  normal: ['Normal', 'It is strong at one thing and weak at another.'],
  expert: ['Expert', 'It hits hard, but one mistake can end a run.'],
};
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five'];

function button(className, id, onClick, text) {
  const node = element('button', className, text);
  node.type = 'button';
  node.dataset.focusId = id;
  node.addEventListener('click', onClick);
  return node;
}

function icon(name) {
  const node = element('span', 'hero-icon');
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = ABILITY_ICONS[name];
  return node;
}

// The name of the screen, which its dialog is labelled by.
function title(text) {
  const node = element('h2', '', text);
  node.id = 'hero-screen-title';
  return node;
}

// A track filled up to `share` of its width.
function bar(className, share) {
  const track = element('span', className);
  const fill = element('i');
  fill.style.width = `${share * 100}%`;
  track.append(fill);
  return track;
}

// A button that stays down.
function setPressed(node, className, isOn) {
  node.classList.toggle(className, isOn);
  node.setAttribute('aria-pressed', String(isOn));
}

function picture(src, width, height) {
  const node = element('img');
  node.src = assetUrl(src);
  node.alt = '';
  node.width = width;
  node.height = height;
  return node;
}

// Why the hero cannot learn `entry` now, or null when they can.
const blockOf = ({ kit, progress }, entry) => learnBlock(kit.hero, { learned: kit.learned, points: progress.points }, entry);

// One mark for every level a skill has, filled for the ones that are learned, and in
// green for those that only the last run had.
function levelMarks(node, level, before, labels = []) {
  for (let index = 0; index < VERSION_LEVEL; index += 1) node.append(element('i', index < level ? 'is-filled' : index < before ? 'is-last' : '', labels[index]));
  return node;
}

// The picture of a skill. Its rim fills up a third with every level, and it is square
// when the skill has a key of its own.
function skillRing(skill, level, before) {
  const node = element('span', 'skill-ring');
  node.classList.toggle('has-key', newSlotOf(skill) !== null);
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', `Level ${level} of ${VERSION_LEVEL}${before > level ? `, ${before} in the last run` : ''}`);
  levelMarks(node, level, before).append(icon(skill.icon));
  return node;
}

// The moves of a chain, one after the other.
function movesOf(chain, { named = false } = {}) {
  const node = element('span', 'style-moves');
  if (!named) node.setAttribute('aria-hidden', 'true');
  for (const { icon: name, short, name: full } of chain) {
    const move = element('span', 'style-move');
    move.append(icon(name));
    if (named) move.append(element('span', '', short ?? full));
    node.append(move);
  }
  return node;
}

// What `text` says that `other` does not: only the sentences that changed, with the
// changed words in bold. The other one stands right above it, in full.
function withChanges(text, other) {
  const words = text.split(' ');
  const old = other.split(' ');
  const plain = (word) => word.replace(/[.,]$/, '').toLowerCase();
  const isSame = (word, before) => plain(word) === plain(before);
  // How many words two endings share in the same order, so that an "a" near the
  // front does not count for one near the end.
  const shared = Array.from({ length: words.length + 1 }, () => new Uint8Array(old.length + 1));
  for (let i = words.length - 1; i >= 0; i -= 1) {
    for (let j = old.length - 1; j >= 0; j -= 1) {
      shared[i][j] = isSame(words[i], old[j]) ? shared[i + 1][j + 1] + 1 : Math.max(shared[i + 1][j], shared[i][j + 1]);
    }
  }
  const sentences = [[]];
  let at = 0;
  words.forEach((word, i) => {
    let match = at;
    while (match < old.length && shared[i][match + 1] === shared[i][match]) match += 1;
    const isKept = match < old.length && isSame(word, old[match]);
    if (isKept) at = match + 1;
    sentences.at(-1).push({ word, isKept });
    if (word.endsWith('.') && i < words.length - 1) sentences.push([]);
  });
  const changed = sentences.filter((sentence) => sentence.some(({ isKept }) => !isKept));
  const node = document.createDocumentFragment();
  for (const sentence of changed.length > 0 ? changed : sentences) {
    // Bold says nothing in a sentence that is new from end to end.
    const isNew = sentence.filter(({ isKept }) => isKept).length < sentence.length / 2;
    for (const { word, isKept } of sentence) node.append(isKept || isNew ? word : element('b', '', word), ' ');
  }
  return node;
}

// The hero screen has three states: choosing a hero in town, where the skill trees
// can only be read, spending skill points during a run, and the moment an ultimate
// is unlocked.
export function createHeroScreen({
  root, heroes, getContext, onChooseHero, onLearn, onTakeBack, onUnlock, onToggleDifficulty, onClose,
}) {
  const starter = heroes.roster[heroes.default];
  // Why the last click did nothing. Any other change to the screen clears it.
  let refusal = null;
  let unlocks = false;
  // Whatever was clicked last is spelled out beside the branches: a skill, a way to
  // fight, an ultimate, or a key. This is the focus id of its button.
  let openedId = null;
  // What just happened to this egg: 'fed' or 'hatched'. Its picture shows it once.
  let eggNews = null;

  function header(context, name, intro) {
    const node = element('header', 'hero-header');
    const copy = element('div');
    copy.append(title(name), element('p', '', intro));
    const actions = element('div', 'hero-header-actions');
    const heroic = context.difficulty === 'heroic';
    const difficulty = button('hero-difficulty', 'difficulty', onToggleDifficulty, `Heroic Crypt: ${heroic ? 'on' : 'off'}`);
    setPressed(difficulty, 'is-heroic', heroic);
    difficulty.title = 'Foes have 40% more health, hit 70% harder, and give 50% more experience.';
    actions.append(difficulty, button('hero-close', 'close', onClose, 'Done'));
    node.append(copy, actions);
    return node;
  }

  // During a run: who the hero is, every key they have, and the points they can spend.
  function runHeader(context) {
    const { kit, canThinkAgain, inTown } = context;
    const node = element('header', 'hero-header is-run');
    const face = element('span', 'hero-face');
    face.style.backgroundImage = `url(${assetUrl(kit.hero.portrait)})`;
    const copy = element('div', 'hero-who');
    copy.append(title(kit.hero.name), levelLine(context));
    if (canThinkAgain) copy.append(element('p', '', 'You are home, so you can take back any level and spend its points again.'));
    const keys = element('div', 'hero-keys');
    keys.setAttribute('role', 'group');
    keys.setAttribute('aria-label', 'Your keys');
    for (const slot of ABILITY_SLOTS) {
      const ability = kit.abilities[slot];
      if (!ability) continue;
      const key = opener('hero-key', `key-${slot}`);
      key.style.setProperty('--ability-color', ability.color);
      key.setAttribute('aria-label', `${ability.name}, key ${kit.keys[slot]}`);
      key.append(icon(ability.icon), element('kbd', '', kit.keys[slot]));
      keys.append(key);
    }
    node.append(face, copy, keys, pointsNote(context), button('hero-close', 'close', onClose, inTown ? 'Done' : 'Back to the fight'));
    return node;
  }

  // A button that has its subject spelled out beside the branches.
  function opener(className, id) {
    const node = button(className, id, () => {
      refusal = null;
      eggNews = null;
      openedId = id;
      refresh();
    });
    setPressed(node, 'is-open', id === openedId);
    return node;
  }

  function pointsNote({ kit, pointsLeft }) {
    const isFirst = kit.learned.length === 0;
    const note = element('strong', 'hero-points', refusal
      ?? (pointsLeft > 0 ? `${countOf(pointsLeft)} to spend${isFirst ? '. Click on a glowing skill.' : ''}` : 'No points to spend'));
    note.setAttribute('role', 'status');
    note.classList.toggle('is-refusal', refusal !== null);
    note.classList.toggle('is-empty', refusal === null && pointsLeft === 0);
    return note;
  }

  function levelLine({ progress }) {
    const node = element('div', 'hero-level');
    const { next } = progress;
    node.append(
      element('span', '', `Level ${progress.level}`),
      bar('hero-level-track', progress.share),
      element('span', '', next ? `${progress.experience} / ${next} experience` : 'Highest level'),
    );
    return node;
  }

  // Next to the others, so nobody has to know what a number of it is worth.
  function vitalityBar({ maxHp }) {
    const most = Math.max(...Object.values(heroes.roster).map((hero) => hero.maxHp));
    const node = element('span', 'hero-vitality');
    node.append(element('span', '', 'Vitality'), bar('hero-vitality-track', maxHp / most), element('b', '', maxHp));
    return node;
  }

  function roster({ choice }) {
    const list = element('div', 'hero-roster');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Heroes');
    for (const [heroId, hero] of Object.entries(heroes.roster)) {
      const chosen = heroId === choice.heroId;
      const card = button('hero-card', `hero-${heroId}`, () => {
        if (heroId !== getContext().choice.heroId) onChooseHero(heroId);
        refresh();
      });
      card.dataset.hero = heroId;
      card.style.setProperty('--hero-color', hero.color);
      setPressed(card, 'is-chosen', chosen);
      const copy = element('span', 'hero-card-copy');
      copy.append(element('strong', '', hero.name), element('span', '', hero.tagline), vitalityBar(hero));
      card.append(picture(hero.portrait, 525, 570), copy);
      list.append(card);
    }
    return list;
  }

  // Words that go with an ability, whatever it does.
  function abilityNotes(slot, locked) {
    if (slot === 'signature') return [element('p', 'hero-note', locked ? 'Clear a room in a wing to earn this.' : 'Earned by clearing your first room in a wing each run.')];
    if (slot === 'ultimate') return [element('p', 'hero-note', 'Fighting fills it, and it stays full until you need it.')];
    return [];
  }

  function abilityRow(key, slot, ability, locked) {
    const row = element('li', 'hero-ability');
    row.style.setProperty('--ability-color', ability.color);
    row.classList.toggle('is-locked', locked);
    const copy = element('div');
    const name = element('strong', '', ability.name);
    name.append(' ', element('kbd', '', key));
    copy.append(name, element('p', '', ability.description), ...abilityNotes(slot, locked));
    row.append(icon(ability.icon), copy);
    return row;
  }

  // The animals and helpers that fight at the hero's side, or null.
  function beastsOf({ kit }) {
    const beasts = Object.values(kit.companions);
    if (beasts.length === 0) return null;
    const list = element('ul', 'hero-beasts');
    for (const beast of beasts) {
      const row = element('li');
      row.append(element('strong', '', beast.name), element('p', '', beast.description));
      list.append(row);
    }
    return list;
  }

  function details(context) {
    const { kit, signatureUnlocked } = context;
    const node = element('div', 'hero-details');
    const abilities = element('section');
    abilities.append(element('h3', '', 'Abilities'));
    const list = element('ul', 'hero-abilities');
    for (const slot of ABILITY_SLOTS) {
      if (kit.abilities[slot]) list.append(abilityRow(kit.keys[slot], slot, kit.abilities[slot], slot === 'signature' && !signatureUnlocked));
    }
    abilities.append(list);
    node.append(abilities);
    const beasts = beastsOf(context);
    if (!beasts) return node;
    const side = element('section');
    side.append(element('h3', '', 'Beasts'), beasts);
    node.classList.add('has-beasts');
    node.append(side);
    return node;
  }

  // What the level line says when a skill cannot be learned or raised.
  function explain(reason, skill, branch) {
    const { kit } = getContext();
    const level = skillLevel(kit.learned, skill.id);
    if (reason === 'needs-row') return `Put ${morePoints(pointsToOpen(branch, kit.learned, skill.row))} into ${branch.name} first.`;
    if (reason === 'needs-skill') return `Learn ${basisNames(kit, skill)} first.`;
    if (reason === 'needs-version') return `${skill.name} becomes one of two things now. Pick one of them.`;
    if (reason === 'highest-level') return `${skill.name} is at its highest level.`;
    if (reason === 'no-points') return `${level > 0 ? `The next level of ${skill.name}` : skill.name} costs ${countOf(nextCost(kit.learned, skill))}.`;
    return null;
  }

  const basisNames = ({ hero }, skill) => basisOf(hero, skill).map(({ name }) => name).join(' or ');

  // What the skill does now, and below it what the next level changes.
  function skillWords({ kit }, skill, level) {
    const version = versionOf(kit.learned, skill);
    const at = (reached) => skillText(heroes, kit.hero, skill, { level: reached, version, heroLevel: kit.level });
    const now = at(Math.max(1, level));
    const node = document.createDocumentFragment();
    node.append(element('span', 'skill-text', now));
    const ahead = Math.max(1, level) + 1;
    if (ahead > VERSION_LEVEL || (ahead === VERSION_LEVEL && !version)) return node;
    const next = element('span', 'skill-next');
    next.append(element('em', '', `Level ${ahead}`), ' ', withChanges(at(ahead), now));
    node.append(next);
    return node;
  }

  // --- the ultimate -------------------------------------------------------------

  const progressOfRun = ({ kit, progress, hatchedAt }) => ({ ...kit, level: progress.level, hatchedAt });
  const ultimateReason = (context, { id }) => ultimateBlock(context.kit.hero, progressOfRun(context), id);
  // Only one egg hatches in a run, and so only one giant comes.
  const isOtherEgg = ({ kit }, branch) => kit.hero.tree.some((other) => other !== branch && other.forms?.some(({ egg, body }) => egg && skillLevel(kit.learned, body) > 0));
  // What it costs to unlock this one while an egg still leads to a giant.
  function lostGiant(context, branch) {
    const giant = context.canChooseHero ? null : giantAhead(context.kit.hero, progressOfRun(context));
    return giant && giant !== branch ? `If you unlock this, you give up the ${giant.ultimate.name} for this run.` : null;
  }

  // What still stands between the hero and an ultimate.
  function ultimateHurdle(context, branch, reason) {
    const { kit } = context;
    const missing = pointsForUltimate(branch) - pointsIn(branch, kit.learned);
    const more = `${morePoints(missing)} in ${branch.name}`;
    if (reason === 'needs-egg' && isOtherEgg(context, branch)) return 'You raise another egg in this run.';
    if (reason === 'needs-egg') return `Hatch the egg first. The ${branch.ultimate.name} comes with the level after that, from level ${ULTIMATE_LEVEL} on.`;
    if (reason === 'needs-next-level') return 'Comes with your next level.';
    if (reason === 'needs-level' && branch.forms) return `Comes at level ${ULTIMATE_LEVEL}.`;
    if (reason === 'needs-points') return `Needs ${more}.`;
    if (reason !== 'needs-level') return 'Not available this run.';
    return missing > 0 ? `Unlocks at level ${ULTIMATE_LEVEL}, with ${more}.` : `Unlocks at level ${ULTIMATE_LEVEL}.`;
  }

  // How far away it is, or what became of it.
  function ultimateState(context, branch) {
    const { kit, canChooseHero } = context;
    const reason = canChooseHero ? null : ultimateReason(context, branch.ultimate);
    if (canChooseHero) return { reason, note: branch.forms ? 'A level after the egg hatched' : `Level ${ULTIMATE_LEVEL}` };
    if (kit.ultimateId === branch.ultimate.id) return { reason, isMine: true, note: 'Unlocked' };
    if (reason === 'already-unlocked') return { reason, note: 'Not available this run' };
    if (reason === null) return { reason, note: 'Ready to unlock' };
    if (branch.forms) return { reason, note: reason === 'needs-egg' ? isOtherEgg(context, branch) ? 'You raise another egg' : 'Hatch the egg first' : reason === 'needs-level' ? `Comes at level ${ULTIMATE_LEVEL}` : 'Comes with your next level' };
    const needed = pointsForUltimate(branch);
    const points = Math.min(needed, pointsIn(branch, kit.learned));
    return { reason, note: `${points} / ${needed} points${reason === 'needs-level' ? `, level ${ULTIMATE_LEVEL}` : ''}` };
  }

  // At the end of its branch. A click unlocks it when it is time, and explains it before.
  function ultimateNode(context, branch) {
    const { canChooseHero } = context;
    const { ultimate } = branch;
    const { reason, note, isMine = false } = ultimateState(context, branch);
    const id = `ultimate-${ultimate.id}`;
    const node = button('skill-ultimate', id, () => {
      openedId = id;
      unlocks = !canChooseHero && reason === null;
      refusal = canChooseHero || unlocks || isMine ? null : ultimateHurdle(context, branch, reason);
      refresh();
    });
    setPressed(node, 'is-open', id === openedId);
    const copy = element('span', 'skill-copy');
    copy.append(element('strong', '', ultimate.name), element('span', '', note));
    node.append(icon(ultimate.icon), copy);
    if (canChooseHero) return node;
    node.classList.toggle('is-ready', reason === null);
    node.classList.toggle('is-learned', isMine);
    node.classList.toggle('is-closed', reason === 'already-unlocked' && !isMine);
    return node;
  }

  // The one that is unlocked, big and lit, between the two that are not to be had.
  // While two or three branches are open they are all lit, and wait for a click.
  function ultimateCards(context) {
    const { kit, inTown } = context;
    const list = element('div', 'ultimate-cards');
    list.classList.toggle('has-one', kit.ultimateId !== null);
    for (const branch of kit.hero.tree) {
      const { ultimate } = branch;
      const reason = ultimateReason(context, ultimate);
      const isMine = kit.ultimateId === ultimate.id;
      const card = element('section', 'ultimate-card');
      card.dataset.ultimate = ultimate.id;
      card.style.setProperty('--ability-color', ultimate.color);
      card.classList.toggle('is-mine', isMine);
      card.classList.toggle('is-dark', !isMine && reason !== null);
      const copy = element('div', 'ultimate-copy');
      copy.append(
        element('em', '', branch.name),
        element('strong', '', ultimate.name),
        element('span', '', ultimateText(heroes, ultimate, kit.level)),
      );
      card.append(picture(ultimatePicture(ultimate), 640, 360), copy);
      if (isMine) {
        card.append(button('ultimate-go', 'close', onClose, inTown ? 'Done' : 'Let it loose'));
      } else if (reason === null) {
        const unlock = button('ultimate-go', `unlock-${ultimate.id}`, () => {
          onUnlock(ultimate.id);
          refresh();
          root.querySelector('.ultimate-go')?.focus({ preventScroll: true });
        }, `Unlock ${ultimate.name}`);
        unlock.dataset.unlock = ultimate.id;
        const warning = lostGiant(context, branch);
        if (warning) card.append(element('p', 'ultimate-hurdle', warning));
        card.append(unlock);
      } else card.append(element('p', 'ultimate-hurdle', ultimateHurdle(context, branch, reason)));
      list.append(card);
    }
    return list;
  }

  function unlockHeader(context) {
    const { kit } = context;
    const giant = giantAhead(kit.hero, progressOfRun(context));
    const node = element('header', 'hero-header ultimate-header');
    const mine = findUltimate(kit.hero, kit.ultimateId);
    node.append(title(mine ? 'Ultimate unlocked' : 'Unlock your ultimate'), element('p', '', mine
      ? `${mine.name} is yours for the rest of this run, on key ${SLOT_KEYS.ultimate}. Its bar is already full.`
      : giant ? `You can have one ultimate in a run. The ${giant.ultimate.name} comes the level after your egg has hatched, if you wait for it.`
        : 'More than one of your branches is strong enough. Unlock one, and the others go dark for the rest of this run.'));
    if (!mine) node.append(button('hero-close', 'close', onClose, 'Later'));
    return node;
  }

  // The two things a skill can become. They are buttons once it is time to pick.
  function versionList(context, skill, level, branch) {
    const { kit, canChooseHero } = context;
    if (versionOf(kit.learned, skill)) return '';
    const isTime = !canChooseHero && level === VERSION_LEVEL - 1;
    const node = element('div', 'skill-versions');
    node.classList.toggle('is-time', isTime);
    node.append(element('em', '', isTime ? `Level ${VERSION_LEVEL}: pick one. The other is gone.` : `Level ${VERSION_LEVEL} becomes one of these`));
    const at = (reached, version) => skillText(heroes, kit.hero, skill, { level: reached, version, heroLevel: kit.level });
    const before = at(VERSION_LEVEL - 1, null);
    for (const version of skill.versions) {
      const entry = entryFor(skill.id, version);
      const reason = blockOf(context, entry);
      const option = isTime ? button('skill-version', `version-${entry}`, () => {
        refusal = null;
        if (reason === null) onLearn(entry);
        else refusal = explain(reason, skill, branch);
        refresh();
      }) : element('div', 'skill-version');
      option.dataset.version = entry;
      if (isTime) option.setAttribute('aria-disabled', String(reason !== null));
      const words = element('span');
      words.append(withChanges(at(VERSION_LEVEL, version), before));
      option.append(element('strong', '', version.name), words);
      node.append(option);
    }
    return node;
  }

  function undoButton(skill) {
    const undo = button('skill-undo', `undo-${skill.id}`, () => {
      refusal = null;
      onTakeBack(skill.id);
      refresh();
    }, 'Take back the last level');
    undo.dataset.undo = skill.id;
    undo.setAttribute('aria-label', `Take back the last level of ${skill.name}`);
    return undo;
  }

  // --- a branch, which is a way to fight ----------------------------------------

  // Whatever key 1 does in turn. The hero may have made the chain longer already.
  const chainOf = ({ kit }, branch) => (
    styleBranch(kit.hero, kit.learned) === branch && !kit.form ? kit.chain : Object.values(branch.style.moves));

  // One skill: its picture and its name. A click shows all of it beside the branches.
  function skillTile(context, skill) {
    const { kit, canChooseHero } = context;
    const level = skillLevel(kit.learned, skill.id);
    const isReady = !canChooseHero && nextEntries(kit.learned, skill).some((entry) => blockOf(context, entry) === null);
    const tile = opener('skill-tile', `tile-${skill.id}`);
    tile.dataset.tile = skill.id;
    tile.append(skillRing(skill, level, levelBefore(context, skill)), element('strong', '', skill.name));
    const slot = newSlotOf(skill);
    // Which key it gets is settled when it is learned, and one that sleeps has none.
    if (slot && !(level > 0 && isAsleep(kit.hero, kit.learned, skill))) tile.append(element('kbd', '', level > 0 ? kit.keys[slot] : 'key'));
    if (canChooseHero) return tile;
    tile.classList.toggle('is-learned', level > 0);
    tile.classList.toggle('is-mastered', isMastered(kit.learned, skill));
    tile.classList.toggle('is-waiting', level === 0 && !isReady);
    // Shows whoever has not learned anything yet where to begin.
    tile.classList.toggle('is-calling', isReady && kit.learned.length === 0);
    tile.classList.toggle('is-asleep', level > 0 && isAsleep(kit.hero, kit.learned, skill));
    return tile;
  }

  const levelBefore = ({ choice, lastRun }, { id }) => skillLevel(lastRun[choice.heroId] ?? [], id);

  // What a skill does only for its own way to fight, once another one leads, and who it
  // does something else for.
  function sleepNote({ kit }, branch, skill) {
    const leading = styleBranch(kit.hero, kit.learned);
    // A few do the same for everyone.
    if (skill.leads && skill.text === branch.skills.find(({ id }) => id === skill.id).text) return null;
    if (skill.leads) return `This is what it does while more of your points are in ${leading.name}. In ${branch.name}, it works differently.`;
    if (!leading || leading === branch || !isAsleep(kit.hero, kit.learned, skill)) return null;
    const others = kit.hero.tree.flatMap(({ skills }) => skills).filter(({ id }) => skill.onlyWith.includes(id)).map(({ name }) => name);
    return `Does nothing while more of your points are in ${leading.name}${others.length > 0 ? `, unless you learn ${others.join(' or ')}` : ''}.`;
  }

  // --- what was clicked, in full ------------------------------------------------

  function openPanel(color, name, picture, about) {
    const node = element('section', 'skill-panel');
    node.setAttribute('aria-label', name);
    node.style.setProperty('--branch-color', color);
    const heading = element('div', 'skill-heading');
    const copy = element('div', 'skill-copy');
    copy.append(element('span', '', about), element('strong', '', name));
    heading.append(picture, copy);
    node.append(heading);
    return node;
  }

  // The key a skill is on, or would get if it were learned now.
  function keyNote({ kit, canChooseHero }, skill, slot) {
    if (canChooseHero) return ', the next free key';
    if (isAsleep(kit.hero, [...kit.learned, skill.id], skill)) return '';
    if (skillLevel(kit.learned, skill.id) > 0) return `, key ${kit.keys[slot]}`;
    return `, goes on key ${keysOf(kit.hero, [...kit.learned, skill.id])[slot]}`;
  }

  // Everything a skill does, and the button that learns it.
  function skillPanel(context, branch, learnable) {
    const { kit, canChooseHero, undecided } = context;
    const skill = canChooseHero ? learnable : skillAs(learnable, styleBranch(kit.hero, kit.learned));
    const level = skillLevel(kit.learned, skill.id);
    const before = levelBefore(context, skill);
    const slot = newSlotOf(skill);
    const version = versionOf(kit.learned, skill);
    const node = openPanel(branch.ultimate.color, skill.name, skillRing(skill, level, before), `${branch.name}${slot ? keyNote(context, skill, slot) : ''}`);
    if (version) node.querySelector('.skill-copy').append(element('b', '', version.name));
    const levels = levelMarks(element('span', 'skill-levels'), level, before, ['1', '2', '3']);
    levels.setAttribute('aria-hidden', 'true');
    node.append(levels);
    if (before > level) node.append(element('span', 'skill-last', `Your last run had level ${before}.`));
    node.append(skillWords(context, skill, level));
    const note = sleepNote(context, branch, skill);
    if (note) node.append(element('p', 'skill-sleep', note));
    const isAtFork = level === VERSION_LEVEL - 1;
    if (!version) node.append(versionList(context, skill, level, branch));
    if (canChooseHero) return node;
    const actions = element('div', 'skill-actions');
    const cost = nextCost(kit.learned, skill);
    if (cost !== null) {
      const reason = isAtFork ? blockOf(context, entryFor(skill.id, skill.versions[0])) : blockOf(context, skill.id);
      if (reason !== null) actions.append(element('em', '', reason === 'no-points' ? `Not enough points left. This costs ${countOf(cost)}.` : explain(reason, skill, branch)));
      else if (isAtFork) actions.append(element('span', '', `Either one costs ${countOf(cost)}.`));
      if (!isAtFork) {
        const learn = button('skill-learn', `skill-${skill.id}`, () => {
          refusal = explain(reason, skill, branch);
          if (reason === null) onLearn(skill.id);
          refresh();
        }, level === 0 ? 'Learn' : `Raise to level ${level + 1}`);
        learn.append(' ', element('span', '', countOf(cost)));
        learn.dataset.learn = skill.id;
        learn.setAttribute('aria-disabled', String(reason !== null));
        actions.append(learn);
      }
    }
    if (skillLevel(undecided, skill.id) > 0) actions.append(undoButton(skill));
    if (actions.childElementCount > 0) node.append(actions);
    return node;
  }

  function challengeNote({ challenge }) {
    const [label, meaning] = CHALLENGE[challenge];
    const node = element('p', 'hero-note');
    node.append(element('b', '', `${label}.`), ` ${meaning}`);
    return node;
  }

  // What key 1 does for a branch, and who fights at the hero's side.
  function stylePanel(context, branch) {
    const { kit, canChooseHero } = context;
    const chain = chainOf(context, branch);
    const isMine = !canChooseHero && styleBranch(kit.hero, kit.learned) === branch;
    const node = openPanel(branch.ultimate.color, branch.name, icon(chain.at(-1).icon), isMine ? 'How you fight now, key 1' : 'A way to fight, key 1');
    node.append(
      movesOf(chain, { named: true }),
      element('span', 'skill-text', styleText(heroes, branch, kit.level)),
      challengeNote(branch),
      element('p', 'hero-note', 'Key 1 fights this way while this branch has the most of your points.'),
    );
    const beasts = canChooseHero ? null : beastsOf(context);
    if (beasts) node.append(beasts);
    return node;
  }

  // --- a branch with animals to turn into -----------------------------------------

  // An animal the way it fights at the level the hero has.
  const kitOf = ({ kit }, { body }) => resolveKit(heroes, { heroId: kit.heroId, learned: [], animal: body, level: kit.level });

  // One animal: its head, its name, its key, and how much of it is paid.
  function formTile(context, form) {
    const { kit, canChooseHero } = context;
    const { body, cost } = form;
    const paid = skillLevel(kit.learned, body);
    const isMine = paid >= cost;
    const tile = opener('skill-tile', `form-${body}`);
    const ring = element('span', 'skill-ring has-key');
    ring.append(icon(body));
    tile.append(ring, element('strong', '', kit.hero.forms[body].name), element('kbd', '', form.key));
    if (canChooseHero) return tile;
    tile.classList.toggle('is-learned', isMine);
    tile.classList.toggle('is-waiting', !isMine && blockOf(context, body) !== null);
    tile.classList.toggle('is-calling', kit.learned.length === 0 && blockOf(context, body) === null);
    return tile;
  }

  function formRows(context, branch) {
    const list = element('ol', 'skill-rows');
    for (const form of branch.forms) {
      const line = element('li', 'skill-row');
      const paid = skillLevel(context.kit.learned, form.body);
      const before = formBefore(context.kit.hero, form);
      line.classList.toggle('is-shut', !context.canChooseHero && Boolean(before) && !hasForm(context.kit.learned, before));
      line.append(element('span', 'row-label', paid >= form.cost ? '' : paid > 0 ? `${paid} / ${countOf(form.cost)}` : countOf(form.cost)));
      const tiles = element('div', 'skill-tiles');
      tiles.append(formTile(context, form));
      line.append(tiles);
      list.append(line);
    }
    return list;
  }

  // The buttons that put points into it, and the one that takes the last out again. Only
  // an egg takes more than one at once.
  function formActions({ kit, undecided, pointsLeft, ...context }, form) {
    const { body, cost } = form;
    const { name } = kit.hero.forms[body];
    const paid = skillLevel(kit.learned, body);
    const reason = blockOf({ kit, pointsLeft, ...context }, body);
    const actions = element('div', 'skill-actions');
    const hurdle = reason === 'no-points' ? 'You have no points left.'
      : reason === 'other-egg' ? 'You raise another egg in this run.'
        : reason === 'needs-form' ? `Learn the ${kit.hero.forms[formBefore(kit.hero, form).body].name} first.` : null;
    if (paid < cost) {
      if (hurdle) actions.append(element('em', '', hurdle));
      const give = (id, points, text) => {
        const learn = button('skill-learn', id, () => {
          refusal = hurdle;
          if (reason === null) {
            onLearn(body, points);
            if (form.egg) eggNews = points === cost - paid ? 'hatched' : 'fed';
          }
          refresh();
        }, text);
        learn.append(' ', element('span', '', countOf(points)));
        learn.setAttribute('aria-disabled', String(reason !== null));
        return learn;
      };
      const learn = give(`skill-${body}`, 1, form.egg ? 'Feed the egg' : `Learn the ${name}`);
      learn.dataset.learn = body;
      actions.append(learn);
      const most = Math.min(pointsLeft, cost - paid);
      if (form.egg && reason === null && most > 1) {
        const all = give(`feast-${body}`, most, 'Feed everything');
        all.classList.add('is-quiet');
        actions.append(all);
      }
    }
    if (skillLevel(undecided, body) > 0) {
      const undo = button('skill-undo', `undo-${body}`, () => {
        refusal = null;
        eggNews = null;
        onTakeBack(body);
        refresh();
      }, 'Take the last point back');
      undo.dataset.undo = body;
      actions.append(undo);
    }
    return actions;
  }

  // The egg on its card: how full it is, what it gives, and what one more point adds.
  function eggCard({ kit, canChooseHero }, { body, key, cost, egg }) {
    const paid = canChooseHero ? 0 : skillLevel(kit.learned, body);
    const isHatched = paid >= cost;
    const node = element('div', 'egg-card');
    node.classList.toggle('is-fed', eggNews === 'fed');
    node.classList.toggle('is-hatched', isHatched);
    const shown = element('span', 'egg-shown');
    shown.innerHTML = eggPicture(body, paid / cost, { isBroken: isHatched });
    node.append(shown);
    if (isHatched) {
      shown.append(icon(body));
      node.append(element('strong', 'egg-count', 'It hatched!'), element('p', '', `Press ${key} to become a ${kit.hero.forms[body].name}.`));
      return node;
    }
    node.append(element('strong', 'egg-count', `${paid} / ${cost}`), element('p', '', `${morePoints(cost - paid)} until it hatches`));
    const gives = (points) => (egg.damagePct ? `${percent(egg.damagePct * points)} more damage` : `${percent(egg.armorPct * points)} less damage taken`);
    const facts = element('dl');
    const fact = (title, text) => facts.append(element('dt', '', title), element('dd', '', text));
    if (paid > 0) fact('The egg gives you now', gives(paid));
    if (paid + 1 < cost) fact(paid > 0 ? 'With one more point' : 'With the first point', gives(paid + 1));
    node.append(facts);
    return node;
  }

  // What one animal can do: three keys, and three things that need none.
  function formPanel(context, branch, form) {
    const { kit, canChooseHero } = context;
    const own = kitOf(context, form);
    const { key } = form;
    const node = openPanel(branch.ultimate.color, own.form.name, icon(form.body), `${branch.name}, key ${key}`);
    if (canChooseHero) node.append(challengeNote(branch));
    const isEgg = Boolean(form.egg) && !hasForm(kit.learned, form);
    if (isEgg && !canChooseHero) node.querySelector('.skill-heading').append(element('span', 'egg-points', `${countOf(context.pointsLeft)} free`));
    if (isEgg || (form.egg && eggNews === 'hatched')) node.append(eggCard(context, form));
    node.append(movesOf(own.chain, { named: true }), element('span', 'skill-text', own.abilities.attack.description));
    const list = giftsOf(own, form);
    if (list.childElementCount > 0) node.append(list);
    node.append(element('p', 'hero-note', `Press ${key} to change, and again to be yourself. It runs ${percent(form.speedPct)} faster than you. Animals grow stronger with your level, so they need no more points.${form.lasts ? ` You can fight as this one for ${form.lasts.seconds} seconds. They come back while you are somebody else, all of them in ${form.lasts.refill / 60} minutes. Change back early to keep what is left: once they run out, it rests for ${form.lasts.again} seconds.` : ''} It has a health of its own, and gets ${percent(kit.hero.animals.recoverPct)} of it back after every fight. Without any left you are human again, and it rests for ${kit.hero.animals.rest} seconds.`));
    if (isEgg) node.append(element('p', 'hero-note', 'What the egg gives counts in every body, and ends when it hatches. You can raise only one egg in a run.'));
    if (!canChooseHero) node.append(formActions(context, form));
    return node;
  }

  // Its own keys, and what it can do without one.
  function giftsOf(own, form) {
    const list = element('ul', 'hero-beasts');
    const row = (title, text, key) => {
      const item = element('li');
      const label = element('strong', '', title);
      if (key) label.append(' ', element('kbd', '', key));
      item.append(label, element('p', '', text));
      list.append(item);
    };
    for (const slot of ABILITY_SLOTS) if (form.abilities?.[slot]) row(own.abilities[slot].name, own.abilities[slot].description, SLOT_KEYS[slot]);
    for (const trait of form.traits ?? []) row(trait.name, traitText(trait));
    return list;
  }

  function ultimatePanel(context, branch) {
    const { kit } = context;
    const { ultimate } = branch;
    const { reason, note, isMine } = ultimateState(context, branch);
    const node = openPanel(ultimate.color, ultimate.name, icon(ultimate.icon), `${branch.name}, key ${SLOT_KEYS.ultimate}`);
    node.append(
      element('span', 'skill-text', ultimateText(heroes, ultimate, kit.level)),
      ...branch.great ? [giftsOf(kitOf(context, branch.great), branch.great), element('p', 'hero-note', `It runs ${percent(branch.great.speedPct)} faster than you.`)] : [],
      element('p', 'hero-note', isMine ? note : reason === null ? [note, lostGiant(context, branch)].filter(Boolean).join('. ') : ultimateHurdle(context, branch, reason)),
    );
    return node;
  }

  function keyPanel({ kit, signatureUnlocked }, slot) {
    const ability = kit.abilities[slot];
    const node = openPanel(ability.color, ability.name, icon(ability.icon), `Key ${kit.keys[slot]}`);
    node.append(element('span', 'skill-text', ability.description), ...abilityNotes(slot, slot === 'signature' && !signatureUnlocked));
    return node;
  }

  // Until something is clicked, the way the hero fights. Also sets `openedId`, so that
  // its button shows it.
  function panel(context) {
    const { kit } = context;
    const { tree: branches } = kit.hero;
    for (const branch of branches) {
      const skill = branch.skills.find(({ id }) => openedId === `tile-${id}`);
      if (skill) return skillPanel(context, branch, skill);
      if (openedId === `ultimate-${branch.ultimate.id}`) return ultimatePanel(context, branch);
      const form = branch.forms?.find(({ body }) => openedId === `form-${body}`);
      if (form) return formPanel(context, branch, form);
    }
    const slot = context.canChooseHero ? null : ABILITY_SLOTS.find((name) => openedId === `key-${name}` && kit.abilities[name]);
    if (slot) return keyPanel(context, slot);
    const branch = branches.find(({ name }) => openedId === `style-${name}`) ?? styleBranch(kit.hero, kit.learned) ?? branches[0];
    openedId = `style-${branch.name}`;
    return branch.forms ? formPanel(context, branch, branch.forms[0]) : stylePanel(context, branch);
  }

  function rowsOf(context, branch) {
    if (branch.forms) return formRows(context, branch);
    const { kit, canChooseHero } = context;
    const list = element('ol', 'skill-rows');
    ROW_POINTS.forEach((needed, row) => {
      if (!branch.skills.some((skill) => skill.row === row)) return;
      const line = element('li', 'skill-row');
      const missing = pointsToOpen(branch, kit.learned, row);
      const isShut = !canChooseHero && missing > 0;
      line.classList.toggle('is-shut', isShut);
      if (needed > 0) line.append(element('span', 'row-label', isShut ? `${morePoints(missing)} to open` : canChooseHero ? `Opens at ${needed} points` : ''));
      const tiles = element('div', 'skill-tiles');
      for (const skill of branch.skills) if (skill.row === row) tiles.append(skillTile(context, skill));
      line.append(tiles);
      list.append(line);
    });
    return list;
  }

  // How the skills of this hero work, for whoever has not chosen one yet.
  function treeWords(hero) {
    const start = `Kills give experience, and every level gives ${NUMBERS[heroes.pointsPerLevel] ?? heroes.pointsPerLevel} points to spend here.`;
    const rule = `At level ${ULTIMATE_LEVEL} a branch with ${pointsForUltimate(hero.tree[0])} points in it unlocks its ultimate, on key ${SLOT_KEYS.ultimate}.`;
    const end = 'You get one of the three, for the whole run. Each run starts fresh.';
    if (hero.tree.some(({ forms }) => forms)) {
      return `${start} They go into what you can do on two feet, or into animals to turn into as often as you like. Animals grow stronger with your level. The ancient ones hatch from an egg, which you feed with points. ${rule.replace('a branch', hero.tree[0].name)} A giant is the ultimate of the other two, and comes a level after the egg has hatched. ${end}`;
    }
    return `${start} The branch with the most of them decides how you fight with key 1. Every skill has ${NUMBERS[VERSION_LEVEL]} levels, and the last one is a choice of two. Points in a branch open its next row. ${rule} ${end}`;
  }

  function tree(context) {
    const { kit, canChooseHero } = context;
    const section = element('section', 'hero-tree-section');
    if (canChooseHero) {
      section.append(element('h3', '', `Skills for the ${kit.hero.name}`), element('p', 'hero-note', treeWords(kit.hero)));
    }
    const branches = element('div', 'hero-tree');
    // First, because it decides which button is the open one.
    const open = panel(context);
    for (const branch of kit.hero.tree) {
      const column = element('section', 'hero-branch');
      column.style.setProperty('--branch-color', branch.ultimate.color);
      column.style.setProperty('--branch-art', `url(${assetUrl(ultimatePicture(branch.ultimate))})`);
      const name = opener('hero-branch-name', `style-${branch.name}`);
      const label = element('em', 'hero-challenge', CHALLENGE[branch.challenge][0]);
      label.dataset.challenge = branch.challenge;
      name.append(label, element('strong', '', branch.name));
      if (!canChooseHero) {
        name.append(element('span', '', countOf(pointsIn(branch, kit.learned))));
        column.classList.toggle('is-leading', styleBranch(kit.hero, kit.learned) === branch);
      }
      name.append(movesOf(chainOf(context, branch)));
      const heading = element('h4');
      heading.append(name);
      column.append(heading, rowsOf(context, branch), ultimateNode(context, branch));
      branches.append(column);
    }
    branches.append(open);
    section.append(branches);
    return section;
  }

  function refresh({ focus = false, unlocks: asked = false } = {}) {
    if (focus) unlocks = asked;
    const context = getContext();
    const { kit } = context;
    const focusId = root.contains(document.activeElement) ? document.activeElement.dataset.focusId : null;
    const shell = element('div', 'hero-shell');
    shell.style.setProperty('--hero-color', kit.hero.color);
    let preferred = 'close';
    if (focus) {
      refusal = null;
      eggNews = null;
    }
    // Another way to fight may lead since the last time.
    if (focus && openedId?.startsWith('style-')) openedId = null;
    if (unlocks) {
      shell.classList.add('is-unlocking');
      shell.append(unlockHeader(context), ultimateCards(context));
    } else if (context.canChooseHero) {
      shell.append(
        header(context, 'Choose your hero', `New here? The ${starter.name} is a good start, with your points in ${heroes.firstPath}. You can change your mind until you enter the crypt.`),
        roster(context),
        details(context),
        tree(context),
      );
      preferred = `hero-${context.choice.heroId}`;
    } else {
      shell.classList.add('is-spending');
      // The header comes second, because the panel decides which key is the open one.
      const branches = tree(context);
      shell.append(runHeader(context), branches);
    }
    // A redraw should not move the reader or lose their place.
    const scrollTop = root.firstElementChild?.scrollTop ?? 0;
    root.replaceChildren(shell);
    shell.scrollTop = focus ? 0 : scrollTop;
    // Whoever took a level back can go on with the skill itself.
    const target = [focus ? preferred : focusId, focusId?.replace(/^(?:undo|feast)-/, 'skill-'), focusId?.replace(/^version-(.*)\..*$/, 'skill-$1'), focusId?.replace(/^(?:skill-|undo-|version-)([^.]*).*$/, 'tile-$1'), focusId?.replace(/^(?:skill|undo|feast)-/, 'form-')]
      .map((id) => root.querySelector(`[data-focus-id="${id}"]`)).find(Boolean);
    target?.focus({ preventScroll: true });
  }

  return { refresh };
}
