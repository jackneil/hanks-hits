/**
 * Bolt-on parts you buy at Custom Works.
 *
 * Nothing is pre-installed: every ride rolls off the lot bare and the kid
 * builds it up one $1,000 part at a time. Parts live on the vehicle as plain
 * string ids (`FleetVehicle.parts`) so the save file stays tiny and old saves
 * simply come back with an empty list.
 *
 * Everything here is pure so the shop UI, the models and the mud math can all
 * share one source of truth.
 */
import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import { isLandVehicle } from "./catalog";
import type { VehicleId } from "./vehicles";

/** Every part costs the same, so a kid never has to do price math. */
export const PART_PRICE = 1000;

/** The schema caps a vehicle at 24 parts, so the shop stops there too. */
export const MAX_PARTS = 24;

/** Which shelf a part sits on in the Customization shop. */
export type PartSection =
  | "tires"
  | "suspension"
  | "engine"
  | "lights"
  | "looks"
  | "gear"
  // One winch per ride: stock, Heavy-Duty or the Super Winch.
  | "winch"
  // Mudfest Mud Shop tire sizes: a shelf of their own, never in town.
  | "tireSize";

/** Slots hold exactly one part: buying a new one swaps the old one out. */
export type PartSlot = "tires" | "suspension" | "engine" | "tireSize" | "winch";

/** The shelves in the Mudfest Mud Shop (components/ui/MudShopPanel.tsx). */
export type MudShelf = "size" | "tread" | "lift" | "armor" | "drive" | "extras";

export type Part = {
  id: string;
  label: string;
  emoji: string;
  blurb: string;
  /** "all" means every land ride, including bikes. */
  fits: "all" | VehicleId[];
  /** Shelf in the shop. Missing means the catch-all Looks shelf. */
  section?: PartSection;
  /** Only one part per slot may be fitted at a time. */
  slot?: PartSlot;
  /** Stock parts are free, so a kid can always put their ride back. */
  free?: true;
  /** Only sold at the Mudfest Mud Shop, never at Customization in town. */
  mud?: true;
  /** Which Mud Shop shelf it sits on (mud parts and the mud-worthy regulars). */
  mudShelf?: MudShelf;
  /** A price of its own (the winch upgrades); everything else is PART_PRICE. */
  price?: number;
};

/** Rides with an engine and a frame you can bolt heavy things onto. */
const RIGS: VehicleId[] = [
  "atv",
  "utv",
  "truck",
  "moto",
  "lambo",
  "semi",
  "firetruck",
  "monster",
  "racecar",
  "muscle",
  "tractor",
  "rv",
];
/** Same list without the motorcycle, for parts that need a roof or a body. */
const BIG_RIGS: VehicleId[] = RIGS.filter((id) => id !== "moto");
/** Rides with a cab: the only ones with windows or a roof to bolt things to. */
const CABBED: VehicleId[] = BIG_RIGS.filter((id) => id !== "atv");
/** Low sporty bodies, the only ones a rear wing looks right on. */
const CARS: VehicleId[] = ["lambo", "racecar", "muscle"];
/**
 * Rides that take the Mud Shop's big tires and lifts: every rig with a
 * frame, but not the monster truck (it already rolls on 66s) or the bike.
 */
const MUD_RIGS: VehicleId[] = BIG_RIGS.filter((id) => id !== "monster");

