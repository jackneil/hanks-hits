/**
 * The Mega Yacht's toys finding their own way: "Go home" and the
 * helicopter's "Land" (lib/yacht.ts has the buttons). Session only.
 *
 *  - Helicopter, Go home: climbs over anything on the way, flies to the pad
 *    on the yacht's top deck, settles softly on it and is stowed aboard.
 *  - Helicopter, Land: comes straight down where it is. Over water it holds
 *    2 m above the waves ("Can't land on water. Tap Go home.").
 *  - Tender and jet ski, Go home: sail back across the lake (around the
 *    Marina dock, never into the shore) to just off the yacht's stern and
 *    are lifted aboard.
 *  - Side-by-side, Go home: a little water ferry leaves the yacht, crosses to
 *    the shore nearest the side-by-side, carries it back and loads it aboard
 *    (components/YachtRuntime.tsx). You wait on the yacht deck.
 *
 * Touching the stick or the gas takes over and cancels the trip.
 */

import { create } from "zustand";
import { cruiseHeight } from "./autopilotFlight";
import { homeSteer } from "./yacht";

export type YachtTrip =
  | { kind: "fly"; toyId: string; cruiseY: number; t?: number }
  | { kind: "sail"; toyId: string; t?: number }
  | { kind: "land"; toyId: string; t?: number };

/**
 * A boat heading home that hasn't arrived after this long just gets lifted
 * aboard anyway (with a friendly word), so nobody is left cruising in circles.
 */
export const HOME_TIMEOUT = 45;

/** Count a trip's time; true once a trip home has taken too long. */
export function tripTimedOut(trip: YachtTrip, dt: number): boolean {
  trip.t = (trip.t ?? 0) + dt;
  return trip.kind === "sail" && trip.t > HOME_TIMEOUT;
}

export type FerryRun = {
  yachtId: string;
  /** Where the side-by-side stood, and which way it faced. */
  utv: { x: number; y: number; z: number; heading: number };
  /** Seconds since the ferry left the yacht. */
  t: number;
};

export const useYachtTrip = create<{
  trip: YachtTrip | null;
  ferry: FerryRun | null;
  set: (p: Partial<{ trip: YachtTrip | null; ferry: FerryRun | null }>) => void;
}>((set) => ({ trip: null, ferry: null, set: (p) => set(p) }));

/** Start a helicopter flight home: cruise high enough to clear the way. */
export function flyHomeTrip(toyId: string, from: { x: number; z: number }, pad: { x: number; y: number; z: number }): YachtTrip {
  return { kind: "fly", toyId, cruiseY: Math.max(pad.y + 18, cruiseHeight(from, pad) - 15) };
}

/** How close (meters) counts as over the pad and slow enough to come down. */
export const PAD_RADIUS = 3;

type Craft = { x: number; y: number; z: number; heading: number; speed: number };
type Stick = { throttle: number; steer: number; climb: number; brake?: number; arrived: boolean };

/** One frame of the helicopter flying home to the yacht's pad. */
export function flyHomeStep(s: Craft, pad: { x: number; y: number; z: number }, cruiseY: number): Stick {
  const dx = pad.x - s.x,
    dz = pad.z - s.z,
    d = Math.hypot(dx, dz);
  const want = Math.atan2(dx, dz);
  const turn = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading));
  if (d > PAD_RADIUS) {
    // Climb to the cruise height first, then fly; ease off near the pad.
    const low = s.y < cruiseY - 4 && d > 30;
    const climb = d > 30 ? Math.max(-1, Math.min(1, (cruiseY - s.y) / 4)) : Math.max(-0.6, Math.min(1, (pad.y + 8 - s.y) / 4));
    let throttle = low ? 0.1 : Math.min(1, Math.max(0.08, (d - 1) / 45));
    if (Math.abs(turn) > 0.9) throttle = Math.min(throttle, 0.15);
    return { throttle, steer: Math.max(-1, Math.min(1, -turn * 2)), climb, arrived: false };
  }
  // Over the pad: stop and settle onto it, gently for the last meters.
  const above = s.y - pad.y;
  const climb = above > 4 ? -1 : above > 0.5 ? -0.3 : 0;
  return { throttle: 0, steer: 0, climb, arrived: above <= 0.6 && Math.abs(s.speed) < 2 };
}

/**
 * One frame of "Land": straight down. `floor` is the ground (or the water)
 * under it plus the helicopter's own height; over water it holds 2 m up.
 */
export function landStep(s: Pick<Craft, "y">, floor: number, overWater: boolean): { climb: number; done: boolean; water: boolean } {
  const target = overWater ? floor + 2 : floor;
  const above = s.y - target;
  // Over water, already lower than the hover: rise back up to it.
  if (overWater && above < -0.15) return { climb: 0.3, done: false, water: true };
  if (above <= 0.15) return { climb: 0, done: true, water: overWater };
  return { climb: above > 4 ? -1 : -0.3, done: false, water: overWater };
}

/** One frame of a boat toy sailing home to beside the yacht (lib/yacht.ts homeApproach). */
export function sailHomeStep(s: Craft, stern: { x: number; z: number }, maxSpeed: number): Stick {
  const r = homeSteer(s, stern, maxSpeed);
  return { throttle: r.throttle, steer: r.steer, climb: 0, brake: r.brake, arrived: r.arrived };
}

/** The side-by-side ferry's timeline, in seconds. */
export const FERRY_SPEED = 9;
export const FERRY_LOAD_SECONDS = 3;

/** Where the ferry is on its run: out, loading at the shore, back, done. */
export function ferryPhase(
  run: Pick<FerryRun, "t">,
  outMeters: number,
): { phase: "out" | "load" | "back" | "done"; u: number } {
  const leg = Math.max(1, outMeters / FERRY_SPEED);
  if (run.t < leg) return { phase: "out", u: run.t / leg };
  if (run.t < leg + FERRY_LOAD_SECONDS) return { phase: "load", u: (run.t - leg) / FERRY_LOAD_SECONDS };
  if (run.t < leg * 2 + FERRY_LOAD_SECONDS) return { phase: "back", u: (run.t - leg - FERRY_LOAD_SECONDS) / leg };
  return { phase: "done", u: 1 };
}
