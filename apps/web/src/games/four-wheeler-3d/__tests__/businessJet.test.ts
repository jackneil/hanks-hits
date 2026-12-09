import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { AIRCRAFT_PADS } from "../lib/airport";
import { RUNWAY } from "../lib/landmarks";
import { boardReach, BOARD_REACH, transportTuning } from "../lib/transport";
import { transportParts } from "../components/models/transportBodies";
import { G700_LENGTH } from "../components/models/jetBody";

describe("the Gulfstream G700 business jet", () => {
  const t = transportTuning("jet");

  it("keeps the real jet's proportions at two-thirds size", () => {
    const s = t.length / G700_LENGTH;
    expect(s).toBeGreaterThan(0.6);
    expect(t.width / s).toBeCloseTo(31.4, 0);
    expect(t.deckHeight / s).toBeCloseTo(2.53, 1);
  });

  it("is modeled to its tuning: nose to tail, wingtip to wingtip, wheels on the ground", () => {
    const box = new THREE.Box3();
    for (const g of Object.values(transportParts("jet", false).body)) {
      g.computeBoundingBox();
      box.union(g.boundingBox!);
    }
    expect(box.max.z - box.min.z).toBeGreaterThan(t.length * 0.97);
    expect(box.max.z - box.min.z).toBeLessThan(t.length * 1.04);
    expect(box.max.x - box.min.x).toBeGreaterThan(t.width * 0.9);
    expect(box.max.x - box.min.x).toBeLessThan(t.width * 1.08);
    expect(box.min.y).toBeCloseTo(-t.deckHeight, 1);
  });

  it("parks clear of the runway and the biplane, close to the runway", () => {
    const jet = AIRCRAFT_PADS.jet,
      biplane = AIRCRAFT_PADS.biplane;
    const runwayNorthEdge = RUNWAY.z + RUNWAY.width / 2;
    // Nose toward the runway (heading PI faces -z) but not on it.
    expect(jet.z - t.length / 2).toBeGreaterThan(runwayNorthEdge);
    // Wingtip clear of the biplane's wingtip.
    const biplaneSpan = transportTuning("biplane").width;
    expect(jet.x - t.width / 2).toBeGreaterThan(biplane.x + biplaneSpan / 2 + 2);
    expect(Math.hypot(jet.x - RUNWAY.x, jet.z - RUNWAY.z)).toBeLessThan(40);
  });

  it("can be boarded from beside the body, past its solid wings", () => {
    expect(boardReach("jet")).toBeGreaterThan(Math.min(t.length, t.width) / 2);
    expect(boardReach("plane")).toBe(BOARD_REACH);
    expect(boardReach("atv")).toBe(BOARD_REACH);
  });
});
