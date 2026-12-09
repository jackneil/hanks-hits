/**
 * Save-size limits for grass seed, kept free of imports so the save schema
 * (shared with the server) can read them without pulling in the world code.
 */
/** The save never holds more sown 4 m cells than this (about 16 bags' worth). */
export const MAX_SEEDED_CELLS = 4800;

/** Only well-formed cells survive a load: "cx,cz" keys and sane hours. */
export function sanitizeSeeded(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^-?\d{1,5},-?\d{1,5}$/.test(k)) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1e8)
      continue;
    out[k] = v;
  }
  const keys = Object.keys(out);
  if (keys.length > MAX_SEEDED_CELLS)
    for (const k of keys
      .sort((a, b) => out[a] - out[b])
      .slice(0, keys.length - MAX_SEEDED_CELLS))
      delete out[k];
  return out;
}

/** Inventory key of one bag of grass seed (Anything Store). */
export const GRASS_SEED_KEY = "grass-seed";
export const SEED_BAG_PRICE = 150;
export const SPREADER_PRICE = 2500;
/** Most bags a kid can carry at once. */
export const MAX_SEED_BAGS = 20;
