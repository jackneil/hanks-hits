import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  AWNING_SECONDS,
  CAMPER_GROUND,
  MAIN_AWNING_MAX_LENGTH,
  MAIN_AWNING_REACH,
  RV_EXTRAS_TYPES,
  SLIDE_RANGE,
  SLIDE_SECONDS,
  bodyFootprint,
  fitToSite,
  liveShelters,
  motionAt,
  rigOf,
  rigProgress,
  rvDriveBlock,
  rvExtrasSpec,
  rvTownFootprints,
  sheltersOf,
  toLocal,
  toWorld,
  toggleAwnings,
  toggleSlides,
  underShelter,
  useRvExtras,
} from "../lib/rvExtras";
import { TRAILER_GROUND } from "../components/models/rvBodies";
import { RV_ROOM, INTERIOR_SLIDE_SPANS, rvInteriorSlideParts, rvSlideColliders, rvStationShift, RV_STATIONS } from "../components/models/rvInterior";
import { interiorInteraction } from "../components/HomeLife";
import { hasRvRoom, RV_CAMPSITES, RV_CAMPSITE_SPACING } from "../lib/rvTownData";
import type { FleetVehicle } from "../lib/adventureTypes";

const at = (id: string, type: string, x: number, z: number, heading = 0) =>
  ({ id, type, position: { x, y: 0, z }, heading, hitch: null }) as unknown as FleetVehicle;

beforeEach(() => useRvExtras.setState({ rigs: {} }));

describe("slide-outs: like real ones", () => {
  it("gives every camper with a walk-in room its slides and awnings", () => {
    const count = (t: string) => rvExtrasSpec(t)!.slides.length;
    // Big rigs 2-4, the Class C two, the toy hauler one (its living part), the small ones none.
    expect(count("classa")).toBe(3);
    expect(count("fifthwheel")).toBe(3);
    expect(count("rv")).toBe(2);
    expect(count("toyhauler")).toBe(1);
    for (const t of ["classb", "silverstream", "camper"]) expect(count(t)).toBe(0);
    for (const t of ["classa", "rv", "classb", "camper", "fifthwheel", "toyhauler", "silverstream"]) {
      expect(hasRvRoom(t)).toBe(true);
      expect(RV_EXTRAS_TYPES).toContain(t);
    }
    // Rides with no room inside have no switches, so they get none (Hank: "you have to go inside").
    for (const t of ["popup", "teardrop", "tentroof", "tentdome", "truck"]) expect(rvExtrasSpec(t)).toBeNull();
  });

  it("slides come out 2 to 3 feet, on the wall away from the door, inside the body's length", () => {
    for (const t of RV_EXTRAS_TYPES) {
      const spec = rvExtrasSpec(t)!;
      for (const s of spec.slides) {
        expect(s.depth, `${t} ${s.id}`).toBeGreaterThanOrEqual(SLIDE_RANGE[0]);
        expect(s.depth).toBeLessThanOrEqual(SLIDE_RANGE[1]);
        expect(s.side).toBe(-spec.doorSide);
        expect(s.z + s.length / 2).toBeLessThanOrEqual(spec.zFront);
        expect(s.z - s.length / 2).toBeGreaterThanOrEqual(spec.zRear);
        expect(s.y1 - s.y0).toBeGreaterThan(1.4);
      }
      // No two slides overlap along the wall.
      const sorted = [...spec.slides].sort((a, b) => a.z - b.z);
      for (let i = 1; i < sorted.length; i++)
        expect(sorted[i].z - sorted[i].length / 2).toBeGreaterThan(sorted[i - 1].z + sorted[i - 1].length / 2);
    }
  });

  it("uses the towed campers' real ground", () => {
    expect(CAMPER_GROUND).toBe(TRAILER_GROUND);
  });
});

