/**
 * Hank: "How come it still doesn't ask which model you want to buy, and do
 * you want a regular battery or a long-lasting battery?"
 *
 * Every way to get a Tesla Roadster or King of the Sea for money asks first
 * (components/ui/RoadsterBatteryCard.tsx), and this is the one place that
 * turns the answer into a purchase, whichever way it was bought:
 *   - "store":    at the dealership counter, a showroom pad or the item
 *                 viewer; it parks out front
 *   - "delivery": ordered on the phone; the full chosen price is paid now and
 *                 it arrives with the picked version and battery
 *   - "camo":     the Army store's camo version (its camo markup on top)
 * The low-level tills (orderDelivery, buyArmyItem) refuse these two rides
 * without a choice, so nothing can hand one out without the questions.
 */
import type { EconomyProgress, TransactionResult } from "./economy";
import { orderDelivery } from "./economy";
import type { AdventurePosition } from "./adventureTypes";
import { buyArmyItem } from "./armyEconomy";
import { LONG_BATTERY, TESLA_PRICE } from "./teslaRoadster";
import { ROADSTER_OFFER } from "./roadsterBattery";
import {
  buyKingOfSea,
  buyRoadsterVersion,
  KING,
  KING_OFFER,
  KING_PRICE,
  kingPrice,
  roadsterPrice,
  ROADSTER_VERSIONS,
  type RoadsterVersion,
} from "./seaCar";

export type TeslaFamily = "tesla" | "kingofsea";
export type TeslaChannel = "store" | "delivery" | "camo";

/** Rides that always ask their questions before they are sold. */
export const asksFirst = (type: string | null | undefined): type is TeslaFamily => type === "tesla" || type === KING;

/** The store offer that sells this family. */
export const familyOffer = (family: TeslaFamily) => (family === KING ? KING_OFFER : ROADSTER_OFFER);

/** Which family a store offer or army item sells, if it asks first. */
export function familyOf(id: string): TeslaFamily | null {
  if (id === ROADSTER_OFFER || id === "camo:tesla") return "tesla";
  if (id === KING_OFFER || id === `camo:${KING}`) return KING;
  return null;
}

/** The army's camo markup (lib/armyCatalog.ts camoPrice), on the picked car. */
const camo = (base: number) => Math.max(2000, Math.round((base * 1.2) / 500) * 500);

/** What the picked car costs on this channel. */
export function choicePrice(family: TeslaFamily, channel: TeslaChannel, version: RoadsterVersion, long: boolean): number {
  const base = family === KING ? kingPrice(long) : roadsterPrice(version, long);
  return channel === "camo" ? camo(base) : base;
}

/** The parts the picked car comes with. */
export function choiceParts(family: TeslaFamily, version: RoadsterVersion, long: boolean): string[] {
  const battery = long ? [LONG_BATTERY] : [];
  return family === KING ? battery : [...ROADSTER_VERSIONS[version].parts, ...battery];
}

/** Buy (or order) the picked car. */
export function buyChoice(
  p: EconomyProgress,
  family: TeslaFamily,
  channel: TeslaChannel,
  at: AdventurePosition,
  version: RoadsterVersion,
  long: boolean,
): TransactionResult {
  const parts = choiceParts(family, version, long);
  const price = choicePrice(family, channel, version, long);
  if (channel === "camo") return buyArmyItem(p, `camo:${family}`, { parts, price });
  if (channel === "delivery") {
    const lot = family === KING ? KING_PRICE : TESLA_PRICE;
    return orderDelivery(p, familyOffer(family), { parts, extra: price - lot });
  }
  return family === KING ? buyKingOfSea(p, at, long) : buyRoadsterVersion(p, at, version, long);
}
