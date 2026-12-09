/**
 * Army Sportsmanship: the one store that sells military things.
 *
 * Hank: "There's every single army thing. There's every single car that we
 * have on the game, but in camo. You cannot buy turrets or anything like that
 * from any store. You can only buy it from there."
 *
 * Two shelves:
 *   1. MILITARY: tanks, armor, army trucks, artillery, missiles, turrets,
 *      army aircraft, drones and a patrol boat. Their type ids all start with
 *      "army-" and appear in NO other store (a test checks this).
 *   2. CAMO: a woodland camo copy of every ride and trailer in the game,
 *      generated from the game's own lists (lib/vehicles.ts, lib/catalog.ts),
 *      so a new truck at the dealership shows up here in camo by itself.
 */

import {
  AIR_VEHICLES,
  OFFERS,
  TRAILER_TYPES,
  WATER_VEHICLES,
  isAirVehicle,
  isTrailer,
  isWaterVehicle,
  resalePrice,
} from "./catalog";
import { VEHICLE_IDS, VEHICLE_TUNING, type VehicleId } from "./vehicles";

/** How a military ride moves. */
export type ArmyClass = "tracked" | "wheeled" | "turret" | "heli" | "jet" | "boat";

/** What a military ride shoots. */
export type WeaponKind =
  | "cannon"
  | "lightcannon"
  | "autocannon"
  | "mg"
  | "howitzer"
  | "missiles"
  | "flak"
  | "mortar"
  | "helirockets"
  | "jetguns"
  | "dronemissile";

export type ArmyCategory =
  | "armor"
  | "trucks"
  | "artillery"
  | "aircraft"
  | "turrets"
  | "boats"
  | "camo-cars"
  | "camo-farm"
  | "camo-bikes"
  | "camo-boats"
  | "camo-aircraft"
  | "camo-trailers";

export const ARMY_CATEGORY_LABELS: Record<ArmyCategory, string> = {
  armor: "Tanks & Armor",
  trucks: "Army Trucks",
  artillery: "Artillery & Missiles",
  aircraft: "Army Aircraft",
  turrets: "Turrets",
  boats: "Army Boats",
  "camo-cars": "Camo Cars & Trucks",
  "camo-farm": "Camo Farm Machines",
  "camo-bikes": "Camo Bikes",
  "camo-boats": "Camo Boats",
  "camo-aircraft": "Camo Aircraft",
  "camo-trailers": "Camo Trailers & Tools",
};

export type MilitarySpec = {
  type: string;
  label: string;
  price: number;
  cls: ArmyClass;
  category: ArmyCategory;
  weapon: WeaponKind;
  emoji: string;
  blurb: string;
  /** Top speed in meters per second (on land, in the air or on water). */
  speed: number;
  /** Size, for the model, the collider and parking. */
  length: number;
  width: number;
  height: number;
};

const m = (
  type: string,
  label: string,
  price: number,
  cls: ArmyClass,
  category: ArmyCategory,
  weapon: WeaponKind,
  emoji: string,
  speed: number,
  [length, width, height]: [number, number, number],
  blurb: string,
): MilitarySpec => ({
  type,
  label,
  price,
  cls,
  category,
  weapon,
  emoji,
  speed,
  length,
  width,
  height,
  blurb,
});

