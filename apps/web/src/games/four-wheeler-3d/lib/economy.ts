import { isBorrowedRide, isLentRide, isVisitorRide, VISITOR_RIDE_HINT } from "./borrowedRides";
import { dockSlotFor, marinaMessage, trailerable } from "./marina";
import { atArmyVaultPoint } from "./armyBase";
import type {
  AdventurePosition,
  AdventureProgress,
  FleetVehicle,
  PlotBuilding,
} from "./adventureTypes";
import { GRASS_SEED_KEY, MAX_SEED_BAGS } from "./grassSeedLimits";
import {
  AIR_VEHICLES,
  AMAZON_STORES,
  BUILD_PRICES,
  findOffer,
  isAirVehicle,
  isLandVehicle,
  isTrailer,
  isWaterVehicle,
  LAND_PRICE,
  missingPackageAircraft,
  OFFERS,
  LAND_UPGRADE_PRICES,
  resalePrice,
  type StoreOffer,
} from "./catalog";
import { RAINBOW_BAIT_USES } from "./fishing";
import {
  carriedLogs,
  CHAINSAW_RESALE,
  chainsawRide,
  LOG_VALUE,
  LUMBER_TRAILER_CAPACITY,
  ownsChainsaw,
} from "./lumber";
import { GEAR_PACK_SIZES } from "./hunting";
import { LAKE, LANDMARKS } from "./landmarks";
import { AIRCRAFT_PADS, BIG_JET_APRONS } from "./airport";
import { defaultPaintFor } from "./paint";
import { buyPart, findPart, partFits, partPrice } from "./parts";
import { repairCost, repaintCost, resaleValue } from "./condition";
import { tuningFor } from "./vehicles";
import { lotSpot, parkingSolidsNow, remoteSpotsNow } from "./deliveryLot";
import { addSnack, isSnack, snackBagFull } from "./snacks";
import { heightAt } from "./terrain";
import {
  fieldScenery,
  findField,
  grainCapacity,
  litersLabel,
  newSavedField,
  SILO_CAPACITY,
} from "./fields";
import { findCrop, grainValue } from "./crops";
import { BIG_BAG_UNPACKS } from "./farmHopper";
import { farmMachine } from "./farmModels";
import {
  adventureSchema,
  MAX_FLEET_VEHICLES,
  MAX_SPEED_UPGRADE,
} from "./adventureSchema";

export type EconomyProgress = {
  money: number;
  totalEarned: number;
  ownedVehicles: string[];
  adventure: AdventureProgress;
};
export type EconomyPatch = EconomyProgress & {
  land: Record<string, { size: number; slots: string[] }>;
};
export type TransactionResult =
  | { ok: true; patch: EconomyPatch; message: string }
  | { ok: false; message: string };
const fail = (message: string): TransactionResult => ({ ok: false, message });
const validPosition = (p: AdventurePosition) =>
  [p.x, p.y, p.z].every(Number.isFinite);
const canAfford = (p: EconomyProgress, price: number) =>
  Number.isFinite(p.money) && p.money >= price;
const clone = (p: EconomyProgress) => structuredClone(p.adventure);
const numberLabel = (n: number) => `$${n.toLocaleString("en-US")}`;

export function finish(
  p: EconomyProgress,
  adventure: AdventureProgress,
  delta: number,
  message: string,
): TransactionResult {
  const validation = adventureSchema.safeParse(adventure);
  if (!validation.success)
    return fail(
      "This change exceeds the saved world limits. Sell or use an item first.",
    );
  if (
    !Number.isFinite(p.money + delta) ||
    p.money + delta < 0 ||
    p.money + delta > 1e12 ||
    p.totalEarned + Math.max(0, delta) > 1e12
  )
    return fail("Your cash has reached the saved world limit.");
  return {
    ok: true,
    message,
    patch: {
      money: Math.round((p.money + delta) * 100) / 100,
      totalEarned: p.totalEarned + Math.max(0, delta),
      ownedVehicles: [
        ...new Set(
          Object.values(adventure.fleet)
            .filter((v) => !isTrailer(v.type))
            .map((v) => v.type),
        ),
      ],
      adventure,
      land: Object.fromEntries(
        Object.values(adventure.plots)
          .filter((p) => p.owned)
          .map((p) => [
            p.id,
            {
              size: p.sizeLevel,
              slots: [...p.buildings]
                .sort((a, b) => a.slot - b.slot)
                .map((b) => b.type),
            },
          ]),
      ),
    },
  };
}

function nextId(a: AdventureProgress, prefix: string): string {
  let id: string;
  do {
    id = `${prefix}-${a.nextId++}`;
  } while (a.fleet[id] || a.delivery?.id === id || a.helperTask?.id === id);
  return id;
}
function spawn(
  a: AdventureProgress,
  item: StoreOffer,
  position: AdventurePosition,
): FleetVehicle {
  const id = nextId(a, "vehicle");
  const vehicle: FleetVehicle = {
    id,
    // A built ride (Mudfest Mud Trucks) names its ride type separately.
    type: item.rideType ?? item.key,
    position: { x: position.x, y: position.y, z: position.z },
    heading: 0,
    paint: item.color ?? defaultPaintFor(item.rideType ?? item.key),
    // A small FS25 tractor leaves the lot road-ready (lib/farmModels.ts).
    speedUpgrade: farmMachine(item.model)?.speedBoost ?? 0,
    mud: 0,
    cargo: [],
    hitch: null,
    parked: true,
    purchasePrice: item.price,
    capacity: item.capacity ?? 0,
    cornLoad: 0,
    parts: [...(item.parts ?? [])],
    logLoad: 0,
    rackChainsaw: false,
    damage: 0,
    wear: 0,
    hours: 0,
    grainLoad: 0,
    grainType: null,
    // A Farm Equipment store model keeps its own name, badges and price.
    ...(item.model && { model: item.model }),
  };
  a.fleet[id] = vehicle;
  return vehicle;
}
/**
 * Where a new boat goes. With the fleet and the boat type: its slip at the
 * Marina dock, biggest boats furthest out (lib/marina.ts). Without them (old
 * callers): the nearby lake, or the dock when the player is inland.
 */
