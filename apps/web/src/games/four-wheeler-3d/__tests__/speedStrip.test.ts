/**
 * The Tesla Speed Strip: 2 km of flat, straight asphalt where the Roadster
 * can really show 250 mph, on clear ground, on the GPS.
 */
import { FENCE_GAPS, PARK, PARK_ENTRY } from "../lib/stuntPark";
import { CATCH_MIN_SPEED, CATCH_ZONE_Z, catchZoneDecel } from "../lib/speedStrip";
import { describe, expect, it } from "vitest";
import {
  METERS_PER_MILE,
  MILE_MARKERS,
  onSpeedStrip,
  START_LINE_Z,
  STRIP_FLAT_HALF,
  STRIP_GROUND,
  STRIP_HALF_WIDTH,
  STRIP_HEADING,
  STRIP_LENGTH,
  STRIP_START_WORLD,
  stripToWorld,
  worldToStrip,
} from "../lib/speedStrip";
import { heightAt, isRoad } from "../lib/terrain";
import { MUD_PATCHES, YARD_PROPS } from "../lib/activities";
import { FIELDS } from "../lib/fields";
import { CABINS, hubBounds, LAKE, LANDMARKS, LAND_PLOTS, RUNWAY, TREESTANDS } from "../lib/landmarks";
import { BUCKYS_SITES, onBuckysLot } from "../lib/buckys";
import { DESTINATIONS } from "../lib/destinations";
import { inStuntArea } from "../lib/stuntRamp";
import { distanceToArmyBase } from "../lib/armyBase";
import { inMudfest } from "../lib/mudfest";
import { askHelp } from "../lib/helpTopics";
import { JUMP_RAMPS, JUMP_RAMP_REACH } from "../lib/jumpRamps";
import { TRAIN_STATIONS, trainLoopPoints, trainSpurPoints } from "../lib/landmarks";

/** Points over the paving and its shoulders, every 20 m. */
function samples(half = STRIP_FLAT_HALF) {
  const out: { x: number; z: number }[] = [];
  for (let lz = -STRIP_LENGTH / 2; lz <= STRIP_LENGTH / 2; lz += 20)
    for (let lx = -half; lx <= half; lx += half / 2) out.push(stripToWorld(lx, lz));
  return out;
}

