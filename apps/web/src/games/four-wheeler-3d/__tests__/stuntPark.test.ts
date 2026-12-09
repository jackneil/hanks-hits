/**
 * Hank's Stunt Park: where it is, how big, and that it leaves the rest of the
 * world alone (design/games/four-wheeler-3d-stunt-park.md).
 */
import { describe, expect, it } from "vitest";
import {
  CITY_BOUNDS,
  corridorLocal,
  corridorPoint,
  DIRT_HILLS,
  FENCE_GAPS,
  inPark,
  LAUNCH,
  PARK,
  PARK_ENTRY,
  PARK_GROUND,
  PARK_ROAD_END,
  parkFootprints,
  rectArea,
  SOUTH_LANES,
} from "../lib/stuntPark";
import { heightAt, isRoad } from "../lib/terrain";
import { MUD_PATCHES } from "../lib/activities";
import { FIELDS } from "../lib/fields";
import { hubBounds, LAKE, RUNWAY } from "../lib/landmarks";
import { BUCKYS_SITES, onBuckysLot } from "../lib/buckys";
import { DESTINATIONS } from "../lib/destinations";
import { distanceToArmyBase } from "../lib/armyBase";
import { inMudfest } from "../lib/mudfest";
import { noSignAreas } from "../lib/noSignAreas";
import { inStuntArea, LANDING_PAD_WORLD, STUNT_START_WORLD } from "../lib/stuntRamp";
import { SPEED_STRIP, STRIP_LENGTH, stripToWorld } from "../lib/speedStrip";
import { askHelp } from "../lib/helpTopics";
import { JUMP_RAMPS } from "../lib/jumpRamps";
import { chunkOrigin, propsForChunk } from "../lib/terrain";
import { WORLD } from "../lib/constants";
import { insideAnimalKeepOut, outsideAnimalKeepOut } from "../lib/armyBase";
import { inStuntClearing, LAUNCH_CATCH_D, launchCatchDecel, LAUNCH_LIP_D, LAUNCH_MAX_SPEED, LAUNCH_RAMP, PARK_CENTER } from "../lib/stuntPark";
import { worldToStrip } from "../lib/speedStrip";

const grid = (step: number, margin = 0) => {
  const out: { x: number; z: number }[] = [];
  for (let x = PARK.minX - margin; x <= PARK.maxX + margin; x += step)
    for (let z = PARK.minZ - margin; z <= PARK.maxZ + margin; z += step) out.push({ x, z });
  return out;
};

