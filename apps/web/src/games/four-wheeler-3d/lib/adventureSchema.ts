import { z } from "zod";
import { MAX_SEEDED_CELLS } from "./grassSeedLimits";

const id = z
  .string()
  .min(1)
  .max(80)
  .refine(
    (value) => !Object.hasOwn(Object.prototype, value) && value !== "prototype",
    "Reserved identifier",
  );
const count = z.number().int().min(0).max(1_000_000);
/** Most bought things that can lie away from the farm pallet at once. */
export const MAX_SET_DOWN = 200;
const money = z.number().min(0).max(1e12);
const position = z
  .object({
    x: z.number().min(-10000).max(10000),
    y: z.number().min(-1000).max(10000),
    z: z.number().min(-10000).max(10000),
  })
  .strict();
const record = <T extends z.ZodType>(value: T, limit = 500) =>
  z
    .record(id, value)
    .refine((v) => Object.keys(v).length <= limit, "Too many saved entries");
export const MAX_FLEET_VEHICLES = 500;
export const MAX_SPEED_UPGRADE = 1000;
/** Biggest grain load one machine can carry, in liters. */
export const MAX_GRAIN_LOAD = 100_000;
/** Most grain the farm silo holds per crop, in liters. */
export const MAX_SILO_LITERS = 1_000_000;
export const fleetVehicleSchema = z
  .object({
    id,
    type: id,
    position,
    heading: z.number().min(-100000).max(100000),
    paint: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    speedUpgrade: z.number().min(-1000).max(MAX_SPEED_UPGRADE),
    mud: z.number().min(0).max(1),
    cargo: z.array(id).max(12),
    hitch: id.nullable(),
    parked: z.boolean(),
    purchasePrice: money,
    cornLoad: count,
    capacity: z.number().int().min(0).max(12),
    parts: z.array(id).max(24).default([]),
    // Logs riding on a lumber trailer, and the chainsaw on a bed rack.
    logLoad: z.number().int().min(0).max(24).default(0),
    rackChainsaw: z.boolean().default(false),
    // Machine condition; old saves start like new.
    damage: z.number().min(0).max(1).default(0),
    wear: z.number().min(0).max(1).default(0),
    hours: z.number().min(0).max(1_000_000).default(0),
    // Grain in a combine tank or grain trailer (liters) and which crop it is.
    grainLoad: z.number().min(0).max(MAX_GRAIN_LOAD).default(0),
    grainType: id.nullable().default(null),
    // Gas or charge left, 0-100 percent (lib/fuel.ts). Missing means full,
    // so every save from before Bucky's still drives like it did.
    fuel: z.number().min(0).max(100).optional(),
    // The Tesla app's numbers (components/ui/phone/TeslaApp.tsx): miles
    // driven on this ride and barrel rolls done in it. Missing means none yet.
    miles: z.number().min(0).max(10_000_000).optional(),
    barrelRolls: z.number().int().min(0).max(1_000_000).optional(),
    // Rented from RV Town: the game day it goes back (lib/rvTown.ts).
    // Missing means owned, so every older save stays exactly as it was.
    rentalUntilDay: z.number().int().min(1).max(10_000_000).optional(),
    // A Farm Equipment store model on this base ride (lib/farmModels.ts).
    // Missing means the plain ride, so every older save loads unchanged.
    model: id.optional(),
  })
  .strict();
/** One farm field: two short base64 cell grids plus its crop clock and open bags. */
const fieldGrid = z
  .string()
  .max(2000)
  .regex(/^[A-Za-z0-9+/]*={0,2}$/);
const bagLeft = z.number().int().min(0).max(100);
export const savedFieldSchema = z
  .object({
    owned: z.boolean(),
    cells: fieldGrid,
    bonus: fieldGrid,
    cropId: id.nullable(),
    sownDay: z.number().int().min(0).max(1_000_000),
    seedLeft: bagLeft,
    fertLeft: bagLeft,
    limeLeft: bagLeft,
    harvested: count,
  })
  .strict();
const worldPoint = {
  x: z.number().min(-10000).max(10000),
  z: z.number().min(-10000).max(10000),
  heading: z.number().min(-100000).max(100000),
};
export const MAX_SAVED_LOGS = 300;
export const MAX_SAVED_STACKS = 60;
const task = z
  .object({
    id,
    offerId: id,
    remainingSeconds: z.number().min(0).max(60),
    // A phone-ordered Roadster's version and battery (optional: old orders load).
    parts: z.array(id).max(8).optional(),
  })
  .strict();

