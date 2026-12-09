"use client";

/**
 * One small texture around the rider that tells the ground shader and the
 * near grass where grass seed was sown (and how far it has grown) and where
 * the mower left stripes.
 *
 * 128 x 128 texels of 2 m = a 256 m square, re-centred as the rider moves.
 *   R  sown here (255) or not (0)
 *   G  growth, 0 just sown .. 255 a real lawn
 *   B  freshly mowed (255), fading as the grass grows back
 *   A  which way the mower went: 255 the "light" way, 0 the "dark" way.
 *      Back-and-forth passes alternate, which is what makes lawn stripes.
 *
 * Both materials share the same uniform objects, so one upload feeds both.
 */

import * as THREE from "three";
import { SEED_CELL, seedGrowth } from "../lib/grassSeed";

export const SEED_TEX_SIZE = 128;
export const SEED_TEXEL = 2;
export const SEED_SPAN = SEED_TEX_SIZE * SEED_TEXEL;
/** Mowed stripes fade back into the meadow over this many game hours. */
export const MOW_STRIPE_HOURS = 96;
const MAX_MOW_CELLS = 6000;
const MOW_STORAGE_KEY = "four-wheeler-3d-mow-stripes";

const data = new Uint8Array(SEED_TEX_SIZE * SEED_TEX_SIZE * 4);
const texture = new THREE.DataTexture(
  data,
  SEED_TEX_SIZE,
  SEED_TEX_SIZE,
  THREE.RGBAFormat,
  THREE.UnsignedByteType,
);
texture.magFilter = THREE.LinearFilter;
texture.minFilter = THREE.LinearFilter;
texture.generateMipmaps = false;
texture.needsUpdate = true;

/** Dev and test peek: where the square sits and how many texels are sown. */
export function seedGroundStats() {
  let sown = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i]) sown++;
  const o = seedGroundUniforms.uSeedOrigin.value;
  return { x: o.x, z: o.y, sown };
}

/** Shared by the ground and the near-grass materials. */
export const seedGroundUniforms = {
  uSeedTex: { value: texture },
  // Far away until the first build, so nothing is painted by accident.
  uSeedOrigin: { value: new THREE.Vector2(-1e6, -1e6) },
};

/** vec4 seedGroundAt(vec2 world): the texel above, zero outside the square. */
export const SEED_GROUND_GLSL = /* glsl */ `
uniform sampler2D uSeedTex;
uniform vec2 uSeedOrigin;
vec4 seedGroundAt(vec2 world) {
  vec2 uv = (world - uSeedOrigin) / ${SEED_SPAN.toFixed(1)};
  if (uv.x <= 0.002 || uv.y <= 0.002 || uv.x >= 0.998 || uv.y >= 0.998)
    return vec4(0.0);
  return texture2D(uSeedTex, uv);
}
`;

/** One mowed 2 m cell: the game hour it was cut and which way the mower went. */
export type MowCell = { hour: number; light: boolean };
/** Live mowed cells, "mx,mz" (2 m cells). Kept outside the save, like the bald spots. */
export const mowStripes = new Map<string, MowCell>();
let mowLoaded = false;

export function loadMowStripes(): void {
  if (mowLoaded || typeof window === "undefined") return;
  mowLoaded = true;
  try {
    const raw = JSON.parse(
      window.localStorage.getItem(MOW_STORAGE_KEY) ?? "[]",
    ) as unknown;
    if (!Array.isArray(raw)) return;
    for (const entry of raw.slice(-MAX_MOW_CELLS)) {
      if (!Array.isArray(entry) || entry.length !== 3) continue;
      const [key, hour, light] = entry as unknown[];
      if (
        typeof key === "string" &&
        /^-?\d{1,6},-?\d{1,6}$/.test(key) &&
        typeof hour === "number" &&
        Number.isFinite(hour)
      )
        mowStripes.set(key, { hour, light: light === 1 });
    }
  } catch {
    // A bad record just means no stripes yet.
  }
}

