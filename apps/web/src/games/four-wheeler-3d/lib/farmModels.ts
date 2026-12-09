/**
 * The Farm Equipment store, Farming Simulator 25 style: every category and
 * every model it sells, as one table.
 *
 * Hank: "Put all of the same farming stuff in the farming store as Farming
 * Simulator 25 has: every single last tractor, trailer that the wheat or
 * whatever goes in, and all of the things to plant it, the bags with the
 * seeds in it." The research and the full FS25 list (with what is in the
 * game so far) live in design/games/four-wheeler-3d-farm-store-fs25.md.
 *
 * Two kinds of model:
 *
 *   - MACHINES you drive (tractors, combines). Each one rides on a base
 *     machine the game already drives (`base`: tractor, midtractor,
 *     bigtractor, combine, bigcombine), so its physics, seat, hitch and
 *     harvesting all work as they do today. The fleet keeps the base as the
 *     ride type and the model id in `FleetVehicle.model`, which gives it its
 *     own name, paint, badges and price.
 *   - TOOLS you hitch (plows, seeders, tippers...). Each one is its own fleet
 *     type, registered in lib/implements.ts from this table, so its work
 *     width, its crop capacity and its drawing all come from here.
 *
 * Names follow the real machines the game shows; every badge is our own
 * drawing (lib/brands.ts, components/models/badges.tsx). No logos, no game
 * assets. Pure data with no imports, so the save schema, the shop and the
 * tests can all read it.
 */

/** Store tabs, in the order a farmer works a field. */
export type FarmGroupId =
  | "tractors"
  | "harvest"
  | "trailers"
  | "soil"
  | "planting"
  | "fertilizing"
  | "grass"
  | "supplies";

export const FARM_GROUPS: readonly { id: FarmGroupId; label: string; emoji: string }[] = [
  { id: "tractors", label: "Tractors", emoji: "\u{1F69C}" },
  { id: "harvest", label: "Harvesters", emoji: "\u{1F33E}" },
  { id: "trailers", label: "Crop Trailers", emoji: "\u{1F69B}" },
  { id: "soil", label: "Dirt Work", emoji: "⛏️" },
  { id: "planting", label: "Planting", emoji: "\u{1F331}" },
  { id: "fertilizing", label: "Fertilizing", emoji: "\u{1F4A7}" },
  { id: "grass", label: "Grass", emoji: "\u{1F33F}" },
  { id: "supplies", label: "Seeds & Bags", emoji: "\u{1F4E6}" },
];

export type FarmCategoryId =
  | "tractorS"
  | "tractorM"
  | "tractorL"
  | "harvester"
  | "tipper"
  | "auger"
  | "forage"
  | "plow"
  | "cultivator"
  | "discharrow"
  | "powerharrow"
  | "subsoiler"
  | "mulcher"
  | "seeder"
  | "planter"
  | "potatoplanter"
  | "sprayer"
  | "fertspreader"
  | "manure"
  | "slurry"
  | "roller"
  | "mower"
  | "grassseeder"
  | "supplies";

/** Every FS25 shop category the store has, with its tab and a kid sentence. */
export const FARM_CATEGORIES: readonly {
  id: FarmCategoryId;
  group: FarmGroupId;
  label: string;
  emoji: string;
  /** Everyday words a kid might search for. */
  words?: string;
}[] = [
  { id: "tractorS", group: "tractors", label: "Small Tractors", emoji: "\u{1F69C}", words: "tractor small" },
  { id: "tractorM", group: "tractors", label: "Medium Tractors", emoji: "\u{1F69C}", words: "tractor medium" },
  { id: "tractorL", group: "tractors", label: "Large Tractors", emoji: "\u{1F69C}", words: "tractor big giant 4wd" },
  { id: "harvester", group: "harvest", label: "Combine Harvesters", emoji: "\u{1F33E}", words: "combine harvester harvest" },
  { id: "tipper", group: "trailers", label: "Tipping Trailers", emoji: "\u{1F69B}", words: "tipper grain trailer crop trailer dump wagon" },
  { id: "auger", group: "trailers", label: "Auger Wagons", emoji: "\u{1F69B}", words: "auger grain cart wagon crop trailer" },
  { id: "forage", group: "trailers", label: "Forage Wagons", emoji: "\u{1F69B}", words: "forage wagon loader wagon crop trailer" },
  { id: "plow", group: "soil", label: "Plows", emoji: "⛏️", words: "plow plough" },
  { id: "cultivator", group: "soil", label: "Cultivators", emoji: "\u{1F531}", words: "cultivator till" },
  { id: "discharrow", group: "soil", label: "Disc Harrows", emoji: "\u{1F4BF}", words: "disc harrow disk" },
  { id: "powerharrow", group: "soil", label: "Power Harrows", emoji: "⚙️", words: "power harrow" },
  { id: "subsoiler", group: "soil", label: "Subsoilers", emoji: "\u{1FA9D}", words: "subsoiler ripper" },
  { id: "mulcher", group: "soil", label: "Mulchers", emoji: "\u{1F342}", words: "mulcher" },
  { id: "seeder", group: "planting", label: "Seeders", emoji: "\u{1F331}", words: "seeder seed drill sow plant" },
  { id: "planter", group: "planting", label: "Planters", emoji: "\u{1F33D}", words: "planter corn planter sow plant" },
  { id: "potatoplanter", group: "planting", label: "Potato Planters", emoji: "\u{1F954}", words: "potato planter sow plant" },
  { id: "sprayer", group: "fertilizing", label: "Sprayers", emoji: "\u{1F4A7}", words: "sprayer spray fertilizer" },
  { id: "fertspreader", group: "fertilizing", label: "Fertilizer Spreaders", emoji: "\u{1F300}", words: "fertilizer spreader" },
  { id: "manure", group: "fertilizing", label: "Manure Spreaders", emoji: "\u{1F4A9}", words: "manure spreader poop fertilizer" },
  { id: "slurry", group: "fertilizing", label: "Slurry Tankers", emoji: "\u{1F6E2}️", words: "slurry tank tanker fertilizer" },
  { id: "roller", group: "fertilizing", label: "Rollers", emoji: "\u{1F6DE}", words: "roller" },
  { id: "mower", group: "grass", label: "Mowers", emoji: "\u{1F33F}", words: "mower grass cut" },
  { id: "grassseeder", group: "grass", label: "Grass Seed Spreaders", emoji: "\u{1F300}", words: "grass seed spreader" },
  { id: "supplies", group: "supplies", label: "Seeds, Fertilizer & Lime", emoji: "\u{1F4E6}", words: "seed seeds bag big bag pallet fertilizer lime" },
];

