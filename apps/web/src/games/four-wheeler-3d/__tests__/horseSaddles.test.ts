import { describe, expect, it } from "vitest";
import { SADDLES } from "../lib/catalog";
import {
  SADDLE_STYLES,
  mountSpeedFactor,
  pickHorseToRide,
  pickHorseToSaddle,
  saddleStyle,
} from "../lib/life";
import type { Horse } from "../lib/adventureTypes";

const horse = (id: string, x: number, saddle: string | null = null): Horse => ({
  id,
  position: { x, y: 0, z: 0 },
  heading: 0,
  color: "#8b5a2b",
  saddle,
});
const player = { x: 0, z: 0 };

describe("horse pickers", () => {
  it("saddling targets the nearest horse that still needs a saddle", () => {
    const herd = [horse("a", 1, "saddle-western"), horse("b", 3)];
    expect(pickHorseToSaddle(herd, player)?.id).toBe("b");
  });
  it("riding picks the saddled horse even when an unsaddled one is closer", () => {
    const herd = [horse("a", 3, "saddle-western"), horse("b", 2)];
    expect(pickHorseToRide(herd, player)?.id).toBe("a");
  });
  it("riding picks the nearest saddled horse when several are saddled", () => {
    const herd = [
      horse("a", 5, "saddle-western"),
      horse("b", 2, "saddle-pink"),
    ];
    expect(pickHorseToRide(herd, player)?.id).toBe("b");
  });
  it("ignores horses beyond the range", () => {
    const herd = [horse("a", 20, "saddle-western"), horse("b", 20)];
    expect(pickHorseToRide(herd, player)).toBeNull();
    expect(pickHorseToSaddle(herd, player)).toBeNull();
  });
  it("returns null when nothing matches", () => {
    expect(pickHorseToRide([horse("b", 1)], player)).toBeNull();
    expect(
      pickHorseToSaddle([horse("a", 1, "saddle-black")], player),
    ).toBeNull();
  });
});

describe("saddle styles", () => {
  it("covers every saddle in the shop", () => {
    for (const label of SADDLES)
      expect(SADDLE_STYLES[`saddle-${label.toLowerCase()}`]).toBeDefined();
  });
  it("gives every saddle a different look", () => {
    const looks = Object.values(SADDLE_STYLES).map((s) => JSON.stringify(s));
    expect(new Set(looks).size).toBe(looks.length);
  });
  it("western has a horn and racing has a slim patched seat", () => {
    expect(SADDLE_STYLES["saddle-western"].horn).toBe(true);
    expect(SADDLE_STYLES["saddle-racing"].slim).toBe(true);
    expect(SADDLE_STYLES["saddle-racing"].patch).toBe(true);
    expect(SADDLE_STYLES["saddle-racing"].stirrups).toBe("short");
  });
  it("falls back for unknown or missing keys", () => {
    expect(saddleStyle(null).seat).toBeTruthy();
    expect(saddleStyle("saddle-mystery")).toEqual(saddleStyle(undefined));
  });
});

describe("mountSpeedFactor", () => {
  it("racing is the fastest", () => {
    expect(mountSpeedFactor("saddle-racing")).toBe(3.4);
  });
  it("show is a little quicker", () => {
    expect(mountSpeedFactor("saddle-show")).toBe(2.4);
  });
  it("every other saddle and no saddle stay at the normal speed", () => {
    for (const key of [
      "saddle-western",
      "saddle-brown",
      "saddle-black",
      "saddle-pink",
    ])
      expect(mountSpeedFactor(key)).toBe(2);
    expect(mountSpeedFactor(null)).toBe(2);
    expect(mountSpeedFactor(undefined)).toBe(2);
  });
});
