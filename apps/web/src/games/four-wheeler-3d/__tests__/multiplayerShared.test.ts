import { afterEach, describe, expect, it } from "vitest";
import { createAdventureProgress, type AdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import { aircraftParkingSpot, buyOffer, waterDeliveryPosition, type EconomyProgress, type TransactionResult } from "../lib/economy";
import { displayPickupSpot } from "../lib/storeDisplays";
import { boxesOverlap, rideBox, rideFootprint, setRemoteOccupied, type Box } from "../lib/deliveryLot";
import { freeCampsite } from "../lib/rvTown";
import { garageSlot } from "../lib/armyEconomy";
import { OFFERS, isTrailer } from "../lib/catalog";
import {
  KNOWN_FLEET_TYPES,
  fleetIdForKey,
  pushOut,
  remoteVisual,
  resetFleetKeys,
  riderPlacement,
  sharedFleet,
  shouldCollide,
} from "../multiplayer/fleetShare";
import { LIMITS, RIDE_TYPES, parseClientMessage } from "../multiplayer/protocol";

afterEach(() => setRemoteOccupied(() => []));

const fresh = (): EconomyProgress => ({ money: 1e9, totalEarned: 0, ownedVehicles: ["atv"], adventure: createAdventureProgress() });
function apply(p: EconomyProgress, r: TransactionResult): EconomyProgress {
  expect(r.ok, r.message).toBe(true);
  if (!r.ok) throw new Error(r.message);
  return { ...p, ...r.patch };
}
function buy(p: EconomyProgress, store: string, offer: string): { p: EconomyProgress; ride: FleetVehicle } {
  const before = new Set(Object.keys(p.adventure.fleet));
  const next = apply(p, buyOffer(p, `${store}:${offer}`, displayPickupSpot(store)!));
  const id = Object.keys(next.adventure.fleet).find((k) => !before.has(k) && !isTrailer(next.adventure.fleet[k].type))!;
  return { p: next, ride: next.adventure.fleet[id] };
}
/** What the other player's game sees of this player's new ride (multiplayer). */
const asRemote = (v: FleetVehicle): Box => rideBox(v);

describe("bought rides are never stacked on another player's", () => {
  it("single player: several bought in a row each get their own spot", () => {
    let p = fresh();
    const rides: FleetVehicle[] = [];
    for (const offer of ["teslay", "teslay", "cybertruck", "truck"]) {
      const r = buy(p, "dealership", offer);
      p = r.p;
      rides.push(r.ride);
    }
    for (let i = 0; i < rides.length; i++)
      for (let j = i + 1; j < rides.length; j++) expect(boxesOverlap(rideBox(rides[i]), rideBox(rides[j]))).toBe(false);
  });

  it("two players buying the same car at the same dealer get it side by side", () => {
    const a = buy(fresh(), "dealership", "teslay");
    // Player B's game knows player A's new car (shared parked fleet).
    setRemoteOccupied(() => [asRemote(a.ride)]);
    const b = buy(fresh(), "dealership", "teslay");
    expect(boxesOverlap(rideBox(a.ride), rideBox(b.ride))).toBe(false);
    // Without knowing about A, B's car would have landed exactly on it.
    setRemoteOccupied(() => []);
    const blind = buy(fresh(), "dealership", "teslay");
    expect(boxesOverlap(rideBox(a.ride), rideBox(blind.ride))).toBe(true);
  });

  it("never parks a new ride on another player standing on the lot", () => {
    const blind = buy(fresh(), "dealership", "teslay").ride;
    const person: Box = { x: blind.position.x, z: blind.position.z, halfX: 0.4, halfZ: 0.4 };
    setRemoteOccupied(() => [person]);
    const ride = buy(fresh(), "dealership", "teslay").ride;
    expect(boxesOverlap(rideBox(ride), person)).toBe(false);
  });

  it("the airport pad, the Marina slip, RV Town and the army garage skip other players' rides too", () => {
    const a: AdventureProgress = createAdventureProgress();
    const pad = aircraftParkingSpot(a, "plane");
    setRemoteOccupied(() => [{ x: pad.x, z: pad.z, halfX: 6, halfZ: 6 }]);
    expect(aircraftParkingSpot(a, "plane")).not.toEqual(pad);
    setRemoteOccupied(() => []);
    const slip = waterDeliveryPosition({ x: 0, y: 0, z: 0 }, a, "boat");
    setRemoteOccupied(() => [{ x: slip.x, z: slip.z, halfX: 2, halfZ: 4 }]);
    const slip2 = waterDeliveryPosition({ x: 0, y: 0, z: 0 }, a, "boat");
    expect([slip2.x, slip2.z]).not.toEqual([slip.x, slip.z]);
    setRemoteOccupied(() => []);
    const site = freeCampsite(a.fleet, "classa");
    setRemoteOccupied(() => [{ x: site.x, z: site.z, halfX: 2, halfZ: 6 }]);
    expect(freeCampsite(a.fleet, "classa")).not.toEqual(site);
    setRemoteOccupied(() => []);
    const room = garageSlot(a, "army-tank");
    setRemoteOccupied(() => [{ x: room.x, z: room.z, halfX: 2, halfZ: 4 }]);
    expect(garageSlot(a, "army-tank")).not.toEqual(room);
  });
});

describe("the parked rides you share", () => {
  const ride = (id: string, type: string, x: number, z: number, extra: Partial<FleetVehicle> = {}): FleetVehicle =>
    ({ ...createAdventureProgress().fleet[Object.keys(createAdventureProgress().fleet)[0]], id, type, position: { x, y: 2, z }, heading: 0.5, paint: "#112233", cargo: [], hitch: null, ...extra }) as FleetVehicle;

  it("shares parked rides near you, nearest first, never the one you are on or one loaded on a trailer", () => {
    resetFleetKeys();
    const a = {
      activeVehicleId: "mine",
      fleet: {
        mine: ride("mine", "truck", 0, 0, { hitch: "tow" }),
        tow: ride("tow", "trailer", 0, -6, { cargo: ["quad"] }),
        quad: ride("quad", "atv", 0, -6),
        near: ride("near", "teslay", 10, 0, { model: "deere-8r" }),
        far: ride("far", "tesla", 900, 0),
      },
    } as unknown as AdventureProgress;
    const live = (id: string) => (id === "tow" ? { position: { x: 1, y: 2, z: -7 }, heading: 0.1 } : undefined);
    const f = sharedFleet(a, { x: 0, z: 0 }, true, live);
    expect(f.map((e) => e.r)).toEqual(["trailer", "teslay"]);
    expect(f[0]).toMatchObject({ t: 1, x: 1, z: -7, h: 0.1 });
    expect(f[1]).toMatchObject({ m: "deere-8r", p: "#112233" });
    // Short keys only; your fleet ids never leave this device.
    expect(JSON.stringify(f)).not.toMatch(/near|mine|tow"/);
    expect(fleetIdForKey(f[1].k)).toBe("near");
    // On foot, the truck is parked and shared too.
    expect(sharedFleet(a, { x: 0, z: 0 }, false).map((e) => e.r)).toContain("truck");
    // And every message fits the protocol.
    expect(parseClientMessage(JSON.stringify({ t: "f", f }))).not.toBeNull();
  });

  it("shares at most the protocol's limit", () => {
    const fleet: Record<string, FleetVehicle> = {};
    for (let i = 0; i < 20; i++) fleet[`r${i}`] = ride(`r${i}`, "atv", i * 3, 0);
    const f = sharedFleet({ fleet, activeVehicleId: null } as unknown as AdventureProgress, { x: 0, z: 0 }, false);
    expect(f).toHaveLength(LIMITS.fleetShared);
    expect(JSON.stringify({ t: "f", f }).length).toBeLessThan(LIMITS.maxPayload);
  });
});

describe("you always see each other", () => {
  it("draws every ride, trailer, implement and camper the game has with its real model", () => {
    const types = new Set<string>([...RIDE_TYPES.filter((t) => t !== "foot"), ...KNOWN_FLEET_TYPES]);
    for (const o of OFFERS) if (["vehicle", "trailer", "plow"].includes(o.kind)) types.add(o.rideType ?? o.key);
    for (const t of types) expect(remoteVisual(t), t).not.toBe("box");
  });

  it("an unknown ride (a newer version's) is a plain box, never invisible", () => {
    expect(remoteVisual("hovercraft-9000")).toBe("box");
  });

  it("puts the person on or in every ride", () => {
    const seats = new Set(["truck", "tesla", "teslay", "cybertruck", "lambo", "muscle", "semi", "firetruck", "rv", "classa", "classb", "tractor", "combine"]);
    for (const t of RIDE_TYPES) {
      if (t === "foot") continue;
      const place = riderPlacement(t, [1, 1, 2], (x) => seats.has(x));
      if (place.kind !== "built-in") expect(place.at.every(Number.isFinite), t).toBe(true);
    }
    expect(riderPlacement("atv", [1, 1, 1], () => false).kind).toBe("built-in");
    expect(riderPlacement("plane", [3, 1, 5], () => false)).toMatchObject({ kind: "sit" });
    expect(riderPlacement("pontoon", [2, 1, 5], () => false)).toMatchObject({ kind: "stand" });
    expect(riderPlacement("army-tank", [2, 1.4, 4], () => false)).toMatchObject({ kind: "stand" });
  });
});

describe("solid, always", () => {
  it("eases you out of a body you start inside, along the shortest way", () => {
    expect(pushOut({ x: 0, z: 0, halfX: 1, halfZ: 2 }, { x: 1.5, z: 0, halfX: 1, halfZ: 2 })).toEqual({ x: -0.5, z: 0 });
    expect(pushOut({ x: 0, z: 0, halfX: 2, halfZ: 1 }, { x: 0, z: -1.2, halfX: 2, halfZ: 1 })).toMatchObject({ x: 0, z: 0.8 });
    expect(pushOut({ x: 0, z: 0, halfX: 1, halfZ: 1 }, { x: 3, z: 0, halfX: 1, halfZ: 1 })).toBeNull();
  });

  it("ground and ground collide, air and air collide, a flying aircraft passes over the ground", () => {
    expect(shouldCollide(false, false)).toBe(true);
    expect(shouldCollide(true, true)).toBe(true);
    expect(shouldCollide(true, false)).toBe(false);
    expect(shouldCollide(false, true)).toBe(false);
  });

  it("knows the footprint of every shared type, so pushes and parking use real sizes", () => {
    for (const t of KNOWN_FLEET_TYPES) {
      const f = rideFootprint(t);
      expect(f.halfX > 0 && f.halfZ > 0, t).toBe(true);
    }
  });
});
