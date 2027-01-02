// An animated character: its model, the clip it plays, the weapon in its hand, and its name.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { installCharacterRimGlow } from './character-fx.js';
import { element } from '../ui/dom.js';
import { VisibilityGroup } from '../scenery/visibility-group.js';
import { clearStatuses, tickStatuses } from '../game/statuses.js';
import { alignVisualToGround, assets } from '../models.js';

// When the blow or the spell goes off in each clip, in seconds from the clip's
// start, and how much of the time before it is always fast: a weapon comes down
// quickly however long it was raised, while a spell builds up evenly.
const DOWNSWING = 0.09;
const CLIP_CONTACT = {
  '1H_Melee_Attack_Chop': { at: 0.59, snap: DOWNSWING },
  '1H_Melee_Attack_Slice_Diagonal': { at: 0.41, snap: DOWNSWING },
  '1H_Melee_Attack_Slice_Horizontal': { at: 0.28, snap: DOWNSWING },
  '2H_Melee_Attack_Chop': { at: 0.83, snap: DOWNSWING },
  Dualwield_Melee_Attack_Chop: { at: 0.5, snap: DOWNSWING },
  Spellcast_Raise: { at: 0.47, snap: 0 },
  Spellcast_Shoot: { at: 0.24, snap: 0 },
  Punch_A: { at: 0.31, snap: DOWNSWING },
  Shield_Bash: { at: 0.31, snap: DOWNSWING },
  Punch: { at: 0.45, snap: DOWNSWING },
  Headbutt: { at: 0.6, snap: DOWNSWING },
  Weapon: { at: 0.42, snap: DOWNSWING },
  Attack: { at: 0.4, snap: DOWNSWING },
  Jump: { at: 0.3, snap: DOWNSWING },
  Spider_Attack: { at: 0.36, snap: DOWNSWING },
  Spider_Jump: { at: 0.6, snap: DOWNSWING },
  Velociraptor_Attack: { at: 0.4, snap: DOWNSWING },
};

// How to play a clip so that its blow lands after `landsIn` seconds: where to
// start, and for how long to play the wind-up at another speed first.
function timeStrike(clipName, landsIn, speed = 1, contact = CLIP_CONTACT[clipName]) {
  if (!contact || landsIn === null) return { start: 0, leadSeconds: 0, leadSpeed: speed };
  if (landsIn * speed <= contact.at) return { start: contact.at - landsIn * speed, leadSeconds: 0, leadSpeed: speed };
  const leadSeconds = landsIn - contact.snap;
  const lead = contact.at - contact.snap * speed;
  if (leadSeconds <= 0 || lead <= 0) return { start: 0, leadSeconds: 0, leadSpeed: speed };
  return { start: 0, leadSeconds, leadSpeed: lead / leadSeconds };
}

// What an animal does while the hero does this. Whatever they cast, it strikes.
const ANIMAL_ACTS = {
  idle: 'idle', running: 'run', walking: 'run', hit: 'hit', attack: 'attack', leap: 'leap',
};

function findClip(clips, patterns) {
  const wanted = patterns.map((pattern) => pattern.toLowerCase());
  const exact = wanted.map((name) => clips.find((clip) => clip.name.toLowerCase() === name)).find(Boolean);
  if (exact) return exact;
  return clips.find((clip) => {
    const name = clip.name.toLowerCase();
    return wanted.some((pattern) => name.includes(pattern));
  });
}

// What only glows needs no light, and then shares the shader of everything else that does.
const ownMaterial = (material) => (
  material.isMeshStandardMaterial && !material.map && material.emissive.getHex() !== 0
    ? new THREE.MeshBasicMaterial({ color: material.emissive.clone() })
    : material.clone()
);

export function attachEquipment(visual, assetKey, boneName, { scale = 1, position = [0, 0, 0], rotation = [0, 0, 0] } = {}) {
  const attachmentNames = [boneName, boneName.replace(/[._]/g, '')];
  const attachmentPoint = attachmentNames.map((name) => visual.getObjectByName(name)).find(Boolean);
  const source = assets.get(assetKey);
  if (!attachmentPoint || !source) return null;
  const equipment = source.scene.clone(true);
  equipment.position.set(...position);
  equipment.rotation.set(...rotation);
  equipment.scale.setScalar(scale);
  equipment.traverse((child) => {
    if (!child.isMesh) return;
    child.userData.skipHitFlash = true;
    if (Array.isArray(child.material)) child.material = child.material.map(ownMaterial);
    else if (child.material) child.material = ownMaterial(child.material);
  });
  attachmentPoint.add(equipment);
  return equipment;
}

