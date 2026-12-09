/**
 * Every crop a kid can grow on the farm fields, Farming Simulator 25 style.
 *
 * Pure data and pure math: the fields, the shops, the elevator and the tests
 * all read the same table. Prices move every game day, but only as a function
 * of (crop, day), so a test can pin them and two players see the same board.
 */

export type CropId =
  | "wheat"
  | "barley"
  | "oat"
  | "canola"
  | "sunflower"
  | "soybeans"
  | "corn"
  | "sorghum"
  | "rice"
  | "peas"
  | "greenbeans"
  | "spinach"
  | "potatoes"
  | "sugarbeet";

export type Crop = {
  id: CropId;
  label: string;
  emoji: string;
  /** Game days from sowing to ripe. Short on purpose: kids should see it grow. */
  growthDays: number;
  /** Liters harvested from one square meter before any bonuses. */
  yieldPerM2: number;
  /** What the grain elevator pays for 1000 L on an average day. */
  basePrice: number;
  /** Seed for one hectare (10,000 square meters). A bag is a slice of this. */
  seedCostPerHa: number;
  /**
   * Field colors for: just sown, growth stages 1 to 4, then ripe.
   * Young green turns gold (grains) or brown (roots) as it ripens.
   */
  colors: readonly [string, string, string, string, string, string];
  /** Shown when the combine pulls it in. Some crops get special machines later. */
  harvestHint?: string;
};

// Fast crops pay a little less per square meter than slow ones, so waiting
// for corn or potatoes feels worth it (about $1.30 to $2.10 per square meter).
export const CROPS: readonly Crop[] = [
  {
    id: "wheat",
    label: "Wheat",
    emoji: "\u{1F33E}",
    growthDays: 3,
    yieldPerM2: 1,
    basePrice: 1500,
    seedCostPerHa: 1800,
    colors: ["#6b5a3a", "#5d9a3a", "#6fb043", "#9fbf4a", "#c9c25a", "#e3b844"],
  },
  {
    id: "barley",
    label: "Barley",
    emoji: "\u{1F33E}",
    growthDays: 3,
    yieldPerM2: 1.05,
    basePrice: 1420,
    seedCostPerHa: 1700,
    colors: ["#6b5a3a", "#5a9b40", "#6cae48", "#a2bd52", "#cfc46a", "#dcc27a"],
  },
  {
    id: "oat",
    label: "Oat",
    emoji: "\u{1F33E}",
    growthDays: 2,
    yieldPerM2: 0.85,
    basePrice: 1550,
    seedCostPerHa: 1500,
    colors: ["#6b5a3a", "#62a046", "#76b452", "#a9c262", "#d3cd84", "#e2d49a"],
  },
  {
    id: "canola",
    label: "Canola",
    emoji: "\u{1F33C}",
    growthDays: 4,
    yieldPerM2: 0.6,
    basePrice: 2850,
    seedCostPerHa: 2200,
    colors: ["#6b5a3a", "#4f9440", "#5ea64a", "#e8d936", "#f2e23c", "#8a7a3a"],
  },
  {
    id: "sunflower",
    label: "Sunflower",
    emoji: "\u{1F33B}",
    growthDays: 4,
    yieldPerM2: 0.65,
    basePrice: 2600,
    seedCostPerHa: 2000,
    colors: ["#6b5a3a", "#4c8f3a", "#5aa042", "#6aa646", "#f4c430", "#6e5330"],
  },
  {
    id: "soybeans",
    label: "Soybeans",
    emoji: "\u{1FAD8}",
    growthDays: 4,
    yieldPerM2: 0.55,
    basePrice: 3100,
    seedCostPerHa: 2400,
    colors: ["#6b5a3a", "#5a9e45", "#68b04e", "#8cb54a", "#b5a648", "#a88a4a"],
  },
  {
    id: "corn",
    label: "Corn",
    emoji: "\u{1F33D}",
    growthDays: 5,
    yieldPerM2: 1.15,
    basePrice: 1650,
    seedCostPerHa: 2600,
    colors: ["#6b5a3a", "#4f9a3a", "#5fae42", "#6fb84a", "#a8b04a", "#d9b65a"],
  },
  {
    id: "sorghum",
    label: "Sorghum",
    emoji: "\u{1F33E}",
    growthDays: 4,
    yieldPerM2: 1,
    basePrice: 1700,
    seedCostPerHa: 2000,
    colors: ["#6b5a3a", "#5a9a3e", "#6aac46", "#8fae46", "#b9783a", "#a5552e"],
  },
  {
    id: "rice",
    label: "Rice",
    emoji: "\u{1F35A}",
    growthDays: 5,
    yieldPerM2: 0.95,
    basePrice: 2000,
    seedCostPerHa: 2400,
    colors: ["#6b5a3a", "#5cab4a", "#6cbc55", "#93c25c", "#cfc57a", "#e0cf8e"],
  },
  {
    id: "peas",
    label: "Peas",
    emoji: "\u{1F7E2}",
    growthDays: 3,
    yieldPerM2: 0.6,
    basePrice: 2500,
    seedCostPerHa: 2200,
    colors: ["#6b5a3a", "#5aa84a", "#6bbb55", "#7cc45e", "#a6b85a", "#b8a95c"],
  },
  {
    id: "greenbeans",
    label: "Green Beans",
    emoji: "\u{1FADB}",
    growthDays: 3,
    yieldPerM2: 0.55,
    basePrice: 2750,
    seedCostPerHa: 2600,
    colors: ["#6b5a3a", "#4f9e40", "#5cb048", "#3f9a3a", "#5b8f34", "#8c8a3a"],
  },
  {
    id: "spinach",
    label: "Spinach",
    emoji: "\u{1F96C}",
    growthDays: 2,
    yieldPerM2: 0.6,
    basePrice: 2200,
    seedCostPerHa: 2000,
    colors: ["#6b5a3a", "#3f8f3a", "#3a9a3e", "#2f8a36", "#2a7d32", "#2f7a34"],
  },
  {
    id: "potatoes",
    label: "Potatoes",
    emoji: "\u{1F954}",
    growthDays: 6,
    yieldPerM2: 4.2,
    basePrice: 500,
    seedCostPerHa: 3000,
    colors: ["#6b5a3a", "#4d9440", "#5aa548", "#69ad4c", "#8a9a48", "#8a6a44"],
    harvestHint:
      "Your combine digs potatoes for now. A potato harvester comes later!",
  },
  {
    id: "sugarbeet",
    label: "Sugar Beet",
    emoji: "\u{1F360}",
    growthDays: 6,
    yieldPerM2: 5,
    basePrice: 420,
    seedCostPerHa: 2900,
    colors: ["#6b5a3a", "#4a9a42", "#58aa4a", "#62b04e", "#7ca048", "#9a7a52"],
    harvestHint:
      "Your combine digs sugar beets for now. A beet harvester comes later!",
  },
];

