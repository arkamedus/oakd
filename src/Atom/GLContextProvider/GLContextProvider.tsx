import { getRenderCapabilities, compatibleMesh, compatiblePrecision, packFloatUniforms, registerPackedUniforms, shaderUniform, uniformFloat } from "./webglCompatibility";
import React, {
	createContext,
	useCallback,
	useEffect,
	useMemo,
	useRef,
} from "react";
import {
	GLContextProviderProps,
	GLRenderConfig,
	GLContextValue,
	GLRenderQuaternion,
	GLRenderRequest,
} from "./GLContextProvider.types";
import type { OakMMeshData } from "../../Utils/OakM";
import { Quat4 } from "../../Utils/Quat4";
import Content from "../../Layout/Content/Content";
import "./GLContextProvider.css";
import { buildIndexedShadowGeometry } from "./shadowGeometry";
import { indexShadowGeometry, IndexedShadowGeometry } from "./indexShadowGeometry";
import { ShadowWorkspace } from "./shadowWorkspace";
import { shadowLightDirections } from "./shadowLightSampling";

const MATERIAL_SLOTS = 32;
const DEFAULT_SHADOW_MAP_SIZE = 1024;
const DEFAULT_SHADOW_BIAS = 0.0002;
const DEFAULT_SHADOW_NORMAL_BIAS = 0.00012;
const DEFAULT_SHADOW_SOFTNESS = 1.5;
const DEFAULT_SHADOW_SAMPLES = 9;
const DEFAULT_SHADOW_ORTHO_SIZE = 8;
const DEFAULT_SHADOW_NEAR = 1;
const DEFAULT_SHADOW_FAR = 120;
const DEFAULT_CAMERA_NEAR = 0.1;
const DEFAULT_CAMERA_FAR = 250;

const SHADOW_VERTEX_SHADER = `
attribute vec3 aPosition;
uniform mat4 uLightProjection;
uniform mat4 uLightView;
uniform mat4 uModel;

void main(void) {
	gl_Position = uLightProjection * uLightView * uModel * vec4(aPosition, 1.0);
}
`;

const SHADOW_FRAGMENT_SHADER = `
precision highp float;

const float PackUpscale = 256.0 / 255.0;
const float ShiftRight8 = 1.0 / 256.0;
const vec3 PackFactors = vec3(256.0 * 256.0 * 256.0, 256.0 * 256.0, 256.0);

vec4 encodeFloat(float depth) {
	if (depth <= 0.0) {
		return vec4(0.0);
	}
	if (depth >= 1.0) {
		return vec4(1.0);
	}
	vec4 packedDepth = vec4(fract(depth * PackFactors), depth);
	packedDepth.yzw -= packedDepth.xyz * ShiftRight8;
	return packedDepth * PackUpscale;
}

void main(void) {
	gl_FragColor = encodeFloat(gl_FragCoord.z);
}
`;

const DEFAULT_VERTEX_SHADER = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec4 aColor;
attribute float aMaterial;

uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
uniform mat4 uLightProjection;
uniform mat4 uLightView;
uniform vec3 uCameraPosition;

varying vec3 vNormal;
varying vec4 vColor;
varying float vMaterial;
varying vec3 vShadowLocalPosition;
varying vec3 vShadowLocalNormal;
varying vec3 vWorldPosition;
varying float vShadowPlane;

void main(void) {
	vec4 world = uModel * vec4(aPosition, 1.0);
	gl_Position = uProjection * uView * world;
	vShadowLocalPosition = aPosition;
	vShadowLocalNormal = normalize(aNormal);
	vNormal = normalize(mat3(uModel) * aNormal);
	vColor = aColor;
	vMaterial = aMaterial;
	vWorldPosition = world.xyz;
	vShadowPlane = dot(aPosition, vShadowLocalNormal);
}
`;

const DEFAULT_FRAGMENT_SHADER = `
precision highp float;

varying vec3 vNormal;
varying vec4 vColor;
varying float vMaterial;
varying vec3 vShadowLocalPosition;
varying vec3 vShadowLocalNormal;
varying vec3 vWorldPosition;
varying float vShadowPlane;

uniform vec3 uCameraPosition;
uniform mat4 uModel;
uniform sampler2D uShadowMap;
uniform mat4 uShadowLightViews[9];
uniform int uShadowViewCount;
uniform float uShadowAtlasGrid;
uniform mat4 uLightProjection;
uniform mat4 uLightView;
uniform float uShadowDepthRange;
uniform vec3 uLightDirection;
uniform float uLightIntensity;
uniform float uLambertEnabled;
uniform vec4 uMaterialPalette[32];
uniform vec4 uMaterialProperties[32];
uniform float uShadowTexelSize;
uniform float uShadowsEnabled;
uniform int uShadowMode;
uniform float uShadowBias;
uniform float uShadowNormalBias;
uniform float uShadowSoftness;
uniform float uShadowPenumbraEnabled;
uniform float uShadowNoiseEnabled;
uniform float uShadowOrthoSize;
uniform int uShadowSamples;
uniform float uShadowCircularFadeEnabled;
uniform vec3 uAmbientColor;
uniform float uAmbientIntensity;
uniform vec3 uRimColor;
uniform float uRimIntensity;
uniform float uRimPower;
uniform float uEmissionStrength;
uniform float uSsaoEnabled;
uniform float uSsaoRadius;
uniform float uSsaoIntensity;
uniform float uSsaoBias;
uniform int uSsaoSamples;
uniform float uBloomEnabled;
uniform float uBloomThreshold;
uniform float uBloomIntensity;
uniform float uBloomRadius;
uniform int uRenderLayer;

vec4 pickMaterial(float index) {
	vec4 color = uMaterialPalette[0];
	for (int i = 0; i < 32; i++) {
		if (abs(index - float(i)) < 0.5) {
			color = uMaterialPalette[i];
		}
	}
	return color;
}

vec4 pickMaterialProperties(float index) {
	vec4 properties = uMaterialProperties[0];
	for (int i = 0; i < 32; i++) {
		if (abs(index - float(i)) < 0.5) {
			properties = uMaterialProperties[i];
		}
	}
	return properties;
}

const float UnpackDownscale = 255.0 / 256.0;
const vec3 PackFactors = vec3(256.0 * 256.0 * 256.0, 256.0 * 256.0, 256.0);
const vec4 UnpackFactors4 = UnpackDownscale / vec4(PackFactors, 1.0);
const float SHADOW_BORDER_EPS = 0.0015;

float decodeFloat(vec4 color) {
	return dot(color, UnpackFactors4);
}

float hash12(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}

float shadowMapCircularFade(vec2 shadowUv) {
	vec2 centered = (shadowUv - vec2(0.5, 0.5)) / vec2(0.5, 0.5);
	return smoothstep(0.78, 1.0, length(centered));
}

float applyShadowMapCircularFade(vec2 shadowUv, float visibilityValue) {
	if (uShadowCircularFadeEnabled < 0.5) {
		return visibilityValue;
	}
	return mix(visibilityValue, 0.0, shadowMapCircularFade(shadowUv));
}

bool shadowCoordOutside(vec3 shadowCoord) {
	return (
		shadowCoord.x <= SHADOW_BORDER_EPS ||
		shadowCoord.x >= (1.0 - SHADOW_BORDER_EPS) ||
		shadowCoord.y <= SHADOW_BORDER_EPS ||
		shadowCoord.y >= (1.0 - SHADOW_BORDER_EPS) ||
		shadowCoord.z <= 0.0 ||
		shadowCoord.z >= 1.0
	);
}

// Depth changes across the actual receiver triangle, independent of shading normals.
vec2 receiverDepthGradient(vec3 projected) {
#ifdef OAKD_SHADOW_DERIVATIVES
	vec3 dx = dFdx(projected);
	vec3 dy = dFdy(projected);
	float determinant = dx.x * dy.y - dx.y * dy.x;
	float scale = max(length(dx.xy) * length(dy.xy), 1e-20);
	if (abs(determinant) > scale * 1e-4) {
		return vec2(dy.y * dx.z - dx.y * dy.z,
			dx.x * dy.z - dy.x * dx.z) / determinant;
	}
#endif
	return vec2(0.0);
}

float sampleShadowVisibility(vec2 uv, vec3 receiver, vec2 gradient, float bias, vec2 tile) {
	// NEAREST fetches a texel center, not the requested UV. Correct depth there.
	vec2 center = (floor(uv / uShadowTexelSize) + 0.5) * uShadowTexelSize;
	if (center.x < 0.0 || center.y < 0.0 || center.x > 1.0 || center.y > 1.0) return 1.0;
	float receiverDepth = receiver.z + dot(gradient, center - receiver.xy);
	float depth = decodeFloat(texture2D(uShadowMap, (center + tile) / uShadowAtlasGrid));
	return receiverDepth - bias <= depth ? 1.0 : 0.0;
}

float filteredShadowVisibility(vec2 uv, vec3 receiver, vec2 gradient, float bias, vec2 tile) {
	vec2 grid = uv / uShadowTexelSize - 0.5;
	vec2 base = (floor(grid) + 0.5) * uShadowTexelSize;
	vec2 weight = fract(grid);
	vec2 stepX = vec2(uShadowTexelSize, 0.0);
	vec2 stepY = vec2(0.0, uShadowTexelSize);
	return mix(
		mix(sampleShadowVisibility(base, receiver, gradient, bias, tile),
			sampleShadowVisibility(base + stepX, receiver, gradient, bias, tile), weight.x),
		mix(sampleShadowVisibility(base + stepY, receiver, gradient, bias, tile),
			sampleShadowVisibility(base + stepX + stepY, receiver, gradient, bias, tile), weight.x), weight.y);
}

float softShadowVisibility(vec3 projected, vec2 gradient, float bias, vec2 tile, bool planarReceiver, mat2 rotation, float jitter) {
	float texel = uShadowTexelSize;
	float lit = 0.0;
	float count = 0.0;
	// Directional-light penumbrae grow with blocker/receiver separation.
	float sourceSlope = tan(radians(clamp(uShadowSoftness, 0.0, 45.0)));
	float uvPerWorld = 1.0 / max(2.0 * uShadowOrthoSize, 1e-4);
	float searchRadius = sourceSlope * projected.z * uShadowDepthRange * uvPerWorld;
	float sampleLimit = clamp(float(uShadowSamples), 1.0, 25.0);

	// Noise must not change blocker estimates or the penumbra radius.
	float radius = max(0.5, uShadowSoftness) * texel;
	if (uShadowPenumbraEnabled > 0.5) {
		float blockerGap = 0.0;
		float blockers = 0.0;
		for (int i = 0; i < 64; i++) {
			// Concentrate blocker samples near contact while retaining coverage
			// across the full source cone. Filter quality does not change this search.
			float r = float(i) / 63.0;
			float angle = float(i) * 2.39996323;
			vec2 uv = projected.xy + vec2(cos(angle), sin(angle)) * r * r * r * searchRadius;
			if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) continue;
			float depth = decodeFloat(texture2D(uShadowMap, (uv + tile) / uShadowAtlasGrid));
			float gap = projected.z + dot(gradient, uv - projected.xy) - depth;
			// A binary cone rejection makes the estimated radius jump when the
			// last blocker crosses its boundary. Weight its angular distance instead.
			float reach = max(texel, max(0.0, gap) * uShadowDepthRange * sourceSlope * uvPerWorld);
			float angularDistance = length(uv - projected.xy) / reach;
			float weight = planarReceiver ? exp(-2.0 * angularDistance * angularDistance) : 1.0;
			if (gap > bias) { blockerGap += gap * weight; blockers += weight; }
		}
		float separation = blockerGap / max(blockers, 1e-6) * uShadowDepthRange;
		radius = max(0.5 * texel, separation * sourceSlope * uvPerWorld);
	}

	for (int i = 0; i < 25; i++) {
		if (float(i) >= sampleLimit) break;
		// Gaussian area samples taper the outer penumbra instead of giving
		// every tap equal radial density up to a hard disk edge.
		float quantile = (float(i) + 0.5) / sampleLimit;
		float radial = 0.5 * sqrt(-2.0 * log(1.0 - quantile));
		float angle = float(i) * 2.39996323;
		vec2 offset = vec2(cos(angle), sin(angle)) * radial;
		vec2 uv = projected.xy + rotation * offset * jitter * radius;
		// Keep stochastic depth comparisons discrete; bilinear averaging here
		// suppresses the sampling noise before the light views are combined.
		lit += uShadowNoiseEnabled > 0.5
			? sampleShadowVisibility(uv, projected, gradient, bias, tile)
			: filteredShadowVisibility(uv, projected, gradient, bias, tile);
		count += 1.0;
	}
	return lit / max(1.0, count);
}

float shadowFactor(vec3 normal, vec3 lightDir) {
	if (uShadowsEnabled < 0.5) return 1.0;
	float normalLength = length(vShadowLocalNormal);
	float surfaceOffset = (vShadowPlane - dot(vShadowLocalNormal, vShadowLocalPosition)) / (1.0 + normalLength);
	vec3 localShadowPosition = vShadowLocalPosition + vShadowLocalNormal / max(normalLength, 1e-8) * surfaceOffset;
	vec3 shadowPosition = (uModel * vec4(localShadowPosition, 1.0)).xyz;
	float ndotl = clamp(dot(normal, lightDir), 0.0, 1.0);
	float worldTexel = 2.0 * uShadowOrthoSize * uShadowTexelSize;
	float normalOffset = (max(0.0, uShadowNormalBias) * uShadowDepthRange + 0.5 * worldTexel) *
		sqrt(max(0.0, 1.0 - ndotl * ndotl));
	// The same receiver (including numerical bias) is used for every light sample.
	vec4 receiver = vec4(shadowPosition + normal * normalOffset, 1.0);
	float bias = max(0.0, uShadowBias) + 0.00002;
#ifndef OAKD_SHADOW_DERIVATIVES
	bias += max(0.00008, (1.45 - ndotl) * uShadowTexelSize * 0.2);
#endif
	// Receiver classification and noise are identical for every light view.
	bool planarReceiver = true;
#ifdef OAKD_SHADOW_DERIVATIVES
	planarReceiver = length(dFdx(vShadowLocalNormal)) + length(dFdy(vShadowLocalNormal)) <= 1e-6;
#endif
	float jitter = 1.0;
	mat2 rotation = mat2(1.0, 0.0, 0.0, 1.0);
	if (uShadowNoiseEnabled > 0.5) {
		float angle = hash12(vWorldPosition.xy * 8192.0 + vWorldPosition.zy * 37.0) * 6.2831853;
		jitter = mix(0.85, 1.15, hash12(vWorldPosition.yx * 4096.0 + vWorldPosition.xz * 19.0));
		float cs = cos(angle);
		float sn = sin(angle);
		rotation = mat2(cs, -sn, sn, cs);
	}

	// The renderer emits one or nine views. Build their stochastic weights
	// once, preserving the original per-view addition order and hash inputs.
	vec3 weights0 = vec3(1.0), weights1 = vec3(1.0), weights2 = vec3(1.0);
	if (uShadowNoiseEnabled > 0.5 && uShadowMode != 0 && uShadowViewCount > 1) {
		weights0 = vec3(0.0); weights1 = vec3(0.0); weights2 = vec3(0.0);
		float samples = clamp(float(uShadowSamples), 1.0, 25.0);
		vec2 seed = vWorldPosition.xy * 8192.0 + vWorldPosition.zy * 37.0;
		for (int j = 0; j < 25; j++) {
			if (float(j) >= samples) break;
			float selected = floor(hash12(seed + vec2(float(j) * 71.17, float(j) * 19.73)) * float(uShadowViewCount));
			float weight = float(uShadowViewCount) / samples;
			weights0 += vec3(equal(vec3(selected), vec3(0.0, 1.0, 2.0))) * weight;
			weights1 += vec3(equal(vec3(selected), vec3(3.0, 4.0, 5.0))) * weight;
			weights2 += vec3(equal(vec3(selected), vec3(6.0, 7.0, 8.0))) * weight;
		}
	}
	float visibility = 0.0;
	for (int i = 0; i < 9; i++) {
		if (i >= uShadowViewCount) break;
		vec4 coord = uLightProjection * uShadowLightViews[i] * receiver;
		vec3 projected = coord.xyz / coord.w * 0.5 + 0.5;
		// Derivatives precede map-boundary branches. They correct only texel
		// quantization, never move the receiver or replace source visibility.
		vec2 gradient = receiverDepthGradient(projected);
		vec3 sampleDirection = vec3(uShadowLightViews[i][0][2], uShadowLightViews[i][1][2], uShadowLightViews[i][2][2]);
		gradient *= smoothstep(0.05, 0.25, abs(dot(normal, sampleDirection)));
		vec2 filterGradient = gradient;
		if (!planarReceiver) filterGradient = vec2(0.0);
		// Flat receivers use one continuous PCSS footprint. Averaging displaced
		// light-view silhouettes here produces distinct penumbra layers.
		if (planarReceiver && i > 0) continue;
		float viewWeight = planarReceiver ? float(uShadowViewCount) :
			(i < 3 ? weights0[i] : i < 6 ? weights1[i - 3] : weights2[i - 6]);
		// A view not selected by the existing stochastic sampler contributes
		// exactly zero. Derivatives above still run for the whole fragment quad.
		if (viewWeight == 0.0) continue;
		if (shadowCoordOutside(projected)) {
			visibility += viewWeight * (uShadowCircularFadeEnabled > 0.5 ? 0.0 : 1.0);
			continue;
		}
		vec2 tile = vec2(mod(float(i), uShadowAtlasGrid), floor(float(i) / uShadowAtlasGrid));
		float sampleVisibility = uShadowMode == 0
			? sampleShadowVisibility(projected.xy, projected, gradient, bias, tile)
			: softShadowVisibility(projected, filterGradient, bias, tile, planarReceiver, rotation, jitter);
		visibility += viewWeight * applyShadowMapCircularFade(projected.xy, sampleVisibility);
	}
	return visibility / max(1.0, float(uShadowViewCount));
}

