import { describe, expect, it } from "vitest";
import {
  buildWildlife,
  stepWildlife,
  type AnimalType,
  type WildlifeAnimal,
  type WildlifeContext,
} from "../lib/hunting";
import {
  ANIMAL_FIELD_MARGIN,
  animalFieldBounds,
  hubBounds,
  insideAnimalField,
} from "../lib/landmarks";

const point = (x: number, z: number) => ({ x, y: 0, z });
const animal = (
  type: AnimalType,
  x: number,
  z: number,
  heading = 0,
): WildlifeAnimal => ({
  id: "animal-0",
  type,
  position: point(x, z),
  heading,
  speed: 0,
  targetSpeed: 0,
  turnIn: 100,
  calledFor: 0,
  woundedHoursLeft: 0,
  fleeFor: 0,
  trail: [],
  alive: true,
});
const context = (
  overrides: Partial<WildlifeContext> = {},
): WildlifeContext => ({
  player: point(1500, 1500),
  mode: "foot",
  camo: false,
  feeders: [],
  protected: false,
  ...overrides,
});
// A fixed "random" keeps wandering deterministic across runs.
const steady = () => 0.5;
const hubCenter = point(
  (hubBounds.minX + hubBounds.maxX) / 2,
  (hubBounds.minZ + hubBounds.maxZ) / 2,
);

describe("invisible animal force field", () => {
  it("sits about 100 feet outside the base on every side", () => {
    expect(ANIMAL_FIELD_MARGIN).toBe(30);
    expect(animalFieldBounds).toEqual({
      minX: hubBounds.minX - 30,
      maxX: hubBounds.maxX + 30,
      minZ: hubBounds.minZ - 30,
      maxZ: hubBounds.maxZ + 30,
    });
    expect(insideAnimalField(hubCenter.x, hubCenter.z)).toBe(true);
    expect(insideAnimalField(hubBounds.minX - 40, hubCenter.z)).toBe(false);
  });

  it("never lets an animal walking at the base end a step inside the field", () => {
    // One animal aimed at the base from each side, plus a hungry corn run.
    const runs: [number, number, number][] = [
      [animalFieldBounds.minX - 60, hubCenter.z, Math.PI / 2],
      [animalFieldBounds.maxX + 60, hubCenter.z, -Math.PI / 2],
      [hubCenter.x, animalFieldBounds.minZ - 60, 0],
      [hubCenter.x, animalFieldBounds.maxZ + 60, Math.PI],
    ];
    for (const [x, z, heading] of runs) {
      const walker = animal("deer", x, z, heading);
      const feeders = [
        {
          id: "f1",
          position: { ...hubCenter },
          label: "Bait",
          corn: 18,
          scented: true,
        },
      ];
      for (let i = 0; i < 400; i++) {
        stepWildlife([walker], context({ feeders }), 0.25, steady);
        expect(insideAnimalField(walker.position.x, walker.position.z)).toBe(
          false,
        );
      }
    }
  });

  it("ejects an animal that somehow starts inside the field within one step", () => {
    for (const start of [
      hubCenter,
      point(hubBounds.minX + 1, hubBounds.minZ + 1),
      point(hubBounds.maxX - 1, hubBounds.maxZ - 1),
    ]) {
      const stray = animal("wolf", start.x, start.z);
      stepWildlife([stray], context(), 0.25, steady);
      expect(insideAnimalField(stray.position.x, stray.position.z)).toBe(false);
    }
  });

  it("spawns zero animals inside the field", () => {
    for (const seed of [1987, 42]) {
      const all = buildWildlife(seed);
      expect(all).toHaveLength(1876);
      expect(
        all.filter((a) => insideAnimalField(a.position.x, a.position.z)),
      ).toHaveLength(0);
    }
  });

  it("keeps a wolf from ever catching a player standing inside the base", () => {
    const wolves = [
      animal("wolf", animalFieldBounds.minX - 5, hubCenter.z),
      animal("wolf", animalFieldBounds.maxX + 5, hubCenter.z),
      animal("wolf", hubCenter.x, animalFieldBounds.minZ - 5),
      animal("wolf", hubCenter.x, animalFieldBounds.maxZ + 5),
    ].map((w, i) => ({ ...w, id: `animal-${i}` }));
    for (let i = 0; i < 400; i++) {
      const caught = stepWildlife(
        wolves,
        context({ player: { ...hubCenter } }),
        0.25,
        steady,
      );
      expect(caught).toBeNull();
      for (const w of wolves) {
        expect(insideAnimalField(w.position.x, w.position.z)).toBe(false);
        expect(
          Math.hypot(w.position.x - hubCenter.x, w.position.z - hubCenter.z),
        ).toBeGreaterThan(30 / 18);
      }
    }
  });
});
