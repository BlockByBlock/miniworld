// The shader of two things that are hardly ever up: the dome of ice around a Mage and the black
// stage of a Master Assassin. They share one, because every shader costs time at the start.
import * as THREE from 'three';

const VERT = /* glsl */`
uniform float uIsStage;
varying vec3 vNormalView;
varying vec3 vToCamera;
varying vec3 vLocal;
attribute vec4 aPlace;
attribute vec4 aLook;
attribute vec4 aCell;
uniform vec3 uFoe;
varying vec2 vAt;
varying vec2 vUv;
varying vec3 vLook;

void dome() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vNormalView = normalize(normalMatrix * normal);
  vToCamera = normalize(-view.xyz);
  vLocal = position;
  gl_Position = projectionMatrix * view;
}

void stage() {
  vAt = position.xy;
  vUv = aCell.xy + (position.xy * 0.5 + 0.5) * aCell.zw;
  vLook = aLook.yzw;
  if (aLook.y < 0.5) {
    gl_Position = vec4(position.xy, 0.0, 1.0);
    return;
  }
  vec4 foe = projectionMatrix * viewMatrix * vec4(uFoe, 1.0);
  // Near the middle, so that nothing of it is cut off.
  vec2 middle = clamp(foe.xy / max(foe.w, 0.01), vec2(-0.3, -0.05), vec2(0.3, 0.0));
  vec2 flat2 = position.xy * aPlace.zw;
  float s = sin(aLook.x);
  float c = cos(aLook.x);
  vec2 turned = vec2(flat2.x * c - flat2.y * s, flat2.x * s + flat2.y * c) + aPlace.xy;
  // Round stays round on a wide screen.
  turned.x *= projectionMatrix[0][0] / projectionMatrix[1][1];
  gl_Position = vec4(middle + turned, 0.0, 1.0);
}
void main() {
  if (uIsStage > 0.5) stage();
  else dome();
}
`;

const FRAG = /* glsl */`
precision highp float;
uniform float uIsStage;
uniform float uTime;
uniform float uBuild;
uniform float uHit;
uniform float uEnding;
uniform vec3 uColor;
varying vec3 vNormalView;
varying vec3 vToCamera;
varying vec3 vLocal;
uniform sampler2D uSheet;
varying vec2 vAt;
varying vec2 vUv;
varying vec3 vLook;

float hexEdge(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 cell = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - cell.xy * s, p - (cell.zw + 0.5) * s);
  vec2 q = abs(dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw);
  return 0.5 - max(dot(q, s * 0.5), q.x);
}

void dome() {
  float height = vLocal.y * 0.5 + 0.5;
  if (height > uBuild) discard;
  float rim = pow(max(1.0 - abs(dot(normalize(vNormalView), normalize(vToCamera))), 0.0), 2.4);
  vec2 sheet = vec2(atan(vLocal.x, vLocal.z) * 2.2282, vLocal.y * 3.1);
  float lines = 1.0 - smoothstep(0.015, 0.075, hexEdge(sheet));
  float sweep = 1.0 - smoothstep(0.0, 0.16, abs(fract(height - uTime * 0.42) - 0.5));
  float seam = (1.0 - smoothstep(0.0, 0.12, uBuild - height)) * step(uBuild, 1.02);
  float flicker = mix(1.0, 0.62 + 0.38 * sin(uTime * 11.0), uEnding);
  float alpha = (rim * 0.75 + lines * (0.16 + sweep * 0.5 + uHit * 0.7) + seam + uHit * 0.16 + 0.025) * flicker;
  vec3 color = mix(uColor, vec3(1.0), clamp(rim * 0.35 + seam * 0.7 + uHit * 0.5, 0.0, 1.0));
  gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.92));
}

void stage() {
  float design = vLook.x;
  float strength = vLook.y;
  float heat = vLook.z;
  if (design < 0.5) {
    gl_FragColor = vec4(vec3(0.05, 0.0, 0.006) * strength * (1.0 - dot(vAt, vAt) * 0.4), strength);
    return;
  }
  if (design < 1.5) {
    // Thin at both ends, white inside and red around it.
    float taper = pow(max(0.0, 1.0 - vAt.x * vAt.x), 1.4);
    float side = abs(vAt.y);
    float core = smoothstep(0.34 * taper, 0.0, side);
    float edge = smoothstep(taper, 0.0, side);
    gl_FragColor = vec4((vec3(1.0, 0.08, 0.05) * edge * edge * 0.9 + vec3(1.0, 0.94, 0.9) * core) * strength, 0.0);
    return;
  }
  vec2 ink = texture2D(uSheet, vUv).rg;
  float brush = smoothstep(0.35, 0.65, ink.r);
  // A hot line around every stroke, then the glow.
  float rim = smoothstep(0.1, 0.5, ink.r) * (1.0 - brush) + smoothstep(0.62, 0.95, ink.g) * (1.0 - brush) * 0.7;
  vec3 red = mix(vec3(0.95, 0.05, 0.04), vec3(1.0, 0.95, 0.85), heat);
  vec3 light = red * brush + vec3(1.0, 0.86, 0.5) * rim + vec3(1.0, 0.22, 0.06) * ink.g * ink.g * 0.75 * (1.0 - brush);
  gl_FragColor = vec4(light * strength, brush * strength * 0.9);
}
void main() {
  if (uIsStage > 0.5) stage();
  else dome();
}
`;

const createMaterial = (isStage, uniforms, options) => new THREE.ShaderMaterial({
  name: 'dome-and-stage',
  uniforms: { ...uniforms, uIsStage: { value: isStage ? 1 : 0 } },
  vertexShader: VERT,
  fragmentShader: FRAG,
  transparent: true,
  depthWrite: false,
  ...options,
});

export const createDomeMaterial = (uniforms) => createMaterial(false, uniforms, { blending: THREE.AdditiveBlending });

export const createStageMaterial = (uniforms) => createMaterial(true, uniforms, {
  depthTest: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
});
