"use client";

import * as THREE from "three";
import { isTouchDevice } from "./quality";
import { COW_PEN } from "../lib/landmarks";
import { SEED_GROUND_GLSL, seedGroundUniforms } from "./seedGround";
import { seasonUniforms } from "./seasonUniforms";

const snowUniform = { value: 0 };
/** The snow blanket level, shared with the trees' snowy needles. */
export const terrainSnowUniform = snowUniform;
/** 0 = fresh powder, 1 = packed-down old snow. */
const packUniform = { value: 0 };
/** 0 = dry day, 1 = soaked by rain: darker ground, glossier dirt, bigger puddles. */
const wetUniform = { value: 0 };
let material: THREE.MeshStandardMaterial | null = null;


/**
 * The ground shader, added on top of MeshStandardMaterial.
 *
 * Layers, bottom to top, all sampled in world meters so chunks never seam:
 *   meadow grass (photo texture, two scales blended by noise so it never
 *     tiles, lusher and drier patches, leaf litter showing on slopes)
 *   sand / rock / snow line from the vertex colours (lib/terrain.ts)
 *   the dirt trails, with ragged edges
 *   asphalt inside the hub
 *   wet mud pits: dark soaked soil, tyre-rutted photo mud, glossy, and
 *     standing puddles in the middle that mirror the sky
 *   rain wetness and the snow blanket over everything
 */
const TERRAIN_COMMON = /* glsl */ `
uniform float uSnow;
uniform float uPack;
uniform float uWet;
uniform float uDormant;
uniform float uRoadMud;
varying vec2 vRoadMix;
uniform sampler2D uForestMap;
uniform sampler2D uDirtMap;
uniform sampler2D uAsphaltMap;
uniform sampler2D uMudMap;
uniform sampler2D uDirtNormal;
uniform sampler2D uAsphaltNormal;
uniform sampler2D uMudNormal;
uniform sampler2D uMudRough;
varying vec2 vSurfaceBlend;
varying vec2 vGroundMix;
varying float vMudWet;
varying float vForest;
varying float vUpFacing;
${SEED_GROUND_GLSL}
float tHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float tNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
    mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`;

