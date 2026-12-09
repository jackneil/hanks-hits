import { describe, expect, it } from "vitest";
import {
  HILL_DOWN,
  HILL_HOOK_POST,
  HILL_PULL_END,
  HILL_TOWER,
  MUDFEST_BOGS,
  MUDFEST_CAR_WASH,
  MUDFEST_CENTER,
  MUDFEST_HALF,
  MUDFEST_HILL,
  MUDFEST_MARKERS,
  MUDFEST_MUD,
  MUDFEST_PADS,
  MUDFEST_SIGN,
  MUDFEST_TRAIL,
  hillGrip,
  inMudfest,
  mudfestHillHeight,
} from "../lib/mudfest";
import {
  hillWinch,
  hillWinchInteraction,
  hookUp,
  isOnHillWinch,
  reelVelocity,
  reelVertical,
  resetHillWinch,
  slideBack,
  SLIDE_BACK_MAX,
  unhook,
  winchEnd,
} from "../lib/hillWinch";
import { heightAt, isRoad } from "../lib/terrain";
import { MUD_PATCHES } from "../lib/activities";
import { fieldAt } from "../lib/fields";
import {
  CABINS,
  hubBounds,
  LANDMARKS,
  LAND_PLOTS,
  RUNWAY,
  TRAIN_STATIONS,
  TREESTANDS,
} from "../lib/landmarks";
import {
  DESTINATIONS,
  LANDMARK_ALIASES,
  nearbyDestination,
} from "../lib/destinations";
import { inWashBay, nearestWashDistance, washBayAt } from "../lib/carWash";
import { driveSurfaceAt } from "../lib/surface";
import { mudDamping, mudPitAt, sinkDepth } from "../lib/stuck";
import { waterDepthAt } from "../lib/water";

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

describe("Mudfest placement", () => {
  it("sits far out in the country, away from the hub", () => {
    const gap = Math.hypot(
      Math.max(hubBounds.minX - MUDFEST_CENTER.x, 0, MUDFEST_CENTER.x - hubBounds.maxX),
      Math.max(hubBounds.minZ - MUDFEST_CENTER.z, 0, MUDFEST_CENTER.z - hubBounds.maxZ),
    );
    expect(gap).toBeGreaterThan(350);
  });

  it("is clear of land plots, cabins, tree stands, fields, the runway and water", () => {
    const reach = MUDFEST_HALF * Math.SQRT2;
    for (const p of LAND_PLOTS) expect(dist(p, MUDFEST_CENTER)).toBeGreaterThan(reach + 40);
    for (const p of [...CABINS, ...TREESTANDS])
      expect(dist(p, MUDFEST_CENTER)).toBeGreaterThan(reach + 10);
    expect(dist(RUNWAY, MUDFEST_CENTER)).toBeGreaterThan(reach + RUNWAY.length);
    for (let dx = -MUDFEST_HALF; dx <= MUDFEST_HALF; dx += 15)
      for (let dz = -MUDFEST_HALF; dz <= MUDFEST_HALF; dz += 15) {
        const x = MUDFEST_CENTER.x + dx,
          z = MUDFEST_CENTER.z + dz;
        expect(fieldAt(x, z)).toBeFalsy();
        expect(waterDepthAt(x, z)).toBe(0);
      }
  });

  it("does not overlap any other mud patch", () => {
    const others = MUD_PATCHES.filter((p) => !MUDFEST_MUD.includes(p));
    for (const m of MUDFEST_MUD)
      for (const o of others) expect(dist(m, o)).toBeGreaterThan(m.radius + o.radius);
  });

  it("keeps bogs, trail, sign and car wash off each other and off the hill", () => {
    for (const b of MUDFEST_BOGS) {
      expect(inMudfest(b.x, b.z)).toBe(true);
      expect(dist(b, MUDFEST_HILL)).toBeGreaterThan(MUDFEST_HILL.radius + b.radius);
      expect(isRoad(b.x, b.z)).toBe(false);
    }
    for (const t of MUDFEST_TRAIL) {
      expect(dist(t, MUDFEST_HILL)).toBeGreaterThan(MUDFEST_HILL.radius);
      for (const b of MUDFEST_BOGS) expect(dist(t, b)).toBeGreaterThan(b.radius + t.radius);
    }
    expect(MUDFEST_TRAIL.length).toBeGreaterThan(40);
    expect(MUDFEST_MARKERS.length).toBeGreaterThan(10);
    expect(MUDFEST_BOGS.filter((b) => b.deep).length).toBeGreaterThanOrEqual(1);
    // The car wash stands on the flat entrance pad; the sign by the gate,
    // on the shoulder beside the road rather than in it.
    const e = MUDFEST_PADS.entrance;
    expect(Math.max(Math.abs(MUDFEST_CAR_WASH.x - e.x), Math.abs(MUDFEST_CAR_WASH.z - e.z))).toBeLessThan(e.half);
    expect(dist(MUDFEST_SIGN, e)).toBeLessThan(30);
    const l = Math.hypot(e.x, e.z);
    const along = -(MUDFEST_SIGN.x * e.x + MUDFEST_SIGN.z * e.z) / l + l;
    const road = { x: e.x - (e.x / l) * along, z: e.z - (e.z / l) * along };
    expect(dist(MUDFEST_SIGN, road)).toBeGreaterThan(9);
    expect(dist(MUDFEST_SIGN, MUDFEST_CAR_WASH)).toBeGreaterThan(12);
    expect(Math.abs(heightAt(MUDFEST_CAR_WASH.x, MUDFEST_CAR_WASH.z + 5) - heightAt(MUDFEST_CAR_WASH.x, MUDFEST_CAR_WASH.z - 5))).toBeLessThan(0.3);
  });

  it("is reached by a dirt road from the lake ring road", () => {
    const e = MUDFEST_PADS.entrance;
    const l = Math.hypot(e.x, e.z);
    // Walk from the pad back toward the lake: road the whole way to the ring.
    for (let d = e.half + 15; d < l - 440; d += 10)
      expect(isRoad(e.x - (e.x / l) * d, e.z - (e.z / l) * d)).toBe(true);
  });

  it("flattens the campground pad", () => {
    const c = MUDFEST_PADS.campground;
    const h = heightAt(c.x, c.z);
    for (const [dx, dz] of [[-20, -20], [20, 20], [-20, 20], [20, -20]])
      expect(Math.abs(heightAt(c.x + dx, c.z + dz) - h)).toBeLessThan(0.3);
  });
});

