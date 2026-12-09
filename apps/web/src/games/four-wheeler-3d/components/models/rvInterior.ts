/**
 * The walk-in room for "Enter RV": the same Class C coach as the RV model
 * (heavyBodies.ts rvCoach), at walking scale. A narrow coach 2.3 m wide and
 * 7.2 m long with the cab up front: the dinette booth facing the kitchenette
 * (sink, stove, cabinets), the fridge, a couch, the entry door, the bathroom
 * behind its own door, a wardrobe, and the bed across the back. Overhead
 * cabinets run both walls, curtains hang by every window, and lights dot the
 * ceiling. Built once and shared (never per mount).
 *
 * Local meters: floor at y = 0, +Z toward the cab, X across.
 */
import * as THREE from "three";
import { lathe } from "./shapes";
import { MeterKit } from "./carBodies";
import { mergeBuckets, type Buckets } from "./vehicleParts";
import type { InteriorSlide } from "../../lib/rvExtras";

export const RV_ROOM = { halfX: 1.15, front: 3.6, back: -3.6, ceiling: 2.15 };

/** Where the room's actions are (same ids as the house, so they all still work). */
export const RV_STATIONS = [
  { id: "home:exit", label: "Go outside", x: 0.75, z: -0.55 },
  { id: "home:eat", label: "Eat a meal · $100", x: -0.15, z: 2.7 },
  { id: "home:rest", label: "Choose wake-up time", x: 0, z: -1.95 },
  { id: "home:closet", label: "Change your clothes", x: -0.35, z: -0.8 },
];

/** Solid furniture and walls, as [x, y, z, halfX, halfY, halfZ]. */
export const RV_COLLIDERS: [number, number, number, number, number, number][] = [
  [0, -0.1, 0, RV_ROOM.halfX, 0.1, 3.8],
  [-RV_ROOM.halfX - 0.05, 1.1, 0, 0.05, 1.2, 3.8],
  [RV_ROOM.halfX + 0.05, 1.1, 0, 0.05, 1.2, 3.8],
  [0, 1.1, RV_ROOM.back - 0.05, RV_ROOM.halfX, 1.2, 0.05],
  [0, 1.1, RV_ROOM.front + 0.05, RV_ROOM.halfX, 1.2, 0.05],
  // Dinette, kitchen counter, fridge, couch, bathroom, wardrobe, bed.
  [-0.71, 0.45, 2.7, 0.42, 0.45, 0.75],
  [0.84, 0.45, 2.65, 0.3, 0.45, 0.8],
  [0.84, 0.85, 1.4, 0.3, 0.85, 0.3],
  [-0.86, 0.35, 0.6, 0.28, 0.35, 0.8],
  [0.64, 1.1, -1.55, 0.5, 1.1, 0.5],
  [-0.84, 1.0, -1.25, 0.3, 1.0, 0.6],
  [0, 0.3, -2.95, RV_ROOM.halfX, 0.3, 0.65],
];

/** "rv": the motorhome, its cab up front. "camper": the travel trailer, a front window instead. */
export type CoachVariant = "rv" | "camper";
const PARTS = new Map<CoachVariant, Record<string, THREE.BufferGeometry>>();
/** The coach's merged parts, by finish (walls are "paint"). */
export function rvInteriorParts(variant: CoachVariant = "rv") {
  let parts = PARTS.get(variant);
  if (!parts) {
    parts = mergeBuckets(build(variant));
    PARTS.set(variant, parts);
  }
  return parts;
}

function build(variant: CoachVariant): Buckets {
  return buildRoom(variant, []).room;
}

/**
 * The room with some sections built as slide-outs: each listed section's
 * outer wall, window, overhead cabinet and furniture go in its own buckets
 * (they move out together), and the room gets an open "pocket" behind each
 * one (floor, end walls, ceiling) that shows as the slide comes out.
 */
