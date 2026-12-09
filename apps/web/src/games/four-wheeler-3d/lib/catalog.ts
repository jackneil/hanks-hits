import type { FishType } from "./constants";
import { BAIT_LIST, RODS } from "./fishing";
import {
  BAG_AREA,
  CROPS,
  FERTILIZER_BAG_PRICE,
  FERTILIZER_KEY,
  LIME_BAG_PRICE,
  LIME_KEY,
  seedBagPrice,
  seedKey,
} from "./crops";
import { FARM_TOOL_TYPES, IMPLEMENT_IDS } from "./implements";
import {
  BASE_MACHINE_CATEGORY,
  brandLook,
  farmCategory,
  farmMachine,
  FARM_MACHINES,
  FARM_MOWERS,
  FARM_SUPPLIES,
  FARM_TOOLS,
  farmTool,
  type FarmCategoryId,
} from "./farmModels";
import { GRASS_SEED_KEY, SEED_BAG_PRICE, SPREADER_PRICE } from "./grassSeedLimits";
import { brandName } from "./brands";
import { BUCKYS_GOODS, PX_GOODS } from "./buckysGoods";
import { SNACKS } from "./snacks";
import { MUDDYS_GOODS, MUD_TRUCKS } from "./mudfestGoods";
import { RV_TOWN_ITEMS, RV_TRAILERS, TENT_TYPES } from "./rvTownData";

export type StoreId =
  | "dealership"
  | "boatDealer"
  | "anyStore"
  | "huntStore"
  | "flyStore"
  | "standStore"
  | "saddleShop"
  | "bucketShop"
  | "bikeStore"
  | "farmDealer"
  // Bucky's travel center, out on the road northwest of town (lib/buckys.ts).
  | "buckys"
  // The camo Bucky's inside the army base (lib/buckys.ts ARMY_BUCKYS_SITE).
  | "buckysArmy"
  // Muddy's, the mud-monster Bucky's at Mudfest Row (lib/buckys.ts MUDDYS_SITE).
  | "muddys"
  // Mudfest Mud Trucks: the mud ride dealer at Mudfest Row (lib/mudfest.ts).
  | "mudDealer"
  // RV Town: RVs, campers and tents by the Mudfest campground (lib/rvTown.ts).
  | "rvTown";
export type OfferKind =
  | "vehicle"
  | "trailer"
  | "gear"
  | "feeder"
  | "stand"
  | "bait"
  | "aircraft-package"
  | "train"
  | "rocket"
  | "plow"
  | "corn"
  | "bucket"
  | "saddle";
export type StoreOffer = {
  id: string;
  storeId: StoreId;
  key: string;
  label: string;
  price: number;
  kind: OfferKind;
  color?: string;
  capacity?: number;
  /** Original bike shop label, before the game's 8x speed multiplier. */
  mph?: number;
  /** Tackle only: shown on the shop card so a kid knows what it is. */
  emoji?: string;
  blurb?: string;
  /** A built ride: the ride type when the key is a build name (Mud Trucks). */
  rideType?: string;
  /** A built ride: the parts it rolls off the lot with (lib/parts.ts ids). */
  parts?: readonly string[];
  /** Farm store tab (lib/farmModels.ts FARM_CATEGORIES). */
  category?: FarmCategoryId;
  /**
   * A farm model that rides on a base ride (lib/farmModels.ts): saved as
   * FleetVehicle.model, so it keeps its own name, badges and price.
   */
  model?: string;
};

