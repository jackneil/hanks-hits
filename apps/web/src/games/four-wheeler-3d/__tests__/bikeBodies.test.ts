import { describe, expect, it } from "vitest";
import { bottomBracket, buildBicycle, buildMotorcycle, hasCrank, pedalPoints } from "../components/models/bikeBodies";
import { MeterKit } from "../components/models/carBodies";
import type { Buckets } from "../components/models/vehicleParts";

describe("two-wheeler bodies", () => {
  it("puts the Sur-Ron rider's feet on level pegs, with no crank to turn", () => {
    expect(hasCrank("supere")).toBe(false);
    expect(hasCrank("mtb")).toBe(true);
    const [l, r] = pedalPoints("supere", 1.3);
    expect(l[1]).toBeCloseTo(r[1]);
    expect(l[2]).toBeCloseTo(r[2]);
    expect(l[0]).toBeLessThan(0);
    expect(r[0]).toBeGreaterThan(0);
    // Same pegs whatever the "crank" angle.
    expect(pedalPoints("supere", 0)).toEqual(pedalPoints("supere", 2));
    expect(l[1]).toBeLessThan(bottomBracket("supere")[1]);
  });

  it("builds the Sur-Ron without pedal-bike parts and the KTM with its orange frame", () => {
    const sur: Buckets = {};
    buildBicycle(new MeterKit(sur), "supere");
    expect(sur.seat?.length).toBeGreaterThan(0);
    expect(sur.alloy?.length).toBeGreaterThan(0);
    const ktm: Buckets = {};
    buildMotorcycle(new MeterKit(ktm));
    expect(ktm.flame?.length).toBeGreaterThan(0);
    expect(ktm.trim?.length).toBeGreaterThan(0);
  });
});