void main(void) {
	vec3 normal = normalize(vNormal);
	vec3 lightDir = normalize(uLightDirection);
	vec3 viewDir = normalize(uCameraPosition - vWorldPosition);
	vec3 halfDir = normalize(lightDir + viewDir);

	float shadow = shadowFactor(normal, lightDir);
	float ambient = 0.24 + 0.18 * (0.5 + 0.5 * dot(normal, vec3(0.0, 0.0, 1.0)));
	float diffuse = uLambertEnabled > 0.5 ? max(dot(normal, lightDir), 0.0) : 1.0;
	float specularTerm = pow(max(dot(normal, halfDir), 0.0), 24.0);
	float rim = pow(1.0 - max(dot(normal, viewDir), 0.0), max(0.001, uRimPower));

	vec4 materialTint = pickMaterial(vMaterial);
	vec4 materialInfo = pickMaterialProperties(vMaterial);
	float materialDiffuse = materialInfo.x;
	float materialSpecular = materialInfo.y;
	float materialReflection = materialInfo.z;
	float materialEmission = materialInfo.w;
	vec4 base = vColor * materialTint;

	float ambientTermFactor = (ambient * uAmbientIntensity);
	vec3 ambientTerm = base.rgb * ambientTermFactor * uAmbientColor;
	vec3 diffuseTerm = base.rgb * diffuse * materialDiffuse * uLightIntensity;
	vec3 diffuseShadowed = diffuseTerm * shadow;
	vec3 specularColored = vec3(specularTerm * materialSpecular * shadow * 0.35 * uLightIntensity);
	vec3 rimTerm = uRimColor * (rim * materialReflection * uRimIntensity);
	vec3 emissionTerm = base.rgb * (materialEmission * uEmissionStrength);
	vec3 lit = ambientTerm + diffuseShadowed + specularColored + rimTerm + emissionTerm;

	float depth01 = clamp(gl_FragCoord.z, 0.0, 1.0);
	float curvature = 1.0 - max(dot(normal, vec3(0.0, 0.0, 1.0)), 0.0);
	float aoWeight = (curvature + uSsaoBias + depth01 * 0.35) * uSsaoRadius;
	float ssaoSampleWeight = clamp(float(uSsaoSamples), 1.0, 64.0) / 16.0;
	float ao = clamp(
		1.0 - aoWeight * uSsaoIntensity * ssaoSampleWeight,
		0.0,
		1.0
	);

	float brightness = max(max(lit.r, lit.g), lit.b);
	float bloomMask = smoothstep(uBloomThreshold, 1.0, brightness);
	vec3 bloomTerm = lit * bloomMask * uBloomIntensity * (0.15 + 0.1 * uBloomRadius);

	// Main pass outputs base lighting only; post passes handle SSAO/Bloom composition.
	vec3 finalColor = max(lit, vec3(0.0));

	vec3 debugColor = finalColor;
	if (uRenderLayer == 1) {
		debugColor = clamp(base.rgb * materialDiffuse, 0.0, 1.0);
	} else if (uRenderLayer == 2) {
		debugColor = clamp(vec3(specularTerm * materialSpecular), 0.0, 1.0);
	} else if (uRenderLayer == 3) {
		debugColor = clamp(vec3(ambient + diffuse * shadow * uLightIntensity), 0.0, 1.0);
	} else if (uRenderLayer == 9) {
		debugColor = clamp(emissionTerm, 0.0, 1.0);
	} else if (uRenderLayer == 4) {
		debugColor = vec3(ao);
	} else if (uRenderLayer == 5) {
		debugColor = clamp(bloomTerm, 0.0, 1.0);
	} else if (uRenderLayer == 6) {
		debugColor = vec3(depth01);
	} else if (uRenderLayer == 7) {
		debugColor = normal * 0.5 + 0.5;
	} else if (uRenderLayer == 8) {
		debugColor = vec3(shadow);
	}
	gl_FragColor = vec4(debugColor, base.a);
}
`;

const NORMAL_VERTEX_SHADER = `
attribute vec3 aPosition;
attribute vec3 aNormal;

uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;

varying vec3 vNormal;

void main(void) {
	vec4 world = uModel * vec4(aPosition, 1.0);
	gl_Position = uProjection * uView * world;
	vNormal = normalize(mat3(uView * uModel) * aNormal);
}
`;

const NORMAL_FRAGMENT_SHADER = `
precision highp float;
varying vec3 vNormal;

void main(void) {
	vec3 normal = normalize(vNormal) * 0.5 + 0.5;
	gl_FragColor = vec4(normal, 1.0);
}
`;

const DEPTH_VERTEX_SHADER = `
attribute vec3 aPosition;

uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;

void main(void) {
	vec4 world = uModel * vec4(aPosition, 1.0);
	gl_Position = uProjection * uView * world;
}
`;

const DEPTH_FRAGMENT_SHADER = `
precision highp float;

const float PackUpscale = 256.0 / 255.0;
const float ShiftRight8 = 1.0 / 256.0;
const vec3 PackFactors = vec3(256.0 * 256.0 * 256.0, 256.0 * 256.0, 256.0);

vec4 encodeFloat(float depth) {
	if (depth <= 0.0) {
		return vec4(0.0);
	}
	if (depth >= 1.0) {
		return vec4(1.0);
	}
	vec4 packedDepth = vec4(fract(depth * PackFactors), depth);
	packedDepth.yzw -= packedDepth.xyz * ShiftRight8;
	return packedDepth * PackUpscale;
}

void main(void) {
	gl_FragColor = encodeFloat(clamp(gl_FragCoord.z, 0.0, 1.0));
}
`;

const POST_VERTEX_SHADER = `
attribute vec2 aPosition;
varying vec2 vUV;

