/**
 * What harvesting and mowing leave behind this session: FS25-style swaths
 * (a straw windrow out the back of a combine, a grass windrow behind the
 * mower) and the dust/chaff cloud around a working header. Not saved: a
 * fresh session starts with tidy fields. components/HarvestFx.tsx draws it.
 */

export type SwathKind = "straw" | "hay";
export type SwathPiece = { x: number; z: number; heading: number; width: number; kind: SwathKind };

/** Most pieces kept; the oldest fall off (one draw call either way). */
export const MAX_SWATH = 700;
/** A new piece every this many meters of travel. */
export const SWATH_STEP = 1.1;
/** Straw falls this far behind the combine's middle, meters. */
export const STRAW_BEHIND = 4.6;

type FxState = {
  pieces: SwathPiece[];
  /** Bumped whenever pieces change, so the drawing knows to rebuild. */
  version: number;
  /** The last cut, for the dust cloud. */
  dust: { x: number; z: number; heading: number; width: number; at: number; kind: SwathKind } | null;
  last: Partial<Record<SwathKind, { x: number; z: number }>>;
};
const shared = globalThis as typeof globalThis & { __fw3dHarvestFx?: FxState };
export const harvestFx: FxState = (shared.__fw3dHarvestFx ??= { pieces: [], version: 0, dust: null, last: {} });

const now = () => (typeof performance === "undefined" ? Date.now() : performance.now());

/** Lay a swath piece at (x, z) if we moved far enough since the last one. */
export function laySwath(x: number, z: number, heading: number, width: number, kind: SwathKind): boolean {
  const last = harvestFx.last[kind];
  const d = last ? Math.hypot(x - last.x, z - last.z) : 0;
  if (last && d < SWATH_STEP) return false;
  harvestFx.last[kind] = { x, z };
  // Cuts come a few meters apart (one field cell at a time): fill the gap so
  // the windrow is one unbroken line, not a row of lumps.
  const fill = last && d < 9 ? Math.floor(d / SWATH_STEP) : 1;
  for (let i = fill - 1; i >= 0; i--) {
    const t = i / fill;
    harvestFx.pieces.push({ x: x + ((last?.x ?? x) - x) * t, z: z + ((last?.z ?? z) - z) * t, heading, width, kind });
  }
  if (harvestFx.pieces.length > MAX_SWATH) harvestFx.pieces.splice(0, harvestFx.pieces.length - MAX_SWATH);
  harvestFx.version++;
  return true;
}

/** A combine just cut crop: dust at the header, a straw windrow out the back. */
export function harvestCut(x: number, z: number, heading: number, header: number) {
  const fx = Math.sin(heading),
    fz = Math.cos(heading);
  harvestFx.dust = { x: x + fx * 3.6, z: z + fz * 3.6, heading, width: header, at: now(), kind: "straw" };
  // Straw comes out of the chopper as a windrow about a third of the header wide.
  laySwath(x - fx * STRAW_BEHIND, z - fz * STRAW_BEHIND, heading, Math.max(1.2, header * 0.28), "straw");
}

/** The mower just cut grass: clippings fly, and a grass windrow lies behind it. */
export function mowCut(x: number, z: number, heading: number, width = 2.1) {
  harvestFx.dust = { x, z, heading, width, at: now(), kind: "hay" };
  laySwath(x, z, heading, width * 0.55, "hay");
}

/** Forget everything (a new game). */
export function clearHarvestFx() {
  harvestFx.pieces = [];
  harvestFx.last = {};
  harvestFx.dust = null;
  harvestFx.version++;
}
