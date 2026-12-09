/**
 * Hank: "it should give you a hint whenever somebody gets stuck on something."
 * The hints for the newer things: pumps, the Roadster, the stunt ramp, the
 * seed spreader, growing grass and trying to lift a ride.
 */
import { describe, expect, it } from "vitest";
import {
  createFeatureTracker,
  FEATURE_AFTER,
  FEATURE_COOLDOWN_MS,
  FEATURE_HINTS,
  type FeatureHintId,
  type FeatureSample,
  noteHeavyLift,
  stepFeatureHints,
} from "../lib/featureHints";
import { STUCK_HINT } from "../lib/stuck";
import { HILL_HINTS } from "../lib/hillWinch";
import { STUCK_HINTS } from "../lib/stuckHints";
import { askHelp } from "../lib/helpTopics";
import { onStuntLane, stuntToWorld, LANE } from "../lib/stuntRamp";
import { atCharger, atGasPump, BUCKYS_SITE, CHARGERS, lotToWorld, PUMP_ISLAND_X } from "../lib/buckys";

const base: FeatureSample = { busy: false, mode: "vehicle", speed: 0, rideType: "truck", fuelKind: "gas", gauge: 80 };

/** Run a sample for `seconds`, return every hint that showed. */
function run(sample: FeatureSample, seconds: number, t = createFeatureTracker(), start = 0) {
  const shown: FeatureHintId[] = [];
  for (let i = 0; i < seconds * 10; i++) {
    const id = stepFeatureHints(t, sample, 0.1, start + i * 100);
    if (id) shown.push(id);
  }
  return shown;
}

