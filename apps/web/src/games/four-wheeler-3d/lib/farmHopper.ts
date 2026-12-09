/**
 * FS25 big bags: buy a Seed Big Bag or a Fertilizer Big Bag at the Farm
 * Equipment store, then stand by (or tow) a seeder, planter, sprayer or
 * spreader and pour it in. The tool sows or feeds the field from its own
 * hopper first, and only then from loose bags in your inventory.
 *
 *   - The hopper lives on the tool itself, in `grainLoad` (field cells it
 *     covers) with `grainType` set to HOPPER_LOAD.seeds or .fertilizer, the
 *     same trick the grass spreader uses. No new save field. A tool's
 *     capacity is never counted as grain (lib/fields.ts grainCapacity is 0
 *     for anything that does not haul), so a hopper is never sold as crop.
 *   - Seed from a big bag is universal (like FS25's "Seeds"): the field sign
 *     picks which crop it grows.
 *
 * Pure: the E prompt, the runtime and the tests share these numbers.
 */
import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import type { Interaction, TravelMode } from "./adventureSession";
import { LIME_KEY } from "./crops";
import { implementSpec } from "./implements";
import {
  BIG_BAG_CELLS,
  FERT_BIG_BAG,
  LIME_BIG_BAG,
  SEED_BIG_BAG,
} from "./farmModels";

export { BIG_BAG_CELLS, FERT_BIG_BAG, LIME_BIG_BAG, SEED_BIG_BAG };

/** Bought as one item, lands in the bag as several (a Lime Big Bag is 10 lime bags). */
export const BIG_BAG_UNPACKS: Readonly<Record<string, readonly [string, number]>> = {
  [LIME_BIG_BAG]: [LIME_KEY, 10],
};

export type HopperKind = "seeds" | "fertilizer";
/** What a hopper's `grainType` says it holds. Never a crop id. */
export const HOPPER_LOAD: Record<HopperKind, string> = {
  seeds: "hopper-seeds",
  fertilizer: "hopper-fertilizer",
};
export const isHopperLoad = (grainType: string | null | undefined) =>
  grainType === HOPPER_LOAD.seeds || grainType === HOPPER_LOAD.fertilizer;

const BIG_BAG: Record<HopperKind, string> = {
  seeds: SEED_BIG_BAG,
  fertilizer: FERT_BIG_BAG,
};
export const bigBagFor = (kind: HopperKind) => BIG_BAG[kind];

/** Seed for a seeder or planter, fertilizer for a sprayer or spreader, else nothing. */
export function hopperKind(type: string | undefined): HopperKind | null {
  if (!type) return null;
  const spec = implementSpec(type);
  if (!spec?.hopper) return null;
  return spec.work === "sow" ? "seeds" : spec.work === "fertilize" ? "fertilizer" : null;
}

/** Field cells a full hopper covers. */
export function hopperCapacity(type: string): number {
  return hopperKind(type) ? (implementSpec(type)?.hopper ?? 0) : 0;
}

/** Field cells left in this tool's hopper. */
export function hopperLevel(
  v: Pick<FleetVehicle, "type" | "grainLoad" | "grainType"> | null | undefined,
): number {
  const kind = hopperKind(v?.type);
  return v && kind && v.grainType === HOPPER_LOAD[kind] ? Math.max(0, v.grainLoad) : 0;
}

const NAMES: Record<HopperKind, { tool: string; bag: string; store: string }> = {
  seeds: { tool: "seeder", bag: "Seed Big Bag", store: "Seeds & Bags" },
  fertilizer: { tool: "sprayer", bag: "Fertilizer Big Bag", store: "Seeds & Bags" },
};

export type HopperResult = { adventure: AdventureProgress; message: string };

/**
 * Pour ONE big bag into a tool's hopper (the E button). Null when the tool
 * has no hopper; a friendly message otherwise. A big bag goes in whole, so
 * the hopper needs a big bag's worth of room.
 */
