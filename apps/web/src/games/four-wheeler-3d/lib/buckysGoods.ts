/**
 * What Bucky's sells that the Anything Store does not: the travel-center
 * goods a big Texas road-trip stop is famous for. Prices are real-life
 * prices, rounded to whole dollars.
 *
 * Gas and electricity are NOT here on purpose. You only get those at the
 * pumps and chargers out front (lib/fuel.ts), never from a shelf or a phone.
 *
 * key, label, price, emoji, blurb. Pure data so the catalog and tests share it.
 * The food, candy and drinks you can eat are in lib/snacks.ts (the snack bag).
 */
export const BUCKYS_GOODS: readonly [string, string, number, string, string][] = [
  ["buckys-sauce", "Bucky's BBQ Sauce", 7, "\u{1F96B}", "A bottle of sweet and smoky barbecue sauce."],
  ["buckys-plush", "Bucky Beaver Plush", 25, "\u{1F9AB}", "A huge soft beaver to hug. Bucky's mascot!"],
  ["buckys-tshirt", "Bucky's T-Shirt", 20, "\u{1F455}", "A bright yellow shirt with Bucky the beaver on it."],
  ["buckys-cap", "Bucky's Cap", 18, "\u{1F9E2}", "A trucker hat with the Bucky's beaver patch."],
  ["buckys-mug", "Bucky's Travel Mug", 15, "☕", "Keeps your hot cocoa hot on a long road trip."],
  ["buckys-cooler", "Big Bucky's Cooler", 60, "\u{1F9CA}", "Holds 45 cans and lots of ice for a day on the lake."],
  ["buckys-chair", "Bucky's Camp Chair", 30, "\u{1FA91}", "A folding chair with a cup holder, for the campfire."],
];

/** Things only the pumps and chargers sell. Never a shop or phone offer. */
export const PUMP_ONLY = ["gas", "gasoline", "diesel", "fuel", "electricity", "charge", "kwh"] as const;

/** Extra shelves at Hunty's (the army base station): the base PX (post exchange) stuff. */
export const PX_GOODS: readonly [string, string, number, string, string][] = [
  ["px-mre", "MRE Meal Pack", 12, "\u{1F371}", "A whole army meal in one tough bag. It even heats itself up!"],
  ["px-canteen", "Army Canteen", 15, "\u{1F6B0}", "A green metal canteen with a cup that fits on the bottom."],
  ["px-camo-hat", "Camo Boonie Hat", 20, "\u{1F452}", "A floppy camo hat that keeps the sun off on patrol."],
  ["px-camo-shirt", "Camo T-Shirt", 18, "\u{1F455}", "Woodland camo, so you blend right in at the base."],
  ["px-dogtags", "Dog Tags with Your Name", 10, "\u{1F3F7}", "Two shiny tags on a chain, stamped with your first name."],
  ["px-flashlight", "Army Flashlight", 14, "\u{1F526}", "The bent kind with a red lens for night missions."],
  ["px-compass", "Army Compass", 22, "\u{1F9ED}", "A tough flip-open compass so you never get lost."],
  ["px-beaver", "Camo Bucky Plush", 25, "\u{1F9AB}", "Bucky the beaver in his camo uniform and helmet."],
];
