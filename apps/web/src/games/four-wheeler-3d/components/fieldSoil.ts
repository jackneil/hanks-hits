"use client";

/**
 * Realistic soil for the farm fields, Farming Simulator style.
 *
 * Fields.tsx keeps a tiny texture with one pixel per 4 m field cell. Its
 * colour says what the cell looks like and its alpha says how it was worked
 * (see FIELD_SOIL_ALPHA). This material turns those flat squares into soil:
 *
 *   - the brown_mud_03 photo soil grain, at real scale, under every cell
 *   - plowed ground: deep, dark, regular furrows
 *   - cultivated ground: finer, shallower furrows
 *   - planted rows: neat ridges the crop sits on
 *   - stubble and harvested ground: pale straw streaks over dry soil
 *   - cell edges frayed by noise, so worked strips do not look like tiles
 *
 * Visual only: no field data, no gameplay. One extra texture lookup per pixel,
 * and only on owned fields.
 */

import * as THREE from "three";

/** How each kind of worked ground is tagged in the field texture's alpha. */
export const FIELD_SOIL_ALPHA = {
  stubble: 255,
  cultivated: 200,
  plowed: 150,
  planted: 100,
} as const;

let soilTexture: THREE.Texture | null = null;

function soil(): THREE.Texture {
  if (soilTexture) return soilTexture;
  const texture = new THREE.TextureLoader().load(
    "/games/four-wheeler-3d/assets/brown_mud_03/brown_mud_03_diff_1k.jpg",
  );
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  soilTexture = texture;
  return texture;
}

const SOIL_COMMON = /* glsl */ `
uniform sampler2D uSoil;
uniform vec2 uFieldSize;
uniform vec2 uCells;
float fHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float fNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x),
    mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`;

const SOIL_MAP = /* glsl */ `
  vec2 meters = vMapUv * uFieldSize;
  // Fray the cell edges by up to a third of a cell.
  vec2 jitter = vec2(fNoise(meters * 0.9), fNoise(meters * 0.9 + 31.0)) - 0.5;
  vec4 cell = texture2D(map, vMapUv + jitter * 0.35 / uCells);
  float worked = cell.a;
  vec3 grain = texture2D(uSoil, meters / 2.5).rgb;
  float grainLum = dot(grain, vec3(0.2126, 0.7152, 0.0722)) / 0.076;
  vec3 ground = cell.rgb * mix(1.0, clamp(grainLum, 0.4, 1.8), 0.75);

  // Furrows run along the field's length; plows cut deep, cultivators shallow.
  // Alpha tags (0..1): planted 0.39, plowed 0.59, cultivated 0.78, stubble 1.
  float planted = 1.0 - smoothstep(0.45, 0.55, worked);
  float plowed = (1.0 - smoothstep(0.62, 0.72, worked)) * (1.0 - planted);
  float cultivated = (1.0 - smoothstep(0.85, 0.95, worked)) * (1.0 - plowed) * (1.0 - planted);
  float wobble = (fNoise(meters * vec2(0.3, 0.05)) - 0.5) * 0.25;
  float deep = sin((meters.x + wobble) * 6.2832 / 0.55);
  float fine = sin((meters.x + wobble) * 6.2832 / 0.28);
  float ridges = sin((meters.x + wobble) * 6.2832 / 0.75);
  float shade = 1.0
    + deep * 0.28 * plowed
    + fine * 0.14 * cultivated
    + ridges * 0.2 * planted;
  // Freshly turned soil is darker and damper in the bottom of a furrow.
  ground *= shade * mix(1.0, 0.85, plowed * step(deep, -0.3));

  // Stubble: thin pale straw stalks over the dry soil.
  float stubble = smoothstep(0.9, 0.98, worked);
  float stalks = smoothstep(0.82, 1.0, sin((meters.x + wobble * 2.0) * 6.2832 / 0.2))
    * step(0.35, fNoise(meters * vec2(1.5, 6.0)));
  ground = mix(ground, ground * vec3(1.45, 1.35, 1.0), stalks * stubble * 0.8);

  float fieldWet = plowed * 0.6 + planted * 0.3;
  diffuseColor.rgb *= ground;
`;

const SOIL_ROUGHNESS = /* glsl */ `
  float roughnessFactor = roughness;
  // Turned earth is moist, so it has a faint sheen; stubble is bone dry.
  roughnessFactor = mix(roughnessFactor, 0.78, fieldWet);
`;

/** The worked-soil material for one field's ground texture. */
export function makeFieldSoilMaterial(
  cellTexture: THREE.Texture,
  size: { width: number; depth: number },
  cells: { cols: number; rows: number },
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: cellTexture,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uSoil: { value: soil() },
      uFieldSize: { value: new THREE.Vector2(size.width, size.depth) },
      uCells: { value: new THREE.Vector2(cells.cols, cells.rows) },
    });
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${SOIL_COMMON}`)
      .replace("#include <map_fragment>", SOIL_MAP)
      .replace("#include <roughnessmap_fragment>", SOIL_ROUGHNESS);
  };
  material.customProgramCacheKey = () => "hanks-field-soil-v1";
  return material;
}
