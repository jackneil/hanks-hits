import { describe, expect, it } from "vitest";
import {
  advanceRescue,
  chopperPose,
  createRescue,
  EDGE_MARGIN,
  FALL_DEPTH,
  headingToCenter,
  isOffMap,
  liftTopY,
  RESCUE_COOLDOWN_SECONDS,
  RESCUE_PHASE_SECONDS,
  rescueReady,
  rescueTarget,
  ridePose,
  ropeLength,
  WORLD_HALF,
} from "../lib/rescue";
import { heightAt } from "../lib/terrain";

const ground = (x: number, z: number) => heightAt(x, z);

describe("isOffMap", () => {
  it("keeps the middle of the world on the map", () => {
    expect(isOffMap(0, 0, ground(0, 0))).toBe(false);
    expect(isOffMap(-400, 12, ground(-400, 12))).toBe(false);
  });

  it("is still on the map just inside the edge", () => {
    const inside = WORLD_HALF - EDGE_MARGIN - 1;
    expect(isOffMap(inside, 0)).toBe(false);
    expect(isOffMap(0, -inside)).toBe(false);
  });

  it("is off the map just past the edge on either axis", () => {
    const past = WORLD_HALF - EDGE_MARGIN + 1;
    expect(isOffMap(past, 0)).toBe(true);
    expect(isOffMap(-past, 0)).toBe(true);
    expect(isOffMap(0, past)).toBe(true);
    expect(isOffMap(0, -past)).toBe(true);
  });

  it("counts a long drop through the missing floor", () => {
    const y = ground(100, 100);
    expect(isOffMap(100, 100, y - FALL_DEPTH + 2)).toBe(false);
    expect(isOffMap(100, 100, y - FALL_DEPTH - 2)).toBe(true);
  });

  it("treats broken numbers as off the map", () => {
    expect(isOffMap(NaN, 0)).toBe(true);
    expect(isOffMap(0, Infinity)).toBe(true);
  });
});

describe("rescueTarget", () => {
  const corners = [
    [5000, 5000],
    [-5000, 5000],
    [5000, -5000],
    [-5000, -5000],
    [2400, 10],
    [0, -2100],
    [-1999.5, 1999.5],
    [0, 0],
  ];

  it("always lands inside the map and well clear of the edge", () => {
    for (const [x, z] of corners) {
      const t = rescueTarget(x, z);
      expect(Math.abs(t.x)).toBeLessThanOrEqual(WORLD_HALF - 20);
      expect(Math.abs(t.z)).toBeLessThanOrEqual(WORLD_HALF - 20);
      expect(isOffMap(t.x, t.z)).toBe(false);
    }
  });

  it("is the nearest point back, so an in-bounds axis does not move", () => {
    const t = rescueTarget(2400, 10);
    expect(t.z).toBe(10);
    expect(t.x).toBe(WORLD_HALF - 25);
  });

  it("falls back to the middle for broken numbers", () => {
    expect(rescueTarget(NaN, NaN)).toEqual({ x: 0, z: 0 });
  });
});

describe("headingToCenter", () => {
  it("points forward back toward the middle of the map", () => {
    for (const [x, z] of [
      [1500, 0],
      [-1500, 0],
      [0, 1500],
      [0, -1500],
      [1200, -800],
    ]) {
      const h = headingToCenter(x, z);
      const distance = Math.hypot(x, z);
      // Forward in this game is (cos h, -sin h) on the ground plane.
      const stepped = Math.hypot(x + Math.cos(h), z - Math.sin(h));
      expect(stepped).toBeCloseTo(distance - 1, 6);
    }
  });
});

