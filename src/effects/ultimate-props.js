import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The giant things an ultimate calls up, made of light: swords, an axe, a hammer,
// an arrow, feathers, roots, and a rock or a moon. Each is one instanced mesh that
// is built once, all share one shader, and nothing is drawn while none is there.

const VERT = /* glsl */ `
  varying vec3 vNormalOut;
  varying vec3 vNormalIn;
  varying vec3 vToCamera;
  varying vec3 vAt;
  void main() {
    mat4 place = modelMatrix * instanceMatrix;
    vec4 world = place * vec4(position, 1.0);
    vNormalOut = normalize(mat3(place) * normal);
    vNormalIn = normal;
    vToCamera = normalize(cameraPosition - world.xyz);
    vAt = position;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

// Lit from above, so that it has a shape, but with a light of its own: along its
// outline, and in the veins that run through it. It tears apart at the end.
const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uNoise;
  uniform vec3 uColor;
  uniform vec3 uDeep;
  uniform vec3 uVein;
  uniform float uTime;
  uniform float uGone;
  uniform float uSolid;
  uniform float uGrain;
  uniform float uVeins;
  varying vec3 vNormalOut;
  varying vec3 vNormalIn;
  varying vec3 vToCamera;
  varying vec3 vAt;
  void main() {
    // The noise lies flat on whichever way a side looks.
    vec3 side = abs(vNormalIn);
    vec2 sheet = (side.y > max(side.x, side.z) ? vAt.xz : side.x > side.z ? vAt.zy : vAt.xy) * uGrain;
    vec3 noise = texture2D(uNoise, sheet).rgb;
    if (noise.r < uGone) discard;
    vec3 normal = normalize(vNormalOut);
    float shade = 0.5 + 0.5 * dot(normal, vec3(-0.1, 0.86, 0.5));
    vec3 color = mix(uDeep, uColor, shade * shade) * (0.86 + noise.r * 0.24);
    float crack = 1.0 - smoothstep(0.0, 0.34, noise.g);
    float vein = crack * (0.45 + 0.55 * smoothstep(0.25, 0.72, noise.r));
    color = mix(color, uVein * (0.9 + 0.3 * sin(uTime * 5.0 + vAt.y * 2.0)), vein * uVeins);
    float rim = pow(1.0 - max(dot(normal, normalize(vToCamera)), 0.0), 3.0);
    color += uVein * rim * 0.6;
    // Where it tears, the edge burns.
    color += uVein * smoothstep(uGone + 0.12, uGone, noise.r) * step(0.01, uGone) * 1.5;
    float body = mix(0.4 + rim * 0.6, 1.0, uSolid);
    gl_FragColor = vec4(color * body, body * (0.35 + uSolid * 0.65));
  }
`;

// --- shapes, a few hundred triangles each ------------------------------------------

// One geometry out of several, with only what the shader reads.
export function join(parts) {
  return mergeGeometries(parts.map((part) => {
    const plain = part.index ? part.toNonIndexed() : part;
    for (const name of Object.keys(plain.attributes)) if (!['position', 'normal'].includes(name)) plain.deleteAttribute(name);
    return plain;
  }));
}

export const box = (width, height, depth, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(width, height, depth).translate(x, y, z);
export const rod = (top, bottom, length, sides = 6) => new THREE.CylinderGeometry(top, bottom, length, sides);

// Three meters long, from the pommel at -0.9 up to the tip.
export function swordShape() {
  const flat = (part) => part.scale(1, 1, 0.26);
  return join([
    flat(rod(0.19, 0.23, 2.2, 4)).translate(0, 1.2, 0),
    flat(new THREE.ConeGeometry(0.19, 0.55, 4)).translate(0, 2.57, 0),
    box(1.05, 0.14, 0.2, 0, 0.08),
    rod(0.07, 0.07, 0.7).translate(0, -0.33, 0),
    new THREE.OctahedronGeometry(0.15).translate(0, -0.75, 0),
  ]);
}

// A double-bladed axe lying along x, with one edge down on y = 0.
function axeShape() {
  const blade = new THREE.Shape();
  blade.moveTo(-0.32, 1.5);
  blade.quadraticCurveTo(-0.55, 0.75, -1.45, 0.42);
  blade.quadraticCurveTo(0, -0.42, 1.45, 0.42);
  blade.quadraticCurveTo(0.55, 0.75, 0.32, 1.5);
  const half = () => new THREE.ExtrudeGeometry(blade, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.05, bevelSegments: 1, curveSegments: 5 }).translate(0, 0, -0.05);
  return join([
    half(),
    half().rotateX(Math.PI).translate(0, 3.2, 0),
    box(0.9, 0.62, 0.42, 0, 1.6),
    rod(0.13, 0.16, 5.2).rotateZ(Math.PI / 2).translate(2.5, 1.6, 0),
    new THREE.OctahedronGeometry(0.3).translate(5.2, 1.6, 0),
  ]);
}