/** Tire sizes at the Mud Shop: size in inches, how much bigger, road speed kept. */
export const TIRE_SIZES: readonly [inches: number, scale: number, roadSpeed: number, blurb: string][] = [
  [33, 1.05, 0.99, "A little taller than stock. A great first step."],
  [35, 1.1, 0.98, "Real mud tires. Clears ruts the stock ones bog in."],
  [37, 1.16, 0.97, "The classic mud size. Big, tough and still fast."],
  [40, 1.25, 0.95, "Now we're talking. Rolls right over logs."],
  [44, 1.38, 0.93, "Mud-bogger size. Floats on top of the slop."],
  [54, 1.7, 0.9, "Tractor-sized tires. Your ride stands way up tall."],
  [66, 2, 0.86, "Monster truck tires! Almost as big as the monster's."],
];
/** Suspension lifts at the Mud Shop: inches, ride height, extra travel, wading. */
export const LIFT_STAGES: readonly [inches: number, height: number, travel: number, wade: number][] = [
  [2, 0.05, 0.03, 0.1],
  [4, 0.1, 0.05, 0.2],
  [6, 0.15, 0.07, 0.3],
  [9, 0.23, 0.1, 0.45],
  [12, 0.3, 0.14, 0.6],
];

const mudPart = (part: Omit<Part, "mud">): Part => ({ ...part, mud: true });
const MUD_PARTS: Part[] = [
  mudPart({
    id: "size-stock",
    label: "Stock Size Tires",
    emoji: "🛞",
    blurb: "Back to the tire size your ride came with.",
    fits: MUD_RIGS,
    section: "tireSize",
    slot: "tireSize",
    mudShelf: "size",
    free: true,
  }),
  ...TIRE_SIZES.map(([inches, , , blurb]) =>
    mudPart({
      id: `size-${inches}`,
      label: `${inches}" Mud Tires`,
      emoji: inches >= 54 ? "🚜" : "🛞",
      blurb,
      fits: MUD_RIGS,
      section: "tireSize",
      slot: "tireSize",
      mudShelf: "size",
    }),
  ),
  ...LIFT_STAGES.map(([inches]) =>
    mudPart({
      id: `lift-${inches}`,
      label: `${inches}" Lift`,
      emoji: "🔩",
      blurb: `Raises your ride ${inches} inches. More clearance, deeper wading.`,
      fits: MUD_RIGS,
      section: "suspension",
      slot: "suspension",
      mudShelf: "lift",
    }),
  ),
  mudPart({
    id: "lift-monster",
    label: "Monster Long-Travel",
    emoji: "🦘",
    blurb: "Giant shocks with tons of travel. Your ride bounces like a monster truck!",
    fits: MUD_RIGS,
    section: "suspension",
    slot: "suspension",
    mudShelf: "lift",
  }),
  mudPart({
    id: "skid-plate",
    label: "Skid Plates",
    emoji: "🛡️",
    blurb: "Thick steel under the belly so rocks and stumps slide right off.",
    fits: BIG_RIGS,
    section: "gear",
    mudShelf: "armor",
  }),
  mudPart({
    id: "rock-sliders",
    label: "Rock Sliders",
    emoji: "🧱",
    blurb: "Steel tubes along the sides that guard the doors in deep ruts.",
    fits: CABBED,
    section: "gear",
    mudShelf: "armor",
  }),
  mudPart({
    id: "mud-flaps",
    label: "Mud Flaps",
    emoji: "🟫",
    blurb: "Rubber flaps behind the wheels. Less mud flies onto your ride.",
    fits: BIG_RIGS,
    section: "gear",
    mudShelf: "armor",
  }),
  mudPart({
    id: "winch-heavy",
    label: "Heavy Winch",
    emoji: "🪝",
    blurb: "A huge bumper winch that can drag a big truck out of a swamp.",
    fits: BIG_RIGS,
    section: "gear",
    mudShelf: "extras",
  }),
  mudPart({
    id: "lockers",
    label: "Locking Diffs",
    emoji: "🔒",
    blurb: "All four wheels turn together, so one spinning tire can't strand you.",
    fits: BIG_RIGS,
    section: "engine",
    mudShelf: "drive",
  }),
  mudPart({
    id: "portal-axles",
    label: "Portal Axles",
    emoji: "⚙️",
    blurb: "Gear boxes at each wheel lift the axles high above the mud.",
    fits: BIG_RIGS,
    section: "suspension",
    mudShelf: "drive",
  }),
  mudPart({
    id: "low-gears",
    label: "Low Gearing",
    emoji: "🐢",
    blurb: "Crawler gears: tons of pulling power in the mud, a bit slower on the road.",
    fits: BIG_RIGS,
    section: "engine",
    mudShelf: "drive",
  }),
];
/** Regular parts the Mud Shop also stocks, and the shelf each goes on. */
export const MUD_SHOP_REGULARS: Record<string, MudShelf> = {
  "tires-mud": "tread",
  "tires-paddle": "tread",
  "tires-all-terrain": "tread",
  "tires-stock": "tread",
  snorkel: "extras",
  winch: "extras",
  "winch-stock": "extras",
  "winch-hd": "extras",
  "winch-super": "extras",
  "light-bar": "extras",
  "bumper-guard": "armor",
};

