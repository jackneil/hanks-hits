/**
 * The toy hauler's size and where its garage, floor and door are, in the
 * trailer's own frame. Plain numbers with no imports, so the body builder
 * (components/models/rvBodies.ts) and the rules (lib/toyHauler.ts) share it.
 */
/**
 * Its size, in meters, in the trailer's own frame: +z toward the truck, the
 * body origin TRAILER_GROUND (0.56 m) above the ground.
 */
export const TOY_HAULER = {
  /** The box, bumper to front cap (46 ft). The gooseneck reaches past it over the truck bed. */
  length: 14,
  width: 2.5,
  halfWidth: 1.25,
  /** Ground to roof. */
  height: 4.0,
  /** The ground, below the body origin. */
  ground: -0.56,
  /** The garage floor (and the patio deck), above the ground. */
  floor: 0.95,
  /** The garage, from the rear door forward: a pickup and an ATV, or two Teslas, nose to tail. */
  garageDepth: 9.6,
  /** The ramp door: as long as the opening is tall. */
  door: 2.55,
  /** Inside the garage, wall to wall. */
  innerHalfWidth: 1.17,
  /** Garage ceiling above the floor. */
  headroom: 2.7,
  capacity: 2,
} as const;

/** The rear of the box (where the door hinges), local z. */
export const REAR_Z = -TOY_HAULER.length / 2;
/** The garage's front wall (the living area starts here), local z. */
export const GARAGE_FRONT_Z = REAR_Z + TOY_HAULER.garageDepth;
/** The garage floor, local y (body origin = 0). */
export const FLOOR_Y = TOY_HAULER.ground + TOY_HAULER.floor;
/** The ramp's slope when it is all the way down (radians below level). */
export const RAMP_SLOPE = Math.asin(TOY_HAULER.floor / TOY_HAULER.door);

