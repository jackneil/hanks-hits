/**
 * Bucky's food and candy, and eating it.
 *
 * Hank: "At Bucky's, you should be able to buy the same food and the same
 * candy and that kind of stuff, and then be able to eat it."
 *
 * Our own Bucky's versions of what a big Texas road-trip stop is famous for:
 * hot food, snacks, candy and drinks. Buying one puts it in your 🛍️ Snack
 * bag (adventure.snackBag, saved, optional so old saves load). Tapping it in
 * the bag eats it, anywhere, even from the driver's seat, and it fills your
 * hunger meter by its size: a sandwich a lot, a piece of taffy a little.
 * Jerky can be shared with your dog. Candy can't: it isn't good for dogs.
 *
 * Pure: the store (lib/economy.ts grant), the HUD (components/ui/SnackBag.tsx)
 * and the tests all use these.
 */
import type { AdventureProgress } from "./adventureTypes";
import { HUNGER_HOURS } from "./life";

export type SnackKind = "meal" | "snack" | "candy" | "drink";

export type Snack = {
  key: string;
  label: string;
  emoji: string;
  /** Dollars, $3 to $15. */
  price: number;
  kind: SnackKind;
  /** Hours of hunger it takes away (the meter is 24 hours, empty to full). */
  fills: number;
  blurb: string;
  /** What you say when you eat it. */
  yum: string;
  /** Can your dog have some? Only the jerky. */
  dogOk?: boolean;
};

/** How full each kind of food makes you, in hours of the 24-hour meter. */
export const FILLS: Record<SnackKind, number> = { meal: 10, snack: 5, candy: 2, drink: 1.5 };
/** Sharing jerky with your dog takes this many hours off its hunger. */
export const DOG_JERKY_FILLS = 8;

const s = (key: string, label: string, emoji: string, price: number, kind: SnackKind, blurb: string, yum: string, dogOk = false): Snack => ({
  key,
  label,
  emoji,
  price,
  kind,
  fills: FILLS[kind],
  blurb,
  yum,
  ...(dogOk ? { dogOk } : {}),
});

/** Everything on the Bucky's food shelves. Old keys (buckys-brisket...) kept, so old bags still work. */
export const SNACKS: readonly Snack[] = [
  // Hot food
  s("buckys-brisket", "Chopped Brisket Sandwich", "\u{1F96A}", 12, "meal", "Hot off the carving board, with pickles and onions.", "Mmm, brisket! \u{1F96A}"),
  s("snack-pulled-pork", "Pulled Pork Sandwich", "\u{1F354}", 11, "meal", "Smoky pulled pork piled high on a soft bun.", "Smoky and saucy! \u{1F354}"),
  s("snack-breakfast-taco", "Breakfast Taco", "\u{1F32E}", 5, "meal", "Egg, cheese and potato in a warm tortilla.", "Breakfast taco time! \u{1F32E}"),
  s("buckys-kolache", "Sausage Kolache", "\u{1F950}", 4, "meal", "A soft Texas pastry with a sausage and cheese inside.", "Warm and fluffy! \u{1F950}"),
  s("snack-hot-dog", "Hot Dog", "\u{1F32D}", 5, "meal", "A big hot dog with ketchup and mustard.", "Hot dog, yum! \u{1F32D}"),
  // Snacks
  s("buckys-nuggets", "Bucky Nuggets", "\u{1F37F}", 6, "snack", "Sweet, crunchy caramel corn puffs. Bucky's most famous snack!", "Crunch crunch! Bucky Nuggets! \u{1F37F}"),
  s("buckys-jerky", "Brisket Jerky", "\u{1F969}", 12, "snack", "Smoky jerky from the jerky wall. You can share it with your dog!", "Chewy and smoky! \u{1F969}", true),
  s("snack-jerky-peppered", "Peppered Jerky", "\u{1F969}", 12, "snack", "Jerky with a peppery kick. Your dog can have some too.", "Peppery! \u{1F969}", true),
  s("snack-jerky-teriyaki", "Teriyaki Jerky", "\u{1F969}", 12, "snack", "Sweet teriyaki jerky. Dogs love sharing jerky.", "Sweet and chewy! \u{1F969}", true),
  s("snack-trail-mix", "Trail Mix", "\u{1F95C}", 7, "snack", "Nuts, raisins and a few chocolate bits for the road.", "Trail mix power! \u{1F95C}"),
  s("snack-kettle-chips", "Kettle Chips", "\u{1F954}", 4, "snack", "Extra crunchy chips, cooked in little batches.", "So crunchy! \u{1F954}"),
  // Candy and sweets
  s("buckys-fudge", "Chocolate Fudge", "\u{1F36B}", 9, "candy", "A thick slab of chocolate fudge, made right in the store.", "Chocolate fudge! \u{1F36B}"),
  s("snack-fudge-pb", "Peanut Butter Fudge", "\u{1F95C}", 9, "candy", "Creamy peanut butter fudge.", "Peanut butter fudge, yum! \u{1F95C}"),
  s("snack-pralines", "Pecan Pralines", "\u{1F36A}", 8, "candy", "Sweet, sugary pecan candy, a Texas favorite.", "Sweet pralines! \u{1F36A}"),
  s("snack-taffy", "Saltwater Taffy", "\u{1F36C}", 5, "candy", "Stretchy, chewy taffy in every color.", "Stretchy taffy! \u{1F36C}"),
  s("snack-gummy-bears", "Gummy Bears", "\u{1F9F8}", 4, "candy", "A bag of squishy rainbow gummy bears.", "Gummy bears! \u{1F9F8}"),
  s("snack-big-chocolate", "Giant Chocolate Bar", "\u{1F36B}", 10, "candy", "A chocolate bar as big as your hand. Bigger!", "That's a LOT of chocolate! \u{1F36B}"),
  // Drinks
  s("snack-slushie", "Icy Slushie", "\u{1F9CA}", 3, "drink", "A giant cup of icy cherry slushie. Brain freeze!", "Brain freeze! \u{1F9CA}"),
  s("snack-root-beer", "Root Beer", "\u{1F37A}", 3, "drink", "An ice-cold bottle of root beer.", "Fizzy root beer! \u{1F37A}"),
  s("snack-lemonade", "Lemonade", "\u{1F34B}", 3, "drink", "Fresh, sweet lemonade with lots of ice.", "Sweet lemonade! \u{1F34B}"),
  s("snack-water", "Bottle of Water", "\u{1F4A7}", 3, "drink", "Cold water for a hot day.", "Ahh, cold water! \u{1F4A7}"),
];