describe("Hank's Stunt Park: size and place", () => {
  it("is about the size of the city: grown to ~1.3x so every run-up and landing has safe room", () => {
    const town = noSignAreas().find((a) => a.id === "town")!;
    expect(town).toMatchObject({ minX: CITY_BOUNDS.minX, maxX: CITY_BOUNDS.maxX, minZ: CITY_BOUNDS.minZ, maxZ: CITY_BOUNDS.maxZ });
    const ratio = rectArea(PARK) / rectArea(CITY_BOUNDS);
    expect(ratio).toBeGreaterThanOrEqual(1.2);
    expect(ratio).toBeLessThanOrEqual(1.35);
  });

  it("has no tree or rock in the park, the wide band round it, or along the two corridors", () => {
    let checked = 0;
    for (let cx = 0; cx < WORLD.CHUNKS; cx++)
      for (let cz = 0; cz < WORLD.CHUNKS; cz++) {
        const o = chunkOrigin(cx, cz);
        if (Math.abs(o.x - PARK_CENTER.x) > 1300 || Math.abs(o.z - PARK_CENTER.z) > 1500) continue;
        const props = propsForChunk(cx, cz);
        for (const p of [...props.trees, ...props.rocks]) {
          checked++;
          expect(inStuntClearing(p.x, p.z, worldToStrip, STRIP_LENGTH), JSON.stringify(p)).toBe(false);
        }
      }
    expect(checked).toBeGreaterThan(100);
    // And the clearing really covers the band and both corridors.
    expect(inStuntClearing(PARK.maxX + 130, PARK_CENTER.z, worldToStrip, STRIP_LENGTH)).toBe(true);
    const far = corridorPoint(LAUNCH, 700, LAUNCH.half + 30);
    expect(inStuntClearing(far.x, far.z, worldToStrip, STRIP_LENGTH)).toBe(true);
    const end = stripToWorld(30, STRIP_LENGTH / 2 - 10);
    expect(inStuntClearing(end.x, end.z, worldToStrip, STRIP_LENGTH)).toBe(true);
  }, 120_000);

  it("keeps wild animals out of the park", () => {
    expect(insideAnimalKeepOut(PARK_CENTER.x, PARK_CENTER.z)).toBe(true);
    const out = outsideAnimalKeepOut(PARK_CENTER.x, PARK_CENTER.z);
    expect(inPark(out.x, out.z)).toBe(false);
  });

  it("grows from the Tesla half circle: the ramp, its lane and landing pad are inside", () => {
    for (const p of [STUNT_START_WORLD, LANDING_PAD_WORLD, { x: -505, z: -455 }]) expect(inPark(p.x, p.z), JSON.stringify(p)).toBe(true);
  });

  it("is level at the stunt field height, with its dirt hills on top", () => {
    for (const p of grid(10)) {
      if (DIRT_HILLS.some((h) => Math.hypot(p.x - h.x, p.z - h.z) < h.r)) continue;
      expect(heightAt(p.x, p.z), JSON.stringify(p)).toBeCloseTo(PARK_GROUND, 3);
    }
    for (const h of DIRT_HILLS) expect(heightAt(h.x, h.z)).toBeCloseTo(PARK_GROUND + h.h, 3);
  }, 60_000);

  it("cuts no road, field, mud pit, town, lake, runway, Bucky's, base or Mudfest", () => {
    for (const p of grid(6, 6)) {
      // (Only its own gate road, which arrives at the east gate.)
      const gateRoad = p.x > PARK.maxX && Math.abs(p.z - PARK_ROAD_END.z) < 10;
      if (!gateRoad) expect(isRoad(p.x, p.z), JSON.stringify(p)).toBe(false);
      for (const f of FIELDS) expect(p.x > f.rect.minX && p.x < f.rect.maxX && p.z > f.rect.minZ && p.z < f.rect.maxZ).toBe(false);
      for (const m of MUD_PATCHES) expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeGreaterThan(m.radius + 4);
      expect(p.x >= hubBounds.minX && p.x <= hubBounds.maxX && p.z >= hubBounds.minZ && p.z <= hubBounds.maxZ).toBe(false);
      expect(Math.hypot(p.x - LAKE.x, p.z - LAKE.z)).toBeGreaterThan(LAKE.r + 30);
      expect(Math.abs(p.z - RUNWAY.z) < RUNWAY.width + 6 && Math.abs(p.x - RUNWAY.x) < RUNWAY.length / 2 + 6).toBe(false);
      for (const site of BUCKYS_SITES) expect(onBuckysLot(p.x, p.z, 4, site)).toBe(false);
      expect(distanceToArmyBase(p.x, p.z)).toBeGreaterThan(30);
      expect(inMudfest(p.x, p.z)).toBe(false);
    }
  }, 60_000);

  it("keeps every feature inside the fence and apart from the others and the half circle", () => {
    const fps = parkFootprints();
    for (const f of fps) {
      expect(f.x - f.halfX, f.id).toBeGreaterThanOrEqual(PARK.minX);
      expect(f.x + f.halfX, f.id).toBeLessThanOrEqual(PARK.maxX);
      expect(f.z - f.halfZ, f.id).toBeGreaterThanOrEqual(PARK.minZ);
      expect(f.z + f.halfZ, f.id).toBeLessThanOrEqual(PARK.maxZ);
      // Off the Tesla half circle's own field.
      // A 5 x 5 grid over the whole footprint, not just its corners.
      for (let i = 0; i <= 4; i++)
        for (let j = 0; j <= 4; j++)
          expect(inStuntArea(f.x + (i / 2 - 1) * f.halfX, f.z + (j / 2 - 1) * f.halfZ, 2), f.id).toBe(false);
    }
    for (let i = 0; i < fps.length; i++)
      for (let j = i + 1; j < fps.length; j++) {
        const a = fps[i],
          b = fps[j];
        const apart = Math.abs(a.x - b.x) >= a.halfX + b.halfX || Math.abs(a.z - b.z) >= a.halfZ + b.halfZ;
        expect(apart, `${a.id} vs ${b.id}`).toBe(true);
      }
  });

  it("keeps the two south lanes open to the fence gaps", () => {
    for (const lane of SOUTH_LANES) {
      expect(FENCE_GAPS.south.some((g) => g.from <= lane.from && g.to >= lane.to), lane.id).toBe(true);
      for (const f of parkFootprints().filter((f) => f.id !== "monsterZone" && f.id !== "dirtTrack"))
        expect(f.x + f.halfX <= lane.from || f.x - f.halfX >= lane.to || f.z - f.halfZ > PARK.minZ + 40, `${lane.id} vs ${f.id}`).toBe(true);
    }
  });

  it("has a road from the ring road to its east gate, and is on the GPS and in Help", () => {
    expect(isRoad(PARK_ROAD_END.x + 4, PARK_ROAD_END.z)).toBe(true);
    const gps = DESTINATIONS.find((d) => d.id === "stuntPark")!;
    expect(gps).toBeDefined();
    expect(inPark(gps.x, gps.z)).toBe(true);
    expect({ x: gps.x, z: gps.z }).toEqual({ x: PARK_ENTRY.x, z: PARK_ENTRY.z });
    expect(askHelp("where can i do stunts").best?.id).toBe("stunt-park");
    expect(askHelp("loop the loop").best?.id).toBe("stunt-park");
  });
});