export function farmCategory(id: string | undefined) {
  return FARM_CATEGORIES.find((c) => c.id === id);
}

/* -------------------------------------------------------------------------
 * Brand colors (our own picks to read like each make at a glance).
 * ---------------------------------------------------------------------- */

type Look = {
  /** Body paint the machine leaves the lot in. */
  paint: string;
  /** Badge plate color and lettering color. */
  plate: string;
  ink: string;
};
const L = (paint: string, plate: string, ink: string): Look => ({ paint, plate, ink });
const BRAND_LOOK: Record<string, Look> = {
  "John Deere": L("#367c2b", "#367c2b", "#ffde00"),
  "Case IH": L("#c8241c", "#111111", "#ffffff"),
  Fendt: L("#3f6b3a", "#1d2a1c", "#e7e9e4"),
  "Massey Ferguson": L("#c4271f", "#2a2c2e", "#ffffff"),
  "New Holland": L("#1f4fa0", "#ffd200", "#1f4fa0"),
  CLAAS: L("#9bc12b", "#ffffff", "#b0171f"),
  "DEUTZ-FAHR": L("#6fb33a", "#2a2c2e", "#ffffff"),
  Valtra: L("#e0b42a", "#1b1b1b", "#ffffff"),
  Kubota: L("#f07a1e", "#ffffff", "#f07a1e"),
  "STEYR": L("#d62b25", "#ffffff", "#d62b25"),
  McCormick: L("#c8271f", "#ffffff", "#c8271f"),
  Zetor: L("#d8302a", "#ffffff", "#d8302a"),
  Landini: L("#2457a7", "#ffffff", "#2457a7"),
  Versatile: L("#c8271f", "#f2c230", "#1b1b1b"),
};
export function brandLook(make: string): Look {
  return BRAND_LOOK[make] ?? L("#8a8f93", "#2a2c2e", "#ffffff");
}

/* -------------------------------------------------------------------------
 * Machines you drive.
 * ---------------------------------------------------------------------- */

export type FarmMachineBase =
  | "tractor"
  | "midtractor"
  | "bigtractor"
  | "combine"
  | "bigcombine";

export type FarmMachine = {
  /** Model id, saved as FleetVehicle.model and used as the shop key. */
  id: string;
  category: FarmCategoryId;
  make: string;
  model: string;
  /** The ride the game drives underneath (physics, seat, hitch). */
  base: FarmMachineBase;
  price: number;
  /** Real engine size, for the shop card. */
  hp: number;
  blurb: string;
  /** Combines: grain tank liters and header width meters. */
  tank?: number;
  header?: number;
  /**
   * Extra top speed in mph, given as the ride's speed upgrade when it is
   * bought. The base small tractor is the slow 2D-game tractor (6 mph); a
   * real FS25 small tractor does about 25 mph on the road.
   */
  speedBoost?: number;
};

const machine = (
  id: string,
  category: FarmCategoryId,
  make: string,
  model: string,
  base: FarmMachineBase,
  price: number,
  hp: number,
  blurb: string,
  extra: Pick<FarmMachine, "tank" | "header"> = {},
): FarmMachine => ({
  id,
  category,
  make,
  model,
  base,
  price,
  hp,
  blurb,
  ...(category === "tractorS" && { speedBoost: 14 }),
  ...extra,
});

/** Where the base models already sold at the dealer show up in the tabs. */
export const BASE_MACHINE_CATEGORY: Record<string, FarmCategoryId> = {
  midtractor: "tractorM",
  bigtractor: "tractorL",
  combine: "harvester",
  bigcombine: "harvester",
};

