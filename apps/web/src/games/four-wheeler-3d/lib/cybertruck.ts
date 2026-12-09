import { create } from "zustand";
/**
 * THE TESLA CYBERTRUCK. Hank: "Add the Cybertruck. Make it look kind of
 * like the Tesla Roadster, but make it look just like the one in real life.
 * Do not miss a single thing, and make it be shaped like it too. It has
 * every single last detail and inside."
 *
 * The real numbers (Cyberbeast, tesla.com and spec sheets, Dec 2026):
 *   length 5.683 m, width 2.027 m (no mirrors), height 1.791 m,
 *   wheelbase 3.6 m, 35 in tires
 *   0-60 mph 2.6 s, top speed 130 mph, about 320 miles of range,
 *   tows 11,000 lb, the "vault" bed is 6 ft long
 *
 * The body (components/models/cybertruckBody.ts) is the real shape: one
 * straight line from the nose up to a single roof peak, then straight down
 * to the tail, flat brushed stainless-steel panels that are never painted,
 * full-width light bars front and back, the vault cover that slides over the
 * bed, armored-glass windows and the big angular wheel arches.
 */

export const CYBERTRUCK = "cybertruck";
export const isCybertruck = (id: string) => id === CYBERTRUCK;

export const CYBERTRUCK_SPECS = {
  name: "Tesla Cybertruck",
  price: 100_000,
  length: 5.683,
  width: 2.027,
  height: 1.791,
  wheelbase: 3.6,
  zeroToSixty: 2.6,
  topSpeedMph: 130,
  rangeMiles: 320,
  towLbs: 11_000,
} as const;

export const CYBERTRUCK_CARD = {
  title: "Tesla Cybertruck: the real numbers",
  facts: [
    "\u{1F6E1}️ Its body is bare stainless steel, so tough it never gets painted.",
    "\u{1F3C1} The Cyberbeast goes 0 to 60 mph in 2.6 seconds. Top speed 130 mph.",
    "\u{1F69A} It can tow 11,000 pounds, and the 6-foot bed has a vault cover that slides shut.",
    "\u{1F50B} About 320 miles on one charge.",
    "\u{1F4D0} 5.68 m long, 2.03 m wide and 1.79 m tall, with one big roof peak.",
    "\u{1F4F1} Inside: an 18.5-inch screen up front, another screen for the back seats, and a squircle steering wheel.",
  ],
};

// ---------------------------------------------------------------------------
// The vault cover over the bed
// ---------------------------------------------------------------------------

/** Walk this close to the tailgate of a parked Cybertruck and the vault opens. */
export const VAULT_REACH = 3;
/** Seconds the cover takes to slide all the way open or shut. */
export const VAULT_SLIDE = 2.2;
/** How far forward the cover rolls up when open, in meters (the bed is 1.83 m). */
export const VAULT_TRAVEL = 1.7;

/** One step of the cover: 0 shut, 1 open. It opens while someone is at the tailgate. */
export function vaultStep(open: number, dt: number, atTailgate: boolean): number {
  const step = dt / VAULT_SLIDE;
  return atTailgate ? Math.min(1, open + step) : Math.max(0, open - step);
}

/** Where the cover's back edge is, eased (meters forward from shut). */
export const vaultSlide = (open: number) => VAULT_TRAVEL * (open * open * (3 - 2 * open));

/**
 * QA: "There's no vault cover toggle". Open / Close vault from the Ride
 * panel or the Tesla button row: it opens the cover on the Cybertruck you
 * are driving (walking up to the tailgate still opens any parked one).
 */
export const useVault = create<{ open: boolean }>(() => ({ open: false }));
export const toggleVault = () => useVault.setState((s) => ({ open: !s.open }));
export const vaultLabel = (open: boolean) => (open ? "\u{1F4E6} Close vault" : "\u{1F4E6} Open vault");
