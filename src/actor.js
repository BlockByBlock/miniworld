import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { installCharacterRimGlow } from './character-fx.js';
import { createRelicBladeSparks } from './combat-vfx.js';
import { VisibilityGroup } from './visibility-group.js';
import { tickStatuses } from './game/world-rules.js';
import { alignVisualToGround, assets } from './models.js';

// When the blow or the spell goes off in each clip, in seconds from the clip's start.
const CLIP_CONTACT = {
  '1H_Melee_Attack_Chop': 0.59,
  '1H_Melee_Attack_Slice_Diagonal': 0.41,
  '2H_Melee_Attack_Chop': 0.83,
  Dualwield_Melee_Attack_Chop: 0.5,
  Spellcast_Raise: 0.47,
  Spellcast_Shoot: 0.24,
};
// The part of a swing that is always fast, however long the weapon was raised.
const DOWNSWING = 0.09;

function findClip(clips, patterns) {
  const wanted = patterns.map((pattern) => pattern.toLowerCase());
  const exact = wanted.map((name) => clips.find((clip) => clip.name.toLowerCase() === name)).find(Boolean);
  if (exact) return exact;
  return clips.find((clip) => {
    const name = clip.name.toLowerCase();
    return wanted.some((pattern) => name.includes(pattern));
  });
}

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
    if (Array.isArray(child.material)) child.material = child.material.map((material) => material.clone());
    else if (child.material) child.material = child.material.clone();
  });
  attachmentPoint.add(equipment);
  return equipment;
}

function createHealthNameplate(actor) {
  const element = document.createElement('div');
  element.className = `enemy-nameplate is-hidden${actor.type === 'companion' ? ' is-companion' : ''}`;
  const name = document.createElement('span');
  name.className = 'enemy-nameplate-name';
  name.textContent = actor.name;
  const healthTrack = document.createElement('div');
  healthTrack.className = 'enemy-nameplate-track';
  const healthFillElement = document.createElement('span');
  healthTrack.append(healthFillElement);
  const cast = document.createElement('div');
  cast.className = 'enemy-cast is-hidden';
  const castLabel = document.createElement('span');
  castLabel.className = 'enemy-cast-label';
  const castTrack = document.createElement('div');
  castTrack.className = 'enemy-cast-track';
  const castFill = document.createElement('span');
  castTrack.append(castFill);
  cast.append(castLabel, castTrack);
  element.append(name, healthTrack, cast);
  document.body.append(element);
  return { element, healthFill: healthFillElement, cast, castLabel, castFill };
}

