/**
 * Can you hop off right now? One answer for every ride, cars, boats, planes,
 * jets, helicopters and army rides alike.
 *
 * Hank: "I can't get out of the jet when I'm in it. There should be a button
 * in the jet where the button usually is that says 'Hop off.'"
 *
 *   - Stopped on the ground: climb out.
 *   - Still rolling: slow down (or stop) first.
 *   - High in the sky: the parachute opens and the aircraft lands itself
 *     below, so a kid is never stuck up there.
 *   - Just above the ground (too low for a parachute): land first.
 */
import { fliesType } from "./fuel";
import { transportTuning } from "./transport";
import { ARMY_TRANSPORT_TUNING } from "./armyDrive";

/** Faster than this (m/s) and you have to slow down first. */
export const HOP_OFF_MAX_SPEED = 3;
/** Above this (meters over its landed height) an aircraft is flying. */
export const AIRBORNE_HEIGHT = 1.5;
/** The parachute needs this much air (TransportActions' "air:parachute"). */
export const PARACHUTE_HEIGHT = 4;

export const LAND_FIRST_HINT = "Land first to hop out! \u{1F6EC}";
export const STOP_FIRST_HINT = "Stop first, then hop out! \u{1F6EC}";
export const SLOW_DOWN_HINT = "Slow down before getting off.";

export type HopOff =
  | { kind: "ok" }
  | { kind: "parachute" }
  | { kind: "blocked"; hint: string };

/** True for a ride that flies right now (an aircraft, an army flier, a flying Roadster). */
export function isFlying(type: string, mode: string): boolean {
  return mode === "aircraft" || fliesType(type);
}

/** How high a flying ride sits above the ground when it has landed. */
export function landedHeight(type: string): number {
  return (
    ARMY_TRANSPORT_TUNING[type as keyof typeof ARMY_TRANSPORT_TUNING]?.deckHeight ??
    transportTuning(type).deckHeight
  );
}

/** What hopping off does now. `altitude` is meters above the ride's landed height. */
export function hopOffPlan(o: {
  type: string;
  mode: string;
  speed: number;
  altitude: number;
}): HopOff {
  const flying = isFlying(o.type, o.mode);
  if (flying && o.altitude > AIRBORNE_HEIGHT)
    return o.altitude >= PARACHUTE_HEIGHT
      ? { kind: "parachute" }
      : { kind: "blocked", hint: LAND_FIRST_HINT };
  if (Math.abs(o.speed) > HOP_OFF_MAX_SPEED)
    return { kind: "blocked", hint: flying ? STOP_FIRST_HINT : SLOW_DOWN_HINT };
  return { kind: "ok" };
}
