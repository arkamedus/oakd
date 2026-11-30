import { OakMMeshData } from "../../Utils/OakM";

export interface RenderCapabilities {
  highp: boolean;
  fragmentUniforms: number;
  vertexUniforms: number;
  varyings: number;
  uint32: boolean;
  compact: boolean;
}
const capabilities = new WeakMap<WebGLRenderingContext, RenderCapabilities>();
export function getRenderCapabilities(
  gl: WebGLRenderingContext,
): RenderCapabilities {
  const cached = capabilities.get(gl);
  if (cached) return cached;
  const webgl2 =
    typeof WebGL2RenderingContext !== "undefined" &&
    gl instanceof WebGL2RenderingContext;
  const highp =
    webgl2 ||
    (gl.getShaderPrecisionFormat?.(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)
      ?.precision ?? 0) > 0;
  const fragmentUniforms =
    gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) || 16;
  const vertexUniforms = gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) || 128;
  const varyings = gl.getParameter(gl.MAX_VARYING_VECTORS) || 8;
  const result = {
    highp,
    fragmentUniforms,
    vertexUniforms,
    varyings,
    uint32: webgl2 || !!gl.getExtension("OES_element_index_uint"),
    compact:
      fragmentUniforms < 128 || vertexUniforms < 32 || varyings < 7 || !highp,
  };
  capabilities.set(gl, result);
  return result;
}

export function compatibleMesh(
  mesh: OakMMeshData,
  uint32: boolean,
): { mesh: OakMMeshData; unindexed: boolean } {
  if (!(mesh.indices instanceof Uint32Array) || uint32)
    return { mesh, unindexed: false };
  let max = 0;
  for (const index of mesh.indices) max = Math.max(max, index);
  if (max <= 65535)
    return {
      mesh: { ...mesh, indices: new Uint16Array(mesh.indices) },
      unindexed: false,
    };
  const expand = (source: Float32Array, size: number) => {
    const output = new Float32Array(mesh.indices.length * size);
    for (let i = 0; i < mesh.indices.length; i++) {
      for (let c = 0; c < size; c++)
        output[i * size + c] = source[mesh.indices[i] * size + c];
    }
    return output;
  };
  return {
    mesh: {
      ...mesh,
      positions: expand(mesh.positions, 3),
      normals: expand(mesh.normals, 3),
      colors: expand(mesh.colors, 4),
      materials: expand(mesh.materials, 1),
    },
    unindexed: true,
  };
}

// A two-channel depth codec stays within mediump's guaranteed range. Both
// producers (shadow/depth) and consumers select it together.
export function compatiblePrecision(source: string, highp: boolean): string {
  const precision = highp ? "highp" : "mediump";
  source = source
    .replace(/precision highp float;/g, `precision ${precision} float;`)
    .replace(/\bvarying (vec[234]|float)/g, `varying ${precision} $1`);
  if (!highp) {
    source = source.replace(
      /const float PackUpscale[\s\S]*?vec4 encodeFloat\(float depth\) \{[\s\S]*?\n\}/g,
      `vec4 encodeFloat(float depth) {
        if (depth >= 1.0) return vec4(1.0);
        vec2 value = fract(depth * vec2(1.0, 255.0));
        value.x -= value.y / 255.0;
        return vec4(value, 0.0, 1.0);
      }`,
    );
    source = source
      .replace(
        /const float UnpackDownscale[\s\S]*?const vec4 UnpackFactors4[^;]*;/g,
        "",
      )
      .replace(
        /return dot\(color, UnpackFactors4\);/g,
        "return min(1.0, color.r + color.g / 255.0);",
      );
    source = source.replace(/8192\.0/g, "32.0").replace(/4096\.0/g, "16.0");
  }
  return source;
}

interface PackedUniform {
  location: WebGLUniformLocation;
  values: Float32Array;
  component: number;
}
const programUniforms = new WeakMap<WebGLProgram, Map<string, PackedUniform>>();
const scalarUniforms = new WeakMap<WebGLUniformLocation, PackedUniform>();
export function packFloatUniforms(source: string): {
  source: string;
  groups: string[][];
} {
  const names: string[] = [];
  source = source.replace(/uniform float (\w+);/g, (_, name) => {
    names.push(name);
    return "";
  });
  const groups: string[][] = [];
  for (let i = 0; i < names.length; i += 4) groups.push(names.slice(i, i + 4));
  const declarations = groups
    .map(
      (group, i) =>
        `uniform vec4 oakdParams${i};\n` +
        group
          .map((name, j) => `#define ${name} oakdParams${i}.${"xyzw"[j]}`)
          .join("\n"),
    )
    .join("\n");
  // Place declarations after the precision statement (and any GLSL directives).
  return {
    source: source.replace(
      /precision (?:highp|mediump) float;/,
      (match) => `${match}\n${declarations}\n`,
    ),
    groups,
  };
}
export function registerPackedUniforms(
  gl: WebGLRenderingContext,
  program: WebGLProgram,
  groups: string[][],
) {
  const uniforms = new Map<string, PackedUniform>();
  groups.forEach((group, i) => {
    const location = gl.getUniformLocation(program, `oakdParams${i}`);
    if (!location) return;
    const values = new Float32Array(4);
    group.forEach((name, component) =>
      uniforms.set(name, { location, values, component }),
    );
  });
  programUniforms.set(program, uniforms);
}
export function shaderUniform(
  gl: WebGLRenderingContext,
  program: WebGLProgram,
  name: string,
): WebGLUniformLocation | null {
  const packed = programUniforms.get(program)?.get(name);
  if (!packed) return gl.getUniformLocation(program, name);
  const handle = {} as WebGLUniformLocation;
  scalarUniforms.set(handle, packed);
  return handle;
}
export function uniformFloat(
  gl: WebGLRenderingContext,
  location: WebGLUniformLocation,
  value: number,
) {
  const packed = scalarUniforms.get(location);
  if (!packed) {
    gl.uniform1f(location, value);
    return;
  }
  packed.values[packed.component] = value;
  gl.uniform4fv(packed.location, packed.values);
}
