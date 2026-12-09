/**
 * Picking things up: what everything weighs, how slow it makes you walk, how
 * far you can budge something far too heavy, and which button does what.
 *
 * Hank's words: "If it gets really heavy, and if it's something that would be
 * heavy in real life, you should walk really slow. If you try to pick up the
 * truck, you should only be able to pick it up a teensy little bit off the
 * ground."
 *
 * Everything here is pure, so the tests read the same numbers the game uses.
 */

import { findCrop } from "./crops";

// ---------------------------------------------------------------------------
// WHAT THINGS WEIGH (real-life values, kilograms)
// ---------------------------------------------------------------------------

/** Every loose thing you can carry around the world. */
export type CarryKind =
  | "seedBag"
  | "cornBag"
  | "feedBag"
  | "smallBox"
  | "bigBox"
  | "crate"
  | "squareBale"
  | "firewood"
  | "log"
  | "dogBall"
  | "ropeToy"
  | "bucket";

export type CarrySpec = {
  /** What the button and hints call it. */
  name: string;
  emoji: string;
  /** Real-life weight in kilograms. */
  kg: number;
  /** Box size in meters: width, height, depth. */
  size: [number, number, number];
  /** Main color, then a trim color. */
  color: string;
  trim: string;
  /** How it is drawn. */
  shape: "bag" | "box" | "bale" | "log" | "ball" | "rope" | "bucket";
};

/** The one weight table. Real-life values, rounded. */
export const CARRY_ITEMS: Record<CarryKind, CarrySpec> = {
  // A 50 lb bag of grass seed.
  seedBag: { name: "Seed bag", emoji: "🌱", kg: 23, size: [0.68, 0.16, 0.45], color: "#e9e2c8", trim: "#4f8a3a", shape: "bag" },
  // A 40 lb bag of shelled deer corn.
  cornBag: { name: "Corn bag", emoji: "🌽", kg: 18, size: [0.62, 0.15, 0.42], color: "#d9b25a", trim: "#7a4b23", shape: "bag" },
  // A 50 lb sack of animal feed.
  feedBag: { name: "Feed bag", emoji: "🐴", kg: 22, size: [0.68, 0.16, 0.45], color: "#c9d6e4", trim: "#2f5d8a", shape: "bag" },
  smallBox: { name: "Small box", emoji: "📦", kg: 5, size: [0.36, 0.28, 0.3], color: "#b98a55", trim: "#8a6236", shape: "box" },
  bigBox: { name: "Big box", emoji: "📦", kg: 15, size: [0.6, 0.45, 0.45], color: "#c29461", trim: "#8a6236", shape: "box" },
  crate: { name: "Wood crate", emoji: "🧰", kg: 12, size: [0.55, 0.38, 0.4], color: "#a8784a", trim: "#6e4b2a", shape: "box" },
  // A small square bale. Round bales (about 300 kg) are far too heavy.
  squareBale: { name: "Hay bale", emoji: "🌾", kg: 27, size: [0.9, 0.36, 0.46], color: "#d8bf73", trim: "#a98d42", shape: "bale" },
  firewood: { name: "Firewood", emoji: "🪵", kg: 6, size: [0.5, 0.14, 0.14], color: "#7a5434", trim: "#d9b98a", shape: "log" },
  // A cut log about 1.2 m long.
  log: { name: "Log", emoji: "🪵", kg: 55, size: [1.2, 0.26, 0.26], color: "#6e4b2e", trim: "#d6b37e", shape: "log" },
  dogBall: { name: "Dog ball", emoji: "🎾", kg: 0.06, size: [0.07, 0.07, 0.07], color: "#d5e83c", trim: "#ffffff", shape: "ball" },
  ropeToy: { name: "Rope toy", emoji: "🪢", kg: 0.3, size: [0.32, 0.07, 0.07], color: "#d1453b", trim: "#f1e6d0", shape: "rope" },
  bucket: { name: "Bucket", emoji: "🪣", kg: 1.2, size: [0.3, 0.34, 0.3], color: "#d8792b", trim: "#9a9a92", shape: "bucket" },
};

