/**
 * The toy hauler: a long fifth-wheel camper with a garage in back.
 *
 * Hank: "With the toy hauler camper, you should be able to go to the back of
 * it and click 'Open Vault.' Then it will open the back of it... and you can
 * see the cars that are in the toy hauler. Make it a longer camper and make it
 * so it has a patio on the back. When you open up the vault, it'll open up so
 * it's flat, and then it'll have a patio... with the sides and rails on the
 * sides, with the little area and stairs to walk down to get off of it.
 * First, when you click 'Open Vault,' it'll do that. Then, when you click
 * 'Put the rest of the way down,' it will put the back of the trailer all the
 * way down. Then you can drive up to two cars into the toy hauler."
 *
 * The vault (the big rear ramp door) has three positions:
 *   closed -> "📦 Open Vault" -> patio (flat, rails up, stairs down)
 *   patio  -> "⬇️ Put the rest of the way down" -> ramp (a drive-on ramp)
 *   patio or ramp -> "⬆️ Close Vault" -> closed
 * Where the door is lives in the session (useToyHaulerVault); what is parked
 * inside is the saved trailer cargo (FleetVehicle.cargo), the same list a car
 * trailer uses, so loaded rides ride along when you tow it, stay through a
 * save, and are hidden from the world while they are inside.
 *
 * Pure rules and geometry. components/ToyHauler*.tsx draws it, makes it solid
 * and runs the buttons; components/models/rvBodies.ts builds its shell.
 */
import { isVisitorRide, VISITOR_RIDE_HINT } from "./borrowedRides";
import { create } from "zustand";
import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import { tuningFor } from "./vehicles";
import { isAirVehicle, isLandVehicle, isTrailer, isWaterVehicle } from "./catalog";
import { militarySpec } from "./armyCatalog";
import { rideLabel } from "./rideNames";

export const TOY_HAULER_TYPE = "toyhauler";

export { TOY_HAULER, REAR_Z, GARAGE_FRONT_Z, FLOOR_Y, RAMP_SLOPE } from "./toyHaulerShape";
import { TOY_HAULER, REAR_Z, GARAGE_FRONT_Z, FLOOR_Y, RAMP_SLOPE } from "./toyHaulerShape";

export const isToyHauler = (type: string) => type === TOY_HAULER_TYPE;

// ---------------------------------------------------------------------------
// The vault door.
// ---------------------------------------------------------------------------

export type VaultState = "closed" | "patio" | "ramp";
export type VaultAction = "open" | "down" | "close";

/** The button labels, exactly as Hank said them. */
export const VAULT_LABELS: Record<VaultAction, string> = {
  open: "📦 Open Vault",
  down: "⬇️ Put the rest of the way down",
  close: "⬆️ Close Vault",
};

/** The buttons for each position, in order. */
export function vaultActions(state: VaultState): VaultAction[] {
  if (state === "closed") return ["open"];
  if (state === "patio") return ["down", "close"];
  return ["close"];
}

export const CLOSE_BLOCKED = "A ride is on the ramp! Drive it in or off first, then close the vault.";

/** Every toy hauler action the runtime handles ("toyhauler:<command>"). Buttons only ever send these. */
export const TOY_HAULER_COMMANDS = ["open", "down", "close", "unload", "driveout"] as const;
export type ToyHaulerCommand = (typeof TOY_HAULER_COMMANDS)[number];
export const isToyHaulerCommand = (c: string): c is ToyHaulerCommand => (TOY_HAULER_COMMANDS as readonly string[]).includes(c);

/** Where each button leaves the door. */
const TARGET: Record<VaultAction, VaultState> = { open: "patio", down: "ramp", close: "closed" };

/**
 * Press a vault button. `rampBusy` says a ride (not loaded) sits on the ramp
 * or in the doorway, which keeps the door from closing on it. A second tap
 * of a button that already happened (a double tap on a phone) does nothing:
 * `state` comes back unchanged with no message.
 */
