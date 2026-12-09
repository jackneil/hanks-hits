/**
 * Hank: "In the jet, none of the planes and army cars have a gas gauge thing
 * that says, 'You have 100% gas, you have 90% gas, you have 5% gas.' Make them
 * have the gas thing. Make it work like all of the others."
 *
 * Every aircraft and every army ride (not the turrets, they never move) runs
 * on the same tank as the cars: the same gauge, the same burn, the same
 * $200 fill-up. Aircraft and army rides also fill up at the airport, the
 * army base and the Marina (for the patrol boat). An empty aircraft never
 * falls: it glides down and lands itself.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { AIR_VEHICLES } from "../lib/catalog";
import { MILITARY } from "../lib/armyCatalog";
import { ARMY_BASE } from "../lib/armyBase";
import { RUNWAY, LANDMARKS } from "../lib/landmarks";
import { MARINA } from "../lib/marina";
import {
  airborneBurn,
  drainRate,
  emptyFlight,
  fliesType,
  fuelBlocker,
  fuelKindFor,
  lowFuelHint,
  emptyFuelHint,
  LOW_FUEL_WARNING,
  EMPTY_CRAWL_MS,
  GLIDE_SHARE,
} from "../lib/fuel";
import {
  fuelTick,
  liveFuelLevel,
  startFuel,
  stopFuel,
  useFuelGauge,
} from "../lib/fuelSession";
import {
  atFuelDepot,
  depotFuelOffer,
  fuelInteraction,
  fuelStopAt,
  nearestFuelDepot,
} from "../lib/fuelStops";
import { createTransportState, stepTransport, transportTuning } from "../lib/transport";
import "../lib/armyDrive";
import { NEUTRAL } from "../lib/controls";
import { createAdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { startFill } from "../components/Buckys";

/** Every ride Hank means: aircraft, army aircraft, army ground rides, the patrol boat. */
const AIR_AND_ARMY = [
  ...AIR_VEHICLES,
  ...MILITARY.filter((m) => m.cls !== "turret").map((m) => m.type),
];

function addRide(type: string, at: { x: number; z: number }, fuel?: number): FleetVehicle {
  const a = useFourWheeler3dStore.getState().progress.adventure;
  const base = a.fleet[a.activeVehicleId!];
  const ride: FleetVehicle = {
    ...base,
    id: `test-${type}`,
    type,
    position: { x: at.x, y: 0, z: at.z },
    parked: true,
    ...(fuel === undefined ? {} : { fuel }),
  };
  useFourWheeler3dStore.getState().updateProgress((p) => ({
    ...p,
    adventure: { ...p.adventure, fleet: { ...p.adventure.fleet, [ride.id]: ride } },
  }));
  return ride;
}

beforeEach(() => {
  stopFuel();
  useFourWheeler3dStore.setState({
    progress: { ...structuredClone(defaultProgress), adventure: createAdventureProgress(), money: 5000 },
    hasStarted: true,
    isPaused: false,
    mode: "foot",
  });
});

describe("a gas tank in every plane, helicopter, jet and army ride", () => {
  it.each(AIR_AND_ARMY)("%s runs on gas", (type) => {
    expect(fuelKindFor(type)).toBe("gas");
  });

  it("leaves the turrets and the mortar out: they never drive anywhere", () => {
    for (const m of MILITARY.filter((x) => x.cls === "turret"))
      expect(fuelKindFor(m.type)).toBe("none");
  });

  it("knows which rides fly", () => {
    for (const t of AIR_VEHICLES) expect(fliesType(t)).toBe(true);
    expect(fliesType("army-fighterjet")).toBe(true);
    expect(fliesType("army-attackheli")).toBe(true);
    expect(fliesType("army-drone")).toBe(true);
    expect(fliesType("army-tank")).toBe(false);
    expect(fliesType("army-patrolboat")).toBe(false);
    expect(fliesType("truck")).toBe(false);
  });

  it.each(AIR_AND_ARMY)("%s shows the gauge with its saved percent when you climb in", (type) => {
    const ride = addRide(type, { x: 0, z: 0 }, 90);
    startFuel(ride.id, type);
    expect(useFuelGauge.getState()).toMatchObject({ kind: "gas", level: 90 });
    stopFuel();
    expect(useFuelGauge.getState().kind).toBe("none");
  });

  it("reads an old save (no fuel number) as a full tank", () => {
    const ride = addRide("jet", { x: 0, z: 0 });
    startFuel(ride.id, "jet");
    expect(useFuelGauge.getState().level).toBe(100);
  });
});

describe("burning gas in the air", () => {
  it("drains the jet's tank as it flies and writes it into the save", () => {
    const ride = addRide("army-fighterjet", { x: 0, z: 0 }, 50);
    startFuel(ride.id, ride.type);
    const top = transportTuning(ride.type).maxSpeed;
    for (let i = 0; i < 60 * 30; i++) fuelTick(1 / 60, top, 1, top);
    expect(liveFuelLevel()).toBeLessThan(50);
    expect(liveFuelLevel()).toBeGreaterThan(0);
    stopFuel();
    const saved = useFourWheeler3dStore.getState().progress.adventure.fleet[ride.id].fuel!;
    expect(saved).toBeLessThan(50);
  });

  it("burns while hovering, at least the normal cruising rate", () => {
    const top = transportTuning("heli").maxSpeed;
    // Sitting still in the air still works the rotor.
    expect(airborneBurn(0, top)).toBeGreaterThan(0);
    expect(drainRate(0, top, "gas") + airborneBurn(0, top)).toBeCloseTo(drainRate(top / 2, top, "gas"));
    // Going fast already burns plenty: nothing extra.
    expect(airborneBurn(top, top)).toBe(0);
  });

  it("warns the pilot where to get gas, not Bucky's", () => {
    expect(lowFuelHint("jet")).toMatch(/airport|army base/i);
    expect(lowFuelHint("truck")).toContain(LOW_FUEL_WARNING);
    expect(emptyFuelHint("heli")).toMatch(/land/i);
  });
});

