"use client";

/**
 * Real-looking crops for the farm fields, Farming Simulator style.
 *
 * Fields.tsx draws one instance per 4 m field cell, scaled up as the crop
 * grows and tinted with the crop's colour for its growth stage. Each instance
 * used to be a plain box; now it is a little patch of planted rows:
 *
 *   grain  (wheat, barley, oat, rice, canola, sorghum): ~110 thin stalks in
 *          drilled rows, each with a fat seed head, darker at the base and
 *          brighter at the head, so a ripe field reads as golden heads over
 *          shaded stems
 *   corn   (corn, sunflower): nine tall plants in rows, each a stalk with
 *          long arching leaves and a tassel or flower on top
 *   leafy  (soybeans, peas, beans, potatoes, sugar beet, spinach): rows of
 *          low rosettes of broad leaves
 *
 * Geometry is built once per kind and shared by every field (never disposed
 * per field). Visual only: no field data or gameplay changes.
 */

import * as THREE from "three";

import type { CropId } from "../lib/crops";
import { CELL } from "../lib/fields";

export type CropKind = "grain" | "corn" | "leafy";

export function cropKind(id: CropId | null | undefined): CropKind {
  if (id === "corn" || id === "sunflower") return "corn";
  if (
    id === "soybeans" ||
    id === "peas" ||
    id === "greenbeans" ||
    id === "potatoes" ||
    id === "sugarbeet" ||
    id === "spinach"
  )
    return "leafy";
  return "grain";
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Collects quads with a per-vertex shade (1 = full crop colour). */
class Builder {
  positions: number[] = [];
  colors: number[] = [];
  /** A quad from four corners, each with its own shade. */
  quad(corners: THREE.Vector3[], shades: number[]): void {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const c = corners[i];
      this.positions.push(c.x, c.y, c.z);
      const s = shades[i];
      this.colors.push(s, s, s);
    }
  }
  /** Two quads crossed at right angles: a stalk or head seen from anywhere. */
  crossed(
    base: THREE.Vector3,
    top: THREE.Vector3,
    width: number,
    yaw: number,
    shadeBase: number,
    shadeTop: number,
  ): void {
    for (const a of [yaw, yaw + Math.PI / 2]) {
      const dx = Math.cos(a) * width * 0.5;
      const dz = Math.sin(a) * width * 0.5;
      this.quad(
        [
          new THREE.Vector3(base.x - dx, base.y, base.z - dz),
          new THREE.Vector3(base.x + dx, base.y, base.z + dz),
          new THREE.Vector3(top.x + dx, top.y, top.z + dz),
          new THREE.Vector3(top.x - dx, top.y, top.z - dz),
        ],
        [shadeBase, shadeBase, shadeTop, shadeTop],
      );
    }
  }
  /** A long leaf arching out from a stalk. */
  leaf(
    root: THREE.Vector3,
    yaw: number,
    length: number,
    width: number,
    rise: number,
    shade: number,
    droop = 0,
  ): void {
    const dir = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(width * 0.5);
    const mid = root.clone().addScaledVector(dir, length * 0.5);
    mid.y += rise;
    const tip = root.clone().addScaledVector(dir, length);
    // Long leaves arch up and then droop past where they started.
    tip.y += rise * 0.4 - length * droop;
    this.quad(
      [root.clone().sub(side), root.clone().add(side), mid.clone().add(side), mid.clone().sub(side)],
      [shade * 0.8, shade * 0.8, shade, shade],
    );
    this.quad(
      [mid.clone().sub(side), mid.clone().add(side), tip, tip],
      [shade, shade, shade * 1.1, shade * 1.1],
    );
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    // Crops are lit as a canopy: normals mostly up, so the field shades
    // smoothly instead of flickering card by card.
    const normals = new Float32Array(this.positions.length);
    for (let i = 0; i < normals.length; i += 3) {
      normals[i] = 0;
      normals[i + 1] = 1;
      normals[i + 2] = 0;
    }
    g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    return g;
  }
}

const half = (CELL * 0.98) / 2;

/**
 * Grain is drawn the way farming games do it: a criss-cross of upright row
 * cards, each painted by the shader below with dozens of stalks and seed
 * heads per meter (cut out of the card). That reads as a dense field from
 * any side for a few triangles per cell.
 */
