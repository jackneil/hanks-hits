/**
 * Real shelves, stocked from the real catalog.
 *
 * Hank asked for "almost all of the stuff that fits" to be out on shelves in
 * the Anything Store and the Hunting Store, plus more shelves. So every small
 * shop with shelf-sized goods gets shelving units along its inside walls (and
 * a center aisle in the two big shops), and the units are filled straight from
 * `lib/catalog.ts`. Nothing here sells anything: buying still happens at the
 * store panel. This is scenery, and the whole layout is computed once.
 *
 * Positions are OFFSETS from the building centre, in meters, with +z pointing
 * out through the front door. `validateShelves` is the guard that keeps a unit
 * inside the walls, out of the door lane and off the existing indoor displays.
 */

import { HUB_BUILDINGS } from "../components/Buildings";
import {
  findOffer,
  STORE_CATALOGS,
  type StoreId,
  type StoreOffer,
} from "./catalog";
import { FISH_TYPES } from "./constants";
import { displaySpeedMph } from "./displaySpeed";
import { BAITS, FISH, ROD_KEYS } from "./fishing";
import { BINO_SHOT_RANGE, GEAR_PACK_SIZES, SHOT_RANGE } from "./hunting";
import {
  engineFactor,
  findPart,
  partPrice,
  suspensionProfile,
  tireProfile,
} from "./parts";
import {
  displayLabel,
  displayPrice,
  resolveDisplay,
  STORE_DISPLAYS,
} from "./storeDisplays";
import { heightAt } from "./terrain";

/** One shelving unit: 2.4 m wide, half a meter deep, three shelves high. */
export const SHELF_UNIT = {
  width: 2.4,
  depth: 0.5,
  height: 1.95,
  /** Height of each shelf board off the floor. */
  levels: [0.42, 0.98, 1.54],
  /** Slots per shelf. A slot is one small box; bigger goods take several. */
  slots: 8,
  slotWidth: 0.28,
} as const;

/** Keep this lane, from the door straight back, walkable. */
export const DOOR_LANE_HALF_WIDTH = 1.5;
/** Nothing may crowd a doorway this closely. Matches the display guard. */
export const SHELF_DOOR_CLEARANCE = 3;

export type ShelfShape =
  | "box"
  | "can"
  | "bottle"
  | "bag"
  | "crate"
  | "rod"
  | "bow"
  | "saddle"
  | "bucket"
  | "target";

/** How many slots each shape eats on a shelf. */
const SHAPE_SPAN: Record<ShelfShape, number> = {
  box: 1,
  can: 1,
  bottle: 1,
  bag: 1,
  crate: 2,
  rod: 4,
  bow: 3,
  saddle: 3,
  bucket: 2,
  target: 2,
};

/** A unit standing against a wall or out in the aisle. */
export type ShelfUnitSpot = {
  id: string;
  storeId: string;
  /** Offset from the building centre. */
  offset: { x: number; z: number };
  /** Facing, in radians. 0 means the goods look out toward the front door. */
  heading: number;
};

/**
 * Where the units stand in each shop, in building-local meters.
 *
 * The big shops (12 x 8) take eight units: two per side wall, two on the back
 * wall and two center-aisle units. The little shops (10 x 8) take side walls
 * only, because their own showpieces already own the back wall.
 */
const BIG_STORE_UNITS: readonly Omit<ShelfUnitSpot, "id" | "storeId">[] = [
  { offset: { x: -4.9, z: -0.4 }, heading: Math.PI / 2 },
  { offset: { x: -4.9, z: 2.2 }, heading: Math.PI / 2 },
  { offset: { x: 4.9, z: -0.4 }, heading: -Math.PI / 2 },
  { offset: { x: 4.9, z: 2.2 }, heading: -Math.PI / 2 },
  { offset: { x: -2.9, z: -3.6 }, heading: 0 },
  { offset: { x: 2.9, z: -3.6 }, heading: 0 },
  { offset: { x: -3.1, z: 1.0 }, heading: -Math.PI / 2 },
  { offset: { x: 3.1, z: 1.0 }, heading: Math.PI / 2 },
];
const SMALL_STORE_UNITS: readonly Omit<ShelfUnitSpot, "id" | "storeId">[] = [
  { offset: { x: -3.9, z: -1.2 }, heading: Math.PI / 2 },
  { offset: { x: -3.9, z: 1.6 }, heading: Math.PI / 2 },
  { offset: { x: 3.9, z: -1.2 }, heading: -Math.PI / 2 },
  { offset: { x: 3.9, z: 1.6 }, heading: -Math.PI / 2 },
];
const TINY_STORE_UNITS: readonly Omit<ShelfUnitSpot, "id" | "storeId">[] = [
  { offset: { x: -3.9, z: 0.2 }, heading: Math.PI / 2 },
  { offset: { x: 3.9, z: 0.2 }, heading: -Math.PI / 2 },
];

