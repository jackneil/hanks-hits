/**
 * THE ARMY BASE: Hank's military base out in the east country.
 *
 * "Somewhere around the map, put an army base... Make sure it looks like a
 * real army base." Everything here is plain numbers, so the 3D base
 * (components/army), the GPS, the weapons and the tests all read one layout.
 *
 * The base is a 300 m square on its own flat pad, east of the lake. A dirt
 * road (a spoke off the lake ring road, lib/terrain.ts) runs straight in to
 * the gate on the west side. Inside, from the front (west) to the back:
 *   - the gate, guard booth, the Army House, the main Army Garage and the
 *     camo-net canopy with the garage kiosk, and Army Sportsmanship
 *   - the parade ground with the flagpole and the briefing hut in the middle
 *   - hangars, helipads and an airstrip along the north fence
 *   - the command center, barracks, motor pool and fuel depot to the south
 *   - the shooting range, pop-up targets and target houses at the east end
 *
 * Every building is an axis aligned box, so hit tests stay cheap and exact.
 * "u" and "v" below are meters east and south of the base center.
 */

import type { Vec2 } from "./landmarks";
import { MUDFEST_CENTER, MUDFEST_HALF } from "./mudfest";
import { PARK } from "./stuntPark";

/** What the whole base costs at the gate (Hank: "The gates will not open until you pay the $50,000"). */
export const ARMY_BASE_PRICE = 50_000;

/** The base center and how far the fence reaches (a square, half size). */
export const ARMY_BASE = { x: 1650, z: 0, half: 150, skirt: 30 } as const;

/** The rival Robot Army base across the valley (only there during a war). */
export const ROBOT_BASE = { x: 1600, z: 620, half: 70, skirt: 25 } as const;

/** Base local (u east, v south) to world. */
export const at = (u: number, v: number): Vec2 => ({
  x: ARMY_BASE.x + u,
  z: ARMY_BASE.z + v,
});

/** Where the dirt road from the lake ends: the apron in front of the gate. */
export const ARMY_GATE_APRON = { ...at(-164, 0), half: 12, skirt: 8 } as const;

/** The gap in the west fence the road drives through (z from -half to +half). */
export const ARMY_GATE = { ...at(-150, 0), halfWidth: 7 } as const;

/** Close enough to the closed gate (outside it) to be asked to buy the base. */
export function atArmyGate(x: number, z: number): boolean {
  return x < ARMY_GATE.x + 1 && x > ARMY_GATE.x - 40 && Math.abs(z - ARMY_GATE.z) < 18;
}

/** Guards at the gate: two by the barrier, one in the booth, one at the sign. */
export const GATE_GUARDS: readonly (Vec2 & { heading: number })[] = [
  { ...at(-156, -10), heading: -Math.PI / 2 },
  { ...at(-156, 10), heading: -Math.PI / 2 },
  { ...at(-146, 14.2), heading: -Math.PI / 2 },
  { ...at(-160, -14), heading: -Math.PI / 2 + 0.4 },
];

/**
 * The base's paved roads as road-network lines (lib/roadNetwork.ts
 * plannedRoads), so the main road runs on through the gate into the base and
 * every base street is part of one road map. They follow the asphalt drawn
 * in components/army/armyArchitecture.ts. The closed gate (a collider) still
 * blocks the way in until the base is bought.
 */
