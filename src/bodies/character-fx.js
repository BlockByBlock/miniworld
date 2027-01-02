import * as THREE from 'three';

const RIM_MARKER = 'CRYPT_PBR_RIM_V1';
const RIM_CACHE_KEY = 'crypt-pbr-rim-v1';
const rimPatchedMaterials = new WeakSet();

const rimUniforms = {
  uRimColor: { value: new THREE.Color(0xe8b47c) },
  uRimBoost: { value: 0.95 },
  uFill: { value: 0 },
};

const RIM_MOODS = {
  town: { color: 0xdbe8d8, boost: 0.45, fill: 0.04 },
  hub: { color: 0xe8b47c, boost: 0.95 },
  west: { color: 0xd99272, boost: 1.0 },
  east: { color: 0x7ccce6, boost: 1.05 },
  north: { color: 0xa992ea, boost: 1.05 },
  reliquary: { color: 0xffd58a, boost: 1 },
  warden: { color: 0xd58aff, boost: 1.15 },
  forest: { color: 0x8fd8c0, boost: 1.05 },
  camp: { color: 0xf0b070, boost: 1.05 },
  stones: { color: 0xa8a4f0, boost: 1.1 },
  road: { color: 0xc8d4b0, boost: 1 },
  shore: { color: 0xf0c0a0, boost: 1 },
  pools: { color: 0x90e0e0, boost: 1.05 },
  wreckers: { color: 0xf0b070, boost: 1.05 },
  harbor: { color: 0x98b8f0, boost: 1.05 },
  drowned: { color: 0x7ae0c8, boost: 1.1 },
  wreck: { color: 0x60f0d0, boost: 1.2 },
  dawn: { color: 0xf4d0b0, boost: 1 },
  fallen: { color: 0xf0a878, boost: 1.1 },
  risen: { color: 0xe898e0, boost: 1.2 },
  wardenPhaseTwo: { color: 0xf078a0, boost: 1.35 },
};