const STORE_UNIT_PLAN: Partial<
  Record<StoreId, readonly Omit<ShelfUnitSpot, "id" | "storeId">[]>
> = {
  anyStore: BIG_STORE_UNITS,
  huntStore: BIG_STORE_UNITS,
  saddleShop: SMALL_STORE_UNITS,
  bucketShop: SMALL_STORE_UNITS,
  standStore: TINY_STORE_UNITS,
};

/** Every shop that gets shelves, in a stable order. */
export const SHELF_STORES = Object.keys(STORE_UNIT_PLAN) as StoreId[];

export const SHELF_UNITS: readonly ShelfUnitSpot[] = SHELF_STORES.flatMap(
  (storeId) =>
    (STORE_UNIT_PLAN[storeId] ?? []).map((u, i) => ({
      id: `${storeId}-unit-${i}`,
      storeId,
      ...u,
    })),
);

/** Offer kinds that are too big to live on a shelf. Those keep their pads. */
const BIG_KINDS = new Set([
  "vehicle",
  "trailer",
  "aircraft-package",
  "train",
  "rocket",
  "plow",
  "feeder",
]);

/** The hunting shop's catalog has no emoji, so display picks one per item. */
const HUNT_EMOJI: Record<string, string> = {
  bow: "🏹",
  decoy: "🦆",
  camo: "🥾",
  scent: "🧴",
  bino: "🔭",
  call: "📣",
  ammo: "📦",
  target: "🎯",
  warm: "🔥",
  rod: "🎣",
};
const EXTRA_EMOJI: Record<string, string> = {
  corn: "🌽",
  tree: "🪜",
  ground: "⛺",
};

/** Bright packaging, picked from the label so a shelf is never all one color. */
const PACK_COLORS = [
  "#e0241f",
  "#ff8a2e",
  "#ffd23f",
  "#5fc25f",
  "#1f9bd8",
  "#3a3fae",
  "#a78bfa",
  "#ff5fa2",
  "#10b0a0",
  "#f4f4f4",
];
function packColor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PACK_COLORS[h % PACK_COLORS.length];
}

/** The small-package shapes, spread around so a shelf is not a row of clones. */
const SMALL_SHAPES: ShelfShape[] = ["box", "can", "bottle", "bag"];

function shapeFor(offer: StoreOffer, index: number): ShelfShape {
  if (offer.kind === "saddle") return "saddle";
  if (offer.kind === "bucket") return "bucket";
  if (offer.kind === "stand") return "crate";
  if (offer.key === "rod" || offer.key.startsWith("rod-")) return "rod";
  if (offer.key === "bow") return "bow";
  if (offer.key === "target") return "target";
  if (offer.key === "corn") return "bag";
  return SMALL_SHAPES[index % SMALL_SHAPES.length];
}

export type ShelfGood = {
  /** The catalog offer this package stands for. */
  offerId: string;
  label: string;
  emoji: string;
  price: number;
  shape: ShelfShape;
  color: string;
  span: number;
};

/** Everything a shop sells that is small enough to sit on a shelf. */
export function shelfGoodsFor(storeId: string): ShelfGood[] {
  const catalog = STORE_CATALOGS[storeId as StoreId];
  if (!catalog) return [];
  return catalog
    .filter((o) => !BIG_KINDS.has(o.kind))
    .map((offer, index) => {
      const shape = shapeFor(offer, index);
      return {
        offerId: offer.id,
        label: offer.label,
        emoji:
          offer.emoji ??
          HUNT_EMOJI[offer.key] ??
          EXTRA_EMOJI[offer.key] ??
          "🛒",
        price: offer.price,
        shape,
        color: offer.color ?? packColor(offer.id),
        span: SHAPE_SPAN[shape],
      };
    });
}

