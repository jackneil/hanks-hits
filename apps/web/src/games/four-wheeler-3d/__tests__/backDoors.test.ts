import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  acceptBackPress,
  BACK_CLOSE_SPEED,
  BACK_FARM_TOOLS,
  BACK_GRACE_MS,
  BACK_SECONDS,
  BACK_TYPES,
  backInteraction,
  backLabel,
  backProgress,
  backSpec,
  backsToAutoClose,
  clearBackPresses,
  deckBoxes,
  drivingBacks,
  DRIVE_ON_TRAILERS,
  hasBack,
  isBackOpen,
  NO_BACK,
  resetBackDoors,
  toggleBack,
  useBackDoors,
  type BackSpec,
} from "../lib/backDoors";
import { toWorld } from "../lib/rvExtras";
import { nearestInteraction } from "../lib/interactions";
import { FARM_TOOLS } from "../lib/farmModels";
import { MILITARY } from "../lib/armyCatalog";
import { TRAILER_TYPES } from "../lib/catalog";
import { implementFamily } from "../lib/implements";
import { hingesOf, leafBuckets, poseLeaf } from "../components/models/BackDoorModel";
import { mergeBuckets } from "../components/models/vehicleParts";
import type { FleetVehicle } from "../lib/adventureTypes";

const ride = (id: string, type: string, x = 0, z = 0, heading = 0, extra: Partial<FleetVehicle> = {}) =>
  ({ id, type, position: { x, y: 0, z }, heading, hitch: null, cargo: [], capacity: 1, ...extra }) as unknown as FleetVehicle;
/** Every inventory entry with a part we draw (the toy hauler's vault draws itself). */
const DRAWN = BACK_TYPES.filter((t) => backSpec(t)!.kind !== "vault");
/** The plain trailer twice: short (one ride) and long (more than one). */
const SPECS: [string, number, BackSpec][] = [
  ...BACK_TYPES.map((t) => [t, 1, backSpec(t)!] as [string, number, BackSpec]),
  ["trailer", 2, backSpec("trailer", 2)!],
];

beforeEach(() => {
  resetBackDoors();
  clearBackPresses();
});

describe("the inventory: every truck and trailer with a back", () => {
  it("has a back spec for every listed ride and trailer", () => {
    for (const [type, capacity, spec] of SPECS) {
      expect(spec, type).toBeTruthy();
      expect(spec.type).toBe(type);
      expect(["tailgate", "ramp", "liftgate", "swing", "rollup", "vault"]).toContain(spec.kind);
      expect(spec.what.length, type).toBeGreaterThan(2);
      expect(hasBack(type)).toBe(true);
      expect(backSpec(type, capacity)).toBe(spec);
    }
  });
  it("covers the pickups, the army trucks, the deck trailers and every crop trailer", () => {
    for (const t of ["truck", "monster", "cybertruck", "trailer", "megatrailer", "toyhauler", "graintrailer"]) expect(BACK_TYPES).toContain(t);
    // Every army truck (the Humvee, the cargo truck, the MRAP) has a back.
    for (const m of MILITARY.filter((x) => x.category === "trucks")) expect(BACK_TYPES, m.type).toContain(m.type);
    // Every tipper and forage wagon in the farm store, and only those tools.
    const crop = FARM_TOOLS.filter((t) => t.family === "tipper" || t.family === "forage").map((t) => t.id);
    expect(crop.length).toBeGreaterThan(10);
    expect([...BACK_FARM_TOOLS].sort()).toEqual(crop.sort());
    for (const t of TRAILER_TYPES) {
      const family = implementFamily(t);
      if (family === "tipper" || family === "forage" || t === "graintrailer") expect(hasBack(t), t).toBe(true);
    }
  });
  it("says why the look-alikes have no back, and gives them none", () => {
    for (const t of Object.keys(NO_BACK)) {
      expect(hasBack(t), t).toBe(false);
      expect(BACK_TYPES).not.toContain(t);
    }
  });
  it("puts every hinge at the back of its ride, inside its width", () => {
    for (const [type, , s] of SPECS) {
      if (s.kind === "vault") continue;
      expect(Math.abs(s.hingeZ - s.zRear), type).toBeLessThan(0.5);
      expect(s.hingeZ, type).toBeLessThan(0);
      for (const [x] of hingesOf(s)) expect(Math.abs(x), type).toBeLessThanOrEqual(s.halfWidth + 0.01);
      expect(s.width, type).toBeGreaterThan(0.3);
      expect(s.height, type).toBeGreaterThan(0.3);
    }
  });
});

