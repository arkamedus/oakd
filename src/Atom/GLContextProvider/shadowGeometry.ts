import { ShadowWorkspace } from "./shadowWorkspace";
import type { OakMMeshData } from "../../Utils/OakM";

/** Matches the rational vertex-normal surface used by the receiver shader. */
const interpolateShadowPoint = (
  positions: readonly (readonly number[])[],
  normals: readonly (readonly number[])[],
  weights: readonly number[],
): number[] => {
  const point = [0, 0, 0];
  const normal = [0, 0, 0];
  let plane = 0;
  for (let i = 0; i < 3; i++) {
    for (let axis = 0; axis < 3; axis++) {
      const n = normals[i][axis];
      point[axis] += weights[i] * positions[i][axis];
      normal[axis] += weights[i] * n;
      plane += weights[i] * n * positions[i][axis];
    }
  }
  const length = Math.hypot(...normal);
  if (length < 1e-10) return point;
  const offset = (plane - normal.reduce((sum, n, axis) => sum + n * point[axis], 0)) / (1 + length);
  return point.map((value, axis) => value + normal[axis] * offset / length);
};

const normalized = (normal: readonly number[]): number[] => {
  const length = Math.hypot(...normal);
  return normal.map(value => length > 1e-10 ? value / length : 0);
};

export const smoothShadowPoint = (
  positions: readonly (readonly number[])[],
  normals: readonly (readonly number[])[],
  weights: readonly number[],
): number[] => interpolateShadowPoint(positions, normals.map(normalized), weights);

