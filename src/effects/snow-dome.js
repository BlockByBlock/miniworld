// The dome of ice that the Snow Queen closes around a Mage: hexagon plates that snap
// together from the feet up, flare where a blow lands, and pulse before they melt. It is one
// mesh that is built once, so closing it allocates nothing.
import * as THREE from 'three';

const DOME_VERT = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vToCamera;
  varying vec3 vLocal;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vToCamera = normalize(-view.xyz);
    vLocal = position;
    gl_Position = projectionMatrix * view;
  }
`;

const DOME_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uBuild;
  uniform float uHit;
  uniform float uEnding;
  uniform vec3 uColor;
  varying vec3 vNormalView;
  varying vec3 vToCamera;
  varying vec3 vLocal;

  float hexEdge(vec2 p) {
    const vec2 s = vec2(1.0, 1.7320508);
    vec4 cell = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
    vec4 h = vec4(p - cell.xy * s, p - (cell.zw + 0.5) * s);
    vec2 q = abs(dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw);
    return 0.5 - max(dot(q, s * 0.5), q.x);
  }

  void main() {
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
`;

const ENDING_SECONDS = 1.2;
// The middle of a body, and a little more room than one needs.
const MIDDLE = 1.02;

export function createSnowDome({ parent, color = 0x7fd0ff }) {
  const uniforms = {
    uTime: { value: 0 },
    uBuild: { value: 1.1 },
    uHit: { value: 0 },
    uEnding: { value: 0 },
    uColor: { value: new THREE.Color(color).convertLinearToSRGB() },
  };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
    name: 'snow-dome',
    uniforms,
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  mesh.name = 'snow-dome';
  mesh.visible = false;
  mesh.renderOrder = 6;
  mesh.scale.set(1.12, 1.32, 1.12);
  parent.add(mesh);

  return {
    close() {
      uniforms.uBuild.value = 0;
      uniforms.uHit.value = 0;
    },
    hit() {
      uniforms.uHit.value = 1;
    },
    clear() {
      mesh.visible = false;
    },
    update(delta, secondsLeft, { x, y, z }) {
      mesh.visible = secondsLeft > 0;
      if (!mesh.visible) return;
      mesh.position.set(x, y + MIDDLE, z);
      uniforms.uTime.value += delta;
      uniforms.uBuild.value = Math.min(1.2, uniforms.uBuild.value + delta * 4.2);
      uniforms.uHit.value = Math.max(0, uniforms.uHit.value - delta * 3.2);
      uniforms.uEnding.value = secondsLeft < ENDING_SECONDS ? 1 : 0;
    },
    setPrewarmVisible(visible) {
      mesh.position.set(0, visible ? -100 : 0, 0);
      mesh.visible = visible;
    },
  };
}
