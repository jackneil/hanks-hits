/**
 * Hank's Tesla Roadster: $150,000, the real announced numbers (0-60 mph in
 * 1.9 s, 250 mph, about 620 miles of range) and flying on SpaceX thrusters.
 * Speed and launch are measured in real Rapier, the same harness as
 * farmMachinesDriving.test.ts.
 */
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import type { RapierContext } from "@react-three/rapier";
import { applyDriving, chassisMassProperties, configureVehicle } from "../lib/driving";
import { mphFromMs, parkedPose, tuningFor } from "../lib/vehicles";
import { NEUTRAL } from "../lib/controls";
import { STORE_CATALOGS } from "../lib/catalog";
import { STORE_DISPLAYS } from "../lib/storeDisplays";
import { drainFuel, drainRate, rangeFactorFor } from "../lib/fuel";
import { createTransportState, stepTransport, transportTuning } from "../lib/transport";
import { askHelp } from "../lib/helpTopics";
import {
  ROADSTER_BURN,
  roadsterBurnRate,
  landingDone,
  ROADSTER_CARD,
  ROADSTER_SPECS,
  roadsterToggle,
  TAKEOFF_HEIGHT,
  TESLA_PRICE,
  THRUST_KEY,
  thrustCheck,
} from "../lib/teslaRoadster";

const require = createRequire(import.meta.url);
const R = createRequire(require.resolve("@react-three/rapier"))(
  "@dimforge/rapier3d-compat",
) as RapierContext["rapier"];
const dt = 1 / 60;
beforeAll(async () => {
  await R.init();
});

/** Floor it on a long flat straight: seconds to 60 mph and the top mph. */
function launch(id: string, seconds: number) {
  const tuning = tuningFor(id);
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  world.createCollider(R.ColliderDesc.cuboid(6000, 1, 6000).setTranslation(0, -1, 0));
  const { width, height, length } = tuning.chassis;
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(0, parkedPose(tuning).chassisY + 0.05, -5000)
      .setLinearDamping(0.1)
      .setAngularDamping(1)
      .setCcdEnabled(true),
  );
  const m = chassisMassProperties(tuning);
  world.createCollider(
    R.ColliderDesc.cuboid(width / 2, height / 2, length / 2).setMassProperties(
      m.mass,
      m.centerOfMass,
      m.principalAngularInertia,
      m.angularInertiaLocalFrame,
    ),
    body,
  );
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

describe("the Tesla Roadster's price and real numbers", () => {
  it("costs $150,000 at the dealership, on the shelf and on its tag", () => {
    expect(TESLA_PRICE).toBe(150_000);
    expect(STORE_CATALOGS.dealership.find((o) => o.key === "tesla")?.price).toBe(150_000);
    expect(tuningFor("tesla").price).toBe(150_000);
    const tag = STORE_DISPLAYS.find((d) => d.id === "dealership-tesla")?.tag;
    expect(JSON.stringify(tag)).toMatch(/150,?000/);
  });

  it("does 0-60 mph in about 1.9 seconds, like the real one", () => {
    const tesla = launch("tesla", 4);
    expect(tesla.toSixty).toBeGreaterThan(1.7);
    expect(tesla.toSixty).toBeLessThan(2.1);
  }, 30_000);

  it("tops out at 250 mph on the speedometer on a long straight", () => {
    expect(Math.round(mphFromMs(tuningFor("tesla").maxSpeed))).toBe(250);
    const { top } = launch("tesla", 45);
    expect(top).toBeGreaterThan(245);
    expect(top).toBeLessThan(256);
  }, 60_000);

  it("beats the Super Car (a real Huracan does 0-60 in about 2.9 s) even without thrusters", () => {
    const lambo = launch("lambo", 5);
    expect(lambo.toSixty).toBeGreaterThan(2.6);
    expect(lambo.toSixty).toBeLessThan(3.2);
    expect(launch("tesla", 4).toSixty).toBeLessThan(lambo.toSixty);
  }, 30_000);

  it("has very strong grip", () => {
    const t = tuningFor("tesla");
    expect(t.frictionSlip).toBeGreaterThanOrEqual(2);
    expect(t.frictionSlip).toBeGreaterThan(tuningFor("lambo").frictionSlip);
  });

  it("goes about 620 miles on a charge, far longer than other electric rides", () => {
    const tesla = tuningFor("tesla");
    const highway = 70 / 2.237;
    // Seconds a full battery lasts at 70 mph, then miles.
    const seconds = 100 / (drainRate(highway, tesla.maxSpeed, "electric") * rangeFactorFor("tesla"));
    const miles = (seconds / 3600) * 70;
    expect(miles).toBeGreaterThan(550);
    expect(miles).toBeLessThan(700);
    expect(rangeFactorFor("ebike")).toBe(1);
    const after = drainFuel(100, 60, highway, tesla.maxSpeed, "electric", rangeFactorFor("tesla"));
    const ebike = drainFuel(100, 60, highway, tesla.maxSpeed, "electric", rangeFactorFor("ebike"));
    expect(100 - after).toBeLessThan((100 - ebike) * 0.25);
  });

  it("shows what Tesla really showed, in kid words", () => {
    expect(ROADSTER_SPECS).toMatchObject({
      revealed: "October 15, 2026",
      zeroToSixtyThrusters: 0.9,
      claimedTopSpeedMph: 230,
      buildStarts: 2028,
    });
    const text = ROADSTER_CARD.facts.join(" ");
    for (const bit of ["October 15, 2026", "Waco", "under 1 second", "over 230 mph", "SpaceX", "Suction fans", "upside down", "barrel roll", "jumped right over other Teslas", "white cloud", "2028"])
      expect(text).toContain(bit);
    expect(ROADSTER_CARD.honest).toBe("In your game, it can really fly!");
    expect(text).not.toMatch(/has not come out/);
    for (const s of [...ROADSTER_CARD.facts, ROADSTER_CARD.honest]) expect(s).not.toMatch(/\u2014/);
  });
});

