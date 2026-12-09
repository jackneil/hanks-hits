/**
 * Harvesting, FS25 style (design/games/four-wheeler-3d-harvest-fs25.md).
 *
 * Hank: "There should be a button that says 'Start Harvesting' on either
 * harvester, and make the harvesting work just like Farming Simulator 25."
 *
 * The loop: turn the header on, drive over ripe crop no faster than the
 * header's working speed, the grain tank fills, and when it is full swing
 * the pipe out over a crop trailer parked beside you and pour it in. A
 * straw swath falls out the back, and the cut ground is stubble.
 *
 * Pure rules here; components/HarvestRuntime.tsx runs them.
 */
import { create } from "zustand";
import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import { COMBINES, grainCapacity, isCombine } from "./fields";
import { acceptsCrop, isCropTrailer } from "./implements";

export const HARVEST_LABELS = { start: "🌾 Start Harvesting", stop: "🛑 Stop Harvesting" } as const;
export const UNLOAD_LABELS = { start: "⬇️ Unload grain", stop: "⏹️ Stop unloading" } as const;
/** Keyboard: V turns the header on and off, Y swings the pipe out. */
export const HARVEST_KEY = "KeyV";
export const UNLOAD_KEY = "KeyY";

export const harvestButtonLabel = (on: boolean) => (on ? HARVEST_LABELS.stop : HARVEST_LABELS.start);
export const unloadButtonLabel = (pouring: boolean) => (pouring ? UNLOAD_LABELS.stop : UNLOAD_LABELS.start);

/** A header works up to about 10 km/h (FS25's grain headers say 10 kph). Kids get grace up to about 18 (the combine in LOW gear). */
export const HARVEST_MAX_SPEED = 10 / 3.6;
const SPEED_GRACE = 1.85;
export const TOO_FAST = "Slow down to harvest! Ease off the gas. 🐢";
export const TANK_FULL = "Tank full! Unload into a trailer.";
export const NO_TRAILER = "Drive beside a trailer to unload.";
export const TANK_EMPTY = "The grain tank is empty.";

/** Liters a second through the unloading pipe (an 8,000 L tank empties in about 9 seconds). */
export const UNLOAD_RATE = 900;
/** How close a trailer's middle must be to the spout to catch the grain, meters. */
export const SPOUT_CATCH = 3.6;

/** The two harvesters: the Combine Harvester and the Mega Combine. */
export const isHarvester = (type: string | undefined) => !!type && isCombine(type);

/** The harvester you are driving, or null. */
export function drivenHarvester(a: AdventureProgress, mode: string): FleetVehicle | null {
  if (mode !== "vehicle") return null;
  const v = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
  return v && isHarvester(v.type) ? v : null;
}

/** Is the header switched on? Off unless you turned it on in the harvester you are driving now. */
export function headerSwitch(was: string | null, now: string | null, on: boolean): boolean {
  if (!now) return false;
  return was === now ? on : false;
}

/** What the header does this moment. */
export type CutCheck = "off" | "slow" | "too-fast" | "full" | "cut";
export function cutCheck(on: boolean, speed: number, load: number, tank: number): CutCheck {
  if (!on) return "off";
  if (Math.abs(speed) < 0.3) return "slow";
  if (Math.abs(speed) > HARVEST_MAX_SPEED * SPEED_GRACE) return "too-fast";
  if (load >= tank - 1) return "full";
  return "cut";
}

/** "Grain tank 63%". */
export const tankPercent = (load: number, tank: number) => Math.max(0, Math.min(100, Math.round((load / Math.max(1, tank)) * 100)));
export const tankLabel = (load: number, tank: number) => `Grain tank ${tankPercent(load, tank)}%`;
export const tankSize = (type: string) => COMBINES[type]?.tank ?? 0;

/**
 * The unloading pipe, in the model's normalized chassis box (components/
 * models/HarvesterRig.tsx draws it from these): it pivots on top of the
 * riser at the back left of the grain tank and is this long. Folded it lies
 * forward along the left side; out, it points straight left.
 */
