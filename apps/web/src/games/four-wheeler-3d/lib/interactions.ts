import type { Interaction, TravelMode } from "./adventureSession";
import { hasUniversalSeed } from "./farmHopper";
import { milkingLabel } from "./milking";
import type {
  AdventurePosition,
  AdventureProgress,
  FleetVehicle,
  Horse,
} from "./adventureTypes";
import { HITCH_REACH, hitchCandidate, PLAY_LOCATIONS, sceneryId } from "./activities";
import { chunkCoordsFor, propsForChunk } from "./terrain";
import {
  canCutWith,
  carriedLogs,
  CUT_RANGE,
  hasChainsawRack,
  loadableTrailer,
  MAX_CARRY,
  nearestLog,
  nearestStack,
  ownsChainsaw,
} from "./lumber";
import { displayLabel, vehicleDisplays } from "./storeDisplays";
import { nearestCow } from "./farmRuntime";
import { allShelfGoods, type PlacedGood } from "./storeShelves";
import { isAirVehicle, isTrailer } from "./catalog";
import { isTowRide } from "./gooseneck";
import { aircraftUnlocked } from "./economy";
import { MAX_TARGETS, TARGET_PICKUP_RANGE } from "./hunting";
import {
  decodeField,
  fieldProgress,
  FIELDS,
  grainCapacity,
  hasCrop,
  isCombine,
  litersLabel,
  type FieldDef,
  type SavedField,
} from "./fields";
import {
  CROPS,
  findCrop,
  grainValue,
  priceTrend,
  seedKey,
  TREND_ARROW,
  type CropId,
} from "./crops";
import { LANDMARKS } from "./landmarks";
import { boardReach } from "./transport";
import {
  CELLS_PER_SEED_BAG,
  GRASS_SEED_KEY,
  HOPPER_CAPACITY,
  hopperSeed,
  isSpreader,
} from "./grassSeed";
/** A parked ride must not hide a nearer shop, property entrance or launch pad. */
/**
 * A parked ride only outranks a toy, horse or shop when you are practically
 * touching it. Kids hop off right beside the slide and then could never pick
 * the slide, because the quad was always the nearest thing.
 */
const RIDE_PRIORITY_RANGE = 1.6;

export function nearestInteraction(
  candidates: Array<Interaction | null>,
): Interaction | null {
  const ranked = candidates
    .filter(
      (item): item is Interaction =>
        item !== null && Number.isFinite(item.distance),
    )
    .sort(
      (a, b) => Number(b.ready) - Number(a.ready) || a.distance - b.distance,
    );
  // Sitting in a tractor beside a tool you can hitch, hitching wins over a
  // nearby place (the launch pad by the farm dealer used to steal the button).
  // (Unhitching stays last in line, so a towed trailer never hides a store.)
  const hitch = ranked.find(
    (item) =>
      item.ready &&
      item.kind === "trailer" &&
      item.distance !== UNHITCH_PRIORITY,
  );
  if (hitch) return hitch;
  const best = ranked[0] ?? null;
  if (!best || best.kind !== "vehicle" || best.distance < RIDE_PRIORITY_RANGE)
    return best;
  // The dock tram never steals a boat's "Get in" (you just hopped off beside
  // your boat; lib/dockTram.ts).
  const thing = ranked.find((item) => item.ready && item.kind !== "vehicle" && item.kind !== "tram");
  return thing ?? best;
}

type Flat = { x: number; z: number };
const flatDistance = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);

export type PlayToy = {
  action: string;
  label: string;
  icon: string;
  range: number;
};
/**
 * Every toy in the recreation yard gets an E prompt, so a kid can walk up to
 * anything and make it do something. Actions carry the "activity:" prefix
 * because Activities.tsx only listens to that namespace, and both the E key
 * and the tappable bubble fire this name straight through.
 * Ranges match what the action itself accepts in Activities.tsx.
 */
