/**
 * GPU memory: the mini Bucky's, the Speed Strip and the Cybertruck's vault
 * cover build their meshes once and share them, so mounting them again
 * (driving away and back, reloading the world) never piles up new copies.
 */
import { describe, expect, it } from "vitest";
import { stationPartsFor } from "../components/Buckys";
import { stripBoards, stripParts } from "../components/SpeedStrip";
import { vaultCover } from "../components/models/CybertruckExtras";
import { MINI_BUCKYS_SITES } from "../lib/buckys";

describe("shared meshes are built once", () => {
  it("each mini Bucky's reuses the same meshes every mount", () => {
    for (const site of MINI_BUCKYS_SITES) expect(stationPartsFor(site)).toBe(stationPartsFor(site));
  });
  it("the Speed Strip reuses its strip (and paints its boards once, in the browser)", () => {
    expect(stripParts()).toBe(stripParts());
    expect(typeof stripBoards).toBe("function");
  });
  it("every Cybertruck shares one vault cover", () => {
    expect(vaultCover().geometry).toBe(vaultCover().geometry);
  });
});
