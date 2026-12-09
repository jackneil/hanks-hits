/**
 * Bucky's: Hank's giant Texas-style travel center.
 *
 * Hank's words: "There's a gas station called Bucky's, and it's a big, huge
 * gas station. You can go inside. On one side of the lot, you can get gas,
 * and on the other side, it's all electricity pumps or chargers for an
 * electric car or an electric truck."
 *
 * WHERE. On the open flat ground between the two country roads that leave
 * the ring road northwest of town (the spokes at 195 and 202.5 degrees, see
 * lib/terrain.ts). The front of the lot faces the 195 degree road, the one
 * that runs from the hub out toward land plot 4, so you pull straight in off
 * the road. `__tests__/buckys.test.ts` proves the lot misses every road,
 * field, mud pit, plot, cabin, treestand and the hub.
 *
 * LAYOUT, in lot meters: +z points out the front toward the road, +x runs
 * along the road back toward town.
 *   - the store: 34 m wide, 20 m deep, 7.5 m tall, front doors in the middle
 *   - west of it (x < 0): the gas canopy, 4 islands, 8 pumps, 16 lanes
 *   - east of it (x > 0): two rows of EV chargers under solar shade roofs
 *   - out front by the road: the big sign on a tall pole
 *
 * A SECOND Bucky's sits inside the army base (Hank: "everything there is
 * like camo"). Every Bucky's is a `BuckysSite`: where it is, which way it
 * faces, its theme ("classic" or "army"), its own store shelves, and its
 * layout. The army one is a compact layout on the lot the army base reserved
 * (lib/armyBase.ts ARMY_BUCKYS). Gas, charging and prices work the same at both.
 *
 * Pure numbers, so terrain, landmarks and the tests all use it.
 */
import { ARMY_BUCKYS } from "./armyBase";
import { MUDDYS_LOT } from "./mudfest";

const ROAD_ANGLE = (195 * Math.PI) / 180;
/** The ring road radius (lib/terrain.ts RING_RADIUS). */
const RING = 430;
/** How far out the 195 degree road the lot sits, and how far off it. */
const ALONG = 128;
const OFF = 29;

const dir = { x: Math.cos(ROAD_ANGLE), z: Math.sin(ROAD_ANGLE) };
/** The side of the road the lot is on (north, toward the other road). */
const side = { x: -dir.z, z: dir.x };

/** The lot center, in world meters. */
export const BUCKYS_CENTER = {
  x: RING * dir.x + dir.x * ALONG + side.x * OFF,
  z: RING * dir.z + dir.z * ALONG + side.z * OFF,
};

/** The lot's yaw: local +z (the front) points back at the road. */
export const BUCKYS_YAW = Math.atan2(-side.x, -side.z);

/** Half the lot: 100 m along the road, 46 m deep. */
export const BUCKYS_HALF = { x: 50, z: 23 } as const;

/** The flat ground height of the lot (it matches the road out front). */
export const BUCKYS_GROUND = 1.3;

/** The store building, in lot meters. */
export const BUCKYS_STORE = {
  x: 0,
  z: -12,
  width: 34,
  depth: 20,
  height: 7.5,
  /** The double doors in the middle of the front wall. */
  doorWidth: 5,
} as const;

/** The gas canopy over the pumps, in lot meters (min/max). */
export const GAS_CANOPY = { minX: -48, maxX: -20, minZ: -12, maxZ: 14, height: 5.6 } as const;
/** The EV charging area, in lot meters (min/max). */
export const EV_AREA = { minX: 20, maxX: 48, minZ: -14, maxZ: 12 } as const;

/** Pump island centers along x; every island has a pump at each z. */
export const PUMP_ISLAND_X = [-44, -37, -30, -23] as const;
export const PUMP_Z = [-5, 6] as const;
/** Island size: a long curb with two dispensers on it. */
export const ISLAND = { width: 1.2, length: 15 } as const;

/** One charger post and the parking bay in front of it, in lot meters. */
export type ChargerSpot = { x: number; z: number; facing: 1 | -1 };
/** Two rows of eight chargers. Row one backs onto the rear, row two faces it. */
export const CHARGERS: readonly ChargerSpot[] = [
  ...Array.from({ length: 8 }, (_, i) => ({ x: 23.5 + i * 3.2, z: -12.6, facing: 1 as const })),
  ...Array.from({ length: 8 }, (_, i) => ({ x: 23.5 + i * 3.2, z: 9.6, facing: -1 as const })),
];
/** A charging bay: 3.2 m wide, 5.6 m deep, in front of its post. */
export const BAY = { width: 3.2, depth: 5.6 } as const;