/** One bounded, versioned save contract, shared by client migration and the API. */
export const adventureSchema = z
  .object({
    rider: z
      .object({
        mode: z.enum(["vehicle", "foot", "boat", "aircraft"]),
        position,
        heading: z.number().min(-100000).max(100000),
      })
      .strict()
      .nullable(),
    activities: z
      .object({
        mowerOn: z.boolean(),
        cutGrass: record(
          z
            .number()
            .min(0)
            .max(2 ** 48 - 1),
          20000,
        ).refine(
          (cells) =>
            Object.entries(cells).every(([key, value]) =>
              key === "@epoch"
                ? Number.isInteger(value) && value <= 1_000_000
                : key.startsWith("b:")
                  ? Number.isInteger(value)
                  : value <= 100_000_000,
            ),
          "Invalid grass mask or clock",
        ),
        plowVehicleId: id.nullable(),
        plowDown: z.boolean(),
        plowLoad: z.number().min(0).max(5),
        snowPiles: z
          .array(
            z
              .object({
                x: z.number().min(-10000).max(10000),
                z: z.number().min(-10000).max(10000),
                size: z.number().min(0).max(5),
              })
              .strict(),
          )
          .max(1000),
        brokenProps: z.array(id).max(5000),
        goals: count,
      })
      .strict(),
    version: z.literal(1),
    nextId: count,
    fleet: record(fleetVehicleSchema, MAX_FLEET_VEHICLES),
    activeVehicleId: id.nullable(),
    inventory: record(count),
    plots: record(
      z
        .object({
          id,
          owned: z.boolean(),
          sizeLevel: z.number().int().min(0).max(4),
          buildings: z
            .array(
              z
                .object({
                  slot: z.union([z.literal(0), z.literal(1)]),
                  type: z.enum([
                    "garage",
                    "trophy",
                    "house-small",
                    "house-medium",
                    "house-huge",
                  ]),
                  doorOpen: z.boolean(),
                  parkedVehicleIds: z.array(id).max(100),
                })
                .strict(),
            )
            .max(2),
        })
        .strict(),
      6,
    ),
    dog: z
      .object({ hungerHours: z.number().min(0).max(24), alive: z.boolean() })
      .strict(),
    collectedBones: z.array(id).max(56),
    feeders: z
      .array(
        z
          .object({
            id,
            position,
            label: z.string().max(14),
            corn: z.number().min(0).max(18),
            scented: z.boolean(),
          })
          .strict(),
      )
      .max(100),
    stands: z
      .array(
        z.object({ id, position, type: z.enum(["tree", "ground"]) }).strict(),
      )
      .max(100),
    heldKills: record(count),
    trophyCounts: record(count),
    collectedSkulls: count,
    outfit: z
      .object({
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
        text: z.string().max(10),
      })
      .strict(),
    horses: z
      .array(
        z
          .object({
            id,
            position,
            heading: z.number(),
            color: id,
            saddle: id.nullable(),
          })
          .strict(),
      )
      .max(50),
    bucket: z
      .object({
        color: id,
        colorName: id,
        fill: z.number().min(0).max(1),
        uses: count,
      })
      .strict()
      .nullable(),
    hunting: z
      .object({
        worldSeed: count,
        removedAnimalIds: z.array(id).max(2000),
        carcasses: z
          .array(
            z.object({ id, type: id, position, heading: z.number() }).strict(),
          )
          .max(50),
        looseSkulls: z.array(z.object({ id, position }).strict()).max(1000),
        cornHours: z.number().min(0).max(4),
        wounded: z
          .array(
            z
              .object({ id, type: id, hoursLeft: z.number().min(0).max(4) })
              .strict(),
          )
          .max(12),
        targets: z
          .array(z.object({ id, position, heading: z.number() }).strict())
          .max(20),
        targetHits: count,
        targetBullseyes: count,
        camoOn: z.boolean(),
        useBow: z.boolean(),
        gruntUses: count,
        activeBait: id.nullable(),
        rainbowBaitUses: count,
        carryingCorn: z.boolean(),
      })
      .strict(),
    aircraftOwned: z.boolean(),
    trainOwned: z.boolean(),
    rocketOwned: z.boolean(),
    space: z
      .object({
        visited: z.array(id).max(4),
        gems: record(z.array(id).max(100), 4),
      })
      .strict(),
    delivery: task.nullable(),
    helperTask: z
      .object({
        id,
        kind: z.enum(["vehicle", "feeders"]),
        offerId: id.nullable(),
        remainingSeconds: z.number().min(0).max(60),
      })
      .strict()
      .nullable(),
    fireWater: z.number().min(0).max(100),
    ladderRaised: z.boolean(),
    garageDoorOpen: z.boolean(),
    // Chunk key -> the game day the mower last cut that chunk's tall grass.
    grassCutDay: record(z.number().int().min(0).max(1_000_000), 300).default(
      {},
    ),
    // The last game day it rained: dirt stays mud through the next day.
    lastRainDay: z.number().int().min(-1).max(1_000_000).default(-1),
    // Sown grass seed: 4 m cell "cx,cz" -> game hour it was sown (lib/grassSeed.ts).
    seededGrass: z
      .record(
        z.string().regex(/^-?\d{1,5},-?\d{1,5}$/),
        z.number().min(0).max(100_000_000),
      )
      .refine(
        (v) => Object.keys(v).length <= MAX_SEEDED_CELLS,
        "Too many saved entries",
      )
      .default({}),
    // Bought bags and boxes the kid set down away from the farm pallet
    // (lib/carry.ts). Inventory still says how many are owned.
    setDown: z
      .array(
        z
          .object({
            key: id,
            x: z.number().min(-10000).max(10000),
            z: z.number().min(-10000).max(10000),
            heading: z.number().min(-10).max(10),
          })
          .strict(),
      )
      .max(MAX_SET_DOWN)
      .default([]),
    // Cut logs lying in the world, and the piles they get stacked into.
    logs: z
      .array(z.object({ id, ...worldPoint }).strict())
      .max(MAX_SAVED_LOGS)
      .default([]),
    stacks: z
      .array(
        z
          .object({ id, ...worldPoint, count: z.number().int().min(1).max(40) })
          .strict(),
      )
      .max(MAX_SAVED_STACKS)
      .default([]),
    // Farm fields by id, and the silo's grain in liters by crop id.
    fields: record(savedFieldSchema, 16).default({}),
    silo: record(z.number().min(0).max(MAX_SILO_LITERS), 32).default({}),
    // The army base was bought at its gate for $50,000 (lib/armyEconomy.ts).
    // Optional: old saves have no field and start with the gate closed.
    armyBaseOwned: z.boolean().optional(),
    // Bucky's food and candy in the snack bag (lib/snacks.ts): at most 10 of
    // each, 40 in all. Optional: old saves have no bag.
    snackBag: record(z.number().int().min(0).max(10), 64).optional(),
    // Roadside cool spots found (lib/landmarks.ts). Optional.
    landmarksFound: z.array(id).max(32).optional(),
    // Hank's Stunt Park (lib/stuntScore.ts): bests and stars, every number bounded.
    stuntPark: z
      .object({
        bestScore: z.number().min(0).max(1_000_000),
        bestAir: z.number().min(0).max(120),
        mostFlips: z.number().int().min(0).max(100),
        backflips: z.number().int().min(0).max(1_000_000),
        rolls: z.number().int().min(0).max(1_000_000),
        spins: z.number().int().min(0).max(1_000_000),
        mostBuses: z.number().int().min(0).max(20),
        bestJump: z.number().min(0).max(5000),
        bestLaunch: z.number().min(0).max(5000),
        bestLap: z.number().min(0).max(36_000),
        loops: z.number().int().min(0).max(1_000_000),
        bikeLoops: z.number().int().min(0).max(1_000_000),
        crushed: z.number().int().min(0).max(1_000_000),
        climbedWall: z.boolean(),
        // Optional: saves from before the wall-ride stay valid.
        bestWallRide: z.number().min(0).max(3600).optional(),
        stars: z.array(id).max(64),
      })
      .strict()
      .optional(),
  })
  .strict();