// Hopping off a ride drops you 2-3 m from where you stopped, so every toy
// answers from a generous distance; the tight numbers left kids stranded a
// step away from the trampoline with no button.
const toy = (
  kind: string,
  label: string,
  icon: string,
  range = 8,
): [string, PlayToy] => [
  kind,
  { action: `activity:toy-${kind}`, label, icon, range: Math.max(range, 7) },
];
export const PLAY_TOYS: Record<string, PlayToy> = {
  slide: {
    action: "activity:slide",
    label: "Ride the slide",
    icon: "\u21d8",
    range: 9.45,
  },
  swings: {
    action: "activity:swing",
    label: "Swing on the swings",
    icon: "\u21c4",
    range: 8.9,
  },
  ...Object.fromEntries([
    toy("trampoline", "Bounce on the trampoline", "\u{1F938}", 3),
    toy("hoop", "Shoot a hoop", "\u{1F3C0}", 5.5),
    toy("goal", "Kick a goal", "\u26BD", 5.5),
    toy("seesaw", "Ride the seesaw", "\u2195", 5),
    toy("castle", "Explore the castle", "\u{1F3F0}", 5.5),
    toy("sandbox", "Build a sandcastle", "\u{1F3D6}", 5),
    toy("campfire", "Warm up by the fire", "\u{1F525}"),
    toy("bbq", "Flip burgers", "\u{1F354}"),
    toy("picnic", "Have a picnic", "\u{1F9FA}"),
    toy("umbrella", "Sit in the shade", "\u26F1"),
    toy("lemonade", "Buy lemonade $5", "\u{1F34B}"),
    toy("fountain", "Toss a coin $1", "\u{1F4A7}", 5),
    toy("statue", "Read the plaque", "\u{1F5FF}"),
    toy("windmill", "Spin the windmill", "\u{1F300}", 5.5),
    toy("garden", "Pick a tomato", "\u{1F345}", 5),
    toy("pumpkins", "Pick a pumpkin", "\u{1F383}"),
    toy("hay", "Jump in the hay", "\u{1F33E}", 5),
    toy("scarecrow", "High-five the scarecrow", "\u{1F44B}"),
    toy("coop", "Collect eggs", "\u{1F423}"),
    toy("treehouse", "Climb the treehouse", "\u{1F333}", 5.5),
  ]),
};
/**
 * The E prompt for a practice target: set one up, or pick the nearest back up.
 *
 * Handed to `nearestInteraction` as one more candidate. The action name uses
 * the "hunt:" prefix, which is the namespace Hunting.tsx already listens to.
 */
export function targetInteraction(
  player: Flat,
  hunting: AdventureProgress["hunting"],
  inventory: Record<string, number>,
  mode: TravelMode,
): Interaction | null {
  if (mode !== "foot") return null;
  const near = [...hunting.targets].sort(
    (a, b) =>
      flatDistance(player, a.position) - flatDistance(player, b.position),
  )[0];
  const reach = near ? flatDistance(player, near.position) : Infinity;
  if (near && reach < TARGET_PICKUP_RANGE)
    return {
      id: near.id,
      label: "Pick up target",
      icon: "\u{1F3AF}",
      kind: "hunt:target",
      distance: reach,
      ready: true,
    };
  if (!(inventory.target > 0) || hunting.targets.length >= MAX_TARGETS)
    return null;
  return {
    id: "set-up-target",
    label: "Set up a target",
    icon: "\u{1F3AF}",
    kind: "hunt:target",
    // Nothing to walk up to, so it never outranks a real nearby thing.
    distance: 4,
    ready: true,
  };
}

export function playInteraction(
  player: Flat,
  mode: TravelMode,
): Interaction | null {
  if (mode !== "foot") return null;
  let best: Interaction | null = null;
  for (const spot of PLAY_LOCATIONS) {
    const toy = PLAY_TOYS[spot.kind];
    if (!toy) continue;
    const distance = flatDistance(spot, player);
    if (distance > toy.range || (best && distance >= best.distance)) continue;
    best = {
      id: spot.id,
      label: toy.label,
      icon: toy.icon,
      kind: "play",
      distance,
      ready: true,
    };
  }
  return best;
}
export function playAction(id: string): string | null {
  const spot = PLAY_LOCATIONS.find((p) => p.id === id);
  return spot ? (PLAY_TOYS[spot.kind]?.action ?? null) : null;
}

