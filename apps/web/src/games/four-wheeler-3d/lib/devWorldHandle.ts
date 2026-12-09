/**
 * A development handle for screenshot walks of the world look:
 *
 *   __fw3dLook.nearest(type, x, z)  the nearest live animal of a type, as
 *                                    { x, z, heading } or null
 *   __fw3dLook.clearView(x1, z1, x2, z2)  true when no tree trunk or crown
 *                                    stands on the straight line between two
 *                                    points and the two are at about the same
 *                                    height (for lining up a scope shot)
 *
 *   __fw3dLook.pullGrass(x, z) / canPullGrass / openGround  grass-seed shots
 *
 * Only pullGrass changes anything (one bare spot), and the handle is never
 * attached in a production build.
 */

import { wildlifeMapRuntime } from "./mapData";
import { approachSpot, roadSigns } from "./roadSigns";
import { mountainRoadKinds, mountainRoadPoints } from "./roadNetwork";
import { canPullGrassAt, pullGrassAt, seedableGround } from "./grassSeed";
import { chunkCoordsFor, heightAt, propsForChunk } from "./terrain";

type WorldHandle = {
  nearest: (
    type: string,
    x: number,
    z: number,
  ) => { x: number; z: number; heading: number } | null;
  clearView: (x1: number, z1: number, x2: number, z2: number) => boolean;
  /** Grass seed screenshots: is there grass to pull here, and pull it. */
  canPullGrass: (x: number, z: number) => boolean;
  mountainRoad: () => { x: number; z: number; kind: string }[];
  approachSpot: (id: string, dist: number) => { x: number; z: number; heading: number } | null;
  broadleafNear: (x: number, z: number) => { x: number; z: number; d: number } | null;
  signs: () => { id: string; x: number; z: number; roadX: number; roadZ: number; facing: number; rows: string[] }[];
  pullGrass: (x: number, z: number) => void;
  /** An open patch of meadow near (x, z), about `size` m across, or null. */
  openGround: (x: number, z: number, size: number) => { x: number; z: number } | null;
};

type HandleWindow = Window & { __fw3dLook?: WorldHandle };

/** Hang the handle on the window. Returns a function that takes it away. */
export function attachWorldHandle(): () => void {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined")
    return () => {};
  (window as HandleWindow).__fw3dLook = {
    nearest: (type, x, z) => {
      let best: { x: number; z: number; heading: number } | null = null;
      let bestDistance = Infinity;
      for (const a of wildlifeMapRuntime.animals) {
        if (!a.alive || a.type !== type) continue;
        const d = Math.hypot(a.position.x - x, a.position.z - z);
        if (d < bestDistance) {
          bestDistance = d;
          best = { x: a.position.x, z: a.position.z, heading: a.heading };
        }
      }
      return best;
    },
    clearView: (x1, z1, x2, z2) => {
      const steps = Math.ceil(Math.hypot(x2 - x1, z2 - z1));
      for (let i = 1; i < steps - 2; i++) {
        const x = x1 + ((x2 - x1) * i) / steps;
        const z = z1 + ((z2 - z1) * i) / steps;
        const { cx, cz } = chunkCoordsFor(x, z);
        for (const t of propsForChunk(cx, cz).trees)
          if (Math.hypot(t.x - x, t.z - z) < 3.2 * t.scale) return false;
      }
      // Also level enough that a scope held level sees the animal.
      return Math.abs(heightAt(x1, z1) - heightAt(x2, z2)) < 1.2;
    },
    signs: () => roadSigns().map((g) => ({ id: g.id, x: g.x, z: g.z, roadX: g.roadX, roadZ: g.roadZ, facing: g.facing, rows: g.panels.flatMap((p) => p.rows.map((r) => `${p.arrow} ${r.label}`)) })),
    approachSpot,
    broadleafNear: (x: number, z: number) => {
      const { cx, cz } = chunkCoordsFor(x, z);
      let best: { x: number; z: number; d: number } | null = null;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const t of propsForChunk(cx + i, cz + j).trees) {
            if (t.species === 0) continue;
            const d = Math.hypot(t.x - x, t.z - z);
            if (!best || d < best.d) best = { x: t.x, z: t.z, d };
          }
      return best;
    },
    mountainRoad: () => {
      const pts = mountainRoadPoints();
      const kinds = mountainRoadKinds(pts);
      return pts.map((p, i) => ({ ...p, kind: kinds[i] }));
    },
    canPullGrass: canPullGrassAt,
    pullGrass: pullGrassAt,
    openGround: (x, z, size) => {
      for (let r = 0; r < 600; r += 8)
        for (let a = 0; a < 6.28; a += r ? 8 / r : 7) {
          const px = x + Math.cos(a) * r,
            pz = z + Math.sin(a) * r;
          const { cx, cz } = chunkCoordsFor(px, pz);
          let ok = propsForChunk(cx, cz).trees.every(
            (t) => Math.hypot(t.x - px, t.z - pz) > size,
          );
          for (let dx = -size / 2; dx <= size / 2 && ok; dx += 2)
            for (let dz = -size / 2; dz <= size / 2 && ok; dz += 2)
              ok = seedableGround(px + dx, pz + dz);
          if (ok) return { x: px, z: pz };
        }
      return null;
    },
  };
  return () => {
    delete (window as HandleWindow).__fw3dLook;
  };
}
