/**
 * The tuning table for every ground vehicle, derived from the 2D game.
 *
 * Source of truth: the `SPEEDS` table in
 * `apps/web/public/games/four-wheeler-adventure/index.html` (lines 697-725)
 * and the `FOR_SALE` price lists beside it.
 *
 * SPEED. The 2D game runs in units per frame. `SCALE.SPEED` (0.38) turns a 2D
 * `max` into meters per second and keeps the ORDER and the RATIOS of the whole
 * roster, which is what the design doc settled on. See `lib/constants.ts`.
 *
 * STEERING. The 2D `turn` is radians per frame of yaw. The 3D game needs a
 * maximum wheel ANGLE instead, so one factor converts the whole column:
 * `STEER_SCALE = 0.55 / 0.062`, which puts the ATV at 0.55 rad (about 31
 * degrees) and the 18-wheeler at 0.30 rad. Every other row keeps its place
 * between them.
 *
 * FORCE. Engine and brake force are per wheel. They scale with the vehicle
 * mass and the 2D `accel` / `brake` column, so a heavy truck needs more force
 * for the same push and the roster keeps the 2D feel.
 *
 * REVERSE. The 2D `rev` column is a reverse speed cap in units per frame, and
 * a literal port makes reverse a 1.9 m/s crawl. A kid needs to back away from
 * a tree, so `reverseFactor` has a documented floor of 0.25: reverse tops out
 * at a quarter of the forward speed when the 2D ratio is lower than that.
 */

import { SCALE } from "./constants";
import { BIKES } from "./catalog";
import { brandName } from "./brands";

/** Every id the 3D game can drive or walk as. */
export const VEHICLE_IDS = [
  "foot",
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
  // RV Town (lib/rvTown.ts): the 40-foot Class A and the Class B camper van.
  "classa",
  "classb",
  "bike",
  "kids",
  "bmx",
  "cruiser",
  "mtb",
  "road",
  "ebike",
  "emtb",
  "supere",
  // Farm Equipment dealer machines (FS25 style). Not in the 2D game.
  "midtractor",
  "bigtractor",
  "combine",
  "bigcombine",
  // The electric sports car from the dealership showroom (lib/brands.ts).
  "tesla",
  // Hank: "Add the Model X, the Model Y, and the Model S" (lib/teslaModels.ts).
  "teslas",
  "teslax",
  "teslay",
  // Hank: "Add the Cybertruck... just like the one in real life" (lib/cybertruck.ts).
  "cybertruck",
  // Hank: "Add a car to the dealership called King of the Sea" (lib/seaCar.ts).
  "kingofsea",
] as const;

export type VehicleId = (typeof VEHICLE_IDS)[number];

export type ChassisDims = {
  /** Along the driving direction (local +Z), in meters. */
  length: number;
  /** Across the vehicle (local X), in meters. */
  width: number;
  /** Top to bottom (local Y), in meters. */
  height: number;
};

export type SuspensionTuning = {
  /** How far the wheel hangs below its mount when nothing pushes on it. */
  restLength: number;
  /** Spring rate. Higher is stiffer. */
  stiffness: number;
  /** Damping while the spring squashes. */
  compression: number;
  /** Damping while the spring pushes back out. */
  relaxation: number;
  /** The furthest the spring may move from rest. */
  maxTravel: number;
  /**
   * The most one spring may push, in newtons. Rapier's default is 6000 N,
   * which cannot even hold up one corner of a 2.5 tonne truck, so this grows
   * with the ride's weight (see `maxSuspensionForceFor`).
   */
  maxForce: number;
};

export type VehicleTuning = {
  id: VehicleId;
  /** Kid-level name shown in the game. */
  label: string;
  emoji: string;
  /** Top speed in meters per second. */
  maxSpeed: number;
  /** Engine force per wheel, in newtons. */
  engineForce: number;
  /** Brake force per wheel. */
  brakeForce: number;
  /** Share of the forward speed and force used when backing up. */
  reverseFactor: number;
  /** Largest front wheel angle, in radians. */
  maxSteer: number;
  /** Chassis mass in kilograms. */
  mass: number;
  chassis: ChassisDims;
  /** Front tire radius (and every tire's, unless `rearWheelRadius` is set). */
  wheelRadius: number;
  /**
   * Rear tire radius, when the back tires are a different size: a tractor's
   * big drive wheels, a combine's small steering wheels. The rear mounts sit
   * higher (or lower) by the difference, so the chassis still rides level.
   */
  rearWheelRadius?: number;
  /**
   * Steer with the back wheels instead of the front, the way a combine does
   * (its big drive wheels are up front under the header).
   */
  rearSteer?: boolean;
  /** Four mount points in chassis space: front left, front right, rear left, rear right. */
  wheelPositions: [number, number, number][];
  suspension: SuspensionTuning;
  /**
   * Tire grip, like a real tire's friction coefficient: about how many g the
   * ride can corner or brake at on a dry paved road before it slides. Rapier
   * caps each wheel's sideways push at load x this, so it really is the limit.
   * Surfaces, weather and tires multiply it (see lib/surface.ts).
   */
  frictionSlip: number;
  /** Sideways grip. The ice rule lowers this too. */
  sideFrictionStiffness: number;
  /** Body lean in a corner, in degrees per g. Drawn, not simulated. */
  bodyRoll: number;
  /** Nose dive and squat under braking and gas, in degrees per g. */
  bodyPitch: number;
  /** Seconds for the front wheels to swing to full lock at walking pace. */
  steerTime: number;
  /** What it costs at the dealer, in dollars. 0 means you already have it. */
  price: number;
};