/** How close a kid stands to a cow before the milking prompt shows up. */
export const COW_RANGE = 4;
/**
 * On foot beside a cow: offer to milk it.
 *
 * Milking used to hide in the Gear panel, so a kid standing nose to nose with
 * a cow had no way to know they could milk it. Routing sends "farm:milk",
 * the same action the panel button sends, so HomeLife runs the one milking
 * flow (and shows the buy-a-bucket hint when there is no bucket yet).
 */
export function cowInteraction(
  player: Flat,
  mode: TravelMode,
  bucket: AdventureProgress["bucket"],
  /** false when not milking; true or the 0..1 progress while milking. */
  milking: boolean | number,
): Interaction | null {
  if (mode !== "foot") return null;
  const cow = nearestCow(player, COW_RANGE);
  if (!cow) return null;
  const hasBucket = Boolean(bucket);
  return {
    id: cow.id,
    label: typeof milking === "number"
      ? milkingLabel(milking)
      : milking
      ? "Stop milking"
      : hasBucket
        ? "Milk the cow"
        : "Needs a bucket",
    icon: "\u{1F404}",
    kind: "cow",
    distance: flatDistance(cow.position, player),
    // Stopping is always allowed; starting needs something to milk into.
    ready: milking !== false || hasBucket,
  };
}

export const HORSE_RANGE = 6;
export const ownsSaddle = (inventory: Record<string, number>) =>
  Object.keys(inventory).some(
    (k) => k.startsWith("saddle-") && inventory[k] > 0,
  );
/** On foot beside a horse: ride it, saddle it, or learn that it needs a saddle. */
export function horseInteraction(
  player: AdventurePosition,
  horses: Horse[],
  inventory: Record<string, number>,
  mode: TravelMode,
): Interaction | null {
  if (mode !== "foot") return null;
  let near: Horse | null = null,
    best = HORSE_RANGE;
  for (const horse of horses) {
    const distance = flatDistance(horse.position, player);
    if (distance <= best) {
      near = horse;
      best = distance;
    }
  }
  if (!near) return null;
  const saddled = Boolean(near.saddle),
    canSaddle = ownsSaddle(inventory);
  return {
    id: near.id,
    label: saddled
      ? "Ride the horse"
      : canSaddle
        ? "Saddle up"
        : "Needs a saddle",
    icon: "♞",
    kind: "horse",
    distance: best,
    ready: saddled || canSaddle,
  };
}

/** Same 44 feet toggleHitch() accepts, so the prompt never promises a hitch that fails. */
export const HITCH_RANGE = HITCH_REACH;
/** Far enough to rank behind every real prompt, near enough to still be finite. */
export const UNHITCH_PRIORITY = 10000;
type HitchWorld = {
  fleet: Record<string, FleetVehicle>;
  activeVehicleId: string | null;
  activities: { plowVehicleId: string | null };
};
/**
 * Driving a land vehicle beside a trailer: offer the hitch, or the snow plow
 * when that is nearer. Pass the ride's LIVE spot (lib/activities.ts
 * withLiveRide): the saved one can be far behind where you stopped.
 */
