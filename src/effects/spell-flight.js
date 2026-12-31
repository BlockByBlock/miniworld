import * as THREE from 'three';
import { playSfx } from '../audio.js';
import { projectileFlightSeconds } from '../game/world-rules.js';

// Bolts on their way from the hands of the hero to whoever they are meant for. They
// follow a target that moves, and hit when they get there.

const TRAIL_SECONDS = 0.022;
const LAUNCH_SOUNDS = { silence: 'arrow-launch' };

// `pool` and `show` are functions, because both are built after this is. `effects` is
// the group the bolts are drawn in, and `isGoing()` says whether the run goes on.
export function createSpellFlight({ hero, pool, show, effects, isCalm, isGoing }) {
  const bolts = [];
  const hands = new THREE.Vector3();

  const middleOf = (target, position) => position.copy(target.root.position).setY(target.root.position.y + target.height * 0.56);

  // Calls `arrive` when the bolt gets there.
  function launch(slot, ability, target, arrive) {
    hands.set(0, 1.14, 0.66);
    hero().root.localToWorld(hands);
    const destination = middleOf(target, new THREE.Vector3());
    const visual = pool()?.acquire(ability.projectile, hands) ?? null;
    if (visual) {
      visual.root.position.y -= effects.position.y;
      visual.root.lookAt(destination);
    }
    bolts.push({
      projectile: ability.projectile,
      visual,
      target,
      arrive,
      start: hands.clone(),
      destination,
      duration: projectileFlightSeconds(ability.projectile, hands.distanceTo(destination)),
      life: 0,
      trailTimer: 0,
    });
    playSfx(LAUNCH_SOUNDS[ability.projectile] ?? `${ability.projectile}-launch`);
  }

  function update(delta) {
    for (let index = bolts.length - 1; index >= 0; index -= 1) {
      const bolt = bolts[index];
      bolt.life += delta;
      const progress = THREE.MathUtils.clamp(bolt.life / bolt.duration, 0, 1);
      const { destination } = bolt;
      if (!bolt.target.dead) middleOf(bolt.target, destination);
      if (bolt.visual) {
        const { root, core } = bolt.visual;
        root.position.lerpVectors(bolt.start, destination, progress);
        // Effects stand lower in the village than the world they are measured in.
        root.position.y -= effects.position.y;
        root.lookAt(destination);
        core.rotation.z += delta * 9;
        bolt.trailTimer -= delta;
        if (bolt.trailTimer <= 0) {
          bolt.trailTimer = isCalm() ? TRAIL_SECONDS * 3 : TRAIL_SECONDS;
          show().trail(bolt.projectile, root.position);
        }
      }
      if (progress < 1) continue;
      pool()?.release(bolt.visual);
      bolts.splice(index, 1);
      bolt.arrive();
      // The last hit may have ended the run, and taken the others out of the air.
      if (!isGoing()) return;
    }
  }

  // Takes back whatever is still in the air. None of it hits.
  function clear() {
    for (const { visual } of bolts.splice(0)) pool().release(visual);
  }

  return { launch, update, clear };
}
