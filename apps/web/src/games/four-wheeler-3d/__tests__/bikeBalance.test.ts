/**
 * Hank: "It is really, really, really hard to drive the dirt bike. It keeps
 * falling over." Every two-wheeler rides a real-Rapier test track
 * (bikeSim.ts) through the maneuvers a kid actually does, and must never tip.
 */
import { beforeAll, describe, expect, it } from "vitest";
import {
  crashRecovery,
  initRapier,
  maneuvers,
  noseDiveLanding,
  rideAwayAfterCrash,
  rideManeuver,
  type BalanceStep,
} from "./bikeSim";
import {
  airPitchRate,
  balanceBike,
  PITCH_LIMIT,
  createBikeBalance,
  isFallen,
  isTwoWheeler,
  rollError,
  rollRateTarget,
} from "../lib/bikeBalance";
import { BIKES } from "../lib/catalog";
import { tuningFor } from "../lib/vehicles";
import {
  KICKSTAND,
  KICKSTAND_LEAN,
  kickstandAngles,
  kickstandLength,
  withKickstand,
} from "../lib/bodyLean";

beforeAll(initRapier);

/** The balance exactly as Vehicle.tsx runs it, with its own state per ride. */
function balanced(): BalanceStep {
  const state = createBikeBalance();
  return ({ chassis, vehicle, tuning, dt, ground }) => {
    balanceBike(chassis, vehicle, tuning, state, { dt, ground });
  };
}

/** The dirt bike, the pedal bike, and the slowest and fastest bike-shop bikes. */
const RIDES = ["moto", "bike", "kids", "supere"];

describe("two-wheelers stay up through normal riding", () => {
  it("counts every bike, the dirt bike and the pedal bike as two-wheelers, and nothing else", () => {
    for (const [id] of BIKES) expect(isTwoWheeler(id)).toBe(true);
    expect(isTwoWheeler("moto")).toBe(true);
    expect(isTwoWheeler("bike")).toBe(true);
    for (const id of ["atv", "utv", "truck", "monster", "tractor", "tesla"])
      expect(isTwoWheeler(id)).toBe(false);
  });

  it("really does tip over without the balance (the track can catch a fall)", () => {
    const [, , hard20] = maneuvers(tuningFor("moto"));
    expect(hard20.name).toBe("hard turn left at 20 mph");
    expect(rideManeuver("moto", hard20).tipOvers).toBeGreaterThan(0);
  });

  it.each(RIDES)("%s: zero tip-overs in every maneuver", (id) => {
    const results = maneuvers(tuningFor(id)).map((m) => rideManeuver(id, m, balanced()));
    const tips = results.filter((r) => r.tipOvers > 0).map((r) => `${r.name} (${r.minUp.toFixed(2)})`);
    expect(tips).toEqual([]);
    for (const r of results) expect(r.minUp, r.name).toBeGreaterThan(0.85);
  });

  it.each(RIDES)("%s: still steers, rides the trail and flies off the ramp", (id) => {
    const all = maneuvers(tuningFor(id));
    const pick = (name: string) => rideManeuver(id, all.find((m) => m.name === name)!, balanced());
    // Five seconds of full lock goes round more than half a circle.
    expect(pick("hard turn left at 20 mph").turned).toBeGreaterThan(Math.PI);
    expect(pick("bumpy trail").topSpeed).toBeGreaterThan(3);
    if (tuningFor(id).maxSpeed > 8) expect(pick("ramp jump and landing").airtime).toBeGreaterThan(0.5);
  });

  it.each(RIDES)("%s: thrown nose-down off a lip, it levels in the air and lands on its wheels", (id) => {
    // Without the balance this exact launch somersaults onto its back.
    expect(noseDiveLanding(id).finalUp).toBeLessThan(0);
    const r = noseDiveLanding(id, balanced());
    expect(r.minAir).toBeGreaterThan(0.85);
    expect(r.minUp).toBeGreaterThan(0.85);
    expect(r.finalUp).toBeGreaterThan(0.95);
  });

  it.each(RIDES)("%s: a huge crash (dropped on its roof) is back up in under 2 s and rides away", (id) => {
    expect(crashRecovery(id, balanced())).toBeLessThan(2);
    expect(rideAwayAfterCrash(id, balanced())).toBeGreaterThan(5);
  });
});