void main(void) {
	vUV = aPosition * 0.5 + 0.5;
	gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const SSAO_FRAGMENT_SHADER = `
precision highp float;
varying vec2 vUV;

uniform sampler2D uGBuffer;
uniform sampler2D uDepth;
uniform vec2 uTexel;
uniform mat4 uProjection;
uniform mat4 uInvProjection;
uniform float uRadius;
uniform float uIntensity;
uniform float uBias;
uniform float uSamples;

float hash12(vec2 p){
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}

const float UnpackDownscale = 255.0 / 256.0;
const vec3 PackFactors = vec3(256.0 * 256.0 * 256.0, 256.0 * 256.0, 256.0);
const vec4 UnpackFactors4 = UnpackDownscale / vec4(PackFactors, 1.0);

float decodeFloat(vec4 color) {
	return dot(color, UnpackFactors4);
}

vec3 reconstructViewPos(vec2 uv, float depth01) {
	float z = depth01 * 2.0 - 1.0;
	vec4 clip = vec4(uv * 2.0 - 1.0, z, 1.0);
	vec4 view = uInvProjection * clip;
	return view.xyz / max(view.w, 1e-6);
}

vec2 projectToUV(vec3 viewPos) {
	vec4 clip = uProjection * vec4(viewPos, 1.0);
	vec3 ndc = clip.xyz / max(clip.w, 1e-6);
	return ndc.xy * 0.5 + 0.5;
}

void main(void) {
	vec4 center = texture2D(uGBuffer, vUV);
	float centerDepth = decodeFloat(texture2D(uDepth, vUV));
	if (centerDepth >= 0.9999) {
		gl_FragColor = vec4(1.0);
		return;
	}
	vec3 normal = normalize(center.rgb * 2.0 - 1.0);
	vec3 centerPos = reconstructViewPos(vUV, centerDepth);
	float sampleCount = clamp(uSamples, 4.0, 32.0);
	float radius = max(0.0001, uRadius);
	float occ = 0.0;
	float seed = hash12(vUV * vec2(237.2, 91.7)) * 6.2831853;
	vec3 rand = normalize(vec3(cos(seed), sin(seed), 0.33));
	vec3 tangent = normalize(rand - normal * dot(rand, normal));
	vec3 bitangent = cross(normal, tangent);

	for (int i = 0; i < 32; i++) {
		if (float(i) >= sampleCount) {
			continue;
		}
		float fi = float(i);
		float angle = fi * 2.39996323 + seed;
		float ring = (fi + 1.0) / sampleCount;
		float radial = mix(0.1, 1.0, ring * ring);
		vec3 hemi = normalize(
			tangent * cos(angle) * radial +
			bitangent * sin(angle) * radial +
			normal * (1.0 - 0.45 * radial)
		);
		vec3 samplePos = centerPos + hemi * radius;
		vec2 sampleUV = projectToUV(samplePos);
		if (sampleUV.x < 0.0 || sampleUV.x > 1.0 || sampleUV.y < 0.0 || sampleUV.y > 1.0) {
			continue;
		}
		vec4 tap = texture2D(uGBuffer, sampleUV);
		float tapDepth = decodeFloat(texture2D(uDepth, sampleUV));
		if (tapDepth >= 0.9999) {
			continue;
		}
		vec3 sampleView = reconstructViewPos(sampleUV, tapDepth);
		vec3 tapNormal = normalize(tap.rgb * 2.0 - 1.0);
		float normalAgreement = max(dot(normal, tapNormal), 0.0);
		float dz = abs(centerPos.z - sampleView.z);
		float thickness = max(1e-4, radius * 2.0);
		if (dz > thickness) {
			continue;
		}
		float sampleDelta = sampleView.z - samplePos.z;
		float closerThanSample = smoothstep(uBias, uBias + radius * 0.25, sampleDelta);
		float range = 1.0 - smoothstep(0.0, thickness, dz);
		float nd = max(dot(normal, normalize(sampleView - centerPos)), 0.0);
		occ += closerThanSample * range * nd * mix(0.6, 1.0, normalAgreement);
	}

	float occNorm = occ / sampleCount;
	float ao = clamp(1.0 - occNorm, 0.0, 1.0);
	ao = pow(ao, 1.35);
	gl_FragColor = vec4(vec3(ao), 1.0);
}
`;

const BLOOM_EXTRACT_FRAGMENT_SHADER = `
precision highp float;
varying vec2 vUV;

uniform sampler2D uScene;
uniform float uThreshold;

void main(void) {
	vec3 color = texture2D(uScene, vUV).rgb;
	float brightness = max(max(color.r, color.g), color.b);
	float mask = smoothstep(uThreshold, max(1.0, uThreshold + 0.0001), brightness);
	gl_FragColor = vec4(color * mask, 1.0);
}
`;

const BLOOM_BLUR_FRAGMENT_SHADER = `
precision highp float;
varying vec2 vUV;

uniform sampler2D uBloom;
uniform vec2 uTexel;
uniform vec2 uDirection;
uniform float uRadius;

void main(void) {
	vec2 d = uDirection * uTexel * max(0.5, uRadius);
	vec3 c = vec3(0.0);
	c += texture2D(uBloom, vUV - d * 4.0).rgb * 0.016216;
	c += texture2D(uBloom, vUV - d * 3.0).rgb * 0.054054;
	c += texture2D(uBloom, vUV - d * 2.0).rgb * 0.121621;
	c += texture2D(uBloom, vUV - d * 1.0).rgb * 0.194594;
	c += texture2D(uBloom, vUV).rgb * 0.227027;
	c += texture2D(uBloom, vUV + d * 1.0).rgb * 0.194594;
	c += texture2D(uBloom, vUV + d * 2.0).rgb * 0.121621;
	c += texture2D(uBloom, vUV + d * 3.0).rgb * 0.054054;
	c += texture2D(uBloom, vUV + d * 4.0).rgb * 0.016216;
	gl_FragColor = vec4(c, 1.0);
}
`;

const COMPOSE_FRAGMENT_SHADER = `
precision highp float;
varying vec2 vUV;

uniform sampler2D uScene;
uniform sampler2D uGBuffer;
uniform sampler2D uDepth;
uniform sampler2D uSsao;
uniform sampler2D uBloom;
uniform float uSsaoEnabled;
uniform float uSsaoIntensity;
uniform float uBloomEnabled;
uniform float uBloomIntensity;
uniform int uRenderLayer;

const float UnpackDownscale = 255.0 / 256.0;
const vec3 PackFactors = vec3(256.0 * 256.0 * 256.0, 256.0 * 256.0, 256.0);
const vec4 UnpackFactors4 = UnpackDownscale / vec4(PackFactors, 1.0);

float decodeFloat(vec4 color) {
	return dot(color, UnpackFactors4);
}

void main(void) {
	vec3 scene = texture2D(uScene, vUV).rgb;
	vec4 gbuffer = texture2D(uGBuffer, vUV);
	float depthRaw = decodeFloat(texture2D(uDepth, vUV));
	float ao = texture2D(uSsao, vUV).r;
	vec3 bloom = texture2D(uBloom, vUV).rgb * uBloomIntensity;

	if (uRenderLayer == 4) {
		if (uSsaoEnabled < 0.5) {
			gl_FragColor = vec4(vec3(0.0), 1.0);
		} else {
			gl_FragColor = vec4(vec3(ao), 1.0);
		}
		return;
	}
	if (uRenderLayer == 5) {
		if (uBloomEnabled < 0.5) {
			gl_FragColor = vec4(vec3(0.0), 1.0);
		} else {
			gl_FragColor = vec4(bloom, 1.0);
		}
		return;
	}
	if (uRenderLayer == 6) {
		float shadedDepth = pow(clamp(1.0 - depthRaw, 0.0, 1.0), 0.45);
		shadedDepth = clamp(1.0 - shadedDepth, 0.0, 1.0);
		gl_FragColor = vec4(vec3(shadedDepth), 1.0);
		return;
	}
	if (uRenderLayer == 7) {
		gl_FragColor = vec4(gbuffer.rgb, 1.0);
		return;
	}

	vec3 outColor = scene;
	if (uBloomEnabled > 0.5) {
		outColor += bloom;
	}
	if (uSsaoEnabled > 0.5) {
		float aoMix = clamp(uSsaoIntensity, 0.0, 1.0);
		outColor *= mix(1.0, ao, aoMix);
	}
	gl_FragColor = vec4(clamp(outColor, 0.0, 1.0), 1.0);
}
`;

interface MeshBuffers {
	attributeCopies?: Partial<Record<"color" | "material" | "indices", Uint8Array>>;
	shadowIndexSource?: Uint16Array | Uint32Array;
	shadowIndexVersion?: number;
	shadowPosition?: WebGLBuffer;
	shadowPositionCapacity?: number;
	shadowVertexCount?: number;
	shadowIndices?: WebGLBuffer;
	shadowIndexCapacity?: number;
	shadowIndexType?: number;
	position: WebGLBuffer;
	normal: WebGLBuffer;
	color: WebGLBuffer;
	material: WebGLBuffer;
	indices: WebGLBuffer;
	indexCount: number;
	indexType: number;
	unindexed?: boolean;
	positionCapacity: number;
	normalCapacity: number;
	colorCapacity: number;
	materialCapacity: number;
	indexCapacity: number;
	sourceMesh?: OakMMeshData;
}

interface MeshDrawCommand {
	buffers: MeshBuffers;
	model: Mat4;
}

interface MainProgram {
	program: WebGLProgram;
	attributes: {
		position: number;
		normal: number;
		color: number;
		material: number;
	};
	uniforms: {
		projection: WebGLUniformLocation | null;
		view: WebGLUniformLocation | null;
		model: WebGLUniformLocation | null;
		lightProjection: WebGLUniformLocation | null;
		lightView: WebGLUniformLocation | null;
		cameraPosition: WebGLUniformLocation | null;
		lightDirection: WebGLUniformLocation | null;
		lightIntensity: WebGLUniformLocation | null;
		lambertEnabled: WebGLUniformLocation | null;
		shadowMap: WebGLUniformLocation | null;
		shadowLightViews: WebGLUniformLocation | null;
		shadowViewCount: WebGLUniformLocation | null;
		shadowAtlasGrid: WebGLUniformLocation | null;
		shadowTexelSize: WebGLUniformLocation | null;
		shadowsEnabled: WebGLUniformLocation | null;
		shadowMode: WebGLUniformLocation | null;
		shadowBias: WebGLUniformLocation | null;
		shadowNormalBias: WebGLUniformLocation | null;
		shadowDepthRange: WebGLUniformLocation | null;
		shadowSoftness: WebGLUniformLocation | null;
		shadowPenumbraEnabled: WebGLUniformLocation | null;
		shadowNoiseEnabled: WebGLUniformLocation | null;
		shadowOrthoSize: WebGLUniformLocation | null;
		shadowSamples: WebGLUniformLocation | null;
		shadowCircularFadeEnabled: WebGLUniformLocation | null;
		ambientColor: WebGLUniformLocation | null;
		ambientIntensity: WebGLUniformLocation | null;
		rimColor: WebGLUniformLocation | null;
		rimIntensity: WebGLUniformLocation | null;
		rimPower: WebGLUniformLocation | null;
		emissionStrength: WebGLUniformLocation | null;
		ssaoEnabled: WebGLUniformLocation | null;
		ssaoRadius: WebGLUniformLocation | null;
		ssaoIntensity: WebGLUniformLocation | null;
		ssaoBias: WebGLUniformLocation | null;
		ssaoSamples: WebGLUniformLocation | null;
		bloomEnabled: WebGLUniformLocation | null;
		bloomThreshold: WebGLUniformLocation | null;
		bloomIntensity: WebGLUniformLocation | null;
		bloomRadius: WebGLUniformLocation | null;
		renderLayer: WebGLUniformLocation | null;
		materialPalette: WebGLUniformLocation | null;
		materialProperties: WebGLUniformLocation | null;
	};
}

interface ShadowProgram {
	program: WebGLProgram;
	attributes: {
		position: number;
	};
	uniforms: {
		lightProjection: WebGLUniformLocation | null;
		lightView: WebGLUniformLocation | null;
		model: WebGLUniformLocation | null;
	};
}

interface ShadowResources {
	content?: { meshes: OakMMeshData[]; transforms: string };
	framebuffer: WebGLFramebuffer;
	renderbuffer: WebGLRenderbuffer;
	texture: WebGLTexture;
	size: number;
}

interface ColorTarget {
	framebuffer: WebGLFramebuffer;
	renderbuffer: WebGLRenderbuffer;
	texture: WebGLTexture;
	width: number;
	height: number;
	filter: number;
	hdr: boolean;
}

interface NormalProgram {
	program: WebGLProgram;
	attributes: {
		position: number;
		normal: number;
	};
	uniforms: {
		projection: WebGLUniformLocation | null;
		view: WebGLUniformLocation | null;
		model: WebGLUniformLocation | null;
	};
}

interface DepthProgram {
	program: WebGLProgram;
	attributes: {
		position: number;
	};
	uniforms: {
		projection: WebGLUniformLocation | null;
		view: WebGLUniformLocation | null;
		model: WebGLUniformLocation | null;
	};
}

interface SSAOProgram {
	program: WebGLProgram;
	attributes: {
		position: number;
	};
	uniforms: {
		normalTexture: WebGLUniformLocation | null;
		depthTexture: WebGLUniformLocation | null;
		texel: WebGLUniformLocation | null;
		projection: WebGLUniformLocation | null;
		inverseProjection: WebGLUniformLocation | null;
		radius: WebGLUniformLocation | null;
		intensity: WebGLUniformLocation | null;
		bias: WebGLUniformLocation | null;
		samples: WebGLUniformLocation | null;
	};
}

interface BloomExtractProgram {
	program: WebGLProgram;
	attributes: {
		position: number;
	};
	uniforms: {
		scene: WebGLUniformLocation | null;
		threshold: WebGLUniformLocation | null;
	};
}

interface BloomBlurProgram {
	program: WebGLProgram;
	attributes: {
		position: number;
	};
	uniforms: {
		bloom: WebGLUniformLocation | null;
		texel: WebGLUniformLocation | null;
		direction: WebGLUniformLocation | null;
		radius: WebGLUniformLocation | null;
	};
}

interface ComposeProgram {
	program: WebGLProgram;
	attributes: {
		position: number;
	};
	uniforms: {
		scene: WebGLUniformLocation | null;
		normalTexture: WebGLUniformLocation | null;
		depthTexture: WebGLUniformLocation | null;
		ssao: WebGLUniformLocation | null;
		bloom: WebGLUniformLocation | null;
		ssaoEnabled: WebGLUniformLocation | null;
		ssaoIntensity: WebGLUniformLocation | null;
		bloomEnabled: WebGLUniformLocation | null;
		bloomIntensity: WebGLUniformLocation | null;
		renderLayer: WebGLUniformLocation | null;
	};
}

interface CanvasRuntimeState {
	context2D: CanvasRenderingContext2D | null;
	layoutKey: string;
	pendingRequest: GLRenderRequest | null;
	dirty: boolean;
	dynamicMeshBuffers: Array<MeshBuffers | undefined>;
}

type Mat4 = Float32Array;

const SOURCE_MATERIAL_PROPERTIES: Array<[number, number, number, number]> = [
	[1.0, 0.2, 0.1, 0.0], // default
	[1.0, 0.0, 0.0, 1.0], // emission
	[0.5, 0.0, 0.0, 0.0], // matte
	[0.6, 1.0, 0.9, 0.01], // metallic
	[1.0, 0.0, 0.0, 0.01], // translucent
];

const identity = (): Mat4 => {
	const out = new Float32Array(16);
	out[0] = 1;
	out[5] = 1;
	out[10] = 1;
	out[15] = 1;
	return out;
};

const perspective = (
	fovy: number,
	aspect: number,
	near: number,
	far: number,
): Mat4 => {
	const f = 1.0 / Math.tan(fovy / 2);
	const out = new Float32Array(16);
	out[0] = f / aspect;
	out[5] = f;
	out[10] = (far + near) / (near - far);
	out[11] = -1;
	out[14] = (2 * far * near) / (near - far);
	return out;
};

const ortho = (
	left: number,
	right: number,
	bottom: number,
	top: number,
	near: number,
	far: number,
): Mat4 => {
	const out = new Float32Array(16);
	out[0] = 2 / (right - left);
	out[5] = 2 / (top - bottom);
	out[10] = -2 / (far - near);
	out[12] = -(right + left) / (right - left);
	out[13] = -(top + bottom) / (top - bottom);
	out[14] = -(far + near) / (far - near);
	out[15] = 1;
	return out;
};

const lookAt = (
	eye: [number, number, number],
	center: [number, number, number],
	up: [number, number, number],
): Mat4 => {
	const [ex, ey, ez] = eye;
	const [cx, cy, cz] = center;
	const [ux, uy, uz] = up;

	let zx = ex - cx;
	let zy = ey - cy;
	let zz = ez - cz;
	const zLength = Math.hypot(zx, zy, zz) || 1;
	zx /= zLength;
	zy /= zLength;
	zz /= zLength;

	let xx = uy * zz - uz * zy;
	let xy = uz * zx - ux * zz;
	let xz = ux * zy - uy * zx;
	const xLength = Math.hypot(xx, xy, xz) || 1;
	xx /= xLength;
	xy /= xLength;
	xz /= xLength;

	const yx = zy * xz - zz * xy;
	const yy = zz * xx - zx * xz;
	const yz = zx * xy - zy * xx;

	const out = identity();
	out[0] = xx;
	out[1] = yx;
	out[2] = zx;
	out[4] = xy;
	out[5] = yy;
	out[6] = zy;
	out[8] = xz;
	out[9] = yz;
	out[10] = zz;
	out[12] = -(xx * ex + xy * ey + xz * ez);
	out[13] = -(yx * ex + yy * ey + yz * ez);
	out[14] = -(zx * ex + zy * ey + zz * ez);
	return out;
};

const isQuaternion = (
	rotation: GLRenderRequest["rotation"] | undefined,
): rotation is GLRenderQuaternion =>
	!!rotation && typeof (rotation as GLRenderQuaternion).w === "number";

const rotationQuatFromRequest = (
	rotation: GLRenderRequest["rotation"] | undefined,
): Quat4 => {
	if (!rotation) return Quat4.identity();
	if (isQuaternion(rotation)) {
		return new Quat4().copy(rotation).normalize();
	}
	return Quat4.fromEulerRad(rotation.x, rotation.y, rotation.z);
};

const rotationMatrixFromQuat = (quat: Quat4): Mat4 => {
	const x = quat.x;
	const y = quat.y;
	const z = quat.z;
	const w = quat.w;
	const xx = x * x;
	const yy = y * y;
	const zz = z * z;
	const xy = x * y;
	const xz = x * z;
	const yz = y * z;
	const wx = w * x;
	const wy = w * y;
	const wz = w * z;

	const out = identity();
	out[0] = 1 - 2 * (yy + zz);
	out[1] = 2 * (xy + wz);
	out[2] = 2 * (xz - wy);
	out[4] = 2 * (xy - wz);
	out[5] = 1 - 2 * (xx + zz);
	out[6] = 2 * (yz + wx);
	out[8] = 2 * (xz + wy);
	out[9] = 2 * (yz - wx);
	out[10] = 1 - 2 * (xx + yy);
	return out;
};

const multiplyMat4 = (left: Mat4, right: Mat4): Mat4 => {
	const out = new Float32Array(16);
	for (let column = 0; column < 4; column += 1) {
		for (let row = 0; row < 4; row += 1) {
			out[column * 4 + row] =
				left[0 * 4 + row] * right[column * 4 + 0] +
				left[1 * 4 + row] * right[column * 4 + 1] +
				left[2 * 4 + row] * right[column * 4 + 2] +
				left[3 * 4 + row] * right[column * 4 + 3];
		}
	}
	return out;
};

const modelMatrixFromMesh = (
	baseModel: Mat4,
	mesh: OakMMeshData,
): Mat4 => {
	const matrix = mesh.modelMatrix;
	if (!matrix || matrix.length < 16) {
		return baseModel;
	}
	return multiplyMat4(baseModel, matrix instanceof Float32Array
		? matrix
		: new Float32Array(matrix));
};

const invertMat4 = (matrix: Mat4): Mat4 => {
	const out = new Float32Array(16);
	const a00 = matrix[0];
	const a01 = matrix[1];
	const a02 = matrix[2];
	const a03 = matrix[3];
	const a10 = matrix[4];
	const a11 = matrix[5];
	const a12 = matrix[6];
	const a13 = matrix[7];
	const a20 = matrix[8];
	const a21 = matrix[9];
	const a22 = matrix[10];
	const a23 = matrix[11];
	const a30 = matrix[12];
	const a31 = matrix[13];
	const a32 = matrix[14];
	const a33 = matrix[15];

	const b00 = a00 * a11 - a01 * a10;
	const b01 = a00 * a12 - a02 * a10;
	const b02 = a00 * a13 - a03 * a10;
	const b03 = a01 * a12 - a02 * a11;
	const b04 = a01 * a13 - a03 * a11;
	const b05 = a02 * a13 - a03 * a12;
	const b06 = a20 * a31 - a21 * a30;
	const b07 = a20 * a32 - a22 * a30;
	const b08 = a20 * a33 - a23 * a30;
	const b09 = a21 * a32 - a22 * a31;
	const b10 = a21 * a33 - a23 * a31;
	const b11 = a22 * a33 - a23 * a32;

	const determinant =
		b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;

	if (Math.abs(determinant) < 1e-8) {
		return identity();
	}
	const invDet = 1 / determinant;

	out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * invDet;
	out[1] = (-a01 * b11 + a02 * b10 - a03 * b09) * invDet;
	out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * invDet;
	out[3] = (-a21 * b05 + a22 * b04 - a23 * b03) * invDet;
	out[4] = (-a10 * b11 + a12 * b08 - a13 * b07) * invDet;
	out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * invDet;
	out[6] = (-a30 * b05 + a32 * b02 - a33 * b01) * invDet;
	out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * invDet;
	out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * invDet;
	out[9] = (-a00 * b10 + a01 * b08 - a03 * b06) * invDet;
	out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * invDet;
	out[11] = (-a20 * b04 + a21 * b02 - a23 * b00) * invDet;
	out[12] = (-a10 * b09 + a11 * b07 - a12 * b06) * invDet;
	out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * invDet;
	out[14] = (-a30 * b03 + a31 * b01 - a32 * b00) * invDet;
	out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * invDet;
	return out;
};

const normalize3 = (
	value: [number, number, number],
): [number, number, number] => {
	const length = Math.hypot(value[0], value[1], value[2]) || 1;
	return [value[0] / length, value[1] / length, value[2] / length];
};

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

const enableBackfaceCulling = (gl: WebGLRenderingContext): void => {
	gl.enable(gl.CULL_FACE);
	gl.cullFace(gl.BACK);
	gl.frontFace(gl.CCW);
};

const resolveRenderLayer = (layer: GLRenderConfig["renderLayer"]): number => {
	switch (layer) {
		case "diffuse":
			return 1;
		case "specular":
			return 2;
		case "lighting":
			return 3;
		case "emission":
			return 9;
		case "ssao":
			return 4;
		case "bloom":
			return 5;
		case "depth":
			return 6;
		case "normals":
			return 7;
		case "shadow":
			return 8;
		case "final":
		default:
			return 0;
	}
};

const resolvePixelRatio = (
	pixelRatio: GLRenderConfig["pixelRatio"],
): number => {
	if (pixelRatio === "default" || pixelRatio == null) {
		return window.devicePixelRatio || 1;
	}
	return Math.max(0.25, pixelRatio);
};

const createShader = (
	gl: WebGLRenderingContext,
	type: number,
	source: string,
): WebGLShader => {
	const shader = gl.createShader(type);
	if (!shader) throw new Error("Unable to create shader");
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		const message =
			gl.getShaderInfoLog(shader) || "Unknown shader compile error";
		gl.deleteShader(shader);
		throw new Error(message);
	}
	return shader;
};

