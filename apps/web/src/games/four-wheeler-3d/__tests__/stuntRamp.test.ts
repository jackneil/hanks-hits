/**
 * The Tesla Stunt Ramp (lib/stuntRamp.ts) in real Rapier: with its suction
 * fans the Roadster drives up the half circle and hangs upside down at the
 * top, flies off, the thrusters flip it over, carry it over the parked
 * Teslas and land it softly. Without fans it cannot make the loop.
 * Plus placement: clear ground, off every road and landmark.
 */
import { ROADSTER_TWINS } from "../lib/vehicles";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { JUMP_RAMPS, JUMP_RAMP_REACH } from "../lib/jumpRamps";
import type { RapierContext } from "@react-three/rapier";
import { applyDriving, chassisMassProperties, configureVehicle } from "../lib/driving";
import { parkedPose, tuningFor, VEHICLE_TUNING } from "../lib/vehicles";
import { NEUTRAL } from "../lib/controls";
import {
  fanImpulse,
  jumpSpeed,
  rotate,
  roadsterGrip,
  thrusterFlightStep,
  thrustImpulse,
  THRUST_BURN,
  GRAVITY,
} from "../lib/roadsterPhysics";
import {
  arcSlabs,
  rampPeel,
  ARC_TO,
  arcPoint,
  TOP_HEIGHT,
  TRACK_MAX_Z,
  TRACK_MIN_Z,
  inStuntArea,
  LANDING_PAD,
  LOOP_RADIUS,
  PARKED_TESLAS_Z,
  SLAB_THICKNESS,
  START,
  STUNT_AREA,
  STUNT_GROUND,
  stuntToWorld,
  TRACK_WIDTH,
} from "../lib/stuntRamp";
import { heightAt, isRoad } from "../lib/terrain";
import { MUD_PATCHES, YARD_PROPS } from "../lib/activities";
import { FIELDS } from "../lib/fields";
import { CABINS, hubBounds, LAKE, LANDMARKS, LAND_PLOTS, RUNWAY, TREESTANDS } from "../lib/landmarks";
import { BUCKYS_SITES, onBuckysLot } from "../lib/buckys";
import { DESTINATIONS } from "../lib/destinations";

const require = createRequire(import.meta.url);
const R = createRequire(require.resolve("@react-three/rapier"))(
  "@dimforge/rapier3d-compat",
) as RapierContext["rapier"];
const dt = 1 / 60;
beforeAll(async () => {
  await R.init();
});

/** Build the ramp in local meters (z forward, ground at y = 0) and drive at it. */
function runRamp(id: string, fans: boolean) {
  const tuning = tuningFor(id);
  const world = new R.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = dt;
  world.createCollider(R.ColliderDesc.cuboid(400, 1, 400).setTranslation(0, -1, 0));
  for (const s of arcSlabs())
    world.createCollider(
      R.ColliderDesc.cuboid(TRACK_WIDTH / 2, SLAB_THICKNESS / 2, s.length / 2)
        .setTranslation(0, s.y, s.z)
        .setRotation({ x: Math.sin(s.tilt / 2), y: 0, z: 0, w: Math.cos(s.tilt / 2) }),
    );
  const { width, height, length } = tuning.chassis;
  const chassisY = parkedPose(tuning).chassisY;
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(START.x, chassisY + 0.05, START.z)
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
  const log = {
    topInverted: false,
    maxY: 0,
    left: false,
    overTeslas: Infinity,
    landed: false,
    landVy: 0,
    landUp: 0,
    landZ: 0,
    entrySpeed: 0,
    slowest: Infinity,
  };
  let onRamp = false;
  for (let i = 0; i < 60 * 25; i++) {
    const p = body.translation();
    const up = rotate(body.rotation(), { x: 0, y: 1, z: 0 });
    let wheels = 0;
    for (let w = 0; w < 4; w++) if (vehicle.wheelIsInContact(w)) wheels++;
    if (p.z > 1 && wheels >= 2) onRamp = true;
    const speedNow = Math.hypot(body.linvel().x, body.linvel().y, body.linvel().z);
    if (!onRamp && p.z < -0.5) log.entrySpeed = speedNow;
    else if (onRamp && p.y < 4 && !log.left && !log.topInverted) log.slowest = Math.min(log.slowest, speedNow);
    if (!log.left) {
      applyDriving(vehicle, tuning, { ...NEUTRAL, throttle: 1 }, state, dt, {
        grip: id === "tesla" ? roadsterGrip(fans) : 1,
      });
      if (fans) body.applyImpulse(fanImpulse(tuning.mass, up, dt, wheels), true);
      body.applyImpulse(rampPeel(tuning.mass, up, p.y, p.z > TRACK_MIN_Z - 1 && p.z < TRACK_MAX_Z + 1 && wheels >= 1, fans, dt, body.linvel()), true);
      // Off the end of the half circle, high up: the thrusters take over.
      if (fans && onRamp && wheels === 0 && p.y > LOOP_RADIUS) log.left = true;
    } else if (!log.landed) {
      applyDriving(vehicle, tuning, NEUTRAL, state, dt);
      const h = thrusterFlightStep(body, tuning.mass, dt, 0, chassisY, { x: 0, z: LANDING_PAD.z });
      if (Math.abs(p.z - PARKED_TESLAS_Z) < 2) log.overTeslas = Math.min(log.overTeslas, h);
      if (wheels >= 3 && h < 0.5) {
        log.landed = true;
        log.landVy = body.linvel().y;
        log.landUp = up.y;
        log.landZ = p.z;
      }
    } else break;
    if (p.y > 2 * LOOP_RADIUS - 3 && up.y < -0.6 && wheels >= 2) log.topInverted = true;
    log.maxY = Math.max(log.maxY, p.y);
    vehicle.updateVehicle(dt);
    world.step();
  }
  world.free();
  return log;
}