// Patches a shared MeshStandardMaterial once with a lightweight view-dependent
// Fresnel rim and a little fill so characters pop off dark stonework without cloning
// materials per actor.
function patchRimGlowMaterial(material) {
  if (!material?.isMeshStandardMaterial || rimPatchedMaterials.has(material)) return;
  rimPatchedMaterials.add(material);
  const previousCompile = material.onBeforeCompile.bind(material);
  const previousCacheKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile(shader, renderer);
    if (shader.fragmentShader.includes(RIM_MARKER)) return;
    if (!shader.fragmentShader.includes('#include <common>')
      || !shader.fragmentShader.includes('#include <lights_fragment_begin>')) {
      return;
    }
    shader.uniforms.uRimColor = rimUniforms.uRimColor;
    shader.uniforms.uRimBoost = rimUniforms.uRimBoost;
    shader.uniforms.uFill = rimUniforms.uFill;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
// ${RIM_MARKER}
uniform vec3 uRimColor;
uniform float uRimBoost;
uniform float uFill;`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        `#include <lights_fragment_begin>
totalEmissiveRadiance += uRimColor * 0.24 * uRimBoost *
  pow(1.0 - saturate(dot(normal, geometryViewDir)), 2.8) + diffuseColor.rgb * uFill;`,
      );
  };
  material.customProgramCacheKey = () => `${previousCacheKey()}|${RIM_CACHE_KEY}`;
}

export function installCharacterRimGlow(root) {
  root.traverse((child) => {
    if (!child.isMesh || !child.material) return;
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) {
      // Unify FrontSide skeletons with DoubleSide heroes/custom models so both share
      // the same compiled WebGL shader programs (map and glow variants).
      if (child.isSkinnedMesh && material.isMeshStandardMaterial && !material.vertexColors && (material.map || material.emissive.getHex() !== 0)) {
        material.side = THREE.DoubleSide;
      }
      patchRimGlowMaterial(material);
    }
  });
}

export function setCharacterRimMood(moodKey) {
  const mood = RIM_MOODS[moodKey] ?? RIM_MOODS.hub;
  rimUniforms.uRimColor.value.setHex(mood.color);
  rimUniforms.uRimBoost.value = mood.boost;
  // A little light of their own, so nobody is lost in a dark corner.
  rimUniforms.uFill.value = mood.fill ?? 0.22;
}

// Reuses one flash-material clone per unique base material (at most ~6 across
// all character GLBs) instead of cloning materials for every enemy spawn.
export function createHitFlashController() {
  const flashCloneByBase = new Map();
  const activeActors = new Set();

  function getFlashMaterial(base) {
    if (!base?.isMeshStandardMaterial) return base;
    let clone = flashCloneByBase.get(base);
    if (!clone) {
      clone = base.clone();
      clone.emissive = new THREE.Color(0xffe6cc);
      clone.emissiveIntensity = 0.3;
      patchRimGlowMaterial(clone);
      flashCloneByBase.set(base, clone);
    }
    return clone;
  }

  // Makes the copies this actor will need, so none is made in a fight.
  function prepare(actor) {
    actor.visual.traverse(({ isMesh, material, userData }) => {
      if (!isMesh || !material || userData.skipHitFlash) return;
      for (const base of [material].flat()) {
        getFlashMaterial(base);
        if (armors.has(base)) getFlashMaterial(armors.get(base));
      }
    });
  }

  function applyFlash(actor, active) {
    actor.visual.traverse((child) => {
      if (!child.isMesh || !child.material || child.userData.skipHitFlash) return;
      if (active) {
        if (!child.userData.baseMaterial) child.userData.baseMaterial = child.material;
        const base = child.userData.baseMaterial;
        child.material = Array.isArray(base)
          ? base.map(getFlashMaterial)
          : getFlashMaterial(base);
      } else if (child.userData.baseMaterial) {
        child.material = child.userData.baseMaterial;
      }
    });
  }

  function trigger(actor, duration = 0.11) {
    if (!actor?.visual) return;
    actor.hitFlashTimer = duration;
    if (!activeActors.has(actor)) {
      applyFlash(actor, true);
      activeActors.add(actor);
    }
  }

  function update(delta) {
    for (const actor of activeActors) {
      actor.hitFlashTimer = Math.max(0, (actor.hitFlashTimer ?? 0) - delta);
      if (actor.hitFlashTimer <= 0 || !actor.root.visible) {
        applyFlash(actor, false);
        activeActors.delete(actor);
      }
    }
  }

  function clear() {
    for (const actor of activeActors) {
      actor.hitFlashTimer = 0;
      applyFlash(actor, false);
    }
    activeActors.clear();
  }

  return {
    prepare,
    trigger,
    update,
    clear,
  };
}

// Merged 4-chevron inward-pointing ticks geometry for the hostile reticle.
function buildChevronTicksGeometry(innerR = 0.92, outerR = 1.2, halfWidth = 0.14) {
  const positions = [];
  for (let i = 0; i < 4; i += 1) {
    const angle = (i * Math.PI) / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const px = -sin;
    const pz = cos;
    // Tip points inward toward target center.
    positions.push(
      cos * innerR, 0, sin * innerR,
      cos * outerR + px * halfWidth, 0, sin * outerR + pz * halfWidth,
      cos * outerR - px * halfWidth, 0, sin * outerR - pz * halfWidth,
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

// Merged dashed outer ring for elite/boss targets (the Crypt Warden).
function buildDashedRingGeometry(innerR = 1.28, outerR = 1.38, dashCount = 16, fillFraction = 0.56) {
  const positions = [];
  const step = (Math.PI * 2) / dashCount;
  const arc = step * fillFraction;
  for (let i = 0; i < dashCount; i += 1) {
    const a0 = i * step;
    const a1 = a0 + arc;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    positions.push(
      c0 * innerR, 0, s0 * innerR,
      c1 * outerR, 0, s1 * outerR,
      c0 * outerR, 0, s0 * outerR,
      c0 * innerR, 0, s0 * innerR,
      c1 * innerR, 0, s1 * innerR,
      c1 * outerR, 0, s1 * outerR,
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

// Multi-part hostile crimson/gold selection reticle that cleanly separates
// targeted enemies from purple loot visuals.
// It lies on the floor, so only its top is drawn. Both sides would take two passes,
// and a shader for the one that nobody sees.
export function createHostileReticle(scene) {
  const root = new THREE.Group();
  root.name = 'selected-target-marker';
  root.visible = false;

  const discGeo = new THREE.CircleGeometry(0.84, 28);
  discGeo.rotateX(-Math.PI / 2);
  const discMat = new THREE.MeshBasicMaterial({
    color: 0xd94444,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.renderOrder = 2;
  root.add(disc);

  const ringGeo = new THREE.RingGeometry(0.76, 0.88, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xe8564a,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.renderOrder = 3;
  root.add(ring);

  const ticksMat = new THREE.MeshBasicMaterial({
    color: 0xf6cf7c,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ticks = new THREE.Mesh(buildChevronTicksGeometry(), ticksMat);
  ticks.renderOrder = 3;
  root.add(ticks);

  const bossRingMat = new THREE.MeshBasicMaterial({
    color: 0xf27a8e,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const bossRing = new THREE.Mesh(buildDashedRingGeometry(), bossRingMat);
  bossRing.visible = false;
  bossRing.renderOrder = 3;
  root.add(bossRing);

  scene.add(root);

  function hide() {
    root.visible = false;
  }

  function update(target, delta, elapsed) {
    if (!target) {
      root.visible = false;
      return;
    }
    const isBoss = target.boss === true;
    const baseScale = isBoss ? 1.35 : 0.96;
    const pulse = baseScale * (1 + Math.sin(elapsed * 5.2) * 0.035);
    root.visible = true;
    root.position.set(target.root.position.x, 0.176, target.root.position.z);
    root.scale.setScalar(pulse);
    ticks.rotation.y += delta * 1.15;
    bossRing.visible = isBoss;
    if (isBoss) bossRing.rotation.y -= delta * 0.7;
    ringMat.opacity = 0.76 + Math.sin(elapsed * 6.5) * 0.12;
    discMat.opacity = 0.13 + Math.sin(elapsed * 4.5) * 0.04;
  }

  function setPrewarmVisible(visible) {
    root.position.set(0, visible ? -100 : 0, 0);
    bossRing.visible = visible;
    root.visible = visible;
  }

  return {
    root,
    hide,
    update,
    setPrewarmVisible,
  };
}

// --- a giant made of iron ----------------------------------------------------------

// The same clothes, all in one color. A picture of a single dot, so that the shader
// stays the one the hero already wears.
const iron = new THREE.DataTexture(new Uint8Array([124, 136, 160, 255]), 1, 1);
iron.colorSpace = THREE.SRGBColorSpace;
iron.needsUpdate = true;
// A copy, because others in the village wear the same clothes as the hero.
const armors = new Map();
let whoIsIron = null;

const isCloth = (material) => Boolean(material?.isMeshStandardMaterial && material.map);

function armorFor(material) {
  let armor = armors.get(material);
  if (!armor) {
    armor = material.clone();
    armor.map = iron;
    armor.roughness = 0.42;
    // Only where the original glows. A sword and a shield do not, and with the glow
    // their copy would need a shader of its own.
    if (rimPatchedMaterials.has(material)) patchRimGlowMaterial(armor);
    armors.set(material, armor);
  }
  return armor;
}

// Makes the copies beforehand, so none is made in a fight. An actor, or one of their looks.
export function prepareIron({ visual }) {
  visual.traverse(({ material }) => { if (isCloth(material)) armorFor(material); });
}

export function wearIron(actor, isIron) {
  if (isIron === (whoIsIron === actor)) return;
  whoIsIron = isIron ? actor : null;
  actor.visual.traverse((part) => {
    const { userData } = part;
    const worn = userData.baseMaterial ?? part.material;
    if (isIron ? !isCloth(worn) : !userData.cloth) return;
    const next = isIron ? armorFor(worn) : userData.cloth;
    userData.cloth = isIron ? worn : null;
    // In the middle of the white flash of a hit, the flash puts it on when it is over.
    if (part.material === worn) part.material = next;
    if (userData.baseMaterial) userData.baseMaterial = next;
  });
}

// The glow of a shield that is about to let go of everything in it.
const FORCE_COLOR = 0x7fa6ff;
const shieldSteel = new WeakMap();

// A copy of its steel, because every guard carries the same. Before prepareIron(), so that
// the shield of a giant gets iron of its own, too.
export function prepareShield({ offHand }) {
  if (!offHand || shieldSteel.has(offHand)) return;
  const copies = new Map();
  offHand.traverse((part) => {
    // What shines on a shield by itself goes on doing so.
    if (!part.isMesh || !isCloth(part.material)) return;
    const { material } = part;
    if (!copies.has(material)) {
      const copy = material.clone();
      copy.emissive.set(FORCE_COLOR);
      copy.emissiveIntensity = 0;
      copies.set(material, copy);
    }
    part.material = copies.get(material);
  });
  shieldSteel.set(offHand, [...copies.values()]);
}

// `share` is how full it is. All of it makes the shield pulse.
export function chargeShield(actor, share, time) {
  const glow = share >= 1 ? 1 + Math.sin(time * 9) * 0.25 : share * share * 0.7;
  for (const steel of shieldSteel.get(actor.offHand) ?? []) {
    steel.emissiveIntensity = glow;
    const armor = armors.get(steel);
    if (armor) armor.emissiveIntensity = glow;
  }
}

// Lit a little from inside, in a coat that no other animal of its kind wears. `coats`
// holds what those who look alike have in common.
export function wearOwnCoat(actor, coats, { glow }) {
  actor.visual.traverse((part) => {
    if (!part.isMesh || !part.material?.emissive) return;
    if (!coats.has(part.material)) {
      const coat = part.material.clone();
      coat.emissive.set(glow);
      coat.emissiveIntensity = 0.03;
      coats.set(part.material, coat);
    }
    part.material = coats.get(part.material);
  });
  installCharacterRimGlow(actor.visual);
}

// One of its kind, out of ice or stone, and lit a little from inside.
export function carveOutOf(actor, { color, glow, light }) {
  actor.visual.traverse((part) => {
    if (!part.isMesh) return;
    part.material = part.material.clone();
    // Eyes that shine by themselves go on shining, in the color of the glow.
    if (!part.material.emissive) {
      part.material.color.set(glow);
      return;
    }
    part.material.color.set(color).multiplyScalar(1.7);
    part.material.metalness = 0;
    part.material.roughness = 0.2;
    part.material.emissive.set(glow);
    part.material.emissiveIntensity = light;
  });
  installCharacterRimGlow(actor.visual);
}
