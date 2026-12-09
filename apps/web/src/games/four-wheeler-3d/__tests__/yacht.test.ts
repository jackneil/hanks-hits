import { describe, expect, it } from "vitest";

import { createAdventureProgress, type AdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import {
  YACHT_TOYS,
  clampOnDeck,
  deckLimits,
  ferryShorePoint,
  helipadWorld,
  sternWorld,
  homeApproach,
  toyAboard,
  toySpot,
  toysAboard,
  yachtButtons,
  yachtOfToy,
  waterWaypoint,
} from "../lib/yacht";
import { FERRY_LOAD_SECONDS, HOME_TIMEOUT, ferryPhase, flyHomeStep, flyHomeTrip, landStep, sailHomeStep } from "../lib/yachtTrip";
import { dockSlotFor, hitsDock } from "../lib/marina";
import {
  createTransportState,
  launchYachtToy,
  loadYachtToy,
  marinaBlocks,
  stepTransport,
  transportTuning,
  yachtToyId,
} from "../lib/transport";
import { heightAt } from "../lib/terrain";
import { sellVehicle } from "../lib/economy";
import { LAKE } from "../lib/landmarks";
import { MARINA } from "../lib/marina";
import { YACHT_ROOM, yachtInterior } from "../components/architecture/yachtInterior";

const IDLE = { throttle: 0, steer: 0, brake: 0, handbrake: false, jump: false, horn: false, reset: false, camera: false, interact: false, nos: false, lumber: false };

/** A save with a Mega Yacht out on the lake (and the starter rides). */
function withYacht(x = 120, z = 90, heading = 0.4): { a: AdventureProgress; yacht: FleetVehicle } {
  const a = createAdventureProgress();
  const yacht: FleetVehicle = { ...a.fleet["starter-boat"], id: "y1", type: "yacht", position: { x, y: 0, z }, heading, parked: true, cargo: [] };
  a.fleet.y1 = yacht;
  a.activeVehicleId = "y1";
  return { a, yacht };
}

const ids = (b: { id: string }[]) => b.map((x) => x.id);

describe("the Mega Yacht's buttons", () => {
  it("shows deck, cabin and a swap for every toy aboard while driving it", () => {
    const { a } = withYacht();
    expect(ids(yachtButtons(a, "boat", { x: 0, z: 0 }))).toEqual([
      "deck",
      "cabin",
      ...YACHT_TOYS.map((t) => `swap:${t.type}`),
    ]);
    const labels = yachtButtons(a, "boat", { x: 0, z: 0 }).map((b) => b.label);
    expect(labels).toContain("🚶 Get on deck");
    expect(labels).toContain("🛋️ Go in cabin");
    expect(labels).toContain("🔁 Swap to Helicopter");
    // On deck it offers the helm instead of the deck; in the cabin, the way out.
    expect(ids(yachtButtons(a, "deck", { x: 0, z: 0 }))[0]).toBe("helm");
    expect(yachtButtons(a, "interior", { x: 0, z: 0 }, null, { id: "y1", kind: "yacht" }).map((b) => b.label)).toEqual([
      "🚶 Go out on deck",
      "🛥️ Drive the yacht",
    ]);
  });

  it("drops a toy's swap once it's out, and shows Go home (and Land) on it", () => {
    const { a, yacht } = withYacht();
    const out = launchYachtToy(a, yacht.id, "heli", heightAt);
    if (!out.ok) throw new Error(out.message);
    const b = out.adventure;
    expect(toyAboard(b, b.fleet.y1, "heli")).toBe(false);
    expect(toysAboard(b, b.fleet.y1)).not.toContain("heli");
    const heliId = yachtToyId("y1", "heli");
    expect(yachtOfToy(b, heliId)?.toy.type).toBe("heli");
    expect(yachtButtons(b, "aircraft", { x: 0, z: 0 }).map((x) => x.label)).toEqual(["🛬 Land", "🏠 Go home"]);
    expect(yachtButtons(b, "aircraft", { x: 0, z: 0 }, { toyId: heliId })[0].action).toBe("yacht:stop");
    // Back at the helm of the yacht, the helicopter is no longer offered.
    const atHelm = { ...b, activeVehicleId: "y1" };
    expect(ids(yachtButtons(atHelm, "boat", { x: 0, z: 0 }))).not.toContain("swap:heli");
    const ski = launchYachtToy(atHelm, "y1", "jetski", heightAt);
    if (!ski.ok) throw new Error(ski.message);
    expect(ids(yachtButtons(ski.adventure, "boat", { x: 0, z: 0 }))).toEqual(["home"]);
  });

  it("offers Get on deck when you stand beside the parked yacht", () => {
    const { a, yacht } = withYacht();
    a.activeVehicleId = null;
    expect(yachtButtons(a, "foot", { x: yacht.position.x + 6, z: yacht.position.z })[0]).toMatchObject({
      action: "yacht:deck",
      payload: "y1",
    });
    expect(yachtButtons(a, "foot", { x: yacht.position.x + 40, z: yacht.position.z })).toEqual([]);
  });
});

describe("walking the deck", () => {
  it("keeps you on the deck and never overboard", () => {
    const lim = deckLimits("yacht");
    for (const [x, z] of [
      [50, 0],
      [-50, 0],
      [0, 80],
      [0, -80],
      [9, -30],
    ]) {
      const p = clampOnDeck("yacht", x, z);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(lim.halfX);
      expect(p.z).toBeGreaterThanOrEqual(lim.back);
      expect(p.z).toBeLessThanOrEqual(lim.front);
    }
    // The deck is wide enough to really walk around: most of the hull.
    const t = transportTuning("yacht");
    expect(lim.halfX * 2).toBeGreaterThan(t.width * 0.8);
    expect(lim.front - lim.back).toBeGreaterThan(t.length * 0.75);
  });

  it("walks around the toys standing on the deck, not through them", () => {
    for (const toy of ["jetski", "minifishingboat", "utv"]) {
      const s = toySpot(toy);
      const p = clampOnDeck("yacht", s.x, s.z, [toy]);
      expect(Math.abs(p.x - s.x) >= s.half[0] + 0.3 || Math.abs(p.z - s.z) >= s.half[1] + 0.3, toy).toBe(true);
      // Every toy stands on the walkable deck (except the heli, up on its pad).
      const lim = deckLimits("yacht");
      expect(Math.abs(s.x)).toBeLessThan(lim.halfX);
    }
    // When the toy is out, its spot is free to walk on.
    const s = toySpot("utv");
    expect(clampOnDeck("yacht", s.x, s.z, [])).toEqual({ x: s.x, z: s.z });
  });
});

describe("toys going home", () => {
  it("flies the helicopter home from far away and sets it down on the yacht's pad", () => {
    const { a, yacht } = withYacht();
    const pad = helipadWorld(yacht);
    const tune = transportTuning("heli");
    const target = { ...pad, y: pad.y + tune.deckHeight };
    // Start over land, across the lake, low.
    const s = createTransportState(-250, heightAt(-250, 300) + tune.deckHeight + 3, 300, 2);
    const trip = flyHomeTrip("x", s, pad);
    if (trip.kind !== "fly") throw new Error();
    let arrived = false;
    for (let i = 0; i < 60 * 200 && !arrived; i++) {
      const r = flyHomeStep(s, target, trip.cruiseY);
      s.climb = r.climb;
      s.autoTakeoff = false;
      stepTransport(s, "heli", { ...IDLE, throttle: r.throttle, steer: r.steer }, 1 / 60, heightAt, 0, false);
      arrived = r.arrived;
    }
    expect(arrived).toBe(true);
    expect(Math.hypot(s.x - pad.x, s.z - pad.z)).toBeLessThan(3.5);
    expect(Math.abs(s.y - target.y)).toBeLessThan(0.8);
    // Then it is stowed aboard.
    const out = launchYachtToy(a, "y1", "heli", heightAt);
    if (!out.ok) throw new Error(out.message);
    const id = yachtToyId("y1", "heli");
    out.adventure.fleet[id].position = { x: s.x, y: s.y, z: s.z };
    const home = loadYachtToy(out.adventure, id);
    if (!home.ok) throw new Error(home.message);
    expect(toyAboard(home.adventure, home.adventure.fleet.y1, "heli")).toBe(true);
  });

  it("lands the helicopter where it is, and hovers over water instead", () => {
    expect(landStep({ y: 30 }, 5, false)).toMatchObject({ climb: -1, done: false });
    expect(landStep({ y: 5.1 }, 5, false)).toMatchObject({ done: true, water: false });
    // Over water it stops 2 m up and says why.
    expect(landStep({ y: 7.1 }, 5, true)).toMatchObject({ done: true, water: true });
    expect(landStep({ y: 6 }, 5, true).done).toBe(false);
  });

  it("sails the jet ski and the tender home around the dock, never into it", () => {
    const { yacht } = withYacht(-120, 60, 0.3);
    const stern = sternWorld(yacht);
    for (const type of ["jetski", "minifishingboat"]) {
      // Start on the far side of the Marina dock.
      const s = createTransportState(-250, 0, MARINA.z - 30, 0.5);
      const tune = transportTuning(type);
      let arrived = false,
        hit = false,
        ashore = false;
      for (let i = 0; i < 60 * 240 && !arrived; i++) {
        const r = sailHomeStep(s, stern, tune.maxSpeed);
        stepTransport(s, type, { ...IDLE, throttle: r.throttle, steer: r.steer, brake: r.brake ?? 0 }, 1 / 60, heightAt, 0, false);
        if (marinaBlocks(s.x, s.z, s.heading, tune)) hit = true;
        if (Math.hypot(s.x - LAKE.x, s.z - LAKE.z) > LAKE.r) ashore = true;
        arrived = r.arrived;
      }
      expect(arrived, type).toBe(true);
      expect(hit, type).toBe(false);
      expect(ashore, type).toBe(false);
      expect(Math.hypot(s.x - stern.x, s.z - stern.z)).toBeLessThan(8);
    }
    // A clear way goes straight; a way across the dock goes round its end.
    expect(waterWaypoint({ x: 0, z: 100 }, { x: 50, z: 150 })).toEqual({ x: 50, z: 150 });
    const wp = waterWaypoint({ x: -250, z: MARINA.z - 30 }, { x: -250, z: MARINA.z + 40 });
    expect(wp.x).toBeGreaterThan(MARINA.tipX);
  });

  it("brings the jet ski and tender home to a yacht tied up at the end of the dock, from every side", () => {
    // QA: the jet ski circled forever, because the old stern point sat right
    // beside the dock, where every way in counted as "crossing the dock".
    const berth = dockSlotFor("yacht", []);
    const yacht = { position: { x: berth.x, y: 0, z: berth.z }, heading: berth.heading };
    const goal = homeApproach(yacht);
    expect(hitsDock(goal.x, goal.z, 8)).toBe(false);
    const launch = sternWorld(yacht);
    const starts = [
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const a = (i / 8) * Math.PI * 2;
        return { x: berth.x + Math.cos(a) * 150, z: berth.z + Math.sin(a) * 150, h: a };
      }),
      // Right where a toy launches from (beside the dock), and nose-in
      // against the dock's south side, and alongside its north side.
      { x: launch.x, z: launch.z, h: 0 },
      { x: -240, z: MARINA.z - MARINA.width / 2 - 4.2, h: 0, near: true },
      { x: -240, z: MARINA.z + MARINA.width / 2 + 2.5, h: Math.PI / 2, near: true },
    ];
    for (const type of ["jetski", "minifishingboat"]) {
      const tune = transportTuning(type);
      for (const st of starts) {
        const r0 = Math.hypot(st.x - LAKE.x, st.z - LAKE.z);
        const max = LAKE.r - 20;
        const x = r0 > max ? LAKE.x + ((st.x - LAKE.x) / r0) * max : st.x,
          z = r0 > max ? LAKE.z + ((st.z - LAKE.z) / r0) * max : st.z;
        const s = createTransportState(x, 0, z, st.h);
        // A real hull can't start inside the dock.
        expect(marinaBlocks(x, z, st.h, tune)).toBe(false);
        s.speed = "near" in st ? 0 : tune.maxSpeed * 0.8;
        let arrived = false,
          time = 0;
        while (!arrived && time < HOME_TIMEOUT) {
          const r = sailHomeStep(s, goal, tune.maxSpeed);
          stepTransport(s, type, { ...IDLE, throttle: r.throttle, steer: r.steer, brake: r.brake ?? 0 }, 1 / 60, heightAt, 0, false);
          arrived = r.arrived;
          time += 1 / 60;
        }
        expect(arrived, `${type} from ${Math.round(x)},${Math.round(z)}`).toBe(true);
        expect(Math.hypot(s.x - goal.x, s.z - goal.z)).toBeLessThan(8);
        expect(Math.abs(s.speed)).toBeLessThan(3);
      }
    }
  });

  it("sends the water ferry out to the shore, loads the side-by-side and brings it back", () => {
    const shore = ferryShorePoint({ x: -450, z: 200 });
    expect(Math.hypot(shore.x - LAKE.x, shore.z - LAKE.z)).toBeCloseTo(LAKE.r - 10);
    const out = 300;
    const phases = [0, 10, 300 / 9 + 1, 300 / 9 + FERRY_LOAD_SECONDS + 5, 999].map((t) => ferryPhase({ t }, out).phase);
    expect(phases).toEqual(["out", "out", "load", "back", "done"]);
  });
});