function buildRoom(variant: CoachVariant, slides: readonly InteriorSlide[]) {
  const b: Buckets = {};
  const k = new MeterKit(b);
  const slideBuckets: Partial<Record<InteriorSlide, Buckets>> = {};
  const kits: Partial<Record<InteriorSlide, MeterKit>> = {};
  for (const id of slides) kits[id] = new MeterKit((slideBuckets[id] = {}));
  /** The kit a section's furniture goes in: its slide's when it slides, else the room's. */
  const kitFor = (id: InteriorSlide) => kits[id] ?? k;
  const { halfX, front, back, ceiling } = RV_ROOM;
  const len = front - back;
  const wins = [2.9, 1.55, 0.2, -1.3];
  const winLo = 0.95,
    winHi = 1.5;
  // Floor, ceiling and the back wall.
  k.box("wood", [halfX * 2, 0.06, len], [0, -0.03, 0], 0.005);
  // The ceiling faces down only, so when the follow camera rises above the
  // low roof it looks straight down into the coach (a dollhouse view).
  k.add("paint", new THREE.PlaneGeometry(halfX * 2, len).rotateX(Math.PI / 2).translate(0, ceiling, 0).toNonIndexed());
  k.box("paint", [halfX * 2, ceiling, 0.06], [0, ceiling / 2, back - 0.03], 0.01);
  // Side walls with real window openings, the pane and a bright sky behind.
  k.sides((s) => {
    // The slide side is built in sections below.
    if (s === SLIDE_SIDE && slides.length) return;
    const x = s * (halfX + 0.03);
    k.box("paint", [0.06, winLo, len], [x, winLo / 2, 0], 0.01);
    k.box("paint", [0.06, ceiling - winHi, len], [x, (ceiling + winHi) / 2, 0], 0.01);
    const edges = [front, ...wins.flatMap((z) => [z + 0.4, z - 0.4]), back];
    for (let i = 0; i < edges.length; i += 2)
      if (edges[i] - edges[i + 1] > 0.01)
        k.box("paint", [0.06, winHi - winLo, edges[i] - edges[i + 1]], [x, (winHi + winLo) / 2, (edges[i] + edges[i + 1]) / 2], 0.01);
    for (const z of wins) {
      k.box("glass", [0.01, winHi - winLo, 0.8], [x, (winHi + winLo) / 2, z], 0.005);
      k.box("sky", [0.01, winHi - winLo, 0.8], [s * (halfX + 0.12), (winHi + winLo) / 2, z], 0.005);
      for (const dz of [0.45, -0.45]) k.box("cushion", [0.05, winHi - winLo + 0.15, 0.12], [s * (halfX - 0.04), (winHi + winLo) / 2, z + dz], 0.02);
    }
    // Overhead cabinets with their doors and pulls.
    k.box("wood", [0.36, 0.42, len - 1.4], [s * (halfX - 0.18), 1.82, 0.3], 0.02);
    for (let z = front - 0.3; z > back + 1.4; z -= 0.55) {
      k.box("gap", [0.005, 0.38, 0.006], [s * (halfX - 0.362), 1.82, z - 0.27], 0.001);
      k.box("metal", [0.012, 0.02, 0.1], [s * (halfX - 0.37), 1.68, z], 0.004);
    }
  });
  if (slides.length) slideWall(k, kits, slides, wins, winLo, winHi);
  // The switch panel by the door: slides and awnings (components/ui/RvSwitchButtons.tsx).
  k.box("trim", [0.03, 0.3, 0.22], [halfX - 0.015, 1.35, 0.15], 0.02);
  k.box("dark", [0.035, 0.22, 0.15], [halfX - 0.02, 1.35, 0.15], 0.015);
  for (const [dy, key] of [
    [0.05, "lamp"],
    [-0.05, "amber"],
  ] as const)
    k.box(key, [0.04, 0.05, 0.08], [halfX - 0.025, 1.35 + dy, 0.15], 0.01);
  // Ceiling lights.
  for (let z = front - 0.7; z > back + 0.4; z -= 1.4) k.add("lamp", lathe([[0.1, 0], [0.09, -0.025], [0, -0.03]], [0, ceiling - 0.02, z], "y", 14));

  if (variant === "rv") {
    // Up front, the cab seen past the dinette: dash, two seats, windshield.
    k.box("paint", [halfX * 2, 1.0, 0.06], [-0, 0.5, front + 0.03], 0.01);
    k.box("cabin", [halfX * 2 - 0.2, 0.3, 0.5], [0, 1.05, front + 0.95], 0.05);
    k.box("glass", [halfX * 2 - 0.2, 0.8, 0.02], [0, 1.6, front + 1.25], 0.02, [-0.5, 0, 0]);
    k.box("sky", [halfX * 2, 0.9, 0.02], [0, 1.7, front + 1.4], 0.01, [-0.5, 0, 0]);
    k.sides((s) => {
      k.box("seat", [0.5, 0.12, 0.5], [s * 0.5, 0.55, front + 0.35], 0.05);
      k.box("seat", [0.5, 0.65, 0.12], [s * 0.5, 0.95, front + 0.1], 0.05);
    });
  } else {
    // A travel trailer's front wall: a wide window over the dinette with a
    // pleated shade, and the propane-locker bulge outside it.
    k.box("paint", [halfX * 2, winLo, 0.06], [0, winLo / 2, front + 0.03], 0.01);
    k.box("paint", [halfX * 2, ceiling - winHi, 0.06], [0, (ceiling + winHi) / 2, front + 0.03], 0.01);
    k.sides((s) => k.box("paint", [0.45, winHi - winLo, 0.06], [s * (halfX - 0.225), (winHi + winLo) / 2, front + 0.03], 0.01));
    k.box("glass", [halfX * 2 - 0.9, winHi - winLo, 0.01], [0, (winHi + winLo) / 2, front + 0.01], 0.005);
    k.box("sky", [halfX * 2, 0.9, 0.01], [0, (winHi + winLo) / 2, front + 0.15], 0.005);
    k.box("cushion", [halfX * 2 - 0.9, 0.12, 0.04], [0, winHi - 0.06, front - 0.04], 0.02);
  }

  // Dinette (left): two benches facing each other and the table.
  let f = kitFor("dinette");
  for (const [z, face] of [
    [3.25, -1],
    [2.15, 1],
  ] as const) {
    f.box("wood", [0.8, 0.4, 0.5], [-0.71, 0.2, z], 0.02);
    f.box("cushion", [0.8, 0.12, 0.46], [-0.71, 0.46, z + face * 0.03], 0.04);
    f.box("cushion", [0.8, 0.55, 0.12], [-0.71, 0.8, z - face * 0.2], 0.04);
  }
  f.box("trim", [0.76, 0.04, 0.62], [-0.71, 0.74, 2.7], 0.015);
  f.tube("metal", [-0.65, 0, 2.7], [-0.65, 0.72, 2.7], 0.025);
  // Kitchenette (right): counter, sink and faucet, stove, cabinet doors.
  k.box("wood", [0.6, 0.88, 1.6], [0.84, 0.44, 2.65], 0.02);
  k.box("trim", [0.64, 0.04, 1.62], [0.84, 0.9, 2.65], 0.01);
  k.box("metal", [0.42, 0.03, 0.44], [0.84, 0.905, 3.05], 0.02);
  k.box("gap", [0.36, 0.03, 0.38], [0.84, 0.91, 3.05], 0.02);
  k.tube("chrome", [1.06, 0.92, 3.05], [1.06, 1.17, 3.05], 0.012);
  k.tube("chrome", [1.06, 1.17, 3.05], [0.9, 1.14, 3.05], 0.01);
  k.box("dark", [0.52, 0.02, 0.52], [0.84, 0.93, 2.3], 0.01);
  for (const dz of [-0.12, 0.12]) k.add("metal", lathe([[0.08, 0], [0.08, 0.008], [0.06, 0.012]], [0.84, 0.94, 2.3 + dz], "y", 14));
  for (let z = 3.3; z > 1.9; z -= 0.4) {
    k.box("gap", [0.006, 0.75, 0.006], [0.535, 0.42, z - 0.2], 0.001);
    k.box("metal", [0.012, 0.08, 0.012], [0.53, 0.6, z - 0.1], 0.004);
  }
  // Fridge.
  k.box("trim", [0.6, 1.68, 0.6], [0.84, 0.84, 1.4], 0.03);
  k.box("gap", [0.006, 0.006, 0.58], [0.535, 1.15, 1.4], 0.001);
  k.tube("metal", [0.52, 0.9, 1.15], [0.52, 1.4, 1.15], 0.012);
  // Couch (left).
  f = kitFor("couch");
  f.box("cushion", [0.55, 0.42, 1.6], [-0.86, 0.21, 0.6], 0.06);
  f.box("cushion", [0.18, 0.5, 1.6], [-1.05, 0.65, 0.6], 0.06);
  for (const dz of [-0.85, 0.85]) f.box("cushion", [0.55, 0.3, 0.12], [-0.86, 0.55, 0.6 + dz], 0.05);
  // Entry door in the right wall, with its window and handle.
  k.box("trim", [0.04, 1.9, 0.7], [halfX - 0.01, 0.95, -0.55], 0.01);
  k.box("glass", [0.01, 0.35, 0.3], [halfX - 0.035, 1.5, -0.55], 0.005);
  k.add("chrome", lathe([[0.025, 0], [0.025, 0.04], [0, 0.045]], [halfX - 0.04, 1.0, -0.3], "x", 10).rotateY(Math.PI));
  // Bathroom (right, behind the entry): partition and its door.
  k.box("trim", [0.06, ceiling, 1.0], [0.14, ceiling / 2, -1.55], 0.01);
  k.box("trim", [halfX - 0.14, ceiling, 0.06], [(halfX + 0.14) / 2, ceiling / 2, -1.05], 0.01);
  k.box("wood", [0.62, 1.9, 0.03], [(halfX + 0.14) / 2, 0.97, -1.015], 0.01);
  k.add("chrome", lathe([[0.025, 0], [0.025, 0.03], [0, 0.035]], [(halfX + 0.14) / 2 - 0.22, 1.0, -0.995], "z", 10));
  // Wardrobe (left) with two doors.
  f = kitFor("wardrobe");
  f.box("wood", [0.6, 2.0, 1.2], [-0.84, 1.0, -1.25], 0.02);
  f.box("gap", [0.006, 1.9, 0.006], [-0.535, 1.0, -1.25], 0.001);
  for (const dz of [-0.08, 0.08]) f.box("metal", [0.012, 0.12, 0.012], [-0.53, 1.05, -1.25 + dz], 0.004);
  // The bed across the back: base, mattress, quilt, pillows, headboard.
  k.box("wood", [halfX * 2 - 0.04, 0.4, 1.3], [0, 0.2, -2.95], 0.02);
  k.box("trim", [halfX * 2 - 0.1, 0.2, 1.25], [0, 0.5, -2.95], 0.06);
  k.box("red", [halfX * 2 - 0.08, 0.06, 0.9], [0, 0.62, -2.75], 0.03);
  for (const x of [-0.5, 0.5]) k.box("trim", [0.6, 0.14, 0.32], [x, 0.67, -3.4], 0.06);
  k.box("wood", [halfX * 2, 0.6, 0.06], [0, 0.8, back + 0.06], 0.02);
  return { room: b, slides: slideBuckets };
}

