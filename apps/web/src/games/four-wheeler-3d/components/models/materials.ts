/**
 * Shared vehicle materials.
 *
 * Every ride in the world used to build its own set of eight or nine
 * materials, so a lot full of parked trucks meant hundreds of material
 * objects. Here each finish (chrome, rubber, glass, black plastic...) exists
 * exactly once for the whole game, and paint exists once per color and mud
 * level. All of them share a handful of shader programs.
 *
 * The finishes are tuned for the outdoor HDR environment (OutdoorEnvironment):
 * paint is a clearcoated physical material, chrome and alloy are real metals,
 * rubber and plastic are rough dielectrics, so the sky reflects the way it
 * does on a real machine. Metals keep a light base color so they still read
 * in the store viewer, which only has direct lights.
 */
import * as THREE from "three";
import { CAMO_COLORS, isCamoPaint } from "../../lib/armyCamo";

export type FinishKey =
  | "dark"
  | "frame"
  | "metal"
  | "chrome"
  | "alloy"
  | "rubber"
  | "glass"
  | "tint"
  | "lamp"
  | "lampOff"
  | "red"
  | "amber"
  | "seat"
  | "trim"
  | "mirror"
  // Real-car finishes (realBody.ts bodies): piano-black trim, the hairline
  // of a panel gap, cabin plastics, the headliner, and a clear lamp cover.
  | "gloss"
  | "gap"
  | "cabin"
  | "headliner"
  | "lens"
  // Painted-on graphics (the monster truck's flames): outer and core color.
  | "flame"
  | "flameCore"
  // Inside a camper: cabinet wood and upholstery.
  | "wood"
  | "cushion"
  // Bright daylight seen through a window of an indoor room.
  | "sky";

let finishes: Record<FinishKey, THREE.Material> | null = null;