export const PARTS: Part[] = [
  // Tires: one set at a time. Stock is free so nothing is ever a dead end.
  {
    id: "tires-stock",
    label: "Stock Tires",
    emoji: "🛞",
    blurb: "The regular tires your ride came with. Good at everything.",
    fits: "all",
    section: "tires",
    slot: "tires",
    free: true,
  },
  {
    id: "tires-all-terrain",
    label: "All-Terrain Tires",
    emoji: "🌎",
    blurb:
      "Do-it-all tires. Better in mud AND snow, just a hair slower on road.",
    fits: "all",
    section: "tires",
    slot: "tires",
  },
  {
    id: "tires-mud",
    label: "Mud Tires",
    emoji: "🟤",
    blurb: "Big chunky lugs that grab the goo. You barely slow down in mud!",
    fits: "all",
    section: "tires",
    slot: "tires",
  },
  {
    id: "tires-street",
    label: "Street Tires",
    emoji: "🏎️",
    blurb: "Smooth sticky slicks. Fastest on pavement, useless in the goo.",
    fits: "all",
    section: "tires",
    slot: "tires",
  },
  {
    id: "tires-paddle",
    label: "Paddle Tires",
    emoji: "🌀",
    blurb: "Giant scoops that paddle through mud and sand. Goofy on the road.",
    fits: "all",
    section: "tires",
    slot: "tires",
  },
  {
    id: "tires-no-tires",
    label: "No Tires",
    emoji: "🙃",
    blurb: "Just bare rims. Super slow, super bumpy, super funny.",
    fits: "all",
    section: "tires",
    slot: "tires",
  },
  // Suspension: how tall your ride sits and how it soaks up bumps.
  {
    id: "susp-stock",
    label: "Stock Suspension",
    emoji: "🔩",
    blurb: "The springs your ride came with. Right in the middle.",
    fits: RIGS,
    section: "suspension",
    slot: "suspension",
    free: true,
  },
  {
    id: "susp-lifted",
    label: "Lift Kit",
    emoji: "⬆️",
    blurb: "Jacks your whole ride up tall. Looks huge and wades deeper water!",
    fits: BIG_RIGS,
    section: "suspension",
    slot: "suspension",
  },
  {
    id: "susp-lowered",
    label: "Lowered Springs",
    emoji: "⬇️",
    blurb: "Slams your car down low so it sticks to the road in corners.",
    fits: CARS,
    section: "suspension",
    slot: "suspension",
  },
  {
    id: "susp-long-travel",
    label: "Long Travel Kit",
    emoji: "🦿",
    blurb: "Long soft springs that soak up whoops and big landings.",
    fits: RIGS,
    section: "suspension",
    slot: "suspension",
  },
  // Engine: one lump at a time.
  {
    id: "engine-stock",
    label: "Stock Engine",
    emoji: "⚙️",
    blurb: "The motor your ride came with. Nothing fancy, always works.",
    fits: RIGS,
    section: "engine",
    slot: "engine",
    free: true,
  },
  {
    id: "engine-turbo",
    label: "Turbo",
    emoji: "💨",
    blurb:
      "A whistling turbo that shoves in extra air. Fifteen percent faster!",
    fits: RIGS,
    section: "engine",
    slot: "engine",
  },
  {
    id: "engine-supercharger",
    label: "Supercharger",
    emoji: "🌪️",
    blurb: "A blower sticking out of the hood. Thirty percent faster. Loud!",
    fits: RIGS,
    section: "engine",
    slot: "engine",
  },
  {
    id: "engine-nitro-tank",
    label: "Big Nitro Tank",
    emoji: "🧪",
    blurb: "A fat bottle of laughing gas so your boost lasts twice as long.",
    fits: RIGS,
    section: "engine",
    slot: "engine",
  },
  {
    id: "snorkel",
    label: "Snorkel",
    emoji: "🤿",
    blurb: "A breathing tube up the side so you can splash through deep water.",
    fits: BIG_RIGS,
    section: "gear",
  },
  {
    id: "radiator",
    label: "Glow Radiator",
    emoji: "🔥",
    blurb: "A hot orange grille up front that glows all the time. So cool.",
    fits: RIGS,
    section: "gear",
  },
  {
    id: "light-bar",
    label: "Light Bar",
    emoji: "💡",
    blurb: "A row of bright lights across the roof. Night rides look awesome.",
    fits: BIG_RIGS,
    section: "lights",
  },
  {
    id: "winch",
    label: "Winch",
    emoji: "🪝",
    blurb: "A fat spool of cable on the bumper, just like the real trucks.",
    fits: BIG_RIGS,
    section: "gear",
  },
  {
    id: "roof-rack",
    label: "Roof Rack",
    emoji: "🧰",
    blurb: "A cargo basket on top for hauling your gear around.",
    fits: BIG_RIGS,
    section: "gear",
  },
  {
    id: "exhaust-stack",
    label: "Exhaust Stacks",
    emoji: "🏭",
    blurb: "Two shiny pipes sticking straight up behind the cab.",
    fits: BIG_RIGS,
    section: "gear",
  },
  {
    id: "bumper-guard",
    label: "Bumper Guard",
    emoji: "🛡️",
    blurb: "A tough steel bar across the nose so nothing dings your paint.",
    fits: BIG_RIGS,
    section: "gear",
  },
  {
    id: "rims-chrome",
    label: "Chrome Rims",
    emoji: "✨",
    blurb: "Shiny five-spoke wheels that flash in the sun. Super fancy!",
    fits: "all",
    section: "looks",
  },
  {
    id: "rims-black",
    label: "Blackout Rims",
    emoji: "⚫",
    blurb: "Murdered-out black wheels. Tough and sneaky looking.",
    fits: "all",
    section: "looks",
  },
  {
    id: "window-tint",
    label: "Window Tint",
    emoji: "🕶️",
    blurb: "Dark cool windows so nobody can see who is driving.",
    fits: CABBED,
    section: "looks",
  },
  {
    id: "racing-stripes",
    label: "Racing Stripes",
    emoji: "🏁",
    blurb: "Two bright stripes down the sides. Looks fast even parked.",
    fits: RIGS,
    section: "looks",
  },
  {
    id: "flame-decals",
    label: "Flame Decals",
    emoji: "🔥",
    blurb: "Big orange flames painted down both sides. Whoosh!",
    fits: RIGS,
    section: "looks",
  },
  {
    id: "spoiler",
    label: "Big Spoiler",
    emoji: "🪽",
    blurb: "A tall wing on the back that pushes the car down in corners.",
    fits: CARS,
    section: "looks",
  },
  {
    id: "roof-lights",
    label: "Cab Lights",
    emoji: "🟠",
    blurb: "Five little amber lights across the roof, like a real work truck.",
    fits: CABBED,
    section: "lights",
  },
  {
    id: "underglow",
    label: "Underglow",
    emoji: "🟣",
    blurb: "A purple glow under your ride. It lights up the whole ground!",
    fits: RIGS,
    section: "looks",
  },
  {
    id: "horn-train",
    label: "Train Horn",
    emoji: "📣",
    blurb: "Three fat chrome trumpets on top. The loudest badge there is.",
    fits: CABBED,
    section: "gear",
  },
];

