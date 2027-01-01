import { actFoe, riseFoe, slideFrom } from '../bodies/foe-bodies.js';

// Shows what foes.js reports: marks on the floor before a blow, the blow itself,
// and everything a boss announces. It never decides anything about the fight.
// `sayBreaker(text)` puts the right thing in the place of key 2, for whoever has something else
// there. `isTold(line)` says whether somebody in the room is about to say the same.

const SOUNDS = {
  leap: 'crash', charge: 'charge', line: 'lance', ring: 'toll', circle: 'erupt', burst: 'blaze', blink: 'grasp',
};
const hex = (color) => Number.parseInt(color.slice(1), 16);

export function createFoeShow({
  marks, show, text, toast, playSfx, shake, recordDodge, hero, isReducedMotion, isTold, onPhase, sayBreaker,
}) {
  // One entry per attack on the floor, with a mark for each of its shapes.
  const shown = [];

  const place = (foe) => foe.root.position;
  const distanceToHero = ({ x, z }) => Math.hypot(hero().root.position.x - x, hero().root.position.z - z);
  const shakeNear = (spot, strength) => shake(strength * Math.max(0, 1 - distanceToHero(spot) / 14), strength * 7);

  function release(entry) {
    for (const slot of entry.slots) marks.release(slot);
  }

  function strike(foe, attack) {
    const { move, shapes, color } = attack;
    const tone = hex(color);
    const boss = foe?.boss === true;
    if (move.trap) {
      show.vented(shapes[0], move.trap);
      playSfx(move.trap === 'spikes' ? 'spikes' : move.trap === 'geyser' ? 'splash' : 'blaze');
      return;
    }
    for (const shape of shapes) {
      if (shape.type === 'line') {
        if (move.type !== 'charge') show.swept(shape, tone, { boss, fire: /FIRE|FLAME|MAGMA/.test(move.label) });
      } else if (shape.type === 'ring') show.tolled(shape, tone);
      else if (move.type === 'burst') show.blazedOut(shape.x === undefined ? place(foe) : { x: shape.x, y: 0, z: shape.z }, shape.radius);
      else if (move.snare) show.webbed(shape);
      else if (move.type === 'leap') show.crashed(shape, tone, { wet: ['toad', 'gulper'].includes(foe.profileKey), boss });
      else show.erupted({ x: shape.x, y: 0, z: shape.z }, shape.radius, tone, { boss });
    }
    playSfx(SOUNDS[move.type] ?? 'erupt');
    if (boss) shakeNear(place(foe), 0.24);
  }

  const events = {
    threat({ foe, attack }) {
      const slots = attack.shapes.map((shape) => marks.acquire(shape, attack.color)).filter(Boolean);
      shown.push({ foe, attack, slots });
      if (attack.move.type === 'charge') playSfx('growl');
    },
    struck({ foe, attack }) {
      strike(foe, attack);
    },
    dodged({ foe, attack }) {
      if (!foe) return;
      recordDodge(foe.name, attack.label);
      text(hero().root.position, 'DODGED', '#a9d8ef', hero().height + 0.2);
    },
    'missed-blow'() {
      text(hero().root.position, 'MISSED', '#a9d8ef', hero().height + 0.2);
    },
    'mended-foe'({ foe, ally, restored }) {
      show.mended(place(ally));
      text(place(ally), `+${restored}`, '#9fe1bb', ally.height + 0.2, 'heal');
      toast(`${foe.name} restores ${ally === foe ? 'itself' : ally.name}.`, 1000);
    },
    shielded({ foe }) {
      show.shieldRaised(place(foe), foe.height);
      text(place(foe), `SHIELDED · ${sayBreaker('Key 2').toUpperCase()} BREAKS IT`, '#a8d4ff', foe.height + 0.6, 'boss');
      playSfx('shield-wall');
    },
    charged({ foe, from, color }) {
      show.charged({ x: from.x, z: from.z }, place(foe), hex(color));
      slideFrom(foe, from);
      if (foe.boss) shakeNear(place(foe), 0.2);
    },
    dazed({ foe }) {
      text(place(foe), 'DAZED!', '#ffe08a', foe.height + 0.7, 'boss');
      playSfx('stagger');
    },
    blinked({ foe, from }) {
      show.ghosted({ x: from.x, z: from.z }, place(foe));
      playSfx('ghost');
    },
    arrived({ foe }) {
      foe.root.visible = true;
      // Whoever fell before still lies there.
      actFoe(foe, 'idle');
      riseFoe(foe);
      show.emerged(place(foe), 0xa86ce0);
    },
    wave({ isLesson }) {
      playSfx(isLesson ? 'toll' : 'rise');
      if (isLesson && isTold('husks')) return;
      toast(isLesson ? 'The bell tolls, and the dead wake up!' : 'More of them rise from the floor!', 1800);
    },
    summoned({ foe, called }) {
      playSfx('rise');
      toast(`${foe.name} calls ${called.length} ${called[0].name}${called.length === 1 ? '' : 's'}!`, 1800);
    },
    crumbled({ foe }) {
      actFoe(foe, 'death');
      foe.deathTimer = 0.95;
      foe.deathBurstTriggered = false;
      show.crumbled(place(foe));
    },
    revealed({ foe }) {
      show.crashed({ ...at(foe), radius: 2 }, 0xffc23c, { boss: true });
      text(place(foe), 'IT BITES!', '#ffc23c', foe.height + 0.8, 'boss');
      playSfx('growl');
    },
    phase({ foe, label }) {
      show.transformed(place(foe), foe.body.aura.enraged[0], foe.height);
      playSfx('warden-phase');
      shakeNear(place(foe), 0.4);
      toast(label, 2800);
      onPhase(foe);
    },
  };

  const at = (foe) => ({ x: place(foe).x, z: place(foe).z });

  return {
    emit: (type, payload) => events[type]?.(payload),
    // Marks fill until the blow, and vanish when it is called off.
    update(delta, elapsed) {
      for (let index = shown.length - 1; index >= 0; index -= 1) {
        const entry = shown[index];
        const { foe, attack, slots } = entry;
        const over = attack.remaining <= 0 || (foe && (foe.dead || foe.pendingEnemyAttack !== attack));
        if (over) {
          release(entry);
          shown.splice(index, 1);
          continue;
        }
        const progress = 1 - attack.remaining / attack.duration;
        for (const slot of slots) marks.updateSlot(slot, progress, elapsed, isReducedMotion());
      }
    },
    clear() {
      for (const entry of shown.splice(0)) release(entry);
      marks.clear();
    },
  };
}