const createProgram = (
	gl: WebGLRenderingContext,
	vertexShader: string,
	fragmentShader: string,
): WebGLProgram => {
	const caps = getRenderCapabilities(gl);
	vertexShader = compatiblePrecision(vertexShader, caps.highp);
	fragmentShader = compatiblePrecision(fragmentShader, caps.highp);
	const packed = caps.compact ? packFloatUniforms(fragmentShader) : { source: fragmentShader, groups: [] };
	const vertex = createShader(gl, gl.VERTEX_SHADER, vertexShader);
	const fragment = createShader(gl, gl.FRAGMENT_SHADER, packed.source);
	const program = gl.createProgram();
	if (!program) {
		gl.deleteShader(vertex);
		gl.deleteShader(fragment);
		throw new Error("Unable to create program");
	}
	gl.attachShader(program, vertex);
	gl.attachShader(program, fragment);
	gl.linkProgram(program);
	gl.deleteShader(vertex);
	gl.deleteShader(fragment);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		const message =
			gl.getProgramInfoLog(program) || "Unknown program link error";
		gl.deleteProgram(program);
		throw new Error(message);
	}
	registerPackedUniforms(gl, program, packed.groups);
	return program;
};

const createShadowResources = (
	gl: WebGLRenderingContext,
	size: number,
): ShadowResources => {
	const framebuffer = gl.createFramebuffer();
	const texture = gl.createTexture();
	const renderbuffer = gl.createRenderbuffer();
	if (!framebuffer || !texture || !renderbuffer) {
		throw new Error("Unable to create shadow framebuffer resources");
	}

	gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texImage2D(
		gl.TEXTURE_2D,
		0,
		gl.RGBA,
		size,
		size,
		0,
		gl.RGBA,
		gl.UNSIGNED_BYTE,
		null,
	);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.framebufferTexture2D(
		gl.FRAMEBUFFER,
		gl.COLOR_ATTACHMENT0,
		gl.TEXTURE_2D,
		texture,
		0,
	);

	gl.bindRenderbuffer(gl.RENDERBUFFER, renderbuffer);
	gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
	gl.framebufferRenderbuffer(
		gl.FRAMEBUFFER,
		gl.DEPTH_ATTACHMENT,
		gl.RENDERBUFFER,
		renderbuffer,
	);

	const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
	if (status !== gl.FRAMEBUFFER_COMPLETE) {
		throw new Error(`Shadow framebuffer incomplete: ${status}`);
	}

	gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	gl.bindTexture(gl.TEXTURE_2D, null);
	gl.bindRenderbuffer(gl.RENDERBUFFER, null);

	return { framebuffer, texture, renderbuffer, size };
};

const createColorTarget = (
	gl: WebGLRenderingContext,
	width: number,
	height: number,
	filter: number = gl.LINEAR,
	hdr = false,
): ColorTarget => {
	const framebuffer = gl.createFramebuffer();
	const texture = gl.createTexture();
	const renderbuffer = gl.createRenderbuffer();
	if (!framebuffer || !texture || !renderbuffer) {
		throw new Error("Unable to create post-processing resources");
	}

	const webgl2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
	const halfFloat = hdr && !webgl2 ? gl.getExtension("OES_texture_half_float") : null;
	const canUseHDR = hdr && (webgl2
		? !!gl.getExtension("EXT_color_buffer_float")
		: !!halfFloat && !!gl.getExtension("EXT_color_buffer_half_float") && !!gl.getExtension("OES_texture_half_float_linear"));
	const internalFormat = canUseHDR && webgl2 ? (gl as unknown as WebGL2RenderingContext).RGBA16F : gl.RGBA;
	const textureType = canUseHDR ? (webgl2 ? (gl as unknown as WebGL2RenderingContext).HALF_FLOAT : halfFloat!.HALF_FLOAT_OES) : gl.UNSIGNED_BYTE;
	gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texImage2D(
		gl.TEXTURE_2D,
		0,
		internalFormat,
		width,
		height,
		0,
		gl.RGBA,
		textureType,
		null,
	);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.framebufferTexture2D(
		gl.FRAMEBUFFER,
		gl.COLOR_ATTACHMENT0,
		gl.TEXTURE_2D,
		texture,
		0,
	);

	gl.bindRenderbuffer(gl.RENDERBUFFER, renderbuffer);
	if (
		typeof WebGL2RenderingContext !== "undefined" &&
		gl instanceof WebGL2RenderingContext
	) {
		gl.renderbufferStorage(
			gl.RENDERBUFFER,
			gl.DEPTH_COMPONENT24,
			width,
			height,
		);
	} else {
		gl.renderbufferStorage(
			gl.RENDERBUFFER,
			gl.DEPTH_COMPONENT16,
			width,
			height,
		);
	}
	gl.framebufferRenderbuffer(
		gl.FRAMEBUFFER,
		gl.DEPTH_ATTACHMENT,
		gl.RENDERBUFFER,
		renderbuffer,
	);

	const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
	if (status !== gl.FRAMEBUFFER_COMPLETE) {
		throw new Error(`Post framebuffer incomplete: ${status}`);
	}

	gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	gl.bindTexture(gl.TEXTURE_2D, null);
	gl.bindRenderbuffer(gl.RENDERBUFFER, null);
	return { framebuffer, texture, renderbuffer, width, height, filter, hdr };
};

const getUint32IndexType = (gl: WebGLRenderingContext): number => {
	const isWebGL2 =
		typeof WebGL2RenderingContext !== "undefined" &&
		gl instanceof WebGL2RenderingContext;
	if (isWebGL2 || gl.getExtension("OES_element_index_uint")) {
		return gl.UNSIGNED_INT;
	}
	throw new Error("Uint32 mesh indices require WebGL2 or OES_element_index_uint");
};

const growBufferCapacity = (requiredBytes: number): number => {
	if (requiredBytes <= 0) {
		return 1;
	}
	const slackBytes = Math.ceil(requiredBytes * 1.25);
	return Math.max(requiredBytes, Math.ceil(slackBytes / 4) * 4);
};

const uploadBufferView = (
	gl: WebGLRenderingContext,
	target: number,
	buffer: WebGLBuffer,
	data: ArrayBufferView,
	usage: number,
	currentCapacity: number,
): number => {
	gl.bindBuffer(target, buffer);
	if (data.byteLength > currentCapacity) {
		const nextCapacity = growBufferCapacity(data.byteLength);
		gl.bufferData(target, nextCapacity, usage);
		currentCapacity = nextCapacity;
	}
	if (data.byteLength > 0) {
		gl.bufferSubData(target, 0, data);
	}
	return currentCapacity;
};

// Compare retained bytes, rather than array identity: consumers may refill the
// same typed arrays and submit a new mesh object without allocating new storage.
const attributeChanged = (buffers: MeshBuffers, key: "color" | "material" | "indices", data: ArrayBufferView): boolean => {
  const copies = buffers.attributeCopies ?? (buffers.attributeCopies = {});
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const previous = copies[key];
  if (!previous || previous.length !== bytes.length) {
    copies[key] = bytes.slice();
    return true;
  }
  const length = bytes.byteOffset % 4 === 0 ? Math.floor(bytes.length / 4) : 0;
  const words = new Uint32Array(bytes.buffer, length ? bytes.byteOffset : 0, length);
  const oldWords = new Uint32Array(previous.buffer, previous.byteOffset, length);
  let changed = false;
  for (let i = 0; i < length; i++) if (words[i] !== oldWords[i]) { changed = true; break; }
  if (!changed) for (let i = length * 4; i < bytes.length; i++) if (bytes[i] !== previous[i]) { changed = true; break; }
  if (changed) previous.set(bytes);
  return changed;
};

const uploadMeshData = (
	gl: WebGLRenderingContext,
	mesh: OakMMeshData,
	buffers: MeshBuffers,
	usage: number,
): MeshBuffers => {
	const sourceMesh = mesh;
	const compatible = compatibleMesh(mesh, getRenderCapabilities(gl).uint32);
	mesh = compatible.mesh;
	buffers.unindexed = compatible.unindexed;
	buffers.positionCapacity = uploadBufferView(
		gl,
		gl.ARRAY_BUFFER,
		buffers.position,
		mesh.positions,
		usage,
		buffers.positionCapacity,
	);
	buffers.normalCapacity = uploadBufferView(
		gl,
		gl.ARRAY_BUFFER,
		buffers.normal,
		mesh.normals,
		usage,
		buffers.normalCapacity,
	);
	if (usage !== gl.DYNAMIC_DRAW || attributeChanged(buffers, "color", mesh.colors)) buffers.colorCapacity = uploadBufferView(
		gl,
		gl.ARRAY_BUFFER,
		buffers.color,
		mesh.colors,
		usage,
		buffers.colorCapacity,
	);
	if (usage !== gl.DYNAMIC_DRAW || attributeChanged(buffers, "material", mesh.materials)) buffers.materialCapacity = uploadBufferView(
		gl,
		gl.ARRAY_BUFFER,
		buffers.material,
		mesh.materials,
		usage,
		buffers.materialCapacity,
	);
	buffers.indexType = !buffers.unindexed && mesh.indices instanceof Uint32Array
		? getUint32IndexType(gl)
		: gl.UNSIGNED_SHORT;
	if (!buffers.unindexed && (usage !== gl.DYNAMIC_DRAW || attributeChanged(buffers, "indices", mesh.indices))) buffers.indexCapacity = uploadBufferView(
		gl,
		gl.ELEMENT_ARRAY_BUFFER,
		buffers.indices,
		mesh.indices,
		usage,
		buffers.indexCapacity,
	);
	buffers.indexCount = mesh.indices.length;
	buffers.shadowVertexCount = undefined;
	buffers.sourceMesh = sourceMesh;
	return buffers;
};

const drawMeshBuffers = (gl: WebGLRenderingContext, buffers: MeshBuffers) => {
	if (buffers.unindexed) gl.drawArrays(gl.TRIANGLES, 0, buffers.indexCount);
	else gl.drawElements(gl.TRIANGLES, buffers.indexCount, buffers.indexType, 0);
};

const uploadMesh = (
	gl: WebGLRenderingContext,
	mesh: OakMMeshData,
	usage: number = gl.STATIC_DRAW,
): MeshBuffers => {
	const position = gl.createBuffer();
	const normal = gl.createBuffer();
	const color = gl.createBuffer();
	const material = gl.createBuffer();
	const indices = gl.createBuffer();
	if (!position || !normal || !color || !material || !indices) {
		throw new Error("Unable to create WebGL buffers");
	}

	return uploadMeshData(gl, mesh, {
		position,
		normal,
		color,
		material,
		indices,
		indexCount: 0,
		indexType: gl.UNSIGNED_SHORT,
		positionCapacity: 0,
		normalCapacity: 0,
		colorCapacity: 0,
		materialCapacity: 0,
		indexCapacity: 0,
	}, usage);
};

const getRenderMeshes = (
	mesh: GLRenderRequest["mesh"],
): readonly OakMMeshData[] => (Array.isArray(mesh)
	? mesh as readonly OakMMeshData[]
	: [mesh as OakMMeshData]);

const bindAttribute = (
	gl: WebGLRenderingContext,
	location: number,
	buffer: WebGLBuffer,
	size: number,
) => {
	if (location < 0) return;
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	gl.enableVertexAttribArray(location);
	gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
};

const defaultPalette = (): Float32Array => {
	const values = new Float32Array(MATERIAL_SLOTS * 4);
	for (let i = 0; i < MATERIAL_SLOTS; i++) {
		values[i * 4 + 0] = 1;
		values[i * 4 + 1] = 1;
		values[i * 4 + 2] = 1;
		values[i * 4 + 3] = 1;
	}
	return values;
};

const defaultMaterialProperties = (): Float32Array => {
	const values = new Float32Array(MATERIAL_SLOTS * 4);
	for (let i = 0; i < MATERIAL_SLOTS; i++) {
		const source =
			SOURCE_MATERIAL_PROPERTIES[i] || SOURCE_MATERIAL_PROPERTIES[0];
		values[i * 4 + 0] = source[0];
		values[i * 4 + 1] = source[1];
		values[i * 4 + 2] = source[2];
		values[i * 4 + 3] = source[3];
	}
	return values;
};

// The public material slots are fixed; constants avoid reserving 64 fragment
// uniform vectors for identical palettes and repeated default properties.
const materialFunctions = `
vec4 pickMaterial(float index) { return vec4(1.0); }
vec4 pickMaterialProperties(float index) {
${SOURCE_MATERIAL_PROPERTIES.map((value, i) => `if (abs(index - ${i}.0) < 0.5) return vec4(${value.map(n => n.toFixed(2)).join(",")});`).join("\n")}
return vec4(1.0, 0.2, 0.1, 0.0);
}`;
const materialShader = (source: string) => source
  .replace(/uniform vec4 uMaterial(?:Palette|Properties)\[32\];/g, "")
  .replace(/vec4 pickMaterial\(float index\)[\s\S]*?(?=const float UnpackDownscale)/, materialFunctions + "\n");