const TERRAIN_MAP = /* glsl */ `
  // vMapUv is world meters / 6, the same on every chunk.
  vec2 wpos = vMapUv * 6.0;
  float macroBig = tNoise(wpos * 0.012) * 0.6 + tNoise(wpos * 0.045 + 17.0) * 0.4;
  float clump = tNoise(wpos * 0.55 + 3.0);
  float edgeNoise = tNoise(wpos * 0.35 + 41.0);

  // Meadow grass. A 2.5 m photo tile, blended with a rotated, rescaled copy
  // of itself by a slow noise, so no repeat is ever visible from the seat.
  vec2 grassUv = vMapUv * 2.4;
  vec3 grassTex = texture2D(map, grassUv).rgb;
  #ifndef TERRAIN_LITE
  vec2 grassUv2 = mat2(0.8, -0.6, 0.6, 0.8) * grassUv * 0.71 + vec2(0.37, 0.61);
  vec3 grassTex2 = texture2D(map, grassUv2).rgb;
  float swap = smoothstep(0.3, 0.7, tNoise(wpos * 0.11 + 5.0));
  grassTex = mix(grassTex, grassTex2, swap);
  #endif
  float grassLum = dot(grassTex, vec3(0.2126, 0.7152, 0.0722));

  // Lush low ground is deep green; high, dry patches go olive and straw.
  float dryness = clamp(smoothstep(0.5, 0.82, macroBig) * 0.75 + vGroundMix.y * 0.35, 0.0, 1.0);
  vec3 lush = grassTex * vec3(0.82, 1.0, 0.72);
  vec3 straw = vec3(0.21, 0.16, 0.055) * (grassLum / 0.145);
  vec3 meadow = mix(lush, straw, dryness * 0.55);
  meadow *= mix(0.74, 1.0, clump);
  // Winter (and late fall): the grass dies back to whitish tan and lies flat.
  // Straw tan with darker brown matted patches and a little grey; only real
  // snow is white.
  vec3 deadGrass = vec3(0.2, 0.145, 0.075) * clamp(grassLum / 0.145, 0.65, 1.35) * mix(0.8, 1.12, clump);
  deadGrass = mix(deadGrass, vec3(0.105, 0.07, 0.038), smoothstep(0.5, 0.8, tNoise(wpos * 0.6 + 31.0)) * 0.65);
  deadGrass = mix(deadGrass, vec3(0.15, 0.14, 0.125), smoothstep(0.6, 0.9, tNoise(wpos * 1.7 + 53.0)) * 0.4);
  meadow = mix(meadow, deadGrass, uDormant * 0.88);

  // Leaf litter and bare earth show through on slopes and in worn patches,
  // first in the dark gaps between blades.
  vec3 litter = texture2D(uForestMap, vMapUv * 0.9).rgb * 0.8;
  float slopeBare = 1.0 - smoothstep(0.78, 0.93, vUpFacing);
  float wornPatch = smoothstep(0.66, 0.84, tNoise(wpos * 0.03 + 9.0));
  float bare = clamp((slopeBare * 0.9 + wornPatch * 0.7) * 1.4 - grassLum * 6.0, 0.0, 1.0);
  meadow = mix(meadow, litter, bare);
  // Forest floor: under the trees the grass gives way to brown leaf litter
  // and needles, patchy at the edge of the shade, solid near the trunks.
  float forestFloor = smoothstep(0.15 - uDormant * 0.1, 0.55 - uDormant * 0.15, vForest + (tNoise(wpos * 0.45 + 61.0) - 0.5) * 0.45);
  vec3 needles = litter * vec3(0.78, 0.7, 0.62) * mix(0.75, 1.05, clump);
  // Fallen leaves under the trees: rust, orange and brown, in drifts.
  // Two scattered layers of little oval leaves, each turned its own way.
  float leafCover = 0.0;
  vec3 leafCol = vec3(0.0);
  for (int layer = 0; layer < 2; layer++) {
    vec2 lp = wpos * (layer == 0 ? 6.0 : 8.5) + float(layer) * 17.3;
    vec2 lc = floor(lp);
    float ang = tHash(lc + 2.7) * 6.2832;
    vec2 lf = fract(lp) - 0.5 - (vec2(tHash(lc + 5.1), tHash(lc + 8.3)) - 0.5) * 0.35;
    lf = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * lf;
    float shape = 1.0 - smoothstep(0.2, 0.27, length(lf * vec2(1.0, 1.9)));
    shape *= step(0.25, tHash(lc + 11.0));
    vec3 c = mix(vec3(0.3, 0.09, 0.02), vec3(0.52, 0.27, 0.05), tHash(lc));
    c = mix(c, vec3(0.22, 0.14, 0.06), step(0.72, tHash(lc + 4.0)));
    leafCol = mix(leafCol, c, shape * (1.0 - leafCover * 0.5));
    leafCover = max(leafCover, shape);
  }
  float leafDrift = smoothstep(0.25, 0.55, tNoise(wpos * 0.8 + 77.0));
  needles = mix(needles, leafCol, uDormant * leafCover * mix(0.55, 1.0, leafDrift));
  // A few blown leaves out on the dead grass too.
  meadow = mix(meadow, leafCol, uDormant * leafCover * leafDrift * 0.3);
  meadow = mix(meadow, needles, forestFloor);

  // Beach sand, rock faces and the snow line keep their palette colour,
  // given grain by the dirt photo.
  vec3 dirtTex = texture2D(uDirtMap, vMapUv * 1.5).rgb;
  float dirtLum = dot(dirtTex, vec3(0.2126, 0.7152, 0.0722));
  vec3 other = vColor.rgb * clamp(mix(1.0, dirtLum / 0.076, 0.6), 0.7, 1.3);
  vec3 ground = mix(other, meadow, vGroundMix.x);

  // Dirt trails, with edges frayed by noise instead of a straight line.
  float trail = smoothstep(0.15, 0.85, vSurfaceBlend.x + (edgeNoise - 0.5) * 0.45);
  vec3 trailColor = dirtTex * mix(0.85, 1.1, clump);
  ground = mix(ground, trailColor, trail);

  // The cow pen: inside the fence it is a real cattle yard (packed dirt,
  // trampled grass hanging on along the rails, hoof-churned mud at the
  // gate), never the hub's asphalt apron, with a soft edge at the fence.
  vec2 penHalf = vec2(${COW_PEN.halfX.toFixed(2)}, ${COW_PEN.halfZ.toFixed(2)});
  vec2 penOffset = abs(wpos - vec2(${COW_PEN.x.toFixed(2)}, ${COW_PEN.z.toFixed(2)})) - penHalf;
  float penOutside = max(penOffset.x, penOffset.y) + (edgeNoise - 0.5) * 0.35;
  float pen = 1.0 - smoothstep(-0.25, 0.35, penOutside);
  float railGrass = smoothstep(-1.6, -0.2, penOutside);
  vec2 penGate = vec2(${COW_PEN.x.toFixed(2)}, ${(COW_PEN.z + COW_PEN.halfZ - 0.8).toFixed(2)});
  float penChurn = pen * (1.0 - smoothstep(1.2, 4.8, length(wpos - penGate) + (clump - 0.5) * 1.4));
  float terrainPaved = vSurfaceBlend.y * (1.0 - pen);
  vec3 asphaltColor = texture2D(uAsphaltMap, vMapUv * 0.75).rgb;
  // Concrete: pale grey, broom-finished, with a joint every 4.5 m.
  float concreteLum = dot(asphaltColor, vec3(0.3333));
  vec3 concreteColor = vec3(0.3, 0.295, 0.28) * mix(0.85, 1.08, concreteLum / 0.12) * mix(0.93, 1.04, tNoise(wpos * 3.0));
  float joint = smoothstep(0.965, 0.985, fract((wpos.x + wpos.y) / 4.5));
  concreteColor *= 1.0 - joint * 0.28;
  asphaltColor = mix(asphaltColor, concreteColor, clamp(vRoadMix.x, 0.0, 1.0));
  ground = mix(ground, asphaltColor, terrainPaved);
  float tuft = smoothstep(0.5, 0.8, tNoise(wpos * 1.3 + 11.0));
  vec3 packedDirt = dirtTex * vec3(0.92, 0.86, 0.78) * mix(0.78, 1.05, clump);
  vec3 penGround = mix(packedDirt, lush * 0.75, clamp(tuft * 0.55 + railGrass * 0.6, 0.0, 1.0));
  ground = mix(ground, penGround, pen);

  // Mud pits. vMudWet is 1 in the middle and fades out past the rim.
  float mudNoise = tNoise(wpos * 0.6 + 23.0) * 0.6 + edgeNoise * 0.4;
  float damp = smoothstep(0.12, 0.45, vMudWet + (mudNoise - 0.5) * 0.25);
  float mudMask = smoothstep(0.38, 0.55, vMudWet + (mudNoise - 0.5) * 0.35);
  mudMask = max(mudMask, smoothstep(0.25, 0.6, penChurn + (mudNoise - 0.5) * 0.3));
  damp = max(damp, pen * 0.35);
  vec4 mudSample = texture2D(uMudMap, vMapUv * 1.1);
  vec3 mudColor = mudSample.rgb * vec3(0.72, 0.95, 1.1);
  float mudRoughTex = texture2D(uMudRough, vMapUv * 1.1).r;
  // Standing water pools in the ruts (the darkest, lowest bits of the photo
  // mud) toward the middle of the pit, as broken puddles rather than a pond.
  float rutLow = clamp(1.0 - dot(mudSample.rgb, vec3(0.2126, 0.7152, 0.0722)) / 0.039, -0.6, 0.6);
  float puddle = smoothstep(0.6, 0.68,
    vMudWet * 0.55 + rutLow * 0.3 + (mudNoise - 0.5) * 0.45 + uWet * 0.15) * mudMask;
  ground *= mix(1.0, 0.62, damp * (1.0 - mudMask));
  ground = mix(ground, mudColor, mudMask);
  ground = mix(ground, vec3(0.035, 0.028, 0.018), puddle * 0.9);

  // After rain, every dirt road, trail and bare patch is mud for a whole day
  // (lib/weatherState.ts). Paved roads only get wet, with shallow puddles.
  float rainMud = uRoadMud * clamp(
    vRoadMix.y * smoothstep(0.25, 0.65, trail) + bare * 0.55 * (1.0 - terrainPaved),
    0.0, 1.0);
  rainMud *= smoothstep(0.2, 0.45, rainMud + (mudNoise - 0.5) * 0.3);
  float rainPuddle = smoothstep(0.6, 0.7, rutLow * 0.45 + mudNoise * 0.55 + 0.08) * rainMud;
  ground = mix(ground, mudColor * 0.9, rainMud * 0.92);
  ground = mix(ground, vec3(0.035, 0.028, 0.018), rainPuddle * 0.85);
  float paveWet = max(uWet, uRoadMud * 0.5) * terrainPaved;
  float pavePuddle = smoothstep(0.68, 0.76,
    tNoise(wpos * 0.35 + 5.0) * 0.7 + tNoise(wpos * 1.7 + 2.0) * 0.3) * paveWet
    * mix(1.0, 0.45, clamp(vRoadMix.x, 0.0, 1.0));
  ground *= 1.0 - paveWet * 0.22;
  ground = mix(ground, ground * 0.55, pavePuddle);

  // Rain darkens bare soil far more than grass.
  float soil = max(max(trail, mudMask), 1.0 - vGroundMix.x);
  ground *= 1.0 - uWet * mix(0.18, 0.4, soil);

  // Sown grass seed (lib/grassSeed.ts): raked dark soil speckled with seed,
  // then sparse bright sprouts, then patchy young grass, then the meadow.
  // Wobble where the texture is read, so a sown edge is ragged, not a ruler line.
  vec2 seedWobble = vec2(tNoise(wpos * 0.45 + 71.0), tNoise(wpos * 0.45 + 93.0)) - 0.5;
  vec4 seedGround = seedGroundAt(wpos + seedWobble * 3.0);
  float seedMask = smoothstep(0.3, 0.7, seedGround.r + (edgeNoise - 0.5) * 0.3);
  float seedG = seedGround.g;
  float sownSoil = 0.0;
  if (seedMask > 0.002) {
    vec3 loam = dirtTex * vec3(0.6, 0.52, 0.44) * mix(0.75, 1.05, clump);
    // Rake marks a hand span apart, wobbling a little.
    float rake = sin((wpos.x + wpos.y * 0.31 + tNoise(wpos * 0.8) * 0.6) * 21.0);
    loam *= 1.0 + rake * 0.08;
    // Pale seed specks: tiny, scattered at random, a soft speckle from afar
    // (fwidth fades each dot into its average before it can shimmer).
    vec2 sp = wpos * 34.0;
    vec2 spCell = floor(sp);
    vec2 spJit = vec2(tHash(spCell + 1.7), tHash(spCell + 8.3)) * 0.6 + 0.2;
    float spAA = clamp(fwidth(sp.x) + fwidth(sp.y), 0.0, 2.0);
    float speckDot = step(0.7, tHash(spCell)) * (1.0 - smoothstep(0.08, 0.18, length(fract(sp) - spJit)));
    float speck = mix(speckDot, 0.3 * 0.06, smoothstep(0.12, 0.45, spAA));
    loam = mix(loam, vec3(0.3, 0.25, 0.15), speck * 0.55 * (1.0 - smoothstep(0.25, 0.5, seedG)));
    // Sprouts: thin, very bright lime needles, a few at first, then many.
    vec2 bp = wpos * 26.0 + vec2(tNoise(wpos * 3.0), 0.0) * 0.6;
    vec2 bCell = floor(bp);
    float density = smoothstep(0.22, 0.9, seedG) * mix(0.55, 1.15, tNoise(wpos * 0.9 + 7.0));
    vec2 bJit = vec2(tHash(bCell + 4.1), tHash(bCell + 6.9)) * 0.5 + 0.25;
    float bladeDot = step(1.0 - density * 0.85, tHash(bCell + 3.1))
      * (1.0 - smoothstep(0.18, 0.34, length((fract(bp) - bJit) * vec2(2.2, 0.8))));
    float bpAA = clamp(fwidth(bp.x) + fwidth(bp.y), 0.0, 2.0);
    float blade = mix(bladeDot, density * 0.5, smoothstep(0.15, 0.6, bpAA));
    vec3 lime = vec3(0.2, 0.42, 0.03) * mix(0.8, 1.15, tHash(bCell + 9.7));
    vec3 young = mix(lime, lush, smoothstep(0.6, 1.0, seedG));
    vec3 sown = mix(loam, young, blade);
    // Filling in: soft patches of cover join up into a lawn.
    float cover = smoothstep(0.55, 1.0, seedG + (tNoise(wpos * 0.7 + 13.0) - 0.5) * 0.4);
    sown = mix(sown, mix(young, meadow, 0.5), cover * 0.85);
    float stillNew = 1.0 - smoothstep(0.93, 1.0, seedG);
    ground = mix(ground, sown, seedMask * stillNew);
    sownSoil = seedMask * stillNew * (1.0 - cover) * (1.0 - blade);
  }
  // Mowing stripes: back-and-forth passes lay the blades light, then dark.
  float mowLines = seedGround.b * vGroundMix.x * (1.0 - trail) * (1.0 - mudMask);
  ground *= mix(1.0, mix(0.7, 1.22, seedGround.a), mowLines);
  ground = mix(ground, ground * vec3(1.04, 1.02, 0.9), mowLines * 0.4);

  float terrainPuddle = max(max(puddle, rainPuddle), pavePuddle);
  float terrainMud = max(mudMask, rainMud);
  float terrainDamp = damp;
  float terrainTrail = max(trail, sownSoil);
  float terrainMudRough = mudRoughTex;
  diffuseColor.rgb *= ground;
`;