PARTS.push(...MUD_PARTS);
/**
 * Hank: "At the customize shops, you can customize your winch on your car
 * and customize it to be super strong." One winch per ride (lib/winchTier.ts
 * reads which one): the Custom Garage and the Mud Shop both sell them.
 */
PARTS.push(
  {
    id: "winch-stock",
    label: "Stock Winch",
    emoji: "🪝",
    blurb: "The winch your ride came with. Back to normal.",
    fits: BIG_RIGS,
    section: "winch",
    slot: "winch",
    free: true,
  },
  {
    id: "winch-hd",
    label: "Heavy-Duty Winch",
    emoji: "⛓️",
    blurb: "Twice the pull and a longer cable. Gets you out of deeper mud.",
    fits: BIG_RIGS,
    section: "winch",
    slot: "winch",
    price: 5000,
  },
  {
    id: "winch-super",
    label: "SUPER WINCH",
    emoji: "💪",
    blurb: "Pulls anything! Gets you out of any mud, rights a flipped ride, pulls trees down and drags any car out of the mud.",
    fits: BIG_RIGS,
    section: "winch",
    slot: "winch",
    price: 25000,
  },
);
const BY_ID = new Map(PARTS.map((p) => [p.id, p]));

/** What the Mudfest Mud Shop sells for one ride, with each part's shelf. */
export function mudShopParts(vehicleType: string): (Part & { mudShelf: MudShelf })[] {
  return partsFor(vehicleType)
    .map((p) => ({ ...p, mudShelf: p.mudShelf ?? MUD_SHOP_REGULARS[p.id] }))
    .filter((p): p is Part & { mudShelf: MudShelf } => Boolean(p.mudShelf));
}