describe("the Tesla Speed Strip", () => {
  it("starts at Hank's Stunt Park (its begin is on the park's south fence, in a fence gap)", () => {
    const begin = stripToWorld(0, -STRIP_LENGTH / 2);
    expect(begin.z).toBeCloseTo(PARK.minZ + 3, 0);
    expect(FENCE_GAPS.south.some((g) => begin.x >= g.from && begin.x <= g.to)).toBe(true);
    // And the start line is a short drive from the park gate.
    expect(Math.hypot(STRIP_START_WORLD.x - PARK_ENTRY.x, STRIP_START_WORLD.z - PARK_ENTRY.z)).toBeLessThan(200);
  });

  it("the catch zone stops a 250 mph ride before the paving ends, even at full throttle", () => {
    let v = 250 / 2.237;
    let z = CATCH_ZONE_Z - 30;
    const dt = 1 / 60;
    for (let i = 0; i < 60 * 30 && v > 1; i++) {
      const w = stripToWorld(0, z);
      // Full throttle still pushes about 10 m/s² at most.
      v = Math.max(0, v + (10 - catchZoneDecel(w.x, w.z, v)) * dt);
      if (v <= CATCH_MIN_SPEED) break;
      z += v * dt;
    }
    expect(z).toBeLessThan(STRIP_LENGTH / 2);
    // Never touches a ride on the rest of the strip or a slow one.
    const mid = stripToWorld(0, 0);
    expect(catchZoneDecel(mid.x, mid.z, 100)).toBe(0);
  });

  it("is 1.8 km long and wide, with quarter-mile markers out to 1 mile", () => {
    expect(STRIP_LENGTH).toBeGreaterThanOrEqual(1800);
    expect(STRIP_HALF_WIDTH * 2).toBeGreaterThanOrEqual(16);
    expect(MILE_MARKERS.map((m) => m.label)).toEqual(["1/4 MILE", "1/2 MILE", "3/4 MILE", "1 MILE"]);
    expect(MILE_MARKERS[3].z - START_LINE_Z).toBeCloseTo(METERS_PER_MILE, 3);
    // Room past the 1 mile board: the catch zone (below) stops a 250 mph ride.
    expect(STRIP_LENGTH / 2 - MILE_MARKERS[3].z).toBeGreaterThan(150);
    // The Roadster reaches 245 mph in about 760 m: well before the end.
    expect(STRIP_LENGTH / 2 - START_LINE_Z).toBeGreaterThan(760 + 300);
  });

  it("turns strip meters into world meters and back", () => {
    const p = stripToWorld(3, -700);
    const back = worldToStrip(p.x, p.z);
    expect(back.x).toBeCloseTo(3, 6);
    expect(back.z).toBeCloseTo(-700, 6);
    expect(onSpeedStrip(p.x, p.z)).toBe(true);
  });

  it("is dead flat the whole way", () => {
    for (const p of samples()) expect(heightAt(p.x, p.z), JSON.stringify(p)).toBeCloseTo(STRIP_GROUND, 3);
  }, 60_000);

  it("is off every road, field, mud pit, the hub, lake, runway, station, stunt ramp, base and Mudfest", () => {
    for (const p of samples(STRIP_FLAT_HALF + 4)) {
      expect(isRoad(p.x, p.z), JSON.stringify(p)).toBe(false);
      for (const f of FIELDS)
        expect(p.x > f.rect.minX - 4 && p.x < f.rect.maxX + 4 && p.z > f.rect.minZ - 4 && p.z < f.rect.maxZ + 4).toBe(false);
      for (const m of MUD_PATCHES) expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeGreaterThan(m.radius + 10);
      expect(p.x >= hubBounds.minX && p.x <= hubBounds.maxX && p.z >= hubBounds.minZ && p.z <= hubBounds.maxZ).toBe(false);
      expect(Math.hypot(p.x - LAKE.x, p.z - LAKE.z)).toBeGreaterThan(LAKE.r + 30);
      expect(Math.abs(p.z - RUNWAY.z) < RUNWAY.width + 6 && Math.abs(p.x - RUNWAY.x) < RUNWAY.length / 2 + 6).toBe(false);
      for (const site of BUCKYS_SITES) expect(onBuckysLot(p.x, p.z, 10, site)).toBe(false);
      expect(inStuntArea(p.x, p.z, 10)).toBe(false);
      expect(distanceToArmyBase(p.x, p.z)).toBeGreaterThan(30);
      expect(inMudfest(p.x, p.z)).toBe(false);
      expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(1900);
    }
  }, 60_000);

  it("misses every jump ramp and the train line", () => {
    for (const r of JUMP_RAMPS) expect(onSpeedStrip(r.x, r.z, JUMP_RAMP_REACH + 4), JSON.stringify(r)).toBe(false);
    for (const p of [...trainLoopPoints(4000), ...trainSpurPoints(400), ...TRAIN_STATIONS])
      expect(onSpeedStrip(p.x, p.z, 20)).toBe(false);
  });

  it("leaves every landmark, plot, cabin, treestand, yard toy and GPS place alone", () => {
    const spots = [
      ...Object.values(LANDMARKS),
      ...LAND_PLOTS,
      ...CABINS,
      ...TREESTANDS,
      ...YARD_PROPS.map((y) => ({ x: y.x, z: y.z })),
      ...DESTINATIONS.filter((d) => d.id !== "speedStrip"),
    ];
    for (const s of spots) expect(onSpeedStrip(s.x, s.z, 20), JSON.stringify(s)).toBe(false);
  });

  it("is on the GPS, dropping you just behind the start line facing down the strip", () => {
    const dest = DESTINATIONS.find((d) => d.id === "speedStrip")!;
    expect(dest.label).toBe("Tesla Speed Strip");
    expect({ x: dest.x, z: dest.z }).toEqual(STRIP_START_WORLD);
    const local = worldToStrip(dest.x, dest.z);
    expect(local.z).toBeLessThan(START_LINE_Z);
    expect(onSpeedStrip(dest.x, dest.z)).toBe(true);
    // Heading points along +z of the strip.
    const ahead = { x: dest.x + Math.sin(STRIP_HEADING) * 100, z: dest.z + Math.cos(STRIP_HEADING) * 100 };
    expect(worldToStrip(ahead.x, ahead.z).z - local.z).toBeCloseTo(100, 3);
  });

  it("is in Help for a kid who wants to see 250 mph", () => {
    const answer = askHelp("where can i go 250 mph").best;
    expect(answer?.id).toBe("tesla-roadster");
    expect(answer?.steps.join(" ")).toMatch(/Tesla Speed Strip/);
    expect(askHelp("speed strip").best?.id).toBe("tesla-roadster");
  });
});