// ---------------------------------------------------------------------------
// Slide-outs (lib/rvExtras.ts): the dinette, the couch and the wardrobe wall
// slide out on the -x side, away from the door, and the room gets wider.
// ---------------------------------------------------------------------------

/** The wall the slides are in (the door is on +x). */
export const SLIDE_SIDE = -1;
/** Each section along the room (z0..z1) and how far it slides out. */
export const INTERIOR_SLIDE_SPANS: Record<InteriorSlide, { z0: number; z1: number; depth: number }> = {
  dinette: { z0: 1.88, z1: 3.55, depth: 0.8 },
  couch: { z0: -0.42, z1: 1.6, depth: 0.8 },
  wardrobe: { z0: -1.95, z1: -0.55, depth: 0.7 },
};
/** Which station rides out with which slide. */
const STATION_SLIDE: Record<string, InteriorSlide> = { "home:eat": "dinette", "home:closet": "wardrobe" };

/** The -x wall when some of it slides: fixed pieces between, and a slide wall for each section. */
function slideWall(
  k: MeterKit,
  kits: Partial<Record<InteriorSlide, MeterKit>>,
  slides: readonly InteriorSlide[],
  wins: number[],
  winLo: number,
  winHi: number,
) {
  const { halfX, front, back, ceiling } = RV_ROOM;
  const s = SLIDE_SIDE,
    x = s * (halfX + 0.03);
  const spans = slides.map((id) => ({ id, ...INTERIOR_SLIDE_SPANS[id] })).sort((a, b) => a.z0 - b.z0);
  // Fixed wall between the slides (and windows that fit wholly in a piece).
  const pieces: [number, number][] = [];
  let at = back;
  for (const sp of spans) {
    if (sp.z0 > at) pieces.push([at, sp.z0]);
    at = sp.z1;
  }
  if (front > at) pieces.push([at, front]);
  const cabinet: [number, number] = [back + 1.0, front - 0.4];
  const wall = (kit: MeterKit, wx: number, z0: number, z1: number, windowAt: number[]) => {
    const len = z1 - z0,
      mid = (z0 + z1) / 2;
    kit.box("paint", [0.06, winLo, len], [wx, winLo / 2, mid], 0.01);
    kit.box("paint", [0.06, ceiling - winHi, len], [wx, (ceiling + winHi) / 2, mid], 0.01);
    const edges = [z1, ...windowAt.flatMap((z) => [z + 0.4, z - 0.4]), z0];
    for (let i = 0; i < edges.length; i += 2)
      if (edges[i] - edges[i + 1] > 0.01) kit.box("paint", [0.06, winHi - winLo, edges[i] - edges[i + 1]], [wx, (winHi + winLo) / 2, (edges[i] + edges[i + 1]) / 2], 0.01);
    for (const z of windowAt) {
      kit.box("glass", [0.01, winHi - winLo, 0.8], [wx, (winHi + winLo) / 2, z], 0.005);
      kit.box("sky", [0.01, winHi - winLo, 0.8], [wx + s * 0.09, (winHi + winLo) / 2, z], 0.005);
      for (const dz of [0.45, -0.45]) kit.box("cushion", [0.05, winHi - winLo + 0.15, 0.12], [wx - s * 0.07, (winHi + winLo) / 2, z + dz], 0.02);
    }
    // The overhead cabinet along this piece, its doors and pulls.
    const c0 = Math.max(z0 + 0.03, cabinet[0]),
      c1 = Math.min(z1 - 0.03, cabinet[1]);
    if (c1 - c0 > 0.3) {
      const cx = wx - s * 0.21;
      kit.box("wood", [0.36, 0.42, c1 - c0], [cx, 1.82, (c0 + c1) / 2], 0.02);
      for (let z = c1 - 0.3; z > c0 + 0.1; z -= 0.55) kit.box("metal", [0.012, 0.02, 0.1], [cx - s * 0.19, 1.68, z], 0.004);
    }
  };
  for (const [z0, z1] of pieces) wall(k, x, z0, z1, wins.filter((z) => z - 0.4 >= z0 && z + 0.4 <= z1));
  for (const sp of spans) {
    const kit = kits[sp.id]!;
    const len = sp.z1 - sp.z0,
      mid = (sp.z0 + sp.z1) / 2;
    // The slide's own wall, with a window in the middle.
    wall(kit, x, sp.z0, sp.z1, len > 1.3 ? [mid] : []);
    // The pocket behind it: floor, end walls and ceiling, seen once it slides out.
    const d = sp.depth + 0.06,
      px = s * (halfX + d / 2);
    k.box("wood", [d, 0.06, len], [px, -0.03, mid], 0.005);
    for (const z of [sp.z0 - 0.03, sp.z1 + 0.03]) k.box("paint", [d + 0.06, ceiling, 0.06], [px, ceiling / 2, z], 0.01);
    k.add("paint", new THREE.PlaneGeometry(d, len).rotateX(Math.PI / 2).translate(px, ceiling, mid).toNonIndexed());
    // A trim strip on the floor's edge where the slide meets the room.
    k.box("trim", [0.05, 0.015, len], [s * (halfX - 0.01), 0.008, mid], 0.004);
  }
}

