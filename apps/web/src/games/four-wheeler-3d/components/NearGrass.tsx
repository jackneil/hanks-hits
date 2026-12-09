"use client";

/**
 * A thick carpet of short grass right around the rider.
 *
 * The ground texture carries the field from a distance, but up close a real
 * meadow has blades standing out of it. This draws thousands of little grass
 * clumps in a 28 m circle around the player with ONE draw call and no work per
 * frame beyond two numbers:
 *
 *   - Every clump has a fixed spot in a 56 m square that wraps around the
 *     player, so blades stay put in the world as you ride and the ones that
 *     fall off the back reappear ahead (no swimming, no respawning).
 *   - The ground height comes from a small float texture of the exact 4 m
 *     lattice the terrain mesh is built on, interpolated on the same two
 *     triangles per cell, so every blade sits right on the visible ground.
 *   - The same texture says where grass may grow (not on roads, sand, mud
 *     pits, building pads, crop fields or the hub) and how tall it is after
 *     mowing, and is rebuilt only after the rider moves 8 m.
 *   - Clumps shrink to nothing toward the edge of the circle, so there is no
 *     visible border.
 *
 * Phones and tablets get fewer clumps; everything else is the same.
 */

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { isTouchDevice } from "./quality";
import { SEED_GROUND_GLSL, seedGroundUniforms } from "./seedGround";
import { seasonUniforms } from "./seasonUniforms";

import { useGameContext } from "../lib/gameContext";
import { useFourWheeler3dStore } from "../lib/store";
import { chunkKey, chunkCoordsFor, heightAt, padWeight } from "../lib/terrain";
import { FIELDS } from "../lib/fields";
import {
  GRASS_MAX_HEIGHT,
  GRASS_MIN_HEIGHT,
  blocksTallGrass,
  grassHeightFor,
} from "../lib/grass";
import { MUD_PATCHES, isGrassCut } from "../lib/activities";
import { useActivitiesSession } from "../lib/activitiesSession";
import { NEAR_GRASS, type GrassRing } from "../lib/grassDensity";
import { bareRadius, nearestPatches, treeSpinLive } from "../lib/treeSpin";
import { gameHour } from "../lib/grassSeed";

/** The terrain mesh lattice, in meters (128 m chunk / 32 segments). */
const CELL = 4;
/** Height texture size in lattice points: 25 x 4 m = 96 m across. */
const GRID = 25;
/** Rebuild the height texture after the rider moves this far. */
const REBUILD_DISTANCE = 8;

/** How many nearby worn tire patches the carpet leaves bare at once. */
const BALD_SLOTS = 16;


/** A repeatable 0..1 number source, so the carpet is the same every visit. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Five tapered, bent blades fanned out from one root, about 1 m tall. */
const BLADES = [
  { yaw: 0, lean: 0.22, height: 1, width: 0.024 },
  { yaw: 2.2, lean: 0.3, height: 0.8, width: 0.022 },
  { yaw: 4.1, lean: 0.18, height: 0.9, width: 0.026 },
  { yaw: 1.1, lean: 0.26, height: 0.7, width: 0.022 },
  { yaw: 5.3, lean: 0.34, height: 0.85, width: 0.024 },
].slice(0, NEAR_GRASS.blades);

function clumpGeometry(count: number, span: number, seed: number): THREE.InstancedBufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const blades = BLADES;
  for (const blade of blades) {
    const base = positions.length / 3;
    const dirX = Math.cos(blade.yaw);
    const dirZ = Math.sin(blade.yaw);
    // The blade's flat face looks along its lean, so it catches the light.
    const sideX = -dirZ;
    const sideZ = dirX;
    const offset = 0.04;
    const rows = [
      { t: 0, w: blade.width },
      { t: 0.5, w: blade.width * 0.75 },
    ];
    for (const row of rows) {
      const y = row.t * blade.height;
      const lean = blade.lean * row.t * row.t + offset;
      for (const s of [-1, 1])
        positions.push(
          dirX * lean + sideX * row.w * s,
          y,
          dirZ * lean + sideZ * row.w * s,
        );
    }
    const tipLean = blade.lean + offset;
    positions.push(dirX * tipLean, blade.height, dirZ * tipLean);
    indices.push(
      base,
      base + 1,
      base + 2,
      base + 1,
      base + 3,
      base + 2,
      base + 2,
      base + 3,
      base + 4,
    );
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setIndex(indices);
  const random = seeded(seed);
  const h = NEAR_GRASS.height;
  const offsets = new Float32Array(count * 2);
  const shape = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    offsets[i * 2] = random() * span;
    offsets[i * 2 + 1] = random() * span;
    shape[i * 4] = random() * Math.PI * 2; // yaw
    // Height, meters: mostly even, a few taller tufts poking up.
    shape[i * 4 + 1] = (h.min + random() * h.range) * (random() < h.tallChance ? h.tallBoost : 1);
    shape[i * 4 + 2] = random(); // keep threshold
    shape[i * 4 + 3] = random(); // colour variation
  }
  geometry.setAttribute(
    "aOffset",
    new THREE.InstancedBufferAttribute(offsets, 2),
  );
  geometry.setAttribute("aShape", new THREE.InstancedBufferAttribute(shape, 4));
  geometry.instanceCount = count;
  return geometry;
}