describe("the muddy hill", () => {
  it("rises about 16 m with a flat top and a steep face", () => {
    const base = heightAt(MUDFEST_HILL.x + MUDFEST_HILL.radius + 5, MUDFEST_HILL.z);
    const top = heightAt(MUDFEST_HILL.x, MUDFEST_HILL.z);
    expect(top - base).toBeGreaterThan(12);
    expect(mudfestHillHeight(MUDFEST_HILL.x, MUDFEST_HILL.z)).toBe(MUDFEST_HILL.height);
    expect(mudfestHillHeight(MUDFEST_HILL.x + MUDFEST_HILL.radius, MUDFEST_HILL.z)).toBe(0);
    let steepest = 0;
    for (let d = MUDFEST_HILL.top; d < MUDFEST_HILL.radius; d += 0.5) {
      const s =
        (mudfestHillHeight(MUDFEST_HILL.x + d, MUDFEST_HILL.z) -
          mudfestHillHeight(MUDFEST_HILL.x + d + 0.5, MUDFEST_HILL.z)) /
        0.5;
      steepest = Math.max(steepest, s);
    }
    const degrees = (Math.atan(steepest) * 180) / Math.PI;
    expect(degrees).toBeGreaterThan(25);
    expect(degrees).toBeLessThan(45);
    // The top really is level, so a ride set down there stays put.
    const middle = heightAt(MUDFEST_HILL.x, MUDFEST_HILL.z);
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 4)
      for (const r of [4, 8, 11])
        expect(
          Math.abs(
            heightAt(MUDFEST_HILL.x + Math.cos(a) * r, MUDFEST_HILL.z + Math.sin(a) * r) - middle,
          ),
        ).toBeLessThan(0.15);
    // The tower stands on the flat top.
    expect(dist(HILL_TOWER, MUDFEST_HILL)).toBeLessThan(MUDFEST_HILL.top);
  });

  it("is slick mud: very little grip on the slope", () => {
    const slope = { x: MUDFEST_HILL.x + 30, z: MUDFEST_HILL.z };
    expect(hillGrip(slope.x, slope.z)).toBeLessThanOrEqual(0.35);
    expect(hillGrip(MUDFEST_CENTER.x + 500, MUDFEST_CENTER.z)).toBe(1);
    expect(driveSurfaceAt(slope.x, slope.z)).toBe("mud");
  });

  it("has its hook post at the bottom, off the slope", () => {
    expect(dist(HILL_HOOK_POST, MUDFEST_HILL)).toBeGreaterThan(MUDFEST_HILL.radius);
    expect(mudfestHillHeight(HILL_HOOK_POST.x, HILL_HOOK_POST.z)).toBe(0);
    // A ride parked straight down the hill is never dragged through the post.
    const foot = {
      x: MUDFEST_HILL.x + HILL_DOWN.x * (MUDFEST_HILL.radius + 6),
      z: MUDFEST_HILL.z + HILL_DOWN.z * (MUDFEST_HILL.radius + 6),
    };
    for (let t = 0; t <= 1; t += 0.02) {
      const p = { x: foot.x + (HILL_PULL_END.x - foot.x) * t, z: foot.z + (HILL_PULL_END.z - foot.z) * t };
      expect(dist(p, HILL_HOOK_POST)).toBeGreaterThan(3);
    }
  });
});