describe("flying the Roadster", () => {
  it("Fly lifts off, Land comes down, and an empty battery stays on the ground", () => {
    expect(roadsterToggle("drive", { battery: 50, speedMs: 0 }).mode).toBe("fly");
    expect(roadsterToggle("fly", { battery: 50, speedMs: 0 }).mode).toBe("landing");
    expect(roadsterToggle("landing", { battery: 50, speedMs: 0 }).mode).toBe("landing");
    const empty = roadsterToggle("drive", { battery: 0, speedMs: 0 });
    expect(empty.mode).toBe("drive");
    expect(empty.hint).toMatch(/Charge/);
    expect(landingDone(0.1)).toBe(true);
    expect(landingDone(3)).toBe(false);
  });

  it("thrusters: only the Roadster, never on an empty battery, with a key", () => {
    expect(THRUST_KEY).toBe("KeyO");
    expect(thrustCheck("tesla", 50, 0).ok).toBe(true);
    expect(thrustCheck("tesla", 50, 1).ok).toBe(false);
    expect(thrustCheck("tesla", 0, 0).hint).toMatch(/empty/);
    expect(thrustCheck("lambo", 50, 0).hint).toMatch(/Only the Tesla/);
  });

  it("takes off, flies like an aircraft, and lands back on its wheels", () => {
    const tune = transportTuning("tesla");
    expect(tune.helicopter).toBe(true);
    expect(tune.deckHeight).toBeCloseTo(parkedPose(tuningFor("tesla")).chassisY, 5);
    const ground = () => 2;
    const s = createTransportState(0, 2 + tune.deckHeight, 0, 0);
    s.climb = 1;
    s.autoTakeoff = false;
    const height = () => s.y - ground() - tune.deckHeight;
    for (let i = 0; i < 60 * 5 && height() < TAKEOFF_HEIGHT; i++)
      stepTransport(s, "tesla", NEUTRAL, dt, ground);
    expect(height()).toBeGreaterThanOrEqual(TAKEOFF_HEIGHT);
    // Level flight: it eases out of the climb, then holds its height.
    s.climb = 0;
    for (let i = 0; i < 60 * 2; i++) stepTransport(s, "tesla", { ...NEUTRAL, throttle: 1 }, dt, ground);
    const held = height();
    for (let i = 0; i < 60 * 3; i++) stepTransport(s, "tesla", { ...NEUTRAL, throttle: 1 }, dt, ground);
    expect(Math.abs(height() - held)).toBeLessThan(0.5);
    expect(s.z).toBeGreaterThan(20);
    // Land: sink until the wheels touch, softly at the end.
    let landedAt = -1;
    for (let i = 0; i < 60 * 30; i++) {
      s.climb = height() > 4 ? -1 : -0.3;
      stepTransport(s, "tesla", NEUTRAL, dt, ground);
      if (landingDone(height())) {
        landedAt = i;
        break;
      }
    }
    expect(landedAt).toBeGreaterThan(0);
    expect(Math.abs(s.verticalSpeed)).toBeLessThan(3);
    expect(height()).toBeGreaterThanOrEqual(-0.01);
  });

  it("flying, thrusters, jumps and fans eat the battery fast (Hank: run it out pretty quick)", () => {
    // A full battery lasts about 3 minutes of flying.
    expect(100 / roadsterBurnRate({ flying: true })).toBeCloseTo(180, 0);
    expect(ROADSTER_BURN.jump).toBe(5);
    expect(roadsterBurnRate({ thrusting: true })).toBe(2);
    expect(roadsterBurnRate({ fans: true })).toBe(1);
    expect(roadsterBurnRate({})).toBe(0);
    // Flying with the fans on and blasting thrusters adds it all up.
    expect(roadsterBurnRate({ flying: true, thrusting: true, fans: true })).toBeCloseTo(100 / 180 + 3, 6);
    // Normal driving keeps the long range: a minute at 70 mph uses under 0.2%.
    const max = tuningFor("tesla").maxSpeed;
    const minute = 100 - drainFuel(100, 60, 70 / 2.237, max, "electric", rangeFactorFor("tesla"));
    expect(minute).toBeLessThan(0.2);
    // 20 jumps empty it, and an empty battery cannot jump or fly.
    expect(Math.ceil(100 / ROADSTER_BURN.jump)).toBe(20);
    expect(thrustCheck("tesla", 0, 0).ok).toBe(false);
    expect(roadsterToggle("drive", { battery: 0, speedMs: 0 }).mode).toBe("drive");
  });
});

describe("asking Help about the Roadster", () => {
  it("answers how fast it is and whether it can fly", () => {
    expect(askHelp("how fast is the tesla").best?.id).toBe("tesla-roadster");
    expect(askHelp("can the tesla fly").best?.id).toBe("tesla-roadster");
    expect(askHelp("how do i charge my tesla").best?.id).toBe("buckys");
  });
});
