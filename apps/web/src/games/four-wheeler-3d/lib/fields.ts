/**
 * The farm fields: where they are, what each 4 m cell of ground is doing, and
 * the pure rules for working, growing and harvesting them.
 *
 * Each field is a grid of cells. One byte per cell holds the ground state
 * (stubble, cultivated, plowed, sown, growing, ripe, harvested) and a second
 * byte holds the yield bonuses (fertilized, rolled, plowed and limed for a few
 * harvests). Saves keep both grids as short base64 strings, so eight fields
 * stay a few kilobytes at most.
 *
 * Nothing here touches React or the store: the scene draws from it, the
 * runtime edits with it, and the tests prove it without a browser.
 */
import type { Rect } from "./landmarks";
import { findCrop, type Crop, type CropId } from "./crops";
import { implementSpec, type ImplementWork } from "./implements";
import { chunkCoordsFor, propsForChunk } from "./terrain";
import { sceneryId } from "./activities";

/** One side of a field cell, in meters. */
export const CELL = 4;
/** Square meters in one cell. */
export const CELL_AREA = CELL * CELL;
/** Cells one bag of seed, fertilizer or lime covers (1600 m2). */
export const CELLS_PER_BAG = 100;

/** Ground state codes, one per cell. */
export const STUBBLE = 0,
  CULTIVATED = 1,
  PLOWED = 2,
  SOWN = 3,
  GROWING_1 = 4,
  GROWING_4 = 7,
  RIPE = 8,
  HARVESTED = 9;

/** Bonus bits, one byte per cell. */
const FERTILIZED = 1,
  ROLLED = 2,
  PLOW_SHIFT = 2,
  PLOW_MASK = 0b1100,
  LIME_SHIFT = 4,
  LIME_MASK = 0b110000;
/** Plowing and lime keep helping for this many harvests. */
export const LASTING_HARVESTS = 3;

/** Yield bonuses: doing it right pays. */
export const BONUS = {
  plowed: 0.15,
  fertilized: 0.2,
  rolled: 0.05,
  limed: 0.1,
};

export type FieldDef = {
  id: string;
  number: number;
  rect: Rect;
  cols: number;
  rows: number;
  price: number;
  /** Where the "Field N" sign stands, just outside the corner nearest home. */
  sign: { x: number; z: number };
};

/**
 * Eight fields on open ground west and south of the hub, smallest and
 * cheapest nearest home. Every rectangle was picked by a search that keeps it
 * clear of roads, the rail spur, mud pits, the lake, ramps, land plots,
 * treestands and the animal force field (see __tests__/fields.test.ts).
 */
const FIELD_RECTS: readonly Rect[] = [
  { minX: -592, maxX: -560, minZ: -80, maxZ: -40 },
  { minX: -488, maxX: -440, minZ: 76, maxZ: 108 },
  { minX: -596, maxX: -560, minZ: 16, maxZ: 68 },
  { minX: -636, maxX: -576, minZ: -136, maxZ: -96 },
  { minX: -684, maxX: -640, minZ: -80, maxZ: -16 },
  { minX: -628, maxX: -556, minZ: 148, maxZ: 196 },
  { minX: -772, maxX: -720, minZ: -108, maxZ: -28 },
  { minX: -720, maxX: -660, minZ: 128, maxZ: 216 },
];
/** Price per square meter of field, rounded to a friendly $500. */
const PRICE_PER_M2 = 3;
const HOME = { x: -437, z: -48 };

export const FIELDS: readonly FieldDef[] = FIELD_RECTS.map((rect, i) => {
  const width = rect.maxX - rect.minX,
    depth = rect.maxZ - rect.minZ;
  // The corner closest to the hub, nudged 2 m outside so it never sits on crops.
  const cx = Math.abs(rect.minX - HOME.x) < Math.abs(rect.maxX - HOME.x),
    cz = Math.abs(rect.minZ - HOME.z) < Math.abs(rect.maxZ - HOME.z);
  return {
    id: `field-${i + 1}`,
    number: i + 1,
    rect,
    cols: width / CELL,
    rows: depth / CELL,
    price: Math.round((width * depth * PRICE_PER_M2) / 500) * 500,
    sign: {
      x: cx ? rect.minX - 2 : rect.maxX + 2,
      z: cz ? rect.minZ - 2 : rect.maxZ + 2,
    },
  };
});
export const MAX_FIELD_CELLS = Math.max(...FIELDS.map((f) => f.cols * f.rows));