const SLIDE_PARTS = new Map<string, { room: Record<string, THREE.BufferGeometry>; slides: Partial<Record<InteriorSlide, Record<string, THREE.BufferGeometry>>> }>();
/** The room and its slide sections, merged, for a set of slides. Built once per set. */
export function rvInteriorSlideParts(variant: CoachVariant, slides: readonly InteriorSlide[]) {
  if (!slides.length) return { room: rvInteriorParts(variant), slides: {} };
  const key = `${variant}|${[...slides].sort().join(",")}`;
  let hit = SLIDE_PARTS.get(key);
  if (!hit) {
    const built = buildRoom(variant, slides);
    const out: Partial<Record<InteriorSlide, Record<string, THREE.BufferGeometry>>> = {};
    for (const id of slides) out[id] = mergeBuckets(built.slides[id] ?? {});
    hit = { room: mergeBuckets(built.room), slides: out };
    SLIDE_PARTS.set(key, hit);
  }
  return hit;
}

type Box = [number, number, number, number, number, number];
/** The furniture box that rides out with each section (indexes into RV_COLLIDERS). */
const MOVES: Record<InteriorSlide, number> = { dinette: 5, couch: 8, wardrobe: 10 };
/**
 * The room's solid boxes with slides: what stays put (the -x wall split
 * around the openings, each pocket's end walls, a floor reaching under the
 * pockets), and for each slide its wall and furniture, in the slide's own
 * frame (they move out with it).
 */
