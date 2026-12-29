import { element } from './dom.js';
import { ABILITY_ICONS } from './hud-fx.js';
import {
  ABILITY_SLOTS, SLOT_KEYS, newSlotOf, skillText, styleText, ultimatePicture, ultimateText,
} from './game/heroes.js';
import {
  ROW_POINTS, ULTIMATE_LEVEL, ULTIMATE_POINTS, VERSION_LEVEL, basisOf, closedBy, entryFor, findUltimate, highestLevel, isAsleep, isMastered,
  learnBlock, nextCost, nextEntries, pointsIn, pointsToOpen, skillLevel, styleBranch, ultimateBlock, versionOf,
} from './game/skill-tree.js';

const countOf = (points) => `${points} ${points === 1 ? 'point' : 'points'}`;
const morePoints = (points) => `${points} more ${points === 1 ? 'point' : 'points'}`;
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
  node.src = src;
  node.alt = '';
  node.width = width;
  node.height = height;
  return node;
}

// Why the hero cannot learn `entry` now, or null when they can.
const blockOf = ({ kit, progress }, entry) => learnBlock(kit.hero, { learned: kit.learned, points: progress.points }, entry);

// One dot for every level a skill has, filled for the ones that are learned, and with
// a blue edge for those that the last run had.
function levelDots(level, highest, before = 0) {
  const node = element('span', 'skill-dots');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', `Level ${level} of ${highest}${before > level ? `, ${before} in the last run` : ''}`);
  for (let index = 0; index < highest; index += 1) node.append(element('i', index < level ? 'is-filled' : index < before ? 'is-last' : ''));
  return node;
}

// A sentence with every word that the other one does not have in bold, so the
// eye goes straight to what a level changes.
function withChanges(sentence, other) {
  const node = document.createDocumentFragment();
  const words = sentence.split(' ');
  const old = other.split(' ');
  const isSame = (word, before) => word.replace(/[.,]$/, '') === before.replace(/[.,]$/, '');
  // How many words two endings share in the same order, so that an "a" near the
  // front does not count for one near the end.
  const shared = Array.from({ length: words.length + 1 }, () => new Uint8Array(old.length + 1));
  for (let i = words.length - 1; i >= 0; i -= 1) {
    for (let j = old.length - 1; j >= 0; j -= 1) {
      shared[i][j] = isSame(words[i], old[j]) ? shared[i + 1][j + 1] + 1 : Math.max(shared[i + 1][j], shared[i][j + 1]);
    }
  }
  let at = 0;
  words.forEach((word, i) => {
    let match = at;
    while (match < old.length && shared[i][match + 1] === shared[i][match]) match += 1;
    const kept = match < old.length && isSame(word, old[match]);
    if (kept) at = match + 1;
    node.append(kept ? word : element('b', '', word), ' ');
  });
  return node;
}

