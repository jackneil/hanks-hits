import { describe, expect, it } from "vitest";
import { createAdventureProgress } from "../lib/adventureTypes";
import { OFFERS } from "../lib/catalog";
import {
  advanceDelivery,
  advanceHelper,
  buyLand,
  buyOffer,
  canBoardFleetVehicle,
  constructBuilding,
  customizeVehicle,
  orderDelivery,
  requestHelper,
  unlockStarterAircraft,
  STARTER_AIRCRAFT_PRICES,
  sellMilk,
  sellVehicle,
  upgradeLand,
  waterDeliveryPosition,
  type EconomyProgress,
  type TransactionResult,
} from "../lib/economy";
import { LAKE, LANDMARKS, RUNWAY } from "../lib/landmarks";
import { MAX_FLEET_VEHICLES } from "../lib/adventureSchema";
import { AIRCRAFT_PADS, HELIPAD_RADIUS } from "../lib/airport";

const here = { x: -430, y: 2, z: -30 };
const fresh = (money = 20000): EconomyProgress => ({
  money,
  totalEarned: 0,
  ownedVehicles: ["atv"],
  adventure: createAdventureProgress(),
});
function apply(p: EconomyProgress, result: TransactionResult): EconomyProgress {
  expect(result.ok, result.message).toBe(true);
  if (!result.ok) throw new Error(result.message);
  return { ...p, ...result.patch };
}

