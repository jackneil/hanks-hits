/**
 * Seasons, and what the weather does to the ground.
 *
 * Hank's rules:
 *   - "When it rains, all the dirt should turn into mud for one whole day."
 *     Dirt roads, trails and bare ground drive and look like mud while it
 *     rains and all through the next game day. Concrete and asphalt only get
 *     wet; grass only looks wet.
 *   - "When it snows, all the grass and all the trees should lose their
 *     leaves": the grass goes dead whitish-tan, the broadleaf trees drop
 *     their leaves onto the ground, and it all grows back in spring.
 *
 * The year is a simple cycle on the saved game-day counter (no new save
 * field): 7 days each of spring, summer, fall and winter. Winter days snow
 * a lot, summer days never snow.
 */

import type { Weather } from "./dayNight";

export const SEASONS = ["spring", "summer", "fall", "winter"] as const;
export type Season = (typeof SEASONS)[number];
export const SEASON_DAYS = 7;

/** Which season a game day falls in. Day 1 is the first day of spring. */
export function seasonOf(day: number): Season {
  const i = Math.floor((Math.max(1, Math.floor(day)) - 1) / SEASON_DAYS) % SEASONS.length;
  return SEASONS[i];
}

/** 0-based day inside its season. */
export function dayOfSeason(day: number): number {
  return (Math.max(1, Math.floor(day)) - 1) % SEASON_DAYS;
}

/**
 * How bare and dead the plants are, 0 green summer to 1 deep winter.
 * Fall turns the leaves and starts dropping them, winter is bare, spring
 * greens back up over its first few days. Any snowy day is full winter.
 */
export function dormancyFor(day: number, hour: number, weather: string): number {
  if (weather === "snowy") return 1;
  const season = seasonOf(day);
  const t = Math.min(1, (dayOfSeason(day) + hour / 24) / SEASON_DAYS);
  if (season === "winter") return 1;
  if (season === "fall") return 0.15 + 0.6 * t;
  if (season === "spring") return Math.max(0, 1 - t * 2.3);
  return 0;
}

/**
 * Tomorrow's weather for a given day. Winter mostly snows, summer never
 * does; the rest of the year keeps the old odds.
 */
export function rollSeasonWeather(rand: () => number, day: number): Weather {
  const roll = rand();
  const season = seasonOf(day);
  if (season === "winter") {
    if (roll < 0.55) return "snowy";
    if (roll < 0.82) return "sunny";
    if (roll < 0.94) return "foggy";
    return "rainy";
  }
  if (roll < 0.6) return "sunny";
  if (roll < 0.8) return "rainy";
  if (roll < 0.92 || season === "summer") return "foggy";
  return "snowy";
}

/**
 * Dirt is mud while it rains and for the whole next game day.
 * `lastRainDay` is the last game day it rained (saved; -1 for never).
 */
export function roadsMuddy(day: number, weather: string, lastRainDay: number): boolean {
  if (weather === "rainy") return true;
  return lastRainDay >= 1 && day - lastRainDay <= 1 && day >= lastRainDay;
}

/**
 * Live, unsaved: read by lib/surface.ts (grip) and the renderers. Written by
 * components/Weather.tsx from the saved day, weather and lastRainDay.
 */
export const weatherLive = {
  roadsMuddy: false,
  dormancy: 0,
};
