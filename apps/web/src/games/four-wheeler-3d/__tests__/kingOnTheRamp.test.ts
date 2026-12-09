/**
 * Hank: "On the Tesla Roadster King of the Sea, when you go up that sea ramp
 * thing, it doesn't go very far up. It'll go like 5 ft up, and then it'll
 * kind of get stuck. It'll kind of go through the ramp."
 *
 * Root cause (browser log on the stunt half circle, fans on, full gas): the
 * Roadster rode the curve at 34 m/s, but King jammed about 2-3 m up and
 * dropped from 30 m/s to 1 m/s. King kept its own land numbers (heavier,
 * less grip, lower top speed) and, worst, missed the Roadster's loop-proof
 * suspension (4x the usual spring force), which was granted to "tesla" only.
 * Under the curve's g-force its springs bottomed out and its body hit the
 * ramp. Now King IS a Roadster on land: same tuning, same springs, same body.
 */
import { describe, expect, it } from "vitest";
import { maxSuspensionForceFor, ROADSTER_TWINS, tuningFor } from "../lib/vehicles";
import { transportTuning } from "../lib/transport";
import { isRoadster } from "../lib/teslaRoadster";

const { price: kingPrice, ...king } = tuningFor("kingofsea") as ReturnType<typeof tuningFor> & { price: number };
const { price: teslaPrice, ...tesla } = tuningFor("tesla") as ReturnType<typeof tuningFor> & { price: number };
const drop = (t: Record<string, unknown>) => {
  const out = { ...t };
  for (const k of ["id", "label", "emoji"]) delete out[k];
  return out;
};

describe("King of the Sea drives exactly like the Roadster on land", () => {
  it("has the Roadster's whole land tuning (chassis, wheels, springs, grip, speed, mass)", () => {
    expect(drop(king)).toEqual(drop(tesla));
    expect(kingPrice).toBe(430000);
    expect(teslaPrice).toBe(150000);
  });

  it("gets the Roadster's loop-proof springs (the regression: they were tesla-only)", () => {
    expect(ROADSTER_TWINS).toContain("kingofsea");
    const k = tuningFor("kingofsea");
    expect(k.suspension.maxForce).toBe(maxSuspensionForceFor(k.mass) * 4);
    expect(k.suspension.maxForce).toBe(tuningFor("tesla").suspension.maxForce);
  });

  it("is a Roadster everywhere else too: flight tune and Roadster powers", () => {
    expect(isRoadster("kingofsea")).toBe(true);
    expect(transportTuning("kingofsea")).toBe(transportTuning("tesla"));
  });
});
