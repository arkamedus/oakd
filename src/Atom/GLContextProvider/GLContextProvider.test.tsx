import * as shadowGeometry from "./shadowGeometry";
import React, { act, useContext } from "react";
import { createRoot, Root } from "react-dom/client";
import GLContextProvider, { GLContext } from "./GLContextProvider";
import { GLContextValue, GLRenderRequest } from "./GLContextProvider.types";
import { createOakMCube, oakMToMeshData } from "../../Utils/OakM";

interface Mock2DContext {
	clearRect: jest.Mock<void, [number, number, number, number]>;
	drawImage: jest.Mock<
		void,
		[CanvasImageSource, number, number, number, number]
	>;
}

interface MountedTree {
	container: HTMLDivElement;
	unmount: () => void;
}

const mount = (element: React.ReactElement): MountedTree => {
	const container = document.createElement("div");
	document.body.appendChild(container);
	let root: Root | null = createRoot(container);
	act(() => {
		root?.render(element);
	});
	return {
		container,
		unmount: () => {
			act(() => {
				root?.unmount();
			});
			root = null;
			container.remove();
		},
	};
};

const createMock2DContext = (): Mock2DContext => ({
	clearRect: jest.fn(),
	drawImage: jest.fn(),
});

const createMockWebGLContext = (): WebGLRenderingContext => {
	let id = 1;
	const nextHandle = () => ({ __id: id++ });

	const gl = {
		MAX_TEXTURE_SIZE: 0x0d33,
		MAX_RENDERBUFFER_SIZE: 0x84e8,
		getParameter: jest.fn(() => 4096),
		HIGH_FLOAT: 0x8df2,
		MAX_FRAGMENT_UNIFORM_VECTORS: 0x8dfd,
		MAX_VERTEX_UNIFORM_VECTORS: 0x8dfb,
		MAX_VARYING_VECTORS: 0x8dfc,
		getShaderPrecisionFormat: jest.fn(() => ({ precision: 23, rangeMin: 127, rangeMax: 127 })),
		DEPTH_TEST: 0x0b71,
		CULL_FACE: 0x0b44,
		BACK: 0x0405,
		CCW: 0x0901,
		VERTEX_SHADER: 0x8b31,
		FRAGMENT_SHADER: 0x8b30,
		COMPILE_STATUS: 0x8b81,
		LINK_STATUS: 0x8b82,
		FRAMEBUFFER: 0x8d40,
		TEXTURE_2D: 0x0de1,
		RGBA: 0x1908,
		UNSIGNED_BYTE: 0x1401,
		TEXTURE_MIN_FILTER: 0x2801,
		NEAREST: 0x2600,
		LINEAR: 0x2601,
		TEXTURE_MAG_FILTER: 0x2800,
		TEXTURE_WRAP_S: 0x2802,
		CLAMP_TO_EDGE: 0x812f,
		TEXTURE_WRAP_T: 0x2803,
		COLOR_ATTACHMENT0: 0x8ce0,
		RENDERBUFFER: 0x8d41,
		DEPTH_COMPONENT16: 0x81a5,
		DEPTH_ATTACHMENT: 0x8d00,
		FRAMEBUFFER_COMPLETE: 0x8cd5,
		ARRAY_BUFFER: 0x8892,
		ELEMENT_ARRAY_BUFFER: 0x8893,
		STATIC_DRAW: 0x88e4,
		DYNAMIC_DRAW: 0x88e8,
		FLOAT: 0x1406,
		TRIANGLES: 0x0004,
		UNSIGNED_SHORT: 0x1403,
		UNSIGNED_INT: 0x1405,
		COLOR_BUFFER_BIT: 0x4000,
		DEPTH_BUFFER_BIT: 0x0100,
		TEXTURE0: 0x84c0,
		TEXTURE1: 0x84c1,
		TEXTURE2: 0x84c2,
		TEXTURE3: 0x84c3,
		TEXTURE4: 0x84c4,
		TEXTURE5: 0x84c5,
		TEXTURE6: 0x84c6,
		TEXTURE7: 0x84c7,
		TEXTURE8: 0x84c8,
		createShader: jest.fn(() => nextHandle()),
		shaderSource: jest.fn(),
		compileShader: jest.fn(),
		getShaderParameter: jest.fn(() => true),
		getShaderInfoLog: jest.fn(() => ""),
		deleteShader: jest.fn(),
		createProgram: jest.fn(() => nextHandle()),
		attachShader: jest.fn(),
		linkProgram: jest.fn(),
		getProgramParameter: jest.fn(() => true),
		getProgramInfoLog: jest.fn(() => ""),
		deleteProgram: jest.fn(),
		getExtension: jest.fn(() => ({})),
		getAttribLocation: jest.fn(() => 1),
		getUniformLocation: jest.fn(() => nextHandle()),
		createFramebuffer: jest.fn(() => nextHandle()),
		createTexture: jest.fn(() => nextHandle()),
		createRenderbuffer: jest.fn(() => nextHandle()),
		bindFramebuffer: jest.fn(),
		bindTexture: jest.fn(),
		texImage2D: jest.fn(),
		texParameteri: jest.fn(),
		framebufferTexture2D: jest.fn(),
		bindRenderbuffer: jest.fn(),
		renderbufferStorage: jest.fn(),
		framebufferRenderbuffer: jest.fn(),
		checkFramebufferStatus: jest.fn(() => 0x8cd5),
		createBuffer: jest.fn(() => nextHandle()),
		bindBuffer: jest.fn(),
		bufferData: jest.fn(),
		bufferSubData: jest.fn(),
		useProgram: jest.fn(),
		viewport: jest.fn(),
		clearColor: jest.fn(),
		clearDepth: jest.fn(),
		enable: jest.fn(),
		cullFace: jest.fn(),
		frontFace: jest.fn(),
		disable: jest.fn(),
		depthMask: jest.fn(),
		clear: jest.fn(),
		uniformMatrix4fv: jest.fn(),
		uniform3f: jest.fn(),
		uniform2f: jest.fn(),
		uniform4fv: jest.fn(),
		activeTexture: jest.fn(),
		uniform1i: jest.fn(),
		uniform1f: jest.fn(),
		enableVertexAttribArray: jest.fn(),
		vertexAttribPointer: jest.fn(),
		drawArrays: jest.fn(),
		drawElements: jest.fn(),
		deleteFramebuffer: jest.fn(),
		deleteTexture: jest.fn(),
		deleteRenderbuffer: jest.fn(),
		deleteBuffer: jest.fn(),
	};

	return gl as unknown as WebGLRenderingContext;
};

