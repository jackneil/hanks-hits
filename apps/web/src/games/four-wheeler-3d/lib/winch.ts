/**
 * A winch on every land ride.
 *
 * Hank's rules: walk to the front of a ride and press W (or tap "W Open
 * Winch") to take the hook in your hand. Carry it to another ride, a tree, a
 * log or a rock and tap "Attach". Then get in either ride and winch in: a
 * stuck ride comes out of the mud, a log drags along, and a tree or a rock
 * holds fast and pulls your own ride out to it.
 *
 * Pure numbers and geometry only; components/Winch.tsx draws and runs it.
 */
import { AIR_VEHICLES, WATER_VEHICLES } from "./catalog";
import { transportTuning } from "./transport";
import { parkedPose, tuningFor, VEHICLE_IDS } from "./vehicles";

/**
 * Where the winch sits on one kind of vehicle and how hard it pulls.
 * `front` is meters ahead of the vehicle's middle (the bumper, bow or nose),
 * `height` meters above the ground (or the water, for a boat), `pull` the
 * winch rating in newtons.
 */
export type WinchSpec = { front: number; height: number; pull: number; mount: "bumper" | "bow" | "nose" };

/**
 * How hard each winch pulls, in newtons: scaled to the vehicle. A bicycle's
 * little winch barely tugs; a semi's could pull a house. Real winches are
 * rated at about 1.5 times the vehicle's weight (an ATV's is about 13 kN).
 */
export const WINCH_PULL: Record<string, number> = {
  // Land rides.
  atv: 13000,
  utv: 18000,
  truck: 54000,
  moto: 4000,
  lambo: 25000,
  semi: 130000,
  firetruck: 160000,
  monster: 60000,
  racecar: 15000,
  muscle: 25000,
  tractor: 45000,
  rv: 100000,
  bike: 1500,
  kids: 1000,
  bmx: 1500,
  cruiser: 1500,
  mtb: 1500,
  road: 1500,
  ebike: 2000,
  emtb: 2000,
  supere: 2500,
  midtractor: 100000,
  bigtractor: 200000,
  combine: 180000,
  bigcombine: 220000,
  // Boats: a bow winch, for pulling up on a beach.
  boat: 15000,
  pontoon: 15000,
  jetski: 5000,
  canoe: 1500,
  sailboat: 15000,
  tugboat: 200000,
  minifishingboat: 12000,
  fishingboat: 60000,
  yacht: 120000,
  // Aircraft: a small nose winch (a rescue hoist on the helicopters).
  plane: 15000,
  heli: 20000,
  biplane: 10000,
  chopper: 30000,
  jet: 40000,
};

/** Every vehicle the game has: the land ride ids, the boats and the aircraft. */
export const WINCH_VEHICLES: readonly string[] = [
  ...VEHICLE_IDS.filter((id) => id !== "foot"),
  ...WATER_VEHICLES,
  ...AIR_VEHICLES,
];

function buildSpec(type: string): WinchSpec {
  const pull = WINCH_PULL[type] ?? 10000;
  if ((WATER_VEHICLES as readonly string[]).includes(type)) {
    const t = transportTuning(type);
    return { front: t.length / 2, height: t.deckHeight * 0.8, pull, mount: "bow" };
  }
  if ((AIR_VEHICLES as readonly string[]).includes(type)) {
    const t = transportTuning(type);
    return { front: t.length / 2 - 0.3, height: 0.9, pull, mount: "nose" };
  }
  const t = tuningFor(type);
  return {
    front: t.chassis.length / 2 + 0.06,
    // The bottom of the chassis plus a hand: about axle height.
    height: parkedPose(t).chassisY - t.chassis.height / 2 + 0.12,
    pull,
    mount: "bumper",
  };
}

/** The winch table: one entry for every vehicle in the game. */
export const WINCH_TABLE: Record<string, WinchSpec> = Object.fromEntries(
  WINCH_VEHICLES.map((type) => [type, buildSpec(type)]),
);

/** The winch on a vehicle type, or null for things that have none (trailers, the train). */
export function winchSpec(type: string): WinchSpec | null {
  return WINCH_TABLE[type] ?? null;
}
export const hasWinch = (type: string) => winchSpec(type) !== null;