export function pressVault(
  state: VaultState,
  action: VaultAction,
  rampBusy = false,
): { state: VaultState; message: string | null } | { error: string } {
  // Already there (or already further along): nothing to do.
  if (TARGET[action] === state || (action === "open" && state === "ramp")) return { state, message: null };
  if (action === "down" && state === "closed") return { error: "Tap 📦 Open Vault first!" };
  if (action === "open") return { state: "patio", message: "📦 The vault is open! It's a patio now. Walk out, or tap Put the rest of the way down to drive in." };
  if (action === "down") return { state: "ramp", message: "⬇️ Ramp down! Drive up to two rides into the toy hauler." };
  if (rampBusy) return { error: CLOSE_BLOCKED };
  return { state: "closed", message: "⬆️ Vault closed. Your toys are safe inside." };
}

/** How long the door takes to move, seconds. */
export const VAULT_SECONDS = 1.5;

/** The door's angle about its hinge: up (closed), level (patio), or sloped to the ground (ramp). */
export function doorAngle(state: VaultState): number {
  return state === "closed" ? Math.PI / 2 : state === "patio" ? 0 : -RAMP_SLOPE;
}
/** The patio rails and stairs: 1 when out, 0 when folded away. */
export const patioOut = (state: VaultState) => (state === "patio" ? 1 : 0);

/** Smooth 0..1 progress of a move that started `elapsed` seconds ago. */
export function vaultEase(elapsed: number): number {
  const t = Math.max(0, Math.min(1, elapsed / VAULT_SECONDS));
  return t * t * (3 - 2 * t);
}

/** Every toy hauler's door, this session (a reload finds them closed). */
type VaultEntry = { state: VaultState; from: VaultState; at: number };
type VaultStore = { vault: Record<string, VaultEntry>; set: (id: string, state: VaultState) => void };
/**
 * Shared through globalThis: when this file reloads while you play (a dev
 * hot reload), the buttons and the door keep reading the same store, so a
 * door you opened never looks shut to one of them.
 */
const useFreshToyHaulerVault = create<VaultStore>()((set) => ({
  vault: {},
  set: (id, state) =>
    set((s) => ({
      vault: { ...s.vault, [id]: { state, from: s.vault[id]?.state ?? "closed", at: performance.now() } },
    })),
}));
const shared = globalThis as typeof globalThis & {
  __fw3dToyHaulerVault?: typeof useFreshToyHaulerVault;
  __fw3dToyHaulerCamera?: { pose: HaulerPose | null };
};
export const useToyHaulerVault = (shared.__fw3dToyHaulerVault ??= useFreshToyHaulerVault);
export const vaultOf = (id: string): VaultState => useToyHaulerVault.getState().vault[id]?.state ?? "closed";

// ---------------------------------------------------------------------------
// What fits.
// ---------------------------------------------------------------------------

export const TOO_BIG = "Too tall for the toy hauler door! Try a flatbed trailer. 🚚";
export const FULL = `The toy hauler is full! (${TOY_HAULER.capacity}/${TOY_HAULER.capacity})`;
export const NO_ROOM = "No room left! The ride inside fills the garage.";
export const FILLS = "🚗 Loaded! (fills the garage)";

/** The giants: monster trucks, semis, fire trucks, farm machines and motorhomes. */
const GIANTS = new Set(["monster", "semi", "firetruck", "tractor", "midtractor", "bigtractor", "combine", "bigcombine", "rv", "classa", "classb"]);
/** Biggest ride the door and garage take, meters. */
const DOOR = { length: 9.0, width: 2.3, height: 2.45 };
/** Space between two rides in the garage, and off the front wall. */
const GAP = 0.3;