// Head down on y = 0, with the handle going up.
export function hammerShape() {
  return join([
    box(3.1, 1.5, 1.7, 0, 0.85),
    box(0.42, 1.84, 2.04, -1.35, 0.92),
    box(0.42, 1.84, 2.04, 1.35, 0.92),
    box(0.9, 1.72, 1.9, 0, 0.9),
    rod(0.17, 0.2, 4.4).translate(0, 3.8, 0),
    box(0.62, 0.34, 0.62, 0, 1.95),
    new THREE.OctahedronGeometry(0.34).translate(0, 6.1, 0),
  ]);
}

// Flies along z. As wide as it is long, so a big one fills a room.
function arrowShape() {
  const head = new THREE.Shape();
  head.moveTo(0, 1.6);
  head.lineTo(1.5, -0.9);
  head.lineTo(0.32, -0.35);
  head.lineTo(0.2, -2.4);
  head.lineTo(-0.2, -2.4);
  head.lineTo(-0.32, -0.35);
  head.lineTo(-1.5, -0.9);
  const flat = new THREE.ExtrudeGeometry(head, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.06, bevelSegments: 1 });
  const fletch = (side) => new THREE.ConeGeometry(0.42, 1.5, 3).scale(1, 1, 0.3).rotateZ(side * 0.5).translate(side * 0.35, -2.3, 0);
  return join([flat.translate(0, 0, -0.05), fletch(-1), fletch(1)]).rotateX(Math.PI / 2);
}

// From the root at 0 up to the tip at 1.
const featherShape = () => join([
  rod(0.17, 0.07, 0.62, 4).scale(1, 1, 0.2).translate(0, 0.31, 0),
  new THREE.ConeGeometry(0.17, 0.38, 4).scale(1, 1, 0.2).translate(0, 0.81, 0),
]);

// A root that comes out of the floor, bends over, and curls, with thorns on it.
function rootShape() {
  const spine = new THREE.CatmullRomCurve3([
    [0, -0.4, 0], [0.12, 0.9, 0], [0, 1.9, 0.15], [0.5, 2.7, 0.2], [1.25, 2.85, 0], [1.6, 2.3, -0.15], [1.25, 1.95, -0.1],
  ].map((point) => new THREE.Vector3(...point)));
  const [LONG, AROUND] = [16, 6];
  const tube = new THREE.TubeGeometry(spine, LONG, 0.34, AROUND);
  const { position } = tube.attributes;
  const point = new THREE.Vector3();
  const middle = new THREE.Vector3();
  for (let index = 0; index < position.count; index += 1) {
    const along = Math.floor(index / (AROUND + 1)) / LONG;
    spine.getPointAt(along, middle);
    point.fromBufferAttribute(position, index).sub(middle).multiplyScalar(1 - along * 0.9).add(middle);
    position.setXYZ(index, point.x, point.y, point.z);
  }
  const thorns = [0.25, 0.4, 0.52, 0.64, 0.76].map((along, index) => {
    spine.getPointAt(along, middle);
    return new THREE.ConeGeometry(0.08, 0.42, 4).translate(0, 0.32, 0).rotateZ(-0.9 + along).rotateY(index * 2.1).translate(middle.x, middle.y, middle.z);
  });
  return join([tube, ...thorns]);
}

// A rock or a moon, with dents in it.
function orbShape() {
  const ball = new THREE.IcosahedronGeometry(1, 3);
  const { position } = ball.attributes;
  const point = new THREE.Vector3();
  for (let index = 0; index < position.count; index += 1) {
    point.fromBufferAttribute(position, index);
    const dent = Math.sin(point.x * 5.1 + 1) * Math.sin(point.y * 4.3 + 2) * Math.sin(point.z * 4.7) + Math.sin(point.x * 9 + point.z * 8) * 0.4;
    position.setXYZ(index, ...point.multiplyScalar(1 + dent * 0.07).toArray());
  }
  ball.computeVertexNormals();
  return join([ball]);
}

// The hand of a clock, one meter long along z.
function handShape() {
  const outline = new THREE.Shape([
    [0.035, 0], [0.05, 0.66], [0.13, 0.7], [0, 1], [-0.13, 0.7], [-0.05, 0.66], [-0.035, 0], [-0.09, -0.2], [0.09, -0.2],
  ].map(([x, y]) => new THREE.Vector2(x, y)));
  const flat = new THREE.ExtrudeGeometry(outline, { depth: 0.1, bevelEnabled: false }).rotateX(Math.PI / 2);
  return join([flat, rod(0.12, 0.14, 0.24, 8)]);
}

