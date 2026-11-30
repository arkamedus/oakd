import { createHash } from "crypto";
import { buildShadowPositions, smoothShadowPoint } from "./shadowGeometry";
import { oakMToMeshData } from "../../Utils/OakM";

it("reconstructs the smooth sphere instead of its triangle chord", () => {
  const positions = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const point = smoothShadowPoint(positions, positions, [1 / 3, 1 / 3, 1 / 3]);
  expect(Math.hypot(...point)).toBeCloseTo(1, 10);
  point.forEach(value => expect(value).toBeCloseTo(1 / Math.sqrt(3), 10));
});

it("preserves planar faces and vertices", () => {
  const positions = [[0, 0, 2], [1, 0, 2], [0, 1, 2]];
  const normals = [[0, 0, 1], [0, 0, 1], [0, 0, 1]];
  expect(smoothShadowPoint(positions, normals, [0.25, 0.25, 0.5])).toEqual([0.25, 0.5, 2]);
  expect(smoothShadowPoint(positions, normals, [1, 0, 0])).toEqual(positions[0]);
});

it("agrees along shared edges regardless of the opposite vertex", () => {
  const a = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const b = [[0, 1, 0], [1, 0, 0], [0, 0, -1]];
  expect(smoothShadowPoint(a, a, [0.3, 0.7, 0])).toEqual(smoothShadowPoint(b, b, [0.7, 0.3, 0]));
});

it("closes smooth cylinder sides against hard caps without changing the source mesh", () => {
  const mesh = oakMToMeshData({ primitives: [{ id: "cylinder", name: "cylinder", type: "cylinder",
    position: { x: 0, y: 0, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 }, material: 0, color: { r: 1, g: 1, b: 1, a: 1 },
  }] }, { meshQuality: 0 });
  const original = mesh.positions.slice();
  const proxy = buildShadowPositions(mesh);
  expect(mesh.positions).toEqual(original);
  expect(proxy.length).toBeGreaterThan(mesh.indices.length * 3);
  expect(Array.from(proxy).every(Number.isFinite)).toBe(true);
  // At every intermediate rim point the curved side must have a cap closure.
  const rim = new Map<string, number>();
  for (let i = 0; i < proxy.length; i += 3) {
    if (Math.abs(proxy[i + 2] - 0.5) > 1e-5) continue;
    if (Math.abs(Math.hypot(proxy[i], proxy[i + 1]) - 0.5) > 1e-5) continue;
    const key = `${proxy[i].toFixed(5)},${proxy[i + 1].toFixed(5)}`;
    rim.set(key, (rim.get(key) || 0) + 1);
  }
  expect(rim.size).toBeGreaterThan(8);
  expect([...rim.values()].every(count => count >= 3)).toBe(true);
});

// Digests captured from the original implementation, including triangle order
// and hard-edge closure strips. These guard the no-visual-change contract.
it.each([
  ["sphere", "612031565aee4325b73912adf484ed3ad8bb8370d5ad60acd812abb858b5f6a4"],
  ["cylinder", "77a19d768a3db57f58bee07fe8ffcfb1745d1352e734c6564c185a98df933b89"],
  ["cone", "1362e83cf024e142c4273ea3ba36ace9db58f22f862fdc256a8d5224c741070c"],
] as const)("preserves exact quality-1 %s shadow geometry", (type, expected) => {
  const mesh = oakMToMeshData({ primitives: Array.from({ length: 8 }, (_, i) => ({
    id: String(i), name: type, type,
    position: { x: i * 2, y: 0, z: 0 }, rotationDeg: { x: 8, y: 16, z: 0 },
    scale: { x: 1, y: 1, z: 1 }, material: 0, color: { r: 1, g: 1, b: 1, a: 1 },
  })) }, { meshQuality: 1 });
  const result = buildShadowPositions(mesh);
  expect(createHash("sha256").update(new Uint8Array(result.buffer)).digest("hex")).toBe(expected);
});

it("preserves a 2048-object flat fixture without subdivision or index wrapping", () => {
  const mesh = oakMToMeshData({ primitives: Array.from({ length: 2048 }, (_, i) => ({
    id: String(i), name: "cube", type: "cube" as const,
    position: { x: i % 64, y: Math.floor(i / 64), z: 0 },
    rotationDeg: { x: 0, y: 0, z: 0 }, scale: { x: .7, y: .7, z: .7 },
    material: 0, color: { r: 1, g: 1, b: 1, a: 1 },
  })) }, { meshQuality: 1 });
  const output = buildShadowPositions(mesh);
  expect(output.length).toBe(mesh.positions.length);
  expect(Buffer.from(output.buffer).equals(Buffer.from(mesh.positions.buffer))).toBe(true);
});
