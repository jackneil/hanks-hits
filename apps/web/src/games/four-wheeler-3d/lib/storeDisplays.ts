/**
 * What each hub store puts on display.
 *
 * Hank asked to see the best stuff at every store instead of a bare room, so
 * each shop gets a handful of showpieces: inside along the side walls when
 * there is room, otherwise on a small concrete pad beside the building.
 *
 * These are scenery only. Nothing here sells anything, nothing moves and
 * nothing is saved. Buying still happens at the store panel.
 *
 * Positions are given as an OFFSET from the building centre, in meters, with
 * +z pointing out through the front door. `validateDisplays` is the guard that
 * keeps a spot out of a doorway, out of a wall and inside the hub.
 */

import { MUD_DEALER_PICKUP } from "./mudfest";
import { HUB_BUILDINGS } from "../components/Buildings";
import { STORE_CATALOGS } from "./catalog";
import { hubBounds, type Rect } from "./landmarks";
import { heightAt } from "./terrain";
import { setParkingSolids } from "./deliveryLot";
import { transportTuning, TRANSPORT_TUNING } from "./transport";
import { VEHICLE_TUNING, type VehicleId } from "./vehicles";

/** Simple hand-built showpieces that are not a vehicle. */
export type DisplayPropKind =
  | "rodRack"
  | "baitCooler"
  | "bucketStack"
  | "saddleStand"
  | "hayBales"
  | "bikeRack"
  | "treeStand"
  | "groundBlind"
  | "target"
  | "decoy";

export type DisplayItem =
  | { kind: "vehicle"; type: string; paint?: string; parts?: string[] }
  | { kind: "transport"; type: string; paint?: string }
  | { kind: "prop"; prop: DisplayPropKind; color?: string };

export type DisplaySpot = {
  id: string;
  /** A building id from HUB_BUILDINGS. */
  storeId: string;
  item: DisplayItem;
  /** Offset from the building centre. +z is out through the front door. */
  offset: { x: number; z: number };
  /** Facing, in radians. 0 points the nose at the door. */
  heading: number;
  /** True when the piece stands inside the shop. Outdoor pieces get a pad. */
  inside?: boolean;
  /** A rack or stand the other pieces sit on: no collider, may overlap them. */
  furniture?: boolean;
  /** Little price tag above the piece. */
  tag?: { label: string; price: number };
};

/** How close anything may come to a doorway. Kids need a clear way in. */
export const DOOR_CLEARANCE = 3;

/** Flat size of every prop, in meters: [width (x), length (z), height (y)]. */
export const PROP_SIZE: Record<DisplayPropKind, [number, number, number]> = {
  rodRack: [0.5, 1.6, 1.9],
  baitCooler: [1.1, 0.7, 0.75],
  bucketStack: [0.72, 0.72, 1.25],
  saddleStand: [0.62, 1.2, 1.15],
  hayBales: [3.0, 2.2, 1.7],
  bikeRack: [0.35, 3.6, 0.55],
  treeStand: [1.2, 1.2, 4.2],
  groundBlind: [2.2, 2.2, 2.0],
  target: [1.2, 0.3, 1.85],
  decoy: [0.5, 0.95, 0.85],
};

const tag = (label: string, price: number) => ({ label, price });

/**
 * What the shop charges on top of the lot price for a ride that is already
 * built. Hank picked the number: ten thousand dollars, every time.
 */
export const CUSTOM_DISPLAY_MARKUP = 10000;

/** The plain lot price of a ride, straight from the shop catalog. */
export function vehicleBasePrice(type: string): number {
  const offer = Object.values(STORE_CATALOGS)
    .flat()
    .find((o) => o.kind === "vehicle" && o.key === type);
  return offer?.price ?? VEHICLE_TUNING[type as VehicleId]?.price ?? 0;
}

/** Lot price, plus the markup when the showpiece already has parts bolted on. */
export function displayPrice(item: DisplayItem): number {
  if (item.kind !== "vehicle") return 0;
  const built = (item.parts?.length ?? 0) > 0;
  return vehicleBasePrice(item.type) + (built ? CUSTOM_DISPLAY_MARKUP : 0);
}

