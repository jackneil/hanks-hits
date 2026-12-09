"use client";

/**
 * Keeps the ground loaded around the player and lets the rest go.
 *
 * A 7 x 7 window of 128 m chunks follows the rider, which is 49 chunks and
 * about 450 m of ground in every direction. The far fog hides the edge. This
 * is a streaming window, not a limit on the world: a chunk that scrolls out
 * comes straight back, built from the same seeded functions, when the player
 * rides that way again.
 *
 * The window moves one chunk at a time. Building a chunk means a mesh, a
 * heightfield collider and a forest, and swapping a whole row of them in one
 * React commit is what a rider at speed felt as a hitch, so new chunks are
 * added at most one per frame, nearest first.
 */

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";

import { CHUNK_VIEW_RADIUS, WORLD } from "../lib/constants";
import { chunkCoordsFor, chunkKey, chunkOrigin } from "../lib/terrain";
import { useGameContext } from "../lib/gameContext";
import { TerrainChunk } from "./TerrainChunk";
import { NearGrass } from "./NearGrass";
import { SeedSpreader } from "./SeedSpreader";
import { Leaves } from "./Leaves";
import { Mountain } from "./Mountain";
import { RoadMarkings } from "./RoadMarkings";
import { RoadSignsView } from "./RoadSignsView";

/** The chunk coordinates the world actually covers. */
const MIN_CHUNK = -Math.floor(WORLD.CHUNKS / 2);
const MAX_CHUNK = Math.ceil(WORLD.CHUNKS / 2) - 1;

/** Only look at the player's chunk every few frames. It changes rarely. */
const CHECK_EVERY = 8;

export type ChunkRef = { cx: number; cz: number; key: string };

function clampChunk(value: number): number {
  return Math.min(MAX_CHUNK, Math.max(MIN_CHUNK, value));
}

/** Every chunk the window should hold with the player in this middle chunk. */
export function windowChunks(center: { cx: number; cz: number }): ChunkRef[] {
  const out: ChunkRef[] = [];
  for (let dx = -CHUNK_VIEW_RADIUS; dx <= CHUNK_VIEW_RADIUS; dx++) {
    for (let dz = -CHUNK_VIEW_RADIUS; dz <= CHUNK_VIEW_RADIUS; dz++) {
      const cx = center.cx + dx;
      const cz = center.cz + dz;
      if (cx < MIN_CHUNK || cx > MAX_CHUNK) continue;
      if (cz < MIN_CHUNK || cz > MAX_CHUNK) continue;
      out.push({ cx, cz, key: chunkKey(cx, cz) });
    }
  }
  return out;
}

/**
 * One frame of catching up: drop everything that left the window, then add at
 * most one of the chunks still missing, the one nearest the player. Returns
 * `active` itself when there is nothing to do, so React can skip the render.
 */
export function stepChunkWindow(
  active: ChunkRef[],
  desired: ChunkRef[],
  player: { x: number; z: number },
): ChunkRef[] {
  const wanted = new Set(desired.map((chunk) => chunk.key));
  const kept = active.filter((chunk) => wanted.has(chunk.key));
  const have = new Set(kept.map((chunk) => chunk.key));

  let nearest: ChunkRef | null = null;
  let nearestDistance = Infinity;
  for (const chunk of desired) {
    if (have.has(chunk.key)) continue;
    const origin = chunkOrigin(chunk.cx, chunk.cz);
    const distance = (origin.x - player.x) ** 2 + (origin.z - player.z) ** 2;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = chunk;
    }
  }

  if (nearest) return [...kept, nearest];
  return kept.length === active.length ? active : kept;
}

export const ChunkStreamer = memo(function ChunkStreamer() {
  const { playerPos, setLoadedChunks } = useGameContext();
  const start = chunkCoordsFor(playerPos.current.x, playerPos.current.z);
  const [center, setCenter] = useState(start);
  // The first window arrives whole: the game is still behind the start card.
  const [active, setActive] = useState<ChunkRef[]>(() => windowChunks(start));
  // The frame loop reads and writes the window through this ref; state mirrors it.
  const activeRef = useRef(active);
  const frame = useRef(0);

  const desired = useMemo(() => windowChunks(center), [center]);

  // The development counter reads this ref, so it is written after render.
  useEffect(() => {
    setLoadedChunks(active.length);
  }, [active, setLoadedChunks]);

  useFrame(() => {
    frame.current = (frame.current + 1) % CHECK_EVERY;
    if (frame.current === 0) {
      const player = playerPos.current;
      const next = chunkCoordsFor(player.x, player.z);
      const cx = clampChunk(next.cx);
      const cz = clampChunk(next.cz);
      if (cx !== center.cx || cz !== center.cz) setCenter({ cx, cz });
    }
    // Only touch React state when the window actually changes. A setState on
    // every frame, even a no-op one, kept the scheduler busy between frames
    // and dropped the whole game to half the refresh rate.
    const next = stepChunkWindow(activeRef.current, desired, playerPos.current);
    if (next !== activeRef.current) {
      activeRef.current = next;
      setActive(next);
    }
  });

  return (
    <group>
      {active.map((chunk) => (
        <TerrainChunk key={chunk.key} cx={chunk.cx} cz={chunk.cz} />
      ))}
      <NearGrass />
      <SeedSpreader />
      <Leaves />
      <Mountain />
      <RoadMarkings />
      <RoadSignsView />
    </group>
  );
});

export default ChunkStreamer;