/** One log from the lumber yard, in your arms (lib/lumber.ts counts them). */
export const LUMBER_LOG_KG = 70;

/** Fallback weights for big things that are not in the fleet table. */
export const HEAVY_THINGS = {
  roundBale: 300,
} as const;

// ---------------------------------------------------------------------------
// HOW HEAVY IS HEAVY
// ---------------------------------------------------------------------------

export type WeightClass = "light" | "medium" | "heavy" | "tooHeavy";

/** Light under 5 kg, medium to 30, heavy to 150, beyond that you cannot carry it. */
export const LIGHT_LIMIT = 5;
export const MEDIUM_LIMIT = 30;
export const CARRY_LIMIT = 150;

export function weightClass(kg: number): WeightClass {
  if (!(kg >= 0)) return "light";
  if (kg < LIGHT_LIMIT) return "light";
  if (kg < MEDIUM_LIMIT) return "medium";
  if (kg <= CARRY_LIMIT) return "heavy";
  return "tooHeavy";
}

/**
 * How fast you walk carrying this much, as a share of your normal pace.
 *
 *   light   1.0     (a ball, a box of nails)
 *   medium  0.85 down to 0.65 (a seed bag)
 *   heavy   0.5 down to 0.25 (a log: really slow)
 *
 * Over the carry limit you are not carrying it at all, so it stays 1. The
 * pile of lumber-yard logs (up to four) is capped at the slowest heavy pace
 * instead of stopping you dead.
 */
export function carrySpeedFactor(kg: number): number {
  if (!(kg > 0)) return 1;
  if (kg < LIGHT_LIMIT) return 1;
  if (kg < MEDIUM_LIMIT) {
    const t = (kg - LIGHT_LIMIT) / (MEDIUM_LIMIT - LIGHT_LIMIT);
    return 0.85 - t * 0.2;
  }
  const t = Math.min(1, (kg - MEDIUM_LIMIT) / (CARRY_LIMIT - MEDIUM_LIMIT));
  return 0.5 - t * 0.25;
}

/**
 * How far the near end of something too heavy comes up when you strain, in
 * meters. A four-wheeler (about 320 kg) comes up about 4 cm, a pickup (about
 * 2,600 kg) about 1.4 cm, and nothing ever more than 5 cm or less than 1 cm.
 */
export function liftHeightFor(kg: number): number {
  if (!(kg > 0)) return 0.05;
  return Math.max(0.01, Math.min(0.05, 0.04 * Math.sqrt(320 / kg)));
}

/** How long one big strain lasts, in seconds: up, hold, back down. */
export const STRAIN_SECONDS = 1.8;

/**
 * The lift over the strain, 0 down to 1 fully up. Quick up, a shaky hold,
 * then it drops back down. Never above 1, so nothing can be launched.
 */
export function strainCurve(t: number): number {
  if (!(t > 0) || t >= STRAIN_SECONDS) return 0;
  const up = 0.35,
    down = STRAIN_SECONDS - 0.3;
  if (t < up) return t / up;
  if (t < down) return 1 - 0.08 * (0.5 + 0.5 * Math.sin(t * 40));
  return Math.max(0, (STRAIN_SECONDS - t) / 0.3);
}

// ---------------------------------------------------------------------------
// WHAT THE CROSSHAIR IS ON
// ---------------------------------------------------------------------------

/** How far away you can reach something, from your chest, in meters. */
export const REACH = 4;

export type AimTarget =
  | { kind: "none" }
  | { kind: "grass"; x: number; z: number }
  | { kind: "item"; id: string; item: CarryKind }
  | { kind: "log"; logId: string }
  | {
      kind: "heavy";
      name: string;
      kg: number;
      /** Rapier body handle, to nudge it a teensy bit. */
      body: number;
      /** The fleet id when it is a ride, so a driven one is never moved. */
      vehicleId?: string;
    };

export const NO_TARGET: AimTarget = { kind: "none" };

