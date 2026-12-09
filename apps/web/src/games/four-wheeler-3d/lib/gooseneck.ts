/**
 * Gooseneck hitches (Hank: "Only trucks, like the Cybertruck and the F-250,
 * should have a gooseneck... all the other cars should only have the normal
 * hitch so they can pull normal trailers").
 *
 * Pickups carry two hitch points: the bumper ball (lib/activities.ts
 * hitchPosition) and a gooseneck ball plate in the bed, just ahead of the
 * rear axle (the real spot). Every other ride has the bumper ball only.
 * Gooseneck trailers (the fifth-wheel and the toy hauler) couple to the
 * gooseneck ball and pivot there, so only a pickup can tow them; every
 * bumper-pull trailer keeps the bumper ball on any ride.
 * Pure helpers only: the model is components/models/GooseneckHitch.tsx.
 */
import { RV_TRAILER_SPECS } from "./rvTownData";
import { isLandVehicle } from "./catalog";
import { isArmyGround, militarySpec } from "./armyCatalog";
import { parkedPose, tuningFor, type VehicleTuning } from "./vehicles";

type Placed = { type: string; position: { x: number; z: number }; heading: number };

/** Trailers whose nose rides over the tow vehicle on a gooseneck/fifth-wheel pin. */
export const GOOSENECK_TRAILERS: readonly string[] = ["fifthwheel", "toyhauler"];
export const isGooseneckTrailer = (type: string) => GOOSENECK_TRAILERS.includes(type);

/** Where the pin box sits ahead of the camper's centre (rvBodies.ts buildFifthWheel, buildToyHauler). */
export const GOOSENECK_PIN_AHEAD = 1.0;

/**
 * Height of the ball top above the ground. A towed camper rides at a fixed
 * height (Fleet.tsx), so its pin box always comes down to here.
 */
export const GOOSENECK_BALL_HEIGHT = 1.09;

/** The pickups, and how far ahead of the rear axle the ball plate sits (metres). */
const PICKUP_PLATE: Record<string, number> = { truck: 0.15, cybertruck: 0 };

/** How far the camper may swing round the ball before it would touch the cab (radians). */
export const GOOSENECK_SWING = 1.1;

/** Only pickup trucks (the F-250, the Cybertruck) have a gooseneck. */
export function hasGooseneck(type: string): boolean {
  return type in PICKUP_PLATE;
}

/** The hint when a ride without a gooseneck backs up to a fifth-wheel. */
export const NEEDS_PICKUP_HINT =
  "This camper needs a pickup truck with a gooseneck hitch, like the F-250 or Cybertruck! \u{1F6FB}";

export type GooseneckMount = {
  /** Along the ride from its centre (negative is behind), metres. */
  z: number;
  /** Ball top, in the ride's own frame (from the chassis centre). */
  y: number;
};

/** Where the gooseneck ball sits in a pickup's bed, in its own frame (null: no gooseneck). */
export function gooseneckMount(type: string, tuning: VehicleTuning = tuningFor(type)): GooseneckMount | null {
  const plate = PICKUP_PLATE[type];
  if (plate === undefined) return null;
  const rearAxle = Math.min(...tuning.wheelPositions.map((w) => w[2]));
  return { z: rearAxle + plate, y: GOOSENECK_BALL_HEIGHT - parkedPose(tuning).chassisY };
}

/** The gooseneck ball in the world (on the ground plane). */
export function gooseneckPoint(v: Placed): { x: number; z: number } {
  const m = gooseneckMount(v.type);
  const along = m ? m.z : -tuningFor(v.type).chassis.length / 2 - 0.45;
  return {
    x: v.position.x + Math.sin(v.heading) * along,
    z: v.position.z + Math.cos(v.heading) * along,
  };
}

/** How far ahead of a trailer's centre its coupler (pin or bumper coupler) is. */
export function couplerAhead(type: string, length: number): number {
  if (isGooseneckTrailer(type)) return (RV_TRAILER_SPECS[type]?.length ?? length) / 2 + GOOSENECK_PIN_AHEAD;
  return length / 2 + 0.35;
}

/** Keep a gooseneck camper's heading within the swing it has before touching the cab. */
export function clampGooseneckSwing(trailerHeading: number, carHeading: number): number {
  const off = Math.atan2(Math.sin(trailerHeading - carHeading), Math.cos(trailerHeading - carHeading));
  return carHeading + Math.max(-GOOSENECK_SWING, Math.min(GOOSENECK_SWING, off));
}

/** Big trailers that make a light ride work hard. */
const HEAVY_TRAILERS = new Set<string>(["fifthwheel", "toyhauler", "silverstream", "megatrailer"]);
/** Rides lighter than this (kg) feel a heavy trailer: the ATV, UTV, sports cars, Teslas. */
export const LIGHT_RIDE_MASS = 2000;
/** Push kept by a light ride towing a heavy trailer (top speed stays; it just gets there slowly). */
export const HEAVY_TOW_DRAG = 0.6;

export function isHeavyTow(rideType: string, trailerType: string | undefined): boolean {
  // Army ground rides are all heavy machines (and have no driving tuning).
  return !!trailerType && HEAVY_TRAILERS.has(trailerType) && !isArmyGround(rideType) && tuningFor(rideType).mass < LIGHT_RIDE_MASS;
}

export const HEAVY_TOW_HINT = "That's a heavy load! Take it slow \u{1F422}";

/**
 * Every ride that drives on land has a bumper hitch and may ride a trailer:
 * the game's land rides and every army ground ride (Hank: "the army Humvee
 * and all of the army cars should have trailer hitches").
 */
export function isTowRide(type: string): boolean {
  return isLandVehicle(type) || isArmyGround(type);
}

/** Bumper to bumper (m): an army ride's real size, else its chassis. */
export function rideLength(type: string): number {
  return militarySpec(type)?.length ?? tuningFor(type).chassis.length;
}

/**
 * Rapier groups (members << 16 | filter) for a trailer on the hitch. It is
 * only in group 15 and only touches group 15, so ride chassis (groups 0-14,
 * StuntPark.tsx RIDE_BODY_GROUPS) pass through it; default colliders (people)
 * still hit it. Army rides skip it in their own movement checks.
 */
export const TOWED_TRAILER_GROUPS = ((0x8000 << 16) >>> 0) + 0x8000;
