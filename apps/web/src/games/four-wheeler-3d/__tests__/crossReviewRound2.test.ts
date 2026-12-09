/**
 * Cross-review fixes, round 2:
 *   - the war's robots, robot base and squad tints are built once for the
 *     whole game, so war after war ("Try Again") never grows graphics memory
 *   - RV Town's painted signs are made once and shared
 *   - sleeping through midnight is a real new day (rentals come due, the
 *     game clock never runs backwards), a nap is not
 *   - the war prize pays once per win, trimmed (and said so) at the money cap
 *   - Try Again keeps your name tag; ride 10+ at RV Town gets its own spot;
 *     the rental strip says "(today!)" on the due day
 */
import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { robotBaseGeometry, squadTintMaterials, warRobotGeometry } from "../components/army/ArmyWarView";
import { rvTownSign } from "../components/RvTown";
import { sleepWake } from "../lib/dayNight";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { payWarPrize, WAR_PRIZE, warPrizeFor, warPrizeLine } from "../lib/armyEconomy";
import { warTagName } from "../lib/armySession";
import { createAdventureProgress } from "../lib/adventureTypes";
import { adventureSchema } from "../lib/adventureSchema";
import { freeCampsite, rentAtRvTown, dueRentals } from "../lib/rvTown";
import { RV_LINEUP, RV_TOWN_AREA, RV_TOWN_OFFICE, rentalCountdown } from "../lib/rvTownData";
import { STORE_CATALOGS } from "../lib/catalog";
import { rideBox, boxesOverlap } from "../lib/deliveryLot";
import { gameHour } from "../lib/grassSeed";

describe("repeated wars don't grow graphics memory", () => {
  it("shares one set of robot, robot-base and squad shapes over 3 Try Agains", () => {
    const first = { robots: warRobotGeometry(), base: robotBaseGeometry(), tints: squadTintMaterials() };
    const created: THREE.BufferGeometry[] = [];
    const before = THREE.BufferGeometry.prototype.setAttribute;
    THREE.BufferGeometry.prototype.setAttribute = function (this: THREE.BufferGeometry, ...args: Parameters<typeof before>) {
      if (!created.includes(this)) created.push(this);
      return before.apply(this, args);
    } as typeof before;
    try {
      for (let war = 0; war < 3; war++) {
        expect(warRobotGeometry()).toBe(first.robots);
        expect(robotBaseGeometry()).toBe(first.base);
        expect(squadTintMaterials()).toBe(first.tints);
      }
    } finally {
      THREE.BufferGeometry.prototype.setAttribute = before;
    }
    // Not one new geometry was built for the later wars.
    expect(created).toHaveLength(0);
  });

  it("makes each RV Town sign once, however often the town comes into view", () => {
    let made = 0;
    const make = () => {
      made++;
      return new THREE.MeshBasicMaterial();
    };
    const a = rvTownSign("test|card", make);
    for (let i = 0; i < 3; i++) expect(rvTownSign("test|card", make)).toBe(a);
    expect(made).toBe(1);
  });
});

describe("sleeping is a real new day", () => {
  beforeEach(() => {
    useFourWheeler3dStore.setState({ progress: structuredClone(defaultProgress), clock: 22 });
  });

  it("through midnight: the day counts up once, and only once", () => {
    expect(sleepWake(22, 6)).toEqual({ timeOfDay: 6, newDay: true });
    expect(sleepWake(6.5, 6)).toEqual({ timeOfDay: 6, newDay: true });
    expect(sleepWake(13, 18)).toEqual({ timeOfDay: 18, newDay: false });
    const store = useFourWheeler3dStore.getState();
    const day = store.progress.day;
    const hourBefore = gameHour(day, 22);
    expect(store.sleepUntil(6)).toBe(true);
    const after = useFourWheeler3dStore.getState();
    expect(after.progress.day).toBe(day + 1);
    expect(after.clock).toBe(6);
    expect(after.progress.timeOfDay).toBe(6);
    // The game clock moved forward (it used to jump 16 hours back).
    expect(gameHour(after.progress.day, after.clock)).toBe(hourBefore + 8);
  });

  it("a nap later the same day stays the same day", () => {
    useFourWheeler3dStore.setState({ clock: 13 });
    const day = useFourWheeler3dStore.getState().progress.day;
    expect(useFourWheeler3dStore.getState().sleepUntil(18)).toBe(false);
    expect(useFourWheeler3dStore.getState().progress.day).toBe(day);
    expect(useFourWheeler3dStore.getState().clock).toBe(18);
  });

  it("an RV rented for one night comes due after sleeping in it", () => {
    const offer = STORE_CATALOGS.rvTown.find((o) => o.key === "classa")!;
    const day = useFourWheeler3dStore.getState().progress.day;
    const p = { money: 1e6, totalEarned: 0, ownedVehicles: ["atv"], adventure: createAdventureProgress() };
    const r = rentAtRvTown(p, offer.id, 1, day);
    if (!r.ok) throw new Error(r.message);
    const s = useFourWheeler3dStore.getState();
    s.updateProgress((pr) => ({ ...pr, adventure: r.patch.adventure }));
    expect(dueRentals(useFourWheeler3dStore.getState().progress.adventure, day, 22)).toEqual([]);
    useFourWheeler3dStore.getState().sleepUntil(7);
    const now = useFourWheeler3dStore.getState();
    expect(dueRentals(now.progress.adventure, now.progress.day, now.clock)).toHaveLength(1);
  });
});