/** What the physics world runs at, in m/s^2. See `World.tsx`. */
const GRAVITY = 9.81;

/** Turns a 2D `turn` value into a maximum front wheel angle in radians. */
export const STEER_SCALE = 0.55 / 0.062;

/**
 * Turns mass times the 2D `accel` column into engine force per wheel.
 * Bumped from 10 to 16 after Hank asked for more get-up-and-go: the roster
 * keeps its order and ratios, every land vehicle just launches harder.
 */
const ACCEL_SCALE = 16;

/** Turns mass times the 2D `brake` column into brake force per wheel. */
const BRAKE_SCALE = 20;

/**
 * The slowest reverse a kid should ever have to live with, as a fraction of
 * top speed. Raised from 0.25 to 0.5 (Hank: "better reverse") so backing out
 * of a tree or a ditch is quick instead of a crawl.
 */
const MIN_REVERSE_FACTOR = 0.5;

/** Meters per second to miles per hour. */
export function mphFromMs(metersPerSecond: number): number {
  return metersPerSecond * 2.237;
}

/**
 * Four wheel mounts from the chassis box.
 *
 * The mounts sit at the bottom corners of the chassis, pulled in by `inset`
 * so the wheels tuck under the body instead of poking out of it. Local +Z is
 * the driving direction, which is the forward axis Rapier derives from a
 * direction of (0, -1, 0) and an axle of (-1, 0, 0).
 */
function wheelsFor(
  chassis: ChassisDims,
  inset: number,
  axles?: Axles,
  rise = 0,
): [number, number, number][] {
  const x = chassis.width / 2 - inset;
  const z = chassis.length / 2 - inset;
  const fx = axles?.fx ?? x,
    rx = axles?.rx ?? x,
    fz = axles?.fz ?? z,
    rz = axles?.rz ?? -z;
  const y = -chassis.height / 2;
  return [
    [fx, y, fz], // 0 front left
    [-fx, y, fz], // 1 front right
    [rx, y + rise, rz], // 2 rear left
    [-rx, y + rise, rz], // 3 rear right
  ];
}

/**
 * Where the axles sit, when the body overhangs them (a pickup's long bed, a
 * tractor's hood and weights) instead of the default chassis-corner mounts.
 * `fx`/`rx` are half track widths, `fz`/`rz` axle positions along the length.
 */
type Axles = { fx: number; rx: number; fz: number; rz: number };

/** The tire radius at wheel `i` (0, 1 front; 2, 3 rear). */
export function wheelRadiusAt(tuning: VehicleTuning, i: number): number {
  return i >= 2 ? (tuning.rearWheelRadius ?? tuning.wheelRadius) : tuning.wheelRadius;
}

/**
 * A spring that settles instead of bouncing.
 *
 * Critical damping for a spring is `2 * sqrt(stiffness)`. A vehicle wants a
 * little less than that going down (so a bump still feels like a bump) and
 * more than that coming back up (so it does not pogo), which is where the two
 * ratios come from.
 */
function suspensionFor(
  stiffness: number,
  restLength: number,
  maxTravel: number,
  mass: number,
): SuspensionTuning {
  const critical = 2 * Math.sqrt(stiffness);
  return {
    restLength,
    stiffness,
    compression: critical * 0.28,
    relaxation: critical * 0.45,
    maxTravel,
    maxForce: maxSuspensionForceFor(mass),
  };
}

/** Rapier's own cap on one spring's push, in newtons. */
export const DEFAULT_MAX_SUSPENSION_FORCE = 6000;

/**
 * How many times its share of the weight one spring may push. Four is enough
 * to catch a big landing without the spring giving up and the chassis
 * slamming into the ground.
 */
export const SUSPENSION_FORCE_HEADROOM = 4;

/**
 * The spring cap for a ride of this mass. Light rides keep Rapier's default,
 * so the quad lands exactly as before; heavy ones get room to carry their
 * real weight, which is what lets a combine weigh what a combine weighs.
 */
export function maxSuspensionForceFor(mass: number): number {
  return Math.max(
    DEFAULT_MAX_SUSPENSION_FORCE,
    ((mass * GRAVITY) / 4) * SUSPENSION_FORCE_HEADROOM,
  );
}

type Row = {
  id: VehicleId;
  label: string;
  emoji: string;
  /** The 2D `max`, in units per frame. */
  max2d: number;
  /** The 2D `accel`. */
  accel2d: number;
  /** The 2D `brake`. */
  brake2d: number;
  /** The 2D `rev`, a reverse speed cap in units per frame. */
  rev2d: number;
  /** The 2D `turn`, in radians per frame. */
  turn2d: number;
  mass: number;
  chassis: ChassisDims;
  wheelRadius: number;
  /** Rear tire radius when it differs from the front (see VehicleTuning). */
  rearWheelRadius?: number;
  /** How far the wheel mounts pull in from the chassis corners. */
  inset: number;
  /** Explicit axle placement; overrides `inset`. */
  axles?: Axles;
  /** Steer with the rear wheels (see VehicleTuning). */
  rearSteer?: boolean;
  stiffness: number;
  restLength: number;
  maxTravel: number;
  frictionSlip: number;
  sideFrictionStiffness: number;
  bodyRoll: number;
  bodyPitch: number;
  steerTime: number;
  price: number;
};