export type ResolvedUnit = ShelfUnitSpot & {
  /** World position of the unit centre, on the shop floor. */
  x: number;
  y: number;
  z: number;
  /** Axis-aligned half extents after the heading is applied. */
  halfX: number;
  halfZ: number;
};

/** One package sitting on one shelf, already in world space. */
export type PlacedGood = ShelfGood & {
  unitId: string;
  storeId: string;
  /** 0 is the bottom shelf. */
  level: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  /** True for the first package of a group: that one gets the price tag. */
  leading: boolean;
};

function unitBuilding(storeId: string) {
  return HUB_BUILDINGS.find((b) => b.id === storeId);
}

export function resolveUnit(spot: ShelfUnitSpot): ResolvedUnit | null {
  const building = unitBuilding(spot.storeId);
  if (!building) return null;
  const x = building.x + spot.offset.x;
  const z = building.z + spot.offset.z;
  const c = Math.abs(Math.cos(spot.heading));
  const s = Math.abs(Math.sin(spot.heading));
  return {
    ...spot,
    x,
    y: heightAt(x, z),
    z,
    halfX: (SHELF_UNIT.width / 2) * c + (SHELF_UNIT.depth / 2) * s,
    halfZ: (SHELF_UNIT.width / 2) * s + (SHELF_UNIT.depth / 2) * c,
  };
}

export function resolveUnits(storeId?: string): ResolvedUnit[] {
  return SHELF_UNITS.filter((u) => !storeId || u.storeId === storeId)
    .map(resolveUnit)
    .filter((u): u is ResolvedUnit => u !== null);
}

/** Most facings we ever stock, so one cheap item cannot swallow a whole shop. */
const MAX_FACINGS = 12;

/** Local x of a slot centre on a 2.4 m shelf. */
function slotX(slot: number, span: number) {
  const first = -((SHELF_UNIT.slots - 1) / 2) * SHELF_UNIT.slotWidth;
  return first + (slot + (span - 1) / 2) * SHELF_UNIT.slotWidth;
}

/** Lay a shop out with a fixed number of copies per item. */
function stock(
  units: ResolvedUnit[],
  goods: ShelfGood[],
  facings: number,
): PlacedGood[] {
  // Goods are grouped: all of one item side by side, the way a shop stocks it.
  const queue: { good: ShelfGood; leading: boolean }[] = [];
  for (const good of goods)
    for (let i = 0; i < facings; i++) queue.push({ good, leading: i === 0 });

  const placed: PlacedGood[] = [];
  let next = 0;
  // Once every item is out, the leftover room gets more of the same, the way a
  // real shop faces up its shelves. No shelf is left looking picked over.
  const take = () => {
    const entry = queue[next % queue.length];
    const wrapped = next >= queue.length;
    next += 1;
    return { good: entry.good, leading: entry.leading && !wrapped };
  };
  const exhausted = () => next >= queue.length * 2;
  for (const unit of units) {
    const cos = Math.cos(unit.heading);
    const sin = Math.sin(unit.heading);
    for (let level = 0; level < SHELF_UNIT.levels.length; level++) {
      let slot = 0;
      while (!exhausted()) {
        const { good, leading } = take();
        if (slot + good.span > SHELF_UNIT.slots) {
          next -= 1;
          break;
        }
        const lx = slotX(slot, good.span);
        // Local +z is the shelf front, so goods sit a touch forward of centre.
        const lz = 0.02;
        placed.push({
          ...good,
          unitId: unit.id,
          storeId: unit.storeId,
          level,
          x: unit.x + lx * cos + lz * sin,
          y: unit.y + SHELF_UNIT.levels[level] + 0.03,
          z: unit.z - lx * sin + lz * cos,
          heading: unit.heading,
          leading,
        });
        slot += good.span;
      }
    }
  }
  return placed;
}

/**
 * How many copies of each item to stock: as many as fit while still leaving
 * room for every single item in the catalog. Deterministic, so the same shop
 * looks the same every session.
 */
export function facingsFor(storeId: string): number {
  const units = resolveUnits(storeId);
  const goods = shelfGoodsFor(storeId);
  if (!units.length || !goods.length) return 0;
  for (let facings = MAX_FACINGS; facings > 1; facings--) {
    const placed = stock(units, goods, facings);
    if (new Set(placed.map((g) => g.offerId)).size === goods.length)
      return facings;
  }
  return 1;
}