// The hero screen has three states: choosing a hero in town, where the skill trees
// can only be read, spending skill points during a run, and the moment an ultimate
// is unlocked.
export function createHeroScreen({
  root, heroes, getContext, onChooseHero, onLearn, onTakeBack, onUnlock, onToggleDifficulty, onClose,
}) {
  // Why the last click did nothing. Any other change to the screen clears it.
  let refusal = null;
  let unlocks = false;
  // The skill of each branch in rows that is spelled out below them, by its branch.
  const opened = new Map();

  function header(context, name, intro) {
    const node = element('header', 'hero-header');
    const copy = element('div');
    copy.append(title(name), element('p', '', intro));
    if (!context.canChooseHero) copy.append(levelLine(context));
    const actions = element('div', 'hero-header-actions');
    if (context.canChooseHero) {
      const heroic = context.difficulty === 'heroic';
      const difficulty = button('hero-difficulty', 'difficulty', onToggleDifficulty, `Heroic Crypt: ${heroic ? 'on' : 'off'}`);
      setPressed(difficulty, 'is-heroic', heroic);
      difficulty.title = 'Foes have 75% more health, hit 50% harder, and give 50% more experience.';
      actions.append(difficulty);
    }
    actions.append(button('hero-close', 'close', onClose, context.canChooseHero || context.inTown ? 'Done' : 'Back to the fight'));
    node.append(copy, actions);
    return node;
  }

  function levelLine({ progress, pointsLeft }) {
    const node = element('div', 'hero-level');
    const { next } = progress;
    const note = element('strong', 'hero-points', refusal
      ?? (pointsLeft > 0 ? `${countOf(pointsLeft)} to spend` : 'No points to spend'));
    note.setAttribute('role', 'status');
    note.classList.toggle('is-refusal', refusal !== null);
    note.classList.toggle('is-empty', refusal === null && pointsLeft === 0);
    node.append(
      element('span', '', `Level ${progress.level}`),
      bar('hero-level-track', progress.share),
      element('span', '', next ? `${progress.experience} / ${next} experience` : 'Highest level'),
      note,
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

  function abilityRow(slot, ability, locked) {
    const row = element('li', 'hero-ability');
    row.style.setProperty('--ability-color', ability.color);
    row.classList.toggle('is-locked', locked);
    const copy = element('div');
    const name = element('strong', '', ability.name);
    name.append(' ', element('kbd', '', SLOT_KEYS[slot]));
    copy.append(name, element('p', '', ability.description));
    if (slot === 'signature') {
      copy.append(element('p', 'hero-note', locked ? 'Clear a room to earn this.' : 'Earned by clearing your first room each run.'));
    }
    if (slot === 'ultimate') copy.append(element('p', 'hero-note', 'Fighting fills it, and it stays full until you need it.'));
    row.append(icon(ability.icon), copy);
    return row;
  }

  function details(context) {
    const { kit, canChooseHero, signatureUnlocked } = context;
    const node = element('div', 'hero-details');
    const abilities = element('section');
    abilities.append(element('h3', '', 'Abilities'));
    const list = element('ul', 'hero-abilities');
    for (const slot of ABILITY_SLOTS) {
      if (kit.abilities[slot]) list.append(abilityRow(slot, kit.abilities[slot], slot === 'signature' && !signatureUnlocked));
    }
    abilities.append(list);
    node.append(abilities);

    const beasts = Object.values(kit.companions).filter(({ role }) => !['decoy', 'double'].includes(role));
    if (beasts.length === 0) return node;
    const side = element('section');
    const beastList = element('ul', 'hero-beasts');
    for (const beast of beasts) {
      const row = element('li');
      const joins = beast.from === 'start' ? 'With you from the start.'
        : beast.from === 'signature' ? `Joins when you use ${kit.abilities.signature.name}.` : '';
      row.append(element('strong', '', beast.name), element('p', '', `${beast.description} ${joins}`));
      beastList.append(row);
    }
    side.append(element('h3', '', 'Beasts'), beastList);
    node.classList.add('has-beasts');
    node.append(side);
    return node;
  }

  // What the level line says when a skill cannot be learned or raised.
  function explain(reason, skill, branch) {
    const { kit } = getContext();
    const level = skillLevel(kit.learned, skill.id);
    if (reason === 'needs-root') return `Raise ${branch.skills[0].name} to level ${skill.needs} first.`;
    if (reason === 'needs-row') return `Put ${morePoints(pointsToOpen(branch, kit.learned, skill.row))} into ${branch.name} first.`;
    if (reason === 'needs-skill') return `Learn ${basisNames(kit, skill)} first.`;
    if (reason === 'closed') return `You already have ${closedBy(kit.hero, kit.learned, skill).name}, and a hero can only have one of the two.`;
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
    if (ahead > highestLevel(skill) || (ahead === VERSION_LEVEL && !version)) return node;
    const next = element('span', 'skill-next');
    next.append(element('em', '', `Level ${ahead}`), ' ', withChanges(at(ahead), now));
    node.append(next);
    return node;
  }

  // --- the ultimate -------------------------------------------------------------

  const ultimateReason = ({ kit, progress }, { id }) => ultimateBlock(kit.hero, { ...kit, level: progress.level }, id);

  // What still stands between the hero and an ultimate.
  function ultimateHurdle({ kit }, branch, reason) {
    const missing = ULTIMATE_POINTS - pointsIn(branch, kit.learned);
    const more = `${morePoints(missing)} in ${branch.name}`;
    if (reason === 'needs-points') return `Needs ${more}.`;
    if (reason !== 'needs-level') return 'Not available this run.';
    return missing > 0 ? `Unlocks at level ${ULTIMATE_LEVEL}, with ${more}.` : `Unlocks at level ${ULTIMATE_LEVEL}.`;
  }

  // At the end of its branch: how far away it is, or what became of it.
  function ultimateNode(context, branch) {
    const { kit, canChooseHero } = context;
    const { ultimate } = branch;
    const reason = canChooseHero ? null : ultimateReason(context, ultimate);
    const isMine = kit.ultimateId === ultimate.id;
    const node = canChooseHero ? element('div', 'skill skill-ultimate') : button('skill skill-ultimate', `ultimate-${ultimate.id}`, () => {
      if (reason === null) {
        refusal = null;
        unlocks = true;
      } else refusal = isMine ? `${ultimate.name} is yours.` : ultimateHurdle(context, branch, reason);
      refresh();
    });
    node.style.setProperty('--ability-color', ultimate.color);
    const name = element('span', 'skill-name');
    name.append(element('strong', '', ultimate.name), element('kbd', '', `Key ${SLOT_KEYS.ultimate}`));
    const note = canChooseHero ? `Level ${ULTIMATE_LEVEL}`
      : isMine ? 'Unlocked'
        : reason === 'already-unlocked' ? 'Not available this run'
          : reason === null ? 'Ready to unlock'
            : `${Math.min(ULTIMATE_POINTS, pointsIn(branch, kit.learned))} / ${ULTIMATE_POINTS} points${reason === 'needs-level' ? `, level ${ULTIMATE_LEVEL}` : ''}`;
    name.append(element('em', reason === null || isMine ? '' : 'is-hurdle', note));
    const copy = element('span', 'skill-copy');
    copy.append(name, element('span', 'skill-text', ultimateText(heroes, ultimate, kit.level)));
    node.append(icon(ultimate.icon), copy);
    if (canChooseHero) return node;
    node.classList.toggle('is-ready', reason === null);
    node.classList.toggle('is-learned', isMine);
    node.classList.toggle('is-waiting', ['needs-level', 'needs-points'].includes(reason));
    node.classList.toggle('is-closed', reason === 'already-unlocked' && !isMine);
    node.setAttribute('aria-disabled', String(reason !== null));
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
        card.append(unlock);
      } else card.append(element('p', 'ultimate-hurdle', ultimateHurdle(context, branch, reason)));
      list.append(card);
    }
    return list;
  }

  function unlockHeader({ kit }) {
    const node = element('header', 'hero-header ultimate-header');
    const mine = findUltimate(kit.hero, kit.ultimateId);
    node.append(title('Ultimate unlocked'), element('p', '', mine
      ? `${mine.name} is yours for the rest of this run, on key ${SLOT_KEYS.ultimate}. Its bar is already full.`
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
    node.append(element('em', '', isTime ? 'Pick one. The other is gone for this run.' : `At level ${VERSION_LEVEL}, one of these:`));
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
      option.append(
        element('strong', '', version.name),
        element('span', '', skillText(heroes, kit.hero, skill, { level: VERSION_LEVEL, version, heroLevel: kit.level })),
      );
      node.append(option);
    }
    return node;
  }

  // What still stands between the hero and a skill, in a few words.
  function hurdleOf({ kit }, skill, [root], reason) {
    if (reason === 'closed') return 'Closed for this run';
    const missing = [];
    if (skillLevel(kit.learned, root.id) < (skill.needs ?? 0)) missing.push(`${root.name} ${skill.needs}`);
    if (skill.improves && skillLevel(kit.learned, skill.improves) === 0) missing.push(basisNames(kit, skill));
    return missing.join(' and ');
  }

  function skillNode(context, branch, skill) {
    const { kit, canChooseHero, undecided, lastRun } = context;
    const level = skillLevel(kit.learned, skill.id);
    const reasons = nextEntries(kit.learned, skill).map((entry) => blockOf(context, entry));
    const isReady = reasons.includes(null);
    const node = canChooseHero ? element('div', 'skill') : button('skill', `skill-${skill.id}`, () => {
      refusal = null;
      const reason = blockOf(context, skill.id);
      if (reason === null) onLearn(skill.id);
      else refusal = explain(reason, skill, branch);
      refresh();
    });
    node.dataset.skill = skill.id;
    const slot = newSlotOf(skill);
    if (slot) node.style.setProperty('--ability-color', skill.levels[0].abilities[slot].color);

    const version = versionOf(kit.learned, skill);
    const name = element('span', 'skill-name');
    name.append(element('strong', '', skill.name));
    if (version) name.append(element('b', '', version.name));
    if (slot) name.append(element('kbd', '', `Key ${SLOT_KEYS[slot]}`));
    name.append(levelDots(level, highestLevel(skill)));
    const hurdle = level === 0 && hurdleOf(context, skill, branch.skills, reasons[0]);
    const cost = nextCost(kit.learned, skill);
    if (hurdle) name.append(element('em', 'is-hurdle', hurdle));
    else if (cost > 1) name.append(element('em', '', countOf(cost)));
    const before = skillLevel(lastRun[context.choice.heroId] ?? [], skill.id);
    if (before > level) name.append(element('em', 'is-last', `Last run: level ${before}`));

    const copy = element('span', 'skill-copy');
    copy.append(name, skillWords(context, skill, level));
    node.append(icon(skill.icon), copy);

    const row = document.createDocumentFragment();
    row.append(node);
    if (canChooseHero || level > 0) row.append(versionList(context, skill, level, branch));
    if (canChooseHero) return row;
    if (level > 0) node.classList.add('is-learned');
    if (isMastered(kit.learned, skill)) node.classList.add('is-mastered');
    if (isReady) node.classList.add('is-ready');
    else if (level === 0) node.classList.add('is-waiting');
    if (reasons[0] === 'closed') node.classList.add('is-closed');
    node.setAttribute('aria-disabled', String(!isReady));
    if (skillLevel(undecided, skill.id) > 0) row.append(undoButton(skill));
    return row;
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

  // --- a branch with its own way to fight ---------------------------------------

  // Whatever key 1 does in turn, as pictures, and in words below them.
  function styleNode({ kit }, branch) {
    const node = element('div', 'style-words');
    const moves = element('span', 'style-moves');
    moves.setAttribute('aria-hidden', 'true');
    // The hero may have made the chain longer already.
    const mine = kit.style?.moves === undefined || styleBranch(kit.hero, kit.learned) !== branch ? null : kit.chain;
    for (const { icon: name } of mine ?? Object.values(branch.style.moves)) moves.append(icon(name));
    node.append(element('kbd', '', 'Key 1'), moves, element('p', '', styleText(heroes, branch, kit.level)));
    return node;
  }

  // One skill, small. A click shows all of it below.
  function skillTile(context, branch, skill, isOpen) {
    const { kit, canChooseHero, choice, lastRun } = context;
    const level = skillLevel(kit.learned, skill.id);
    const isReady = !canChooseHero && nextEntries(kit.learned, skill).some((entry) => blockOf(context, entry) === null);
    const tile = button('skill-tile', `tile-${skill.id}`, () => {
      refusal = null;
      opened.set(branch.name, skill.id);
      refresh();
      // The tiles above may fill a small window.
      root.querySelector(`.skill-panel[data-skill="${skill.id}"]`).scrollIntoView({ block: 'nearest' });
    });
    tile.dataset.tile = skill.id;
    const before = skillLevel(lastRun[choice.heroId] ?? [], skill.id);
    tile.append(icon(skill.icon), element('strong', '', skill.name), levelDots(level, highestLevel(skill), before));
    const slot = newSlotOf(skill);
    if (slot) tile.append(element('kbd', '', SLOT_KEYS[slot]));
    setPressed(tile, 'is-open', isOpen);
    if (canChooseHero) return tile;
    tile.classList.toggle('is-learned', level > 0);
    tile.classList.toggle('is-mastered', isMastered(kit.learned, skill));
    tile.classList.toggle('is-ready', isReady);
    tile.classList.toggle('is-waiting', level === 0 && !isReady);
    tile.classList.toggle('is-asleep', level > 0 && isAsleep(kit.hero, kit.learned, skill));
    return tile;
  }

  // What a skill does only for its own way to fight, once another one leads.
  function sleepNote({ kit }, branch, skill) {
    const leading = styleBranch(kit.hero, kit.learned);
    if (!leading || leading === branch || !isAsleep(kit.hero, kit.learned, skill)) return null;
    const others = kit.hero.tree.flatMap(({ skills }) => skills).filter(({ id }) => skill.onlyWith.includes(id)).map(({ name }) => name);
    return `Does nothing while more of your points are in ${leading.name}${others.length > 0 ? `, unless you learn ${others.join(' or ')}` : ''}.`;
  }

  // The skill that was clicked: everything it does, and the button that learns it.
  function skillPanel(context, branch, skill) {
    const { kit, canChooseHero, undecided, lastRun } = context;
    const level = skillLevel(kit.learned, skill.id);
    const node = element('div', 'skill-panel');
    node.dataset.skill = skill.id;
    const name = element('span', 'skill-name');
    name.append(element('strong', '', skill.name));
    const version = versionOf(kit.learned, skill);
    if (version) name.append(element('b', '', version.name));
    const slot = newSlotOf(skill);
    if (slot) name.append(element('kbd', '', `Key ${SLOT_KEYS[slot]}`));
    const before = skillLevel(lastRun[context.choice.heroId] ?? [], skill.id);
    if (before > level) name.append(element('em', 'is-last', `Last run: level ${before}`));
    node.append(name, skillWords(context, skill, level));
    const note = sleepNote(context, branch, skill);
    if (note) node.append(element('p', 'skill-sleep', note));
    const isAtFork = level === VERSION_LEVEL - 1;
    if (canChooseHero || isAtFork || !version) node.append(versionList(context, skill, level, branch));
    if (canChooseHero) return node;
    const actions = element('div', 'skill-actions');
    const cost = nextCost(kit.learned, skill);
    if (cost !== null && !isAtFork) {
      const reason = blockOf(context, skill.id);
      const learn = button('skill-learn', `skill-${skill.id}`, () => {
        refusal = explain(reason, skill, branch);
        if (reason === null) onLearn(skill.id);
        refresh();
      }, `${level === 0 ? 'Learn' : `Raise to level ${level + 1}`} for ${countOf(cost)}`);
      learn.dataset.learn = skill.id;
      learn.setAttribute('aria-disabled', String(reason !== null));
      actions.append(learn);
      if (reason !== null) actions.append(element('em', '', reason === 'no-points' ? 'Not enough points left.' : explain(reason, skill, branch)));
    }
    if (skillLevel(undecided, skill.id) > 0) actions.append(undoButton(skill));
    node.append(actions);
    return node;
  }

  function rowsOf(context, branch) {
    const { kit, canChooseHero } = context;
    const { skills } = branch;
    const wanted = skills.find(({ id }) => id === opened.get(branch.name)) ?? skills[0];
    const list = element('ol', 'skill-rows');
    ROW_POINTS.forEach((needed, row) => {
      const line = element('li', 'skill-row');
      const missing = pointsToOpen(branch, kit.learned, row);
      const isShut = !canChooseHero && missing > 0;
      line.classList.toggle('is-shut', isShut);
      if (needed > 0) line.append(element('span', 'row-label', isShut ? `${morePoints(missing)} to open` : canChooseHero ? `Opens at ${needed} points` : 'Open'));
      const tiles = element('div', 'skill-tiles');
      for (const skill of skills) if (skill.row === row) tiles.append(skillTile(context, branch, skill, skill === wanted));
      line.append(tiles);
      list.append(line);
    });
    const node = document.createDocumentFragment();
    node.append(styleNode(context, branch), list, skillPanel(context, branch, wanted));
    return node;
  }

  // The first skill opens all the others, so each of them hangs from it.
  function treeOf(context, branch) {
    const { kit } = context;
    const { skills } = branch;
    const list = element('ol');
    skills.forEach((skill, index) => {
      const isTaken = ({ id }) => skillLevel(kit.learned, id) > 0;
      const row = element('li', index === 0 ? 'is-first' : 'is-side');
      row.classList.toggle('is-taken', isTaken(skill));
      row.classList.toggle('is-passed', skills.slice(index + 1).some(isTaken));
      row.append(skillNode(context, branch, skill));
      list.append(row);
    });
    return list;
  }

  // How the skills of this hero work, for whoever has not chosen one yet.
  function treeWords({ hero }) {
    const start = `Kills give experience, and every level gives ${NUMBERS[heroes.pointsPerLevel] ?? heroes.pointsPerLevel} points to spend here.`;
    const levels = NUMBERS[highestLevel(hero.tree[0].skills[0])];
    const end = `At level ${ULTIMATE_LEVEL} a branch with ${ULTIMATE_POINTS} points in it unlocks its ultimate, on key ${SLOT_KEYS.ultimate}. You get one of the three, for the whole run. Each run starts fresh.`;
    return hero.tree.some(({ style }) => style)
      ? `${start} The branch with the most of them decides how you fight with key 1. Every skill has ${levels} levels, and the last one is a choice of two. Points in a branch open its next row. ${end}`
      : `${start} Every skill has ${levels} levels, and at level ${VERSION_LEVEL} you pick which of two things it becomes. Raising the first skill of a branch opens the others, and you may skip any of them. ${end}`;
  }

  function tree(context) {
    const { kit, canChooseHero } = context;
    const section = element('section', 'hero-tree-section');
    if (canChooseHero) {
      section.append(element('h3', '', `Skills for the ${kit.hero.name}`), element('p', 'hero-note', treeWords(kit)));
    }
    const branches = element('div', 'hero-tree');
    for (const branch of kit.hero.tree) {
      const { name, skills } = branch;
      const column = element('section', 'hero-branch');
      const heading = element('h4', '', name);
      if (!canChooseHero) {
        const learned = skills.reduce((sum, { id }) => sum + skillLevel(kit.learned, id), 0);
        const all = skills.reduce((sum, skill) => sum + highestLevel(skill), 0);
        heading.append(element('span', '', branch.style ? countOf(pointsIn(branch, kit.learned)) : `${learned} / ${all} levels`));
        column.classList.toggle('is-leading', styleBranch(kit.hero, kit.learned) === branch);
      }
      const last = element('div', 'is-end');
      last.append(ultimateNode(context, branch));
      column.append(heading, branch.style ? rowsOf(context, branch) : treeOf(context, branch), last);
      branches.append(column);
    }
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
    if (focus) refusal = null;
    if (unlocks) {
      shell.classList.add('is-unlocking');
      shell.append(unlockHeader(context), ultimateCards(context));
    } else if (context.canChooseHero) {
      shell.append(
        header(context, 'Choose your hero', 'You can change your mind until you enter the crypt.'),
        roster(context),
        details(context),
        tree(context),
      );
      preferred = `hero-${context.choice.heroId}`;
    } else {
      shell.append(header(context, kit.hero.name, context.canThinkAgain ? 'You are home, so you can take back any level and spend its points again.' : kit.hero.tagline), tree(context), details(context));
      const next = kit.hero.tree.filter(({ style }) => !style).flatMap(({ skills }) => skills)
        .flatMap((skill) => nextEntries(kit.learned, skill))
        .find((entry) => blockOf(context, entry) === null);
      if (next) preferred = `${next.includes('.') ? 'version' : 'skill'}-${next}`;
    }
    // A redraw should not move the reader or lose their place.
    const scrollTop = root.firstElementChild?.scrollTop ?? 0;
    root.replaceChildren(shell);
    shell.scrollTop = focus ? 0 : scrollTop;
    // Whoever took a level back can go on with the skill itself.
    const target = [focus ? preferred : focusId, focusId?.replace('undo-', 'skill-'), focusId?.replace(/^version-(.*)\..*$/, 'skill-$1'), focusId?.replace(/^(?:skill-|undo-|version-)([^.]*).*$/, 'tile-$1')]
      .map((id) => root.querySelector(`[data-focus-id="${id}"]`)).find(Boolean);
    target?.focus({ preventScroll: true });
  }

  return { refresh };
}
