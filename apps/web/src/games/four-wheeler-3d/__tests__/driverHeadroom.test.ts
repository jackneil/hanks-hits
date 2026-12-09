/**
 * Nobody's head pokes through the roof: the seated driver's head (cap and
 * all) sits under the Cybertruck's roofline at the driver's seat.
 */
import { describe, expect, it } from "vitest";
import { MeterKit, wheelsOf } from "../components/models/carBodies";
import type { Buckets } from "../components/models/vehicleParts";
import { buildCybertruckBody, cybertruckShape, upperSideX } from "../components/models/cybertruckBody";
import { driverBody } from "../components/models/People";

/** From the head's middle to the top of the cap. */
const HEAD_TOP = 0.2;

describe("driver headroom", () => {
  it("keeps the Cybertruck driver's head under the roof", () => {
    const kit = new MeterKit({} as Buckets);
    const w = wheelsOf("cybertruck", 0.4);
    buildCybertruckBody(kit, w);
    expect(kit.seat).toBeTruthy();
    const head = driverBody("headroom-cybertruck", kit.seat!).head;
    const s = cybertruckShape(w);
    const roof = s.up(s.top(head[2])) - 0.04; // the inside of the roof panel
    expect(head[1] + HEAD_TOP).toBeLessThan(roof);
    // And not through the sloping side glass either.
    expect(Math.abs(head[0]) + 0.13).toBeLessThan(upperSideX(s, head[2], head[1] - s.up(0)));
  });
});