/** Every package in one shop, laid out shelf by shelf and left to right. */
export function layoutStore(storeId: string): PlacedGood[] {
  const units = resolveUnits(storeId);
  const goods = shelfGoodsFor(storeId);
  if (!units.length || !goods.length) return [];
  return stock(units, goods, facingsFor(storeId));
}

/** Every package in every shop, in store order. */
export function layoutAllShelves(): PlacedGood[] {
  return SHELF_STORES.flatMap((id) => layoutStore(id));
}

export type ShelfIssue = { unitId: string; reason: string };

/**
 * The guard rail. Anything this returns is a unit that would poke through a
 * wall, stand in the walk-in lane or land on an existing indoor showpiece.
 */
export function validateShelves(
  spots: readonly ShelfUnitSpot[] = SHELF_UNITS,
): ShelfIssue[] {
  const issues: ShelfIssue[] = [];
  const resolved: ResolvedUnit[] = [];
  for (const spot of spots) {
    const building = unitBuilding(spot.storeId);
    if (!building) {
      issues.push({ unitId: spot.id, reason: `unknown store ${spot.storeId}` });
      continue;
    }
    const unit = resolveUnit(spot)!;
    resolved.push(unit);
    // Inside its own walls, which are a quarter meter thick.
    const insideX = building.width / 2 - 0.125;
    const insideZ = building.depth / 2 - 0.125;
    if (
      Math.abs(spot.offset.x) + unit.halfX > insideX ||
      Math.abs(spot.offset.z) + unit.halfZ > insideZ
    )
      issues.push({ unitId: spot.id, reason: "pokes through a wall" });
    // The walk-in lane runs from the door straight to the back wall.
    if (Math.abs(spot.offset.x) < DOOR_LANE_HALF_WIDTH + unit.halfX)
      issues.push({ unitId: spot.id, reason: "blocks the door lane" });
    // And the doorway itself stays open, like the outdoor displays.
    const doorZ = building.depth / 2;
    const nearX = Math.max(0, Math.abs(spot.offset.x) - unit.halfX);
    const nearZ = Math.max(0, doorZ - (spot.offset.z + unit.halfZ));
    if (Math.hypot(nearX, nearZ) < SHELF_DOOR_CLEARANCE)
      issues.push({ unitId: spot.id, reason: "crowds the doorway" });
    // Nothing lands on a showpiece that is already standing in this shop.
    for (const display of STORE_DISPLAYS) {
      if (display.storeId !== spot.storeId || !display.inside) continue;
      const d = resolveDisplay(display)!;
      if (
        Math.abs(unit.x - d.x) < unit.halfX + d.halfX &&
        Math.abs(unit.z - d.z) < unit.halfZ + d.halfZ
      )
        issues.push({ unitId: spot.id, reason: `overlaps ${display.id}` });
    }
  }
  for (let i = 0; i < resolved.length; i++)
    for (let j = i + 1; j < resolved.length; j++) {
      const a = resolved[i];
      const b = resolved[j];
      if (
        Math.abs(a.x - b.x) < a.halfX + b.halfX &&
        Math.abs(a.z - b.z) < a.halfZ + b.halfZ
      )
        issues.push({ unitId: a.id, reason: `overlaps ${b.id}` });
    }
  return issues;
}

/* -------------------------------------------------------------------------
 * Looking at one thing: what it is, what it does, and how good it is.
 *
 * Hank asked that clicking anything in a shop shows "all the views, how good
 * it is, and what it can do". The viewer window draws the item; these helpers
 * are the words and the numbers behind it, kept pure so tests can read them.
 * ---------------------------------------------------------------------- */

/** One "how good it is" bar: a name, a plain value and how full to draw it. */
export type ItemBar = { label: string; value: string; percent: number };

export type ItemDetails = {
  id: string;
  label: string;
  emoji: string;
  price: number;
  color: string;
  /** The package shape to draw on the turntable, when it is a shelf good. */
  shape: ShelfShape | null;
  /** Which shop it belongs to, so a bought ride parks at the right door. */
  storeId: string | null;
  /** Plain words: what this thing does for you. */
  does: string;
  /** How good it is, where the game actually has numbers for it. */
  bars: ItemBar[];
  /** True when buying it puts a ride on the ground instead of gear in the bag. */
  ride: boolean;
};

/** Keep a bar between empty and full, whatever the raw number is. */
const barPercent = (value: number, max: number) =>
  Math.max(0, Math.min(100, Math.round((value / max) * 100)));

