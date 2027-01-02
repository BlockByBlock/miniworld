// Draws everything once before anyone sees it, so nothing has to be prepared in a fight.
import * as THREE from 'three';
import { prepareIron, prepareShield } from '../bodies/character-fx.js';
import { JOURNEYS } from '../game/world-rules.js';
import { EFFECT_DROP } from '../scenery/town-scenery.js';
import { canvas } from './page.js';
import { ITEM_DEFS } from './world.js';
import { companionActors, enemies, heroActors, state } from './session.js';
import { camera, clickMarkers, combatFxRoot, drawGame, renderer, scene, townScene } from './stage.js';
import { player } from './hero.js';
import {
  asuraStage, berserkerProps, bladeTrail, building, cryptParticles, frostCages, gateFx, ghostPack, hitFlash, hostileReticle,
  huntProps, knightProps, mageProps, projectilePool, rogueProps, seaMaterial, seaProps, snowDome, telegraphPool, ultimateProps,
} from './building.js';
import { createLootModel } from './loot.js';

// One of everything that can lie on the floor, parked out of sight.
function createLootSamples() {
  const samples = new THREE.Group();
  for (const itemId of Object.keys(ITEM_DEFS)) samples.add(createLootModel(itemId));
  samples.position.y = -100;
  return samples;
}

// Shows or hides what waits for its moment, parked at y = -100.
function parkHeroEffects(visible) {
  for (const pool of [bladeTrail, ghostPack, berserkerProps, knightProps, mageProps, snowDome, huntProps, seaProps, frostCages, rogueProps, ultimateProps, asuraStage, projectilePool]) pool.setPrewarmVisible(visible);
}

// Those whose shapes come out of the models of the first journey, after the village has
// drawn the rest.
function parkLateEffects(visible) {
  for (const pool of [knightProps, huntProps, seaProps]) pool.setPrewarmVisible(visible);
}

function parkFoeEffects(visible) {
  for (const pool of [telegraphPool, hostileReticle]) pool.setPrewarmVisible(visible);
  gateFx.setPrewarmVisible(state.gates, visible);
}

function parkMarker(marker, visible) {
  marker.position.set(0, -100, 0);
  marker.visible = visible;
}

const warmupCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 20);
warmupCamera.position.set(0, -98, 6);
warmupCamera.lookAt(0, -100, 0);
const fullViewport = new THREE.Vector4();

// Draws what is parked into a corner. The rest of the canvas is black then, so whoever can
// see it gets the whole game in the same breath.
function drawParked(place) {
  renderer.getViewport(fullViewport);
  renderer.setViewport(0, 0, 32, 32);
  // Clearing would not stay in the corner by itself.
  renderer.setScissor(0, 0, 32, 32);
  renderer.setScissorTest(true);
  renderer.render(place, warmupCamera);
  renderer.setScissorTest(false);
  renderer.setViewport(fullViewport);
  if (canvas.style.visibility !== 'hidden') drawGame();
}

// Everything the village shows, and every effect of the heroes.
export async function prepareVillageGraphics() {
  const shown = [player.handWeapon].filter(Boolean).map((object) => [object, object.visible]);
  for (const [object] of shown) object.visible = true;
  townScene.add(combatFxRoot);
  parkHeroEffects(true);
  parkMarker(clickMarkers.meshes.town, true);
  await renderer.compileAsync(townScene, camera);
  drawParked(townScene);
  parkMarker(clickMarkers.meshes.town, false);
  parkHeroEffects(false);
  for (const [object, visible] of shown) object.visible = visible;
  // Village ground is level with everyone's feet; crypt tiles stand higher.
  combatFxRoot.position.y = -EFFECT_DROP;
}

// How much geometry goes to the graphics card before the game gets a turn.
const BYTES_PER_STEP = 1_000_000;
const bytesOf = ({ attributes, index }) => Object.values(attributes).reduce((sum, { array }) => sum + (array?.byteLength ?? 0), index?.array.byteLength ?? 0);