const TERRAIN_SNOW = /* glsl */ `
  // Packed snow covers a little more of the ground and goes dimmer and
  // bluer than the fresh powder that just fell on top of it.
  float snowCover = uSnow * smoothstep(0.55, 0.92, vUpFacing) * mix(0.85, 0.95, uPack);
  vec3 snowTint = mix(vec3(0.95, 0.96, 0.99), vec3(0.80, 0.85, 0.93), uPack);
  diffuseColor.rgb = mix(diffuseColor.rgb, snowTint, snowCover);
`;

const TERRAIN_ROUGHNESS = /* glsl */ `
  float roughnessFactor = roughness;
  roughnessFactor = mix(roughnessFactor, 0.88, terrainTrail);
  roughnessFactor = mix(roughnessFactor, 0.82, terrainDamp);
  roughnessFactor = mix(roughnessFactor, mix(0.32, 0.62, terrainMudRough), terrainMud);
  roughnessFactor *= 1.0 - max(uWet, uRoadMud * 0.4) * 0.35;
  roughnessFactor = mix(roughnessFactor, 0.06, terrainPuddle);
  roughnessFactor = mix(roughnessFactor, mix(0.75, 0.55, uPack), uSnow * 0.8);
`;

const TERRAIN_NORMAL = /* glsl */ `
  vec3 terrainNormal = texture2D(normalMap, vMapUv * 2.4).xyz;
  // Micro-relief: small humps, tussocks and dips (0.5 to 3 m) shade the
  // ground so it is never billiard-table flat. Visual only: heightAt and
  // the physics never see it.
  vec2 rp = vMapUv * 6.0;
  float e = 0.25;
  float h0 = tNoise(rp * 0.45) + tNoise(rp * 1.6 + 3.0) * 0.35;
  float hx = tNoise((rp + vec2(e, 0.0)) * 0.45) + tNoise((rp + vec2(e, 0.0)) * 1.6 + 3.0) * 0.35;
  float hz = tNoise((rp + vec2(0.0, e)) * 0.45) + tNoise((rp + vec2(0.0, e)) * 1.6 + 3.0) * 0.35;
  vec2 relief = vec2(hx - h0, hz - h0) / e * (1.0 - terrainPaved) * (1.0 - terrainPuddle);
  terrainNormal = mix(terrainNormal, texture2D(uDirtNormal, vMapUv * 1.5).xyz, terrainTrail);
  terrainNormal = mix(terrainNormal, texture2D(uAsphaltNormal, vMapUv * 0.75).xyz, terrainPaved);
  terrainNormal = mix(terrainNormal, texture2D(uMudNormal, vMapUv * 1.1).xyz, terrainMud);
  terrainNormal = terrainNormal * 2.0 - 1.0;
  terrainNormal.xy -= relief * 0.35;
  // Ruts stand out in the mud; a puddle is flat water.
  float bump = mix(1.0, 1.5, terrainMud) * (1.0 - terrainPuddle * 0.95);
  terrainNormal.xy *= normalScale * bump * (1.0 - uSnow * 0.7);
  normal = normalize(tbn * terrainNormal);
`;