describe("the part that moves", () => {
  /** Where the leaf's far end ends up, in the ride's frame, at `amount` open. */
  function bounds(spec: BackSpec, amount: number) {
    const parts = mergeBuckets(leafBuckets(spec));
    const pivot = new THREE.Group();
    const [x, y, z] = hingesOf(spec)[0];
    pivot.position.set(x, y, z);
    for (const g of Object.values(parts)) pivot.add(new THREE.Mesh(g));
    poseLeaf(spec, pivot, amount);
    pivot.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(pivot);
  }
  it("builds a real hinged part for every drawn back", () => {
    for (const type of DRAWN) {
      const parts = mergeBuckets(leafBuckets(backSpec(type)!));
      expect(Object.keys(parts).length, type).toBeGreaterThan(0);
    }
  });
  it("sits on its hinge when shut (built where it closes)", () => {
    for (const type of DRAWN) {
      const s = backSpec(type)!;
      const box = bounds(s, 0);
      // Shut, it stands in the plane of the back, within a hand of the hinge line.
      expect(Math.abs((box.min.z + box.max.z) / 2 - s.hingeZ), type).toBeLessThan(0.12);
      const hangs = s.kind === "liftgate" || s.kind === "rollup";
      expect(Math.abs((hangs ? box.max.y : box.min.y) - s.hingeY), type).toBeLessThan(0.1);
    }
  });
  it("swings out behind the ride (or rolls up) when open", () => {
    for (const type of DRAWN) {
      const s = backSpec(type)!;
      const shut = bounds(s, 0),
        open = bounds(s, 1);
      if (s.kind === "rollup") expect(open.max.y - open.min.y, type).toBeLessThan((shut.max.y - shut.min.y) * 0.25);
      else expect(open.min.z, type).toBeLessThan(shut.min.z - s.height * 0.6);
    }
  });
  it("lays a tailgate flat and a trailer ramp right down to the ground", () => {
    for (const type of DRAWN) {
      const s = backSpec(type)!;
      if (s.kind === "tailgate") expect(s.open).toBeCloseTo(-Math.PI / 2);
    }
    for (const type of ["trailer", "megatrailer"]) {
      const s = backSpec(type)!;
      // The far end, from the hinge: y = hinge + length * cos(angle). The deck rides 0.68 m up.
      expect(s.hingeY + s.height * Math.cos(s.open)).toBeCloseTo(-0.68, 2);
    }
  });
});