export const ARMY_ROADS: readonly { id: string; half: number; points: readonly Vec2[]; dirt?: boolean }[] = [
  // From the gate apron (where the road from the lake ends) to the parade ground.
  { id: "army-main", half: 5, points: [at(-164, 0), at(-32, 0)] },
  // The cross street past the parade ground, from the flight line to the barracks.
  { id: "army-cross", half: 4.5, points: [at(-38, -55), at(-38, 0), at(-38, 94)] },
  // Flight-line street and barracks street.
  { id: "army-flightline", half: 4.5, points: [at(-72, -55), at(-38, -55), at(70, -55)] },
  { id: "army-barracks", half: 4.5, points: [at(-90, 88), at(-38, 88), at(84, 88)] },
  // Down to the range and the Army Bucky's lot.
  { id: "army-range", half: 4, points: [at(84, 88), at(118, 88), at(118, -6)] },
  // Short drives off the main road: to the Army House door and the garage kiosk.
  { id: "army-house-drive", half: 3, points: [at(-122, 0), at(-122, -27)] },
  { id: "army-garage-drive", half: 3.5, points: [at(-68, 0), at(-68, -27)] },
  // Outside the fence: a dirt road from the gate apron around the north side
  // of the base to the big ring road, so the ring joins the road map here.
  {
    id: "army-ring-link",
    half: 4,
    dirt: true,
    points: [at(-176, 0), at(-176, -178), { x: Math.sqrt(1979 ** 2 - 178 ** 2) - 3, z: -178 }],
  },
];

/** The big ARMY BASE sign beside the road, facing the way you drive in. */
export const ARMY_SIGN = { ...at(-170, -16), heading: -Math.PI / 2 } as const;

export type ArmyBuildingKind =
  | "house"
  | "garage"
  | "store"
  | "canopy"
  | "command"
  | "barracks"
  | "hangar"
  | "shed"
  | "hut"
  | "booth"
  | "tower"
  | "firing"
  | "radar"
  | "fuel"
  | "berm";

/** A box on the ground: center, size along x (w) and z (d), height. */
export type ArmyBuilding = {
  id: string;
  label: string;
  kind: ArmyBuildingKind;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Which wall has the open doorway, if any ("n" faces -z, "s" faces +z). */
  door: "n" | "s" | "e" | "w" | null;
  /** Walk-through roofs (canopy, firing shed) do not block rides. */
  solid: boolean;
};

const b = (
  id: string,
  label: string,
  kind: ArmyBuildingKind,
  u: number,
  v: number,
  w: number,
  d: number,
  h: number,
  door: ArmyBuilding["door"] = null,
  solid = true,
): ArmyBuilding => ({ id, label, kind, ...at(u, v), w, d, h, door, solid });

/** Every building on the base. */
export const ARMY_BUILDINGS: readonly ArmyBuilding[] = [
  // The very front: the house you live in, the main garage, the canopy.
  b("armyHouse", "Army House", "house", -122, -34, 12, 10, 5.2, "s"),
  b("armyGarageHall", "Army Garage", "garage", -95, -40, 34, 36, 9, "s"),
  b("armyCanopy", "Army Garage Canopy", "canopy", -68, -34, 14, 12, 4.2, null, false),
  b("armyStore", "Army Sportsmanship", "store", -100, 46, 30, 20, 7.5, "n"),
  b("guardBooth", "Guard Booth", "booth", -146, 11, 3, 3, 3),
  // The middle: the briefing hut on the parade ground.
  b("armyHut", "Briefing Hut", "hut", 0, 0, 9, 6, 3.6, "w"),
  b("commandCenter", "Command Center", "command", 0, 62, 28, 16, 9),
  b("barracks1", "Barracks A", "barracks", -50, 104, 34, 11, 5),
  b("barracks2", "Barracks B", "barracks", 0, 104, 34, 11, 5),
  b("barracks3", "Barracks C", "barracks", 50, 104, 34, 11, 5),
  // The motor pool: two open vehicle sheds, open on the west side.
  b("shed1", "Motor Pool Shed 1", "shed", 75, 52, 14, 16, 6, "w"),
  b("shed2", "Motor Pool Shed 2", "shed", 75, 74, 14, 16, 6, "w"),
  b("fuelDepot", "Fuel Depot", "fuel", 120, 120, 30, 10, 6),
  // The flight line along the north fence.
  b("hangar1", "Hangar 1", "hangar", 20, -82, 34, 24, 12, "n"),
  b("hangar2", "Hangar 2", "hangar", 70, -82, 34, 24, 12, "n"),
  b("radar", "Radar Tower", "radar", -125, -85, 6, 6, 14),
  // The range: a covered firing line and an earth berm behind the targets.
  b("firingLine", "Firing Line", "firing", 50, 3, 6, 34, 3.2, "e", false),
  b("berm", "Range Berm", "berm", 145, 0, 6, 100, 5),
  // Guard towers in the corners and either side of the gate.
  ...(
    [
      [-144, -144],
      [144, -144],
      [-144, 144],
      [144, 144],
      [-144, -16],
      [-144, 16],
    ] as const
  ).map(([u, v], i) => b(`tower${i + 1}`, "Guard Tower", "tower", u, v, 4, 4, 9)),
];