export const PIPE = { pivotX: 0.33, pivotZ: -0.34, length: 0.64 } as const;

/** Where the pipe's spout is when swung out (it is on the LEFT side). */
export function spoutAt(x: number, z: number, heading: number, width: number, length: number): { x: number; z: number } {
  // Forward is (sin h, cos h); the left side (+x in the model) is (cos h, -sin h).
  const out = PIPE.pivotX * width + PIPE.length * length,
    back = PIPE.pivotZ * length;
  return {
    x: x + Math.cos(heading) * out + Math.sin(heading) * back,
    z: z - Math.sin(heading) * out + Math.cos(heading) * back,
  };
}

/**
 * The crop trailer under the spout that can take this crop (the farm store's
 * contract: any crop trailer that accepts it, has room, and is empty or
 * holds the same crop). Null when none is close enough.
 */
export function trailerUnderSpout(
  a: AdventureProgress,
  harvester: FleetVehicle,
  spout: { x: number; z: number },
  crop: string,
  positionOf: (v: FleetVehicle) => { x: number; z: number } = (v) => v.position,
): FleetVehicle | null {
  let best: FleetVehicle | null = null,
    bestD = SPOUT_CATCH;
  for (const v of Object.values(a.fleet)) {
    if (v.id === harvester.id || isCombine(v.type)) continue;
    if (!isCropTrailer(v.type) || !acceptsCrop(v.type, crop)) continue;
    if (v.grainLoad >= grainCapacity(v.type) - 1) continue;
    if (v.grainLoad > 0 && v.grainType && v.grainType !== crop) continue;
    const p = positionOf(v),
      d = Math.hypot(p.x - spout.x, p.z - spout.z);
    if (d < bestD) {
      best = v;
      bestD = d;
    }
  }
  return best;
}

/** Pour up to `liters` from the harvester into the trailer: a new adventure and how much moved. */
export function pourGrain(a: AdventureProgress, fromId: string, toId: string, liters: number): { adventure: AdventureProgress; moved: number } {
  const from = a.fleet[fromId],
    to = a.fleet[toId];
  if (!from || !to || !from.grainType || from.grainLoad <= 0) return { adventure: a, moved: 0 };
  if (to.grainLoad > 0 && to.grainType && to.grainType !== from.grainType) return { adventure: a, moved: 0 };
  const moved = Math.round(Math.max(0, Math.min(liters, from.grainLoad, grainCapacity(to.type) - to.grainLoad)));
  if (moved <= 0) return { adventure: a, moved: 0 };
  const left = from.grainLoad - moved;
  return {
    moved,
    adventure: {
      ...a,
      fleet: {
        ...a.fleet,
        [fromId]: { ...from, grainLoad: left, grainType: left > 0 ? from.grainType : null },
        [toId]: { ...to, grainLoad: to.grainLoad + moved, grainType: from.grainType },
      },
    },
  };
}

/* ---------------------------------------------------------------------------
 * This session's switches (not saved: the header is off when you come back).
 * ------------------------------------------------------------------------- */
type HarvestSession = {
  /** The header is on in this harvester. */
  on: string | null;
  /** The pipe is out and pouring from this harvester. */
  pouring: string | null;
  /** Where the grain is going (for the stream), when pouring. */
  into: string | null;
  /** What the header is doing this moment (for the HUD and the dust). */
  state: CutCheck;
};
// One store for the whole page, even when a hot reload runs this module again.
const useFreshHarvestSession = create<HarvestSession>()(() => ({ on: null, pouring: null, into: null, state: "off" as CutCheck }));
const shared = globalThis as typeof globalThis & { __fw3dHarvestSession?: typeof useFreshHarvestSession };
export const useHarvestSession = (shared.__fw3dHarvestSession ??= useFreshHarvestSession);
