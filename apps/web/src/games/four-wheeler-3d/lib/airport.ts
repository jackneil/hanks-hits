import { LANDMARKS, RUNWAY } from "./landmarks";

/**
 * The airport layout: one pad or parking spot per aircraft type. The Aircraft
 * Package parks each aircraft right on its spot (lib/economy.ts), and the
 * airport drawing (components/Airport.tsx) paints the pads in the same places,
 * so the two can never drift apart.
 *
 * Headings use the game's rule: a ride moves along (sin h, cos h), so
 * heading PI/2 rolls east, straight down the runway.
 */
export type AircraftPad = {
  x: number;
  z: number;
  heading: number;
  kind: "runway" | "apron" | "helipad";
  /** A bigger parking box than APRON_BOX, for the business jet. */
  box?: { long: number; wide: number };
  /** Which way the taxi line turns onto the runway: east (1) or west (-1). */
  turn?: 1 | -1;
};

/** Apron spots sit this far north of the runway centerline. */
export const APRON_OFFSET = 12;

export const AIRCRAFT_PADS: Record<string, AircraftPad> = {
  // The starter plane's spot: the middle of the runway, pointing east.
  plane: { x: RUNWAY.x, z: RUNWAY.z, heading: Math.PI / 2, kind: "runway" },
  // Run-up spots beside the runway, nose toward their taxi line. They sit
  // east of the farm taxi lane (x = RUNWAY.x) and clear of the barn's tractor.
  biplane: {
    x: RUNWAY.x + 7,
    z: RUNWAY.z + APRON_OFFSET,
    heading: Math.PI,
    kind: "apron",
  },
  // The G700 (22.5 m long, 21 m span) fills the corner between the biplane,
  // the runway's east end and the farm dealer: nose just off the runway,
  // tail clear of the dealer's yard. Its taxi line turns west, back onto
  // the runway.
  jet: {
    x: RUNWAY.x + 28,
    z: RUNWAY.z + 16,
    heading: Math.PI,
    kind: "apron",
    box: { long: 23, wide: 24 },
    turn: -1,
  },
  // Two marked helipads: the starter pad and one beside it.
  heli: {
    x: LANDMARKS.helipad.x,
    z: LANDMARKS.helipad.z,
    heading: 0,
    kind: "helipad",
  },
  chopper: {
    x: LANDMARKS.helipad.x - 11,
    z: LANDMARKS.helipad.z,
    heading: 0,
    kind: "helipad",
  },
};

/** Concrete helipad radius, in meters. */
export const HELIPAD_RADIUS = 4;
/** An apron parking box, in meters (along the runway, across it). */
export const APRON_BOX = { long: 11, wide: 9 } as const;

/**
 * The way an aircraft should face when you climb in. Parked on (or right
 * beside) its own pad, it takes the pad's heading, so a plane on the runway
 * always rolls straight down it (+x) instead of across it. Anywhere else it
 * keeps the heading it was parked with.
 */
export function takeoffHeading(v: {
  type: string;
  heading: number;
  position: { x: number; z: number };
}): number {
  const pad = Object.hasOwn(AIRCRAFT_PADS, v.type)
    ? AIRCRAFT_PADS[v.type]
    : undefined;
  if (!pad) return v.heading;
  // The starter plane may sit anywhere along the runway strip.
  const onPad =
    pad.kind === "runway"
      ? Math.abs(v.position.z - pad.z) < 4 &&
        Math.abs(v.position.x - pad.x) < 32
      : Math.hypot(v.position.x - pad.x, v.position.z - pad.z) < 3;
  return onPad ? pad.heading : v.heading;
}
