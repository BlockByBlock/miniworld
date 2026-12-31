// Copies the corners of a shape to where the shape stands. Loading does this for a few
// hundred thousand of them, so nothing here makes an object or calls a function for each.

// The range of a packed number that stands for one from 0, or -1, to 1.
const RANGES = new Map([[Int8Array, 127], [Uint8Array, 255], [Int16Array, 32767], [Uint16Array, 65535]]);

// Where the numbers of an attribute are, whether it shares its array with others or not.
function layoutOf(attribute) {
  const { data = attribute, offset = 0, normalized, itemSize } = attribute;
  const range = normalized ? RANGES.get(data.array.constructor) : 1;
  if (!range) throw new Error(`Cannot read corners from a packed ${data.array.constructor.name}.`);
  return { array: data.array, stride: data.stride ?? itemSize, offset, range };
}

// The same as fromBufferAttribute(), applyMatrix4() and toArray() for every corner.
export function copyPositions(attribute, { elements: e }, target, first) {
  const { array, stride, offset, range } = layoutOf(attribute);
  for (let from = offset, to = first * 3, corner = 0; corner < attribute.count; corner += 1, from += stride, to += 3) {
    let x = array[from];
    let y = array[from + 1];
    let z = array[from + 2];
    if (range !== 1) {
      x = Math.max(x / range, -1);
      y = Math.max(y / range, -1);
      z = Math.max(z / range, -1);
    }
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    target[to] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
    target[to + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
    target[to + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
  }
}

// Directions of length one, turned by a normal matrix. With `scale` they become whole
// numbers up to that size, for a target of bytes; a negative one turns them around.
export function copyNormals(attribute, { elements: e }, target, first, { size = 3, scale = 0 } = {}) {
  const { array, stride, offset, range } = layoutOf(attribute);
  for (let from = offset, to = first * size, corner = 0; corner < attribute.count; corner += 1, from += stride, to += size) {
    let x = array[from];
    let y = array[from + 1];
    let z = array[from + 2];
    if (range !== 1) {
      x = Math.max(x / range, -1);
      y = Math.max(y / range, -1);
      z = Math.max(z / range, -1);
    }
    let nx = e[0] * x + e[3] * y + e[6] * z;
    let ny = e[1] * x + e[4] * y + e[7] * z;
    let nz = e[2] * x + e[5] * y + e[8] * z;
    const shrink = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    nx *= shrink;
    ny *= shrink;
    nz *= shrink;
    target[to] = scale ? Math.round(nx * scale) : nx;
    target[to + 1] = scale ? Math.round(ny * scale) : ny;
    target[to + 2] = scale ? Math.round(nz * scale) : nz;
  }
}

// Where in the picture each corner is.
export function copyPairs(attribute, target, first) {
  const { array, stride, offset, range } = layoutOf(attribute);
  for (let from = offset, to = first * 2, corner = 0; corner < attribute.count; corner += 1, from += stride, to += 2) {
    target[to] = range === 1 ? array[from] : Math.max(array[from] / range, -1);
    target[to + 1] = range === 1 ? array[from + 1] : Math.max(array[from + 1] / range, -1);
  }
}
