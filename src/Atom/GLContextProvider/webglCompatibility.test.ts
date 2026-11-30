import { compatibleMesh, compatiblePrecision } from "./webglCompatibility";
import { OakMMeshData } from "../../Utils/OakM";
const fixture = (indices: number[]): OakMMeshData => {
  const length = Math.max(...indices) + 1;
  const positions = new Float32Array(length * 3);
  const normals = new Float32Array(length * 3);
  const colors = new Float32Array(length * 4);
  const materials = new Float32Array(length);
  indices.forEach((i) => {
    positions.set([i, 2, 3], i * 3);
    normals.set([0, 0, 1], i * 3);
    colors.set([1, 0, 0, 1], i * 4);
    materials[i] = 3;
  });
  return {
    positions,
    normals,
    colors,
    materials,
    indices: new Uint32Array(indices),
  };
};
it("narrows by maximum referenced index, including the Uint16 boundary", () => {
  const original = fixture([65535, 1, 0]);
  const result = compatibleMesh(original, false);
  expect(result.unindexed).toBe(false);
  expect(result.mesh.indices).toBeInstanceOf(Uint16Array);
  expect(Array.from(result.mesh.indices)).toEqual([65535, 1, 0]);
  expect(result.mesh.positions).toBe(original.positions);
  expect(original.indices).toBeInstanceOf(Uint32Array);
});
it("expands every attribute in triangle order when a referenced index exceeds Uint16", () => {
  const result = compatibleMesh(fixture([65536, 2, 0]), false);
  expect(result.unindexed).toBe(true);
  expect(Array.from(result.mesh.positions)).toEqual([
    65536, 2, 3, 2, 2, 3, 0, 2, 3,
  ]);
  expect(Array.from(result.mesh.normals)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  expect(Array.from(result.mesh.materials)).toEqual([3, 3, 3]);
  expect(Array.from(result.mesh.colors)).toEqual([
    1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1,
  ]);
});
it("retains supported Uint32 geometry without copies", () => {
  const mesh = fixture([65536, 1, 0]);
  expect(compatibleMesh(mesh, true).mesh).toBe(mesh);
});
it("sets the same varying precision in both stages", () => {
  expect(compatiblePrecision("varying vec3 vNormal;", false)).toBe(
    "varying mediump vec3 vNormal;",
  );
  expect(
    compatiblePrecision("precision highp float;\nvarying vec3 vNormal;", false),
  ).toBe("precision mediump float;\nvarying mediump vec3 vNormal;");
});