export function armyBuilding(id: string): ArmyBuilding {
  const found = ARMY_BUILDINGS.find((x) => x.id === id);
  if (!found) throw new Error(`No army building ${id}`);
  return found;
}

/**
 * The hidden garage "vault": rides you own wait here, inside the closed main
 * garage, until you call one out at the kiosk. It sits 10 m from every wall,
 * further than the 8.4 m "hop on" reach, so nobody can climb into a stored
 * ride through the wall, and the world never draws them.
 */
export const ARMY_VAULT: Vec2 = { x: at(-95, -40).x, z: at(-95, -40).z };

/** The garage kiosk under the canopy, and where a called-out ride parks. */
export const ARMY_KIOSK: Vec2 = at(-68, -37);
export const ARMY_GARAGE_SPOT = { ...at(-68, -14), heading: Math.PI / 2 } as const;
/** Where trailers called out of the garage wait (beside the ride spot). */
export const ARMY_TRAILER_SPOT = { ...at(-88, -14), heading: Math.PI / 2 } as const;

/**
 * The garage ROOMS: four walk-in bays, open to the south (the road side) with
 * glass at the back, each four parking places deep. Everything stored in your
 * Army Garage parks in a room (aircraft in the hangars), so you can walk in,
 * "Get in" any of them and drive it out; the kiosk still calls any ride out.
 */
export const GARAGE_COLUMNS = [-12.75, -4.25, 4.25, 12.75] as const;
export const GARAGE_ROOMS: readonly (Vec2 & { heading: number })[] = GARAGE_COLUMNS.flatMap((du) =>
  [13, 4.5, -4, -12.5].map((dv) => ({ ...at(-95 + du, -40 + dv), heading: 0 })),
);
/** Aircraft parking inside the two hangars, beside the hangar's show plane. */
export const HANGAR_SPOTS: readonly (Vec2 & { heading: number })[] = [20, 70].flatMap((u) =>
  [-11, 11].map((du) => ({ ...at(u + du, -82), heading: Math.PI })),
);

/** True when a saved position is exactly the old hidden vault point. */
export function atArmyVaultPoint(p: { x: number; z: number }): boolean {
  return Math.abs(p.x - ARMY_VAULT.x) < 0.05 && Math.abs(p.z - ARMY_VAULT.z) < 0.05;
}

/** The airstrip along the north fence. Jets roll east (+x). */
export const ARMY_RUNWAY = {
  ...at(10, -118),
  length: 250,
  width: 20,
} as const;
/** Where an aircraft called out of the garage waits: the runway's west end. */
export const ARMY_RUNWAY_START = {
  x: ARMY_RUNWAY.x - ARMY_RUNWAY.length / 2 + 18,
  z: ARMY_RUNWAY.z,
  heading: Math.PI / 2,
} as const;
export const ARMY_HELIPADS: readonly Vec2[] = [at(-60, -80), at(-30, -80)];
export const HELIPAD_R = 8;

/** The parade ground (asphalt square) and the flagpole on its north edge. */
export const PARADE = { ...at(0, 0), half: 32 } as const;
export const FLAGPOLE: Vec2 = at(0, -22);