/** A ride's size: its chassis, or an army ride's own size. */
export function rideSize(type: string): { length: number; width: number; height: number } {
  const army = militarySpec(type);
  if (army) return { length: army.length, width: army.width, height: army.height };
  const c = tuningFor(type).chassis;
  return { length: c.length, width: c.width, height: c.height };
}

/**
 * Any car fits: cars, SUVs, pickups (the F-250 too), every Tesla, sports
 * cars, UTVs, ATVs, dirt bikes and the army jeep. Only the giants don't.
 */
export function fitsToyHauler(type: string): boolean {
  const army = militarySpec(type);
  if (army) return army.cls === "wheeled" && army.length <= 6 && army.width <= DOOR.width && army.height <= DOOR.height;
  if (!isLandVehicle(type) || isTrailer(type) || isWaterVehicle(type) || isAirVehicle(type)) return false;
  if (GIANTS.has(type) || /monster|tractor|combine/.test(type)) return false;
  const c = rideSize(type);
  return c.length <= DOOR.length && c.width <= DOOR.width && c.height <= DOOR.height;
}

const used = (types: readonly string[]) => types.reduce((n, t) => n + rideSize(t).length + GAP, 0);
/** Room in a garage holding `types` for one more `type` (two rides at most). */
export function roomFor(types: readonly string[], type: string): boolean {
  return types.length < TOY_HAULER.capacity && used(types) + rideSize(type).length + GAP <= TOY_HAULER.garageDepth;
}
/** Where each parked ride's middle is (local z): nose to tail from the front wall. */
export function cargoSlots(types: readonly string[]): number[] {
  let front = GARAGE_FRONT_Z - GAP;
  return types.map((t) => {
    const len = rideSize(t).length,
      z = front - len / 2;
    front -= len + GAP;
    return z;
  });
}

export const haulerCount = (v: FleetVehicle) => v.cargo.length;
export const loadedLabel = (n: number) => `🚗 Loaded! ${n}/${TOY_HAULER.capacity} in the toy hauler`;
const cargoTypes = (a: AdventureProgress, v: FleetVehicle) => v.cargo.map((id) => a.fleet[id]?.type).filter((t): t is string => !!t);

/** Why a ride can't drive in right now (null when it can). */
export function cantLoad(a: AdventureProgress, hauler: FleetVehicle, type: string): string | null {
  if (!fitsToyHauler(type)) return TOO_BIG;
  if (hauler.cargo.length >= TOY_HAULER.capacity) return FULL;
  if (!roomFor(cargoTypes(a, hauler), type)) return NO_ROOM;
  return null;
}

/**
 * Park a ride in the garage: it joins the trailer's cargo (saved), steps out
 * of the world, and you are on foot. Says why not when it can't.
 */
export function loadToyHauler(
  a: AdventureProgress,
  haulerId: string,
  rideId: string,
): { adventure: AdventureProgress; message: string; ok: boolean } {
  const hauler = a.fleet[haulerId],
    ride = a.fleet[rideId];
  const no = (message: string) => ({ adventure: a, message, ok: false });
  if (!hauler || !isToyHauler(hauler.type) || !ride || rideId === haulerId) return no("That can't go in the toy hauler.");
  // A friend's ride you are driving (multiplayer) is theirs: it can't go in your trailer.
  if (isVisitorRide(rideId) || isVisitorRide(haulerId)) return no(VISITOR_RIDE_HINT);
  if (Object.values(a.fleet).some((v) => v.cargo.includes(rideId))) return no("That ride is already loaded.");
  const why = cantLoad(a, hauler, ride.type);
  if (why) return no(why);
  if (ride.hitch) return no("Unhitch your trailer first, then drive in.");
  const cargo = [...hauler.cargo, rideId];
  const types = [...cargoTypes(a, hauler), ride.type];
  // A big pickup can take the whole garage: say so.
  const fills = cargo.length < TOY_HAULER.capacity && !roomFor(types, "atv");
  return {
    adventure: {
      ...a,
      activeVehicleId: a.activeVehicleId === rideId ? null : a.activeVehicleId,
      fleet: {
        ...a.fleet,
        [haulerId]: { ...hauler, cargo },
        // Where the hauler is, so the map and the phone know where it went.
        [rideId]: { ...ride, parked: true, position: { ...hauler.position }, heading: hauler.heading },
      },
    },
    message: fills
      ? FILLS
      : cargo.length < TOY_HAULER.capacity && !roomFor(types, "tesla")
        ? `${loadedLabel(cargo.length)}. Room for an ATV or a dirt bike!`
        : loadedLabel(cargo.length),
    ok: true,
  };
}

