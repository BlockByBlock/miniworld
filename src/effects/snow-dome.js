// The dome of ice that the Snow Queen closes around a Mage: hexagon plates that snap
// together from the feet up, flare where a blow lands, and pulse before they melt. It is one
// mesh that is built once, so closing it allocates nothing.
import * as THREE from 'three';
import { createDomeMaterial } from './dome-and-stage.js';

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
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), createDomeMaterial(uniforms));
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
