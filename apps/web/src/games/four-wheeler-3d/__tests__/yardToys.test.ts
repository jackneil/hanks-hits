import { describe, expect, it } from "vitest";
import {
  YARD_NAMES,
  YARD_PROPS,
  canClaimToday,
  claimToday,
  plaqueLine,
  seesawTilt,
  shotResult,
  STATUE_PLAQUES,
} from "../lib/activities";
import { PLAY_TOYS, playAction, playInteraction } from "../lib/interactions";

describe("every yard toy does something", () => {
  it("gives every yard prop a labelled prompt", () => {
    for (const kind of YARD_NAMES) {
      const toy = PLAY_TOYS[kind];
      expect(toy, `missing PLAY_TOYS entry for ${kind}`).toBeTruthy();
      expect(toy.label.length).toBeGreaterThan(3);
      expect(toy.icon.length).toBeGreaterThan(0);
      expect(toy.range).toBeGreaterThan(0);
    }
  });
  it("routes every prompt into an activity action the runtime listens to", () => {
    for (const prop of YARD_PROPS) {
      const action = playAction(prop.id);
      expect(action, `no action for ${prop.id}`).toBeTruthy();
      expect(action!.startsWith("activity:")).toBe(true);
    }
  });
  it("names a toy when you stand right on top of it", () => {
    for (const prop of YARD_PROPS) {
      const near = playInteraction({ x: prop.x, z: prop.z }, "foot");
      expect(near, `no prompt at ${prop.id}`).toBeTruthy();
      expect(near!.kind).toBe("play");
      // The yard is a 10m grid, so the closest prompt is the one you stand on.
      expect(near!.id).toBe(prop.id);
    }
  });
  it("stays quiet while you are driving", () => {
    const prop = YARD_PROPS[0];
    expect(playInteraction({ x: prop.x, z: prop.z }, "vehicle")).toBeNull();
  });
});

describe("once a day pickings", () => {
  it("lets you pick once, then waits for tomorrow", () => {
    let claims: Record<string, number> = {};
    expect(canClaimToday(claims, "yard-garden", 3)).toBe(true);
    claims = claimToday(claims, "yard-garden", 3);
    expect(canClaimToday(claims, "yard-garden", 3)).toBe(false);
    expect(canClaimToday(claims, "yard-garden", 4)).toBe(true);
  });
  it("keeps each patch on its own clock", () => {
    const claims = claimToday({}, "yard-coop", 1);
    expect(canClaimToday(claims, "yard-pumpkins", 1)).toBe(true);
  });
});

describe("shots and kicks", () => {
  it("scores about three tries in five and always pays the same", () => {
    expect(shotResult("hoop", 0.1)).toMatchObject({ scored: true, reward: 10 });
    expect(shotResult("hoop", 0.9)).toMatchObject({ scored: false, reward: 0 });
    expect(shotResult("goal", 0.59).scored).toBe(true);
    expect(shotResult("goal", 0.6).scored).toBe(false);
  });
  it("never says anything mean about a miss", () => {
    for (const kind of ["hoop", "goal"] as const)
      expect(shotResult(kind, 0.99).message).toMatch(/again/i);
  });
});

describe("statue plaque", () => {
  it("picks a real line for any roll", () => {
    for (const roll of [0, 0.25, 0.5, 0.75, 0.999])
      expect(STATUE_PLAQUES).toContain(plaqueLine(roll));
  });
});

describe("seesaw tilt", () => {
  it("starts flat and rocks both ways during the ride", () => {
    expect(seesawTilt(4)).toBeCloseTo(0, 5);
    const samples = [3.5, 3, 2.5, 2, 1.5, 1, 0.5, 0].map(seesawTilt);
    expect(Math.max(...samples)).toBeGreaterThan(0.2);
    expect(Math.min(...samples)).toBeLessThan(-0.2);
  });
});
