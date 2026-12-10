/**
 * RV Town's till: buying, renting and extending RVs and tents, where a new
 * one parks, and rentals going back when their days run out. Pure functions
 * over the save so tests can drive them; components/RvRentals.tsx runs the
 * clock side in the game.
 */
import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import { buyOffer, finish, type EconomyProgress, type TransactionResult } from "./economy";
import { STORE_CATALOGS } from "./catalog";
import { heightAt } from "./terrain";
import { removeSunkVehicle } from "./water";
import { boxesOverlap, LOT_GAP, lotSpot, parkingSolidsNow, remoteSpotsNow, rideBox, rideFootprint } from "./deliveryLot";
import {
  RV_CAMPSITES,
  RV_LINEUP,
  RV_OVERFLOW,
  RV_TENT_SHOW,
  RV_TOWN_AREA,
  RV_TOWN_OFFICE,
  RV_TOWN_SIGN,
  rentalEndDay,
  rentalEndsTomorrow,
  rentalOver,
  rentPerDay,
  rentTotal,
  type RvSpot,
} from "./rvTownData";

/** Half the footprint a parked ride needs at a campsite, meters (x, z). */
const SPOT_HALF = { across: 2.6, along: 6.2 };

/** True when nothing in the fleet is parked on this spot. */
export function spotFree(fleet: Record<string, Pick<FleetVehicle, "position">>, spot: RvSpot): boolean {
  // Spots along the lane face east, so their long side runs along x.
  const across = spot.heading === 0 || spot.heading === Math.PI ? SPOT_HALF.across : SPOT_HALF.along;
  const along = across === SPOT_HALF.across ? SPOT_HALF.along : SPOT_HALF.across;
  // Your rides, and other players' rides and people there (multiplayer).
  const taken = [...Object.values(fleet).map((v) => v.position), ...remoteSpotsNow()];
  return !taken.some((p) => Math.abs(p.x - spot.x) < across && Math.abs(p.z - spot.z) < along);
}

/**
 * Where a new RV or tent parks: the first free campsite, else the first free
 * spot along the lane by the lot, else a free spot in the lot behind the lane
 * (lib/deliveryLot.ts), so the 10th ride never lands on the 9th.
 */
export function freeCampsite(
  fleet: Record<string, Pick<FleetVehicle, "position" | "type" | "heading" | "capacity">>,
  type = "classa",
): RvSpot {
  for (const spot of RV_CAMPSITES) if (spotFree(fleet, spot)) return spot;
  for (const spot of RV_OVERFLOW) if (spotFree(fleet, spot)) return spot;
  // The open strip east of the sales office, noses north, clear of the
  // office, the big sign and the show tents.
  const rides = Object.values(fleet);
  const solids = parkingSolidsNow();
  let at = lotSpot(rides, type, 0, EXTRA_LOT, [...solids, ...EXTRA_LOT_SOLIDS]);
  // That strip full too (a dozen Class As!): the field just north of town.
  const me = { ...rideFootprint(type), x: at.x, z: at.z };
  if (rides.some((v) => boxesOverlap(me, rideBox(v), LOT_GAP)))
    at = lotSpot(rides, type, 0, OVERFLOW_FIELD, [...solids, ...RV_LINEUP.map((t) => ({ x: t.x, z: t.z, halfX: 2, halfZ: 6.5 }))]);
  return { x: at.x, z: at.z, heading: 0, n: RV_CAMPSITES.length + RV_OVERFLOW.length + 1 };
}

/** The open field north of town, past the show lineup. */
const OVERFLOW_FIELD = { x: -1030, z: RV_TOWN_AREA.maxZ + 9 } as const;

/** Where the extra lot starts (rows go north from here). */
export const EXTRA_LOT = { x: -1005, z: -647 } as const;
const EXTRA_LOT_SOLIDS = [
  { x: RV_TOWN_OFFICE.x, z: RV_TOWN_OFFICE.z, halfX: RV_TOWN_OFFICE.width / 2 + 0.5, halfZ: RV_TOWN_OFFICE.depth / 2 + 0.5 },
  { x: RV_TOWN_SIGN.x, z: RV_TOWN_SIGN.z, halfX: 2, halfZ: 1.5 },
  ...RV_TENT_SHOW.map((t) => ({ x: t.x, z: t.z, halfX: 2.5, halfZ: 2.5 })),
  // The show lineup (noses south, the longest is a 12 m Class A).
  ...RV_LINEUP.map((t) => ({ x: t.x, z: t.z, halfX: 2, halfZ: 6.5 })),
  // Everything past the edge of town (trees and trails) is off limits too.
  ...(() => {
    const A = RV_TOWN_AREA,
      far = 200;
    const midX = (A.minX + A.maxX) / 2,
      midZ = (A.minZ + A.maxZ) / 2;
    return [
      { x: A.maxX + far, z: midZ, halfX: far, halfZ: far * 2 },
      { x: A.minX - far, z: midZ, halfX: far, halfZ: far * 2 },
      { x: midX, z: A.maxZ + far, halfX: far * 2, halfZ: far },
      { x: midX, z: A.minZ - far, halfX: far * 2, halfZ: far },
    ];
  })(),
];

const offerFor = (offerId: string) => STORE_CATALOGS.rvTown.find((o) => o.id === offerId);

/** Put the new ride (the one the purchase added) on its campsite. */
function parkNew(before: AdventureProgress, after: AdventureProgress, spot: RvSpot): FleetVehicle | null {
  const id = Object.keys(after.fleet).find((k) => !before.fleet[k]);
  if (!id) return null;
  const v = after.fleet[id];
  v.position = { x: spot.x, y: heightAt(spot.x, spot.z), z: spot.z };
  v.heading = spot.heading;
  v.parked = true;
  return v;
}