/** The big sign out by the road, in lot meters. */
export const BUCKYS_SIGN = { x: 14, z: 19, height: 22, radius: 4.2 } as const;

/** A box in lot meters (min/max on x and z). */
export type LotRect = { minX: number; maxX: number; minZ: number; maxZ: number };

/** Everything about where things stand on one Bucky's lot, in lot meters. */
export type BuckysLayout = {
  half: { x: number; z: number };
  /** Extra paving out the front, toward the road. */
  apron: number;
  store: { x: number; z: number; width: number; depth: number; height: number; doorWidth: number };
  gas: LotRect & { height: number };
  pumpIslandX: readonly number[];
  pumpZ: readonly [number, number];
  island: { width: number; length: number };
  ev: LotRect;
  chargers: readonly ChargerSpot[];
  /** The z of each charger row (a solar shade roof over each). */
  chargerRows: readonly number[];
  sign: { x: number; z: number; height: number; radius: number };
  /** Painted parking spaces in front of the store. */
  parking: { fromX: number; count: number; z: number };
  statue: { x: number; z: number };
};

export const CLASSIC_LAYOUT: BuckysLayout = {
  half: BUCKYS_HALF,
  apron: 4,
  store: BUCKYS_STORE,
  gas: GAS_CANOPY,
  pumpIslandX: PUMP_ISLAND_X,
  pumpZ: PUMP_Z,
  island: ISLAND,
  ev: EV_AREA,
  chargers: CHARGERS,
  chargerRows: [-12.6, 9.6],
  sign: BUCKYS_SIGN,
  parking: { fromX: -15, count: 12, z: 8.2 },
  statue: { x: 7.5, z: BUCKYS_STORE.z + BUCKYS_STORE.depth / 2 + 3.4 },
};

/** The compact army lot: 60 m by 48 m (lib/armyBase.ts ARMY_BUCKYS). */
export const ARMY_LAYOUT: BuckysLayout = {
  half: { x: ARMY_BUCKYS.halfX, z: ARMY_BUCKYS.halfZ },
  apron: 0,
  store: { x: 0, z: -14, width: 22, depth: 14, height: 6.5, doorWidth: 4 },
  gas: { minX: -29, maxX: -12, minZ: -6, maxZ: 16, height: 5.6 },
  pumpIslandX: [-24.5, -16.5],
  pumpZ: [0.5, 9.5],
  island: { width: 1.2, length: 13 },
  ev: { minX: 12, maxX: 29, minZ: -8, maxZ: 16 },
  chargers: [
    ...Array.from({ length: 5 }, (_, i) => ({ x: 14 + i * 3.2, z: -6.6, facing: 1 as const })),
    ...Array.from({ length: 5 }, (_, i) => ({ x: 14 + i * 3.2, z: 14, facing: -1 as const })),
  ],
  chargerRows: [-6.6, 14],
  sign: { x: 0, z: 19.5, height: 14, radius: 3 },
  parking: { fromX: -9, count: 7, z: 2 },
  statue: { x: 6, z: -3.6 },
};

/**
 * The mud one at Mudfest (MUDDYS_SITE): the same compact lot as the army
 * one, but brown and orange, mud-splattered, and its mascot is Muddy, a
 * friendly mud monster.
 */
export const MUDDYS_LAYOUT: BuckysLayout = { ...ARMY_LAYOUT, statue: { x: 6, z: -3.6 } };

export type BuckysTheme = "classic" | "army" | "mud";

/** One Bucky's on the map. */
export type BuckysSite = {
  id: string;
  label: string;
  /** Its own shelves in lib/catalog.ts. */
  storeId: "buckys" | "buckysArmy" | "muddys";
  theme: BuckysTheme;
  /** Lot center in world meters, and the yaw that turns lot axes to world. */
  x: number;
  z: number;
  yaw: number;
  /** Lot height; leave out to read the ground there (the army base pad). */
  ground?: number;
  /** True when the terrain must level a pad for it (lib/terrain.ts). */
  pads: boolean;
  layout: BuckysLayout;
};

