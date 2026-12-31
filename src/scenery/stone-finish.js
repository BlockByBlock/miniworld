import * as THREE from 'three';

// The matte surface of everything that stands still. It lights cheaper than the
// standard material the models come with, and reads the baked shade, so props sit
// on the ground instead of floating above it.

const VERTEX_HEAD = /* glsl */ `
  uniform vec4 uShadeArea;
  varying vec2 vShadeUv;
  varying float vShadeHeight;
  #ifdef SHADE_FLOOR
    varying vec4 vFloor;
  #endif
`;

const VERTEX_BODY = /* glsl */ `
  #include <fog_vertex>
  {
    vec4 shadePoint = vec4(transformed, 1.0);
    vec3 shadeNormal = objectNormal;
    #ifdef USE_INSTANCING
      shadePoint = instanceMatrix * shadePoint;
      shadeNormal = mat3(instanceMatrix) * shadeNormal;
    #endif
    shadePoint = modelMatrix * shadePoint;
    shadeNormal = normalize(mat3(modelMatrix) * shadeNormal);
    vShadeHeight = shadePoint.y;
    #ifdef SHADE_FLOOR
      vShadeUv = (shadePoint.xz - uShadeArea.xy) * uShadeArea.zw;
      // Each tile gets its own tint.
      #ifdef USE_INSTANCING
        vec2 tile = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
      #else
        vec2 tile = floor(shadePoint.xz * 0.5);
      #endif
      vFloor = vec4(shadePoint.xz, fract(sin(dot(tile, vec2(12.99, 78.23))) * 43758.5), fract(sin(dot(tile, vec2(39.35, 11.14))) * 24634.6));
    #else
      // Read the ground just in front of the surface, not the ground under it.
      vShadeUv = (shadePoint.xz + shadeNormal.xz * 0.35 - uShadeArea.xy) * uShadeArea.zw;
    #endif
  }
`;

const FRAGMENT_HEAD = /* glsl */ `
  uniform sampler2D uShade;
  varying vec2 vShadeUv;
  varying float vShadeHeight;
  #ifdef SHADE_FLOOR
    uniform sampler2D uNoise;
    uniform vec3 uVein;
    uniform float uVeinTime;
    varying vec4 vFloor;
  #endif
`;

const FRAGMENT_LIGHTS = /* glsl */ `
  vec4 baked = texture2D(uShade, vShadeUv);
  #ifdef SHADE_FLOOR
    float skyOpen = 1.0 - baked.g * 0.92;
    float moonOpen = (1.0 - baked.r) * (0.62 + baked.b * 2.1);
    vec4 grit = texture2D(uNoise, vFloor.xy * 0.045);
    // Old stone: every tile a little different, dirt in drifts and corners.
    float dirt = smoothstep(0.35, 0.8, grit.r + baked.g * 0.45 + (grit.b - 0.5) * 0.3);
    diffuseColor.rgb *= 0.82 + vFloor.z * 0.36;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 0.98, 0.84), vFloor.w * 0.55);
    diffuseColor.rgb *= mix(vec3(1.06), vec3(0.42, 0.38, 0.36), dirt);
  #else
    float skyOpen = 1.0 - baked.g * 0.95 * (1.0 - smoothstep(0.0, 1.25, vShadeHeight));
    float moonOpen = 1.0;
  #endif
`;

const LIGHTS_END = /* glsl */ `
  #include <lights_fragment_end>
  reflectedLight.indirectDiffuse *= skyOpen;
  reflectedLight.directDiffuse *= mix(1.0, skyOpen, 0.55);
  #ifdef SHADE_FLOOR
    if (baked.a > 0.01) {
      vec4 crack = texture2D(uNoise, vFloor.xy * 0.062);
      // Cracks close up towards the edge of each patch.
      float line = 1.0 - smoothstep(0.02, 0.03 + baked.a * 0.13, crack.g);
      float halo = 1.0 - smoothstep(0.0, 0.5, crack.g);
      float beat = 0.72 + 0.28 * sin(uVeinTime * 1.3 + crack.r * 9.0 + vFloor.x * 0.4);
      totalEmissiveRadiance += uVein * baked.a * beat * (line * 2.6 + halo * halo * 0.42);
    }
  #endif
`;

const lightsBegin = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= moonOpen;',
);
if (lightsBegin === THREE.ShaderChunk.lights_fragment_begin) throw new Error('The light shader no longer has the line baked shade hooks into.');

function receiveShade(material, uniforms, defines = {}) {
  Object.assign(material.defines ??= {}, defines);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
      .replace('#include <fog_vertex>', VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
      .replace('#include <lights_fragment_begin>', `${FRAGMENT_LIGHTS}\n${lightsBegin}`)
      .replace('#include <lights_fragment_end>', LIGHTS_END);
  };
  material.customProgramCacheKey = () => 'stone-finish';
  return material;
}

// One finish per scene, because each scene has its own shade. Asking twice for
// the same look returns the same material, so props can be joined.
export function createStoneFinish(shade, { noise, vein = new THREE.Color(0, 0, 0) } = {}) {
  const materials = new Map();
  const veins = { uNoise: { value: noise }, uVein: { value: vein }, uVeinTime: { value: 0 } };
  const remember = (key, create) => {
    if (!materials.has(key)) materials.set(key, create());
    return materials.get(key);
  };
  return {
    vein,
    // Textured props keep their picture. The rest carry color on their vertices.
    like({ map }) {
      return remember(map ? map.uuid : 'paint', () => receiveShade(
        new THREE.MeshLambertMaterial(map ? { map } : { vertexColors: true }), shade.uniforms,
      ));
    },
    // The same props in another color, such as an autumn tree in summer. It shares
    // the shader, and so does the next one.
    tinted: ({ map }, color) => remember(`tinted|${map.uuid}|${color}`, () => receiveShade(
      new THREE.MeshLambertMaterial({ map, color }), shade.uniforms,
    )),
    // For something that has to stand out in the dark.
    glowing: ({ map }, color) => remember(`glowing|${map.uuid}|${color}`, () => receiveShade(
      new THREE.MeshLambertMaterial({ map, emissive: color }), shade.uniforms,
    )),
    plain: (color) => remember(`plain|${color}`, () => receiveShade(new THREE.MeshLambertMaterial({ color }), shade.uniforms)),
    floor: ({ map }) => remember(`floor|${map.uuid}`, () => receiveShade(
      new THREE.MeshLambertMaterial({ map }), { ...shade.uniforms, ...veins }, { SHADE_FLOOR: '' },
    )),
    update(elapsed) {
      veins.uVeinTime.value = elapsed;
    },
  };
}
