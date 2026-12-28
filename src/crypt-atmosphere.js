import * as THREE from 'three';

const BRANCH_PARTICLE_STYLE = {
  hub: { color: 0xf4c882, count: 80, rise: 1.9, life: 5.5, size: 0.42, swirl: 0.25 },
  west: { color: 0xe69e6b, count: 95, rise: 2.1, life: 4.8, size: 0.46, swirl: 0.35 },
  east: { color: 0x7fdcf0, count: 95, rise: 1.5, life: 6.2, size: 0.5, swirl: 0.28 },
  north: { color: 0xb796f5, count: 105, rise: 2.2, life: 5.2, size: 0.48, swirl: 0.45 },
  warden: { color: 0xc292ff, count: 150, rise: 3.1, life: 4.4, size: 0.56, swirl: 0.9 },
};

const MAX_ROOMS = 12;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// Single-draw GPU particle field covering all 11 crypt chambers. Visibility per
// room is driven by a small uniform array so hidden rooms emit zero pixels, and
// Warden Phase II accelerates and tints the boss chamber vortex on the GPU.
export function createCryptParticles(scene, rooms, roomBranch) {
  const roomIndexById = new Map(rooms.map((room, index) => [room.id, index]));
  const zoneVisible = new Float32Array(MAX_ROOMS);
  const uniforms = {
    uTime: { value: 0 },
    uZoneVisible: { value: zoneVisible },
    uWardenPhaseTwo: { value: 0 },
  };

  const origins = [];
  const seeds = [];
  const styles = [];
  const colors = [];
  const roomIndices = [];
  const flags = []; // x = isTorchEmber, y = isWardenVortex
  const rand = createRng(1337);
  const tempColor = new THREE.Color();

  for (const room of rooms) {
    const roomIndex = roomIndexById.get(room.id);
    if (roomIndex === undefined || roomIndex >= MAX_ROOMS) continue;
    const isWarden = room.id === 'wardenKeep';
    const branch = roomBranch[room.id];
    const style = isWarden
      ? BRANCH_PARTICLE_STYLE.warden
      : BRANCH_PARTICLE_STYLE[branch] ?? BRANCH_PARTICLE_STYLE.hub;
    tempColor.setHex(style.color);

    const centerX = (room.minX + room.maxX) / 2;
    const centerZ = (room.minZ + room.maxZ) / 2;
    const spanX = room.maxX - room.minX - 2.2;
    const spanZ = room.maxZ - room.minZ - 2.2;

    for (let i = 0; i < style.count; i += 1) {
      let x;
      let z;
      let orbitRadius;
      if (isWarden && i < 80) {
        // Swirling vortex around the Warden's ritual circle.
        x = centerX;
        z = centerZ;
        orbitRadius = 2.2 + Math.sqrt(rand()) * 7.5;
      } else {
        x = centerX + (rand() - 0.5) * spanX;
        z = centerZ + (rand() - 0.5) * spanZ;
        orbitRadius = 0.2 + rand() * 0.75;
      }
      origins.push(x, 0.25 + rand() * 0.6, z);
      seeds.push(rand(), rand(), rand(), orbitRadius);
      styles.push(
        style.rise * (0.65 + rand() * 0.7),
        style.life * (0.75 + rand() * 0.55),
        style.size * (0.7 + rand() * 0.65),
        style.swirl * (rand() < 0.5 ? 1 : -1),
      );
      colors.push(tempColor.r, tempColor.g, tempColor.b);
      roomIndices.push(roomIndex);
      flags.push(0, isWarden ? 1 : 0);
    }
  }

  function addTorchEmbers(roomId, x, y, z, color = 0xffa644, count = 8) {
    const roomIndex = roomIndexById.get(roomId);
    if (roomIndex === undefined || roomIndex >= MAX_ROOMS) return;
    tempColor.setHex(color);
    for (let i = 0; i < count; i += 1) {
      origins.push(x, y, z);
      seeds.push(rand(), rand(), rand(), 0.14 + rand() * 0.26);
      styles.push(1.45 + rand() * 0.9, 1.8 + rand() * 1.1, 0.34 + rand() * 0.22, 1.15);
      colors.push(tempColor.r, tempColor.g, tempColor.b);
      roomIndices.push(roomIndex);
      flags.push(1, 0);
    }
  }

  let points = null;

  function finalize() {
    if (points) return points;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(origins.length), 3));
    geometry.setAttribute('aOrigin', new THREE.Float32BufferAttribute(origins, 3));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 4));
    geometry.setAttribute('aStyle', new THREE.Float32BufferAttribute(styles, 4));
    geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('aRoomIndex', new THREE.Float32BufferAttribute(roomIndices, 1));
    geometry.setAttribute('aFlags', new THREE.Float32BufferAttribute(flags, 2));

    const material = new THREE.ShaderMaterial({
      name: 'crypt-ambient-particles',
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aOrigin;
        attribute vec4 aSeed;
        attribute vec4 aStyle;
        attribute vec3 aColor;
        attribute float aRoomIndex;
        attribute vec2 aFlags;

        uniform float uTime;
        uniform float uZoneVisible[${MAX_ROOMS}];
        uniform float uWardenPhaseTwo;

        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          int idx = int(aRoomIndex + 0.5);
          float visible = (idx >= 0 && idx < ${MAX_ROOMS}) ? uZoneVisible[idx] : 0.0;
          if (visible < 0.5) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            vColor = vec3(0.0);
            return;
          }

          float phaseBoost = 1.0 + aFlags.y * uWardenPhaseTwo * 0.85;
          float life = fract((uTime * phaseBoost) / aStyle.y + aSeed.x);
          float angle = aSeed.y * 6.2831853 + uTime * aStyle.w * phaseBoost * (0.55 + aSeed.z * 0.9);
          float radius = aSeed.w * (1.0 - (0.3 + aFlags.x * 0.25) * life);
          vec3 worldPos = aOrigin + vec3(
            cos(angle) * radius,
            life * aStyle.x * (1.0 + aFlags.y * uWardenPhaseTwo * 0.35),
            sin(angle) * radius
          );
          worldPos.y += sin(uTime * 1.9 + aSeed.x * 19.0) * (0.12 - aFlags.x * 0.06);

          vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float dist = max(1.0, -mvPosition.z);
          gl_PointSize = clamp((aStyle.z * 195.0) / dist, 2.0, 15.0);

          float twinkle = 0.68 + 0.32 * sin(uTime * (3.2 + aSeed.z * 4.5) + aSeed.y * 28.0);
          float envelope = sin(3.14159265 * life);
          float baseAlpha = mix(0.68, 0.98, aFlags.x);
          vAlpha = envelope * twinkle * baseAlpha * smoothstep(2.0, 6.0, dist);
          vec3 col = aColor;
          if (aFlags.y > 0.5) {
            col = mix(col, vec3(0.96, 0.34, 0.56), uWardenPhaseTwo);
          }
          vColor = col;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float core = pow(1.0 - d, 1.65);
          float alpha = core * vAlpha;
          gl_FragColor = vec4(vColor * (1.2 + core * 0.55), alpha);
        }
      `,
    });

    points = new THREE.Points(geometry, material);
    points.name = 'crypt-ambient-particles';
    points.frustumCulled = false;
    points.renderOrder = 3;
    scene.add(points);
    return points;
  }

  function update(elapsed, visibleZoneIds, wardenPhaseTwo = false, delta = 1 / 60) {
    uniforms.uTime.value = elapsed;
    uniforms.uWardenPhaseTwo.value = THREE.MathUtils.damp(
      uniforms.uWardenPhaseTwo.value,
      wardenPhaseTwo ? 1 : 0,
      5,
      delta,
    );
    zoneVisible.fill(0);
    for (const zoneId of visibleZoneIds) {
      const idx = roomIndexById.get(zoneId);
      if (idx !== undefined && idx < MAX_ROOMS) zoneVisible[idx] = 1;
    }
  }

  function setVisible(visible) {
    if (points) points.visible = Boolean(visible);
  }

  return {
    addTorchEmbers,
    finalize,
    setVisible,
    update,
  };
}

// Animated layered-sine caustic water shader for the flooded eastern branch.
export function createCausticWaterMaterial() {
  const uniforms = {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color(0x16546a) },
    uDeep: { value: new THREE.Color(0x082030) },
    uGlow: { value: new THREE.Color(0x7eeeff) },
  };

  const material = new THREE.ShaderMaterial({
    name: 'crypt-caustic-water',
    uniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;
        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        float wave = sin(uTime * 1.45 + worldPos.x * 0.9) * 0.012
                   + sin(uTime * 1.05 + worldPos.z * 0.8) * 0.012;
        worldPos.y += wave;
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uGlow;

      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        // Organic puddle shoreline with a crisp wet edge rather than a soft fog blob.
        vec2 centered = (vUv - 0.5) * 2.0;
        float wobble = sin(vWorldPos.x * 1.35 + vWorldPos.z * 0.95) * 0.10
                     + cos(vWorldPos.x * 0.85 - vWorldPos.z * 1.45) * 0.08;
        float edgeDist = length(centered) + wobble;
        float edgeMask = 1.0 - smoothstep(0.76, 0.95, edgeDist);
        if (edgeMask <= 0.005) discard;
        float shoreLine = smoothstep(0.68, 0.80, edgeDist) * (1.0 - smoothstep(0.84, 0.94, edgeDist));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = 0.14 + 0.86 * pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 3.0);

        // Two counter-drifting ridged sine webs produce crisp bright caustic filaments.
        vec2 p = vWorldPos.xz;
        float w1 = sin(p.x * 2.1 + uTime * 1.25 + sin(p.y * 1.6 - uTime * 0.85) * 0.85)
                 + sin(p.y * 2.3 - uTime * 1.05 + cos(p.x * 1.4 + uTime * 0.7) * 0.75);
        float w2 = sin((p.x - p.y) * 1.75 + uTime * 0.95)
                 + sin((p.x + p.y) * 1.95 - uTime * 1.3);
        float ridge1 = pow(1.0 - clamp(abs(w1) * 0.55, 0.0, 1.0), 4.2);
        float ridge2 = pow(1.0 - clamp(abs(w2) * 0.6, 0.0, 1.0), 4.0);
        float caustic = clamp(ridge1 * 0.85 + ridge2 * 0.65, 0.0, 1.0);

        float depthMix = clamp(1.0 - edgeDist * 0.72 + 0.15 * sin(p.x * 0.4 + p.y * 0.35 + uTime * 0.4), 0.0, 1.0);
        vec3 col = mix(uShallow, uDeep, depthMix);
        col += uGlow * caustic * 0.88;
        col += uGlow * shoreLine * 0.24;
        col = mix(col, uShallow * 1.35, fresnel * 0.38);

        float alpha = (0.52 + depthMix * 0.16 + caustic * 0.24 + shoreLine * 0.14) * edgeMask;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
      }
    `,
  });

  return {
    material,
    update(elapsed) {
      uniforms.uTime.value = elapsed;
    },
  };
}

