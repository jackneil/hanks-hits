/**
 * The back of every truck and trailer that has one opens.
 *
 * Hank: "On every single trailer and every single truck, every single
 * trailer that has the back on it, and every single truck that has a back
 * on the truck, he should be able to open the back."
 *
 * What counts as "a back" (BACK_TYPES, one spec each):
 *   - Pickups: the F-250 (and the mud pickups built on it), the monster
 *     truck and the Cybertruck drop their tailgates.
 *   - The fire truck: the roll-up door on its rear compartment.
 *   - Army: the Humvee's tailgate, the cargo truck's canvas flap, the MRAP's
 *     rear door, and the rear ramps of the 8-wheel carrier and the IFV.
 *   - Trailers: the long trailer's fold-down ramp gate, the mega trailer's
 *     two loading ramps, the grain trailer's and every tipper's tailgate,
 *     every forage wagon's back door, and the toy hauler's vault (which
 *     keeps its own buttons, lib/toyHauler.ts).
 * Not a back (NO_BACK says why): the semi (a tractor unit, no box), cars,
 * quads and side-by-sides, campers and tents (their doors are on the side),
 * the boat trailer and the lumber flatbed (open ends), and every other farm
 * tool.
 *
 * Open or shut is for this session only, kept on the global object like the
 * RV slides (lib/rvExtras.ts), so it is never in the save. Driving off with
 * a back open closes it for you, with a kind hint (BACK_CLOSE_SPEED).
 *
 * Every spec is in the model's own frame: meters, +z toward the front,
 * the same frame the ride's model is drawn in.
 */
import { create } from "zustand";
import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import type { Interaction } from "./adventureSession";
import { ease, motionAt, nowSeconds, toLocal, type Motion } from "./rvExtras";
import { trailerLength } from "./activities";
import { trailerTransforms } from "./activitiesSession";
import { implementFamily, implementSpec } from "./implements";
import { FARM_TOOLS } from "./farmModels";
import { TOY_HAULER_TYPE, vaultOf } from "./toyHauler";
import { wheelsOf } from "../components/models/carBodies";
import { HEAVY_OVERHANG } from "../components/models/heavyBodies";
import { cybertruckShape } from "../components/models/cybertruckBody";
import { tipperTop } from "../components/models/farmToolParts";
import { f250GateHinge } from "../components/models/f250Body";
import { RAM_GATE } from "../components/models/monsterBody";

/**
 * How a back opens:
 *   tailgate  hinged at the bottom, drops down flat
 *   ramp      hinged at the bottom, drops all the way to the ground
 *   liftgate  hinged at the top, swings up and out
 *   swing     hinged at one side, swings round like a door
 *   rollup    rolls up into the top (a roll-up door, a canvas flap)
 *   vault     the toy hauler's own three-step ramp door
 */
export type BackKind = "tailgate" | "ramp" | "liftgate" | "swing" | "rollup" | "vault";

/** What the moving part looks like (components/models/BackDoorModel.tsx). */
export type BackLook =
  | "f250"
  | "ram"
  | "steel"
  | "paint"
  | "armor"
  | "mesh"
  | "ramps"
  | "canvas"
  | "slats"
  | "tipper"
  | "frame"
  | "none";

export type BackSpec = {
  type: string;
  kind: BackKind;
  look: BackLook;
  /** The kid word for it, for the hints: "tailgate", "ramp gate"... */
  what: string;
  /** The moving part: across, along it from the hinge, and thick. */
  width: number;
  height: number;
  thick: number;
  /** Middle of the part across the ride. */
  x: number;
  /** The hinge line (or a roll-up door's top edge). */
  hingeY: number;
  hingeZ: number;
  /** A swing door's hinge side: 1 is the +x side. */
  hingeSide?: 1 | -1;
  /**
   * How far it goes: radians for a hinge (the sign is the way it turns),
   * the share rolled up for a roll-up door.
   */
  open: number;
  /** A dark opening behind it at this z (the body has no inside drawn there), or null. */
  holeZ: number | null;
  /** Two narrow ramps (a car hauler) instead of one part: their middles across. */
  ramps?: number[];
  /** The back of the ride and its half width, for "standing at the back". */
  zRear: number;
  halfWidth: number;
};

