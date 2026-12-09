/**
 * The Marina Express: a little open rail car that runs along the side of the
 * Marina dock. Hank: "When you go to the dock, you can click Ride, and then
 * you can click which boat you want to ride to. Then it'll ride you to that
 * boat. And then you have to get off and hop on the boat when you get there."
 *
 * Pure and session-only (nothing is saved): the track, the stops, the picker
 * list, and one smooth step (speed up, cruise, slow down, stop exactly). It
 * never moves while someone stands on the track in front of it. The scene is
 * components/DockTram.tsx; the buttons are components/ui/TramHud.tsx.
 */

import { create } from "zustand";
import type { AdventureProgress } from "./adventureTypes";
import { useAdventureSession } from "./adventureSession";
import { isBorrowedRide } from "./borrowedRides";
import { isWaterVehicle } from "./catalog";
import { rideLabel } from "./rideNames";
import { MARINA, SLIPS, deckHeightAt, inSlip } from "./marina";

/** The tram lane: the south 2 m of the deck. The track runs down its middle. */
export const TRAM_LANE = 2;
export const TRACK_Z = MARINA.z - MARINA.width / 2 + TRAM_LANE / 2;
/** The car is this long and wide (its collider too). */
export const TRAM_LENGTH = 3.6;
export const TRAM_WIDTH = 1.6;
/** The shore stop, at the top of the gangway, and the last stop by the end platform. */
export const SHORE_STOP_X = MARINA.landX + TRAM_LENGTH / 2 + 0.6;
export const END_STOP_X = MARINA.endX - TRAM_LENGTH / 2 - 0.4;

/** Cruising speed, and how hard it speeds up and slows down (m/s, m/s²). */
export const TRAM_CRUISE = 7;
export const TRAM_ACCEL = 2.2;
/** A hard stop for someone on the track. */
export const TRAM_BRAKE = 7;

/** The tram's Ride button yields to any boat within this much of you. */
export const TRAM_PROMPT_PENALTY = 8.5;

/** How close you must be to the tram to climb in (meters). */
export const TRAM_BOARD_RANGE = 4.5;

/** The rail top height under a point on the track: smooth down the gangway. */
export function trackHeightAt(x: number): number {
  if (x <= MARINA.landX) return MARINA.landY;
  if (x >= MARINA.headX) return MARINA.deckY;
  // The gangway's steps, smoothed into a straight ramp for the rails.
  const t = (x - MARINA.landX) / (MARINA.headX - MARINA.landX);
  return MARINA.landY + (MARINA.deckY - MARINA.landY) * t;
}

/** The step under the walkway beside the tram (for hopping off). */
export function walkwayHeightAt(x: number): number {
  return deckHeightAt(Math.max(MARINA.landX + 0.01, x));
}

export type TramState = {
  x: number;
  speed: number;
  /** Where it is heading, or null when stopped. */
  target: number | null;
  /** Someone is sitting in it. */
  riding: boolean;
  /** Seconds it has waited for someone to get off the track. */
  waited: number;
};

export function createTram(): TramState {
  return { x: SHORE_STOP_X, speed: 0, target: null, riding: false, waited: 0 };
}

/** A stop's x on the track, kept between the two end stops. */
export function stopX(x: number): number {
  return Math.max(SHORE_STOP_X, Math.min(END_STOP_X, x));
}

/** One place the tram can take you. */
export type TramStop = {
  id: string;
  label: string;
  x: number;
  /** The boat waiting there, if this stop is a boat's slip. */
  boatId?: string;
};

/** Slip numbers as kids read them: 1 by the shore, up to the last one at the end. */
export function slipNumber(slipId: string): number {
  return SLIPS.findIndex((s) => s.id === slipId) + 1;
}

/**
 * The picker: every boat you own that is tied up in a slip (by its name and
 * slip number), nearest the shore first, then the end of the dock, and Back
 * to shore when the tram is not already there. Borrowed rides are not yours.
 */
export function tramStops(a: Pick<AdventureProgress, "fleet">, tramX: number): TramStop[] {
  const boats: TramStop[] = [];
  for (const v of Object.values(a.fleet)) {
    if (!isWaterVehicle(v.type) || isBorrowedRide(v.id)) continue;
    const slip = SLIPS.find((s) => inSlip(s, v.position));
    if (!slip) continue;
    boats.push({
      id: `boat:${v.id}`,
      label: `${rideLabel(v.type)} · Slip ${slipNumber(slip.id)}`,
      x: stopX(slip.x),
      boatId: v.id,
    });
  }
  boats.sort((p, q) => p.x - q.x);
  const out: TramStop[] = [...boats, { id: "end", label: "End of the dock", x: END_STOP_X }];
  if (Math.abs(tramX - SHORE_STOP_X) > 0.5) out.push({ id: "shore", label: "Back to shore", x: SHORE_STOP_X });
  return out;
}

