/**
 * Hank's Tesla Model S, Model X and Model Y: real sizes, fair prices, real
 * launches (measured in real Rapier), real ranges, electric charging, the
 * Model X falcon-wing doors, and Help.
 */
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import type { RapierContext } from "@react-three/rapier";
import { applyDriving, chassisMassProperties, configureVehicle } from "../lib/driving";
import { mphFromMs, parkedPose, tuningFor } from "../lib/vehicles";
import { NEUTRAL } from "../lib/controls";
import { STORE_CATALOGS } from "../lib/catalog";
import { STORE_DISPLAYS } from "../lib/storeDisplays";
import { drainRate, fuelKindFor, rangeFactorFor } from "../lib/fuel";
import { brandFor } from "../lib/brands";
import { askHelp } from "../lib/helpTopics";
import { TESLA_CARDS, TESLA_MODEL_IDS, TESLA_SPECS } from "../lib/teslaModels";
import { treadFor } from "../components/models/WheelModel";
import { DEFAULT_PAINT } from "../lib/paint";

const require = createRequire(import.meta.url);
const R = createRequire(require.resolve("@react-three/rapier"))(
  "@dimforge/rapier3d-compat",
) as RapierContext["rapier"];
const dt = 1 / 60;
beforeAll(async () => {
  await R.init();
});

function launch(id: string, seconds: number) {
  const tuning = tuningFor(id);
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  world.createCollider(R.ColliderDesc.cuboid(6000, 1, 6000).setTranslation(0, -1, 0));
  const { width, height, length } = tuning.chassis;
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic().setTranslation(0, parkedPose(tuning).chassisY + 0.05, -5000).setLinearDamping(0.1).setAngularDamping(1).setCcdEnabled(true),
  );
  const m = chassisMassProperties(tuning);
  world.createCollider(R.ColliderDesc.cuboid(width / 2, height / 2, length / 2).setMassProperties(m.mass, m.centerOfMass, m.principalAngularInertia, m.angularInertiaLocalFrame), body);
  const vehicle = world.createVehicleController(body);
  configureVehicle(vehicle, tuning);
  const state = { steerAngle: 0, engine: 0 };
  const tick = (input = NEUTRAL) => {
    applyDriving(vehicle, tuning, input, state, dt);
    vehicle.updateVehicle(dt);
    world.step();
  };
  for (let i = 0; i < 120; i++) tick();
  let toSixty = Infinity,
    top = 0;
  for (let i = 0; i < seconds / dt; i++) {
    tick({ ...NEUTRAL, throttle: 1 });
    const mph = mphFromMs(vehicle.currentVehicleSpeed());
    if (toSixty === Infinity && mph >= 60) toSixty = (i + 1) * dt;
    top = Math.max(top, mph);
  }
  world.free();
  return { toSixty, top };
}

describe("Tesla Model S, X and Y at the dealership", () => {
  it("are sold for fair game prices, with tags on the lot", () => {
    const prices = { teslas: 90_000, teslax: 100_000, teslay: 50_000 };
    for (const id of TESLA_MODEL_IDS) {
      expect(TESLA_SPECS[id].price).toBe(prices[id]);
      expect(tuningFor(id).price).toBe(prices[id]);
      expect(STORE_CATALOGS.dealership.find((o) => o.key === id)?.price).toBe(prices[id]);
      expect(STORE_DISPLAYS.find((d) => d.id === `dealership-${id}`)).toBeTruthy();
      expect(brandFor(id)?.make).toBe("Tesla");
      expect(brandFor(id)?.front?.art).toMatchObject({ shape: "tesla" });
      expect(brandFor(id)?.rear?.art).toMatchObject({ shape: "tesla" });
    }
  });

  it("look just like the Roadster (same body, wheels and size), each in its own paint", () => {
    const roadster = tuningFor("tesla");
    const paints = new Set<string>();
    for (const id of TESLA_MODEL_IDS) {
      const t = tuningFor(id);
      expect(t.chassis).toEqual(roadster.chassis);
      expect(t.wheelPositions).toEqual(roadster.wheelPositions);
      expect(t.wheelRadius).toBe(roadster.wheelRadius);
      expect(treadFor(id)).toBe("concept");
      paints.add(DEFAULT_PAINT[id as keyof typeof DEFAULT_PAINT]);
    }
    expect(paints.size).toBe(3);
  });

  it("do different things: S is the quickest, X seats 7 and tows the most, Y is the cheapest", () => {
    const s = TESLA_SPECS.teslas,
      x = TESLA_SPECS.teslax,
      y = TESLA_SPECS.teslay;
    expect(s.zeroToSixty).toBeLessThan(x.zeroToSixty);
    expect(x.zeroToSixty).toBeLessThan(y.zeroToSixty);
    expect(x.seats).toBe(7);
    expect(x.towLbs).toBeGreaterThan(Math.max(s.towLbs, y.towLbs));
    expect(y.price).toBeLessThan(Math.min(s.price, x.price));
  });

  it("are electric, charge at chargers, and go their real range", () => {
    for (const id of TESLA_MODEL_IDS) {
      expect(fuelKindFor(id)).toBe("electric");
      const t = tuningFor(id);
      const seconds = 100 / (drainRate(70 / 2.237, t.maxSpeed, "electric") * rangeFactorFor(id));
      const miles = (seconds / 3600) * 70;
      expect(miles).toBeGreaterThan(TESLA_SPECS[id].rangeMiles * 0.9);
      expect(miles).toBeLessThan(TESLA_SPECS[id].rangeMiles * 1.1);
    }
  });

  it.each(TESLA_MODEL_IDS)("%s launches like the real one", (id) => {
    const { toSixty, top } = launch(id, id === "teslas" ? 30 : 25);
    const want = TESLA_SPECS[id].zeroToSixty;
    expect(toSixty).toBeGreaterThan(want * 0.85);
    expect(toSixty).toBeLessThan(want * 1.15);
    expect(top).toBeGreaterThan(TESLA_SPECS[id].topSpeedMph * 0.9);
    expect(top).toBeLessThan(TESLA_SPECS[id].topSpeedMph * 1.03);
    // The Roadster is still the quickest Tesla.
    expect(toSixty).toBeGreaterThan(1.7);
  }, 60_000);

  it("shows the real numbers on the info cards, without em-dashes", () => {
    expect(TESLA_CARDS.teslas.facts.join(" ")).toMatch(/1\.99 seconds/);
    expect(TESLA_CARDS.teslax.facts.join(" ")).toMatch(/falcon-wing/);
    expect(TESLA_CARDS.teslay.facts.join(" ")).toMatch(/4\.6 seconds/);
    for (const card of Object.values(TESLA_CARDS)) for (const f of card.facts) expect(f).not.toMatch(/—/);
  });
});

describe("Help", () => {
  it("answers about the Model S, X and Y", () => {
    expect(askHelp("model x").best?.id).toBe("tesla-models");
    expect(askHelp("which tesla").best?.id).toBe("tesla-models");
    expect(askHelp("model y").best?.id).toBe("tesla-models");
  });
});