export const STORE_LABELS: Record<StoreId, string> = {
  dealership: "Car Dealership",
  boatDealer: "Boat & Trailer",
  anyStore: "Anything Store",
  huntStore: "Hunting Store",
  flyStore: "Flying Stuff",
  standStore: "Stands & Blinds",
  saddleShop: "Saddle Shop",
  bucketShop: "Buckets",
  bikeStore: "Bike Shop",
  farmDealer: "Farm Equipment",
  buckys: "Bucky's",
  buckysArmy: "Hunty's",
  muddys: "Muddy's",
  mudDealer: "Mudfest Mud Trucks",
  rvTown: "RV Town",
};
const offer = (
  storeId: StoreId,
  key: string,
  label: string,
  price: number,
  kind: OfferKind,
  extra: Partial<
    Pick<
      StoreOffer,
      | "color"
      | "capacity"
      | "mph"
      | "emoji"
      | "blurb"
      | "rideType"
      | "parts"
      | "category"
      | "model"
    >
  > = {},
): StoreOffer => ({
  id: `${storeId}:${key}`,
  storeId,
  key,
  // Every ride shows its real make and model (lib/brands.ts), the same name
  // at every store, on the phone and in the Ride panel.
  label: kind === "vehicle" ? (brandName(key) ?? label) : label,
  price,
  kind,
  ...extra,
});

/** The source has intentionally different prices for the same type at different shops. */
const cars: [string, string, number][] = [
  ["atv", "Four-Wheeler", 20000],
  ["utv", "Side-by-Side", 20000],
  ["truck", "F250 Truck", 20000],
  ["moto", "Motorcycle", 20000],
  ["lambo", "Ferrari", 50000],
  ["semi", "18-Wheeler", 20000],
  ["firetruck", "Fire Truck", 150000],
  ["monster", "Monster Truck", 40000],
  ["racecar", "Race Car", 80000],
  ["muscle", "Muscle Car", 45000],
  ["tractor", "Tractor", 25000],
  ["rv", "Camper RV", 45000],
  // The red car beside the sales desk, with a Tesla badge and a battery.
  ["tesla", "Tesla Roadster", 150000],
  // Hank's Model S, X and Y (lib/teslaModels.ts).
  ["teslas", "Tesla Model S", 90000],
  ["teslax", "Tesla Model X", 100000],
  ["teslay", "Tesla Model Y", 50000],
  ["cybertruck", "Tesla Cybertruck", 100000],
  // Hank's car that drives on land and water (lib/seaCar.ts).
  ["kingofsea", "King of the Sea", 430000],
];
/**
 * The Farm Equipment dealer's self-propelled machines: key, label, price,
 * emoji, blurb. Kept out of `cars` so the car dealership shelf stays the same.
 */
const farmMachines: [string, string, number, string, string][] = [
  [
    "midtractor",
    "Field Tractor",
    65000,
    "\u{1F69C}",
    "A strong 180 horsepower tractor. Hitch any farm tool and get to work!",
  ],
  [
    "bigtractor",
    "Giant 4WD Tractor",
    180000,
    "\u{1F69C}",
    "Bends in the middle and pulls the biggest tools on the farm.",
  ],
  [
    "combine",
    "Combine Harvester",
    150000,
    "\u{1F33E}",
    "Drive it over ripe crops to cut them and fill the grain tank.",
  ],
  [
    "bigcombine",
    "Mega Combine",
    320000,
    "\u{1F33E}",
    "The biggest harvester there is, with an extra wide header.",
  ],
];
/** Pull-behind farm tools, sold at the Farm Equipment dealer and hitched like trailers. */
const farmImplements: [
  (typeof IMPLEMENT_IDS)[number],
  string,
  number,
  string,
  string,
][] = [
  [
    "cultivator",
    "Cultivator",
    12000,
    "\u{1F531}",
    "Rows of steel tines loosen the dirt. Cultivate first, then sow!",
  ],
  [
    "farmplow",
    "Farm Plow",
    15000,
    "\u26CF\uFE0F",
    "Flips the soil over. Plowed fields grow a bigger harvest.",
  ],
  [
    "seeder",
    "Seeder",
    20000,
    "\u{1F331}",
    "Fill it with seed and drive across a cultivated field to plant it.",
  ],
  [
    "fertilizer",
    "Fertilizer Sprayer",
    14000,
    "\u{1F4A7}",
    "Long booms spray plant food so your crops grow even more.",
  ],
  [
    "roller",
    "Field Roller",
    8000,
    "\u{1F6DE}",
    "A heavy drum that packs the dirt down flat after sowing.",
  ],
  [
    "graintrailer",
    "Grain Trailer",
    18000,
    "\u{1F69B}",
    "A big tipping trailer that hauls grain from the combine to the silo.",
  ],
  [
    "spreader",
    "Broadcast Seed Spreader",
    SPREADER_PRICE,
    "\u{1F300}",
    "Hitch it to a tractor or a truck, pour in grass seed, and drive. A spinner throws seed out behind you, and new grass grows in 2 days!",
  ],
];
const boats: [string, string, number][] = [
  ["boat", "Speedboat", 5000],
  ["pontoon", "Pontoon", 5000],
  ["jetski", "Jet Ski", 5000],
  ["canoe", "Canoe", 3000],
  ["sailboat", "Sailboat", 12000],
  ["tugboat", "Tugboat", 30000],
  ["minifishingboat", "Mini Fishing Boat", 5000],
  ["fishingboat", "Fishing Boat", 5000],
];
const aircraft: [string, string, number][] = [
  ["plane", "Plane", 60000],
  ["biplane", "Biplane", 40000],
  ["jet", "Jet", 200000],
  // A Boeing 737-800 airliner (Hank: "the same exact jet... real life").
  // Real size; it parks on its own apron south of the runway (lib/airport.ts).
  ["airliner", "Airliner", 900000],
  ["heli", "Helicopter", 80000],
  ["chopper", "Chopper", 120000],
  ["rocket", "Rocket Ship", 500000],
];
/**
 * The Hunting Store shelf: label, price, and what the card says it does.
 *
 * You need a weapon AND its ammo before you can shoot, so the rifle, the bow,
 * the box of bullets and the pack of arrows all live here.
 */