/** A price tag for a built showpiece, so the tag and the till always agree. */
const customTag = (label: string, type: string) =>
  tag(label, vehicleBasePrice(type) + CUSTOM_DISPLAY_MARKUP);

/**
 * The showcase table. Only the best few per store, never the whole catalog.
 */
export const STORE_DISPLAYS: readonly DisplaySpot[] = [
  // Car Dealership: the hero car in the showroom, the big rigs out on the lot.
  {
    id: "dealership-lambo",
    storeId: "dealership",
    item: { kind: "vehicle", type: "lambo" },
    offset: { x: -4.8, z: 1.2 },
    heading: 0,
    inside: true,
    tag: tag("LAMBORGHINI HURACAN", 50000),
  },
  // The red car beside the sales desk: Hank's "most realistic car in the
  // whole game", now a Tesla you can buy (components/models/TeslaModel.tsx).
  {
    id: "dealership-tesla",
    storeId: "dealership",
    item: { kind: "vehicle", type: "tesla" },
    offset: { x: 3.8, z: -0.5 },
    heading: 0,
    inside: true,
    tag: tag("TESLA ROADSTER", 150000),
  },
  // The Tesla row out on the lot: Model S, X and Y, side by side.
  {
    id: "dealership-teslas",
    storeId: "dealership",
    item: { kind: "vehicle", type: "teslas" },
    offset: { x: 17, z: -7 },
    heading: 0,
    tag: tag("TESLA MODEL S", 90000),
  },
  {
    id: "dealership-teslax",
    storeId: "dealership",
    item: { kind: "vehicle", type: "teslax" },
    offset: { x: 17, z: 0 },
    heading: 0,
    tag: tag("TESLA MODEL X", 100000),
  },
  {
    id: "dealership-teslay",
    storeId: "dealership",
    item: { kind: "vehicle", type: "teslay" },
    offset: { x: 17, z: 7 },
    heading: 0,
    tag: tag("TESLA MODEL Y", 50000),
  },
  {
    id: "dealership-cybertruck",
    storeId: "dealership",
    item: { kind: "vehicle", type: "cybertruck" },
    offset: { x: 17, z: 14 },
    heading: 0,
    tag: tag("TESLA CYBERTRUCK", 100000),
  },
  // Hank's King of the Sea: drives on land and water (lib/seaCar.ts).
  {
    id: "dealership-kingofsea",
    storeId: "dealership",
    item: { kind: "vehicle", type: "kingofsea" },
    offset: { x: 11, z: 14 },
    heading: 0,
    tag: tag("KING OF THE SEA", 430000),
  },
  {
    id: "dealership-truck",
    storeId: "dealership",
    item: { kind: "vehicle", type: "truck" },
    offset: { x: 11, z: -7 },
    heading: 0,
    tag: tag("FORD F-250", 20000),
  },
  {
    id: "dealership-monster",
    storeId: "dealership",
    item: { kind: "vehicle", type: "monster" },
    offset: { x: 11, z: 0 },
    heading: 0,
    tag: tag("RAM MONSTER TRUCK", 40000),
  },
  {
    id: "dealership-racecar",
    storeId: "dealership",
    item: { kind: "vehicle", type: "racecar" },
    offset: { x: 11, z: 7 },
    heading: 0,
    tag: tag("CAMARO RACE CAR", 80000),
  },

  // Boat & Trailer: three hulls up on cradles beside the shop.
  {
    id: "boatDealer-pontoon",
    storeId: "boatDealer",
    item: { kind: "transport", type: "pontoon" },
    offset: { x: 12, z: -6 },
    heading: 0,
    tag: tag("BENNINGTON PONTOON", 5000),
  },
  {
    id: "boatDealer-speedboat",
    storeId: "boatDealer",
    item: { kind: "transport", type: "boat" },
    offset: { x: 12, z: 2 },
    heading: 0,
    tag: tag("MASTERCRAFT SPEEDBOAT", 5000),
  },
  {
    id: "boatDealer-jetski",
    storeId: "boatDealer",
    item: { kind: "transport", type: "jetski" },
    offset: { x: 12, z: 9 },
    heading: 0,
    tag: tag("KAWASAKI JET SKI", 5000),
  },

  // Flying Stuff: two aircraft parked on the pad out front.
  {
    id: "flyStore-biplane",
    storeId: "flyStore",
    item: { kind: "transport", type: "biplane" },
    offset: { x: 12, z: -4 },
    heading: 0,
    tag: tag("STEARMAN BIPLANE", 40000),
  },
  {
    id: "flyStore-heli",
    storeId: "flyStore",
    item: { kind: "transport", type: "heli" },
    offset: { x: 12, z: 5 },
    heading: 0,
    tag: tag("BELL 407 HELICOPTER", 80000),
  },

  // Bike Shop: three bikes on a rack along the inside wall.
  {
    id: "bikeStore-rack",
    storeId: "bikeStore",
    item: { kind: "prop", prop: "bikeRack" },
    offset: { x: -3.5, z: -1 },
    heading: 0,
    inside: true,
    furniture: true,
  },
  {
    id: "bikeStore-mtb",
    storeId: "bikeStore",
    item: { kind: "vehicle", type: "mtb" },
    offset: { x: -3, z: -2.4 },
    heading: Math.PI / 2,
    inside: true,
    tag: tag("TREK MARLIN 7", 3400),
  },
  {
    id: "bikeStore-road",
    storeId: "bikeStore",
    item: { kind: "vehicle", type: "road" },
    offset: { x: -3, z: -1 },
    heading: Math.PI / 2,
    inside: true,
    tag: tag("SPECIALIZED TARMAC", 6000),
  },
  {
    id: "bikeStore-supere",
    storeId: "bikeStore",
    item: { kind: "vehicle", type: "supere" },
    offset: { x: -3, z: 0.4 },
    heading: Math.PI / 2,
    inside: true,
    tag: tag("SUR-RON LIGHT BEE X", 18000),
  },

  // Saddle Shop: two saddles up on stands.
  {
    id: "saddleShop-western",
    storeId: "saddleShop",
    item: { kind: "prop", prop: "saddleStand", color: "#8a5a2a" },
    offset: { x: -3.2, z: -2.8 },
    heading: 0,
    inside: true,
    tag: tag("WESTERN SADDLE", 100),
  },
  {
    id: "saddleShop-black",
    storeId: "saddleShop",
    item: { kind: "prop", prop: "saddleStand", color: "#2b2622" },
    offset: { x: 3.2, z: -2.8 },
    heading: 0,
    inside: true,
    tag: tag("BLACK SADDLE", 100),
  },

  // Stands & Blinds: both are too tall for the shop, so they stand beside it.
  {
    id: "standStore-tree",
    storeId: "standStore",
    item: { kind: "prop", prop: "treeStand" },
    offset: { x: -9, z: -2 },
    heading: Math.PI / 2,
    tag: tag("TREE STAND", 1000),
  },
  {
    id: "standStore-blind",
    storeId: "standStore",
    item: { kind: "prop", prop: "groundBlind" },
    offset: { x: -9, z: 4 },
    heading: 0,
    tag: tag("GROUND BLIND", 400),
  },

  // Anything Store: the fishing corner, rods on one wall and bait on the other.
  {
    id: "anyStore-rods",
    storeId: "anyStore",
    item: { kind: "prop", prop: "rodRack" },
    offset: { x: -4.8, z: -2.9 },
    heading: 0,
    inside: true,
    tag: tag("FISHING RODS", 100),
  },
  {
    id: "anyStore-bait",
    storeId: "anyStore",
    item: { kind: "prop", prop: "baitCooler" },
    offset: { x: 4.4, z: -2.9 },
    heading: 0,
    inside: true,
    tag: tag("BAIT", 50),
  },

  // Hunting Store: a target and a decoy, the two things a kid can picture.
  {
    id: "huntStore-target",
    storeId: "huntStore",
    item: { kind: "prop", prop: "target" },
    offset: { x: -4.7, z: -2.9 },
    heading: 0,
    inside: true,
    tag: tag("TARGETS", 100),
  },
  {
    id: "huntStore-decoy",
    storeId: "huntStore",
    item: { kind: "prop", prop: "decoy" },
    offset: { x: 4.4, z: -2.9 },
    heading: 0,
    inside: true,
    tag: tag("DECOY", 100),
  },

  // Buckets: three stacks, because a bucket shop should look like buckets.
  {
    id: "bucketShop-red",
    storeId: "bucketShop",
    item: { kind: "prop", prop: "bucketStack", color: "#e0241f" },
    offset: { x: -3, z: -2.8 },
    heading: 0,
    inside: true,
  },
  {
    id: "bucketShop-blue",
    storeId: "bucketShop",
    item: { kind: "prop", prop: "bucketStack", color: "#3a6ee0" },
    offset: { x: 0, z: -2.8 },
    heading: 0,
    inside: true,
    tag: tag("BUCKETS", 200),
  },
  {
    id: "bucketShop-yellow",
    storeId: "bucketShop",
    item: { kind: "prop", prop: "bucketStack", color: "#ffd23f" },
    offset: { x: 3, z: -2.8 },
    heading: 0,
    inside: true,
  },

  // Customization: the shop's own builds, already bolted up and ready to drive
  // away. Hank asked for a row of finished trucks he can walk up to, look at
  // and buy on the spot, so every one of these costs the lot price plus the
  // CUSTOM_DISPLAY_MARKUP for the work that is already done.
  {
    id: "customGarage-lifted",
    storeId: "customGarage",
    item: {
      kind: "vehicle",
      type: "truck",
      paint: "#7b2ff7",
      parts: ["tires-mud", "susp-lifted", "light-bar", "underglow"],
    },
    offset: { x: -10, z: 0 },
    heading: Math.PI / 2,
    tag: customTag("BUILT FORD F-250", "truck"),
  },
  {
    id: "customGarage-trail",
    storeId: "customGarage",
    item: {
      kind: "vehicle",
      type: "truck",
      paint: "#23262b",
      parts: ["tires-all-terrain", "roof-rack", "winch", "rims-chrome"],
    },
    offset: { x: -10, z: -4.5 },
    heading: Math.PI / 2,
    tag: customTag("TRAIL FORD F-250", "truck"),
  },
  {
    id: "customGarage-street",
    storeId: "customGarage",
    item: {
      kind: "vehicle",
      type: "truck",
      paint: "#8fe024",
      parts: ["tires-street", "exhaust-stack", "racing-stripes", "window-tint"],
    },
    offset: { x: -10, z: 4.5 },
    heading: Math.PI / 2,
    tag: customTag("STREET FORD F-250", "truck"),
  },
  {
    id: "customGarage-supercar",
    storeId: "customGarage",
    item: {
      kind: "vehicle",
      type: "lambo",
      paint: "#1b3fa0",
      parts: ["tires-street", "susp-lowered", "spoiler", "racing-stripes"],
    },
    offset: { x: 10, z: -2 },
    heading: Math.PI / 2,
    tag: customTag("BUILT LAMBORGHINI", "lambo"),
  },
  {
    id: "customGarage-utv",
    storeId: "customGarage",
    item: {
      kind: "vehicle",
      type: "utv",
      paint: "#ff7a1a",
      parts: ["tires-mud", "susp-long-travel", "light-bar", "snorkel"],
    },
    offset: { x: 10, z: 2.6 },
    heading: Math.PI / 2,
    tag: customTag("BUILT CAN-AM X3", "utv"),
  },

  // The small shops also put one piece out on the sidewalk. The storefront
  // glass is solid, so anything left indoors is only seen once a kid walks in.
  {
    id: "anyStore-rods-outside",
    storeId: "anyStore",
    item: { kind: "prop", prop: "rodRack" },
    offset: { x: 9, z: -2 },
    heading: 0,
    tag: tag("FISHING RODS", 100),
  },
  {
    id: "anyStore-bait-outside",
    storeId: "anyStore",
    item: { kind: "prop", prop: "baitCooler" },
    offset: { x: 9, z: 1 },
    heading: 0,
  },
  {
    id: "huntStore-target-outside",
    storeId: "huntStore",
    item: { kind: "prop", prop: "target" },
    offset: { x: 9, z: -2 },
    heading: 0,
    tag: tag("TARGETS", 100),
  },
  {
    id: "huntStore-decoy-outside",
    storeId: "huntStore",
    item: { kind: "prop", prop: "decoy" },
    offset: { x: 9, z: 1 },
    heading: 0,
  },
  {
    id: "bikeStore-bmx-outside",
    storeId: "bikeStore",
    item: { kind: "vehicle", type: "bmx" },
    offset: { x: -8, z: -1 },
    heading: Math.PI / 2,
    tag: tag("MONGOOSE BMX", 1400),
  },
  {
    id: "saddleShop-outside",
    storeId: "saddleShop",
    item: { kind: "prop", prop: "saddleStand", color: "#8a5a2a" },
    offset: { x: 8, z: -2 },
    heading: 0,
    tag: tag("SADDLES", 100),
  },
  {
    id: "bucketShop-outside",
    storeId: "bucketShop",
    item: { kind: "prop", prop: "bucketStack", color: "#3aa84a" },
    offset: { x: -8, z: -2 },
    heading: 0,
    tag: tag("BUCKETS", 200),
  },
  {
    id: "bucketShop-outside-2",
    storeId: "bucketShop",
    item: { kind: "prop", prop: "bucketStack", color: "#ff7a1a" },
    offset: { x: -8, z: 0.5 },
    heading: 0,
  },

  // Farm Equipment: the two dream machines out on pads, one each side of the
  // shed, so a kid sees them from the farm lane before going in.
  {
    id: "farmDealer-bigtractor",
    storeId: "farmDealer",
    item: { kind: "vehicle", type: "bigtractor" },
    offset: { x: -13, z: 0 },
    heading: 0,
    tag: tag("CASE IH STEIGER 620", 180000),
  },
  // The John Deere 6R field tractor parked beside its big brother, so the
  // dealer lot shows the one most kids buy first.
  {
    id: "farmDealer-midtractor",
    storeId: "farmDealer",
    item: { kind: "vehicle", type: "midtractor" },
    offset: { x: -13, z: -9 },
    heading: 0,
    tag: tag("JOHN DEERE 6R 185", 65000),
  },
  {
    id: "farmDealer-combine",
    storeId: "farmDealer",
    item: { kind: "vehicle", type: "combine" },
    offset: { x: 14, z: 0 },
    heading: 0,
    tag: tag("JOHN DEERE S790", 150000),
  },

  // Farm: a tractor and a stack of hay beside the barn.
  {
    id: "farmBarn-tractor",
    storeId: "farmBarn",
    item: { kind: "vehicle", type: "tractor" },
    offset: { x: 10, z: 0 },
    heading: 0,
    tag: tag("JOHN DEERE 5075E", 25000),
  },
  {
    id: "farmBarn-hay",
    storeId: "farmBarn",
    item: { kind: "prop", prop: "hayBales" },
    offset: { x: 10, z: 6 },
    heading: 0,
  },
];

