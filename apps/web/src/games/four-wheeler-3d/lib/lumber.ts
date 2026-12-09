/**
 * Chainsaw, logs and log stacks.
 *
 * Cut a tree down with the chainsaw (or smash it with a fast ride) and it
 * leaves real logs lying on the ground. Logs stay where they fell until a kid
 * picks them up, loads them on a lumber trailer, or piles them into a stack
 * that a ride can drive straight over. Every log sells for $100 at the sell
 * box.
 *
 * Everything here is pure: the scene draws from it, the runtime edits with it,
 * and the tests prove it without a browser.
 */
import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import { OFFERS } from "./catalog";
import { resaleValue } from "./condition";

/** One felled log lying on the ground. */
export type Log = { id: string; x: number; z: number; heading: number };
/** A low pile of logs. Long and ramp shaped, so a ride drives over it. */
export type LogStack = Log & { count: number };

/** What one log pays at the sell box. */
export const LOG_VALUE = 100;
/** Sticker price of a chainsaw at the Anything Store and the Hunting Store. */
export const CHAINSAW_PRICE = 5000;
/** Used gear sells for half, so the chainsaw comes back as $2,500. */
export const CHAINSAW_RESALE = CHAINSAW_PRICE / 2;
/** Saved-world caps. Oldest logs and stacks sink away when these fill up. */
export const MAX_LOGS = 300;
export const MAX_STACKS = 60;
/** How many logs fit in your arms, and how many fit on the lumber trailer. */
export const MAX_CARRY = 4;
export const LUMBER_TRAILER_CAPACITY = 24;
/** How close you stand to a tree, log or stack for the E prompt. */
export const CUT_RANGE = 3;
export const LOG_RANGE = 2.6;
export const STACK_RANGE = 3.2;
/** Logs go on the hitched lumber trailer instead of your arms inside this. */
export const TRAILER_LOAD_RANGE = 6;
/** How long the saw runs before the tree comes down, in seconds. */
export const CUT_SECONDS = 1.5;
/** A ride this fast knocks a tree clean over into logs. */
export const SMASH_SPEED = 15;
/** Rides with a bed big enough for the free chainsaw rack. */
export const RACK_VEHICLES = [
  "truck",
  "utv",
  "atv",
  "monster",
  "tractor",
  "firetruck",
  "semi",
] as const;

export const isLumberTrailer = (type: string) => type === "lumbertrailer";
export const hasChainsawRack = (type: string) =>
  (RACK_VEHICLES as readonly string[]).includes(type);

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

