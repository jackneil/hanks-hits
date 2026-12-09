import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { AIRCRAFT_PADS } from "../lib/airport";
import { RUNWAY } from "../lib/landmarks";
import { boardReach, BOARD_REACH, transportTuning } from "../lib/transport";
import { transportParts } from "../components/models/transportBodies";
import { G700_LENGTH } from "../components/models/jetBody";

describe("the Gulfstream G700 business jet", () => {
  const t = transportTuning("jet");

  it("is the real jet's size (Hank: about the same size as a real jet)", () => {
    expect(t.length).toBeCloseTo(G700_LENGTH, 1);
    expect(t.width).toBeCloseTo(31.4, 0);
    expect(t.deckHeight).toBeCloseTo(2.53, 1);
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

  it("parks on its own apron just south of the runway, clear of it", () => {
    const jet = AIRCRAFT_PADS.jet;
    const runwaySouthEdge = RUNWAY.z - RUNWAY.width / 2;
    // Nose east like the starter plane; wingtip clear of the runway.
    expect(jet.heading).toBeCloseTo(Math.PI / 2);
    expect(jet.z + t.width / 2).toBeLessThan(runwaySouthEdge);
    expect(Math.hypot(jet.x - RUNWAY.x, jet.z - RUNWAY.z)).toBeLessThan(65);
  });

  it("can be boarded from beside the body, past its solid wings", () => {
    expect(boardReach("jet")).toBeGreaterThan(Math.min(t.length, t.width) / 2);
    expect(boardReach("plane")).toBe(BOARD_REACH);
    expect(boardReach("atv")).toBe(BOARD_REACH);
  });
});
