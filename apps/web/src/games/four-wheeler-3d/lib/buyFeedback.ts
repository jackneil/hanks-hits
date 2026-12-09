/**
 * Every Buy button says why it can't buy (Hank: "I just keep clicking the
 * buy button, and it doesn't work").
 *
 * A button that can't buy right now is not `disabled`: a disabled button eats
 * the tap, so a kid who taps it hears nothing back. It gets a greyed-out
 * look instead (components/ui/BuyButton.tsx), and a tap shows the reason in
 * the game's message toast: how much more money, already own it, no room,
 * or the delivery plane is still flying. Pure: no React.
 */
import { alreadyUnlocked, fleetFull, fleetRoom, type EconomyProgress } from "./economy";
import { findOffer } from "./catalog";

const dollars = (n: number) => `$${Math.ceil(n).toLocaleString("en-US")}`;

/** What a tap says when you are `short` dollars short. */
export const needMoreHint = (short: number) => `You need ${dollars(short)} more! 💵`;
/** The button's own words when you are `short` dollars short. */
export const needMoreLabel = (short: number) => `Need ${dollars(short)} more`;

/** The money answer for a price, or null when you can pay. */
export function moneyBlock(money: number, price: number): string | null {
  return money < price ? needMoreHint(price - money) : null;
}

export const DELIVERY_BUSY_HINT = "Your delivery plane is still flying. Wait for it to land, then order again! ✈️";
export const ALREADY_OWN_HINT = "You already own this! ✅";

/**
 * Why a store offer can't be bought right now (at the counter, or by phone
 * when `delivered`), as the button's label and the tap's message; null when
 * it can. The store's own checks still run on the tap that buys.
 */
export function cantBuyReason(
  p: EconomyProgress,
  offerId: string,
  delivered: boolean,
): { label: string; message: string } | null {
  const item = findOffer(offerId);
  if (!item) return null;
  if (alreadyUnlocked(p.adventure, item)) return { label: "Owned ✅", message: ALREADY_OWN_HINT };
  if (delivered && p.adventure.delivery) return { label: "Delivery on the way ✈️", message: DELIVERY_BUSY_HINT };
  if (p.money < item.price) return { label: needMoreLabel(item.price - p.money), message: needMoreHint(item.price - p.money) };
  if (!fleetRoom(p.adventure, item, delivered)) {
    const full = fleetFull(p.adventure, item, delivered);
    return { label: "Garage full", message: full.message };
  }
  return null;
}