const meshA = oakMToMeshData(createOakMCube("mesh-a"));
const meshB = oakMToMeshData(createOakMCube("mesh-b"));

describe("GLContextProvider", () => {
	let capturedContext: GLContextValue | null = null;
	let mockWebGL: WebGLRenderingContext;
	let rafCallbacks: FrameRequestCallback[];
	const twoDContextMap = new WeakMap<HTMLCanvasElement, Mock2DContext>();

	beforeAll(() => {
		(
			globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
		).IS_REACT_ACT_ENVIRONMENT = true;
	});

	const get2DContext = (canvas: HTMLCanvasElement): Mock2DContext => {
		let context = twoDContextMap.get(canvas);
		if (!context) {
			context = createMock2DContext();
			twoDContextMap.set(canvas, context);
		}
		return context;
	};

	const mountProvider = (): MountedTree => {
		const Probe = () => {
			capturedContext = useContext(GLContext);
			return null;
		};
		return mount(
			<GLContextProvider>
				<Probe />
			</GLContextProvider>,
		);
	};

	const requestFor = (
		targetCanvas: HTMLCanvasElement,
		overrides?: Partial<GLRenderRequest>,
	): GLRenderRequest => ({
		targetCanvas,
		mesh: meshA,
		width: 200,
		height: 120,
		...overrides,
	});

	const flushNextFrame = (timeMs = 16) => {
		const callback = rafCallbacks.shift();
		if (!callback) return;
		act(() => {
			callback(timeMs);
		});
	};

	beforeEach(() => {
		capturedContext = null;
		mockWebGL = createMockWebGLContext();
		rafCallbacks = [];

		jest
			.spyOn(window, "requestAnimationFrame")
			.mockImplementation((callback: FrameRequestCallback) => {
				rafCallbacks.push(callback);
				return rafCallbacks.length;
			});
		jest
			.spyOn(window, "cancelAnimationFrame")
			.mockImplementation(() => undefined);

		jest
			.spyOn(HTMLCanvasElement.prototype, "getContext")
			.mockImplementation(function (
				this: HTMLCanvasElement,
				contextId: string,
			) {
				if (contextId === "webgl") {
					return mockWebGL as unknown as WebGLRenderingContext;
				}
				if (contextId === "2d") {
					return get2DContext(this) as unknown as CanvasRenderingContext2D;
				}
				return null;
			} as typeof HTMLCanvasElement.prototype.getContext);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	afterAll(() => {
		(
			globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
		).IS_REACT_ACT_ENVIRONMENT = false;
	});


	it("uses Content layout semantics for fill, grow, wide and padding", () => {
		const mounted = mount(<GLContextProvider fill grow wide pad aria-label="Scene" />);
		const provider = mounted.container.querySelector(".gl-context-provider")!;
		for (const name of ["content", "fill", "grow", "wide", "pad"]) {
			expect(provider.classList.contains(name)).toBe(true);
			expect(provider.hasAttribute(name)).toBe(false);
		}
		expect(provider.getAttribute("aria-label")).toBe("Scene");
		mounted.unmount();
	});

	it("keeps light views stable when noise and filter sample counts change with Lambert off", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");
		const rendering = { lambertEnabled: false, shadowMode: "soft" as const, shadowSoftness: 8, shadowSamples: 9, shadowNoiseEnabled: true };
		context.render(requestFor(canvas, { rendering }));
		flushNextFrame(20);
		const locations = mockWebGL.getUniformLocation as jest.Mock;
		const uniform = (name: string) => locations.mock.results[locations.mock.calls.findIndex(call => call[1] === name)].value;
		const views = () => (mockWebGL.uniformMatrix4fv as jest.Mock).mock.calls.filter(call => call[0] === uniform("uShadowLightViews[0]")).slice(-1)[0][2];
		const originalViews = Array.from(views());
		expect(originalViews).toHaveLength(9 * 16);
		expect(mockWebGL.uniform1f).toHaveBeenCalledWith(uniform("uLambertEnabled"), 0);
		expect(mockWebGL.uniform1f).toHaveBeenCalledWith(uniform("uShadowNoiseEnabled"), 1);
		context.render(requestFor(canvas, { rendering: { ...rendering, shadowSamples: 25, shadowNoiseEnabled: false } }));
		flushNextFrame(40);
		expect(Array.from(views())).toEqual(originalViews);
		expect(mockWebGL.uniform1f).toHaveBeenCalledWith(uniform("uShadowNoiseEnabled"), 0);
		expect(mockWebGL.uniform1i).toHaveBeenCalledWith(uniform("uShadowSamples"), 25);
		context.render(requestFor(canvas, { rendering: { ...rendering, shadowMode: "hard" } }));
		flushNextFrame(60);
		expect(views()).toHaveLength(16);
		mounted.unmount();
	});

	it("uses half-float scene and bloom buffers and preserves HDR thresholds", () => {
		(mockWebGL.getExtension as jest.Mock).mockImplementation(name => name === "OES_texture_half_float" ? { HALF_FLOAT_OES: 0x8d61 } : {});
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		context.render(requestFor(document.createElement("canvas"), { rendering: { bloomEnabled: true, bloomThreshold: 2, shadowsEnabled: false, ssaoEnabled: false } }));
		flushNextFrame(20);
		const allocations = (mockWebGL.texImage2D as jest.Mock).mock.calls;
		expect(allocations.filter(call => call[7] === 0x8d61)).toHaveLength(4);
		const locations = mockWebGL.getUniformLocation as jest.Mock;
		const threshold = locations.mock.results[locations.mock.calls.findIndex(call => call[1] === "uThreshold")].value;
		expect(mockWebGL.uniform1f).toHaveBeenCalledWith(threshold, 2);
		mounted.unmount();
	});

	it("keeps bloom renderable when half-float targets are unavailable", () => {
		(mockWebGL.getExtension as jest.Mock).mockReturnValue(null);
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		context.render(requestFor(document.createElement("canvas"), { rendering: { bloomEnabled: true, shadowsEnabled: false, ssaoEnabled: false } }));
		flushNextFrame(20);
		const allocations = (mockWebGL.texImage2D as jest.Mock).mock.calls;
		expect(allocations.filter(call => call[3] === 200 || call[3] === 100)).toHaveLength(4);
		expect(allocations.every(call => call[7] === mockWebGL.UNSIGNED_BYTE)).toBe(true);
		mounted.unmount();
	});

	it.each([false, true])("renders all passes on constrained WebGL1 (expanded indices: %s)", expanded => {
		(mockWebGL.getExtension as jest.Mock).mockReturnValue(null);
		(mockWebGL.getShaderPrecisionFormat as jest.Mock).mockReturnValue({ precision: 0 });
		(mockWebGL.getParameter as jest.Mock).mockImplementation(key => key === mockWebGL.MAX_FRAGMENT_UNIFORM_VECTORS ? 16 : key === mockWebGL.MAX_VERTEX_UNIFORM_VECTORS ? 128 : key === mockWebGL.MAX_VARYING_VECTORS ? 8 : 4096);
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const base = oakMToMeshData(createOakMCube("compat"));
		const last = expanded ? 65536 : 2;
		const positions = new Float32Array((last + 1) * 3);
		positions.set([0,0,0,1,0,0]); positions.set([0,1,0], last * 3);
		const normals = new Float32Array(positions.length);
		for (let i = 2; i < normals.length; i += 3) normals[i] = 1;
		const mesh = { ...base, positions, normals, colors: new Float32Array((last + 1) * 4).fill(1), materials: new Float32Array(last + 1), indices: new Uint32Array([0,1,last]) };
		context.render(requestFor(document.createElement("canvas"), { mesh, rendering: { shadowsEnabled: true, shadowMode: "soft", ssaoEnabled: true, bloomEnabled: true } }));
		flushNextFrame(20);
		const sources = (mockWebGL.shaderSource as jest.Mock).mock.calls.map(call => call[1] as string);
		expect(sources.some(source => source.includes("uShadowLightViews["))).toBe(false);
		expect(sources.every(source => !source.includes("precision highp float"))).toBe(true);
		expect(sources.every(source => !source.includes("16777216") && !source.includes("256.0 * 256.0"))).toBe(true);
		const elements = (mockWebGL.drawElements as jest.Mock).mock.calls;
		expect(elements.every(call => call[2] === mockWebGL.UNSIGNED_SHORT)).toBe(true);
		if (expanded) expect((mockWebGL.drawArrays as jest.Mock).mock.calls.filter(call => call[2] === 3).length).toBeGreaterThanOrEqual(4);
		else expect(elements.filter(call => call[1] === 3).length).toBeGreaterThanOrEqual(4);
		expect(mockWebGL.activeTexture).not.toHaveBeenCalledWith(mockWebGL.TEXTURE8);
		mounted.unmount();
	});

	it("defaults penumbra off and forwards explicit toggles without changing softness or noise", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");
		const rendering = { shadowMode: "soft" as const, shadowSoftness: 8, shadowNoiseEnabled: true };
		context.render(requestFor(canvas, { rendering })); flushNextFrame(20);
		const locations = mockWebGL.getUniformLocation as jest.Mock;
		const uniform = (name: string) => locations.mock.results[locations.mock.calls.findIndex(call => call[1] === name)].value;
		const lastValue = (name: string) => (mockWebGL.uniform1f as jest.Mock).mock.calls.filter(call => call[0] === uniform(name)).slice(-1)[0][1];
		expect(lastValue("uShadowPenumbraEnabled")).toBe(0);
		context.render(requestFor(canvas, { rendering: { ...rendering, shadowPenumbraEnabled: true } })); flushNextFrame(40);
		expect(lastValue("uShadowPenumbraEnabled")).toBe(1);
		expect(lastValue("uShadowSoftness")).toBe(8);
		expect(lastValue("uShadowNoiseEnabled")).toBe(1);
		context.render(requestFor(canvas, { rendering })); flushNextFrame(60);
		expect(lastValue("uShadowPenumbraEnabled")).toBe(0);
		mounted.unmount();
	});

	it("retains unindexed shadows when WebGL1 cannot address the indexed shadow mesh", () => {
		(mockWebGL.getExtension as jest.Mock).mockReturnValue(null);
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const mesh = oakMToMeshData({ primitives: Array.from({ length: 20 }, (_, i) => ({
			id: String(i), name: "sphere", type: "sphere" as const,
			position: { x: i * 2, y: 0, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 },
			scale: { x: 1, y: 1, z: 1 }, material: 0, color: { r: 1, g: 1, b: 1, a: 1 },
		})) }, { meshQuality: 1 });
		expect(mesh.indices).toBeInstanceOf(Uint16Array);
		context.render(requestFor(document.createElement("canvas"), { mesh }));
		flushNextFrame(20);
		expect((mockWebGL.drawArrays as jest.Mock).mock.calls.some(call => call[2] > mesh.indices.length)).toBe(true);
		mounted.unmount();
	});

	it("keeps GPU resources per direct canvas while alternating viewports", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const mesh = oakMToMeshData(createOakMCube());
		const canvases = Array.from({ length: 4 }, () => document.createElement("canvas"));
		canvases.forEach(canvas => context.render(requestFor(canvas, { mesh, direct: true })));
		flushNextFrame(20);
		const programs = (mockWebGL.createProgram as jest.Mock).mock.calls.length;
		const uploads = (mockWebGL.bufferData as jest.Mock).mock.calls.length;
		canvases.forEach(canvas => context.render(requestFor(canvas, { mesh, direct: true, cameraOrbit: 0.5 })));
		flushNextFrame(40);
		expect(mockWebGL.createProgram).toHaveBeenCalledTimes(programs);
		expect(mockWebGL.bufferData).toHaveBeenCalledTimes(uploads);
		canvases.forEach(canvas => context.release(canvas));
		mounted.unmount();
	});

	it("reuses shadow depth for camera-only motion and invalidates geometry, transforms, and light changes", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");
		const mesh = oakMToMeshData(createOakMCube());
		const base = requestFor(canvas, { mesh, rendering: { shadowMode: "soft", shadowSoftness: 8, shadowMapSize: 1024 } });
		const shadowTiles = () => (mockWebGL.viewport as jest.Mock).mock.calls.filter(call => call[0] === 1024 && call[1] === 0 && call[2] === 1024).length;
		context.render(base); flushNextFrame(20);
		expect(shadowTiles()).toBe(1);
		context.render({ ...base, cameraOrbit: 0.3 }); flushNextFrame(40);
		expect(shadowTiles()).toBe(1);
		context.render({ ...base, rotation: { x: 0.2, y: 0, z: 0 } }); flushNextFrame(60);
		expect(shadowTiles()).toBe(2);
		context.render({ ...base, mesh: { ...mesh, positions: mesh.positions.map(value => value * 1.1) } }); flushNextFrame(80);
		expect(shadowTiles()).toBe(3);
		context.render({ ...base, rendering: { ...base.rendering, lightDirection: [1, 0, 1] } }); flushNextFrame(100);
		expect(shadowTiles()).toBe(4);
		// Returning to the old view must redraw after the shared atlas was overwritten.
		context.render(base); flushNextFrame(120);
		expect(shadowTiles()).toBe(5);
		mounted.unmount();
	});

	it("shares shadow preparation across dynamic viewports and rebuilds changed meshes", () => {
		const prepare = jest.spyOn(shadowGeometry, "buildIndexedShadowGeometry");
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const mesh = oakMToMeshData({ primitives: [{ id: "sphere", name: "sphere", type: "sphere",
			position: { x: 0, y: 0, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 },
			scale: { x: 1, y: 1, z: 1 }, material: 0, color: { r: 1, g: 1, b: 1, a: 1 },
		}] }, { meshQuality: 0 });
		mesh.usage = "dynamic";
		const canvases = Array.from({ length: 4 }, () => document.createElement("canvas"));
		canvases.forEach(canvas => context.render(requestFor(canvas, { mesh })));
		flushNextFrame(20);
		expect(prepare).toHaveBeenCalledTimes(1);
		const changed = { ...mesh, positions: mesh.positions.map(value => value * 1.1) };
		canvases.forEach(canvas => context.render(requestFor(canvas, { mesh: changed })));
		flushNextFrame(40);
		expect(prepare).toHaveBeenCalledTimes(2);
		expect(prepare).toHaveBeenLastCalledWith(changed, expect.anything());
		mounted.unmount();
	});

	it("reuses GPU capacity and skips unchanged attributes for an in-place dynamic update beside a static mesh", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");
		const scene = oakMToMeshData(createOakMCube());
		const moving = oakMToMeshData({ primitives: [{ id: "sphere", name: "sphere", type: "sphere",
			position: { x: 0, y: 0, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 },
			scale: { x: 1, y: 1, z: 1 }, material: 0, color: { r: 1, g: 1, b: 1, a: 1 },
		}] }, { meshQuality: 0 });
		moving.usage = "dynamic";
		context.render(requestFor(canvas, { mesh: [scene, moving] })); flushNextFrame(20);
		const allocations = (mockWebGL.bufferData as jest.Mock).mock.calls.length;
		const handles = (mockWebGL.createBuffer as jest.Mock).mock.calls.length;
		(mockWebGL.bufferSubData as jest.Mock).mockClear();
		for (let i = 2; i < moving.positions.length; i += 3) moving.positions[i] *= 1.1;
		context.render(requestFor(canvas, { mesh: [scene, { ...moving }] })); flushNextFrame(40);
		expect(mockWebGL.bufferData).toHaveBeenCalledTimes(allocations);
		expect(mockWebGL.createBuffer).toHaveBeenCalledTimes(handles);
		const uploads = (mockWebGL.bufferSubData as jest.Mock).mock.calls;
		expect(uploads).toHaveLength(3); // positions, normals, shadow positions
		expect(uploads.map(call => call[2])).toContain(moving.positions);
		expect(uploads.map(call => call[2])).toContain(moving.normals);
		expect(uploads.every(call => call[0] === mockWebGL.ARRAY_BUFFER)).toBe(true);
		// Detect changed contents even when the typed-array identity is retained.
		moving.colors[0] = 0.25;
		moving.materials[0] = 2;
		(mockWebGL.bufferSubData as jest.Mock).mockClear();
		context.render(requestFor(canvas, { mesh: [scene, { ...moving }] })); flushNextFrame(60);
		expect((mockWebGL.bufferSubData as jest.Mock).mock.calls.map(call => call[2])).toEqual(expect.arrayContaining([moving.colors, moving.materials]));
		mounted.unmount();
	});

	it("caches curved shadow geometry with Lambert shading disabled", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const mesh = oakMToMeshData({ primitives: [{ id: "sphere", name: "sphere", type: "sphere",
			position: { x: 0, y: 0, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 },
			scale: { x: 1, y: 1, z: 1 }, material: 0, color: { r: 1, g: 1, b: 1, a: 1 },
		}] }, { meshQuality: 0 });
		const canvas = document.createElement("canvas");
		const request = requestFor(canvas, { mesh, rendering: { lambertEnabled: false } });
		context.render(request);
		flushNextFrame(20);
		expect((mockWebGL.drawElements as jest.Mock).mock.calls.some(call => call[1] > mesh.indices.length)).toBe(true);
		expect(mockWebGL.drawElements).toHaveBeenCalledWith(mockWebGL.TRIANGLES, mesh.indices.length, mockWebGL.UNSIGNED_SHORT, 0);
		(mockWebGL.bufferSubData as jest.Mock).mockClear();
		context.render({ ...request, cameraOrbit: 0.4 });
		flushNextFrame(40);
		expect(mockWebGL.bufferSubData).not.toHaveBeenCalled();
		mounted.unmount();
	});

	it("updates normal-offset depth scale per render without leaking between canvases", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");
		context.render(requestFor(canvas, { rendering: { shadowNear: 2, shadowFar: 42, shadowNormalBias: 0.001 } }));
		flushNextFrame(20);
		const locations = mockWebGL.getUniformLocation as jest.Mock;
		const uniform = (name: string) => locations.mock.results[
			locations.mock.calls.findIndex((call: unknown[]) => call[1] === name)
		].value;
		expect(mockWebGL.uniform1f).toHaveBeenCalledWith(uniform("uShadowDepthRange"), 40);
		expect(mockWebGL.uniform1f).toHaveBeenCalledWith(uniform("uShadowNormalBias"), 0.001);
		(mockWebGL.uniform1f as jest.Mock).mockClear();
		context.render(requestFor(document.createElement("canvas")));
		flushNextFrame(40);
		expect(mockWebGL.uniform1f).toHaveBeenCalledWith(uniform("uShadowDepthRange"), 119);
		expect(mockWebGL.uniform1f).toHaveBeenCalledWith(uniform("uShadowNormalBias"), 0.00012);
		mounted.unmount();
	});

	it("disables Lambert lighting independently of shadows and restores it for the next render", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");
		context.render(requestFor(canvas, { rendering: { lambertEnabled: false } }));
		flushNextFrame(20);
		const locations = mockWebGL.getUniformLocation as jest.Mock;
		const uniform = (name: string) => locations.mock.results[
			locations.mock.calls.findIndex((call: unknown[]) => call[1] === name)
		].value;
		expect(mockWebGL.uniform1f).toHaveBeenCalledWith(uniform("uLambertEnabled"), 0);
		expect(mockWebGL.uniform1f).toHaveBeenCalledWith(uniform("uShadowsEnabled"), 1);
		(mockWebGL.uniform1f as jest.Mock).mockClear();
		context.render(requestFor(canvas));
		flushNextFrame(40);
		expect(mockWebGL.uniform1f).toHaveBeenCalledWith(uniform("uLambertEnabled"), 1);
		mounted.unmount();
	});

	it("batches multiple render requests for the same canvas into one draw per frame", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");
		const context2D = get2DContext(canvas);

		context.render(requestFor(canvas, { width: 120 }));
		context.render(requestFor(canvas, { width: 240 }));
		expect(window.requestAnimationFrame).toHaveBeenCalledTimes(1);
		expect(context2D.drawImage).toHaveBeenCalledTimes(0);

		flushNextFrame(20);
		expect(context2D.drawImage).toHaveBeenCalledTimes(1);
		expect(canvas.width).toBe(240);
		mounted.unmount();
	});

	it("draws each dirty canvas once in a shared flush frame", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const firstCanvas = document.createElement("canvas");
		const secondCanvas = document.createElement("canvas");
		const firstContext2D = get2DContext(firstCanvas);
		const secondContext2D = get2DContext(secondCanvas);

		context.render(requestFor(firstCanvas));
		context.render(requestFor(secondCanvas, { width: 160, height: 90 }));
		expect(window.requestAnimationFrame).toHaveBeenCalledTimes(1);

		flushNextFrame(20);
		expect(firstContext2D.drawImage).toHaveBeenCalledTimes(1);
		expect(secondContext2D.drawImage).toHaveBeenCalledTimes(1);
		mounted.unmount();
	});

	it("does not rewrite layout attributes when only camera or mesh inputs change", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");
		const context2D = get2DContext(canvas);

		context.render(
			requestFor(canvas, { width: 200, height: 100, mesh: meshA }),
		);
		flushNextFrame(20);
		expect(context2D.drawImage).toHaveBeenCalledTimes(1);

		let numericWidth = canvas.width;
		let numericHeight = canvas.height;
		let cssWidth = canvas.style.width;
		let cssHeight = canvas.style.height;
		let widthWrites = 0;
		let heightWrites = 0;
		let cssWidthWrites = 0;
		let cssHeightWrites = 0;

		Object.defineProperty(canvas, "width", {
			configurable: true,
			get: () => numericWidth,
			set: (value: number) => {
				widthWrites += 1;
				numericWidth = Number(value);
			},
		});
		Object.defineProperty(canvas, "height", {
			configurable: true,
			get: () => numericHeight,
			set: (value: number) => {
				heightWrites += 1;
				numericHeight = Number(value);
			},
		});
		Object.defineProperty(canvas.style, "width", {
			configurable: true,
			get: () => cssWidth,
			set: (value: string) => {
				cssWidthWrites += 1;
				cssWidth = value;
			},
		});
		Object.defineProperty(canvas.style, "height", {
			configurable: true,
			get: () => cssHeight,
			set: (value: string) => {
				cssHeightWrites += 1;
				cssHeight = value;
			},
		});

		context.render(
			requestFor(canvas, {
				width: 200,
				height: 100,
				mesh: meshB,
				camera: {
					from: [2.5, 2.5, 2.5],
					to: [0, 0, 0],
					up: [0, 0, 1],
				},
			}),
		);
		flushNextFrame(40);

		expect(context2D.drawImage).toHaveBeenCalledTimes(2);
		expect(widthWrites).toBe(0);
		expect(heightWrites).toBe(0);
		expect(cssWidthWrites).toBe(0);
		expect(cssHeightWrites).toBe(0);
		mounted.unmount();
	});

	it("drops pending work for a canvas after release", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");
		const context2D = get2DContext(canvas);

		context.render(requestFor(canvas));
		context.release(canvas);
		flushNextFrame(20);

		expect(context2D.drawImage).toHaveBeenCalledTimes(0);
		mounted.unmount();
	});

	it("uses nearest filtering for gbuffer targets when SSAO is enabled", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");

		context.render(
			requestFor(canvas, {
				rendering: {
					ssaoEnabled: true,
				},
			}),
		);
		flushNextFrame(20);

		const texParameteri = mockWebGL.texParameteri as jest.Mock;
		const nearest = (mockWebGL as unknown as { NEAREST: number }).NEAREST;
		const nearestCalls = texParameteri.mock.calls.filter(
			(call) => call[2] === nearest,
		);
		expect(nearestCalls.length).toBeGreaterThan(0);
		mounted.unmount();
	});

	it("draws Uint32 meshes with unsigned int element indices", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");
		const uint32Mesh = {
			positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
			normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
			colors: new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]),
			materials: new Float32Array([0, 0, 0]),
			indices: new Uint32Array([0, 1, 2]),
		};

		context.render(requestFor(canvas, { mesh: uint32Mesh }));
		flushNextFrame(20);

		expect(mockWebGL.getExtension).toHaveBeenCalledWith(
			"OES_element_index_uint",
		);
		const unsignedInt = (mockWebGL as unknown as { UNSIGNED_INT: number })
			.UNSIGNED_INT;
		expect(mockWebGL.drawElements).toHaveBeenCalledWith(
			mockWebGL.TRIANGLES,
			uint32Mesh.indices.length,
			unsignedInt,
			0,
		);
		mounted.unmount();
	});

	it("skips SSAO and bloom passes for non-final debug layers", () => {
		const mounted = mountProvider();
		const context = capturedContext as GLContextValue;
		const canvas = document.createElement("canvas");

		context.render(
			requestFor(canvas, {
				rendering: {
					renderLayer: "diffuse",
					ssaoEnabled: true,
					bloomEnabled: true,
				},
			}),
		);
		flushNextFrame(20);

		const drawArrays = mockWebGL.drawArrays as jest.Mock;
		expect(drawArrays).toHaveBeenCalledTimes(1);
		mounted.unmount();
	});
});