/** What Customization in town sells: everything but the Mud Shop exclusives. */
export function customShopParts(vehicleType: string): Part[] {
  return partsFor(vehicleType).filter((p) => !p.mud);
}

/**
 * Old saved ids that now mean a newer part. Saves are never rewritten, so a
 * ride that was fitted before the tire and suspension slots existed keeps
 * working: every read goes through `canonicalPart` first.
 */
const ALIASES: Record<string, string> = {
  "mud-tires": "tires-mud",
  "lift-kit": "susp-lifted",
};

/** The id a saved part really means today. */
export function canonicalPart(id: string): string {
  return ALIASES[id] ?? id;
}

export function findPart(id: string): Part | undefined {
  return BY_ID.get(canonicalPart(id));
}

/** What a part costs. Stock parts are free so a swap back is never blocked. */
export function partPrice(part: Pick<Part, "free" | "price"> | undefined): number {
  return part?.free ? 0 : (part?.price ?? PART_PRICE);
}

/** The part filling one slot on this ride, or the free stock one. */
function slotPart(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
  slot: PartSlot,
): Part {
  const stock = BY_ID.get(
    `${slot === "tires" ? "tires" : slot === "engine" ? "engine" : slot === "tireSize" ? "size" : slot === "winch" ? "winch" : "susp"}-stock`,
  )!;
  for (const id of vehicle?.parts ?? []) {
    const part = findPart(id);
    if (part?.slot === slot) return part;
  }
  return stock;
}

/** Which slot part is fitted right now, as an id (for the shop buttons). */
export function fittedInSlot(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
  slot: PartSlot,
): string {
  return slotPart(vehicle, slot).id;
}

/** Which parts you can bolt onto this kind of ride. */
export function partsFor(vehicleType: string): Part[] {
  if (!isLandVehicle(vehicleType)) return [];
  return PARTS.filter(
    (p) => p.fits === "all" || (p.fits as string[]).includes(vehicleType),
  );
}

export function partFits(vehicleType: string, partId: string): boolean {
  return partsFor(vehicleType).some((p) => p.id === partId);
}

