/**
 * Roadster Autopilot by air and the GPS offer: it climbs above everything on
 * the way, flies straight there, lands softly on a clear spot, diverts to
 * Bucky's when the battery would get too low, and only Teslas are asked.
 */
import { describe, expect, it } from "vitest";
import { createTransportState, stepTransport, transportTuning } from "../lib/transport";
import { heightAt } from "../lib/terrain";
import { waterDepthAt } from "../lib/water";
import { clearanceAt, solidsIn } from "../lib/autopilotPlan";
import { cruiseHeight, flightBattery, flightStep, planFlight, SAFE_CLEARANCE } from "../lib/autopilotFlight";
import { arrivalSpot, hasAutopilot } from "../lib/autopilot";
import { landingDone } from "../lib/teslaRoadster";
import { BUCKYS_SITE } from "../lib/buckys";
import { NEUTRAL } from "../lib/controls";

/** Fly a plan in the real flight kernel, with the Roadster's soft landing. */
function fly(from: { x: number; z: number }, plan: ReturnType<typeof planFlight>) {
  const deck = transportTuning("tesla").deckHeight;
  const s = createTransportState(from.x, Math.max(0, heightAt(from.x, from.z)) + deck, from.z, 0.3);
  s.autoTakeoff = false;
  let lowestGap = Infinity,
    landing = false,
    t = 0;
  const dt = 1 / 30;
  for (; t < 400; t += dt) {
    const ground = Math.max(0, heightAt(s.x, s.z));
    const above = s.y - ground - deck;
    const c = flightStep(s, plan);
    if (c.land) landing = true;
    s.climb = landing ? (above > 4 ? -1 : -0.3) : c.climb;
    if (landing) s.speed *= Math.exp(-0.8 * dt);
    stepTransport(s, "tesla", { ...NEUTRAL, throttle: landing ? 0 : c.throttle, steer: landing ? 0 : c.steer }, dt, heightAt, 0, false);
    // Cruising (well away from both ends), it stays high over everything.
    const fromStart = Math.hypot(s.x - from.x, s.z - from.z),
      toEnd = Math.hypot(s.x - plan.spot.x, s.z - plan.spot.z);
    if (fromStart > 120 && toEnd > 120) lowestGap = Math.min(lowestGap, s.y - ground);
    if (landing && landingDone(above)) break;
  }
  return { s, lowestGap, landed: landing, t };
}

describe("Roadster Autopilot by air", () => {
  it("flies above the highest ground on the way, with room for any tree or building", () => {
    const a = { x: -400, z: 12 },
      b = { x: 600, z: -800 };
    expect(cruiseHeight(a, b)).toBeGreaterThanOrEqual(Math.max(0, heightAt(600, -800)) + SAFE_CLEARANCE);
  });

  it("takes off, flies straight there high above everything, and lands softly on a clear spot", () => {
    const from = { x: -400, z: 12 },
      goal = { x: 700, z: 600 };
    const plan = planFlight(from, goal, "the far field", 100, true);
    expect(plan.divert).toBe(false);
    const run = fly(from, plan);
    expect(run.landed).toBe(true);
    expect(run.lowestGap).toBeGreaterThan(30);
    expect(Math.hypot(run.s.x - plan.spot.x, run.s.z - plan.spot.z)).toBeLessThan(12);
    const near = solidsIn({ minX: run.s.x - 8, maxX: run.s.x + 8, minZ: run.s.z - 8, maxZ: run.s.z + 8 }, 0);
    expect(clearanceAt(near, run.s.x, run.s.z)).toBeGreaterThan(2);
    expect(waterDepthAt(run.s.x, run.s.z)).toBeLessThanOrEqual(0);
  }, 60_000);

  it("never picks a landing spot on a building or in the water", () => {
    // The middle of the big Bucky's store, and the middle of the lake.
    for (const goal of [{ x: BUCKYS_SITE.x, z: BUCKYS_SITE.z - 12 }, { x: 0, z: 0 }]) {
      const spot = arrivalSpot(goal, BUCKYS_SITE);
      const near = solidsIn({ minX: spot.x - 8, maxX: spot.x + 8, minZ: spot.z - 8, maxZ: spot.z + 8 }, 0);
      expect(clearanceAt(near, spot.x, spot.z)).toBeGreaterThanOrEqual(4);
      expect(waterDepthAt(spot.x, spot.z)).toBeLessThanOrEqual(0);
    }
  });

  it("diverts to Bucky's to charge when the regular battery would drop under 15%", () => {
    const from = { x: -400, z: 12 },
      goal = { x: 1800, z: 1800 };
    expect(flightBattery(3000, false)).toBeGreaterThan(20);
    const low = planFlight(from, goal, "far away", 40, false);
    expect(low.divert).toBe(true);
    // With the long-lasting battery, the same trip is fine.
    expect(planFlight(from, goal, "far away", 40, true).divert).toBe(false);
  });

  it("only offers Autopilot in a Tesla", () => {
    for (const id of ["tesla", "teslas", "teslax", "teslay", "cybertruck"]) expect(hasAutopilot(id)).toBe(true);
    for (const id of ["lambo", "plane", "heli", "atv"]) expect(hasAutopilot(id)).toBe(false);
  });
});