/** The original, out on the northwest road. */
export const BUCKYS_SITE: BuckysSite = {
  id: "buckys",
  label: "Bucky's",
  storeId: "buckys",
  theme: "classic",
  ...BUCKYS_CENTER,
  yaw: BUCKYS_YAW,
  ground: BUCKYS_GROUND,
  pads: true,
  layout: CLASSIC_LAYOUT,
};

/**
 * HUNTY'S: the camo one inside the army base, on the lot it reserved. Its
 * mascot is Hunty, a soldier taking on a Robot Army robot. Its front (the
 * sign, the pump lanes, the doors) faces north, toward the parade ground and
 * the middle of the base, so the yaw is a half turn: lot +x runs west, which
 * puts the pumps on the east side and the chargers on the west.
 */
export const ARMY_BUCKYS_SITE: BuckysSite = {
  id: "buckysArmy",
  // Hank: "the Bucky's at the army should be called Hunty's".
  label: "Hunty's",
  storeId: "buckysArmy",
  theme: "army",
  x: ARMY_BUCKYS.x,
  z: ARMY_BUCKYS.z,
  yaw: Math.PI,
  pads: false,
  layout: ARMY_LAYOUT,
};

/** Muddy's, at Mudfest Row by the park gate (lib/mudfest.ts MUDDYS_LOT). */
export const MUDDYS_SITE: BuckysSite = {
  id: "muddys",
  label: "Muddy's",
  storeId: "muddys",
  theme: "mud",
  x: MUDDYS_LOT.x,
  z: MUDDYS_LOT.z,
  yaw: MUDDYS_LOT.yaw,
  pads: false,
  layout: MUDDYS_LAYOUT,
};

/**
 * The little roadside Bucky's (Hank: "make sure that there are some small
 * Bucky's on the way, like on the roads"): a small store, 4 gas pumps, 4 EV
 * chargers and a short sign, on a 44 m by 30 m lot whose front meets the road.
 */
export const MINI_LAYOUT: BuckysLayout = {
  half: { x: 22, z: 15 },
  apron: 2,
  store: { x: 0, z: -9, width: 13, depth: 9, height: 5, doorWidth: 3.6 },
  gas: { minX: -22, maxX: -8, minZ: -3, maxZ: 12, height: 5 },
  pumpIslandX: [-18, -12],
  pumpZ: [1.5, 8],
  island: { width: 1.2, length: 9 },
  ev: { minX: 9, maxX: 21, minZ: -6, maxZ: 9 },
  chargers: Array.from({ length: 4 }, (_, i) => ({ x: 10.5 + i * 3.2, z: -4.6, facing: 1 as const })),
  chargerRows: [-4.6],
  sign: { x: 0, z: 12, height: 10, radius: 2.2 },
  parking: { fromX: -6, count: 5, z: 1 },
  statue: { x: 4.5, z: -2 },
};

const mini = (id: string, toward: string, x: number, z: number, yaw: number): BuckysSite & { toward: string } => ({
  id: `buckys:${id}`,
  label: "Bucky's (Mini)",
  toward,
  storeId: "buckys",
  theme: "classic",
  x,
  z,
  yaw,
  pads: true,
  layout: MINI_LAYOUT,
});

/**
 * The minis, on clear ground beside the long country roads out of town,
 * about halfway to the far places. Found by a search for flat open ground
 * off every road and away from every landmark; __tests__/buckys.test.ts
 * checks each one.
 */
export const MINI_BUCKYS_SITES = [
  mini("mini-mudfest", "Mudfest", -783.8, -346.8, -0.393),
  mini("mini-mountain", "the Mountain", 526.4, -497.4, -2.356),
  mini("mini-army", "the Army Base", 506, 20.5, Math.PI),
] as const;

/** Flat squares for a mini's lot, centered where the lot is (lib/terrain.ts). */
export function miniPads(site: BuckysSite): { x: number; z: number; half: number }[] {
  const out: { x: number; z: number; half: number }[] = [];
  for (const lx of [-16, 0, 16]) for (const lz of [-8, 6]) out.push({ ...lotToWorld(lx, lz, site), half: 11 });
  return out;
}

/** Where a mini's pad height comes from: the middle of the road out front. */
export function miniRoadPoint(site: BuckysSite): { x: number; z: number } {
  return lotToWorld(0, site.layout.half.z + 6, site);
}