// A hand on a long arm that reaches out of the floor, its fingers bent forward.
function clawShape() {
  const finger = (x, lean, long) => join([
    rod(0.09, 0.12, long, 5).translate(0, long / 2, 0),
    new THREE.ConeGeometry(0.09, long * 0.9, 5).translate(0, long * 0.42, 0).rotateX(0.85).translate(0, long * 0.96, 0),
  ]).rotateX(0.35).rotateZ(-lean).translate(x, 2.15, 0.04);
  return join([
    rod(0.2, 0.4, 2, 6).translate(0, 0.8, 0),
    new THREE.OctahedronGeometry(0.42).scale(1, 0.95, 0.5).translate(0, 1.95, 0),
    finger(-0.27, -0.3, 0.5), finger(-0.09, -0.1, 0.62), finger(0.1, 0.1, 0.6), finger(0.28, 0.3, 0.48),
    finger(0.34, 1.1, 0.4).translate(0, -0.35, 0.04),
  ]);
}

// How many of each can be there at once.
const SHAPES = {
  sword: [swordShape, 12],
  axe: [axeShape, 1],
  hammer: [hammerShape, 1],
  arrow: [arrowShape, 2],
  feather: [featherShape, 22],
  root: [rootShape, 16],
  orb: [orbShape, 1],
  hand: [handShape, 2],
  claw: [clawShape, 14],
};

// Many of one thing made of light. `time` is shared by everything that shimmers.
export function createLightMesh({ shape, most, noise, time }) {
  const uniforms = {
    uNoise: { value: noise }, uTime: time, uColor: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() },
    uVein: { value: new THREE.Color() }, uVeins: { value: 1 }, uGone: { value: 0 }, uSolid: { value: 1 }, uGrain: { value: 0.2 },
  };
  const mesh = new THREE.InstancedMesh(shape, new THREE.ShaderMaterial({
    name: 'ultimate-prop',
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  }), most);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.visible = false;
  // Below the sparks and the flames around it.
  mesh.renderOrder = 1;
  return { mesh, uniforms };
}

export function paintLight(uniforms, {
  color, deep, vein = 0xffffff, veins = 0.8, solid = 1, grain = 0.2,
}) {
  uniforms.uColor.value.set(color).convertLinearToSRGB();
  uniforms.uDeep.value.set(deep).convertLinearToSRGB();
  uniforms.uVein.value.set(vein).convertLinearToSRGB();
  uniforms.uVeins.value = veins;
  uniforms.uSolid.value = solid;
  uniforms.uGrain.value = grain;
}

export function createUltimateProps(noise) {
  const group = new THREE.Group();
  group.name = 'ultimate-props';
  const time = { value: 0 };
  const place = new THREE.Object3D();
  place.rotation.order = 'YXZ';
  const props = Object.fromEntries(Object.entries(SHAPES).map(([kind, [build, most]]) => {
    const { mesh, uniforms } = createLightMesh({ shape: build(), most, noise, time });
    group.add(mesh);
    return [kind, { mesh, uniforms, most, act: null }];
  }));
  // Listed once, because `update` runs on every frame.
  const all = Object.values(props);

  function put(prop, delta) {
    const { mesh, uniforms, act } = prop;
    act.time += delta;
    if (act.time >= act.life) {
      prop.act = null;
      mesh.visible = false;
      return;
    }
    mesh.visible = act.time >= 0;
    if (!mesh.visible) return;
    mesh.count = act.count;
    for (let index = 0; index < act.count; index += 1) {
      place.position.set(0, 0, 0);
      place.rotation.set(0, 0, 0);
      place.scale.setScalar(1);
      act.pose(place, index, act.time);
      place.updateMatrix();
      mesh.setMatrixAt(index, place.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    uniforms.uGone.value = Math.max(0, 1 - (act.life - act.time) / act.fade) * 0.95;
  }

  return {
    group,
    // `pose(object, index, time)` puts one of them in its place on every frame. It
    // starts after `delay` seconds, and tears apart over the last `fade` seconds.
    start(kind, {
      life, pose, count = 1, delay = 0, fade = 0.4, ...look
    }) {
      const prop = props[kind];
      prop.act = { life, pose, count: Math.min(count, prop.most), fade, time: -delay };
      paintLight(prop.uniforms, look);
      put(prop, 0);
    },
    // Lets go of what is still there, a little early.
    end(kind, seconds = 0.4) {
      const { act } = props[kind];
      if (!act) return;
      act.fade = seconds;
      act.life = Math.min(act.life, act.time + seconds);
    },
    update(delta) {
      time.value += delta;
      for (const prop of all) if (prop.act) put(prop, delta);
    },
    clear() {
      for (const prop of all) {
        prop.act = null;
        prop.mesh.visible = false;
      }
    },
    setPrewarmVisible(visible) {
      for (const { mesh } of all) {
        mesh.count = 1;
        mesh.setMatrixAt(0, place.matrix.makeTranslation(0, visible ? -100 : 0, 0));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.visible = visible;
      }
    },
  };
}