export const FARM_MACHINES: readonly FarmMachine[] = [
  // Small tractors: quick yard tractors for small tools and the first field.
  machine("fs-jd5075e", "tractorS", "John Deere", "5075E", "tractor", 24000, 75, "A handy little tractor for small fields, the yard and a mower."),
  machine("fs-farmallc", "tractorS", "Case IH", "Farmall 110C", "tractor", 27000, 110, "Small, red and tough. Great with a 3 meter plow or a seeder."),
  machine("fs-mf5700s", "tractorS", "Massey Ferguson", "MF 5713 S", "tractor", 30000, 130, "A busy small tractor that pulls a cultivator all day."),
  machine("fs-fendt300", "tractorS", "Fendt", "314 Vario", "tractor", 34000, 142, "Smooth and strong for its size, with a stepless gearbox."),
  machine("fs-arion470", "tractorS", "CLAAS", "ARION 470", "tractor", 32000, 155, "A green and gray all-rounder with a roomy cab."),
  machine("fs-deutz6c", "tractorS", "DEUTZ-FAHR", "6135 C RVShift", "tractor", 31000, 143, "Lime green and quick on the road between fields."),
  machine("fs-zetorproxima", "tractorS", "Zetor", "PROXIMA HS 120", "tractor", 23000, 117, "The cheapest way to start farming. Small and simple."),
  machine("fs-landinirex", "tractorS", "Landini", "REX 4-120 GT", "tractor", 25000, 112, "A narrow blue tractor that fits anywhere on the farm."),
  machine("fs-jd6m", "tractorS", "John Deere", "6M 125", "tractor", 33000, 150, "A green helper with a big cab for long days."),
  machine("fs-vestrum", "tractorS", "Case IH", "Vestrum 130 CVXDrive", "tractor", 35000, 140, "A small red tractor with a smooth gearbox."),
  machine("fs-mbtrac900", "tractorS", "Mercedes-Benz", "MB-Trac 900", "tractor", 26000, 85, "A classic boxy tractor with the cab in the middle."),
  // Medium tractors: the workhorses.
  machine("fs-puma240", "tractorM", "Case IH", "Puma 240 CVX", "midtractor", 72000, 240, "A big red workhorse for 6 meter tools and heavy trailers."),
  machine("fs-fendt724", "tractorM", "Fendt", "724 Vario", "midtractor", 82000, 240, "Fast, comfy and strong. Farmers love this one."),
  machine("fs-t7lwb", "tractorM", "New Holland", "T7.315 LWB", "midtractor", 76000, 300, "Long and blue, it pulls a full seeder up any hill."),
  machine("fs-mf7s", "tractorM", "Massey Ferguson", "MF 7S.210", "midtractor", 66000, 210, "A tough red tractor for every job on the farm."),
  machine("fs-valtrat", "tractorM", "Valtra", "T235 Direct", "midtractor", 70000, 271, "Yellow and strong, with a seat that can turn around."),
  machine("fs-kubotam8", "tractorM", "Kubota", "M8-201", "midtractor", 62000, 200, "Bright orange and easy to drive. A great first big tractor."),
  machine("fs-deutz7", "tractorM", "DEUTZ-FAHR", "7250 TTV", "midtractor", 74000, 247, "A green machine with a huge glass cab to see your field."),
  machine("fs-steyrabsolut", "tractorM", "STEYR", "Absolut 6300 CVT", "midtractor", 75000, 300, "Red and white and full of power for big tools."),
  machine("fs-mccormickx8", "tractorM", "McCormick", "X8.680 VT-Drive", "midtractor", 79000, 310, "The strongest medium tractor here. Pulls the biggest trailers."),
  machine("fs-jd6r250", "tractorM", "John Deere", "6R 250", "midtractor", 84000, 301, "The biggest 6R. Green, fast and very strong."),
  machine("fs-mt600", "tractorM", "Challenger", "MT600 Series", "midtractor", 68000, 225, "A yellow tractor built for long hours in the field."),
  machine("fs-fastrac4000", "tractorM", "JCB", "Fastrac 4220 iCON", "midtractor", 80000, 235, "The fastest tractor on the road. Yellow and gray."),
  // Large tractors: the giants for the widest tools.
  machine("fs-jd9r640", "tractorL", "John Deere", "9R 640", "bigtractor", 230000, 691, "A giant green tractor that bends in the middle. Pulls anything!"),
  machine("fs-versatile1156", "tractorL", "Versatile", "1156", "bigtractor", 150000, 470, "A classic red 4WD giant that bends in the middle."),
  machine("fs-fendt1050", "tractorL", "Fendt", "1050 Vario", "bigtractor", 210000, 517, "The strongest regular tractor in the world. Huge and fast."),
  machine("fs-xerion12", "tractorL", "CLAAS", "XERION 12.650", "bigtractor", 240000, 653, "A green monster of a tractor for the very biggest farms."),
  machine("fs-nht9", "tractorL", "New Holland", "T9.700", "bigtractor", 195000, 645, "A blue 4WD giant for 12 meter tools and the biggest wagons."),
  machine("fs-jd8r", "tractorL", "John Deere", "8R 410", "bigtractor", 170000, 458, "A huge green row-crop tractor for wide planters."),
  machine("fs-magnum", "tractorL", "Case IH", "Magnum 400", "bigtractor", 165000, 435, "A big red tractor that never gets tired."),
  machine("fs-mf9s", "tractorL", "Massey Ferguson", "MF 9S.425", "bigtractor", 160000, 425, "Massey's biggest tractor. Red and mighty."),
  // Combines: header and grain tank included.
  machine("fs-axialflow", "harvester", "Case IH", "Axial-Flow 7160", "combine", 140000, 460, "A red combine with a 6 meter header. Cut ripe crops and fill the tank!", { tank: 8000, header: 6 }),
  machine("fs-cr890", "harvester", "New Holland", "CH7.70", "combine", 130000, 374, "A blue combine that fits narrow field gates.", { tank: 8000, header: 6 }),
  machine("fs-mf8570", "harvester", "Massey Ferguson", "MF 8570", "combine", 110000, 250, "An old-school red combine. The cheapest way to harvest.", { tank: 8000, header: 6 }),
  machine("fs-lexion6900", "harvester", "CLAAS", "LEXION 6900", "combine", 170000, 507, "A green and white combine that eats wheat fast.", { tank: 8000, header: 6 }),
  machine("fs-evion", "harvester", "CLAAS", "EVION 450", "combine", 120000, 258, "A small CLAAS combine for small fields.", { tank: 8000, header: 6 }),
  machine("fs-jds7", "harvester", "John Deere", "S7 700", "combine", 175000, 625, "A green combine with a huge grain tank.", { tank: 8000, header: 6 }),
  machine("fs-jdx9", "harvester", "John Deere", "X9 1100", "bigcombine", 360000, 690, "A giant green combine with a super wide header.", { tank: 14000, header: 9 }),
  machine("fs-cr11", "harvester", "New Holland", "CR11", "bigcombine", 340000, 775, "One of the biggest combines ever built. Blue and huge!", { tank: 14000, header: 9 }),
  machine("fs-af11", "harvester", "Case IH", "AF11", "bigcombine", 345000, 775, "A giant red combine. Its tank fills a big trailer in one go.", { tank: 14000, header: 9 }),
  machine("fs-lexion8000", "harvester", "CLAAS", "LEXION 8900", "bigcombine", 330000, 790, "The biggest CLAAS combine on tracks of power.", { tank: 14000, header: 9 }),
];

