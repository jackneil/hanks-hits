import { describe, expect, it } from "vitest";
import {
  allowStuckHint,
  createStuckTracker,
  STUCK_COOLDOWN_MS,
  stepStuck,
  type StuckSample,
} from "../lib/stuckHints";

const base: StuckSample = {
  mode: "vehicle",
  busy: false,
  throttle: 1,
  brake: 0,
  speed: 0,
  gear: "drive",
  altitude: 0,
  height: 0,
  helicopter: false,
};
/** Feed the same sample for a number of seconds, 10 ticks a second. */
function run(t = createStuckTracker(), s: StuckSample, seconds: number, now = 0) {
  const shown: string[] = [];
  for (let i = 0; i < seconds * 10; i++) {
    const id = stepStuck(t, s, 0.1, now + i * 100);
    if (id) shown.push(id);
  }
  return shown;
}

describe("stuck hints", () => {
  it("speaks up after holding gas for 4 seconds without moving", () => {
    expect(run(undefined, base, 3.5)).toEqual([]);
    expect(run(undefined, base, 4.5)).toEqual(["gas-stuck"]);
  });
  it("leaves a ride stuck in a deep mud pit to the winch hint", () => {
    expect(run(undefined, { ...base, stuckInMud: true }, 10)).toEqual([]);
    expect(run(undefined, { ...base, stuckInMud: false }, 4.5)).toEqual([
      "gas-stuck",
    ]);
  });
  it("says nothing while the ride is moving or braking", () => {
    expect(run(undefined, { ...base, speed: 6 }, 10)).toEqual([]);
    expect(run(undefined, { ...base, brake: 1 }, 10)).toEqual([]);
  });
  it("points at DRIVE when the shifter is in neutral", () => {
    expect(run(undefined, { ...base, gear: "neutral", speed: 0 }, 3)).toEqual(["neutral"]);
  });
  it("never shows while a menu is open, and starts counting over after", () => {
    const t = createStuckTracker();
    expect(run(t, { ...base, busy: true }, 10)).toEqual([]);
    expect(run(t, base, 3)).toEqual([]);
  });
  it("shows each hint at most once every few minutes", () => {
    const t = createStuckTracker();
    expect(run(t, base, 10)).toEqual(["gas-stuck"]);
    expect(run(t, base, 10, 60_000)).toEqual([]);
    expect(run(t, base, 5, STUCK_COOLDOWN_MS + 1000)).toEqual(["gas-stuck"]);
  });
  it("tells a plane stuck on the ground to keep going faster, then Climb", () => {
    const plane = { ...base, mode: "aircraft", speed: 10, altitude: 0.2 };
    expect(run(undefined, plane, 8)).toEqual(["plane-ground"]);
    expect(run(undefined, { ...plane, helicopter: true }, 8)).toEqual([]);
    expect(run(undefined, { ...plane, altitude: 30 }, 8)).toEqual([]);
  });
  it("says Level or Descend at the top of the sky", () => {
    expect(
      run(undefined, { ...base, mode: "aircraft", throttle: 0, height: 349, altitude: 300 }, 3),
    ).toEqual(["max-height"]);
  });
  it("event hints share the same cooldown", () => {
    const t = createStuckTracker();
    expect(allowStuckHint(t, "no-money", 0)).toBe(true);
    expect(allowStuckHint(t, "no-money", 1000)).toBe(false);
    expect(allowStuckHint(t, "no-money", STUCK_COOLDOWN_MS)).toBe(true);
  });
});
