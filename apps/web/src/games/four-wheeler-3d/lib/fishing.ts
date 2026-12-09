import { FISH_TYPES } from "./constants";
export type FishType = (typeof FISH_TYPES)[number];

export const FISH = {
  little: { label: "Little", value: 1000, color: "#9ac0e0", size: 0.4 },
  middle: { label: "Middle", value: 10000, color: "#5fae7f", size: 0.62 },
  big: { label: "Big", value: 15000, color: "#caa050", size: 0.9 },
  huge: { label: "Huge", value: 30000, color: "#c8643c", size: 1.3 },
  rainbow: { label: "Rainbow", value: 1000000, color: "#ee75b5", size: 0.8 },
} as const;
const chances = (values: number[]) =>
  Object.fromEntries(FISH_TYPES.map((key, i) => [key, values[i]])) as Record<
    FishType,
    number
  >;
export type BaitInfo = {
  label: string;
  price: number;
  chances: Record<FishType, number>;
  emoji: string;
  blurb: string;
  /** Roughly what this really costs to order online. Shop price is this plus $200. */
  realPrice?: number;
};

/** The seven original baits from the flat game. Prices and odds never change. */
const CLASSIC_BAITS: Record<string, BaitInfo> = {
  cheap: {
    label: "Cheap bait",
    emoji: "🪣",
    blurb: "A bucket of whatever was left over. Little fish love it.",
    price: 100,
    chances: chances([0.9, 0.3, 0.15, 0.08, 0.03]),
  },
  bad: {
    label: "Bad bait",
    emoji: "🥴",
    blurb: "Kind of gross. Only the littlest fish will touch it.",
    price: 400,
    chances: chances([0.85, 0, 0, 0, 0]),
  },
  good: {
    label: "Good bait",
    emoji: "👍",
    blurb: "Solid all-around bait for any size of fish.",
    price: 1000,
    chances: chances([0.72, 0.62, 0.42, 0.22, 0.05]),
  },
  mediocre: {
    label: "Mediocre bait",
    emoji: "😐",
    blurb: "Middle-of-the-road bait that middle fish can't resist.",
    price: 4000,
    chances: chances([0.5, 0.72, 0.64, 0.34, 0.06]),
  },
  pro: {
    label: "Pro bait",
    emoji: "🏅",
    blurb: "What the pros use. Great odds on the big ones.",
    price: 10000,
    chances: chances([0.72, 0.74, 0.68, 0.54, 0.1]),
  },
  ace: {
    label: "Ace bait",
    emoji: "🃏",
    blurb: "Every fish in the lake likes it exactly the same.",
    price: 20000,
    chances: chances([0.46, 0.46, 0.46, 0.46, 0.16]),
  },
  rainbow: {
    label: "Rainbow bait",
    emoji: "🌈",
    blurb: "Magic bait. Two catches only, but almost nothing gets away.",
    price: 100000,
    chances: chances([0.98, 0.98, 0.98, 0.98, 0.98]),
  },
};

/**
 * Real tackle you can actually order online. Shop price is the real price
 * plus $200, because that is how the boss wanted it.
 */
/**
 * Odds tiers for the real tackle. Every one of these stays under the $4,000
 * Mediocre bait on big, huge and rainbow fish, so the classic expensive baits
 * are still the ones worth saving up for.
 */
const PANFISH = [0.9, 0.34, 0.1, 0.03, 0.01];
const LIVE_SMALL = [0.88, 0.4, 0.14, 0.05, 0.01];
const LIVE_MED = [0.82, 0.52, 0.22, 0.08, 0.02];
const SOFT = [0.68, 0.6, 0.32, 0.12, 0.02];
const MID = [0.58, 0.64, 0.42, 0.18, 0.03];
const BIG = [0.46, 0.58, 0.52, 0.24, 0.04];
const TROPHY = [0.38, 0.5, 0.6, 0.3, 0.05];