describe("the cabin", () => {
  it("is a big room with solid furniture, and every station is easy to reach", () => {
    const { parts, solids } = yachtInterior();
    expect(parts.length).toBeGreaterThan(4);
    expect(solids.length).toBeGreaterThan(8);
    const blocked = (x: number, z: number) =>
      solids.some((s) => Math.abs(x - s.center[0]) < s.half[0] + 0.35 && Math.abs(z - s.center[2]) < s.half[2] + 0.35);
    const { minX, maxX, minZ, maxZ } = YACHT_ROOM;
    // Where you arrive (just inside, by the TV) is free.
    expect(blocked(0, 0.5)).toBe(false);
    // The door, the dining table, the bed and the wardrobe (HomeLife stations).
    for (const [x, z] of [
      [-4, 5],
      [-3, -3],
      [4, -3],
      [4, 3],
    ]) {
      let free = false;
      for (let dx = -2; dx <= 2; dx += 0.25)
        for (let dz = -2; dz <= 2; dz += 0.25) {
          const px = x + dx,
            pz = z + dz;
          if (Math.hypot(dx, dz) < 1.9 && px > minX + 0.4 && px < maxX - 0.4 && pz > minZ + 0.4 && pz < maxZ - 0.4 && !blocked(px, pz))
            free = true;
        }
      expect(free, `${x},${z}`).toBe(true);
    }
  });
});