export function trailerInteraction(
  world: HitchWorld,
  mode: TravelMode,
): Interaction | null {
  if (mode !== "vehicle") return null;
  const car = world.activeVehicleId ? world.fleet[world.activeVehicleId] : null;
  if (!car || !isTowRide(car.type)) return null;
  const hitched = car.hitch ? world.fleet[car.hitch] : null;
  if (hitched)
    return {
      id: hitched.id,
      label: "Unhitch trailer",
      icon: "⛓",
      kind: "trailer",
      // A trailer you are towing is always a couple of metres behind you, so a
      // real distance would win every ranking and E would never open the store
      // you just drove up to. Last in line: it shows when nothing else does.
      distance: UNHITCH_PRIORITY,
      ready: true,
    };
  // Measured ball to coupler from the right ball (lib/activities.ts
  // hitchCandidate), the very same pick T makes, so the prompt never lies.
  const pick = hitchCandidate(world, car);
  if (!pick) return null;
  return {
    id: pick.vehicle.id,
    label:
      pick.kind === "plow"
        ? "Attach snow plow"
        : pick.kind === "needsPickup"
          ? "\u{1F6FB} This camper needs a pickup"
          : "Hitch to trailer",
    icon: "⛓",
    kind: "trailer",
    distance: pick.reach,
    ready: true,
  };
}

/** How close a kid stands to a showpiece before the look-at prompt shows up. */
export const DISPLAY_RANGE = 5;
/**
 * On foot beside a store showpiece: offer a look at it. The viewer that opens
 * shows this exact ride, its paint, its bolt-ons and its price, with a buy
 * button, so a kid can take the built truck home without building it first.
 */
export function displayInteraction(
  player: Flat,
  mode: TravelMode,
): Interaction | null {
  if (mode !== "foot") return null;
  let best: Interaction | null = null;
  for (const display of vehicleDisplays()) {
    const distance = flatDistance(display, player);
    if (distance > DISPLAY_RANGE || (best && distance >= best.distance))
      continue;
    best = {
      id: display.spot.id,
      label: `Look at ${displayLabel(display.spot.item)}`,
      icon: "\u{1F50E}",
      kind: "display",
      distance,
      ready: true,
    };
  }
  return best;
}

/** How close a kid stands to a package on a shelf before they can look at it. */
export const SHELF_RANGE = 2.5;
/**
 * On foot beside a stocked shelf: offer a look at the nearest package.
 *
 * The window that opens shows what the thing is, what it does and how good it
 * is, with a way to buy it. The shop keeps its own copy on the shelf.
 */
export function shelfInteraction(
  player: Flat,
  mode: TravelMode,
): Interaction | null {
  if (mode !== "foot") return null;
  let best: { good: PlacedGood; distance: number } | null = null;
  for (const good of allShelfGoods()) {
    const distance = flatDistance(good, player);
    if (distance > SHELF_RANGE || (best && distance >= best.distance)) continue;
    best = { good, distance };
  }
  if (!best) return null;
  return {
    id: `shelf:${best.good.offerId}`,
    label: `Look at ${best.good.label}`,
    icon: "\u{1F50E}",
    kind: "shelf",
    distance: best.distance,
    ready: true,
  };
}

/* -------------------------------------------------------------------------
 * Lumber: cutting trees, picking logs up and stacking them.
 * ---------------------------------------------------------------------- */

/** How close a kid stands to their ride to use its chainsaw rack. */
export const RACK_RANGE = 4.5;
/** "Stack logs here" happens wherever you stand, so it ranks behind real things. */
const STACK_HERE_DISTANCE = 6;

/** One standing tree near the player, with the id Props.tsx removes it by. */
export type NearTree = { id: string; x: number; z: number; distance: number };

/**
 * The closest tree still standing within `range`.
 *
 * Trees are generated from the world seed, not stored, so this asks the same
 * deterministic placement the scene draws from and skips the ones already
 * knocked down.
 */
export function nearestTreeAt(
  player: Flat,
  broken: string[],
  range = CUT_RANGE,
): NearTree | null {
  const first = chunkCoordsFor(player.x - range, player.z - range),
    last = chunkCoordsFor(player.x + range, player.z + range);
  let best: NearTree | null = null;
  for (let cx = first.cx; cx <= last.cx; cx++)
    for (let cz = first.cz; cz <= last.cz; cz++)
      for (const tree of propsForChunk(cx, cz).trees) {
        const distance = flatDistance(tree, player);
        if (distance > range || (best && distance >= best.distance)) continue;
        const id = sceneryId("tree", tree);
        if (broken.includes(id)) continue;
        best = { id, x: tree.x, z: tree.z, distance };
      }
  return best;
}