/** [id, label, emoji, blurb, real online price, odds] */
const TACKLE: [string, string, string, string, number, number[]][] = [
  [
    "nightcrawlers",
    "Nightcrawlers",
    "🪱",
    "Big juicy worms. Fish eat them all day long.",
    5,
    LIVE_MED,
  ],
  [
    "red-wigglers",
    "Red Wigglers",
    "🪱",
    "Wiggly little worms that panfish go crazy for.",
    6,
    PANFISH,
  ],
  [
    "wax-worms",
    "Wax Worms",
    "🐛",
    "Tiny, chewy and sweet. Perfect for small bites.",
    6,
    PANFISH,
  ],
  [
    "mealworms",
    "Mealworms",
    "🐛",
    "Crunchy snacks that stay on the hook great.",
    5,
    PANFISH,
  ],
  [
    "crickets",
    "Crickets",
    "🦗",
    "Hoppers that bluegill chase the second they splash.",
    5,
    PANFISH,
  ],
  [
    "grasshoppers",
    "Grasshoppers",
    "🦗",
    "Catch one in the grass and toss it in the water.",
    4,
    PANFISH,
  ],
  [
    "minnows",
    "Live Minnows",
    "🐟",
    "Little swimmers. Bigger fish chase them down.",
    6,
    LIVE_MED,
  ],
  [
    "shiners",
    "Golden Shiners",
    "🐠",
    "Big shiny baitfish that hungry monsters hunt.",
    9,
    BIG,
  ],
  [
    "leeches",
    "Leeches",
    "🪱",
    "Squiggly and slimy. Walleye think they're candy.",
    8,
    LIVE_MED,
  ],
  [
    "crawfish",
    "Live Crawfish",
    "🦞",
    "Tiny lake lobsters. Big bass love a crawfish dinner.",
    10,
    BIG,
  ],
  [
    "chicken-livers",
    "Chicken Livers",
    "🍗",
    "Super stinky. Catfish smell it from way off.",
    4,
    LIVE_MED,
  ],
  [
    "cut-bait",
    "Cut Bait",
    "🔪",
    "Chunks of fish. Smelly, messy and it works.",
    5,
    LIVE_MED,
  ],
  [
    "stink-bait",
    "Catfish Stink Bait",
    "🧪",
    "The smelliest goo in the tackle box. Hold your nose!",
    6,
    LIVE_MED,
  ],
  [
    "corn-kernels",
    "Can of Corn",
    "🌽",
    "Plain sweet corn. Carp and trout gobble it up.",
    2,
    PANFISH,
  ],
  [
    "dough-balls",
    "Dough Balls",
    "🥟",
    "Squishy bread dough rolled onto the hook.",
    3,
    PANFISH,
  ],
  [
    "bread-balls",
    "Bread Balls",
    "🍞",
    "Pinch off some bread and go fishing. Easy!",
    2,
    PANFISH,
  ],
  [
    "marshmallows",
    "Mini Marshmallows",
    "🍬",
    "They float, they're pink, and trout bite them.",
    2,
    LIVE_SMALL,
  ],
  [
    "hot-dog-chunks",
    "Hot Dog Chunks",
    "🌭",
    "Yes, really. Catfish think hot dogs are great.",
    4,
    LIVE_SMALL,
  ],
  [
    "salmon-eggs",
    "Salmon Eggs",
    "🔴",
    "Little red eggs in a jar. Trout can't say no.",
    4,
    LIVE_SMALL,
  ],
  [
    "powerbait-dough",
    "PowerBait Trout Dough",
    "🫙",
    "Bright squishy dough made for stocked trout.",
    5,
    LIVE_SMALL,
  ],
  [
    "gulp-minnow",
    "Berkley Gulp! Minnow",
    "🐟",
    "Fake minnow that smells real. Stays on forever.",
    8,
    SOFT,
  ],
  [
    "zoom-trick-worm",
    "Zoom Trick Worm",
    "🪱",
    "Skinny plastic worm that dances in the water.",
    5,
    SOFT,
  ],
  [
    "senko-worm",
    "Senko-Style Stick Worm",
    "🪱",
    "It just wiggles and sinks, and bass smash it.",
    8,
    SOFT,
  ],
  [
    "ned-rig",
    "Ned Rig",
    "🫘",
    "A stubby little worm on a tiny head. Never fails.",
    6,
    SOFT,
  ],
  [
    "texas-rig-worm",
    "Texas Rig Worm",
    "🪱",
    "Worm with a sinker so it slides through weeds.",
    7,
    SOFT,
  ],
  [
    "drop-shot-worm",
    "Drop Shot Worm",
    "🎣",
    "Hangs above the weight and shivers in place.",
    6,
    SOFT,
  ],
  [
    "curly-tail-grub",
    "Curly Tail Grub",
    "🌀",
    "The curly tail spins like crazy when you reel.",
    4,
    SOFT,
  ],
  [
    "crappie-tube-jig",
    "Crappie Tube Jig",
    "🎏",
    "A tiny squid-looking jig crappie can't resist.",
    4,
    PANFISH,
  ],
  [
    "marabou-jig",
    "Marabou Jig",
    "🪶",
    "Fluffy feathers that breathe underwater.",
    3,
    PANFISH,
  ],
  [
    "football-jig",
    "Football Jig",
    "🏈",
    "Heavy jig that crawls along the rocky bottom.",
    6,
    BIG,
  ],
  [
    "swim-jig",
    "Swim Jig",
    "🏊",
    "Swims through the weeds looking like a snack.",
    6,
    MID,
  ],
  [
    "chatterbait",
    "Bladed Jig (Chatterbait)",
    "📳",
    "The blade buzzes so hard you can feel it.",
    9,
    BIG,
  ],
  [
    "hollow-frog",
    "Hollow-Body Frog",
    "🐸",
    "Hops across lily pads until a bass explodes on it.",
    9,
    TROPHY,
  ],
  [
    "buzzbait",
    "Buzzbait",
    "🚁",
    "Skitters on top making a racket. So fun.",
    8,
    BIG,
  ],
  [
    "booyah-spinnerbait",
    "Booyah Spinnerbait",
    "✨",
    "Spinning blades flash like a school of minnows.",
    7,
    MID,
  ],
  [
    "mepps-aglia",
    "Mepps Aglia Spinner",
    "🌟",
    "Classic spinner. Cast it, reel it, catch fish.",
    7,
    MID,
  ],
  [
    "panther-martin",
    "Panther Martin Spinner",
    "🐆",
    "Spins the second it hits the water.",
    6,
    MID,
  ],
  [
    "rooster-tail",
    "Rooster Tail Spinner",
    "🐓",
    "Feathery tail plus a flashing blade. Trout magnet.",
    5,
    MID,
  ],
  [
    "johnson-silver-minnow",
    "Johnson Silver Minnow Spoon",
    "🥄",
    "A shiny spoon that wobbles through the salad.",
    7,
    MID,
  ],
  [
    "daredevle-spoon",
    "Daredevle Spoon",
    "😈",
    "Red-and-white stripes that pike chase forever.",
    7,
    BIG,
  ],
  [
    "kastmaster",
    "Kastmaster Spoon",
    "🚀",
    "Heavy little spoon you can cast a mile.",
    7,
    MID,
  ],
  [
    "rapala-floater",
    "Rapala Original Floater",
    "🪵",
    "The famous balsa minnow. It just looks alive.",
    9,
    MID,
  ],
  [
    "rapala-shad-rap",
    "Rapala Shad Rap",
    "🐡",
    "Dives down deep and wiggles like a scared shad.",
    10,
    BIG,
  ],
  [
    "square-bill",
    "Strike King KVD Square Bill",
    "⬜",
    "Bangs off rocks and stumps to make bass mad.",
    8,
    MID,
  ],
  [
    "rat-l-trap",
    "Rat-L-Trap Lipless Crank",
    "🔔",
    "Full of rattles. Fish hear it coming.",
    7,
    MID,
  ],
  [
    "deep-crankbait",
    "Deep-Diving Crankbait",
    "⬇️",
    "Goes way down where the big ones hide.",
    10,
    BIG,
  ],
  [
    "jerkbait",
    "Suspending Jerkbait",
    "↔️",
    "Twitch, twitch, pause. That pause gets them.",
    12,
    BIG,
  ],
  [
    "zara-spook",
    "Heddon Zara Spook",
    "👻",
    "Walks side to side on top of the water.",
    9,
    BIG,
  ],
  [
    "pop-r",
    "Rebel Pop-R Popper",
    "💦",
    "Goes bloop! and fish come up to see what happened.",
    8,
    MID,
  ],
  [
    "jitterbug",
    "Jitterbug",
    "🌙",
    "Gurgles across the top at night. Spooky fun.",
    9,
    BIG,
  ],
  [
    "whopper-plopper",
    "Whopper Plopper",
    "🌀",
    "The tail plops like crazy. Huge fish hate it.",
    18,
    TROPHY,
  ],
  [
    "swimbait",
    "Big Swimbait",
    "🐋",
    "A giant rubber fish for giant hungry fish.",
    15,
    TROPHY,
  ],
  [
    "umbrella-rig",
    "Umbrella Rig",
    "☂️",
    "Five little baits at once, like a whole school.",
    20,
    TROPHY,
  ],
];

