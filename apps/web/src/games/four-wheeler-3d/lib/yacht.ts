/**
 * The Mega Yacht's buttons, deck and toys. Hank: "How come, on the Mega
 * Yacht, I can't get off of the boat and just walk all around the boat, or
 * I can't go inside of the house that's in the yacht... Make a button that
 * says 'Get on deck'... 'Go in cabin'... buttons to get on the jet ski, the
 * boat, and the helicopter... If you get on the helicopter, you can click
 * 'Land'... 'Go home', and then it'll fly back to the landing pad on the
 * boat... With the side by side... a little water tram type of thing that
 * comes over, grabs it, and takes it back to the boat."
 *
 * Pure: which buttons show, where you may walk on deck, where each toy sits
 * aboard, and the steering that brings a toy home. The buttons are
 * components/ui/YachtBar.tsx; the trips and the ferry are
 * components/YachtRuntime.tsx; the deck walking is components/Player.tsx.
 */

import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import { LAKE } from "./landmarks";
import { DOCK_RECTS, MARINA } from "./marina";
import { transportTuning, yachtToyId } from "./transport";

export type YachtToy = {
  type: string;
  /** The existing launch action (components/TransportActions.tsx). */
  action: string;
  label: string;
  emoji: string;
};

/** Everything that rides aboard the Mega Yacht. */
export const YACHT_TOYS: readonly YachtToy[] = [
  { type: "minifishingboat", action: "boat:tender", label: "Fishing tender", emoji: "🚤" },
  { type: "jetski", action: "boat:jetski", label: "Jet ski", emoji: "🌊" },
  { type: "utv", action: "boat:utv", label: "Side-by-side", emoji: "🚙" },
  { type: "heli", action: "boat:heli", label: "Helicopter", emoji: "🚁" },
];

const issuedKey = (id: string) => `yacht-issued:${id}`;

/** True when this toy is aboard its yacht (never launched yet, or loaded back). */
export function toyAboard(a: Pick<AdventureProgress, "fleet" | "inventory">, yacht: FleetVehicle, type: string): boolean {
  const id = yachtToyId(yacht.id, type);
  const v = Object.hasOwn(a.fleet, id) ? a.fleet[id] : undefined;
  if (!v) return !a.inventory[issuedKey(id)];
  return yacht.cargo.includes(id);
}

/** The toy types aboard a yacht right now. */
export function toysAboard(a: Pick<AdventureProgress, "fleet" | "inventory">, yacht: FleetVehicle): string[] {
  return YACHT_TOYS.filter((t) => toyAboard(a, yacht, t.type)).map((t) => t.type);
}

/** The yacht a ride belongs to, when the ride is one of its toys. */
export function yachtOfToy(
  a: Pick<AdventureProgress, "fleet">,
  rideId: string,
): { yacht: FleetVehicle; toy: YachtToy } | null {
  for (const v of Object.values(a.fleet)) {
    if (v.type !== "yacht") continue;
    const toy = YACHT_TOYS.find((t) => yachtToyId(v.id, t.type) === rideId);
    if (toy) return { yacht: v, toy };
  }
  return null;
}

export type YachtButton = { id: string; label: string; action: string; payload?: string };

/** How close you must stand to a parked yacht to climb aboard onto its deck. */
export const YACHT_BOARD_RANGE = 12;

/**
 * The on-screen yacht buttons for what you're doing right now:
 *  - driving the yacht: Get on deck, Go in cabin, a Swap to ... per toy aboard;
 *  - on its deck: Drive the yacht, Go in cabin, the swaps;
 *  - riding one of its toys: Go home (and Land in the helicopter);
 *  - in its cabin: Go out on deck, Drive the yacht;
 *  - standing beside it: Get on deck.
 */
