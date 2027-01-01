import { Vector3 } from 'three';
import { setShare, setText } from './dom.js';
import { coldShare } from '../game/style-frost.js';
import { isInterruptibleAttack } from '../game/world-rules.js';

// The labels that float over enemies, beasts, people, and the gate to a champion.
// Each one is moved as a whole, and its bars are scaled, so that the page never has
// to be laid out again while the hero fights.

// Where in the window a label may be, in pixels: how far out at the sides and at the
// bottom, and how far down from the top.
const LABEL_LIMITS = { side: 70, top: 20, bottom: 40 };
const SIGN_LIMITS = { side: 0, top: 0, bottom: 0 };

const anchor = new Vector3();

export function createNameplates({ camera, viewport }) {
  const hide = (element) => element.classList.add('is-hidden');

  // Puts a label over a spot in the world, and says whether anybody can see it there.
  function pin(element, position, height, { side, top, bottom } = LABEL_LIMITS) {
    anchor.copy(position);
    anchor.y += height;
    anchor.project(camera);
    const x = (anchor.x * 0.5 + 0.5) * viewport.width;
    const y = (-anchor.y * 0.5 + 0.5) * viewport.height;
    const isInView = Math.abs(anchor.z) <= 1
      && x > -side && x < viewport.width + side
      && y > top && y < viewport.height + bottom;
    element.classList.toggle('is-hidden', !isInView);
    if (isInView) element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    return isInView;
  }

  return {
    hide: ({ nameplate }) => hide(nameplate.element),
    enemy(foe, { breaker, isAlerted, isSelected }) {
      const {
        nameplate, root, height, hp, maxHp, shield, maxShield, pendingEnemyAttack: attack,
      } = foe;
      const { element, cast } = nameplate;
      if (!pin(element, root.position, height + 0.48)) return;
      element.classList.toggle('is-alerted', isAlerted);
      element.classList.toggle('is-selected', isSelected);
      setShare(nameplate.healthFill, hp / maxHp);
      nameplate.shield.classList.toggle('is-hidden', shield <= 0);
      if (shield > 0) setShare(nameplate.shieldFill, shield / maxShield);
      const cold = coldShare(foe);
      nameplate.cold.classList.toggle('is-hidden', !(cold > 0));
      nameplate.cold.classList.toggle('is-frozen', foe.frozenTimer > 0);
      if (cold > 0) setShare(nameplate.coldFill, cold);
      const isCasting = Boolean(attack?.label);
      const isInterruptible = isCasting && isInterruptibleAttack(attack);
      cast.classList.toggle('is-hidden', !isCasting);
      cast.classList.toggle('is-interruptible', isInterruptible);
      if (!isCasting) return;
      setText(nameplate.castLabel, isInterruptible ? `${attack.label} · [${breaker}]` : attack.label);
      setShare(nameplate.castFill, 1 - attack.remaining / attack.duration);
    },
    companion({ nameplate, root, height, companion }) {
      if (pin(nameplate.element, root.position, height + 0.35)) setShare(nameplate.healthFill, companion.hp / companion.maxHp);
    },
    // Somebody to talk to. Whoever moves the story on stands out.
    person({ nameplate: { element }, root, height }, isWanted) {
      if (pin(element, root.position, height + 0.42)) element.classList.toggle('is-hunter', isWanted);
    },
    sign: (element, position) => pin(element, position, 3.7, SIGN_LIMITS),
  };
}
