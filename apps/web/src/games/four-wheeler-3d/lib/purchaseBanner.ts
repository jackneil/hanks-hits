/**
 * The big "🎉 You bought it!" banner at the top of the screen.
 *
 * Hank bought the jet and never saw that it worked: the store's answer was a
 * small toast that hid behind the shop window and the site's bars. Now every
 * purchase that goes through the shared till (lib/transactions.ts transact,
 * plus the shelf's display rides) puts up a banner at the top, over any open
 * store window, saying what you bought and where it is waiting.
 *
 * Session only: nothing here is saved.
 */
import { create } from "zustand";
import { isAirVehicle, isWaterVehicle } from "./catalog";
import { brandName } from "./brands";
import { BIG_JET_APRONS } from "./airport";
import type { EconomyProgress } from "./economy";
import type { FleetVehicle } from "./adventureTypes";

/** How long the banner stays up, in milliseconds (readable on a phone). */
export const BANNER_MS = 3800;

type BannerState = { text: string | null; id: number };
export const usePurchaseBanner = create<BannerState>(() => ({ text: null, id: 0 }));

export function showPurchaseBanner(text: string) {
  usePurchaseBanner.setState((s) => ({ text, id: s.id + 1 }));
}
export function clearPurchaseBanner() {
  usePurchaseBanner.setState({ text: null });
}

const HELIS = new Set(["heli", "chopper"]);

/** Where a new ride is waiting, said the way a kid can go find it. */
export function whereItWaits(v: Pick<FleetVehicle, "type" | "parked">, trailered: boolean): string {
  if (BIG_JET_APRONS.some((a) => a.type === v.type)) return "It's parked at the airport, south of the runway.";
  if (isWaterVehicle(v.type)) return trailered ? "It's out front on its trailer." : "It's waiting at the Marina dock.";
  if (isAirVehicle(v.type) && HELIS.has(v.type)) return "It's parked out front of the store. Fly it from there!";
  return "It's parked out front of the store.";
}

/**
 * The banner for one finished transaction, or null when it was not a
 * purchase (no money spent: selling, a free swap, a failed buy).
 */
export function purchaseBannerText(before: EconomyProgress, after: EconomyProgress, message: string): string | null {
  if (!(after.money < before.money)) return null;
  const bought = /^Bought (.+?)!?$/.exec(message.trim())?.[1];
  const a = before.adventure,
    b = after.adventure;
  // A delivery order: the plane brings it.
  if (b.delivery && b.delivery.id !== a.delivery?.id) {
    const name = /^(.+?) is on the way/.exec(message)?.[1] ?? "it";
    return `🎉 You bought the ${name}! Your delivery plane is bringing it to you.`;
  }
  const fresh = Object.values(b.fleet).filter((v) => !a.fleet[v.id]);
  const rides = fresh.filter((v) => v.type !== "boattrailer");
  // The Aircraft Package: several aircraft at once.
  if (rides.length > 1 && rides.every((v) => isAirVehicle(v.type)))
    return "🎉 You bought the Aircraft Package! Planes are at the airport runway, helicopters at the helipad.";
  if (rides.length) {
    const v = rides[0];
    const name = bought ?? brandName(v.type) ?? "new ride";
    return `🎉 You bought the ${name}! ${whereItWaits(v, fresh.length > rides.length)}`;
  }
  // New land.
  const land = Object.keys(b.plots).find((id) => b.plots[id]?.owned && !a.plots[id]?.owned);
  if (land) return "🎉 You bought this land! It's all yours.";
  if (bought) return `🎉 You bought the ${bought}!`;
  return `🎉 ${message}`;
}