/** What is in your arms. Lumber logs live in the save (inventory.logs). */
export type Carrying =
  | null
  | { kind: "item"; id: string; item: CarryKind }
  | { kind: "logs"; count: number };

/** Weight in your arms right now. */
export function carriedKg(carrying: Carrying): number {
  if (!carrying) return 0;
  if (carrying.kind === "item") return CARRY_ITEMS[carrying.item].kg;
  return carrying.count * LUMBER_LOG_KG;
}

/** A stable key for a target, so the HUD only redraws when it changes. */
export function targetKey(t: AimTarget): string {
  switch (t.kind) {
    case "none":
      return "none";
    case "grass":
      return "grass";
    case "item":
      return `item:${t.id}`;
    case "log":
      return `log:${t.logId}`;
    case "heavy":
      return `heavy:${t.body}`;
  }
}

/** True when the crosshair is on something it can do something with. */
export function targetUsable(t: AimTarget, carrying: Carrying): boolean {
  return contextAction(t, carrying) !== null;
}

export type ContextAction = {
  /** What happens: the B key and the button both run this. */
  action: "pickup" | "drop" | "lift" | "pullGrass";
  /** The key to show beside the words. */
  key: string;
  emoji: string;
  label: string;
};

/** The key that rips grass out of the ground (free on foot). */
export const GRASS_KEY = "F";

/**
 * The one bottom-middle button. Carrying anything always offers Drop, since
 * that is the only thing you can do with full arms.
 */
export function contextAction(
  t: AimTarget,
  carrying: Carrying,
): ContextAction | null {
  if (carrying) {
    const name =
      carrying.kind === "item"
        ? CARRY_ITEMS[carrying.item].name.toLowerCase()
        : carrying.count === 1
          ? "log"
          : "logs";
    return {
      action: "drop",
      key: "B",
      emoji: carrying.kind === "item" ? CARRY_ITEMS[carrying.item].emoji : "🪵",
      label: `Drop ${name}`,
    };
  }
  switch (t.kind) {
    case "grass":
      return {
        action: "pullGrass",
        key: GRASS_KEY,
        emoji: "🌱",
        label: "Rip grass out ground",
      };
    case "item":
      return {
        action: "pickup",
        key: "B",
        emoji: CARRY_ITEMS[t.item].emoji,
        label: `Pick up ${CARRY_ITEMS[t.item].name.toLowerCase()}`,
      };
    case "log":
      return { action: "pickup", key: "B", emoji: "🪵", label: "Pick up log" };
    case "heavy":
      return {
        action: "lift",
        key: "B",
        emoji: "💪",
        // Rides and round bales are far too heavy: you can only try.
        label: `Try to lift ${t.name}`,
      };
    default:
      return null;
  }
}

/**
 * What the B key does on foot. "pass" means B keeps its old job (dropping
 * deer corn while hunting), so nothing else ever loses its key.
 */
export function routeB(input: {
  mode: string;
  carrying: Carrying;
  target: AimTarget;
  blocked: boolean;
}): "pickup" | "drop" | "lift" | "pass" {
  if (input.mode !== "foot" || input.blocked) return "pass";
  if (input.carrying) return "drop";
  const action = contextAction(input.target, null);
  if (!action || action.key !== "B") return "pass";
  return action.action as "pickup" | "lift";
}

// ---------------------------------------------------------------------------
// BOUGHT THINGS LYING ON THE FARM
// ---------------------------------------------------------------------------
//
// Hank's rule: "You have to buy the stuff, and then you can pick it up."
// Nothing is free in the world. Every bag you buy is a real bag: it waits on
// the delivery pallet by the farmhouse until you carry it somewhere else.
// The inventory still says how many you own; the save only remembers the
// spots of the ones you set down away from the pallet (adventure.setDown).

/** One bought bag or box set down away from the pallet. */
export type SetDown = { key: string; x: number; z: number; heading: number };