/** Stable 0-1 noise from a world spot, so the same tree always drops the same logs. */
function spotNoise(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Three to five logs per tree, always the same number for the same tree. */
export function logCountFor(tree: { x: number; z: number }): number {
  return 3 + Math.floor(spotNoise(tree.x, tree.z) * 3);
}

/**
 * Drop a tree into logs.
 *
 * They land in a ring around the stump so none of them overlap the trunk a kid
 * is standing next to. `seq` keeps every log id unique across one save.
 */
export function fellTree(
  tree: { x: number; z: number },
  seq: number,
): { logs: Log[]; nextSeq: number } {
  const count = logCountFor(tree);
  const spin = spotNoise(tree.z, tree.x) * Math.PI * 2;
  const logs = Array.from({ length: count }, (_, i) => {
    const angle = spin + (i / count) * Math.PI * 2;
    const radius = 1.25 + (i % 2) * 0.55;
    return {
      id: `log-${seq + i}`,
      x: tree.x + Math.cos(angle) * radius,
      z: tree.z + Math.sin(angle) * radius,
      heading: angle + Math.PI / 2,
    };
  });
  return { logs, nextSeq: seq + count };
}

/** Keep the newest logs. The world forgets the oldest instead of growing forever. */
export function addLogs(existing: Log[], dropped: Log[]): Log[] {
  return [...existing, ...dropped].slice(-MAX_LOGS);
}
export function addStack(existing: LogStack[], stack: LogStack): LogStack[] {
  return [...existing, stack].slice(-MAX_STACKS);
}

export const nearestLog = (logs: Log[], p: { x: number; z: number }, range = LOG_RANGE) =>
  logs
    .filter((log) => flat(log, p) <= range)
    .sort((a, b) => flat(a, p) - flat(b, p))[0] ?? null;

export const nearestStack = (
  stacks: LogStack[],
  p: { x: number; z: number },
  range = STACK_RANGE,
) =>
  stacks
    .filter((stack) => flat(stack, p) <= range)
    .sort((a, b) => flat(a, p) - flat(b, p))[0] ?? null;

/** How many logs are in your arms right now. */
export const carriedLogs = (inventory: Record<string, number>) =>
  Math.max(0, Math.floor(inventory.logs ?? 0));

/** You own a chainsaw at all. It may be in your hands or on a ride's rack. */
export const ownsChainsaw = (a: AdventureProgress) =>
  (a.inventory.chainsaw ?? 0) > 0;
/** The ride the chainsaw is riding on, when it is not in your hands. */
export const chainsawRide = (a: AdventureProgress): FleetVehicle | null =>
  Object.values(a.fleet).find((v) => v.rackChainsaw) ?? null;
/** The saw is in your hands: you own one and it is not sitting on a rack. */
export const holdingChainsaw = (a: AdventureProgress) =>
  ownsChainsaw(a) && !chainsawRide(a);
/** You can cut with a saw in your hands, or with one racked on the ride beside you. */
export const canCutWith = (a: AdventureProgress, nearRideId?: string | null) =>
  holdingChainsaw(a) ||
  (!!nearRideId && chainsawRide(a)?.id === nearRideId);

/** The lumber trailer hitched to a ride, when it is close enough to load. */
export function loadableTrailer(
  a: AdventureProgress,
  at: { x: number; z: number },
): FleetVehicle | null {
  const trailer = Object.values(a.fleet).find(
    (v) =>
      isLumberTrailer(v.type) &&
      Object.values(a.fleet).some((car) => car.hitch === v.id) &&
      flat(v.position, at) <= TRAILER_LOAD_RANGE,
  );
  return trailer && trailer.logLoad < LUMBER_TRAILER_CAPACITY ? trailer : null;
}

/** Build a pile out of the logs in your arms. */
export function buildStack(
  count: number,
  at: { x: number; z: number },
  heading: number,
  id: string,
): LogStack {
  return {
    id,
    x: at.x,
    z: at.z,
    heading,
    count: Math.max(0, Math.min(MAX_CARRY * 10, Math.floor(count))),
  };
}

/** Pull logs off a pile. An emptied pile disappears. */
export function takeFromStack(
  stacks: LogStack[],
  id: string,
  want: number,
): { stacks: LogStack[]; taken: number } {
  const stack = stacks.find((s) => s.id === id);
  if (!stack || want <= 0) return { stacks, taken: 0 };
  const taken = Math.min(stack.count, Math.floor(want));
  const left = stack.count - taken;
  return {
    stacks: stacks.flatMap((s) =>
      s.id !== id ? [s] : left > 0 ? [{ ...s, count: left }] : [],
    ),
    taken,
  };
}

/** The friendly name of a ride, like "Lamborghini Huracan" instead of "lambo". */
export function vehicleLabel(type: string): string {
  return OFFERS.find((o) => o.key === type)?.label ?? type;
}

export type SellItem = {
  id: string;
  label: string;
  price: number;
  kind: "logs" | "chainsaw" | "vehicle";
  /** Which ride or trailer this row sells, for the vehicle rows. */
  vehicleId?: string;
  /** Which pile of logs this row sells: your arms, or a trailer id. */
  from?: string;
};

/**
 * Everything you can sell standing at the sell box, one row each.
 *
 * The rows read the way a kid would say them out loud: the logs in your arms,
 * the logs on your trailer, your chainsaw, the trailer itself, the ride you
 * drove up in, and anything riding on the trailer.
 */
export function sellBoxItems(
  a: AdventureProgress,
  nearbyIds: string[] = [],
): SellItem[] {
  const items: SellItem[] = [];
  const carried = carriedLogs(a.inventory);
  const plural = (n: number) => `${n} log${n === 1 ? "" : "s"}`;
  if (carried > 0)
    items.push({
      id: "logs-carried",
      label: `Sell ${plural(carried)} you are carrying`,
      price: carried * LOG_VALUE,
      kind: "logs",
      from: "carried",
    });
  const ride = a.activeVehicleId ? a.fleet[a.activeVehicleId] : null;
  const hitched = ride?.hitch ? a.fleet[ride.hitch] : null;
  if (hitched && hitched.logLoad > 0)
    items.push({
      id: `logs-${hitched.id}`,
      label: `Sell ${plural(hitched.logLoad)} on the trailer`,
      price: hitched.logLoad * LOG_VALUE,
      kind: "logs",
      from: hitched.id,
    });
  if (ownsChainsaw(a))
    items.push({
      id: "chainsaw",
      label: "Sell chainsaw",
      price: CHAINSAW_RESALE,
      kind: "chainsaw",
    });
  // One row per ride: the trailer, what is riding on it, your ride, then
  // anything else parked at the box.
  const ids = [
    ...new Set([
      ...(hitched ? [hitched.id, ...hitched.cargo] : []),
      ...(ride ? [ride.id] : []),
      ...nearbyIds,
    ]),
  ];
  for (const id of ids) {
    const v = a.fleet[id];
    if (!v) continue;
    // Same price sellVehicle pays: a beat-up ride is worth less.
    const price = resaleValue(v) + v.logLoad * LOG_VALUE;
    if (price <= 0) continue;
    const onTrailer = hitched?.cargo.includes(id);
    items.push({
      id: `vehicle-${id}`,
      label: `Sell ${vehicleLabel(v.type)}${onTrailer ? " on trailer" : ""}`,
      price,
      kind: "vehicle",
      vehicleId: id,
    });
  }
  return items;
}

/** What every lumber action gives back: the new save, and what to tell the kid. */
export type LumberResult = {
  adventure: AdventureProgress;
  message: string;
} | null;

/**
 * Knock one tree down and leave its logs on the ground.
 *
 * Both ways of felling a tree land here: the chainsaw on foot, and a land
 * vehicle smashing through one at full speed. The tree id joins the same
 * broken-props set the scene already skips, so the tree stays gone.
 */
export function fellTreeProgress(
  a: AdventureProgress,
  treeId: string,
  at: { x: number; z: number },
): AdventureProgress {
  const { logs, nextSeq } = fellTree(at, a.nextId);
  return {
    ...a,
    nextId: nextSeq,
    logs: addLogs(a.logs, logs),
    activities: {
      ...a.activities,
      brokenProps: [...new Set([...a.activities.brokenProps, treeId])].slice(
        0,
        5000,
      ),
    },
  };
}

/**
 * Pick one log up. It goes on the hitched lumber trailer when one is close,
 * otherwise into your arms, up to four.
 */
export function pickUpLogProgress(
  a: AdventureProgress,
  logId: string,
): LumberResult {
  const log = a.logs.find((l) => l.id === logId);
  if (!log) return null;
  const trailer = loadableTrailer(a, log);
  const carried = carriedLogs(a.inventory);
  if (!trailer && carried >= MAX_CARRY)
    return {
      adventure: a,
      message: `Your arms are full with ${MAX_CARRY} logs. Stack them or sell them!`,
    };
  const logs = a.logs.filter((l) => l.id !== logId);
  if (trailer) {
    const load = trailer.logLoad + 1;
    return {
      adventure: {
        ...a,
        logs,
        fleet: { ...a.fleet, [trailer.id]: { ...trailer, logLoad: load } },
      },
      message: `Loaded a log. ${load} of ${LUMBER_TRAILER_CAPACITY} on the trailer.`,
    };
  }
  return {
    adventure: { ...a, logs, inventory: { ...a.inventory, logs: carried + 1 } },
    message: `You are carrying ${carried + 1} log${carried ? "s" : ""}.`,
  };
}

/** Pile the logs in your arms into a stack you can drive over. */
export function stackLogsProgress(
  a: AdventureProgress,
  at: { x: number; z: number },
  heading: number,
): LumberResult {
  const carried = carriedLogs(a.inventory);
  if (carried < 2) return null;
  const stack = buildStack(carried, at, heading, `stack-${a.nextId}`);
  return {
    adventure: {
      ...a,
      nextId: a.nextId + 1,
      stacks: addStack(a.stacks, stack),
      inventory: { ...a.inventory, logs: 0 },
    },
    message: `Stacked ${carried} logs. Drive right over them!`,
  };
}

/** Take logs back off a pile, onto the trailer when one is hitched and close. */
export function takeStackProgress(
  a: AdventureProgress,
  stackId: string,
): LumberResult {
  const stack = a.stacks.find((s) => s.id === stackId);
  if (!stack) return null;
  const trailer = loadableTrailer(a, stack);
  const room = trailer
    ? LUMBER_TRAILER_CAPACITY - trailer.logLoad
    : MAX_CARRY - carriedLogs(a.inventory);
  if (room <= 0)
    return { adventure: a, message: "You cannot carry any more logs." };
  const { stacks, taken } = takeFromStack(a.stacks, stackId, room);
  if (!taken) return { adventure: a, message: "That pile is empty." };
  return trailer
    ? {
        adventure: {
          ...a,
          stacks,
          fleet: {
            ...a.fleet,
            [trailer.id]: { ...trailer, logLoad: trailer.logLoad + taken },
          },
        },
        message: `Loaded ${taken} log${taken === 1 ? "" : "s"} on the trailer.`,
      }
    : {
        adventure: {
          ...a,
          stacks,
          inventory: {
            ...a.inventory,
            logs: carriedLogs(a.inventory) + taken,
          },
        },
        message: `Picked up ${taken} log${taken === 1 ? "" : "s"}.`,
      };
}

/** Put the chainsaw on a ride's rack, or take it back off. */
export function toggleChainsawRack(
  a: AdventureProgress,
  vehicleId: string,
): LumberResult {
  const ride = a.fleet[vehicleId];
  if (!ride || !ownsChainsaw(a) || !hasChainsawRack(ride.type)) return null;
  const on = !ride.rackChainsaw;
  const fleet = Object.fromEntries(
    Object.entries(a.fleet).map(([id, v]) => [
      id,
      // Only one rack ever holds the saw, so clear every other one.
      { ...v, rackChainsaw: on && id === vehicleId },
    ]),
  );
  return {
    adventure: { ...a, fleet },
    message: on
      ? "Your chainsaw is on the rack. It rides along with you!"
      : "You grabbed your chainsaw.",
  };
}
