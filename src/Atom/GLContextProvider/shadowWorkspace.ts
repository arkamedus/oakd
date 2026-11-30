import type { OakMMeshData } from "../../Utils/OakM";

type ShadowMesh = Pick<OakMMeshData, "positions" | "normals" | "indices">;
const capacityFor = (count: number) => { let capacity = 16; while (capacity < count * 2) capacity *= 2; return capacity; };
const hash = (x: number, y: number, z = 0) => {
  let value = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  value = Math.imul(value ^ y, 0xc2b2ae35);
  value = Math.imul(value ^ z, 0x85ebca6b);
  return value ^ (value >>> 16);
};

// Patch topology is independent of the mesh. Keep the original triangle order.
const weights: number[] = [];
const patchTriangles: number[] = [];
const patchSlots = new Int32Array(25).fill(-1);
const patchPoint = (u: number, v: number) => {
  const slot = u * 5 + v;
  if (patchSlots[slot] < 0) {
    patchSlots[slot] = weights.length / 3;
    weights.push(1 - (u + v) / 4, u / 4, v / 4);
  }
  return patchSlots[slot];
};
for (let u = 0; u < 4; u++) for (let v = 0; v < 4 - u; v++) {
  patchTriangles.push(patchPoint(u, v), patchPoint(u + 1, v), patchPoint(u, v + 1));
  if (u + v < 3) patchTriangles.push(patchPoint(u + 1, v), patchPoint(u + 1, v + 1), patchPoint(u, v + 1));
}
const patchWeights = new Float64Array(weights);
const patchIndices = new Uint8Array(patchTriangles);
const edgePoints = new Uint8Array(15);
for (let e = 0; e < 3; e++) for (let step = 0; step <= 4; step++) {
  edgePoints[e * 5 + step] = e === 0 ? patchPoint(step, 0) : e === 1 ? patchPoint(4 - step, step) : patchPoint(0, 4 - step);
}

/** Per-stream scratch/output storage. No per-triangle arrays, strings, or Maps. */
export class ShadowWorkspace {
  private vertexCapacity = 0;
  private edgeCapacity = 0;
  private positionIds = new Uint32Array(0);
  private normalIds = new Uint32Array(0);
  private unitNormals = new Float64Array(0);
  private vertexSlots = new Uint32Array(0);
  private edgeSlots = new Uint32Array(0);
  private edgeA = new Uint32Array(0);
  private edgeB = new Uint32Array(0);
  private edgeN0 = new Uint32Array(0);
  private edgeN1 = new Uint32Array(0);
  private edgeCount = new Uint32Array(0);
  private edgeHard = new Uint8Array(0);
  private faceEdges = new Uint32Array(0);
  private flags = new Uint8Array(0);
  private faceCount = -1;
  private positionStorage = new Float32Array(0);
  private positions = this.positionStorage;
  private indices: Uint16Array | Uint32Array = new Uint16Array(0);
  private indexVersion = 0;
  private readonly trianglePositions = new Float64Array(9);
  private readonly triangleNormals = new Float64Array(9);

  private identify(values: Float32Array, ids: Uint32Array) {
    const bits = new Uint32Array(values.buffer, values.byteOffset, values.length);
    const slots = this.vertexSlots;
    slots.fill(0);
    const mask = slots.length - 1;
    let count = 0;
    for (let i = 0; i < values.length; i += 3) {
      // Number/string equality in the original implementation equates +0 and -0.
      const x = values[i] === 0 ? 0 : bits[i];
      const y = values[i + 1] === 0 ? 0 : bits[i + 1];
      const z = values[i + 2] === 0 ? 0 : bits[i + 2];
      let slot = hash(x, y, z) & mask;
      while (slots[slot]) {
        const offset = (slots[slot] - 1) * 3;
        if (values[offset] === values[i] && values[offset + 1] === values[i + 1] && values[offset + 2] === values[i + 2]) break;
        slot = (slot + 1) & mask;
      }
      if (!slots[slot]) { slots[slot] = i / 3 + 1; ids[i / 3] = count++; }
      else ids[i / 3] = ids[slots[slot] - 1];
    }
  }