/** Stand this close to the front bumper to open the winch, in meters. */
export const FRONT_RANGE = 2;
/** ...and face the ride within this angle (radians, about 70 degrees). */
export const FACING_ANGLE = 1.22;
/** The cable is this long. */
export const CABLE_MAX = 30;
/** Bring the hook this close to something to attach it. */
export const ATTACH_RANGE = 2.5;
/** How fast the winch spools up to full pull, as a share of full per second. */
export const SPOOL_RATE = 0.8;
/** How fast a free ride or a log drags along the ground while winching, m/s. */
export const DRAG_SPEED = 1.4;

type Pose = { x: number; z: number; heading: number };
type Flat = { x: number; z: number };

/** The winch on the front of a vehicle, `front` meters ahead of its middle. */
export function bumperPoint(ride: Pose, front: number): Flat {
  return {
    x: ride.x + Math.sin(ride.heading) * front,
    z: ride.z + Math.cos(ride.heading) * front,
  };
}

/** Smallest difference between two angles, 0..PI. */
const angleGap = (a: number, b: number) =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/**
 * True when someone on foot at `player` (looking along `player.heading`) is
 * standing at the front of the ride and facing it: within FRONT_RANGE of the
 * bumper, in front of it (not beside or behind), and looking at it.
 */
export function atFrontOf(
  player: Pose,
  ride: Pose & { type: string },
): boolean {
  const spec = winchSpec(ride.type);
  if (!spec) return false;
  const bumper = bumperPoint(ride, spec.front);
  if (Math.hypot(player.x - bumper.x, player.z - bumper.z) > FRONT_RANGE)
    return false;
  // In front of the nose, not off to the side of the hood.
  const fx = Math.sin(ride.heading),
    fz = Math.cos(ride.heading);
  const ahead = (player.x - ride.x) * fx + (player.z - ride.z) * fz;
  if (ahead < spec.front - 0.4) return false;
  // Looking back at the ride.
  const toRide = Math.atan2(ride.x - player.x, ride.z - player.z);
  return angleGap(player.heading, toRide) <= FACING_ANGLE;
}

/** The ride whose winch you can open from where you stand, or null. */
export function winchRideAt<T extends Pose & { type: string; id: string }>(
  player: Pose,
  rides: readonly T[],
  usable: (ride: T) => boolean = () => true,
): T | null {
  let best: T | null = null,
    bestD = Infinity;
  for (const r of rides) {
    if (!usable(r) || !atFrontOf(player, r)) continue;
    const b = bumperPoint(r, winchSpec(r.type)!.front),
      d = Math.hypot(player.x - b.x, player.z - b.z);
    if (d < bestD) {
      best = r;
      bestD = d;
    }
  }
  return best;
}

/**
 * Keep the hand on the end of the cable: a walker past CABLE_MAX from the
 * drum is held at the limit. Returns the allowed spot and whether it tugged.
 */
export function leash(
  drum: Flat,
  hand: Flat,
  max = CABLE_MAX,
): Flat & { tugged: boolean } {
  const dx = hand.x - drum.x,
    dz = hand.z - drum.z,
    d = Math.hypot(dx, dz);
  if (d <= max) return { x: hand.x, z: hand.z, tugged: false };
  return { x: drum.x + (dx / d) * max, z: drum.z + (dz / d) * max, tugged: true };
}

/** Things a hook can go on. */
export type AnchorKind = "ride" | "tree" | "log" | "rock";
export type Anchor = {
  kind: AnchorKind;
  /** Fleet id, scenery id, or log id. */
  id: string;
  x: number;
  z: number;
  /** Tree and rock size (1 is a normal one). */
  scale?: number;
  /** What to call a ride on the Attach button ("Truck"). */
  label?: string;
  /** A world ride that is not in the fleet yet (stunt lot, army motor pool): hooking it borrows it. */
  scenery?: string;
};

/** The Attach button names what the hook goes on. */
export function anchorName(a: Anchor): string {
  return a.kind === "ride" ? (a.label ?? "ride") : a.kind;
}