function centerForRoom(rooms, roomId, fallbackX, fallbackZ) {
  const room = rooms.find((candidate) => candidate.id === roomId);
  if (!room) return { x: fallbackX, z: fallbackZ };
  return { x: (room.minX + room.maxX) / 2, z: (room.minZ + room.maxZ) / 2 };
}

// Pure procedural GLSL floor sigils (zero texture VRAM) for the Hub compass
// rosette and Warden's Keep ritual circle.
export function createFloorSigils(zoneRenderGroups, rooms = []) {
  const sharedTime = { value: 0 };

  const hubUniforms = {
    uTime: sharedTime,
    uWestSeal: { value: 0 },
    uEastSeal: { value: 0 },
    uArchiveKey: { value: 0 },
  };
  const hubMaterial = new THREE.ShaderMaterial({
    name: 'hub-floor-sigil',
    uniforms: hubUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform float uWestSeal;
      uniform float uEastSeal;
      uniform float uArchiveKey;
      varying vec2 vLocal;

      float ringBand(float r, float center, float halfW) {
        return 1.0 - smoothstep(halfW * 0.4, halfW, abs(r - center));
      }

      void main() {
        float r = length(vLocal);
        if (r > 1.0) discard;
        float ang = atan(vLocal.y, vLocal.x);
        float breath = 0.85 + 0.15 * sin(uTime * 1.8);

        float outer = ringBand(r, 0.86, 0.022);
        float mid = ringBand(r, 0.56, 0.018);
        float inner = ringBand(r, 0.34, 0.014);
        float ticks = step(0.55, fract((ang / 6.2831853 + 0.5) * 24.0))
                    * smoothstep(0.76, 0.78, r) * (1.0 - smoothstep(0.84, 0.86, r));

        // Cardinal compass arms pointing West (-X), East (+X), North (-Z -> +vLocal.y), South.
        float axisX = (1.0 - smoothstep(0.012, 0.032, abs(vLocal.y))) * smoothstep(0.36, 0.42, r) * (1.0 - smoothstep(0.84, 0.9, r));
        float axisZ = (1.0 - smoothstep(0.012, 0.032, abs(vLocal.x))) * smoothstep(0.36, 0.42, r) * (1.0 - smoothstep(0.84, 0.9, r));

        float westMask = smoothstep(-0.1, -0.4, vLocal.x);
        float eastMask = smoothstep(0.1, 0.4, vLocal.x);
        float northMask = smoothstep(0.1, 0.4, vLocal.y);

        vec3 stoneGold = vec3(0.84, 0.70, 0.46);
        vec3 westCol = mix(vec3(0.85, 0.48, 0.34), vec3(1.0, 0.84, 0.45), uWestSeal);
        vec3 eastCol = mix(vec3(0.38, 0.76, 0.90), vec3(1.0, 0.84, 0.45), uEastSeal);
        vec3 northCol = mix(vec3(0.62, 0.54, 0.96), vec3(0.84, 0.66, 1.0), uArchiveKey);

        vec3 col = stoneGold * (outer * 0.42 + mid * 0.32 + inner * 0.25 + ticks * 0.28);
        col += westCol * axisX * westMask * (0.45 + 0.55 * uWestSeal);
        col += eastCol * axisX * eastMask * (0.45 + 0.55 * uEastSeal);
        col += northCol * axisZ * northMask * (0.42 + 0.48 * uWestSeal * uEastSeal);

        float alpha = (outer * 0.34 + mid * 0.26 + inner * 0.2 + ticks * 0.24
                     + (axisX + axisZ) * 0.38) * breath * 0.68;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.62));
      }
    `,
  });

  const hubCenter = centerForRoom(rooms, 'hub', 0, 10);
  const hubPlane = new THREE.PlaneGeometry(11.6, 11.6);
  hubPlane.rotateX(-Math.PI / 2);
  const hubSigil = new THREE.Mesh(hubPlane, hubMaterial);
  hubSigil.name = 'hub-floor-sigil';
  hubSigil.position.set(hubCenter.x, 0.168, hubCenter.z);
  hubSigil.renderOrder = 1;
  zoneRenderGroups.get('hub')?.add(hubSigil);

  const wardenUniforms = {
    uTime: sharedTime,
    uPhaseTwo: { value: 0 },
  };
  const wardenMaterial = new THREE.ShaderMaterial({
    name: 'warden-floor-sigil',
    uniforms: wardenUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform float uPhaseTwo;
      varying vec2 vLocal;

      float ringBand(float r, float center, float halfW) {
        return 1.0 - smoothstep(halfW * 0.35, halfW, abs(r - center));
      }

      void main() {
        float r = length(vLocal);
        if (r > 1.0) discard;
        float spin = uTime * (0.14 + uPhaseTwo * 0.32);
        float ang = atan(vLocal.y, vLocal.x) + spin;
        float revAng = atan(vLocal.y, vLocal.x) - spin * 1.4;

        float outerRing = ringBand(r, 0.90, 0.024);
        float midRing = ringBand(r, 0.64, 0.02);
        float innerRing = ringBand(r, 0.30, 0.018);

        float runeArc = step(0.44, fract((ang / 6.2831853 + 0.5) * 18.0))
                      * smoothstep(0.70, 0.72, r) * (1.0 - smoothstep(0.84, 0.86, r));
        float innerGlyphs = step(0.58, fract((revAng / 6.2831853 + 0.5) * 12.0))
                          * smoothstep(0.36, 0.38, r) * (1.0 - smoothstep(0.56, 0.58, r));

        float spokeSector = abs(fract((ang / 6.2831853 + 0.5) * 6.0) - 0.5);
        float spokes = (1.0 - smoothstep(0.0, 0.025, spokeSector * max(r, 0.15)))
                     * smoothstep(0.30, 0.34, r) * (1.0 - smoothstep(0.88, 0.92, r));

        float pulse = 0.78 + 0.22 * sin(uTime * (2.4 + uPhaseTwo * 3.8) - r * 5.0);
        vec3 baseCol = mix(vec3(0.62, 0.47, 0.96), vec3(0.95, 0.28, 0.48), uPhaseTwo);
        vec3 accentCol = mix(vec3(0.84, 0.74, 1.0), vec3(1.0, 0.62, 0.74), uPhaseTwo);

        float mask = outerRing * 0.65 + midRing * 0.52 + innerRing * 0.48
                   + runeArc * 0.48 + innerGlyphs * 0.34 + spokes * 0.36;
        vec3 col = mix(baseCol, accentCol, clamp(outerRing + runeArc * 0.6, 0.0, 1.0));
        float alpha = mask * pulse * (0.46 + uPhaseTwo * 0.22);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.72));
      }
    `,
  });

  const wardenCenter = centerForRoom(rooms, 'wardenKeep', 0, -42);
  const wardenPlane = new THREE.PlaneGeometry(14.8, 14.8);
  wardenPlane.rotateX(-Math.PI / 2);
  const wardenSigil = new THREE.Mesh(wardenPlane, wardenMaterial);
  wardenSigil.name = 'warden-floor-sigil';
  wardenSigil.position.set(wardenCenter.x, 0.168, wardenCenter.z);
  wardenSigil.renderOrder = 1;
  zoneRenderGroups.get('wardenKeep')?.add(wardenSigil);

  return {
    update(elapsed, { westSeal = false, eastSeal = false, archiveKey = false, wardenPhaseTwo = false, delta = 1 / 60 } = {}) {
      sharedTime.value = elapsed;
      hubUniforms.uWestSeal.value = westSeal ? 1 : 0;
      hubUniforms.uEastSeal.value = eastSeal ? 1 : 0;
      hubUniforms.uArchiveKey.value = archiveKey ? 1 : 0;
      wardenUniforms.uPhaseTwo.value = THREE.MathUtils.damp(
        wardenUniforms.uPhaseTwo.value,
        wardenPhaseTwo ? 1 : 0,
        5,
        delta,
      );
    },
  };
}