/** The ride parked beside you that has a bed rack for the chainsaw. */
export function rackRideNear(
  a: AdventureProgress,
  player: Flat,
): FleetVehicle | null {
  return (
    Object.values(a.fleet)
      .filter(
        (v) =>
          hasChainsawRack(v.type) &&
          flatDistance(v.position, player) <= RACK_RANGE,
      )
      .sort(
        (l, r) =>
          flatDistance(l.position, player) - flatDistance(r.position, player),
      )[0] ?? null
  );
}

/**
 * Every lumber prompt a kid on foot can see right now.
 *
 * These are candidates, ranked with everything else by nearestInteraction, so
 * the store you are standing in front of still wins over a log by your boot.
 */
export function lumberInteractions(
  player: Flat,
  mode: TravelMode,
  a: AdventureProgress,
): Array<Interaction | null> {
  if (mode !== "foot") return [];
  const out: Interaction[] = [];
  const carried = carriedLogs(a.inventory);
  const ride = rackRideNear(a, player);
  const saw = "\u{1FA9A}";
  if (ownsChainsaw(a) && ride)
    out.push({
      id: `lumber-rack:${ride.id}`,
      label: ride.rackChainsaw ? "Take chainsaw" : "Put chainsaw on rack",
      icon: saw,
      kind: "lumber-rack",
      distance: flatDistance(ride.position, player),
      ready: true,
    });
  if (canCutWith(a, ride?.id)) {
    const tree = nearestTreeAt(player, a.activities.brokenProps);
    if (tree)
      out.push({
        id: `lumber-tree:${tree.id}`,
        label: "Cut tree",
        icon: saw,
        kind: "lumber-tree",
        distance: tree.distance,
        ready: true,
      });
  }
  const trailer = loadableTrailer(a, player);
  const log = nearestLog(a.logs, player);
  if (log)
    out.push({
      id: `lumber-log:${log.id}`,
      label: trailer ? "Load log on the trailer" : "Pick up log",
      icon: "\u{1FAB5}",
      kind: "lumber-log",
      distance: flatDistance(log, player),
      ready: trailer !== null || carried < MAX_CARRY,
    });
  const stack = nearestStack(a.stacks, player);
  if (stack)
    out.push({
      id: `lumber-stack:${stack.id}`,
      label: `Take logs (${stack.count} here)`,
      icon: "\u{1FAB5}",
      kind: "lumber-stack",
      distance: flatDistance(stack, player),
      ready: trailer !== null || carried < MAX_CARRY,
    });
  else if (carried >= 2)
    out.push({
      id: "lumber-stack:new",
      label: `Stack ${carried} logs here`,
      icon: "\u{1FAB5}",
      kind: "lumber-stack-new",
      distance: STACK_HERE_DISTANCE,
      ready: true,
    });
  return out;
}

/* -------------------------------------------------------------------------
 * Farm fields, the grain elevator and the farm silo.
 *
 * Every one of these is an E prompt, so the on-screen E button does it all on
 * a phone or iPad: buy a field, pick its seed, unload, sell and store grain.
 * ---------------------------------------------------------------------- */

/** How close you get to a field's corner sign for its prompt. */
export const FIELD_SIGN_RANGE = 7;
/** Pull up this close to the elevator or the silo to use it. */
export const ELEVATOR_RANGE = 14;
export const SILO_RANGE = 12;
/** A grain trailer this close to a combine can take its grain. */
export const UNLOAD_RANGE = 6;

/** Where a fleet machine really is right now (towed trailers move live). */
export type PositionOf = (v: FleetVehicle) => Flat;
type FarmWorld = Pick<
  AdventureProgress,
  "fleet" | "activeVehicleId" | "fields" | "silo" | "inventory"