describe("the camera in the cabin (Hank's white screen)", () => {
  it("never leaves the room, whichever way you turn or walk", async () => {
    const { clampToRoom, ROOM_MARGIN } = await import("../lib/interiorCamera");
    const floorY = 2000;
    const { minX, maxX, minZ, maxZ, height } = YACHT_ROOM;
    const room = { minX, maxX, minY: floorY, maxY: floorY + height, minZ, maxZ };
    // The indoor follow camera (components/ChaseCamera.tsx): up to 6 m back
    // and up from your head, at any yaw, from anywhere in the room.
    for (let px = minX + 0.5; px <= maxX - 0.5; px += 1.5)
      for (let pz = minZ + 0.5; pz <= maxZ - 0.5; pz += 1.5)
        for (let yaw = 0; yaw < Math.PI * 2; yaw += Math.PI / 8)
          for (const pitch of [0.22, 0.56, 0.85]) {
            const radius = 6;
            const cam = {
              x: px - Math.sin(yaw) * Math.cos(pitch) * radius,
              y: floorY + 1.25 + Math.sin(pitch) * radius,
              z: pz - Math.cos(yaw) * Math.cos(pitch) * radius,
            };
            clampToRoom(cam, room);
            expect(cam.y).toBeLessThanOrEqual(room.maxY - ROOM_MARGIN);
            expect(cam.y).toBeGreaterThanOrEqual(room.minY + ROOM_MARGIN);
            expect(cam.x).toBeGreaterThanOrEqual(minX + ROOM_MARGIN);
            expect(cam.x).toBeLessThanOrEqual(maxX - ROOM_MARGIN);
            expect(cam.z).toBeGreaterThanOrEqual(minZ + ROOM_MARGIN);
            expect(cam.z).toBeLessThanOrEqual(maxZ - ROOM_MARGIN);
          }
  });

  it("puts you back in the room if you ever drop below its floor", async () => {
    const { fellOutOfRoom, INTERIOR_Y } = await import("../components/HomeLife");
    expect(fellOutOfRoom(INTERIOR_Y + 0.1)).toBe(false);
    expect(fellOutOfRoom(INTERIOR_Y - 10)).toBe(true);
  });
});

describe("the yacht's free toys (cross-review fix)", () => {
  it("can't be sold for cash", () => {
    const { a, yacht } = withYacht();
    const out = launchYachtToy(a, yacht.id, "heli", heightAt);
    if (!out.ok) throw new Error(out.message);
    const heliId = yachtToyId("y1", "heli");
    const sold = sellVehicle({ money: 0, totalEarned: 0, ownedVehicles: [], adventure: out.adventure }, heliId);
    expect(sold.ok).toBe(false);
  });
});