const hunting: [string, string, number, string?, string?][] = [
  [
    "rifle",
    "Toy Hunting Rifle",
    500,
    "🔫",
    "One shot tags an animal right there.",
  ],
  ["ammo", "Box of Bullets (10)", 100, "📦", "10 bullets for your toy rifle."],
  ["bow", "Bow", 100, "🏹", "Quiet. One good arrow does it."],
  ["arrows", "Pack of Arrows (6)", 80, "🎯", "6 arrows for your bow."],
  ["decoy", "Decoy", 100],
  ["camo", "Camo Suit", 100],
  ["scent", "Deer Scent", 100],
  [
    "bino",
    "Binoculars",
    100,
    "🔭",
    "See and tag animals from way farther away.",
  ],
  ["call", "Grunt Call", 100],
  ["target", "Targets", 100],
  ["warm", "Hand Warmers", 100],
  ["rod", "Fishing Rod", 100],
];
export const BUCKET_COLORS = [
  ["Red", "#e0241f"],
  ["Blue", "#3a6ee0"],
  ["Green", "#3aa84a"],
  ["Yellow", "#ffd23f"],
  ["Pink", "#e84fae"],
  ["White", "#f4f4f4"],
  ["Orange", "#ff7a1a"],
  ["Purple", "#8a4fd0"],
] as const;
export const SADDLES = [
  "Western",
  "Racing",
  "Brown",
  "Black",
  "Pink",
  "Show",
] as const;
export const BIKES = [
  ["kids", "Kids' Bike", 18, 480, "#e84fae"],
  ["bmx", "BMX Bike", 30, 1400, "#e0481a"],
  ["cruiser", "Cruiser Bike", 28, 1200, "#2aa86a"],
  ["mtb", "Mountain Bike", 44, 3400, "#3a6ee0"],
  ["road", "Road Bike", 60, 6000, "#ffd23f"],
  ["ebike", "Electric City Bike", 40, 7200, "#10b0a0"],
  ["emtb", "Electric Mtn Bike", 56, 14000, "#5a3ad0"],
  ["supere", "Super E-Bike", 90, 18000, "#2a2d33"],
] as const;
export const FISH_VALUES: Record<FishType, number> = {
  little: 1000,
  middle: 10000,
  big: 15000,
  huge: 30000,
  rainbow: 1000000,
};
/** One bait table for the whole game. The odds live with the fishing code. */
export { BAITS, BAIT_LIST, RODS } from "./fishing";
/**
 * Seed, fertilizer and lime bags for the farm fields (lib/fields.ts). One bag
 * covers 1600 square meters; the seeder and sprayer use them up as they go.
 */