/** How long a back takes to open or close, seconds. */
export const BACK_SECONDS = 0.8;
/** A second press of the same back this soon is the same press (a phone tap or E plus a tap). */
export const BACK_GRACE_MS = 600;
/** Driving faster than this (m/s, about 9 mph) closes an open back. */
export const BACK_CLOSE_SPEED = 4;
/** Opening needs the ride nearly stopped (m/s). */
export const BACK_OPEN_SPEED = 1.5;
/** How far behind the back you can stand and still reach it (meters). */
export const BACK_REACH = 4;
/**
 * How far out past the body's side still counts as "behind it". Hopping off
 * a pickup lands you 2.3 m from its middle (beside the door), and a kid who
 * walks straight back stands behind the tailgate a step to the side: that
 * spot is the back. (It was 0.5 m, and Hank's button never showed.)
 */
export const BACK_SIDE = 1.8;
/** How far up the sides from the very back still counts (the tailgate corners). */
export const BACK_CORNER = 0.8;
/** A deck trailer's body rides this high over the ground (Fleet.tsx parks it at +0.6, a tow at +0.7). */
const TRAILER_RIDE = 0.68;
/** A forage wagon's back wall stands this high (farmToolParts.ts "forage"). */
export const forageTop = (capacity = 25000) => 2.6 + capacity / 60000;

/** The angle that lays a bottom-hinged ramp from `hingeHeight` up to the ground. */
export function rampAngle(hingeHeight: number, length: number): number {
  return -(Math.PI / 2 + Math.asin(Math.min(1, Math.max(0, hingeHeight / length))));
}

/** The FS25 crop trailers with a back: every tipper and every forage wagon. */
export const BACK_FARM_TOOLS: readonly string[] = FARM_TOOLS.filter((t) => t.family === "tipper" || t.family === "forage").map((t) => t.id);

/** Every ride and trailer type whose back opens. */
export const BACK_TYPES: readonly string[] = [
  "truck",
  "monster",
  "cybertruck",
  "firetruck",
  "army-humvee",
  "army-truck",
  "army-mrap",
  "army-apc",
  "army-ifv",
  "trailer",
  "megatrailer",
  TOY_HAULER_TYPE,
  "graintrailer",
  ...BACK_FARM_TOOLS,
];

/** Types that look like they might have a back but don't, and why (for the tests and the next person). */
export const NO_BACK: Record<string, string> = {
  semi: "a tractor unit: the fifth wheel, no box",
  utv: "a cargo tray, no gate",
  rv: "a camper: the door is on the side",
  classa: "a motorhome: the door is on the side",
  classb: "a camper van: the door is on the side",
  camper: "a travel trailer: the door is on the side",
  boattrailer: "open bunks: the boat slides off the back",
  lumbertrailer: "an open flatbed with stakes",
  "army-missiletruck": "a launcher, no cargo bed",
};