/** The building a spot belongs to, or undefined when the id is wrong. */
export function displayBuilding(storeId: string) {
  return HUB_BUILDINGS.find((b) => b.id === storeId);
}

/** Where a building's doorway sits on the ground. */
export function doorPosition(building: {
  x: number;
  z: number;
  depth: number;
}) {
  return { x: building.x, z: building.z + building.depth / 2 };
}

export type ResolvedDisplay = {
  spot: DisplaySpot;
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Axis-aligned half extents after the heading is applied. */
  halfX: number;
  halfZ: number;
  height: number;
};

/** Flat size of whatever the spot draws: [width (x), length (z), height (y)]. */
export function displaySize(item: DisplayItem): [number, number, number] {
  if (item.kind === "prop") return PROP_SIZE[item.prop];
  if (item.kind === "transport") {
    const t = transportTuning(item.type);
    return [t.width, t.length, t.deckHeight * 2];
  }
  const t = VEHICLE_TUNING[item.type as VehicleId];
  if (!t) return [2, 4, 1.5];
  return [t.chassis.width, t.chassis.length, t.chassis.height];
}

/** World position, ground height and rotated bounds for one spot. */
export function resolveDisplay(spot: DisplaySpot): ResolvedDisplay | null {
  const building = displayBuilding(spot.storeId);
  if (!building) return null;
  const x = building.x + spot.offset.x;
  const z = building.z + spot.offset.z;
  const [width, length, height] = displaySize(spot.item);
  const c = Math.abs(Math.cos(spot.heading));
  const s = Math.abs(Math.sin(spot.heading));
  return {
    spot,
    x,
    z,
    y: heightAt(x, z),
    heading: spot.heading,
    halfX: (width / 2) * c + (length / 2) * s,
    halfZ: (width / 2) * s + (length / 2) * c,
    height,
  };
}