/** Buy it to keep: it parks in a free campsite. */
export function buyAtRvTown(p: EconomyProgress, offerId: string): TransactionResult {
  const offer = offerFor(offerId);
  if (!offer) return { ok: false, message: "RV Town doesn't sell that." };
  const spot = freeCampsite(p.adventure.fleet, offer.key);
  const result = buyOffer(p, offerId, { x: spot.x, y: heightAt(spot.x, spot.z), z: spot.z });
  if (!result.ok) return result;
  parkNew(p.adventure, result.patch.adventure, spot);
  return { ...result, message: `${result.message} It is parked at campsite ${spot.n}.` };
}

/** Rent it for some days: it parks in a free campsite and goes back when the days run out. */
export function rentAtRvTown(p: EconomyProgress, offerId: string, days: number, today: number): TransactionResult {
  const offer = offerFor(offerId);
  if (!offer) return { ok: false, message: "RV Town doesn't rent that." };
  const nights = Math.max(1, Math.min(30, Math.floor(days)));
  const total = rentTotal(offer.price, nights);
  if (!(p.money >= total))
    return { ok: false, message: `You need $${total.toLocaleString("en-US")} to rent the ${offer.label}.` };
  const spot = freeCampsite(p.adventure.fleet, offer.key);
  // The till rings up the full price, so ring it up against enough money and
  // then charge only the rent.
  const result = buyOffer({ ...p, money: offer.price }, offerId, { x: spot.x, y: heightAt(spot.x, spot.z), z: spot.z });
  if (!result.ok) return result;
  const v = parkNew(p.adventure, result.patch.adventure, spot);
  if (!v) return { ok: false, message: "RV Town couldn't find that one." };
  v.rentalUntilDay = rentalEndDay(today, nights);
  // A rental is not yours to sell.
  v.purchasePrice = 0;
  return {
    ok: true,
    patch: { ...result.patch, money: Math.round((p.money - total) * 100) / 100, totalEarned: p.totalEarned },
    message: `Rented the ${offer.label} for ${nights} day${nights === 1 ? "" : "s"}! It is at campsite ${spot.n}. Bring it back by morning on day ${v.rentalUntilDay}.`,
  };
}

/** The price card a rental's ride would show (for extending). */
export function rentalPrice(type: string): number {
  const offer = STORE_CATALOGS.rvTown.find((o) => (o.rideType ?? o.key) === type);
  return rentPerDay(offer?.price ?? 0);
}

/** Add days to a rental you already have. */
export function extendRental(p: EconomyProgress, vehicleId: string, days: number): TransactionResult {
  const v = p.adventure.fleet[vehicleId];
  if (!v?.rentalUntilDay) return { ok: false, message: "That isn't a rental." };
  const more = Math.max(1, Math.min(30, Math.floor(days)));
  const cost = rentalPrice(v.type) * more;
  if (!(p.money >= cost)) return { ok: false, message: `You need $${cost.toLocaleString("en-US")} to keep it longer.` };
  const adventure = structuredClone(p.adventure);
  adventure.fleet[vehicleId].rentalUntilDay = v.rentalUntilDay + more;
  return finish(p, adventure, -cost, `Extended! Keep it until morning on day ${v.rentalUntilDay + more}.`);
}

/** Rentals that have run out right now. */
export function dueRentals(a: AdventureProgress, day: number, clock: number): FleetVehicle[] {
  return Object.values(a.fleet).filter((v) => v.rentalUntilDay !== undefined && rentalOver(v.rentalUntilDay, day, clock));
}
/** Rentals that end tomorrow morning (the evening reminder). */
export function rentalsEndingSoon(a: AdventureProgress, day: number, clock: number): FleetVehicle[] {
  return Object.values(a.fleet).filter((v) => v.rentalUntilDay !== undefined && rentalEndsTomorrow(v.rentalUntilDay, day, clock));
}

/**
 * Send a rental back to RV Town: out of the fleet, off any hitch and out of
 * every garage. Whatever rode on it (cargo) is set down where it was.
 */
export function returnRental(a: AdventureProgress, vehicleId: string): AdventureProgress {
  const v = a.fleet[vehicleId];
  if (!v) return a;
  const removed = removeSunkVehicle(a, vehicleId);
  // Off any trailer it was loaded on, too (else that trailer can't unload).
  const next = {
    ...removed,
    fleet: Object.fromEntries(
      Object.entries(removed.fleet).map(([id, o]) => [id, o.cargo.includes(vehicleId) ? { ...o, cargo: o.cargo.filter((c) => c !== vehicleId) } : o]),
    ),
  };
  if (!v.cargo.length) return next;
  const fleet = { ...next.fleet };
  v.cargo.forEach((id, i) => {
    const c = fleet[id];
    if (c) fleet[id] = { ...c, parked: true, position: { ...v.position, x: v.position.x + 4 + i * 3 } };
  });
  return { ...next, fleet };
}

/**
 * How a due rental goes back, safely: if you are driving it you are set down
 * on foot beside it first ("exit-first", and it goes on the next check); if
 * you are inside its room you are put outside as it goes ("leave-room");
 * otherwise it simply goes ("remove").
 */
export function planRentalReturn(
  vehicleId: string,
  ctx: { drivingId: string | null; interiorId: string | null },
): "exit-first" | "leave-room" | "remove" {
  if (ctx.drivingId === vehicleId) return "exit-first";
  if (ctx.interiorId === vehicleId) return "leave-room";
  return "remove";
}

export const RENTAL_HINTS = {
  gone: "⏰ Your rental RV went back to RV Town!",
  soon: "⏰ Your RV rental ends tomorrow morning. Extend it at RV Town!",
} as const;