export function farmMachine(id: string | null | undefined): FarmMachine | undefined {
  return id ? FARM_MACHINES.find((m) => m.id === id) : undefined;
}
export const farmMachineName = (m: FarmMachine) => `${m.make} ${m.model}`;

/* -------------------------------------------------------------------------
 * Tools you hitch.
 * ---------------------------------------------------------------------- */

/** How a tool is drawn (components/models/ImplementModel.tsx). */
export type ToolFamily =
  | "cultivator"
  | "plow"
  | "seeder"
  | "sprayer"
  | "roller"
  | "tipper"
  | "discharrow"
  | "powerharrow"
  | "subsoiler"
  | "mulcher"
  | "planter"
  | "potatoplanter"
  | "discspreader"
  | "manure"
  | "slurry"
  | "auger"
  | "forage";

/** What a pass of the tool does to a field (the same words as lib/implements.ts). */
export type ToolWork = "cultivate" | "plow" | "sow" | "fertilize" | "roll" | "haul";

export const FAMILY_WORK: Record<ToolFamily, ToolWork> = {
  cultivator: "cultivate",
  discharrow: "cultivate",
  powerharrow: "cultivate",
  mulcher: "cultivate",
  plow: "plow",
  subsoiler: "plow",
  seeder: "sow",
  planter: "sow",
  potatoplanter: "sow",
  sprayer: "fertilize",
  discspreader: "fertilize",
  manure: "fertilize",
  slurry: "fertilize",
  roller: "roll",
  tipper: "haul",
  auger: "haul",
  forage: "haul",
};

export type FarmTool = {
  /** Fleet type and shop key. */
  id: string;
  category: FarmCategoryId;
  make: string;
  model: string;
  family: ToolFamily;
  /** Meters worked in one pass (also how wide it is drawn). */
  workWidth: number;
  /** Meters from the hitch eye to the back of the tool. */
  length: number;
  price: number;
  blurb: string;
  paint: string;
  /** Crop trailers: liters it holds. */
  capacity?: number;
  /** Seeders and fertilizer tools: field cells one full hopper covers. */
  hopper?: number;
};

const tool = (
  id: string,
  category: FarmCategoryId,
  make: string,
  model: string,
  family: ToolFamily,
  workWidth: number,
  price: number,
  paint: string,
  blurb: string,
  extra: Partial<Pick<FarmTool, "capacity" | "hopper" | "length">> = {},
): FarmTool => ({
  id,
  category,
  make,
  model,
  family,
  workWidth,
  length: extra.length ?? defaultLength(family, workWidth, extra.capacity),
  price,
  blurb,
  paint,
  ...(extra.capacity !== undefined && { capacity: extra.capacity }),
  ...(extra.hopper !== undefined && { hopper: extra.hopper }),
});