/** A bought thing in the world: inventory key plus which one of them. */
export type LooseItem = {
  id: string;
  key: string;
  index: number;
  item: CarryKind;
  x: number;
  z: number;
  heading: number;
  /** Height of its bottom above the ground: the pallet deck, or 0. */
  lift: number;
  /** Waiting on the delivery pallet (not set down anywhere yet). */
  onPallet: boolean;
};

/** Inventory keys that are real things you can pick up, and what they are. */
export function boughtItemFor(
  key: string,
): { item: CarryKind; name: string } | null {
  if (key === "grass-seed") return { item: "seedBag", name: "Bag of Grass Seed" };
  if (key === "corn") return { item: "cornBag", name: "Bag of Deer Corn" };
  if (key === "fertilizer-bag") return { item: "feedBag", name: "Bag of Fertilizer" };
  if (key === "lime") return { item: "feedBag", name: "Bag of Lime" };
  if (key.startsWith("seed-") && key.length > 5) {
    const crop = findCrop(key.slice(5));
    return crop ? { item: "seedBag", name: `Bag of ${crop.label} Seed` } : null;
  }
  return null;
}

/**
 * The first delivery pallet: open lawn in front of the farmhouse porch steps,
 * just east of the stone path (house at LANDMARKS.house, porch front at
 * z = 5.3, path at x = -485). More pallets go east, then a second row south.
 */
export const DELIVERY_SPOT = { x: -483.0, z: 8.3 };
/** A real wooden pallet (1.2 m x 1.0 m, 14 cm tall). */
export const PALLET = { width: 1.2, depth: 1.0, height: 0.14 };
/** Two sacks side by side, one layer, so every printed label shows. */
export const SACKS_PER_PALLET = 2;
const PALLETS_PER_ROW = 3;
/** Never more than this many of one kind drawn, or this many in all. */
export const MAX_SHOWN_PER_KIND = 12;
export const MAX_SHOWN = 18;

/** Middle of pallet number p. */
export function palletCenter(p: number): { x: number; z: number } {
  return {
    x: DELIVERY_SPOT.x + (p % PALLETS_PER_ROW) * 1.45,
    z: DELIVERY_SPOT.z + Math.floor(p / PALLETS_PER_ROW) * 1.3,
  };
}

/** Where the n-th sack on the pallets lies, a little crooked like real ones. */
export function palletSpot(n: number): {
  x: number;
  z: number;
  lift: number;
  heading: number;
} {
  const pallet = Math.floor(n / SACKS_PER_PALLET),
    side = n % SACKS_PER_PALLET;
  const c = palletCenter(pallet);
  return {
    x: c.x,
    z: c.z + (side ? 0.24 : -0.24),
    lift: PALLET.height,
    heading: (((n * 7) % 5) - 2) * 0.035,
  };
}

/** How many pallets the waiting sacks need. */
export function palletsFor(items: readonly LooseItem[]): number {
  return Math.ceil(items.filter((i) => i.onPallet).length / SACKS_PER_PALLET);
}

/** What a sack's printed front looks like, per kind. */
export type SackLook = {
  /** The sack itself (paper or woven poly). */
  sack: string;
  /** The printed label panel and its ink. */
  label: string;
  ink: string;
  title: string;
  picture: "grass" | "corn" | "seed" | "fertilizer" | "lime";
  woven: boolean;
};

export function sackLook(key: string): SackLook {
  if (key === "grass-seed")
    return { sack: "#ece6cf", label: "#3f8a3a", ink: "#ffffff", title: "GRASS SEED", picture: "grass", woven: false };
  if (key === "corn")
    return { sack: "#e7dcc0", label: "#e08a1e", ink: "#3a2408", title: "DEER CORN", picture: "corn", woven: true };
  if (key === "fertilizer-bag")
    return { sack: "#f4f6f8", label: "#2f63a8", ink: "#ffffff", title: "FERTILIZER", picture: "fertilizer", woven: true };
  if (key === "lime")
    return { sack: "#eeeeea", label: "#8c8f91", ink: "#ffffff", title: "AG LIME", picture: "lime", woven: false };
  const crop = key.startsWith("seed-") ? findCrop(key.slice(5)) : undefined;
  return {
    sack: "#ece4cc",
    label: crop?.colors[4] ?? "#7a9a3a",
    ink: "#1d2410",
    title: crop ? `${crop.label.toUpperCase()} SEED` : "SEED",
    picture: "seed",
    woven: false,
  };
}

