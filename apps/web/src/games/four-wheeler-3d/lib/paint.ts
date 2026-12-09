import { FARM_TOOLS } from "./farmModels";
/**
 * Signature paint colors, so the world is not one long line of red trucks.
 *
 * Every ride used to spawn wearing the same `#e63946`, which made the garage,
 * the dock and the airfield look like one big fire sale. Each type now gets a
 * color that fits the real thing, and the seven starter garage rides get seven
 * DIFFERENT colors so the kid sees a rainbow the moment the door goes up.
 * Custom Works still repaints anything, so none of this is permanent.
 */

/** The one red every vehicle used to be born with. Migration looks for it. */
export const OLD_DEFAULT_PAINT = "#e63946";

/** Named colors the rest of the game can pull from when it needs a color. */
export const PAINT_PALETTE = [
  { name: "Red", hex: "#e63946" },
  { name: "Orange", hex: "#ff7a1a" },
  { name: "Yellow", hex: "#ffd400" },
  { name: "Lime", hex: "#7bd400" },
  { name: "Green", hex: "#3a7d21" },
  { name: "Teal", hex: "#00c2a0" },
  { name: "Sky Blue", hex: "#00b2ff" },
  { name: "Deep Blue", hex: "#1d4e89" },
  { name: "Purple", hex: "#7b2ff7" },
  { name: "Pink", hex: "#ff5fa2" },
  { name: "Black", hex: "#17181c" },
  { name: "White", hex: "#f4f6f8" },
] as const;

/** Fallback for anything not in the table below, so paint is never empty. */
export const FALLBACK_PAINT = "#bf513c";

/** One signature color per type, picked to look like the real machine. */
export const DEFAULT_PAINT: Record<string, string> = {
  // Land
  atv: "#e63946", // the classic red four-wheeler stays red
  utv: "#ff7a1a",
  truck: "#1d4e89", // F250 deep blue
  moto: "#1b1d22",
  lambo: "#ffd400", // Super Car bright yellow
  semi: "#8c1c1c",
  firetruck: "#e02020", // a fire truck is always red
  monster: "#7b2ff7",
  racecar: "#00b2ff",
  muscle: "#0b0b0d",
  tractor: "#3a7d21", // tractor green
  rv: "#f2ead6",
  // RV Town (lib/rvTownData.ts): motorhomes, campers and tents.
  classa: "#ece7dc",
  classb: "#5b6670",
  fifthwheel: "#f2efe8",
  toyhauler: "#2b2f33",
  silverstream: "#c9ced3",
  popup: "#e7e2d6",
  teardrop: "#3c7fb0",
  tentroof: "#55603f",
  tentdome: "#2f7a3e",
  tentcabin: "#c7a76b",
  tentfamily: "#2f5f9c",
  // The Tesla wears the showroom car's own red (TeslaModel.tsx TESLA_FACTORY_RED).
  tesla: "#d40000",
  // Tesla's own paints: Pearl White S, Deep Blue X, Ultra Red Y.
  teslas: "#eef0f2",
  teslax: "#1d3a6e",
  teslay: "#a3141c",
  // Bare brushed stainless steel: the Cybertruck is never painted.
  cybertruck: "#c3c8cc",
  // King of the Sea: deep ocean blue (lib/seaCar.ts).
  kingofsea: "#0f5fa8",
  // Farm Equipment dealer: classic farm-machine colors, no brands.
  midtractor: "#2f7a32", // classic green (yellow wheels and trim)
  bigtractor: "#c8241c", // big red
  combine: "#367c2b", // John Deere green, like the real S790
  bigcombine: "#e8e1c8", // cream and silver, like the giant harvesters
  // Bikes keep the colors the bike shop already advertises on its cards.
  bike: "#d94f2b",
  kids: "#e84fae",
  bmx: "#e0481a",
  cruiser: "#2aa86a",
  mtb: "#3a6ee0",
  road: "#ffd23f",
  ebike: "#10b0a0",
  emtb: "#5a3ad0",
  supere: "#2a2d33",
  // Water
  boat: "#1aa3d6",
  pontoon: "#d9e2e8",
  jetski: "#00c2a0",
  canoe: "#b5651d",
  sailboat: "#f5f7fa",
  tugboat: "#c23b22",
  minifishingboat: "#2f7d46",
  fishingboat: "#14618f",
  yacht: "#fbfdff",
  // Air
  plane: "#f1f4f8",
  biplane: "#d4341f",
  jet: "#eef0f2", // Gulfstream white
  airliner: "#f4f6f8", // white with our own blue cheatline
  heli: "#1d6fb8",
  chopper: "#3b4a3f",
  // Trailers and attachments
  trailer: "#6b7280",
  boattrailer: "#55606b",
  megatrailer: "#4a5560",
  mower: "#f2a900",
  camper: "#efe6d2",
  lumbertrailer: "#7a6a52",
  plow: "#ffb200",
  cultivator: "#1f5fae", // blue
  farmplow: "#d94a1a", // orange red
  seeder: "#2f7a32", // green
  fertilizer: "#f0b400", // yellow
  roller: "#9aa3a8", // silver
  graintrailer: "#e2771c", // orange
  spreader: "#c8321f", // red, like a real broadcast spreader
};

/** The color a brand-new ride of this type rolls off the lot wearing. */
// Every FS25 farm store tool leaves the lot in its maker's colors (lib/farmModels.ts).
for (const t of FARM_TOOLS) DEFAULT_PAINT[t.id] ??= t.paint;

export function defaultPaintFor(type: string): string {
  return DEFAULT_PAINT[type] ?? FALLBACK_PAINT;
}

/**
 * The seven rides in HANK'S GARAGE, by fleet index, all different colors.
 *
 * The list repeats types (two trucks, two Super Cars, two side-by-sides), so
 * the duplicates get a second color instead of the type default twice.
 */
export const STARTER_GARAGE_PAINT = [
  "#ff7a1a", // 0 utv - orange
  "#1d4e89", // 1 truck - deep blue
  "#1b1d22", // 2 moto - black
  "#ffd400", // 3 lambo - yellow
  "#f4f6f8", // 4 truck - white
  "#7bd400", // 5 lambo - lime
  "#00c2a0", // 6 utv - teal
] as const;

/**
 * Paint for a starter ride. Garage rides use their slot color; every other
 * starter (the quad, the boat, the plane, the chopper, the trailers) just
 * takes its type default.
 */
export function starterPaint(type: string, index: number): string {
  return index >= 0 && index < STARTER_GARAGE_PAINT.length
    ? STARTER_GARAGE_PAINT[index]
    : defaultPaintFor(type);
}
