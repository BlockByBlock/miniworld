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
// as soon as the front is free, skips whatever is still alive, and replaces the
// one closest to its end only when every slot is taken. The first attribute has
// to hold the time of birth in its last component.
export function createRing({ geometry, attributes }, capacity) {
  const [births] = attributes;
  const deaths = new Float64Array(capacity);
  let next = 0;
  let written = [];

  function freeSlot(now) {
    let soonest = next;
    for (let offset = 0; offset < capacity; offset += 1) {
      const index = (next + offset) % capacity;
      if (deaths[index] <= now) return index;
      if (deaths[index] < deaths[soonest]) soonest = index;
    }
    return soonest;
  }

  function claim(now, death) {
    if (next >= capacity || (next >= geometry.instanceCount && deaths[0] <= now)) next = 0;
    const index = freeSlot(now);
    next = index + 1;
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

  // Moves everything alive back in time, for when the clock starts over.
  function rebase(seconds) {
    for (let index = 0; index < geometry.instanceCount; index += 1) {
      deaths[index] -= seconds;
      births.setW(index, births.getW(index) - seconds);
    }
    if (geometry.instanceCount > 0) written = [{ start: 0, end: geometry.instanceCount }];
  }

  function clear() {
    deaths.fill(0);
    next = 0;
    written = [];
    geometry.instanceCount = 0;
  }

  return { claim, clear, flush, rebase };
}