function build(type: string, capacity: number): BackSpec | null {
  switch (type) {
    case "truck": {
      const w = wheelsOf("truck");
      const g = f250GateHinge(w);
      return {
        type, kind: "tailgate", look: "f250", what: "tailgate",
        width: 1.9, height: g.top - g.y, thick: 0.07, x: 0,
        hingeY: g.y, hingeZ: g.z, open: -Math.PI / 2, holeZ: null,
        zRear: g.zGate - 0.22, halfWidth: 1.02,
      };
    }
    case "monster":
      return {
        type, kind: "tailgate", look: "ram", what: "tailgate",
        width: RAM_GATE.width, height: RAM_GATE.height, thick: 0.07, x: 0,
        hingeY: RAM_GATE.y, hingeZ: RAM_GATE.z, open: -Math.PI / 2, holeZ: null,
        zRear: RAM_GATE.zGate - 0.2, halfWidth: 1.0,
      };
    case "cybertruck": {
      const s = cybertruckShape(wheelsOf("cybertruck", 0.4));
      return {
        type, kind: "tailgate", look: "steel", what: "tailgate",
        width: 2 * (s.half - 0.05), height: s.tailH - 0.62, thick: 0.04, x: 0,
        hingeY: s.up(0.62), hingeZ: s.zTail - 0.03, open: -Math.PI / 2, holeZ: s.zTail - 0.003,
        zRear: s.zTail - 0.15, halfWidth: s.half,
      };
    }
    case "firetruck": {
      const w = wheelsOf("firetruck");
      const zR = w.rz - HEAVY_OVERHANG.firetruck[1];
      return {
        type, kind: "rollup", look: "slats", what: "roll-up door",
        width: 2.0, height: 1.5, thick: 0.03, x: 0,
        hingeY: w.ground + 2.45, hingeZ: zR - 0.022, open: 0.9, holeZ: zR - 0.004,
        zRear: zR - 0.42, halfWidth: 1.24,
      };
    }
    // Army rides (components/army/armyGeometry.ts "wheeled", ifv): the ground at y = 0.
    case "army-humvee":
      return {
        type, kind: "tailgate", look: "paint", what: "tailgate",
        width: 1.5, height: 0.62, thick: 0.06, x: 0,
        hingeY: 0.7, hingeZ: -2.45 - 0.04, open: -Math.PI / 2, holeZ: -2.454,
        zRear: -2.45, halfWidth: 1.1,
      };
    case "army-truck":
      return {
        type, kind: "rollup", look: "canvas", what: "canvas flap",
        width: 1.9, height: 1.55, thick: 0.03, x: 0,
        hingeY: 2.95, hingeZ: -3.8 - 0.025, open: 0.88, holeZ: -3.806,
        zRear: -4.0, halfWidth: 1.25,
      };
    case "army-mrap":
      return {
        type, kind: "swing", look: "armor", what: "rear door",
        width: 1.0, height: 1.5, thick: 0.08, x: 0,
        hingeY: 1.3, hingeZ: -2.935 - 0.05, hingeSide: 1, open: 1.75, holeZ: -2.941,
        zRear: -3.25, halfWidth: 1.3,
      };
    case "army-apc":
      return {
        type, kind: "ramp", look: "armor", what: "rear ramp",
        width: 1.6, height: 1.45, thick: 0.08, x: 0,
        hingeY: 0.75, hingeZ: -3.404 - 0.05, open: rampAngle(0.75, 1.45), holeZ: -3.41,
        zRear: -3.7, halfWidth: 1.45,
      };
    case "army-ifv":
      return {
        type, kind: "ramp", look: "armor", what: "rear ramp",
        // Hinged low on the hull, over the static door frame, so it reaches the ground.
        width: 2.31, height: 1.55, thick: 0.08, x: 0,
        hingeY: 0.4, hingeZ: -3.16 - 0.05, open: rampAngle(0.4, 1.55), holeZ: -3.166,
        zRear: -3.25, halfWidth: 1.65,
      };
    // Deck trailers (components/models/TrailerModel.tsx): the deck at y = 0.1.
    case "trailer": {
      const half = (capacity > 1 ? 7.33 : 2.45) / 2;
      return {
        type, kind: "ramp", look: "mesh", what: "ramp gate",
        // A real landscape trailer's gate: about 5 feet tall, so it lays down
        // as a ramp you can drive up (about 30 degrees).
        width: 2.1, height: 1.5, thick: 0.05, x: 0,
        hingeY: 0.1, hingeZ: -half, open: rampAngle(0.1 + TRAILER_RIDE, 1.5), holeZ: null,
        zRear: -half, halfWidth: 1.05,
      };
    }
    case "megatrailer":
      return {
        type, kind: "ramp", look: "ramps", what: "loading ramps",
        width: 0.55, height: 1.9, thick: 0.05, x: 0, ramps: [-0.75, 0.75],
        hingeY: 0.1, hingeZ: -21.1 / 2, open: rampAngle(0.1 + TRAILER_RIDE, 1.9), holeZ: null,
        zRear: -21.1 / 2, halfWidth: 1.25,
      };
    case TOY_HAULER_TYPE:
      // Drawn and run by the toy hauler itself (ToyHaulerModel.tsx, ToyHaulerRuntime.tsx).
      return {
        type, kind: "vault", look: "none", what: "vault",
        width: 2.3, height: 2.6, thick: 0.1, x: 0,
        hingeY: 0, hingeZ: -7, open: 0, holeZ: null,
        zRear: -7, halfWidth: 1.25,
      };
  }
  // Crop trailers (components/models/ImplementModel.tsx and farmToolParts.ts).
  const family = implementFamily(type) ?? type;
  const spec = implementSpec(type);
  if (!spec || (family !== "graintrailer" && family !== "tipper" && family !== "forage")) return null;
  const back = -trailerLength({ type, capacity } as FleetVehicle) / 2;
  if (family === "forage") {
    const top = forageTop(spec.capacity);
    return {
      type, kind: "liftgate", look: "frame", what: "back door",
      width: 2.5, height: top - 0.05, thick: 0.07, x: 0,
      hingeY: top - 0.025, hingeZ: back, open: 1.35, holeZ: null,
      zRear: back, halfWidth: 1.3,
    };
  }
  const top = tipperTop(spec);
  return {
    type, kind: "liftgate", look: "tipper", what: "tailgate",
    width: 2.5, height: top - 0.05, thick: 0.07, x: 0,
    hingeY: top, hingeZ: back, open: 1.25, holeZ: null,
    zRear: back - 0.1, halfWidth: 1.3,
  };
}

