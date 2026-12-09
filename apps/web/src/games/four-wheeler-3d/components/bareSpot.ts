"use client";

/**
 * The look of a bare dirt spot (a tire's bald patch or a pulled clump of
 * grass) as it grows back over two game days, the same way sown grass seed
 * does: bare soil, then thin lime sprouts, then patchy young grass, then it
 * melts back into the meadow.
 *
 * Each instance carries its growth (0..1) in `aGrowth`; the pattern is in
 * world meters so neighbouring spots never look stamped.
 */

import * as THREE from "three";

/** Shared by every drawn patch; up to `count` instances. */
export function bareSpotGeometry(count: number): THREE.CircleGeometry {
  const g = new THREE.CircleGeometry(1, 24);
  g.setAttribute(
    "aGrowth",
    new THREE.InstancedBufferAttribute(new Float32Array(count), 1),
  );
  return g;
}

export function bareSpotMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 1,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aGrowth;
varying float vGrowth;
varying vec2 vSpotWorld;
varying vec2 vSpotLocal;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vGrowth = aGrowth;
vSpotLocal = position.xy;
#ifdef USE_INSTANCING
vSpotWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;
#else
vSpotWorld = (modelMatrix * vec4(position, 1.0)).xz;
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying float vGrowth;
varying vec2 vSpotWorld;
varying vec2 vSpotLocal;
float bHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float bNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(bHash(i), bHash(i + vec2(1.0, 0.0)), u.x),
             mix(bHash(i + vec2(0.0, 1.0)), bHash(i + vec2(1.0, 1.0)), u.x), u.y);
}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
  vec2 w = vSpotWorld;
  float g = vGrowth;
  // Crumbly dark soil, lighter clods here and there.
  vec3 soil = mix(vec3(0.07, 0.045, 0.025), vec3(0.13, 0.09, 0.05), bNoise(w * 9.0));
  soil *= mix(0.8, 1.15, bNoise(w * 31.0));
  // Thin lime sprouts, a few at first, then many (fades into a haze far off).
  vec2 bp = w * 30.0;
  vec2 cell = floor(bp);
  float density = smoothstep(0.2, 0.9, g);
  float dotMask = step(1.0 - density * 0.85, bHash(cell + 3.1))
    * (1.0 - smoothstep(0.15, 0.32, length((fract(bp) - 0.5) * vec2(2.2, 0.8))));
  float aa = clamp(fwidth(bp.x) + fwidth(bp.y), 0.0, 2.0);
  float sprout = mix(dotMask, density * 0.5, smoothstep(0.15, 0.6, aa));
  vec3 lime = vec3(0.2, 0.42, 0.03) * mix(0.8, 1.15, bHash(cell + 9.7));
  vec3 young = mix(lime, vec3(0.1, 0.2, 0.035), smoothstep(0.6, 1.0, g));
  vec3 look = mix(soil, young, sprout);
  // Filling in: soft patches of cover join up.
  float cover = smoothstep(0.55, 1.0, g + (bNoise(w * 2.2 + 13.0) - 0.5) * 0.4);
  look = mix(look, vec3(0.1, 0.19, 0.035), cover * 0.85);
  diffuseColor.rgb = look;
  // A ragged edge, and the whole spot fades into the meadow as it finishes.
  float edge = length(vSpotLocal) + (bNoise(w * 3.0) - 0.5) * 0.35;
  diffuseColor.a = (1.0 - smoothstep(0.7, 1.0, edge)) * (1.0 - smoothstep(0.82, 1.0, g));`,
      );
  };
  m.customProgramCacheKey = () => "hanks-bare-spot-v1";
  return m;
}