describe("atomic commerce", () => {
  it("does not spend or grant below the offer price", () => {
    const p = fresh(19999),
      before = structuredClone(p);
    expect(buyOffer(p, "dealership:truck", here).ok).toBe(false);
    expect(p).toEqual(before);
  });
  it("creates unique instances for repeat buys and keeps zero-balance purchases valid", () => {
    let p = fresh(40000);
    p = apply(p, buyOffer(p, "dealership:truck", here));
    p = apply(p, buyOffer(p, "dealership:truck", here));
    expect(p.money).toBe(0);
    expect(p.adventure.fleet["vehicle-1"].type).toBe("truck");
    expect(p.adventure.fleet["vehicle-2"].type).toBe("truck");
    expect(p.adventure.fleet["vehicle-1"].position).not.toBe(
      p.adventure.fleet["vehicle-2"].position,
    );
    expect(p.ownedVehicles.filter((v) => v === "truck")).toHaveLength(1);
  });
  it("can grant every catalog offer without mutating the input", () => {
    for (const offer of OFFERS) {
      const p = fresh(10000000),
        before = structuredClone(p);
      const next = apply(p, buyOffer(p, offer.id, here));
      expect(next.money).toBe(p.money - offer.price);
      expect(next.adventure).not.toEqual(p.adventure);
      expect(p).toEqual(before);
    }
    // The FS25 farm store has 140+ offers: room for a busy machine.
  }, 30000);
  it("rejects unknown offers and invalid placement without spending", () => {
    expect(buyOffer(fresh(), "dealership:made-up", here).ok).toBe(false);
    expect(buyOffer(fresh(), "dealership:atv", { ...here, x: NaN }).ok).toBe(
      false,
    );
  });
  it("puts physical-shop boats on a trailer and prevents boarding the cargo", () => {
    let p = fresh();
    p = apply(p, buyOffer(p, "boatDealer:boat", here));
    expect(p.adventure.fleet["vehicle-2"].cargo).toEqual(["vehicle-1"]);
    expect(p.adventure.fleet["vehicle-1"].parked).toBe(false);
    expect(canBoardFleetVehicle(p.adventure, "vehicle-1")).toBe(false);
    expect(canBoardFleetVehicle(p.adventure, "starter-atv")).toBe(true);
  });
  it("unlocks starter aircraft with the package and rejects buying the unlock twice", () => {
    let p = fresh(1_000_000);
    expect(canBoardFleetVehicle(p.adventure, "starter-plane")).toBe(false);
    p = apply(p, buyOffer(p, "anyStore:aircraft", here));
    expect(canBoardFleetVehicle(p.adventure, "starter-plane")).toBe(true);
    expect(buyOffer(p, "anyStore:aircraft", here).ok).toBe(false);
  });
  it("prices the Aircraft Package at $1,000,000", () => {
    const pack = OFFERS.find((o) => o.id === "anyStore:aircraft")!;
    expect(pack.price).toBe(1_000_000);
    expect(buyOffer(fresh(999_999), "anyStore:aircraft", here).ok).toBe(false);
  });
  it("gives a new player every plane, jet and helicopter, parked apart at the airport", () => {
    let p = fresh(1_000_000);
    const before = Object.keys(p.adventure.fleet).length;
    p = apply(p, buyOffer(p, "anyStore:aircraft", here));
    expect(p.money).toBe(0);
    const air = Object.values(p.adventure.fleet).filter((v) =>
      ["plane", "biplane", "jet", "heli", "chopper"].includes(v.type),
    );
    expect(air.map((v) => v.type).sort()).toEqual(
      ["biplane", "chopper", "heli", "jet", "plane"],
    );
    expect(Object.keys(p.adventure.fleet).length).toBe(before + 3);
    expect(Object.values(p.adventure.fleet).some((v) => v.type === "rocket")).toBe(false);
    for (const v of air) expect(canBoardFleetVehicle(p.adventure, v.id)).toBe(true);
    // Nobody parks on top of anybody, and they are at the airport, not the store.
    for (const a of air)
      for (const b of air)
        if (a !== b)
          expect(
            Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z),
          ).toBeGreaterThanOrEqual(8);
    const jet = air.find((v) => v.type === "jet")!;
    // The real-size G700 parks on its own apron just south of the runway.
    expect(Math.hypot(jet.position.x - RUNWAY.x, jet.position.z - RUNWAY.z)).toBeLessThan(65);
    const chopper = air.find((v) => v.type === "chopper")!;
    expect(
      Math.hypot(
        chopper.position.x - LANDMARKS.helipad.x,
        chopper.position.z - LANDMARKS.helipad.z,
      ),
    ).toBeLessThan(20);
  });
  it("sells the rest of the hangar after buying a single biplane", () => {
    let p = fresh(2_000_000);
    p = apply(p, buyOffer(p, "flyStore:biplane", here));
    // A single aircraft unlocks only itself, not the starter plane or heli.
    expect(p.adventure.aircraftOwned).toBe(false);
    const biplane = Object.values(p.adventure.fleet).find((v) => v.type === "biplane")!;
    expect(canBoardFleetVehicle(p.adventure, biplane.id)).toBe(true);
    expect(canBoardFleetVehicle(p.adventure, "starter-plane")).toBe(false);
    expect(canBoardFleetVehicle(p.adventure, "starter-heli")).toBe(false);
    p = apply(p, buyOffer(p, "anyStore:aircraft", here));
    const types = Object.values(p.adventure.fleet).map((v) => v.type);
    for (const t of ["plane", "biplane", "jet", "heli", "chopper"])
      expect(types).toContain(t);
    expect(types.filter((t) => t === "biplane")).toHaveLength(1);
  });
  it("says You already own this only once every aircraft is yours", () => {
    let p = fresh(3_000_000);
    p = apply(p, buyOffer(p, "anyStore:aircraft", here));
    const again = buyOffer(p, "anyStore:aircraft", here);
    expect(again.ok).toBe(false);
    expect(again.message).toBe("You already own this.");
    // Sell the jet: the package sells just the missing jet again.
    const jet = Object.values(p.adventure.fleet).find((v) => v.type === "jet")!;
    p = apply(p, sellVehicle(p, jet.id));
    const before = Object.keys(p.adventure.fleet).length;
    p = apply(p, buyOffer(p, "anyStore:aircraft", here));
    expect(Object.keys(p.adventure.fleet).length).toBe(before + 1);
  });
  it("says how many rides to sell when the fleet is too full", () => {
    const p = fresh(1_000_000);
    const filler = p.adventure.fleet["starter-trailer"];
    let n = Object.keys(p.adventure.fleet).length;
    while (n < MAX_FLEET_VEHICLES - 1) {
      p.adventure.fleet[`fill-${n}`] = { ...filler, id: `fill-${n}`, cargo: [] };
      n++;
    }
    const result = buyOffer(p, "anyStore:aircraft", here);
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/room for 3 aircraft/);
    expect(result.message).toMatch(/Sell 2 rides first/);
  });
  it("delivers the package to the airport, whatever the drop spot", () => {
    let p = fresh(1_000_000);
    p = apply(p, orderDelivery(p, "anyStore:aircraft"));
    expect(p.money).toBe(0);
    p = apply(p, advanceDelivery(p, 60, { x: 300, y: 0, z: 300 }));
    expect(p.adventure.delivery).toBeNull();
    const jet = Object.values(p.adventure.fleet).find((v) => v.type === "jet")!;
    // The real-size G700 parks on its own apron just south of the runway.
    expect(Math.hypot(jet.position.x - RUNWAY.x, jet.position.z - RUNWAY.z)).toBeLessThan(65);
    expect(canBoardFleetVehicle(p.adventure, "starter-plane")).toBe(true);
  });
  it("lets the phone helper fetch the package, and never twice", () => {
    let p = fresh(1_000_000);
    p = apply(p, requestHelper(p, "get me the aircraft package"));
    p = apply(p, advanceHelper(p, 10, here));
    expect(
      Object.values(p.adventure.fleet).some((v) => v.type === "chopper"),
    ).toBe(true);
    p = { ...p, money: 1_000_000 };
    expect(requestHelper(p, "aircraft").ok).toBe(false);
    // A jet ski request still means a jet ski.
    expect(requestHelper({ ...p, money: 10000 }, "jet ski").message).toMatch(
      /helper is on the way/,
    );
  });
  it("sells only the starter plane for exactly $100,000, once", () => {
    let p = fresh(150_000);
    expect(STARTER_AIRCRAFT_PRICES["starter-plane"]).toBe(100_000);
    p = apply(p, unlockStarterAircraft(p, "starter-plane"));
    expect(p.money).toBe(50_000);
    expect(canBoardFleetVehicle(p.adventure, "starter-plane")).toBe(true);
    expect(canBoardFleetVehicle(p.adventure, "starter-heli")).toBe(false);
    expect(p.adventure.aircraftOwned).toBe(false);
    // Parked on its pad, it now points down the runway.
    expect(p.adventure.fleet["starter-plane"].heading).toBeCloseTo(Math.PI / 2);
    const again = unlockStarterAircraft({ ...p, money: 500_000 }, "starter-plane");
    expect(again.ok).toBe(false);
    expect(again.message).toBe("You already own this.");
    expect(unlockStarterAircraft(fresh(99_999), "starter-plane").ok).toBe(false);
    expect(unlockStarterAircraft(fresh(500_000), "starter-atv").ok).toBe(false);
  });
  it("still sells the package for the rest after the plane alone", () => {
    let p = fresh(1_100_000);
    p = apply(p, unlockStarterAircraft(p, "starter-plane"));
    const before = Object.keys(p.adventure.fleet).length;
    p = apply(p, buyOffer(p, "anyStore:aircraft", here));
    expect(p.money).toBe(0);
    expect(Object.keys(p.adventure.fleet).length).toBe(before + 3);
    expect(canBoardFleetVehicle(p.adventure, "starter-heli")).toBe(true);
  });
  it("keeps old saves that already own aircraft fully unlocked", () => {
    const p = fresh();
    p.adventure.aircraftOwned = true;
    expect(canBoardFleetVehicle(p.adventure, "starter-plane")).toBe(true);
    expect(canBoardFleetVehicle(p.adventure, "starter-heli")).toBe(true);
    expect(unlockStarterAircraft({ ...p, money: 500_000 }, "starter-heli").ok).toBe(false);
  });
  it("parks every package aircraft on its own pad, facing the right way", () => {
    let p = fresh(1_000_000);
    p = apply(p, buyOffer(p, "anyStore:aircraft", here));
    const air = Object.values(p.adventure.fleet).filter((v) => v.type in AIRCRAFT_PADS);
    expect(air).toHaveLength(5);
    for (const v of air) {
      const pad = AIRCRAFT_PADS[v.type];
      expect(Math.hypot(v.position.x - pad.x, v.position.z - pad.z)).toBeLessThan(1);
      expect(v.heading).toBeCloseTo(pad.heading);
    }
    // No two pads (or the aircraft on them) overlap.
    const pads = Object.values(AIRCRAFT_PADS);
    for (const a of pads)
      for (const b of pads)
        if (a !== b)
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(
            HELIPAD_RADIUS * 2,
          );
  });
  it("grants usable gear state consistently", () => {
    let p = fresh();
    for (const id of [
      "huntStore:call",
      "huntStore:call",
      "huntStore:decoy",
      "standStore:ground",
    ])
      p = apply(p, buyOffer(p, id, here));
    expect(p.adventure.hunting.gruntUses).toBe(20);
    expect(p.adventure.inventory.call).toBe(2);
    expect(p.adventure.inventory.feeder).toBe(1);
    expect(p.adventure.inventory["stand-ground"]).toBe(1);
  });
});