function tune(row: Row): VehicleTuning {
  const maxSpeed = row.max2d * SCALE.SPEED;
  const reverseSpeed = Math.abs(row.rev2d) * SCALE.SPEED;
  return {
    id: row.id,
    // The real make and model ("Ford F-250 Super Duty"); the row keeps the kind.
    label: brandName(row.id) ?? row.label,
    emoji: row.emoji,
    maxSpeed,
    engineForce: (row.mass * row.accel2d * ACCEL_SCALE) / 4,
    brakeForce: (row.mass * row.brake2d * BRAKE_SCALE) / 4,
    reverseFactor: Math.max(MIN_REVERSE_FACTOR, reverseSpeed / maxSpeed),
    maxSteer: row.turn2d * STEER_SCALE,
    mass: row.mass,
    chassis: row.chassis,
    wheelRadius: row.wheelRadius,
    ...(row.rearWheelRadius ? { rearWheelRadius: row.rearWheelRadius } : {}),
    ...(row.rearSteer ? { rearSteer: true } : {}),
    wheelPositions: wheelsFor(
      row.chassis,
      row.inset,
      row.axles,
      (row.rearWheelRadius ?? row.wheelRadius) - row.wheelRadius,
    ),
    suspension: {
      ...suspensionFor(row.stiffness, row.restLength, row.maxTravel, row.mass),
      // The Roadster's active suspension holds up through the stunt ramp's
      // loop, where the curve presses the car down at several g.
      ...(ROADSTER_TWINS.includes(row.id)
        ? { maxForce: maxSuspensionForceFor(row.mass) * 4 }
        : {}),
    },
    frictionSlip: row.frictionSlip,
    sideFrictionStiffness: row.sideFrictionStiffness,
    bodyRoll: row.bodyRoll,
    bodyPitch: row.bodyPitch,
    steerTime: row.steerTime,
    price: row.price,
  };
}

/**
 * On foot does not use the 2D number.
 *
 * The 2D `foot.max` is 2.8 units per frame, which the speed factor would turn
 * into a 1.06 m/s crawl: slower than a real walk and painful in third person.
 * Walking is fixed at 3 m/s and running at 5 m/s instead, which the design doc
 * settled on. The `foot` row below carries the walk speed so every part of the
 * game can read one table.
 */
export const FOOT_SPEEDS = { walk: 3, run: 5 } as const;

/**
 * The Tesla Roadster's driving numbers. King of the Sea is a Roadster with a
 * wave on it, so it shares every one of them (lib/vehicles.ts ROWS).
 */
const ROADSTER_DRIVING = {
  /*
   * The Tesla: the exact red car from beside the dealership sales desk
   * (the CarConcept model) with a Tesla badge and a battery. The body is
   * that model at 1.08x, 4.7 m long, so the axles below are measured off
   * its own wheels (components/models/TeslaModel.tsx). Electric motors give
   * all their push from a standstill, so it launches harder than anything
   * else on the lot.
   *
   * Hank: "make it so it can do all the same stuff that the real Tesla
   * Roadster can". The real (announced) Roadster does 0-60 mph in 1.9 s
   * and tops out over 250 mph, so measured in real Rapier
   * (__tests__/teslaRoadster.test.ts) this one does 0-60 in about 1.9 s
   * and 250 mph on the speedometer: max2d = 250 / 2.237 / SCALE.SPEED.
   * All-wheel drive with sticky tires: lots of grip, forward and sideways.
   */
  max2d: 250 / 2.237 / SCALE.SPEED,
  accel2d: 1.0,
  brake2d: 0.8,
  rev2d: -5,
  turn2d: 0.07,
  mass: 1800,
  chassis: { length: 4.7, width: 2.1, height: 0.7 },
  axles: { fx: 1.06, rx: 1.06, fz: 1.517, rz: -1.517 },
  wheelRadius: 0.415,
  inset: 0.24,
  stiffness: 90,
  restLength: 0.24,
  maxTravel: 0.28,
  frictionSlip: 2.0,
  sideFrictionStiffness: 1.6,
  bodyRoll: 2.5,
  bodyPitch: 2,
  steerTime: 0.24,
} satisfies Omit<Row, "id" | "label" | "emoji" | "price">;
/** Rides that drive exactly like the Roadster (and get its loop-proof springs). */
export const ROADSTER_TWINS: readonly string[] = ["tesla", "kingofsea"];