describe("awnings: both sides and the front, never the back", () => {
  it("has a patio awning on the door side, one on the other side and one in front", () => {
    for (const t of RV_EXTRAS_TYPES) {
      const spec = rvExtrasSpec(t)!;
      const places = spec.awnings.filter((a) => !a.slide).map((a) => a.place);
      expect(places.sort()).toEqual(["door", "front", "offdoor"]);
      // Every slide wears a topper that rolls with it.
      expect(spec.awnings.filter((a) => a.slide).length).toBe(spec.slides.length);
    }
  });

  it("are real sizes: the patio awning up to 21 ft long and 8 to 10 ft out", () => {
    for (const t of RV_EXTRAS_TYPES) {
      const door = rvExtrasSpec(t)!.awnings.find((a) => a.place === "door")!;
      expect(door.length).toBeLessThanOrEqual(MAIN_AWNING_MAX_LENGTH);
      expect(door.reach).toBeGreaterThanOrEqual(MAIN_AWNING_REACH[0]);
      expect(door.reach).toBeLessThanOrEqual(MAIN_AWNING_REACH[1]);
      expect(door.arms).toBe("angled");
    }
  });

  it("never points out the back or reaches past it", () => {
    for (const t of RV_EXTRAS_TYPES) {
      const spec = rvExtrasSpec(t)!;
      for (const a of spec.awnings) {
        // Outward direction in the ride's frame: never -z (the back).
        const out = { x: Math.cos(a.yaw), z: -Math.sin(a.yaw) };
        expect(out.z, `${t} ${a.id}`).toBeGreaterThan(-0.01);
        if (a.place === "front") expect(out.z).toBeCloseTo(1);
        else {
          expect(Math.abs(out.x)).toBeCloseTo(1);
          expect(a.z - a.length / 2).toBeGreaterThanOrEqual(spec.zRear - 0.01);
        }
      }
    }
  });

  it("the slide-side awning rides above the slide toppers", () => {
    for (const t of RV_EXTRAS_TYPES) {
      const spec = rvExtrasSpec(t)!;
      const off = spec.awnings.find((a) => a.place === "offdoor")!;
      for (const top of spec.awnings.filter((a) => a.slide)) expect(off.y - top.y, `${t}`).toBeGreaterThanOrEqual(0.09);
    }
  });
});

describe("the switches", () => {
  const fw = at("fw", "fifthwheel", 0, 0);

  it("open over 2.5 s and close again", () => {
    const r = toggleSlides(fw, [], 100);
    expect(r.ok && r.out).toBe(true);
    const rig = rigOf("fw")!;
    expect(motionAt(rig.slides, 100, SLIDE_SECONDS)).toBe(0);
    expect(motionAt(rig.slides, 101.25, SLIDE_SECONDS)).toBeCloseTo(0.5);
    expect(rigProgress(rig, 103).slides).toBe(1);
    // Every slide goes its full way on an open site.
    for (const s of rvExtrasSpec("fifthwheel")!.slides) expect(rig.depth[s.id]).toBe(s.depth);
    expect(toggleSlides(fw, [], 104).out).toBe(false);
    expect(rigProgress(rigOf("fw"), 104 + SLIDE_SECONDS).slides).toBe(0);
  });

  it("awnings roll out to full size, toppers stay with their slides", () => {
    toggleSlides(fw, [], 0);
    toggleAwnings(fw, [], 1);
    const rig = rigOf("fw")!;
    expect(rig.reach.door).toBe(2.6);
    expect(rig.reach.front).toBe(1.6);
    expect(rig.reach["topper:living"]).toBeCloseTo(0.92);
    expect(rigProgress(rig, 1 + AWNING_SECONDS).awnings).toBe(1);
  });

  it("won't open on the road, and campers without slides say so", () => {
    expect(toggleSlides(fw, [], 0, true).ok).toBe(false);
    expect(toggleAwnings(fw, [], 0, true).ok).toBe(false);
    expect(toggleSlides(at("ss", "silverstream", 0, 0), []).ok).toBe(false);
    expect(toggleAwnings(at("ss", "silverstream", 0, 0), [], 0).ok).toBe(true);
  });
});