>;

const hasGrain = (v: FleetVehicle | undefined | null): v is FleetVehicle =>
  !!v && v.grainLoad > 0 && !!findCrop(v.grainType);

/** The ride you are driving, and the trailer it tows. */
function farmRig(a: FarmWorld, mode: TravelMode) {
  const car =
    mode === "vehicle" && a.activeVehicleId
      ? a.fleet[a.activeVehicleId]
      : undefined;
  const towed = car?.hitch ? a.fleet[car.hitch] : undefined;
  return { car, towed };
}

/**
 * The grain machine to sell or store from: your combine, then the trailer you
 * tow, then a loaded machine parked within `range` of the spot.
 */
export function grainSourceNear(
  a: FarmWorld,
  mode: TravelMode,
  spot: Flat,
  range: number,
  positionOf: PositionOf,
): FleetVehicle | null {
  const { car, towed } = farmRig(a, mode);
  if (hasGrain(car) && grainCapacity(car.type) > 0) return car;
  if (hasGrain(towed) && grainCapacity(towed.type) > 0) return towed;
  let best: FleetVehicle | null = null,
    bestDistance = range;
  for (const v of Object.values(a.fleet)) {
    if (!hasGrain(v) || grainCapacity(v.type) <= 0) continue;
    const d = flatDistance(positionOf(v), spot);
    if (d <= bestDistance) {
      best = v;
      bestDistance = d;
    }
  }
  return best;
}

/** The nearest field sign, with its field, when you are standing by one. */
export function nearFieldSign(player: Flat) {
  let best: { def: FieldDef; distance: number } | null = null;
  for (const def of FIELDS) {
    const distance = flatDistance(def.sign, player);
    if (distance <= FIELD_SIGN_RANGE && (!best || distance < best.distance))
      best = { def, distance };
  }
  return best;
}

/** Seed bags the kid owns for one crop. */
export const seedBags = (inventory: Record<string, number>, crop: CropId) =>
  Math.max(0, Math.floor(inventory[seedKey(crop)] ?? 0));

/** Which crop the field will plant next: its own pick, else seed you own. */
export function plannedCrop(
  saved: SavedField | undefined,
  inventory: Record<string, number>,
): CropId | null {
  if (saved?.cropId) return saved.cropId;
  return CROPS.find((c) => seedBags(inventory, c.id) > 0)?.id ?? null;
}

/**
 * At a field's corner sign: buy it, pick what to plant, or see how it grows.
 * The id carries the field id after the colon.
 */
export function fieldSignInteraction(
  player: Flat,
  mode: TravelMode,
  a: FarmWorld,
): Interaction | null {
  if (mode !== "foot" && mode !== "vehicle") return null;
  const near = nearFieldSign(player);
  if (!near) return null;
  const { def, distance } = near;
  const saved = a.fields[def.id];
  const base = { icon: "\u{1F33E}", distance, ready: true };
  if (!saved?.owned)
    return {
      ...base,
      id: `field-buy:${def.id}`,
      label: `Buy Field ${def.number} · $${def.price.toLocaleString("en-US")}`,
      kind: "field-buy",
    };
  const live = decodeField(def, saved);
  const crop = findCrop(live.cropId);
  if (crop && hasCrop(live)) {
    const progress = fieldProgress(live);
    return {
      ...base,
      id: `field-info:${def.id}`,
      icon: crop.emoji,
      label:
        progress.ripe > 0
          ? `Field ${def.number} · ${crop.label} is ripe!`
          : `Field ${def.number} · ${crop.label} ${Math.round(progress.grown * 100)}% grown`,
      kind: "field-info",
    };
  }
  // Seed from a Seed Big Bag plants anything: wheat until the kid picks (lib/farmHopper.ts).
  const next = findCrop(
    plannedCrop(saved, a.inventory) ?? (hasUniversalSeed(a) ? "wheat" : null),
  );
  return {
    ...base,
    id: `field-crop:${def.id}`,
    icon: next?.emoji ?? "\u{1F331}",
    label: next
      ? `Field ${def.number} · Plant ${next.label} (tap to change)`
      : `Field ${def.number} · Buy seed to plant`,
    kind: "field-crop",
  };
}