/** Real rods. Every rod you own casts one more line at a time. */
export type RodInfo = {
  id: string;
  label: string;
  emoji: string;
  blurb: string;
  realPrice: number;
  price: number;
};
const rod = (
  id: string,
  label: string,
  emoji: string,
  blurb: string,
  realPrice: number,
): RodInfo => ({
  id,
  label,
  emoji,
  blurb,
  realPrice,
  price: Math.round(realPrice) + 200,
});
export const RODS: readonly RodInfo[] = [
  rod(
    "rod-kids",
    "Kids' Spincast Combo",
    "🧒",
    "Push the button, let go, and cast. Super easy.",
    25,
  ),
  rod(
    "rod-zebco33",
    "Zebco 33 Combo",
    "🎣",
    "The classic closed-face reel almost everybody starts on.",
    45,
  ),
  rod(
    "rod-uglystik",
    "Ugly Stik GX2 Combo",
    "💪",
    "Nearly unbreakable. Bend it like crazy, it's fine.",
    60,
  ),
  rod(
    "rod-baitcaster",
    "Baitcasting Combo",
    "🎯",
    "Trickier to cast, but it winches the big ones in.",
    90,
  ),
  rod(
    "rod-fly",
    "Fly Rod Combo",
    "🪶",
    "Whip the line back and forth and land it soft.",
    110,
  ),
];
/** The starter rod plus every real rod. Each one in your bag = one more line. */
export const ROD_KEYS: readonly string[] = ["rod", ...RODS.map((r) => r.id)];
export function countRods(inventory: Record<string, number>): number {
  return ROD_KEYS.reduce(
    (total, key) => total + Math.max(0, Math.floor(inventory[key] ?? 0)),
    0,
  );
}

