import { describe, expect, it } from "vitest";
import { BODY, ankleOver, bend } from "../components/models/figure";
import {
  bottomBracket,
  cyclistPoints,
  pedalPoints,
} from "../components/models/bikeBodies";
import { driverSeatFor } from "../components/models/LandVehicleModel";
import { BIKES } from "../lib/catalog";
import type { Point } from "../components/models/modelGeometry";

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe("figure IK", () => {
  it("bends a limb so both bones keep their length and the end lands on target", () => {
    const root: Point = [0, 1, 0],
      target: Point = [0.1, 0.4, 0.3];
    const knee = bend(root, target, 0.46, 0.46, [0, 0, 1]);
    expect(dist(root, knee)).toBeCloseTo(0.46, 3);
    expect(dist(knee, target)).toBeCloseTo(0.46, 3);
    // Bends toward the pole.
    expect(knee[2]).toBeGreaterThan(0.15);
  });
});

describe("cyclist", () => {
  const bikes = ["bike", ...BIKES.map((b) => b[0])];
  it.each(bikes)("%s: feet reach both pedals all the way round", (id) => {
    const { pelvis } = cyclistPoints(id);
    for (let step = 0; step < 16; step++) {
      const pedals = pedalPoints(id, (step / 16) * Math.PI * 2);
      pedals.forEach((p, i) => {
        const hip: Point = [pelvis[0] + (i ? 1 : -1) * BODY.hipX, pelvis[1] - 0.01, pelvis[2]];
        const ankle = ankleOver([p[0], p[1] + 0.012, p[2]], 0.12);
        expect(dist(hip, ankle)).toBeLessThanOrEqual(BODY.thigh + BODY.shin + 0.02);
      });
    }
  });
  it.each(bikes)("%s: sits above the cranks with hands ahead of the hips", (id) => {
    const p = cyclistPoints(id);
    expect(p.pelvis[1]).toBeGreaterThan(bottomBracket(id)[1] + 0.6);
    // The seat of the pants (pelvis minus 0.11) rests on the saddle top at 0.29.
    expect(p.pelvis[1] - 0.11).toBeCloseTo(0.29, 2);
    for (const g of p.grips) expect(g[2]).toBeGreaterThan(p.pelvis[2] + 0.3);
  });
});

describe("seated drivers", () => {
  const cabbed = ["utv", "truck", "monster", "lambo", "muscle", "racecar", "semi", "firetruck", "rv", "tractor", "midtractor", "bigtractor", "combine", "bigcombine"];
  it.each(cabbed)("%s has a driver's seat with the wheel ahead of the hips", (id) => {
    const seat = driverSeatFor(id);
    expect(seat).toBeDefined();
    const s = seat!;
    expect(s.wheel[2]).toBeGreaterThan(s.pelvis[2] + 0.2);
    expect(s.wheel[1]).toBeGreaterThan(s.pelvis[1]);
    // Hands can reach the rim from the shoulders.
    expect(dist(s.pelvis, s.wheel)).toBeLessThan(BODY.spine + BODY.upperArm + BODY.foreArm);
  });
  it("leaves the open rides without a seated driver", () => {
    for (const id of ["atv", "moto", "bike", "mtb"]) expect(driverSeatFor(id)).toBeUndefined();
  });
});