export const SNACK_KEYS: ReadonlySet<string> = new Set(SNACKS.map((x) => x.key));
export const findSnack = (key: string) => SNACKS.find((x) => x.key === key);
export const isSnack = (key: string) => SNACK_KEYS.has(key);

/** At most this many of one food in the bag, and this many in all. */
export const SNACK_MAX_EACH = 10;
export const SNACK_BAG_MAX = 40;

/** The bag (old saves have none yet). */
export function snackBag(a: Pick<AdventureProgress, "snackBag">): Record<string, number> {
  return a.snackBag ?? {};
}
export function snackCount(a: Pick<AdventureProgress, "snackBag">): number {
  return Object.values(snackBag(a)).reduce((n, c) => n + c, 0);
}

/** Why one more of this won't fit, or null when it does. */
export function snackBagFull(a: Pick<AdventureProgress, "snackBag">, key: string): string | null {
  const snack = findSnack(key);
  if (!snack) return null;
  if ((snackBag(a)[key] ?? 0) >= SNACK_MAX_EACH) return `Your snack bag already has ${SNACK_MAX_EACH} ${snack.label}. Eat some first!`;
  if (snackCount(a) >= SNACK_BAG_MAX) return `Your snack bag is full (${SNACK_BAG_MAX} things). Eat something first!`;
  return null;
}

/** Put one in the bag (changes `a`). False when it won't fit. */
export function addSnack(a: AdventureProgress, key: string): boolean {
  if (!isSnack(key) || snackBagFull(a, key)) return false;
  a.snackBag = { ...snackBag(a), [key]: (snackBag(a)[key] ?? 0) + 1 };
  return true;
}

type Fed = { hunger: number; adventure: AdventureProgress };
export type EatResult<P> = { ok: true; progress: P; message: string } | { ok: false; message: string };

function take(a: AdventureProgress, key: string): AdventureProgress {
  const bag = { ...snackBag(a) };
  const left = (bag[key] ?? 0) - 1;
  if (left > 0) bag[key] = left;
  else delete bag[key];
  return { ...a, snackBag: bag };
}

/** Eat one from the bag: anywhere, riding or walking. */
export function eatSnack<P extends Fed>(p: P, key: string): EatResult<P> {
  const snack = findSnack(key);
  if (!snack || !((snackBag(p.adventure)[key] ?? 0) > 0)) return { ok: false, message: "That's not in your snack bag." };
  const hunger = Math.max(0, Math.min(HUNGER_HOURS, p.hunger) - snack.fills);
  return { ok: true, progress: { ...p, hunger, adventure: take(p.adventure, key) }, message: snack.yum };
}

/** Kid-safe pet tip: what a dog may not eat. */
export const DOG_CANDY_TIP = "Candy isn't good for dogs! Feed your dog dog food.";

/** Share one with your dog: jerky only. */
export function shareWithDog<P extends Fed>(p: P, key: string): EatResult<P> {
  const snack = findSnack(key);
  if (!snack || !((snackBag(p.adventure)[key] ?? 0) > 0)) return { ok: false, message: "That's not in your snack bag." };
  if (!p.adventure.dog.alive) return { ok: false, message: "You don't have a dog right now." };
  if (!snack.dogOk)
    return { ok: false, message: snack.kind === "candy" ? DOG_CANDY_TIP : "Dogs should only have the jerky. Feed your dog dog food." };
  const a = take(p.adventure, key);
  a.dog = { ...a.dog, hungerHours: Math.max(0, a.dog.hungerHours - DOG_JERKY_FILLS) };
  return { ok: true, progress: { ...p, adventure: a }, message: "Your dog gobbled up the jerky! \u{1F436}" };
}

/**
 * Old saves bought Bucky's food as plain inventory (it did nothing). It moves
 * into the snack bag, as much as fits.
 */
export function migrateSnacks(a: AdventureProgress): void {
  for (const key of Object.keys(a.inventory)) {
    if (!isSnack(key)) continue;
    const n = Math.max(0, Math.floor(a.inventory[key] ?? 0));
    delete a.inventory[key];
    for (let i = 0; i < n; i++) if (!addSnack(a, key)) break;
  }
}
