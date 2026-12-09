import { describe, expect, it } from "vitest";
import { DOG_ON_FOOT, dogFollowOffset } from "../lib/dogFollow";
import { tuningFor } from "../lib/vehicles";

describe("the dog keeps out of the ride (QA: inside the Cybertruck bumper)", () => {
  it("walks at your heel on foot", () => {
    expect(dogFollowOffset("foot", "cybertruck")).toEqual(DOG_ON_FOOT);
  });
  it("stands past the back bumper and beside the side of every car", () => {
    for (const type of ["cybertruck", "tesla", "teslax", "atv", "semi", "kingofsea"]) {
      const c = tuningFor(type).chassis;
      const [x, , z] = dogFollowOffset("vehicle", type);
      expect(-z).toBeGreaterThan(c.length / 2 + 0.5);
      expect(x).toBeGreaterThan(c.width / 2 + 0.3);
    }
  });
});