describe("the Long Launch and the Speed Strip leave from the park", () => {
  it("the end of the landing field stops a rolling ride before the edge", () => {
    const at = (d: number) => corridorPoint(LAUNCH, d);
    expect(launchCatchDecel(at(LAUNCH_LIP_D + 320).x, at(LAUNCH_LIP_D + 320).z, 30)).toBe(0);
    const c = at(LAUNCH_CATCH_D + 1);
    expect(launchCatchDecel(c.x, c.z, 30)).toBeGreaterThan(0);
    expect(launchCatchDecel(c.x, c.z, 2)).toBe(0);
    // From a 40 m/s roll-in, it stops inside the field.
    let v = 40,
      d = LAUNCH_CATCH_D;
    for (let i = 0; i < 2000 && v > 4; i++) {
      const q = at(d);
      v = Math.max(0, v - launchCatchDecel(q.x, q.z, v) / 60);
      d += v / 60;
    }
    expect(d).toBeLessThan(LAUNCH.length);
  });
  it("the fastest possible launch still lands inside the landing field", () => {
    // Off the lip at the capped speed and the lip angle, with no air drag at all.
    const v = LAUNCH_MAX_SPEED,
      vx = v * Math.cos(LAUNCH_RAMP.angle),
      vy = v * Math.sin(LAUNCH_RAMP.angle);
    const t = (vy + Math.sqrt(vy * vy + 2 * 9.81 * LAUNCH_RAMP.height)) / 9.81;
    const throwM = vx * t;
    expect(throwM).toBeGreaterThan(300); // "Launch 300 m!" can be done
    expect(throwM + 30).toBeLessThan(LAUNCH.length - LAUNCH_LIP_D); // with room to stop
    // A long, gentle curve: never more than about 4 g at the capped speed.
    const R = LAUNCH_RAMP.length / Math.sin(LAUNCH_RAMP.angle);
    expect((v * v) / R / 9.81).toBeLessThan(4.5);
  });
  it("no lone countryside jump ramp sits in the park or on the Long Launch", () => {
    for (const r of JUMP_RAMPS) {
      expect(inPark(r.x, r.z, 12), JSON.stringify(r)).toBe(false);
      const l = corridorLocal(LAUNCH, r.x, r.z);
      expect(Math.abs(l.o) <= LAUNCH.half + 12 && l.d >= -12 && l.d <= LAUNCH.length + 12).toBe(false);
    }
  });

  it("the Long Launch corridor is level, off every road, and inside the world", () => {
    for (let d = 0; d <= LAUNCH.length; d += 10)
      for (const o of [-LAUNCH.half, 0, LAUNCH.half]) {
        const p = corridorPoint(LAUNCH, d, o);
        expect(heightAt(p.x, p.z), `${d},${o}`).toBeCloseTo(PARK_GROUND, 3);
        if (!inPark(p.x, p.z)) expect(isRoad(p.x, p.z), `${d},${o}`).toBe(false);
        expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(1880);
      }
  });

  it("the Speed Strip and the Long Launch never cross", () => {
    for (let d = 0; d <= STRIP_LENGTH; d += 20) {
      const p = stripToWorld(0, -STRIP_LENGTH / 2 + d);
      const l = corridorLocal(LAUNCH, p.x, p.z);
      expect(Math.abs(l.o) > LAUNCH.half + 30 || l.d < -10 || l.d > LAUNCH.length + 30, `strip ${d}`).toBe(true);
    }
    expect(SPEED_STRIP.x).toBeLessThan(PARK.minX);
  });

  it("the Long Launch is on the GPS at the start of its run-up", () => {
    const gps = DESTINATIONS.find((d) => d.id === "longLaunch")!;
    expect(corridorLocal(LAUNCH, gps.x, gps.z).d).toBeCloseTo(8, 3);
  });
});
