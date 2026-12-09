/**
 * The real make and model of every ride, and how its badge is drawn.
 *
 * Hank's words: "Make sure every single car has the right car brand on the
 * front, and search up what car brand each car has for the name. If it could
 * be a couple of brands and you don't know which one to pick, pick the one
 * that looks the coolest."
 *
 * Every pick below matches the shape of our model: the pickup is a heavy-duty
 * crew cab (Ford F-250 Super Duty), the supercar is a knife-nosed mid-engine
 * wedge (Lamborghini Huracan), the muscle coupe has round lamps set in a wide
 * grille (Dodge Challenger), the stock car is a NASCAR Cup car (Chevrolet
 * Camaro ZL1), the big rig is a long-hood conventional (Peterbilt 389), and
 * so on. Badges are OUR OWN drawings (simple shapes and lettering in each
 * brand's colors); no real logo artwork is copied.
 *
 * Pure data, no imports, so every part of the game can read it.
 */

import { brandLook, FARM_MACHINES, FARM_MOWERS } from "./farmModels";

/** How a badge is drawn on its little canvas (components/models/badges.tsx). */
export type BadgeArt =
  /** A filled oval with a rim and lettering inside (Ford, Peterbilt). */
  | { shape: "oval"; fill: string; rim: string; ink: string; text: string; script?: boolean }
  /** Plain lettering, no background (chrome letters on a grille). */
  | { shape: "text"; ink: string; text: string; outline?: string; italic?: boolean }
  /** Lettering on a rounded box (KTM, Polaris). */
  | { shape: "box"; fill: string; ink: string; text: string; rim?: string }
  /** A gold bowtie (Chevrolet). */
  | { shape: "bowtie"; fill: string; rim: string }
  /** The stylized T (Tesla). */
  | { shape: "tesla"; ink: string }
  /** A shield with lettering (Lamborghini, Case IH style). */
  | { shape: "shield"; fill: string; rim: string; ink: string; text: string }
  /** A leaping deer in a two-color shield (John Deere style, our own drawing). */
  | { shape: "deer"; fill: string; ink: string };

/** One badge on the body. Heights are a share of the body's height. */
export type BadgeSpot = {
  art: BadgeArt;
  /** Badge width in meters (height follows the canvas shape). */
  width: number;
  /** Height on the body, 0 = bottom of the body, 1 = top. */
  at: number;
  /** Sideways nudge in meters (0 = centered). */
  x?: number;
};

/** A nameplate on both flanks (doors, fenders, the side of a tank). */
export type SidePlate = BadgeSpot & {
  /** Where along the body, -1 = tail, 1 = nose. */
  along: number;
};

export type Brand = {
  make: string;
  model: string;
  /** What a kid sees everywhere: "Ford F-250 Super Duty". */
  name: string;
  /** What kind of ride it is, in kid words. */
  kind: string;
  /** Electric rides charge instead of filling up with gas. */
  electric?: boolean;
  /** Pedal bikes use no fuel at all. */
  pedal?: boolean;
  front?: BadgeSpot;
  rear?: BadgeSpot;
  sides?: SidePlate[];
};

// Brand palettes, picked to read like each real brand at a glance.
const FORD_BLUE = "#133a7c";
const CHROME = "#e8ecef";
const JD_GREEN = "#367c2b";
const JD_YELLOW = "#ffde00";

const ford: BadgeArt = { shape: "oval", fill: FORD_BLUE, rim: CHROME, ink: "#ffffff", text: "Ford", script: true };
const deer: BadgeArt = { shape: "deer", fill: JD_GREEN, ink: JD_YELLOW };
const deerText: BadgeArt = { shape: "box", fill: JD_GREEN, ink: JD_YELLOW, text: "JOHN DEERE" };
const chevy: BadgeArt = { shape: "bowtie", fill: "#d9a92a", rim: CHROME };

