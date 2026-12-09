import { describe, expect, it } from "vitest";

import { createAdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import {
  END_STOP_X,
  SHORE_STOP_X,
  TRACK_Z,
  TRAM_CRUISE,
  TRAM_LENGTH,
  TRAM_WIDTH,
  createTram,
  hopOffSpot,
  slipNumber,
  stepTram,
  stopX,
  trackBlocked,
  trackHeightAt,
  tramInteraction,
  tramLink,
  tramStops,
  type TramState,
} from "../lib/dockTram";
import { MARINA, SLIPS, dockSlotFor, hitsDock } from "../lib/marina";
import { boardReach, transportTuning } from "../lib/transport";
import { rideLabel } from "../lib/rideNames";
import { nearestInteraction } from "../lib/interactions";

/** Run the tram until it stops (or 2 minutes pass). */
function ride(t: TramState, to: number) {
  t.target = to;
  let top = 0,
    last = t.x,
    back = false,
    time = 0;
  while (t.target !== null && time < 120) {
    stepTram(t, 1 / 60, false);
    top = Math.max(top, t.speed);
    if ((t.x - last) * Math.sign(to - last) < -1e-9) back = true;
    last = t.x;
    time += 1 / 60;
  }
  return { top, back, time };
}

const boatAt = (id: string, type: string, x: number, z: number): FleetVehicle =>
  ({ ...createAdventureProgress().fleet["starter-boat"], id, type, position: { x, y: 0, z } }) as FleetVehicle;

describe("the Marina Express dock tram", () => {
  it("runs along the side of the dock, out of the walkway and clear of the boats", () => {
    expect(TRACK_Z - TRAM_WIDTH / 2).toBeGreaterThanOrEqual(MARINA.z - MARINA.width / 2);
    // The walkway beside it is at least 3 m wide.
    expect(MARINA.z + MARINA.width / 2 - (TRACK_Z + TRAM_WIDTH / 2)).toBeGreaterThan(2.9);
    for (let x = SHORE_STOP_X - TRAM_LENGTH / 2; x <= END_STOP_X + TRAM_LENGTH / 2; x += 1)
      expect(hitsDock(x, TRACK_Z, 0), `track at ${x}`).toBe(true);
    // A smooth ramp down the gangway: no step bigger than a few cm a meter.
    for (let x = MARINA.landX; x < MARINA.headX; x += 1)
      expect(Math.abs(trackHeightAt(x + 1) - trackHeightAt(x))).toBeLessThan(0.06);
  });

  it("glides to every slip and stops exactly there, then back to shore", () => {
    for (const slip of SLIPS) {
      const t = createTram();
      const out = ride(t, stopX(slip.x));
      expect(t.x, slip.id).toBe(stopX(slip.x));
      expect(t.speed).toBe(0);
      expect(out.back).toBe(false);
      expect(out.top).toBeLessThanOrEqual(TRAM_CRUISE + 1e-9);
      const home = ride(t, SHORE_STOP_X);
      expect(t.x).toBe(SHORE_STOP_X);
      expect(home.back).toBe(false);
    }
    // All the way to the end cruises at full speed and takes under a minute.
    const t = createTram();
    const end = ride(t, END_STOP_X);
    expect(end.top).toBeCloseTo(TRAM_CRUISE);
    expect(end.time).toBeLessThan(60);
  });

  it("hops you off right beside your boat, close enough to get in", () => {
    for (const slip of SLIPS) {
      const spot = hopOffSpot(stopX(slip.x));
      // On the walkway, beside the tram and on the deck.
      expect(spot.z - TRACK_Z).toBeGreaterThan(TRAM_WIDTH / 2);
      expect(hitsDock(spot.x, spot.z, 0)).toBe(true);
      // Every boat that fits this slip is within its "Get in" reach.
      for (const type of ["jetski", "boat", "fishingboat", "yacht"]) {
        const tune = transportTuning(type);
        if (tune.length > slip.length) continue;
        expect(Math.hypot(spot.x - slip.x, spot.z - slip.z), `${type} ${slip.id}`).toBeLessThanOrEqual(boardReach(type));
      }
    }
  });

  it("never moves while someone stands on the track in front of it", () => {
    const t = createTram();
    t.target = END_STOP_X;
    const kid = { x: SHORE_STOP_X + 4, z: TRACK_Z };
    expect(trackBlocked(t, kid)).toBe(true);
    for (let i = 0; i < 120; i++) stepTram(t, 1 / 60, trackBlocked(t, kid));
    expect(t.x).toBe(SHORE_STOP_X);
    expect(t.target).toBe(END_STOP_X);
    // Someone on the walkway beside it, or behind it, does not stop it.
    expect(trackBlocked(t, { x: SHORE_STOP_X + 4, z: TRACK_Z + 2.2 })).toBe(false);
    expect(trackBlocked(t, { x: SHORE_STOP_X - 4, z: TRACK_Z })).toBe(false);
    // Off the track, it goes.
    stepTram(t, 1 / 60, false);
    expect(t.x).toBeGreaterThan(SHORE_STOP_X);
  });

  it("lists only your own boats in the slips, by name and slip number", () => {
    const a = createAdventureProgress();
    const yacht = dockSlotFor("yacht", []),
      ski = dockSlotFor("jetski", [yacht]);
    a.fleet = {
      ...a.fleet,
      y: boatAt("y", "yacht", yacht.x, yacht.z),
      s: boatAt("s", "jetski", ski.x, ski.z),
      // Borrowed, out on the lake, and not a boat: never listed.
      "borrowed-x": boatAt("borrowed-x", "pontoon", SLIPS[12].x, SLIPS[12].z),
      far: boatAt("far", "canoe", -100, 100),
    };
    const stops = tramStops(a, SHORE_STOP_X);
    expect(stops.map((s) => s.boatId ?? s.id)).toEqual(["s", "y", "end"]);
    // Boats go by their real make and model, like everywhere else (lib/rideNames.ts).
    expect(stops[1].label).toBe(`${rideLabel("yacht")} · Slip ${slipNumber(yacht.slip!.id)}`);
    expect(stops[1].x).toBe(stopX(yacht.x));
    // From out on the dock it also offers the way back.
    expect(tramStops(a, END_STOP_X).at(-1)?.id).toBe("shore");
    // No boats: just the end of the dock.
    expect(tramStops({ fleet: {} }, SHORE_STOP_X).map((s) => s.id)).toEqual(["end"]);
  });

  it("offers Ride beside the tram, keeps the button in the seat, and calls it home", () => {
    tramLink.tram = createTram();
    tramLink.seat.active = false;
    const y = trackHeightAt(SHORE_STOP_X);
    expect(tramInteraction({ x: SHORE_STOP_X, y, z: TRACK_Z + 2 }, "foot")?.label).toBe("🚋 Ride the dock tram");
    expect(tramInteraction({ x: SHORE_STOP_X, y, z: TRACK_Z + 2 }, "vehicle")).toBeNull();
    // Beside your boat after hopping off, the boat's "Get in" (always within
    // its 8.4 m reach) is nearer than the tram's button.
    const near = tramInteraction({ x: SHORE_STOP_X, y, z: TRACK_Z + 1.4 }, "foot")!;
    expect(near.distance).toBeGreaterThan(8.4);
    const boat = { id: "y", label: "🚗 Get in yacht", icon: "↗", kind: "vehicle", distance: 8.1, ready: true };
    expect(nearestInteraction([near, boat])?.id).toBe("y");
    expect(nearestInteraction([near, null])?.id).toBe("tram:ride");
    tramLink.seat.active = true;
    expect(tramInteraction({ x: SHORE_STOP_X, y, z: TRACK_Z }, "foot")).toMatchObject({ distance: 0, ready: true });
    tramLink.seat.active = false;
    tramLink.tram.x = END_STOP_X;
    expect(tramInteraction({ x: SHORE_STOP_X, y, z: TRACK_Z + 2 }, "foot")?.label).toBe("🚋 Call the dock tram");
    tramLink.tram = createTram();
  });
});