const farmSupplies = (storeId: StoreId): StoreOffer[] => [
  ...CROPS.map((crop) =>
    offer(
      storeId,
      seedKey(crop.id),
      `${crop.label} Seed`,
      seedBagPrice(crop),
      "gear",
      {
        emoji: crop.emoji,
        blurb: `Plants ${BAG_AREA.toLocaleString("en-US")} square meters of ${crop.label.toLowerCase()}. Ripe in ${crop.growthDays} days.`,
      },
    ),
  ),
  // Not "fertilizer": that key is the sprayer implement at the farm dealer.
  offer(storeId, FERTILIZER_KEY, "Fertilizer", FERTILIZER_BAG_PRICE, "gear", {
    emoji: "\u{1F9EA}",
    blurb: "Spray it on with the sprayer for 20% more crop.",
  }),
  offer(storeId, LIME_KEY, "Lime", LIME_BAG_PRICE, "gear", {
    emoji: "\u{1FAA8}",
    blurb: "The sprayer spreads it too. 10% more crop for three harvests.",
  }),
];
/** Exact physical catalogs from the original index.html lines 784-918. */
/** What the Aircraft Package costs: one million dollars for the whole hangar. */
export const AIRCRAFT_PACKAGE_PRICE = 1_000_000;
/** What every Bucky's stocks (its own store id, so each has its own shelf). */
function buckysShelves(id: "buckys" | "buckysArmy" | "muddys"): StoreOffer[] {
  return [
    // Food, candy and drinks go in the snack bag, to eat (lib/snacks.ts).
    ...SNACKS.map((f) => offer(id, f.key, f.label, f.price, "gear", { emoji: f.emoji, blurb: f.blurb })),
    ...BUCKYS_GOODS.map(([k, l, price, emoji, blurb]) =>
      offer(id, k, l, price, "gear", { emoji, blurb }),
    ),
    offer(id, "corn", "Bag of Deer Corn", 200, "corn"),
    offer(id, "rod", "Fishing Rod", 100, "gear", {
      emoji: "🎣",
      blurb: "Your first rod. Every rod you own casts one more line.",
    }),
    ...BAIT_LIST.map((b) =>
      offer(id, b.id, b.label, b.price, "bait", {
        emoji: b.emoji,
        blurb: b.blurb,
      }),
    ),
    offer(id, "feeder", "Corn Feeder", 500, "feeder"),
    offer(id, "chainsaw", "Chainsaw", 5000, "gear", {
      emoji: "\u{1FA9A}",
      blurb: "Cut down trees. Every log you haul in is worth $100.",
    }),
    ...farmSupplies(id),
    offer(id, GRASS_SEED_KEY, "Bag of Grass Seed", SEED_BAG_PRICE, "gear", {
      emoji: "\u{1F331}",
      blurb:
        "Pour it into a Broadcast Seed Spreader and drive. New grass grows in 2 days!",
    }),
  ];
}

