import { describe, expect, it } from "vitest";
import { hopsOffToAim, huntKeyWorks } from "../lib/hunting";

// Hank pressed G on his four-wheeler and nothing happened. G must always be
// heard; the other hunting keys still only work on foot.
describe("the G aim key", () => {
  it("is heard on a four-wheeler, a boat, a plane and on foot", () => {
    for (const mode of ["vehicle", "boat", "aircraft", "foot", "stand"] as const)
      expect(huntKeyWorks("scope", mode)).toBe(true);
  });

  it("keeps the other hunting keys to walking and tree stands", () => {
    expect(huntKeyWorks("corn", "aircraft")).toBe(false);
    expect(huntKeyWorks("corn", "foot")).toBe(true);
    expect(huntKeyWorks("grunt", "stand")).toBe(true);
  });

  it("hops you off a land ride to aim, but never out of a boat or plane", () => {
    expect(hopsOffToAim("vehicle")).toBe(true);
    expect(hopsOffToAim("boat")).toBe(false);
    expect(hopsOffToAim("aircraft")).toBe(false);
  });
});
