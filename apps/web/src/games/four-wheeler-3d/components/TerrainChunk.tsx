"use client";

/**
 * One 128 m square of ground: a fixed heightfield body for the physics and a
 * matching mesh for the eye. Both read the same `heightAt` samples, so a
 * wheel can never sink into a hill the player can see.
 */

import { memo, useEffect, useMemo } from "react";
import { HeightfieldCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";

import {
  buildChunkGeometryData,
  buildChunkHeights,
  chunkCache,
  chunkKey,
  chunkOrigin,
  propsForChunk,
  roadInfluence,
} from "../lib/terrain";
import { hubBounds } from "../lib/landmarks";
import { MUD_PATCHES } from "../lib/activities";
import { CHUNK_SEGMENTS, WORLD } from "../lib/constants";
import { getTerrainMaterial } from "./terrainMaterial";
import { ChunkProps } from "./Props";
import { TallGrass } from "./TallGrass";

/** Everything a chunk mesh needs, all of it a pure function of the chunk. */
type ChunkMeshData = {
  positions: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
  uv: Float32Array;
  surfaceBlend: Float32Array;
  /** Meadow weight and altitude, from the terrain palette (visual only). */
  ground: Float32Array;
  /** Concrete weight and rain-mud-able dirt road weight (visual only). */
  roadMix: Float32Array;
  /**
   * Two numbers per vertex, visual only: x is how soaked it is (1 in the
   * middle of a mud pit), y how deep under the trees (leaf litter, needles).
   */
  mud: Float32Array;
  normals: Float32Array;
};

/**
 * How soaked the ground is at a point: 1 in the middle of a mud pit, easing
 * off past its rim into a damp halo. The pits themselves are the gameplay
 * ones from lib/activities; this only decides how they look.
 */
function mudWetness(x: number, z: number): number {
  let best = 0;
  for (const pit of MUD_PATCHES) {
    const reach = pit.radius * 1.6;
    const dx = x - pit.x;
    const dz = z - pit.z;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
    const distance = Math.hypot(dx, dz) / pit.radius;
    const t = 1 - Math.min(1, Math.max(0, (distance - 0.35) / 1.25));
    if (t > best) best = t;
  }
  return best;
}

// The per-vertex road lookup and the normals cost more than the noise itself,
// so they are cached with the raw arrays. Riding back over old ground is free.
const meshCache = chunkCache<ChunkMeshData>();

function buildChunkMeshData(cx: number, cz: number): ChunkMeshData {
  const origin = chunkOrigin(cx, cz);
  const data = buildChunkGeometryData(cx, cz, CHUNK_SEGMENTS);
  const vertices = data.positions.length / 3;
  // World-aligned texture coordinates stay continuous at chunk boundaries.
  const uv = new Float32Array(vertices * 2);
  const surfaceBlend = new Float32Array(vertices * 2);
  const mud = new Float32Array(vertices * 2);
  // x: concrete (the mountain road's paved start), y: dirt road that turns
  // to mud after rain (lib/roadNetwork.ts kinds).
  const roadMix = new Float32Array(vertices * 2);
  // Trees from this chunk and its neighbours, for the litter under them.
  const trees: Array<{ x: number; z: number; r: number }> = [];
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++)
      for (const t of propsForChunk(cx + dx, cz + dz).trees)
        if (
          Math.abs(t.x - origin.x) < WORLD.CHUNK / 2 + 8 &&
          Math.abs(t.z - origin.z) < WORLD.CHUNK / 2 + 8
        )
          trees.push({ x: t.x, z: t.z, r: 4.5 * t.scale + 1 });
  for (let i = 0; i < vertices; i++) {
    const x = data.positions[i * 3] + origin.x;
    const z = data.positions[i * 3 + 2] + origin.z;
    uv[i * 2] = x / 6;
    uv[i * 2 + 1] = z / 6;
    const info = roadInfluence(x, z);
    const road = info.t;
    surfaceBlend[i * 2] = road;
    const insideHub = Math.min(
      x - hubBounds.minX,
      hubBounds.maxX - x,
      z - hubBounds.minZ,
      hubBounds.maxZ - z,
    );
    const paved = info.kind === "asphalt" || info.kind === "concrete";
    surfaceBlend[i * 2 + 1] =
      road * (paved ? 1 : Math.min(1, Math.max(0, insideHub / 5)));
    roadMix[i * 2] = info.kind === "concrete" ? road : 0;
    roadMix[i * 2 + 1] = info.kind === "dirt" ? road : 0;
    // Mudfest's roads (and the mountain's muddy stretches) are mud.
    mud[i * 2] = Math.max(
      mudWetness(x, z),
      info.kind === "mud" ? road * 0.62 : 0,
    );
    let litter = 0;
    for (const t of trees) {
      const d = Math.hypot(x - t.x, z - t.z);
      if (d < t.r) litter = Math.max(litter, 1 - d / t.r);
    }
    mud[i * 2 + 1] = litter;
  }

  // Normals are computed once, on a throwaway geometry, and then reused.
  const scratch = new THREE.BufferGeometry();
  scratch.setAttribute(
    "position",
    new THREE.BufferAttribute(data.positions, 3),
  );
  scratch.setIndex(new THREE.BufferAttribute(data.indices, 1));
  scratch.computeVertexNormals();
  const normals = scratch.getAttribute("normal").array as Float32Array;
  scratch.dispose();

  return {
    positions: data.positions,
    colors: data.colors,
    indices: data.indices,
    uv,
    surfaceBlend,
    ground: data.ground,
    mud,
    roadMix,
    normals,
  };
}

export const TerrainChunk = memo(function TerrainChunk({
  cx,
  cz,
}: {
  cx: number;
  cz: number;
}) {
  const origin = useMemo(() => chunkOrigin(cx, cz), [cx, cz]);

  const geometry = useMemo(() => {
    const data = meshCache(chunkKey(cx, cz), () => buildChunkMeshData(cx, cz));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(data.colors, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(data.uv, 2));
    geo.setAttribute(
      "surfaceBlend",
      new THREE.BufferAttribute(data.surfaceBlend, 2),
    );
    geo.setAttribute("groundMix", new THREE.BufferAttribute(data.ground, 2));
    geo.setAttribute("mudWet", new THREE.BufferAttribute(data.mud, 2));
    geo.setAttribute("roadMix", new THREE.BufferAttribute(data.roadMix, 2));
    geo.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
    geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
    return geo;
  }, [cx, cz]);

  const heights = useMemo(() => {
    const built = buildChunkHeights(cx, cz, CHUNK_SEGMENTS);
    // The collider wants a plain array, and the same total size as the scale.
    return { values: Array.from(built.heights), scale: built.scale };
  }, [cx, cz]);

  // A chunk that scrolls out of range gives its GPU buffers back. The arrays
  // behind them stay in the cache, so coming back is cheap.
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <group position={[origin.x, 0, origin.z]}>
      <RigidBody type="fixed" colliders={false}>
        <HeightfieldCollider
          args={[CHUNK_SEGMENTS, CHUNK_SEGMENTS, heights.values, heights.scale]}
        />
        <mesh
          geometry={geometry}
          material={getTerrainMaterial()}
          receiveShadow
        />
      </RigidBody>
      <ChunkProps cx={cx} cz={cz} />
      <TallGrass cx={cx} cz={cz} />
    </group>
  );
});

export default TerrainChunk;