function createHealthNameplate({ name, type }) {
  const healthFill = element('span');
  const shieldFill = element('span');
  const shield = element('div', 'enemy-nameplate-shield is-hidden', null, shieldFill);
  const coldFill = element('span');
  const cold = element('div', 'enemy-nameplate-cold is-hidden', null, coldFill);
  const castLabel = element('span', 'enemy-cast-label');
  const castFill = element('span');
  const cast = element('div', 'enemy-cast is-hidden', null, castLabel, element('div', 'enemy-cast-track', null, castFill));
  const plate = element(
    'div', `enemy-nameplate is-hidden${type === 'companion' ? ' is-companion' : ''}`, null,
    element('span', 'enemy-nameplate-name', name), shield, element('div', 'enemy-nameplate-track', null, healthFill), cold, cast,
  );
  document.body.append(plate);
  return { element: plate, healthFill, shield, shieldFill, cold, coldFill, cast, castLabel, castFill };
}

// The model of a person with what they hold, in a holder of its own. Only a weapon with
// somewhere to go is put away between fights.
function dressUp({ scene }, height, weapons) {
  const visual = SkeletonUtils.clone(scene);
  alignVisualToGround(visual, height);
  // A part that no bone moves, such as the inside of a flower.
  visual.traverse((part) => {
    if (!part.isMesh || part.isSkinnedMesh || part.material.map || !part.material.emissive?.getHex()) return;
    part.material = ownMaterial(part.material);
    part.userData.skipHitFlash = true;
  });
  installCharacterRimGlow(visual);
  const { main, off } = weapons ?? {};
  const handWeapon = main ? attachEquipment(visual, main.assetKey, 'handslot.r') : null;
  const backWeapon = main?.stow ? attachEquipment(visual, main.assetKey, 'chest', { scale: 1.05, ...main.stow }) : null;
  const offHand = off ? attachEquipment(visual, off.assetKey, 'handslot.l') : null;
  if (offHand && off.upright) offHand.rotation.order = 'ZYX';
  // Because an actor can have more than one body, and Three.js works out the bones of an
  // invisible one too.
  const holder = new VisibilityGroup();
  holder.add(visual);
  return { visual, holder, height, handWeapon, backWeapon, offHand, isOffHandUpright: Boolean(off?.upright), flying: main?.flies ? main.assetKey : null, halo: [] };
}

// What goes with a body, and changes when an actor gets another one.
const BODY_PARTS = ['holder', 'visual', 'mixer', 'clips', 'actions', 'height', 'handWeapon', 'backWeapon', 'offHand', 'isOffHandUpright', 'flying', 'halo'];

// How far a tall shield turns its front forward while the arm hangs down.
const SHIELD_TURN = 0.35;
const handTurn = new THREE.Quaternion();

export function createTownNameplate({ name, role }) {
  const plate = element(
    'div', 'town-nameplate is-hidden', null,
    element('span', 'town-nameplate-name', name), element('small', 'town-nameplate-role', role),
  );
  document.body.append(plate);
  return { element: plate };
}