export const STORE_CATALOGS: Record<StoreId, readonly StoreOffer[]> = {
  dealership: [
    ...cars.map(([k, l, p]) =>
      offer("dealership", k, l, p, "vehicle", k === "kingofsea" ? { blurb: "Flies, drives, turns into a boat and a submarine!" } : {}),
    ),
    offer("dealership", "feeder", "Corn Feeder", 500, "feeder"),
  ],
  boatDealer: [
    ...boats.map(([k, l, p]) => offer("boatDealer", k, l, p, "vehicle")),
    // Hank looked for the Mega Yacht at the boat dealer, so it is sold here
    // too (it also stays at the Anything Store).
    offer("boatDealer", "yacht", "Mega Yacht", 10000000, "vehicle", {
      emoji: "🛥️",
      blurb: "A giant yacht with rooms inside and its own helicopter. It waits at the dock.",
    }),
    offer("boatDealer", "trailer", "Long Trailer", 5000, "trailer", {
      capacity: 4,
    }),
    offer("boatDealer", "boattrailer", "Boat Trailer", 5000, "trailer", {
      capacity: 1,
    }),
    offer("boatDealer", "megatrailer", "Mega Trailer", 5000, "trailer", {
      capacity: 12,
    }),
    offer("boatDealer", "mower", "Pull-Behind Mower", 8000, "trailer"),
    offer("boatDealer", "camper", "Camper", 35000, "trailer"),
    offer("boatDealer", "lumbertrailer", "Lumber Trailer", 5000, "trailer", {
      emoji: "\u{1FAB5}",
      blurb: "A flatbed with side stakes. It hauls 24 logs.",
    }),
  ],
  anyStore: [
    ...cars
      .slice(0, 6)
      .map(([k, l, p]) => offer("anyStore", k, l, p, "vehicle")),
    offer("anyStore", "boat", "Speedboat", 5000, "vehicle"),
    offer("anyStore", "jetski", "Jet Ski", 5000, "vehicle"),
    offer("anyStore", "pontoon", "Pontoon", 5000, "vehicle"),
    offer("anyStore", "minifishingboat", "Mini Fishing Boat", 15000, "vehicle"),
    offer("anyStore", "fishingboat", "Big Fishing Boat", 50000, "vehicle"),
    offer("anyStore", "yacht", "Mega Yacht", 10000000, "vehicle"),
    offer("anyStore", "rod", "Fishing Rod", 100, "gear", {
      emoji: "🎣",
      blurb: "Your first rod. Every rod you own casts one more line.",
    }),
    ...RODS.map((r) =>
      offer("anyStore", r.id, r.label, r.price, "gear", {
        emoji: r.emoji,
        blurb: r.blurb,
      }),
    ),
    ...BAIT_LIST.map((b) =>
      offer("anyStore", b.id, b.label, b.price, "bait", {
        emoji: b.emoji,
        blurb: b.blurb,
      }),
    ),
    // Every plane, jet and helicopter at once (Hank's price). The rocket
    // ship is not in it: it stays its own buy at the Flying Stuff store.
    offer(
      "anyStore",
      "aircraft",
      "Aircraft Package",
      AIRCRAFT_PACKAGE_PRICE,
      "aircraft-package",
      {
        emoji: "\u2708\uFE0F",
        blurb:
          "Every plane, jet and helicopter: Plane, Biplane, Jet, Helicopter and Chopper. They wait at the airport runway and the helipad.",
      },
    ),
    offer("anyStore", "train", "Train", 110000, "train"),
    offer("anyStore", "plow", "Snow Plow", 4000, "plow"),
    offer("anyStore", "corn", "Bag of Corn", 200, "corn"),
    offer("anyStore", "chainsaw", "Chainsaw", 5000, "gear", {
      emoji: "\u{1FA9A}",
      blurb: "Cut down trees. Every log you haul in is worth $100.",
    }),
    offer("anyStore", "trailer", "Long Trailer", 5000, "trailer", {
      capacity: 4,
    }),
    offer("anyStore", "megatrailer", "Mega Trailer", 10000, "trailer", {
      capacity: 12,
    }),
    offer("anyStore", "boattrailer", "Boat Trailer", 5000, "trailer", {
      capacity: 1,
    }),
    offer("anyStore", "feeder", "Corn Feeder", 500, "feeder"),
    offer("anyStore", "tree", "Tree Stand", 1000, "stand"),
    offer("anyStore", "ground", "Ground Blind", 400, "stand"),
    ...farmSupplies("anyStore"),
    offer("anyStore", GRASS_SEED_KEY, "Bag of Grass Seed", SEED_BAG_PRICE, "gear", {
      emoji: "\u{1F331}",
      blurb:
        "Pour it into a Broadcast Seed Spreader and drive. New grass grows in 2 days!",
    }),
  ],
  huntStore: [
    ...hunting.map(([k, l, price, emoji, blurb]) =>
      offer("huntStore", k, l, price, "gear", {
        ...(emoji && { emoji }),
        ...(blurb && { blurb }),
      }),
    ),
    offer("huntStore", "chainsaw", "Chainsaw", 5000, "gear", {
      emoji: "\u{1FA9A}",
      blurb: "Cut down trees. Every log you haul in is worth $100.",
    }),
  ],
  flyStore: aircraft.map(([k, l, p]) =>
    offer("flyStore", k, l, p, k === "rocket" ? "rocket" : "vehicle"),
  ),
  standStore: [
    offer("standStore", "tree", "Tree Stand", 1000, "stand"),
    offer("standStore", "ground", "Ground Blind", 400, "stand"),
  ],
  saddleShop: SADDLES.map((l) =>
    offer(
      "saddleShop",
      `saddle-${l.toLowerCase()}`,
      `${l} Saddle`,
      100,
      "saddle",
    ),
  ),
  bucketShop: BUCKET_COLORS.map(([l, color]) =>
    offer(
      "bucketShop",
      `bucket-${l.toLowerCase()}`,
      `${l} Bucket`,
      200,
      "bucket",
      { color },
    ),
  ),
  bikeStore: BIKES.map(([k, l, mph, p, color]) =>
    offer("bikeStore", k, l, p, "vehicle", { mph, color }),
  ),
  farmDealer: farmDealerCatalog(),
  // Bucky's: the Anything Store's shelf goods, plus the road-trip stuff.
  // No rides, and never gas or electricity: those are only at the pumps.
  buckys: buckysShelves("buckys"),
  // The army one: the same shelves plus the base PX goods.
  buckysArmy: [
    ...buckysShelves("buckysArmy"),
    ...PX_GOODS.map(([k, l, price, emoji, blurb]) =>
      offer("buckysArmy", k, l, price, "gear", { emoji, blurb }),
    ),
  ],
  // Muddy's: the same travel shelves plus mud souvenirs.
  muddys: [
    ...buckysShelves("muddys"),
    ...MUDDYS_GOODS.map(([k, l, price, emoji, blurb]) =>
      offer("muddys", k, l, price, "gear", { emoji, blurb }),
    ),
  ],
  // Mudfest Mud Trucks: the best rides for the mud, built and ready.
  mudDealer: MUD_TRUCKS.map(([k, rideType, l, price, parts, color, emoji, blurb]) =>
    offer("mudDealer", k, l, price, "vehicle", {
      ...(rideType !== k && { rideType }),
      ...(parts.length > 0 && { parts }),
      color,
      emoji,
      blurb,
    }),
  ),
  // RV Town: buy or rent (lib/rvTown.ts). Tents are "trailers" that never tow.
  rvTown: RV_TOWN_ITEMS.map((it) =>
    offer("rvTown", it.key, it.label, it.price, it.kind, {
      color: it.color,
      emoji: it.emoji,
      blurb: it.blurb,
    }),
  ),
};
/**
 * The Farm Equipment store, Farming Simulator 25 style (lib/farmModels.ts):
 * every tab from tractors to big bags. The original ten machines and tools
 * stay first in their tabs, at their old prices.
 */