export function waterDeliveryPosition(
  player: AdventurePosition,
  a?: Pick<AdventureProgress, "fleet">,
  type?: string,
): AdventurePosition & { heading?: number } {
  if (a && type) {
    const slot = dockSlotFor(type, [
      ...Object.values(a.fleet)
        .filter((v) => isWaterVehicle(v.type))
        .map((v) => v.position),
      // Other players' boats there (multiplayer).
      ...remoteSpotsNow(),
    ]);
    return { x: slot.x, y: 0, z: slot.z, heading: slot.heading };
  }
  const dx = player.x - LAKE.x,
    dz = player.z - LAKE.z;
  const distance = Math.hypot(dx, dz);
  if (distance >= LAKE.r + 700 / 18) return { ...LANDMARKS.dockWater, y: 0 };
  const radius = Math.min(distance, LAKE.r - 150 / 18);
  return {
    x: LAKE.x + (distance ? dx / distance : 1) * radius,
    y: 0,
    z: LAKE.z + (distance ? dz / distance : 0) * radius,
  };
}

/** Spacing so two parked aircraft never sit on top of each other. */
const AIRCRAFT_GAP = 8;
/**
 * A free parking spot for a package aircraft: its home spot, slid along a
 * line until nothing else in the fleet is parked within AIRCRAFT_GAP.
 */
export function aircraftParkingSpot(
  a: AdventureProgress,
  type: string,
): AdventurePosition {
  const home = AIRCRAFT_PADS[type] ?? AIRCRAFT_PADS.plane;
  // Your rides, and other players' (multiplayer), keep the pad.
  const others = [...Object.values(a.fleet), ...remoteSpotsNow().map((b) => ({ position: b }))];
  for (let step = 0; step < 12; step++) {
    const x = home.x + (step % 2 ? -1 : 1) * Math.ceil(step / 2) * 10;
    if (
      others.every(
        (v) =>
          Math.hypot(v.position.x - x, v.position.z - home.z) >= AIRCRAFT_GAP,
      )
    )
      return { x, y: 0, z: home.z };
  }
  return { x: home.x, y: 0, z: home.z };
}

/** One grant implementation is shared by the physical shop, plane and helper. */
function grant(
  a: AdventureProgress,
  item: StoreOffer,
  position: AdventurePosition,
  delivered: boolean,
) {
  const bump = (key: string) => {
    a.inventory[key] = (a.inventory[key] ?? 0) + 1;
  };
  // A clear spot on the lot beside the store, sized for this ride: never
  // inside another parked ride, a building, a doorway or a display.
  const solids = parkingSolidsNow();
  const lot = (type: string, capacity = 0): AdventurePosition => {
    const spot = lotSpot(
      Object.values(a.fleet),
      type,
      capacity,
      { x: position.x + 5, z: position.z + 7 },
      solids,
    );
    const ground = heightAt(spot.x, spot.z);
    return { x: spot.x, y: Number.isFinite(ground) ? ground : position.y, z: spot.z };
  };
  switch (item.kind) {
    case "vehicle": {
      const water = isWaterVehicle(item.key);
      // Delivered boats, and boats too big for a trailer, wait in their slip
      // at the Marina dock. Small boats bought in person come on a trailer.
      const toDock = water && (delivered || !trailerable(item.key));
      const slip = toDock ? waterDeliveryPosition(position, a, item.key) : null;
      // The real-size big jets are far too big for a store's lot: they wait
      // on their own apron at the airport (lib/airport.ts BIG_JET_APRONS).
      const apron = BIG_JET_APRONS.some((x) => x.type === item.key);
      const v = spawn(
        a,
        item,
        slip ?? (apron ? aircraftParkingSpot(a, item.key) : lot(item.rideType ?? item.key, item.capacity ?? 0)),
      );
      if (slip?.heading !== undefined) v.heading = slip.heading;
      if (apron) v.heading = AIRCRAFT_PADS[item.key]?.heading ?? v.heading;
      // One aircraft unlocks just itself, never the starter plane or heli.
      if (isAirVehicle(item.key)) a.inventory[aircraftUnlockKey(v.id)] = 1;
      if (water && !toDock) {
        // The boat rides on its trailer, right where the boat was parked.
        const trailer = spawn(
          a,
          { ...item, key: "boattrailer", price: 5000, capacity: 1 },
          v.position,
        );
        trailer.cargo.push(v.id);
        v.parked = false;
      }
      break;
    }
    case "trailer":
    case "plow":
      // A farm model mower parks in its base ride's footprint.
      spawn(a, item, lot(item.rideType ?? item.key, item.capacity ?? 0));
      break;
    case "gear":
      // Bucky's food goes in the snack bag, to eat (lib/snacks.ts).
      if (isSnack(item.key)) {
        addSnack(a, item.key);
        break;
      }
      // Bullets and arrows come in packs, so one buy fills the quiver.
      // A Lime Big Bag is ten lime bags at once (lib/farmHopper.ts).
      if (BIG_BAG_UNPACKS[item.key]) {
        const [key, n] = BIG_BAG_UNPACKS[item.key];
        a.inventory[key] = (a.inventory[key] ?? 0) + n;
        break;
      }
      a.inventory[item.key] =
        (a.inventory[item.key] ?? 0) + (GEAR_PACK_SIZES[item.key] ?? 1);
      if (item.key === "decoy") bump("feeder");
      if (item.key === "call") a.hunting.gruntUses += 10;
      break;
    case "feeder":
      bump("feeder");
      break;
    case "stand":
      bump(`stand-${item.key}`);
      break;
    case "corn":
      bump("corn");
      break;
    case "saddle":
      bump(item.key);
      break;
    case "bait":
      // Bait now lives in the bag so a kid can own several and switch between
      // them. Rainbow bait keeps its own catch counter instead.
      if (item.key === "rainbow")
        a.hunting.rainbowBaitUses += RAINBOW_BAIT_USES;
      else bump(item.key);
      // Buying bait puts it straight on the hook, like the original game.
      a.hunting.activeBait = item.key;
      break;
    case "bucket":
      a.bucket = {
        color: item.color!,
        colorName: item.label.replace(/ Bucket$/, ""),
        fill: 0,
        uses: 0,
      };
      break;
    case "aircraft-package": {
      // Every plane, jet and helicopter the kid does not have yet, parked at
      // the airport whatever store, delivery or helper sold it. The starter
      // plane and heli unlock too.
      a.aircraftOwned = true;
      for (const type of missingPackageAircraft(a.fleet)) {
        const v = spawn(
          a,
          { ...item, key: type, price: resalePrice(type) },
          aircraftParkingSpot(a, type),
        );
        v.heading = AIRCRAFT_PADS[type]?.heading ?? 0;
      }
      faceStarterAircraft(a);
      break;
    }
    case "train":
      a.trainOwned = true;
      break;
    case "rocket":
      a.rocketOwned = true;
      break;
  }
}

