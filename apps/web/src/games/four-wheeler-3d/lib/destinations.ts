import {
  CABINS,
  LANDMARKS,
  LAND_PLOTS,
  RACE_START,
  TRAIN_SPUR_END,
  TREESTANDS,
} from "./landmarks";
import { STUNT_START_WORLD } from "./stuntRamp";
import { STRIP_START_WORLD } from "./speedStrip";
import { LAUNCH, corridorPoint, PARK_ENTRY } from "./stuntPark";
import { MINI_BUCKYS_SITES, storeWorld } from "./buckys";
import { STORE_LABELS, type StoreId } from "./catalog";
import { RUNWAY, TRAIN_STATIONS } from "./landmarks";
import { AIRCRAFT_PADS } from "./airport";
import { DELIVERY_SPOT } from "./carry";
import { MUD_PATCHES } from "./activities";
import {
  HILL_HOOK_POST,
  MUDFEST_CAR_WASH,
  MUDFEST_PADS,
  MUD_SHOP,
} from "./mudfest";
import { MUDFEST_SWAMP } from "./swamp";
import { ARMY_DESTINATIONS } from "./armyBase";
import { MOUNTAIN } from "./roadNetwork";
import { MARINA_PIN } from "./marina";
import { ROADSIDE_SPOTS } from "./roadside";

/**
 * Every other place worth finding on the GPS, as plain data: one line per
 * place. A new landmark only needs a row here (or a store in STORE_LABELS).
 * `kind: "place"` pins are GPS only; "wash" pins also work the wash button.
 */
type PlaceRow = Omit<Destination, "kind"> & { kind?: Destination["kind"] };
const PLACE_ROWS: readonly PlaceRow[] = [
  // The army base (lib/armyBase.ts): the gate, the store, the garage kiosk,
  // the briefing hut and the Army House.
  ...ARMY_DESTINATIONS,
  // Mudfest, Hank's mud park.
  { id: "mudfest", label: "Mudfest", ...MUDFEST_PADS.entrance, icon: "🏁", radius: 22 },
  { id: "mudfestHill", label: "Mudfest Hill Winch", ...HILL_HOOK_POST, icon: "🪝", radius: 8 },
  { id: "mudfestCarWash", label: "Mudfest Car Wash", ...MUDFEST_CAR_WASH, kind: "wash", icon: "✦", radius: 10 },
  { id: "mudfestCamp", label: "Mudfest Campground", ...MUDFEST_PADS.campground, icon: "⛺", radius: 26 },
  // Hank's swamp: you are there once you reach the shore (lib/swamp.ts).
  { id: "mudfestSwamp", label: "Mudfest Swamp", x: MUDFEST_SWAMP.x, z: MUDFEST_SWAMP.z, icon: "🐸", radius: 34 },
  // Mudfest Row: the Mud Shop opens the mud-only customization garage.
  { id: "mudShop", label: "Mudfest Mud Shop", x: MUD_SHOP.x - 3, z: MUD_SHOP.z, kind: "garage", icon: "🔧", radius: 12 },
  // Hank's mountain: the lookout on the summit, up the switchback road.
  { id: "mountain", label: "Mountain Lookout", x: MOUNTAIN.x, z: MOUNTAIN.z, icon: "▲", radius: 14 },
  // Farm and yard.
  { id: "grainElevator", label: "Grain Elevator", ...LANDMARKS.grainElevator, icon: "▥", radius: 8 },
  { id: "farmSilo", label: "Farm Silo", ...LANDMARKS.farmSilo, icon: "◍", radius: 6 },
  { id: "deliveryPallet", label: "Farm Delivery Pallet", ...DELIVERY_SPOT, icon: "▦", radius: 4 },
  { id: "hydrant", label: "Fire Hydrant", ...LANDMARKS.hydrant, icon: "♦", radius: 4 },
  // The Marina dock (lib/marina.ts): every bought boat waits in its slip.
  { id: "marina", label: "Marina", ...MARINA_PIN, icon: "⚓", radius: 10 },
  // Roadside cool spots (lib/roadside.ts): ⭐ on the map, one tap for the GPS.
  ...ROADSIDE_SPOTS.map((spot) => ({ id: `spot-${spot.id}`, label: `Cool spot: ${spot.name}`, x: spot.x, z: spot.z, icon: "⭐", radius: 14 })),
  // Air.
  { id: "airfield", label: "Airport Runway", x: RUNWAY.x, z: RUNWAY.z, icon: "✈", radius: 20 },
  ...Object.entries(AIRCRAFT_PADS)
    .filter(([, pad]) => pad.kind === "helipad")
    .map(([id, pad], i) => ({
      id: `helipad-${id}`,
      label: `Helipad ${i + 1}`,
      x: pad.x,
      z: pad.z,
      icon: "H",
      radius: 5,
    })),
  // The train stations around the edge of the world.
  ...TRAIN_STATIONS.map((st) => ({
    id: `station-${st.name}`,
    label: `${st.name[0].toUpperCase()}${st.name.slice(1)} Station`,
    x: st.x,
    z: st.z,
    icon: "▥",
    radius: 15,
  })),
  // The really, really muddy pits where you get stuck.
  ...MUD_PATCHES.filter((p) => p.deep).map((p, i) => ({
    id: `deepMud-${i}`,
    label: `Deep Mud Pit ${i + 1}`,
    x: p.x,
    z: p.z,
    icon: "◉",
    radius: p.radius,
  })),
];
const EXTRA_PLACES: Destination[] = PLACE_ROWS.map((row) => ({
  ...row,
  kind: row.kind ?? "place",
}));