describe("sliding back down", () => {
  it("drags an unhooked ride back down the slick face, never on the top or off the hill", () => {
    const x = MUDFEST_HILL.x + 30,
      z = MUDFEST_HILL.z;
    const dv = slideBack(x, z, 0, 0, 1 / 60);
    expect(dv.x).toBeGreaterThan(0); // away from the middle: downhill
    expect(Math.abs(dv.z)).toBeLessThan(1e-6);
    expect(slideBack(MUDFEST_HILL.x + 5, z, 0, 0, 1 / 60)).toEqual({ x: 0, z: 0 });
    expect(slideBack(MUDFEST_HILL.x + 80, z, 0, 0, 1 / 60)).toEqual({ x: 0, z: 0 });
    // Climbing at full throttle with no grip: two seconds later it is going backward.
    let v = 3;
    for (let i = 0; i < 120; i++) v -= slideBack(x, z, -v, 0, 1 / 60).x;
    expect(v).toBeLessThan(0);
    expect(-v).toBeLessThanOrEqual(SLIDE_BACK_MAX + 1e-9);
  });
});

describe("the hill winch", () => {
  it("offers to hook up at the bottom post, and to send the hook down at the top", () => {
    const post = hillWinchInteraction(HILL_HOOK_POST, "vehicle");
    expect(post?.label).toBe("🪝 Hook up hill winch");
    expect(post?.ready).toBe(true);
    expect(winchEnd(post!.id)).toBe("post");
    const tower = hillWinchInteraction(HILL_TOWER, "foot");
    // The tower's first step (lib/hillWinch.ts: Drop, Attach, Winch up).
    hillWinch.hookDown = false;
    const top = hillWinchInteraction(HILL_TOWER, "foot");
    expect(top?.label).toBe("🪝 Drop to the end");
    expect(winchEnd(top!.id)).toBe("drop");
    expect(tower).not.toBeNull();
    expect(hillWinchInteraction(MUDFEST_CENTER, "vehicle")).toBeNull();
    expect(hillWinchInteraction(HILL_HOOK_POST, "boat")).toBeNull();
  });

  it("reels a ride from the bottom post all the way to the top", () => {
    resetHillWinch();
    hookUp("quad-1");
    expect(isOnHillWinch("quad-1")).toBe(true);
    const ride = 0.8;
    const pos = { x: HILL_HOOK_POST.x, y: heightAt(HILL_HOOK_POST.x, HILL_HOOK_POST.z) + ride, z: HILL_HOOK_POST.z };
    let t = 0,
      arrived = false,
      fastest = 0,
      highest = 0,
      vy = 0;
    const dt = 1 / 60;
    while (t < 60 && !arrived) {
      const v = reelVelocity(pos);
      if (v.arrived) {
        arrived = true;
        break;
      }
      fastest = Math.max(fastest, Math.hypot(v.x, v.y, v.z));
      // Physics: gravity, the cable's vertical cap, and the ground below.
      vy = reelVertical(vy - 9.81 * dt, v.y);
      pos.x += v.x * dt;
      pos.z += v.z * dt;
      pos.y += vy * dt;
      const floor = heightAt(pos.x, pos.z) + ride;
      if (pos.y < floor) {
        pos.y = floor;
        vy = Math.max(vy, 0);
      }
      highest = Math.max(highest, pos.y - floor);
      t += dt;
    }
    // Never off the ground by more than a few centimeters: no hops.
    expect(highest).toBeLessThan(0.1);
    expect(arrived).toBe(true);
    expect(t).toBeLessThan(40);
    expect(fastest).toBeLessThan(4);
    expect(dist(pos, HILL_PULL_END)).toBeLessThan(3.5);
    expect(pos.y - heightAt(pos.x, pos.z)).toBeLessThan(ride + 0.5);
    unhook();
    expect(isOnHillWinch("quad-1")).toBe(false);
    expect(hillWinch.hookDown).toBe(false);
    resetHillWinch();
    expect(hillWinch.hookDown).toBe(true);
  });
});