/** Every spot resolved once, in table order. */
export function resolveDisplays(
  spots: readonly DisplaySpot[] = STORE_DISPLAYS,
): ResolvedDisplay[] {
  return spots
    .map(resolveDisplay)
    .filter((r): r is ResolvedDisplay => r !== null);
}

function insideRect(x: number, z: number, rect: Rect) {
  return x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
}

function overlaps(
  a: { x: number; z: number; halfX: number; halfZ: number },
  b: { x: number; z: number; halfX: number; halfZ: number },
) {
  return (
    Math.abs(a.x - b.x) < a.halfX + b.halfX &&
    Math.abs(a.z - b.z) < a.halfZ + b.halfZ
  );
}

export type DisplayIssue = { spotId: string; reason: string };

/**
 * The guard rail. Anything this returns is a spot that would block a doorway,
 * sit in a wall, wander out of the hub or land on top of another showpiece.
 */
export function validateDisplays(
  spots: readonly DisplaySpot[] = STORE_DISPLAYS,
): DisplayIssue[] {
  const issues: DisplayIssue[] = [];
  const resolved: ResolvedDisplay[] = [];
  for (const spot of spots) {
    const building = displayBuilding(spot.storeId);
    if (!building) {
      issues.push({ spotId: spot.id, reason: `unknown store ${spot.storeId}` });
      continue;
    }
    if (
      spot.item.kind === "vehicle" &&
      !VEHICLE_TUNING[spot.item.type as VehicleId]
    )
      issues.push({
        spotId: spot.id,
        reason: `unknown vehicle ${spot.item.type}`,
      });
    if (spot.item.kind === "transport" && !TRANSPORT_TUNING[spot.item.type])
      issues.push({
        spotId: spot.id,
        reason: `unknown transport ${spot.item.type}`,
      });
    const r = resolveDisplay(spot)!;
    resolved.push(r);
    if (!insideRect(r.x, r.z, hubBounds))
      issues.push({ spotId: spot.id, reason: "outside the hub" });
    // Every doorway in the hub stays walkable, not only this store's own.
    for (const other of HUB_BUILDINGS) {
      const door = doorPosition(other);
      if (Math.hypot(r.x - door.x, r.z - door.z) < DOOR_CLEARANCE)
        issues.push({ spotId: spot.id, reason: `blocks the ${other.id} door` });
      if (other.id === spot.storeId) continue;
      if (
        overlaps(r, {
          x: other.x,
          z: other.z,
          halfX: other.width / 2,
          halfZ: other.depth / 2,
        })
      )
        issues.push({
          spotId: spot.id,
          reason: `inside the ${other.id} walls`,
        });
    }
    // An outdoor piece may not be parked in its own store's walls either.
    if (!spot.inside) {
      const own = building;
      if (
        overlaps(r, {
          x: own.x,
          z: own.z,
          halfX: own.width / 2,
          halfZ: own.depth / 2,
        })
      )
        issues.push({ spotId: spot.id, reason: `inside the ${own.id} walls` });
    }
  }
  for (let i = 0; i < resolved.length; i++)
    for (let j = i + 1; j < resolved.length; j++)
      if (
        !resolved[i].spot.furniture &&
        !resolved[j].spot.furniture &&
        overlaps(resolved[i], resolved[j])
      )
        issues.push({
          spotId: resolved[i].spot.id,
          reason: `overlaps ${resolved[j].spot.id}`,
        });
  return issues;
}