export function findField(id: string): FieldDef | undefined {
  return FIELDS.find((f) => f.id === id);
}

/** The field a point is standing in, or null on open ground. */
export function fieldAt(x: number, z: number): FieldDef | null {
  for (const f of FIELDS)
    if (
      x >= f.rect.minX &&
      x < f.rect.maxX &&
      z >= f.rect.minZ &&
      z < f.rect.maxZ
    )
      return f;
  return null;
}

/** What the save keeps for one field. Missing means never bought. */
export type SavedField = {
  owned: boolean;
  /** base64 of one ground state byte per cell. */
  cells: string;
  /** base64 of one bonus byte per cell. */
  bonus: string;
  /** The crop growing here, or the one planned for the next sowing. */
  cropId: CropId | null;
  /** Game day the current crop went in. Every sown cell grows on this clock. */
  sownDay: number;
  /** Cells left in the open bag of seed, fertilizer and lime for this field. */
  seedLeft: number;
  fertLeft: number;
  limeLeft: number;
  /** How many cells have been harvested here, ever. Just for bragging. */
  harvested: number;
};

/** A field decoded for work: the save fields plus live byte grids. */
export type LiveField = Omit<SavedField, "cells" | "bonus"> & {
  def: FieldDef;
  cells: Uint8Array;
  bonus: Uint8Array;
};

export function encodeBytes(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
  return btoa(text);
}
export function decodeBytes(text: string, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let raw = "";
  try {
    raw = atob(text);
  } catch {
    return out;
  }
  for (let i = 0; i < Math.min(length, raw.length); i++)
    out[i] = raw.charCodeAt(i);
  return out;
}

export function newSavedField(def: FieldDef, owned = false): SavedField {
  const empty = new Uint8Array(def.cols * def.rows);
  return {
    owned,
    cells: encodeBytes(empty),
    bonus: encodeBytes(empty),
    cropId: null,
    sownDay: 0,
    seedLeft: 0,
    fertLeft: 0,
    limeLeft: 0,
    harvested: 0,
  };
}

export function decodeField(def: FieldDef, saved?: SavedField): LiveField {
  const s = saved ?? newSavedField(def);
  const n = def.cols * def.rows;
  const cells = decodeBytes(s.cells, n);
  // A corrupt or hand-edited code falls back to plain stubble.
  for (let i = 0; i < n; i++) if (cells[i] > HARVESTED) cells[i] = STUBBLE;
  return {
    ...s,
    def,
    cells,
    bonus: decodeBytes(s.bonus, n),
  };
}

export function encodeField(f: LiveField): SavedField {
  return {
    owned: f.owned,
    cells: encodeBytes(f.cells),
    bonus: encodeBytes(f.bonus),
    cropId: f.cropId,
    sownDay: f.sownDay,
    seedLeft: f.seedLeft,
    fertLeft: f.fertLeft,
    limeLeft: f.limeLeft,
    harvested: f.harvested,
  };
}

/** Center of cell (col, row) in world meters. */
export function cellCenter(def: FieldDef, col: number, row: number) {
  return {
    x: def.rect.minX + (col + 0.5) * CELL,
    z: def.rect.minZ + (row + 0.5) * CELL,
  };
}

/**
 * Every cell under a tool of `width` meters centered at (x, z) and facing
 * `heading` (forward is (sin h, cos h), the same as the hitch). The swath is
 * one cell deep, and never narrower than one cell, so a 3 m plow driven down
 * the line between two rows still works both rows instead of skipping them.
 * Calls `visit` with each cell index; allocates nothing.
 */