/** World-aligned local PBR maps blend across the exact existing terrain surface. */
export function getTerrainMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  const loader = new THREE.TextureLoader();
  const load = (
    slug: string,
    channel: "diff" | "nor_gl" | "rough",
    anisotropy = 4,
  ) => {
    const texture = loader.load(
      `/games/four-wheeler-3d/assets/${slug}/${slug}_${channel}_1k.jpg`,
    );
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = anisotropy;
    if (channel === "diff") texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  };
  const grass = load("grass_004", "diff", 8);
  const grassNormal = load("grass_004", "nor_gl", 8);
  const forest = load("forest_ground_04", "diff");
  const dirt = load("brown_mud_03", "diff");
  const asphalt = load("aerial_asphalt_01", "diff");
  const mud = load("muddy_tracks", "diff");
  const dirtNormal = load("brown_mud_03", "nor_gl");
  const asphaltNormal = load("aerial_asphalt_01", "nor_gl");
  const mudNormal = load("muddy_tracks", "nor_gl");
  const mudRough = load("muddy_tracks", "rough");
  const lite = isTouchDevice();
  const built = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: grass,
    normalMap: grassNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.97,
  });
  if (lite) built.defines = { TERRAIN_LITE: "" };
  built.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uSnow: snowUniform,
      uPack: packUniform,
      uWet: wetUniform,
      uForestMap: { value: forest },
      uDirtMap: { value: dirt },
      uAsphaltMap: { value: asphalt },
      uMudMap: { value: mud },
      uDirtNormal: { value: dirtNormal },
      uAsphaltNormal: { value: asphaltNormal },
      uMudNormal: { value: mudNormal },
      uMudRough: { value: mudRough },
      ...seedGroundUniforms,
      ...seasonUniforms,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec2 surfaceBlend;