export function rvSlideColliders(slides: readonly InteriorSlide[]) {
  if (!slides.length) return { fixed: RV_COLLIDERS, moving: {} as Partial<Record<InteriorSlide, Box[]>> };
  const { halfX, front, back } = RV_ROOM;
  const moved = new Set(slides.map((id) => MOVES[id]));
  const fixed: Box[] = RV_COLLIDERS.filter((_, i) => i !== 0 && i !== 1 && !moved.has(i));
  const deepest = Math.max(...slides.map((id) => INTERIOR_SLIDE_SPANS[id].depth));
  // The floor reaches out under the pockets.
  fixed.push([-(deepest + 0.1) / 2, -0.1, 0, halfX + (deepest + 0.1) / 2, 0.1, 3.8]);
  const spans = slides.map((id) => INTERIOR_SLIDE_SPANS[id]).sort((a, b) => a.z0 - b.z0);
  let at = back - 0.2;
  const wallX = -halfX - 0.05;
  for (const sp of [...spans, { z0: front + 0.2, z1: front + 0.2, depth: 0 }]) {
    if (sp.z0 > at) fixed.push([wallX, 1.1, (at + sp.z0) / 2, 0.05, 1.2, (sp.z0 - at) / 2]);
    at = sp.z1;
    if (!sp.depth) continue;
    // The pocket's end walls.
    for (const z of [sp.z0 - 0.03, sp.z1 + 0.03]) fixed.push([-halfX - sp.depth / 2, 1.1, z, sp.depth / 2 + 0.06, 1.2, 0.03]);
  }
  const moving: Partial<Record<InteriorSlide, Box[]>> = {};
  for (const id of slides) {
    const sp = INTERIOR_SLIDE_SPANS[id];
    moving[id] = [[wallX, 1.1, (sp.z0 + sp.z1) / 2, 0.05, 1.2, (sp.z1 - sp.z0) / 2], RV_COLLIDERS[MOVES[id]]];
  }
  return { fixed, moving };
}

/** How far each station has moved with its slide (x offsets), for a set of slides `amount` (0..1) out. */
export function rvStationShift(slides: readonly InteriorSlide[], amount: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [station, id] of Object.entries(STATION_SLIDE))
    if (slides.includes(id)) out[station] = SLIDE_SIDE * INTERIOR_SLIDE_SPANS[id].depth * amount;
  return out;
}
