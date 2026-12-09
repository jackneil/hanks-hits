import {
  HORSE_PEN,
  LANDMARKS,
  LAND_PLOTS,
  RUNWAY,
  TREESTANDS,
} from "./landmarks";
import type { StuntProgress } from "./stuntScore";
import {
  createActivitiesProgress,
  type ActivitiesProgress,
} from "./activities";
import { starterPaint } from "./paint";
import type { SavedField } from "./fields";

export type AdventurePosition = { x: number; y: number; z: number };
export type SavedRider = {
  mode: "vehicle" | "foot" | "boat" | "aircraft";
  position: AdventurePosition;
  heading: number;
};
export type FleetVehicle = {
  id: string;
  type: string;
  position: AdventurePosition;
  heading: number;
  paint: string;
  /** Purchased additional top speed, in displayed mph. */
  speedUpgrade: number;
  mud: number;
  cargo: string[];
  hitch: string | null;
  parked: boolean;
  purchasePrice: number;
  capacity: number;
  cornLoad: number;
  /** Bolt-on parts bought at Custom Works (ids from lib/parts.ts). */
  parts: string[];
  /** Logs riding on a lumber trailer. */
  logLoad: number;
  /** The chainsaw is sitting on this ride's bed rack. */
  rackChainsaw: boolean;
  /** Machine condition (lib/condition.ts): damage and paint wear 0..1, operating hours. */
  damage: number;
  wear: number;
  hours: number;
  /** Grain in a combine tank or grain trailer, in liters (lib/fields.ts). */
  grainLoad: number;
  /** Which crop that grain is (a lib/crops.ts id), or null when empty. */
  grainType: string | null;
  /** Gas or charge left, 0-100 percent (lib/fuel.ts). Missing means full. */
  fuel?: number;
  /** Miles driven on this ride, and barrel rolls done in it (the Tesla app). */
  miles?: number;
  barrelRolls?: number;
  /**
   * Rented from RV Town (lib/rvTown.ts): it goes back on the morning of this
   * game day. Missing means you own it.
   */
  rentalUntilDay?: number;
  /**
   * A Farm Equipment store model riding on this base type (lib/farmModels.ts):
   * its own name, badges and price. Missing means the plain ride.
   */
  model?: string;
};
/** A cut log lying in the world, and a pile of them a ride can drive over. */
export type SavedLog = { id: string; x: number; z: number; heading: number };
export type SavedLogStack = SavedLog & { count: number };
export type PlotBuilding = {
  slot: 0 | 1;
  type: "garage" | "trophy" | "house-small" | "house-medium" | "house-huge";
  doorOpen: boolean;
  parkedVehicleIds: string[];
};
export type LandPlot = {
  id: string;
  owned: boolean;
  sizeLevel: number;
  buildings: PlotBuilding[];
};
export type Feeder = {
  id: string;
  position: AdventurePosition;
  label: string;
  corn: number;
  scented: boolean;
};
/** A bullseye on a stand, set up wherever the kid wants to practice. */
export type PracticeTarget = {
  id: string;
  position: AdventurePosition;
  heading: number;
};
export type Stand = {
  id: string;
  position: AdventurePosition;
  type: "tree" | "ground";
};
export type Horse = {
  id: string;
  position: AdventurePosition;
  heading: number;
  color: string;
  saddle: string | null;
};
export type MilkBucket = {
  color: string;
  colorName: string;
  fill: number;
  uses: number;
};
export type Delivery = {
  id: string;
  offerId: string;
  /** Remaining real seconds, advanced by the running game, not wall time. */
  remainingSeconds: number;
  /**
   * Parts the ride arrives with: the Roadster version and battery (or King
   * of the Sea's battery) picked on the phone (lib/teslaOrder.ts). Optional,
   * so older saved orders still load.
   */
  parts?: string[];
};
export type HelperTask = {
  id: string;
  kind: "vehicle" | "feeders";
  offerId: string | null;
  remainingSeconds: number;
};

