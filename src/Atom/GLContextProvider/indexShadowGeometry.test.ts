import { ShadowWorkspace } from "./shadowWorkspace";
import { indexShadowGeometry } from './indexShadowGeometry';
import { buildShadowPositions, buildIndexedShadowGeometry } from './shadowGeometry';
import { oakMToMeshData } from '../../Utils/OakM';

it.each(['sphere', 'cylinder', 'cone'] as const)('preserves every ordered %s shadow vertex bit-for-bit', type => {
  const mesh = oakMToMeshData({primitives: [{ id: type, name: type, type,
    position: {x:0,y:0,z:0}, rotationDeg:{x:8,y:16,z:0}, scale:{x:1,y:1,z:1},
    material:0,color:{r:1,g:1,b:1,a:1},
  }]}, {meshQuality:1});
  const original = buildShadowPositions(mesh);
  const {positions, indices} = indexShadowGeometry(original);
  expect(positions.length).toBeLessThan(original.length / 2);
  const expanded = new Float32Array(original.length);
  indices.forEach((index, i) => expanded.set(positions.subarray(index*3,index*3+3), i*3));
  expect(Buffer.from(expanded.buffer).equals(Buffer.from(original.buffer))).toBe(true);
});
it('uses 32-bit indices when the unique vertex count exceeds 65536', () => {
  const source = new Float32Array(65538 * 3);
  for(let i=0;i<65538;i++) source[i*3]=i;
  const indexed=indexShadowGeometry(source);
  expect(indexed.indices).toBeInstanceOf(Uint32Array);
  expect(indexed.indices[65537]).toBe(65537);
});

it.each(['cube', 'sphere', 'cylinder', 'cone'] as const)('builds identical indexed dynamic %s patches without an expanded intermediate', type => {
  const mesh = oakMToMeshData({ primitives: [{ id: type, name: type, type,
    position: {x:0,y:0,z:0}, rotationDeg:{x:8,y:16,z:0}, scale:{x:1,y:1,z:1},
    material:0,color:{r:1,g:1,b:1,a:1},
  }]}, {meshQuality:1});
  const original = buildShadowPositions(mesh);
  const { positions, indices } = buildIndexedShadowGeometry(mesh);
  const expanded = new Float32Array(original.length);
  indices.forEach((index, i) => expanded.set(positions.subarray(index*3,index*3+3), i*3));
  expect(Buffer.from(expanded.buffer).equals(Buffer.from(original.buffer))).toBe(true);
  expect(positions.length).toBeLessThanOrEqual(original.length);
});

it.each(['sphere', 'cylinder', 'cone'] as const)('reuses typed storage while preserving deformed %s geometry exactly', type => {
  const mesh = oakMToMeshData({ primitives: [{ id: type, name: type, type,
    position: {x:0,y:0,z:0}, rotationDeg:{x:0,y:0,z:0}, scale:{x:1,y:1,z:1},
    material:0,color:{r:1,g:1,b:1,a:1},
  }]}, {meshQuality:1});
  const workspace = new ShadowWorkspace();
  const first = workspace.update(mesh);
  for (const scale of [0.8, 1.2, 0.9]) {
    for (let i = 0; i < mesh.positions.length; i += 3) {
      mesh.positions[i + 2] *= scale;
      mesh.normals[i + 2] /= scale;
    }
    const output = workspace.update(mesh);
    expect(output.positions).toBe(first.positions);
    expect(output.indices).toBe(first.indices);
    expect(output.indexVersion).toBe(first.indexVersion);
    const expected = buildShadowPositions(mesh);
    const expanded = new Float32Array(expected.length);
    output.indices.forEach((index, i) => expanded.set(output.positions.subarray(index * 3, index * 3 + 3), i * 3));
    expect(Buffer.from(expanded.buffer).equals(Buffer.from(expected.buffer))).toBe(true);
  }
});
it('rebuilds patch indices when normal continuity changes without changing triangle count', () => {
  const mesh = { positions: new Float32Array([1,0,0, 0,1,0, 0,0,1]),
    normals: new Float32Array([1,0,0, 0,1,0, 0,0,1]), indices: new Uint16Array([0,1,2]) };
  const workspace = new ShadowWorkspace();
  const curved = workspace.update(mesh);
  mesh.normals.set([0,0,1, 0,0,1, 0,0,1]);
  const flat = workspace.update(mesh);
  expect(flat.indexVersion).toBeGreaterThan(curved.indexVersion);
  expect(flat.indices).toHaveLength(3);
  expect(flat.positions).toEqual(mesh.positions);
  mesh.normals.set([1,0,0, 0,1,0, 0,0,1]);
  const restored = workspace.update(mesh);
  expect(restored.indices).toHaveLength(curved.indices.length);
  const expected = buildShadowPositions(mesh);
  const expanded = new Float32Array(expected.length);
  restored.indices.forEach((index, i) => expanded.set(restored.positions.subarray(index*3,index*3+3), i*3));
  expect(expanded).toEqual(expected);
});

it('welds indexed patches without changing triangle order or vertex bits', () => {
  const mesh = oakMToMeshData({primitives:[{id:'c',name:'c',type:'cylinder',
    position:{x:0,y:0,z:0},rotationDeg:{x:8,y:16,z:0},scale:{x:1,y:1,z:1},material:0,color:{r:1,g:1,b:1,a:1}}]}, {meshQuality:1});
  const patch = buildIndexedShadowGeometry(mesh);
  const welded = indexShadowGeometry(patch.positions, patch.indices);
  const expected = buildShadowPositions(mesh);
  const expanded = new Float32Array(expected.length);
  welded.indices.forEach((index,i) => expanded.set(welded.positions.subarray(index*3,index*3+3),i*3));
  expect(Buffer.from(expanded.buffer).equals(Buffer.from(expected.buffer))).toBe(true);
});
it('handles changing topology, capacity growth, shrinkage, and nonzero typed-array offsets', () => {
  const workspace = new ShadowWorkspace();
  for (const count of [1, 20, 2]) {
    const mesh = oakMToMeshData({primitives:Array.from({length:count},(_,i)=>({id:String(i),name:'s',type:'sphere' as const,
      position:{x:i*2,y:0,z:0},rotationDeg:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},material:0,color:{r:1,g:1,b:1,a:1}}))}, {meshQuality:0});
    const storage = new Float32Array(mesh.positions.length + 3);
    storage.set(mesh.positions,3);
    mesh.positions = storage.subarray(3);
    const output = workspace.update(mesh);
    const expected = buildShadowPositions(mesh);
    const expanded = new Float32Array(expected.length);
    output.indices.forEach((index,i) => expanded.set(output.positions.subarray(index*3,index*3+3),i*3));
    expect(Buffer.from(expanded.buffer).equals(Buffer.from(expected.buffer))).toBe(true);
  }
});
