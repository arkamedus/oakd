/** Weld only bit-identical positions; the ordered triangle stream is unchanged. */
export const indexShadowGeometry = (source: Float32Array, sourceIndices?: Uint16Array | Uint32Array) => {
  const bits = new Uint32Array(source.buffer, source.byteOffset, source.length);
  // Open addressing avoids allocating a string and a Map entry for every sample.
  // Entries point into source, so equality still compares all three exact words.
  let capacity = 16;
  while (capacity < source.length / 3 * 2) capacity *= 2;
  const slots = new Uint32Array(capacity);
  const mask = capacity - 1;
  const positions = new Float32Array(source.length);
  const indices = new Uint32Array(source.length / 3);
  let count = 0;
  for (let i = 0; i < source.length; i += 3) {
    const x = bits[i], y = bits[i + 1], z = bits[i + 2];
    let hash = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    hash = Math.imul(hash ^ y, 0xc2b2ae35);
    hash = Math.imul(hash ^ z, 0x85ebca6b);
    let slot = (hash ^ (hash >>> 16)) & mask;
    while (slots[slot]) {
      const offset = (slots[slot] - 1) * 3;
      if (bits[offset] === x && bits[offset + 1] === y && bits[offset + 2] === z) break;
      slot = (slot + 1) & mask;
    }
    if (!slots[slot]) {
      slots[slot] = i / 3 + 1;
      positions.set(source.subarray(i, i + 3), count * 3);
      indices[i / 3] = count++;
    } else indices[i / 3] = indices[slots[slot] - 1];
  }
  const outputIndices = sourceIndices
    ? (count <= 65536 ? new Uint16Array(sourceIndices.length) : new Uint32Array(sourceIndices.length))
    : (count <= 65536 ? new Uint16Array(indices) : indices);
  if (sourceIndices) for (let i = 0; i < sourceIndices.length; i++) outputIndices[i] = indices[sourceIndices[i]];
  return { positions: positions.slice(0, count * 3), indices: outputIndices };
};
export interface IndexedShadowGeometry {
  positions: Float32Array;
  indices: Uint16Array | Uint32Array;
}