describe("the Roadster on the Tesla Stunt Ramp", () => {
  it("with suction fans: up the half circle, upside down at the top, off the end", () => {
    const run = runRamp("tesla", true);
    expect(run.topInverted).toBe(true);
    expect(run.left).toBe(true);
    // The curve eases in: no slamming to a stop at the bottom of the ramp.
    expect(run.slowest).toBeGreaterThan(run.entrySpeed * 0.6);
  }, 60_000);

  it("then the thrusters land it softly on its wheels, past the parked Teslas", () => {
    const run = runRamp("tesla", true);
    expect(run.landed).toBe(true);
    expect(Math.abs(run.landVy)).toBeLessThan(3);
    expect(run.landUp).toBeGreaterThan(0.9);
    // High over the row of parked cars (a Tesla is about 1.3 m tall).
    expect(run.overTeslas).toBeGreaterThan(5);
    expect(Math.abs(run.landZ - LANDING_PAD.z)).toBeLessThan(LANDING_PAD.radius + 6);
  }, 60_000);

  it.each(["tesla", "lambo", "truck"])("without fans, a %s cannot hang on upside down", (id) => {
    expect(runRamp(id, false).topInverted).toBe(false);
  }, 60_000);
});

describe("the Roadster's grip and thrusters", () => {
  it("has the best grip of any ride, forward and sideways, and more with fans", () => {
    const t = VEHICLE_TUNING.tesla;
    for (const [id, other] of Object.entries(VEHICLE_TUNING)) {
      // King of the Sea is a Roadster on land: it shares these numbers.
      if (ROADSTER_TWINS.includes(id)) continue;
      expect(t.frictionSlip, id).toBeGreaterThan(other.frictionSlip);
      expect(t.sideFrictionStiffness, id).toBeGreaterThanOrEqual(other.sideFrictionStiffness);
    }
    expect(roadsterGrip(true)).toBeGreaterThan(roadsterGrip(false));
  });

  it("the Jump rises about 9 m: over a whole row of parked cars", () => {
    const v = jumpSpeed();
    expect((v * v) / (2 * GRAVITY)).toBeGreaterThan(8);
    expect((v * v) / (2 * GRAVITY)).toBeLessThan(10.5);
  });

  it("with the thrusters, 0-60 mph in about 0.9 seconds", () => {
    const tuning = tuningFor("tesla");
    const world = new R.World({ x: 0, y: -GRAVITY, z: 0 });
    world.timestep = dt;
    world.createCollider(R.ColliderDesc.cuboid(2000, 1, 2000).setTranslation(0, -1, 0));
    const { width, height, length } = tuning.chassis;
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(0, parkedPose(tuning).chassisY + 0.05, -1000)
        .setLinearDamping(0.1)
        .setAngularDamping(1),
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
    for (let i = 0; i < 120; i++) {
      applyDriving(vehicle, tuning, NEUTRAL, state, dt);
      vehicle.updateVehicle(dt);
      world.step();
    }
    let burn = THRUST_BURN,
      t60 = Infinity;
    for (let i = 0; i < 180; i++) {
      applyDriving(vehicle, tuning, { ...NEUTRAL, throttle: 1 }, state, dt);
      body.applyImpulse(thrustImpulse(tuning.mass, { x: 0, y: 0, z: 1 }, dt, burn), true);
      burn -= dt;
      vehicle.updateVehicle(dt);
      world.step();
      if (vehicle.currentVehicleSpeed() * 2.237 >= 60) {
        t60 = (i + 1) * dt;
        break;
      }
    }
    world.free();
    expect(t60).toBeGreaterThan(0.75);
    expect(t60).toBeLessThan(1.05);
  });
});