export function forEachCellUnder(
  def: FieldDef,
  x: number,
  z: number,
  width: number,
  heading: number,
  visit: (index: number) => boolean | void,
): void {
  const halfAcross = Math.max(width / 2, CELL / 2),
    halfAlong = CELL / 2;
  const fx = Math.sin(heading),
    fz = Math.cos(heading);
  const reach = halfAcross + halfAlong;
  const c0 = Math.max(0, Math.floor((x - reach - def.rect.minX) / CELL)),
    c1 = Math.min(def.cols - 1, Math.floor((x + reach - def.rect.minX) / CELL)),
    r0 = Math.max(0, Math.floor((z - reach - def.rect.minZ) / CELL)),
    r1 = Math.min(def.rows - 1, Math.floor((z + reach - def.rect.minZ) / CELL));
  const eps = 1e-6;
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) {
      const dx = def.rect.minX + (col + 0.5) * CELL - x,
        dz = def.rect.minZ + (row + 0.5) * CELL - z;
      const along = dx * fx + dz * fz,
        across = dx * fz - dz * fx;
      if (
        Math.abs(along) <= halfAlong + eps &&
        Math.abs(across) <= halfAcross + eps
      )
        if (visit(row * def.cols + col) === false) return;
    }
}

const isCrop = (code: number) => code >= SOWN && code <= RIPE;
const plowLeft = (b: number) => (b & PLOW_MASK) >> PLOW_SHIFT;
const limeLeft = (b: number) => (b & LIME_MASK) >> LIME_SHIFT;

/** Does this pass have anything to do on this cell? */
function workChanges(work: ImplementWork, code: number, bonus: number) {
  switch (work) {
    case "cultivate":
      return code === STUBBLE || code === HARVESTED || code === PLOWED;
    case "plow":
      return (
        code === STUBBLE ||
        code === HARVESTED ||
        code === CULTIVATED ||
        (code === PLOWED && plowLeft(bonus) < LASTING_HARVESTS)
      );
    case "sow":
      return code === CULTIVATED || code === PLOWED;
    case "fertilize":
      // Crops are never hurt: fertilizer only feeds ground or young plants.
      return code >= CULTIVATED && code <= GROWING_4 && !(bonus & FERTILIZED);
    case "roll":
      return code >= CULTIVATED && code <= GROWING_1 && !(bonus & ROLLED);
    default:
      return false;
  }
}

export type WorkOptions = {
  /** Most cells this pass may change, for seed or fertilizer on hand. */
  limit?: number;
  /** Game day, so a new sowing starts the growth clock. */
  day?: number;
  /** Crop to sow. Required for "sow". */
  cropId?: CropId;
};

/**
 * Work the ground under one implement pass. Returns how many cells changed.
 *
 * Forgiving on purpose: no pass ever destroys a growing crop. Cultivating or
 * plowing only touches bare ground, sowing needs worked ground, and
 * fertilizer and the roller only help.
 */
export function applyWork(
  field: LiveField,
  work: ImplementWork,
  x: number,
  z: number,
  width: number,
  heading: number,
  options: WorkOptions = {},
): number {
  if (work === "haul" || work === "spread") return 0;
  if (work === "sow" && !findCrop(options.cropId)) return 0;
  const limit = options.limit ?? Infinity;
  if (limit <= 0) return 0;
  let changed = 0;
  // Sowing into a field with nothing growing starts a fresh crop clock.
  if (work === "sow" && !field.cells.some(isCrop)) {
    field.cropId = options.cropId!;
    field.sownDay = options.day ?? field.sownDay;
  }
  if (work === "sow" && field.cropId !== options.cropId) return 0;
  forEachCellUnder(field.def, x, z, width, heading, (i) => {
    if (!workChanges(work, field.cells[i], field.bonus[i])) return;
    if (work === "cultivate") field.cells[i] = CULTIVATED;
    if (work === "plow") {
      field.cells[i] = PLOWED;
      field.bonus[i] =
        (field.bonus[i] & ~PLOW_MASK) | (LASTING_HARVESTS << PLOW_SHIFT);
    }
    if (work === "sow") field.cells[i] = SOWN;
    if (work === "fertilize") field.bonus[i] |= FERTILIZED;
    if (work === "roll") field.bonus[i] |= ROLLED;
    changed++;
    if (changed >= limit) return false;
  });
  return changed;
}

