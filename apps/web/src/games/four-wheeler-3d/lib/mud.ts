/**
 * How dirty a ride gets, and how it gets clean again.
 *
 * Real mud builds up a layer at a time: the tires load up first, then the
 * rocker panels and fenders, and only a long, hard run through a pit throws
 * it up onto the doors and hood. Spinning the tires flings far more than
 * rolling through slowly does. A dirt road only leaves a film of dust, rain
 * and a splash through the lake rinse some of it back off, and pavement
 * neither adds nor takes away.
 *
 * Pure functions plus one small module-level ledger, so the rates and the
 * save batching can be pinned by tests.
 */

import type { DriveSurface } from "./surface";

const clamp01 = (n: number) =>
  Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;

export type MudConditions = {
  /** Real seconds since the last step. */
  dt: number;
  /** Ride speed, meters per second (either direction). */
  speed: number;
  /** What the tires are on (lib/surface.ts). */
  surface: DriveSurface;
  /** 0..1, how hard the tires are spinning past their grip. */
  wheelspin?: number;
  /** Water depth under the ride, meters (lib/water.ts). */
  waterDepth?: number;
  /** The store's weather word, e.g. "rainy". */
  weather?: string;
  /** Tire mud-cake factor from lib/parts.ts (mud tires sling it off: 0.5). */
  cake?: number;
};

/** A ride crawling slower than this is not throwing anything around. */
export const ROLLING_SPEED = 0.5;
/** Mud pit: a slow roll cakes on gently, speed and wheelspin pile it on. */
export const MUD_BASE_RATE = 0.04;
export const MUD_SPEED_RATE = 0.012;
export const MUD_SPIN_RATE = 0.28;
/** Dust off a dry dirt road or sand never gets past a light film. */
export const DUST_CAP = 0.3;
export const SAND_CAP = 0.22;
/** On a rainy day the dirt turns to slop and wet grass flicks up muck. */
export const RAIN_DIRT_CAP = 0.55;
export const RAIN_GRASS_CAP = 0.3;
/** Rain rinses a ride on a paved road slowly: about three minutes to clean. */
export const RAIN_RINSE_RATE = 0.006;

/**
 * Mud change per second for one set of conditions. Positive adds mud,
 * negative washes it off. `cap` is the most this surface can ever leave on.
 */
export function mudRate(c: MudConditions): { rate: number; cap: number } {
  const speed = Math.abs(c.speed) || 0;
  const spin = clamp01(c.wheelspin ?? 0);
  const rolling = speed > ROLLING_SPEED;
  const rainy = c.weather === "rainy";
  const cake = Number.isFinite(c.cake) ? Math.max(0, c.cake as number) : 1;
  const depth = Math.max(0, c.waterDepth ?? 0);

  // Water first: a splash through the lake rinses, faster the deeper it is.
  if (depth > 0.05 || c.surface === "water") {
    const rinse =
      0.03 + 0.05 * Math.min(depth, 1.5) + 0.004 * Math.min(speed, 10);
    return { rate: -rinse, cap: 1 };
  }
  if (c.surface === "mud") {
    if (!rolling && spin <= 0) return { rate: 0, cap: 1 };
    const gain =
      (MUD_BASE_RATE + MUD_SPEED_RATE * Math.min(speed, 15) + MUD_SPIN_RATE * spin) *
      cake;
    return { rate: gain, cap: 1 };
  }
  if (c.surface === "dirt" || c.surface === "sand") {
    const cap = rainy
      ? RAIN_DIRT_CAP
      : c.surface === "sand"
        ? SAND_CAP
        : DUST_CAP;
    if (!rolling) return { rate: rainy ? -RAIN_RINSE_RATE : 0, cap };
    const dust = (0.004 + 0.0008 * Math.min(speed, 20)) * (rainy ? 2.5 : 1);
    return { rate: dust + 0.05 * spin * cake, cap };
  }
  if (c.surface === "grass") {
    if (rainy && rolling)
      return {
        rate: (0.006 + 0.0006 * Math.min(speed, 20)) * cake + 0.04 * spin,
        cap: RAIN_GRASS_CAP,
      };
    return { rate: rainy ? -RAIN_RINSE_RATE : 0, cap: 1 };
  }
  // Asphalt: nothing sticks, and only the rain takes any off.
  return { rate: rainy ? -RAIN_RINSE_RATE : 0, cap: 1 };
}

/**
 * One step of mud. Gains stop at the surface's cap (dust never turns into a
 * caked-on mud coat) but never pull an already muddier ride back down.
 */
export function stepMud(mud: number, c: MudConditions): number {
  const now = clamp01(mud);
  if (!(c.dt > 0)) return now;
  const { rate, cap } = mudRate(c);
  if (rate > 0) {
    if (now >= cap) return now;
    return Math.min(cap, now + rate * c.dt);
  }
  return clamp01(now + rate * c.dt);
}

/**
 * How caked the tires look for a body mud level. Tires are always first and
 * fastest: a light 0.2 film on the body is already heavy on the tread.
 */
export function tireMudLevel(mud: number): number {
  return clamp01(clamp01(mud) * 2.5);
}

/** How long a hose takes to rinse a fully caked ride, in seconds. */
export const HOSE_SECONDS = 6;
export function hoseStep(mud: number, dt: number): number {
  return clamp01(clamp01(mud) - (dt > 0 ? dt / HOSE_SECONDS : 0));
}

/**
 * Live mud per ride, kept out of the big game store until the next batched
 * save. The vehicle paint reads the live value through `rideSurfaceUniforms`
 * in components/models/materials.ts, so the store only needs the occasional
 * write: the activities runtime saves every five seconds and on hop off, and
 * the car wash saves once when it ends.
 */
export class MudLedger {
  private values = new Map<string, number>();
  private flusher: (() => void) | null = null;

  get size() {
    return this.values.size;
  }
  get(id: string): number | undefined {
    return this.values.get(id);
  }
  /**
   * Record a live value. `saved` is what the store holds now: a ride whose
   * mud did not change is left out, so a clean ride on pavement never saves.
   */
  set(id: string, value: number, saved?: number) {
    const v = clamp01(value);
    if (saved !== undefined && !this.values.has(id) && v === clamp01(saved))
      return;
    this.values.set(id, v);
  }
  entries(): IterableIterator<[string, number]> {
    return this.values.entries();
  }
  clear() {
    this.values.clear();
  }
  /** Activities registers its save routine here; the car wash calls it once at the end. */
  setFlusher(fn: (() => void) | null) {
    this.flusher = fn;
  }
  flushNow() {
    this.flusher?.();
  }
}

export const mudLedger = new MudLedger();

/**
 * Live driving readouts the mud needs from the vehicle. Vehicle.tsx can write
 * `liveTraction.wheelspin = driving.current.wheelspin` each frame; until then
 * it stays 0 and mud builds from speed alone.
 */
export const liveTraction = { wheelspin: 0 };
