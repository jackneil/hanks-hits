/**
 * Buying at Army Sportsmanship and calling rides out of the Army Garage.
 *
 * Pure functions over the saved progress, the same shape as lib/economy.ts:
 * they never touch the store, and every result is checked against the save
 * schema before it is allowed to happen.
 *
 * Hank: "An army garage: You do not see all of them, but you go in it, and
 * you can search for any car, any machinery... and you can just click on
 * whatever thing that you want from there. It'll be right beside the garage
 * under a little canopy."
 *
 * So a bought army or camo ride goes straight into the garage vault (hidden
 * inside the closed main garage, lib/armyBase.ts). The kiosk lists everything
 * in there, with a search box, and calls one out onto the spot in front of
 * the canopy. The ride that was waiting on the spot goes back inside.
 */

import type { AdventurePosition, AdventureProgress, FleetVehicle } from "./adventureTypes";
import { adventureSchema, MAX_FLEET_VEHICLES } from "./adventureSchema";
import {
  isAirVehicle,
  isTrailer,
  isWaterVehicle,
} from "./catalog";
import { aircraftUnlockKey, type EconomyProgress, type TransactionResult } from "./economy";
import { CAMO_PAINT, isCamoPaint } from "./armyCamo";
import {
  findArmyItem,
  MILITARY,
  militarySpec,
  armyRideLabel,
  armyCategoryFor,
  type ArmyCategory,
} from "./armyCatalog";
import {
  ARMY_BASE_PRICE,
  ARMY_GARAGE_SPOT,
  MOTOR_POOL,
  SHOWPIECES,
  ARMY_HELIPADS,
  ARMY_RUNWAY_START,
  ARMY_TRAILER_SPOT,
  ARMY_VAULT,
  GARAGE_ROOMS,
  HANGAR_SPOTS,
  TURRET_PADS,
  atArmyVaultPoint,
} from "./armyBase";
import { borrowedFleetId } from "./sceneryRides";
import { dockSlotFor } from "./marina";
import { remoteSpotsNow } from "./deliveryLot";

const fail = (message: string): TransactionResult => ({ ok: false, message });
const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/** The same save patch lib/economy.ts builds, after the schema check. */
export function armyFinish(
  p: EconomyProgress,
  adventure: AdventureProgress,
  delta: number,
  message: string,
): TransactionResult {
  if (!adventureSchema.safeParse(adventure).success)
    return fail("Your garage is full! Sell a ride first.");
  const next = p.money + delta;
  if (!Number.isFinite(next) || next < 0 || next > 1e12)
    return fail("Your cash has reached the saved world limit.");
  return {
    ok: true,
    message,
    patch: {
      money: Math.round(next * 100) / 100,
      totalEarned: Math.min(1e12, p.totalEarned + Math.max(0, delta)),
      ownedVehicles: [
        ...new Set(
          Object.values(adventure.fleet)
            .filter((v) => !isTrailer(v.type))
            .map((v) => v.type),
        ),
      ].slice(0, 100),
      adventure,
      land: Object.fromEntries(
        Object.values(adventure.plots)
          .filter((plot) => plot.owned)
          .map((plot) => [
            plot.id,
            {
              size: plot.sizeLevel,
              slots: [...plot.buildings]
                .sort((a, b) => a.slot - b.slot)
                .map((x) => x.type),
            },
          ]),
      ),
    },
  };
}

/**
 * True when a ride is stored in your Army Garage: parked in one of the garage
 * rooms or the hangar spots, or (old saves, or when every room is full) at
 * the hidden vault point in the middle of the garage.
 */
export function inArmyVault(v: { position: AdventurePosition; parked: boolean }): boolean {
  if (!v.parked) return false;
  return (
    atArmyVaultPoint(v.position) ||
    [...GARAGE_ROOMS, ...HANGAR_SPOTS].some(
      (s) => Math.abs(v.position.x - s.x) < 0.05 && Math.abs(v.position.z - s.z) < 0.05,
    )
  );
}

