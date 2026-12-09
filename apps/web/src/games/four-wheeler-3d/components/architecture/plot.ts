import { Kit } from "./kit";
import { M, cornerBoards, gableEnds, gableRoof, houseWindow } from "./parts";

/**
 * Visual shells for the buildings a kid builds on their own land. Walls sit
 * exactly on the collider lines in Properties.tsx; colliders are untouched.
 */
type Dims = {
  width: number;
  depth: number;
  height: number;
  doorWidth: number;
  rooms: number;
};

const T = 0.25,
  SKIN = 0.03;

const SIDING: Record<string, { wall: string; roof: string; shutter: string }> = {
  garage: { wall: "steel|#aab0ad", roof: M.steelRoof, shutter: "" },
  trophy: { wall: "boardSiding|#8d6a4b", roof: M.brownShingles, shutter: "boardSiding|#3f4a3a" },
  "house-small": { wall: "lapSiding|#d7c3a6", roof: M.brownShingles, shutter: "boardSiding|#5a3b2c" },
  "house-medium": { wall: "lapSiding|#b9c7bf", roof: M.shingles, shutter: "boardSiding|#2f3f3a" },
  "house-huge": { wall: "lapSiding|#f2efe8", roof: M.shingles, shutter: "boardSiding|#2b3237" },
};

function build(type: string, d: Dims) {
  const k = new Kit();
  const look = SIDING[type] ?? SIDING["house-small"];
  const garage = type === "garage";
  const w = d.width,
    dp = d.depth,
    h = d.height,
    door = d.doorWidth,
    doorH = garage ? 4.6 : 2.6,
    side = (w - door) / 2,
    front = dp / 2,
    out = T / 2 + SKIN / 2;
  // Slab edge and walls: interior-painted cores with an exterior skin.
  k.box(M.concrete, [w + 0.3, 0.4, dp + 0.3], [0, -0.2, 0]);
  k.box(M.interior, [w, h, T], [0, h / 2, -front]);
  k.box(look.wall, [w + T + 2 * SKIN, h, SKIN], [0, h / 2, -front - out]);
  for (const s of [-1, 1]) {
    k.box(M.interior, [T, h, dp], [(s * w) / 2, h / 2, 0]);
    k.box(look.wall, [SKIN, h, dp + T], [s * (w / 2 + out), h / 2, 0]);
    const cx = s * (door / 2 + side / 2);
    k.box(M.interior, [side, h, T], [cx, h / 2, front]);
    k.box(look.wall, [side + T + SKIN, h, SKIN], [cx + (s * (T + SKIN)) / 2, h / 2, front + out]);
  }
  k.box(M.interior, [door, h - doorH, T], [0, doorH + (h - doorH) / 2, front]);
  k.box(look.wall, [door, h - doorH, SKIN], [0, doorH + (h - doorH) / 2, front + out]);
  k.box(M.ceiling, [w - T, 0.05, dp - T], [0, h - 0.03, 0]);
  cornerBoards(k, w + 0.06, dp + 0.06, h, garage ? "paint|#4a5552|0.45|0.35" : M.trim);
  // The roof collider is a flat lid at the eave; the visible roof rises above it.
  const rise = (w / 2) * (garage ? 0.22 : type === "trophy" ? 0.6 : 0.5);
  gableEnds(k, look.wall, w, dp, h, rise);
  gableRoof(k, {
    w,
    d: dp,
    eave: h + 0.3,
    rise,
    roof: look.roof,
    side: 0.55,
    end: 0.45,
    fascia: garage ? "paint|#4a5552|0.45|0.35" : M.trim,
  });
  k.box(look.wall, [w + T + 0.06, 0.32, dp + T + 0.06], [0, h + 0.15, 0]);
  // Windows down both sides and across the back.
  const face = T / 2 + SKIN;
  const per = garage ? 4 : Math.max(2, Math.round(dp / 4.5));
  for (const s of [-1, 1])
    k.at([s * (w / 2 + face), 0, 0], (s * Math.PI) / 2, () => {
      for (let i = 0; i < per; i++) {
        const z = (i - (per - 1) / 2) * (dp / per);
        houseWindow(k, z, garage ? 3.4 : 2.0, garage ? { w: 1.6, h: 0.8 } : { shutter: look.shutter });
      }
    });
  if (!garage) {
    k.at([0, 0, -front - face], Math.PI, () => {
      const n = Math.max(2, Math.round(w / 5));
      for (let i = 0; i < n; i++) houseWindow(k, (i - (n - 1) / 2) * (w / n), 2.0, { shutter: look.shutter });
    });
    k.at([0, 0, front + face], 0, () => {
      for (const s of [-1, 1]) {
        const n = Math.max(1, Math.floor(side / 3.2));
        for (let i = 0; i < n; i++)
          houseWindow(k, s * (door / 2 + ((i + 0.5) * side) / n), 2.0, { shutter: look.shutter });
      }
      // Door casing; the closed six-panel door itself is drawn in Properties.
      k.box(M.trim, [door + 0.36, 0.18, 0.07], [0, doorH + 0.09, 0.035]);
      for (const s of [-1, 1]) k.box(M.trim, [0.14, doorH, 0.06], [s * (door / 2 + 0.07), doorH / 2, 0.03]);
    });
    // Brick chimney through the roof near the back.
    const ridge = h + 0.3 + rise;
    k.box(M.chimney, [0.9, ridge + 1.1 - h, 1.0], [w * 0.22, h + (ridge + 1.1 - h) / 2, -dp * 0.25]);
    k.box(M.darkConcrete, [1.05, 0.1, 1.15], [w * 0.22, ridge + 1.15, -dp * 0.25]);
  } else {
    k.at([0, 0, front + face], 0, () => {
      k.box(M.trim, [door + 0.4, 0.22, 0.08], [0, doorH + 0.11, 0.04]);
      for (const s of [-1, 1]) k.box(M.trim, [0.2, doorH, 0.08], [s * (door / 2 + 0.1), doorH / 2, 0.04]);
    });
  }
  return k.build({ atlas: true });
}

const cache = new Map<string, ReturnType<Kit["build"]>>();
export function plotBuildingParts(type: string, d: Dims) {
  let parts = cache.get(type);
  if (!parts) {
    parts = build(type, d);
    cache.set(type, parts);
  }
  return parts;
}

/** Porch for a plot house: shingled shed roof on two posts over the door. */
export function plotPorchParts(type: string, d: Dims) {
  const key = `porch|${type}`;
  let parts = cache.get(key);
  if (!parts) {
    const k = new Kit(),
      look = SIDING[type] ?? SIDING["house-small"],
      front = d.depth / 2 + T / 2 + SKIN,
      wide = d.doorWidth + 2.6;
    k.box(look.roof, [wide + 0.3, 0.1, 2.6], [0, 3.25, front + 1.2], { rot: [0.18, 0, 0], localUV: true });
    k.box(M.trim, [wide + 0.3, 0.22, 0.05], [0, 3.0, front + 2.5]);
    k.box("boardSiding|#f1f0ea", [wide, 0.02, 2.3], [0, 3.06, front + 1.15]);
    for (const s of [-1, 1]) {
      k.box(M.trim, [0.18, 3.0, 0.18], [s * (wide / 2 - 0.15), 1.5, front + 2.3]);
      k.box(M.trim, [0.28, 0.22, 0.28], [s * (wide / 2 - 0.15), 0.11, front + 2.3]);
    }
    parts = k.build({ atlas: true });
    cache.set(key, parts);
  }
  return parts;
}