export function hasPart(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
  id: string,
): boolean {
  const wanted = canonicalPart(id);
  // Old ids and new ids are the same part, so "mud-tires" still answers true.
  return !!vehicle?.parts?.some((p) => canonicalPart(p) === wanted);
}

/** Stock mud drags you down to this much of your speed. */
export const MUD_SPEED_FACTOR = 0.55;

/**
 * What one set of tires does. Every number is a plain multiplier so the shop,
 * the models and the driving math all read the same table.
 *
 * - `mudSpeed`  how much of your speed you keep in a mud pit (1 = no slowdown)
 * - `mudCake`   how fast mud cakes onto the ride (1 = stock)
 * - `roadSpeed` top speed on solid ground (1 = stock)
 * - `snowGrip`  grip in snow, rain and shallow water (1 = stock)
 * - `roadGrip`  grip everywhere else (1 = stock)
 * - `wheelScale` how much bigger the tire really is (1 = stock size)
 */
export type TireProfile = {
  mudSpeed: number;
  mudCake: number;
  roadSpeed: number;
  snowGrip: number;
  roadGrip: number;
  wheelTread: TireTread;
  wheelScale: number;
};

/** The tread shapes WheelModel knows how to build. */
export type TireTread = "knobby" | "street" | "mud" | "paddle" | "bare";

const TIRE_PROFILES: Record<string, TireProfile> = {
  "tires-stock": {
    mudSpeed: MUD_SPEED_FACTOR,
    mudCake: 1,
    roadSpeed: 1,
    snowGrip: 1,
    roadGrip: 1,
    wheelTread: "knobby",
    wheelScale: 1,
  },
  "tires-all-terrain": {
    mudSpeed: 0.72,
    mudCake: 0.75,
    roadSpeed: 0.97,
    snowGrip: 1.15,
    roadGrip: 1,
    wheelTread: "knobby",
    wheelScale: 1.06,
  },
  "tires-mud": {
    mudSpeed: 0.9,
    mudCake: 0.5,
    roadSpeed: 0.92,
    snowGrip: 0.85,
    roadGrip: 0.9,
    wheelTread: "mud",
    wheelScale: 1.12,
  },
  "tires-street": {
    mudSpeed: 0.4,
    mudCake: 1.1,
    roadSpeed: 1.1,
    snowGrip: 0.8,
    roadGrip: 1.15,
    wheelTread: "street",
    wheelScale: 1,
  },
  "tires-paddle": {
    mudSpeed: 0.85,
    mudCake: 0.6,
    roadSpeed: 0.8,
    snowGrip: 0.9,
    roadGrip: 0.7,
    wheelTread: "paddle",
    wheelScale: 1.04,
  },
  // Bare rims: the kid asked for it, and it is hilarious.
  "tires-no-tires": {
    mudSpeed: 0.25,
    mudCake: 1.25,
    roadSpeed: 0.55,
    snowGrip: 0.4,
    roadGrip: 0.35,
    wheelTread: "bare",
    wheelScale: 0.88,
  },
};

/** Which tires this ride is rolling on right now. */
export function tireProfile(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): TireProfile {
  return (
    TIRE_PROFILES[fittedInSlot(vehicle, "tires")] ??
    TIRE_PROFILES["tires-stock"]
  );
}

/** The Mud Shop tire size on this ride: how much bigger, and road speed kept. */
export function tireSize(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): { inches: number; scale: number; roadSpeed: number } | null {
  const id = fittedInSlot(vehicle, "tireSize");
  const row = TIRE_SIZES.find(([inches]) => id === `size-${inches}`);
  return row ? { inches: row[0], scale: row[1], roadSpeed: row[2] } : null;
}

/** How much bigger the tires really are: the Mud Shop size wins over the tread. */
export function wheelScaleFor(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): number {
  return tireSize(vehicle)?.scale ?? tireProfile(vehicle).wheelScale;
}