/** Aircraft park in the hangars; everything else (drones too) in the rooms. */
const hangarRide = (type: string) => /heli|jet|plane|chopper/.test(type) || (isAirVehicle(type) && type !== "army-drone");

/**
 * Where a ride going into the garage parks: the first free room (or hangar
 * spot for aircraft). When every place is taken it waits, hidden, at the
 * vault point (it still shows in the kiosk and can be called out).
 */
export function garageSlot(
  a: Pick<AdventureProgress, "fleet">,
  type: string,
  except?: string,
): { x: number; z: number; heading: number } {
  const slots = hangarRide(type) ? HANGAR_SPOTS : GARAGE_ROOMS;
  // Your rides, and other players' rides there (multiplayer), keep a room.
  const others = [
    ...Object.values(a.fleet).filter((o) => o.id !== except),
    ...remoteSpotsNow().map((b) => ({ position: b })),
  ];
  const free = slots.find((s) => others.every((o) => Math.hypot(o.position.x - s.x, o.position.z - s.z) > 1));
  return free ?? { x: ARMY_VAULT.x, z: ARMY_VAULT.z, heading: 0 };
}

/**
 * Move rides waiting at the hidden vault point into free rooms (old saves
 * kept everything there). Returns null when nothing needs to move.
 */
export function tidyArmyGarage(a: AdventureProgress): AdventureProgress | null {
  const waiting = Object.values(a.fleet).filter((v) => v.parked && atArmyVaultPoint(v.position));
  if (!waiting.length) return null;
  const adventure = structuredClone(a);
  let moved = false;
  for (const v of waiting) {
    const spot = garageSlot(adventure, v.type, v.id);
    if (atArmyVaultPoint(spot)) continue;
    adventure.fleet[v.id].position = { x: spot.x, y: 0, z: spot.z };
    adventure.fleet[v.id].heading = spot.heading;
    moved = true;
  }
  return moved ? adventure : null;
}

/** Army rides are the military ones and anything wearing camo. */
export function isArmyRide(v: { type: string; paint: string }): boolean {
  return !!militarySpec(v.type) || isCamoPaint(v.paint);
}

function newId(a: AdventureProgress): string {
  let id: string;
  do id = `vehicle-${a.nextId++}`;
  while (a.fleet[id] || a.delivery?.id === id || a.helperTask?.id === id);
  return id;
}

/** Put one new camo ride into the fleet (in the vault or parked on the base). */
function addArmyRide(
  adventure: AdventureProgress,
  type: string,
  at: { x: number; z: number; heading: number },
  price: number,
): string {
  const id = newId(adventure);
  const vehicle: FleetVehicle = {
    id,
    type,
    position: { x: at.x, y: 0, z: at.z },
    heading: at.heading,
    paint: CAMO_PAINT,
    speedUpgrade: 0,
    mud: 0,
    cargo: [],
    hitch: null,
    parked: true,
    purchasePrice: price,
    capacity: ["trailer", "boattrailer", "megatrailer"].includes(type)
      ? type === "megatrailer"
        ? 12
        : type === "trailer"
          ? 4
          : 1
      : 0,
    cornLoad: 0,
    parts: [],
    logLoad: 0,
    rackChainsaw: false,
    damage: 0,
    wear: 0,
    hours: 0,
    grainLoad: 0,
    grainType: null,
  };
  adventure.fleet[id] = vehicle;
  if (isAirVehicle(type)) adventure.inventory[aircraftUnlockKey(id)] = 1;
  return id;
}

/** Trailers that come with the base, in camo, waiting in the garage. */
export const ARMY_BASE_TRAILERS = ["trailer", "boattrailer"] as const;

