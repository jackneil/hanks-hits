import { describe, expect, it } from "vitest";

import { createAdventureProgress } from "../lib/adventureTypes";
import { buyOffer, orderDelivery, advanceDelivery } from "../lib/economy";
import { OFFERS } from "../lib/catalog";
import {
  DOCK_RECTS,
  MARINA,
  MARINA_PIN,
  SLIPS,
  deckHeightAt,
  dockSlotFor,
  hitsDock,
  inSlip,
  marinaMessage,
  slipTier,
} from "../lib/marina";
import { marinaBlocks, createTransportState, stepTransport, transportTuning } from "../lib/transport";
import { waterDepthAt } from "../lib/water";
import { heightAt } from "../lib/terrain";
import { LANDMARKS } from "../lib/landmarks";
import { DESTINATIONS } from "../lib/destinations";
import { marinaParts } from "../components/architecture/marina";
import type { EconomyProgress } from "../lib/economy";

const BOATS = ["jetski", "canoe", "pontoon", "boat", "minifishingboat", "sailboat", "fishingboat", "tugboat", "yacht"];

const econ = (money: number): EconomyProgress =>
  ({ money, adventure: createAdventureProgress() }) as unknown as EconomyProgress;

const along = (x: number) => x - MARINA.headX;

describe("the Marina dock", () => {
  it("is really long, out over the water from the shore by the dock", () => {
    expect(MARINA.tipX - MARINA.landX).toBeGreaterThanOrEqual(150);
    expect(Math.hypot(MARINA.landX - LANDMARKS.dockLand.x, MARINA.z - LANDMARKS.dockLand.z)).toBeLessThan(30);
    expect(waterDepthAt(MARINA.tipX, MARINA.z)).toBeGreaterThan(3);
    // The gangway starts on dry land and every step stays above the ground.
    expect(waterDepthAt(MARINA.landX, MARINA.z)).toBe(0);
    for (let x = MARINA.landX + 0.5; x < MARINA.tipX; x += 1)
      expect(deckHeightAt(x), `x ${x}`).toBeGreaterThan(heightAt(x, MARINA.z) - 0.15);
    // Gentle steps a walker can climb.
    for (let x = MARINA.landX; x < MARINA.headX + 1; x += 0.25)
      expect(Math.abs(deckHeightAt(x + 0.25) - deckHeightAt(x))).toBeLessThan(0.12);
  });

  it("keeps clear of the fire hydrant and the starter boat", () => {
    expect(hitsDock(LANDMARKS.hydrant.x, LANDMARKS.hydrant.z, 3)).toBe(false);
    expect(hitsDock(LANDMARKS.dockWater.x, LANDMARKS.dockWater.z, 4)).toBe(false);
  });

  it("has solid deck, gangway and end railings to walk on", () => {
    const { solids, parts } = marinaParts();
    expect(parts.length).toBeLessThan(12);
    const under = (x: number) =>
      solids.some(
        (s) =>
          Math.abs(x - s.center[0]) <= s.half[0] &&
          Math.abs(MARINA.z - s.center[2]) <= s.half[2] &&
          Math.abs(s.center[1] + s.half[1] - deckHeightAt(x)) < 0.02,
      );
    for (let x = MARINA.landX + 0.3; x < MARINA.tipX - 0.2; x += 2) expect(under(x), `deck at ${x}`).toBe(true);
    // A railing across the far end.
    expect(solids.some((s) => Math.abs(s.center[0] - MARINA.tipX) < 0.2 && s.half[2] >= MARINA.tipWidth / 2 - 0.1)).toBe(true);
    expect(DESTINATIONS.some((d) => d.id === "marina" && d.x === MARINA_PIN.x)).toBe(true);
  });

  it("puts small boats near the shore and the biggest at the back", () => {
    const order = BOATS.map((t) => along(dockSlotFor(t, []).x));
    for (let i = 1; i < BOATS.length; i++)
      if (slipTier(BOATS[i]) > slipTier(BOATS[i - 1])) expect(order[i], BOATS[i]).toBeGreaterThan(order[i - 1]);
    const yacht = dockSlotFor("yacht", []);
    expect(yacht.slip?.tier).toBe(3);
    expect(Math.max(...SLIPS.map((s) => s.x))).toBe(yacht.x);
    expect(yacht.heading).toBeCloseTo(Math.PI / 2);
  });

  it("never puts two boats in one slip, and anchors out when full", () => {
    const taken: { x: number; z: number }[] = [];
    for (let i = 0; i < SLIPS.length + 3; i++) {
      // Jet skis fit any slip, so they fill every one before anchoring out.
      const s = dockSlotFor(i < 9 ? BOATS[i] : "jetski", taken);
      expect(taken.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > 4)).toBe(true);
      taken.push(s);
    }
    expect(taken.filter((t) => SLIPS.some((s) => inSlip(s, t)))).toHaveLength(SLIPS.length);
  });

  it("has deep enough water under every slip, and room beside the dock", () => {
    for (const s of SLIPS) {
      let min = Infinity;
      for (const dx of [-s.length / 2 + 0.5, 0, s.length / 2 - 0.5])
        for (const dz of [-s.beam / 2, 0, s.beam / 2]) min = Math.min(min, waterDepthAt(s.x + dx, s.z + dz));
      expect(min, s.id).toBeGreaterThanOrEqual(s.minDepth);
    }
    // Each boat fits its slip without touching the dock.
    for (const t of BOATS) {
      const s = dockSlotFor(t, []);
      const tune = transportTuning(t);
      expect(tune.length, t).toBeLessThanOrEqual(s.slip!.length);
      expect(marinaBlocks(s.x, s.z, s.heading, tune), t).toBe(false);
    }
  });

  it("stops a boat that drives into the dock", () => {
    const s = createTransportState(-250, 0, MARINA.z + 12, Math.PI);
    s.speed = 6;
    const input = { throttle: 1, steer: 0, brake: 0, handbrake: false, jump: false, horn: false, reset: false, camera: false, interact: false, nos: false, lumber: false };
    for (let i = 0; i < 300; i++) stepTransport(s, "boat", input, 1 / 60, heightAt, 0, false);
    expect(DOCK_RECTS.some((d) => s.x > d.minX && s.x < d.maxX && s.z > d.minZ && s.z < d.maxZ)).toBe(false);
    expect(s.z).toBeGreaterThan(MARINA.z);
  });

  it("parks a bought Mega Yacht at the end of the dock", () => {
    const offer = OFFERS.find((o) => o.key === "yacht")!;
    const r = buyOffer(econ(offer.price + 1), offer.id, { x: -380, y: 2, z: 30 });
    if (!r.ok) throw new Error(r.message);
    const fleet = Object.values(r.patch.adventure!.fleet);
    const yacht = fleet.find((v) => v.type === "yacht")!;
    const slot = dockSlotFor("yacht", []);
    expect(yacht.position).toMatchObject({ x: slot.x, z: slot.z });
    expect(yacht.heading).toBeCloseTo(Math.PI / 2);
    // Too big for a trailer: no trailer comes with it.
    expect(fleet.some((v) => v.cargo.includes(yacht.id))).toBe(false);
    expect(r.message).toBe("🛥️ Your Mega Yacht is waiting at the end of the dock!");
    expect(marinaMessage("yacht", "Mega Yacht")).toBe(r.message);
  });

  it("delivers a small boat to its slip near the shore", () => {
    const offer = OFFERS.find((o) => o.key === "jetski")!;
    let p = econ(offer.price * 3);
    const o = orderDelivery(p, offer.id);
    if (!o.ok) throw new Error(o.message);
    p = { ...p, ...o.patch } as EconomyProgress;
    const d = advanceDelivery(p, 999, { x: 400, y: 0, z: 400 });
    if (!d.ok) throw new Error(d.message);
    const ski = Object.values(d.patch.adventure!.fleet).find((v) => v.type === "jetski")!;
    const slip = SLIPS.find((s) => inSlip(s, ski.position))!;
    expect(slip.tier).toBe(0);
  });
});
