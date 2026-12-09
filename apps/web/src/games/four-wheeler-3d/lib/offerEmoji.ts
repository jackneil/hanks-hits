/**
 * The picture on a shop card when an offer has no emoji of its own. Aircraft
 * used to fall through to a blank half-circle, so every plane card looked the
 * same; now each kind of ride gets a picture a kid recognizes.
 */
import { isAirVehicle, isTrailer, isWaterVehicle } from "./catalog";

const HELICOPTERS = new Set(["heli", "chopper"]);
const SAILS = new Set(["sailboat", "canoe"]);

export function offerEmoji(kind: string, key: string): string {
  if (kind !== "vehicle")
    return kind === "gear" ? "⌖" : kind === "bait" ? "≈" : "◇";
  if (HELICOPTERS.has(key)) return "🚁";
  if (isAirVehicle(key)) return "✈️";
  if (SAILS.has(key)) return key === "canoe" ? "🛶" : "⛵";
  if (isWaterVehicle(key)) return key === "jetski" ? "🚤" : "🛥️";
  if (isTrailer(key)) return "🛞";
  return "🚗";
}
