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
  // The real-size G700 (33.5 m long, 31.4 m span) and the Boeing 737-800
  // (39.5 m, 35.9 m) are too big for the corner north of the runway, so they
  // park on their own level concrete aprons south of it (BIG_JET_APRONS),
  // nose east like the starter plane. Their taxi lines run north onto the
  // runway.
  // Both sit clear of the county roads and their signposts there.
  jet: {
    x: RUNWAY.x - 53,
    z: RUNWAY.z - 30,
    heading: Math.PI / 2,
    kind: "apron",
    box: { long: 35, wide: 33 },
    turn: 1,
  },
  airliner: {
    x: RUNWAY.x - 23,
    z: RUNWAY.z - 112,
    heading: Math.PI / 2,
    kind: "apron",
    box: { long: 43, wide: 39 },
    turn: 1,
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

/**
 * The level concrete aprons the big jets park on (lib/terrain.ts flattens
 * them and keeps trees off): square pads, `half` meters from the middle.
 */
export const BIG_JET_APRONS: readonly { type: string; x: number; z: number; half: number }[] = [
  { type: "jet", x: RUNWAY.x - 53, z: RUNWAY.z - 30, half: 18.5 },
  { type: "airliner", x: RUNWAY.x - 23, z: RUNWAY.z - 112, half: 23 },
];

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
