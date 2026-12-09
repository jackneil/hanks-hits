/**
 * Every flat paint finish (`paint|#color|roughness|metalness`) used by the
 * buildings gets one cell in a small atlas: color in one image, roughness
 * and metalness in another. Kits built with `{ atlas: true }` point each
 * painted piece's UVs at its cell, so a whole town of trim, doors, signs and
 * railings in dozens of colors draws as ONE mesh instead of one per color.
 *
 * Pure data, no three.js textures here: tests run it in Node.
 */
export const ATLAS_SIZE = 32;
export const ATLAS_KEY = "atlas|paint";

const cells = new Map<string, number>();
const color = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4);
const surface = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4);
let version = 0;

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** True for a key the atlas can take (plain paint, no texture). */
export function atlasable(key: string) {
  return key.startsWith("paint|");
}

/** The UV center of a paint key's cell, registering it on first use. */
export function paintCell(key: string): [number, number] {
  let i = cells.get(key);
  if (i === undefined) {
    i = cells.size;
    if (i >= ATLAS_SIZE * ATLAS_SIZE) i = 0;
    cells.set(key, i);
    const [, hex, r, m] = key.split("|");
    const [cr, cg, cb] = hexToRgb(hex);
    color.set([cr, cg, cb, 255], i * 4);
    const rough = r ? Number(r) : 0.6,
      metal = m ? Number(m) : 0;
    // Roughness in green, metalness in blue, the way three.js reads them.
    surface.set([255, Math.round(rough * 255), Math.round(metal * 255), 255], i * 4);
    version++;
  }
  return [((i % ATLAS_SIZE) + 0.5) / ATLAS_SIZE, (Math.floor(i / ATLAS_SIZE) + 0.5) / ATLAS_SIZE];
}

/** The atlas images and a version that changes when a color is added. */
export function atlasData() {
  return { color, surface, version };
}
