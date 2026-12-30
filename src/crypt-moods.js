import * as THREE from 'three';

// The light each part of the way has: embers in the west, deep water in the east,
// gold in the Reliquary, violet dusk in the north, blood-magenta around the Warden,
// and a forest that goes from moonlight, past the raiders' fire, to first light
// on the road home. The shore starts at sundown and ends with the morning, after a
// night of green ghost light around the wreck. Ravenrest burns under a dark sky, until
// the crown is back and that morning comes for good. Walking between them blends one into
// the next. Only colors change, so nothing is recompiled.
const MOODS = {
  hub: { sky: 0x978bbd, ground: 0x2a1d1c, fill: 1.15, moon: 0xd2c8ff, key: 1.4, fog: 0x0d0b16, mist: 0x8a80a8, flame: 0xff7f1d, vein: 0x6f7dff, beam: 0x7f8cff },
  west: { sky: 0xb27a6c, ground: 0x32160f, fill: 1.12, moon: 0xffb896, key: 1.35, fog: 0x180a09, mist: 0xb06a4c, flame: 0xff5c16, vein: 0xff4a0e, beam: 0xff9a62 },
  east: { sky: 0x4c93ae, ground: 0x08202b, fill: 1.3, moon: 0x9adfff, key: 1.4, fog: 0x04141b, mist: 0x4fa6bd, flame: 0x22b8ff, vein: 0x1fd0f0, beam: 0x5fd4ff },
  // Treasure needs warm light, or its gold turns green.
  reliquary: { sky: 0xa89468, ground: 0x0d1e24, fill: 1.2, moon: 0xffe0a0, key: 1.5, fog: 0x100f0a, mist: 0xc8a050, flame: 0xffa21f, vein: 0xffae2e, beam: 0xffd070 },
  north: { sky: 0x7c68cc, ground: 0x190f2e, fill: 1.25, moon: 0xc6aeff, key: 1.45, fog: 0x0e0823, mist: 0x7c62c8, flame: 0x9a4dff, vein: 0x8b3dff, beam: 0xa58cff },
  warden: { sky: 0x80609a, ground: 0x260a26, fill: 1.15, moon: 0xf0d2ff, key: 1.6, fog: 0x170722, mist: 0xa04cc0, flame: 0xe0389a, vein: 0xff2a98, beam: 0xe08cff },
  forest: { sky: 0x5f86a8, ground: 0x0d1c1c, fill: 1.35, moon: 0xb8dcff, key: 2.1, fog: 0x0a1a24, mist: 0x5f9aa8, flame: 0xff8a2c, vein: 0x2fd0a0, beam: 0x9fd8e8 },
  camp: { sky: 0x7a7c8c, ground: 0x2a1a10, fill: 1.25, moon: 0xc8d8f4, key: 1.8, fog: 0x14181f, mist: 0xa87c50, flame: 0xff8a2c, vein: 0xff9a3c, beam: 0xffc888 },
  stones: { sky: 0x7a6cb0, ground: 0x141a2c, fill: 1.3, moon: 0xd0ccff, key: 2.1, fog: 0x12132a, mist: 0x7a70c8, flame: 0xff7a2c, vein: 0x7fa0ff, beam: 0xb0b8ff },
  road: { sky: 0xd89aa0, ground: 0x4a3038, fill: 1.55, moon: 0xffc890, key: 2.5, fog: 0x6a4650, mist: 0xe0a890, flame: 0xffa040, vein: 0xffc070, beam: 0xffd8a8 },
  shore: { sky: 0xaaa6bc, ground: 0x4c4244, fill: 1.5, moon: 0xffd6ac, key: 2.35, fog: 0x4c4658, mist: 0xd8b8a0, flame: 0xffa040, vein: 0x50c8c0, beam: 0xffd0a0 },
  pools: { sky: 0x5c98b0, ground: 0x142c34, fill: 1.4, moon: 0xa8e4f0, key: 2, fog: 0x12303c, mist: 0x70b8c0, flame: 0xffa040, vein: 0x30d8e8, beam: 0xa0f0f0 },
  wreckers: { sky: 0x7c7488, ground: 0x30201a, fill: 1.25, moon: 0xd0c4e4, key: 1.8, fog: 0x1c1a26, mist: 0xb08058, flame: 0xff8a2c, vein: 0xff9a3c, beam: 0xffc888 },
  harbor: { sky: 0x6a88b8, ground: 0x20242e, fill: 1.4, moon: 0xb8ccf8, key: 2, fog: 0x162238, mist: 0x7898c0, flame: 0xffa848, vein: 0x4098f0, beam: 0xffd090 },
  drowned: { sky: 0x5c8c9c, ground: 0x10242a, fill: 1.35, moon: 0xb0e0dc, key: 1.9, fog: 0x0a2428, mist: 0x58b0a0, flame: 0x50e8c0, vein: 0x28e0b8, beam: 0x90f0d8 },
  wreck: { sky: 0x44868e, ground: 0x0c2228, fill: 1.3, moon: 0x9ce4d6, key: 1.9, fog: 0x06201f, mist: 0x40c0a0, flame: 0x40f0c0, vein: 0x20f0c0, beam: 0x70ffe0 },
  dawn: { sky: 0xdcb0b0, ground: 0x5c4646, fill: 1.55, moon: 0xffdcb4, key: 2.5, fog: 0x7c5860, mist: 0xf0b8a0, flame: 0xffa848, vein: 0xffc878, beam: 0xffe0b0 },
  fallen: { sky: 0x6a6c9c, ground: 0x34201a, fill: 1.35, moon: 0xc4ccf4, key: 1.9, fog: 0x1c1826, mist: 0xb07858, flame: 0xff8a2c, vein: 0xff7a2c, beam: 0xffb878 },
  risen: { sky: 0x746c9c, ground: 0x2c1c28, fill: 1.35, moon: 0xd0c8f8, key: 2, fog: 0x1c1230, mist: 0xb060c0, flame: 0xffa040, vein: 0xe050d0, beam: 0xe0a0ff },
  wardenPhaseTwo: { sky: 0x924a6a, ground: 0x340714, fill: 1.1, moon: 0xffc2cc, key: 1.75, fog: 0x220612, mist: 0xd03a68, flame: 0xe0389a, vein: 0xff1a3c, beam: 0xff6a8a },
};