describe("the balance math", () => {
  it("measures roll about the forward axis, signed", () => {
    const f = [0, 0, 1] as const;
    expect(rollError(f, [0, 1, 0], [0, 1, 0])).toBeCloseTo(0);
    // Tipped toward -X (up vector leans to -X): turn about +Z the negative way.
    const tip = 0.4;
    expect(rollError(f, [-Math.sin(tip), Math.cos(tip), 0], [0, 1, 0])).toBeCloseTo(-tip);
    expect(rollError(f, [Math.sin(tip), Math.cos(tip), 0], [0, 1, 0])).toBeCloseTo(tip);
    // Pitched up a ramp is not a roll.
    const p = 0.5;
    expect(
      rollError([0, Math.sin(p), Math.cos(p)], [0, Math.cos(p), -Math.sin(p)], [0, 1, 0]),
    ).toBeCloseTo(0);
    // Pointing straight up a wall, roll means nothing.
    expect(rollError([0, 1, 0], [0, 0, -1], [0, 1, 0])).toBeNaN();
  });

  it("holds upright on the ground, levels gently in the air, and leaves an upside-down bike alone", () => {
    const base = { rollRate: 0, upDot: 1, stuntAssist: false, dt: 1 / 60 };
    expect(rollRateTarget({ ...base, error: 0.2, grounded: true })).toBeCloseTo(2);
    // Capped: never a violent snap.
    expect(rollRateTarget({ ...base, error: 3, grounded: true })).toBe(5);
    const air = rollRateTarget({ ...base, error: 0.2, grounded: false });
    expect(air).toBeGreaterThan(0);
    expect(air).toBeLessThan(0.5);
    // Upside down in the air: only the spin is damped.
    const spin = rollRateTarget({ ...base, rollRate: 4, error: 3, upDot: -0.9, grounded: false });
    expect(spin).toBeGreaterThan(0);
    expect(spin).toBeLessThan(4);
    // The loop holds its own grip: no leveling there.
    expect(rollRateTarget({ ...base, error: 0.5, grounded: false, stuntAssist: true })).toBe(0);
  });

  it("eases the nose toward the flight path in the air, never steeper than the limit", () => {
    const base = { pitchRate: 0, dt: 1 / 60 };
    // Level, flying fast and steeply down: nose goes down (positive), but aims no
    // steeper than PITCH_LIMIT however steep the fall.
    const down = airPitchRate({ ...base, pitch: 0, across: 15, up: -30 });
    expect(down).toBeGreaterThan(0);
    const atLimit = airPitchRate({ ...base, pitch: -PITCH_LIMIT, across: 15, up: -30 });
    expect(Math.abs(atLimit)).toBeLessThan(1e-9);
    // Nose dived past the limit: it is brought back up (negative).
    expect(airPitchRate({ ...base, pitch: -1.2, across: 15, up: -5 })).toBeLessThan(0);
    // A slow hop straight up just levels out, nose not pointed at the sky.
    expect(airPitchRate({ ...base, pitch: 0, across: 0, up: 5 })).toBeCloseTo(0);
    // A wild spin is settled, not stopped dead.
    const spin = airPitchRate({ ...base, pitchRate: 6, pitch: 0, across: 15, up: 0 });
    expect(spin).toBeGreaterThan(4);
    expect(spin).toBeLessThan(6);
  });

  it("calls a bike fallen on its side or roof, not when pitched up a ramp", () => {
    expect(isFallen(0, 1)).toBe(false);
    expect(isFallen(0, 0)).toBe(false); // nose straight up a half-pipe
    expect(isFallen(0.95, 0.3)).toBe(true);
    expect(isFallen(0, -0.9)).toBe(true);
  });
});

describe("the kickstand", () => {
  it("is just long enough to touch the ground when the bike leans onto it", () => {
    const L = kickstandLength();
    const a = kickstandAngles(1);
    // The foot in the bike's frame (hinge on the frame, ground at y = 0) ...
    const x = KICKSTAND.x + L * Math.sin(a.z);
    const y = KICKSTAND.height - L * Math.cos(a.z) * Math.cos(a.x);
    // ... and after the lean, pivoting on the tire patches.
    const r = KICKSTAND_LEAN;
    expect(Math.abs(x * Math.sin(r) + y * Math.cos(r))).toBeLessThan(0.005);
    // Leaning to the rider's left, which is where the stand is.
    expect(KICKSTAND_LEAN).toBeLessThan(0);
    expect(KICKSTAND.x).toBeGreaterThan(0);
  });

  it("folds away riding and blends the lean onto it when stopped", () => {
    expect(kickstandAngles(0)).toEqual({ x: KICKSTAND.tucked, z: 0 });
    expect(withKickstand(0.3, 0)).toBe(0.3);
    expect(withKickstand(0.3, 1)).toBeCloseTo(KICKSTAND_LEAN);
  });
});
