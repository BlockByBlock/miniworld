import { ABILITY_ICONS } from './hud-fx.js';
import { ABILITY_SLOTS } from './game/heroes.js';

const SLOT_KEYS = { attack: '1', interrupt: '2', heal: '4', guard: '5', signature: '6' };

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

// The hero screen has three states: choosing a hero in town, picking a talent
// after the first seal, and reading the current hero's details during a run.
export function createHeroScreen({
  root, heroes, getContext, onChooseHero, onChooseTalent, onToggleDifficulty, onClose,
}) {
  function header(context, title, intro) {
    const node = element('header', 'hero-header');
    const copy = element('div');
    const heading = element('h2', '', title);
    heading.id = 'hero-screen-title';
    copy.append(heading, element('p', '', intro));
    const actions = element('div', 'hero-header-actions');
    if (context.canChooseHero) {
      const heroic = context.difficulty === 'heroic';
      const difficulty = button('hero-difficulty', 'difficulty', onToggleDifficulty);
      difficulty.textContent = `Heroic Crypt: ${heroic ? 'on' : 'off'}`;
      difficulty.classList.toggle('is-heroic', heroic);
      difficulty.setAttribute('aria-pressed', String(heroic));
      difficulty.title = 'Foes have 75% more health and hit 50% harder.';
      actions.append(difficulty);
    }
    const close = button('hero-close', 'close', onClose);
    close.textContent = context.canChooseHero ? 'Done' : context.talentOffered ? 'Decide later' : 'Close';
    // Picking a talent is the main action, so leaving is the quieter button.
    close.classList.toggle('is-quiet', context.talentOffered);
    actions.append(close);
    node.append(copy, actions);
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
      list.append(abilityRow(slot, kit.abilities[slot], slot === 'signature' && !signatureUnlocked));
    }
    abilities.append(list);

    const side = element('section');
    const beasts = Object.values(kit.companions);
    if (beasts.length > 0) {
      side.append(element('h3', '', 'Beasts'));
      const beastList = element('ul', 'hero-talent-list');
      for (const beast of beasts) {
        const row = element('li');
        const joins = beast.from === 'start' ? 'With you from the start.' : `Joins when you use ${kit.abilities.signature.name}.`;
        row.append(element('strong', '', beast.name), element('p', '', `${beast.description} ${joins}`));
        beastList.append(row);
      }
      side.append(beastList);
    }
    if (context.kit.talent) {
      side.append(element('h3', '', 'Your talent'), talentList([kit.talent]));
    } else {
      side.append(
        element('h3', '', 'Talents'),
        element('p', 'hero-note', 'Pick one of these after you claim your first seal.'),
        talentList(kit.hero.talents),
      );
    }
    node.append(abilities, side);
    return node;
  }

  function talentList(talents) {
    const list = element('ul', 'hero-talent-list');
    for (const talent of talents) {
      const row = element('li', 'has-icon');
      const copy = element('div');
      copy.append(element('strong', '', talent.name), element('p', '', talent.description));
      row.append(icon(talent.icon), copy);
      list.append(row);
    }
    return list;
  }

  function talentPick({ kit, lastTalentId }) {
    const list = element('div', 'hero-talents');
    for (const talent of kit.hero.talents) {
      const card = button('hero-talent', `talent-${talent.id}`, () => onChooseTalent(talent.id));
      card.dataset.talent = talent.id;
      card.append(icon(talent.icon), element('strong', '', talent.name), element('span', '', talent.description));
      if (talent.id === lastTalentId) {
        card.classList.add('is-last');
        card.append(element('em', '', 'Your last pick'));
      }
      list.append(card);
    }
    return list;
  }

  function refresh({ focus = false } = {}) {
    const context = getContext();
    const { kit } = context;
    const focusId = root.contains(document.activeElement) ? document.activeElement.dataset.focusId : null;
    const shell = element('div', 'hero-shell');
    shell.style.setProperty('--hero-color', kit.hero.color);
    let preferred = 'close';
    if (context.talentOffered) {
      shell.append(
        header(context, 'Choose a talent', 'You keep it for the rest of this run.'),
        talentPick(context),
      );
      preferred = `talent-${context.lastTalentId ?? kit.hero.talents[0].id}`;
    } else if (context.canChooseHero) {
      shell.append(
        header(context, 'Choose your hero', 'You can change your mind until you enter the crypt.'),
        roster(context),
        details(context),
      );
      preferred = `hero-${context.choice.heroId}`;
    } else {
      shell.append(header(context, kit.hero.name, kit.hero.tagline), details(context));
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