// Shaders first, then shapes, so neither a new room nor the first cast or drop
// makes anyone wait.
export function* prepareJourneyGraphics() {
  const lootSamples = createLootSamples();
  // No sea is in sight of the crypt, but its shader has to be ready by the shore.
  const seaSample = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), seaMaterial);
  lootSamples.add(seaSample);
  scene.add(lootSamples);
  const meshes = [];
  for (const root of [scene, combatFxRoot, player.root]) root.traverse((object) => { if (object.material) meshes.push(object); });
  yield;
  const compiled = new Set();
  const ready = [];
  for (const mesh of meshes) {
    const { geometry, material } = mesh;
    const key = `${[material].flat().map(({ uuid }) => uuid)}|${mesh.type}|${Boolean(mesh.instanceColor)}|${Object.keys(geometry.attributes)}`;
    if (compiled.has(key)) continue;
    compiled.add(key);
    ready.push(renderer.compileAsync(mesh, camera, scene));
    yield;
  }
  for (const { geometry } of meshes) {
    if (geometry.boundingSphere) continue;
    geometry.computeBoundingSphere();
    yield;
  }
  yield Promise.all(ready);

  const still = new THREE.Group();
  still.position.y = -100;
  scene.add(still);
  // Everything else in the crypt is far from this camera.
  const drawStep = () => {
    drawParked(scene);
    still.clear();
  };
  drawStep();
  yield;
  parkFoeEffects(true);
  parkMarker(clickMarkers.meshes.dungeon, true);
  cryptParticles.update(0, new Set([JOURNEYS[building.journey].entrance.roomId]), false);
  drawStep();
  parkMarker(clickMarkers.meshes.dungeon, false);
  parkFoeEffects(false);
  yield;
  // The hero is still in the village, and their effects are with them.
  parkLateEffects(true);
  drawParked(combatFxRoot.parent);
  parkLateEffects(false);
  yield;

  const seen = new Set();
  let bytes = 0;
  for (const mesh of meshes) {
    const { geometry, material } = mesh;
    if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh || seen.has(geometry)) continue;
    seen.add(geometry);
    const sample = new THREE.Mesh(geometry, material);
    sample.frustumCulled = false;
    still.add(sample);
    bytes += bytesOf(geometry);
    if (bytes < BYTES_PER_STEP) continue;
    bytes = 0;
    drawStep();
    yield;
  }
  drawStep();
  still.removeFromParent();
  lootSamples.removeFromParent();
  seaSample.geometry.dispose();
  yield;

  // Beasts and called enemies first appear in the middle of a fight. One of each
  // kind is enough, because the others share its shape.
  const kinds = new Map(enemies.map((enemy) => [enemy.assetKey, enemy]));
  // The white flash of a hit needs its own copy of every coat, armor of iron included.
  const knight = heroActors.get('knight');
  for (const body of [knight, ...knight.looks.values()]) {
    prepareShield(body);
    prepareIron(body);
  }
  for (const { shapes, looks } of heroActors.values()) for (const body of [...shapes.values(), ...looks.values()]) hitFlash.prepare(body);
  for (const actor of [...heroActors.values(), ...companionActors, ...new Map(enemies.map((enemy) => [enemy.profileKey, enemy])).values()]) hitFlash.prepare(actor);
  yield;
  for (const { root } of [...companionActors.filter((actor) => !actor.companion), ...kinds.values()]) {
    const home = root.position.clone();
    root.position.set(0, -100, 0);
    root.visible = true;
    drawParked(scene);
    root.position.copy(home);
    root.visible = false;
    yield;
  }
  // And the animals a hero can turn into, which wait inside of them.
  for (const { shapes } of heroActors.values()) {
    for (const { holder } of shapes.values()) {
      const { parent, visible } = holder;
      scene.add(holder);
      holder.position.set(0, -100, 0);
      holder.visible = true;
      drawParked(scene);
      parent.add(holder);
      holder.position.set(0, 0, 0);
      holder.visible = visible;
      yield;
    }
  }
}