const ROWS: Row[] = [
  {
    id: "atv",
    label: "Quad",
    emoji: "🏍️",
    max2d: 57.6,
    accel2d: 0.9,
    brake2d: 0.46,
    rev2d: -5,
    turn2d: 0.062,
    mass: 320,
    chassis: { length: 2.3, width: 1.1, height: 0.6 },
    // Body length matches the real-proportioned model; axles stay put.
    axles: { fx: 0.52, rx: 0.52, fz: 0.92, rz: -0.92 },
    // A real quad carries the wheels beside its fenders, not tucked under the seat.
    wheelRadius: 0.35,
    inset: 0.03,
    stiffness: 32,
    restLength: 0.3,
    maxTravel: 0.3,
    frictionSlip: 1.0,
    sideFrictionStiffness: 0.85,
    bodyRoll: 3.5,
    bodyPitch: 3,
    steerTime: 0.22,
    price: 20000,
  },
  {
    id: "utv",
    label: "Side-by-Side",
    emoji: "🛺",
    max2d: 64.8,
    accel2d: 1,
    brake2d: 0.5,
    rev2d: -5.2,
    turn2d: 0.068,
    mass: 700,
    // Can-Am Maverick X3 X rs 72": 3.43 m long, 1.83 m wide, 2.6 m
    // wheelbase, 1.63 m track on 30-inch tires.
    chassis: { length: 3.43, width: 1.83, height: 0.8 },
    axles: { fx: 0.815, rx: 0.815, fz: 1.3, rz: -1.3 },
    wheelRadius: 0.38,
    inset: 0.2,
    stiffness: 26,
    restLength: 0.3,
    maxTravel: 0.4,
    frictionSlip: 0.95,
    sideFrictionStiffness: 1,
    bodyRoll: 5,
    bodyPitch: 3.5,
    steerTime: 0.26,
    price: 20000,
  },
  {
    id: "truck",
    // Hank's words: it is an F250, so it says F250 everywhere.
    label: "F250 Truck",
    emoji: "🛻",
    max2d: 51.6,
    accel2d: 0.7,
    brake2d: 0.52,
    rev2d: -4.4,
    turn2d: 0.046,
    mass: 2600,
    // The real 2024 F-250 crew cab, 6.75 ft box: 6.35 m long, 2.03 m wide,
    // a 4.06 m wheelbase and a 1.73 m track (components/models/f250Body.ts).
    chassis: { length: 6.35, width: 2.03, height: 1.4 },
    axles: { fx: 0.865, rx: 0.865, fz: 2.03, rz: -2.03 },
    wheelRadius: 0.45,
    inset: 0.28,
    stiffness: 24,
    restLength: 0.32,
    maxTravel: 0.4,
    frictionSlip: 0.85,
    sideFrictionStiffness: 1,
    bodyRoll: 7,
    bodyPitch: 5,
    steerTime: 0.34,
    price: 20000,
  },
  {
    id: "moto",
    label: "Motorcycle",
    emoji: "🏍️",
    max2d: 75,
    accel2d: 1.2,
    brake2d: 0.48,
    rev2d: -4.4,
    turn2d: 0.084,
    mass: 200,
    chassis: { length: 2.1, width: 0.5, height: 0.6 },
    wheelRadius: 0.33,
    inset: 0.1,
    stiffness: 26,
    restLength: 0.28,
    maxTravel: 0.35,
    frictionSlip: 1.0,
    sideFrictionStiffness: 1.1,
    bodyRoll: 0,
    bodyPitch: 2,
    steerTime: 0.2,
    price: 20000,
  },
  {
    id: "lambo",
    label: "Super Car",
    emoji: "🏎️",
    // Hank's speed ladder: the everyday Super Car does 190 mph, and each
    // pricier sports car above it gets another 100 mph (see the race car).
    // max2d = mph / 2.237 / SCALE.SPEED.
    max2d: 223.6,
    // 0-60 mph in about 2.9 s, like a real Huracan: quick, but the Tesla
    // Roadster (1.9 s, 0.9 s on thrusters) is quicker.
    accel2d: 0.69,
    brake2d: 0.62,
    rev2d: -5,
    turn2d: 0.072,
    mass: 1600,
    // The real Huracan EVO: 4.52 m long, 1.93 m wide, a 2.62 m wheelbase,
    // 1.67 / 1.62 m tracks (components/models/realCars.ts).
    chassis: { length: 4.52, width: 1.93, height: 1.1 },
    axles: { fx: 0.835, rx: 0.81, fz: 1.26, rz: -1.36 },
    wheelRadius: 0.34,
    inset: 0.24,
    stiffness: 32,
    restLength: 0.24,
    maxTravel: 0.28,
    frictionSlip: 1.35,
    sideFrictionStiffness: 1.2,
    bodyRoll: 2.5,
    bodyPitch: 2,
    steerTime: 0.24,
    price: 50000,
  },
  {
    id: "semi",
    label: "18-Wheeler",
    emoji: "🚛",
    max2d: 45,
    accel2d: 0.55,
    brake2d: 0.4,
    rev2d: -3.4,
    turn2d: 0.034,
    mass: 9000,
    chassis: { length: 8.4, width: 2.5, height: 3 },
    // Long hood and frame overhang the axles, like a real rig; axles stay put.
    axles: { fx: 0.9, rx: 0.9, fz: 3.4, rz: -3.4 },
    wheelRadius: 0.55,
    inset: 0.35,
    stiffness: 22,
    restLength: 0.34,
    maxTravel: 0.4,
    frictionSlip: 0.75,
    sideFrictionStiffness: 0.9,
    bodyRoll: 4.5,
    bodyPitch: 2.5,
    steerTime: 0.45,
    price: 20000,
  },
  {
    id: "firetruck",
    label: "Fire Truck",
    emoji: "🚒",
    max2d: 46,
    accel2d: 0.5,
    brake2d: 0.5,
    rev2d: -3.6,
    turn2d: 0.036,
    mass: 12000,
    chassis: { length: 9.6, width: 2.5, height: 3.2 },
    // Cab-forward: the crew cab hangs ahead of the front axle; axles stay put.
    axles: { fx: 0.9, rx: 0.9, fz: 3.65, rz: -3.65 },
    wheelRadius: 0.58,
    inset: 0.35,
    stiffness: 22,
    restLength: 0.34,
    maxTravel: 0.4,
    frictionSlip: 0.75,
    sideFrictionStiffness: 0.9,
    bodyRoll: 4.5,
    bodyPitch: 2.5,
    steerTime: 0.45,
    price: 150000,
  },
  {
    id: "monster",
    label: "Monster Truck",
    emoji: "🚙",
    max2d: 56,
    accel2d: 0.64,
    brake2d: 0.5,
    rev2d: -4,
    turn2d: 0.044,
    mass: 3500,
    chassis: { length: 5.0, width: 2.6, height: 2.4 },
    // Body length matches the real-proportioned model; axles stay put.
    axles: { fx: 0.9, rx: 0.9, fz: 1.85, rz: -1.85 },
    wheelRadius: 0.9,
    inset: 0.4,
    stiffness: 20,
    restLength: 0.5,
    maxTravel: 0.7,
    frictionSlip: 0.9,
    sideFrictionStiffness: 1,
    bodyRoll: 9,
    bodyPitch: 5.5,
    steerTime: 0.32,
    price: 40000,
  },
  {
    id: "racecar",
    label: "Race Car",
    emoji: "🏎️",
    // One rung up Hank's ladder from the Super Car: 290 mph.
    max2d: 341.3,
    accel2d: 2.2,
    brake2d: 0.66,
    rev2d: -4,
    turn2d: 0.078,
    mass: 800,
    // The Next Gen Cup car: 4.9 m long, 1.99 m wide, a 2.79 m wheelbase
    // (components/models/realCars.ts).
    chassis: { length: 4.9, width: 1.99, height: 1 },
    axles: { fx: 0.86, rx: 0.86, fz: 1.45, rz: -1.34 },
    wheelRadius: 0.34,
    inset: 0.22,
    stiffness: 34,
    restLength: 0.22,
    maxTravel: 0.25,
    frictionSlip: 1.6,
    sideFrictionStiffness: 1.3,
    bodyRoll: 1.5,
    bodyPitch: 1.2,
    steerTime: 0.22,
    price: 80000,
  },
  {
    id: "muscle",
    label: "Muscle Car",
    emoji: "🚗",
    max2d: 90,
    accel2d: 1.35,
    brake2d: 0.6,
    rev2d: -5,
    turn2d: 0.068,
    mass: 1700,
    // The real Dodge Challenger: 5.03 m long, 1.92 m wide, a 2.95 m
    // wheelbase and a 1.60 m track (components/models/realCars.ts).
    chassis: { length: 5.03, width: 1.92, height: 1.3 },
    axles: { fx: 0.8, rx: 0.8, fz: 1.595, rz: -1.355 },
    wheelRadius: 0.35,
    inset: 0.24,
    stiffness: 28,
    restLength: 0.28,
    maxTravel: 0.32,
    frictionSlip: 1.05,
    sideFrictionStiffness: 1.1,
    bodyRoll: 6,
    bodyPitch: 5,
    steerTime: 0.28,
    price: 45000,
  },
  {
    id: "tractor",
    label: "Tractor",
    emoji: "🚜",
    max2d: 7.142857,
    accel2d: 0.16,
    brake2d: 0.22,
    rev2d: -2.5,
    turn2d: 0.05,
    mass: 3000,
    chassis: { length: 4.0, width: 2.0, height: 2.2 },
    // Utility tractor: small steering wheels up front, tall drive wheels at the
    // back, cab over the rear axle (about 2.15 m wheelbase, 1.5 m rear tires).
    axles: { fx: 0.72, rx: 0.8, fz: 1.15, rz: -1.0 },
    wheelRadius: 0.43,
    rearWheelRadius: 0.75,
    inset: 0.3,
    stiffness: 30,
    restLength: 0.4,
    maxTravel: 0.5,
    frictionSlip: 0.8,
    sideFrictionStiffness: 1,
    bodyRoll: 2.5,
    bodyPitch: 2,
    steerTime: 0.38,
    price: 25000,
  },
  {
    id: "rv",
    label: "Camper",
    emoji: "🚐",
    max2d: 50,
    accel2d: 0.42,
    brake2d: 0.46,
    rev2d: -3.4,
    turn2d: 0.034,
    mass: 7000,
    chassis: { length: 9.5, width: 2.4, height: 3 },
    // Van nose ahead and a long coach tail behind; axles stay put.
    axles: { fx: 0.88, rx: 0.88, fz: 3.68, rz: -3.68 },
    wheelRadius: 0.5,
    inset: 0.32,
    stiffness: 22,
    restLength: 0.34,
    maxTravel: 0.4,
    frictionSlip: 0.75,
    sideFrictionStiffness: 0.9,
    bodyRoll: 5.5,
    bodyPitch: 3.5,
    steerTime: 0.45,
    price: 45000,
  },
  {
    // RV Town's Class A motorhome: a 40-foot coach on a bus-style chassis,
    // about 12.2 m long, 2.55 m wide, 3.75 m to the roof, about 13 tons.
    id: "classa",
    label: "Class A Motorhome",
    emoji: "🚌",
    max2d: 46,
    accel2d: 0.34,
    brake2d: 0.42,
    rev2d: -3,
    turn2d: 0.028,
    mass: 13000,
    chassis: { length: 12.2, width: 2.55, height: 3.75 },
    // Front axle under the big windshield, the rear one well forward of the tail.
    axles: { fx: 0.95, rx: 0.95, fz: 4.25, rz: -2.75 },
    wheelRadius: 0.55,
    inset: 0.3,
    stiffness: 22,
    restLength: 0.36,
    maxTravel: 0.4,
    frictionSlip: 0.75,
    sideFrictionStiffness: 0.9,
    bodyRoll: 5,
    bodyPitch: 3,
    steerTime: 0.5,
    price: 180000,
  },
  {
    // RV Town's Class B camper van: a high-roof van about 6.95 m long and
    // 2.03 m wide, 2.75 m tall, about 4 tons.
    id: "classb",
    label: "Camper Van",
    emoji: "🚐",
    max2d: 56,
    accel2d: 0.5,
    brake2d: 0.5,
    rev2d: -3.6,
    turn2d: 0.04,
    mass: 4200,
    chassis: { length: 6.95, width: 2.03, height: 2.75 },
    axles: { fx: 0.86, rx: 0.86, fz: 1.95, rz: -1.75 },
    wheelRadius: 0.4,
    inset: 0.28,
    stiffness: 22,
    restLength: 0.3,
    maxTravel: 0.35,
    frictionSlip: 0.8,
    sideFrictionStiffness: 0.95,
    bodyRoll: 6,
    bodyPitch: 4,
    steerTime: 0.38,
    price: 85000,
  },
  {
    /*
     * One row stands for the whole bike shop. The 2D game builds eight bikes
     * from `mph / 14 * 8`, and the mountain bike at 44 mph sits in the middle
     * of them. The bike shop in milestone 6 gives every bike its own speed
     * from that same formula.
     */
    id: "bike",
    label: "Bike",
    emoji: "🚲",
    max2d: (44 / 14) * 8,
    accel2d: 0.4,
    brake2d: 0.45,
    rev2d: -1.5,
    turn2d: 0.062,
    mass: 100,
    chassis: { length: 1.7, width: 0.5, height: 0.6 },
    wheelRadius: 0.34,
    inset: 0.08,
    stiffness: 24,
    restLength: 0.24,
    maxTravel: 0.3,
    frictionSlip: 0.95,
    sideFrictionStiffness: 1.1,
    bodyRoll: 0,
    bodyPitch: 1.5,
    steerTime: 0.2,
    price: 3400,
  },
  /*
   * Farm Equipment dealer machines. None of these exist in the 2D game, so
   * the 2D columns are picked to land on real work speeds: max2d * 0.85 is
   * the top speed in mph. Tractors run 25-40 mph, combines 15-20 mph. They
   * are wide and low-slung so they stay planted, and the force grows with
   * size so the big tractor is the strongest puller on the farm.
   *
   * MASS is the real weight now: a 180 hp tractor is about 7 tonnes, a
   * giant 4WD about 16 and a combine 14-18. The spring cap grows with mass
   * (see `maxSuspensionForceFor`), so they ride on their springs instead of
   * sinking. Engine and brake force scale with mass too, so the pull and the
   * stopping feel the same as before; the extra weight shows up as inertia.
   * Their springs are stiffer than a truck's: a tractor has almost none.
   */
  {
    id: "midtractor",
    label: "Field Tractor",
    emoji: "🚜",
    // About 29 mph: a 180 hp road-and-field tractor, far quicker than the old one.
    max2d: 34,
    accel2d: 0.35,
    brake2d: 0.4,
    rev2d: -12,
    turn2d: 0.052,
    mass: 7000,
    chassis: { length: 5.2, width: 2.55, height: 2.1 },
    // Row-crop tractor: 1.9 m rear tires, 1.3 m fronts, 2.8 m wheelbase.
    axles: { fx: 0.95, rx: 0.98, fz: 1.45, rz: -1.35 },
    wheelRadius: 0.55,
    rearWheelRadius: 0.95,
    inset: 0.2,
    stiffness: 34,
    restLength: 0.4,
    maxTravel: 0.5,
    frictionSlip: 0.8,
    // A touch less side grip, so on a steep bank it slides instead of tipping.
    sideFrictionStiffness: 0.9,
    bodyRoll: 2.5,
    bodyPitch: 2,
    steerTime: 0.38,
    price: 65000,
  },
  {
    id: "bigtractor",
    label: "Giant 4WD Tractor",
    emoji: "🚜",
    // About 28 mph, and the most engine force of any farm machine.
    max2d: 32.9,
    accel2d: 0.42,
    brake2d: 0.4,
    rev2d: -10,
    turn2d: 0.045,
    mass: 16000,
    chassis: { length: 6.2, width: 3.1, height: 2.3 },
    wheelRadius: 0.95,
    inset: 0.3,
    stiffness: 34,
    restLength: 0.4,
    maxTravel: 0.5,
    frictionSlip: 0.85,
    sideFrictionStiffness: 1.1,
    bodyRoll: 2,
    bodyPitch: 1.5,
    steerTime: 0.45,
    price: 180000,
  },
  {
    id: "combine",
    label: "Combine Harvester",
    emoji: "🌾",
    // About 18 mph. The header hangs out front, past the chassis box.
    max2d: 21.2,
    accel2d: 0.24,
    brake2d: 0.45,
    rev2d: -8,
    turn2d: 0.048,
    mass: 14000,
    chassis: { length: 8.4, width: 3.4, height: 3.2 },
    // Combine: big drive wheels under the cab, small steering wheels behind.
    axles: { fx: 1.45, rx: 1.3, fz: 1.6, rz: -2.2 },
    rearSteer: true,
    wheelRadius: 0.88,
    rearWheelRadius: 0.58,
    inset: 0.5,
    stiffness: 32,
    restLength: 0.38,
    maxTravel: 0.45,
    frictionSlip: 0.75,
    sideFrictionStiffness: 1.1,
    bodyRoll: 3,
    bodyPitch: 2,
    steerTime: 0.45,
    price: 150000,
  },
  {
    id: "bigcombine",
    label: "Mega Combine",
    emoji: "🌾",
    // About 16 mph: the biggest machine on the farm takes its time.
    max2d: 18.8,
    accel2d: 0.22,
    brake2d: 0.45,
    rev2d: -7,
    turn2d: 0.045,
    mass: 18000,
    chassis: { length: 9.4, width: 3.7, height: 3.5 },
    // The giant combine: same layout, everything bigger.
    axles: { fx: 1.6, rx: 1.4, fz: 1.8, rz: -2.5 },
    rearSteer: true,
    wheelRadius: 1.0,
    rearWheelRadius: 0.65,
    inset: 0.55,
    stiffness: 32,
    restLength: 0.38,
    maxTravel: 0.45,
    frictionSlip: 0.75,
    sideFrictionStiffness: 1.1,
    bodyRoll: 3,
    bodyPitch: 2,
    steerTime: 0.5,
    price: 320000,
  },
  {
    id: "tesla",
    label: "Electric Sports Car",
    emoji: "\u26A1",
    ...ROADSTER_DRIVING,
    price: 150000,
  },
  /*
   * Tesla Model S, X and Y. Hank: "make every single Tesla look the same,
   * but they all have different speeds and do different things." So they
   * wear the Roadster's body and wheels (same chassis, axles and springs as
   * the Roadster row above) with their own launch, top speed, weight and
   * price (lib/teslaModels.ts). Launches measured in real Rapier
   * (__tests__/teslaModels.test.ts):
   *   Model S Plaid   0-60 about 2.0 s, 200 mph
   *   Model X Plaid   0-60 about 2.5 s, 163 mph
   *   Model Y         0-60 about 4.6 s, 125 mph
   */
  ...(
    [
      ["teslas", "Electric Sedan", 200, 0.95, 2160, 90000],
      ["teslax", "Electric SUV", 163, 0.78, 2450, 100000],
      ["teslay", "Electric Crossover", 125, 0.43, 2000, 50000],
    ] as const
  ).map(([id, label, mph, accel2d, mass, price]) => ({
    id,
    label,
    emoji: "\u26A1",
    max2d: mph / 2.237 / SCALE.SPEED,
    accel2d,
    brake2d: 0.75,
    rev2d: -5,
    turn2d: 0.07,
    mass,
    chassis: { length: 4.7, width: 2.1, height: 0.7 },
    axles: { fx: 1.06, rx: 1.06, fz: 1.517, rz: -1.517 },
    wheelRadius: 0.415,
    inset: 0.24,
    stiffness: 60,
    restLength: 0.24,
    maxTravel: 0.28,
    frictionSlip: 1.7,
    sideFrictionStiffness: 1.4,
    bodyRoll: 2.5,
    bodyPitch: 2,
    steerTime: 0.24,
    price,
  })),
  /*
   * Tesla Cybertruck (Cyberbeast): 5.68 m long, 2.03 m wide (no mirrors),
   * 1.79 m tall, 3.6 m between the axles, on 35 in tires. Three motors and
   * all-wheel drive: 0-60 mph in about 2.6 s, top speed 130 mph, and it is
   * heavy (about 3,100 kg). Measured in real Rapier (__tests__/cybertruck.test.ts).
   */
  {
    id: "cybertruck",
    label: "Electric Pickup",
    emoji: "\u26A1",
    max2d: 130 / 2.237 / SCALE.SPEED,
    accel2d: 0.72,
    brake2d: 0.7,
    rev2d: -5,
    turn2d: 0.062,
    mass: 3100,
    chassis: { length: 5.68, width: 2.03, height: 1.2 },
    axles: { fx: 0.87, rx: 0.87, fz: 1.82, rz: -1.78 },
    wheelRadius: 0.44,
    inset: 0.24,
    stiffness: 55,
    restLength: 0.3,
    maxTravel: 0.32,
    frictionSlip: 1.6,
    sideFrictionStiffness: 1.3,
    bodyRoll: 3,
    bodyPitch: 2.4,
    steerTime: 0.28,
    price: 100000,
  },
  /*
   * KING OF THE SEA (lib/seaCar.ts): a Tesla Roadster with a wave painted on
   * it. On land it IS a Roadster: every driving number below is copied from
   * the "tesla" row when ROWS is built (see ROADSTER_TWINS), so it climbs the
   * stunt ramp's half circle, jumps and lands exactly like one. (Hank: "it
   * goes like 5 ft up and gets stuck, it kind of goes through the ramp": its
   * own heavier, weaker-sprung numbers jammed it against the curve.) In the
   * water it floats and turns into a very fast boat (lib/transport.ts "seacar").
   */
  {
    id: "kingofsea",
    label: "Electric Sea Car",
    emoji: "\u{1F30A}",
    ...ROADSTER_DRIVING,
    price: 430000,
  },
  {
    id: "foot",
    label: "On Foot",
    emoji: "🦶",
    max2d: FOOT_SPEEDS.walk / SCALE.SPEED,
    accel2d: 0.6,
    brake2d: 0.6,
    rev2d: -FOOT_SPEEDS.walk / SCALE.SPEED,
    turn2d: 0.075,
    mass: 70,
    chassis: { length: 0.5, width: 0.5, height: 1.7 },
    wheelRadius: 0.2,
    inset: 0.1,
    stiffness: 24,
    restLength: 0.2,
    maxTravel: 0.2,
    frictionSlip: 1.0,
    sideFrictionStiffness: 1.2,
    bodyRoll: 0,
    bodyPitch: 0,
    steerTime: 0.2,
    price: 0,
  },
];