export function yachtButtons(
  a: Pick<AdventureProgress, "fleet" | "inventory" | "activeVehicleId">,
  mode: string,
  player: { x: number; z: number },
  trip: { toyId: string } | null = null,
  interior: { id: string; kind: string } | null = null,
): YachtButton[] {
  if (mode === "interior" && interior?.kind === "yacht")
    return [
      { id: "out", label: "🚶 Go out on deck", action: "yacht:deck", payload: interior.id },
      { id: "helm", label: "🛥️ Drive the yacht", action: "boat:helm" },
    ];
  const active = a.activeVehicleId && Object.hasOwn(a.fleet, a.activeVehicleId) ? a.fleet[a.activeVehicleId] : null;
  const swaps = (yacht: FleetVehicle): YachtButton[] =>
    YACHT_TOYS.filter((t) => toyAboard(a, yacht, t.type)).map((t) => ({
      id: `swap:${t.type}`,
      label: `🔁 Swap to ${t.label}`,
      action: t.action,
    }));
  if (active?.type === "yacht" && mode === "boat")
    return [
      { id: "deck", label: "🚶 Get on deck", action: "boat:deck" },
      { id: "cabin", label: "🛋️ Go in cabin", action: "boat:cabin" },
      ...swaps(active),
    ];
  if (active?.type === "yacht" && mode === "deck")
    return [
      { id: "helm", label: "🛥️ Drive the yacht", action: "boat:helm" },
      { id: "cabin", label: "🛋️ Go in cabin", action: "boat:cabin" },
      ...swaps(active),
    ];
  if (active && ["boat", "aircraft", "vehicle"].includes(mode)) {
    const owner = yachtOfToy(a, active.id);
    if (owner) {
      if (trip?.toyId === active.id) return [{ id: "stop", label: "✋ Stop going home", action: "yacht:stop" }];
      const out: YachtButton[] = [{ id: "home", label: "🏠 Go home", action: "yacht:home" }];
      if (owner.toy.type === "heli") out.unshift({ id: "land", label: "🛬 Land", action: "yacht:land" });
      return out;
    }
  }
  if (mode === "foot") {
    const near = Object.values(a.fleet)
      .filter((v) => v.type === "yacht" && v.parked)
      .find((v) => Math.hypot(v.position.x - player.x, v.position.z - player.z) <= YACHT_BOARD_RANGE);
    if (near) return [{ id: "board-deck", label: "🚶 Get on deck", action: "yacht:deck", payload: near.id }];
  }
  return [];
}

// ---------------------------------------------------------------------------
// THE DECK
// ---------------------------------------------------------------------------

/** Where each toy rides aboard, in the yacht's own meters (x across, z forward). */
export function toySpot(type: string): { x: number; y: number; z: number; scale: number; half: [number, number] } {
  const { length: l, width: w, deckHeight: deck } = transportTuning("yacht");
  switch (type) {
    case "jetski":
      return { x: w * 0.3, y: deck + 0.15, z: -l * 0.36, scale: 0.6, half: [0.6, 1.0] };
    case "minifishingboat":
      return { x: -w * 0.28, y: deck + 0.15, z: -l * 0.38, scale: 0.45, half: [0.7, 1.6] };
    case "utv":
      return { x: 0, y: deck + 0.05, z: l * 0.22, scale: 0.8, half: [1.0, 1.6] };
    default:
      // The helicopter sits on the pad on the top deck.
      return { x: 0, y: deck + 4.6, z: -l * 0.02, scale: 0.36, half: [0, 0] };
  }
}

/** The walkable main deck, in the yacht's own meters. */
export function deckLimits(type: string): { halfX: number; back: number; front: number } {
  const t = transportTuning(type);
  if (type === "yacht") return { halfX: t.width * 0.42, back: -t.length * 0.44, front: t.length * 0.34 };
  return { halfX: t.width * 0.32, back: -t.length * 0.4, front: t.length * 0.3 };
}

/**
 * Keep a walker on the deck (no falling overboard) and out of the toys
 * standing on it. Coordinates are the yacht's own (x across, z forward).
 */
export function clampOnDeck(type: string, x: number, z: number, aboard: readonly string[] = []): { x: number; z: number } {
  const lim = deckLimits(type);
  let cx = Math.max(-lim.halfX, Math.min(lim.halfX, x)),
    cz = Math.max(lim.back, Math.min(lim.front, z));
  if (type === "yacht")
    for (const toy of aboard) {
      if (toy === "heli") continue;
      const s = toySpot(toy),
        hx = s.half[0] + 0.35,
        hz = s.half[1] + 0.35;
      const dx = cx - s.x,
        dz = cz - s.z;
      if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
        // Step out the nearest side.
        const px = hx - Math.abs(dx),
          pz = hz - Math.abs(dz);
        if (px < pz) cx = s.x + Math.sign(dx || 1) * hx;
        else cz = s.z + Math.sign(dz || 1) * hz;
        cx = Math.max(-lim.halfX, Math.min(lim.halfX, cx));
        cz = Math.max(lim.back, Math.min(lim.front, cz));
      }
    }
  return { x: cx, z: cz };
}