/** A sensible body length per kind of tool, so the hitch and the lot fit it. */
function defaultLength(family: ToolFamily, width: number, capacity = 0): number {
  switch (family) {
    case "tipper":
      return Math.round((3.4 + capacity / 6500) * 10) / 10;
    case "auger":
      return Math.round((4.2 + capacity / 9000) * 10) / 10;
    case "forage":
      return Math.round((5 + capacity / 9000) * 10) / 10;
    case "manure":
    case "slurry":
      return 5.4;
    case "sprayer":
    case "discspreader":
      return 3.6;
    case "seeder":
    case "planter":
    case "potatoplanter":
      return width > 6 ? 4.2 : 3.2;
    case "plow":
    case "subsoiler":
      return width > 4 ? 4.4 : 3.2;
    default:
      return width > 6 ? 3.4 : 2.6;
  }
}

/** One Seed or Fertilizer Big Bag covers this many 4 m cells (16,000 square meters). */
export const BIG_BAG_CELLS = 1000;

export const FARM_TOOLS: readonly FarmTool[] = [
  // Crop trailers: tippers.
  tool("tipper-8", "tipper", "Farmtech", "EDK 650", "tipper", 2.4, 8000, "#2f6fb0", "A small tipping trailer. Holds 8,000 liters of any crop.", { capacity: 8000 }),
  tool("tipper-12", "tipper", "Krampe", "Halfpipe HP 20", "tipper", 2.5, 13000, "#d9d4c4", "A round-bottom tipper that dumps clean. 12,100 liters.", { capacity: 12100 }),
  tool("tipper-19", "tipper", "Brantner", "Z 18051/2 XXL", "tipper", 2.55, 20000, "#e6e2d6", "A big tandem tipper for a combine's whole tank, twice. 19,600 liters.", { capacity: 19600 }),
  tool("tipper-29", "tipper", "Fliegl", "ASW 271", "tipper", 2.55, 28000, "#c8241c", "A long tipper with three axles. 29,500 liters!", { capacity: 29500 }),
  tool("tipper-37", "tipper", "Krampe", "Big Body 750 S", "tipper", 2.55, 36000, "#d9d4c4", "A giant tipper for the biggest harvest. 37,500 liters.", { capacity: 37500 }),
  tool("tipper-46", "tipper", "Brantner", "TR 34090/2 PT+", "tipper", 2.55, 44000, "#e6e2d6", "The biggest tipper in the store: 46,000 liters of crop!", { capacity: 46000 }),
  tool("tipper-18", "tipper", "Rudolph", "DK 280 RP", "tipper", 2.5, 18000, "#2a8a3a", "A green dropside tipper. 18,500 liters.", { capacity: 18500 }),
  tool("tipper-24", "tipper", "Rudolph", "TDK 301 RA", "tipper", 2.55, 24000, "#2a8a3a", "A tandem tipper with tall sides. 24,500 liters.", { capacity: 24500 }),
  tool("tipper-28", "tipper", "Farmtech", "DDK 2400", "tipper", 2.55, 27000, "#2f6fb0", "A blue double tipper. 28,000 liters.", { capacity: 28000 }),
  tool("tipper-32", "tipper", "Bunning", "Series 140", "tipper", 2.55, 31000, "#2a8a3a", "A long green tipper. 31,900 liters.", { capacity: 31900 }),
  // Auger wagons (grain carts): drive beside the combine, then pour into trailers.
  tool("auger-30", "auger", "Demco", "850 Grain Cart", "auger", 3.2, 30000, "#c8241c", "A grain cart with an auger arm. 30,000 liters.", { capacity: 30000 }),
  tool("auger-33", "auger", "BERGMANN", "GTW 330", "auger", 3.2, 34000, "#2f8a3a", "A green overloading wagon with a folding auger. 33,000 liters.", { capacity: 33000 }),
  tool("auger-41", "auger", "J&M", "X-Tended Reach 1112", "auger", 3.3, 42000, "#2f62b0", "A long reach auger so you never miss the trailer. 41,400 liters.", { capacity: 41400 }),
  tool("auger-24", "auger", "Hawe", "KUW 2000", "auger", 3.0, 24000, "#2a8a3a", "A small overloading wagon. 24,000 liters.", { capacity: 24000 }),
  tool("auger-70", "auger", "Elmer's", "HaulMaster", "auger", 3.4, 66000, "#c8241c", "A giant cart with a side auger. 70,000 liters.", { capacity: 70000 }),
  tool("auger-88", "auger", "Brandt", "2500 DXT", "auger", 3.6, 80000, "#c8241c", "A gigantic grain cart. 88,000 liters, more than ten tank loads!", { capacity: 88000 }),
  // Forage wagons: high sides with a pickup; here they carry any crop too.
  tool("forage-16", "forage", "PÖTTINGER", "BOSS ALPIN 251", "forage", 2.4, 14000, "#2a8a3a", "A small high-sided wagon. Carries 16,100 liters of crop.", { capacity: 16100 }),
  tool("forage-26", "forage", "PÖTTINGER", "FARO 4010 D", "forage", 2.55, 24000, "#2a8a3a", "A loading wagon with tall sides. 26,000 liters.", { capacity: 26000 }),
  tool("forage-40", "forage", "Fendt", "Tigo 75 VR D", "forage", 2.55, 38000, "#3f6b3a", "A huge loading wagon. 40,500 liters of crop.", { capacity: 40500 }),
  tool("forage-35", "forage", "Schuitemaker", "Rapide 580V", "forage", 2.55, 33000, "#e8e4d8", "A white loading wagon. 35,000 liters.", { capacity: 35000 }),
  tool("forage-47", "forage", "PÖTTINGER", "JUMBO 8450 DB", "forage", 2.55, 44000, "#2a8a3a", "The biggest loading wagon. 47,300 liters.", { capacity: 47300 }),
  // Plows.
  tool("plow-2", "plow", "LEMKEN", "Juwel 6 M V", "plow", 2, 8000, "#2f62b0", "A small three-share plow. Plowed fields grow more."),
  tool("plow-25", "plow", "AGROMASZ", "POV 5 XL", "plow", 2.5, 10000, "#e05a1e", "Five shares that flip the dirt over."),
  tool("plow-42", "plow", "PÖTTINGER", "SERVO T 6000 P", "plow", 4.2, 19000, "#2a8a3a", "A long trailed plow for a medium tractor."),
  tool("plow-49", "plow", "LEMKEN", "Titan 18", "plow", 4.9, 24000, "#2f62b0", "A giant 9-share plow for a big tractor."),
  tool("plow-6", "plow", "Kverneland", "PW 100 - 12", "plow", 6, 32000, "#c8241c", "Twelve shares! Plows a field in no time."),
  // Cultivators.
  tool("cult-3", "cultivator", "Knoche", "ECO-CULTIVATOR 300", "cultivator", 3, 8000, "#c8241c", "A small cultivator. Loosen the dirt, then sow."),
  tool("cult-4", "cultivator", "AMAZONE", "Cenio 4000 Super", "cultivator", 4, 13000, "#2a8a3a", "Four meters of steel tines and a roller."),
  tool("cult-6", "cultivator", "HORSCH", "Finer 6 SL", "cultivator", 6, 18000, "#c8241c", "A wide cultivator for a medium tractor."),
  tool("cult-75", "cultivator", "KUHN", "PROLANDER 7500", "cultivator", 7.5, 22000, "#c8241c", "Folding wings and lots of tines. 7.5 meters!"),
  tool("cult-9", "cultivator", "Einböck", "TAIFUN 900 RP58", "cultivator", 9, 26000, "#2f62b0", "Nine meters wide. Needs a big tractor."),
  tool("cult-jd980", "cultivator", "John Deere", "980", "cultivator", 4, 12000, "#367c2b", "A green field cultivator with springy tines."),
  tool("cult-5", "cultivator", "LEMKEN", "Smaragd 9/500K", "cultivator", 5, 16000, "#2f62b0", "Five meters of tines and discs."),
  tool("cult-84", "cultivator", "LEMKEN", "Koralin 9-840", "cultivator", 8.4, 25000, "#2f62b0", "A big blue folding cultivator."),
  // Disc harrows.
  tool("disc-3", "discharrow", "Knoche", "CROSSMAX 300", "discharrow", 3, 9000, "#c8241c", "Two rows of spinning discs that chop and mix the dirt."),
  tool("disc-45", "discharrow", "Unia", "ARES XL", "discharrow", 4.5, 14000, "#e05a1e", "A trailed disc harrow for a medium tractor."),
  tool("disc-63", "discharrow", "Väderstad", "Carrier XL 625", "discharrow", 6.3, 21000, "#f2c230", "Fast discs, fast fields. 6.3 meters."),
  tool("disc-8", "discharrow", "Dalbo", "POWERCHAIN 800", "discharrow", 8, 26000, "#2f62b0", "Chains of discs that work 8 meters at once."),
  tool("disc-10", "discharrow", "PÖTTINGER", "Terradisc 10001T", "discharrow", 10, 34000, "#2a8a3a", "A huge folding disc harrow. 10 meters!"),
  tool("disc-105", "discharrow", "Farmet", "Softer 11 PS", "discharrow", 10.5, 36000, "#e05a1e", "An orange disc harrow, wider than a house."),
  tool("disc-12", "discharrow", "KINZE", "Mach Till 412", "discharrow", 12, 42000, "#2f62b0", "Twelve meters of discs for a giant tractor."),
  // Power harrows.
  tool("pharrow-3", "powerharrow", "HORSCH", "Kredo 3", "powerharrow", 3, 11000, "#c8241c", "Spinning tines make the finest seed bed."),
  tool("pharrow-4", "powerharrow", "SKY Agriculture", "HR 300 (4M)", "powerharrow", 4, 14000, "#e8e4d8", "A four meter power harrow."),
  tool("pharrow-6", "powerharrow", "KUHN", "HR 6040 RCS", "powerharrow", 6, 22000, "#c8241c", "A folding power harrow for big fields."),
  tool("pharrow-8", "powerharrow", "Bednar", "KATOR KN 8000Q", "powerharrow", 8, 30000, "#f2c230", "The widest power harrow in the store."),
  // Subsoilers: deep tines that count as plowing.
  tool("subsoil-2", "subsoiler", "ALPEGO", "K-Dyno 5-200", "subsoiler", 2, 8000, "#c8241c", "Deep tines that loosen the ground like a plow."),
  tool("subsoil-3", "subsoiler", "AGRISEM", "Combiplow Gold", "subsoiler", 3, 12000, "#f2c230", "Rips deep and leaves the field flat."),
  tool("subsoil-4", "subsoiler", "ALPEGO", "K-Force 400", "subsoiler", 4, 17000, "#c8241c", "Four meters of deep ripping."),
  tool("subsoil-5", "subsoiler", "ALPEGO", "K-Extreme 11-500", "subsoiler", 5, 23000, "#c8241c", "Eleven giant tines. Counts as plowing!"),
  // Mulchers: chop the stubble and work the top of the soil.
  tool("mulch-3", "mulcher", "Knoche", "SPEEDMAX 300", "mulcher", 3, 9000, "#c8241c", "Chops old stalks and stirs the top of the dirt."),
  tool("mulch-56", "mulcher", "Knoche", "SPEEDMAX 560", "mulcher", 5.6, 16000, "#c8241c", "A wide folding mulcher."),
  tool("mulch-7", "mulcher", "Bednar", "MULCHER MM 7000", "mulcher", 7, 21000, "#f2c230", "Seven meters of chopping."),
  // Seeders.
  tool("seed-3", "seeder", "HORSCH", "Versa 3 KR", "seeder", 3, 14000, "#c8241c", "A small seed drill. Fill it with a Seed Big Bag and sow.", { hopper: 1000 }),
  tool("seed-4", "seeder", "AGROMASZ", "AQUILA DRIVE 400", "seeder", 4, 18000, "#e05a1e", "A four meter seed drill with a big hopper.", { hopper: 2000 }),
  tool("seed-6", "seeder", "KUHN", "ESPRO 6000 RC", "seeder", 6, 28000, "#c8241c", "A fast six meter seeder. Holds two big bags.", { hopper: 2000 }),
  tool("seed-8", "seeder", "Köckerling", "Ultima 800", "seeder", 8, 36000, "#2a8a3a", "An eight meter seeder for a big tractor.", { hopper: 3000 }),
  tool("seed-12", "seeder", "LEMKEN", "Solitair 12", "seeder", 12, 48000, "#2f62b0", "Twelve meters! Plants a whole field in a few passes.", { hopper: 3000 }),
  tool("seed-28", "seeder", "Vredo", "DZ5 Agri Air 290", "seeder", 2.8, 12000, "#e8e4d8", "A small seeder that sows into grass. Great for small fields.", { hopper: 1000 }),
  tool("seed-5", "seeder", "PÖTTINGER", "AEROSEM VT 5000 DD", "seeder", 5, 24000, "#2a8a3a", "A five meter seed drill with a green hopper.", { hopper: 2000 }),
  tool("seed-9", "seeder", "Novag", "T-Force Plus 950", "seeder", 9, 40000, "#e05a1e", "A big no-till drill. Sows right into stubble.", { hopper: 3000 }),
  // Planters: row crops like corn, sunflowers and soybeans.
  tool("plant-45", "planter", "AMAZONE", "Precea 4500-2C", "planter", 4.5, 18000, "#2a8a3a", "A row planter for corn, sunflowers and soybeans.", { hopper: 1000 }),
  tool("plant-6", "planter", "KUHN", "MAXIMA 3 TI L", "planter", 6, 22000, "#c8241c", "Eight row units that drop seeds one by one.", { hopper: 2000 }),
  tool("plant-9", "planter", "Kverneland", "Optima RS", "planter", 9, 38000, "#c8241c", "A big folding planter for a medium tractor.", { hopper: 2000 }),
  tool("plant-12", "planter", "John Deere", "1775NT 24-Row", "planter", 12, 55000, "#367c2b", "A giant 24-row planter. Needs a big tractor.", { hopper: 3000 }),
  tool("plant-6b", "planter", "Monosem", "Valoterra TFC2", "planter", 6, 21000, "#2f62b0", "A blue row planter for corn and sunflowers.", { hopper: 2000 }),
  // Potato planters.
  tool("potplant-3", "potatoplanter", "Grimme", "GL 420", "potatoplanter", 3, 20000, "#c8241c", "Plants seed potatoes in neat ridges. Works with any seed too.", { hopper: 1000 }),
  tool("potplant-6", "potatoplanter", "Grimme", "GL 860 Compacta", "potatoplanter", 6, 34000, "#c8241c", "A wide potato planter with a big hopper.", { hopper: 2000 }),
  // Sprayers.
  tool("spray-12", "sprayer", "Hardi", "MEGA 1200L", "sprayer", 12, 12000, "#c8241c", "Long booms spray fertilizer. Fill it with a Fertilizer Big Bag.", { hopper: 1000 }),
  tool("spray-15", "sprayer", "John Deere", "R732i PowrSpray", "sprayer", 15, 22000, "#367c2b", "A trailed sprayer with 15 meter booms.", { hopper: 2000 }),
  tool("spray-18", "sprayer", "AMAZONE", "UX 5201 Super", "sprayer", 18, 30000, "#2a8a3a", "The widest sprayer in the store: 18 meters!", { hopper: 3000 }),
  tool("spray-16", "sprayer", "Berthoud", "Vantage 4300", "sprayer", 16, 26000, "#c8241c", "A red trailed sprayer with long booms.", { hopper: 2000 }),
  // Fertilizer spreaders: twin spinning discs.
  tool("fspread-10", "fertspreader", "KUHN", "ACCURA 1200", "discspreader", 10, 6000, "#c8241c", "Two spinning discs throw fertilizer far to the sides.", { hopper: 1000 }),
  tool("fspread-14", "fertspreader", "AMAZONE", "ZA-TS 3200", "discspreader", 14, 12000, "#2a8a3a", "A big mounted spreader. 14 meters wide.", { hopper: 2000 }),
  tool("fspread-12", "fertspreader", "BREDAL", "K105", "discspreader", 12, 18000, "#c8241c", "A trailed spreader with a big hopper.", { hopper: 3000 }),
  // Manure spreaders and slurry tankers: they feed the field the same way.
  tool("manure-8", "manure", "Farmtech", "Variofex 750", "manure", 8, 14000, "#2f6fb0", "Beaters fling fertilizer out the back. Fill it with a Fertilizer Big Bag.", { hopper: 1000 }),
  tool("manure-12", "manure", "Hawe", "DST 16", "manure", 12, 26000, "#2a8a3a", "A big spreader for big fields.", { hopper: 2000 }),
  tool("manure-8b", "manure", "Brantner", "TA 12050 Power Spread", "manure", 8, 17000, "#e6e2d6", "A spreader with a moving floor and spinning beaters.", { hopper: 1000 }),
  tool("slurry-12", "slurry", "Farmtech", "Supercis 800", "slurry", 12, 16000, "#2f6fb0", "A tank with a spreading boom. Fill it with a Fertilizer Big Bag.", { hopper: 1000 }),
  tool("slurry-15", "slurry", "Fliegl", "PFW 18000 MaxxLine", "slurry", 15, 28000, "#c8241c", "A giant tank on three axles.", { hopper: 2000 }),
  tool("slurry-16", "slurry", "GEA", "EL48-6D-4800", "slurry", 16, 32000, "#2a2c2e", "A black tank with a wide trailing hose boom.", { hopper: 3000 }),
  // Rollers.
  tool("roll-12", "roller", "Väderstad", "Rexius 1230", "roller", 12, 22000, "#f2c230", "A folding roller that packs the dirt flat after sowing."),
  tool("roll-16", "roller", "Brandt", "LandRoller 591A", "roller", 16, 30000, "#c8241c", "A gigantic land roller. 16 meters of heavy drums!"),
];