export function alreadyUnlocked(a: AdventureProgress, item: StoreOffer): boolean {
  return (
    (item.kind === "train" && a.trainOwned) ||
    (item.kind === "rocket" && a.rocketOwned) ||
    (item.kind === "aircraft-package" &&
      a.aircraftOwned &&
      missingPackageAircraft(a.fleet).length === 0) ||
    // One chainsaw is plenty: a second one would have nowhere to live.
    (item.key === "chainsaw" && (a.inventory.chainsaw ?? 0) > 0)
  );
}

function vehicleSlots(
  a: AdventureProgress,
  item: StoreOffer,
  delivered: boolean,
): number {
  if (item.kind === "aircraft-package")
    return missingPackageAircraft(a.fleet).length;
  if (item.kind === "vehicle")
    return isWaterVehicle(item.key) && !delivered && trailerable(item.key) ? 2 : 1;
  return item.kind === "trailer" || item.kind === "plow" ? 1 : 0;
}
/** How many rides too many this buy would make: 0 means it fits. */
function fleetOverflow(
  a: AdventureProgress,
  item: StoreOffer,
  delivered: boolean,
): number {
  const pending = [a.delivery?.offerId, a.helperTask?.offerId].reduce<number>(
    (n, id) => {
      const order = id ? findOffer(id) : undefined;
      return n + (order ? vehicleSlots(a, order, true) : 0);
    },
    0,
  );
  return Math.max(
    0,
    Object.keys(a.fleet).length +
      pending +
      vehicleSlots(a, item, delivered) -
      MAX_FLEET_VEHICLES,
  );
}
export function fleetRoom(
  a: AdventureProgress,
  item: StoreOffer,
  delivered: boolean,
): boolean {
  return fleetOverflow(a, item, delivered) === 0;
}
/**
 * The "no room" answer. The Aircraft Package brings several rides at once,
 * so it says exactly how many to sell before it fits.
 */
export function fleetFull(
  a?: AdventureProgress,
  item?: StoreOffer,
  delivered = false,
): TransactionResult {
  if (a && item?.kind === "aircraft-package") {
    const over = fleetOverflow(a, item, delivered),
      needed = vehicleSlots(a, item, delivered);
    return fail(
      `Your garage is full! The Aircraft Package needs room for ${needed} aircraft. Sell ${over} ride${over === 1 ? "" : "s"} first, then buy it again.`,
    );
  }
  return fail(
    `Your fleet has room for ${MAX_FLEET_VEHICLES} rides and trailers, including pending deliveries. Sell a ride first.`,
  );
}

/** Where the package's aircraft wait, said the same way by every till. */
export const AIRCRAFT_READY_MESSAGE =
  "Your aircraft are ready! Planes at the airport runway, helicopters at the helipad.";
/** Bait tells the kid it is on the hook now, so nobody wonders what to do next. */
function purchaseMessage(item: StoreOffer): string {
  if (item.kind === "aircraft-package") return AIRCRAFT_READY_MESSAGE;
  if (item.kind === "vehicle" && isWaterVehicle(item.key) && !trailerable(item.key))
    return marinaMessage(item.key, item.label);
  return item.kind === "bait"
    ? `Bought ${item.label}! Selected ${item.label}.`
    : `Bought ${item.label}!`;
}

export function buyOffer(
  p: EconomyProgress,
  offerId: string,
  position: AdventurePosition,
): TransactionResult {
  const item = findOffer(offerId);
  if (!item || !validPosition(position))
    return fail("That item is not available here.");
  if (alreadyUnlocked(p.adventure, item)) return fail("You already own this.");
  // Grass seed stacks up, but only so high.
  if (
    item.key === GRASS_SEED_KEY &&
    (p.adventure.inventory[GRASS_SEED_KEY] ?? 0) >= MAX_SEED_BAGS
  )
    return fail(
      `You can carry ${MAX_SEED_BAGS} bags of grass seed. Pour some into your spreader first!`,
    );
  const bagFull = snackBagFull(p.adventure, item.key);
  if (bagFull) return fail(bagFull);
  if (!canAfford(p, item.price))
    return fail(`You need ${numberLabel(item.price)} for ${item.label}.`);
  if (!fleetRoom(p.adventure, item, false))
    return fleetFull(p.adventure, item, false);
  const adventure = clone(p);
  grant(adventure, item, position, false);
  return finish(p, adventure, -item.price, purchaseMessage(item));
}