/** Every military-only thing. Only Army Sportsmanship sells these. */
export const MILITARY: readonly MilitarySpec[] = [
  m("army-tank", "Battle Tank", 2_500_000, "tracked", "armor", "cannon", "\u{1FA96}", 15, [7.9, 3.7, 2.4],
    "A 60 ton tank with a big 120 mm main gun. It turns in place on its tracks."),
  m("army-lighttank", "Light Tank", 1_200_000, "tracked", "armor", "lightcannon", "\u{1FA96}", 19, [6.6, 3.1, 2.2],
    "Smaller and quicker than the battle tank. Its gun reloads faster."),
  m("army-ifv", "Infantry Fighting Vehicle", 900_000, "tracked", "armor", "autocannon", "\u{1F6E1}️", 18, [6.5, 3.3, 2.6],
    "Carries a squad and has a rapid-fire autocannon on top."),
  m("army-apc", "8-Wheel Armored Carrier", 700_000, "wheeled", "armor", "mg", "\u{1F6E1}️", 22, [7.4, 2.9, 2.5],
    "Eight big wheels and thick armor. A machine gun turret on the roof."),
  m("army-humvee", "Army Jeep (Humvee)", 120_000, "wheeled", "trucks", "mg", "\u{1F699}", 26, [4.9, 2.2, 1.9],
    "The classic wide army jeep, with a roof gun ring."),
  m("army-truck", "Army Cargo Truck", 180_000, "wheeled", "trucks", "mg", "\u{1F69A}", 21, [8, 2.5, 3.2],
    "A six-wheel truck with a canvas cover for hauling gear."),
  m("army-mrap", "MRAP Armored Truck", 450_000, "wheeled", "trucks", "mg", "\u{1F69B}", 23, [6.5, 2.6, 3],
    "A tall, tough armored truck built to keep its crew safe."),
  m("army-artillery", "Self-Propelled Howitzer", 1_800_000, "tracked", "artillery", "howitzer", "\u{1F4A5}", 13, [8.6, 3.4, 3],
    "A tracked cannon that lobs shells way up high and far away."),
  m("army-missiletruck", "Missile Launcher Truck", 2_000_000, "wheeled", "artillery", "missiles", "\u{1F680}", 20, [9, 2.7, 3.3],
    "Fires a salvo of four rockets at once. Stand back!"),
  m("army-aaturret", "Anti-Aircraft Turret", 600_000, "turret", "turrets", "flak", "\u{1F3AF}", 0, [3.4, 3.4, 2.8],
    "Set it up on a sandbag ring at your base. In a war it fires all by itself."),
  m("army-mortar", "Mortar", 80_000, "turret", "turrets", "mortar", "\u{1F3AF}", 0, [1.6, 1.6, 1.4],
    "A small tube that pops shells high into the air."),
  m("army-attackheli", "Attack Helicopter", 3_000_000, "heli", "aircraft", "helirockets", "\u{1F681}", 40, [14, 3, 3.8],
    "A fast two-seat helicopter with rockets and a nose gun."),
  m("army-transportheli", "Twin-Rotor Transport Helicopter", 2_200_000, "heli", "aircraft", "mg", "\u{1F681}", 34, [15, 3.8, 5.6],
    "A big helicopter with two rotors that carries soldiers and cargo."),
  m("army-fighterjet", "Fighter Jet", 5_000_000, "jet", "aircraft", "jetguns", "\u{2708}️", 140, [15, 10, 4.5],
    "The fastest thing on the base. Cannon and missiles."),
  m("army-attackjet", "Attack Jet", 4_000_000, "jet", "aircraft", "jetguns", "\u{2708}️", 110, [16, 17, 4.4],
    "Slow and tough, with a huge nose cannon and rockets."),
  m("army-drone", "Army Drone", 250_000, "heli", "aircraft", "dronemissile", "\u{1F6F8}", 30, [3.2, 6, 1],
    "A remote scout drone that carries one small missile at a time."),
  m("army-patrolboat", "Army Patrol Boat", 400_000, "boat", "boats", "mg", "\u{1F6A4}", 18, [10, 3.2, 2.6],
    "A fast gray river boat with a gun on the front. It waits at the Marina dock."),
];

export const MILITARY_TYPES: readonly string[] = MILITARY.map((x) => x.type);

export function militarySpec(type: string): MilitarySpec | undefined {
  return MILITARY.find((x) => x.type === type);
}
/** Army rides that drive on the ground (tanks, the Humvee, army trucks...). */
export function isArmyGround(type: string): boolean {
  const cls = militarySpec(type)?.cls;
  return cls === "wheeled" || cls === "tracked";
}
/** True for every military-only ride (tanks, turrets, army jets...). */
export function isMilitaryType(type: string): boolean {
  return type.startsWith("army-") && MILITARY_TYPES.includes(type);
}

/** Farm machines and bikes get their own camo shelf. */
const FARM = new Set(["tractor", "midtractor", "bigtractor", "combine", "bigcombine"]);

/**
 * Every ride and trailer type in the game, from the game's own lists: every
 * drivable id in lib/vehicles.ts, every vehicle, trailer and plow any store
 * sells, every boat, aircraft and trailer type.
 */