/** Where a pose (the trailer body, world meters) puts one of its own local points. */
export type HaulerPose = { x: number; y: number; z: number; heading: number };
export function haulerToWorld(pose: HaulerPose, lx: number, ly: number, lz: number) {
  const c = Math.cos(pose.heading),
    s = Math.sin(pose.heading);
  return { x: pose.x + lx * c + lz * s, y: pose.y + ly, z: pose.z - lx * s + lz * c };
}
/** A world point in the trailer's own frame (writes into `out`, no garbage). */
export function worldToHauler(pose: HaulerPose, x: number, y: number, z: number, out: { x: number; y: number; z: number }) {
  const c = Math.cos(pose.heading),
    s = Math.sin(pose.heading),
    dx = x - pose.x,
    dz = z - pose.z;
  out.x = dx * c - dz * s;
  out.y = y - pose.y;
  out.z = dx * s + dz * c;
  return out;
}

/** Behind the ramp's foot, on the ground: where an unloaded ride is set down. */
export function rampFoot(pose: HaulerPose, i = 0) {
  const behind = REAR_Z - TOY_HAULER.door * Math.cos(RAMP_SLOPE) - 3.2;
  return haulerToWorld(pose, i % 2 ? 3.2 : 0, TOY_HAULER.ground, behind - Math.floor(i / 2) * 5.5);
}

/**
 * Take a ride out of the garage: "slot" leaves it in its parking spot (you
 * then drive it down the ramp), "ramp" sets it on the ground behind.
 */
export function unloadToyHauler(
  a: AdventureProgress,
  haulerId: string,
  rideId: string,
  pose: HaulerPose,
  where: "slot" | "ramp",
): { adventure: AdventureProgress; message: string; ok: boolean } {
  const hauler = a.fleet[haulerId],
    ride = a.fleet[rideId];
  if (!hauler || !ride || !hauler.cargo.includes(rideId)) return { adventure: a, message: "That ride isn't in the toy hauler.", ok: false };
  const slot = hauler.cargo.indexOf(rideId);
  const t = tuningFor(ride.type);
  const at =
    where === "slot"
      ? haulerToWorld(pose, 0, FLOOR_Y + t.chassis.height / 2 + t.wheelRadius + t.suspension.restLength + 0.05, cargoSlots(cargoTypes(a, hauler))[slot])
      : rampFoot(pose, slot);
  // A ride set down outside faces away from the trailer, ready to drive off.
  const heading = where === "slot" ? pose.heading : pose.heading + Math.PI;
  return {
    adventure: {
      ...a,
      fleet: {
        ...a.fleet,
        [haulerId]: { ...hauler, cargo: hauler.cargo.filter((id) => id !== rideId) },
        [rideId]: { ...ride, parked: true, position: { x: at.x, y: at.y, z: at.z }, heading },
      },
    },
    message: where === "slot" ? `🚗 Back down the ramp to drive your ${rideLabel(ride.type)} out!` : `📤 Your ${rideLabel(ride.type)} is out behind the toy hauler.`,
    ok: true,
  };
}

// ---------------------------------------------------------------------------
// Where you are, in the trailer's frame.
// ---------------------------------------------------------------------------

