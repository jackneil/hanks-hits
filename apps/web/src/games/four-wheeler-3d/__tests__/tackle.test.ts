import { describe, expect, it } from "vitest";
import { FISH_TYPES } from "../lib/constants";
import {
  BAITS,
  BAIT_LIST,
  biteChance,
  countRods,
  RODS,
  ROD_KEYS,
} from "../lib/fishing";
import { STORE_CATALOGS } from "../lib/catalog";

const CLASSICS = [
  "cheap",
  "bad",
  "good",
  "mediocre",
  "pro",
  "ace",
  "rainbow",
] as const;
const tackle = BAIT_LIST.filter(
  (b) => !(CLASSICS as readonly string[]).includes(b.id),
);

describe("bait and tackle catalog", () => {
  it("keeps every bait id unique and lists a big pile of real tackle", () => {
    expect(new Set(BAIT_LIST.map((b) => b.id)).size).toBe(BAIT_LIST.length);
    expect(tackle.length).toBeGreaterThanOrEqual(36);
    expect(RODS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(RODS.map((r) => r.id)).size).toBe(RODS.length);
  });
  it("prices real tackle at the online price plus $200", () => {
    for (const bait of tackle) {
      expect(bait.realPrice).toBeGreaterThan(0);
      expect(bait.price).toBe(Math.round(bait.realPrice!) + 200);
    }
    for (const rod of RODS) expect(rod.price).toBe(rod.realPrice + 200);
  });
  it("keeps the original seven baits exactly as they were", () => {
    expect(BAITS.cheap.price).toBe(100);
    expect(BAITS.pro.price).toBe(10000);
    expect(BAITS.rainbow.price).toBe(100000);
    expect(biteChance("huge", "pro")).toBe(0.54);
    expect(biteChance("big", "bad")).toBe(0);
    expect(biteChance("rainbow", "rainbow")).toBe(0.98);
  });
  it("gives every new bait sane odds, an emoji and a kid-friendly blurb", () => {
    for (const bait of tackle) {
      expect(Object.keys(bait.chances).sort()).toEqual([...FISH_TYPES].sort());
      for (const type of FISH_TYPES) {
        expect(bait.chances[type]).toBeGreaterThanOrEqual(0);
        expect(bait.chances[type]).toBeLessThanOrEqual(0.95);
      }
      expect(bait.emoji.length).toBeGreaterThan(0);
      expect(bait.blurb.length).toBeGreaterThan(8);
    }
  });
  it("never lets cheap real tackle beat the classic expensive baits", () => {
    // Mediocre bait costs $4,000, so no $220 lure may match it on the big ones.
    const cap = BAITS.mediocre.chances;
    for (const bait of tackle) {
      expect(bait.chances.big).toBeLessThan(cap.big);
      expect(bait.chances.huge).toBeLessThan(cap.huge);
      expect(bait.chances.rainbow).toBeLessThan(cap.rainbow);
      expect(bait.chances.middle).toBeLessThanOrEqual(cap.middle);
      // Live bait may still be Cheap-bait good on little fish. That is the point of worms.
      expect(bait.chances.little).toBeLessThanOrEqual(
        BAITS.cheap.chances.little,
      );
    }
  });
  it("keeps worms best for little fish and big lures best for big fish", () => {
    expect(BAITS.nightcrawlers.chances.little).toBeGreaterThan(
      BAITS.swimbait.chances.little,
    );
    expect(BAITS.swimbait.chances.big).toBeGreaterThan(
      BAITS.nightcrawlers.chances.big,
    );
  });
  it("sorts the bait list cheapest first", () => {
    const prices = BAIT_LIST.map((b) => b.price);
    expect([...prices].sort((a, b) => a - b)).toEqual(prices);
  });
  it("sells every bait and rod at the Anything Store", () => {
    const keys = new Set(STORE_CATALOGS.anyStore.map((o) => o.key));
    for (const bait of BAIT_LIST) expect(keys.has(bait.id)).toBe(true);
    for (const key of ROD_KEYS) expect(keys.has(key)).toBe(true);
    const baitOffers = STORE_CATALOGS.anyStore.filter((o) => o.kind === "bait");
    expect(baitOffers).toHaveLength(BAIT_LIST.length);
    expect(baitOffers.every((o) => o.emoji && o.blurb)).toBe(true);
  });
  it("counts every rod you own as one more line", () => {
    expect(countRods({})).toBe(0);
    expect(countRods({ rod: 1 })).toBe(1);
    expect(countRods({ rod: 2, "rod-uglystik": 1, "rod-fly": 3 })).toBe(6);
    expect(countRods({ corn: 5 })).toBe(0);
  });
  it("uses the new lure odds when you cast with one", () => {
    expect(biteChance("huge", "whopper-plopper")).toBeGreaterThan(
      biteChance("huge", "nightcrawlers"),
    );
    expect(biteChance("little", "crickets")).toBeGreaterThan(
      biteChance("little", "swimbait"),
    );
    expect(biteChance("big", "rapala-shad-rap")).toBe(
      BAITS["rapala-shad-rap"].chances.big,
    );
  });
});