describe("no driving with anything out", () => {
  it("stops a motorhome until its slides and awnings are in", () => {
    const ca = at("ca", "classa", 0, 0);
    expect(rvDriveBlock(ca, true, 0)).toBeNull();
    toggleSlides(ca, [], 0);
    expect(rvDriveBlock(ca, true, 1)).toMatch(/Close the slides before you drive!/);
    toggleSlides(ca, [], 3);
    // Still coming in: still blocked.
    expect(rvDriveBlock(ca, true, 4)).toMatch(/Close the slides/);
    expect(rvDriveBlock(ca, true, 3 + SLIDE_SECONDS + 0.01)).toBeNull();
    toggleAwnings(ca, [], 10);
    expect(rvDriveBlock(ca, true, 11)).toMatch(/Bring the awnings in before you drive!/);
  });

  it("stops a truck towing a camper with its awnings out, and says to go inside", () => {
    const camper = at("fw", "fifthwheel", 0, 0);
    toggleAwnings(camper, [], 0);
    const truck = { id: "truck", hitch: "fw" } as FleetVehicle;
    const why = rvDriveBlock(truck, false, 1)!;
    expect(why).toMatch(/Bring the awnings in/);
    expect(why).toMatch(/Go inside the camper/);
  });
});

describe("room for the neighbors", () => {
  it("campsites are far enough apart for full awnings on both sides of every pair", () => {
    expect(RV_CAMPSITES[1].x - RV_CAMPSITES[0].x).toBe(RV_CAMPSITE_SPACING);
    for (const a of RV_EXTRAS_TYPES)
      for (const b of RV_EXTRAS_TYPES) {
        const A = rvExtrasSpec(a)!,
          B = rvExtrasSpec(b)!;
        // A's +x side faces B's -x side (both nose north at the campsites).
        const outA = A.awnings.find((w) => w.place === (A.doorSide === 1 ? "door" : "offdoor"))!.reach;
        const outB = B.awnings.find((w) => w.place === (B.doorSide === -1 ? "door" : "offdoor"))!.reach;
        expect(A.hw + outA + outB + B.hw, `${a} beside ${b}`).toBeLessThan(RV_CAMPSITE_SPACING - 0.2);
      }
  });

  it("at the campsites every camper opens all the way, clear of the show units", () => {
    const fleet = RV_CAMPSITES.map((s, i) => at(`c${i}`, i % 2 ? "classa" : "fifthwheel", s.x, s.z, s.heading));
    for (const v of fleet) {
      const others = [...fleet.filter((o) => o !== v).map((o) => bodyFootprint(o)!), ...rvTownFootprints()];
      const fit = fitToSite(v, others);
      const spec = rvExtrasSpec(v.type)!;
      for (const a of spec.awnings.filter((w) => !w.slide)) expect(fit.reach[a.id], `${v.id} ${a.id}`).toBe(a.reach);
      for (const s of spec.slides) expect(fit.depth[s.id]).toBe(s.depth);
    }
  });

  it("parked closer, two awnings each take less than half the gap, so they never meet", () => {
    const a = at("a", "fifthwheel", 0, 0),
      b = at("b", "fifthwheel", 6, 0);
    const fa = fitToSite(a, [bodyFootprint(b)!]),
      fb = fitToSite(b, [bodyFootprint(a)!]);
    const gap = 6 - 2 * 1.25;
    // a's slide side (+x) faces b's door side (-x).
    expect(fa.reach.offdoor + fb.reach.door).toBeLessThan(gap);
    expect(fa.reach.offdoor).toBeGreaterThan(0.8);
    // Far too close: not worth rolling out.
    const c = at("c", "fifthwheel", 4, 0);
    expect(fitToSite(a, [bodyFootprint(c)!]).reach.offdoor).toBe(0);
    // A low tent beside it is no trouble for an awning up over it.
    expect(fitToSite(a, [{ x: 4.5, z: 0, heading: 0, halfX: 1.4, halfZ: 1.4, height: 1.5 }]).reach.offdoor).toBe(2.4);
    useRvExtras.setState({ rigs: {} });
    const nope = toggleAwnings(a, [bodyFootprint(at("x", "fifthwheel", 3.2, 0))!, bodyFootprint(at("y", "fifthwheel", -3.2, 0))!, { x: 0, z: 9, heading: 0, halfX: 2, halfZ: 1 }]);
    expect(nope.ok).toBe(false);
  });
});