/**
 * Driving a loaded combine beside a grain trailer (or towing a grain trailer
 * beside a loaded combine): offer to pour the grain over. The id is
 * `grain-unload:<from>:<to>`.
 */
export function grainUnloadInteraction(
  a: FarmWorld,
  mode: TravelMode,
  player: Flat,
  positionOf: PositionOf,
): Interaction | null {
  const { car, towed } = farmRig(a, mode);
  if (!car) return null;
  const trailers = (v: FleetVehicle) =>
    grainCapacity(v.type) > 0 && !isCombine(v.type);
  if (isCombine(car.type) && hasGrain(car)) {
    let best: Interaction | null = null;
    for (const v of Object.values(a.fleet)) {
      if (!trailers(v) || v.id === car.id) continue;
      const distance = flatDistance(positionOf(v), player);
      if (distance > UNLOAD_RANGE || (best && distance >= best.distance))
        continue;
      best = {
        id: `grain-unload:${car.id}:${v.id}`,
        label: "Unload into trailer",
        icon: "\u{1F69C}",
        kind: "grain-unload",
        distance,
        ready: true,
      };
    }
    return best;
  }
  if (towed && trailers(towed)) {
    const at = positionOf(towed);
    let best: Interaction | null = null;
    for (const v of Object.values(a.fleet)) {
      if (!isCombine(v.type) || !hasGrain(v)) continue;
      const distance = flatDistance(positionOf(v), at);
      if (distance > UNLOAD_RANGE + 2 || (best && distance >= best.distance))
        continue;
      best = {
        id: `grain-unload:${v.id}:${towed.id}`,
        label: "Fill trailer from combine",
        icon: "\u{1F69C}",
        kind: "grain-unload",
        distance,
        ready: true,
      };
    }
    return best;
  }
  return null;
}

/**
 * At the grain elevator: sell the load at today's price (with an arrow for
 * up or down since yesterday), or look at the price board.
 */
export function elevatorInteraction(
  a: FarmWorld,
  mode: TravelMode,
  player: Flat,
  day: number,
  positionOf: PositionOf,
): Interaction | null {
  if (mode !== "foot" && mode !== "vehicle") return null;
  const spot = LANDMARKS.grainElevator;
  const distance = flatDistance(spot, player);
  if (distance > ELEVATOR_RANGE) return null;
  const source = grainSourceNear(a, mode, spot, ELEVATOR_RANGE + 6, positionOf);
  const crop = findCrop(source?.grainType);
  if (source && crop)
    return {
      id: `grain-sell:${source.id}`,
      label: `Sell ${litersLabel(source.grainLoad)} ${crop.label} · $${grainValue(crop, source.grainLoad, day).toLocaleString("en-US")} ${TREND_ARROW[priceTrend(crop, day)]}`,
      icon: "$",
      kind: "grain-sell",
      distance,
      ready: true,
    };
  return {
    id: "grain-prices",
    label: "See today's crop prices",
    icon: "\u{1F4C8}",
    kind: "grain-prices",
    distance,
    ready: true,
  };
}