const NEAR_GRASS_VERTEX_COMMON = /* glsl */ `
uniform sampler2D uGrid;
uniform vec2 uGridOrigin;
uniform vec2 uPlayer;
uniform float uTime;
// Bald spots worn by tires spinning against a tree: x, z, radius (0 = none).
uniform vec3 uBald[${BALD_SLOTS}];
attribute vec2 aOffset;
attribute vec4 aShape;
varying vec3 vGrassTint;

float gHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float gNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x),
    mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`;

const nearGrassBeginVertex = (SPAN: number, RADIUS: number) => /* glsl */ `
  // Fixed world spot inside a square that wraps around the rider.
  vec2 rel = mod(aOffset - uPlayer + ${(SPAN / 2).toFixed(1)}, ${SPAN.toFixed(1)}) - ${(SPAN / 2).toFixed(1)};
  vec2 world = uPlayer + rel;
  float dist = length(rel);

  // The exact terrain surface: same 4 m lattice, same two triangles a cell.
  vec2 g = (world - uGridOrigin) / ${CELL.toFixed(1)};
  ivec2 cell = ivec2(clamp(floor(g), vec2(0.0), vec2(${(GRID - 2).toFixed(1)})));
  vec2 f = clamp(g - vec2(cell), 0.0, 1.0);
  vec4 ga = texelFetch(uGrid, cell, 0);
  vec4 gb = texelFetch(uGrid, cell + ivec2(0, 1), 0);
  vec4 gc = texelFetch(uGrid, cell + ivec2(1, 0), 0);
  vec4 gd = texelFetch(uGrid, cell + ivec2(1, 1), 0);
  float groundY = (f.x + f.y <= 1.0)
    ? ga.r + (gc.r - ga.r) * f.x + (gb.r - ga.r) * f.y
    : gd.r + (gb.r - gd.r) * (1.0 - f.x) + (gc.r - gd.r) * (1.0 - f.y);
  vec2 maskMow = mix(mix(ga.gb, gc.gb, f.x), mix(gb.gb, gd.gb, f.x), f.y);

  float edge = 1.0 - smoothstep(${(RADIUS * 0.6).toFixed(1)}, ${RADIUS.toFixed(1)}, dist);
  float keep = smoothstep(0.45, 0.7, maskMow.x - (aShape.z - 0.5) * 0.3);
  float tall = aShape.y * maskMow.y * keep * edge;
  for (int i = 0; i < ${BALD_SLOTS}; i++) {
    vec3 bald = uBald[i];
    if (bald.z > 0.0)
      tall *= smoothstep(bald.z * 0.75, bald.z * 1.1, distance(world, bald.xy));
  }

  // Sown grass seed: nothing on fresh seed, then short sparse sprouts that
  // thicken and grow up. The mower leaves its stripes short.
  vec4 sg = seedGroundAt(world);
  float seedYoung = 0.0;
  if (sg.r > 0.5) {
    float density = sg.g < 0.25 ? 0.0 : mix(0.3, 1.0, smoothstep(0.25, 1.0, sg.g));
    tall *= step(aShape.z, density) * mix(0.25, 1.0, smoothstep(0.3, 1.0, sg.g));
    seedYoung = 1.0 - smoothstep(0.6, 1.0, sg.g);
  }
  tall *= 1.0 - sg.b * 0.55;
  tall *= 1.0 - uDormant * 0.45;

  float c = cos(aShape.x);
  float s = sin(aShape.x);
  vec3 blade = position;
  blade.y *= tall;
  blade.xz *= mix(0.7, 1.15, aShape.w) * step(0.001, tall);
  blade.xz = mat2(c, -s, s, c) * blade.xz;
  // Wind bends the tops, never the roots.
  float bend = position.y * position.y * tall;
  float phase = world.x * 0.35 + world.y * 0.27;
  blade.x += sin(uTime * 1.6 + phase) * bend * 0.12;
  blade.z += cos(uTime * 1.2 + phase * 1.3) * bend * 0.08;
  vec3 transformed = vec3(world.x, groundY - 0.03, world.y) + blade;

  // Colours that match the ground shader: lush low patches, dry high ones.
  float macroBig = gNoise(world * 0.012) * 0.6 + gNoise(world * 0.045 + 17.0) * 0.4;
  // FS25-style meadow: mostly fresh green, drier patches here and there.
  float dryness = smoothstep(0.55, 0.85, macroBig) * 0.5;
  // A dark base under the tips gives the thick carpet its depth.
  vec3 root = vec3(0.03, 0.055, 0.012);
  vec3 tip = mix(vec3(0.13, 0.26, 0.05), vec3(0.24, 0.21, 0.07), dryness);
  tip *= mix(0.75, 1.2, aShape.w);
  tip = mix(tip, vec3(0.2, 0.42, 0.04), seedYoung);
  // Winter: whitish-tan dead grass, shorter and flattened.
  tip = mix(tip, vec3(0.24, 0.175, 0.095) * mix(0.75, 1.2, aShape.w), uDormant * 0.9);
  root = mix(root, vec3(0.16, 0.12, 0.07), uDormant * 0.8);
  tip *= mix(1.0, mix(0.8, 1.16, sg.a), sg.b);
  vGrassTint = mix(root, tip, smoothstep(0.05, 0.8, position.y));
  // Sun-bleached yellow tips on some blades (none in winter, which is all tan).
  vGrassTint = mix(vGrassTint, vec3(0.33, 0.3, 0.1), smoothstep(0.78, 1.0, position.y) * (0.15 + 0.55 * aShape.w) * (1.0 - uDormant) * (1.0 - seedYoung));
`;