function grain(): THREE.BufferGeometry {
  const positions: number[] = [];
  const crop: number[] = [];
  const random = seeded(0x9a1d);
  /** One upright card from a to b (x, z), 0..1 tall, with its own seed. */
  const card = (ax: number, az: number, bx: number, bz: number) => {
    const length = Math.hypot(bx - ax, bz - az);
    const corners = [
      [ax, 0, az],
      [bx, 0, bz],
      [bx, 1, bz],
      [ax, 1, az],
    ];
    const uv = [
      [0, 0],
      [length, 0],
      [length, 1],
      [0, 1],
    ];
    const seed = 1 + random() * 50;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      positions.push(...corners[i]);
      crop.push(uv[i][0], uv[i][1], seed);
    }
  };
  // Drill rows: 11 rows a cell, each nudged and turned a touch, broken into
  // two pieces at a random point so the row ends never line up in a grid.
  const rows = 11;
  for (let r = 0; r < rows; r++) {
    const x = -half + ((r + 0.5) / rows) * half * 2 + (random() - 0.5) * 0.08;
    const turn = (random() - 0.5) * 0.06;
    const split = -half + (0.3 + random() * 0.4) * half * 2;
    const gap = 0.05 + random() * 0.12;
    card(x - half * turn, -half, x + (split + half) * turn - half * turn, split);
    card(x + (split + gap + half) * turn - half * turn, split + gap, x + half * turn, half);
  }
  // A few short cards across the rows, at random angles, so the field still
  // looks full when you look straight down a row.
  for (let i = 0; i < 7; i++) {
    const cx = (random() - 0.5) * half * 1.7;
    const cz = (random() - 0.5) * half * 1.7;
    const a = Math.PI / 2 + (random() - 0.5) * 1.2;
    const len = 0.6 + random() * 0.9;
    card(
      cx - (Math.cos(a) * len) / 2,
      cz - (Math.sin(a) * len) / 2,
      cx + (Math.cos(a) * len) / 2,
      cz + (Math.sin(a) * len) / 2,
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("cropUv", new THREE.Float32BufferAttribute(crop, 3));
  g.setAttribute(
    "color",
    new THREE.Float32BufferAttribute(new Array(positions.length).fill(1), 3),
  );
  const normals = new Float32Array(positions.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  return g;
}

function corn(): THREE.BufferGeometry {
  const b = new Builder();
  const random = seeded(0xc0f2);
  for (let r = 0; r < 3; r++)
    for (let k = 0; k < 3; k++) {
      const x = -half + ((r + 0.5) / 3) * half * 2 + (random() - 0.5) * 0.15;
      const z = -half + ((k + 0.5) / 3) * half * 2 + (random() - 0.5) * 0.4;
      const h = 0.88 + random() * 0.12;
      const base = new THREE.Vector3(x, 0, z);
      const top = new THREE.Vector3(x + (random() - 0.5) * 0.05, h * 0.92, z);
      b.crossed(base, top, 0.1, random() * Math.PI, 0.5, 0.85);
      // An ear or two on the stalk, wrapped in husk, angled out.
      for (let e = 0; e < (random() < 0.5 ? 1 : 2); e++) {
        const at = base.clone().lerp(top, 0.45 + e * 0.12);
        const yaw = random() * Math.PI * 2;
        const out = at.clone().add(new THREE.Vector3(Math.cos(yaw) * 0.07, 0.16, Math.sin(yaw) * 0.07));
        b.crossed(at, out, 0.09, yaw, 0.85, 1.05);
      }
      for (let l = 0; l < 7; l++) {
        const y = 0.18 + l * 0.1;
        const root = base.clone().lerp(top, y / 0.92);
        b.leaf(root, random() * Math.PI * 2, 0.8 + random() * 0.35, 0.2, 0.05 + random() * 0.06, 0.7 + y * 0.35, 0.3);
      }
      // Tassel or flower head.
      const crown = top.clone();
      crown.y = h;
      b.crossed(top, crown, 0.16, random() * Math.PI, 1.05, 1.2);
    }
  return b.build();
}

function leafy(): THREE.BufferGeometry {
  const b = new Builder();
  const random = seeded(0x1eaf);
  for (let r = 0; r < 4; r++)
    for (let k = 0; k < 5; k++) {
      const x = -half + ((r + 0.5) / 4) * half * 2 + (random() - 0.5) * 0.1;
      const z = -half + ((k + 0.5) / 5) * half * 2 + (random() - 0.5) * 0.2;
      const root = new THREE.Vector3(x, 0.02, z);
      for (let l = 0; l < 7; l++)
        b.leaf(
          root,
          (l / 7) * Math.PI * 2 + random() * 0.5,
          0.3 + random() * 0.18,
          0.2,
          0.55 + random() * 0.4,
          0.75 + random() * 0.35,
        );
    }
  return b.build();
}

const cache: Partial<Record<CropKind, THREE.BufferGeometry>> = {};

/**
 * The shared crop material. Cards and leaves are lit as a canopy (normals
 * up, the same on both faces), and grain cards cut their stalks and heads
 * out in the shader. Geometry without cropUv (corn, leafy) is drawn as is.
 */
let material: THREE.MeshStandardMaterial | null = null;
/** The wind clock, ticked by the crop meshes as they draw. */
const cropTime = { value: 0 };
export function tickCropWind(): void {
  cropTime.value = performance.now() / 1000;
}
export function cropMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  const built = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  built.onBeforeCompile = (shader) => {
    shader.uniforms.uCropTime = cropTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec3 cropUv;
varying vec3 vCrop;
varying float vCropPatch;
uniform float uCropTime;
float cropNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
  float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
  float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vCrop = cropUv;
#ifdef USE_INSTANCING
vec4 cropWorld = modelMatrix * instanceMatrix * vec4(position, 1.0);
#else
vec4 cropWorld = modelMatrix * vec4(position, 1.0);
#endif
vCropPatch = cropNoise(cropWorld.xz * 0.3) * 0.6 + cropNoise(cropWorld.xz * 1.1 + 7.0) * 0.4;
// Taller and shorter patches across the field, continuous over cells.
transformed.y *= 0.88 + 0.2 * cropNoise(cropWorld.xz * 0.15);
// Wind: gusts roll across the field, bending the tops, never the roots.
float sway = transformed.y * transformed.y;
float gust = 0.5 + 0.5 * sin(uCropTime * 0.9 + cropWorld.x * 0.08 + cropWorld.z * 0.05);
transformed.x += sin(uCropTime * 2.1 + cropWorld.x * 0.7 + cropWorld.z * 0.4) * sway * 0.05 * (0.4 + gust);
transformed.z += cos(uCropTime * 1.7 + cropWorld.z * 0.6) * sway * 0.03 * (0.4 + gust);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vCrop;
varying float vCropPatch;
float cHash(float n) { return fract(sin(n) * 43758.5453); }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
if (vCrop.z > 0.0) {
  // Stalks across the card, each with its own height, lean and head.
  float u = vCrop.x * 30.0 + vCrop.z * 13.0;
  float id = floor(u);
  float h = 0.72 + 0.28 * cHash(id * 1.31 + vCrop.z);
  float v = vCrop.y;
  float f = fract(u) - 0.5 - (cHash(id * 2.7) - 0.5) * 0.5 - (cHash(id * 4.1) - 0.5) * 0.9 * v;
  float headStart = h - 0.2;
  bool head = v > headStart && v < h;
  float w = head ? 0.34 * sin(clamp((v - headStart) / 0.2, 0.0, 1.0) * 3.14159) + 0.08 : 0.09;
  if (v > h || abs(f) > w) discard;
  diffuseColor.rgb *= head ? 1.15 + 0.1 * cHash(id) : mix(0.42, 0.9, v / h);
}
// Patches a little greener or riper, a little lighter or darker.
diffuseColor.rgb *= mix(vec3(0.88, 0.94, 0.84), vec3(1.07, 1.02, 0.95), vCropPatch);`,
      )
      .replace(
        "#include <normal_fragment_begin>",
        "#include <normal_fragment_begin>\nnormal = normalize( vNormal );",
      );
  };
  built.customProgramCacheKey = () => "hanks-crops-v3";
  material = built;
  return built;
}

/** The shared patch geometry for one kind of crop, built on first use. */
export function cropPatchGeometry(kind: CropKind): THREE.BufferGeometry {
  if (!cache[kind])
    cache[kind] = kind === "corn" ? corn() : kind === "leafy" ? leafy() : grain();
  return cache[kind];
}