const COMPACT_VERTEX_SHADER = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec4 aColor;
attribute float aMaterial;
uniform mat4 uProjection, uView, uModel, uLightProjection, uLightView;
varying vec3 vNormal;
varying vec4 vColor;
varying float vMaterial;
varying vec3 vWorldPosition;
varying vec4 vShadowCoord;
void main() {
 vec4 world = uModel * vec4(aPosition, 1.0);
 gl_Position = uProjection * uView * world;
 vNormal = normalize(mat3(uModel) * aNormal);
 vWorldPosition = world.xyz;
 vShadowCoord = uLightProjection * uLightView * world;
 vColor = aColor; vMaterial = aMaterial;
}`;

const COMPACT_FRAGMENT_SHADER = `
precision highp float;
varying vec3 vNormal;
varying vec4 vColor;
varying float vMaterial;
varying vec3 vWorldPosition;
varying vec4 vShadowCoord;
uniform vec3 uCameraPosition, uLightDirection, uAmbientColor, uRimColor;
uniform sampler2D uShadowMap;
uniform float uLightIntensity;
uniform float uLambertEnabled;
uniform float uAmbientIntensity;
uniform float uRimIntensity;
uniform float uRimPower;
uniform float uEmissionStrength;
uniform float uShadowTexelSize;
uniform float uShadowsEnabled;
uniform float uShadowBias;
uniform float uShadowSoftness;
uniform float uShadowNoiseEnabled;
uniform float uShadowCircularFadeEnabled;
uniform int uShadowMode, uShadowSamples, uRenderLayer;
${materialFunctions}
const float UnpackDownscale = 255.0 / 256.0;
const vec3 PackFactors = vec3(16777216.0, 65536.0, 256.0);
const vec4 UnpackFactors4 = UnpackDownscale / vec4(PackFactors, 1.0);
float decodeFloat(vec4 color) { return dot(color, UnpackFactors4); }
float shadowFactor(vec3 normal, vec3 lightDir) {
 if (uShadowsEnabled < 0.5) return 1.0;
 vec3 p = vShadowCoord.xyz / vShadowCoord.w * 0.5 + 0.5;
 if (p.x <= 0.0 || p.y <= 0.0 || p.x >= 1.0 || p.y >= 1.0 || p.z <= 0.0 || p.z >= 1.0) return uShadowCircularFadeEnabled > 0.5 ? 0.0 : 1.0;
 float visibility = 0.0;
 float count = uShadowMode == 0 ? 1.0 : clamp(float(uShadowSamples), 1.0, 25.0);
 float angle = uShadowNoiseEnabled > 0.5 ? fract(dot(fract(vWorldPosition.xy), vec2(17.13, 31.71))) * 6.2831853 : 0.0;
 for (int i = 0; i < 25; i++) {
  if (float(i) >= count) break;
  float phase = float(i) * 2.3999632 + angle;
  float radius = count == 1.0 ? 0.0 : sqrt((float(i) + 0.5) / count) * uShadowSoftness * uShadowTexelSize;
  vec2 uv = clamp(p.xy + vec2(cos(phase), sin(phase)) * radius, vec2(0.0), vec2(1.0));
  visibility += step(p.z - uShadowBias, decodeFloat(texture2D(uShadowMap, uv)));
 }
 visibility /= count;
 if (uShadowCircularFadeEnabled > 0.5) visibility *= 1.0 - smoothstep(0.78, 1.0, length((p.xy - 0.5) * 2.0));
 return visibility;
}
` + DEFAULT_FRAGMENT_SHADER.slice(DEFAULT_FRAGMENT_SHADER.lastIndexOf("void main(void)"))
  .replace(/float curvature[\s\S]*?(?=\n\t\/\/ Main pass)/, "float ao = 1.0;\nvec3 bloomTerm = vec3(0.0);\n");

const DEFAULT_PALETTE_VALUES = defaultPalette();
const DEFAULT_MATERIAL_PROPERTIES = defaultMaterialProperties();

export const GLContext = createContext<GLContextValue>({
	isSupported: false,
	render: () => undefined,
	release: () => undefined,
});

const createRendererContext = (
	canvas: HTMLCanvasElement,
): WebGLRenderingContext | null => {
	const contextAttributes: WebGLContextAttributes = {
		antialias: true,
		alpha: true,
		depth: true,
		stencil: false,
		premultipliedAlpha: true,
		preserveDrawingBuffer: false,
	};
	try {
		const webgl2 = canvas.getContext(
			"webgl2",
			contextAttributes,
		) as WebGL2RenderingContext | null;
		return (
			(webgl2 as unknown as WebGLRenderingContext | null) ||
			(canvas.getContext(
				"webgl",
				contextAttributes,
			) as WebGLRenderingContext | null)
		);
	} catch {
		return null;
	}
};

const GLContextProvider: React.FC<GLContextProviderProps> = ({
	children,
	className,
	style,
	...rest
}) => {
	const sharedCanvasRef = useRef<HTMLCanvasElement | null>(
		typeof document === "undefined" ? null : document.createElement("canvas"),
	);
	const activeCanvasRef = useRef<HTMLCanvasElement | null>(null);
	const glRef = useRef<WebGLRenderingContext | null>(null);
	const mainProgramRef = useRef<MainProgram | null>(null);
	const shadowProgramRef = useRef<ShadowProgram | null>(null);
	const normalProgramRef = useRef<NormalProgram | null>(null);
	const depthProgramRef = useRef<DepthProgram | null>(null);
	const ssaoProgramRef = useRef<SSAOProgram | null>(null);
	const bloomExtractProgramRef = useRef<BloomExtractProgram | null>(null);
	const bloomBlurProgramRef = useRef<BloomBlurProgram | null>(null);
	const composeProgramRef = useRef<ComposeProgram | null>(null);
	const shadowResourcesRef = useRef<ShadowResources | null>(null);
	const spareShadowResourcesRef = useRef<ShadowResources | null>(null);
	const sceneTargetRef = useRef<ColorTarget | null>(null);
	const normalTargetRef = useRef<ColorTarget | null>(null);
	const depthTargetRef = useRef<ColorTarget | null>(null);
	const ssaoTargetRef = useRef<ColorTarget | null>(null);
	const bloomARef = useRef<ColorTarget | null>(null);
	const bloomBRef = useRef<ColorTarget | null>(null);
	const bloomCRef = useRef<ColorTarget | null>(null);
	const fullscreenQuadRef = useRef<WebGLBuffer | null>(null);
	const meshCacheRef = useRef<WeakMap<OakMMeshData, MeshBuffers>>(new WeakMap());
	// Dynamic GPU buffers belong to each viewport; CPU shadow geometry can be
	// shared when several viewports render the same mesh update.
	const shadowGeometryCacheRef = useRef(new WeakMap<OakMMeshData, IndexedShadowGeometry>());
	const dynamicShadowCacheRef = useRef(new WeakMap<OakMMeshData["indices"], {
		workspace: ShadowWorkspace; mesh?: OakMMeshData; geometry?: ReturnType<ShadowWorkspace["update"]>;
	}>());
	const canvasRuntimeMapRef = useRef<
		Map<HTMLCanvasElement, CanvasRuntimeState>
	>(new Map());
	const contextStatesRef = useRef(new Map<HTMLCanvasElement, { gl: WebGLRenderingContext; restore: () => void }>());
	const dirtyCanvasSetRef = useRef<Set<HTMLCanvasElement>>(new Set());
	const flushHandleRef = useRef<number | null>(null);

	if (!glRef.current && sharedCanvasRef.current) {
		glRef.current = createRendererContext(sharedCanvasRef.current);
		if (glRef.current) {
			activeCanvasRef.current = sharedCanvasRef.current;
			glRef.current.enable(glRef.current.DEPTH_TEST);
			enableBackfaceCulling(glRef.current);
		}
	}

	const resetGLResources = useCallback((resetRuntime = true) => {
		sceneTargetRef.current = null;
		normalTargetRef.current = null;
		depthTargetRef.current = null;
		ssaoTargetRef.current = null;
		bloomARef.current = null;
		bloomBRef.current = null;
		bloomCRef.current = null;
		shadowResourcesRef.current = null;
		spareShadowResourcesRef.current = null;
		fullscreenQuadRef.current = null;
		mainProgramRef.current = null;
		shadowProgramRef.current = null;
		normalProgramRef.current = null;
		depthProgramRef.current = null;
		ssaoProgramRef.current = null;
		bloomExtractProgramRef.current = null;
		bloomBlurProgramRef.current = null;
		composeProgramRef.current = null;
		meshCacheRef.current = new WeakMap();
		if (resetRuntime) canvasRuntimeMapRef.current.forEach((runtime) => {
			runtime.context2D = null;
			runtime.layoutKey = "";
			runtime.dynamicMeshBuffers = [];
		});
	}, []);

	const activateRenderCanvas = useCallback(
		(canvas: HTMLCanvasElement): WebGLRenderingContext | null => {
			if (glRef.current && activeCanvasRef.current === canvas) {
				return glRef.current;
			}

			if (activeCanvasRef.current && glRef.current) {
				const snapshot = {
					sceneTarget: sceneTargetRef.current,
					normalTarget: normalTargetRef.current,
					depthTarget: depthTargetRef.current,
					ssaoTarget: ssaoTargetRef.current,
					bloomA: bloomARef.current,
					bloomB: bloomBRef.current,
					bloomC: bloomCRef.current,
					shadowResources: shadowResourcesRef.current,
					spareShadowResources: spareShadowResourcesRef.current,
					fullscreenQuad: fullscreenQuadRef.current,
					mainProgram: mainProgramRef.current,
					shadowProgram: shadowProgramRef.current,
					normalProgram: normalProgramRef.current,
					depthProgram: depthProgramRef.current,
					ssaoProgram: ssaoProgramRef.current,
					bloomExtractProgram: bloomExtractProgramRef.current,
					bloomBlurProgram: bloomBlurProgramRef.current,
					composeProgram: composeProgramRef.current,
					meshCache: meshCacheRef.current,
				};
				contextStatesRef.current.set(activeCanvasRef.current, { gl: glRef.current, restore: () => {
					sceneTargetRef.current = snapshot.sceneTarget;
					normalTargetRef.current = snapshot.normalTarget;
					depthTargetRef.current = snapshot.depthTarget;
					ssaoTargetRef.current = snapshot.ssaoTarget;
					bloomARef.current = snapshot.bloomA;
					bloomBRef.current = snapshot.bloomB;
					bloomCRef.current = snapshot.bloomC;
					shadowResourcesRef.current = snapshot.shadowResources;
					spareShadowResourcesRef.current = snapshot.spareShadowResources;
					fullscreenQuadRef.current = snapshot.fullscreenQuad;
					mainProgramRef.current = snapshot.mainProgram;
					shadowProgramRef.current = snapshot.shadowProgram;
					normalProgramRef.current = snapshot.normalProgram;
					depthProgramRef.current = snapshot.depthProgram;
					ssaoProgramRef.current = snapshot.ssaoProgram;
					bloomExtractProgramRef.current = snapshot.bloomExtractProgram;
					bloomBlurProgramRef.current = snapshot.bloomBlurProgram;
					composeProgramRef.current = snapshot.composeProgram;
					meshCacheRef.current = snapshot.meshCache;
				} });
			}
			const saved = contextStatesRef.current.get(canvas);
			activeCanvasRef.current = canvas;
			if (saved) {
				saved.restore();
				glRef.current = saved.gl;
				return saved.gl;
			}
			resetGLResources(false);
			glRef.current = createRendererContext(canvas);
			if (glRef.current) {
				glRef.current.enable(glRef.current.DEPTH_TEST);
				enableBackfaceCulling(glRef.current);
			}
			return glRef.current;
		},
		[resetGLResources],
	);

	const ensurePrograms = useCallback((gl: WebGLRenderingContext) => {
		if (!shadowProgramRef.current) {
			const program = createProgram(
				gl,
				SHADOW_VERTEX_SHADER,
				SHADOW_FRAGMENT_SHADER,
			);
			shadowProgramRef.current = {
				program,
				attributes: {
					position: gl.getAttribLocation(program, "aPosition"),
				},
				uniforms: {
					lightProjection: shaderUniform(gl, program, "uLightProjection"),
					lightView: shaderUniform(gl, program, "uLightView"),
					model: shaderUniform(gl, program, "uModel"),
				},
			};
		}

		if (!mainProgramRef.current) {
			const caps = getRenderCapabilities(gl);
			const mainVertex = caps.compact ? COMPACT_VERTEX_SHADER : DEFAULT_VERTEX_SHADER;
			const mainFragment = caps.compact ? COMPACT_FRAGMENT_SHADER : materialShader(DEFAULT_FRAGMENT_SHADER);
			const webgl2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
			const derivatives = !webgl2 && gl.getExtension("OES_standard_derivatives");
			const shadowShaderPrefix = (derivatives ? "#extension GL_OES_standard_derivatives : enable\n" : "") +
				(webgl2 || derivatives ? "#define OAKD_SHADOW_DERIVATIVES\n" : "");
			// WebGL2 exposes derivatives in GLSL ES 3.00, not its legacy 1.00 path.
			const vertexSource = webgl2
				? "#version 300 es\n" + mainVertex.replace(/\battribute\b/g, "in").replace(/\bvarying\b/g, "out")
				: mainVertex;
			const fragmentSource = webgl2
				? "#version 300 es\n" + shadowShaderPrefix + mainFragment
					.replace(/\bvarying\b/g, "in")
					.replace(/\btexture2D\b/g, "texture")
					.replace(/\bgl_FragColor\b/g, "oakdFragmentColor")
					.replace("precision highp float;", "precision highp float;\nout vec4 oakdFragmentColor;")
				: shadowShaderPrefix + mainFragment;
			const program = createProgram(
				gl,
				vertexSource,
				fragmentSource,
			);
			mainProgramRef.current = {
				program,
				attributes: {
					position: gl.getAttribLocation(program, "aPosition"),
					normal: gl.getAttribLocation(program, "aNormal"),
					color: gl.getAttribLocation(program, "aColor"),
					material: gl.getAttribLocation(program, "aMaterial"),
				},
				uniforms: {
					projection: shaderUniform(gl, program, "uProjection"),
					view: shaderUniform(gl, program, "uView"),
					model: shaderUniform(gl, program, "uModel"),
					lightProjection: shaderUniform(gl, program, "uLightProjection"),
					lightView: shaderUniform(gl, program, "uLightView"),
					cameraPosition: shaderUniform(gl, program, "uCameraPosition"),
					lightDirection: shaderUniform(gl, program, "uLightDirection"),
					lightIntensity: shaderUniform(gl, program, "uLightIntensity"),
					shadowMap: shaderUniform(gl, program, "uShadowMap"),
					shadowLightViews: shaderUniform(gl, program, "uShadowLightViews[0]"),
					shadowViewCount: shaderUniform(gl, program, "uShadowViewCount"),
					shadowAtlasGrid: shaderUniform(gl, program, "uShadowAtlasGrid"),
					shadowTexelSize: shaderUniform(gl, program, "uShadowTexelSize"),
					shadowsEnabled: shaderUniform(gl, program, "uShadowsEnabled"),
					shadowMode: shaderUniform(gl, program, "uShadowMode"),
					shadowBias: shaderUniform(gl, program, "uShadowBias"),
					shadowNormalBias: shaderUniform(gl, program, "uShadowNormalBias"),
					shadowDepthRange: shaderUniform(gl, program, "uShadowDepthRange"),
					shadowSoftness: shaderUniform(gl, program, "uShadowSoftness"),
					shadowPenumbraEnabled: shaderUniform(gl, program, "uShadowPenumbraEnabled"),
					shadowNoiseEnabled: gl.getUniformLocation(
						program,
						"uShadowNoiseEnabled",
					),
					shadowOrthoSize: shaderUniform(gl, program, "uShadowOrthoSize"),
					shadowSamples: shaderUniform(gl, program, "uShadowSamples"),
					shadowCircularFadeEnabled: gl.getUniformLocation(
						program,
						"uShadowCircularFadeEnabled",
					),
					lambertEnabled: shaderUniform(gl, program, "uLambertEnabled"),
					ambientColor: shaderUniform(gl, program, "uAmbientColor"),
					ambientIntensity: shaderUniform(gl, program, "uAmbientIntensity"),
					rimColor: shaderUniform(gl, program, "uRimColor"),
					rimIntensity: shaderUniform(gl, program, "uRimIntensity"),
					rimPower: shaderUniform(gl, program, "uRimPower"),
					emissionStrength: shaderUniform(gl, program, "uEmissionStrength"),
					ssaoEnabled: shaderUniform(gl, program, "uSsaoEnabled"),
					ssaoRadius: shaderUniform(gl, program, "uSsaoRadius"),
					ssaoIntensity: shaderUniform(gl, program, "uSsaoIntensity"),
					ssaoBias: shaderUniform(gl, program, "uSsaoBias"),
					ssaoSamples: shaderUniform(gl, program, "uSsaoSamples"),
					bloomEnabled: shaderUniform(gl, program, "uBloomEnabled"),
					bloomThreshold: shaderUniform(gl, program, "uBloomThreshold"),
					bloomIntensity: shaderUniform(gl, program, "uBloomIntensity"),
					bloomRadius: shaderUniform(gl, program, "uBloomRadius"),
					renderLayer: shaderUniform(gl, program, "uRenderLayer"),
					materialPalette: shaderUniform(gl, program, "uMaterialPalette"),
					materialProperties: gl.getUniformLocation(
						program,
						"uMaterialProperties",
					),
				},
			};
		}

		if (!normalProgramRef.current) {
			const program = createProgram(
				gl,
				NORMAL_VERTEX_SHADER,
				NORMAL_FRAGMENT_SHADER,
			);
			normalProgramRef.current = {
				program,
				attributes: {
					position: gl.getAttribLocation(program, "aPosition"),
					normal: gl.getAttribLocation(program, "aNormal"),
				},
				uniforms: {
					projection: shaderUniform(gl, program, "uProjection"),
					view: shaderUniform(gl, program, "uView"),
					model: shaderUniform(gl, program, "uModel"),
				},
			};
		}

		if (!depthProgramRef.current) {
			const program = createProgram(
				gl,
				DEPTH_VERTEX_SHADER,
				DEPTH_FRAGMENT_SHADER,
			);
			depthProgramRef.current = {
				program,
				attributes: {
					position: gl.getAttribLocation(program, "aPosition"),
				},
				uniforms: {
					projection: shaderUniform(gl, program, "uProjection"),
					view: shaderUniform(gl, program, "uView"),
					model: shaderUniform(gl, program, "uModel"),
				},
			};
		}

		if (!ssaoProgramRef.current) {
			const program = createProgram(
				gl,
				POST_VERTEX_SHADER,
				SSAO_FRAGMENT_SHADER,
			);
			ssaoProgramRef.current = {
				program,
				attributes: {
					position: gl.getAttribLocation(program, "aPosition"),
				},
				uniforms: {
					normalTexture: shaderUniform(gl, program, "uGBuffer"),
					depthTexture: shaderUniform(gl, program, "uDepth"),
					texel: shaderUniform(gl, program, "uTexel"),
					projection: shaderUniform(gl, program, "uProjection"),
					inverseProjection: shaderUniform(gl, program, "uInvProjection"),
					radius: shaderUniform(gl, program, "uRadius"),
					intensity: shaderUniform(gl, program, "uIntensity"),
					bias: shaderUniform(gl, program, "uBias"),
					samples: shaderUniform(gl, program, "uSamples"),
				},
			};
		}

		if (!bloomExtractProgramRef.current) {
			const program = createProgram(
				gl,
				POST_VERTEX_SHADER,
				BLOOM_EXTRACT_FRAGMENT_SHADER,
			);
			bloomExtractProgramRef.current = {
				program,
				attributes: {
					position: gl.getAttribLocation(program, "aPosition"),
				},
				uniforms: {
					scene: shaderUniform(gl, program, "uScene"),
					threshold: shaderUniform(gl, program, "uThreshold"),
				},
			};
		}

		if (!bloomBlurProgramRef.current) {
			const program = createProgram(
				gl,
				POST_VERTEX_SHADER,
				BLOOM_BLUR_FRAGMENT_SHADER,
			);
			bloomBlurProgramRef.current = {
				program,
				attributes: {
					position: gl.getAttribLocation(program, "aPosition"),
				},
				uniforms: {
					bloom: shaderUniform(gl, program, "uBloom"),
					texel: shaderUniform(gl, program, "uTexel"),
					direction: shaderUniform(gl, program, "uDirection"),
					radius: shaderUniform(gl, program, "uRadius"),
				},
			};
		}

		if (!composeProgramRef.current) {
			const program = createProgram(
				gl,
				POST_VERTEX_SHADER,
				COMPOSE_FRAGMENT_SHADER,
			);
			composeProgramRef.current = {
				program,
				attributes: {
					position: gl.getAttribLocation(program, "aPosition"),
				},
				uniforms: {
					scene: shaderUniform(gl, program, "uScene"),
					normalTexture: shaderUniform(gl, program, "uGBuffer"),
					depthTexture: shaderUniform(gl, program, "uDepth"),
					ssao: shaderUniform(gl, program, "uSsao"),
					bloom: shaderUniform(gl, program, "uBloom"),
					ssaoEnabled: shaderUniform(gl, program, "uSsaoEnabled"),
					ssaoIntensity: shaderUniform(gl, program, "uSsaoIntensity"),
					bloomEnabled: shaderUniform(gl, program, "uBloomEnabled"),
					bloomIntensity: shaderUniform(gl, program, "uBloomIntensity"),
					renderLayer: shaderUniform(gl, program, "uRenderLayer"),
				},
			};
		}

		if (!shadowResourcesRef.current) {
			shadowResourcesRef.current = createShadowResources(
				gl,
				DEFAULT_SHADOW_MAP_SIZE,
			);
		}

		if (!fullscreenQuadRef.current) {
			const buffer = gl.createBuffer();
			if (!buffer) throw new Error("Unable to create fullscreen quad buffer");
			fullscreenQuadRef.current = buffer;
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.bufferData(
				gl.ARRAY_BUFFER,
				new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
				gl.STATIC_DRAW,
			);
		}
	}, []);

	const drawShadowPass = useCallback(
		(
			gl: WebGLRenderingContext,
			program: ShadowProgram,
			shadow: ShadowResources,
			meshes: readonly MeshDrawCommand[],
			lightProjection: Mat4,
			lightView: Mat4,
			sampleIndex: number,
			atlasGrid: number,
		) => {
			gl.useProgram(program.program);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.framebuffer);
			const tileSize = shadow.size / atlasGrid;
			gl.viewport((sampleIndex % atlasGrid) * tileSize, Math.floor(sampleIndex / atlasGrid) * tileSize, tileSize, tileSize);
			gl.clearColor(1, 1, 1, 1);
			gl.clearDepth(1);
			gl.enable(gl.DEPTH_TEST);
			enableBackfaceCulling(gl);
			gl.depthMask(true);
			if (sampleIndex === 0) gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

			if (program.uniforms.lightProjection) {
				gl.uniformMatrix4fv(
					program.uniforms.lightProjection,
					false,
					lightProjection,
				);
			}
			if (program.uniforms.lightView) {
				gl.uniformMatrix4fv(program.uniforms.lightView, false, lightView);
			}

			const draw = (buffers: MeshBuffers, modelMatrix: Mat4) => {
				if (program.uniforms.model) {
					gl.uniformMatrix4fv(program.uniforms.model, false, modelMatrix);
				}
				if (buffers.shadowVertexCount === undefined && buffers.sourceMesh) {
					let geometry: IndexedShadowGeometry & { indexVersion?: number };
					if (buffers.sourceMesh.usage === "dynamic") {
						let stream = dynamicShadowCacheRef.current.get(buffers.sourceMesh.indices);
						if (!stream) {
							stream = { workspace: new ShadowWorkspace() };
							dynamicShadowCacheRef.current.set(buffers.sourceMesh.indices, stream);
						}
						if (stream.mesh !== buffers.sourceMesh) {
							stream.geometry = buildIndexedShadowGeometry(buffers.sourceMesh, stream.workspace);
							stream.mesh = buffers.sourceMesh;
						}
						geometry = stream.geometry!;
					} else {
						let cached = shadowGeometryCacheRef.current.get(buffers.sourceMesh);
						if (!cached) {
							const patches = buildIndexedShadowGeometry(buffers.sourceMesh);
							cached = indexShadowGeometry(patches.positions, patches.indices);
							shadowGeometryCacheRef.current.set(buffers.sourceMesh, cached);
						}
						geometry = cached;
					}
					let { indices } = geometry;
					let positions = geometry.positions;
					let indexType: number | undefined = gl.UNSIGNED_SHORT;
					if (indices instanceof Uint32Array) {
						try { indexType = getUint32IndexType(gl); }
						catch {
							let max = 0;
							for (const index of indices) max = Math.max(max, index);
							if (max <= 65535) {
								indices = new Uint16Array(indices);
								indexType = gl.UNSIGNED_SHORT;
							} else {
								indexType = undefined;
								positions = new Float32Array(indices.length * 3);
								indices.forEach((index, i) => positions.set(geometry!.positions.subarray(index * 3, index * 3 + 3), i * 3));
							}
						}
					}
					buffers.shadowVertexCount = 0;
					if (indices.length > buffers.indexCount) {
						buffers.shadowPosition = buffers.shadowPosition || gl.createBuffer() || undefined;
						if (!buffers.shadowPosition) throw new Error("Unable to create shadow geometry buffer");
						buffers.shadowPositionCapacity = uploadBufferView(gl, gl.ARRAY_BUFFER,
							buffers.shadowPosition, positions, buffers.sourceMesh.usage === "dynamic" ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW,
							buffers.shadowPositionCapacity || 0);
						buffers.shadowIndices = buffers.shadowIndices || gl.createBuffer() || undefined;
						if (!buffers.shadowIndices) throw new Error("Unable to create shadow index buffer");
						buffers.shadowIndexType = indexType;
						if (indexType !== undefined && (buffers.shadowIndexSource !== indices || buffers.shadowIndexVersion !== geometry.indexVersion)) {
							buffers.shadowIndexCapacity = uploadBufferView(gl, gl.ELEMENT_ARRAY_BUFFER,
								buffers.shadowIndices, indices, buffers.sourceMesh.usage === "dynamic" ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW,
								buffers.shadowIndexCapacity || 0);
							buffers.shadowIndexSource = indices;
							buffers.shadowIndexVersion = geometry.indexVersion;
						}
						buffers.shadowVertexCount = indices.length;
					}
				}
				if (buffers.shadowPosition && buffers.shadowVertexCount) {
					bindAttribute(gl, program.attributes.position, buffers.shadowPosition, 3);
					if (buffers.shadowIndexType !== undefined) {
						gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.shadowIndices!);
						gl.drawElements(gl.TRIANGLES, buffers.shadowVertexCount, buffers.shadowIndexType, 0);
					} else gl.drawArrays(gl.TRIANGLES, 0, buffers.shadowVertexCount);
				} else {
					bindAttribute(gl, program.attributes.position, buffers.position, 3);
					gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.indices);
					drawMeshBuffers(gl, buffers);
				}
			};

			meshes.forEach((mesh) => draw(mesh.buffers, mesh.model));
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		},
		[],
	);

	const ensureColorTarget = useCallback(
		(
			gl: WebGLRenderingContext,
			targetRef: React.MutableRefObject<ColorTarget | null>,
			width: number,
			height: number,
			filter: number = gl.LINEAR,
			hdr = false,
		): ColorTarget => {
			const existing = targetRef.current;
			if (
				existing &&
				existing.width === width &&
				existing.height === height &&
				existing.filter === filter &&
			existing.hdr === hdr
			) {
				return existing;
			}
			if (existing) {
				gl.deleteFramebuffer(existing.framebuffer);
				gl.deleteTexture(existing.texture);
				gl.deleteRenderbuffer(existing.renderbuffer);
			}
			const created = createColorTarget(gl, width, height, filter, hdr);
			targetRef.current = created;
			return created;
		},
		[],
	);

	const drawFullscreen = useCallback(
		(
			gl: WebGLRenderingContext,
			program: WebGLProgram,
			positionLocation: number,
		) => {
			const quad = fullscreenQuadRef.current;
			if (!quad || positionLocation < 0) return;
			gl.useProgram(program);
			gl.bindBuffer(gl.ARRAY_BUFFER, quad);
			gl.enableVertexAttribArray(positionLocation);
			gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
			gl.drawArrays(gl.TRIANGLES, 0, 6);
		},
		[],
	);

	const drawRequest = useCallback(
		(request: GLRenderRequest, runtime: CanvasRuntimeState) => {
			const directCanvas = request.direct ? request.targetCanvas : null;
			const sharedCanvas =
				directCanvas ||
				sharedCanvasRef.current ||
				(typeof document === "undefined"
					? null
					: document.createElement("canvas"));
			if (sharedCanvas && !sharedCanvasRef.current) {
				sharedCanvasRef.current = sharedCanvas;
			}
			const gl = sharedCanvas ? activateRenderCanvas(sharedCanvas) : null;
			if (!gl || !sharedCanvas) return;

			ensurePrograms(gl);
			const mainProgram = mainProgramRef.current;
			const shadowProgram = shadowProgramRef.current;
			const normalProgram = normalProgramRef.current;
			const depthProgram = depthProgramRef.current;
			const ssaoProgram = ssaoProgramRef.current;
			const bloomExtractProgram = bloomExtractProgramRef.current;
			const bloomBlurProgram = bloomBlurProgramRef.current;
			const composeProgram = composeProgramRef.current;
			const shadowResources = shadowResourcesRef.current;
			if (
				!mainProgram ||
				!shadowProgram ||
				!normalProgram ||
				!depthProgram ||
				!ssaoProgram ||
				!bloomExtractProgram ||
				!bloomBlurProgram ||
				!composeProgram ||
				!shadowResources
			)
				return;

			const width = Math.max(1, Math.floor(request.width));
			const height = Math.max(1, Math.floor(request.height));
			const dpr = resolvePixelRatio(request.rendering?.pixelRatio);
			const scaledWidth = Math.max(1, Math.floor(width * dpr));
			const scaledHeight = Math.max(1, Math.floor(height * dpr));
			if (
				sharedCanvas.width !== scaledWidth ||
				sharedCanvas.height !== scaledHeight
			) {
				sharedCanvas.width = scaledWidth;
				sharedCanvas.height = scaledHeight;
			}
			if (directCanvas) {
				const directSizeKey = `${scaledWidth}x${scaledHeight}::${width}x${height}`;
				if (runtime.layoutKey !== directSizeKey) {
					directCanvas.style.width = `${width}px`;
					directCanvas.style.height = `${height}px`;
					runtime.layoutKey = directSizeKey;
				}
			}

			const requestMeshes = getRenderMeshes(request.mesh);
			const meshBuffers = requestMeshes.map((requestMesh, meshIndex) => {
				if (requestMesh.usage === "dynamic") {
					let dynamicBuffers = runtime.dynamicMeshBuffers[meshIndex];
					if (!dynamicBuffers) {
						dynamicBuffers = uploadMesh(gl, requestMesh, gl.DYNAMIC_DRAW);
						runtime.dynamicMeshBuffers[meshIndex] = dynamicBuffers;
						return dynamicBuffers;
					}
					if (dynamicBuffers.sourceMesh === requestMesh) {
						return dynamicBuffers;
					}
					return uploadMeshData(
						gl,
						requestMesh,
						dynamicBuffers,
						gl.DYNAMIC_DRAW,
					);
				}

				let buffers = meshCacheRef.current.get(requestMesh);
				if (!buffers) {
					buffers = uploadMesh(gl, requestMesh);
					meshCacheRef.current.set(requestMesh, buffers);
				}
				return buffers;
			});
			runtime.dynamicMeshBuffers.length = Math.min(
				runtime.dynamicMeshBuffers.length,
				meshBuffers.length,
			);

			const rendering = request.rendering;
			const shadowsEnabled = rendering?.shadowsEnabled ?? true;
			const shadowMode = rendering?.shadowMode ?? "soft";
			const shadowBias = rendering?.shadowBias ?? DEFAULT_SHADOW_BIAS;
			const shadowNormalBias =
				rendering?.shadowNormalBias ?? DEFAULT_SHADOW_NORMAL_BIAS;
			const shadowSoftness =
				rendering?.shadowSoftness ?? DEFAULT_SHADOW_SOFTNESS;
			const shadowNoiseEnabled = rendering?.shadowNoiseEnabled ?? true;
			const shadowSamples = Math.max(
				1,
				Math.floor(rendering?.shadowSamples ?? DEFAULT_SHADOW_SAMPLES),
			);
			const shadowOrthoSize =
				rendering?.shadowOrthoSize ?? DEFAULT_SHADOW_ORTHO_SIZE;
			const shadowOrthoHalfWidth = Math.max(
				0.0001,
				rendering?.shadowOrthoHalfWidth ?? shadowOrthoSize,
			);
			const shadowOrthoHalfHeight = Math.max(
				0.0001,
				rendering?.shadowOrthoHalfHeight ?? shadowOrthoSize,
			);
			const shadowOrthoReferenceSize = Math.max(
				shadowOrthoHalfWidth,
				shadowOrthoHalfHeight,
			);
			const shadowCircularFadeEnabled =
				rendering?.shadowCircularFadeEnabled ?? false;
			const shadowNear = Math.max(
				0.01,
				rendering?.shadowNear ?? DEFAULT_SHADOW_NEAR,
			);
			const shadowFar = Math.max(
				shadowNear + 0.01,
				rendering?.shadowFar ?? DEFAULT_SHADOW_FAR,
			);
			const renderLayer = resolveRenderLayer(rendering?.renderLayer);
			const ssaoEnabled = rendering?.ssaoEnabled ?? false;
			const ssaoRadius = rendering?.ssaoRadius ?? 0.35;
			const ssaoIntensity = rendering?.ssaoIntensity ?? 1.0;
			const ssaoBias = rendering?.ssaoBias ?? 0.002;
			const ssaoSamples = Math.max(1, Math.floor(rendering?.ssaoSamples ?? 16));
			const bloomEnabled = rendering?.bloomEnabled ?? false;
			const bloomThreshold = Math.max(0, rendering?.bloomThreshold ?? 0.7);
			const bloomIntensity = Math.max(0, rendering?.bloomIntensity ?? 0.3);
			const bloomRadius = Math.max(0, rendering?.bloomRadius ?? 3.0);
			const ambientColor = rendering?.ambientColor ?? [1, 1, 1];
			const ambientIntensity = Math.max(0, rendering?.ambientIntensity ?? 1);
			const lightIntensity = Math.max(0, rendering?.lightIntensity ?? 1);
			const rimColor = rendering?.rimColor ?? [1.0, 0.96, 0.9];
			const rimIntensity = Math.max(0, rendering?.rimIntensity ?? 0.18);
			const rimPower = Math.max(0.1, rendering?.rimPower ?? 2.1);
			const emissionStrength = Math.max(0, rendering?.emissionStrength ?? 0.24);
			const isFinalLayer = renderLayer === 0;
			const isSsaoLayer = renderLayer === 4;
			const isBloomLayer = renderLayer === 5;
			const activeSsao = ssaoEnabled && (isFinalLayer || isSsaoLayer);
			const activeBloom = bloomEnabled && (isFinalLayer || isBloomLayer);
			const needsGBuffer = activeSsao || renderLayer === 6 || renderLayer === 7;
			const needsBloom = activeBloom;
			const renderDirectFinal =
				!!directCanvas && isFinalLayer && !activeSsao && !activeBloom;
			const postProcessScale = Math.max(
				0.25,
				Math.min(1, rendering?.postProcessScale ?? 1),
			);
			const postProcessWidth = Math.max(
				1,
				Math.floor(scaledWidth * postProcessScale),
			);
			const postProcessHeight = Math.max(
				1,
				Math.floor(scaledHeight * postProcessScale),
			);

			const sceneTarget = renderDirectFinal
				? null
				: ensureColorTarget(
						gl,
						sceneTargetRef,
						scaledWidth,
						scaledHeight,
						gl.LINEAR,
						activeBloom,
					);
			const normalTarget = needsGBuffer
				? ensureColorTarget(
						gl,
						normalTargetRef,
						postProcessWidth,
						postProcessHeight,
						gl.NEAREST,
					)
				: null;
			const depthTarget = needsGBuffer
				? ensureColorTarget(
						gl,
						depthTargetRef,
						postProcessWidth,
						postProcessHeight,
						gl.NEAREST,
					)
				: null;
			const ssaoTarget = needsGBuffer
				? ensureColorTarget(gl, ssaoTargetRef, postProcessWidth, postProcessHeight)
				: null;
			const bloomWidth = Math.max(1, Math.floor(postProcessWidth / 2));
			const bloomHeight = Math.max(1, Math.floor(postProcessHeight / 2));
			const bloomA = needsBloom
				? ensureColorTarget(gl, bloomARef, bloomWidth, bloomHeight, gl.LINEAR, true)
				: null;
			const bloomB = needsBloom
				? ensureColorTarget(gl, bloomBRef, bloomWidth, bloomHeight, gl.LINEAR, true)
				: null;
			const bloomC = needsBloom
				? ensureColorTarget(gl, bloomCRef, bloomWidth, bloomHeight, gl.LINEAR, true)
				: null;

			const shadowViewCount = !getRenderCapabilities(gl).compact && shadowsEnabled && shadowMode === "soft" && shadowSoftness > 0
				? 9 : 1;
			const shadowAtlasGrid = Math.ceil(Math.sqrt(shadowViewCount));
			const maximumAtlasSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
			const shadowTileSize = Math.max(1, Math.min(
				Math.max(128, Math.floor(rendering?.shadowMapSize ?? DEFAULT_SHADOW_MAP_SIZE)),
				Math.floor(maximumAtlasSize / shadowAtlasGrid),
			));
			const requestedShadowSize = shadowTileSize * shadowAtlasGrid;
			if (shadowResources.size !== requestedShadowSize) {
				// Reuse alternating hard/soft atlases across renderer surfaces.
				const spare = spareShadowResourcesRef.current;
				if (spare && spare.size !== requestedShadowSize) {
					gl.deleteFramebuffer(spare.framebuffer);
					gl.deleteTexture(spare.texture);
					gl.deleteRenderbuffer(spare.renderbuffer);
				}
				shadowResourcesRef.current = spare?.size === requestedShadowSize
					? spare : createShadowResources(gl, requestedShadowSize);
				spareShadowResourcesRef.current = shadowResources;
			}
			const activeShadowResources = shadowResourcesRef.current;
			if (!activeShadowResources) return;

			const cameraNear = Math.max(
				0.001,
				rendering?.cameraNear ?? DEFAULT_CAMERA_NEAR,
			);
			const cameraFar = Math.max(
				cameraNear + 0.01,
				rendering?.cameraFar ?? DEFAULT_CAMERA_FAR,
			);
			const projection = perspective(
				request.camera?.fov ?? Math.PI / 4,
				scaledWidth / scaledHeight,
				cameraNear,
				cameraFar,
			);
			const inverseProjection = invertMat4(projection);
			const distance = request.cameraDistance ?? 3;
			const orbit = request.cameraOrbit ?? 0;
			const cameraPosition: [number, number, number] = request.camera?.from ?? [
				Math.cos(orbit) * distance,
				Math.sin(orbit) * distance,
				distance * 0.9,
			];
			const cameraTarget: [number, number, number] = request.camera?.to ?? [
				0, 0, 0,
			];
			const cameraUp: [number, number, number] = request.camera?.up ?? [
				0, 0, 1,
			];
			const view = lookAt(cameraPosition, cameraTarget, cameraUp);
			const rotation = rotationQuatFromRequest(request.rotation);
			const model = rotationMatrixFromQuat(rotation);
			const meshDrawCommands = meshBuffers.map((buffers, index) => ({
				buffers,
				model: modelMatrixFromMesh(model, requestMeshes[index]),
			}));

			const configuredLightTarget = request.rendering?.lightTarget ?? cameraTarget;
			const configuredLightPosition = request.rendering?.lightPosition;
			const lightDirection = normalize3(
				request.rendering?.lightDirection ??
					(configuredLightPosition
						? [
								configuredLightPosition[0] - configuredLightTarget[0],
								configuredLightPosition[1] - configuredLightTarget[1],
								configuredLightPosition[2] - configuredLightTarget[2],
							]
						: [0.35, 0.55, 1]),
			);
			const lightDistance = 28;
			const lightPosition: [number, number, number] =
				configuredLightPosition ?? [
					lightDirection[0] * lightDistance,
					lightDirection[1] * lightDistance,
					lightDirection[2] * lightDistance,
				];
			const lightProjection = ortho(
				-shadowOrthoHalfWidth,
				shadowOrthoHalfWidth,
				-shadowOrthoHalfHeight,
				shadowOrthoHalfHeight,
				shadowNear,
				shadowFar,
			);
			const shadowViewDirection = normalize3([
				lightPosition[0] - configuredLightTarget[0],
				lightPosition[1] - configuredLightTarget[1],
				lightPosition[2] - configuredLightTarget[2],
			]);
			const lightView = lookAt(
				lightPosition,
				configuredLightTarget,
				Math.abs(shadowViewDirection[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1],
			);

			const sourceDistance = Math.max(0.001, Math.hypot(
				lightPosition[0] - configuredLightTarget[0], lightPosition[1] - configuredLightTarget[1], lightPosition[2] - configuredLightTarget[2]));
			const shadowViews = shadowLightDirections(shadowViewDirection, shadowViewCount,
				shadowMode === "soft" ? Math.max(0, shadowSoftness) : 0).map(direction => {
				const position = configuredLightTarget.map((value, axis) => value + direction[axis] * sourceDistance) as [number, number, number];
				return lookAt(position, configuredLightTarget, Math.abs(direction[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1]);
			});
			if (shadowsEnabled) {
				// Camera/view-only changes do not affect light-space depth. The cache
				// belongs to the actual texture, so another viewport cannot reuse
				// stale contents after overwriting the shared atlas.
				const transforms = JSON.stringify([shadowAtlasGrid, Array.from(lightProjection),
					shadowViews.map(view => Array.from(view)), meshDrawCommands.map(mesh => Array.from(mesh.model))]);
				const content = activeShadowResources.content;
				const unchanged = content?.transforms === transforms && content.meshes.length === requestMeshes.length &&
					content.meshes.every((mesh, i) => mesh === requestMeshes[i]);
				if (!unchanged) {
					shadowViews.forEach((view, index) => drawShadowPass(gl, shadowProgram, activeShadowResources,
						meshDrawCommands, lightProjection, view, index, shadowAtlasGrid));
					activeShadowResources.content = { meshes: [...requestMeshes], transforms };
				}
			}

			gl.useProgram(mainProgram.program);
			gl.bindFramebuffer(
				gl.FRAMEBUFFER,
				renderDirectFinal ? null : sceneTarget?.framebuffer ?? null,
			);
			gl.viewport(0, 0, scaledWidth, scaledHeight);
			const clear = rendering?.clearColor || [0.05, 0.05, 0.08, 1];
			gl.clearColor(clear[0], clear[1], clear[2], clear[3]);
			gl.clearDepth(1);
			gl.enable(gl.DEPTH_TEST);
			enableBackfaceCulling(gl);
			gl.depthMask(true);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

			if (mainProgram.uniforms.projection) {
				gl.uniformMatrix4fv(mainProgram.uniforms.projection, false, projection);
			}
			if (mainProgram.uniforms.view) {
				gl.uniformMatrix4fv(mainProgram.uniforms.view, false, view);
			}
			if (mainProgram.uniforms.lightProjection) {
				gl.uniformMatrix4fv(
					mainProgram.uniforms.lightProjection,
					false,
					lightProjection,
				);
			}
			if (mainProgram.uniforms.lightView) {
				gl.uniformMatrix4fv(mainProgram.uniforms.lightView, false, lightView);
			}
			if (mainProgram.uniforms.cameraPosition) {
				gl.uniform3f(
					mainProgram.uniforms.cameraPosition,
					cameraPosition[0],
					cameraPosition[1],
					cameraPosition[2],
				);
			}
			if (mainProgram.uniforms.lightDirection) {
				gl.uniform3f(
					mainProgram.uniforms.lightDirection,
					lightDirection[0],
					lightDirection[1],
					lightDirection[2],
				);
			}
			if (mainProgram.uniforms.lightIntensity) {
				uniformFloat(gl, mainProgram.uniforms.lightIntensity, lightIntensity);
			}
			if (mainProgram.uniforms.shadowsEnabled) {
				uniformFloat(gl,
					mainProgram.uniforms.shadowsEnabled,
					shadowsEnabled ? 1 : 0,
				);
			}
			if (mainProgram.uniforms.shadowMode) {
				gl.uniform1i(
					mainProgram.uniforms.shadowMode,
					shadowMode === "soft" ? 1 : 0,
				);
			}
			if (mainProgram.uniforms.shadowBias) {
				uniformFloat(gl, mainProgram.uniforms.shadowBias, shadowBias);
			}
			if (mainProgram.uniforms.shadowDepthRange) {
				uniformFloat(gl, mainProgram.uniforms.shadowDepthRange, shadowFar - shadowNear);
			}
			if (mainProgram.uniforms.shadowNormalBias) {
				uniformFloat(gl, mainProgram.uniforms.shadowNormalBias, shadowNormalBias);
			}
			if (mainProgram.uniforms.shadowSoftness) {
				uniformFloat(gl, mainProgram.uniforms.shadowSoftness, shadowSoftness);
			}
			if (mainProgram.uniforms.shadowPenumbraEnabled) {
				uniformFloat(gl, mainProgram.uniforms.shadowPenumbraEnabled, rendering?.shadowPenumbraEnabled === true ? 1 : 0);
			}
			if (mainProgram.uniforms.shadowNoiseEnabled) {
				uniformFloat(gl,
					mainProgram.uniforms.shadowNoiseEnabled,
					shadowNoiseEnabled ? 1 : 0,
				);
			}
			if (mainProgram.uniforms.shadowOrthoSize) {
				uniformFloat(gl,
					mainProgram.uniforms.shadowOrthoSize,
					shadowOrthoReferenceSize,
				);
			}
			if (mainProgram.uniforms.shadowSamples) {
				gl.uniform1i(mainProgram.uniforms.shadowSamples, shadowSamples);
			}
			if (mainProgram.uniforms.shadowCircularFadeEnabled) {
				uniformFloat(gl,
					mainProgram.uniforms.shadowCircularFadeEnabled,
					shadowCircularFadeEnabled ? 1 : 0,
				);
			}
			if (mainProgram.uniforms.lambertEnabled) {
				uniformFloat(gl, mainProgram.uniforms.lambertEnabled, rendering?.lambertEnabled === false ? 0 : 1);
			}
			if (mainProgram.uniforms.ambientColor) {
				gl.uniform3f(
					mainProgram.uniforms.ambientColor,
					ambientColor[0],
					ambientColor[1],
					ambientColor[2],
				);
			}
			if (mainProgram.uniforms.ambientIntensity) {
				uniformFloat(gl, mainProgram.uniforms.ambientIntensity, ambientIntensity);
			}
			if (mainProgram.uniforms.rimColor) {
				gl.uniform3f(
					mainProgram.uniforms.rimColor,
					rimColor[0],
					rimColor[1],
					rimColor[2],
				);
			}
			if (mainProgram.uniforms.rimIntensity) {
				uniformFloat(gl, mainProgram.uniforms.rimIntensity, rimIntensity);
			}
			if (mainProgram.uniforms.rimPower) {
				uniformFloat(gl, mainProgram.uniforms.rimPower, rimPower);
			}
			if (mainProgram.uniforms.emissionStrength) {
				uniformFloat(gl, mainProgram.uniforms.emissionStrength, emissionStrength);
			}
			if (mainProgram.uniforms.ssaoEnabled) {
				uniformFloat(gl, mainProgram.uniforms.ssaoEnabled, ssaoEnabled ? 1 : 0);
			}
			if (mainProgram.uniforms.ssaoRadius) {
				uniformFloat(gl, mainProgram.uniforms.ssaoRadius, ssaoRadius);
			}
			if (mainProgram.uniforms.ssaoIntensity) {
				uniformFloat(gl, mainProgram.uniforms.ssaoIntensity, ssaoIntensity);
			}
			if (mainProgram.uniforms.ssaoBias) {
				uniformFloat(gl, mainProgram.uniforms.ssaoBias, ssaoBias);
			}
			if (mainProgram.uniforms.ssaoSamples) {
				gl.uniform1i(mainProgram.uniforms.ssaoSamples, ssaoSamples);
			}
			if (mainProgram.uniforms.bloomEnabled) {
				uniformFloat(gl, mainProgram.uniforms.bloomEnabled, bloomEnabled ? 1 : 0);
			}
			if (mainProgram.uniforms.bloomThreshold) {
				uniformFloat(gl, mainProgram.uniforms.bloomThreshold, bloomThreshold);
			}
			if (mainProgram.uniforms.bloomIntensity) {
				uniformFloat(gl, mainProgram.uniforms.bloomIntensity, bloomIntensity);
			}
			if (mainProgram.uniforms.bloomRadius) {
				uniformFloat(gl, mainProgram.uniforms.bloomRadius, bloomRadius);
			}
			if (mainProgram.uniforms.renderLayer) {
				const mainRenderLayer =
					renderLayer === 4 ||
					renderLayer === 5 ||
					renderLayer === 6 ||
					renderLayer === 7
						? 0
						: renderLayer;
				gl.uniform1i(mainProgram.uniforms.renderLayer, mainRenderLayer);
			}

			if (mainProgram.uniforms.materialPalette) {
				gl.uniform4fv(
					mainProgram.uniforms.materialPalette,
					DEFAULT_PALETTE_VALUES,
				);
			}

			if (mainProgram.uniforms.materialProperties) {
				gl.uniform4fv(
					mainProgram.uniforms.materialProperties,
					DEFAULT_MATERIAL_PROPERTIES,
				);
			}

			if (mainProgram.uniforms.shadowLightViews) {
				gl.uniformMatrix4fv(mainProgram.uniforms.shadowLightViews, false, new Float32Array(shadowViews.flatMap(view => Array.from(view))));
			}
			if (mainProgram.uniforms.shadowViewCount) gl.uniform1i(mainProgram.uniforms.shadowViewCount, shadowViews.length);
			if (mainProgram.uniforms.shadowAtlasGrid) uniformFloat(gl, mainProgram.uniforms.shadowAtlasGrid, shadowAtlasGrid);
			if (mainProgram.uniforms.shadowMap) {
				gl.activeTexture(gl.TEXTURE0);
				gl.bindTexture(gl.TEXTURE_2D, activeShadowResources.texture);
				gl.uniform1i(mainProgram.uniforms.shadowMap, 0);
			}
			if (mainProgram.uniforms.shadowTexelSize) {
				uniformFloat(gl,
					mainProgram.uniforms.shadowTexelSize,
					1 / shadowTileSize,
				);
			}

			const drawMain = (buffers: MeshBuffers, modelMatrix: Mat4) => {
				if (mainProgram.uniforms.model) {
					gl.uniformMatrix4fv(mainProgram.uniforms.model, false, modelMatrix);
				}
				bindAttribute(gl, mainProgram.attributes.position, buffers.position, 3);
				bindAttribute(gl, mainProgram.attributes.normal, buffers.normal, 3);
				bindAttribute(gl, mainProgram.attributes.color, buffers.color, 4);
				bindAttribute(gl, mainProgram.attributes.material, buffers.material, 1);
				gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.indices);
				drawMeshBuffers(gl, buffers);
			};

			meshDrawCommands.forEach((mesh) => drawMain(mesh.buffers, mesh.model));

			if (renderDirectFinal) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);
				gl.enable(gl.DEPTH_TEST);
				return;
			}
			if (!sceneTarget) {
				return;
			}

			if (needsGBuffer && normalTarget && depthTarget) {
				gl.useProgram(normalProgram.program);
				gl.bindFramebuffer(gl.FRAMEBUFFER, normalTarget.framebuffer);
				gl.viewport(0, 0, postProcessWidth, postProcessHeight);
				gl.clearColor(0, 0, 0, 1);
				gl.clearDepth(1);
				gl.enable(gl.DEPTH_TEST);
				enableBackfaceCulling(gl);
				gl.depthMask(true);
				gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
				if (normalProgram.uniforms.projection) {
					gl.uniformMatrix4fv(
						normalProgram.uniforms.projection,
						false,
						projection,
					);
				}
				if (normalProgram.uniforms.view) {
					gl.uniformMatrix4fv(normalProgram.uniforms.view, false, view);
				}
				meshDrawCommands.forEach((mesh) => {
					if (normalProgram.uniforms.model) {
						gl.uniformMatrix4fv(normalProgram.uniforms.model, false, mesh.model);
					}
					bindAttribute(gl, normalProgram.attributes.position, mesh.buffers.position, 3);
					bindAttribute(gl, normalProgram.attributes.normal, mesh.buffers.normal, 3);
					gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.buffers.indices);
					drawMeshBuffers(gl, mesh.buffers);
				});

				gl.useProgram(depthProgram.program);
				gl.bindFramebuffer(gl.FRAMEBUFFER, depthTarget.framebuffer);
				gl.viewport(0, 0, postProcessWidth, postProcessHeight);
				gl.clearColor(1, 1, 1, 1);
				gl.clearDepth(1);
				gl.enable(gl.DEPTH_TEST);
				enableBackfaceCulling(gl);
				gl.depthMask(true);
				gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
				if (depthProgram.uniforms.projection) {
					gl.uniformMatrix4fv(
						depthProgram.uniforms.projection,
						false,
						projection,
					);
				}
				if (depthProgram.uniforms.view) {
					gl.uniformMatrix4fv(depthProgram.uniforms.view, false, view);
				}
				meshDrawCommands.forEach((mesh) => {
					if (depthProgram.uniforms.model) {
						gl.uniformMatrix4fv(depthProgram.uniforms.model, false, mesh.model);
					}
					bindAttribute(gl, depthProgram.attributes.position, mesh.buffers.position, 3);
					gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.buffers.indices);
					drawMeshBuffers(gl, mesh.buffers);
				});
				}

			if (
				activeSsao &&
				needsGBuffer &&
				normalTarget &&
				depthTarget &&
				ssaoTarget
			) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, ssaoTarget.framebuffer);
				gl.viewport(0, 0, postProcessWidth, postProcessHeight);
				gl.disable(gl.DEPTH_TEST);
				gl.clearColor(1, 1, 1, 1);
				gl.clear(gl.COLOR_BUFFER_BIT);
				gl.useProgram(ssaoProgram.program);
				gl.activeTexture(gl.TEXTURE1);
				gl.bindTexture(gl.TEXTURE_2D, normalTarget.texture);
				if (ssaoProgram.uniforms.normalTexture) {
					gl.uniform1i(ssaoProgram.uniforms.normalTexture, 1);
				}
				gl.activeTexture(gl.TEXTURE2);
				gl.bindTexture(gl.TEXTURE_2D, depthTarget.texture);
				if (ssaoProgram.uniforms.depthTexture) {
					gl.uniform1i(ssaoProgram.uniforms.depthTexture, 2);
				}
				if (ssaoProgram.uniforms.texel) {
					gl.uniform2f(
						ssaoProgram.uniforms.texel,
						1 / postProcessWidth,
						1 / postProcessHeight,
					);
				}
				if (ssaoProgram.uniforms.radius) {
					uniformFloat(gl, ssaoProgram.uniforms.radius, ssaoRadius);
				}
				if (ssaoProgram.uniforms.intensity) {
					uniformFloat(gl, ssaoProgram.uniforms.intensity, ssaoIntensity);
				}
				if (ssaoProgram.uniforms.bias) {
					uniformFloat(gl, ssaoProgram.uniforms.bias, ssaoBias);
				}
				if (ssaoProgram.uniforms.samples) {
					uniformFloat(gl, ssaoProgram.uniforms.samples, ssaoSamples);
				}
				if (ssaoProgram.uniforms.projection) {
					gl.uniformMatrix4fv(
						ssaoProgram.uniforms.projection,
						false,
						projection,
					);
				}
				if (ssaoProgram.uniforms.inverseProjection) {
					gl.uniformMatrix4fv(
						ssaoProgram.uniforms.inverseProjection,
						false,
						inverseProjection,
					);
				}
				drawFullscreen(
					gl,
					ssaoProgram.program,
					ssaoProgram.attributes.position,
				);
			}

			let finalBloomTexture: WebGLTexture | null = null;
			if (activeBloom && bloomA && bloomB && bloomC) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.framebuffer);
				gl.viewport(0, 0, bloomWidth, bloomHeight);
				gl.disable(gl.DEPTH_TEST);
				gl.clearColor(0, 0, 0, 1);
				gl.clear(gl.COLOR_BUFFER_BIT);
				gl.useProgram(bloomExtractProgram.program);
				gl.activeTexture(gl.TEXTURE2);
				gl.bindTexture(gl.TEXTURE_2D, sceneTarget.texture);
				if (bloomExtractProgram.uniforms.scene) {
					gl.uniform1i(bloomExtractProgram.uniforms.scene, 2);
				}
				if (bloomExtractProgram.uniforms.threshold) {
					uniformFloat(gl, bloomExtractProgram.uniforms.threshold, bloomThreshold);
				}
				drawFullscreen(
					gl,
					bloomExtractProgram.program,
					bloomExtractProgram.attributes.position,
				);

				gl.activeTexture(gl.TEXTURE3);
				gl.bindTexture(gl.TEXTURE_2D, bloomA.texture);
				gl.useProgram(bloomBlurProgram.program);
				if (bloomBlurProgram.uniforms.bloom) {
					gl.uniform1i(bloomBlurProgram.uniforms.bloom, 3);
				}
				if (bloomBlurProgram.uniforms.texel) {
					gl.uniform2f(
						bloomBlurProgram.uniforms.texel,
						1 / bloomWidth,
						1 / bloomHeight,
					);
				}
				if (bloomBlurProgram.uniforms.radius) {
					uniformFloat(gl, bloomBlurProgram.uniforms.radius, bloomRadius);
				}
				if (bloomBlurProgram.uniforms.direction) {
					gl.bindFramebuffer(gl.FRAMEBUFFER, bloomB.framebuffer);
					gl.viewport(0, 0, bloomWidth, bloomHeight);
					gl.uniform2f(bloomBlurProgram.uniforms.direction, 1, 0);
					drawFullscreen(
						gl,
						bloomBlurProgram.program,
						bloomBlurProgram.attributes.position,
					);

					gl.bindFramebuffer(gl.FRAMEBUFFER, bloomC.framebuffer);
					gl.viewport(0, 0, bloomWidth, bloomHeight);
					gl.bindTexture(gl.TEXTURE_2D, bloomB.texture);
					gl.uniform2f(bloomBlurProgram.uniforms.direction, 0, 1);
					drawFullscreen(
						gl,
						bloomBlurProgram.program,
						bloomBlurProgram.attributes.position,
					);
				}
				finalBloomTexture = bloomC.texture;
			}

			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, scaledWidth, scaledHeight);
			gl.disable(gl.DEPTH_TEST);
			gl.clearColor(clear[0], clear[1], clear[2], clear[3]);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(composeProgram.program);

			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, sceneTarget.texture);
			if (composeProgram.uniforms.scene) {
				gl.uniform1i(composeProgram.uniforms.scene, 0);
			}

			const normalTexture = normalTarget
				? normalTarget.texture
				: sceneTarget.texture;
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, normalTexture);
			if (composeProgram.uniforms.normalTexture) {
				gl.uniform1i(composeProgram.uniforms.normalTexture, 1);
			}

			const depthTexture = depthTarget
				? depthTarget.texture
				: sceneTarget.texture;
			gl.activeTexture(gl.TEXTURE2);
			gl.bindTexture(gl.TEXTURE_2D, depthTexture);
			if (composeProgram.uniforms.depthTexture) {
				gl.uniform1i(composeProgram.uniforms.depthTexture, 2);
			}

			const ssaoTexture = ssaoTarget ? ssaoTarget.texture : sceneTarget.texture;
			gl.activeTexture(gl.TEXTURE3);
			gl.bindTexture(gl.TEXTURE_2D, ssaoTexture);
			if (composeProgram.uniforms.ssao) {
				gl.uniform1i(composeProgram.uniforms.ssao, 3);
			}

			gl.activeTexture(gl.TEXTURE4);
			gl.bindTexture(gl.TEXTURE_2D, finalBloomTexture || sceneTarget.texture);
			if (composeProgram.uniforms.bloom) {
				gl.uniform1i(composeProgram.uniforms.bloom, 4);
			}
			if (composeProgram.uniforms.ssaoEnabled) {
				uniformFloat(gl, composeProgram.uniforms.ssaoEnabled, activeSsao ? 1 : 0);
			}
			if (composeProgram.uniforms.ssaoIntensity) {
				uniformFloat(gl, composeProgram.uniforms.ssaoIntensity, ssaoIntensity);
			}
			if (composeProgram.uniforms.bloomEnabled) {
				uniformFloat(gl, composeProgram.uniforms.bloomEnabled, activeBloom ? 1 : 0);
			}
			if (composeProgram.uniforms.bloomIntensity) {
				uniformFloat(gl, composeProgram.uniforms.bloomIntensity, bloomIntensity);
			}
			if (composeProgram.uniforms.renderLayer) {
				gl.uniform1i(composeProgram.uniforms.renderLayer, renderLayer);
			}
			drawFullscreen(
				gl,
				composeProgram.program,
				composeProgram.attributes.position,
			);
			gl.enable(gl.DEPTH_TEST);

			if (directCanvas) {
				return;
			}

			const target = request.targetCanvas;
			const sizeKey = `${scaledWidth}x${scaledHeight}::${width}x${height}`;
			if (runtime.layoutKey !== sizeKey) {
				target.width = scaledWidth;
				target.height = scaledHeight;
				target.style.width = `${width}px`;
				target.style.height = `${height}px`;
				runtime.layoutKey = sizeKey;
			}
			const context2D = runtime.context2D ?? target.getContext("2d");
			if (!context2D) return;
			runtime.context2D = context2D;
			context2D.clearRect(0, 0, scaledWidth, scaledHeight);
			context2D.drawImage(sharedCanvas, 0, 0, scaledWidth, scaledHeight);
		},
		[
			activateRenderCanvas,
			drawFullscreen,
			drawShadowPass,
			ensureColorTarget,
			ensurePrograms,
		],
	);

	const flushQueuedRenders = useCallback(() => {
		flushHandleRef.current = null;
		const dirtyCanvases = Array.from(dirtyCanvasSetRef.current);
		dirtyCanvasSetRef.current.clear();

		dirtyCanvases.forEach((targetCanvas) => {
			const runtime = canvasRuntimeMapRef.current.get(targetCanvas);
			if (!runtime || !runtime.dirty || !runtime.pendingRequest) return;
			const request = runtime.pendingRequest;
			runtime.pendingRequest = null;
			runtime.dirty = false;
			drawRequest(request, runtime);
		});
	}, [drawRequest]);

	const scheduleQueuedRender = useCallback(() => {
		if (flushHandleRef.current !== null || typeof window === "undefined")
			return;
		flushHandleRef.current = window.requestAnimationFrame(flushQueuedRenders);
	}, [flushQueuedRenders]);

	const render = useCallback(
		(request: GLRenderRequest) => {
			const target = request.targetCanvas;
			let runtime = canvasRuntimeMapRef.current.get(target);
			if (!runtime) {
				runtime = {
					context2D: null,
					layoutKey: "",
					pendingRequest: null,
					dirty: false,
					dynamicMeshBuffers: [],
				};
				canvasRuntimeMapRef.current.set(target, runtime);
			}

			runtime.pendingRequest = request;
			runtime.dirty = true;
			dirtyCanvasSetRef.current.add(target);

			if (request.immediate) {
				runtime.pendingRequest = null;
				runtime.dirty = false;
				dirtyCanvasSetRef.current.delete(target);
				drawRequest(request, runtime);
				return;
			}

			scheduleQueuedRender();
		},
		[drawRequest, scheduleQueuedRender],
	);

	const release = useCallback((targetCanvas: HTMLCanvasElement) => {
		dirtyCanvasSetRef.current.delete(targetCanvas);
		canvasRuntimeMapRef.current.delete(targetCanvas);
		contextStatesRef.current.delete(targetCanvas);
		if (activeCanvasRef.current === targetCanvas) {
			activeCanvasRef.current = null;
			glRef.current = null;
			resetGLResources(false);
		}
	}, [resetGLResources]);

	useEffect(
		() => () => {
			if (flushHandleRef.current !== null && typeof window !== "undefined") {
				window.cancelAnimationFrame(flushHandleRef.current);
			}

			flushHandleRef.current = null;
			dirtyCanvasSetRef.current.clear();
			canvasRuntimeMapRef.current.clear();
			contextStatesRef.current.clear();

			// Do not delete live GL objects here; React strict-mode teardown can race
			// with queued frames and trigger INVALID_OPERATION on deleted handles.
			sceneTargetRef.current = null;
			normalTargetRef.current = null;
			depthTargetRef.current = null;
			ssaoTargetRef.current = null;
			bloomARef.current = null;
			bloomBRef.current = null;
			bloomCRef.current = null;
			shadowResourcesRef.current = null;
			spareShadowResourcesRef.current = null;
			fullscreenQuadRef.current = null;
			mainProgramRef.current = null;
			shadowProgramRef.current = null;
			normalProgramRef.current = null;
			depthProgramRef.current = null;
			ssaoProgramRef.current = null;
			bloomExtractProgramRef.current = null;
			bloomBlurProgramRef.current = null;
			composeProgramRef.current = null;
			meshCacheRef.current = new WeakMap();
			glRef.current = null;
		},
		[],
	);

	const value = useMemo<GLContextValue>(
		() => ({
			isSupported: !!glRef.current,
			render,
			release,
		}),
		[release, render],
	);

	return (
		<Content
			{...rest}
			className={["oakd", "gl-context-provider", className]
				.filter(Boolean)
				.join(" ")}
			style={style}
		>
			<GLContext.Provider value={value}>{children}</GLContext.Provider>
		</Content>
	);
};

export {
	DEFAULT_FRAGMENT_SHADER as glDefaultFragmentShader,
	DEFAULT_VERTEX_SHADER as glDefaultVertexShader,
};

export default GLContextProvider;