/**
 * Spread lime under the sprayer. It rides along with fertilizer, sweetens the
 * soil and keeps helping for a few harvests. Returns how many cells changed.
 */
export function applyLime(
  field: LiveField,
  x: number,
  z: number,
  width: number,
  heading: number,
  limit = Infinity,
): number {
  let changed = 0;
  if (limit <= 0) return 0;
  forEachCellUnder(field.def, x, z, width, heading, (i) => {
    const b = field.bonus[i];
    if (limeLeft(b) > 0) return;
    field.bonus[i] = (b & ~LIME_MASK) | (LASTING_HARVESTS << LIME_SHIFT);
    changed++;
    if (changed >= limit) return false;
  });
  return changed;
}

/** How many cells a pass here would change, without changing them. */
export function workableCells(
  field: LiveField,
  work: ImplementWork,
  x: number,
  z: number,
  width: number,
  heading: number,
): number {
  let n = 0;
  forEachCellUnder(field.def, x, z, width, heading, (i) => {
    if (workChanges(work, field.cells[i], field.bonus[i])) n++;
  });
  return n;
}

/** The yield multiplier one cell earns from its bonus bits. */
export function yieldMultiplier(bonus: number): number {
  return (
    1 +
    (plowLeft(bonus) > 0 ? BONUS.plowed : 0) +
    (bonus & FERTILIZED ? BONUS.fertilized : 0) +
    (bonus & ROLLED ? BONUS.rolled : 0) +
    (limeLeft(bonus) > 0 ? BONUS.limed : 0)
  );
}

export type HarvestResult = {
  liters: number;
  cells: number;
  cropId: CropId | null;
};

/**
 * Harvest the ripe cells under a combine header. Liters come from the crop's
 * yield times each cell's bonuses; `room` stops at a full tank, leaving the
 * rest standing for the next trip.
 */
export function harvestAt(
  field: LiveField,
  x: number,
  z: number,
  width: number,
  heading = 0,
  room = Infinity,
): HarvestResult {
  const crop = findCrop(field.cropId);
  const result: HarvestResult = {
    liters: 0,
    cells: 0,
    cropId: crop?.id ?? null,
  };
  if (!crop || room <= 0) return result;
  forEachCellUnder(field.def, x, z, width, heading, (i) => {
    if (field.cells[i] !== RIPE) return;
    const liters = cellLiters(crop, field.bonus[i]);
    if (result.liters + liters > room) return false;
    result.liters += liters;
    result.cells++;
    field.cells[i] = HARVESTED;
    const b = field.bonus[i];
    // Fertilizer and rolling are used up; plowing and lime last a few harvests.
    field.bonus[i] =
      (Math.max(0, plowLeft(b) - 1) << PLOW_SHIFT) |
      (Math.max(0, limeLeft(b) - 1) << LIME_SHIFT);
  });
  field.harvested += result.cells;
  result.liters = Math.round(result.liters);
  return result;
}

/** Liters from one ripe cell. */
export function cellLiters(crop: Crop, bonus: number): number {
  return crop.yieldPerM2 * CELL_AREA * yieldMultiplier(bonus);
}

/** Growth stage for a crop sown on `sownDay`, on `day`: SOWN up to RIPE. */
export function stageFor(crop: Crop, sownDay: number, day: number): number {
  const grown = (day - sownDay) / crop.growthDays;
  if (!(grown > 0)) return SOWN;
  if (grown >= 1) return RIPE;
  // Four growing stages between sowing and ripe.
  return Math.min(GROWING_4, GROWING_1 + Math.floor(grown * 4));
}

/**
 * Move every planted cell to the stage it should be at on `day`. Crops never
 * die and never go backward, so this is safe to run as often as you like.
 * Returns how many cells changed.
 */
