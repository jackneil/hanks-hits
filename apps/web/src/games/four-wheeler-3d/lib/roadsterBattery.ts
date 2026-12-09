/**
 * Buying the Tesla Roadster with Hank's battery question: "Would you like
 * the regular or the long-lasting battery?" The long-lasting one is a part
 * on the ride (lib/teslaRoadster.ts LONG_BATTERY), so there is still only
 * one Roadster type and old saves don't change.
 */
import { buyOffer, type EconomyProgress, type TransactionResult } from "./economy";
import { adventureSchema } from "./adventureSchema";
import type { AdventurePosition } from "./adventureTypes";
import { hasLongBattery, isRoadster, LONG_BATTERY, LONG_BATTERY_PRICE, LONG_BATTERY_UPGRADE } from "./teslaRoadster";

export const ROADSTER_OFFER = "dealership:tesla";
export const BATTERY_QUESTION = "Do you want the long-lasting battery or the regular battery?";

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

/** Buy a Roadster, with or without the long-lasting battery. */
export function buyRoadster(p: EconomyProgress, at: AdventurePosition, long: boolean): TransactionResult {
  if (long && !(p.money >= LONG_BATTERY_PRICE))
    return { ok: false, message: `You need ${dollars(LONG_BATTERY_PRICE)} for the long-lasting battery Roadster.` };
  const result = buyOffer(p, ROADSTER_OFFER, at);
  if (!result.ok || !long) return result;
  const fleet = result.patch.adventure.fleet;
  const fresh = Object.keys(fleet).find((id) => !Object.hasOwn(p.adventure.fleet, id) && fleet[id].type === "tesla");
  if (!fresh) return result;
  fleet[fresh] = { ...fleet[fresh], parts: [...fleet[fresh].parts, LONG_BATTERY] };
  return {
    ok: true,
    patch: { ...result.patch, money: Math.round((result.patch.money - LONG_BATTERY_UPGRADE) * 100) / 100 },
    message: "Bought the Tesla Roadster with the long-lasting battery! Flying uses the same battery as driving. \u{1F50B}",
  };
}

/** The Roadsters (and Kings of the Sea) a kid owns that could get the long-lasting battery. */
export function upgradeableRoadsters(p: EconomyProgress, type?: string): string[] {
  return Object.values(p.adventure.fleet)
    .filter((v) => (type ? v.type === type : isRoadster(v.type)) && !hasLongBattery(v.parts))
    .map((v) => v.id);
}

/** Swap in the long-lasting battery for the $50,000 difference. */
export function upgradeRoadsterBattery(p: EconomyProgress & { land?: Record<string, { size: number; slots: string[] }> }, vehicleId: string): TransactionResult {
  const v = Object.hasOwn(p.adventure.fleet, vehicleId) ? p.adventure.fleet[vehicleId] : undefined;
  if (!v || !isRoadster(v.type)) return { ok: false, message: "That isn't a Tesla Roadster." };
  if (hasLongBattery(v.parts)) return { ok: false, message: "This Roadster already has the long-lasting battery!" };
  if (!(p.money >= LONG_BATTERY_UPGRADE))
    return { ok: false, message: `You need ${dollars(LONG_BATTERY_UPGRADE)} for the battery upgrade.` };
  const adventure = structuredClone(p.adventure);
  adventure.fleet[vehicleId] = { ...v, parts: [...v.parts, LONG_BATTERY] };
  if (!adventureSchema.safeParse(adventure).success) return { ok: false, message: "That ride can't take any more parts." };
  return {
    ok: true,
    patch: {
      money: Math.round((p.money - LONG_BATTERY_UPGRADE) * 100) / 100,
      totalEarned: p.totalEarned,
      ownedVehicles: p.ownedVehicles,
      adventure,
      land: p.land ?? {},
    },
    message: "Your Roadster has the long-lasting battery now! Flying uses the same battery as driving. \u{1F50B}",
  };
}