/**
 * Landmarks that share one GPS pin with another place (the dock is the
 * "Lake & Fishing" pin, the launch tower stands on the helipad apron).
 */
export const LANDMARK_ALIASES: Record<string, string> = {
  dockLand: "lake",
  dockWater: "lake",
  helipad: "helipad-heli",
};

export type Destination = {
  id: string;
  label: string;
  x: number;
  z: number;
  kind:
    | "shop"
    | "home"
    | "garage"
    | "trophies"
    | "race"
    | "train"
    | "land"
    | "fishing"
    | "stand"
    | "dog"
    | "wash"
    | "sell"
    | "launch"
    | "activities"
    /** The army base: opens the army panel (store, garage, hut). */
    | "army"
    /** Just a place on the GPS: no button, no panel. */
    | "place";
  icon: string;
  radius: number;
};
export const DESTINATIONS: readonly Destination[] = [
  {
    id: "yard",
    label: "Adventure Yard",
    x: -479,
    z: 38,
    kind: "activities",
    icon: "✦",
    radius: 30,
  },
  ...Object.entries(STORE_LABELS).map(([id, label]) => ({
    id,
    label,
    ...LANDMARKS[id as StoreId],
    kind: "shop" as const,
    icon: "▦",
    // Bucky's is huge: the checkout answers anywhere in the middle of the store.
    radius: id === "buckys" ? 12 : id === "buckysArmy" || id === "muddys" ? 9 : 10,
  })),
  {
    id: "house",
    label: "Home (Farmhouse)",
    ...LANDMARKS.house,
    kind: "home",
    icon: "⌂",
    radius: 11,
  },
  {
    id: "garage",
    label: "Your Garage",
    ...LANDMARKS.garage,
    kind: "garage",
    icon: "▤",
    radius: 13,
  },
  {
    id: "customGarage",
    label: "Customization Shop",
    ...LANDMARKS.customGarage,
    kind: "garage",
    icon: "◈",
    radius: 10,
  },
  {
    id: "trophyRoom",
    label: "Trophy Room",
    ...LANDMARKS.trophyRoom,
    kind: "trophies",
    icon: "♜",
    radius: 10,
  },
  {
    id: "lake",
    label: "Lake & Fishing",
    ...LANDMARKS.dockLand,
    kind: "fishing",
    icon: "≈",
    radius: 16,
  },
  {
    id: "race",
    label: "County Raceway",
    ...RACE_START,
    kind: "race",
    icon: "⚑",
    radius: 25,
  },
  {
    id: "train",
    label: "Fence Station (home)",
    ...TRAIN_SPUR_END,
    kind: "train",
    icon: "▥",
    radius: 15,
  },
  {
    id: "dogHouse",
    label: "Dog House",
    ...LANDMARKS.dogHouse,
    kind: "dog",
    icon: "♧",
    radius: 7,
  },
  {
    id: "carWash",
    label: "Car Wash",
    ...LANDMARKS.carWash,
    kind: "wash",
    icon: "✦",
    radius: 10,
  },
  {
    id: "sellBox",
    label: "Sell Box",
    ...LANDMARKS.sellBox,
    kind: "sell",
    icon: "$",
    radius: 6,
  },
  {
    id: "launchPad",
    label: "Space Launch",
    ...LANDMARKS.launchPad,
    kind: "launch",
    icon: "↑",
    radius: 10,
  },
  ...TREESTANDS.map((p, i) => ({
    id: `stand-${i}`,
    label: `Hunting Stand ${i + 1}`,
    ...p,
    kind: "stand" as const,
    icon: "⌖",
    radius: 7,
  })),
  ...LAND_PLOTS.map((p, i) => ({
    ...p,
    label: `Land Plot ${i + 1}`,
    kind: "land" as const,
    icon: "◇",
    radius: p.size / 2,
  })),
  ...CABINS.map((p, i) => ({
    id: `cabin-${i}`,
    label: `Trail Cabin ${i + 1}`,
    ...p,
    kind: "home" as const,
    icon: "⌂",
    radius: 10,
  })),
  ...EXTRA_PLACES,
  // The little roadside Bucky's (lib/buckys.ts MINI_BUCKYS_SITES). The id
  // starts "buckys:" so the counter opens the Bucky's shelves.
  ...MINI_BUCKYS_SITES.map((site) => ({
    id: site.id,
    label: `${site.label}, toward ${site.toward}`,
    ...storeWorld(site),
    kind: "shop" as const,
    icon: "\u26FD",
    radius: 8,
  })),
  // Hank's Tesla Roadster stunt ramp (lib/stuntRamp.ts): the start of the run-up.
  {
    id: "stuntRamp",
    label: "Tesla Stunt Ramp",
    ...STUNT_START_WORLD,
    kind: "place" as const,
    icon: "🚀",
    radius: 10,
  },
  // Hank's Stunt Park (lib/stuntPark.ts): just inside the east gate.
  {
    id: "stuntPark",
    label: "Hank's Stunt Park",
    x: PARK_ENTRY.x,
    z: PARK_ENTRY.z,
    kind: "place" as const,
    icon: "🤸",
    radius: 12,
  },
  // The Long Launch (lib/stuntPark.ts): the start of its run-up.
  {
    id: "longLaunch",
    label: "The Long Launch",
    ...corridorPoint(LAUNCH, 8),
    kind: "place" as const,
    icon: "🎯",
    radius: 10,
  },
  // The drag strip for 250 mph runs (lib/speedStrip.ts), starting at the
  // stunt park: behind the start line.
  {
    id: "speedStrip",
    label: "Tesla Speed Strip",
    ...STRIP_START_WORLD,
    kind: "place" as const,
    icon: "🏁",
    radius: 10,
  },
];