/** Kinds that roll away on their own wheels instead of landing in your gear. */
const RIDE_KINDS = new Set(["vehicle", "trailer", "plow", "aircraft-package"]);

/** Everything on every shelf, worked out once and kept. */
let allGoodsCache: PlacedGood[] | null = null;
export function allShelfGoods(): PlacedGood[] {
  allGoodsCache ??= layoutAllShelves();
  return allGoodsCache;
}

/** The shelf package for one offer, so the viewer draws the real thing. */
export function shelfGood(offerId: string): ShelfGood | null {
  const offer = findOffer(offerId);
  if (!offer) return null;
  return (
    shelfGoodsFor(offer.storeId).find((g) => g.offerId === offerId) ?? null
  );
}

/** Bait: the odds of hooking each size of fish, straight from the bait table. */
function baitBars(key: string): ItemBar[] {
  const bait = BAITS[key];
  if (!bait) return [];
  return FISH_TYPES.map((type) => ({
    label: `${FISH[type].label} fish`,
    value: `${Math.round(bait.chances[type] * 100)} out of 100`,
    percent: barPercent(bait.chances[type], 1),
  }));
}

/** Hunting gear: how far it reaches, and how much is in the pack. */
function huntBars(key: string): ItemBar[] {
  if (key === "bino")
    return [
      {
        label: "How far you can see and tag",
        value: `${BINO_SHOT_RANGE} m`,
        percent: 100,
      },
    ];
  if (key === "rifle" || key === "bow")
    return [
      {
        label: "How far it reaches",
        value: `${SHOT_RANGE} m`,
        percent: barPercent(SHOT_RANGE, BINO_SHOT_RANGE),
      },
      {
        label: "Power",
        value: key === "rifle" ? "One shot tags it" : "Two arrows",
        percent: key === "rifle" ? 100 : 50,
      },
    ];
  const pack = GEAR_PACK_SIZES[key];
  if (pack)
    return [
      {
        label: "What is in the pack",
        value: `${pack}`,
        percent: barPercent(pack, 10),
      },
    ];
  return [];
}

/** Rods: every rod in your bag casts one more line at the same time. */
const rodBars = (): ItemBar[] => [
  { label: "Lines you can cast", value: "1 more line", percent: 100 },
];

/** A bolt-on part: what its own numbers do to the ride it goes on. */
function partBars(partId: string): ItemBar[] {
  const fitted = { parts: [partId] };
  const tires = tireProfile(fitted);
  const bars: ItemBar[] = [];
  if (findPart(partId)?.slot === "tires") {
    bars.push(
      {
        label: "Speed in the mud",
        value: `${Math.round(tires.mudSpeed * 100)}%`,
        percent: barPercent(tires.mudSpeed, 1),
      },
      {
        label: "Speed on the road",
        value: `${Math.round(tires.roadSpeed * 100)}%`,
        percent: barPercent(tires.roadSpeed, 1.2),
      },
      {
        label: "Grip",
        value: `${Math.round(tires.roadGrip * 100)}%`,
        percent: barPercent(tires.roadGrip, 1.2),
      },
      {
        label: "Grip in the snow",
        value: `${Math.round(tires.snowGrip * 100)}%`,
        percent: barPercent(tires.snowGrip, 1.2),
      },
    );
  }
  if (findPart(partId)?.slot === "suspension") {
    const springs = suspensionProfile(fitted);
    bars.push(
      {
        label: "How tall it sits",
        value: `${springs.rideHeight >= 0 ? "+" : ""}${springs.rideHeight.toFixed(2)} m`,
        percent: barPercent(springs.rideHeight + 0.25, 0.5),
      },
      {
        label: "Deep water it can cross",
        value: `${springs.wadeBonus >= 0 ? "+" : ""}${springs.wadeBonus.toFixed(2)} m`,
        percent: barPercent(springs.wadeBonus + 0.2, 0.6),
      },
      {
        label: "Grip",
        value: `${Math.round(springs.gripFactor * 100)}%`,
        percent: barPercent(springs.gripFactor, 1.2),
      },
    );
  }
  if (findPart(partId)?.slot === "engine")
    bars.push({
      label: "Top speed",
      value: `${Math.round(engineFactor(fitted) * 100)}%`,
      percent: barPercent(engineFactor(fitted), 1.3),
    });
  return bars;
}