export const FARM_TOOL_IDS: readonly string[] = FARM_TOOLS.map((t) => t.id);

export function farmTool(id: string | null | undefined): FarmTool | undefined {
  return id ? FARM_TOOLS.find((t) => t.id === id) : undefined;
}
export const farmToolName = (t: FarmTool) => `${t.make} ${t.model}`;

/* -------------------------------------------------------------------------
 * Mowers: the same pull-behind mower the game has, in FS25 colors.
 * ---------------------------------------------------------------------- */

export const FARM_MOWERS: readonly {
  id: string;
  make: string;
  model: string;
  price: number;
  paint: string;
  blurb: string;
}[] = [
  { id: "fs-kuhngmd", make: "KUHN", model: "GMD 3123 F", price: 9000, paint: "#c8241c", blurb: "A red disc mower. Turn it on and cut the tall grass." },
  { id: "fs-samaszkdf", make: "Samasz", model: "KDF 341 S", price: 11000, paint: "#e8e4d8", blurb: "A white disc mower with a strong cutter bar." },
  { id: "fs-vermeertm", make: "Vermeer", model: "TM 1410", price: 13000, paint: "#f2c230", blurb: "A yellow trailed mower. Turn it on and mow!" },
];

/** Every model id that rides on a base ride, for FleetVehicle.model checks. */
export function isFarmModelId(id: string | null | undefined): boolean {
  return !!farmMachine(id) || FARM_MOWERS.some((m) => m.id === id);
}