/** The closest thing within ATTACH_RANGE the hook can go on, never the winch ride itself. */
export function attachTarget(
  hand: Flat,
  candidates: readonly Anchor[],
  winchRideId: string | null,
  range = ATTACH_RANGE,
): Anchor | null {
  let best: Anchor | null = null,
    bestD = Infinity;
  for (const c of candidates) {
    if (c.kind === "ride" && c.id === winchRideId) continue;
    // A ride is big: measure to its middle but count it as 1.2 m closer.
    const d = Math.hypot(c.x - hand.x, c.z - hand.z) - (c.kind === "ride" ? 0.9 : 0);
    if (d <= range && d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/** How far past ATTACH_RANGE a thing already offered stays offered. */
export const ATTACH_KEEP = 1.5;

/**
 * attachTarget with a little stickiness: the thing already offered stays
 * offered until the hand moves well away from it, so standing right at the
 * edge of reach (or a small wobble of the hand) never makes the Attach
 * button blink on and off under a finger or the mouse.
 */
export function stickyAttachTarget(
  hand: Flat,
  candidates: readonly Anchor[],
  winchRideId: string | null,
  current: Anchor | null,
  range = ATTACH_RANGE,
): Anchor | null {
  const kept = current && candidates.find((c) => c.id === current.id);
  if (kept && attachTarget(hand, [kept], winchRideId, range + ATTACH_KEEP)) {
    // Something else much closer still wins.
    const best = attachTarget(hand, candidates, winchRideId, range);
    const d = (c: Anchor) => Math.hypot(c.x - hand.x, c.z - hand.z) - (c.kind === "ride" ? 0.9 : 0);
    return best && best.id !== kept.id && d(best) < d(kept) - 1 ? best : kept;
  }
  return attachTarget(hand, candidates, winchRideId, range);
}

/** How hard the winch on this vehicle can pull, in newtons. */
export function winchCapacity(type: string): number {
  return winchSpec(type)?.pull ?? 0;
}

/** Spool the pull up while the button is held; it lets go at once on release. */
export function stepPull(
  force: number,
  capacity: number,
  holding: boolean,
  dt: number,
): number {
  if (!holding) return 0;
  return Math.min(capacity, force + capacity * SPOOL_RATE * Math.max(0, dt));
}

/** What happens to the far end of the cable when you winch in. */
export type PullOutcome =
  | "free-stuck" // a stuck ride: count toward winchPull
  | "drag" // a free ride or a log slides toward you
  | "self" // the winch ride is stuck: the anchor holds and pulls it out
  | "tow" // a tree or rock holds still and pulls the winch ride over to it
  | "hold"; // you are in the hooked ride: it stays put

/**
 * Which end moves. `driving` is the ride you are in (the winch ride or the
 * hooked ride), `stuck` says whether a ride is stuck in the mud.
 */
export function pullOutcome(
  anchor: Anchor,
  winchRideId: string,
  driving: string,
  stuck: (rideId: string) => boolean,
): PullOutcome {
  if (anchor.kind === "ride") {
    // Whichever ride you sit in, the hooked ride is the one pulled toward the winch.
    if (stuck(anchor.id)) return "free-stuck";
    if (stuck(winchRideId)) return "self";
    return driving === anchor.id ? "hold" : "drag";
  }
  if (stuck(winchRideId)) return "self";
  if (anchor.kind === "log") return "drag";
  // Trees and rocks never move (Hank's rule): they are anchors, and winching
  // in pulls the winch ride over to them.
  return "tow";
}

/** Strain on the meter, 0..1+: how close the pull is to doing the job. */
export function strain(force: number, needed: number): number {
  return needed > 0 ? Math.max(0, force / needed) : 0;
}

/** Move `from` toward `to` by up to `step` meters, stopping `gap` short. */
export function dragToward(
  from: Flat,
  to: Flat,
  step: number,
  gap: number,
): Flat & { arrived: boolean } {
  const dx = to.x - from.x,
    dz = to.z - from.z,
    d = Math.hypot(dx, dz);
  if (d <= gap) return { x: from.x, z: from.z, arrived: true };
  const move = Math.min(step, d - gap);
  return {
    x: from.x + (dx / d) * move,
    z: from.z + (dz / d) * move,
    arrived: d - move <= gap + 1e-6,
  };
}

/**
 * A hanging cable between two points: a parabola that sags more when there is
 * slack and pulls straight when it is tight. `tight` is 0 (slack) to 1.
 */
export function cablePoints(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  tight: number,
  count = 24,
): { x: number; y: number; z: number }[] {
  const span = Math.hypot(b.x - a.x, b.z - a.z);
  const sag = (1 - Math.min(1, Math.max(0, tight))) * Math.min(2.5, 0.08 * span + 0.15);
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t - 4 * sag * t * (1 - t),
      z: a.z + (b.z - a.z) * t,
    };
  });
}