/** True when a walker stands on the track in front of the tram. */
export function trackBlocked(
  s: Pick<TramState, "x" | "target">,
  walker: { x: number; z: number } | null,
): boolean {
  if (!walker || s.target === null) return false;
  if (Math.abs(walker.z - TRACK_Z) > TRAM_WIDTH / 2 + 0.6) return false;
  const dir = Math.sign(s.target - s.x),
    ahead = (walker.x - s.x) * dir;
  return ahead > -TRAM_LENGTH / 2 && ahead < TRAM_LENGTH / 2 + 5;
}

/**
 * One smooth step toward the target: speed up, cruise, and slow down so it
 * stops exactly at the stop. Holds still while the track ahead is blocked.
 * Returns true on the step it arrives.
 */
export function stepTram(s: TramState, dt: number, blocked: boolean): boolean {
  if (s.target === null) {
    s.speed = 0;
    return false;
  }
  const left = s.target - s.x,
    dist = Math.abs(left),
    dir = Math.sign(left);
  if (blocked) {
    s.waited += dt;
    s.speed = Math.max(0, s.speed - TRAM_BRAKE * dt);
  } else {
    s.waited = 0;
    // The fastest speed it can still stop from in the distance left.
    const want = Math.min(TRAM_CRUISE, Math.sqrt(2 * TRAM_ACCEL * dist));
    s.speed = s.speed < want ? Math.min(want, s.speed + TRAM_ACCEL * dt) : want;
  }
  const move = Math.min(dist, s.speed * dt);
  s.x += dir * move;
  if (dist - move < 0.01 && !blocked) {
    s.x = s.target;
    s.target = null;
    s.speed = 0;
    return true;
  }
  return false;
}

/** Where you sit in the tram (feet), and where you step off: the walkway beside it. */
export function tramSeat(x: number): { x: number; y: number; z: number } {
  return { x, y: trackHeightAt(x) + 0.55, z: TRACK_Z };
}
export function hopOffSpot(x: number): { x: number; y: number; z: number } {
  const z = TRACK_Z + TRAM_WIDTH / 2 + 0.6;
  return { x, y: walkwayHeightAt(x) + 0.2, z };
}

/**
 * The tram's button for the walker: in your seat it opens the stop picker;
 * beside the tram it is "Ride the dock tram"; at the empty shore stop it
 * calls the tram back. Distance 0 in the seat, so it wins over boats nearby.
 */
export function tramInteraction(
  p: { x: number; y: number; z: number },
  mode: string,
): { id: string; label: string; icon: string; kind: string; distance: number; ready: boolean } | null {
  if (mode !== "foot") return null;
  const t = tramLink.tram;
  if (tramLink.seat.active)
    return {
      id: "tram:seat",
      label: t.target === null ? "🚋 Pick a stop" : "🚋 Riding the tram",
      icon: "🚋",
      kind: "tram",
      distance: 0,
      // Always ready, so while you sit here no boat's "Get in" can take the
      // button: you hop off first (Hank's rule).
      ready: true,
    };
  const d = Math.hypot(p.x - t.x, p.z - TRACK_Z);
  if (d <= TRAM_BOARD_RANGE && Math.abs(p.y - trackHeightAt(t.x)) < 3)
    // Counted a bit further away than it is, so a boat right beside you
    // (you just hopped off at it) keeps the button: "Get in" comes first.
    return { id: "tram:ride", label: "🚋 Ride the dock tram", icon: "🚋", kind: "tram", distance: d + TRAM_PROMPT_PENALTY, ready: true };
  const atStop = Math.hypot(p.x - SHORE_STOP_X, p.z - TRACK_Z);
  if (atStop <= 6 && t.target === null && Math.abs(t.x - SHORE_STOP_X) > 0.5)
    return { id: "tram:call", label: "🚋 Call the dock tram", icon: "🚋", kind: "tram", distance: atStop, ready: true };
  return null;
}

/**
 * Live link between the scene, the HUD and the walker. Session only. While
 * `seat.active`, components/Player.tsx keeps the walker in the seat.
 */
export const tramLink = {
  tram: createTram(),
  seat: { active: false, x: 0, y: 0, z: 0, heading: Math.PI / 2 },
};

/** Ask the tram something (the HUD buttons use this; components/DockTram.tsx answers). */
export function tramAction(name: "open" | "go" | "hop" | "call" | "close", payload?: string) {
  useAdventureSession.getState().requestAction(`tram:${name}`, payload);
}

/** What the tram buttons show (components/ui/TramHud.tsx). */
export const useTramHud = create<{
  /** The stop picker is open. */
  picking: boolean;
  riding: boolean;
  moving: boolean;
  /** Where it is going, for "Next stop". */
  heading: string | null;
  /** Holding for someone on the track. */
  waiting: boolean;
  set: (p: Partial<{ picking: boolean; riding: boolean; moving: boolean; heading: string | null; waiting: boolean }>) => void;
}>((set) => ({
  picking: false,
  riding: false,
  moving: false,
  heading: null,
  waiting: false,
  set: (p) => set(p),
}));