/** Standing or parked in the doorway, on the patio or on the ramp (for "close"). */
export function onRampOrDoorway(local: { x: number; z: number }): boolean {
  return Math.abs(local.x) < TOY_HAULER.halfWidth + 0.4 && local.z < REAR_Z + 1.2 && local.z > REAR_Z - TOY_HAULER.door - 0.8;
}
/** Inside the garage (between the door and the front wall). */
export function inGarage(local: { x: number; y: number; z: number }): boolean {
  return Math.abs(local.x) < TOY_HAULER.halfWidth && local.z > REAR_Z && local.z < GARAGE_FRONT_Z && local.y > FLOOR_Y - 0.4 && local.y < FLOOR_Y + TOY_HAULER.headroom;
}
/** Close enough to the back to work the vault: on foot, or in a ride parked behind it. */
export function byTheVault(local: { x: number; z: number }, mode: string): boolean {
  if (mode === "foot") return Math.abs(local.x) < 3.2 && local.z < REAR_Z + 3 && local.z > REAR_Z - TOY_HAULER.door - 4.5;
  if (mode === "vehicle") return Math.abs(local.x) < 3.5 && local.z < REAR_Z && local.z > REAR_Z - TOY_HAULER.door - 9;
  return false;
}

/**
 * Driven far enough in to park: the whole ride is past the door line, in the
 * garage, and slow. `halfLength` is half the ride's length.
 */
export function parkedInside(local: { x: number; y: number; z: number }, halfLength: number, speed: number): boolean {
  return inGarage(local) && local.z - halfLength > REAR_Z + 0.15 && Math.abs(speed) < 3;
}

/** Where the lowered ramp meets the ground, local z. */
const RAMP_FOOT_Z = REAR_Z - TOY_HAULER.door * Math.cos(RAMP_SLOPE);

/**
 * An army ground ride drives on the ground only (components/army/ArmyRide.tsx)
 * and cannot climb the ramp, so the ramp stops it. Pulled up square behind
 * the lowered ramp, its near end on the ramp and still pushing in (forward,
 * or backing in), it parks inside like a car that drove up. `relHeading` is
 * the ride's heading minus the trailer's; `local` is the ride's middle in
 * the trailer's frame.
 */
export function atRampFoot(local: { x: number; z: number }, halfLength: number, relHeading: number, speed: number): boolean {
  const along = Math.cos(relHeading),
    square = Math.abs(along);
  if (square < 0.9 || Math.abs(local.x) > TOY_HAULER.innerHalfWidth) return false;
  // Moving toward the trailer, slowly (the ramp holds it back).
  const inward = speed * along;
  if (inward <= 0.05 || Math.abs(speed) >= 3) return false;
  return local.z < REAR_Z && local.z + halfLength * square > RAMP_FOOT_Z - 0.3;
}

// ---------------------------------------------------------------------------
// The follow camera in the garage.
// ---------------------------------------------------------------------------

/**
 * While you drive in, the camera stays under the garage roof and between its
 * walls (the trailer is a moving body, so the camera's own wall check skips
 * it). Set by components/ToyHaulerRuntime.tsx, read by ChaseCamera.
 */
export const toyHaulerCamera: { pose: HaulerPose | null } = (shared.__fw3dToyHaulerCamera ??= { pose: null });
const scratch = { x: 0, y: 0, z: 0 };
/** Pull a camera point back under the roof and inside the walls. Mutates `p`. */
export function clampToGarage<T extends { x: number; y: number; z: number }>(p: T, pose: HaulerPose): T {
  const local = worldToHauler(pose, p.x, p.y, p.z, scratch);
  // Only where the roof is overhead: behind the open door the sky's the limit.
  if (local.z < REAR_Z - 0.2 || local.z > GARAGE_FRONT_Z) return p;
  const margin = 0.3;
  const lx = Math.max(-TOY_HAULER.innerHalfWidth + margin, Math.min(TOY_HAULER.innerHalfWidth - margin, local.x));
  const ly = Math.min(FLOOR_Y + TOY_HAULER.headroom - margin, Math.max(FLOOR_Y + 0.5, local.y));
  const w = haulerToWorld(pose, lx, ly, local.z);
  p.x = w.x;
  p.y = w.y;
  p.z = w.z;
  return p;
}