export function distanceTo(
  a: { x: number; z: number },
  b: { x: number; z: number },
): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
export function nearbyDestination(position: {
  x: number;
  z: number;
}): Destination | undefined {
  return DESTINATIONS.filter(
    (d) => d.kind !== "place" && distanceTo(position, d) <= d.radius,
  ).sort(
    (a, b) => distanceTo(position, a) - distanceTo(position, b),
  )[0];
}

/** Route along the lake shore when a direct land route would cross water. */
export function routeTo(
  from: { x: number; z: number },
  to: { x: number; z: number },
): { x: number; z: number }[] {
  const radius = 390;
  const dx = to.x - from.x,
    dz = to.z - from.z,
    length2 = dx * dx + dz * dz;
  if (!length2) return [from, to];
  const t = Math.max(0, Math.min(1, -(from.x * dx + from.z * dz) / length2));
  if (
    Math.hypot(from.x + t * dx, from.z + t * dz) > radius ||
    Math.hypot(from.x, from.z) < 372 ||
    Math.hypot(to.x, to.z) < 372
  )
    return [from, to];
  const start = Math.atan2(from.z, from.x),
    end = Math.atan2(to.z, to.x);
  const sweep = Math.atan2(Math.sin(end - start), Math.cos(end - start));
  const points = [from];
  for (let i = 0; i <= 16; i++) {
    const angle = start + (sweep * i) / 16;
    points.push({ x: Math.cos(angle) * radius, z: Math.sin(angle) * radius });
  }
  return [...points, to];
}

/**
 * The Space Launch tower stands right beside the starter helicopter's pad,
 * and its prompt used to take E from the helicopter. When you are closer to
 * a ride than to the launch tower, the ride's "Get in" wins.
 */
export function rideBeatsPlace(
  place: { kind?: string; x: number; z: number },
  ride: { position: { x: number; z: number } } | undefined,
  p: { x: number; z: number },
): boolean {
  return place.kind === "launch" && !!ride && distanceTo(p, ride.position) < distanceTo(p, place);
}