export const moodFor = (key) => MOODS[key] ?? MOODS.hub;

export function createMoodLighting(scene, moonDirection) {
  const fill = new THREE.HemisphereLight(MOODS.hub.sky, MOODS.hub.ground, MOODS.hub.fill);
  const moon = new THREE.DirectionalLight(MOODS.hub.moon, MOODS.hub.key);
  moon.position.copy(moonDirection);
  scene.add(fill, moon, moon.target);
  // The glow in the floor's cracks, and the light in the dusty air.
  const vein = new THREE.Color(MOODS.hub.vein);
  const beam = new THREE.Color(MOODS.hub.beam);
  // For what has its colors painted on, like the rock of the cavern: white leaves
  // them alone.
  const around = new THREE.Color(0xffffff);
  let target = MOODS.hub;
  // The light of an ultimate, which goes before the light of the room.
  let spell = null;
  // How far it has the place in its grip. Above 1 it takes a while to let go, so
  // that the camera is back before the grass is.
  let hush = 0;
  const HUSH_MOST = 2;
  const color = new THREE.Color();

  return {
    vein,
    beam,
    around,
    fill,
    moon,
    // From 0 to 1.
    get hush() {
      return Math.min(1, hush);
    },
    get mist() {
      return target.mist;
    },
    set(key) {
      target = moodFor(key);
    },
    // `light` has the fields of a mood that the scene itself is lit with, or is null.
    cast(light) {
      spell = light;
    },
    // For arriving somewhere at once.
    settle() {
      this.update(1e3);
    },
    update(delta) {
      const light = spell ?? target;
      hush = Math.min(HUSH_MOST, Math.max(0, hush + (spell ? delta * 4 : -delta)));
      const step = 1 - Math.exp(-delta * (spell ? 7 : 2.2));
      fill.color.lerp(color.set(light.sky), step);
      fill.groundColor.lerp(color.set(light.ground), step);
      fill.intensity += (light.fill - fill.intensity) * step;
      moon.color.lerp(color.set(light.moon), step);
      moon.intensity += (light.key - moon.intensity) * step;
      vein.lerp(color.set(target.vein), step);
      beam.lerp(color.set(target.beam), step);
      around.lerp(color.set(spell?.sky ?? 0xffffff).multiplyScalar(spell ? 0.3 : 1), step);
      scene.fog.color.lerp(color.set(light.fog), step);
      scene.background.lerp(color, step);
    },
  };
}