/**
 * The showpieces a kid can walk up to, look at and buy.
 *
 * Only vehicle spots: boats and planes need a trailer or a lake, and a prop is
 * not a ride. The list never changes while the game runs, so it is resolved
 * once and handed back from a cache.
 */
let buyableCache: ResolvedDisplay[] | null = null;
export function vehicleDisplays(): ResolvedDisplay[] {
  buyableCache ??= resolveDisplays().filter(
    (r) => r.spot.item.kind === "vehicle",
  );
  return buyableCache;
}

/** The shop name of a showpiece, the same words the shop uses. */
export function displayLabel(item: DisplayItem): string {
  if (item.kind !== "vehicle") return "showpiece";
  return VEHICLE_TUNING[item.type as VehicleId]?.label ?? item.type;
}

/**
 * Free ground just outside a store, where a ride you just bought is parked.
 *
 * It tries a few spots beside the front of the shop and takes the first one
 * that is clear of every wall, every doorway and every display pad, so a new
 * truck never lands inside a building or in the way of the door.
 */
export function displayPickupSpot(
  storeId: string,
): { x: number; y: number; z: number } | null {
  // Mudfest Mud Trucks hands rides over on its own flat lot (lib/mudfest.ts).
  if (storeId === "mudDealer")
    return {
      ...MUD_DEALER_PICKUP,
      y: heightAt(MUD_DEALER_PICKUP.x, MUD_DEALER_PICKUP.z),
    };
  const building = displayBuilding(storeId);
  if (!building) return null;
  const front = building.z + building.depth / 2;
  const candidates: Array<{ x: number; z: number }> = [];
  for (const out of [6, 11, 16])
    for (const side of [-1, 1])
      candidates.push({
        x: building.x + side * (building.width / 2 + 3),
        z: front + out,
      });
  const spot = candidates.find(isFreeGround) ?? candidates[0];
  return { x: spot.x, y: heightAt(spot.x, spot.z), z: spot.z };
}