attribute vec2 groundMix;
attribute vec2 mudWet;
attribute vec2 roadMix;
varying vec2 vRoadMix;
varying vec2 vSurfaceBlend;
varying vec2 vGroundMix;
varying float vMudWet;
varying float vForest;
varying float vUpFacing;`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
vUpFacing = normalize(objectNormal).y;
vSurfaceBlend = surfaceBlend;
vGroundMix = groundMix;
vMudWet = mudWet.x;
vForest = mudWet.y;
vRoadMix = roadMix;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${TERRAIN_COMMON}`)
      .replace("#include <map_fragment>", TERRAIN_MAP)
      .replace("#include <color_fragment>", TERRAIN_SNOW)
      .replace("#include <roughnessmap_fragment>", TERRAIN_ROUGHNESS)
      .replace("#include <normal_fragment_maps>", TERRAIN_NORMAL);
  };
  built.customProgramCacheKey = () =>
    `hanks-terrain-pbr-v11${lite ? "-lite" : ""}`;
  material = built;
  return built;
}

export function setTerrainSnowLevel(level: number): void {
  snowUniform.value = Math.min(1, Math.max(0, level));
}

/** How compacted the blanket looks: 0 fresh powder, 1 packed and icy. */
export function setTerrainSnowPack(pack: number): void {
  packUniform.value = Math.min(1, Math.max(0, pack));
}

/** How rain-soaked the ground looks: 0 dry, 1 soaked. */
export function setTerrainWetness(wet: number): void {
  wetUniform.value = Math.min(1, Math.max(0, wet));
}