/** The tread WheelModel should draw for this ride. */
export function treadForParts(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
  fallback: TireTread = "knobby",
): TireTread {
  const fitted = fittedInSlot(vehicle, "tires");
  // Nothing chosen yet means the ride keeps the look it was built with;
  // big Mud Shop tires on stock tread come with chunky mud lugs.
  if (fitted === "tires-stock") return tireSize(vehicle) ? "mud" : fallback;
  return tireProfile(vehicle).wheelTread;
}

/** What one suspension setup does. */
export type SuspensionProfile = {
  /**
   * How much taller the ride stands, in meters. This is real physics: the
   * wheels hang this much further below the frame.
   */
  rideHeight: number;
  /** Extra spring travel, in meters, so a taller ride still soaks up bumps. */
  travelBonus: number;
  /** Extra water depth this ride may wade, in meters. */
  wadeBonus: number;
  /** Grip multiplier on solid ground. */
  gripFactor: number;
};

const SUSPENSION_PROFILES: Record<string, SuspensionProfile> = {
  "susp-stock": { rideHeight: 0, travelBonus: 0, wadeBonus: 0, gripFactor: 1 },
  // Tall rides wade deeper but lean more, so they give a little grip back.
  "susp-lifted": {
    rideHeight: 0.22,
    travelBonus: 0.1,
    wadeBonus: 0.4,
    gripFactor: 0.94,
  },
  "susp-lowered": {
    rideHeight: -0.08,
    travelBonus: -0.04,
    wadeBonus: -0.12,
    gripFactor: 1.12,
  },
  // The whole point of long travel is the extra squish, not the extra height.
  "susp-long-travel": {
    rideHeight: 0.12,
    travelBonus: 0.18,
    wadeBonus: 0.2,
    gripFactor: 1.04,
  },
};

for (const [inches, rideHeight, travelBonus, wade] of LIFT_STAGES)
  SUSPENSION_PROFILES[`lift-${inches}`] = {
    rideHeight,
    travelBonus,
    wadeBonus: wade,
    gripFactor: 1 - rideHeight * 0.22,
  };
SUSPENSION_PROFILES["lift-monster"] = {
  rideHeight: 0.5,
  travelBonus: 0.4,
  wadeBonus: 0.8,
  gripFactor: 0.95,
};

export function suspensionProfile(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): SuspensionProfile {
  return (
    SUSPENSION_PROFILES[fittedInSlot(vehicle, "suspension")] ??
    SUSPENSION_PROFILES["susp-stock"]
  );
}

/** What the springs and the tires do to the physics of one ride. */
export type LiftProfile = {
  /** Added to the suspension rest length, in meters. */
  restLength: number;
  /** Added to the maximum spring travel, in meters. */
  maxTravel: number;
  /** Multiplies the wheel radius. */
  wheelScale: number;
};

/**
 * The lift this ride is really running, for `liftedTuning` in lib/vehicles.
 *
 * A lift kit is not paint: the springs and the tires go into the physics, so
 * the truck actually stands taller and the tires actually are bigger.
 */
export function liftProfile(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): LiftProfile {
  const springs = suspensionProfile(vehicle);
  // Portal axles drop the hubs: more clearance on top of any lift.
  const portal = hasPart(vehicle, "portal-axles") ? 0.08 : 0;
  return {
    restLength: springs.rideHeight + portal,
    maxTravel: springs.travelBonus,
    wheelScale: wheelScaleFor(vehicle),
  };
}

/**
 * How far up the BODY has to move on top of the physics, in meters.
 *
 * Taller springs already lift the whole frame (the wheels hang lower), so the
 * gap between tire and fender appears on its own. Bigger tires do not: they
 * grow up into the fender, so the body steps up by exactly what the tire grew.
 *
 * `wheelRadius` is the ride's CURRENT radius, the one `liftedTuning` already
 * scaled, so the growth is `radius - radius / scale`.
 */
export function bodyLift(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
  wheelRadius = 0,
): number {
  const scale = wheelScaleFor(vehicle);
  return wheelRadius * (1 - 1 / scale);
}