  update(mesh: ShadowMesh) {
    const { positions: source, normals, indices: sourceIndices } = mesh;
    const vertexCount = source.length / 3;
    const faces = sourceIndices.length / 3;
    if (vertexCount > this.vertexCapacity) {
      this.vertexCapacity = vertexCount;
      this.positionIds = new Uint32Array(vertexCount);
      this.normalIds = new Uint32Array(vertexCount);
      this.unitNormals = new Float64Array(source.length);
      this.vertexSlots = new Uint32Array(capacityFor(vertexCount));
    }
    if (sourceIndices.length > this.edgeCapacity) {
      this.edgeCapacity = sourceIndices.length;
      this.edgeSlots = new Uint32Array(capacityFor(sourceIndices.length));
      this.edgeA = new Uint32Array(sourceIndices.length);
      this.edgeB = new Uint32Array(sourceIndices.length);
      this.edgeN0 = new Uint32Array(sourceIndices.length);
      this.edgeN1 = new Uint32Array(sourceIndices.length);
      this.edgeCount = new Uint32Array(sourceIndices.length);
      this.edgeHard = new Uint8Array(sourceIndices.length);
      this.faceEdges = new Uint32Array(sourceIndices.length);
      this.flags = new Uint8Array(faces);
      this.faceCount = -1;
    }
    this.identify(source, this.positionIds);
    this.identify(normals, this.normalIds);
    let normalizedCount = 0;
    for (let i = 0; i < normals.length; i += 3) {
      const normalId = this.normalIds[i / 3];
      if (normalId < normalizedCount) continue;
      normalizedCount++;
      const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
      for (let axis = 0; axis < 3; axis++) this.unitNormals[normalId * 3 + axis] = length > 1e-10 ? normals[i + axis] / length : 0;
    }
    this.edgeSlots.fill(0);
    let edges = 0;
    const edgeMask = this.edgeSlots.length - 1;
    for (let i = 0; i < sourceIndices.length; i += 3) for (let e = 0; e < 3; e++) {
      const a = sourceIndices[i + e], b = sourceIndices[i + (e + 1) % 3];
      const pa = this.positionIds[a], pb = this.positionIds[b];
      const x = Math.min(pa, pb), y = Math.max(pa, pb);
      const n0 = this.normalIds[pa <= pb ? a : b], n1 = this.normalIds[pa <= pb ? b : a];
      let slot = hash(x, y) & edgeMask;
      while (this.edgeSlots[slot]) {
        const edge = this.edgeSlots[slot] - 1;
        if (this.edgeA[edge] === x && this.edgeB[edge] === y) break;
        slot = (slot + 1) & edgeMask;
      }
      if (!this.edgeSlots[slot]) {
        const edge = edges++;
        this.edgeSlots[slot] = edge + 1;
        this.edgeA[edge] = x; this.edgeB[edge] = y;
        this.edgeN0[edge] = n0; this.edgeN1[edge] = n1;
        this.edgeCount[edge] = 1; this.edgeHard[edge] = 0;
      } else {
        const edge = this.edgeSlots[slot] - 1;
        this.edgeCount[edge]++;
        if (this.edgeN0[edge] !== n0 || this.edgeN1[edge] !== n1) this.edgeHard[edge] = 1;
      }
      this.faceEdges[i + e] = this.edgeSlots[slot] - 1;
    }
    let points = 0, indexCount = 0, layoutChanged = this.faceCount !== faces;
    for (let i = 0; i < sourceIndices.length; i += 3) {
      const first = sourceIndices[i] * 3;
      let flag = 0;
      for (let v = 1; v < 3; v++) for (let axis = 0; axis < 3; axis++) {
        if (Math.abs(normals[sourceIndices[i + v] * 3 + axis] - normals[first + axis]) > 1e-5) flag = 8;
      }
      points += flag ? 15 : 3;
      indexCount += flag ? 48 : 3;
      if (flag) for (let e = 0; e < 3; e++) {
        const edge = this.faceEdges[i + e];
        if (this.edgeHard[edge] || this.edgeCount[edge] <= 1) {
          flag |= 1 << e; points += 5; indexCount += 24;
        }
      }
      if (this.flags[i / 3] !== flag) layoutChanged = true;
      this.flags[i / 3] = flag;
    }
    this.faceCount = faces;
    if (this.positionStorage.length < points * 3) this.positionStorage = new Float32Array(Math.ceil(points * 3 * 1.25));
    if (this.positions.buffer !== this.positionStorage.buffer || this.positions.length !== points * 3) this.positions = this.positionStorage.subarray(0, points * 3);
    if (this.indices.length !== indexCount || (this.indices instanceof Uint16Array) !== (points <= 65536)) {
      this.indices = points <= 65536 ? new Uint16Array(indexCount) : new Uint32Array(indexCount);
      layoutChanged = true;
    }
    if (layoutChanged) this.indexVersion++;
    let vertex = 0, cursor = 0;
    const p = this.trianglePositions, n = this.triangleNormals;
    for (let i = 0; i < sourceIndices.length; i += 3) {
      const flag = this.flags[i / 3];
      for (let v = 0; v < 3; v++) for (let axis = 0; axis < 3; axis++) {
        const offset = sourceIndices[i + v] * 3 + axis;
        p[v * 3 + axis] = source[offset]; n[v * 3 + axis] = this.unitNormals[this.normalIds[sourceIndices[i + v]] * 3 + axis];
      }
      if (!flag) {
        for (let j = 0; j < 9; j++) this.positions[vertex * 3 + j] = p[j];
        if (layoutChanged) for (let j = 0; j < 3; j++) this.indices[cursor + j] = vertex + j;
        vertex += 3; cursor += 3; continue;
      }
      for (let sample = 0; sample < 15; sample++) {
        let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0, plane = 0;
        for (let v = 0; v < 3; v++) {
          const w = patchWeights[sample * 3 + v], j = v * 3;
          px += w * p[j]; nx += w * n[j]; plane += w * n[j] * p[j];
          py += w * p[j + 1]; ny += w * n[j + 1]; plane += w * n[j + 1] * p[j + 1];
          pz += w * p[j + 2]; nz += w * n[j + 2]; plane += w * n[j + 2] * p[j + 2];
        }
        const length = Math.hypot(nx, ny, nz);
        if (length >= 1e-10) {
          const offset = (plane - ((0 + nx * px) + ny * py + nz * pz)) / (1 + length);
          px += nx * offset / length; py += ny * offset / length; pz += nz * offset / length;
        }
        const j = sample * 3;
        this.positions[vertex * 3 + j] = px; this.positions[vertex * 3 + j + 1] = py; this.positions[vertex * 3 + j + 2] = pz;
      }
      if (layoutChanged) for (let j = 0; j < 48; j++) this.indices[cursor + j] = vertex + patchIndices[j];
      cursor += 48;
      let chordVertex = vertex + 15;
      for (let e = 0; e < 3; e++) {
        if (!(flag & (1 << e))) continue;
        const next = (e + 1) % 3;
        for (let step = 0; step <= 4; step++) for (let axis = 0; axis < 3; axis++) {
          const t = step / 4;
          this.positions[(chordVertex + step) * 3 + axis] = p[e * 3 + axis] * (1 - t) + p[next * 3 + axis] * t;
        }
        if (layoutChanged) for (let step = 0; step < 4; step++) {
          const a = vertex + edgePoints[e * 5 + step], b = vertex + edgePoints[e * 5 + step + 1];
          const ca = chordVertex + step, cb = ca + 1;
          this.indices[cursor++] = a; this.indices[cursor++] = ca; this.indices[cursor++] = b;
          this.indices[cursor++] = b; this.indices[cursor++] = ca; this.indices[cursor++] = cb;
        }
        else cursor += 24;
        chordVertex += 5;
      }
      vertex = chordVertex;
    }
    return { positions: this.positions, indices: this.indices, indexVersion: this.indexVersion };
  }
}