export const VEHICLE_TUNING: Record<VehicleId, VehicleTuning> =
  Object.fromEntries(ROWS.map((row) => [row.id, tune(row)])) as Record<
    VehicleId,
    VehicleTuning
  >;
for (const [id, label, mph, price] of BIKES) {
  VEHICLE_TUNING[id] = {
    ...VEHICLE_TUNING.bike,
    id,
    label: brandName(id) ?? label,
    price,
    maxSpeed: (mph / 14) * 8 * SCALE.SPEED,
  };
}


/** Where a parked ride's body and wheels sit, as heights above the ground. */
export type ParkedPose = {
  /** Chassis centre height. */
  chassisY: number;
  /** Wheel centre height, one radius up so the tire touches the ground. */
  wheelY: number;
  /** How far the wheel hangs below its mount once the spring has settled. */
  suspension: number;
};

/**
 * The pose a parked ride should be drawn in, matching the live ride at rest.
 *
 * The live ride is a Rapier raycast vehicle: each wheel hangs `restLength`
 * below its mount at the bottom of the chassis, and the spring squashes until
 * it carries the weight. Rapier's spring force is `stiffness * squash * mass`
 * per wheel, and four wheels hold up `mass * GRAVITY`, so the settled squash
 * is `GRAVITY / (4 * stiffness)` no matter what the ride weighs.
 *
 * Parked rides are drawn by hand instead of by the physics, so without this
 * they sat half a chassis too low and their tires sank into the ground.
 */