const SPECS = new Map<string, BackSpec | null>();
/**
 * The back of one ride or trailer type, or null when it has none. The long
 * trailer is the plain trailer with room for more than one ride.
 */
export function backSpec(type: string, capacity = 1): BackSpec | null {
  const key = type === "trailer" ? `${type}|${capacity > 1 ? "long" : "short"}` : type;
  if (!SPECS.has(key)) SPECS.set(key, build(type, capacity));
  return SPECS.get(key)!;
}
export const hasBack = (type: string) => backSpec(type) !== null;

// ---------------------------------------------------------------------------
// Open or shut (this session only).
// ---------------------------------------------------------------------------

const useFreshBackDoors = create<{ doors: Record<string, Motion> }>(() => ({ doors: {} }));
type BackStore = typeof useFreshBackDoors;
/** On the global object, so a hot reload while building never snaps an open back shut. */
const holder = globalThis as typeof globalThis & { __fw3dBackDoors?: BackStore };
export const useBackDoors: BackStore = (holder.__fw3dBackDoors ??= useFreshBackDoors);

/** How far open this back is right now, 0 (shut) to 1 (open). */
export function backProgress(id: string | undefined, now = nowSeconds()): number {
  const m = id ? useBackDoors.getState().doors[id] : undefined;
  return m ? motionAt(m, now, BACK_SECONDS) : 0;
}
/** The drawn amount, eased in and out. */
export const backAmount = (id: string | undefined, now = nowSeconds()) => ease(backProgress(id, now));

/** True when this back is open or on its way open. The toy hauler asks its vault. */
export function isBackOpen(v: Pick<FleetVehicle, "id" | "type">): boolean {
  if (v.type === TOY_HAULER_TYPE) return vaultOf(v.id) !== "closed";
  return (useBackDoors.getState().doors[v.id]?.to ?? 0) > 0;
}

/** Set a back moving toward open (1) or shut (0) from wherever it is now. */
export function setBack(id: string, open: boolean, now = nowSeconds()) {
  const from = backProgress(id, now);
  useBackDoors.setState((s) => ({ doors: { ...s.doors, [id]: { from, to: open ? 1 : 0, at: now } } }));
}

/** Everything shut (a fresh game). */
export function resetBackDoors() {
  useBackDoors.setState({ doors: {} });
}

/** The last press, to fold a double tap (or E plus a tap) into one. */
const lastPress = { id: "", at: -Infinity };
/** True for a real press; false for the same back again inside BACK_GRACE_MS. */
export function acceptBackPress(id: string, nowMs: number): boolean {
  if (lastPress.id === id && nowMs - lastPress.at >= 0 && nowMs - lastPress.at < BACK_GRACE_MS) return false;
  lastPress.id = id;
  lastPress.at = nowMs;
  return true;
}
/** Forget the last press (tests). */
export function clearBackPresses() {
  lastPress.id = "";
  lastPress.at = -Infinity;
}

