import { describe, expect, it } from "vitest";
import {
  aimedShot,
  heldKillsValue,
  killValue,
  rayHitsAnimal,
  type WildlifeAnimal,
} from "../lib/hunting";
import { parseAim } from "../lib/scopeAim";

// Hank: "Wherever the crosshairs are aimed, the bullet should go exactly
// where they're aimed, nowhere else."
const deer = (x: number, z: number, heading = 0): WildlifeAnimal => ({
  id: "animal-1",
  type: "deer",
  position: { x, y: 0, z },
  heading,
  speed: 0,
  targetSpeed: 0,
  turnIn: 100,
  calledFor: 0,
  alive: true,
  woundedHoursLeft: 0,
  fleeFor: 0,
  trail: [],
});
const eye = { x: 0, y: 1.05, z: 0 };
const ahead = { x: 0, y: 0, z: 1 };

describe("the shot goes exactly through the crosshair", () => {
  it("hits a deer standing sideways right in front of the scope", () => {
    // Facing +x, so its long body crosses the line of fire.
    const t = rayHitsAnimal("deer", Math.PI / 2, { x: 0, y: 0, z: 20 }, eye, ahead);
    expect(t).not.toBeNull();
    expect(t!).toBeGreaterThan(19);
    expect(t!).toBeLessThan(20);
  });

  it("misses when the crosshair is just off the animal's body", () => {
    // Sideways deer, line passes 1.2 m above its back.
    const high = { x: 0, y: 2.6, z: 0 };
    expect(
      rayHitsAnimal("deer", Math.PI / 2, { x: 0, y: 0, z: 20 }, high, ahead),
    ).toBeNull();
    // Facing us, line passes 1 m to the side.
    expect(
      rayHitsAnimal("deer", Math.PI, { x: 1, y: 0, z: 20 }, eye, ahead),
    ).toBeNull();
  });

  it("counts the head and the legs, not just a ball in the middle", () => {
    // Deer facing +x: its head is about 0.95 m along +x from its middle.
    const head = { x: 0.95, y: 1.75, z: 0 };
    expect(
      rayHitsAnimal("deer", Math.PI / 2, { x: 0, y: 0, z: 20 }, head, ahead),
    ).not.toBeNull();
    const leg = { x: 0.5, y: 0.3, z: 0 };
    expect(
      rayHitsAnimal("deer", Math.PI / 2, { x: 0, y: 0, z: 20 }, leg, ahead),
    ).not.toBeNull();
  });

  it("aims at where the animal is drawn, not where the game thinks it is", () => {
    const d = deer(5, 20, Math.PI / 2);
    // Drawn right in front of the crosshair even though its logic spot is 5 m off.
    const hit = aimedShot([d], eye, ahead, () => 0, 250, () => ({
      x: 0,
      y: 0,
      z: 20,
    }));
    expect(hit?.animal.id).toBe("animal-1");
    expect(aimedShot([d], eye, ahead, () => 0, 250, () => null)).toBeNull();
  });

  it("reads the aim line saved at the click and rejects broken ones", () => {
    const ray = parseAim(
      JSON.stringify({
        x: 0,
        y: 0,
        ray: { origin: { x: 1, y: 2, z: 3 }, direction: { x: 0, y: 0, z: 5 } },
      }),
    );
    expect(ray).toEqual({
      origin: { x: 1, y: 2, z: 3 },
      direction: { x: 0, y: 0, z: 1 },
    });
    expect(parseAim(JSON.stringify({ x: 0, y: 0, ray: null }))).toBeNull();
    expect(parseAim("not json")).toBeNull();
    expect(
      parseAim(
        JSON.stringify({
          ray: { origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 } },
        }),
      ),
    ).toBeNull();
  });
});

describe("selling what the dog fetched keeps the same prices", () => {
  it("adds up each animal at its usual price", () => {
    expect(killValue("deer")).toBe(4000);
    expect(killValue("wolf")).toBe(30000);
    expect(killValue("bat")).toBe(8000);
    expect(heldKillsValue({ deer: 2, wolf: 1, nonsense: 5 })).toBe(38000);
    expect(heldKillsValue({})).toBe(0);
  });
});

describe("nothing invisible blocks a shot", () => {
  it("lets only fixed solid scenery stop the bullet", async () => {
    const { SHOT_BLOCKER_FILTER } = await import("../lib/hunting");
    const EXCLUDE_FIXED = 1,
      EXCLUDE_KINEMATIC = 2,
      EXCLUDE_DYNAMIC = 4,
      EXCLUDE_SENSORS = 8;
    // The hunter's own body is kinematic: it must never block the shot.
    expect(SHOT_BLOCKER_FILTER & EXCLUDE_KINEMATIC).toBeTruthy();
    expect(SHOT_BLOCKER_FILTER & EXCLUDE_DYNAMIC).toBeTruthy();
    expect(SHOT_BLOCKER_FILTER & EXCLUDE_SENSORS).toBeTruthy();
    // Hills, trees and buildings still do.
    expect(SHOT_BLOCKER_FILTER & EXCLUDE_FIXED).toBe(0);
  });
});

describe("ammo words read right", () => {
  it("says 1 bullet but 2 bullets", async () => {
    const { ammoWord } = await import("../lib/hunting");
    expect(ammoWord("rifle", 1)).toBe("bullet");
    expect(ammoWord("rifle", 2)).toBe("bullets");
    expect(ammoWord("rifle", 0)).toBe("bullets");
    expect(ammoWord("bow", 1)).toBe("arrow");
  });
});
