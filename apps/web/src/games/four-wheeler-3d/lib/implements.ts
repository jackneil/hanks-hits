// Farm implements (FS25-style pull-behind tools). This table is the shared
// contract between the farm-equipment dealer (models, offers) and the fields
// system (which reads workWidth + work to decide what a pass does to the ground).
//
// The seven original tools keep their ids in IMPLEMENT_IDS. Every model the
// FS25-style store adds (lib/farmModels.ts FARM_TOOLS) is its own fleet type
// with its own spec here, so implementSpec(), isImplement() and the grain
// helpers in lib/fields.ts work for all of them with no other change.

import { FAMILY_WORK, FARM_TOOLS, type ToolFamily } from "./farmModels";

export type ImplementWork =
  "cultivate" | "plow" | "sow" | "fertilize" | "roll" | "haul" | "spread";

export type ImplementSpec = {
  /** Kid-friendly name shown in hints and the shop. */
  label: string;
  /** Meters of ground worked side to side in one pass (also drives the model width). */
  workWidth: number;
  work: ImplementWork;
  /** Liters the implement holds (crop trailers only). */
  capacity?: number;
  /** How it is drawn (components/models/ImplementModel.tsx). Missing: by its own id. */
  family?: ToolFamily;
  /** Body length in meters (lib/activities.ts trailerLength). Missing: the old default. */
  length?: number;
  /** Seeders and fertilizer tools: field cells a full hopper covers (lib/farmHopper.ts). */
  hopper?: number;
  /** Crops this trailer takes. Missing means every crop (FS25 tippers take them all). */
  accepts?: readonly string[];
  /** Paint it leaves the lot in. */
  paint?: string;
};

export const IMPLEMENT_IDS = [
  "cultivator",
  "farmplow",
  "seeder",
  "fertilizer",
  "roller",
  "graintrailer",
  "spreader",
] as const;

export type ImplementId = (typeof IMPLEMENT_IDS)[number];

export const IMPLEMENT_SPECS: Record<ImplementId, ImplementSpec> = {
  cultivator: { label: "Cultivator", workWidth: 4, work: "cultivate" },
  // Plows are narrower than cultivators in real life (and in FS25): slower, but they add yield.
  farmplow: { label: "Farm Plow", workWidth: 3, work: "plow" },
  seeder: { label: "Seeder", workWidth: 4, work: "sow", hopper: 1000 },
  // Sprayer booms reach far, so fertilizing is the quickest pass.
  fertilizer: { label: "Fertilizer Sprayer", workWidth: 6, work: "fertilize", hopper: 1000 },
  roller: { label: "Field Roller", workWidth: 5, work: "roll" },
  graintrailer: {
    label: "Grain Trailer",
    workWidth: 2.6,
    work: "haul",
    capacity: 12000,
  },
  // Broadcast grass-seed spreader (lib/grassSeed.ts). It never works a farm
  // field; it throws lawn seed SPREAD_WIDTH wide anywhere there is open ground.
  spreader: { label: "Broadcast Seed Spreader", workWidth: 12, work: "spread" },
};

/** Every FS25-store tool model, keyed by its fleet type. */
export const MODEL_SPECS: Readonly<Record<string, ImplementSpec>> = Object.fromEntries(
  FARM_TOOLS.map((t) => [
    t.id,
    {
      label: `${t.make} ${t.model}`,
      workWidth: t.workWidth,
      work: FAMILY_WORK[t.family],
      family: t.family,
      length: t.length,
      paint: t.paint,
      ...(t.capacity !== undefined && { capacity: t.capacity }),
      ...(t.hopper !== undefined && { hopper: t.hopper }),
    } satisfies ImplementSpec,
  ]),
);

export function isImplement(type: string): boolean {
  return (
    (IMPLEMENT_IDS as readonly string[]).includes(type) ||
    Object.hasOwn(MODEL_SPECS, type)
  );
}

export function implementSpec(type: string): ImplementSpec | undefined {
  if ((IMPLEMENT_IDS as readonly string[]).includes(type))
    return IMPLEMENT_SPECS[type as ImplementId];
  return Object.hasOwn(MODEL_SPECS, type) ? MODEL_SPECS[type] : undefined;
}

/**
 * The drawing family of any tool: the FS25 models carry one, the seven
 * originals are drawn by their own id (the old sprayer and grain trailer
 * share the new sprayer and tipper drawings' names).
 */
export function implementFamily(type: string): string | undefined {
  const spec = implementSpec(type);
  if (!spec) return undefined;
  return spec.family ?? type;
}

/* -------------------------------------------------------------------------
 * The crop trailer contract (harvester unload pipe, elevator, silo).
 * ---------------------------------------------------------------------- */

/** Does this fleet type carry field crops (tippers, auger wagons, forage wagons)? */
export function isCropTrailer(type: string): boolean {
  const spec = implementSpec(type);
  return spec?.work === "haul" && (spec.capacity ?? 0) > 0;
}

/** May this crop go in this trailer? Every crop, unless the model says otherwise. */
export function acceptsCrop(type: string, cropId: string): boolean {
  const spec = implementSpec(type);
  if (!spec || spec.work !== "haul") return false;
  return !spec.accepts || spec.accepts.includes(cropId);
}

/** Every new fleet type the FS25 store adds as a towed tool. */
export const FARM_TOOL_TYPES: readonly string[] = Object.keys(MODEL_SPECS);