export type BackToggle = { ok: boolean; open: boolean; message: string };

/**
 * Open a shut back or shut an open one. `speed` is how fast the ride (or the
 * truck towing the trailer) is going: you can't open a back on the move.
 * The toy hauler is not flipped here: its vault has its own steps.
 */
export function toggleBack(v: Pick<FleetVehicle, "id" | "type" | "capacity">, speed = 0, now = nowSeconds()): BackToggle {
  const spec = backSpec(v.type, v.capacity);
  if (!spec || spec.kind === "vault") return { ok: false, open: false, message: "This one has no back to open." };
  const opening = !isBackOpen(v);
  if (opening && Math.abs(speed) > BACK_OPEN_SPEED) return { ok: false, open: false, message: STOP_FIRST_HINT };
  setBack(v.id, opening, now);
  return { ok: true, open: opening, message: vaultHint(spec, opening) };
}

/**
 * The button and prompt words. Hank calls every back a vault, like the
 * Cybertruck's: "Open Vault" and "Close Vault", on a truck or a trailer.
 */
export function backLabel(open: boolean): string {
  return open ? "\u{1F512} Close Vault" : "\u{1F513} Open Vault";
}
/** What the hint says when a vault opens or shuts. */
export function vaultHint(spec: BackSpec, open: boolean): string {
  if (!open) return "\u{1F512} Vault closed.";
  return spec.kind === "ramp" && spec.holeZ === null
    ? "\u{1F513} Vault open! The ramp is down, so drive right up."
    : `\u{1F513} Vault open! The ${spec.what} is open.`;
}
export const STOP_FIRST_HINT = "Stop first, then open the vault! \u{1F6D1}";
export const AUTO_CLOSE_HINT = "\u{1F512} Closed the vault so nothing falls out!";

// ---------------------------------------------------------------------------
// Standing at the back.
// ---------------------------------------------------------------------------

type Pose = { position: { x: number; z: number }; heading: number };
/** Where a ride is: a towed trailer as drawn this frame, anything else where it was left. */
export function livePose(v: FleetVehicle): Pose {
  return trailerTransforms.get(v.id) ?? v;
}

/**
 * How far a point is behind this back, or null when it is not at the back
 * (beside it, in front of it, or too far behind).
 */
export function behindBack(spec: BackSpec, pose: Pose, p: { x: number; z: number }): number | null {
  const local = toLocal(pose as Pick<FleetVehicle, "position" | "heading">, p.x, p.z);
  if (Math.abs(local.x) > spec.halfWidth + BACK_SIDE) return null;
  // The tailgate corners still count; up beside the cab does not.
  if (local.z > spec.zRear + BACK_CORNER || local.z < spec.zRear - BACK_REACH) return null;
  return Math.hypot(Math.max(0, Math.abs(local.x) - spec.halfWidth), Math.max(0, spec.zRear - local.z));
}

/** The ride or trailer whose back you are standing at (on foot), nearest first. Not the toy hauler, not cargo. */
export function nearestBack(
  a: Pick<AdventureProgress, "fleet">,
  p: { x: number; z: number },
  poseOf: (v: FleetVehicle) => Pose = livePose,
): { v: FleetVehicle; spec: BackSpec; d: number } | null {
  let loaded: Set<string> | null = null;
  let best: { v: FleetVehicle; spec: BackSpec; d: number } | null = null;
  for (const id in a.fleet) {
    const v = a.fleet[id];
    const spec = backSpec(v.type, v.capacity);
    if (!spec || spec.kind === "vault") continue;
    const pose = poseOf(v);
    // Cheap first: nothing is longer than the mega trailer.
    if (Math.abs(pose.position.x - p.x) > 16 || Math.abs(pose.position.z - p.z) > 16) continue;
    const d = behindBack(spec, pose, p);
    if (d === null || (best && d >= best.d)) continue;
    loaded ??= new Set(Object.values(a.fleet).flatMap((o) => o.cargo ?? []));
    if (loaded.has(v.id)) continue;
    best = { v, spec, d };
  }
  return best;
}