/** At the farm silo: store the load, take grain back out, or see what is inside. */
export function siloInteraction(
  a: FarmWorld,
  mode: TravelMode,
  player: Flat,
  positionOf: PositionOf,
): Interaction | null {
  if (mode !== "foot" && mode !== "vehicle") return null;
  const spot = LANDMARKS.farmSilo;
  const distance = flatDistance(spot, player);
  if (distance > SILO_RANGE) return null;
  const source = grainSourceNear(a, mode, spot, SILO_RANGE + 6, positionOf);
  const crop = findCrop(source?.grainType);
  if (source && crop)
    return {
      id: `silo-store:${source.id}`,
      label: `Store ${litersLabel(source.grainLoad)} ${crop.label} in the silo`,
      icon: "\u{1F3DB}",
      kind: "silo-store",
      distance,
      ready: true,
    };
  const stored = Object.values(a.silo).reduce((sum, l) => sum + l, 0);
  const { car, towed } = farmRig(a, mode);
  const machine = [car, towed].find(
    (v): v is FleetVehicle => !!v && grainCapacity(v.type) > v.grainLoad,
  );
  if (machine && stored > 0)
    return {
      id: `silo-take:${machine.id}`,
      label: "Take grain from the silo",
      icon: "\u{1F3DB}",
      kind: "silo-take",
      distance,
      ready: true,
    };
  return {
    id: "silo-info",
    label: `Farm silo · ${litersLabel(stored)} stored`,
    icon: "\u{1F3DB}",
    kind: "silo-info",
    distance,
    ready: true,
  };
}

/**
 * Walking up to a starter plane or heli before the Aircraft Package is
 * bought. It used to show nothing, so kids thought planes were broken; now
 * the use button says it is locked and tapping it explains how to unlock it.
 */
export function lockedAircraftInteraction(
  a: AdventureProgress,
  p: AdventurePosition,
  mode: TravelMode,
): Interaction | null {
  if (mode !== "foot" || a.aircraftOwned) return null;
  const near = Object.values(a.fleet)
    .filter((v) => isAirVehicle(v.type) && !aircraftUnlocked(a, v.id))
    .map((v) => ({ v, d: flatDistance(p, v.position) }))
    .filter(({ v, d }) => d <= boardReach(v.type))
    .sort((x, y) => x.d - y.d)[0];
  if (!near) return null;
  const heli = near.v.type === "heli" || near.v.type === "chopper";
  return {
    id: near.v.id,
    label: `🔒 Locked ${heli ? "helicopter" : "plane"}`,
    icon: "🔒",
    kind: "locked-aircraft",
    distance: near.d,
    ready: true,
  };
}

/* -------------------------------------------------------------------------
 * Grass seed: pour a bag into the broadcast spreader (lib/grassSeed.ts).
 * ---------------------------------------------------------------------- */

/** How close you stand to a spreader to pour seed in. */
export const SPREADER_FILL_RANGE = 4.5;

/**
 * "E Fill spreader with grass seed": on foot beside a spreader, or from the
 * seat of the ride towing one. Only offered while you carry a bag and the
 * hopper has room, so it never hides the unhitch prompt for nothing.
 */
export function spreaderInteraction(
  a: AdventureProgress,
  mode: TravelMode,
  player: Flat,
  livePosition: (v: FleetVehicle) => Flat,
): Interaction | null {
  if (!((a.inventory[GRASS_SEED_KEY] ?? 0) > 0)) return null;
  let target: FleetVehicle | null = null;
  let distance = Infinity;
  if (mode === "vehicle") {
    const car = a.activeVehicleId ? a.fleet[a.activeVehicleId] : null;
    const towed = car?.hitch ? a.fleet[car.hitch] : null;
    if (towed && isSpreader(towed)) {
      target = towed;
      // Nearer than "Unhitch trailer", farther than any real thing outside.
      distance = 6;
    }
  } else if (mode === "foot") {
    for (const v of Object.values(a.fleet)) {
      if (!isSpreader(v)) continue;
      const d = flatDistance(livePosition(v), player);
      if (d < SPREADER_FILL_RANGE && d < distance) {
        target = v;
        distance = d;
      }
    }
  }
  if (!target || hopperSeed(target) + CELLS_PER_SEED_BAG > HOPPER_CAPACITY)
    return null;
  return {
    id: `spreader-fill:${target.id}`,
    label: "Fill spreader with grass seed",
    icon: "\u{1F331}",
    kind: "spreader-fill",
    distance,
    ready: true,
  };
}