function farmDealerCatalog(): StoreOffer[] {
  const LEGACY_TOOL_CATEGORY: Record<string, FarmCategoryId> = {
    cultivator: "cultivator",
    farmplow: "plow",
    seeder: "seeder",
    fertilizer: "sprayer",
    roller: "roller",
    graintrailer: "tipper",
    spreader: "grassseeder",
  };
  const emojiOf = (c: FarmCategoryId) => farmCategory(c)?.emoji;
  return [
    ...farmMachines.map(([k, l, p, emoji, blurb]) =>
      offer("farmDealer", k, l, p, "vehicle", {
        emoji,
        blurb,
        category: BASE_MACHINE_CATEGORY[k],
      }),
    ),
    // Every FS25 model drives on a base ride and keeps its own name and paint.
    ...FARM_MACHINES.map((m) =>
      offer("farmDealer", m.id, `${m.make} ${m.model}`, m.price, "vehicle", {
        rideType: m.base,
        model: m.id,
        color: brandLook(m.make).paint,
        emoji: emojiOf(m.category),
        blurb: m.blurb,
        category: m.category,
      }),
    ),
    // No `capacity`: that field means rides carried, and grain is not a ride.
    ...farmImplements.map(([k, l, p, emoji, blurb]) =>
      offer("farmDealer", k, l, p, "trailer", {
        emoji,
        blurb,
        category: LEGACY_TOOL_CATEGORY[k],
      }),
    ),
    ...FARM_TOOLS.map((t) =>
      offer("farmDealer", t.id, `${t.make} ${t.model}`, t.price, "trailer", {
        color: t.paint,
        emoji: emojiOf(t.category),
        blurb: t.blurb,
        category: t.category,
      }),
    ),
    offer("farmDealer", "mower", "Pull-Behind Mower", 8000, "trailer", {
      emoji: "\u{1F33F}",
      blurb: "Hitch it, turn it on and cut the tall grass.",
      category: "mower",
    }),
    ...FARM_MOWERS.map((m) =>
      offer("farmDealer", m.id, `${m.make} ${m.model}`, m.price, "trailer", {
        rideType: "mower",
        model: m.id,
        color: m.paint,
        emoji: "\u{1F33F}",
        blurb: m.blurb,
        category: "mower",
      }),
    ),
    ...FARM_SUPPLIES.map((b) =>
      offer("farmDealer", b.key, b.label, b.price, "gear", {
        emoji: b.emoji,
        blurb: b.blurb,
        category: "supplies",
      }),
    ),
    ...farmSupplies("farmDealer").map((o) => ({ ...o, category: "supplies" as const })),
  ];
}