export function fillHopper(a: AdventureProgress, toolId: string): HopperResult | null {
  const v = Object.hasOwn(a.fleet, toolId) ? a.fleet[toolId] : undefined;
  const kind = hopperKind(v?.type);
  if (!v || !kind) return null;
  const names = NAMES[kind];
  const bag = BIG_BAG[kind];
  if (!((a.inventory[bag] ?? 0) > 0))
    return { adventure: a, message: `You need a ${names.bag}. They're at the Farm Equipment store, in ${names.store}!` };
  const level = hopperLevel(v);
  const capacity = hopperCapacity(v.type);
  if (level + BIG_BAG_CELLS > capacity)
    return { adventure: a, message: `The ${names.tool} is full! Go work a field.` };
  const next = level + BIG_BAG_CELLS;
  return {
    adventure: {
      ...a,
      inventory: { ...a.inventory, [bag]: (a.inventory[bag] ?? 0) - 1 },
      fleet: {
        ...a.fleet,
        [toolId]: { ...v, grainLoad: next, grainType: HOPPER_LOAD[kind] },
      },
    },
    message: `Filled! The hopper is ${Math.round((next / capacity) * 100)}% full. ${
      kind === "seeds" ? "Pick the crop at the field sign, then sow!" : "Drive over your field to feed it!"
    }`,
  };
}

/** Take up to `cells` from a tool's hopper. Returns the new world and how much came out. */
export function takeFromHopper(
  a: AdventureProgress,
  toolId: string,
  cells: number,
): { adventure: AdventureProgress; taken: number } {
  const v = Object.hasOwn(a.fleet, toolId) ? a.fleet[toolId] : undefined;
  const level = hopperLevel(v);
  const taken = Math.max(0, Math.min(level, Math.floor(cells)));
  if (!v || !taken) return { adventure: a, taken: 0 };
  const left = level - taken;
  return {
    adventure: {
      ...a,
      fleet: {
        ...a.fleet,
        [toolId]: { ...v, grainLoad: left, grainType: left > 0 ? v.grainType : null },
      },
    },
    taken,
  };
}

/** Universal seed on hand: a Seed Big Bag in the bag, or seed in any hopper. */
export function hasUniversalSeed(a: Pick<AdventureProgress, "inventory" | "fleet">): boolean {
  if ((a.inventory[SEED_BIG_BAG] ?? 0) > 0) return true;
  return Object.values(a.fleet).some(
    (v) => hopperKind(v.type) === "seeds" && hopperLevel(v) > 0,
  );
}

/** How close you stand to a tool to pour a big bag in. */
export const HOPPER_FILL_RANGE = 5;

type Flat = { x: number; z: number };

/**
 * "E Fill seeder from Seed Big Bag": from the seat of the ride towing it, or
 * on foot beside it. Only offered while you have the right big bag and the
 * hopper has room, so it never hides another prompt for nothing.
 */
export function hopperInteraction(
  a: AdventureProgress,
  mode: TravelMode,
  player: Flat,
  livePosition: (v: FleetVehicle) => Flat,
): Interaction | null {
  const ready = (v: FleetVehicle | null | undefined): v is FleetVehicle => {
    const kind = hopperKind(v?.type);
    return (
      !!v &&
      !!kind &&
      (a.inventory[BIG_BAG[kind]] ?? 0) > 0 &&
      hopperLevel(v) + BIG_BAG_CELLS <= hopperCapacity(v.type)
    );
  };
  let target: FleetVehicle | null = null;
  let distance = Infinity;
  if (mode === "vehicle") {
    const car = a.activeVehicleId ? a.fleet[a.activeVehicleId] : null;
    const towed = car?.hitch ? a.fleet[car.hitch] : null;
    if (ready(towed)) {
      target = towed;
      // Nearer than "Unhitch trailer", farther than any real thing outside.
      distance = 6;
    }
  } else if (mode === "foot") {
    for (const v of Object.values(a.fleet)) {
      if (!ready(v)) continue;
      const d = Math.hypot(livePosition(v).x - player.x, livePosition(v).z - player.z);
      if (d < HOPPER_FILL_RANGE && d < distance) {
        target = v;
        distance = d;
      }
    }
  }
  if (!target) return null;
  const kind = hopperKind(target.type)!;
  return {
    id: `hopper-fill:${target.id}`,
    label: `Fill ${NAMES[kind].tool} from ${NAMES[kind].bag}`,
    icon: kind === "seeds" ? "\u{1F331}" : "\u{1F9EA}",
    kind: "hopper-fill",
    distance,
    ready: true,
  };
}
