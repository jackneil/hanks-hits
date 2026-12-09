import { describe, expect, it } from "vitest";
import {
  dormancyFor,
  roadsMuddy,
  rollSeasonWeather,
  seasonOf,
  SEASON_DAYS,
} from "../lib/weatherState";
import { rollWeather } from "../lib/dayNight";
import { driveSurfaceAt } from "../lib/surface";
import { weatherLive } from "../lib/weatherState";
import { roadInfluence } from "../lib/terrain";
import { mountainRoadKinds, mountainRoadPoints } from "../lib/roadNetwork";
import { adventureSchema } from "../lib/adventureSchema";
import { createAdventureProgress } from "../lib/adventureTypes";
import { migrateAdventure } from "../lib/migration";

describe("seasons", () => {
  it("cycles spring, summer, fall, winter on the game-day counter", () => {
    expect(seasonOf(1)).toBe("spring");
    expect(seasonOf(1 + SEASON_DAYS)).toBe("summer");
    expect(seasonOf(1 + 2 * SEASON_DAYS)).toBe("fall");
    expect(seasonOf(1 + 3 * SEASON_DAYS)).toBe("winter");
    expect(seasonOf(1 + 4 * SEASON_DAYS)).toBe("spring");
  });

  it("winter snows a lot and summer never does", () => {
    const winter = 1 + 3 * SEASON_DAYS,
      summer = 1 + SEASON_DAYS;
    let snowyWinter = 0,
      snowySummer = 0;
    for (let i = 0; i < 1000; i++) {
      const r = (i + 0.5) / 1000;
      if (rollSeasonWeather(() => r, winter) === "snowy") snowyWinter++;
      if (rollSeasonWeather(() => r, summer) === "snowy") snowySummer++;
    }
    expect(snowyWinter).toBeGreaterThan(450);
    expect(snowySummer).toBe(0);
    expect(rollWeather(() => 0.1, winter)).toBe("snowy");
  });

  it("plants go bare in winter or on any snowy day, and grow back in spring", () => {
    expect(dormancyFor(1 + SEASON_DAYS, 12, "sunny")).toBe(0);
    expect(dormancyFor(1 + 3 * SEASON_DAYS, 12, "sunny")).toBe(1);
    expect(dormancyFor(3, 12, "snowy")).toBe(1);
    const fallStart = dormancyFor(1 + 2 * SEASON_DAYS, 0, "sunny");
    const fallEnd = dormancyFor(3 * SEASON_DAYS, 23, "sunny");
    expect(fallEnd).toBeGreaterThan(fallStart);
    expect(dormancyFor(1 + 4 * SEASON_DAYS, 1, "sunny")).toBeGreaterThan(0.5);
    expect(dormancyFor(4 + 4 * SEASON_DAYS, 12, "sunny")).toBe(0);
  });
});

describe("mud after rain", () => {
  it("dirt is mud while it rains and for the whole next day, then dries", () => {
    expect(roadsMuddy(5, "rainy", -1)).toBe(true);
    expect(roadsMuddy(6, "sunny", 5)).toBe(true);
    expect(roadsMuddy(7, "sunny", 5)).toBe(false);
    expect(roadsMuddy(7, "sunny", -1)).toBe(false);
  });

  it("dirt roads drive like mud, concrete and asphalt stay grippy", () => {
    const pts = mountainRoadPoints();
    const kinds = mountainRoadKinds(pts);
    const concrete = pts[kinds.indexOf("concrete") + 2];
    expect(roadInfluence(concrete.x, concrete.z).kind).toBe("concrete");
    // A plain country dirt road (a cabin spoke, out east).
    let dirt: { x: number; z: number } | null = null;
    for (let x = 500; x < 900 && !dirt; x += 2)
      if (roadInfluence(x, x * 0.4142).kind === "dirt" && roadInfluence(x, x * 0.4142).t > 0.9)
        dirt = { x, z: x * 0.4142 };
    expect(dirt).not.toBeNull();
    weatherLive.roadsMuddy = false;
    expect(driveSurfaceAt(dirt!.x, dirt!.z)).toBe("dirt");
    expect(driveSurfaceAt(-417, -20)).toBe("asphalt");
    weatherLive.roadsMuddy = true;
    expect(driveSurfaceAt(dirt!.x, dirt!.z)).toBe("mud");
    expect(driveSurfaceAt(-417, -20)).toBe("asphalt");
    expect(driveSurfaceAt(concrete.x, concrete.z)).toBe("asphalt");
    weatherLive.roadsMuddy = false;
  });

  it("saves the last rainy day, and old saves start dry", () => {
    const a = createAdventureProgress();
    expect(a.lastRainDay).toBe(-1);
    a.lastRainDay = 12;
    expect(adventureSchema.safeParse(a).success).toBe(true);
    expect(migrateAdventure(JSON.parse(JSON.stringify(a))).lastRainDay).toBe(12);
    const old = createAdventureProgress() as unknown as Record<string, unknown>;
    delete old.lastRainDay;
    expect(migrateAdventure(old).lastRainDay).toBe(-1);
    a.lastRainDay = 5_000_000;
    expect(adventureSchema.safeParse(a).success).toBe(false);
  });
});