/** Room for a parked ride: no walls, no doorway and no showpiece on top of it. */
function isFreeGround(point: { x: number; z: number }): boolean {
  if (!insideRect(point.x, point.z, hubBounds)) return false;
  for (const b of HUB_BUILDINGS) {
    if (
      Math.abs(point.x - b.x) < b.width / 2 + 3 &&
      Math.abs(point.z - b.z) < b.depth / 2 + 3
    )
      return false;
    const door = doorPosition(b);
    if (Math.hypot(point.x - door.x, point.z - door.z) < DOOR_CLEARANCE + 3)
      return false;
  }
  return !resolveDisplays().some(
    (r) => Math.hypot(point.x - r.x, point.z - r.z) < r.halfX + r.halfZ + 3,
  );
}

/**
 * The things a delivered ride must never be parked inside, as flat boxes:
 * every store building, the ground in front of each doorway and every
 * showroom display (lib/deliveryLot.ts reads these).
 */
export function parkingSolids(): { x: number; z: number; halfX: number; halfZ: number }[] {
  const out: { x: number; z: number; halfX: number; halfZ: number }[] = [];
  for (const b of HUB_BUILDINGS) {
    out.push({ x: b.x, z: b.z, halfX: b.width / 2, halfZ: b.depth / 2 });
    const door = doorPosition(b);
    out.push({ x: door.x, z: door.z, halfX: DOOR_CLEARANCE, halfZ: DOOR_CLEARANCE });
  }
  for (const r of resolveDisplays()) out.push({ x: r.x, z: r.z, halfX: r.halfX, halfZ: r.halfZ });
  return out;
}
setParkingSolids(parkingSolids);