export function camoTypes(): string[] {
  const set = new Set<string>();
  for (const id of VEHICLE_IDS) if (id !== "foot") set.add(id);
  // A farm store model (lib/farmModels.ts) is a name on a base ride, not a
  // ride type of its own: its base already gets a camo copy.
  for (const o of OFFERS)
    if ((o.kind === "vehicle" || o.kind === "trailer" || o.kind === "plow") && !o.model)
      set.add(o.key);
  for (const t of [...AIR_VEHICLES, ...WATER_VEHICLES, ...TRAILER_TYPES])
    set.add(t);
  return [...set];
}

/** The friendly name of a regular ride, from the stores or the roster. */
export function plainLabel(type: string): string {
  const offer = OFFERS.find(
    (o) =>
      o.key === type &&
      (o.kind === "vehicle" || o.kind === "trailer" || o.kind === "plow"),
  );
  if (offer) return offer.label;
  const tuning = VEHICLE_TUNING[type as VehicleId];
  if (tuning) return tuning.label;
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function camoCategory(type: string): ArmyCategory {
  if (isWaterVehicle(type)) return "camo-boats";
  if (isAirVehicle(type)) return "camo-aircraft";
  if (isTrailer(type)) return "camo-trailers";
  if (FARM.has(type)) return "camo-farm";
  if (type === "bike" || VEHICLE_TUNING[type as VehicleId]?.chassis.length < 2.1)
    return "camo-bikes";
  return "camo-cars";
}

/** Camo costs the normal price plus a paint job, never less than $2,000. */
export function camoPrice(type: string): number {
  const store = OFFERS.filter((o) => o.key === type).map((o) => o.price);
  const base = Math.max(resalePrice(type), ...store, 0) || 2000;
  return Math.max(2000, Math.round((base * 1.2) / 500) * 500);
}

/** One thing on the Army Sportsmanship shelves. */
export type ArmyItem = {
  /** "mil:<type>" or "camo:<type>". */
  id: string;
  /** The fleet type it becomes. */
  type: string;
  label: string;
  price: number;
  category: ArmyCategory;
  camo: boolean;
  emoji: string;
  blurb: string;
};

let catalog: ArmyItem[] | null = null;
/** The whole Army Sportsmanship catalog, military first. */
export function armyCatalog(): ArmyItem[] {
  if (catalog) return catalog;
  catalog = [
    ...MILITARY.map((x) => ({
      id: `mil:${x.type}`,
      type: x.type,
      label: x.label,
      price: x.price,
      category: x.category,
      camo: false,
      emoji: x.emoji,
      blurb: x.blurb,
    })),
    ...camoTypes().map((type) => {
      const category = camoCategory(type);
      return {
        id: `camo:${type}`,
        type,
        label: `Camo ${plainLabel(type)}`,
        price: camoPrice(type),
        category,
        camo: true,
        emoji:
          category === "camo-boats"
            ? "\u{1F6A4}"
            : category === "camo-aircraft"
              ? "\u{2708}️"
              : category === "camo-trailers"
                ? "\u{1F6DE}"
                : category === "camo-farm"
                  ? "\u{1F69C}"
                  : category === "camo-bikes"
                    ? "\u{1F6B2}"
                    : "\u{1F699}",
        blurb: `A woodland camo ${plainLabel(type)}. Same ride, army paint.`,
      };
    }),
  ];
  return catalog;
}

export function findArmyItem(id: string): ArmyItem | undefined {
  return armyCatalog().find((x) => x.id === id);
}

/** Kid-proof search: every word must appear in the name or the shelf name. */
export function searchArmy<T extends { label: string; category: ArmyCategory }>(
  items: readonly T[],
  query: string,
  category: ArmyCategory | "all" = "all",
): T[] {
  // "f250", "F-250" and "f 250" all find the F-250: compare letters and digits only.
  const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
  const words = query.split(/\s+/).map(squash).filter(Boolean);
  return items.filter((item) => {
    if (category !== "all" && item.category !== category) return false;
    const text = squash(`${item.label} ${ARMY_CATEGORY_LABELS[item.category]}`);
    return words.every((w) => text.includes(w));
  });
}

/** A ride's name in army lists: the military label or "Camo <name>". */
export function armyRideLabel(type: string, camo: boolean): string {
  const spec = militarySpec(type);
  if (spec) return spec.label;
  return camo ? `Camo ${plainLabel(type)}` : plainLabel(type);
}

/** The army shelf a ride belongs on. */
export function armyCategoryFor(type: string): ArmyCategory {
  return militarySpec(type)?.category ?? camoCategory(type);
}