/** Selling never deletes cargo silently: it parks cargo and detaches all references. */
export function sellVehicle(
  p: EconomyProgress,
  vehicleId: string,
): TransactionResult {
  const vehicle = Object.hasOwn(p.adventure.fleet, vehicleId)
    ? p.adventure.fleet[vehicleId]
    : undefined;
  if (!vehicle) return fail("That ride has already been sold.");
  // Another player's ride you are driving (multiplayer) is theirs, and so is one of yours a friend drives.
  if (isVisitorRide(vehicleId)) return fail(VISITOR_RIDE_HINT);
  if (isLentRide(vehicleId)) return fail("Your friend is driving this one! Get it back first. \u{1F511}");
  // A borrowed scenery ride (lib/sceneryRides.ts) is not yours to sell.
  if (isBorrowedRide(vehicleId)) return fail("This ride is borrowed, so it can't be sold. Park it anywhere you like!");
  // The yacht's free extras (jet ski, mini boat, UTV, heli: lib/transport.ts
  // yachtToyId) come with the yacht. Selling them would be free money.
  if (vehicleId.includes(":toy:"))
    return fail("This one came free with your yacht, so it can't be sold. It rides along with the yacht!");
  // A rental from RV Town goes back by itself (lib/rvTown.ts).
  if (vehicle.rentalUntilDay !== undefined)
    return fail("This one is rented from RV Town, so it can't be sold. It goes back when the rental ends.");
  const logs = Math.max(0, Math.floor(vehicle.logLoad));
  // A beat-up or faded ride sells for less (lib/condition.ts).
  const price = resaleValue(vehicle) + logs * LOG_VALUE;
  if (price <= 0) return fail("This item cannot be sold.");
  const adventure = clone(p);
  // Nothing a kid owns disappears with the sale: the logs on the deck are paid
  // for, and a chainsaw left on the rack comes back into their hands.
  if (vehicle.rackChainsaw)
    adventure.inventory.chainsaw = Math.max(1, adventure.inventory.chainsaw ?? 0);
  for (const id of vehicle.cargo) {
    const cargo = Object.hasOwn(adventure.fleet, id)
      ? adventure.fleet[id]
      : undefined;
    if (cargo) {
      cargo.parked = true;
      cargo.position = { ...vehicle.position, x: vehicle.position.x + 5 };
    }
  }
  for (const v of Object.values(adventure.fleet)) {
    v.cargo = v.cargo.filter((id) => id !== vehicleId);
    if (v.hitch === vehicleId) v.hitch = null;
  }
  for (const plot of Object.values(adventure.plots))
    for (const building of plot.buildings)
      building.parkedVehicleIds = building.parkedVehicleIds.filter(
        (id) => id !== vehicleId,
      );
  delete adventure.fleet[vehicleId];
  if (adventure.activeVehicleId === vehicleId) adventure.activeVehicleId = null;
  return finish(p, adventure, price, `Sold it for ${numberLabel(price)}.`);
}

export function sellMilk(p: EconomyProgress): TransactionResult {
  const fill = p.adventure.bucket?.fill;
  if (!fill || !Number.isFinite(fill) || fill < 0 || fill > 1)
    return fail("Your bucket has no milk to sell.");
  const adventure = clone(p);
  adventure.bucket = null;
  const price = Math.round(200 * fill);
  return finish(
    p,
    adventure,
    price,
    `Sold your milk for ${numberLabel(price)}.`,
  );
}

/**
 * Sell logs at the sell box, either the ones in your arms or the load on a
 * lumber trailer. Every log is $100.
 */
export function sellLogs(p: EconomyProgress, from: string): TransactionResult {
  const adventure = clone(p);
  const carried = from === "carried";
  const trailer = carried ? null : adventure.fleet[from];
  const count = carried
    ? carriedLogs(adventure.inventory)
    : Math.max(0, Math.floor(trailer?.logLoad ?? 0));
  if (!count) return fail("You have no logs to sell yet.");
  if (carried) adventure.inventory.logs = 0;
  else trailer!.logLoad = 0;
  const price = count * LOG_VALUE;
  return finish(
    p,
    adventure,
    price,
    `Sold ${count} log${count === 1 ? "" : "s"} for ${numberLabel(price)}!`,
  );
}

/** Sell the chainsaw back, wherever it was sitting, for half price. */
export function sellChainsaw(p: EconomyProgress): TransactionResult {
  if (!ownsChainsaw(p.adventure)) return fail("You do not have a chainsaw.");
  const adventure = clone(p);
  adventure.inventory.chainsaw = 0;
  const racked = chainsawRide(adventure);
  if (racked) adventure.fleet[racked.id].rackChainsaw = false;
  return finish(
    p,
    adventure,
    CHAINSAW_RESALE,
    `Sold your chainsaw for ${numberLabel(CHAINSAW_RESALE)}.`,
  );
}

/** Room left on a hitched lumber trailer, in logs. */
export function trailerLogRoom(vehicle: FleetVehicle): number {
  return Math.max(0, LUMBER_TRAILER_CAPACITY - Math.floor(vehicle.logLoad));
}

