/**
 * Slide-outs and awnings on every RV and camper with a walk-in room.
 *
 * Hank: "When you go inside of any camper, you should be able to click open
 * slides and make slides that are on the side of the campers (like real
 * ones), so it makes the inside of the RV bigger. And you should be able to
 * make the awnings come out so no rain can go on you or make anything wet
 * that is under the awnings. The awnings should extend like the normal
 * size... put awnings all around the RV, but not on the back."
 * And: "you have to go inside of the RV or camper to open it."
 *
 * So:
 *   - Slide boxes on the side away from the door (real ones run 2-3 ft out).
 *     Big rigs get three, a Class C two, the toy hauler one on its living
 *     part; the van, the silver trailer and the little camper none.
 *   - Awnings on the door side (the big patio awning, up to 21 ft long and
 *     8-9 ft out on angled arms), the other side (folding arms, over the
 *     slides) and the front. Never the back. Every slide also wears a small
 *     "topper" awning that rolls out with it.
 *   - The buttons are on the control panel inside (components/ui/RvSwitchButtons.tsx).
 *   - Nothing drives or tows with anything out.
 *   - Rain stops at an awning: drops under one are not drawn
 *     (components/Weather.tsx) and a ride parked under one is not rinsed.
 *
 * State is per camper and lives for the session only (a reload brings
 * everything in, which is always safe). Every spec is in the ride model's
 * own frame (meters, +z toward the front, the ground at `ground`).
 */
import { create } from "zustand";
import { wheelsOf } from "../components/models/carBodies";
import type { FleetVehicle } from "./adventureTypes";
import { RV_LINEUP, RV_LINEUP_KEYS, RV_TENT_SHOW, RV_TRAILER_SPECS } from "./rvTownData";

export type Side = 1 | -1;

/** A slide box: which wall, where along it, how tall, and how far it slides out. */
export type SlideSpec = {
  id: string;
  side: Side;
  /** Middle of the box along the camper, and its length. */
  z: number;
  length: number;
  /** Bottom and top of the box. */
  y0: number;
  y1: number;
  /** How far it slides out, meters. */
  depth: number;
};

/**
 * An awning, in its own frame: the roller tube at the origin on the wall,
 * local +x straight out from the wall, local z along it. `yaw` turns that
 * frame into the ride's (0: out the +x side, PI: out the -x side,
 * -PI/2: out the front).
 */
export type AwningSpec = {
  id: string;
  place: "door" | "offdoor" | "front" | "topper";
  x: number;
  y: number;
  z: number;
  yaw: number;
  length: number;
  /** How far out it rolls, meters. */
  reach: number;
  /** "angled": arms from a bracket low on the wall; "lateral": folding arms at the roller. */
  arms: "angled" | "lateral";
  /** Angled arms: how far below the roller their wall bracket is. */
  armDrop: number;
  /** A topper rolls with its slide instead of on the awning switch. */
  slide?: string;
};

/** The rooms' slide sections (components/models/rvInterior.ts): what moves out. */
export const INTERIOR_SLIDES = ["dinette", "couch", "wardrobe"] as const;
export type InteriorSlide = (typeof INTERIOR_SLIDES)[number];

export type RvExtrasSpec = {
  type: string;
  /** The ground, the wall's half width and the body's front and back. */
  ground: number;
  hw: number;
  zFront: number;
  zRear: number;
  /** Which side the entry door is on. Slides go on the other one. */
  doorSide: Side;
  slides: SlideSpec[];
  awnings: AwningSpec[];
  /** Which sections of the walk-in room slide out with them. */
  interior: InteriorSlide[];
  /** Awning fabric: base color and stripe color. */
  fabric: [string, string];
};

/** The towed campers' ground, below their body origin (rvBodies.ts TRAILER_GROUND). */
export const CAMPER_GROUND = -0.56;
/** Real slide-outs come out 2 to 3 feet. */
export const SLIDE_RANGE = [0.55, 0.92] as const;
/** A main patio awning: at most 21 ft long, 8 to 10 ft out (ours roll out 8 to 8.5 ft). */
export const MAIN_AWNING_MAX_LENGTH = 6.4;
export const MAIN_AWNING_REACH = [2.4, 3.05] as const;
/** The fabric slopes down this much (radians, about 6 degrees) so rain runs off. */
export const AWNING_PITCH = 0.105;
/** How long the slides take to go out or in, and the awnings to unroll. */
export const SLIDE_SECONDS = 2.5;
export const AWNING_SECONDS = 3;