/** A point in the yacht's own meters, out in the world. */
export function yachtToWorld(yacht: Pick<FleetVehicle, "position" | "heading">, x: number, y: number, z: number) {
  const c = Math.cos(yacht.heading),
    s = Math.sin(yacht.heading);
  return { x: yacht.position.x + c * x + s * z, y: yacht.position.y + y, z: yacht.position.z - s * x + c * z };
}

/** A world point in the yacht's own meters (the inverse of yachtToWorld). */
export function worldToYacht(yacht: Pick<FleetVehicle, "position" | "heading">, x: number, z: number) {
  const dx = x - yacht.position.x,
    dz = z - yacht.position.z,
    c = Math.cos(yacht.heading),
    s = Math.sin(yacht.heading);
  return { x: c * dx - s * dz, z: s * dx + c * dz };
}

/** Where the helicopter sets down: the pad on the yacht's top deck. */
export function helipadWorld(yacht: Pick<FleetVehicle, "position" | "heading">) {
  const s = toySpot("heli");
  return yachtToWorld(yacht, s.x, s.y + 0.3, s.z);
}

/** Just off the stern: where a boat toy launches from. */
export function sternWorld(yacht: Pick<FleetVehicle, "position" | "heading">) {
  const { length } = transportTuning("yacht");
  return yachtToWorld(yacht, 0, 0, -length / 2 - 6);
}

/**
 * Where a boat toy comes alongside to be lifted aboard: off the stern, or
 * off whichever side faces open water. A yacht tied up at the Marina dock
 * has the dock along one side and behind it, so that side is never used.
 */
export function homeApproach(yacht: Pick<FleetVehicle, "position" | "heading">): { x: number; z: number } {
  const { length, width } = transportTuning("yacht");
  const spots = [
    yachtToWorld(yacht, 0, 0, -length / 2 - 6),
    yachtToWorld(yacht, -(width / 2 + 6), 0, -length * 0.2),
    yachtToWorld(yacht, width / 2 + 6, 0, -length * 0.2),
    yachtToWorld(yacht, 0, 0, length / 2 + 6),
  ];
  const open = (p: { x: number; z: number }) =>
    !nearDock(p, DOCK_ROOM + 2) && Math.hypot(p.x - LAKE.x, p.z - LAKE.z) < LAKE.r - SHORE_ROOM;
  return spots.find(open) ?? spots[0];
}

// ---------------------------------------------------------------------------
// GOING HOME ON THE WATER
// ---------------------------------------------------------------------------

/** Room kept from the shore and from the Marina dock when steering home. */
const SHORE_ROOM = 14;
const DOCK_ROOM = 8;

function nearDock(p: { x: number; z: number }, room: number): boolean {
  return DOCK_RECTS.some((d) => p.x > d.minX - room && p.x < d.maxX + room && p.z > d.minZ - room && p.z < d.maxZ + room);
}

/** One scratch point for the dock check (it runs every physics step on a trip home). */
const probe = { x: 0, z: 0 };
/** Does the straight run from a to b pass the dock too closely? */
function crossesDock(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const n = Math.max(20, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    probe.x = a.x + (b.x - a.x) * t;
    probe.z = a.z + (b.z - a.z) * t;
    if (nearDock(probe, DOCK_ROOM)) return true;
  }
  return false;
}

/**
 * The next point to steer for on the way to `goal` across the lake: straight
 * there when the way is clear, otherwise around the end of the Marina dock.
 * Always well inside the shore.
 */