describe("feature hints: when each one speaks up", () => {
  it("low on gas at the pump but still in the truck: hop out and tap Fuel", () => {
    expect(run({ ...base, gauge: 12, atGasPump: true }, 4)).toEqual(["fuel-hop-out"]);
    // Plenty of gas, or still rolling through: quiet.
    expect(run({ ...base, gauge: 90, atGasPump: true }, 6)).toEqual([]);
    expect(run({ ...base, gauge: 12, atGasPump: true, speed: 5 }, 6)).toEqual([]);
    // On foot already: the Fuel button is right there.
    expect(run({ ...base, mode: "foot", gauge: 12, atGasPump: true }, 6)).toEqual([]);
    expect(FEATURE_HINTS["fuel-hop-out"]).toMatch(/Hop out and tap Fuel/);
  });

  it("an electric ride at a gas pump, or a gas ride in a charger bay", () => {
    expect(run({ ...base, rideType: "tesla", fuelKind: "electric", atGasPump: true }, 4)).toContain("wrong-pump-gas");
    expect(run({ ...base, atCharger: true }, 4)).toEqual(["wrong-pump-electric"]);
    expect(FEATURE_HINTS["wrong-pump-gas"]).toMatch(/charger/);
  });

  it("the Tesla buttons tip, once a session", () => {
    const t = createFeatureTracker();
    const tesla = { ...base, rideType: "tesla", fuelKind: "electric" };
    expect(run(tesla, 3, t)).toEqual(["tesla-buttons"]);
    expect(run(tesla, 10, t, FEATURE_COOLDOWN_MS * 5)).toEqual([]);
    expect(FEATURE_HINTS["tesla-buttons"]).toMatch(/Thrusters \(press O\), Jump, Barrel roll, Fans and Fly/);
  });

  it("on the stunt ramp lane: Fans ON for the Roadster, and only a Roadster can do it", () => {
    const t = createFeatureTracker();
    t.lastShown["tesla-buttons"] = 0;
    const tesla = { ...base, rideType: "tesla", fuelKind: "electric", onStuntLane: true };
    expect(run(tesla, 2, t)).toEqual(["stunt-fans"]);
    expect(run({ ...tesla, fansOn: true }, 5)).not.toContain("stunt-fans");
    expect(run({ ...base, onStuntLane: true }, 2)).toEqual(["stunt-not-tesla"]);
    expect(FEATURE_HINTS["stunt-fans"]).toBe("🌬️ Turn Fans ON to drive the half circle upside down!");
    // The lane check is the real lane.
    const lane = stuntToWorld(0, (LANE.fromZ + LANE.toZ) / 2);
    expect(onStuntLane(lane.x, lane.z)).toBe(true);
    const beside = stuntToWorld(12, (LANE.fromZ + LANE.toZ) / 2);
    expect(onStuntLane(beside.x, beside.z)).toBe(false);
  });

  it("standing at the spreader with seed but not pressing E", () => {
    expect(run({ ...base, mode: "foot", spreaderPrompt: true }, FEATURE_AFTER["spreader-fill"] + 0.5)).toEqual(["spreader-fill"]);
    expect(run({ ...base, mode: "foot", spreaderPrompt: true }, 3)).toEqual([]);
    expect(FEATURE_HINTS["spreader-fill"]).toMatch(/Press E/);
  });

  it("waiting on new grass: it takes 2 game days, sleep to skip", () => {
    expect(run({ ...base, mode: "foot", onGrowingGrass: true }, 6)).toEqual(["grass-growing"]);
    expect(FEATURE_HINTS["grass-growing"]).toMatch(/2 game days.*Sleep/);
  });

  it("is never spammy: a few minutes between repeats, and quiet while a menu is open", () => {
    const t = createFeatureTracker();
    const low = { ...base, gauge: 10, atGasPump: true };
    expect(run(low, 60, t)).toEqual(["fuel-hop-out"]);
    expect(run(low, 60, t, 70_000)).toEqual([]);
    expect(run(low, 4, t, FEATURE_COOLDOWN_MS + 1000)).toEqual(["fuel-hop-out"]);
    expect(run({ ...low, busy: true }, 30)).toEqual([]);
  });

  it("trying to lift a ride again and again points at the winch", () => {
    const t = createFeatureTracker();
    expect(noteHeavyLift(t, true, 1000)).toBeNull();
    expect(noteHeavyLift(t, true, 5000)).toBe("lift-winch");
    expect(noteHeavyLift(t, true, 9000)).toBeNull();
    expect(noteHeavyLift(t, true, 12000)).toBeNull();
    // A hay bale is not a ride: no winch tip.
    expect(noteHeavyLift(createFeatureTracker(), false, 0)).toBeNull();
    expect(FEATURE_HINTS["lift-winch"]).toMatch(/Too heavy.*winch/);
  });

  it("the pump and charger checks are the real ones at Bucky's", () => {
    const pump = lotToWorld(PUMP_ISLAND_X[1] + 1.9, 0);
    expect(atGasPump(pump.x, pump.z)).toBe(true);
    const bay = lotToWorld(CHARGERS[0].x, CHARGERS[0].z + CHARGERS[0].facing * 3, BUCKYS_SITE);
    expect(atCharger(bay.x, bay.z)).toBe(true);
  });

  it("no em-dashes in any hint", () => {
    for (const text of Object.values(FEATURE_HINTS)) expect(text).not.toMatch(/—/);
  });
});

describe("the hints that already existed (checked, not duplicated)", () => {
  it("deep mud pit, Mudfest hill and money hints are there", () => {
    expect(STUCK_HINT).toMatch(/winch/i);
    expect(HILL_HINTS.tooSlick).toMatch(/mud tires on at the Mud Shop.*hill winch/);
    expect(STUCK_HINTS["no-money"]).toMatch(/money/);
  });
});

describe("Help answers what the hints talk about", () => {
  it.each([
    ["how do i fuel", "buckys"],
    ["wrong pump", "buckys"],
    ["tesla buttons", "tesla-roadster"],
    ["half circle", "tesla-roadster"],
    ["fill the spreader", "grass-seed"],
    ["grass not growing", "grass-seed"],
    ["too heavy", "winch"],
  ])("%s -> %s", (q, id) => {
    expect(askHelp(q).best?.id).toBe(id);
  });
});