describe("rain stays off you under an awning", () => {
  it("is dry under the patio awning and wet beside it, above it and behind the camper", () => {
    const fw = at("fw", "fifthwheel", 100, 50, 0.7);
    toggleAwnings(fw, [], 0);
    const rig = rigOf("fw");
    const ground = 10;
    const list = sheltersOf(fw, rig, ground, 10);
    expect(list.length).toBeGreaterThanOrEqual(3);
    const door = rvExtrasSpec("fifthwheel")!.awnings.find((a) => a.place === "door")!;
    // Standing under it, 1.5 m out from the door-side wall, head height.
    const under = toWorld(fw, -1.25 - 1.5, door.z);
    expect(underShelter(list, under.x, ground + 1.7, under.z)).toBe(true);
    expect(underShelter(list, under.x, ground + 4, under.z)).toBe(false);
    const past = toWorld(fw, -1.25 - 3.2, door.z);
    expect(underShelter(list, past.x, ground + 1, past.z)).toBe(false);
    const back = toWorld(fw, 0, -6.5);
    expect(underShelter(list, back.x, ground + 1, back.z)).toBe(false);
    // Rolled up: no shelter at all.
    expect(sheltersOf(fw, rig, ground, 0)).toHaveLength(0);
  });

  it("the live list is shared and only rebuilt when something changes", () => {
    const fw = at("fw", "fifthwheel", 0, 0);
    const fleet = { fw } as Record<string, FleetVehicle>;
    toggleAwnings(fw, [], 0);
    const first = liveShelters(fleet, () => 0, 50);
    expect(first.length).toBeGreaterThan(0);
    expect(liveShelters(fleet, () => 0, 60)).toBe(first);
  });

  it("turns points between the world and a camper's frame the way three.js does", () => {
    const v = at("v", "classa", 12, -7, 1.1);
    const p = new THREE.Vector3(2, 0, -3).applyEuler(new THREE.Euler(0, v.heading, 0)).add(new THREE.Vector3(12, 0, -7));
    const w = toWorld(v, 2, -3);
    expect(w.x).toBeCloseTo(p.x);
    expect(w.z).toBeCloseTo(p.z);
    const back = toLocal(v, w.x, w.z);
    expect(back.x).toBeCloseTo(2);
    expect(back.z).toBeCloseTo(-3);
  });
});

describe("inside, the room really gets wider", () => {
  const all = ["dinette", "couch", "wardrobe"] as const;

  it("moves each slide's wall and furniture out and opens the floor behind them", () => {
    const { fixed, moving } = rvSlideColliders(all);
    const solid = (boxes: typeof fixed, x: number, y: number, z: number) =>
      boxes.some(([cx, cy, cz, hx, hy, hz]) => Math.abs(x - cx) < hx && Math.abs(y - cy) < hy && Math.abs(z - cz) < hz);
    // In the couch's slide, past where the wall was: floor under it, nothing fixed in the way.
    const spot = { x: -RV_ROOM.halfX - 0.4, z: 0.6 };
    expect(solid(fixed, spot.x, -0.05, spot.z)).toBe(true);
    expect(solid(fixed, spot.x, 1, spot.z)).toBe(false);
    // With the slides in, the room's own wall stands there.
    const closed = rvSlideColliders([]).fixed;
    expect(closed.some(([cx, , , hx]) => cx < 0 && Math.abs(-RV_ROOM.halfX - 0.05 - cx) < 0.01 && hx < 0.1)).toBe(true);
    // Each slide's moving wall, slid out its full depth, is past the spot.
    for (const id of all) {
      const wall = moving[id]![0];
      const out = wall[0] - INTERIOR_SLIDE_SPANS[id].depth;
      expect(out).toBeLessThan(-RV_ROOM.halfX - INTERIOR_SLIDE_SPANS[id].depth + 0.01);
    }
    expect(moving.couch!.length).toBe(2);
  });

  it("builds each slide section once and keeps the closed room the same", () => {
    const a = rvInteriorSlideParts("camper", all);
    expect(rvInteriorSlideParts("camper", [...all].reverse())).toBe(a);
    for (const id of all) expect(Object.keys(a.slides[id] ?? {}).length).toBeGreaterThan(2);
    expect(rvInteriorSlideParts("rv", []).slides).toEqual({});
  });

  it("the eat and closet stations move out with their slides", () => {
    const shift = rvStationShift(["dinette", "wardrobe"], 1);
    expect(shift["home:eat"]).toBeCloseTo(-INTERIOR_SLIDE_SPANS.dinette.depth);
    const eat = RV_STATIONS.find((s) => s.id === "home:eat")!;
    expect(interiorInteraction("camper", { x: eat.x + shift["home:eat"], z: eat.z }, shift).id).toBe("home:eat");
  });
});