export function parkedPose(tuning: VehicleTuning): ParkedPose {
  const squash = GRAVITY / (4 * tuning.suspension.stiffness);
  const suspension = Math.max(0, tuning.suspension.restLength - squash);
  return {
    wheelY: tuning.wheelRadius,
    chassisY: tuning.wheelRadius + suspension + tuning.chassis.height / 2,
    suspension,
  };
}

/** What a lift kit and a set of tires do to one ride's physics. */
export type TuningLift = {
  restLength: number;
  maxTravel: number;
  wheelScale: number;
};

/** Springs never disappear, and a wheel never shrinks to nothing. */
const MIN_REST_LENGTH = 0.12;
const MIN_MAX_TRAVEL = 0.12;

/**
 * One ride's tuning with its bolt-on springs and tires folded in.
 *
 * Pure, so the live vehicle, the parked copies and the tests all stand the
 * same truck the same height. Roster numbers are never touched: this only
 * ever returns a copy.
 */
export function liftedTuning(
  tuning: VehicleTuning,
  lift: TuningLift,
): VehicleTuning {
  if (!lift.restLength && !lift.maxTravel && lift.wheelScale === 1)
    return tuning;
  const rear = tuning.rearWheelRadius;
  // Bigger tires grow both axles; the rear mounts move by the change in the
  // front/rear size gap, so a lifted tractor still rides level.
  const rise = rear ? (rear - tuning.wheelRadius) * (lift.wheelScale - 1) : 0;
  return {
    ...tuning,
    wheelRadius: tuning.wheelRadius * lift.wheelScale,
    ...(rear ? { rearWheelRadius: rear * lift.wheelScale } : {}),
    wheelPositions: tuning.wheelPositions.map(([x, y, z], i) =>
      i >= 2 ? [x, y + rise, z] : [x, y, z],
    ) as [number, number, number][],
    suspension: {
      ...tuning.suspension,
      restLength: Math.max(
        MIN_REST_LENGTH,
        tuning.suspension.restLength + lift.restLength,
      ),
      maxTravel: Math.max(
        MIN_MAX_TRAVEL,
        tuning.suspension.maxTravel + lift.maxTravel,
      ),
    },
  };
}

/** The tuning for one id, falling back to the ATV. */
export function tuningFor(id: string): VehicleTuning {
  return VEHICLE_TUNING[id as VehicleId] ?? VEHICLE_TUNING.atv;
}

/** Top speed in miles per hour, for the speedometer and the store cards. */
export function topSpeedMph(id: string): number {
  return mphFromMs(tuningFor(id).maxSpeed);
}
