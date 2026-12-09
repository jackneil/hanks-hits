/**
 * What Mudfest Row sells: Muddy's mud souvenirs and the rides at Mudfest Mud
 * Trucks. Plain data so the catalog (lib/catalog.ts) and tests read one list.
 */

/** Tires that count as mud tires: Hank wants every ride at Mudfest on them. */
export const MUD_TREADS = ["tires-mud", "tires-paddle"] as const;

/** The lifted mud truck up on the lift inside the Mudfest Mud Shop. */
export const MUD_SHOP_LIFT_TRUCK = {
  type: "truck",
  parts: ["size-44", "lift-12", "tires-mud", "snorkel", "light-bar", "mud-flaps"],
} as const;

/** Muddy's souvenir shelf: key, label, price, emoji, blurb. */
export const MUDDYS_GOODS: readonly [string, string, number, string, string][] = [
  ["muddy-plush", "Muddy Plush", 25, "\u{1F9F8}", "A squishy Muddy the mud monster with googly eyes. Hug it, it won't get you dirty!"],
  ["muddy-shirt", "Muddy's T-Shirt", 18, "\u{1F455}", "Orange shirt with Muddy on the front and fake mud splats on the back."],
  ["mudfest-hat", "Mudfest Cap", 15, "\u{1F9E2}", "A brown trucker cap that says MUDFEST. Looks even better muddy."],
  ["mud-boots", "Mud Boots", 30, "\u{1F97E}", "Tall rubber boots for stomping through the bog."],
  ["mud-goggles", "Mud Goggles", 12, "\u{1F97D}", "Keep the flying mud out of your eyes on the trails."],
  ["mud-pie", "Chocolate Mud Pie", 6, "\u{1F967}", "Looks like real mud, tastes like chocolate pudding pie."],
  ["dirt-cup", "Dirt Cup with Gummy Worms", 4, "\u{1F41B}", "Cookie crumb dirt, chocolate pudding mud and wiggly gummy worms."],
  ["mudfest-sticker", "Mudfest Sticker Pack", 5, "\u{1F3F7}", "Muddy, a monster truck and the Mudfest hill for your helmet."],
  ["tire-keychain", "Mud Tire Keychain", 8, "\u{1F6DE}", "A tiny rubber mud tire that really spins."],
  ["recovery-strap", "Recovery Strap", 35, "\u{1FA62}", "A thick tow strap for pulling a buddy out of the bog."],
];

/**
 * Mudfest Mud Trucks: key, ride type, label, price, parts, paint, emoji,
 * blurb. Every ride here rolls on mud or paddle tires (Hank: "for the
 * Mudfest, make sure that every single car has mud wheels"), and they come
 * fitted when you buy it. A built ride comes with its Mud Shop parts already bolted on; its
 * price is the plain ride plus $1,000 a part, plus a little for the build.
 */
export const MUD_TRUCKS: readonly [
  key: string,
  rideType: string,
  label: string,
  price: number,
  parts: readonly string[],
  color: string,
  emoji: string,
  blurb: string,
][] = [
  ["monster", "monster", "Monster Truck", 40000, ["tires-mud"], "#d9361f", "\u{1F6FB}", "The king of the mud. Giant tires, giant shocks, and the only ride that drives right up the Mudfest hill."],
  ["mud-bogger", "truck", "Mud Bogger on 44s", 29000, ["size-44", "lift-6", "tires-mud", "lockers", "snorkel", "mud-flaps"], "#2f6fb0", "\u{1F6FB}", "A lifted pickup on 44-inch mud tires with lockers and a snorkel. Built for the bog."],
  ["mega-mud-truck", "truck", "Mega Mud Truck", 35000, ["size-66", "lift-monster", "tires-paddle", "lockers", "portal-axles", "low-gears", "snorkel", "skid-plate", "light-bar"], "#3a7a3a", "\u{1F69C}", "Tractor tires taller than you, monster shocks and portal axles. Almost a monster truck!"],
  ["swamp-buggy", "utv", "Swamp Buggy", 28000, ["size-40", "lift-9", "tires-paddle", "snorkel", "lockers", "skid-plate"], "#6b7a3a", "\u{1F40A}", "A tall paddle-tire buggy that floats over swamp mud like a boat."],
  ["mud-sxs", "utv", "Mud Side-by-Side", 26000, ["size-35", "lift-4", "tires-mud", "winch", "light-bar", "mud-flaps"], "#e8892b", "\u{1F3CE}", "A side-by-side on 35s with a winch and a light bar for night mudding."],
  ["mud-quad", "atv", "Mud-Spec Quad", 25000, ["size-33", "lift-2", "tires-mud", "snorkel", "winch"], "#7a4b2a", "\u{1F3CD}", "A four-wheeler with a snorkel and mud tires. Small, quick and hard to stop."],
];