export function saveMowStripes(): void {
  if (typeof window === "undefined") return;
  try {
    const list = [...mowStripes.entries()]
      .slice(-MAX_MOW_CELLS)
      .map(([k, v]) => [k, Math.round(v.hour * 10) / 10, v.light ? 1 : 0]);
    window.localStorage.setItem(MOW_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Storage full: the stripes still last this visit.
  }
}

/**
 * Mark the strip under a mower deck. Stripes run the way you drive; a pass
 * going one way along the main axis lays the blades light, coming back lays
 * them dark. Returns true when any cell changed.
 */
export function markMowed(
  x: number,
  z: number,
  heading: number,
  hour: number,
  halfWidth = 1.3,
): boolean {
  const fx = Math.sin(heading),
    fz = Math.cos(heading);
  // Light or dark by which way along the main axis the mower is going.
  const light = Math.abs(fx) > Math.abs(fz) ? fx > 0 : fz > 0;
  const sx = fz,
    sz = -fx;
  let changed = false;
  for (let o = -halfWidth; o <= halfWidth + 1e-6; o += SEED_TEXEL * 0.5) {
    const key = `${Math.floor((x + sx * o) / SEED_TEXEL)},${Math.floor((z + sz * o) / SEED_TEXEL)}`;
    const old = mowStripes.get(key);
    if (old && old.light === light && hour - old.hour < 1) continue;
    mowStripes.delete(key); // re-insert so the newest are last
    mowStripes.set(key, { hour, light });
    changed = true;
  }
  while (mowStripes.size > MAX_MOW_CELLS) {
    const first = mowStripes.keys().next().value;
    if (first === undefined) break;
    mowStripes.delete(first);
  }
  return changed;
}

/** Refill the texture around (cx, cz) from the sown record and the stripes. */
export function rebuildSeedGround(
  center: { x: number; z: number },
  seeded: Record<string, number>,
  hour: number,
): void {
  const half = SEED_SPAN / 2;
  // Snap to the 4 m seed cells so texels never straddle a cell edge.
  const ox = Math.round((center.x - half) / SEED_CELL) * SEED_CELL;
  const oz = Math.round((center.z - half) / SEED_CELL) * SEED_CELL;
  data.fill(0);
  const perCell = SEED_CELL / SEED_TEXEL;
  for (const [key, sown] of Object.entries(seeded)) {
    const comma = key.indexOf(",");
    const cx = Number(key.slice(0, comma)),
      cz = Number(key.slice(comma + 1));
    const tx = Math.round((cx * SEED_CELL - ox) / SEED_TEXEL),
      tz = Math.round((cz * SEED_CELL - oz) / SEED_TEXEL);
    if (tx < 0 || tz < 0 || tx >= SEED_TEX_SIZE || tz >= SEED_TEX_SIZE)
      continue;
    const g = Math.round(seedGrowth(sown, hour) * 255);
    for (let dz = 0; dz < perCell; dz++)
      for (let dx = 0; dx < perCell; dx++) {
        const at = ((tz + dz) * SEED_TEX_SIZE + tx + dx) * 4;
        data[at] = 255;
        data[at + 1] = g;
      }
  }
  for (const [key, cell] of mowStripes) {
    const age = hour - cell.hour;
    if (age > MOW_STRIPE_HOURS || age < -1) continue;
    const comma = key.indexOf(",");
    const tx = Number(key.slice(0, comma)) - ox / SEED_TEXEL,
      tz = Number(key.slice(comma + 1)) - oz / SEED_TEXEL;
    if (tx < 0 || tz < 0 || tx >= SEED_TEX_SIZE || tz >= SEED_TEX_SIZE)
      continue;
    const at = (tz * SEED_TEX_SIZE + tx) * 4;
    data[at + 2] = Math.round(255 * (1 - Math.max(0, age) / MOW_STRIPE_HOURS));
    data[at + 3] = cell.light ? 255 : 0;
  }
  texture.needsUpdate = true;
  seedGroundUniforms.uSeedOrigin.value.set(ox, oz);
}
