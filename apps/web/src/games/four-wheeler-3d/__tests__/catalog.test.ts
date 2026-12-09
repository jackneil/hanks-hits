import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BAITS,
  findOffer,
  OFFERS,
  PHONE_APPS,
  resalePrice,
  STORE_CATALOGS,
} from "../lib/catalog";

const source = readFileSync(
  join(__dirname, "../../../../public/games/four-wheeler-adventure/index.html"),
  "utf8",
);
const sourceArray = (name: string) =>
  source.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\];`))![1];

describe("original game catalogs", () => {
  it("keeps every car and boat dealer type from the original", () => {
    for (const [constant, store] of [
      ["FOR_SALE", "dealership"],
      ["FOR_SALE_BOATS", "boatDealer"],
    ] as const) {
      const keys = [...sourceArray(constant).matchAll(/key:'([^']+)'/g)].map(
        (m) => m[1],
      );
      const actual = STORE_CATALOGS[store]
        // The Teslas (the showroom Roadster and Hank's Model S, X and Y) are
        // new in 3D, like the feeder.
        .filter((o) => !["feeder", "lumbertrailer", "tesla", "teslas", "teslax", "teslay", "cybertruck", "kingofsea", "yacht"].includes(o.key))
        .map((o) => o.key);
      expect(actual).toEqual(keys);
    }
  });
  it("ports all thirty Anything Store offers and their original prices", () => {
    const entries = [
      ...sourceArray("FOR_SALE_ANY").matchAll(
        /\['[^']+','([^']+)','([^']+)',(\d+)\]/g,
      ),
    ];
    expect(entries).toHaveLength(30);
    // The store still carries all thirty originals, plus the new bait & tackle shelf.
    expect(STORE_CATALOGS.anyStore.length).toBeGreaterThanOrEqual(
      entries.length,
    );
    for (const [, , originalKey, rawPrice] of entries) {
      const key =
        originalKey === "long"
          ? "trailer"
          : originalKey === "mega"
            ? "megatrailer"
            : originalKey;
      // Hank repriced the Aircraft Package: $1,000,000 for every aircraft.
      expect(findOffer(`anyStore:${key}`)?.price).toBe(
        key === "aircraft" ? 1_000_000 : Number(rawPrice),
      );
    }
  });
  it("keeps offer-specific prices and the original separate resale rule", () => {
    expect(findOffer("boatDealer:fishingboat")?.price).toBe(5000);
    expect(findOffer("anyStore:fishingboat")?.price).toBe(50000);
    expect(findOffer("boatDealer:megatrailer")?.price).toBe(5000);
    expect(findOffer("anyStore:megatrailer")?.price).toBe(10000);
    expect(resalePrice("fishingboat")).toBe(5000);
    expect(resalePrice("mower")).toBe(8000);
    expect(resalePrice("yacht")).toBe(10000000);
    expect(resalePrice("unknown")).toBe(0);
    expect(resalePrice("plow")).toBe(0);
  });
  it("has all original specialist shops and twelve phone destinations", () => {
    expect(STORE_CATALOGS.huntStore).toHaveLength(13);
    // Six original aircraft plus the 737 airliner.
    expect(STORE_CATALOGS.flyStore).toHaveLength(7);
    expect(STORE_CATALOGS.standStore).toHaveLength(2);
    expect(STORE_CATALOGS.saddleShop).toHaveLength(6);
    expect(STORE_CATALOGS.bucketShop).toHaveLength(8);
    expect(STORE_CATALOGS.bikeStore).toHaveLength(8);
    expect(PHONE_APPS.map((a) => a.label)).toEqual([
      "Amazon",
      "Hunting Sim",
      "Calculator",
      "GPS",
      "Maps",
      "Disney+",
      "YouTube",
      "Games",
      "Music",
      "Weather",
      "Fire Truck",
      "Photos",
      // Hank's Tesla app (shown on the phone once you own a Tesla).
      "Tesla",
    ]);
    expect(new Set(OFFERS.map((o) => o.id)).size).toBe(OFFERS.length);
    expect(OFFERS.every((o) => Number.isFinite(o.price) && o.price > 0)).toBe(
      true,
    );
  });
  it("retains the bait odds, including bad bait only catching little fish", () => {
    expect(BAITS.bad.chances).toEqual({
      little: 0.85,
      middle: 0,
      big: 0,
      huge: 0,
      rainbow: 0,
    });
    expect(BAITS.rainbow.price).toBe(100000);
    expect(Object.values(BAITS.rainbow.chances)).toEqual([
      0.98, 0.98, 0.98, 0.98, 0.98,
    ]);
  });
});

// Hank: "I don't see the mega yacht at the boat dealership."
describe("the Mega Yacht", () => {
  it("is sold at the Boat & Trailer dealer for $10,000,000", () => {
    const yacht = STORE_CATALOGS.boatDealer.find((o) => o.key === "yacht");
    expect(yacht?.price).toBe(10000000);
    expect(yacht?.kind).toBe("vehicle");
  });
  it("is still at the Anything Store too", () => {
    expect(STORE_CATALOGS.anyStore.some((o) => o.key === "yacht")).toBe(true);
  });
});