export const CROP_IDS = CROPS.map((c) => c.id) as readonly CropId[];

export function findCrop(id: string | null | undefined): Crop | undefined {
  return id ? CROPS.find((c) => c.id === id) : undefined;
}

/** How much ground one bag of seed, fertilizer or lime covers, in square meters. */
export const BAG_AREA = 1600;
/** Shop prices for the bags. Seed bags are a slice of the per-hectare cost. */
export const FERTILIZER_BAG_PRICE = 250;
export const LIME_BAG_PRICE = 150;
export function seedBagPrice(crop: Crop): number {
  return Math.round((crop.seedCostPerHa * (BAG_AREA / 10000)) / 10) * 10;
}
/** Inventory keys for the bags the sprayer uses. */
export const FERTILIZER_KEY = "fertilizer-bag";
export const LIME_KEY = "lime";
/** The inventory key a crop's seed bags live under. */
export const seedKey = (id: CropId | string) => `seed-${id}`;

/** How far a price can swing either way from its base on any day. */
export const PRICE_SWING = 0.25;

/**
 * Today's elevator price for 1000 L, in whole dollars.
 *
 * Two slow waves per crop, each offset by the crop's place in the table, so
 * crops do not all go up together and the kid has a real "sell now or wait?"
 * choice. The waves add to at most 1, so the swing never passes 25%.
 */
export function priceFor(crop: Crop, day: number): number {
  const seed = CROPS.indexOf(crop) + 1;
  const d = Number.isFinite(day) ? day : 1;
  const wave =
    0.6 * Math.sin(d * 0.9 + seed * 1.3) + 0.4 * Math.sin(d * 2.3 + seed * 2.1);
  return Math.round(crop.basePrice * (1 + PRICE_SWING * wave));
}

/** Up, down or flat versus yesterday, for the arrows on the board. */
export function priceTrend(crop: Crop, day: number): "up" | "down" | "same" {
  const today = priceFor(crop, day),
    yesterday = priceFor(crop, day - 1);
  return today > yesterday ? "up" : today < yesterday ? "down" : "same";
}
export const TREND_ARROW = { up: "▲", down: "▼", same: "▶" };

/** What a load pays: exactly liters times today's price per 1000 L. */
export function grainValue(crop: Crop, liters: number, day: number): number {
  if (!Number.isFinite(liters) || liters <= 0) return 0;
  return Math.round((liters * priceFor(crop, day)) / 1000);
}

/**
 * One short sentence about the best deal today, for the price board.
 * "Canola is up 22% today!" when something is well above normal.
 */
export function bestPriceHint(day: number): string {
  let best = CROPS[0],
    bestRatio = -Infinity;
  for (const crop of CROPS) {
    const ratio = priceFor(crop, day) / crop.basePrice;
    if (ratio > bestRatio) {
      best = crop;
      bestRatio = ratio;
    }
  }
  const percent = Math.round((bestRatio - 1) * 100);
  return percent > 2
    ? `${best.emoji} ${best.label} is up ${percent}% today! Great day to sell it.`
    : "Prices are about normal today. Store grain in the silo and wait for a better day!";
}