describe("opening and shutting", () => {
  it("flips every back open, then shut, and moves over about a second", () => {
    for (const type of DRAWN) {
      const v = ride(`r-${type}`, type);
      const open = toggleBack(v, 0, 100);
      expect(open.ok, type).toBe(true);
      expect(open.open).toBe(true);
      expect(isBackOpen(v)).toBe(true);
      expect(backProgress(v.id, 100)).toBe(0);
      expect(backProgress(v.id, 100 + BACK_SECONDS / 2)).toBeCloseTo(0.5);
      expect(backProgress(v.id, 100 + BACK_SECONDS)).toBeCloseTo(1, 6);
      const shut = toggleBack(v, 0, 200);
      expect(shut.ok).toBe(true);
      expect(shut.open).toBe(false);
      expect(isBackOpen(v)).toBe(false);
      expect(backProgress(v.id, 200 + BACK_SECONDS)).toBeCloseTo(0, 6);
    }
    expect(BACK_SECONDS).toBeGreaterThanOrEqual(0.6);
    expect(BACK_SECONDS).toBeLessThanOrEqual(1);
  });
  it("says Vault in every hint, never the old words", () => {
    for (const type of DRAWN) {
      const v = ride(`h-${type}`, type);
      expect(toggleBack(v).message, type).toMatch(/Vault open/);
      expect(toggleBack(v).message, type).toMatch(/Vault closed/);
    }
  });
  it("won't open on the move, and leaves the toy hauler to its vault", () => {
    const v = ride("t1", "truck");
    expect(toggleBack(v, 6).ok).toBe(false);
    expect(isBackOpen(v)).toBe(false);
    expect(toggleBack(ride("h1", "toyhauler")).ok).toBe(false);
  });
  it("keeps it out of the save: the state lives in the session store", () => {
    toggleBack(ride("t2", "truck"));
    expect(Object.keys(useBackDoors.getState().doors)).toEqual(["t2"]);
    expect((globalThis as { __fw3dBackDoors?: unknown }).__fw3dBackDoors).toBe(useBackDoors);
  });
  it("folds a double tap (E plus a tap) inside the grace window into one press", () => {
    expect(BACK_GRACE_MS).toBeGreaterThanOrEqual(300);
    expect(BACK_GRACE_MS).toBeLessThanOrEqual(1000);
    expect(acceptBackPress("a", 1000)).toBe(true);
    expect(acceptBackPress("a", 1000 + 40)).toBe(false);
    expect(acceptBackPress("a", 1000 + BACK_GRACE_MS - 1)).toBe(false);
    expect(acceptBackPress("b", 1000 + BACK_GRACE_MS - 1)).toBe(true);
    expect(acceptBackPress("a", 5000)).toBe(true);
    expect(acceptBackPress("a", 5000 + BACK_GRACE_MS)).toBe(true);
  });
  it("shuts an open back (and the hitched trailer's) when you drive off", () => {
    const truck = ride("t3", "truck", 0, 0, 0, { hitch: "tr3" });
    const trailer = ride("tr3", "trailer");
    const a = { fleet: { t3: truck, tr3: trailer }, activeVehicleId: "t3" };
    expect(drivingBacks(a).map((b) => [b.v.id, b.trailer])).toEqual([
      ["t3", false],
      ["tr3", true],
    ]);
    toggleBack(truck);
    toggleBack(trailer);
    expect(backsToAutoClose(a, BACK_CLOSE_SPEED - 0.5)).toEqual([]);
    expect(backsToAutoClose(a, BACK_CLOSE_SPEED + 1).map((v) => v.id)).toEqual(["t3", "tr3"]);
    // Hank: every back is a vault, on a truck or a trailer.
    expect(backLabel(false)).toBe("\u{1F513} Open Vault");
    expect(backLabel(true)).toBe("\u{1F512} Close Vault");
  });
});

describe("the prompt shows only at the back", () => {
  const still = (v: FleetVehicle) => v;
  it("asks to open the back behind every ride and trailer, and nowhere else", () => {
    for (const [type, capacity, s] of SPECS) {
      if (s.kind === "vault") continue;
      const v = ride(`p-${type}`, type, 120, -40, 0.7, { capacity });
      const a = { fleet: { [v.id]: v } };
      const at = (x: number, z: number) => toWorld(v, x, z);
      const rear = backInteraction(a, at(0, s.zRear - 1), "foot", still);
      expect(rear?.kind, type).toBe("back");
      expect(rear?.id).toBe(`back:toggle:${v.id}`);
      expect(rear?.label).toBe("\u{1F513} Open Vault");
      // In front, beside it, and way behind: no prompt.
      expect(backInteraction(a, at(0, -s.zRear + 1), "foot", still), `${type} front`).toBeNull();
      expect(backInteraction(a, at(s.halfWidth + 1.5, s.zRear + 1), "foot", still), `${type} side`).toBeNull();
      expect(backInteraction(a, at(0, s.zRear - 6), "foot", still), `${type} far`).toBeNull();
      // Driving: the HUD button does it, not an E prompt.
      expect(backInteraction(a, at(0, s.zRear - 1), "vehicle", still)).toBeNull();
    }
  });
  it("says Close Vault once it is open", () => {
    const v = ride("c1", "army-humvee");
    toggleBack(v);
    const p = toWorld(v, 0, backSpec("army-humvee")!.zRear - 1);
    expect(backInteraction({ fleet: { c1: v } }, p, "foot", still)?.label).toBe("\u{1F512} Close Vault");
  });
  it("wins over the ride's own Get in when you stand at its back", () => {
    const v = ride("g1", "truck");
    const s = backSpec("truck")!;
    const p = toWorld(v, 0, s.zRear - 0.8);
    const back = backInteraction({ fleet: { g1: v } }, p, "foot", still);
    const getIn = { id: "g1", label: "Get in", icon: "↗", kind: "vehicle", distance: Math.hypot(p.x, p.z), ready: true };
    expect(nearestInteraction([getIn, back])?.kind).toBe("back");
  });
  it("skips the toy hauler (its vault has its own prompt) and rides loaded on a trailer", () => {
    const hauler = ride("th", "toyhauler");
    const s = backSpec("truck")!;
    const loaded = ride("l1", "truck");
    const carrier = ride("m1", "megatrailer", 0, 40, 0, { cargo: ["l1"] });
    const fleet = { th: hauler, l1: loaded, m1: carrier };
    expect(backInteraction({ fleet }, toWorld(hauler, 0, -8), "foot", still)).toBeNull();
    expect(backInteraction({ fleet }, toWorld(loaded, 0, s.zRear - 1), "foot", still)).toBeNull();
  });
});