export function customizeVehicle(
  p: EconomyProgress,
  id: string,
  change: { paint?: string; speedDelta?: number },
): TransactionResult {
  const vehicle = p.adventure.fleet[id];
  if (isVisitorRide(id)) return fail(VISITOR_RIDE_HINT);
  if (!vehicle || !isLandVehicle(vehicle.type))
    return fail("Bring a land vehicle to the paint shop.");
  if (change.paint !== undefined && !/^#[0-9a-f]{6}$/i.test(change.paint))
    return fail("Pick a paint color.");
  if (
    change.speedDelta !== undefined &&
    change.speedDelta !== 10 &&
    change.speedDelta !== -10
  )
    return fail("Change the top speed by 10 mph at a time.");
  if (change.paint === undefined && change.speedDelta === undefined)
    return fail("Pick a paint color or speed change.");
  const baseMph = tuningFor(vehicle.type).maxSpeed * 2.2369362921;
  const nextSpeed =
    change.speedDelta === undefined
      ? vehicle.speedUpgrade
      : Math.max(
          -MAX_SPEED_UPGRADE,
          5 - baseMph,
          vehicle.speedUpgrade + change.speedDelta,
        );
  if (nextSpeed > MAX_SPEED_UPGRADE)
    return fail(
      `This ride has reached its +${MAX_SPEED_UPGRADE} mph upgrade limit.`,
    );
  const cost = Math.round((nextSpeed - vehicle.speedUpgrade) * 100) / 100;
  if (change.speedDelta && cost === 0)
    return fail("This ride is already at its slowest speed.");
  if (cost > 0 && !canAfford(p, cost))
    return fail(`You need ${numberLabel(cost)} to tune this ride.`);
  const adventure = clone(p);
  adventure.fleet[id].speedUpgrade = nextSpeed;
  if (change.paint !== undefined) adventure.fleet[id].paint = change.paint;
  return finish(
    p,
    adventure,
    -cost,
    change.speedDelta ? "Top speed updated!" : "New paint is ready!",
  );
}

/** Workshop: fix every bit of damage, priced by how beat up the ride is. */
export function repairVehicle(
  p: EconomyProgress,
  id: string,
): TransactionResult {
  const vehicle = Object.hasOwn(p.adventure.fleet, id)
    ? p.adventure.fleet[id]
    : undefined;
  if (!vehicle) return fail("Pick a ride to fix up.");
  if (isVisitorRide(id)) return fail(VISITOR_RIDE_HINT);
  const cost = repairCost(vehicle);
  if (cost <= 0) return fail("This ride is already like new!");
  if (!canAfford(p, cost))
    return fail(`You need ${numberLabel(cost)} to repair this ride.`);
  const adventure = clone(p);
  adventure.fleet[id].damage = 0;
  return finish(p, adventure, -cost, "🔧 All fixed! It runs like new.");
}

/** Workshop: a fresh coat of the same color takes the fading away. */
export function repaintVehicle(
  p: EconomyProgress,
  id: string,
): TransactionResult {
  const vehicle = Object.hasOwn(p.adventure.fleet, id)
    ? p.adventure.fleet[id]
    : undefined;
  if (!vehicle) return fail("Pick a ride to repaint.");
  if (isVisitorRide(id)) return fail(VISITOR_RIDE_HINT);
  const cost = repaintCost(vehicle);
  if (cost <= 0) return fail("This paint is already shiny!");
  if (!canAfford(p, cost))
    return fail(`You need ${numberLabel(cost)} to repaint this ride.`);
  const adventure = clone(p);
  adventure.fleet[id].wear = 0;
  return finish(p, adventure, -cost, "🎨 Shiny new paint!");
}

/** Bolt a $1,000 part onto one ride at the Customization shop. */
export function buyVehiclePart(
  p: EconomyProgress,
  id: string,
  partId: string,
): TransactionResult {
  if (isVisitorRide(id)) return fail(VISITOR_RIDE_HINT);
  const result = buyPart(p.adventure, id, partId, p.money);
  if (!result.ok) return fail(result.reason);
  const part = findPart(partId)!;
  // Stock tires, springs and engines are free, so a swap back always works.
  return finish(
    p,
    result.adventure,
    -partPrice(part),
    `${part.emoji} ${part.label} is bolted on!`,
  );
}

/** A store showpiece, exactly as it stands on the pad. */
export type DisplayPurchase = {
  type: string;
  paint?: string;
  parts?: string[];
  /** Sticker price from the tag: the lot price plus the build markup. */
  price: number;
};

/**
 * Buy the built ride standing on a store pad, parts and paint included.
 *
 * It takes the same road a dealership purchase takes (one fleet vehicle, the
 * shop price, the fleet limit), then bolts on the parts the showpiece wears so
 * the kid drives away with the truck they were looking at. The display itself
 * stays put: the store keeps its showpiece.
 */
export function buyDisplayVehicle(
  p: EconomyProgress,
  display: DisplayPurchase,
  position: AdventurePosition,
): TransactionResult {
  // The first shop that stocks this ride sets the floor price, the same lookup
  // the pad's own price tag uses.
  const base = OFFERS.find(
    (o) => o.kind === "vehicle" && o.key === display.type,
  );
  if (!base || !isLandVehicle(display.type) || !validPosition(position))
    return fail("That showpiece is not for sale.");
  const parts = display.parts ?? [];
  if (
    !Number.isFinite(display.price) ||
    display.price < base.price ||
    parts.some((id) => !partFits(display.type, id))
  )
    return fail("That showpiece is not for sale.");
  if (!canAfford(p, display.price)) {
    const short = display.price - (Number.isFinite(p.money) ? p.money : 0);
    return fail(
      `You need ${numberLabel(Math.max(0, short))} more for this one.`,
    );
  }
  const item: StoreOffer = { ...base, price: display.price };
  if (!fleetRoom(p.adventure, item, false)) return fleetFull();
  const adventure = clone(p);
  const vehicle = spawn(adventure, item, position);
  if (display.paint) vehicle.paint = display.paint;
  vehicle.parts = [...parts];
  return finish(p, adventure, -display.price, "It’s yours! Parked out front.");
}

/**
 * Rides that are never sold without their questions (version, battery):
 * the Tesla Roadster and King of the Sea. They go through lib/teslaOrder.ts,
 * which passes the kid's choice in; ordered bare, the till says no.
 */
const ASKS_FIRST = new Set(["dealership:tesla", "dealership:kingofsea"]);

export function orderDelivery(
  p: EconomyProgress,
  offerId: string,
  /** The picked version and battery: parts it arrives with, and their extra cost. */
  chosen?: { parts: string[]; extra: number },
): TransactionResult {
  if (p.adventure.delivery) return fail("Your delivery is still on the way.");
  if (ASKS_FIRST.has(offerId) && !chosen) return fail("Pick the version and the battery first.");
  const extra = chosen ? Math.max(0, chosen.extra) : 0;
  const item = findOffer(offerId);
  if (!item || !AMAZON_STORES.includes(item.storeId))
    return fail("That item cannot be delivered.");
  if (alreadyUnlocked(p.adventure, item)) return fail("You already own this.");
  // Grass seed stacks up, but only so high.
  if (
    item.key === GRASS_SEED_KEY &&
    (p.adventure.inventory[GRASS_SEED_KEY] ?? 0) >= MAX_SEED_BAGS
  )
    return fail(
      `You can carry ${MAX_SEED_BAGS} bags of grass seed. Pour some into your spreader first!`,
    );
  const bagFull = snackBagFull(p.adventure, item.key);
  if (bagFull) return fail(bagFull);
  if (!canAfford(p, item.price + extra))
    return fail(`You need ${numberLabel(item.price + extra)} for ${item.label}.`);
  if (!fleetRoom(p.adventure, item, true))
    return fleetFull(p.adventure, item, true);
  const adventure = clone(p);
  adventure.delivery = {
    id: nextId(adventure, "order"),
    offerId,
    remainingSeconds: 38,
    ...(chosen?.parts.length ? { parts: [...chosen.parts] } : {}),
  };
  return finish(p, adventure, -(item.price + extra), `${item.label} is on the way!`);
}

/** Applies to the latest state. A completed order is removed, so ticks cannot grant it twice. */
export function advanceDelivery(
  p: EconomyProgress,
  seconds: number,
  position: AdventurePosition,
): TransactionResult {
  const delivery = p.adventure.delivery;
  if (!delivery) return fail("There is no delivery on the way.");
  if (!Number.isFinite(seconds) || seconds < 0 || !validPosition(position))
    return fail("The delivery could not move yet.");
  const item = findOffer(delivery.offerId);
  if (!item) return fail("This saved order is no longer available.");
  const adventure = clone(p);
  adventure.delivery!.remainingSeconds = Math.max(
    0,
    delivery.remainingSeconds - seconds,
  );
  if (adventure.delivery!.remainingSeconds > 0)
    return finish(p, adventure, 0, "Your delivery is on the way.");
  const before = new Set(Object.keys(adventure.fleet));
  grant(adventure, item, position, true);
  // It arrives just as ordered: the picked version and battery bolted on.
  if (delivery.parts?.length)
    for (const v of Object.values(adventure.fleet))
      if (!before.has(v.id) && v.type === item.key)
        v.parts = [...v.parts, ...delivery.parts.filter((x) => !v.parts.includes(x))];
  adventure.delivery = null;
  return finish(
    p,
    adventure,
    0,
    item.kind === "aircraft-package"
      ? AIRCRAFT_READY_MESSAGE
      : item.kind === "vehicle" && isWaterVehicle(item.key)
        ? marinaMessage(item.key, item.label)
        : `${item.label} has arrived!`,
  );
}

export function requestHelper(
  p: EconomyProgress,
  request: string,
): TransactionResult {
  if (p.adventure.helperTask)
    return fail("Your helper is finishing an errand.");
  const text = request.toLowerCase();
  const corn = /corn|feeder|fill/.test(text);
  const aliases: [string[], string][] = [
    [["pontoon"], "pontoon"],
    [["jet ski", "jetski"], "jetski"],
    [["speedboat", "speed boat"], "boat"],
    [["mini fishing", "mini-fishing"], "minifishingboat"],
    [["fishing boat", "big fishing"], "fishingboat"],
    [["yacht"], "yacht"],
    [["four wheeler", "four-wheeler", "quad", "atv"], "atv"],
    [["side by side", "side-by-side", "utv"], "utv"],
    [["18 wheeler", "18-wheeler", "semi"], "semi"],
    [["truck", "f250"], "truck"],
    [["motorcycle", "moto", "bike"], "moto"],
    [["ferrari", "lambo", "lamborghini"], "lambo"],
    // After "jet ski", so a jet ski request never buys the whole hangar.
    [["aircraft", "airplane", "plane", "helicopter"], "aircraft"],
  ];
  const key =
    aliases.find(([words]) => words.some((w) => text.includes(w)))?.[1] ??
    (text.includes("boat") ? "pontoon" : null);
  const item = key ? findOffer(`anyStore:${key}`) : undefined;
  if (!corn && !item)
    return fail("Ask for a ride, like a truck, or ask to fill your feeders.");
  if (!corn && alreadyUnlocked(p.adventure, item!))
    return fail("You already own this.");
  if (
    corn &&
    (!p.adventure.feeders.length ||
      p.adventure.feeders.every((f) => f.corn >= 18))
  )
    return fail("Your feeders do not need corn yet.");
  const price = corn ? p.adventure.feeders.length * 200 : item!.price;
  if (!canAfford(p, price))
    return fail(`Your helper needs ${numberLabel(price)} for this errand.`);
  if (!corn && !fleetRoom(p.adventure, item!, true))
    return fleetFull(p.adventure, item!, true);
  const adventure = clone(p);
  adventure.helperTask = {
    id: nextId(adventure, "helper"),
    kind: corn ? "feeders" : "vehicle",
    offerId: corn ? null : item!.id,
    remainingSeconds: 4,
  };
  return finish(p, adventure, -price, "Your helper is on the way!");
}

export function advanceHelper(
  p: EconomyProgress,
  seconds: number,
  position: AdventurePosition,
): TransactionResult {
  const task = p.adventure.helperTask;
  if (!task) return fail("Your helper is ready for an errand.");
  if (!Number.isFinite(seconds) || seconds < 0 || !validPosition(position))
    return fail("Your helper could not move yet.");
  const item = task.offerId ? findOffer(task.offerId) : undefined;
  if (task.kind === "vehicle" && !item)
    return fail("This saved errand is no longer available.");
  const adventure = clone(p);
  adventure.helperTask!.remainingSeconds = Math.max(
    0,
    task.remainingSeconds - seconds,
  );
  if (adventure.helperTask!.remainingSeconds > 0)
    return finish(p, adventure, 0, "Your helper is on the way.");
  if (task.kind === "feeders")
    adventure.feeders.forEach((f) => {
      f.corn = 18;
    });
  else grant(adventure, item!, position, true);
  adventure.helperTask = null;
  return finish(
    p,
    adventure,
    0,
    task.kind === "feeders"
      ? "Every feeder is full!"
      : item?.kind === "aircraft-package"
        ? AIRCRAFT_READY_MESSAGE
        : item?.kind === "vehicle" && isWaterVehicle(item.key)
          ? marinaMessage(item.key, item.label)
          : "Your new ride is here!",
  );
}

export function buyLand(p: EconomyProgress, id: string): TransactionResult {
  const plot = Object.hasOwn(p.adventure.plots, id)
    ? p.adventure.plots[id]
    : undefined;
  if (!plot || plot.owned) return fail("This land is not for sale.");
  if (!canAfford(p, LAND_PRICE))
    return fail(`You need ${numberLabel(LAND_PRICE)} to buy this land.`);
  const adventure = clone(p);
  adventure.plots[id].owned = true;
  return finish(p, adventure, -LAND_PRICE, "This land is yours!");
}
export function upgradeLand(p: EconomyProgress, id: string): TransactionResult {
  const plot = Object.hasOwn(p.adventure.plots, id)
    ? p.adventure.plots[id]
    : undefined;
  if (!plot?.owned) return fail("Buy this land first.");
  const price = LAND_UPGRADE_PRICES[plot.sizeLevel];
  if (price === undefined)
    return fail("Your land is already its biggest size.");
  if (!canAfford(p, price))
    return fail(`You need ${numberLabel(price)} for bigger land.`);
  const adventure = clone(p);
  adventure.plots[id].sizeLevel++;
  return finish(p, adventure, -price, "Your land is bigger!");
}
export function constructBuilding(
  p: EconomyProgress,
  id: string,
  slot: 0 | 1,
  type: PlotBuilding["type"],
): TransactionResult {
  const plot = Object.hasOwn(p.adventure.plots, id)
    ? p.adventure.plots[id]
    : undefined;
  if (!plot?.owned) return fail("Buy this land first.");
  if (
    (slot !== 0 && slot !== 1) ||
    plot.buildings.some((b) => b.slot === slot) ||
    (slot === 1 && !plot.buildings.some((b) => b.slot === 0))
  )
    return fail("Build in the first open spot.");
  const price = BUILD_PRICES[type];
  if (typeof price !== "number" || !canAfford(p, price))
    return fail("You need more money for this building.");
  const adventure = clone(p);
  adventure.plots[id].buildings.push({
    slot,
    type,
    doorOpen: false,
    parkedVehicleIds: [],
  });
  return finish(p, adventure, -price, "Your building is ready!");
}

/** Used by the UI to keep locked starter aircraft from being boarded. */
export function canBoardFleetVehicle(
  a: AdventureProgress,
  id: string,
): boolean {
  const v = a.fleet[id];
  return (
    !!v &&
    !isTrailer(v.type) &&
    // A friend is driving it (multiplayer): wait, or take it back.
    !isLentRide(id) &&
    // Overflow in the Army Garage waits hidden at the vault point; call it
    // out at the kiosk instead (lib/armyEconomy.ts).
    !(v.parked && atArmyVaultPoint(v.position)) &&
    !Object.values(a.fleet).some((other) => other.cargo.includes(id)) &&
    aircraftUnlocked(a, id)
  );
}

/* -------------------------------------------------------------------------
 * Aircraft unlocks. The Aircraft Package (or an old save) sets aircraftOwned
 * and unlocks everything. One aircraft bought on its own, or a starter
 * aircraft bought on its own at the runway, is recorded in the inventory as
 * "aircraft-unlock:<vehicle id>" so it unlocks only itself (no save change).
 * ---------------------------------------------------------------------- */
export const AIRCRAFT_UNLOCK_PREFIX = "aircraft-unlock:";
export const aircraftUnlockKey = (vehicleId: string) =>
  `${AIRCRAFT_UNLOCK_PREFIX}${vehicleId}`;
/** What it costs to unlock just one starter aircraft at the airport. */
export const STARTER_AIRCRAFT_PRICES: Record<string, number> = {
  "starter-plane": 100_000,
  "starter-heli": 150_000,
};
/** True for rides that are not aircraft, and for aircraft you may fly. */
export function aircraftUnlocked(a: AdventureProgress, id: string): boolean {
  const v = Object.hasOwn(a.fleet, id) ? a.fleet[id] : undefined;
  if (!v || !(AIR_VEHICLES as readonly string[]).includes(v.type)) return true;
  return a.aircraftOwned || (a.inventory[aircraftUnlockKey(id)] ?? 0) > 0;
}
/** Starter aircraft still parked on their home spot turn to face the right way. */
function faceStarterAircraft(a: AdventureProgress) {
  for (const id of Object.keys(STARTER_AIRCRAFT_PRICES)) {
    const v = Object.hasOwn(a.fleet, id) ? a.fleet[id] : undefined;
    const pad = v ? AIRCRAFT_PADS[v.type] : undefined;
    if (
      v &&
      pad &&
      v.parked &&
      Math.hypot(v.position.x - pad.x, v.position.z - pad.z) < 2
    )
      v.heading = pad.heading;
  }
}
/**
 * Buy just the starter plane (or helicopter) Hank walked up to. It unlocks
 * that one aircraft only; the Aircraft Package still sells the rest.
 */
export function unlockStarterAircraft(
  p: EconomyProgress,
  vehicleId: string,
): TransactionResult {
  const price = Object.hasOwn(STARTER_AIRCRAFT_PRICES, vehicleId)
    ? STARTER_AIRCRAFT_PRICES[vehicleId]
    : undefined;
  if (!price || !Object.hasOwn(p.adventure.fleet, vehicleId))
    return fail("That aircraft is not for sale.");
  if (aircraftUnlocked(p.adventure, vehicleId))
    return fail("You already own this.");
  const label = p.adventure.fleet[vehicleId].type === "heli" ? "helicopter" : "plane";
  if (!canAfford(p, price))
    return fail(`You need ${numberLabel(price)} for the ${label}.`);
  const adventure = clone(p);
  adventure.inventory[aircraftUnlockKey(vehicleId)] = 1;
  faceStarterAircraft(adventure);
  return finish(p, adventure, -price, `The ${label} is yours! Hop in and fly.`);
}

/* -------------------------------------------------------------------------
 * Farm fields and grain (lib/fields.ts and lib/crops.ts).
 * ---------------------------------------------------------------------- */

/**
 * Buy a farm field. The farmer clears the trees, rocks and grass off it the
 * moment it is yours, so it is ready to cultivate.
 */
export function buyField(
  p: EconomyProgress,
  fieldId: string,
): TransactionResult {
  const def = findField(fieldId);
  if (!def) return fail("That field is not for sale.");
  if (p.adventure.fields[fieldId]?.owned)
    return fail(`Field ${def.number} is already yours!`);
  if (!canAfford(p, def.price)) {
    const short = def.price - (Number.isFinite(p.money) ? p.money : 0);
    return fail(
      `You need ${numberLabel(Math.max(0, short))} more for Field ${def.number}. Sell some stuff and come back!`,
    );
  }
  const adventure = clone(p);
  adventure.fields[fieldId] = {
    ...(adventure.fields[fieldId] ?? newSavedField(def)),
    owned: true,
  };
  adventure.activities.brokenProps = [
    ...new Set([...adventure.activities.brokenProps, ...fieldScenery(def)]),
  ].slice(0, 5000);
  return finish(
    p,
    adventure,
    -def.price,
    `Field ${def.number} is yours! Hitch a cultivator to a tractor and get to work.`,
  );
}

/** The grain machine behind an id, only when it really carries grain. */
function grainMachine(a: AdventureProgress, id: string) {
  const v = Object.hasOwn(a.fleet, id) ? a.fleet[id] : undefined;
  return v && grainCapacity(v.type) > 0 ? v : undefined;
}

/** Sell every liter on one combine or grain trailer at today's elevator price. */
export function sellGrain(
  p: EconomyProgress,
  vehicleId: string,
  day: number,
): TransactionResult {
  const v = grainMachine(p.adventure, vehicleId);
  const crop = findCrop(v?.grainType);
  if (!v || !crop || !(v.grainLoad > 0))
    return fail("There is no grain to sell. Harvest a ripe field first!");
  const price = grainValue(crop, v.grainLoad, day);
  const adventure = clone(p);
  adventure.fleet[vehicleId].grainLoad = 0;
  adventure.fleet[vehicleId].grainType = null;
  return finish(
    p,
    adventure,
    price,
    `Sold ${litersLabel(v.grainLoad)} of ${crop.label} for ${numberLabel(price)}!`,
  );
}

const siloTotal = (silo: Record<string, number>) =>
  Object.values(silo).reduce((sum, liters) => sum + liters, 0);

/** Pour a machine's grain into the farm silo to sell on a better day. */
export function storeGrain(
  p: EconomyProgress,
  vehicleId: string,
): TransactionResult {
  const v = grainMachine(p.adventure, vehicleId);
  const crop = findCrop(v?.grainType);
  if (!v || !crop || !(v.grainLoad > 0))
    return fail("There is no grain to store yet.");
  const room = SILO_CAPACITY - siloTotal(p.adventure.silo);
  const liters = Math.min(v.grainLoad, room);
  if (liters <= 0) return fail("The silo is full! Sell some grain first.");
  const adventure = clone(p);
  adventure.silo[crop.id] = (adventure.silo[crop.id] ?? 0) + liters;
  const left = v.grainLoad - liters;
  adventure.fleet[vehicleId].grainLoad = left;
  if (left <= 0) adventure.fleet[vehicleId].grainType = null;
  return finish(
    p,
    adventure,
    0,
    `Stored ${litersLabel(liters)} of ${crop.label} in the silo.${left > 0 ? " The silo is full now!" : ""}`,
  );
}

/**
 * Fill a combine or grain trailer back up from the silo: the crop already in
 * it, or else whatever the silo holds the most of.
 */
export function takeGrain(
  p: EconomyProgress,
  vehicleId: string,
): TransactionResult {
  const v = grainMachine(p.adventure, vehicleId);
  if (!v) return fail("Bring a grain trailer or a combine to load grain.");
  const silo = p.adventure.silo;
  const cropId =
    v.grainLoad > 0 && v.grainType
      ? v.grainType
      : Object.keys(silo).sort((a, b) => silo[b] - silo[a])[0];
  const crop = findCrop(cropId);
  const stored = crop ? (silo[crop.id] ?? 0) : 0;
  if (!crop || stored <= 0)
    return fail(
      v.grainLoad > 0
        ? "The silo has none of that crop to add."
        : "The silo is empty.",
    );
  const liters = Math.min(stored, grainCapacity(v.type) - v.grainLoad);
  if (liters <= 0) return fail("This one is already full!");
  const adventure = clone(p);
  const left = stored - liters;
  if (left > 0) adventure.silo[crop.id] = left;
  else delete adventure.silo[crop.id];
  adventure.fleet[vehicleId].grainLoad = v.grainLoad + liters;
  adventure.fleet[vehicleId].grainType = crop.id;
  return finish(
    p,
    adventure,
    0,
    `Loaded ${litersLabel(liters)} of ${crop.label} from the silo.`,
  );
}

/** Unload a combine into a grain trailer (or any grain machine into another). */
export function moveGrain(
  p: EconomyProgress,
  fromId: string,
  toId: string,
): TransactionResult {
  const from = grainMachine(p.adventure, fromId),
    to = grainMachine(p.adventure, toId);
  const crop = findCrop(from?.grainType);
  if (!from || !to || fromId === toId || !crop || !(from.grainLoad > 0))
    return fail("There is no grain to unload.");
  if (to.grainLoad > 0 && to.grainType !== crop.id)
    return fail(
      `That trailer has ${findCrop(to.grainType)?.label ?? "other grain"} in it. Sell it first!`,
    );
  const liters = Math.min(
    from.grainLoad,
    grainCapacity(to.type) - to.grainLoad,
  );
  if (liters <= 0) return fail("That trailer is full! Go sell it.");
  const adventure = clone(p);
  const left = from.grainLoad - liters;
  adventure.fleet[fromId].grainLoad = left;
  if (left <= 0) adventure.fleet[fromId].grainType = null;
  adventure.fleet[toId].grainLoad = to.grainLoad + liters;
  adventure.fleet[toId].grainType = crop.id;
  return finish(
    p,
    adventure,
    0,
    `Unloaded ${litersLabel(liters)} of ${crop.label}!${left > 0 ? " The trailer is full." : ""}`,
  );
}