const HALF_PI = Math.PI / 2;

function side(id: string, s: Side, x: number, y: number, z: number, length: number, reach: number, arms: AwningSpec["arms"], armDrop = 0, place: AwningSpec["place"] = "door"): AwningSpec {
  return { id, place, x: s * x, y, z, yaw: s === 1 ? 0 : Math.PI, length, reach, arms, armDrop };
}
function front(x: number, y: number, z: number, length: number, reach: number): AwningSpec {
  return { id: "front", place: "front", x, y, z, yaw: -HALF_PI, length, reach, arms: "lateral", armDrop: 0 };
}

/** Each slide wears a small topper awning that unrolls with it. */
function toppers(hw: number, slides: SlideSpec[]): AwningSpec[] {
  return slides.map((s) => ({
    id: `topper:${s.id}`,
    place: "topper",
    x: s.side * hw,
    y: s.y1 + 0.1,
    z: s.z,
    yaw: s.side === 1 ? 0 : Math.PI,
    length: s.length + 0.1,
    reach: s.depth + 0.12,
    arms: "lateral",
    armDrop: 0,
    slide: s.id,
  }));
}

function camper(spec: Omit<RvExtrasSpec, "awnings"> & { awnings: AwningSpec[] }): RvExtrasSpec {
  return { ...spec, awnings: [...spec.awnings, ...toppers(spec.hw, spec.slides)] };
}