describe("driving up onto a trailer with its vault open", () => {
  /** The world-frame top and bottom ends of a tilted box along its long (y) axis. */
  const ends = (b: { half: [number, number, number]; at: [number, number, number]; tilt: number }) => {
    const dy = b.half[1] * Math.cos(b.tilt),
      dz = b.half[1] * Math.sin(b.tilt);
    // Highest end first: the one at the deck.
    return [
      { y: b.at[1] + dy, z: b.at[2] + dz },
      { y: b.at[1] - dy, z: b.at[2] - dz },
    ].sort((p, q) => q.y - p.y);
  };
  for (const [type, capacity, length, width] of [
    ["trailer", 1, 2.45, 2.1],
    ["trailer", 2, 7.33, 2.1],
    ["megatrailer", 1, 21.1, 2.5],
  ] as const) {
    it(`${type} (${capacity}): shut, the gate is a wall; open, it is a ramp from the deck to the ground`, () => {
      expect(DRIVE_ON_TRAILERS).toContain(type);
      const s = backSpec(type, capacity)!;
      const shut = deckBoxes(s, length, width, false);
      const deck = shut[0];
      // The deck block's top is the deck.
      expect(deck.at[1] + deck.half[1]).toBeCloseTo(s.hingeY);
      // Shut: one upright wall right across the back, as tall as the gate.
      const wall = shut[1];
      expect(shut).toHaveLength(2);
      expect(wall.tilt).toBe(0);
      expect(wall.half[0]).toBeCloseTo(width / 2);
      expect(wall.at[2]).toBeLessThan(-length / 2);
      expect(wall.at[1] + wall.half[1]).toBeGreaterThan(s.hingeY + 0.6);
      // Open: no wall, a ramp (two for the car hauler) from the deck edge down past the ground.
      const open = deckBoxes(s, length, width, true);
      expect(open.filter((b) => b.tilt === 0)).toHaveLength(1);
      const ramps = open.filter((b) => b.tilt !== 0);
      expect(ramps).toHaveLength(s.ramps?.length ?? 1);
      for (const r of ramps) {
        const [top, bottom] = ends(r);
        expect(top.y).toBeCloseTo(s.hingeY, 5);
        expect(top.z).toBeCloseTo(s.hingeZ, 5);
        // The trailer rides 0.56 to 0.87 m over the dirt: the ramp reaches past both.
        expect(bottom.y).toBeLessThan(-0.87);
        expect(bottom.z).toBeLessThan(s.hingeZ - 1);
        // Gentle enough to drive up: under 35 degrees.
        const slope = Math.atan2(top.y - bottom.y, top.z - bottom.z);
        expect((slope * 180) / Math.PI).toBeLessThan(35);
      }
    });
  }
});
