import * as THREE from 'three';

const WARD_BARRIER_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WARD_BARRIER_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    if (uOpacity <= 0.005) discard;
    vec2 centered = vUv * 2.0 - 1.0;
    // Arched doorway vignette so the barrier hugs the iron arch opening.
    float archTop = 1.0 - smoothstep(0.65, 1.0, length(vec2(centered.x, max(0.0, centered.y - 0.15))));
    float sideFade = 1.0 - smoothstep(0.82, 1.0, abs(centered.x));
    float bottomFade = smoothstep(-1.0, -0.82, centered.y);
    float mask = archTop * sideFade * bottomFade;
    if (mask <= 0.005) discard;

    // Subtle rising arcane rune bands and central diamond seal.
    float wave = 0.5 + 0.5 * sin(vUv.y * 18.0 - uTime * 2.6 + sin(vUv.x * 9.0 + uTime * 1.1) * 0.6);
    float verticalRibs = 0.5 + 0.5 * cos(vUv.x * 26.0);
    float shimmer = smoothstep(0.45, 0.96, wave * 0.72 + verticalRibs * 0.28);

    float d = length(vec2(centered.x * 1.15, (centered.y - 0.05) * 0.95));
    float sealRing = (1.0 - smoothstep(0.02, 0.06, abs(d - 0.36)))
                   + (1.0 - smoothstep(0.015, 0.045, abs(d - 0.2))) * 0.7;
    float edgeGlow = (1.0 - smoothstep(0.0, 0.16, 1.0 - abs(centered.x))) * 0.65;

    float pulse = 0.84 + 0.16 * sin(uTime * 3.1);
    vec3 col = uColor * (0.78 + shimmer * 0.45 + sealRing * 0.85 + edgeGlow * 0.5);
    float alpha = (0.16 + shimmer * 0.18 + sealRing * 0.42 + edgeGlow * 0.24) * mask * pulse * uOpacity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.78));
  }
`;

const GATE_WARD_COLORS = {
  enemies: new THREE.Color(0xe35c54),
  seals: new THREE.Color(0xf2c65e),
  archive: new THREE.Color(0xb87dff),
  shut: new THREE.Color(0x8fa4c8),
};

function easeOutCubic(t) {
  const u = 1 - t;
  return 1 - u * u * u;
}

// Attaches a procedural ward-barrier plane to a gate archway and animates its
// built-in arch_gate_left / arch_gate_right door leaves smoothly on open.
export function createGateFxController() {
  const sharedGeometry = new THREE.PlaneGeometry(1, 1);
  const sharedTime = { value: 0 };

  function attachBarrier(gateRoot, { span, height }) {
    const uniforms = {
      uTime: sharedTime,
      uColor: { value: GATE_WARD_COLORS.enemies.clone() },
      uOpacity: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
      name: 'gate-ward-barrier',
      uniforms,
      vertexShader: WARD_BARRIER_VERT,
      fragmentShader: WARD_BARRIER_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(sharedGeometry, material);
    mesh.name = 'gate-ward-barrier';
    mesh.scale.set(span * 0.74, height * 0.76, 1);
    mesh.position.set(0, height * 0.42, 0);
    mesh.renderOrder = 3;
    mesh.visible = false;
    gateRoot.add(mesh);
    return { mesh, uniforms };
  }

  function applyDoorPose(gate) {
    const { doors, brambles } = gate;
    const opened = easeOutCubic(THREE.MathUtils.clamp(gate.openProgress ?? 0, 0, 1));
    // In the forest there are no doors. Brambles draw back into the ground.
    if (brambles) {
      brambles.position.y = -opened * brambles.userData.height;
      brambles.visible = opened < 1;
    }
    if (!doors) return;
    const angle = opened * 1.48 * (gate.swingSign ?? 1);
    if (doors.left) doors.left.rotation.y = angle;
    if (doors.right) doors.right.rotation.y = -angle;
  }

  function setClosedImmediate(gate) {
    gate.openProgress = 0;
    applyDoorPose(gate);
  }

  function update(delta, elapsed, gates, resolveLockKind) {
    sharedTime.value = elapsed;
    for (const gate of gates) {
      const target = gate.open ? 1 : 0;
      if (gate.openProgress !== target) {
        const speed = target > gate.openProgress ? 2.8 : 4.5;
        gate.openProgress = target > gate.openProgress
          ? Math.min(1, (gate.openProgress ?? 0) + delta * speed)
          : Math.max(0, (gate.openProgress ?? 0) - delta * speed);
        applyDoorPose(gate);
      }

      if (!gate.barrier) continue;
      const lockKind = gate.open ? null : resolveLockKind(gate);
      const targetOpacity = lockKind ? 1 : 0;
      const current = gate.barrier.uniforms.uOpacity.value;
      const next = THREE.MathUtils.damp(current, targetOpacity, lockKind ? 9 : 14, delta);
      gate.barrier.uniforms.uOpacity.value = next < 0.01 && targetOpacity === 0 ? 0 : next;
      gate.barrier.mesh.visible = gate.barrier.uniforms.uOpacity.value > 0.01;
      if (lockKind && GATE_WARD_COLORS[lockKind]) {
        if (current <= 0.01) gate.barrier.uniforms.uColor.value.copy(GATE_WARD_COLORS[lockKind]);
        else gate.barrier.uniforms.uColor.value.lerp(GATE_WARD_COLORS[lockKind], Math.min(1, delta * 10));
      }
    }
  }

  function setPrewarmVisible(gates, visible) {
    const first = gates[0]?.barrier;
    if (!first) return;
    first.uniforms.uOpacity.value = visible ? 0.5 : 0;
    first.mesh.visible = visible;
  }

  return {
    // Whoever takes a gate down leaves this alone.
    sharedGeometry,
    attachBarrier,
    setClosedImmediate,
    update,
    setPrewarmVisible,
  };
}