/** Extra water depth from the suspension. The snorkel is handled in water.ts. */
export function wadeBonus(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): number {
  return (
    suspensionProfile(vehicle).wadeBonus +
    (hasPart(vehicle, "portal-axles") ? 0.15 : 0)
  );
}

/** Grip on solid ground, from the tires and the springs together. */
export function gripFactor(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): number {
  return tireProfile(vehicle).roadGrip * suspensionProfile(vehicle).gripFactor;
}

/** Grip in snow, rain and shallow water. Tires do all the work here. */
export function weatherGripFactor(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): number {
  return tireProfile(vehicle).snowGrip;
}

const ENGINE_FACTORS: Record<string, number> = {
  "engine-stock": 1,
  "engine-turbo": 1.15,
  "engine-supercharger": 1.3,
  "engine-nitro-tank": 1,
};

/** Top speed multiplier from whatever engine is in there. */
export function engineFactor(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): number {
  return ENGINE_FACTORS[fittedInSlot(vehicle, "engine")] ?? 1;
}

/** Top speed multiplier on solid ground: engine and tires together. */
export function topSpeedFactor(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): number {
  return (
    engineFactor(vehicle) *
    tireProfile(vehicle).roadSpeed *
    (tireSize(vehicle)?.roadSpeed ?? 1) *
    (hasPart(vehicle, "low-gears") ? 0.92 : 1)
  );
}

/** A big nitro tank makes the boost last twice as long. */
export function nosSecondsFactor(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): number {
  return hasPart(vehicle, "engine-nitro-tank") ? 2 : 1;
}

/**
 * How much of the mud penalty still bites: 1 is a stock ride, 0.5 means mud
 * tires cut the mud caking in half. Kept for the mud splatter in Activities.
 */
export function mudGrip(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): number {
  return tireProfile(vehicle).mudCake;
}

/** Speed multiplier inside a mud pit for this ride. */
export function mudSpeedFactor(
  vehicle: Pick<FleetVehicle, "parts"> | null | undefined,
): number {
  return tireProfile(vehicle).mudSpeed;
}

export type BuyPartResult =
  { ok: true; adventure: AdventureProgress } | { ok: false; reason: string };

/**
 * Bolt one part onto one ride. Money is checked here too so the shop can show
 * a kid-friendly reason before anything is spent; the caller still does the
 * actual balance update.
 */
export function buyPart(
  adventure: AdventureProgress,
  vehicleId: string,
  partId: string,
  money: number = Number.POSITIVE_INFINITY,
): BuyPartResult {
  const part = findPart(partId);
  if (!part) return { ok: false, reason: "Customization does not stock that." };
  const vehicle = adventure.fleet[vehicleId];
  if (!vehicle || !isLandVehicle(vehicle.type))
    return { ok: false, reason: "Drive a ride into Customization first." };
  if (!partFits(vehicle.type, part.id))
    return {
      ok: false,
      reason: `A ${part.label.toLowerCase()} does not fit your ${vehicle.type}.`,
    };
  if (hasPart(vehicle, part.id))
    return { ok: false, reason: `Your ${vehicle.type} already has that on.` };
  // Tires, suspension and engine are one-at-a-time: the old one comes off.
  const replaced = part.slot
    ? vehicle.parts.filter((id) => findPart(id)?.slot === part.slot)
    : [];
  const kept = vehicle.parts.filter((id) => !replaced.includes(id));
  if (kept.length >= MAX_PARTS)
    return { ok: false, reason: "This ride is packed full of parts already!" };
  const price = partPrice(part);
  if (!(money >= price))
    return {
      ok: false,
      reason: `You need $${price.toLocaleString("en-US")} for the ${part.label.toLowerCase()}.`,
    };
  const next = structuredClone(adventure);
  next.fleet[vehicleId].parts = [...kept, part.id];
  return { ok: true, adventure: next };
}