/** The fastest thing in the county, so every speed bar shares one yardstick. */
const TOP_SPEED_YARDSTICK = 250;

/** A ride: how fast it goes and what it costs. */
const vehicleBars = (key: string, price: number): ItemBar[] => [
  {
    label: "Top speed",
    value: `${displaySpeedMph(key)} mph`,
    percent: barPercent(displaySpeedMph(key), TOP_SPEED_YARDSTICK),
  },
  {
    label: "Price",
    value: `$${price.toLocaleString("en-US")}`,
    percent: barPercent(price, 200000),
  },
];

/** Plain words for what a thing does, when the catalog has no blurb of its own. */
const KIND_WORDS: Record<string, string> = {
  bait: "Put it on your hook and the fish come running.",
  gear: "Gear for your adventures. It goes straight into your bag.",
  stand: "Set it up in the woods and wait for the animals.",
  corn: "Fill your feeders so the animals come to you.",
  saddle: "Put it on a horse, then hop on and ride.",
  bucket: "Carry milk in it. Every bucket is a different color.",
  vehicle: "A ride of your own. It parks outside for you.",
  trailer: "Hitch it to a ride and haul your stuff around.",
  feeder: "Put it out in the woods and keep it full of corn.",
  plow: "Hitch it on and push the snow out of your way.",
  train: "Your very own train, on the county railway.",
  rocket: "Blast off and go see space.",
  "aircraft-package":
    "Every plane, jet and helicopter: Plane, Biplane, Jet, Helicopter and Chopper.",
};

/**
 * Everything the look-at window needs about one thing.
 *
 * `id` is a catalog offer id (`anyStore:cheap`) or a bolt-on part id
 * (`tires-mud`), so the same window works for a package on a shelf, a part in
 * the garage and a ride on a pad.
 */
export function itemDetails(id: string): ItemDetails | null {
  const offer = findOffer(id);
  if (!offer) {
    const part = findPart(id);
    if (!part) return null;
    return {
      id,
      label: part.label,
      emoji: part.emoji,
      price: partPrice(part),
      color: packColor(id),
      shape: "box",
      storeId: null,
      does: part.blurb,
      bars: partBars(id),
      ride: false,
    };
  }
  const good = shelfGood(id);
  const bait = offer.kind === "bait" ? BAITS[offer.key] : null;
  const bars =
    offer.kind === "bait"
      ? baitBars(offer.key)
      : offer.kind === "vehicle"
        ? vehicleBars(offer.key, offer.price)
        : ROD_KEYS.includes(offer.key)
          ? rodBars()
          : huntBars(offer.key);
  return {
    id,
    label: offer.label,
    emoji: good?.emoji ?? offer.emoji ?? "🛒",
    price: offer.price,
    color: good?.color ?? offer.color ?? packColor(id),
    shape: good?.shape ?? null,
    storeId: offer.storeId,
    does: offer.blurb ?? bait?.blurb ?? KIND_WORDS[offer.kind] ?? "",
    bars,
    ride: RIDE_KINDS.has(offer.kind),
  };
}

/**
 * The one question every purchase in the world goes through.
 *
 * Both a package on a shelf and a ride on a store pad end up at the same
 * "are you sure?" card, so nothing is ever bought by one stray tap. Shelf
 * goods are named by their catalog offer id; a showpiece ride is named
 * `display:<spot id>`, which is the only id that shape can take.
 */
export const DISPLAY_CONFIRM_PREFIX = "display:";

export type BuyConfirmTarget = {
  id: string;
  label: string;
  emoji: string;
  price: number;
  /** A showpiece ride parks outside; anything else lands in your gear. */
  kind: "display" | "offer";
};

export function buyConfirmTarget(id: string): BuyConfirmTarget | null {
  if (id.startsWith(DISPLAY_CONFIRM_PREFIX)) {
    const spotId = id.slice(DISPLAY_CONFIRM_PREFIX.length);
    const spot = STORE_DISPLAYS.find((candidate) => candidate.id === spotId);
    if (!spot || spot.item.kind !== "vehicle") return null;
    return {
      id,
      label: displayLabel(spot.item),
      emoji: "🚚",
      price: displayPrice(spot.item),
      kind: "display",
    };
  }
  const details = itemDetails(id);
  if (!details) return null;
  return {
    id,
    label: details.label,
    emoji: details.emoji,
    price: details.price,
    kind: "offer",
  };
}
