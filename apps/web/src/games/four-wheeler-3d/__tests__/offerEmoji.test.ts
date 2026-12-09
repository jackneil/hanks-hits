import { describe, expect, it } from "vitest";
import { offerEmoji } from "../lib/offerEmoji";
import { STORE_CATALOGS } from "../lib/catalog";

// QA found every Flying Stuff card showed the same blank half-circle.
describe("shop card pictures", () => {
  it("gives aircraft, boats and rides a real picture", () => {
    expect(offerEmoji("vehicle", "plane")).toBe("✈️");
    expect(offerEmoji("vehicle", "jet")).toBe("✈️");
    expect(offerEmoji("vehicle", "heli")).toBe("🚁");
    expect(offerEmoji("vehicle", "chopper")).toBe("🚁");
    expect(offerEmoji("vehicle", "yacht")).toBe("🛥️");
    expect(offerEmoji("vehicle", "canoe")).toBe("🛶");
    expect(offerEmoji("vehicle", "truck")).toBe("🚗");
  });

  it("keeps the old marks for gear and bait", () => {
    expect(offerEmoji("gear", "rifle")).toBe("⌖");
    expect(offerEmoji("bait", "worms")).toBe("≈");
  });

  it("no Flying Stuff card is left with the blank half-circle", () => {
    for (const o of STORE_CATALOGS.flyStore)
      expect(o.emoji ?? offerEmoji(o.kind, o.key)).not.toBe("◒");
  });
});