function createTownNameplate(actor) {
  const element = document.createElement('div');
  element.className = 'town-nameplate is-hidden';
  const name = document.createElement('span');
  name.className = 'town-nameplate-name';
  name.textContent = actor.name;
  const role = document.createElement('small');
  role.className = 'town-nameplate-role';
  role.textContent = actor.role;
  element.append(name, role);
  document.body.append(element);
  return { element };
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
    this.role = role;
    this.type = type;
    this.root = new VisibilityGroup();
    this.root.userData.actor = this;
    this.root.position.copy(position);
    this.spawnPosition = position.clone();
    this.visual = SkeletonUtils.clone(source.scene);
    alignVisualToGround(this.visual, height);
    installCharacterRimGlow(this.visual);
    this.handWeapon = null;
    this.backWeapon = null;
    this.weaponSparks = null;
    this.weaponSheathed = false;
    if (weapons?.main) {
      const { assetKey: weaponKey, stow } = weapons.main;
      this.handWeapon = attachEquipment(this.visual, weaponKey, 'handslot.r');
      if (this.handWeapon) {
        this.weaponSparks = createRelicBladeSparks();
        this.handWeapon.add(this.weaponSparks.object);
      }
      // Only a weapon with somewhere to go is put away between fights.
      if (stow) {
        this.backWeapon = attachEquipment(this.visual, weaponKey, 'chest', { scale: 1.05, ...stow });
        this.setWeaponSheathed(true);
      }
    }
    if (weapons?.off) attachEquipment(this.visual, weapons.off.assetKey, 'handslot.l');
    this.root.add(this.visual);
    sceneRoot.add(this.root);

    this.mixer = new THREE.AnimationMixer(this.visual);
    // Heroes and villagers share one skeleton, so their clips are stored once.
    this.clips = source.animations?.length ? source.animations : assets.get('heroClips').animations;
    this.actions = new Map();
    this.currentAction = null;
    this.currentClipName = '';
    this.raisedFor = 0;
    this.attackLock = 0;
    this.attackTimer = 0;
    this.attackCooldown = 0;
    this.pendingAction = null;
    this.pendingEnemyAttack = null;
    this.animationAccumulator = 0;
    this.frozenTimer = 0;
    this.burnTimer = 0;
    this.burnDps = 0;
    this.burnTickAccum = 0;
    this.burnCarry = 0;
    this.stunTimer = 0;
    this.victim = null;
    this.hitFlashTimer = 0;
    this.specialCooldown = profileKey === 'warden' ? 3.5 : 0;
    this.bossPhase = profileKey === 'warden' ? 1 : 0;
    this.deathTimer = 0;
    this.deathBurstTriggered = false;
    this.height = height;
    this.baseMaxHp = maxHp;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.speed = speed;
    this.profileKey = profileKey;
    this.roomId = roomId;
    this.townPatrol = null;
    this.dead = false;
    this.awake = type === 'player';
    this.evading = false;
    this.lootDropped = false;
    this.nameplate = type === 'enemy' || type === 'companion'
      ? createHealthNameplate(this)
      : type === 'npc'
        ? createTownNameplate(this)
        : null;
    this.play(type === 'player' ? ['idle'] : ['idle_combat', 'idle']);
  }

  setWeaponSheathed(sheathed) {
    if (!this.backWeapon || this.weaponSheathed === sheathed) return;
    this.weaponSheathed = sheathed;
    if (this.handWeapon) this.handWeapon.visible = !sheathed;
    this.backWeapon.visible = sheathed;
  }

  setWeaponColor(color) {
    const tint = new THREE.Color(color ?? '#d8c6a5');
    for (const weapon of [this.handWeapon, this.backWeapon]) {
      weapon?.traverse((child) => {
        if (!child.isMesh) return;
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) {
          if (!material) continue;
          if ('emissive' in material) material.emissive.copy(tint).multiplyScalar(color ? 0.55 : 0);
          if ('emissiveIntensity' in material) material.emissiveIntensity = color ? 1.15 : 0;
        }
      });
    }
    this.weaponSparks?.setColor(color);
  }

  actionFor(clip) {
    if (!clip) return null;
    if (!this.actions.has(clip.name)) this.actions.set(clip.name, this.mixer.clipAction(clip));
    return this.actions.get(clip.name);
  }

  // With `landsIn`, a swing connects after that many seconds: a quick one skips
  // part of its wind-up, and a slow one holds the weapon up for longer.
  play(patterns, { once = false, force = false, speed = 1, landsIn = null } = {}) {
    const clip = findClip(this.clips, patterns);
    if (!clip) return;
    if (!force && this.currentClipName === clip.name) return;
    const next = this.actionFor(clip);
    const previous = this.currentAction;
    if (previous && previous !== next) previous.fadeOut(0.11);
    next.reset().setEffectiveTimeScale(speed).fadeIn(0.11);
    this.raisedFor = 0;
    const contact = CLIP_CONTACT[clip.name];
    if (landsIn !== null && contact) {
      if (landsIn * speed <= contact) {
        next.time = contact - landsIn * speed;
      } else {
        this.raisedFor = landsIn - DOWNSWING;
        next.setEffectiveTimeScale((contact - DOWNSWING) / this.raisedFor);
      }
    }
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
      if (this.raisedFor <= 0) this.currentAction.setEffectiveTimeScale(1);
    }
    if (animationInterval !== null) {
      this.animationAccumulator += delta;
      if (animationInterval <= 0 || this.animationAccumulator >= animationInterval) {
        this.mixer.update(this.animationAccumulator);
        this.animationAccumulator = 0;
      }
    }
    this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    this.attackLock = Math.max(0, this.attackLock - delta);
    tickStatuses(this, delta);
    this.specialCooldown = Math.max(0, this.specialCooldown - delta);
  }
}
