import * as THREE from 'three';
import { installCharacterRimGlow } from './character-fx.js';

// What each kind of enemy looks like beyond its model: the names of its clips,
// its colors, and the small movements a clip cannot make, such as floating,
// leaping to a mark, or a chest hopping along.

const CLIPS = {
  skeleton: {
    idle: ['idle_combat', 'idle'], run: ['running', 'walking'], strike: ['1h_melee_attack', 'melee_attack', 'attack'],
    cast: ['spellcast_raise', 'melee_attack'], slam: ['2h_melee_attack', 'melee_attack'], leap: ['2h_melee_attack'], hit: ['hit'], death: ['death'],
  },
  flyer: {
    idle: ['Flying_Idle'], run: ['Fast_Flying'], strike: ['Punch'], cast: ['Headbutt'], slam: ['Headbutt'], leap: ['Fast_Flying'], hit: ['HitReact'], death: ['Death'],
  },
  walker: {
    idle: ['Idle'], run: ['Run'], strike: ['Punch'], cast: ['Weapon'], slam: ['Weapon'], leap: ['Jump_Idle'], hit: ['HitReact'], death: ['Death'],
  },
  spider: {
    idle: ['Spider_Idle'], run: ['Spider_Walk'], strike: ['Spider_Attack'], cast: ['Spider_Attack'], slam: ['Spider_Jump'], leap: ['Spider_Jump'], hit: ['Spider_Attack'], death: ['Spider_Death'],
  },
  stone: {
    idle: ['Idle'], run: ['Walk'], strike: ['Attack'], cast: ['Attack'], slam: ['Jump'], leap: ['Jump'], hit: ['HitRecieve'], death: ['Death'],
  },
  raptor: {
    idle: ['Velociraptor_Idle'], run: ['Velociraptor_Run'], strike: ['Velociraptor_Attack'], cast: ['Velociraptor_Attack'], slam: ['Velociraptor_Attack'], leap: ['Velociraptor_Jump'], hit: ['Velociraptor_Attack'], death: ['Velociraptor_Death'],
  },
  crab: {
    idle: ['Idle'], run: ['Walk'], strike: ['Bite_Front'], cast: ['Bite_InPlace'], slam: ['Jump'], leap: ['Jump'], hit: ['HitRecieve'], death: ['Death'],
  },
};
const BUILD = {
  imp: 'flyer', spitter: 'flyer', wraith: 'flyer', shaman: 'flyer', drake: 'flyer',
  fiend: 'walker', toad: 'walker', ogre: 'walker', spider: 'spider', golem: 'stone', raptor: 'raptor', crab: 'crab',
};

export const clipsFor = (assetKey) => CLIPS[BUILD[assetKey] ?? 'skeleton'];