function makeFinishes(): Record<FinishKey, THREE.Material> {
  const lens = (color: string, emissive: string, intensity: number) =>
    new THREE.MeshPhysicalMaterial({
      color,
      emissive,
      emissiveIntensity: intensity,
      roughness: 0.08,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
    });
  return {
    // Textured black plastic: grilles, fender flares, bumpers, dash.
    dark: new THREE.MeshStandardMaterial({
      color: "#1d2124",
      roughness: 0.62,
      metalness: 0.05,
    }),
    // Powder-coated chassis steel: frames, racks, roll cages.
    frame: new THREE.MeshStandardMaterial({
      color: "#24292c",
      roughness: 0.42,
      metalness: 0.55,
    }),
    // Bare and brushed steel: axles, shocks, steps, tanks.
    metal: new THREE.MeshStandardMaterial({
      color: "#b4babd",
      roughness: 0.34,
      metalness: 0.75,
    }),
    // Mirror-bright chrome: bumpers, grille bars, exhaust tips.
    chrome: new THREE.MeshStandardMaterial({
      color: "#e8ecee",
      roughness: 0.12,
      metalness: 0.92,
    }),
    // Painted wheel alloy: a softer silver than chrome.
    alloy: new THREE.MeshStandardMaterial({
      color: "#c3c8cb",
      roughness: 0.3,
      metalness: 0.7,
      side: THREE.DoubleSide,
      shadowSide: THREE.BackSide,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: "#1f2121",
      roughness: 0.9,
      metalness: 0,
    }),
    // Glass: dark, glossy and a little see-through, without a transmission pass.
    glass: new THREE.MeshPhysicalMaterial({
      color: "#1d2c33",
      roughness: 0.04,
      metalness: 0.1,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
    tint: new THREE.MeshPhysicalMaterial({
      color: "#05090b",
      roughness: 0.04,
      metalness: 0.2,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    }),
    lamp: lens("#fff6dc", "#ffe6ae", 1.6),
    lampOff: lens("#e9eef0", "#fff2cf", 0.12),
    red: lens("#b3140f", "#ff1a0d", 0.35),
    amber: lens("#ff9a1a", "#ff7a00", 0.35),
    // Vinyl seats: soft, a touch of sheen.
    seat: new THREE.MeshStandardMaterial({
      color: "#2c2e2d",
      roughness: 0.68,
      metalness: 0,
    }),
    // White trim and decals.
    trim: new THREE.MeshPhysicalMaterial({
      color: "#eeece4",
      roughness: 0.35,
      clearcoat: 0.6,
    }),
    // Mirror glass.
    mirror: new THREE.MeshStandardMaterial({
      color: "#cdd6da",
      roughness: 0.05,
      metalness: 1,
    }),
    wood: new THREE.MeshStandardMaterial({ color: "#8f6b47", roughness: 0.6 }),
    sky: new THREE.MeshBasicMaterial({ color: "#cfe6f7" }),
    cushion: new THREE.MeshStandardMaterial({ color: "#5d6f80", roughness: 0.95 }),
    // Hand-painted flames, clearcoated like the paint under them.
    flame: new THREE.MeshPhysicalMaterial({ color: "#f2551a", roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }),
    flameCore: new THREE.MeshPhysicalMaterial({ color: "#ffd23a", roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }),
    // Piano-black trim: B-pillar appliques, mirror caps, window surrounds.
    gloss: new THREE.MeshPhysicalMaterial({
      color: "#0a0c0e",
      roughness: 0.18,
      metalness: 0.1,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
    }),
    // The shadowed slot of a panel gap: no shine at all.
    gap: new THREE.MeshStandardMaterial({
      color: "#07080a",
      roughness: 1,
      metalness: 0,
    }),
    // Grained dashboard and door-card plastic.
    cabin: new THREE.MeshStandardMaterial({
      color: "#2b2d2f",
      roughness: 0.78,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
    // Cloth headliner and pillar trim.
    headliner: new THREE.MeshStandardMaterial({
      color: "#a9a49a",
      roughness: 0.95,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
    // Clear polycarbonate lamp cover: the reflector shows through it.
    lens: new THREE.MeshPhysicalMaterial({
      color: "#eef4f7",
      roughness: 0.02,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  };
}

/** One of the shared finishes. Never dispose it: every ride uses the same one. */
export function finish(key: FinishKey): THREE.Material {
  if (!finishes) finishes = makeFinishes();
  return finishes[key];
}

/** The headlight lens, lit or dark. */
export function lampFinish(lit: boolean): THREE.Material {
  return finish(lit ? "lamp" : "lampOff");
}

// Plain colored finishes (farm machine accents and the like), one per color.
const solidCache = new Map<string, THREE.MeshPhysicalMaterial>();
export function solidFinish(color: string): THREE.Material {
  let m = solidCache.get(color);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.4,
      metalness: 0.1,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
    });
    solidCache.set(color, m);
  }
  return m;
}

/**
 * The ride the player is in (or hosing down) right now, as a box in world
 * space. Paint and tires inside the box read live mud, soap foam and wet
 * shine from here every frame instead of from their cached material, so the
 * mud can build up and wash off smoothly without rebuilding materials or
 * writing the big game store each frame. Everything outside the box (every
 * other parked ride) keeps its saved look. components/CarWash.tsx drives it.
 */
export const rideSurfaceUniforms = {
  uRideOn: { value: 0 },
  uRideInverse: { value: new THREE.Matrix4() },
  uRideHalf: { value: new THREE.Vector3(1, 1, 1) },
  uRideMud: { value: 0 },
  uRideTireMud: { value: 0 },
  uRideFoam: { value: 0 },
  uRideWet: { value: 0 },
  uRideTime: { value: 0 },
};

const rideMatrix = new THREE.Matrix4();
const rideCenter = new THREE.Vector3();
const rideScale = new THREE.Vector3(1, 1, 1);
export type RideSurface = {
  /** Live mud 0..1 (tires show it first, see tireMudLevel in lib/mud.ts). */
  mud: number;
  /**
   * 0..1 tire coat. Defaults to the body level times 2.5 (tires load up
   * first); after a pit the tires sling theirs off (lib/stuck.ts).
   */
  tireMud?: number;
  /** 0..1 soap foam covering the ride. */
  foam: number;
  /** 0..1 wet shine and running drips. */
  wet: number;
};
/**
 * Point the live mud box at a ride: its body position and rotation, the box
 * half size, and a vertical offset of the box center from the body.
 */
export function setRideSurface(
  position: THREE.Vector3,
  quaternion: THREE.Quaternion,
  half: THREE.Vector3,
  centerY: number,
  look: RideSurface,
  time: number,
) {
  const u = rideSurfaceUniforms;
  rideCenter.set(0, centerY, 0).applyQuaternion(quaternion).add(position);
  rideMatrix.compose(rideCenter, quaternion, rideScale);
  u.uRideInverse.value.copy(rideMatrix).invert();
  u.uRideHalf.value.copy(half);
  u.uRideMud.value = Math.min(1, Math.max(0, look.mud || 0));
  u.uRideTireMud.value = Math.min(
    1,
    Math.max(0, look.tireMud ?? (look.mud || 0) * 2.5),
  );
  u.uRideFoam.value = Math.min(1, Math.max(0, look.foam || 0));
  u.uRideWet.value = Math.min(1, Math.max(0, look.wet || 0));
  u.uRideTime.value = time;
  u.uRideOn.value = 1;
}
/** No live ride (on foot, in a boat, paused out of a ride). */
export function clearRideSurface() {
  rideSurfaceUniforms.uRideOn.value = 0;
}

const RIDE_VERTEX_HEAD = `
varying vec3 vRideWorld;`;
const RIDE_VERTEX_BODY = `
#ifdef USE_INSTANCING
vRideWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
vRideWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif`;
const RIDE_FRAGMENT_HEAD = `
uniform float uRideOn;
uniform mat4 uRideInverse;
uniform vec3 uRideHalf;
uniform float uRideMud;
uniform float uRideTireMud;
uniform float uRideFoam;
uniform float uRideWet;
uniform float uRideTime;
varying vec3 vRideWorld;
float mudHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float mudNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(mudHash(i), mudHash(i + vec3(1, 0, 0)), f.x),
        mix(mudHash(i + vec3(0, 1, 0)), mudHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(mudHash(i + vec3(0, 0, 1)), mudHash(i + vec3(1, 0, 1)), f.x),
        mix(mudHash(i + vec3(0, 1, 1)), mudHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float rideInside() {
  vec3 local = (uRideInverse * vec4(vRideWorld, 1.0)).xyz;
  vec3 over = step(uRideHalf, abs(local));
  return uRideOn * (1.0 - max(over.x, max(over.y, over.z)));
}
float mudMask = 0.0;
float foamMask = 0.0;
float wetLevel = 0.0;
float dropMask = 0.0;
vec3 foamGlow = vec3(0.0);`;
/** Foam, wet darkening and droplet beads, shared by paint and tires. */
const RIDE_WASH_COLOR = `
  float foamN = mudNoise(vMudPos * 14.0 + vec3(0.0, uRideTime * 0.15, 0.0));
  // Foam sits thickest low on the ride and rinses off the top first.
  foamMask = smoothstep(0.25, 0.45, rideFoam * 1.35 + vDirt * 0.25 - 0.2 + (foamN - 0.5) * 0.5);
  wetLevel = rideWet;
  float bead = mudNoise(vMudPos * 55.0 + vec3(0.0, uRideTime * 0.6, 0.0));
  float streak = mudNoise(vec3(vMudPos.x * 40.0, vMudPos.y * 2.5 + uRideTime * 1.4, vMudPos.z * 40.0));
  dropMask = wetLevel * max(smoothstep(0.8, 0.88, bead), smoothstep(0.86, 0.93, streak) * 0.8);
  diffuseColor.rgb *= 1.0 - 0.2 * wetLevel;
  // Car-wash "triple foam": a thin bubbly coat, mostly white with soft
  // pink and blue swirls, and tiny bubble cells catching the light.
  vec3 foamColor = vec3(0.96, 0.96, 0.98);
  foamColor = mix(foamColor, vec3(0.98, 0.76, 0.86), smoothstep(0.5, 0.7, mudNoise(vMudPos * 2.6 + 11.0)));
  foamColor = mix(foamColor, vec3(0.72, 0.84, 0.99), smoothstep(0.52, 0.72, mudNoise(vMudPos * 2.6 + 37.0)));
  float bubbles = mudNoise(vMudPos * 95.0) * 0.6 + mudNoise(vMudPos * 210.0) * 0.4;
  foamColor *= 0.82 + 0.18 * smoothstep(0.3, 0.65, bubbles);
  diffuseColor.rgb = mix(diffuseColor.rgb, foamColor * (0.92 + foamN * 0.08), foamMask);
  // Foam scatters light, so it stays bright white even in the shady bay.
  foamGlow = foamColor * foamMask * 0.35;`;
const RIDE_ROUGHNESS = `
roughnessFactor = mix(roughnessFactor, 0.95, mudMask * (1.0 - 0.5 * wetLevel));
roughnessFactor *= 1.0 - 0.7 * wetLevel;
roughnessFactor = mix(roughnessFactor, 0.03, dropMask);
roughnessFactor = mix(roughnessFactor, 0.45, foamMask);`;

/**
 * The mud splatter, added to the stock physical shader.
 *
 * Paint geometry carries a `dirt` attribute that is 1 along the rocker panels
 * and fenders and 0 up on the roof (see `addDirtAttribute`). Splatter shows
 * where that weight, plus a lumpy noise, beats how clean the ride is: light
 * mud stays low, and only a heavy coat (above about 0.55) throws specks and
 * a brown film up onto the doors, hood and roof. Mud also kills the
 * clearcoat shine where it lands. Geometry without the attribute reads 0 and
 * stays clean. The live ride box (rideSurfaceUniforms) overrides the cached
 * mud level and adds soap foam and a wet shine.
 */
const MUD_COLOR = new THREE.Color("#5a4630");
const CAMO_UNIFORM_COLORS = CAMO_COLORS.map((c) => new THREE.Color(c));
function addMud(material: THREE.MeshPhysicalMaterial, mud: number) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMud = { value: mud };
    shader.uniforms.uMudColor = { value: MUD_COLOR };
    CAMO_UNIFORM_COLORS.forEach((color, i) => {
      shader.uniforms[`uCamo${i}`] = { value: color };
    });
    Object.assign(shader.uniforms, rideSurfaceUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nattribute float dirt;\nvarying float vDirt;\nvarying vec3 vMudPos;\nvarying vec3 vCamoPos;${RIDE_VERTEX_HEAD}`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\nvDirt = dirt;\nvMudPos = position;\n// Camo blobs in meters: some ride bodies are built 1 unit long and scaled up.\nvCamoPos = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));${RIDE_VERTEX_BODY}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uMud;
uniform vec3 uMudColor;
uniform vec3 uCamo0;
uniform vec3 uCamo1;
uniform vec3 uCamo2;
uniform vec3 uCamo3;
varying float vDirt;
varying vec3 vMudPos;
varying vec3 vCamoPos;${RIDE_FRAGMENT_HEAD}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  float inRide = rideInside();
  float level = mix(uMud, uRideMud, inRide);
  float rideFoam = uRideFoam * inRide;
  float rideWet = uRideWet * inRide;
  float n = mudNoise(vMudPos * 9.0) * 0.65 + mudNoise(vMudPos * 23.0) * 0.35;
  // A heavy coat climbs past the fenders and flecks the upper panels.
  float heavy = smoothstep(0.55, 1.0, level);
  float reach = vDirt * (0.35 + level * 0.9) + heavy * 0.18 + (n - 0.5) * 0.55;
  mudMask = smoothstep(0.55, 0.62, reach) * step(0.001, level);
  float fleck = smoothstep(0.74, 0.8, mudNoise(vMudPos * 31.0 + 7.0)) * heavy;
  mudMask = max(mudMask, fleck * 0.85);
#ifdef CAMO
  {
    // Woodland camo (lib/armyCamo.ts): big soft blobs of green, brown and
    // black over tan, laid out in the ride's own space so it moves with it.
    vec3 q = vCamoPos * 0.55;
    float c1 = mudNoise(q + 3.1) * 0.6 + mudNoise(q * 2.3 + 9.7) * 0.4;
    float c2 = mudNoise(q * 1.3 + 21.0) * 0.6 + mudNoise(q * 3.1 + 5.0) * 0.4;
    float c3 = mudNoise(q * 1.7 + 41.0) * 0.65 + mudNoise(q * 3.7 + 13.0) * 0.35;
    vec3 camo = uCamo0;
    camo = mix(camo, uCamo1, smoothstep(0.42, 0.47, c1));
    camo = mix(camo, uCamo2, smoothstep(0.55, 0.6, c2));
    camo = mix(camo, uCamo3, smoothstep(0.62, 0.66, c3));
    diffuseColor.rgb = camo;
  }
#endif
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.85 + uMudColor * 0.12, level * 0.6);
  // Wet mud is darker and glossier than dry mud.
  vec3 mudTone = uMudColor * (0.8 + n * 0.4) * (1.0 - 0.3 * rideWet);
  diffuseColor.rgb = mix(diffuseColor.rgb, mudTone, mudMask * 0.92);
${RIDE_WASH_COLOR}
}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>${RIDE_ROUGHNESS}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += foamGlow;",
      )
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
material.clearcoat *= (1.0 - mudMask) * (1.0 - foamMask);
material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.01, wetLevel);`,
      );
  };
  material.customProgramCacheKey = () =>
    material.defines?.CAMO !== undefined
      ? "vehicle-paint-mud-ride-camo"
      : "vehicle-paint-mud-ride";
}

/**
 * Tire rubber for one saved mud level, with the same live ride box: the
 * player's own tires load up with mud first and fastest (lib/mud.ts
 * tireMudLevel), get foamed and come out glossy black from the wash.
 */
const TIRE_RUBBER = new THREE.Color("#1f2121");
const tireCache: THREE.MeshStandardMaterial[] = [];
export function tireMudFinish(mud: number): THREE.Material {
  const level = Math.round(Math.min(1, Math.max(0, mud || 0)) * 4);
  let m = tireCache[level];
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: TIRE_RUBBER,
      roughness: 0.9,
      metalness: 0,
    });
    const saved = level / 4;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTireMud = { value: saved };
      shader.uniforms.uMudColor = { value: MUD_COLOR };
      Object.assign(shader.uniforms, rideSurfaceUniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>\nvarying vec3 vMudPos;${RIDE_VERTEX_HEAD}`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>\nvMudPos = position;${RIDE_VERTEX_BODY}`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform float uTireMud;
uniform vec3 uMudColor;
varying vec3 vMudPos;
const float vDirt = 1.0;${RIDE_FRAGMENT_HEAD}`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
{
  float inRide = rideInside();
  float level = mix(uTireMud, uRideTireMud, inRide);
  float rideFoam = uRideFoam * inRide * 0.6;
  float rideWet = uRideWet * inRide;
  float n = mudNoise(vMudPos * 18.0) * 0.6 + mudNoise(vMudPos * 47.0) * 0.4;
  mudMask = smoothstep(0.45, 0.55, level * 1.15 + (n - 0.5) * 0.6) * step(0.001, level);
  vec3 mudTone = uMudColor * (0.75 + n * 0.4) * (1.0 - 0.3 * rideWet);
  // Even a little mud dulls the whole tire to a dusty brown-grey first.
  diffuseColor.rgb = mix(diffuseColor.rgb, uMudColor * 0.55, min(level, 0.4) * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, mudTone, mudMask * 0.95);
${RIDE_WASH_COLOR}
}`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>${RIDE_ROUGHNESS}`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\ntotalEmissiveRadiance += foamGlow;",
        );
    };
    m.customProgramCacheKey = () => "vehicle-tire-mud-ride";
    tireCache[level] = m;
  }
  return m;
}

/** Mud comes in six steps, so the cache stays small. */
export function mudStep(mud: number): number {
  return Math.round(Math.min(1, Math.max(0, mud || 0)) * 5) / 5;
}

const paintCache = new Map<string, THREE.MeshPhysicalMaterial>();
/**
 * Clearcoated car paint for one color and mud level, shared by every ride that
 * wears it. Worn paint arrives already faded (lib/condition.ts wornPaint),
 * so a worn ride just asks for its faded color.
 */
export function paintFinish(color: string, mud = 0): THREE.Material {
  const step = mudStep(mud);
  const key = `${color}|${step}`;
  let m = paintCache.get(key);
  if (!m) {
    const camo = isCamoPaint(color);
    m = new THREE.MeshPhysicalMaterial(
      camo
        ? // Flat military paint: matte, no flake, barely any clearcoat.
          {
            color,
            metalness: 0.08,
            roughness: 0.78,
            clearcoat: 0.12,
            clearcoatRoughness: 0.6,
          }
        : {
            color,
            // A metallic-flake look: some metalness under a glassy clearcoat.
            metalness: 0.32,
            roughness: 0.38,
            clearcoat: 1,
            clearcoatRoughness: 0.06,
          },
    );
    if (camo) m.defines = { ...(m.defines ?? {}), CAMO: "" };
    addMud(m, step);
    // Paint colors are bounded (palette, type defaults and 20 wear steps), but
    // keep the map from growing without end if a kid repaints all day.
    if (paintCache.size > 240) {
      const oldest = paintCache.keys().next().value;
      if (oldest !== undefined) paintCache.delete(oldest);
    }
    paintCache.set(key, m);
  }
  return m;
}

/**
 * Weight the mud splatter toward the bottom of a paint geometry: full along
 * the lowest `reach` of its height, fading to nothing above that.
 */
export function addDirtAttribute(
  geometry: THREE.BufferGeometry,
  reach = 0.5,
): THREE.BufferGeometry {
  const position = geometry.getAttribute("position");
  if (!position) return geometry;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const span = Math.max(1e-6, (box.max.y - box.min.y) * reach);
  const dirt = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const t = (position.getY(i) - box.min.y) / span;
    dirt[i] = Math.max(0, Math.min(1, 1 - t));
  }
  geometry.setAttribute("dirt", new THREE.BufferAttribute(dirt, 1));
  return geometry;
}
