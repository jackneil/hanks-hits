/**
 * Woodland camo paint.
 *
 * A saved ride's paint is always a plain "#rrggbb" color (lib/adventureSchema.ts),
 * so camo is one reserved color that no store, palette or wear step ever makes.
 * The paint material (components/models/materials.ts) sees this exact value and
 * draws a four-color woodland pattern instead of a flat coat. Nothing about the
 * save format changes: an old game simply never has this color.
 */

/** The reserved paint value that means "woodland camo". */
export const CAMO_PAINT = "#4b5a2f";

/** The four woodland colors, light to dark: tan, field green, brown, black. */
export const CAMO_COLORS = ["#8a7f55", "#4b5a2f", "#5b4430", "#1f2219"] as const;

/** True when a ride wears camo. Case does not matter. */
export function isCamoPaint(paint: string | null | undefined): boolean {
  return typeof paint === "string" && paint.toLowerCase() === CAMO_PAINT;
}