// A color laid over the model's own, light it gives off by itself, and the light
// and dark of the air around a boss, before and after it is enraged.
// Champions never are.
const LOOKS = {
  imp: { tint: 0xffb878, glow: 0xff4a10, power: 0.2 },
  fiend: { tint: 0xd8886c, glow: 0xff3a08, power: 0.06 },
  tyrant: { tint: 0x8c4a44, glow: 0xff2a08, power: 0.075, aura: { calm: [0xff8a3a, 0x5a1204], enraged: [0xffd048, 0x8a1c04] } },
  toad: { tint: 0x5cc89c, glow: 0x0a5a50, power: 0.22 },
  gulper: { tint: 0x74c8c0, glow: 0x0a5a78, power: 0.2, aura: { calm: [0x58d8d0, 0x063c4a], enraged: [0x7affc0, 0x04504a] } },
  spitter: { tint: 0x9adcff, glow: 0x1a78c8, power: 0.4 },
  wraith: { tint: 0xffffff, glow: 0xa8c0ff, power: 0.2 },
  spider: { tint: 0xa890c8, glow: 0x34125a, power: 0.45 },
  broodmother: { tint: 0xc890f0, glow: 0x6010a0, power: 0.26, aura: { calm: [0xc070ff, 0x2c0a4c] } },
  slagGolem: { tint: 0x948078, glow: 0xff4008, power: 0.08, aura: { calm: [0xffa048, 0x4a1604] } },
  caller: { tint: 0xc8ffd8, glow: 0x18a048, power: 0.14 },
  raptor: { tint: 0xc8f088, glow: 0x3a6a10, power: 0.3 },
  shaman: { tint: 0xffffff, glow: 0x207818, power: 0.12 },
  ogre: { tint: 0xc4d08c, glow: 0x243808, power: 0.14 },
  greedmaw: { aura: { calm: [0xffd060, 0x4a2c04] } },
  drake: { tint: 0xe8b090, glow: 0xff5a18, power: 0.035, aura: { calm: [0xffa850, 0x5c2408], enraged: [0xff6030, 0x7a1004] } },
  crab: { tint: 0xffc8a8, glow: 0x5a1c08, power: 0.12 },
  pincer: { tint: 0xc09ad8, glow: 0x2a1048, power: 0.2 },
  deckhand: { tint: 0x8fd8c4, glow: 0x0a5a4c, power: 0.24 },
  bosun: { tint: 0x86c4b8, glow: 0x0a4a48, power: 0.24 },
  gunner: { tint: 0xa8d0b0, glow: 0x1a5030, power: 0.22 },
  siren: { tint: 0x9affea, glow: 0x20c8b0, power: 0.24 },
  oldBarnacle: { tint: 0xff9878, glow: 0x6a1c0a, power: 0.14, aura: { calm: [0xffb070, 0x4a1c0a] } },
  powderBram: { tint: 0xffd0a0, glow: 0x5a2408, power: 0.08, aura: { calm: [0xffb848, 0x5a2804] } },
  lanternWidow: { tint: 0xd0e4ff, glow: 0x88b4ff, power: 0.24, aura: { calm: [0xa8d0ff, 0x142c58] } },
  motherGall: { tint: 0xffc8b0, glow: 0x5a1808, power: 0.08, aura: { calm: [0xff9a4a, 0x5a1c06], enraged: [0xffc048, 0x8a2404] } },
  fathom: { tint: 0x5a94c8, glow: 0x0a3c88, power: 0.3, aura: { calm: [0x58a8ff, 0x061c4a], enraged: [0x58f0e0, 0x044a4a] } },
  risenWarden: { tint: 0xe8d0ff, glow: 0x6a1c78, power: 0.16, aura: { calm: [0xffc050, 0x5a1a50], enraged: [0xff70b0, 0x7a0c38] } },
  captain: { tint: 0x88e8d0, glow: 0x0a7060, power: 0.24, aura: { calm: [0x58f0d0, 0x04403c], enraged: [0xb8ffe0, 0x087058] } },
};

const PLAIN_AURA = { calm: [0xc07aff, 0x32105a], enraged: [0xff6a90, 0x7a0620] };
const BOB = { reach: 0.09, pace: 2.3 };
const LEAP_CROUCH = 0.22;
const SLIDE_SECONDS = 0.2;
const TOSS_SECONDS = 0.55;
const TOSS_HEIGHT = 1.5;
const RISE_SECONDS = 0.55;

const worldOffset = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// One set of materials for each kind, shared by everyone of that kind.
const materials = new Map();

function dyed(material, profileKey) {
  const key = `${profileKey}|${material.uuid}`;
  if (!materials.has(key)) {
    const { tint, glow, power } = LOOKS[profileKey];
    const own = material.clone();
    own.color.multiply(new THREE.Color(tint));
    own.emissive.set(glow);
    own.emissiveIntensity = power;
    materials.set(key, own);
  }
  return materials.get(key);
}

export function dressFoe(actor, profile) {
  const { profileKey, visual } = actor;
  actor.clipNames = clipsFor(profile.assetKey);
  actor.body = {
    ground: visual.position.y,
    turn: visual.rotation.x,
    scale: visual.scale.clone(),
    floats: profile.floats ?? 0,
    hops: profile.hops === true,
    jaw: visual.getObjectByName('chest_mimic_lid') ?? null,
    phase: Math.random() * 6,
    aura: LOOKS[profileKey]?.aura ?? PLAIN_AURA,
    act: 'idle',
    slide: null,
    toss: 0,
    rising: 0,
    // How far the visual is from where the rules say the enemy stands.
    shiftX: 0,
    shiftZ: 0,
  };
  if (LOOKS[profileKey]?.tint) {
    visual.traverse((part) => {
      if (part.isMesh && part.material.isMeshStandardMaterial) part.material = dyed(part.material, profileKey);
    });
    installCharacterRimGlow(visual);
  }
}