/** The HUD bar's buttons beside a toy hauler. */
export type HaulerButton = { id: string; label: string; action: string; payload: string };
export function haulerButtons(hauler: FleetVehicle, state: VaultState, fleet: AdventureProgress["fleet"], onFoot = true): HaulerButton[] {
  const out: HaulerButton[] = vaultActions(state).map((action) => ({
    id: action,
    label: VAULT_LABELS[action],
    action: `toyhauler:${action}`,
    payload: JSON.stringify({ id: hauler.id }),
  }));
  // Taking a ride out is for when you're on foot (you're driving another one otherwise).
  if (state === "ramp" && onFoot)
    for (const rideId of hauler.cargo) {
      const ride = fleet[rideId];
      if (!ride) continue;
      const name = rideLabel(ride.type);
      out.push(
        { id: `drive-${rideId}`, label: `🚗 Drive out ${name}`, action: "toyhauler:driveout", payload: JSON.stringify({ id: hauler.id, ride: rideId }) },
        { id: `unload-${rideId}`, label: `📤 Unload ${name}`, action: "toyhauler:unload", payload: JSON.stringify({ id: hauler.id, ride: rideId }) },
      );
    }
  return out;
}

// ---------------------------------------------------------------------------
// What is solid (components/ToyHaulerModel.tsx makes these colliders).
// ---------------------------------------------------------------------------

/** One solid box in the trailer's frame: half sizes, center, and a tilt about x. */
export type HaulerBox = { name: string; half: [number, number, number]; pos: [number, number, number]; tilt?: number };

/** The patio rails stand this far in from the trailer's sides; the gate in the end rail is this wide each side of the middle. */
export const PATIO_RAIL_X = TOY_HAULER.innerHalfWidth - 0.05;
export const PATIO_GATE = 0.42;
/** The walkable slope under the steps reaches past them, so it is gentle to climb. */
export const STEP_RUN = 1.7;
/** The four steps you see: rise and run of each. */
export const STEP_RISE = TOY_HAULER.floor / 5;
export const STEP_TREAD = 1.0 / 5;
/** The on-foot controller climbs slopes up to this (components/Player.tsx). */
export const WALKABLE_SLOPE = Math.PI / 4;