export function advanceGrowth(field: LiveField, day: number): number {
  const crop = findCrop(field.cropId);
  if (!crop) return 0;
  const stage = stageFor(crop, field.sownDay, day);
  let changed = 0;
  for (let i = 0; i < field.cells.length; i++) {
    const code = field.cells[i];
    if (code >= SOWN && code < stage) {
      field.cells[i] = stage;
      changed++;
    }
  }
  return changed;
}

export type FieldProgress = {
  total: number;
  bare: number;
  worked: number;
  growing: number;
  ripe: number;
  harvested: number;
  /** 0..1, how far the crop on this field has grown. */
  grown: number;
};

/** A quick count of what the field is doing, for signs and hints. */
export function fieldProgress(field: LiveField): FieldProgress {
  const out: FieldProgress = {
    total: field.cells.length,
    bare: 0,
    worked: 0,
    growing: 0,
    ripe: 0,
    harvested: 0,
    grown: 0,
  };
  let stages = 0;
  for (const code of field.cells) {
    if (code === STUBBLE) out.bare++;
    else if (code === CULTIVATED || code === PLOWED) out.worked++;
    else if (code === RIPE) out.ripe++;
    else if (code === HARVESTED) out.harvested++;
    else out.growing++;
    if (isCrop(code)) stages += code - SOWN;
  }
  const planted = out.growing + out.ripe;
  out.grown = planted ? stages / (planted * (RIPE - SOWN)) : 0;
  return out;
}

/** True when anything is planted, growing or ripe here. */
export function hasCrop(field: LiveField): boolean {
  return field.cells.some(isCrop);
}

/* -------------------------------------------------------------------------
 * Machines that carry grain.
 * ---------------------------------------------------------------------- */

/** Self-propelled harvesters: tank size in liters and header width in meters. */
export const COMBINES: Record<string, { tank: number; header: number }> = {
  combine: { tank: 8000, header: 6 },
  bigcombine: { tank: 14000, header: 9 },
};
export const isCombine = (type: string) => Object.hasOwn(COMBINES, type);

/** Liters a machine can hold: a combine tank or a grain trailer. 0 for anything else. */
export function grainCapacity(type: string): number {
  if (isCombine(type)) return COMBINES[type].tank;
  const spec = implementSpec(type);
  return spec?.work === "haul" ? (spec.capacity ?? 0) : 0;
}

/**
 * Every tree, rock and grass tuft standing inside a field, by the id the
 * scenery uses. Buying the field clears them, so the farmer gets bare ground.
 * Scenery is placed from the world seed, so this is the same list every time.
 */
export function fieldScenery(def: FieldDef): string[] {
  const { minX, maxX, minZ, maxZ } = def.rect;
  const first = chunkCoordsFor(minX - 2, minZ - 2),
    last = chunkCoordsFor(maxX + 2, maxZ + 2);
  const ids: string[] = [];
  for (let cx = first.cx; cx <= last.cx; cx++)
    for (let cz = first.cz; cz <= last.cz; cz++) {
      const placed = propsForChunk(cx, cz);
      for (const [kind, items] of [
        ["tree", placed.trees],
        ["rock", placed.rocks],
        ["grass", placed.grass],
      ] as const)
        for (const p of items)
          // A 2 m skirt, so a trunk on the edge never pokes into the crop.
          if (
            p.x > minX - 2 &&
            p.x < maxX + 2 &&
            p.z > minZ - 2 &&
            p.z < maxZ + 2
          )
            ids.push(sceneryId(kind, p));
    }
  return ids;
}

/** The farm silo holds this many liters, all crops together. */
export const SILO_CAPACITY = 250_000;
/** "6,200 L" for prompts and hints. */
export const litersLabel = (liters: number) =>
  `${Math.round(liters).toLocaleString("en-US")} L`;

/** How many cells under the sprayer still want lime. Read only. */
export function limeableCells(
  field: LiveField,
  x: number,
  z: number,
  width: number,
  heading: number,
): number {
  let n = 0;
  forEachCellUnder(field.def, x, z, width, heading, (i) => {
    if (limeLeft(field.bonus[i]) === 0) n++;
  });
  return n;
}
