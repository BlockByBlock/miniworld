import { element } from './dom.js';
import { SLOT_KEYS } from '../game/heroes.js';
import {
  DEED_DEFS, DEED_HERO_IDS, buildEncounterJournal, formatDuration,
} from '../run-tracker.js';

// The lists behind the pause and the end of a run: the journal, the deeds, what the
// run came to, and what brought the hero down.

const $ = (selector) => document.querySelector(selector);
const journalContent = $('#journal-content');
const deedsRecordLine = $('#deeds-record-line');
const deedsList = $('#deeds-list');
const runSummary = $('#run-summary');
const deedsEarned = $('#deeds-earned');
const deathRecap = $('#death-recap');
const deathRecapList = $('#death-recap-list');

// `say` puts a line about a fight in the words that are right for this hero. What gear does to
// a key stays as it is written.
export function showJournal(world, say = (line) => line) {
  const { heroes, guardians, gear, tips } = buildEncounterJournal(world);
  const groups = {
    Heroes: heroes.map(({ name, signature, color, detail }) => ({ title: name, meta: `Key ${SLOT_KEYS.signature} · ${signature}`, color, body: detail })),
    Guardians: guardians.map(({ name, role, detail }) => ({ title: name, meta: role, body: say(detail) })),
    'Gear & Drafts': gear.map(({ name, kind, rarity, color, description }) => ({ title: name, meta: `${rarity} ${kind}`, color, body: description })),
    'Field Notes': tips.map((tip, index) => ({ title: `Tactic ${index + 1}`, meta: 'Crypt', body: say(tip) })),
  };
  journalContent.replaceChildren(...Object.entries(groups).flatMap(([group, entries]) => [
    element('h3', 'journal-group-title', group),
    ...entries.map(({ title, meta, color, body }) => {
      const heading = element('strong', '', title);
      if (color) heading.style.color = color;
      const head = element('div', 'journal-entry-head', null, heading, ...(meta ? [element('small', '', meta)] : []));
      return element('article', 'journal-entry', null, head, element('p', '', body));
    }),
  ]));
}

export function showDeeds({ unlocked, clears, bestJourneySeconds, clearedHeroes }) {
  // A deed from an older version stays with whoever earned it.
  const deeds = DEED_DEFS.filter(({ id, retired }) => !retired || unlocked.includes(id));
  const count = `Deeds: ${unlocked.length}/${deeds.length}`;
  deedsRecordLine.textContent = clears > 0
    ? `Clears: ${clears} · Best: ${formatDuration(bestJourneySeconds ?? 0)} · ${count}`
    : `No clears recorded yet · ${count}`;
  deedsList.replaceChildren(...deeds.map(({ id, name, description }) => {
    const isEarned = unlocked.includes(id);
    const badge = isEarned ? 'Earned' : id === 'all_heroes' ? `${clearedHeroes.filter((heroId) => DEED_HERO_IDS.includes(heroId)).length}/${DEED_HERO_IDS.length}` : 'Locked';
    return element(
      'li', `deed-item${isEarned ? ' is-unlocked' : ''}`, null,
      element('div', '', null, element('strong', '', name), element('span', '', description)),
      element('em', 'deed-badge', badge),
    );
  }));
}

export function showSummary(cells) {
  runSummary.replaceChildren(...cells.map(([label, value]) => (
    element('div', 'run-stat', null, element('span', '', label), element('strong', '', String(value))))));
  runSummary.classList.remove('is-hidden');
}

const OUTCOMES = {
  hit: ({ amount, hpAfter }) => `-${amount} → ${hpAfter} HP`,
  // By the shell of Old Barnacle.
  absorbed: ({ amount }) => `SHELL (${amount})`,
  heal: ({ amount, hpAfter }) => `+${amount} → ${hpAfter} HP`,
  interrupt: () => 'INTERRUPTED',
  dodge: () => 'DODGED',
};

export function showRecap(entries) {
  deathRecap.classList.toggle('is-hidden', entries.length === 0);
  deathRecapList.replaceChildren(...entries.map((entry) => element(
    'li', `is-${entry.kind}`, null,
    element('span', '', `${formatDuration(entry.t)} · ${entry.source} (${entry.attack})`),
    element('strong', '', (OUTCOMES[entry.kind] ?? OUTCOMES.dodge)(entry)),
  )));
}

export function showEarnedDeeds(earned, newlyUnlocked) {
  deedsEarned.classList.toggle('is-hidden', earned.length === 0);
  deedsEarned.replaceChildren(...earned.map((id) => {
    const { name } = DEED_DEFS.find((deed) => deed.id === id);
    return element('span', 'deeds-earned-chip', `★ ${name}${newlyUnlocked.includes(id) ? ' (New)' : ''}`);
  }));
}