/** Rides parked around the base that become yours (and rideable) with it. */
export function armyBaseParkedRides(): { id: string; type: string; x: number; z: number; heading: number }[] {
  // The Army Sportsmanship lot stays a for-sale display (solid, not yours).
  return [
    ...MOTOR_POOL.map((r, i) => ({ ...r, id: `army-motorpool-${i}`, heading: -Math.PI / 2 })),
    ...SHOWPIECES.map((r, i) => ({ ...r, id: `army-show-${i}` })),
  ];
}

/** True once the base was bought at the gate. */
export const ownsArmyBase = (a: Pick<AdventureProgress, "armyBaseOwned">) => a.armyBaseOwned === true;

/**
 * Buy the whole entire army at the gate for $50,000: the gate opens, one of
 * every military ride (and army trailers) waits in the garage, and every ride
 * parked around the base is yours to hop in.
 */
export function buyArmyBase(p: EconomyProgress): TransactionResult {
  if (ownsArmyBase(p.adventure)) return fail("The army base is already yours!");
  if (!Number.isFinite(p.money) || p.money < ARMY_BASE_PRICE)
    return fail(`You need ${money(ARMY_BASE_PRICE - Math.max(0, p.money || 0))} more for the army base.`);
  const grant = MILITARY.length + ARMY_BASE_TRAILERS.length + armyBaseParkedRides().length;
  if (Object.keys(p.adventure.fleet).length + grant > MAX_FLEET_VEHICLES)
    return fail(`Your fleet needs room for ${grant} more rides. Sell some first.`);
  const adventure = structuredClone(p.adventure);
  adventure.armyBaseOwned = true;
  for (const spec of MILITARY) addArmyRide(adventure, spec.type, garageSlot(adventure, spec.type), 0);
  for (const t of ARMY_BASE_TRAILERS) addArmyRide(adventure, t, garageSlot(adventure, t), 0);
  // The rides parked around the base: one owned ride per spot. One you were
  // already driving around (borrowed before you bought the base) simply
  // becomes yours, wherever you left it, instead of getting a twin.
  for (const r of armyBaseParkedRides()) {
    const borrowedId = borrowedFleetId(r.id);
    const borrowed = Object.hasOwn(adventure.fleet, borrowedId) ? adventure.fleet[borrowedId] : undefined;
    if (!borrowed) {
      addArmyRide(adventure, r.type, r, 0);
      continue;
    }
    const id = addArmyRide(
      adventure,
      r.type,
      { x: borrowed.position.x, z: borrowed.position.z, heading: borrowed.heading },
      0,
    );
    Object.assign(adventure.fleet[id], {
      position: { ...borrowed.position },
      parked: borrowed.parked,
      mud: borrowed.mud,
      damage: borrowed.damage,
      wear: borrowed.wear,
      hours: borrowed.hours,
      fuel: borrowed.fuel,
    });
    delete adventure.fleet[borrowedId];
    if (adventure.activeVehicleId === borrowedId) adventure.activeVehicleId = id;
    for (const v of Object.values(adventure.fleet)) {
      v.cargo = v.cargo.filter((c) => c !== borrowedId);
      if (v.hitch === borrowedId) v.hitch = id;
    }
  }
  return armyFinish(
    p,
    adventure,
    -ARMY_BASE_PRICE,
    "The whole entire army is yours! The gate is open. Every ride is in your Army Garage.",
  );
}

/** Buy one thing at Army Sportsmanship. It goes straight into the garage. */
/**
 * Buy something army. A camo Tesla Roadster or King of the Sea asks its
 * questions first (lib/teslaOrder.ts passes the picked parts and price in).
 */
