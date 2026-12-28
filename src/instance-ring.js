import * as THREE from 'three';

// Pooled GPU instances. Each is written once, when it appears; shaders do the
// rest from there.

// Instanced copies of `base`, with one buffer per name.
export function instanced(base, names, capacity) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', base.getAttribute('position'));
  if (base.getAttribute('normal')) geometry.setAttribute('normal', base.getAttribute('normal'));
  if (base.index) geometry.setIndex(base.index);
  const attributes = names.map(([name, size]) => {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    return attribute;
  });
  geometry.instanceCount = 0;
  return { geometry, attributes };
}

// Hands out instances, uploads only the ones written since the last frame, and
// draws no further than the last one still alive. It starts over from the front
// as soon as the front is free, and replaces the oldest when the buffer is full.
export function createRing({ geometry, attributes }, capacity) {
  const deaths = new Float64Array(capacity);
  let next = 0;
  let written = [];

  function claim(now, death) {
    if (next >= capacity || (next >= geometry.instanceCount && deaths[0] <= now)) next = 0;
    const index = next;
    next += 1;
    deaths[index] = death;
    geometry.instanceCount = Math.max(geometry.instanceCount, next);
    const last = written.at(-1);
    if (last && last.end === index) last.end = next;
    else written.push({ start: index, end: next });
    return index;
  }

  function flush(now) {
    while (geometry.instanceCount > 0 && deaths[geometry.instanceCount - 1] <= now) geometry.instanceCount -= 1;
    if (written.length === 0) return;
    for (const attribute of attributes) {
      attribute.clearUpdateRanges();
      for (const { start, end } of written) attribute.addUpdateRange(start * attribute.itemSize, (end - start) * attribute.itemSize);
      attribute.needsUpdate = true;
    }
    written = [];
  }

  function clear() {
    deaths.fill(0);
    next = 0;
    written = [];
    geometry.instanceCount = 0;
  }

  return { claim, clear, flush };
}