export const OFFERS: readonly StoreOffer[] =
  Object.values(STORE_CATALOGS).flat();
export function findOffer(id: string): StoreOffer | undefined {
  return OFFERS.find((o) => o.id === id);
}

export const WATER_VEHICLES = [
  "boat",
  "pontoon",
  "jetski",
  "canoe",
  "sailboat",
  "tugboat",
  "minifishingboat",
  "fishingboat",
  "yacht",
] as const;
export const AIR_VEHICLES = [
  "plane",
  "heli",
  "biplane",
  "chopper",
  "jet",
  "airliner",
] as const;
/**
 * What the $1,000,000 Aircraft Package hands over: every aircraft except the
 * airliner, which is sold on its own at the Fly Store.
 */
export const PACKAGE_AIRCRAFT = AIR_VEHICLES.filter((type) => type !== "airliner");
/**
 * Which aircraft the package still has to hand over: every type in
 * PACKAGE_AIRCRAFT the kid does not have yet. A yacht's helicopter belongs to the
 * yacht (its id carries ":toy:"), so it never counts as owning one.
 */
export function missingPackageAircraft(
  fleet: Record<string, { id: string; type: string }>,
): string[] {
  const owned = new Set(
    Object.values(fleet)
      .filter((v) => !v.id.includes(":toy:"))
      .map((v) => v.type),
  );
  return PACKAGE_AIRCRAFT.filter((type) => !owned.has(type));
}
export const TRAILER_TYPES = [
  "trailer",
  "boattrailer",
  "megatrailer",
  "mower",
  "camper",
  "plow",
  "lumbertrailer",
  ...IMPLEMENT_IDS,
  // The FS25-style farm store's tools (lib/farmModels.ts FARM_TOOLS).
  ...FARM_TOOL_TYPES,
  // RV Town's campers and tents (lib/rvTownData.ts).
  ...RV_TRAILERS,
  ...TENT_TYPES,
] as const;
export function isWaterVehicle(type: string): boolean {
  return (WATER_VEHICLES as readonly string[]).includes(type);
}
export function isAirVehicle(type: string): boolean {
  return (AIR_VEHICLES as readonly string[]).includes(type);
}
export function isTrailer(type: string): boolean {
  return (TRAILER_TYPES as readonly string[]).includes(type);
}
export function isLandVehicle(type: string): boolean {
  return [
    ...cars.map((c) => c[0]),
    ...farmMachines.map((m) => m[0]),
    ...BIKES.map((b) => b[0]),
    "bike",
    // RV Town's motorhomes (the Class C "rv" is in `cars`).
    "classa",
    "classb",
  ].includes(type);
}

