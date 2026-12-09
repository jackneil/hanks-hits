/**
 * How thick the grass carpet around the rider is (components/NearGrass.tsx).
 *
 * Hank: "Make the grass thicker." Two rings of instanced clumps, one draw
 * call each: a wide ring that fades out at 28 m, and a dense ring right
 * around the rider that fades out at 12 m, so the grass is fullest where you
 * can see it best and costs little far away. Phones get fewer clumps.
 */
export type GrassRing = { span: number; radius: number; desktop: number; touch: number };

export const NEAR_GRASS = {
  /** The wide ring (it was 6,000 clumps of 3 blades; 3,600 on phones). */
  outer: { span: 56, radius: 28, desktop: 8000, touch: 3600 } satisfies GrassRing,
  /** The dense ring right around you. */
  inner: { span: 24, radius: 12, desktop: 4800, touch: 2200 } satisfies GrassRing,
  /** Blades fanned out from each root (it was 3). */
  blades: 5,
  /** Clump height in meters: min plus a random part, and a few taller tufts. */
  height: { min: 0.34, range: 0.46, tallChance: 0.12, tallBoost: 1.35 },
  /** Mowed ground keeps this much of its height, so the stripes show. */
  mowedHeight: 0.32,
} as const;

/** Blades a square meter right next to you, for the tests and the report. */
export function bladesPerSquareMeter(touch = false): number {
  const n = (r: GrassRing) => (touch ? r.touch : r.desktop) / (r.span * r.span);
  return (n(NEAR_GRASS.outer) + n(NEAR_GRASS.inner)) * NEAR_GRASS.blades;
}

/** Grass vertices drawn a frame (5 per blade), to keep phones in budget. */
export function grassVertices(touch = false): number {
  const c = touch ? NEAR_GRASS.outer.touch + NEAR_GRASS.inner.touch : NEAR_GRASS.outer.desktop + NEAR_GRASS.inner.desktop;
  return c * NEAR_GRASS.blades * 5;
}