/** Serializable ownership and world state. Live physics objects stay outside saves. */
export type AdventureProgress = {
  /** Bought the army base at its gate (optional; old saves do not have it). */
  armyBaseOwned?: boolean;
  /** Hank's Stunt Park bests and challenge stars (optional; old saves do not have it). */
  stuntPark?: StuntProgress;
  /** Bucky's food and candy to eat, by snack key (lib/snacks.ts; optional, old saves have none). */
  snackBag?: Record<string, number>;
  /** Roadside cool spots found, by id (lib/landmarks.ts; optional). */
  landmarksFound?: string[];
  rider: SavedRider | null;
  activities: ActivitiesProgress;
  version: 1;
  nextId: number;
  fleet: Record<string, FleetVehicle>;
  activeVehicleId: string | null;
  inventory: Record<string, number>;
  plots: Record<string, LandPlot>;
  dog: { hungerHours: number; alive: boolean };
  collectedBones: string[];
  feeders: Feeder[];
  stands: Stand[];
  heldKills: Record<string, number>;
  trophyCounts: Record<string, number>;
  collectedSkulls: number;
  outfit: { color: string; text: string };
  horses: Horse[];
  bucket: MilkBucket | null;
  hunting: {
    worldSeed: number;
    removedAnimalIds: string[];
    carcasses: {
      id: string;
      type: string;
      position: AdventurePosition;
      heading: number;
    }[];
    looseSkulls: { id: string; position: AdventurePosition }[];
    cornHours: number;
    /** Animals hit by one arrow, with the game hours left before they drop. */
    wounded: { id: string; type: string; hoursLeft: number }[];
    /** Practice targets the player has set up, and the score they have rung up. */
    targets: PracticeTarget[];
    targetHits: number;
    targetBullseyes: number;
    camoOn: boolean;
    useBow: boolean;
    gruntUses: number;
    activeBait: string | null;
    rainbowBaitUses: number;
    carryingCorn: boolean;
  };
  aircraftOwned: boolean;
  trainOwned: boolean;
  rocketOwned: boolean;
  space: { visited: string[]; gems: Record<string, string[]> };
  delivery: Delivery | null;
  helperTask: HelperTask | null;
  fireWater: number;
  ladderRaised: boolean;
  garageDoorOpen: boolean;
  /**
   * The game day the mower last cut the tall grass in a chunk, keyed by chunk
   * key. Missing means never cut, so it has been growing since day one.
   */
  grassCutDay: Record<string, number>;
  /** The last game day it rained, or -1 (lib/weatherState.ts: mud for a day after). */
  lastRainDay: number;
  /** Sown grass seed: 4 m cell "cx,cz" -> the game hour it was sown (lib/grassSeed.ts). */
  seededGrass: Record<string, number>;
  /**
   * Bought bags and boxes set down away from the farm pallet, by inventory
   * key (lib/carry.ts). Missing in older saves, which means "all on the pallet".
   */
  setDown?: SetDownItem[];
  /** Logs on the ground, oldest first. Bounded, so a save never grows forever. */
  logs: SavedLog[];
  /** Log piles a ride can drive over. */
  stacks: SavedLogStack[];
  /** Farm fields by id (lib/fields.ts). Missing means never bought. */
  fields: Record<string, SavedField>;
  /** Grain stored in the farm silo, liters by crop id. */
  silo: Record<string, number>;
};

/** The starter rides parked inside HANK'S GARAGE, in fleet index order. */
export const STARTER_GARAGE_TYPES = [
  "utv",
  "truck",
  "moto",
  "lambo",
  "truck",
  "lambo",
  "utv",
] as const;

/**
 * Where starter ride `i` parks, as an offset from LANDMARKS.garage.
 *
 * The garage is 16 wide (x +/-8) and 12 deep (z +/-6), so a single row of
 * seven rides poked straight through the side walls. Two rows fit instead:
 * the four long rides (two trucks at 6.5 m, two supercars at 5 m) go in the
 * back row, and the three short ones (two side-by-sides, one motorcycle) go up
 * front, which is the only split that fits 12 m of depth once every footprint
 * keeps ~0.5 m clear of a wall. Headings stay at 0, so length runs along z.
 * The front row leaves the middle of the 5 m door lane to the skinny
 * motorcycle so the kid can still drive straight out.
 */
export function starterGarageSlot(i: number): { x: number; z: number } {
  const back = [-6.4, -2.1, 2.1, 6.4],
    front = [-5.4, 0, 5.4];
  // Back row holds indices 1, 3, 4, 5 (the trucks and supercars).
  const backRow = [1, 3, 4, 5].indexOf(i);
  if (backRow >= 0) return { x: back[backRow], z: -2.2 };
  return { x: front[[0, 2, 6].indexOf(i)], z: 3.5 };
}