describe("where the stunt ramp stands", () => {
  const samples = () => {
    const out: { x: number; z: number }[] = [];
    for (let x = STUNT_AREA.minX; x <= STUNT_AREA.maxX; x += 3)
      for (let z = STUNT_AREA.minZ; z <= STUNT_AREA.maxZ; z += 3) out.push(stuntToWorld(x, z));
    return out;
  };
  it("is flat ground off every road, field, mud pit, the hub, lake, runway and Bucky's", () => {
    for (const p of samples()) {
      expect(heightAt(p.x, p.z)).toBeCloseTo(STUNT_GROUND, 1);
      expect(isRoad(p.x, p.z), JSON.stringify(p)).toBe(false);
      for (const f of FIELDS)
        expect(p.x > f.rect.minX - 4 && p.x < f.rect.maxX + 4 && p.z > f.rect.minZ - 4 && p.z < f.rect.maxZ + 4).toBe(false);
      for (const mp of MUD_PATCHES) expect(Math.hypot(p.x - mp.x, p.z - mp.z)).toBeGreaterThan(mp.radius + 8);
      expect(p.x >= hubBounds.minX && p.x <= hubBounds.maxX && p.z >= hubBounds.minZ && p.z <= hubBounds.maxZ).toBe(false);
      expect(Math.hypot(p.x - LAKE.x, p.z - LAKE.z)).toBeGreaterThan(LAKE.r + 40);
      expect(Math.abs(p.z - RUNWAY.z) < RUNWAY.width + 6 && Math.abs(p.x - RUNWAY.x) < RUNWAY.length / 2 + 6).toBe(false);
      for (const b of BUCKYS_SITES) expect(onBuckysLot(p.x, p.z, 8, b)).toBe(false);
    }
  }, 60_000);

  it("leaves every landmark, plot, cabin, treestand and yard toy alone", () => {
    const spots = [
      ...Object.entries(LANDMARKS).filter(([k]) => k !== "stuntRamp").map(([, v]) => v),
      ...LAND_PLOTS,
      ...CABINS,
      ...TREESTANDS,
      ...YARD_PROPS.map((y) => ({ x: y.x, z: y.z })),
      ...DESTINATIONS.filter((d) => d.id !== "stuntRamp"),
    ];
    for (const s of spots) expect(inStuntArea(s.x, s.z, 10), JSON.stringify(s)).toBe(false);
    for (const r of JUMP_RAMPS) expect(inStuntArea(r.x, r.z, JUMP_RAMP_REACH + 4), JSON.stringify(r)).toBe(false);
  });

  it("is on the GPS as Tesla Stunt Ramp, at the start of the run-up", () => {
    const d = DESTINATIONS.find((x) => x.id === "stuntRamp");
    expect(d?.label).toBe("Tesla Stunt Ramp");
    expect(inStuntArea(d!.x, d!.z)).toBe(true);
    // The top of the curve really is up in the air, and you end up upside down.
    expect(TOP_HEIGHT).toBeGreaterThan(2 * LOOP_RADIUS - 1);
    expect(arcPoint(Math.PI / 2).y).toBeCloseTo(TOP_HEIGHT, 0);
    expect(ARC_TO).toBeGreaterThan(Math.PI / 2);
  });
});