// `landsIn` lets a blow connect exactly when its mark goes off.
export function actFoe(actor, name, { landsIn = null } = {}) {
  const once = name !== 'idle' && name !== 'run';
  if (!once && actor.body.act === name) return;
  actor.body.act = name;
  actor.play(actor.clipNames[name], once ? { once: true, force: true, landsIn } : {});
}

// Something moved an enemy at once; let the eye follow.
export function slideFrom(actor, from) {
  const { x, z } = actor.root.position;
  actor.body.slide = { x: from.x - x, z: from.z - z, left: SLIDE_SECONDS };
}

// Up in the air, head over heels, and down again.
export function tossFoe({ body }) {
  if (body) body.toss = TOSS_SECONDS;
}

export function riseFoe(actor) {
  actor.body.rising = RISE_SECONDS;
}

// Runs after the rules have moved everyone. Only the visual moves here, so
// nothing about it can change a fight.
export function moveFoeBody(actor, delta, elapsed) {
  const { body, visual, root, pendingEnemyAttack: attack } = actor;
  worldOffset.set(0, 0, 0);
  let lift = body.floats > 0 && !actor.dead ? body.floats + Math.sin(elapsed * BOB.pace + body.phase) * BOB.reach : 0;
  let pitch = 0;
  let squash = 1;
  if (attack?.move?.type === 'leap') {
    const share = 1 - attack.remaining / attack.duration;
    const flight = Math.min(1, Math.max(0, (share - LEAP_CROUCH) / (1 - LEAP_CROUCH)));
    const [mark] = attack.shapes;
    worldOffset.set((mark.x - root.position.x) * flight, 0, (mark.z - root.position.z) * flight);
    lift += Math.sin(flight * Math.PI) * (1.6 + actor.height * 0.45);
    if (flight === 0) squash = 1 - (share / LEAP_CROUCH) * 0.22;
  }
  if (body.slide) {
    const share = body.slide.left / SLIDE_SECONDS;
    worldOffset.x += body.slide.x * share;
    worldOffset.z += body.slide.z * share;
    body.slide.left -= delta;
    if (body.slide.left <= 0) body.slide = null;
  }
  if (body.rising > 0) {
    body.rising = Math.max(0, body.rising - delta);
    lift -= (body.rising / RISE_SECONDS) ** 2 * actor.height;
  }
  if (body.toss > 0) {
    body.toss = Math.max(0, body.toss - delta);
    const flight = Math.sin((1 - body.toss / TOSS_SECONDS) * Math.PI);
    lift += flight * TOSS_HEIGHT;
    pitch -= flight * 0.9;
  }
  if (body.hops) {
    // A chest has no legs: it hops when it moves and snaps when it bites.
    const beat = Math.abs(Math.sin(elapsed * 7 + body.phase));
    if (body.act === 'run') {
      lift += beat * 0.34;
      pitch = (beat - 0.5) * 0.24;
      squash = 0.9 + beat * 0.16;
    } else if (attack) {
      pitch = -0.3 * Math.sin(Math.min(1, 1 - attack.remaining / attack.duration) * Math.PI);
    }
    if (body.jaw) {
      const bite = attack ? Math.sin((1 - attack.remaining / attack.duration) * Math.PI) * 0.8 : 0;
      const gape = actor.awake && !actor.dead ? 0.16 + beat * (body.act === 'run' ? 0.34 : 0.1) + bite : 0;
      body.jaw.rotation.x = THREE.MathUtils.damp(body.jaw.rotation.x, -gape, 14, delta);
    }
    if (actor.dead) pitch = Math.min(1.2, (0.95 - actor.deathTimer) * 2.4);
  }
  body.shiftX = worldOffset.x;
  body.shiftZ = worldOffset.z;
  // Into the actor's own directions, because the root turns to face its prey.
  worldOffset.applyAxisAngle(UP, -root.rotation.y);
  visual.position.set(worldOffset.x, body.ground + lift, worldOffset.z);
  visual.rotation.x = body.turn + pitch;
  visual.scale.set(body.scale.x * (2 - squash), body.scale.y * squash, body.scale.z * (2 - squash));
}
