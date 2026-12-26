// CPU preparation only. Run: node util/benchmarks/shadow-scaling.cjs [count ...]
const fs = require('fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, filename);
const { oakMToMeshData } = require('../../src/Utils/OakM.ts');
const { buildShadowPositions, buildIndexedShadowGeometry } = require('../../src/Atom/GLContextProvider/shadowGeometry.ts');
const { ShadowWorkspace } = require('../../src/Atom/GLContextProvider/shadowWorkspace.ts');
const counts = process.argv.slice(2).map(Number);
for (const count of counts.length ? counts : [256, 1024, 2048]) {
  for (const fixture of ['flat', 'mixed', 'curved']) {
    const types = fixture === 'flat' ? ['cube'] : fixture === 'curved' ? ['sphere', 'cylinder'] : ['cube', 'sphere', 'cylinder', 'cone'];
    const side = Math.ceil(Math.sqrt(count));
    const document = { primitives: Array.from({ length: count }, (_, i) => ({
      id: String(i), name: String(i), type: types[i % types.length],
      position: { x: i % side, y: Math.floor(i / side), z: 0 },
      rotationDeg: { x: 0, y: 0, z: 0 }, scale: { x: .7, y: .7, z: .7 },
      material: 0, color: { r: 1, g: 1, b: 1, a: 1 },
    })) };
    const start = performance.now();
    const mesh = oakMToMeshData(document, { meshQuality: 1 });
    const meshMs = performance.now() - start;
    const times = []; let output;
    for (let i = 0; i < 3; i++) {
      const start = performance.now(); output = buildShadowPositions(mesh); times.push(performance.now() - start);
    }
    times.sort((a,b) => a-b);
    const indexedTimes = []; let indexed;
    const workspace = new ShadowWorkspace();
    for (let i = 0; i < 3; i++) {
      const start = performance.now(); indexed = buildIndexedShadowGeometry(mesh, workspace); indexedTimes.push(performance.now() - start);
    }
    indexedTimes.sort((a,b) => a-b);
    console.log(JSON.stringify({ fixture, count, quality: 1, visibleTriangles: mesh.indices.length / 3,
      shadowTriangles: output.length / 9, shadowMiB: +(output.byteLength / 1048576).toFixed(1),
      meshMs: +meshMs.toFixed(1), preparationMedianMs: +times[1].toFixed(1),
      indexedPreparationMedianMs: +indexedTimes[1].toFixed(1),
      indexedShadowMiB: +((indexed.positions.byteLength + indexed.indices.byteLength) / 1048576).toFixed(1) }));
  }
}