describe("advanceRescue", () => {
  const from = { x: 2100, y: 40, z: 0 };
  const to = { x: WORLD_HALF - 25, y: 30, z: 0 };
  const run = (seconds: number, step = 1 / 60) => {
    let state = createRescue(from, to);
    for (let t = 0; t < seconds; t += step) state = advanceRescue(state, step);
    return state;
  };

  it("starts by flying in", () => {
    expect(createRescue(from, to).phase).toBe("fly-in");
  });

  it("walks through every phase on schedule", () => {
    const p = RESCUE_PHASE_SECONDS;
    expect(run(p["fly-in"] - 0.2).phase).toBe("fly-in");
    expect(run(p["fly-in"] + 0.2).phase).toBe("hook");
    expect(run(p["fly-in"] + p.hook + 0.2).phase).toBe("lift");
    expect(run(p["fly-in"] + p.hook + p.lift + 0.2).phase).toBe("carry");
    expect(run(p["fly-in"] + p.hook + p.lift + p.carry + 0.2).phase).toBe(
      "lower",
    );
  });

  it("finishes in about ten seconds and then stays done", () => {
    const total = Object.values(RESCUE_PHASE_SECONDS).reduce(
      (a, b) => a + b,
      0,
    );
    expect(total).toBe(10);
    const done = run(total + 0.5);
    expect(done.phase).toBe("done");
    expect(advanceRescue(done, 5)).toBe(done);
  });

  it("carries leftover time across a long frame instead of stalling", () => {
    // One huge step skips several phases at once rather than eating them.
    const jumped = advanceRescue(createRescue(from, to), 5);
    expect(jumped.phase).toBe("lift");
    expect(jumped.elapsed).toBeCloseTo(1, 6);
  });

  it("ignores a zero or backwards step", () => {
    const start = createRescue(from, to);
    expect(advanceRescue(start, 0)).toBe(start);
    expect(advanceRescue(start, -1)).toBe(start);
  });
});

describe("the flight path", () => {
  const from = { x: 2100, y: 40, z: 30 };
  const to = { x: WORLD_HALF - 25, y: 30, z: 30 };
  const at = (phase: string, t: number) => {
    let state = createRescue(from, to);
    while (state.phase !== phase && state.phase !== "done")
      state = advanceRescue(state, 0.25);
    return { ...state, elapsed: t };
  };

  it("leaves the ride where it is until the rope is on", () => {
    expect(ridePose(at("fly-in", 1))).toEqual(from);
    expect(ridePose(at("hook", 0.5))).toEqual(from);
  });

  it("lifts the ride up and sets it down on the target", () => {
    const top = liftTopY(createRescue(from, to));
    expect(top).toBe(50);
    expect(ridePose(at("carry", 0.5)).y).toBeCloseTo(top, 6);
    expect(ridePose({ ...createRescue(from, to), phase: "done" })).toEqual(to);
  });

  it("keeps the chopper straight above the ride once hooked", () => {
    for (const phase of ["hook", "lift", "carry", "lower"]) {
      const state = at(phase, 0.4);
      expect(chopperPose(state).x).toBeCloseTo(ridePose(state).x, 6);
      expect(chopperPose(state).z).toBeCloseTo(ridePose(state).z, 6);
      expect(chopperPose(state).y).toBeGreaterThan(ridePose(state).y);
    }
  });

  it("hangs no rope until the hook phase, then reaches the ride", () => {
    expect(ropeLength(at("fly-in", 1))).toBe(0);
    const hooked = at("hook", RESCUE_PHASE_SECONDS.hook);
    expect(ropeLength(hooked)).toBeCloseTo(
      chopperPose(hooked).y - ridePose(hooked).y,
      6,
    );
  });
});

describe("rescueReady", () => {
  it("blocks a second rescue until the cooldown is up", () => {
    expect(rescueReady(100, 100)).toBe(false);
    expect(rescueReady(105, 100)).toBe(false);
    expect(rescueReady(100 + RESCUE_COOLDOWN_SECONDS, 100)).toBe(true);
  });

  it("allows the very first rescue", () => {
    expect(rescueReady(0, -Infinity)).toBe(true);
  });
});
