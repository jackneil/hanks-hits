/**
 * Where the dog trots beside you, in your own frame (x right, z forward).
 * On foot it walks just behind your right heel. In a ride it keeps clear of
 * the ride's real body: past the back bumper and out beside the side, so it
 * never stands inside a long ride like the Cybertruck (QA).
 */
import { tuningFor } from "./vehicles";
import { isWatercraft, transportTuning } from "./transport";

export const DOG_ON_FOOT: [number, number, number] = [0.9, 0, -2.1];

export function dogFollowOffset(mode: string, rideType: string | null | undefined): [number, number, number] {
  if (!rideType || !["vehicle", "boat", "aircraft"].includes(mode)) return DOG_ON_FOOT;
  const size =
    mode === "vehicle" && !isWatercraft(rideType)
      ? tuningFor(rideType).chassis
      : { length: transportTuning(rideType).length, width: transportTuning(rideType).width };
  return [size.width / 2 + 0.6, 0, -(size.length / 2 + 1.2)];
}