describe("the war prize", () => {
  const wallet = (money: number) => ({ money, totalEarned: 0, ownedVehicles: ["atv"], adventure: createAdventureProgress() });

  it("pays the whole $100,000,000 for each win", () => {
    const r = payWarPrize(wallet(5));
    expect(r.ok && r.paid).toBe(WAR_PRIZE);
    if (r.ok) expect(r.patch.money).toBe(5 + WAR_PRIZE);
    expect(warPrizeLine(WAR_PRIZE)).toBe("+$100,000,000!");
  });

  it("trims at the money cap and says what it really paid", () => {
    const nearlyFull = 1e12 - 2_500_000;
    expect(warPrizeFor(nearlyFull)).toBe(2_500_000);
    const r = payWarPrize(wallet(nearlyFull));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.paid).toBe(2_500_000);
    expect(r.patch.money).toBe(1e12);
    expect(r.message).toContain("+$2,500,000 (your piggy bank is full!)");
    const full = payWarPrize(wallet(1e12));
    expect(full.ok && full.paid).toBe(0);
    expect(warPrizeLine(0)).toBe("+$0 (your piggy bank is full!)");
  });
});

describe("small fixes", () => {
  it("Try Again keeps the name tag the hut gives", () => {
    expect(warTagName("HANK")).toBe("Hank");
    expect(warTagName("toolongname")).toBeUndefined();
    expect(warTagName(undefined)).toBeUndefined();
  });

  it("says (today!) on the due day and (tomorrow!) the day before", () => {
    expect(rentalCountdown(0)).toBe(" (today!)");
    expect(rentalCountdown(1)).toBe(" (tomorrow!)");
    expect(rentalCountdown(3)).toBe(" (3 days)");
  });

  it("parks ride 10, 11 and 12 at RV Town on spots of their own, clear of the show lineup and office", () => {
    const a = createAdventureProgress();
    const base = Object.values(a.fleet)[0];
    const spots: { x: number; z: number }[] = [];
    for (let i = 0; i < 12; i++) {
      const spot = freeCampsite(a.fleet, "classa");
      spots.push(spot);
      a.fleet[`rv-${i}`] = { ...base, id: `rv-${i}`, type: "classa", position: { x: spot.x, y: 0, z: spot.z }, heading: spot.heading, parked: true, cargo: [] };
    }
    const boxes = Object.values(a.fleet)
      .filter((v) => v.id.startsWith("rv-"))
      .map((v) => rideBox(v));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) expect(boxesOverlap(boxes[i], boxes[j]), `rides ${i} and ${j}`).toBe(false);
    for (const s of spots.slice(8)) {
      // In town east of the office, or the field just north of town.
      const inTown = s.x >= RV_TOWN_AREA.minX && s.x <= RV_TOWN_AREA.maxX && s.z >= RV_TOWN_AREA.minZ && s.z <= RV_TOWN_AREA.maxZ;
      expect(inTown || (s.z > RV_TOWN_AREA.maxZ && s.z < RV_TOWN_AREA.maxZ + 80)).toBe(true);
      expect(Math.abs(s.x - RV_TOWN_OFFICE.x) > RV_TOWN_OFFICE.width / 2 + 1 || Math.abs(s.z - RV_TOWN_OFFICE.z) > RV_TOWN_OFFICE.depth / 2 + 1).toBe(true);
      for (const show of RV_LINEUP) expect(Math.hypot(s.x - show.x, s.z - show.z)).toBeGreaterThan(4);
    }
    expect(adventureSchema.safeParse(a).success).toBe(true);
  });
});