/** Shadow-only curved patches; visible geometry and hard-face normals are unchanged. */
const prepareShadowGeometry = (mesh: Pick<OakMMeshData, "positions" | "normals" | "indices">, indexed: boolean) => {
  const segments = 4;
  const vertexCount = mesh.positions.length / 3;
  const positionIds = new Uint32Array(vertexCount);
  const normalIds = new Uint32Array(vertexCount);
  const positionLookup = new Map<string, number>();
  const normalLookup = new Map<string, number>();
  const unitNormals: number[][] = [];
  for (let i = 0; i < vertexCount; i++) {
    const offset = i * 3;
    const position = `${mesh.positions[offset]},${mesh.positions[offset + 1]},${mesh.positions[offset + 2]}`;
    const normal = `${mesh.normals[offset]},${mesh.normals[offset + 1]},${mesh.normals[offset + 2]}`;
    if (!positionLookup.has(position)) positionLookup.set(position, positionLookup.size);
    if (!normalLookup.has(normal)) normalLookup.set(normal, normalLookup.size);
    positionIds[i] = positionLookup.get(position)!;
    normalIds[i] = normalLookup.get(normal)!;
  }
  const edgeKey = (a: number, b: number) => {
    const x = positionIds[a], y = positionIds[b];
    return Math.min(x, y) * vertexCount + Math.max(x, y);
  };
  const edges = new Map<number, { first: number; second: number; count: number; hard: boolean }>();
  for (let i = 0; i < mesh.indices.length; i += 3) {
    for (let e = 0; e < 3; e++) {
      const a = mesh.indices[i + e], b = mesh.indices[i + (e + 1) % 3];
      const key = edgeKey(a, b);
      const first = normalIds[positionIds[a] <= positionIds[b] ? a : b];
      const second = normalIds[positionIds[a] <= positionIds[b] ? b : a];
      const edge = edges.get(key);
      if (edge) { edge.count++; edge.hard ||= edge.first !== first || edge.second !== second; }
      else edges.set(key, { first, second, count: 1, hard: false });
    }
  }
  // Size the output once: large fixtures otherwise grow a boxed-number array
  // and then allocate a second full copy for the GPU upload.
  const curvedFaces = new Uint8Array(mesh.indices.length / 3);
  let floatCount = 0;
  let pointCount = 0;
  for (let index = 0; index < mesh.indices.length; index += 3) {
    const first = mesh.indices[index] * 3;
    let curved = false;
    for (let vertex = 1; vertex < 3; vertex++) {
      const offset = mesh.indices[index + vertex] * 3;
      for (let axis = 0; axis < 3; axis++) {
        if (Math.abs(mesh.normals[offset + axis] - mesh.normals[first + axis]) > 1e-5) curved = true;
      }
    }
    curvedFaces[index / 3] = curved ? 1 : 0;
    floatCount += curved ? segments * segments * 9 : 9;
    pointCount += curved ? (segments + 1) * (segments + 2) / 2 : 3;
    if (curved) for (let e = 0; e < 3; e++) {
      const edge = edges.get(edgeKey(mesh.indices[index + e], mesh.indices[index + (e + 1) % 3]))!;
      if (edge.hard || edge.count <= 1) {
        floatCount += segments * 18;
        pointCount += segments + 1;
      }
    }
  }
  const result = new Float32Array(indexed ? pointCount * 3 : floatCount);
  const outputIndices = indexed ? (pointCount <= 65536 ? new Uint16Array(floatCount / 3) : new Uint32Array(floatCount / 3)) : undefined;
  const pointIndices = new Map<number[], number>();
  let cursor = 0, indexCursor = 0;
  const append = (...points: number[][]) => {
    for (const point of points) {
      if (outputIndices) {
        let index = pointIndices.get(point);
        if (index === undefined) {
          index = cursor / 3;
          pointIndices.set(point, index);
          result.set(point, cursor); cursor += 3;
        }
        outputIndices[indexCursor++] = index;
      } else { result.set(point, cursor); cursor += 3; }
    }
  };
  for (let index = 0; index < mesh.indices.length; index += 3) {
    pointIndices.clear();
    const indices = Array.from(mesh.indices.slice(index, index + 3));
    const positions = indices.map(i => Array.from(mesh.positions.slice(i * 3, i * 3 + 3)));
    if (!curvedFaces[index / 3]) { append(...positions); continue; }
    // Adjacent output triangles share the same 15 patch samples.
    const patchNormals = indices.map(i => unitNormals[i] ?? (unitNormals[i] =
      normalized([mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2]])));
    const points: number[][] = [];
    const point = (u: number, v: number) => {
      const key = u * (segments + 1) + v;
      return points[key] ?? (points[key] = interpolateShadowPoint(positions, patchNormals,
        [1 - (u + v) / segments, u / segments, v / segments]));
    };
    for (let u = 0; u < segments; u++) {
      for (let v = 0; v < segments - u; v++) {
        append(point(u, v), point(u + 1, v), point(u, v + 1));
        if (u + v < segments - 1) append(point(u + 1, v), point(u + 1, v + 1), point(u, v + 1));
      }
    }
    // Close the strip between a curved patch edge and an adjoining hard face.
    // Shared smooth edges use the same patch and need no strip.
    for (let e = 0; e < 3; e++) {
      const next = (e + 1) % 3;
      const edge = edges.get(edgeKey(indices[e], indices[next]))!;
      if (!edge.hard && edge.count > 1) continue;
      const edgePoint = (t: number) => {
        const step = t * segments;
        return e === 0 ? point(step, 0) : e === 1 ? point(segments - step, step) : point(0, segments - step);
      };
      const chords: number[][] = [];
      const chord = (t: number) => chords[t * segments] ?? (chords[t * segments] =
        positions[e].map((value, axis) => value * (1 - t) + positions[next][axis] * t));
      for (let i = 0; i < segments; i++) {
        const a = i / segments, b = (i + 1) / segments;
        append(edgePoint(a), chord(a), edgePoint(b),
          edgePoint(b), chord(a), chord(b));
      }
    }
  }
  return { positions: result, indices: outputIndices };
};

export const buildShadowPositions = (mesh: Pick<OakMMeshData, "positions" | "normals" | "indices">): Float32Array =>
  prepareShadowGeometry(mesh, false).positions;

/** Reuse patch samples directly when rebuilding dynamic meshes, without an expanded intermediate. */
export const buildIndexedShadowGeometry = (
  mesh: Pick<OakMMeshData, "positions" | "normals" | "indices">,
  workspace = new ShadowWorkspace(),
) => workspace.update(mesh);
