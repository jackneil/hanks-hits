import { describe, expect, it } from "vitest";
import { rideKindSubtitle, rideLabel, rideSearchText, searchMatches } from "../lib/rideNames";

describe("store search finds rides by their everyday names", () => {
  const finds = (type: string, q: string) => searchMatches(`${rideLabel(type)} ${rideSearchText(type)}`, q);
  it("finds the Sunseeker as a yacht, a mega yacht and a boat", () => {
    for (const q of ["yacht", "Mega Yacht", "megayacht", "boat", "sunseeker"]) expect(finds("yacht", q), q).toBe(true);
    expect(finds("yacht", "helicopter")).toBe(false);
  });
  it("finds other rides by kind and nickname", () => {
    expect(finds("minifishingboat", "boat")).toBe(true);
    expect(finds("heli", "chopper")).toBe(true);
    expect(finds("jetski", "jet ski")).toBe(true);
  });
  it("shows the kind under a name that doesn't say it", () => {
    expect(rideKindSubtitle("yacht", rideLabel("yacht"))).toBe("Mega Yacht");
    expect(rideKindSubtitle("jetski", rideLabel("jetski"))).toBeUndefined();
  });
});