/** Every land ride the game can drive, by vehicle id. */
export const LAND_BRANDS: Record<string, Brand> = {
  atv: {
    make: "Polaris",
    model: "Sportsman 570",
    name: "Polaris Sportsman 570",
    kind: "Quad",
    front: { art: { shape: "text", ink: "#ffffff", text: "POLARIS", outline: "#1b1b1b" }, width: 0.32, at: 0.42 },
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "SPORTSMAN", outline: "#1b1b1b" }, width: 0.36, at: 0.4, along: 0.7 }],
  },
  utv: {
    make: "Can-Am",
    model: "Maverick X3",
    name: "Can-Am Maverick X3",
    kind: "Side-by-Side",
    front: { art: { shape: "box", fill: "#151515", ink: "#ffd200", text: "CAN-AM" }, width: 0.34, at: 0.42 },
    rear: { art: { shape: "text", ink: "#ffffff", text: "MAVERICK X3", outline: "#151515" }, width: 0.5, at: 0.45 },
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "MAVERICK X3", outline: "#151515" }, width: 0.7, at: 0.42, along: 0.55 }],
  },
  truck: {
    make: "Ford",
    model: "F-250 Super Duty",
    name: "Ford F-250 Super Duty",
    kind: "Pickup Truck",
    // On the dark band across the middle of the grille, and the tailgate top.
    front: { art: ford, width: 0.34, at: 0.52 },
    rear: { art: ford, width: 0.3, at: 0.6 },
    sides: [
      // F-250 up on the front door edge, SUPER DUTY low on the front fender
      // behind the wheel, like the 2023 truck.
      { art: { shape: "text", ink: CHROME, text: "F-250", outline: "#2b2f33", italic: true }, width: 0.22, at: 0.58, along: 0.62 },
      { art: { shape: "text", ink: CHROME, text: "SUPER DUTY", outline: "#2b2f33" }, width: 0.42, at: 0.42, along: 0.6 },
    ],
  },
  moto: {
    make: "KTM",
    model: "500 EXC-F",
    name: "KTM 500 EXC-F",
    kind: "Dirt Bike",
    // On the radiator shroud, ahead of the rider's knee.
    sides: [{ art: { shape: "box", fill: "#ff6600", ink: "#111111", text: "KTM" }, width: 0.22, at: 0.6, along: 0.25 }],
  },
  lambo: {
    make: "Lamborghini",
    model: "Huracan",
    name: "Lamborghini Huracan",
    kind: "Super Car",
    front: { art: { shape: "shield", fill: "#111111", rim: "#d4af37", ink: "#d4af37", text: "L" }, width: 0.12, at: 0.52 },
    rear: { art: { shape: "text", ink: CHROME, text: "LAMBORGHINI", outline: "#111111" }, width: 0.7, at: 0.5 },
  },
  semi: {
    make: "Peterbilt",
    model: "389",
    name: "Peterbilt 389",
    kind: "18-Wheeler",
    front: { art: { shape: "oval", fill: "#b3121d", rim: CHROME, ink: "#ffffff", text: "PETERBILT" }, width: 0.62, at: 0.46 },
    sides: [{ art: { shape: "text", ink: CHROME, text: "389", outline: "#222222" }, width: 0.3, at: 0.6, along: 0.6 }],
  },
  firetruck: {
    make: "Pierce",
    model: "Enforcer",
    name: "Pierce Enforcer Fire Truck",
    kind: "Fire Truck",
    front: { art: { shape: "text", ink: CHROME, text: "PIERCE", outline: "#5a0b0b" }, width: 0.7, at: 0.42 },
    sides: [{ art: { shape: "box", fill: "#f2c230", ink: "#8a0f0f", text: "FIRE DEPT" }, width: 1.3, at: 0.5, along: 0.1 }],
  },
  monster: {
    make: "Ram",
    model: "2500",
    name: "Ram 2500 Monster Truck",
    kind: "Monster Truck",
    front: { art: { shape: "text", ink: CHROME, text: "RAM", outline: "#1d1d1d" }, width: 0.5, at: 0.6 },
    rear: { art: { shape: "text", ink: CHROME, text: "RAM", outline: "#1d1d1d" }, width: 0.5, at: 0.66 },
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "MONSTER", outline: "#111111", italic: true }, width: 1.1, at: 0.52, along: 0.1 }],
  },
  racecar: {
    make: "Chevrolet",
    model: "Camaro ZL1",
    name: "Chevrolet Camaro ZL1 Race Car",
    kind: "Race Car",
    front: { art: chevy, width: 0.26, at: 0.45 },
    rear: { art: chevy, width: 0.22, at: 0.55 },
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "CAMARO", outline: "#101820", italic: true }, width: 0.7, at: 0.42, along: 0.62 }],
  },
  muscle: {
    make: "Dodge",
    model: "Challenger SRT Hellcat",
    name: "Dodge Challenger SRT Hellcat",
    kind: "Muscle Car",
    front: { art: { shape: "text", ink: CHROME, text: "DODGE", outline: "#c8102e" }, width: 0.4, at: 0.52 },
    rear: { art: { shape: "text", ink: CHROME, text: "CHALLENGER", outline: "#111111" }, width: 0.66, at: 0.6 },
    sides: [{ art: { shape: "text", ink: "#c8102e", text: "HELLCAT", outline: "#111111", italic: true }, width: 0.5, at: 0.55, along: 0.62 }],
  },
  tractor: {
    make: "John Deere",
    model: "5075E",
    name: "John Deere 5075E",
    kind: "Tractor",
    front: { art: deer, width: 0.24, at: 0.36 },
    sides: [{ art: deerText, width: 0.62, at: 0.47, along: 0.5 }],
  },
  rv: {
    make: "Winnebago",
    model: "Minnie Winnie",
    name: "Winnebago Minnie Winnie",
    kind: "Camper RV",
    front: { art: ford, width: 0.32, at: 0.3 },
    rear: { art: { shape: "text", ink: "#2c3e63", text: "WINNEBAGO", outline: "#ffffff" }, width: 1.2, at: 0.45 },
    sides: [{ art: { shape: "text", ink: "#2c3e63", text: "Winnebago", outline: "#ffffff", italic: true }, width: 1.6, at: 0.62, along: -0.1 }],
  },
  // RV Town's own motorhomes (lib/rvTownData.ts): the store's house brand.
  classa: {
    make: "RV Town",
    model: "Class A Voyager",
    name: "RV Town Class A Voyager",
    kind: "Class A Motorhome",
    front: { art: { shape: "text", ink: "#16567f", text: "VOYAGER", outline: "#ffffff" }, width: 0.7, at: 0.3 },
    rear: { art: { shape: "text", ink: "#16567f", text: "RV TOWN", outline: "#ffffff" }, width: 1.1, at: 0.5 },
    sides: [{ art: { shape: "text", ink: "#16567f", text: "Voyager", outline: "#ffffff", italic: true }, width: 2.2, at: 0.45, along: -0.2 }],
  },
  classb: {
    make: "RV Town",
    model: "Class B Camper Van",
    name: "RV Town Class B Camper Van",
    kind: "Camper Van",
    front: { art: { shape: "text", ink: CHROME, text: "RV TOWN", outline: "#111111" }, width: 0.34, at: 0.36 },
    sides: [{ art: { shape: "text", ink: "#f2efe8", text: "Trailblazer", outline: "#111111", italic: true }, width: 1.2, at: 0.5, along: -0.3 }],
  },
  bike: {
    make: "Trek",
    model: "FX 3",
    name: "Trek FX 3",
    kind: "Bike",
    pedal: true,
    // Pedal bikes: on the down tube, ahead of the rider's knee.
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "TREK", outline: "#111111" }, width: 0.2, at: 0.42, along: 0.36 }],
  },
  kids: {
    make: "Trek",
    model: "Precaliber 20",
    name: "Trek Precaliber Kids' Bike",
    kind: "Kids' Bike",
    pedal: true,
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "TREK", outline: "#111111" }, width: 0.16, at: 0.42, along: 0.36 }],
  },
  bmx: {
    make: "Mongoose",
    model: "Legion",
    name: "Mongoose Legion BMX",
    kind: "BMX Bike",
    pedal: true,
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "MONGOOSE", outline: "#111111" }, width: 0.24, at: 0.42, along: 0.36 }],
  },
  cruiser: {
    make: "Electra",
    model: "Townie",
    name: "Electra Townie Cruiser",
    kind: "Cruiser Bike",
    pedal: true,
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "Electra", outline: "#111111", italic: true }, width: 0.22, at: 0.42, along: 0.36 }],
  },
  mtb: {
    make: "Trek",
    model: "Marlin 7",
    name: "Trek Marlin 7 Mountain Bike",
    kind: "Mountain Bike",
    pedal: true,
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "TREK", outline: "#111111" }, width: 0.2, at: 0.42, along: 0.36 }],
  },
  road: {
    make: "Specialized",
    model: "Tarmac",
    name: "Specialized Tarmac Road Bike",
    kind: "Road Bike",
    pedal: true,
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "SPECIALIZED", outline: "#111111" }, width: 0.3, at: 0.42, along: 0.36 }],
  },
  ebike: {
    make: "Trek",
    model: "FX+ 2",
    name: "Trek FX+ 2 E-Bike",
    kind: "Electric City Bike",
    electric: true,
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "TREK", outline: "#111111" }, width: 0.2, at: 0.42, along: 0.36 }],
  },
  emtb: {
    make: "Specialized",
    model: "Turbo Levo",
    name: "Specialized Turbo Levo E-MTB",
    kind: "Electric Mountain Bike",
    electric: true,
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "TURBO LEVO", outline: "#111111" }, width: 0.28, at: 0.42, along: 0.36 }],
  },
  supere: {
    make: "Sur-Ron",
    model: "Light Bee X",
    name: "Sur-Ron Light Bee X",
    kind: "Super E-Bike",
    electric: true,
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "SUR-RON", outline: "#111111" }, width: 0.26, at: 0.5, along: 0.3 }],
  },
  midtractor: {
    make: "John Deere",
    model: "6R 185",
    name: "John Deere 6R 185",
    kind: "Field Tractor",
    front: { art: deer, width: 0.3, at: 0.36 },
    sides: [{ art: deerText, width: 0.8, at: 0.47, along: 0.5 }],
  },
  bigtractor: {
    make: "Case IH",
    model: "Steiger 620",
    name: "Case IH Steiger 620",
    kind: "Giant 4WD Tractor",
    front: { art: { shape: "box", fill: "#111111", ink: "#ffffff", text: "CASE IH", rim: "#c8241c" }, width: 0.6, at: 0.42 },
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "STEIGER 620", outline: "#111111" }, width: 1.1, at: 0.6, along: 0.45 }],
  },
  combine: {
    make: "John Deere",
    model: "S790",
    name: "John Deere S790 Combine",
    kind: "Combine Harvester",
    // On the panel under the cab glass, not on the windshield.
    front: { art: deer, width: 0.36, at: 0.5 },
    sides: [{ art: deerText, width: 1.6, at: 0.72, along: -0.25 }],
  },
  bigcombine: {
    make: "Claas",
    model: "Lexion 8900",
    name: "Claas Lexion 8900 Combine",
    kind: "Mega Combine",
    front: { art: { shape: "box", fill: "#ffffff", ink: "#b0171f", text: "CLAAS" }, width: 0.6, at: 0.72 },
    sides: [{ art: { shape: "text", ink: "#ffffff", text: "LEXION 8900", outline: "#3a3d3f" }, width: 1.9, at: 0.72, along: -0.25 }],
  },
  tesla: {
    make: "Tesla",
    model: "Roadster",
    name: "Tesla Roadster",
    kind: "Electric Sports Car",
    electric: true,
    front: { art: { shape: "tesla", ink: "#d8dde2" }, width: 0.16, at: 0.5 },
    rear: { art: { shape: "text", ink: "#d8dde2", text: "T E S L A", outline: "#2a2a2a" }, width: 0.62, at: 0.62 },
  },
  // Model S, X and Y (lib/teslaModels.ts): the T on the nose and the tail,
  // TESLA spelled out across the liftgate. Our own drawn T.
  teslas: {
    make: "Tesla",
    model: "Model S",
    name: "Tesla Model S",
    kind: "Electric Sedan",
    electric: true,
    front: { art: { shape: "tesla", ink: "#d8dde2" }, width: 0.13, at: 0.42 },
    rear: { art: { shape: "tesla", ink: "#d8dde2" }, width: 0.12, at: 0.74 },
  },
  teslax: {
    make: "Tesla",
    model: "Model X",
    name: "Tesla Model X",
    kind: "Electric SUV",
    electric: true,
    front: { art: { shape: "tesla", ink: "#d8dde2" }, width: 0.14, at: 0.44 },
    rear: { art: { shape: "tesla", ink: "#d8dde2" }, width: 0.13, at: 0.68 },
  },
  cybertruck: {
    make: "Tesla",
    model: "Cybertruck",
    name: "Tesla Cybertruck",
    kind: "Electric Pickup",
    electric: true,
    front: { art: { shape: "tesla", ink: "#2a2d30" }, width: 0.12, at: 0.3 },
    rear: { art: { shape: "text", ink: "#2a2d30", text: "T E S L A", outline: "#9aa0a6" }, width: 0.9, at: 0.72 },
  },
  kingofsea: {
    make: "Tesla",
    model: "King of the Sea",
    name: "Tesla King of the Sea",
    kind: "Electric Sea Car",
    electric: true,
    // The Roadster's badges, exactly (it is a Roadster with a wave).
    front: { art: { shape: "tesla", ink: "#d8dde2" }, width: 0.16, at: 0.5 },
    rear: { art: { shape: "text", ink: "#d8dde2", text: "T E S L A", outline: "#2a2a2a" }, width: 0.62, at: 0.62 },
  },
  teslay: {
    make: "Tesla",
    model: "Model Y",
    name: "Tesla Model Y",
    kind: "Electric Crossover",
    electric: true,
    front: { art: { shape: "tesla", ink: "#d8dde2" }, width: 0.13, at: 0.44 },
    rear: { art: { shape: "tesla", ink: "#d8dde2" }, width: 0.12, at: 0.7 },
  },
};

