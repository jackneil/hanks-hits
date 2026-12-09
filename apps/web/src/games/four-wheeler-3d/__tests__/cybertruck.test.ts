/**
 * Hank's Tesla Cybertruck: the real shape and size, bare brushed steel,
 * the vault cover, the interior, the real launch and range, chargers only.
 */
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import type { RapierContext } from "@react-three/rapier";
import { applyDriving, chassisMassProperties, configureVehicle } from "../lib/driving";
import { mphFromMs, parkedPose, tuningFor } from "../lib/vehicles";
import { NEUTRAL } from "../lib/controls";
import { STORE_CATALOGS } from "../lib/catalog";
import { STORE_DISPLAYS } from "../lib/storeDisplays";
import { drainRate, fuelKindFor, rangeFactorFor } from "../lib/fuel";
import { brandFor } from "../lib/brands";
import { askHelp } from "../lib/helpTopics";
import { CYBERTRUCK_CARD, CYBERTRUCK_SPECS, VAULT_TRAVEL, vaultSlide, vaultStep } from "../lib/cybertruck";
import { MeterKit, wheelsOf } from "../components/models/carBodies";
import type { Buckets } from "../components/models/vehicleParts";
import { buildCybertruckBody, cybertruckShape } from "../components/models/cybertruckBody";
import { setBodyResolution } from "../components/models/realBody";
import { treadFor } from "../components/models/WheelModel";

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


function build() {
  setBodyResolution(0.75);
  const b: Buckets = {};
  const kit = new MeterKit(b);
  const w = wheelsOf("cybertruck", 0.4);
  buildCybertruckBody(kit, w);
  setBodyResolution(1);
  const box = new THREE.Box3();
  for (const g of b.steel ?? []) {
    g.computeBoundingBox();
    box.union(g.boundingBox!);
  }
  return { b, kit, w, box };
}

describe("the Tesla Cybertruck", () => {
  it("is sold at the dealership for $100,000 with a tag on the lot", () => {
    expect(tuningFor("cybertruck").price).toBe(100_000);
    expect(STORE_CATALOGS.dealership.find((o) => o.key === "cybertruck")?.price).toBe(100_000);
    expect(STORE_DISPLAYS.find((d) => d.id === "dealership-cybertruck")).toBeTruthy();
    expect(brandFor("cybertruck")?.name).toBe("Tesla Cybertruck");
  });

  it("is built at its real length, width and height, with a 3.6 m wheelbase", () => {
    const { box, w } = build();
    const size = box.getSize(new THREE.Vector3());
    expect(size.z).toBeGreaterThan(CYBERTRUCK_SPECS.length - 0.05);
    expect(size.z).toBeLessThan(CYBERTRUCK_SPECS.length + 0.05);
    expect(size.x).toBeCloseTo(CYBERTRUCK_SPECS.width, 1);
    expect(box.max.y - w.ground).toBeCloseTo(CYBERTRUCK_SPECS.height, 1);
    expect(w.fz - w.rz).toBeCloseTo(CYBERTRUCK_SPECS.wheelbase, 2);
  });

  it("has the real silhouette: one straight line up to a single peak, one straight line down", () => {
    const s = cybertruckShape(wheelsOf("cybertruck", 0.4));
    // Highest point is the peak, over the front seats.
    for (let z = s.zTail; z <= s.zNose; z += 0.05) expect(s.top(z)).toBeLessThanOrEqual(s.peakH + 1e-9);
    expect(s.top(s.zPeak)).toBeCloseTo(s.peakH, 6);
    // Straight lines: the midpoints sit exactly between the ends.
    expect(s.top((s.zNose + s.zPeak) / 2)).toBeCloseTo((s.noseH + s.peakH) / 2, 6);
    expect(s.top((s.zPeak + s.zTail) / 2)).toBeCloseTo((s.peakH + s.tailH) / 2, 6);
    expect(s.zPeak).toBeGreaterThan(s.R);
    expect(s.zPeak).toBeLessThan(s.F);
  });

  it("is bare brushed steel with light bars, armored glass, flares, a cabin and a squircle wheel", () => {
    const { b, kit } = build();
    expect(b.paint ?? []).toHaveLength(0);
    expect((b.steel ?? []).length).toBeGreaterThan(0);
    for (const key of ["lamp", "red", "tint", "dark", "seat", "cabin", "mirror", "gap"]) expect((b[key] ?? []).length, key).toBeGreaterThan(0);
    expect(kit.seat?.squircle).toBe(true);
    expect(treadFor("cybertruck")).toBe("aero");
  });

  it("opens the vault cover when you walk up to the tailgate, and shuts it when you go", () => {
    let open = 0;
    for (let i = 0; i < 180; i++) open = vaultStep(open, 1 / 60, true);
    expect(open).toBeGreaterThan(0.9);
    for (let i = 0; i < 240; i++) open = vaultStep(open, 1 / 60, true);
    expect(open).toBe(1);
    expect(vaultSlide(1)).toBeCloseTo(VAULT_TRAVEL, 6);
    for (let i = 0; i < 240; i++) open = vaultStep(open, 1 / 60, false);
    expect(open).toBe(0);
  });

  it("launches like the Cyberbeast: 0-60 in about 2.6 s, 130 mph top", () => {
    const { toSixty, top } = launch("cybertruck", 25);
    expect(toSixty).toBeGreaterThan(2.2);
    expect(toSixty).toBeLessThan(3.0);
    expect(top).toBeGreaterThan(120);
    expect(top).toBeLessThan(134);
  }, 60_000);

  it("is electric, charges at chargers and goes about 320 miles", () => {
    expect(fuelKindFor("cybertruck")).toBe("electric");
    const t = tuningFor("cybertruck");
    const seconds = 100 / (drainRate(70 / 2.237, t.maxSpeed, "electric") * rangeFactorFor("cybertruck"));
    expect((seconds / 3600) * 70).toBeGreaterThan(290);
    expect((seconds / 3600) * 70).toBeLessThan(350);
  });

  it("has an info card and a Help topic with the real numbers", () => {
    const text = CYBERTRUCK_CARD.facts.join(" ");
    for (const bit of ["stainless steel", "2.6 seconds", "130 mph", "11,000 pounds", "vault", "320 miles", "18.5-inch", "squircle"]) expect(text).toContain(bit);
    for (const f of CYBERTRUCK_CARD.facts) expect(f).not.toMatch(/\u2014/);
    expect(askHelp("cybertruck").best?.id).toBe("cybertruck");
    expect(askHelp("vault").best?.id).toBe("cybertruck");
  });
});
