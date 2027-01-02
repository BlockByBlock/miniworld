// What a Rogue counts on the right of the screen: the shadows they took in, and the bombs
// that lie on the floor. Unlike what power-meter.js shows, there can be two at once, and
// each of them is a button. No THREE, no DOM.
import { MOST_SHADOWS } from './style-shadow.js';

const ofKind = ({ abilities }, wanted) => Object.entries(abilities).find(([, { kind }]) => kind === wanted) ?? null;

// Each as { id, name, count, most, icon, color, slot, key, isArmed, title }. `slot` is the
// ability that a click uses, and `isArmed` whether it would do anything. A bomb has no slot:
// all of them go off with key F.
export function heroCounters(kit, combat) {
  const counters = [];
  const realm = ofKind(kit, 'shadowRealm');
  const ending = ofKind(kit, 'darkEnd');
  if (realm || ending || kit.passives.stolenShadow || kit.chain.some(({ kind }) => kind === 'backstab')) {
    const slot = ending?.[0] ?? null;
    const count = combat.shadows;
    counters.push({
      id: 'shadows', name: 'Shadows', count, most: realm?.[1].most ?? MOST_SHADOWS, icon: 'shadowRealm', color: '#b794ff', slot, key: slot && kit.keys[slot], isArmed: Boolean(slot) && count > 0,
      title: slot ? `${ending[1].name}: everything you took in goes into your target.` : 'How many shadows you have taken in.',
    });
  }
  // Nobody else drops any, and for them there is nothing to set off.
  if (kit.style.stabs || ofKind(kit, 'assassinate')) {
    const count = combat.bombs.length;
    counters.push({
      id: 'bombs', name: 'Bombs', count, most: null, icon: 'bombs', color: '#ff7a5c', slot: null, key: 'F', isArmed: count > 0, title: 'Set off every bomb in the room.',
    });
  }
  return counters;
}