export function waterWaypoint(from: { x: number; z: number }, goal: { x: number; z: number }): { x: number; z: number } {
  const inside = (p: { x: number; z: number }) => {
    const r = Math.hypot(p.x - LAKE.x, p.z - LAKE.z),
      max = LAKE.r - SHORE_ROOM;
    return r <= max ? p : { x: LAKE.x + ((p.x - LAKE.x) / r) * max, z: LAKE.z + ((p.z - LAKE.z) / r) * max };
  };
  const target = inside(goal);
  if (!crossesDock(from, target)) return target;
  // Round the end of the dock. Which side we finish on is fixed by the goal
  // (not by where we are right now), so the route never flips back and forth.
  const goalSide = target.z >= MARINA.z ? 1 : -1,
    mySide = from.z >= MARINA.z ? 1 : -1;
  const corner = (sd: number) =>
    inside({ x: MARINA.tipX + DOCK_ROOM + 12, z: MARINA.z + sd * (MARINA.tipWidth / 2 + DOCK_ROOM + 6) });
  const outward = inside({ x: Math.max(from.x, MARINA.tipX) + 16, z: from.z });
  if (from.x > MARINA.tipX + DOCK_ROOM) return crossesDock(from, corner(goalSide)) ? outward : corner(goalSide);
  const next = mySide === goalSide ? null : corner(mySide);
  // Right beside the dock: first steer straight out, away from it.
  const away = inside({ x: from.x, z: MARINA.z + mySide * (MARINA.width / 2 + DOCK_ROOM + 6) });
  if (!next) return away;
  return crossesDock(from, next) ? away : next;
}

/** Boats in the middle of backing away from the dock. */
const BACKING = new WeakSet<object>();

/** Close and slow enough to be lifted aboard. */
export const CAPTURE_RADIUS = 7;
export const CAPTURE_SPEED = 3;
/** How hard a boat heading home plans to slow down (m/s²). */
const HOME_DECEL = 1.2;

/**
 * The stick for a boat heading home: steer at the next waypoint, plan the
 * speed by the distance left (brake early, so it never overshoots and
 * circles), and say when it is close and slow enough to be lifted aboard.
 */
export function homeSteer(
  s: { x: number; z: number; heading: number; speed: number },
  goal: { x: number; z: number },
  maxSpeed: number,
): { throttle: number; steer: number; brake: number; arrived: boolean } {
  const left = Math.hypot(goal.x - s.x, goal.z - s.z);
  if (left < CAPTURE_RADIUS && Math.abs(s.speed) < CAPTURE_SPEED) return { throttle: 0, steer: 0, brake: 1, arrived: true };
  const wp = waterWaypoint(s, goal);
  const want = Math.atan2(wp.x - s.x, wp.z - s.z);
  const turn = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading));
  const steer = Math.max(-1, Math.min(1, -turn * 2));
  // Nose in against the dock with the way out behind us: back off first.
  // Going backwards the tiller works the other way round, so full lock this
  // way swings the nose toward the way out: a three-point turn.
  // Once it starts backing it keeps going until the nose points the way out
  // (or there's plenty of room), so it doesn't dither at the edge.
  const backing = BACKING.has(s) ? Math.abs(turn) > 0.6 && nearDock(s, 12) : Math.abs(turn) > 2.0 && nearDock(s, 6);
  if (backing) {
    BACKING.add(s);
    if (s.speed > 0.5) return { throttle: 0, steer, brake: 1, arrived: false };
    return { throttle: -0.6, steer: Math.sign(turn), brake: 0, arrived: false };
  }
  BACKING.delete(s);
  // The fastest it should go here and still stop at the goal; slower in hard turns.
  let target = Math.min(maxSpeed, Math.sqrt(2 * HOME_DECEL * Math.max(0, left - 2)) + 1);
  if (Math.abs(turn) > 1.2) target = Math.min(target, Math.max(2, maxSpeed * 0.3));
  if (s.speed > target + 0.5) return { throttle: 0, steer, brake: 1, arrived: false };
  return { throttle: Math.max(0.12, Math.min(1, target / maxSpeed)), steer, brake: 0, arrived: false };
}

/** Where the water ferry meets the side-by-side: the lake edge nearest it. */
export function ferryShorePoint(utv: { x: number; z: number }): { x: number; z: number } {
  const dx = utv.x - LAKE.x,
    dz = utv.z - LAKE.z,
    r = Math.hypot(dx, dz) || 1,
    edge = LAKE.r - 10;
  return { x: LAKE.x + (dx / r) * edge, z: LAKE.z + (dz / r) * edge };
}