function build(type: string): RvExtrasSpec | null {
  const G = CAMPER_GROUND;
  switch (type) {
    case "fifthwheel": {
      // rvBodies.ts buildFifthWheel: 9.6 m box, 1.25 half width, walls G+0.82 to G+3.85, door on -x.
      const y0 = 0.7,
        y1 = 2.85;
      return camper({
        type,
        ground: G,
        hw: 1.25,
        zFront: 6.55,
        zRear: -4.8,
        doorSide: -1,
        slides: [
          { id: "living", side: 1, z: 0.6, length: 3.4, y0, y1, depth: 0.8 },
          { id: "kitchen", side: 1, z: -2.9, length: 2.4, y0, y1, depth: 0.8 },
          { id: "bedroom", side: 1, z: 3.65, length: 1.8, y0: 0.95, y1, depth: 0.6 },
        ],
        awnings: [
          side("door", -1, 1.25, 3.04, -0.4, 6.4, 2.6, "angled", 2.58),
          side("offdoor", 1, 1.25, 3.17, -0.6, 6.4, 2.4, "lateral", 0, "offdoor"),
          front(0, 2.3, 6.48, 2.0, 1.6),
        ],
        interior: ["dinette", "couch", "wardrobe"],
        fabric: ["#f1eee6", "#2f6fb0"],
      });
    }
    case "toyhauler": {
      // rvBodies.ts buildToyHauler: the living part is the front 4.4 m, door on -x at z 3.2.
      return camper({
        type,
        ground: G,
        hw: 1.25,
        zFront: 8.75,
        zRear: -7,
        doorSide: -1,
        slides: [{ id: "living", side: 1, z: 4.9, length: 2.6, y0: 0.75, y1: 3.0, depth: 0.75 }],
        awnings: [
          side("door", -1, 1.25, 3.19, 3.6, 6.4, 2.6, "angled", 2.74),
          side("offdoor", 1, 1.25, 3.32, 3.8, 6.4, 2.4, "lateral", 0, "offdoor"),
          front(0, 2.5, 8.66, 2.0, 1.6),
        ],
        interior: ["couch"],
        fabric: ["#232629", "#f2a400"],
      });
    }
    case "silverstream":
      // The round silver trailer: no slides (real ones have none), door on -x.
      return camper({
        type,
        ground: G,
        hw: 1.2,
        zFront: 3.45,
        zRear: -3.45,
        doorSide: -1,
        slides: [],
        awnings: [
          side("door", -1, 1.2, 1.95, 0, 4.0, 2.4, "angled", 1.55),
          side("offdoor", 1, 1.2, 1.98, 0, 4.0, 2.0, "lateral", 0, "offdoor"),
          front(0, 1.72, 3.15, 1.3, 1.2),
        ],
        interior: [],
        fabric: ["#f4f1ea", "#c8342b"],
      });
    case "camper":
      // The little travel trailer (TrailerModel.tsx): 3.56 m, door on +x. Too small for a slide.
      return camper({
        type,
        ground: G,
        hw: 1.05,
        zFront: 1.78,
        zRear: -1.78,
        doorSide: 1,
        slides: [],
        awnings: [
          side("door", 1, 1.05, 2.4, -0.2, 2.8, 2.4, "angled", 1.95),
          side("offdoor", -1, 1.05, 2.42, -0.2, 2.8, 1.8, "lateral", 0, "offdoor"),
          front(0, 1.85, 1.74, 1.5, 1.3),
        ],
        interior: [],
        fabric: ["#eef0e6", "#3f8a4f"],
      });
    case "classa": {
      const g = wheelsOf("classa").ground,
        up = (h: number) => g + h;
      // rvBodies.ts buildClassABody: 12.2 m coach, half width 1.27, door on -x.
      return camper({
        type,
        ground: g,
        hw: 1.27,
        zFront: 6.1,
        zRear: -6.1,
        doorSide: -1,
        slides: [
          { id: "living", side: 1, z: 1.4, length: 3.8, y0: up(1.55), y1: up(3.2), depth: 0.85 },
          { id: "kitchen", side: 1, z: -2.45, length: 2.7, y0: up(1.55), y1: up(3.2), depth: 0.8 },
          { id: "bedroom", side: 1, z: -4.95, length: 1.8, y0: up(1.75), y1: up(3.2), depth: 0.6 },
        ],
        awnings: [
          side("door", -1, 1.27, up(3.3), -0.3, 6.4, 2.6, "angled", 1.75),
          side("offdoor", 1, 1.27, up(3.42), -0.4, 6.4, 2.4, "lateral", 0, "offdoor"),
          front(0, up(3.3), 6.05, 2.2, 1.6),
        ],
        interior: ["dinette", "couch", "wardrobe"],
        fabric: ["#efe7d6", "#8a5a2b"],
      });
    }
    case "rv": {
      const g = wheelsOf("rv").ground,
        up = (h: number) => g + h;
      // heavyBodies.ts buildRvBody: the Class C, half width 1.2, door on +x.
      return camper({
        type,
        ground: g,
        hw: 1.2,
        zFront: 4.53,
        zRear: -4.93,
        doorSide: 1,
        slides: [
          { id: "dinette", side: -1, z: 0.9, length: 2.2, y0: up(1.05), y1: up(3.05), depth: 0.75 },
          { id: "bedroom", side: -1, z: -3.4, length: 1.8, y0: up(1.3), y1: up(3.05), depth: 0.6 },
        ],
        awnings: [
          side("door", 1, 1.2, up(3.2), -1.2, 6.2, 2.6, "angled", 2.3),
          side("offdoor", -1, 1.2, up(3.27), -1.3, 5.8, 2.2, "lateral", 0, "offdoor"),
          front(0, up(2.92), 3.6, 1.9, 1.4),
        ],
        interior: ["dinette", "wardrobe"],
        fabric: ["#f2efe6", "#1f8a8a"],
      });
    }
    case "classb": {
      const g = wheelsOf("classb").ground,
        up = (h: number) => g + h;
      // rvBodies.ts buildClassBBody: a van, half width 1.0. No slides.
      return camper({
        type,
        ground: g,
        hw: 1.0,
        zFront: 3.47,
        zRear: -3.47,
        doorSide: -1,
        slides: [],
        awnings: [
          side("door", -1, 1.0, up(2.55), -0.6, 3.6, 2.4, "angled", 1.8),
          side("offdoor", 1, 1.0, up(2.58), -0.8, 3.2, 1.8, "lateral", 0, "offdoor"),
          front(0, up(2.66), 1.45, 1.7, 1.0),
        ],
        interior: [],
        fabric: ["#e8e9e6", "#45505a"],
      });
    }
    default:
      return null;
  }
}

const SPECS = new Map<string, RvExtrasSpec | null>();
/** The slides and awnings for a ride type (null when it has none). */
export function rvExtrasSpec(type: string): RvExtrasSpec | null {
  if (!SPECS.has(type)) SPECS.set(type, build(type));
  return SPECS.get(type)!;
}
/** Every type that has slides or awnings. */
export const RV_EXTRAS_TYPES = ["classa", "rv", "classb", "fifthwheel", "toyhauler", "silverstream", "camper"] as const;
export function hasRvExtras(type: string): boolean {
  return (RV_EXTRAS_TYPES as readonly string[]).includes(type);
}