/*
 * The save contract of the API and the sync journal.
 *
 * The client's sync journal takes a saved row only when parsing it changes
 * nothing (shared/lib/progressJournal.ts isJournalProgress), and a row saved
 * before these fields existed has none of them. So here every field that
 * came after the first release is optional with no default: such a row is a
 * valid, unchanged save, and migrateProgress (lib/migration.ts) fills the
 * missing fields when the game loads it. A save from this code always has
 * them, so nothing is lost either way.
 */
const fleetShape = fleetVehicleSchema.shape;
const savedFleetVehicleSchema = fleetVehicleSchema.extend({
  parts: fleetShape.parts.unwrap().optional(),
  logLoad: fleetShape.logLoad.unwrap().optional(),
  rackChainsaw: fleetShape.rackChainsaw.unwrap().optional(),
  damage: fleetShape.damage.unwrap().optional(),
  wear: fleetShape.wear.unwrap().optional(),
  hours: fleetShape.hours.unwrap().optional(),
  grainLoad: fleetShape.grainLoad.unwrap().optional(),
  grainType: fleetShape.grainType.unwrap().optional(),
});
const adventureShape = adventureSchema.shape;
const huntingShape = adventureShape.hunting.shape;
export const adventureSaveSchema = adventureSchema.extend({
  fleet: record(savedFleetVehicleSchema, MAX_FLEET_VEHICLES),
  hunting: adventureShape.hunting.extend({
    wounded: huntingShape.wounded.optional(),
    targets: huntingShape.targets.optional(),
    targetHits: huntingShape.targetHits.optional(),
    targetBullseyes: huntingShape.targetBullseyes.optional(),
  }),
  grassCutDay: adventureShape.grassCutDay.unwrap().optional(),
  lastRainDay: adventureShape.lastRainDay.unwrap().optional(),
  seededGrass: adventureShape.seededGrass.unwrap().optional(),
  setDown: adventureShape.setDown.unwrap().optional(),
  logs: adventureShape.logs.unwrap().optional(),
  stacks: adventureShape.stacks.unwrap().optional(),
  fields: adventureShape.fields.unwrap().optional(),
  silo: adventureShape.silo.unwrap().optional(),
});