export class Actor {
  constructor({
    assetKey,
    type,
    position,
    height,
    name,
    role = 'resident',
    maxHp = 1,
    speed = 0,
    profileKey = 'guard',
    roomId = null,
    weapons = null,
    sceneRoot,
  }) {
    const source = assets.get(assetKey);
    this.name = name;
    this.assetKey = assetKey;
    this.role = role;
    this.type = type;
    this.root = new VisibilityGroup();
    this.root.userData.actor = this;
    this.root.position.copy(position);
    Object.assign(this, dressUp(source, height, weapons));
    this.weaponSheathed = false;
    this.setWeaponSheathed(true);
    this.root.add(this.holder);
    sceneRoot.add(this.root);

    this.mixer = new THREE.AnimationMixer(this.visual);
    // Heroes and villagers share one skeleton, so their clips are stored once.
    // A model without a skeleton, such as a chest, has none.
    let skinned = false;
    this.visual.traverse((part) => { skinned ||= part.isSkinnedMesh === true; });
    this.clips = source.animations?.length ? source.animations : skinned ? assets.get('heroClips').animations : [];
    this.actions = new Map();
    this.currentAction = null;
    this.currentClipName = '';
    this.raisedFor = 0;
    this.strikeSpeed = 1;
    this.attackLock = 0;
    this.attackTimer = 0;
    this.attackCooldown = 0;
    this.pendingAction = null;
    this.pendingEnemyAttack = null;
    this.animationAccumulator = 0;
    clearStatuses(this);
    this.victim = null;
    this.hitFlashTimer = 0;
    this.deathTimer = 0;
    this.deathBurstTriggered = false;
    // The same person in other clothes, and which of them they wear, or null.
    this.looks = new Map();
    this.look = null;
    // The animals this actor can turn into, and the one it is now, or null.
    this.shapes = new Map();
    this.shape = null;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.speed = speed;
    this.profileKey = profileKey;
    this.roomId = roomId;
    this.townPatrol = null;
    this.dead = false;
    this.awake = type === 'player';
    this.lootDropped = false;
    this.nameplate = type === 'enemy' || type === 'companion'
      ? createHealthNameplate(this)
      : type === 'npc'
        ? createTownNameplate(this)
        : null;
    this.play(type === 'player' ? ['idle'] : ['idle_combat', 'idle']);
  }

  // The same person, dressed another way. `look` is one of a branch in data/heroes.
  addLook(name, look) {
    const source = assets.get(look.assetKey);
    if (this.looks.has(name) || !source) return;
    const body = dressUp(source, look.height, look.weapons);
    if (look.halo) body.visual.traverse((part) => { if (part.isSkinnedMesh && !part.material.map) body.halo.push(part); });
    body.holder.visible = false;
    this.root.add(body.holder);
    this.looks.set(name, { ...this.ownBody(), ...body, mixer: new THREE.AnimationMixer(body.visual), actions: new Map() });
  }

  // Puts on one of them, or their first clothes again with null. Says whether anything changed.
  wearLook(name) {
    if (this.look === name || (name !== null && !this.looks.has(name))) return false;
    this.looks.set(this.look, this.shape ? this.person : this.ownBody());
    this.look = name;
    if (this.shape) {
      // An animal wears no clothes. The person does, once they are back.
      this.person = this.looks.get(name);
      return true;
    }
    this.enter(this.looks.get(name));
    this.setWeaponSheathed(this.weaponSheathed, { force: true });
    this.play(['idle'], { force: true });
    return true;
  }

  // Another body in the same place. `body` is one of the forms of a hero in data/heroes.
  addShape(name, body) {
    const source = assets.get(body.assetKey);
    if (this.shapes.has(name) || !source) return;
    const visual = SkeletonUtils.clone(source.scene);
    alignVisualToGround(visual, body.height);
    visual.traverse((part) => {
      if (!part.isMesh) return;
      part.material = part.material.clone();
      const color = body.colors[part.material.name];
      if (color) part.material.color.set(color);
      part.material.metalness = 0;
      part.material.roughness = 0.75;
    });
    installCharacterRimGlow(visual);
    const holder = new VisibilityGroup();
    holder.visible = false;
    holder.add(visual);
    this.root.add(holder);
    this.shapes.set(name, {
      ...this.ownBody(), name, holder, visual, mixer: new THREE.AnimationMixer(visual), clips: source.animations, actions: new Map(), height: body.height, words: body.clips, contact: body.contact, stride: body.stride,
    });
  }

  ownBody() {
    return Object.fromEntries(BODY_PARTS.map((part) => [part, this[part]]));
  }

  // Goes on in another body, and leaves the one before it.
  enter(next) {
    this.currentAction?.stop();
    this.holder.visible = false;
    for (const part of BODY_PARTS) this[part] = next[part];
    Object.assign(this, { currentAction: null, currentClipName: '', raisedFor: 0 });
    this.holder.visible = true;
  }