// ---------------------------------------------------------------------------
// Live state (this session only).
// ---------------------------------------------------------------------------

/** A move in progress: from `from` toward `to` (0 in, 1 out), started at `at` seconds. */
export type Motion = { from: number; to: number; at: number };
export type RigState = {
  slides: Motion;
  awnings: Motion;
  /** How far each slide and awning goes on this campsite (room to the neighbors). */
  depth: Record<string, number>;
  reach: Record<string, number>;
};

type RigStore = ReturnType<typeof makeRigStore>;
function makeRigStore() {
  return create<{ rigs: Record<string, RigState> }>(() => ({ rigs: {} }));
}
/**
 * One store for the whole page, kept on the global object so a hot reload
 * while building never loses which slides are out (they would snap shut).
 */
const holder = globalThis as typeof globalThis & { __fw3dRvStore?: RigStore };
export const useRvExtras: RigStore = (holder.__fw3dRvStore ??= makeRigStore());
// Dev only: lets the browser checks read the switches.
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production")
  (window as Window & { __fw3dRv?: RigStore }).__fw3dRv = useRvExtras;

const IN: Motion = { from: 0, to: 0, at: 0 };
/** Seconds on a steady clock. */
export function nowSeconds(): number {
  return (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
}
/** How far a move has come, 0..1 (straight line in time). */
export function motionAt(m: Motion, now: number, seconds: number): number {
  if (m.from === m.to) return m.to;
  const t = Math.max(0, now - m.at) / seconds;
  return m.to > m.from ? Math.min(m.to, m.from + t) : Math.max(m.to, m.from - t);
}
/** Ease in and out, for drawing. */
export function ease(t: number): number {
  return t * t * (3 - 2 * t);
}
export function rigOf(id: string | undefined): RigState | undefined {
  return id ? useRvExtras.getState().rigs[id] : undefined;
}
/** Slides and awnings, how far out right now (0..1). */
export function rigProgress(rig: RigState | undefined, now = nowSeconds()) {
  return {
    slides: rig ? motionAt(rig.slides, now, SLIDE_SECONDS) : 0,
    awnings: rig ? motionAt(rig.awnings, now, AWNING_SECONDS) : 0,
  };
}
/** True when anything on this camper is out or on its way. */
export function rigOut(rig: RigState | undefined, now = nowSeconds()) {
  if (!rig) return { slides: false, awnings: false };
  const p = rigProgress(rig, now);
  return { slides: rig.slides.to > 0 || p.slides > 0, awnings: rig.awnings.to > 0 || p.awnings > 0 };
}

// ---------------------------------------------------------------------------
// Room to the neighbors.
// ---------------------------------------------------------------------------

/**
 * Something standing near a camper: a box on the ground (center, heading,
 * half sizes) and how tall it is (missing: taller than anything).
 */
export type Footprint = { x: number; z: number; heading: number; halfX: number; halfZ: number; height?: number };
type Placed = Pick<FleetVehicle, "position" | "heading">;

/** A ride's frame: model point (x, z) to world. Same turn as a three.js Y rotation. */
export function toWorld(v: Placed, x: number, z: number) {
  const c = Math.cos(v.heading),
    s = Math.sin(v.heading);
  return { x: v.position.x + x * c + z * s, z: v.position.z - x * s + z * c };
}
/** World point to the ride's frame. */
export function toLocal(v: Placed, x: number, z: number) {
  const dx = x - v.position.x,
    dz = z - v.position.z,
    c = Math.cos(v.heading),
    s = Math.sin(v.heading);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/**
 * A camper's body on the ground, as a footprint. Its slides and awnings are
 * not counted: each camper keeps everything it puts out inside its own half
 * of the gap (fitToSite), so two neighbors never meet.
 */
export function bodyFootprint(v: Pick<FleetVehicle, "type" | "position" | "heading">): Footprint | null {
  const spec = rvExtrasSpec(v.type);
  if (!spec) return null;
  const mid = (spec.zFront + spec.zRear) / 2;
  const c = toWorld(v, 0, mid);
  return { x: c.x, z: c.z, heading: v.heading, halfX: spec.hw, halfZ: (spec.zFront - spec.zRear) / 2 };
}

/**
 * How far something can come out from a wall without reaching past half the
 * gap to the next thing beside it (so two neighbors never meet in the middle).
 * `origin` is the wall point in the world, `out` the outward direction,
 * `half` half its length along the wall.
 */
export function roomOut(
  origin: { x: number; z: number },
  out: { x: number; z: number },
  half: number,
  others: Footprint[],
  /** Things lower than this (a tent under an awning) are not in the way. */
  above = 0,
): number {
  let room = Infinity;
  const along = { x: -out.z, z: out.x };
  for (const o of others) {
    if ((o.height ?? Infinity) < above) continue;
    const c = Math.cos(o.heading),
      s = Math.sin(o.heading);
    let u0 = Infinity,
      u1 = -Infinity,
      v0 = Infinity,
      v1 = -Infinity;
    for (const [px, pz] of [
      [-o.halfX, -o.halfZ],
      [o.halfX, -o.halfZ],
      [o.halfX, o.halfZ],
      [-o.halfX, o.halfZ],
    ]) {
      const wx = o.x + px * c + pz * s - origin.x,
        wz = o.z - px * s + pz * c - origin.z;
      const u = wx * out.x + wz * out.z,
        v = wx * along.x + wz * along.z;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    // Beside the wall (with a little slack at the ends) and in front of it.
    if (v1 < -half - 0.3 || v0 > half + 0.3 || u1 <= 0) continue;
    room = Math.min(room, Math.max(0, u0));
  }
  return room;
}

/** The world frame of an awning or slide wall: its middle and outward direction. */
function wallFrame(v: Placed, x: number, z: number, yaw: number) {
  const o = toWorld(v, x, z);
  // Local +x turned by the awning's yaw, then by the ride's heading.
  const h = v.heading + yaw;
  return { origin: o, out: { x: Math.cos(h), z: -Math.sin(h) } };
}

/**
 * Each slide's and awning's travel on this spot: its full size, or less when
 * the next camper is close (never more than half the gap, less a hand's width).
 */
export function fitToSite(v: Pick<FleetVehicle, "id" | "type" | "position" | "heading">, others: Footprint[]) {
  const spec = rvExtrasSpec(v.type);
  const depth: Record<string, number> = {},
    reach: Record<string, number> = {};
  if (!spec) return { depth, reach };
  for (const s of spec.slides) {
    const f = wallFrame(v, s.side * spec.hw, s.z, s.side === 1 ? 0 : Math.PI);
    const room = roomOut(f.origin, f.out, s.length / 2, others);
    depth[s.id] = Math.max(0, Math.min(s.depth, room / 2 - 0.05));
  }
  for (const a of spec.awnings) {
    if (a.slide) {
      reach[a.id] = (depth[a.slide] ?? 0) + 0.12;
      continue;
    }
    const f = wallFrame(v, a.x, a.z, a.yaw);
    // Under the fabric's low edge there's room for anything shorter.
    const room = roomOut(f.origin, f.out, a.length / 2, others, a.y - spec.ground - a.reach * Math.tan(AWNING_PITCH) - 0.3);
    const fit = Math.min(a.reach, room / 2 - 0.1);
    // Too short to stand under is not worth rolling out.
    reach[a.id] = fit < 0.8 ? 0 : fit;
  }
  return { depth, reach };
}

/** The neighbors to keep clear of: every other camper in the fleet, plus anything extra (RV Town's show units). */
export function neighborsOf(id: string, fleet: Record<string, FleetVehicle>, extra: Footprint[] = []): Footprint[] {
  const out: Footprint[] = [...extra];
  for (const v of Object.values(fleet)) {
    if (v.id === id) continue;
    const f = bodyFootprint(v);
    if (f) out.push(f);
  }
  return out;
}

/** RV Town's show units and tents, which a camper at the campsites must keep clear of. */
export function rvTownFootprints(): Footprint[] {
  const out: Footprint[] = [];
  RV_LINEUP.forEach((spot, i) => {
    const type = RV_LINEUP_KEYS[i];
    const body = bodyFootprint({ type, position: { x: spot.x, y: 0, z: spot.z }, heading: spot.heading });
    const size = RV_TRAILER_SPECS[type];
    out.push(body ?? { x: spot.x, z: spot.z, heading: spot.heading, halfX: (size?.width ?? 2.4) / 2, halfZ: (size?.length ?? 6) / 2 });
  });
  for (const t of RV_TENT_SHOW) {
    const size = RV_TRAILER_SPECS[t.key];
    out.push({ x: t.x, z: t.z, heading: t.heading, halfX: size.width / 2, halfZ: size.length / 2, height: size.height });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The switches.
// ---------------------------------------------------------------------------

export type ToggleResult = { ok: boolean; message: string; out?: boolean };

function setRig(id: string, rig: RigState) {
  useRvExtras.setState((s) => ({ rigs: { ...s.rigs, [id]: rig } }));
}
function blank(): RigState {
  return { slides: { ...IN }, awnings: { ...IN }, depth: {}, reach: {} };
}

/**
 * Flip the slides out or in. `moving` is true while the camper is rolling
 * (you can't open the slides on the road).
 */
export function toggleSlides(
  v: Pick<FleetVehicle, "id" | "type" | "position" | "heading">,
  neighbors: Footprint[],
  now = nowSeconds(),
  moving = false,
): ToggleResult {
  const spec = rvExtrasSpec(v.type);
  if (!spec?.slides.length) return { ok: false, message: "This camper has no slides." };
  const rig = rigOf(v.id) ?? blank();
  const opening = rig.slides.to === 0;
  if (opening && moving) return { ok: false, message: "Stop first, then open the slides! \u{1F690}" };
  const fit = opening ? fitToSite(v, neighbors) : { depth: rig.depth, reach: rig.reach };
  if (opening && spec.slides.every((s) => (fit.depth[s.id] ?? 0) < 0.2))
    return { ok: false, message: "Too close to the next camper to open the slides! Park with more room." };
  const from = motionAt(rig.slides, now, SLIDE_SECONDS);
  setRig(v.id, {
    ...rig,
    slides: { from, to: opening ? 1 : 0, at: now },
    depth: opening ? fit.depth : rig.depth,
    // The toppers follow their slides.
    reach: opening ? { ...rig.reach, ...Object.fromEntries(Object.entries(fit.reach).filter(([k]) => k.startsWith("topper:"))) } : rig.reach,
  });
  return {
    ok: true,
    out: opening,
    message: opening ? "↔️ Slides going out! The room is getting bigger." : "↔️ Slides coming in. Ready to roll when they're closed!",
  };
}

/** Roll the awnings out or in. */
export function toggleAwnings(
  v: Pick<FleetVehicle, "id" | "type" | "position" | "heading">,
  neighbors: Footprint[],
  now = nowSeconds(),
  moving = false,
): ToggleResult {
  const spec = rvExtrasSpec(v.type);
  if (!spec) return { ok: false, message: "This ride has no awnings." };
  const rig = rigOf(v.id) ?? blank();
  const opening = rig.awnings.to === 0;
  if (opening && moving) return { ok: false, message: "Stop first, then put the awnings out! ⛱️" };
  const fit = opening ? fitToSite(v, neighbors) : { depth: rig.depth, reach: rig.reach };
  const mains = spec.awnings.filter((a) => !a.slide);
  if (opening && mains.every((a) => (fit.reach[a.id] ?? 0) <= 0))
    return { ok: false, message: "No room for the awnings here! Park farther from the next camper." };
  const from = motionAt(rig.awnings, now, AWNING_SECONDS);
  setRig(v.id, {
    ...rig,
    awnings: { from, to: opening ? 1 : 0, at: now },
    reach: opening ? { ...fit.reach, ...Object.fromEntries(Object.entries(rig.reach).filter(([k]) => k.startsWith("topper:"))) } : rig.reach,
  });
  return {
    ok: true,
    out: opening,
    message: opening ? "⛱️ Awnings out! Stand under them and the rain can't get you." : "⛱️ Awnings rolling in.",
  };
}

/** Everything back in at once (a camper sold, returned or put away). */
export function resetRig(id: string) {
  const rigs = { ...useRvExtras.getState().rigs };
  if (!(id in rigs)) return;
  delete rigs[id];
  useRvExtras.setState({ rigs });
}

/**
 * Why this ride can't drive right now, or null: its own slides or awnings,
 * or those of the camper on its hitch. `motorhome` picks the words (in a
 * motorhome the switches are right there, a camper's are inside it).
 */
export function rvDriveBlock(
  ride: Pick<FleetVehicle, "id" | "hitch"> | undefined,
  motorhome: boolean,
  now = nowSeconds(),
): string | null {
  if (!ride) return null;
  for (const [id, own] of [
    [ride.id, motorhome],
    [ride.hitch, false],
  ] as const) {
    const out = rigOut(rigOf(id ?? undefined), now);
    const where = own ? " Tap the button to bring them in." : " Go inside the camper to do it.";
    if (out.slides) return `Close the slides before you drive! \u{1F690}${where}`;
    if (out.awnings) return `Bring the awnings in before you drive! ⛱️${where}`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Rain shelter.
// ---------------------------------------------------------------------------

/** The dry patch under one awning: a box in a camper's frame and how high its roof is. */
export type Shelter = {
  x: number;
  z: number;
  cos: number;
  sin: number;
  /** In the camper's frame: x0..x1 across, z0..z1 along. */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** World height of the fabric's lowest edge. */
  top: number;
};

/**
 * The dry patches under one camper's awnings (and slide toppers) right now.
 * `groundY` is the world height of the ground under the camper.
 */
export function sheltersOf(v: Pick<FleetVehicle, "type" | "position" | "heading">, rig: RigState | undefined, groundY: number, now = nowSeconds()): Shelter[] {
  const spec = rvExtrasSpec(v.type);
  if (!spec || !rig) return [];
  const p = rigProgress(rig, now);
  const out: Shelter[] = [];
  const c = Math.cos(v.heading),
    s = Math.sin(v.heading);
  for (const a of spec.awnings) {
    const amount = a.slide ? ease(p.slides) : ease(p.awnings);
    const reach = (rig.reach[a.id] ?? 0) * amount;
    if (reach < 0.3) continue;
    // The awning's own box: out from its roller, along the wall.
    const cy = Math.cos(a.yaw),
      sy = Math.sin(a.yaw);
    const corners = [
      [0, -a.length / 2],
      [reach, -a.length / 2],
      [reach, a.length / 2],
      [0, a.length / 2],
    ].map(([u, w]) => [a.x + u * cy + w * sy, a.z - u * sy + w * cy]);
    const xs = corners.map((q) => q[0]),
      zs = corners.map((q) => q[1]);
    out.push({
      x: v.position.x,
      z: v.position.z,
      cos: c,
      sin: s,
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      z0: Math.min(...zs),
      z1: Math.max(...zs),
      top: groundY + (a.y - spec.ground) - Math.tan(AWNING_PITCH) * reach,
    });
  }
  return out;
}

/** True when a point is under a shelter (below its fabric, inside its patch). */
export function underShelter(list: readonly Shelter[], x: number, y: number, z: number): boolean {
  for (let i = 0; i < list.length; i++) {
    const h = list[i];
    if (y > h.top) continue;
    const dx = x - h.x,
      dz = z - h.z;
    const lx = dx * h.cos - dz * h.sin,
      lz = dx * h.sin + dz * h.cos;
    if (lx >= h.x0 && lx <= h.x1 && lz >= h.z0 && lz <= h.z1) return true;
  }
  return false;
}

/**
 * The live shelter list the rain reads every frame, rebuilt only when a
 * camper's state or the fleet changes, or while something is moving.
 */
const live: { list: Shelter[]; rigs: unknown; fleet: unknown; until: number } = { list: [], rigs: null, fleet: null, until: 0 };
export function liveShelters(fleet: Record<string, FleetVehicle>, heightAt: (x: number, z: number) => number, now = nowSeconds()): readonly Shelter[] {
  const rigs = useRvExtras.getState().rigs;
  if (rigs === live.rigs && fleet === live.fleet && now < live.until) return live.list;
  const list: Shelter[] = [];
  let busy = false;
  for (const [id, rig] of Object.entries(rigs)) {
    const v = fleet[id];
    if (!v) continue;
    if (rig.awnings.from !== rig.awnings.to || rig.slides.from !== rig.slides.to) {
      const p = rigProgress(rig, now);
      if (p.awnings !== rig.awnings.to || p.slides !== rig.slides.to) busy = true;
    }
    list.push(...sheltersOf(v, rig, heightAt(v.position.x, v.position.z), now));
  }
  live.list = list;
  live.rigs = rigs;
  live.fleet = fleet;
  // While anything moves, check again in a moment; otherwise not until something changes.
  live.until = busy ? now + 0.2 : Infinity;
  return list;
}
