// The three things a Duelist can use a good parry for, above the skill bar, and picking one.
import { setShare, setText } from '../ui/dom.js';
import { ABILITY_ICONS } from '../ui/hud-fx.js';
import { parryPicks, parryPicksRoot, parryStreak, parryTime } from './page.js';
import { kit, state } from './session.js';
import { combat } from './combat-effects.js';
import { updateActionUi } from './hud.js';

// Whoever is no Duelist has nothing to pick.
export function syncParryPicks() {
  const { spellBreaker } = kit.loaned;
  parryPicksRoot.classList.toggle('is-hidden', !spellBreaker);
  if (!spellBreaker) return;
  for (const button of parryPicks) {
    const { name, description, icon, color } = kit.loaned[button.dataset.pick];
    button.innerHTML = ABILITY_ICONS[icon];
    button.title = `${name}: ${description ?? 'One right away, wherever your chain is.'}`;
    button.setAttribute('aria-label', name);
    button.style.setProperty('--ability-color', color);
  }
}

export function updateParryPicks() {
  const { spellBreaker } = kit.loaned;
  if (!spellBreaker) return;
  const { picked, reward } = state.combat;
  for (const button of parryPicks) {
    const isPicked = button.dataset.pick === picked;
    if (button.getAttribute('aria-pressed') !== String(isPicked)) button.setAttribute('aria-pressed', isPicked);
    // Somebody casts, and it could be broken right now.
    button.classList.toggle('is-wanted', button.dataset.pick === 'spellBreaker' && reward > 0 && combat.canBreak());
  }
  parryPicksRoot.classList.toggle('is-earned', reward > 0);
  setShare(parryTime, reward / kit.style.reward.seconds);
  const more = Math.round((combat.streakTimes() - 1) * 100);
  setText(parryStreak, more > 0 ? `+${more}%` : '');
}

// Without a name it is the next one in turn.
export function pickUse(use) {
  if (combat.pickUse(use)) updateActionUi();
}