/** Display rides on the lot in front of Army Sportsmanship. */
export const STORE_LOT: readonly (Vec2 & { type: string })[] = [
  { ...at(-130, 24), type: "army-tank" },
  { ...at(-115, 24), type: "army-humvee" },
  { ...at(-101, 24), type: "army-mrap" },
  { ...at(-86, 24), type: "army-missiletruck" },
  { ...at(-71, 24), type: "army-ifv" },
];
/** Rides parked in the motor pool sheds (just for looks). */
export const MOTOR_POOL: readonly (Vec2 & { type: string })[] = [
  { ...at(76, 47), type: "army-truck" },
  { ...at(76, 52), type: "army-humvee" },
  { ...at(76, 57), type: "army-humvee" },
  { ...at(76, 69), type: "army-lighttank" },
  { ...at(76, 74), type: "army-artillery" },
  { ...at(76, 79), type: "army-apc" },
];
/** Big hardware on show around the base. */
export const SHOWPIECES: readonly (Vec2 & { type: string; heading: number })[] =
  [
    { ...at(-60, -55), type: "army-missiletruck", heading: Math.PI / 2 },
    { ...at(-42, -55), type: "army-artillery", heading: Math.PI / 2 },
    { ...at(20, -82), type: "army-fighterjet", heading: 0 },
    { ...at(70, -82), type: "army-transportheli", heading: 0 },
    { ...at(-30, -80), type: "army-attackheli", heading: 0 },
  ];

/** The base's own anti-aircraft guns on sandbag rings (they fire in a war). */
export const BASE_DEFENSES: readonly Vec2[] = [
  at(-130, -130),
  at(134, -140),
  at(-130, 130),
  at(136, 140),
  at(-20, -140),
  at(60, 130),
];

/** Empty sandbag rings where a turret you bought gets set up. */
export const TURRET_PADS: readonly Vec2[] = [
  at(-140, 60),
  at(-140, 90),
  at(-140, -60),
  at(-60, 140),
  at(-20, 140),
  at(20, 140),
  at(90, 140),
  at(100, 140),
];

/**
 * ARMY BUCKY'S: the base's own Bucky's travel center (Hank: "make sure
 * everything there is like camo"), between the motor pool and the fuel
 * depot. A reserved, flat lot on the base roads; the Bucky's builder's
 * station (components/Buckys.tsx) mounts here with theme "army". Pumps go on
 * the west half, chargers on the east half. Lot-local x runs along world x.
 */
export const ARMY_BUCKYS = { ...at(115, 80), halfX: 30, halfZ: 24, yaw: 0 } as const;

/** Pop-up targets on the range: they fall when hit and pop back up. */
export const POPUP_TARGETS: readonly (Vec2 & { id: string })[] = [80, 95, 110]
  .flatMap((u) => [-8, 4, 16].map((v) => ({ u, v })))
  .map(({ u, v }, i) => ({ id: `popup-${i + 1}`, ...at(u, v) }));

/** Plywood and block target houses: you cannot go in, but you can blow them up. */
export type TargetHouse = Vec2 & { id: string; w: number; d: number; h: number };
export const TARGET_HOUSES: readonly TargetHouse[] = [-40, -20, 0, 20, 40].map(
  (v, i) => ({ id: `target-house-${i + 1}`, ...at(126, v), w: 7, d: 7, h: 4 }),
);
/** How long a blown-up target house takes to be rebuilt, in seconds. */
export const TARGET_HOUSE_RESPAWN = 60;

/** The perimeter fence as straight runs, with the gate gap on the west side. */
export function armyFenceSegments(): { x1: number; z1: number; x2: number; z2: number }[] {
  const { x, z, half } = ARMY_BASE;
  const gap = ARMY_GATE.halfWidth;
  return [
    { x1: x - half, z1: z - half, x2: x + half, z2: z - half },
    { x1: x + half, z1: z - half, x2: x + half, z2: z + half },
    { x1: x + half, z1: z + half, x2: x - half, z2: z + half },
    { x1: x - half, z1: z + half, x2: x - half, z2: z + gap },
    { x1: x - half, z1: z - gap, x2: x - half, z2: z - half },
  ];
}