/* -------------------------------------------------------------------------
 * Big bags and pallets (FS25 consumables).
 * ---------------------------------------------------------------------- */

/** Inventory keys of the big bags (lib/farmHopper.ts pours them into tools). */
export const SEED_BIG_BAG = "bigbag-seeds";
export const FERT_BIG_BAG = "bigbag-fertilizer";
export const LIME_BIG_BAG = "bigbag-lime";

export const FARM_SUPPLIES: readonly {
  key: string;
  label: string;
  price: number;
  emoji: string;
  blurb: string;
}[] = [
  {
    key: SEED_BIG_BAG,
    label: "Seed Big Bag (1,000 L)",
    price: 2900,
    emoji: "\u{1F331}",
    blurb: "Seeds for every crop. Park a seeder or planter next to it and fill it up! Then pick the crop at the field sign.",
  },
  {
    key: FERT_BIG_BAG,
    label: "Fertilizer Big Bag (1,000 L)",
    price: 2200,
    emoji: "\u{1F9EA}",
    blurb: "Fills a sprayer, a spreader, a manure spreader or a slurry tank. Fed crops grow 20% more.",
  },
  {
    key: LIME_BIG_BAG,
    label: "Lime Big Bag (10 bags)",
    price: 1300,
    emoji: "\u{1FAA8}",
    blurb: "Ten bags of lime at once. Any fertilizer tool spreads it. 10% more crop for three harvests.",
  },
];