  // Turns into one of them, or back with null. Says whether anything changed.
  takeShape(name) {
    const next = name === null ? this.person : this.shapes.get(name);
    if (!next || (this.shape?.name ?? null) === name) return false;
    if (!this.shape) this.person = this.ownBody();
    this.enter(next);
    this.shape = name === null ? null : next;
    this.setWeaponSheathed(this.weaponSheathed, { force: true });
    this.play(['idle'], { force: true });
    return true;
  }

  setWeaponSheathed(sheathed, { force = false } = {}) {
    if (!this.backWeapon || (!force && this.weaponSheathed === sheathed)) return;
    this.weaponSheathed = sheathed;
    if (this.handWeapon) this.handWeapon.visible = !sheathed;
    this.backWeapon.visible = sheathed;
  }

  // The moves of the heroes swing a shield along with the arm. A tall one stays on its feet.
  keepShieldUpright() {
    const { x, y, z, w } = this.offHand.parent.getWorldQuaternion(handTurn);
    // How far up the two sides of the hand point that the shield can turn to.
    const across = 2 * (x * y + w * z);
    const along = 1 - 2 * (x * x + z * z);
    const reach = Math.hypot(across, along);
    if (reach < 0.2) return;
    this.offHand.rotation.set(0, -SHIELD_TURN * Math.abs(across / reach), -Math.atan2(across, along));
  }

  actionFor(clip) {
    if (!clip) return null;
    if (!this.actions.has(clip.name)) this.actions.set(clip.name, this.mixer.clipAction(clip));
    return this.actions.get(clip.name);
  }

  // With `landsIn`, a swing connects after that many seconds: a quick one skips
  // part of its wind-up, and a slow one holds the weapon up for longer.
  play(patterns, { once = false, force = false, speed = 1, landsIn = null } = {}) {
    const words = this.shape?.words;
    const clip = findClip(this.clips, words ? [words[ANIMAL_ACTS[patterns[0].toLowerCase()] ?? 'attack']] : patterns);
    if (!clip) return;
    if (!force && this.currentClipName === clip.name) {
      // The same run, but faster or slower.
      if (!once && speed !== this.strikeSpeed) {
        this.currentAction.setEffectiveTimeScale(speed);
        this.strikeSpeed = speed;
      }
      return;
    }
    const next = this.actionFor(clip);
    const previous = this.currentAction;
    if (previous && previous !== next) previous.fadeOut(0.11);
    const isOwnBlow = this.shape?.contact && clip.name === words.attack;
    const strike = timeStrike(clip.name, landsIn, speed, isOwnBlow ? { at: this.shape.contact, snap: DOWNSWING } : undefined);
    next.reset().setEffectiveTimeScale(strike.leadSpeed).fadeIn(0.11);
    next.time = strike.start;
    this.raisedFor = strike.leadSeconds;
    this.strikeSpeed = speed;
    if (once) {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = false;
    }
    next.play();
    this.currentAction = next;
    this.currentClipName = clip.name;
  }

  face(position) {
    const dx = position.x - this.root.position.x;
    const dz = position.z - this.root.position.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.001) this.root.rotation.y = Math.atan2(dx, dz);
  }

  faceDirection(direction) {
    if (Math.abs(direction.x) + Math.abs(direction.z) > 0.001) {
      this.root.rotation.y = Math.atan2(direction.x, direction.z);
    }
  }

  update(delta, animationInterval = 0) {
    if (this.raisedFor > 0) {
      this.raisedFor -= delta;
      if (this.raisedFor <= 0) this.currentAction.setEffectiveTimeScale(this.strikeSpeed);
    }
    if (animationInterval !== null) {
      this.animationAccumulator += delta;
      if (animationInterval <= 0 || this.animationAccumulator >= animationInterval) {
        this.mixer.update(this.animationAccumulator);
        this.animationAccumulator = 0;
        if (this.isOffHandUpright) this.keepShieldUpright();
      }
    }
    // foes.js keeps time for enemies.
    if (this.type === 'enemy') return;
    this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    this.attackLock = Math.max(0, this.attackLock - delta);
    tickStatuses(this, delta);
  }
}