/** Every place in the world that sells gas or electricity. Nowhere else does. */
export const BUCKYS_SITES: readonly BuckysSite[] = [BUCKYS_SITE, ARMY_BUCKYS_SITE, MUDDYS_SITE, ...MINI_BUCKYS_SITES];

/** The closest place to get gas or a charge, of any kind, from a point. */
export function nearestStation(x: number, z: number): BuckysSite {
  return [...BUCKYS_SITES].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
}

/** Lot meters to world meters (x and z only). */
export function lotToWorld(lx: number, lz: number, site: BuckysSite = BUCKYS_SITE): { x: number; z: number } {
  const c = Math.cos(site.yaw),
    s = Math.sin(site.yaw);
  return { x: site.x + lx * c + lz * s, z: site.z - lx * s + lz * c };
}

/** World meters to lot meters. */
export function worldToLot(x: number, z: number, site: BuckysSite = BUCKYS_SITE): { x: number; z: number } {
  const c = Math.cos(site.yaw),
    s = Math.sin(site.yaw);
  const dx = x - site.x,
    dz = z - site.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/** A site's store center in world meters: where the shop counter answers. */
export const storeWorld = (site: BuckysSite) => lotToWorld(site.layout.store.x, site.layout.store.z, site);
export const BUCKYS_STORE_WORLD = storeWorld(BUCKYS_SITE);
export const ARMY_BUCKYS_STORE_WORLD = storeWorld(ARMY_BUCKYS_SITE);
export const MUDDYS_STORE_WORLD = storeWorld(MUDDYS_SITE);

const inRect = (p: { x: number; z: number }, r: LotRect) =>
  p.x >= r.minX && p.x <= r.maxX && p.z >= r.minZ && p.z <= r.maxZ;

/** True anywhere on one site's paved lot (the classic one by default). */
export function onBuckysLot(x: number, z: number, margin = 0, site: BuckysSite = BUCKYS_SITE): boolean {
  const p = worldToLot(x, z, site);
  const h = site.layout.half;
  return Math.abs(p.x) <= h.x + margin && Math.abs(p.z) <= h.z + margin;
}

/** The Bucky's a point is on, if any. */
export function buckysSiteAt(x: number, z: number, margin = 0): BuckysSite | null {
  return BUCKYS_SITES.find((site) => onBuckysLot(x, z, margin, site)) ?? null;
}

/** True under any gas canopy (a gas ride parked here can fill up). */
export function atGasPump(x: number, z: number): boolean {
  return BUCKYS_SITES.some((site) => inRect(worldToLot(x, z, site), site.layout.gas));
}

/** The charger bay a point is parked in (at whichever Bucky's), or -1. */
export function chargerBayAt(x: number, z: number): number {
  for (const site of BUCKYS_SITES) {
    const p = worldToLot(x, z, site);
    const i = site.layout.chargers.findIndex((c) => {
      const bayZ = c.z + c.facing * (0.4 + BAY.depth / 2);
      return Math.abs(p.x - c.x) <= BAY.width / 2 + 0.3 && Math.abs(p.z - bayZ) <= BAY.depth / 2 + 0.8;
    });
    if (i >= 0) return i;
  }
  return -1;
}

/** True in the EV part of any lot (close enough to a charger to plug in). */
export function atCharger(x: number, z: number): boolean {
  return BUCKYS_SITES.some((site) => inRect(worldToLot(x, z, site), site.layout.ev));
}

/**
 * Flat squares the terrain levels for the classic lot (lib/terrain.ts pads).
 * Squares are axis aligned in the world, so two rows of five, a little
 * larger than the gaps between them, cover the turned rectangle and apron.
 */
export function buckysPads(): { x: number; z: number; half: number }[] {
  return [
    ...[-40, -20, 0, 20, 40].map((lx) => ({ ...lotToWorld(lx, -12), half: 15.5 })),
    // The front row reaches out over the apron to the road edge.
    ...[-40, -20, 0, 20, 40].map((lx) => ({ ...lotToWorld(lx, 12), half: 17 })),
  ];
}

/** A lot outline in world meters, corners in order. */
export function buckysCorners(margin = 0, site: BuckysSite = BUCKYS_SITE): { x: number; z: number }[] {
  const hx = site.layout.half.x + margin,
    hz = site.layout.half.z + margin;
  return [
    lotToWorld(-hx, -hz, site),
    lotToWorld(hx, -hz, site),
    lotToWorld(hx, hz, site),
    lotToWorld(-hx, hz, site),
  ];
}
