import * as THREE from 'three';

// The light each wing of the crypt has: embers in the west, deep water in the
// east, gold in the Reliquary, violet dusk in the north, and blood-magenta around
// the Warden. Walking
// between them blends one into the next. Only colors change, so nothing is
// recompiled.
const MOODS = {
  hub: { sky: 0x978bbd, ground: 0x2a1d1c, fill: 1.15, moon: 0xd2c8ff, key: 1.4, fog: 0x0d0b16, mist: 0x8a80a8, flame: 0xff7f1d, vein: 0x6f7dff, beam: 0x7f8cff },
  west: { sky: 0xb27a6c, ground: 0x32160f, fill: 1.12, moon: 0xffb896, key: 1.35, fog: 0x180a09, mist: 0xb06a4c, flame: 0xff5c16, vein: 0xff4a0e, beam: 0xff9a62 },
  east: { sky: 0x4c93ae, ground: 0x08202b, fill: 1.3, moon: 0x9adfff, key: 1.4, fog: 0x04141b, mist: 0x4fa6bd, flame: 0x22b8ff, vein: 0x1fd0f0, beam: 0x5fd4ff },
  // Treasure needs warm light, or its gold turns green.
  reliquary: { sky: 0xa89468, ground: 0x0d1e24, fill: 1.2, moon: 0xffe0a0, key: 1.5, fog: 0x100f0a, mist: 0xc8a050, flame: 0xffa21f, vein: 0xffae2e, beam: 0xffd070 },
  north: { sky: 0x7c68cc, ground: 0x190f2e, fill: 1.25, moon: 0xc6aeff, key: 1.45, fog: 0x0e0823, mist: 0x7c62c8, flame: 0x9a4dff, vein: 0x8b3dff, beam: 0xa58cff },
  warden: { sky: 0x80609a, ground: 0x260a26, fill: 1.15, moon: 0xf0d2ff, key: 1.6, fog: 0x170722, mist: 0xa04cc0, flame: 0xe0389a, vein: 0xff2a98, beam: 0xe08cff },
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
  let target = MOODS.hub;
  const color = new THREE.Color();

  return {
    vein,
    beam,
    get mist() {
      return target.mist;
    },
    set(key) {
      target = moodFor(key);
    },
    update(delta) {
      const step = 1 - Math.exp(-delta * 2.2);
      fill.color.lerp(color.set(target.sky), step);
      fill.groundColor.lerp(color.set(target.ground), step);
      fill.intensity += (target.fill - fill.intensity) * step;
      moon.color.lerp(color.set(target.moon), step);
      moon.intensity += (target.key - moon.intensity) * step;
      vein.lerp(color.set(target.vein), step);
      beam.lerp(color.set(target.beam), step);
      scene.fog.color.lerp(color.set(target.fog), step);
      scene.background.lerp(color, step);
    },
  };
}