/** Every solid box of a toy hauler with its vault in `state` and these rides parked inside. */
export function haulerBoxes(state: VaultState, parked: readonly string[]): HaulerBox[] {
  const G = TOY_HAULER.ground,
    hw = TOY_HAULER.halfWidth,
    top = G + TOY_HAULER.height,
    mid = (REAR_Z + GARAGE_FRONT_Z) / 2,
    depth = GARAGE_FRONT_Z - REAR_Z,
    floorBottom = FLOOR_Y - 0.2,
    wall = 0.08,
    len = TOY_HAULER.door,
    living = TOY_HAULER.length / 2 - GARAGE_FRONT_Z;
  const boxes: HaulerBox[] = [
    // The living area up front: solid (you can stand on its roof).
    { name: "living", half: [hw, (top - floorBottom) / 2, living / 2], pos: [0, (top + floorBottom) / 2, GARAGE_FRONT_Z + living / 2] },
    { name: "floor", half: [hw, 0.1, depth / 2], pos: [0, FLOOR_Y - 0.1, mid] },
    { name: "wall-left", half: [wall / 2, (top - floorBottom) / 2, depth / 2], pos: [-(hw - wall / 2), (top + floorBottom) / 2, mid] },
    { name: "wall-right", half: [wall / 2, (top - floorBottom) / 2, depth / 2], pos: [hw - wall / 2, (top + floorBottom) / 2, mid] },
    { name: "roof", half: [hw, (top - (FLOOR_Y + TOY_HAULER.headroom)) / 2, depth / 2], pos: [0, (top + FLOOR_Y + TOY_HAULER.headroom) / 2, mid] },
  ];
  // Rides parked inside are solid too, so the second one stops behind the first.
  const slots = cargoSlots(parked);
  parked.forEach((type, i) => {
    const c = rideSize(type);
    boxes.push({ name: `ride-${i}`, half: [c.width / 2, c.height / 2 + 0.2, c.length / 2], pos: [0, FLOOR_Y + c.height / 2 + 0.25, slots[i]] });
  });
  if (state === "closed") boxes.push({ name: "door", half: [hw, len / 2, 0.05], pos: [0, FLOOR_Y + len / 2, REAR_Z - 0.05] });
  if (state === "patio") {
    boxes.push({ name: "deck", half: [TOY_HAULER.innerHalfWidth, 0.05, len / 2], pos: [0, FLOOR_Y - 0.05, REAR_Z - len / 2] });
    for (const s of [-1, 1]) {
      boxes.push({ name: `rail-${s}`, half: [0.05, 0.55, len / 2], pos: [s * PATIO_RAIL_X, FLOOR_Y + 0.55, REAR_Z - len / 2] });
      boxes.push({ name: `gate-${s}`, half: [(PATIO_RAIL_X - PATIO_GATE) / 2, 0.55, 0.05], pos: [s * (PATIO_GATE + (PATIO_RAIL_X - PATIO_GATE) / 2), FLOOR_Y + 0.55, REAR_Z - len + 0.06] });
    }
    const slope = Math.atan2(TOY_HAULER.floor, STEP_RUN);
    boxes.push({
      name: "steps",
      half: [0.45, 0.04, Math.hypot(TOY_HAULER.floor, STEP_RUN) / 2],
      pos: [0, FLOOR_Y - TOY_HAULER.floor / 2 - 0.04 * Math.cos(slope), REAR_Z - len - STEP_RUN / 2 + 0.04 * Math.sin(slope)],
      tilt: -slope,
    });
  }
  if (state === "ramp")
    boxes.push({
      name: "ramp",
      half: [TOY_HAULER.innerHalfWidth, 0.05, len / 2],
      pos: [0, FLOOR_Y - (Math.sin(RAMP_SLOPE) * len) / 2 - 0.05 * Math.cos(RAMP_SLOPE), REAR_Z - (Math.cos(RAMP_SLOPE) * len) / 2 + 0.05 * Math.sin(RAMP_SLOPE)],
      tilt: -RAMP_SLOPE,
    });
  return boxes;
}

/**
 * The height of the highest walkable top surface under a point of the
 * trailer's frame (null when there is none: the ground is under you). For
 * tests: walk a line and make sure the floor never drops out.
 */
export function standingHeight(boxes: readonly HaulerBox[], lx: number, lz: number, below = Infinity): number | null {
  let best: number | null = null;
  for (const b of boxes) {
    const t = b.tilt ?? 0,
      c = Math.cos(t),
      s = Math.sin(t);
    // Into the box's own frame (it only tilts about x).
    const dz = lz - b.pos[2];
    if (Math.abs(lx - b.pos[0]) > b.half[0]) continue;
    // The top face: points pos + Rx(t)*(u, half_y, w), with Rx turning
    // (y, z) to (y cos t - z sin t, y sin t + z cos t); solve for w along z.
    const w = (dz - b.half[1] * s) / c;
    if (Math.abs(w) > b.half[2]) continue;
    const y = b.pos[1] + b.half[1] * c - w * s;
    // Only what you could step onto (not the roof over your head).
    if (y <= below && (best === null || y > best)) best = y;
  }
  return best;
}