/** The E prompt at the back of a ride or trailer, on foot. */
export function backInteraction(
  a: Pick<AdventureProgress, "fleet">,
  p: { x: number; z: number },
  mode: string,
  poseOf?: (v: FleetVehicle) => Pose,
): Interaction | null {
  if (mode !== "foot") return null;
  const near = nearestBack(a, p, poseOf);
  if (!near) return null;
  const open = isBackOpen(near.v);
  return {
    id: `back:toggle:${near.v.id}`,
    label: backLabel(open),
    icon: open ? "\u{1F512}" : "\u{1F513}",
    kind: "back",
    // Right at the back it beats the ride's own "Get in" (measured to its middle).
    distance: Math.max(0.3, near.d),
    ready: true,
  };
}

/** While driving: your ride's back and the hitched trailer's back, when they have one. */
export function drivingBacks(a: Pick<AdventureProgress, "fleet" | "activeVehicleId">): { v: FleetVehicle; trailer: boolean }[] {
  const ride = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
  if (!ride) return [];
  const out: { v: FleetVehicle; trailer: boolean }[] = [];
  const own = backSpec(ride.type, ride.capacity);
  if (own && own.kind !== "vault") out.push({ v: ride, trailer: false });
  const towed = ride.hitch ? a.fleet[ride.hitch] : undefined;
  if (towed && backSpec(towed.type, towed.capacity)) out.push({ v: towed, trailer: true });
  return out;
}

/** The open backs that driving at `speed` shuts: your ride's and the trailer's on your hitch. */
const NONE: readonly FleetVehicle[] = [];
export function backsToAutoClose(a: Pick<AdventureProgress, "fleet" | "activeVehicleId">, speed: number): readonly FleetVehicle[] {
  // Checked every frame while driving: nothing to make below the speed.
  if (Math.abs(speed) <= BACK_CLOSE_SPEED) return NONE;
  return drivingBacks(a)
    .map((b) => b.v)
    .filter((v) => isBackOpen(v));
}

// ---------------------------------------------------------------------------
// Driving up onto a trailer.
// ---------------------------------------------------------------------------

/** Deck trailers a ride can drive up onto once the vault (ramp gate) is down. */
export const DRIVE_ON_TRAILERS: readonly string[] = ["trailer", "megatrailer"];
export const isDriveOnTrailer = (type: string) => DRIVE_ON_TRAILERS.includes(type);

/** One solid box in the trailer's frame: half sizes, middle, and a turn about x. */
export type DeckBox = { half: [number, number, number]; at: [number, number, number]; tilt: number };

/**
 * What makes a deck trailer solid. The deck is a block from near the ground
 * up to the deck top. Shut, the gate stands across the back as a wall you
 * can't drive through. Open, the gate (or the two car ramps) lies down as a
 * slope from the deck to the ground, a little longer than drawn so it meets
 * the dirt wherever the trailer sits.
 */
export function deckBoxes(spec: BackSpec, length: number, width: number, open: boolean): DeckBox[] {
  const deckTop = spec.hingeY;
  const out: DeckBox[] = [{ half: [width / 2, 0.35, length / 2], at: [0, deckTop - 0.35, 0], tilt: 0 }];
  if (!open) {
    out.push({ half: [width / 2, spec.height / 2, 0.06], at: [0, deckTop + spec.height / 2, spec.hingeZ - 0.06], tilt: 0 });
    return out;
  }
  // Long enough to reach 0.95 m below the deck's hinge line: past the dirt
  // whether the trailer is parked (up to 0.87 m) or on a hitch (0.7 m).
  const reach = Math.max(spec.height + 0.4, (deckTop + 0.95) / Math.max(0.2, -Math.cos(spec.open)));
  for (const x of spec.ramps ?? [spec.x]) {
    // The ramp's middle, turned down about the hinge like the drawn gate.
    const along = reach / 2;
    out.push({
      half: [spec.width / 2, along, 0.04],
      at: [x, deckTop + along * Math.cos(spec.open), spec.hingeZ + along * Math.sin(spec.open)],
      tilt: spec.open,
    });
  }
  return out;
}