/** How many of each real thing you own, sorted so the pallet is stable. */
export function boughtCounts(
  inventory: Record<string, number>,
): Array<[string, number]> {
  return Object.keys(inventory)
    .filter((key) => boughtItemFor(key) && (inventory[key] ?? 0) > 0)
    .sort()
    .map((key) => [
      key,
      Math.min(MAX_SHOWN_PER_KIND, Math.floor(inventory[key] ?? 0)),
    ]);
}

/**
 * Every bought thing lying in the world. The first ones of each kind are
 * wherever the kid set them down; the rest wait on the pallet.
 */
export function worldItems(
  inventory: Record<string, number>,
  setDown: readonly SetDown[] = [],
): LooseItem[] {
  const out: LooseItem[] = [];
  let slot = 0;
  for (const [key, count] of boughtCounts(inventory)) {
    const spec = boughtItemFor(key)!;
    const placed = setDown.filter((s) => s.key === key);
    for (let index = 0; index < count && out.length < MAX_SHOWN; index++) {
      const spot = placed[index];
      const at = spot ? { ...spot, lift: 0 } : palletSpot(slot++);
      out.push({
        id: `${key}#${index}`,
        key,
        index,
        item: spec.item,
        x: at.x,
        z: at.z,
        heading: at.heading,
        lift: at.lift,
        onPallet: !spot,
      });
    }
  }
  return out;
}

/** Forget set-down spots for bags you no longer own (used up or sold). */
export function trimSetDown(
  setDown: readonly SetDown[],
  inventory: Record<string, number>,
): SetDown[] {
  const seen: Record<string, number> = {};
  return setDown.filter((s) => {
    seen[s.key] = (seen[s.key] ?? 0) + 1;
    return seen[s.key] <= Math.min(MAX_SHOWN_PER_KIND, inventory[s.key] ?? 0);
  });
}

/** Put item `index` of `key` down here. Returns the new saved list. */
export function setDownAfterDrop(
  setDown: readonly SetDown[],
  inventory: Record<string, number>,
  key: string,
  index: number,
  at: { x: number; z: number; heading: number },
  max = 200,
): SetDown[] {
  const list = trimSetDown(setDown, inventory);
  const entry: SetDown = { key, x: at.x, z: at.z, heading: at.heading };
  // Which saved entry is this one? Item `index` of a key is its index-th entry.
  let seen = -1;
  const at_ = list.findIndex((s) => s.key === key && ++seen === index);
  if (at_ >= 0) list[at_] = entry;
  else list.push(entry);
  return list.slice(-max);
}

/**
 * One of a kind got used up (poured into the spreader, fed, sold). When it
 * was the one in your hands, that is the one that goes: its saved spot is
 * forgotten so every other bag stays exactly where it lies.
 */
export function consumeOne(
  setDown: readonly SetDown[],
  key: string,
  index: number,
): SetDown[] {
  let seen = -1;
  return setDown.filter((s) => !(s.key === key && ++seen === index));
}

/**
 * What the kid is told after buying real things. One kind names it; several
 * kinds at once just say "your new stuff". Touch screens tap the button.
 */
export function purchaseHint(keys: readonly string[], touch: boolean): string {
  const how = touch
    ? "Walk up to it and tap Pick up."
    : "Walk up to it and press B to pick it up.";
  const kinds = [...new Set(keys)].filter((k) => boughtItemFor(k));
  if (kinds.length === 1)
    return `Your ${boughtItemFor(kinds[0])!.name} is waiting at the farm. ${how}`;
  return `Your new stuff is waiting at the farm. ${how}`;
}
