import { describe, expect, it } from "vitest";
import {
  COW_RANGE,
  cowInteraction,
  horseInteraction,
  nearestInteraction,
  playAction,
  playInteraction,
} from "../lib/interactions";
import { PLAY_LOCATIONS } from "../lib/activities";
import { cowPoses } from "../lib/farmRuntime";
import type { Horse } from "../lib/adventureTypes";

const slide = PLAY_LOCATIONS.find((p) => p.id === "yard-slide")!;
const swings = PLAY_LOCATIONS.find((p) => p.id === "yard-swings")!;
const horseAt = (
  x: number,
  z: number,
  saddle: string | null = null,
): Horse => ({
  id: "horse-1",
  position: { x, y: 0, z },
  heading: 0,
  color: "#966342",
  saddle,
});

describe("yard toy prompts", () => {
  it("names the slide when you walk up to it", () => {
    const near = playInteraction({ x: slide.x, z: slide.z + 2 }, "foot");
    expect(near).toMatchObject({
      id: "yard-slide",
      kind: "play",
      label: "Ride the slide",
      ready: true,
    });
    expect(playAction("yard-slide")).toBe("activity:slide");
  });
  it("names the swings and knows their action", () => {
    expect(playInteraction({ x: swings.x, z: swings.z }, "foot")).toMatchObject(
      {
        label: "Swing on the swings",
      },
    );
    expect(playAction("yard-swings")).toBe("activity:swing");
  });
  it("says nothing on empty grass, in a vehicle, or for an unknown id", () => {
    expect(playInteraction({ x: 900, z: 900 }, "foot")).toBeNull();
    expect(playInteraction({ x: slide.x, z: slide.z }, "vehicle")).toBeNull();
    expect(playAction("nope")).toBeNull();
  });
});

describe("horse prompts", () => {
  const at = { x: 0, y: 0, z: 0 };
  it("offers a ride once the horse is saddled", () => {
    expect(
      horseInteraction(at, [horseAt(2, 0, "saddle-brown")], {}, "foot"),
    ).toMatchObject({ kind: "horse", label: "Ride the horse", ready: true });
  });
  it("offers to saddle up when you own a saddle", () => {
    expect(
      horseInteraction(at, [horseAt(2, 0)], { "saddle-brown": 1 }, "foot"),
    ).toMatchObject({ label: "Saddle up", ready: true });
  });
  it("explains a missing saddle instead of pretending", () => {
    expect(
      horseInteraction(at, [horseAt(2, 0)], { "saddle-brown": 0 }, "foot"),
    ).toMatchObject({ label: "Needs a saddle", ready: false });
  });
  it("stays quiet far from every horse and while riding something else", () => {
    expect(horseInteraction(at, [horseAt(40, 0)], {}, "foot")).toBeNull();
    expect(horseInteraction(at, [horseAt(2, 0)], {}, "vehicle")).toBeNull();
  });
  it("lets a ready prompt beat an unsaddled horse standing closer", () => {
    const horse = horseInteraction(at, [horseAt(1, 0)], {}, "foot");
    const toy = playInteraction({ x: slide.x, z: slide.z + 3 }, "foot");
    expect(nearestInteraction([horse, toy])?.kind).toBe("play");
  });
});

describe("prompt priority beside a parked ride", () => {
  const ride = (distance: number) => ({
    id: "starter-atv",
    label: "Ride atv",
    icon: "↗",
    kind: "vehicle" as const,
    distance,
    ready: true,
  });
  const slide = {
    id: "yard-slide",
    label: "Ride the slide",
    icon: "⇘",
    kind: "play" as const,
    distance: 5,
    ready: true,
  };
  it("lets the slide win when the quad is merely nearby", () => {
    expect(nearestInteraction([ride(3), slide])?.id).toBe("yard-slide");
  });
  it("still boards the quad when you are touching it", () => {
    expect(nearestInteraction([ride(1), slide])?.id).toBe("starter-atv");
  });
});

describe("cow milking prompt", () => {
  const bucket = { color: "#e0241f", colorName: "Red", fill: 0, uses: 0 };
  const cow = () => [...cowPoses.values()][0];
  const beside = () => ({ x: cow().position.x + 1, z: cow().position.z });

  it("offers a milking when you walk up to a cow with a bucket", () => {
    expect(cowInteraction(beside(), "foot", bucket, false)).toMatchObject({
      kind: "cow",
      label: "Milk the cow",
      ready: true,
    });
  });

  it("says you need a bucket when you have none", () => {
    expect(cowInteraction(beside(), "foot", null, false)).toMatchObject({
      label: "Needs a bucket",
      ready: false,
    });
  });

  it("offers to stop once the milking is running", () => {
    expect(cowInteraction(beside(), "foot", bucket, true)).toMatchObject({
      label: "Stop milking",
      ready: true,
    });
  });

  it("stays quiet from too far away, or from the seat of a ride", () => {
    // Well outside the pen, so no other cow in the herd answers instead.
    const far = { x: cow().position.x + 60, z: cow().position.z + 60 };
    expect(cowInteraction(far, "foot", bucket, false)).toBeNull();
    expect(COW_RANGE).toBeLessThan(8.4);
    expect(cowInteraction(beside(), "vehicle", bucket, false)).toBeNull();
  });

  it("never outranks the thing you are actually standing on", () => {
    const near = cowInteraction(beside(), "foot", bucket, false)!;
    const shop = {
      id: "shop",
      label: "Shop",
      icon: "S",
      kind: "destination",
      distance: 0.4,
      ready: true,
    };
    expect(nearestInteraction([near, shop])).toBe(shop);
  });
});

// Hank: tapping "Milk the cow" said "Stopped milking". It should say
// "Milking..." and take 5 seconds, and a double tap must not stop it.
describe("milking takes 5 seconds and says Milking", () => {
  it("fills in exactly 5 seconds", async () => {
    const { milkStep, MILK_SECONDS } = await import("../lib/milking");
    expect(MILK_SECONDS).toBe(5);
    let p = 0;
    for (let i = 0; i < 49; i++) p = milkStep(p, 0.1);
    expect(p).toBeLessThan(1);
    p = milkStep(p, 0.1);
    expect(p).toBeCloseTo(1, 5);
  });
  it("ignores a stop tap right after starting", async () => {
    const { canStopMilking, milkStep } = await import("../lib/milking");
    expect(canStopMilking(0)).toBe(false);
    expect(canStopMilking(milkStep(0, 0.3))).toBe(false);
    expect(canStopMilking(milkStep(0, 1))).toBe(true);
  });
  it("the cow prompt shows Milking with the progress", async () => {
    const bucket = { color: "#e0241f", colorName: "Red", fill: 0, uses: 0 };
    const cow = [...cowPoses.values()][0];
    const beside = { x: cow.position.x + 1, z: cow.position.z };
    expect(cowInteraction(beside, "foot", bucket, 0.4)).toMatchObject({
      label: "🥛 Milking... 40%",
      ready: true,
    });
  });
});
