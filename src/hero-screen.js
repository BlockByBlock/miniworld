import { ABILITY_ICONS } from './hud-fx.js';
import { ABILITY_SLOTS, SLOT_KEYS } from './game/heroes.js';
import { learnBlock } from './game/skill-tree.js';

const countOf = (points) => `${points} ${points === 1 ? 'point' : 'points'}`;
// The new ability a skill brings, if it brings one.
const newSlotOf = ({ effect }) => ABILITY_SLOTS.find((slot) => effect.abilities?.[slot]?.kind) ?? null;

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

// The hero screen has two states: choosing a hero in town, where the skill trees
// can only be read, and spending skill points during a run.
export function createHeroScreen({
  root, heroes, getContext, onChooseHero, onLearn, onTakeBack, onToggleDifficulty, onClose,
}) {
  // Why the last click did nothing. Any other change to the screen clears it.
  let refusal = null;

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
    close.textContent = context.canChooseHero ? 'Done' : 'Back to the crypt';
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
    const next = heroes.levels[progress.points];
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
      copy.append(element('strong', '', hero.name), element('span', '', hero.tagline));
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
    row.append(icon(ability.icon), copy);
    return row;
  }

  // Shown only for a hero with more than one key 6 ability to choose from.
  function pathPicker({ kit, choice }) {
    const group = element('div', 'hero-paths');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Key 6 spell');
    for (const signature of kit.hero.signatures) {
      const chosen = signature.id === choice.signatureId;
      const option = button('hero-path', `path-${signature.id}`, () => {
        onChooseHero(choice.heroId, { signatureId: signature.id });
        refresh();
      });
      option.style.setProperty('--ability-color', signature.color);
      option.dataset.signature = signature.id;
      option.classList.toggle('is-chosen', chosen);
      option.setAttribute('aria-pressed', String(chosen));
      option.append(icon(signature.icon), element('span', '', `${signature.path}: ${signature.name}`));
      group.append(option);
    }
    return group;
  }

  function details(context) {
    const { kit, canChooseHero, signatureUnlocked } = context;
    const node = element('div', 'hero-details');
    const abilities = element('section');
    abilities.append(element('h3', '', 'Abilities'));
    if (canChooseHero && kit.hero.signatures.length > 1) abilities.append(pathPicker(context));
    const list = element('ul', 'hero-abilities');
    for (const slot of ABILITY_SLOTS) {
      if (kit.abilities[slot]) list.append(abilityRow(slot, kit.abilities[slot], slot === 'signature' && !signatureUnlocked));
    }
    abilities.append(list);
    node.append(abilities);

    const beasts = Object.values(kit.companions).filter(({ role }) => role !== 'decoy');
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

  // What the level line says when a skill cannot be learned.
  function explain(reason, skill, previous) {
    if (reason === 'needs-previous') return `Learn ${previous.name} first.`;
    if (reason === 'no-points') return `${skill.name} costs ${countOf(skill.cost ?? 1)}.`;
    return null;
  }

  function skillNode(context, skills, depth) {
    const { kit, canChooseHero, progress, undecided, lastRun } = context;
    const skill = skills[depth];
    const learned = kit.learned.includes(skill.id);
    const reason = learnBlock(kit.hero, { learned: kit.learned, points: progress.points }, skill.id);
    const node = canChooseHero ? element('div', 'skill') : button('skill', `skill-${skill.id}`, () => {
      refusal = null;
      if (undecided.has(skill.id)) onTakeBack(skill.id);
      else if (reason === null) onLearn(skill.id);
      else refusal = explain(reason, skill, skills[depth - 1]);
      refresh();
    });
    node.dataset.skill = skill.id;
    const slot = newSlotOf(skill);
    if (slot) node.style.setProperty('--ability-color', skill.effect.abilities[slot].color);

    const name = element('span', 'skill-name');
    name.append(element('strong', '', skill.name));
    if (slot) name.append(element('kbd', '', `Key ${SLOT_KEYS[slot]}`));
    if ((skill.cost ?? 1) > 1) name.append(element('em', '', countOf(skill.cost)));
    if (!learned && lastRun[context.choice.heroId]?.includes(skill.id)) name.append(element('em', 'is-last', 'Last run'));

    const copy = element('span', 'skill-copy');
    copy.append(name, element('span', 'skill-text', skill.description));
    if (undecided.has(skill.id)) copy.append(element('span', 'skill-undo', 'New. Click to take it back.'));
    node.append(icon(skill.icon), copy);

    if (canChooseHero) return node;
    node.classList.add(learned ? 'is-learned' : reason === null ? 'is-ready' : 'is-waiting');
    node.setAttribute('aria-pressed', String(learned));
    node.setAttribute('aria-disabled', String(reason !== null && !undecided.has(skill.id)));
    return node;
  }

  function tree(context) {
    const { kit, canChooseHero } = context;
    const section = element('section', 'hero-tree-section');
    if (canChooseHero) {
      section.append(
        element('h3', '', `Skills for the ${kit.hero.name}`),
        element('p', 'hero-note', 'Every kill in the crypt gives experience, and every level a point to spend here. Each run starts fresh.'),
      );
    }
    const branches = element('div', 'hero-tree');
    for (const { name, skills } of kit.hero.tree) {
      const branch = element('section', 'hero-branch');
      const heading = element('h4', '', name);
      if (!canChooseHero) {
        heading.append(element('span', '', `${skills.filter(({ id }) => kit.learned.includes(id)).length} / ${skills.length}`));
      }
      const list = element('ol');
      for (const depth of skills.keys()) {
        const row = element('li');
        row.classList.toggle('is-linked', kit.learned.includes(skills[depth + 1]?.id));
        row.append(skillNode(context, skills, depth));
        list.append(row);
      }
      branch.append(heading, list);
      branches.append(branch);
    }
    section.append(branches);
    return section;
  }

  function refresh({ focus = false } = {}) {
    const context = getContext();
    const { kit } = context;
    const focusId = root.contains(document.activeElement) ? document.activeElement.dataset.focusId : null;
    const shell = element('div', 'hero-shell');
    shell.style.setProperty('--hero-color', kit.hero.color);
    let preferred = 'close';
    if (focus) refusal = null;
    if (context.canChooseHero) {
      shell.append(
        header(context, 'Choose your hero', 'You can change your mind until you enter the crypt.'),
        roster(context),
        details(context),
        tree(context),
      );
      preferred = `hero-${context.choice.heroId}`;
    } else {
      shell.append(header(context, kit.hero.name, kit.hero.tagline), tree(context), details(context));
      const next = kit.hero.tree.flatMap(({ skills }) => skills)
        .find(({ id }) => learnBlock(kit.hero, { learned: kit.learned, points: context.progress.points }, id) === null);
      if (next) preferred = `skill-${next.id}`;
    }
    // A redraw should not move the reader or lose their place.
    const scrollTop = root.firstElementChild?.scrollTop ?? 0;
    root.replaceChildren(shell);
    shell.scrollTop = focus ? 0 : scrollTop;
    const target = root.querySelector(`[data-focus-id="${focus ? preferred : focusId}"]`);
    target?.focus({ preventScroll: true });
  }

  return { refresh };
}
