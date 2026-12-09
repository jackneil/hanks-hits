import { describe, expect, it } from "vitest";
import { createAdventureProgress } from "../lib/adventureTypes";
import {
  applyHuntingItem,
  BULLSEYE_PAY,
  coldShiver,
  COLD_SNOW,
  fireShot,
  GEAR_PACK_SIZES,
  MAX_TARGETS,
  targetHit,
  TARGET_HEIGHT,
  TARGET_PAY,
  TARGET_PICKUP_RANGE,
} from "../lib/hunting";
import { targetInteraction } from "../lib/interactions";
import { buyOffer } from "../lib/economy";
import { defaultProgress, type FourWheeler3dProgress } from "../lib/store";

const fresh = (): FourWheeler3dProgress => ({
  ...structuredClone(defaultProgress),
  adventure: createAdventureProgress(),
});
const point = (x = 1000, z = 1000) => ({ x, y: 0, z });
/** A hunter standing out in the woods with a rifle, bullets and targets. */
const ready = (over: Record<string, number> = {}): FourWheeler3dProgress => {
  const p = fresh();
  p.adventure.inventory = { rifle: 1, ammo: 5, target: 3, ...over };
  return p;
};

describe("practice targets", () => {
  it("buying Targets puts three in your bag", () => {
    const p = fresh();
    p.money = 100000;
    const bought = buyOffer(p, "huntStore:target", point(0, 0));
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    expect(bought.patch.adventure.inventory.target).toBe(
      GEAR_PACK_SIZES.target,
    );
  });

  it("sets one up where you stand, facing back at you", () => {
    const placed = applyHuntingItem(ready(), "target", point(), "foot", 0);
    expect(placed.ok).toBe(true);
    const targets = placed.progress.adventure.hunting.targets;
    expect(targets).toHaveLength(1);
    expect(targets[0].position).toEqual(point());
    expect(targets[0].heading).toBeCloseTo(Math.PI);
    expect(placed.progress.adventure.inventory.target).toBe(2);
  });

  it("asks you to buy some when your bag is empty", () => {
    const empty = applyHuntingItem(
      ready({ target: 0 }),
      "target",
      point(),
      "foot",
    );
    expect(empty.ok).toBe(false);
    expect(empty.message).toContain("Hunting Store");
  });

  it("never sets up more than the range holds", () => {
    const p = ready({ target: 99 });
    p.adventure.hunting.targets = Array.from(
      { length: MAX_TARGETS },
      (_, i) => ({ id: `target-${i}`, position: point(0, i), heading: 0 }),
    );
    const full = applyHuntingItem(p, "target", point(), "foot");
    expect(full.ok).toBe(false);
    expect(full.progress.adventure.hunting.targets).toHaveLength(MAX_TARGETS);
  });

  it("picks the nearest one back up when you walk to it", () => {
    const placed = applyHuntingItem(ready(), "target", point(), "foot", 0);
    const taken = applyHuntingItem(
      placed.progress,
      "target",
      point(1000 + TARGET_PICKUP_RANGE / 2, 1000),
      "foot",
    );
    expect(taken.ok).toBe(true);
    expect(taken.message).toContain("Picked up");
    expect(taken.progress.adventure.hunting.targets).toHaveLength(0);
    expect(taken.progress.adventure.inventory.target).toBe(3);
  });

  it("offers an E prompt to set one up and to pick one up", () => {
    const p = ready();
    expect(
      targetInteraction(
        point(),
        p.adventure.hunting,
        p.adventure.inventory,
        "foot",
      )?.label,
    ).toBe("Set up a target");
    p.adventure.hunting.targets = [
      { id: "target-1", position: point(), heading: 0 },
    ];
    expect(
      targetInteraction(
        point(),
        p.adventure.hunting,
        p.adventure.inventory,
        "foot",
      )?.label,
    ).toBe("Pick up target");
    expect(
      targetInteraction(
        point(),
        p.adventure.hunting,
        p.adventure.inventory,
        "vehicle",
      ),
    ).toBeNull();
  });

  it("finds the target a shot goes through, and how far off center", () => {
    const targets = [{ id: "target-1", position: point(0, 20), heading: 0 }];
    const origin = { x: 0, y: TARGET_HEIGHT, z: 0 };
    const middle = targetHit(targets, origin, { x: 0, y: 0, z: 1 });
    expect(middle?.target.id).toBe("target-1");
    expect(middle?.offset).toBeCloseTo(0);
    expect(middle?.distance).toBeCloseTo(20);
    // A shot a whole meter to the side sails past the face.
    expect(
      targetHit(
        targets,
        { x: 1, y: TARGET_HEIGHT, z: 0 },
        { x: 0, y: 0, z: 1 },
      ),
    ).toBeNull();
  });

  it("pays $25 for the center and $10 for anywhere else, and uses ammo", () => {
    const bullseye = fireShot(ready(), null, 0);
    expect(bullseye.outcome).toBe("practice");
    expect(bullseye.message).toBe(`Bullseye! +$${BULLSEYE_PAY}`);
    expect(bullseye.progress.money).toBe(defaultProgress.money + BULLSEYE_PAY);
    expect(bullseye.progress.adventure.hunting.targetBullseyes).toBe(1);
    expect(bullseye.progress.adventure.hunting.targetHits).toBe(1);
    expect(bullseye.progress.adventure.inventory.ammo).toBe(4);

    const edge = fireShot(bullseye.progress, null, 0.45);
    expect(edge.message).toBe(`Hit! +$${TARGET_PAY}`);
    expect(edge.progress.adventure.hunting.targetHits).toBe(2);
    expect(edge.progress.adventure.hunting.targetBullseyes).toBe(1);
  });

  it("cannot practice with an empty gun", () => {
    const dry = fireShot(ready({ ammo: 0 }), null, 0);
    expect(dry.outcome).toBe("no-ammo");
    expect(dry.progress.money).toBe(defaultProgress.money);
  });
});

describe("hand warmers", () => {
  const noon = 12,
    midnight = 23;
  it("makes cold hands shiver in the snow and in the dark", () => {
    const p = ready();
    expect(coldShiver(p.adventure, COLD_SNOW + 0.3, noon)).toBeGreaterThan(0);
    expect(coldShiver(p.adventure, 0, midnight)).toBeGreaterThan(0);
  });

  it("stays steady on a clear day", () => {
    expect(coldShiver(ready().adventure, 0, noon)).toBe(0);
  });

  it("steadies your aim once you own hand warmers", () => {
    const warm = ready({ warm: 1 });
    expect(coldShiver(warm.adventure, COLD_SNOW + 0.3, noon)).toBe(0);
    expect(coldShiver(warm.adventure, 0, midnight)).toBe(0);
  });
});