/** True inside the fence. */
export function insideArmyBase(x: number, z: number, margin = 0): boolean {
  return (
    Math.abs(x - ARMY_BASE.x) <= ARMY_BASE.half + margin &&
    Math.abs(z - ARMY_BASE.z) <= ARMY_BASE.half + margin
  );
}

/**
 * Hank: "The fences around the army base should make it so that none of the
 * animals get in." Wild animals stay out of both fenced bases (the army base
 * and the Robot Army base). Your dog and farm animals are not wildlife.
 */
export const ANIMAL_KEEP_OUT: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[] = [
  ARMY_BASE,
  ROBOT_BASE,
  // The Mudfest park is busy with trucks and people: no wolves at the tower.
  { ...MUDFEST_CENTER, half: MUDFEST_HALF },
].map((b) => ({ minX: b.x - b.half - 2, maxX: b.x + b.half + 2, minZ: b.z - b.half - 2, maxZ: b.z + b.half + 2 }))
  // Hank's Stunt Park: ramps and flying cars, no deer (lib/stuntPark.ts).
  .concat([{ minX: PARK.minX - 2, maxX: PARK.maxX + 2, minZ: PARK.minZ - 2, maxZ: PARK.maxZ + 2 }]);

/** True when a wild animal at this point would be inside a base fence. */
export function insideAnimalKeepOut(x: number, z: number): boolean {
  return ANIMAL_KEEP_OUT.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ);
}

/** Move a point inside a base out through the nearest fence (else unchanged). */
export function outsideAnimalKeepOut(x: number, z: number): { x: number; z: number; moved: boolean } {
  for (const b of ANIMAL_KEEP_OUT) {
    if (!(x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ)) continue;
    const edges = [x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z];
    const edge = edges.indexOf(Math.min(...edges));
    if (edge === 0) x = b.minX - 0.5;
    else if (edge === 1) x = b.maxX + 0.5;
    else if (edge === 2) z = b.minZ - 0.5;
    else z = b.maxZ + 0.5;
    return { x, z, moved: true };
  }
  return { x, z, moved: false };
}

/** Distance from a point to the base square (0 inside). */
export function distanceToArmyBase(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x - ARMY_BASE.x) - ARMY_BASE.half);
  const dz = Math.max(0, Math.abs(z - ARMY_BASE.z) - ARMY_BASE.half);
  return Math.hypot(dx, dz);
}

/** The building box a point is inside (grown by `pad`), if any. */
export function buildingAt(
  x: number,
  z: number,
  pad = 0,
  solidOnly = true,
): ArmyBuilding | null {
  for (const bd of ARMY_BUILDINGS) {
    if (solidOnly && !bd.solid) continue;
    if (
      Math.abs(x - bd.x) <= bd.w / 2 + pad &&
      Math.abs(z - bd.z) <= bd.d / 2 + pad
    )
      return bd;
  }
  return null;
}

/** GPS and "press E" spots for the base (lib/destinations.ts reads these). */
export const ARMY_DESTINATIONS = [
  {
    id: "armyBase",
    label: "Army Base",
    ...at(-162, 10),
    kind: "army" as const,
    icon: "★",
    radius: 10,
  },
  {
    id: "armyStore",
    label: "Army Sportsmanship",
    ...at(-100, 46),
    kind: "army" as const,
    icon: "▦",
    radius: 13,
  },
  {
    id: "armyGarage",
    label: "Army Garage",
    ...ARMY_KIOSK,
    kind: "army" as const,
    icon: "▤",
    radius: 8,
  },
  {
    id: "armyHut",
    label: "Talk to your soldiers (Briefing Hut)",
    ...at(0, 0),
    kind: "army" as const,
    icon: "📻",
    radius: 4.2,
  },
  // "Army Bucky's" is on the GPS as the Bucky's builder's "buckysArmy" store
  // (lib/catalog.ts STORE_LABELS), so it is not listed twice here.
  {
    id: "armyHouse",
    label: "Army House",
    ...at(-122, -27),
    kind: "home" as const,
    icon: "⌂",
    radius: 7,
  },
];
