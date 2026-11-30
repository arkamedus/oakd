import { CoreContentProps } from "../../Core/Core.types";
import { OakMMeshData } from "../../Utils/OakM";

export type GLRenderMesh = OakMMeshData | readonly OakMMeshData[];

export interface GLRenderRotation {
	x: number;
	y: number;
	z: number;
}

export interface GLRenderQuaternion {
	x: number;
	y: number;
	z: number;
	w: number;
}

export interface GLRenderCamera {
	from: [number, number, number];
	to: [number, number, number];
	up?: [number, number, number];
	fov?: number;
}

export interface GLRenderConfig {
	pixelRatio?: number | "default";
	maxFPS?: number;
	shadowMapSize?: number;
	meshQuality?: 0 | 1;
	clearColor?: [number, number, number, number];
	lightDirection?: [number, number, number];
	lightPosition?: [number, number, number];
	lightTarget?: [number, number, number];
	lightIntensity?: number;
	/** Apply the normal/light angle to diffuse lighting. False keeps diffuse lighting uniform; shadows are unchanged. Defaults to true. */
	lambertEnabled?: boolean;
	/** Smooth vertex normals also define the curved shadow surface; the visible mesh is unchanged. */
	shadowsEnabled?: boolean;
	/** Constrained WebGL1 contexts use a single shadow view with filtered soft shadows. */
	shadowMode?: "hard" | "soft";
	/** Constant receiver depth bias in normalized shadow depth units. */
	shadowBias?: number;
	/** Smoothed-normal receiver offset as a fraction of shadowFar - shadowNear, scaled at grazing angles. */
	shadowNormalBias?: number;
	/** Angular source spread in degrees (up to 45). Soft mode uses nine light views and optional blocker-distance filtering for contact-hardening penumbrae. */
	shadowSoftness?: number;
	/** Grow soft-shadow blur with blocker distance. Defaults to false (fixed filter radius); true enables contact-hardening penumbrae on the full-capability shader. */
	shadowPenumbraEnabled?: boolean;
	/** Apply stable per-pixel rotation and jitter to soft shadow samples. */
	shadowNoiseEnabled?: boolean;
	/** Number of shadow-map filter samples (1–25). */
	shadowSamples?: number;
	shadowOrthoSize?: number;
	shadowOrthoHalfWidth?: number;
	shadowOrthoHalfHeight?: number;
	shadowCircularFadeEnabled?: boolean;
	shadowNear?: number;
	shadowFar?: number;
	cameraNear?: number;
	cameraFar?: number;
	renderLayer?:
		| "final"
		| "diffuse"
		| "specular"
		| "lighting"
		| "emission"
		| "ssao"
		| "bloom"
		| "depth"
		| "normals"
		| "shadow";
	ssaoEnabled?: boolean;
	postProcessScale?: number;
	ssaoRadius?: number;
	ssaoIntensity?: number;
	ssaoBias?: number;
	ssaoSamples?: number;
	/** Bloom retains HDR lighting when half-float color targets are supported; legacy contexts fall back to LDR. */
	bloomEnabled?: boolean;
	/** Nonnegative HDR peak-channel threshold, applied before display clamping. */
	bloomThreshold?: number;
	bloomIntensity?: number;
	bloomRadius?: number;
	ambientColor?: [number, number, number];
	ambientIntensity?: number;
	rimColor?: [number, number, number];
	rimIntensity?: number;
	rimPower?: number;
	emissionStrength?: number;
}

export interface GLRenderRequest {
	targetCanvas: HTMLCanvasElement;
	mesh: GLRenderMesh;
	width: number;
	height: number;
	rotation?: GLRenderRotation | GLRenderQuaternion;
	cameraDistance?: number;
	cameraOrbit?: number;
	camera?: GLRenderCamera;
	rendering?: GLRenderConfig;
	immediate?: boolean;
	direct?: boolean;
}

export interface GLContextValue {
	isSupported: boolean;
	/** Enqueue a render request; the latest request per target canvas wins within a frame. */
	// eslint-disable-next-line no-unused-vars
	render: (request: GLRenderRequest) => void;
	/** Release per-canvas runtime state when a renderer unmounts. */
	// eslint-disable-next-line no-unused-vars
	release: (targetCanvas: HTMLCanvasElement) => void;
}

export interface GLContextProviderProps extends CoreContentProps<HTMLDivElement> {}