/** Original buyPrice uses boat-dealer prices before Anything Store prices. */
export function resalePrice(type: string): number {
  if (type === "plow") return 0;
  if (isTrailer(type))
    return type === "mower"
      ? 8000
      : (farmImplements.find((f) => f[0] === type)?.[2] ??
          farmTool(type)?.price ??
          5000);
  const bike = BIKES.find((b) => b[0] === type);
  if (bike) return bike[3];
  return (
    cars.find((c) => c[0] === type)?.[2] ??
    farmMachines.find((m) => m[0] === type)?.[2] ??
    boats.find((b) => b[0] === type)?.[2] ??
    aircraft.find((a) => a[0] === type)?.[2] ??
    (type === "yacht" ? 10000000 : 0)
  );
}

/**
 * What a farm model is worth new, when it rides on its own base type
 * (lib/farmModels.ts). Undefined for anything else, or a model saved on the
 * wrong base, so a hand-edited save can never sell a cheap ride dear.
 */
export function farmModelPrice(type: string, model: string | null | undefined): number | undefined {
  if (!model) return undefined;
  const m = farmMachine(model);
  if (m) return m.base === type ? m.price : undefined;
  const mower = FARM_MOWERS.find((x) => x.id === model);
  return mower && type === "mower" ? mower.price : undefined;
}

/** Phone navigation is local pretend content, matching the original twelve apps. */
export const PHONE_APPS = [
  { id: "amazon", label: "Amazon", icon: "📦" },
  { id: "hunting", label: "Hunting Sim", icon: "🌽" },
  { id: "calculator", label: "Calculator", icon: "🧮" },
  { id: "gps", label: "GPS", icon: "🧭" },
  { id: "maps", label: "Maps", icon: "🗺️" },
  { id: "disney", label: "Disney+", icon: "✨" },
  { id: "youtube", label: "YouTube", icon: "📺" },
  { id: "games", label: "Games", icon: "🎮" },
  { id: "music", label: "Music", icon: "🎵" },
  { id: "weather", label: "Weather", icon: "☀️" },
  { id: "firetruck", label: "Fire Truck", icon: "🚒" },
  { id: "photos", label: "Photos", icon: "📷" },
  // Only on the home screen once you own a Tesla (components/ui/phone/TeslaApp.tsx).
  { id: "tesla", label: "Tesla", icon: "🚘" },
] as const;
export const AMAZON_STORES: readonly StoreId[] = [
  "anyStore",
  "dealership",
  "boatDealer",
  "huntStore",
  "saddleShop",
  "flyStore",
  "bucketShop",
  "bikeStore",
  "farmDealer",
  "buckys",
];
export const PAINT_COLORS = [
  "#e0241f",
  "#ff8a2e",
  "#ffd23f",
  "#5fc25f",
  "#1f9bd8",
  "#3a3fae",
  "#a78bfa",
  "#ff5fa2",
  "#1a1a1a",
  "#f4f4f4",
  "#8a5a2a",
  "#00c2a0",
] as const;
export const LAND_PRICE = 6000;
export const LAND_UPGRADE_PRICES = [8000, 15000, 25000, 40000] as const;
export const LAND_SIZE_MULTIPLIERS = [1, 1.35, 1.8, 2.3, 2.8] as const;
export const BUILD_PRICES = {
  garage: 3000,
  trophy: 3000,
  "house-small": 4000,
  "house-medium": 10000,
  "house-huge": 25000,
} as const;