describe("selling and customization", () => {
  it("sells an instance once, removes references and preserves other identical vehicles", () => {
    let p = fresh();
    p.adventure.fleet["starter-trailer"].cargo.push("starter-atv");
    p = apply(p, sellVehicle(p, "starter-atv"));
    expect(p.money).toBe(40000);
    expect(p.totalEarned).toBe(20000);
    expect(p.adventure.activeVehicleId).toBeNull();
    expect(p.adventure.fleet["starter-trailer"].cargo).toEqual([]);
    expect(sellVehicle(p, "starter-atv").ok).toBe(false);
    expect(
      Object.values(p.adventure.fleet).filter((v) => v.type === "truck"),
    ).toHaveLength(2);
  });
  it("detaches a sold trailer and parks its cargo instead of losing the owned boat", () => {
    let p = apply(fresh(), buyOffer(fresh(), "boatDealer:boat", here));
    p.adventure.fleet["starter-atv"].hitch = "vehicle-2";
    p = apply(p, sellVehicle(p, "vehicle-2"));
    expect(p.adventure.fleet["starter-atv"].hitch).toBeNull();
    expect(p.adventure.fleet["vehicle-1"].parked).toBe(true);
    expect(canBoardFleetVehicle(p.adventure, "vehicle-1")).toBe(true);
  });
  it("charges tuning atomically with paint and refunds only speed actually removed", () => {
    const broke = fresh(0);
    expect(
      customizeVehicle(broke, "starter-atv", {
        paint: "#ffffff",
        speedDelta: 10,
      }).ok,
    ).toBe(false);
    expect(broke.adventure.fleet["starter-atv"].paint).toBe("#e63946");
    let p = fresh();
    p = apply(
      p,
      customizeVehicle(p, "starter-atv", { paint: "#ffffff", speedDelta: 10 }),
    );
    expect(p.money).toBe(19990);
    expect(p.adventure.fleet["starter-atv"].paint).toBe("#ffffff");
    p = apply(p, customizeVehicle(p, "starter-atv", { speedDelta: -10 }));
    expect(p.money).toBe(20000);
    for (let i = 0; i < 20; i++) {
      const result = customizeVehicle(p, "starter-atv", { speedDelta: -10 });
      if (result.ok) p = apply(p, result);
    }
    expect(customizeVehicle(p, "starter-atv", { speedDelta: -10 }).ok).toBe(
      false,
    );
    expect(p.money).toBeLessThan(20100);
    expect(customizeVehicle(p, "starter-boat", { paint: "#ffffff" }).ok).toBe(
      false,
    );
  });
  it("sells only milk that exists and consumes the bucket once", () => {
    let p = fresh();
    p.adventure.bucket = {
      color: "#ff0000",
      colorName: "Red",
      fill: 0.6,
      uses: 3,
    };
    p = apply(p, sellMilk(p));
    expect(p.money).toBe(20120);
    expect(p.adventure.bucket).toBeNull();
    expect(sellMilk(p).ok).toBe(false);
  });
});