function nearGrassMaterial(
  uniforms: Record<string, THREE.IUniform>,
  ring: GrassRing,
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    roughness: 0.85,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, seedGroundUniforms, seasonUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\n${NEAR_GRASS_VERTEX_COMMON}\n${SEED_GROUND_GLSL}\nuniform float uDormant;`,
      )
      // Lit like the ground under it, not like a thin card.
      .replace(
        "#include <beginnormal_vertex>",
        "vec3 objectNormal = vec3(0.0, 1.0, 0.0);",
      )
      .replace("#include <begin_vertex>", nearGrassBeginVertex(ring.span, ring.radius));
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGrassTint;")
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.rgb *= vGrassTint;",
      )
      // Both faces of a blade share the same up normal; three would flip it
      // on the back face, which turned half the blades black.
      .replace(
        "#include <normal_fragment_begin>",
        "#include <normal_fragment_begin>\nnormal = normalize( vNormal );",
      );
  };
  material.customProgramCacheKey = () => `hanks-near-grass-v8-${ring.span}-${ring.radius}`;
  return material;
}

/** True where the carpet must not grow: bare ground, floors, crops. */
function noGrass(x: number, z: number): boolean {
  if (blocksTallGrass(x, z)) return true;
  if (padWeight(x, z) > 0.2) return true;
  for (const field of FIELDS) {
    const r = field.rect;
    if (x > r.minX - 3 && x < r.maxX + 3 && z > r.minZ - 3 && z < r.maxZ + 3)
      return true;
  }
  for (const pit of MUD_PATCHES)
    if (Math.hypot(x - pit.x, z - pit.z) < pit.radius * 1.25) return true;
  return false;
}

type GridState = { data: Float32Array; texture: THREE.DataTexture };
type NearGrassUniforms = {
  uGrid: { value: THREE.DataTexture };
  uGridOrigin: { value: THREE.Vector2 };
  uPlayer: { value: THREE.Vector2 };
  uTime: { value: number };
  uBald: { value: THREE.Vector3[] };
};

/** Two numbers a frame: where the rider is and the wind clock. */
function followPlayer(
  uniforms: NearGrassUniforms,
  player: { x: number; z: number },
  time: number,
): void {
  uniforms.uPlayer.value.set(player.x, player.z);
  uniforms.uTime.value = time;
}

/** Refill the height, grass and mowing texture around the rider. */
function rebuildGrid(
  grid: GridState,
  uniforms: NearGrassUniforms,
  player: { x: number; z: number },
): void {
  // Snap to the terrain lattice so the texture points ARE the mesh points.
  const half = ((GRID - 1) / 2) * CELL;
  const originX = Math.round((player.x - half) / CELL) * CELL;
  const originZ = Math.round((player.z - half) / CELL) * CELL;
  const { day: today, adventure } = useFourWheeler3dStore.getState().progress;
  // Mowed stripes (lib/activities.ts): short against the uncut grass.
  const cut = useActivitiesSession.getState().liveActivities?.cutGrass ?? adventure.activities.cutGrass;
  for (let iz = 0; iz < GRID; iz++)
    for (let ix = 0; ix < GRID; ix++) {
      const x = originX + ix * CELL;
      const z = originZ + iz * CELL;
      const at = (iz * GRID + ix) * 4;
      grid.data[at] = heightAt(x, z);
      grid.data[at + 1] = noGrass(x, z) ? 0 : 1;
      const { cx, cz } = chunkCoordsFor(x, z);
      // Fresh-cut (or day one) ground is 70% height; it grows back to full.
      const grown =
        (grassHeightFor(today, adventure.grassCutDay[chunkKey(cx, cz)]) -
          GRASS_MIN_HEIGHT) /
        (GRASS_MAX_HEIGHT - GRASS_MIN_HEIGHT);
      grid.data[at + 2] = (0.7 + 0.3 * grown) * (isGrassCut(cut, x, z) ? NEAR_GRASS.mowedHeight : 1);
    }
  grid.texture.needsUpdate = true;
  uniforms.uGridOrigin.value.set(originX, originZ);
}

export function NearGrass() {
  const { playerPos } = useGameContext();
  const touch = useMemo(() => isTouchDevice(), []);
  const grid = useMemo<GridState>(() => {
    const data = new Float32Array(GRID * GRID * 4);
    const texture = new THREE.DataTexture(
      data,
      GRID,
      GRID,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    return { data, texture };
  }, []);
  const uniforms = useMemo<NearGrassUniforms>(
    () => ({
      uGrid: { value: grid.texture },
      uGridOrigin: { value: new THREE.Vector2() },
      uPlayer: { value: new THREE.Vector2() },
      uTime: { value: 0 },
      uBald: {
        value: Array.from({ length: BALD_SLOTS }, () => new THREE.Vector3()),
      },
    }),
    [grid],
  );
  // Two rings (lib/grassDensity.ts): wide, and dense right around you.
  const rings = useMemo(
    () =>
      [NEAR_GRASS.outer, NEAR_GRASS.inner].map((ring, i) => ({
        geometry: clumpGeometry(touch ? ring.touch : ring.desktop, ring.span, 0x9a55 + i * 7919),
        material: nearGrassMaterial(uniforms, ring),
      })),
    [touch, uniforms],
  );
  const center = useRef<{ x: number; z: number } | null>(null);
  const dirty = useRef(true);

  // Mowing changes how tall the carpet is, so rebuild when the cut record does.
  const cuts = useFourWheeler3dStore((s) => s.progress.adventure.grassCutDay);
  const day = useFourWheeler3dStore((s) => s.progress.day);
  const mowed = useActivitiesSession((s) => s.liveActivities?.cutGrass);
  useEffect(() => {
    dirty.current = true;
  }, [cuts, day, mowed]);

  useEffect(
    () => () => {
      for (const r of rings) {
        r.geometry.dispose();
        r.material.dispose();
      }
    },
    [rings],
  );
  useEffect(() => () => grid.texture.dispose(), [grid]);

  const baldSeen = useRef({ version: -1, x: 0, z: 0 });
  useFrame(({ clock }) => {
    const player = playerPos.current;
    followPlayer(uniforms, player, clock.elapsedTime);
    // No grass on the bald spots tires wore into the ground (lib/treeSpin.ts).
    const seen = baldSeen.current;
    if (
      seen.version !== treeSpinLive.version ||
      Math.hypot(player.x - seen.x, player.z - seen.z) > 4
    ) {
      seen.version = treeSpinLive.version;
      seen.x = player.x;
      seen.z = player.z;
      const near = nearestPatches(treeSpinLive.patches, player, BALD_SLOTS);
      const { progress, clock: hourOfDay } = useFourWheeler3dStore.getState();
      const hour = gameHour(progress.day, hourOfDay);
      uniforms.uBald.value.forEach((slot, i) => {
        const p = near[i];
        slot.set(p?.x ?? 0, p?.z ?? 0, p ? bareRadius(p, hour) : 0);
      });
    }
    const last = center.current;
    if (
      !dirty.current &&
      last &&
      Math.hypot(player.x - last.x, player.z - last.z) < REBUILD_DISTANCE
    )
      return;
    dirty.current = false;
    center.current = { x: player.x, z: player.z };
    rebuildGrid(grid, uniforms, player);
  });

  return (
    <>
      {rings.map((r, i) => (
        <mesh
          key={i}
          geometry={r.geometry}
          material={r.material}
          frustumCulled={false}
          receiveShadow
          raycast={() => null}
        />
      ))}
    </>
  );
}

export default NearGrass;