/** Boats and aircraft get their real names too (no badge drawn on them yet). */
export const TRANSPORT_BRANDS: Record<string, Brand> = {
  boat: { make: "MasterCraft", model: "XT23", name: "MasterCraft XT23 Speedboat", kind: "Speedboat" },
  pontoon: { make: "Bennington", model: "22 SX", name: "Bennington 22 SX Pontoon", kind: "Pontoon" },
  jetski: { make: "Kawasaki", model: "Jet Ski Ultra 310X", name: "Kawasaki Jet Ski Ultra 310X", kind: "Jet Ski" },
  canoe: { make: "Old Town", model: "Discovery 169", name: "Old Town Discovery Canoe", kind: "Canoe", pedal: true },
  sailboat: { make: "Catalina", model: "22", name: "Catalina 22 Sailboat", kind: "Sailboat" },
  tugboat: { make: "Damen", model: "Stan Tug 1205", name: "Damen Stan Tug 1205", kind: "Tugboat" },
  minifishingboat: { make: "Tracker", model: "Pro Team 175", name: "Tracker Pro Team 175", kind: "Mini Fishing Boat" },
  fishingboat: { make: "Grady-White", model: "Canyon 336", name: "Grady-White Canyon 336", kind: "Fishing Boat" },
  yacht: { make: "Sunseeker", model: "90 Ocean", name: "Sunseeker 90 Ocean Yacht", kind: "Mega Yacht" },
  plane: { make: "Cessna", model: "172 Skyhawk", name: "Cessna 172 Skyhawk", kind: "Plane" },
  biplane: { make: "Stearman", model: "Model 75", name: "Stearman Model 75 Biplane", kind: "Biplane" },
  jet: { make: "Gulfstream", model: "G700", name: "Gulfstream G700 Jet", kind: "Jet" },
  airliner: { make: "Boeing", model: "737-800", name: "Boeing 737-800 Airliner", kind: "Airliner" },
  heli: { make: "Bell", model: "407", name: "Bell 407 Helicopter", kind: "Helicopter" },
  chopper: { make: "Sikorsky", model: "Black Hawk", name: "Sikorsky Black Hawk", kind: "Chopper" },
};

