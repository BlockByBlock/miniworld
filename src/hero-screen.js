import { ABILITY_ICONS } from './hud-fx.js';
import {
  ABILITY_SLOTS, SLOT_KEYS, newSlotOf, skillText, ultimatePicture, ultimateText,
} from './game/heroes.js';
import {
  SKILL_LEVELS, ULTIMATE_LEVEL, ULTIMATE_POINTS, VERSION_LEVEL, closedBy, entryFor, findUltimate, isMastered, learnBlock, nextCost, nextEntries,
  pointsIn, skillLevel, ultimateBlock, versionOf,
} from './game/skill-tree.js';

const countOf = (points) => `${points} ${points === 1 ? 'point' : 'points'}`;
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five'];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className, id, onClick) {
  const node = element('button', className);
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

// One dot for every level a skill has, filled for the ones that are learned.
function levelDots(level, highest) {
  const node = element('span', 'skill-dots');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', `Level ${level} of ${highest}`);
  for (let index = 0; index < highest; index += 1) node.append(element('i', index < level ? 'is-filled' : ''));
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

  function header(context, title, intro) {
    const node = element('header', 'hero-header');
    const copy = element('div');
    const heading = element('h2', '', title);
    heading.id = 'hero-screen-title';
    copy.append(heading, element('p', '', intro));
    if (!context.canChooseHero) copy.append(levelLine(context));
    const actions = element('div', 'hero-header-actions');
    if (context.canChooseHero) {
      const heroic = context.difficulty === 'heroic';
      const difficulty = button('hero-difficulty', 'difficulty', onToggleDifficulty);
      difficulty.textContent = `Heroic Crypt: ${heroic ? 'on' : 'off'}`;
      difficulty.classList.toggle('is-heroic', heroic);
      difficulty.setAttribute('aria-pressed', String(heroic));
      difficulty.title = 'Foes have 75% more health, hit 50% harder, and give 50% more experience.';
      actions.append(difficulty);
    }
    const close = button('hero-close', 'close', onClose);
    close.textContent = context.canChooseHero || context.inTown ? 'Done' : 'Back to the fight';
    actions.append(close);
    node.append(copy, actions);
    return node;
  }

  function levelLine({ progress, pointsLeft }) {
    const node = element('div', 'hero-level');
    const track = element('span', 'hero-level-track');
    const fill = element('i');
    fill.style.width = `${progress.share * 100}%`;
    track.append(fill);
    const { next } = progress;
    const note = element('strong', 'hero-points', refusal
      ?? (pointsLeft > 0 ? `${countOf(pointsLeft)} to spend` : 'No points to spend'));
    note.setAttribute('role', 'status');
    note.classList.toggle('is-refusal', refusal !== null);
    note.classList.toggle('is-empty', refusal === null && pointsLeft === 0);
    node.append(
      element('span', '', `Level ${progress.level}`),
      track,
      element('span', '', next ? `${progress.experience} / ${next} experience` : 'Highest level'),
      note,
    );
    return node;
  }

  // Next to the others, so nobody has to know what a number of it is worth.
  function vitalityBar({ maxHp }) {
    const most = Math.max(...Object.values(heroes.roster).map((hero) => hero.maxHp));
    const node = element('span', 'hero-vitality');
    const track = element('span', 'hero-vitality-track');
    const fill = element('i');
    fill.style.width = `${(maxHp / most) * 100}%`;
    track.append(fill);
    node.append(element('span', '', 'Vitality'), track, element('b', '', maxHp));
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
      card.classList.toggle('is-chosen', chosen);
      card.setAttribute('aria-pressed', String(chosen));
      const portrait = element('img');
      portrait.src = hero.portrait;
      portrait.alt = '';
      portrait.width = 525;
      portrait.height = 570;
      const copy = element('span', 'hero-card-copy');
      copy.append(element('strong', '', hero.name), element('span', '', hero.tagline), vitalityBar(hero));
      card.append(portrait, copy);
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
  function explain(reason, skill, root) {
    const { kit } = getContext();
    const level = skillLevel(kit.learned, skill.id);
    if (reason === 'needs-root') return `Raise ${root.name} to level ${skill.needs} first.`;
    if (reason === 'needs-skill') return `Learn ${skillNamed(kit, skill.improves)} first.`;
    if (reason === 'closed') return `You already have ${closedBy(kit.hero, kit.learned, skill).name}, and a hero can only have one of the two.`;
    if (reason === 'needs-version') return `${skill.name} becomes one of two things now. Pick one of them.`;
    if (reason === 'highest-level') return `${skill.name} is at its highest level.`;
    if (reason === 'no-points') return `${level > 0 ? `The next level of ${skill.name}` : skill.name} costs ${countOf(nextCost(kit.learned, skill))}.`;
    return null;
  }

  const skillNamed = ({ hero }, id) => hero.tree.flatMap(({ skills }) => skills).find((skill) => skill.id === id).name;

  // What the skill does now, and below it what the next level changes.
  function skillWords({ kit }, skill, level) {
    const version = versionOf(kit.learned, skill);
    const at = (reached) => skillText(heroes, kit.hero, skill, { level: reached, version, heroLevel: kit.level });
    const now = at(Math.max(1, level));
    const node = document.createDocumentFragment();
    node.append(element('span', 'skill-text', now));
    const ahead = Math.max(1, level) + 1;
    if (ahead > SKILL_LEVELS || (ahead === VERSION_LEVEL && !version)) return node;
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
    if (reason === 'needs-points') return `Needs ${missing} more ${missing === 1 ? 'point' : 'points'} in ${branch.name}.`;
    if (reason !== 'needs-level') return 'Not available this run.';
    return missing > 0 ? `Unlocks at level ${ULTIMATE_LEVEL}, with ${missing} more ${missing === 1 ? 'point' : 'points'} in ${branch.name}.` : `Unlocks at level ${ULTIMATE_LEVEL}.`;
  }

  // At the end of its branch: how far away it is, or what became of it.
  function ultimateNode(context, branch) {
    const { kit, canChooseHero } = context;
    const { ultimate } = branch;
    const reason = canChooseHero ? null : ultimateReason(context, ultimate);
    const isMine = kit.ultimateId === ultimate.id;
    const node = canChooseHero ? element('div', 'skill skill-ultimate') : button('skill skill-ultimate', `ultimate-${ultimate.id}`, () => {
      refusal = isMine ? `${ultimate.name} is yours.` : ultimateHurdle(context, branch, reason);
      if (reason === null) {
        refusal = null;
        unlocks = true;
      }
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
      const picture = element('img');
      picture.src = ultimatePicture(ultimate);
      picture.alt = '';
      picture.width = 640;
      picture.height = 360;
      const copy = element('div', 'ultimate-copy');
      copy.append(
        element('em', '', branch.name),
        element('strong', '', ultimate.name),
        element('span', '', ultimateText(heroes, ultimate, kit.level)),
      );
      card.append(picture, copy);
      if (isMine) {
        const go = button('ultimate-go', 'close', onClose);
        go.textContent = inTown ? 'Done' : 'Let it loose';
        card.append(go);
      } else if (reason === null) {
        const unlock = button('ultimate-go', `unlock-${ultimate.id}`, () => {
          onUnlock(ultimate.id);
          refresh();
          root.querySelector('.ultimate-go')?.focus({ preventScroll: true });
        });
        unlock.dataset.unlock = ultimate.id;
        unlock.textContent = `Unlock ${ultimate.name}`;
        card.append(unlock);
      } else card.append(element('p', 'ultimate-hurdle', ultimateHurdle(context, branch, reason)));
      list.append(card);
    }
    return list;
  }

  function unlockHeader({ kit }) {
    const node = element('header', 'hero-header ultimate-header');
    const heading = element('h2', '', 'Ultimate unlocked');
    heading.id = 'hero-screen-title';
    const mine = findUltimate(kit.hero, kit.ultimateId);
    node.append(heading, element('p', '', mine
      ? `${mine.name} is yours for the rest of this run, on key ${SLOT_KEYS.ultimate}. Its bar is already full.`
      : 'More than one of your branches is strong enough. Unlock one, and the others go dark for the rest of this run.'));
    if (!mine) {
      const later = button('hero-close', 'close', onClose);
      later.textContent = 'Later';
      node.append(later);
    }
    return node;
  }

  // The two things a skill can become. They are buttons once it is time to pick.
  function versionList({ kit, canChooseHero, progress }, skill, level) {
    if (versionOf(kit.learned, skill)) return '';
    const isTime = !canChooseHero && level === VERSION_LEVEL - 1;
    const node = element('div', 'skill-versions');
    node.classList.toggle('is-time', isTime);
    node.append(element('em', '', isTime ? 'Pick one. The other is gone for this run.' : `At level ${VERSION_LEVEL}, one of these:`));
    for (const version of skill.versions) {
      const entry = entryFor(skill.id, version);
      const reason = learnBlock(kit.hero, { learned: kit.learned, points: progress.points }, entry);
      const option = isTime ? button('skill-version', `version-${entry}`, () => {
        refusal = null;
        if (reason === null) onLearn(entry);
        else refusal = explain(reason, skill);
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
  function hurdleOf({ kit }, skill, root, reason) {
    if (reason === 'needs-root') return `${root.name} ${skill.needs}`;
    if (reason === 'needs-skill') return `Needs ${skillNamed(kit, skill.improves)}`;
    return reason === 'closed' ? 'Closed for this run' : null;
  }

  function skillNode(context, [root], skill) {
    const { kit, canChooseHero, progress, undecided, lastRun } = context;
    const level = skillLevel(kit.learned, skill.id);
    const reasons = nextEntries(kit.learned, skill)
      .map((entry) => learnBlock(kit.hero, { learned: kit.learned, points: progress.points }, entry));
    const isReady = reasons.includes(null);
    const node = canChooseHero ? element('div', 'skill') : button('skill', `skill-${skill.id}`, () => {
      refusal = null;
      const reason = learnBlock(kit.hero, { learned: kit.learned, points: progress.points }, skill.id);
      if (reason === null) onLearn(skill.id);
      else refusal = explain(reason, skill, root);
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
    name.append(levelDots(level, SKILL_LEVELS));
    const hurdle = level === 0 && !canChooseHero ? hurdleOf(context, skill, root, reasons[0]) : null;
    const cost = nextCost(kit.learned, skill);
    if (hurdle) name.append(element('em', 'is-hurdle', hurdle));
    else if (canChooseHero && skill.needs) name.append(element('em', 'is-hurdle', `${root.name} ${skill.needs}`));
    else if (cost > 1) name.append(element('em', '', countOf(cost)));
    const before = skillLevel(lastRun[context.choice.heroId] ?? [], skill.id);
    if (before > level) name.append(element('em', 'is-last', `Last run: level ${before}`));

    const copy = element('span', 'skill-copy');
    copy.append(name, skillWords(context, skill, level));
    node.append(icon(skill.icon), copy);

    const row = document.createDocumentFragment();
    row.append(node);
    if (canChooseHero || level > 0) row.append(versionList(context, skill, level));
    if (canChooseHero) return row;
    if (level > 0) node.classList.add('is-learned');
    if (isMastered(kit.learned, skill)) node.classList.add('is-mastered');
    if (isReady) node.classList.add('is-ready');
    else if (level === 0) node.classList.add('is-waiting');
    if (reasons[0] === 'closed') node.classList.add('is-closed');
    node.setAttribute('aria-disabled', String(!isReady));
    if (skillLevel(undecided, skill.id) === 0) return row;
    const undo = button('skill-undo', `undo-${skill.id}`, () => {
      refusal = null;
      onTakeBack(skill.id);
      refresh();
    });
    undo.dataset.undo = skill.id;
    undo.textContent = 'Take back the last level';
    undo.setAttribute('aria-label', `Take back the last level of ${skill.name}`);
    row.append(undo);
    return row;
  }

  function tree(context) {
    const { kit, canChooseHero } = context;
    const section = element('section', 'hero-tree-section');
    if (canChooseHero) {
      section.append(
        element('h3', '', `Skills for the ${kit.hero.name}`),
        element('p', 'hero-note', `Kills give experience, and every level gives ${NUMBERS[heroes.pointsPerLevel] ?? heroes.pointsPerLevel} points to spend here. Every skill has ${NUMBERS[SKILL_LEVELS]} levels, and at level ${VERSION_LEVEL} you pick which of two things it becomes. Raising the first skill of a branch opens the ones below it. At level ${ULTIMATE_LEVEL} a branch with ${ULTIMATE_POINTS} points in it unlocks its ultimate, on key ${SLOT_KEYS.ultimate}. You get one of the three, for the whole run. Each run starts fresh.`),
      );
    }
    const branches = element('div', 'hero-tree');
    for (const branch of kit.hero.tree) {
      const { name, skills } = branch;
      const column = element('section', 'hero-branch');
      const heading = element('h4', '', name);
      if (!canChooseHero) {
        const learned = skills.reduce((sum, { id }) => sum + skillLevel(kit.learned, id), 0);
        heading.append(element('span', '', `${learned} / ${skills.length * SKILL_LEVELS} levels`));
      }
      const list = element('ol');
      skills.forEach((skill, depth) => {
        const row = element('li');
        row.classList.toggle('is-linked', skills.slice(depth + 1).some(({ id }) => skillLevel(kit.learned, id) > 0));
        row.append(skillNode(context, skills, skill));
        list.append(row);
      });
      const last = element('li');
      last.append(ultimateNode(context, branch));
      list.append(last);
      column.append(heading, list);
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
      const next = kit.hero.tree.flatMap(({ skills }) => skills)
        .flatMap((skill) => nextEntries(kit.learned, skill))
        .find((entry) => learnBlock(kit.hero, { learned: kit.learned, points: context.progress.points }, entry) === null);
      if (next) preferred = `${next.includes('.') ? 'version' : 'skill'}-${next}`;
    }
    // A redraw should not move the reader or lose their place.
    const scrollTop = root.firstElementChild?.scrollTop ?? 0;
    root.replaceChildren(shell);
    shell.scrollTop = focus ? 0 : scrollTop;
    // Whoever took a level back can go on with the skill itself.
    const target = [focus ? preferred : focusId, focusId?.replace('undo-', 'skill-'), focusId?.replace(/^version-(.*)\..*$/, 'skill-$1')]
      .map((id) => root.querySelector(`[data-focus-id="${id}"]`)).find(Boolean);
    target?.focus({ preventScroll: true });
  }

  return { refresh };
}