/** New game starter fleet matches the original garage, dock and airfield. */
export function createAdventureProgress(): AdventureProgress {
  const fleet: Record<string, FleetVehicle> = {};
  const add = (
    id: string,
    type: string,
    x: number,
    z: number,
    price: number,
    capacity = 0,
    // Garage slot index, so the seven rides inside all wear different colors.
    starterIndex = -1,
  ) => {
    fleet[id] = {
      id,
      type,
      position: { x, y: 0, z },
      heading: 0,
      paint: starterPaint(type, starterIndex),
      speedUpgrade: 0,
      mud: 0,
      cargo: [],
      hitch: null,
      parked: id !== "starter-atv",
      purchasePrice: price,
      capacity,
      cornLoad: 0,
      parts: [],
      logLoad: 0,
      rackChainsaw: false,
      damage: 0,
      wear: 0,
      hours: 0,
      grainLoad: 0,
      grainType: null,
    };
  };
  // A new game starts on the quad right beside the house (Hank's request).
  add(
    "starter-atv",
    "atv",
    LANDMARKS.house.x + 12,
    LANDMARKS.house.z + 4,
    20000,
  );
  // Face east toward town. Facing north (heading 0) pointed the quad straight
  // at the playground slide, so holding gas at the start wedged it there.
  fleet["starter-atv"].heading = Math.PI / 2;
  STARTER_GARAGE_TYPES.forEach((type, i) => {
    const slot = starterGarageSlot(i);
    add(
      `starter-${type}-${i}`,
      type,
      LANDMARKS.garage.x + slot.x,
      LANDMARKS.garage.z + slot.z,
      type === "lambo" ? 50000 : 20000,
      0,
      i,
    );
  });
  add(
    "starter-boat",
    "boat",
    LANDMARKS.dockWater.x,
    LANDMARKS.dockWater.z,
    5000,
  );
  add("starter-plane", "plane", RUNWAY.x, RUNWAY.z, 60000);
  add("starter-heli", "heli", LANDMARKS.helipad.x, LANDMARKS.helipad.z, 80000);
  add("starter-trailer", "trailer", LANDMARKS.garage.x - 16, 9, 5000, 1);
  add(
    "starter-boattrailer",
    "boattrailer",
    LANDMARKS.garage.x + 16,
    9,
    5000,
    1,
  );
  return {
    rider: null,
    version: 1,
    nextId: 1,
    fleet,
    activeVehicleId: "starter-atv",
    inventory: { rifle: 1 },
    plots: Object.fromEntries(
      LAND_PLOTS.map((p) => [
        p.id,
        { id: p.id, owned: false, sizeLevel: 0, buildings: [] },
      ]),
    ),
    dog: { hungerHours: 0, alive: true },
    collectedBones: [],
    feeders: TREESTANDS.map((p, i) => ({
      id: `feeder-${i + 1}`,
      position: { x: p.x + 80 / 18, y: 0, z: p.z - 20 / 18 },
      label: `Feeder ${i + 1}`,
      corn: 18,
      scented: false,
    })),
    stands: TREESTANDS.map((p, i) => ({
      id: `stand-${i + 1}`,
      position: { ...p, y: 0 },
      type: "tree",
    })),
    heldKills: {},
    trophyCounts: {},
    collectedSkulls: 0,
    outfit: { color: "#d3c6a3", text: "HANK" },
    horses: ["#966342", "#292522", "#eee0c7", "#c9a36c", "#a24c32"].map(
      (color, i) => ({
        id: `horse-${i + 1}`,
        position: {
          x: HORSE_PEN.x - 5 + (i % 3) * 5,
          y: 0,
          z: HORSE_PEN.z - 3 + Math.floor(i / 3) * 5,
        },
        heading: 0,
        color,
        saddle: null,
      }),
    ),
    bucket: null,
    activities: createActivitiesProgress(),
    hunting: {
      worldSeed: 1987,
      removedAnimalIds: [],
      carcasses: [],
      looseSkulls: [],
      cornHours: 0,
      wounded: [],
      targets: [],
      targetHits: 0,
      targetBullseyes: 0,
      camoOn: false,
      useBow: false,
      gruntUses: 0,
      activeBait: null,
      rainbowBaitUses: 0,
      carryingCorn: false,
    },
    aircraftOwned: false,
    trainOwned: false,
    rocketOwned: false,
    space: { visited: [], gems: {} },
    delivery: null,
    helperTask: null,
    fireWater: 100,
    ladderRaised: false,
    garageDoorOpen: false,
    grassCutDay: {},
    seededGrass: {},
    lastRainDay: -1,
    setDown: [],
    logs: [],
    stacks: [],
    fields: {},
    silo: {},
  };
}

/** One bought bag or box lying where the kid put it down (lib/carry.ts). */
export type SetDownItem = { key: string; x: number; z: number; heading: number };