describe("running out in the air is never a crash", () => {
  it("glides gently down instead of climbing", () => {
    const high = emptyFlight(80, 1, 100);
    expect(high.climb).toBeLessThan(0);
    expect(high.throttle).toBeLessThanOrEqual(GLIDE_SHARE);
    // On the ground it can only crawl, like an empty car.
    const ground = emptyFlight(0, 1, 100);
    expect(ground.climb).toBeLessThanOrEqual(0);
    expect(ground.throttle).toBeCloseTo(EMPTY_CRAWL_MS / 100);
  });

  it.each(["plane", "jet", "heli", "army-fighterjet", "army-attackheli"])(
    "an empty %s lands itself softly from high up",
    (type) => {
      const tune = transportTuning(type);
      const floor = tune.deckHeight; // flat ground at 0 in this test
      const s = createTransportState(0, 120, 0, 0);
      s.speed = tune.maxSpeed;
      s.autoTakeoff = false;
      const ground = () => 0;
      let hardest = 0;
      for (let i = 0; i < 60 * 120 && s.y > floor + 0.01; i++) {
        const plan = emptyFlight(s.y - floor, 1, tune.maxSpeed);
        s.climb = plan.climb;
        const before = s.y;
        stepTransport(s, type, { ...NEUTRAL, throttle: plan.throttle }, 1 / 60, ground);
        hardest = Math.max(hardest, (before - s.y) * 60);
      }
      expect(s.y).toBeCloseTo(floor, 1);
      // Never faster than a gentle 7 m/s sink.
      expect(hardest).toBeLessThan(7);
    },
  );
});

describe("filling up at the airport, the army base and the Marina", () => {
  it("has a fuel depot at the airport, the helipads, the army base and the Marina", () => {
    expect(atFuelDepot(RUNWAY.x, RUNWAY.z)).toBe(true);
    expect(atFuelDepot(LANDMARKS.helipad.x, LANDMARKS.helipad.z)).toBe(true);
    expect(atFuelDepot(ARMY_BASE.x + 40, ARMY_BASE.z - 80)).toBe(true);
    expect(atFuelDepot(MARINA.headX + 40, MARINA.z + 6)).toBe(true);
    expect(atFuelDepot(0, 600)).toBe(false);
    expect(fuelStopAt(RUNWAY.x, RUNWAY.z)).toBe("depot");
    expect(nearestFuelDepot(RUNWAY.x + 5, RUNWAY.z).label).toMatch(/airport/i);
  });

  it("offers Fuel beside a low jet parked at the airport, as its own button", () => {
    const ride = addRide("jet", { x: RUNWAY.x, z: RUNWAY.z }, 30);
    const a = useFourWheeler3dStore.getState().progress.adventure;
    // Standing where you climb out of the big jet (its wings keep you out past 8 m).
    const me = { x: RUNWAY.x + 11, z: RUNWAY.z + 2 };
    const offer = depotFuelOffer(a, "foot", me);
    expect(offer).toEqual({ payload: `depot:${ride.id}`, label: "⛽ Fuel ($200)", rideId: ride.id });
    // The E / Use slot stays "Get in", so a kid who can't pay can still fly away.
    expect(fuelInteraction(a, "foot", me)).toBeNull();
    expect(fuelBlocker("foot", "jet", "depot", 30, 5000)).toBeNull();
    // Still in the jet: hop out first, like at Bucky's.
    expect(depotFuelOffer(a, "aircraft", me)).toBeNull();
  });

  it("fills the jet up for $200, just like a Bucky's pump", () => {
    const ride = addRide("jet", { x: RUNWAY.x, z: RUNWAY.z }, 30);
    useAdventureSession.setState({ playerSnapshot: { x: RUNWAY.x + 11, y: 1, z: RUNWAY.z, heading: 0, speed: 0 } });
    const fill = startFill(`depot:${ride.id}`);
    expect(fill).not.toBeNull();
    expect(fill!.level).toBe(30);
    expect(useFourWheeler3dStore.getState().progress.money).toBe(5000 - 200);
  });

  it("offers Fuel beside a low tank at the army base", () => {
    const at = { x: ARMY_BASE.x + 115, z: ARMY_BASE.z + 110 };
    const ride = addRide("army-tank", at, 5);
    const offer = depotFuelOffer(useFourWheeler3dStore.getState().progress.adventure, "foot", {
      x: at.x + 4,
      z: at.z,
    });
    expect(offer?.payload).toBe(`depot:${ride.id}`);
  });

  it("stays out of the way when the tank is already full", () => {
    addRide("jet", { x: RUNWAY.x, z: RUNWAY.z }, 100);
    const a = useFourWheeler3dStore.getState().progress.adventure;
    expect(depotFuelOffer(a, "foot", { x: RUNWAY.x + 3, z: RUNWAY.z })).toBeNull();
  });

  it("does not turn the airport into a gas station for cars", () => {
    addRide("truck", { x: RUNWAY.x, z: RUNWAY.z }, 10);
    const a = useFourWheeler3dStore.getState().progress.adventure;
    expect(depotFuelOffer(a, "foot", { x: RUNWAY.x + 3, z: RUNWAY.z })).toBeNull();
  });
});
