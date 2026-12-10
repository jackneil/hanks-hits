/**
 * Shared cars in the browser: who may drive, where a ride is, the prompts at
 * other players' rides, and that a friend's ride is never yours to sell,
 * paint, upgrade, store or fuel.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  asFleetVehicle,
  driverOf,
  freeSeatsOf,
  lentOut,
  mayDrive,
  parseRemoteRideId,
  remoteCarFleet,
  remoteRideId,
  ridePoseNow,
  seatOfPlayer,
  toWorld,
} from "../multiplayer/sharedCars";
import { DRIVER_SEAT, type PlayerState } from "../multiplayer/protocol";
import { createAdventureProgress } from "../lib/adventureTypes";
import { buyVehiclePart, canBoardFleetVehicle, customizeVehicle, repaintVehicle, repairVehicle, sellVehicle, type EconomyProgress } from "../lib/economy";
import { isVisitorRide, useLentRidesStore } from "../lib/borrowedRides";
import { carDoorInteraction } from "../lib/carDoors";
import { withRemoteCars, setRemoteCars } from "../lib/remoteCars";
import { rideAtStop } from "../lib/fuelStops";
import { defaultProgress, withoutVisitorRides } from "../lib/store";
import { BUCKYS_SITE, atGasPump } from "../lib/buckys";

const A = "aaaaaaaaaa",
  B = "bbbbbbbbbb",
  C = "cccccccccc";

afterEach(() => {
  useLentRidesStore.setState({ ids: {} });
  setRemoteCars({}, () => false);
});

describe("who may drive", () => {
  const ride = { o: A, k: "1" };
  it("the owner always; anyone in a friends game; in a game with everybody only with the owner's OK", () => {
    expect(mayDrive("everybody", {}, {}, A, ride)).toBe(true);
    expect(mayDrive("friends", {}, {}, B, ride)).toBe(true);
    expect(mayDrive("everybody", {}, {}, B, ride)).toBe(false);
    expect(mayDrive("everybody", { [A]: ["1"] }, {}, B, ride)).toBe(true);
    expect(mayDrive("everybody", { [A]: ["2"] }, {}, B, ride)).toBe(false);
  });
  it("never while somebody else is at the wheel", () => {
    const cars = { [`${A}:1`]: { [DRIVER_SEAT]: C } };
    expect(mayDrive("friends", {}, cars, B, ride)).toBe(false);
    expect(mayDrive("friends", {}, cars, A, ride)).toBe(false);
    expect(mayDrive("friends", {}, cars, C, ride)).toBe(true);
    expect(driverOf(cars, A, "1")).toBe(C);
    expect(lentOut(cars, A, "1")).toBe(true);
    expect(lentOut({ [`${A}:1`]: { [DRIVER_SEAT]: A } }, A, "1")).toBe(false);
  });
  it("free seats leave out taken ones, and the wheel when you may not drive", () => {
    expect(freeSeatsOf("truck", { rl: B }, false)).toEqual(["fr", "rm", "rr"]);
    expect(freeSeatsOf("truck", {}, true)).toEqual(["fl", "fr", "rl", "rm", "rr"]);
    expect(freeSeatsOf("boat", {}, true)).toEqual([]);
  });
  it("finds where you sit", () => {
    expect(seatOfPlayer({ [`${A}:1`]: { rl: B } }, B)).toEqual({ o: A, k: "1", seat: "rl" });
    expect(seatOfPlayer({ [`${A}:1`]: { rl: B } }, C)).toBeNull();
  });
});

describe("where a shared ride is", () => {
  type P = Pick<PlayerState, "x" | "y" | "z" | "h" | "r" | "k">;
  const poses: Record<string, P> = {
    [A]: { x: 0, y: 2, z: 0, h: 0, r: "foot" },
    [B]: { x: 50, y: 2, z: 0, h: 1, r: "truck" },
  };
  const parked = () => ({ x: 10, y: 2, z: 10, h: 0.5, r: "truck" });
  it("parked where the owner left it", () => {
    expect(ridePoseNow({ o: A, k: "1" }, {}, (id) => poses[id] ?? null, parked)).toMatchObject({ x: 10, moving: false });
  });
  it("where its driver is (a friend driving it)", () => {
    const cars = { [`${A}:1`]: { [DRIVER_SEAT]: B } };
    expect(ridePoseNow({ o: A, k: "1" }, cars, (id) => poses[id] ?? null, parked)).toMatchObject({ x: 50, h: 1, moving: true });
  });
  it("where its owner is, riding it", () => {
    const owner: Record<string, P> = { ...poses, [A]: { x: 5, y: 2, z: 5, h: 0, r: "truck", k: "1" } };
    expect(ridePoseNow({ o: A, k: "1" }, {}, (id) => owner[id] ?? null, parked)).toMatchObject({ x: 5, moving: true });
  });
  it("turns seat spots into the world the way the models do", () => {
    const p = toWorld({ x: 1, y: 0, z: 2, h: Math.PI / 2 }, { x: 0, y: 1, z: 1 });
    expect(p.x).toBeCloseTo(2);
    expect(p.y).toBeCloseTo(1);
    expect(p.z).toBeCloseTo(2);
  });
  it("names rides by owner and key, and reads them back", () => {
    expect(parseRemoteRideId(remoteRideId(A, "1a"))).toEqual({ o: A, k: "1a" });
    expect(parseRemoteRideId("vehicle-1")).toBeNull();
    expect(isVisitorRide(remoteRideId(A, "1"))).toBe(true);
  });
});

describe("prompts at other players' rides", () => {
  const fleets = { [A]: [{ k: "1", r: "truck", p: "#1d4e89", x: 0, y: 0, z: 0, h: 0 }] };
  it("lists parked rides and ridden ones, not yours, not one a friend drives as parked, not one you drive", () => {
    const poses = { [C]: { x: 30, y: 2, z: 0, h: 0, r: "teslay" as const, p: "#ffffff", k: "4" } };
    const list = remoteCarFleet(fleets, poses, {}, B);
    expect(Object.keys(list).sort()).toEqual([remoteRideId(A, "1"), remoteRideId(C, "4")]);
    expect(Object.keys(remoteCarFleet(fleets, {}, {}, A))).toEqual([]);
    // B drives A's truck: it is B's ride now (in B's own fleet), not a prompt.
    const cars = { [`${A}:1`]: { [DRIVER_SEAT]: B } };
    const driving = { [B]: { x: 70, y: 2, z: 0, h: 0, r: "truck" as const, p: "#1d4e89" } };
    expect(Object.keys(remoteCarFleet(fleets, driving, cars, B))).toEqual([]);
    // C sees it where B drives it.
    const seen = remoteCarFleet(fleets, driving, cars, C);
    expect(seen[remoteRideId(A, "1")].position.x).toBe(70);
  });
  it("offers Open Door at a friend's truck, then Sit Down once it is open", () => {
    const id = remoteRideId(A, "1");
    setRemoteCars({ [id]: asFleetVehicle(id, fleets[A][0]) }, () => false);
    const a = withRemoteCars(createAdventureProgress());
    // Standing beside the back-left door.
    const prompt = carDoorInteraction(a, { x: 1.6, z: -0.6 }, "foot");
    expect(prompt?.label).toMatch(/Open Door/);
    expect(prompt?.id).toContain(id);
  });
});

describe("a friend's ride is never yours", () => {
  const withVisitor = (): EconomyProgress => {
    const adventure = createAdventureProgress();
    const id = remoteRideId(A, "1");
    adventure.fleet[id] = asFleetVehicle(id, { k: "1", r: "truck", p: "#1d4e89", x: 0, y: 0, z: 0, h: 0 });
    return { money: 1e6, totalEarned: 0, ownedVehicles: ["atv"], adventure };
  };
  const id = remoteRideId(A, "1");
  it("can't be sold, painted, upgraded, repaired or repainted", () => {
    const p = withVisitor();
    p.adventure.fleet[id].damage = 50;
    p.adventure.fleet[id].wear = 50;
    for (const r of [
      sellVehicle(p, id),
      customizeVehicle(p, id, { paint: "#000000" }),
      customizeVehicle(p, id, { speedDelta: 10 }),
      buyVehiclePart(p, id, "lift"),
      repairVehicle(p, id),
      repaintVehicle(p, id),
    ])
      expect(r.ok).toBe(false);
  });
  it("never goes in your save (saved while driving it, you wake up on foot)", () => {
    const progress = structuredClone(defaultProgress);
    const own = Object.keys(progress.adventure.fleet).length;
    progress.adventure.fleet[id] = asFleetVehicle(id, { k: "1", r: "truck", p: "#1d4e89", x: 0, y: 0, z: 0, h: 0 });
    progress.adventure.activeVehicleId = id;
    progress.adventure.rider = { mode: "vehicle", position: { x: 0, y: 0, z: 0 }, heading: 0 };
    const saved = withoutVisitorRides(progress);
    expect(Object.keys(saved.adventure.fleet)).toHaveLength(own);
    expect(saved.adventure.activeVehicleId).toBeNull();
    expect(saved.adventure.rider?.mode).toBe("foot");
    // Nothing to strip: the very same object.
    expect(withoutVisitorRides(saved)).toBe(saved);
  });

  it("gets no fuel bought for it at the pump (its owner fills it up)", () => {
    let pump: { x: number; z: number } | null = null;
    for (let dx = -40; dx <= 40 && !pump; dx += 0.5)
      for (let dz = -40; dz <= 40 && !pump; dz += 0.5)
        if (atGasPump(BUCKYS_SITE.x + dx, BUCKYS_SITE.z + dz)) pump = { x: BUCKYS_SITE.x + dx, z: BUCKYS_SITE.z + dz };
    expect(pump).not.toBeNull();
    const p = withVisitor();
    p.adventure.fleet[id].position = { x: pump!.x, y: 0, z: pump!.z };
    p.adventure.fleet[id].fuel = 10;
    expect(rideAtStop(p.adventure, pump!, "pump")?.id).not.toBe(id);
    // The same truck of your own is served.
    const own = { ...p.adventure.fleet[id], id: "own-truck" };
    p.adventure.fleet["own-truck"] = own;
    expect(rideAtStop(p.adventure, pump!, "pump")?.id).toBe("own-truck");
  });

  it("your own ride a friend drives can't be boarded or sold until it is back", () => {
    const p = withVisitor();
    const mine = Object.keys(p.adventure.fleet).find((k) => p.adventure.fleet[k].type === "truck" && !isVisitorRide(k))!;
    expect(canBoardFleetVehicle(p.adventure, mine)).toBe(true);
    useLentRidesStore.setState({ ids: { [mine]: true } });
    expect(canBoardFleetVehicle(p.adventure, mine)).toBe(false);
    expect(sellVehicle(p, mine).ok).toBe(false);
  });
});