/*
 * The Farm Equipment store's FS25 models (lib/farmModels.ts) ride on a base
 * machine. Each wears its own make on the same badge spots as its base, in
 * its own brand colors: our own lettered plates, never a real logo.
 */
export const FARM_MODEL_BRANDS: Record<string, Brand> = {};
for (const m of FARM_MACHINES) {
  const base = LAND_BRANDS[m.base];
  const look = brandLook(m.make);
  const plate: BadgeArt = { shape: "box", fill: look.plate, ink: look.ink, text: m.make.toUpperCase() };
  const side: BadgeArt = { shape: "text", ink: "#ffffff", text: m.model.toUpperCase(), outline: "#1b1b1b" };
  FARM_MODEL_BRANDS[m.id] = {
    make: m.make,
    model: m.model,
    name: `${m.make} ${m.model}`,
    kind: base?.kind ?? "Tractor",
    ...(base?.front && { front: { ...base.front, art: plate } }),
    ...(base?.sides && { sides: base.sides.map((spot, i) => ({ ...spot, art: i ? plate : side })) }),
  };
}
/** Farm store mowers carry their real names too (no badge: they have no body panels). */
for (const m of FARM_MOWERS)
  FARM_MODEL_BRANDS[m.id] = { make: m.make, model: m.model, name: `${m.make} ${m.model}`, kind: "Mower" };

/** The brand of any ride, land, water or air. */
export function brandFor(type: string): Brand | undefined {
  return Object.hasOwn(LAND_BRANDS, type)
    ? LAND_BRANDS[type]
    : Object.hasOwn(TRANSPORT_BRANDS, type)
      ? TRANSPORT_BRANDS[type]
      : Object.hasOwn(FARM_MODEL_BRANDS, type)
        ? FARM_MODEL_BRANDS[type]
        : undefined;
}

/** The full real name of a ride ("Ford F-250 Super Duty"), if it has one. */
export function brandName(type: string): string | undefined {
  return brandFor(type)?.name;
}

/** Electric rides: they charge at an EV charger and hum instead of rumble. */
export function isElectric(type: string): boolean {
  return brandFor(type)?.electric === true;
}

/** Pedal bikes (and paddles): no gas, no charge, no engine. */
export function isPedal(type: string): boolean {
  return brandFor(type)?.pedal === true;
}