export function buyArmyItem(
  p: EconomyProgress,
  itemId: string,
  chosen?: { parts: string[]; price: number },
): TransactionResult {
  const item = findArmyItem(itemId);
  if (!item) return fail("That is not for sale here.");
  if ((item.type === "tesla" || item.type === "kingofsea") && !chosen)
    return fail("Pick the version and the battery first.");
  const price = chosen ? chosen.price : item.price;
  if (!Number.isFinite(p.money) || p.money < price)
    return fail(`You need ${money(price)} for the ${item.label}.`);
  if (Object.keys(p.adventure.fleet).length >= MAX_FLEET_VEHICLES)
    return fail(`Your fleet has room for ${MAX_FLEET_VEHICLES} rides. Sell one first.`);
  const adventure = structuredClone(p.adventure);
  const id = addArmyRide(adventure, item.type, garageSlot(adventure, item.type), price);
  if (chosen?.parts.length) adventure.fleet[id].parts = [...new Set([...adventure.fleet[id].parts, ...chosen.parts])];

  return armyFinish(
    p,
    adventure,
    -price,
    `Bought the ${item.label}! It's waiting in your Army Garage.`,
  );
}

export type GarageEntry = {
  id: string;
  type: string;
  label: string;
  category: ArmyCategory;
  /** "vault" (inside), "out" (somewhere in the world). */
  where: "vault" | "out";
};

/** Everything army you own, inside the garage first, then out in the world. */
export function armyGarageList(a: AdventureProgress): GarageEntry[] {
  return Object.values(a.fleet)
    .filter((v) => isArmyRide(v) && !v.id.includes(":toy:"))
    .map((v) => ({
      id: v.id,
      type: v.type,
      label: armyRideLabel(v.type, isCamoPaint(v.paint)),
      category: armyCategoryFor(v.type),
      where: inArmyVault(v) ? ("vault" as const) : ("out" as const),
    }))
    .sort(
      (x, y) =>
        Number(x.where === "out") - Number(y.where === "out") ||
        x.label.localeCompare(y.label),
    );
}

/** Where a ride called out of the garage should wait for you. */
export function calloutSpot(
  a: AdventureProgress,
  v: FleetVehicle,
): AdventurePosition & { heading: number; place: string } {
  const spec = militarySpec(v.type);
  if (spec?.cls === "boat" || isWaterVehicle(v.type)) {
    // A free slip at the Marina dock (lib/marina.ts); the patrol boat is a big one.
    const slot = dockSlotFor(
      spec ? "fishingboat" : v.type,
      Object.values(a.fleet)
        .filter((o) => o.id !== v.id && (isWaterVehicle(o.type) || militarySpec(o.type)?.cls === "boat"))
        .map((o) => o.position),
    );
    return { x: slot.x, y: 0, z: slot.z, heading: slot.heading, place: "at the Marina dock" };
  }
  if (spec?.cls === "turret") {
    const taken = Object.values(a.fleet).filter((o) => o.id !== v.id && !inArmyVault(o));
    const pad =
      TURRET_PADS.find((p) =>
        taken.every((o) => Math.hypot(o.position.x - p.x, o.position.z - p.z) > 2),
      ) ?? TURRET_PADS[0];
    return { ...pad, y: 0, heading: 0, place: "on a sandbag ring at your base" };
  }
  if (spec?.cls === "heli" || (isAirVehicle(v.type) && /heli|chopper/.test(v.type))) {
    const pad = ARMY_HELIPADS[0];
    return { ...pad, y: 0, heading: 0, place: "on the army helipad" };
  }
  if (spec?.cls === "jet" || isAirVehicle(v.type))
    return { ...ARMY_RUNWAY_START, y: 0, place: "at the end of the army runway" };
  if (isTrailer(v.type))
    return { ...ARMY_TRAILER_SPOT, y: 0, place: "beside the garage canopy" };
  return { ...ARMY_GARAGE_SPOT, y: 0, place: "in front of the garage" };
}

export type CalloutResult =
  | { ok: true; adventure: AdventureProgress; message: string; spot: AdventurePosition; board: boolean }
  | { ok: false; message: string };

/**
 * Call one ride out of the garage. Whatever was parked on its spot (and is
 * an army ride nobody is riding) rolls back into the garage first.
 */
