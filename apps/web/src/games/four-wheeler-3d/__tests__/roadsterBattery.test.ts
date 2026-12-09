/**
 * Hank's long-lasting Roadster battery: one Roadster at the dealership, and
 * a question when you buy it. The long-lasting one ($200,000) makes flying,
 * thrusters, jumps and fans cost the same battery as plain driving; the
 * regular one ($150,000) still drains fast when it flies.
 */
import { describe, expect, it } from "vitest";
import { defaultProgress } from "../lib/store";
import { STORE_CATALOGS } from "../lib/catalog";
import { fuelTick, liveFuelLevel, setLiveFuel, startFuel, stopFuel } from "../lib/fuelSession";
import { tuningFor } from "../lib/vehicles";
import {
  hasLongBattery,
  jumpCost,
  LONG_BATTERY,
  LONG_BATTERY_PRICE,
  LONG_BATTERY_UPGRADE,
  ROADSTER_BURN,
  roadsterBurnRate,
} from "../lib/teslaRoadster";
import { buyRoadster, upgradeableRoadsters, upgradeRoadsterBattery } from "../lib/roadsterBattery";

const AT = { x: -400, y: 3, z: 12 };
const rich = () => ({ ...structuredClone(defaultProgress), money: 1_000_000 });

/** Battery used over `seconds` at 70 mph, with this much extra burn per second. */
function used(seconds: number, extra: number) {
  startFuel("test-roadster", "tesla");
  setLiveFuel(100);
  const t = tuningFor("tesla");
  for (let i = 0; i < seconds * 60; i++) fuelTick(1 / 60, 70 / 2.237, 1, t.maxSpeed, 1, extra);
  const left = liveFuelLevel();
  stopFuel();
  return 100 - left;
}

describe("the Roadster's long-lasting battery", () => {
  it("is one Roadster at the dealership: $150,000, or $200,000 with the long-lasting battery", () => {
    const roadsters = STORE_CATALOGS.dealership.filter((o) => o.label.includes("Roadster"));
    expect(roadsters).toHaveLength(1);
    expect(roadsters[0].price).toBe(150_000);
    expect(LONG_BATTERY_PRICE).toBe(200_000);
    expect(LONG_BATTERY_UPGRADE).toBe(50_000);
  });

  it("charges $200,000 and puts the long-lasting battery in the new Roadster", () => {
    const p = rich();
    const r = buyRoadster(p, AT, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.patch.money).toBe(800_000);
    const tesla = Object.values(r.patch.adventure.fleet).find((v) => v.type === "tesla");
    expect(hasLongBattery(tesla?.parts)).toBe(true);
  });

  it("charges $150,000 for the regular one, which can be upgraded later for $50,000", () => {
    const p = rich();
    const r = buyRoadster(p, AT, false);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.patch.money).toBe(850_000);
    const after = { ...p, ...r.patch };
    const [id] = upgradeableRoadsters(after);
    expect(id).toBeTruthy();
    const up = upgradeRoadsterBattery(after, id);
    expect(up.ok).toBe(true);
    if (!up.ok) return;
    expect(up.patch.money).toBe(800_000);
    expect(up.patch.adventure.fleet[id].parts).toContain(LONG_BATTERY);
    expect(upgradeableRoadsters({ ...after, ...up.patch })).toHaveLength(0);
  });

  it("won't sell the long-lasting one without $200,000", () => {
    const p = { ...structuredClone(defaultProgress), money: 180_000 };
    expect(buyRoadster(p, AT, true).ok).toBe(false);
    expect(buyRoadster(p, AT, false).ok).toBe(true);
  });

  it("flying, thrusters, fans and jumps use the same battery as driving with the long-lasting battery", () => {
    const flyingAll = roadsterBurnRate({ flying: true, thrusting: true, fans: true }, true);
    expect(flyingAll).toBe(0);
    expect(jumpCost(true)).toBe(0);
    const drive = used(1800, 0);
    expect(drive).toBeGreaterThan(0);
    expect(used(1800, flyingAll)).toBeCloseTo(drive, 6);
  });

  it("the regular Roadster still drains fast: a full battery lasts about 3 minutes flying", () => {
    const flying = roadsterBurnRate({ flying: true }, false);
    expect(flying).toBeGreaterThan(0.5);
    expect(jumpCost(false)).toBe(ROADSTER_BURN.jump);
    // A minute of flying burns about a third of the battery; driving barely dents it.
    expect(used(60, flying)).toBeGreaterThan(25);
    expect(used(60, 0)).toBeLessThan(2);
  });
});