export const BAITS: Record<string, BaitInfo> = {
  ...CLASSIC_BAITS,
  ...Object.fromEntries(
    TACKLE.map(([id, label, emoji, blurb, realPrice, odds]) => [
      id,
      {
        label,
        emoji,
        blurb,
        realPrice,
        price: Math.round(realPrice) + 200,
        chances: chances(odds),
      },
    ]),
  ),
};
/** Cheapest first, so the shop and the bait guide read the same way. */
export const BAIT_LIST: readonly (BaitInfo & { id: string })[] = Object.entries(
  BAITS,
)
  .map(([id, bait]) => ({ id, ...bait }))
  .sort((a, b) => a.price - b.price || a.label.localeCompare(b.label));
/**
 * The six classic baits work exactly like the original flat game: buy one and
 * it never runs out. Rainbow bait still gets two catches per jar. Everything
 * else is real tackle, so a catch uses one of it up.
 */
export const ENDLESS_BAITS: readonly string[] = [
  "cheap",
  "bad",
  "good",
  "mediocre",
  "pro",
  "ace",
];
export const RAINBOW_BAIT_USES = 2;
export function isEndlessBait(id: string): boolean {
  return ENDLESS_BAITS.includes(id);
}
/** Everything the bait helpers need: what is in the bag and what is on the hook. */
export type BaitBag = {
  inventory: Record<string, number>;
  activeBait: string | null;
  rainbowBaitUses: number;
};
/** How many more catches this bait is good for. Infinity means it never runs out. */
export function baitStock(id: string, bag: BaitBag): number {
  if (!BAITS[id]) return 0;
  if (isEndlessBait(id)) {
    // Older saves bought a classic bait before bait went into the bag, so a
    // bait already on the hook still counts as owned.
    const owned = (bag.inventory[id] ?? 0) > 0 || bag.activeBait === id;
    return owned ? Infinity : 0;
  }
  if (id === "rainbow") return Math.max(0, Math.floor(bag.rainbowBaitUses));
  return Math.max(0, Math.floor(bag.inventory[id] ?? 0));
}
export function ownsBait(id: string, bag: BaitBag): boolean {
  return baitStock(id, bag) > 0;
}
/** Every bait in the bag, priciest first, because pricier bait fishes better. */
export function ownedBaits(
  bag: BaitBag,
): (BaitInfo & { id: string; stock: number })[] {
  return BAIT_LIST.filter((b) => ownsBait(b.id, bag))
    .map((b) => ({ ...b, stock: baitStock(b.id, bag) }))
    .sort((a, b) => b.price - a.price);
}
/** The best bait a kid already owns, so casting never wastes a trip. */
export function bestOwnedBait(bag: BaitBag): string | null {
  return ownedBaits(bag)[0]?.id ?? null;
}
/** Spend one bait per fish landed. Classic baits are untouched, like the old game. */
export function spendBait(
  bag: BaitBag,
  catches: number,
): BaitBag & { ranOut: boolean } {
  const id = bag.activeBait;
  const used = Math.max(0, Math.floor(catches));
  if (!id || !used || !BAITS[id] || isEndlessBait(id))
    return { ...bag, ranOut: false };
  if (id === "rainbow") {
    const rainbowBaitUses = Math.max(0, bag.rainbowBaitUses - used);
    return {
      inventory: bag.inventory,
      activeBait: rainbowBaitUses ? id : null,
      rainbowBaitUses,
      ranOut: !rainbowBaitUses,
    };
  }
  const left = Math.max(0, Math.floor(bag.inventory[id] ?? 0) - used);
  return {
    inventory: { ...bag.inventory, [id]: left },
    activeBait: left ? id : null,
    rainbowBaitUses: bag.rainbowBaitUses,
    ranOut: !left,
  };
}
/** Kid-friendly "how much is left" text for the fishing kit and the store. */
export function baitStockLabel(stock: number): string {
  if (stock === Infinity) return "never runs out";
  if (stock <= 0) return "none left";
  return `${stock} ${stock === 1 ? "catch" : "catches"} left`;
}
export const BASE_CHANCE = chances([0.55, 0.45, 0.35, 0.25, 0.12]);
export type LakeFish = {
  id: number;
  type: FishType;
  x: number;
  z: number;
  heading: number;
  speed: number;
  alive: boolean;
  respawnIn: number;
};
export type FishingSession = {
  phase: "idle" | "casting" | "bite" | "reeling" | "caught" | "escaped";
  fishId: string | null;
  species: FishType | null;
  wait: number;
  rainbowCelebration: number;
  tension: number;
  reelProgress: number;
  reeling: boolean;
  message: string;
};
export function createFishingSession(): FishingSession {
  return {
    rainbowCelebration: 0,
    phase: "idle",
    fishId: null,
    species: null,
    wait: 0,
    tension: 0.25,
    reelProgress: 0,
    reeling: false,
    message: "Cast near a school of fish.",
  };
}
export function createLakeFish(random = Math.random): LakeFish[] {
  const fish: LakeFish[] = [];
  for (let i = 0; i < 902; i++) {
    const heading = random() * Math.PI * 2;
    const radius = i >= 900 ? random() * 11 : random() * 355;
    const roll = random();
    const type =
      i >= 900
        ? "rainbow"
        : roll < 0.55
          ? "little"
          : roll < 0.8
            ? "middle"
            : roll < 0.93
              ? "big"
              : "huge";
    fish.push({
      id: i,
      type,
      x: Math.sin(heading) * radius,
      z: Math.cos(heading) * radius,
      heading,
      speed: 0.6 + random() * 0.7,
      alive: true,
      respawnIn: 0,
    });
  }
  return fish;
}
export function advanceFish(fish: LakeFish[], dt: number): void {
  for (const f of fish) {
    if (!f.alive) {
      f.respawnIn -= dt;
      if (f.respawnIn <= 0) {
        f.alive = true;
        if (f.type === "rainbow") {
          f.x = 0;
          f.z = 0;
        }
      }
      continue;
    }
    f.heading += Math.sin(f.id * 2.1 + f.x * 0.05) * 0.18 * dt;
    const x = f.x + Math.sin(f.heading) * f.speed * dt;
    const z = f.z + Math.cos(f.heading) * f.speed * dt;
    if (Math.hypot(x, z) > 357) f.heading += Math.PI;
    else {
      f.x = x;
      f.z = z;
    }
  }
}
export function nearbyFish(
  fish: LakeFish[],
  x: number,
  z: number,
  radius: number,
  limit: number,
): LakeFish[] {
  return fish
    .filter((f) => f.alive && Math.hypot(f.x - x, f.z - z) <= radius)
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
    .slice(0, limit);
}
/** The original per-species odds, including bad bait's zero chance for larger fish. */
export function biteChance(species: FishType, bait: string | null): number {
  return (bait && BAITS[bait] ? BAITS[bait].chances : BASE_CHANCE)[species];
}
export function catchLakeFish(fish: LakeFish): void {
  if (fish.type === "rainbow") {
    fish.alive = true;
    fish.respawnIn = 0;
    fish.x = 0;
    fish.z = 0;
  } else {
    fish.alive = false;
    fish.respawnIn = 90;
  }
}
export function rollCastTargets(
  population: LakeFish[],
  x: number,
  z: number,
  rods: number,
  bait: string | null,
  rainbowUses: number,
  random = Math.random,
): LakeFish[] {
  const targets = nearbyFish(
    population,
    x,
    z,
    360 / 18,
    Math.max(0, Math.floor(rods)),
  );
  const hooked: LakeFish[] = [];
  let uses = rainbowUses;
  for (const fish of targets) {
    const active = bait === "rainbow" && uses <= 0 ? null : bait;
    if (random() < biteChance(fish.type, active)) {
      hooked.push(fish);
      if (active === "rainbow") uses--;
    }
  }
  return hooked;
}
export function netFish(
  population: LakeFish[],
  x: number,
  z: number,
): LakeFish[] {
  const caught = nearbyFish(population, x, z, 480 / 18, population.length)
    .filter((f) => f.type !== "rainbow")
    .slice(0, 16);
  caught.forEach(catchLakeFish);
  return caught;
}
/** Pull in short bursts. Releasing cools the line while the fish gives back a little distance. */
export function advanceReel(session: FishingSession, dt: number): void {
  if (session.phase !== "bite" && session.phase !== "reeling") return;
  const difficulty = session.species ? FISH_TYPES.indexOf(session.species) : 0;
  session.wait += dt;
  if (session.phase === "bite" && !session.reeling) {
    if (session.wait > 5) {
      session.phase = "escaped";
      session.message = "The fish slipped away. Cast again.";
    }
    return;
  }
  session.phase = "reeling";
  session.tension = Math.max(
    0.05,
    Math.min(
      1.05,
      session.tension +
        (session.reeling ? 0.22 + difficulty * 0.025 : -0.48) * dt,
    ),
  );
  session.reelProgress = Math.max(
    0,
    Math.min(
      1,
      session.reelProgress +
        (session.reeling ? 0.2 - difficulty * 0.015 : -0.025) * dt,
    ),
  );
  if (session.tension >= 1) {
    session.phase = "escaped";
    session.message = "The line snapped. Release sooner next time.";
  } else if (session.reelProgress >= 1) {
    session.phase = "caught";
    session.message = "Fish landed!";
  }
}
export function fishSaleValue(counts: Record<string, number>): number {
  return FISH_TYPES.filter((t) => t !== "rainbow").reduce(
    (sum, t) => sum + Math.max(0, counts[t] ?? 0) * FISH[t].value,
    0,
  );
}
/** How many fish are waiting in the bag. Rainbows pay on landing, so they never sit in it. */
export function fishBagCount(counts: Record<string, number>): number {
  return FISH_TYPES.filter((t) => t !== "rainbow").reduce(
    (sum, t) => sum + Math.max(0, Math.floor(counts[t] ?? 0)),
    0,
  );
}
/**
 * Empty the fish bag. One helper for every Sell button (the HUD, the fishing
 * kit, the county sell box) so the same fish can never be paid for twice.
 */
export function sellFishBag(counts: Record<string, number>): {
  value: number;
  fish: number;
  counts: Record<string, number>;
} {
  const emptied = { ...counts };
  for (const type of FISH_TYPES) if (type !== "rainbow") emptied[type] = 0;
  return {
    value: fishSaleValue(counts),
    fish: fishBagCount(counts),
    counts: emptied,
  };
}