export function callOutArmyRide(a: AdventureProgress, id: string): CalloutResult {
  const v = Object.hasOwn(a.fleet, id) ? a.fleet[id] : undefined;
  if (!v || !isArmyRide(v)) return { ok: false, message: "That ride is not in your Army Garage." };
  if (a.fleet[a.activeVehicleId ?? ""]?.id === id && !v.parked)
    return { ok: false, message: "You're already riding it!" };
  const adventure = structuredClone(a);
  const spot = calloutSpot(adventure, v);
  for (const other of Object.values(adventure.fleet)) {
    if (
      other.id !== id &&
      other.parked &&
      isArmyRide(other) &&
      !inArmyVault(other) &&
      other.id !== adventure.activeVehicleId &&
      Math.hypot(other.position.x - spot.x, other.position.z - spot.z) < 4
    ) {
      const slot = garageSlot(adventure, other.type, other.id);
      other.position = { x: slot.x, y: 0, z: slot.z };
      other.heading = slot.heading;
      other.hitch = null;
    }
  }
  const ride = adventure.fleet[id];
  ride.position = { x: spot.x, y: 0, z: spot.z };
  ride.heading = spot.heading;
  ride.parked = true;
  ride.hitch = null;
  for (const other of Object.values(adventure.fleet)) {
    other.cargo = other.cargo.filter((c) => c !== id);
    if (other.hitch === id) other.hitch = null;
  }
  if (!adventureSchema.safeParse(adventure).success)
    return { ok: false, message: "Something is in the way. Try again." };
  const label = armyRideLabel(v.type, isCamoPaint(v.paint));
  return {
    ok: true,
    adventure,
    spot: ride.position,
    board: !isTrailer(v.type) && spot.place === "in front of the garage",
    message: `Your ${label} is ready ${spot.place}!`,
  };
}

/** Roll a parked army ride back into the garage. */
export function storeArmyRide(a: AdventureProgress, id: string): CalloutResult {
  const v = Object.hasOwn(a.fleet, id) ? a.fleet[id] : undefined;
  if (!v || !isArmyRide(v)) return { ok: false, message: "That ride is not an army ride." };
  if (a.activeVehicleId === id && !v.parked)
    return { ok: false, message: "Hop off first, then put it away." };
  const adventure = structuredClone(a);
  const ride = adventure.fleet[id];
  const slot = garageSlot(adventure, ride.type, id);
  ride.position = { x: slot.x, y: 0, z: slot.z };
  ride.heading = slot.heading;
  ride.parked = true;
  ride.hitch = null;
  for (const other of Object.values(adventure.fleet)) {
    other.cargo = other.cargo.filter((c) => c !== id);
    if (other.hitch === id) other.hitch = null;
  }
  return {
    ok: true,
    adventure,
    spot: ride.position,
    board: false,
    message: `Put away in your Army Garage.`,
  };
}

/** The war prize: $100,000,000 for every war you win. */
export const WAR_PRIZE = 100_000_000;
/** The most money a save can hold (lib/adventureSchema.ts). */
const MONEY_CAP = 1e12;
/** What the prize really pays: trimmed so the piggy bank never overflows. */
export function warPrizeFor(money: number): number {
  return Math.max(0, Math.min(WAR_PRIZE, Math.floor(MONEY_CAP - money)));
}
/** The line on the win card and ticker, with the real amount paid. */
export function warPrizeLine(paid: number): string {
  const amount = `+$${Math.round(paid).toLocaleString("en-US")}`;
  if (paid >= WAR_PRIZE) return `${amount}!`;
  return `${amount} (your piggy bank is full!)`;
}
export function payWarPrize(p: EconomyProgress): TransactionResult & { paid: number } {
  const paid = warPrizeFor(p.money);
  const r = armyFinish(p, structuredClone(p.adventure), paid, `You beat the Robot Army! ${warPrizeLine(paid)}`);
  return { ...r, paid: r.ok ? paid : 0 };
}
