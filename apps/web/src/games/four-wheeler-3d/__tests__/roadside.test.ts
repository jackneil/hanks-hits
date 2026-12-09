/**
 * Hank: "Make the map awesome, not with stuff everywhere, but with just cool
 * stuff, and once in a while on a road and stuff like that."
 */
import { describe, expect, it } from "vitest";
import {
  FIND_REWARD,
  findLandmark,
  landmarksLabel,
  ROADSIDE_PAD,
  ROADSIDE_SPOTS,
  roadsideInteraction,
  TOWER_DECK,
} from "../lib/roadside";
import { distanceToRoad, heightAt } from "../lib/terrain";
import { waterDepthAt } from "../lib/water";
import { BUILDING_RECTS, inMudfest, inTown } from "../lib/roadNetwork";
import { CITY_BOUNDS, inPark } from "../lib/stuntPark";
import { insideArmyBase } from "../lib/armyBase";
import { MARINA } from "../lib/marina";
import { DESTINATIONS } from "../lib/destinations";
import { roadsideParts } from "../components/architecture/roadside";

describe("roadside cool spots", () => {
  it("has a dozen, every one at least 300 m from the next", () => {
    expect(ROADSIDE_SPOTS.length).toBeGreaterThanOrEqual(10);
    expect(ROADSIDE_SPOTS.length).toBeLessThanOrEqual(14);
    expect(new Set(ROADSIDE_SPOTS.map((s) => s.id)).size).toBe(ROADSIDE_SPOTS.length);
    for (const a of ROADSIDE_SPOTS)
      for (const b of ROADSIDE_SPOTS)
        if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.id} to ${b.id}`).toBeGreaterThanOrEqual(300);
  });

  it("sits beside a road (never on it), dry, and away from towns, parks, Mudfest, the army base and the Marina", () => {
    const pad = ROADSIDE_PAD.half;
    for (const s of ROADSIDE_SPOTS) {
      const road = distanceToRoad(s.x, s.z);
      expect(road, s.id).toBeGreaterThan(pad);
      expect(road, s.id).toBeLessThan(30);
      for (const [dx, dz] of [[-pad, -pad], [pad, -pad], [-pad, pad], [pad, pad]]) {
        expect(distanceToRoad(s.x + dx, s.z + dz), `${s.id} corner`).toBeGreaterThan(0.5);
        expect(waterDepthAt(s.x + dx, s.z + dz), `${s.id} corner`).toBe(0);
      }
      expect(inTown(s.x, s.z, 60), s.id).toBe(false);
      expect(inPark(s.x, s.z, 60), s.id).toBe(false);
      expect(inMudfest(s.x, s.z), s.id).toBe(false);
      expect(insideArmyBase(s.x, s.z, 60), s.id).toBe(false);
      expect(s.x > CITY_BOUNDS.minX - 60 && s.x < CITY_BOUNDS.maxX + 60 && s.z > CITY_BOUNDS.minZ - 60 && s.z < CITY_BOUNDS.maxZ + 60, s.id).toBe(false);
      expect(Math.hypot(s.x - MARINA.landX, s.z - MARINA.z) > 120 && Math.hypot(s.x - MARINA.tipX, s.z - MARINA.z) > 120, s.id).toBe(true);
      for (const b of BUILDING_RECTS) {
        const r = b.rect;
        expect(s.x > r.minX - 20 && s.x < r.maxX + 20 && s.z > r.minZ - 20 && s.z < r.maxZ + 20, `${s.id} in ${b.id}`).toBe(false);
      }
    }
  });

  it("stands on its own flat pad, and is pinned on the map as a cool spot", () => {
    for (const s of ROADSIDE_SPOTS) {
      const h = heightAt(s.x, s.z);
      for (const [dx, dz] of [[-4, -4], [4, 4], [4, -4], [-4, 4]]) expect(Math.abs(heightAt(s.x + dx, s.z + dz) - h), s.id).toBeLessThan(0.05);
      const pin = DESTINATIONS.find((d) => d.id === `spot-${s.id}`);
      expect(pin?.icon).toBe("⭐");
      expect(pin?.label).toMatch(/^Cool spot: /);
    }
  });

  it("is solid: every landmark has colliders", () => {
    for (const s of ROADSIDE_SPOTS) {
      const { parts, solids } = roadsideParts(s.kind);
      expect(parts.length, s.id).toBeGreaterThan(0);
      expect(solids.length, s.id).toBeGreaterThan(0);
      // Within the pad, so nothing sticks out over the road.
      for (const sd of solids) {
        const reach = Math.hypot(Math.abs(sd.center[0]) + sd.half[0], Math.abs(sd.center[2]) + sd.half[2]);
        expect(reach, `${s.id} solid`).toBeLessThan(ROADSIDE_PAD.half + ROADSIDE_PAD.skirt + 2);
      }
    }
    // The tower's deck is solid at deck height, so you can stand up there.
    const deck = roadsideParts("tower").solids.find((sd) => Math.abs(sd.center[1] + sd.half[1] - TOWER_DECK) < 0.01);
    expect(deck).toBeTruthy();
  });

  it("pays once when you find it, and counts toward the trophy", () => {
    const spot = ROADSIDE_SPOTS[0];
    const p = { money: 100, adventure: {} as { landmarksFound?: string[] } };
    expect(landmarksLabel(p.adventure)).toBe(`Landmarks found 0/${ROADSIDE_SPOTS.length}`);
    const found = findLandmark(p, spot.id);
    expect(found?.progress.money).toBe(100 + FIND_REWARD);
    expect(found?.message).toMatch(new RegExp(`Landmarks found 1/${ROADSIDE_SPOTS.length}`));
    expect(findLandmark(found!.progress, spot.id)).toBeNull();
    // All twelve says so.
    let q = found!.progress;
    for (const s of ROADSIDE_SPOTS.slice(1)) q = findLandmark(q, s.id)!.progress;
    expect(landmarksLabel(q.adventure)).toBe(`Landmarks found ${ROADSIDE_SPOTS.length}/${ROADSIDE_SPOTS.length}`);
  });

  it("offers Found it! nearby (on foot or riding), then Climb at the tower and Look at the overlook", () => {
    const g = () => 0;
    const tower = ROADSIDE_SPOTS.find((s) => s.kind === "tower")!;
    const look = ROADSIDE_SPOTS.find((s) => s.kind === "overlook")!;
    const at = (s: { x: number; z: number }, y = 0) => ({ x: s.x + 6, y, z: s.z });
    expect(roadsideInteraction(at(tower), "vehicle", {}, g)?.id).toBe(`roadside:find:${tower.id}`);
    expect(roadsideInteraction({ x: tower.x + 40, y: 0, z: tower.z }, "foot", {}, g)).toBeNull();
    const found = { landmarksFound: [tower.id, look.id] };
    expect(roadsideInteraction(at(tower), "foot", found, g)?.id).toBe(`roadside:climb:${tower.id}`);
    expect(roadsideInteraction(at(tower, TOWER_DECK + 0.3), "foot", found, g)?.id).toBe(`roadside:down:${tower.id}`);
    expect(roadsideInteraction(at(look), "foot", found, g)?.id).toBe(`roadside:look:${look.id}`);
    expect(roadsideInteraction(at(tower), "vehicle", found, g)).toBeNull();
  });
});