describe("Mudfest mud", () => {
  it("trail mud is shallow slop, bogs hold on, the swamp hole gets you stuck", () => {
    const trail = mudPitAt(MUDFEST_TRAIL[0].x, MUDFEST_TRAIL[0].z);
    expect(trail?.trail).toBe(true);
    const bog = mudPitAt(MUDFEST_BOGS[0].x, MUDFEST_BOGS[0].z);
    expect(bog?.trail).toBe(false);
    expect(bog?.deep).toBe(false);
    const deep = MUDFEST_BOGS.find((b) => b.deep)!;
    expect(mudPitAt(deep.x, deep.z)?.deep).toBe(true);
    expect(sinkDepth(0.3, trail, false)).toBeLessThan(sinkDepth(0.3, bog, false));
    expect(mudDamping(0.15, true)).toBeLessThan(mudDamping(0.3));
  });
});

describe("Mudfest car wash", () => {
  it("is a second working wash bay", () => {
    expect(washBayAt(MUDFEST_CAR_WASH.x, MUDFEST_CAR_WASH.z)).toEqual(MUDFEST_CAR_WASH);
    expect(inWashBay(LANDMARKS.carWash.x, LANDMARKS.carWash.z)).toBe(true);
    expect(nearestWashDistance(MUDFEST_CAR_WASH.x + 4, MUDFEST_CAR_WASH.z)).toBeCloseTo(4);
  });
});

describe("GPS", () => {
  const ids = new Set(DESTINATIONS.map((d) => d.id));
  it("lists every landmark", () => {
    for (const key of Object.keys(LANDMARKS))
      expect(ids.has(key) || ids.has(LANDMARK_ALIASES[key] ?? ""), key).toBe(true);
    for (const target of Object.values(LANDMARK_ALIASES)) expect(ids.has(target)).toBe(true);
  });

  it("lists Mudfest and everything new", () => {
    for (const id of ["mudfest", "mudfestHill", "mudfestCarWash", "mudfestCamp", "airfield", "deliveryPallet", "grainElevator", "house", "farmDealer"])
      expect(ids.has(id), id).toBe(true);
    for (const st of TRAIN_STATIONS) expect(ids.has(`station-${st.name}`)).toBe(true);
    const deep = MUD_PATCHES.filter((p) => p.deep).length;
    expect(DESTINATIONS.filter((d) => d.id.startsWith("deepMud-")).length).toBe(deep);
    expect(DESTINATIONS.filter((d) => d.id.startsWith("helipad-")).length).toBe(2);
  });

  it("has unique ids and kid-friendly labels", () => {
    expect(ids.size).toBe(DESTINATIONS.length);
    for (const d of DESTINATIONS) expect(d.label).not.toMatch(/—/);
  });

  it("GPS-only places never steal the button, the Mudfest wash works the wash", () => {
    const camp = MUDFEST_PADS.campground;
    expect(nearbyDestination({ x: camp.x, z: camp.z })?.kind).not.toBe("place");
    expect(nearbyDestination(MUDFEST_CAR_WASH)?.kind).toBe("wash");
  });
});