describe("serializable delivery and helper errands", () => {
  it("charges once, refuses a second order, survives serialization and grants once", () => {
    let p = apply(fresh(), orderDelivery(fresh(), "dealership:truck"));
    expect(p.money).toBe(0);
    expect(orderDelivery(p, "huntStore:bow").ok).toBe(false);
    p = JSON.parse(JSON.stringify(p));
    p = apply(p, advanceDelivery(p, 37, here));
    expect(
      Object.values(p.adventure.fleet).filter((v) => v.type === "truck"),
    ).toHaveLength(2);
    p = apply(p, advanceDelivery(p, 1, here));
    expect(
      Object.values(p.adventure.fleet).filter((v) => v.type === "truck"),
    ).toHaveLength(3);
    expect(p.money).toBe(0);
    expect(p.adventure.delivery).toBeNull();
    expect(advanceDelivery(p, 38, here).ok).toBe(false);
  });
  it("does not start an unaffordable delivery", () => {
    const p = fresh(99);
    expect(orderDelivery(p, "huntStore:bow").ok).toBe(false);
    expect(p.adventure.delivery).toBeNull();
  });
  it("delivers a boat onto water near the player or to the dock", () => {
    let p = apply(fresh(), orderDelivery(fresh(), "boatDealer:boat"));
    p = apply(p, advanceDelivery(p, 38, { x: -370, y: 0, z: 0 }));
    const boat = Object.values(p.adventure.fleet).find((v) =>
      v.id.startsWith("vehicle-"),
    )!;
    expect(boat.type).toBe("boat");
    expect(Math.hypot(boat.position.x, boat.position.z)).toBeLessThan(LAKE.r);
    expect(boat.parked).toBe(true);
    expect(waterDeliveryPosition({ x: 1000, y: 0, z: 0 })).toEqual({
      ...LANDMARKS.dockWater,
      y: 0,
    });
  });
  it("rejects empty feeder errands and bills a delayed fill by feeder count", () => {
    let p = fresh();
    expect(requestHelper(p, "fill feeders").ok).toBe(false);
    p.adventure.feeders[0].corn = 0;
    p = apply(p, requestHelper(p, "please fill my corn feeders"));
    expect(p.money).toBe(19200);
    expect(requestHelper(p, "truck").ok).toBe(false);
    p = apply(p, advanceHelper(p, 3, here));
    expect(p.adventure.feeders[0].corn).toBe(0);
    p = apply(p, advanceHelper(p, 1, here));
    expect(p.adventure.feeders.every((f) => f.corn === 18)).toBe(true);
    expect(p.adventure.helperTask).toBeNull();
  });
  it("matches the requested vehicle and handles an unaffordable errand", () => {
    expect(requestHelper(fresh(100), "get a yacht").ok).toBe(false);
    const p = apply(fresh(), requestHelper(fresh(), "get my 18-wheeler truck"));
    expect(p.adventure.helperTask?.offerId).toBe("anyStore:semi");
  });
});

