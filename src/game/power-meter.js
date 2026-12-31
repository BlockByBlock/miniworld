// What a way to fight builds up, for the bar on the right of the screen: the light of a
// Paladin, the Counterforce of a Bastion, the Tremor of an Earthshaker, the weak spot of a
// Sniper, the Charges of an Aqua Master, and how far back the Rewind of a Time mage
// reaches. Nobody has more than one. No THREE, no DOM.

import { MOST_TREMOR } from './style-berserker.js';
import { MOST_CHARGES } from './style-aqua.js';

const steps = (kind, name, count, most) => ({
  kind, name, value: `×${count}`, share: count / most, steps: most, isFull: count >= most, isEmpty: count === 0, note: '',
});

// `share` is how full it is, from 0 to 1, and `steps` how many parts it has, or 0 when it
// fills evenly. Null for whoever builds nothing up.
export function powerMeter({ abilities, chain, passives, style }, combat) {
  if (style.light) {
    const most = style.radiance?.most ?? 1;
    const isEmpty = combat.light <= 0;
    return {
      kind: 'light', name: 'Light', value: `${Math.round(combat.light * 100)}%`, share: combat.light / most, steps: 0,
      isFull: combat.light >= 1 - 1e-6, isEmpty, note: isEmpty ? 'Exposed' : '',
    };
  }
  if (style.shield) {
    return {
      kind: 'force', name: 'Counterforce', value: `${Math.floor(combat.force * 100 + 1e-6)}%`, share: combat.force, steps: 0,
      isFull: combat.force >= 1, isEmpty: combat.force === 0, note: '',
    };
  }
  if (chain.some(({ kind }) => kind === 'jump')) return steps('tremor', 'Tremor', combat.tremor, MOST_TREMOR);
  if (style.aim) {
    const { steps: most } = style.aim;
    // Between the bolts of a Reload it is as open as ever.
    const aim = combat.spent > 0 ? most : combat.aim;
    return { kind: 'aim', name: 'Weak Spot', value: `${aim} / ${most}`, share: aim / most, steps: 0, isFull: aim >= most, isEmpty: aim === 0, note: '' };
  }
  if (style.moves?.bite || passives.charged || abilities.skill2?.kind === 'stormRay') {
    const meter = steps('charge', 'Charges', combat.charges, passives.charged?.most ?? MOST_CHARGES);
    const exposed = Math.round((style.charge?.exposedPct ?? 0) * combat.charges * 100);
    return { ...meter, note: exposed > 0 ? `You take +${exposed}%` : '' };
  }
  const { learns, seconds } = chain.find((move) => move.learns) ?? {};
  if (!learns) return null;
  const gained = Math.min(learns.most, learns.seconds * combat.rewinds);
  return {
    kind: 'memory', name: 'Rewind', value: `${(seconds + (passives.rewind?.moreSeconds ?? 0) + gained).toFixed(1)}s`, share: gained / learns.most, steps: 0,
    isFull: gained >= learns.most, isEmpty: gained === 0, note: '',
  };
}
