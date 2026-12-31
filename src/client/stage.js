// What the picture is made with: the renderer, the two scenes, the camera, and the lights.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { createClickMarkers } from '../ui/click-marker.js';
import { createDungeonLights } from '../scenery/dungeon-lights.js';
import { createNameplates } from '../ui/nameplates.js';
import { detectSoftwareRenderer, drawnCorner } from '../optimization-contracts.js';
import { DUSK } from '../scenery/town-scenery.js';
import { canvas } from './page.js';
import { MAX_RENDER_PIXEL_RATIO, MAX_RENDER_PIXELS } from './world.js';
import { settings, state, visibleZoneIds } from './session.js';

export const dungeonScene = new THREE.Scene();
// Ability effects belong to whichever scene the hero is in.
export const combatFxRoot = new THREE.Group();
export const townScene = new THREE.Scene();
export const scene = dungeonScene;
export const clickMarkers = createClickMarkers({ town: townScene, dungeon: dungeonScene });
export const dungeonLights = createDungeonLights(dungeonScene, { visibleZoneIds, isCalm: () => settings.reducedMotion });
dungeonScene.background = new THREE.Color('#090b14');
dungeonScene.fog = new THREE.FogExp2('#090b14', 0.018);
townScene.background = new THREE.Color(DUSK);
// The same kind of fog and number of lights as the crypt, so both scenes share
// their compiled materials.
townScene.fog = new THREE.FogExp2(DUSK, 0.0175);

export const camera = new THREE.PerspectiveCamera(43, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(10.6, 11.5, 12.2);

export function rendererPixelRatio() {
  const viewportPixels = Math.max(1, window.innerWidth * window.innerHeight);
  const pixelBudgetRatio = Math.sqrt(MAX_RENDER_PIXELS / viewportPixels);
  return Math.max(0.5, Math.min(window.devicePixelRatio, MAX_RENDER_PIXEL_RATIO, pixelBudgetRatio));
}

// A canvas that changes its size starts out empty, and some browsers show that as a black
// flash. So it keeps its size, and a slow computer draws into a corner of it that is
// stretched over the window.
export function applySharpness() {
  const { width, height, stretchX, stretchY } = drawnCorner({
    width: window.innerWidth, height: window.innerHeight, pixelRatio: renderer.getPixelRatio(), scale: state.resolutionScale,
  });
  renderer.setViewport(0, 0, width, height);
  canvas.style.transform = state.resolutionScale === 1 ? '' : `scale(${stretchX}, ${stretchY})`;
}

export let renderer;
export let controls;
export let gpuRendererName = '';
export let softwareRenderer = false;
export const loader = new GLTFLoader();

export function initializeRenderer() {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(rendererPixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  try {
    const gl = renderer.getContext();
    const debugInfo = gl?.getExtension('WEBGL_debug_renderer_info');
    gpuRendererName = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl?.getParameter(gl.RENDERER) ?? '');
    softwareRenderer = detectSoftwareRenderer(gpuRendererName);
  } catch {
    gpuRendererName = '';
    softwareRenderer = false;
  }

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 7;
  controls.maxDistance = 32;
  controls.minPolarAngle = THREE.MathUtils.degToRad(32);
  controls.maxPolarAngle = THREE.MathUtils.degToRad(78);
  controls.target.set(0, 0.8, 0);
  controls.update();

  const ktx2Loader = new KTX2Loader().setTranscoderPath('/basis/');
  ktx2Loader.detectSupport(renderer);
  loader.setKTX2Loader(ktx2Loader);
  loader.setMeshoptDecoder(MeshoptDecoder);
}

export const clock = new THREE.Clock();
export const tempVector = new THREE.Vector3();
export const tempColor = new THREE.Color();
export const movementDirection = new THREE.Vector3();
export const cameraForward = new THREE.Vector3();
export const cameraRight = new THREE.Vector3();
export const worldUp = new THREE.Vector3(0, 1, 0);
// Asking the window for its size makes the browser lay out the page first.
export const viewport = { width: window.innerWidth, height: window.innerHeight };
export const nameplates = createNameplates({ camera, viewport });

export const drawGame = () => renderer.render(state.mode === 'town' ? townScene : dungeonScene, camera);
// Who waits for the next picture of the game.
export const frameWatchers = [];