describe("land purchase and construction", () => {
  it("enforces ownership, sequential slots, prices and one-time purchases", () => {
    let p = fresh();
    expect(constructBuilding(p, "plot-1", 0, "garage").ok).toBe(false);
    p = apply(p, buyLand(p, "plot-1"));
    expect(p.money).toBe(14000);
    expect(buyLand(p, "plot-1").ok).toBe(false);
    expect(constructBuilding(p, "plot-1", 1, "garage").ok).toBe(false);
    p = apply(p, constructBuilding(p, "plot-1", 0, "garage"));
    expect(constructBuilding(p, "plot-1", 0, "garage").ok).toBe(false);
    p = apply(p, constructBuilding(p, "plot-1", 1, "house-small"));
    expect(p.money).toBe(7000);
    const result = upgradeLand(p, "plot-1");
    expect(result.ok).toBe(false);
    expect(p.adventure.plots["plot-1"].sizeLevel).toBe(0);
  });
  it("mirrors the legacy land fields and stops after four upgrades", () => {
    let p = apply(fresh(200000), buyLand(fresh(200000), "plot-2"));
    for (let i = 0; i < 4; i++) p = apply(p, upgradeLand(p, "plot-2"));
    expect(p.adventure.plots["plot-2"].sizeLevel).toBe(4);
    expect(upgradeLand(p, "plot-2").ok).toBe(false);
    const result = constructBuilding(p, "plot-2", 0, "house-huge");
    expect(result.ok && result.patch.land["plot-2"]).toEqual({
      size: 4,
      slots: ["house-huge"],
    });
  });
});
