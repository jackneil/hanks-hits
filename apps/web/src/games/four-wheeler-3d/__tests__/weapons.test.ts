import { describe, expect, it } from "vitest";
import { createAdventureProgress } from "../lib/adventureTypes";
import {
  GEAR_PACK_SIZES,
  ammoCount,
  applyShotToAnimal,
  currentWeapon,
  fireShot,
  shotRange,
  BINO_SHOT_RANGE,
  SHOT_RANGE,
  stepWildlife,
  swapWeapon,
  tickWounded,
  TRAIL_DOTS,
  type AnimalType,
  type WildlifeAnimal,
  type WildlifeContext,
  woundWildlife,
} from "../lib/hunting";
import { buyOffer } from "../lib/economy";
import { STORE_CATALOGS } from "../lib/catalog";
import { defaultProgress, type FourWheeler3dProgress } from "../lib/store";

const fresh = (): FourWheeler3dProgress => ({
  ...structuredClone(defaultProgress),
  adventure: createAdventureProgress(),
});
const point = (x = 1000, z = 1000) => ({ x, y: 0, z });
const animal = (
  type: AnimalType = "buck",
  id = "animal-0",
  x = 1000,
  z = 1000,
): WildlifeAnimal => ({
  id,
  type,
  position: point(x, z),
  heading: 0,
  speed: 0,
  targetSpeed: 0,
  turnIn: 100,
  calledFor: 0,
  woundedHoursLeft: 0,
  fleeFor: 0,
  trail: [],
  alive: true,
});
/** A hunter with everything the Hunting Store sells for shooting. */
const armed = (over: Record<string, number> = {}): FourWheeler3dProgress => {
  const p = fresh();
  p.adventure.inventory = { rifle: 1, bow: 1, ammo: 5, arrows: 5, ...over };
  return p;
};
const context = (): WildlifeContext => ({
  player: point(1000, 1000),
  mode: "foot",
  camo: false,
  feeders: [],
  protected: true,
});

describe("hunting store weapons and ammo", () => {
  it("sells a rifle, bullets, a bow and arrows", () => {
    const keys = STORE_CATALOGS.huntStore.map((o) => o.key);
    for (const key of ["rifle", "ammo", "bow", "arrows"])
      expect(keys).toContain(key);
  });

  it("gives a whole pack of ammo per purchase", () => {
    const p = fresh();
    p.money = 100000;
    const bought = buyOffer(p, "huntStore:arrows", point(0, 0));
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    expect(bought.patch.adventure.inventory.arrows).toBe(
      GEAR_PACK_SIZES.arrows,
    );
  });

  it("refuses to shoot with no weapon at all", () => {
    const p = armed({ rifle: 0, bow: 0 });
    const shot = fireShot(p, animal());
    expect(shot.outcome).toBe("no-weapon");
    expect(currentWeapon(p.adventure)).toBeNull();
  });

  it("refuses to shoot with no ammo and says where to buy more", () => {
    const p = armed({ rifle: 0, ammo: 0, arrows: 0 });
    p.adventure.hunting.useBow = true;
    const shot = fireShot(p, animal());
    expect(shot.outcome).toBe("no-ammo");
    expect(shot.message).toContain("Out of arrows");
    expect(shot.message).toContain("hunting store");
  });

  it("uses up one bullet per shot, hit or miss", () => {
    let p = armed();
    p = fireShot(p, null).progress;
    expect(ammoCount(p.adventure, "rifle")).toBe(4);
    p = fireShot(p, animal()).progress;
    expect(ammoCount(p.adventure, "rifle")).toBe(3);
  });

  it("swaps between the rifle and the bow, and only to a weapon you own", () => {
    const swapped = swapWeapon(armed());
    expect(swapped.ok).toBe(true);
    expect(currentWeapon(swapped.progress.adventure)).toBe("bow");
    expect(currentWeapon(swapWeapon(swapped.progress).progress.adventure)).toBe(
      "rifle",
    );
    expect(swapWeapon(armed({ bow: 0 })).ok).toBe(false);
  });

  it("falls back to the weapon you own when the other one is gone", () => {
    const p = armed({ rifle: 0 });
    expect(currentWeapon(p.adventure)).toBe("bow");
  });

  it("reaches farther with binoculars", () => {
    const p = armed();
    expect(shotRange(p.adventure)).toBe(SHOT_RANGE);
    p.adventure.inventory.bino = 1;
    expect(shotRange(p.adventure)).toBe(BINO_SHOT_RANGE);
  });
});

describe("rifle shots", () => {
  it("tags the animal on the spot", () => {
    const target = animal();
    const shot = fireShot(armed(), target);
    expect(shot.outcome).toBe("kill");
    expect(shot.progress.adventure.hunting.carcasses).toHaveLength(1);
    expect(shot.progress.adventure.hunting.carcasses[0].position).toEqual(
      point(1000, 1000),
    );
    expect(shot.progress.adventure.hunting.wounded).toHaveLength(0);
    applyShotToAnimal(target, shot.outcome);
    expect(target.alive).toBe(false);
  });

  it("finishes an animal an arrow hurt in an older save", () => {
    const target = animal();
    const p = armed();
    // Saves from before Hank's one-hit rule can still hold a hurt animal.
    const hurt = { ...p, adventure: woundWildlife(p.adventure, target) };
    applyShotToAnimal(target, "wound");
    const killed = fireShot(hurt, target);
    expect(killed.weapon).toBe("rifle");
    expect(killed.outcome).toBe("kill");
    expect(killed.progress.adventure.hunting.wounded).toHaveLength(0);
  });
});

describe("bow shots", () => {
  // Hank's rule: one hit drops any animal, with the bow as well as the rifle.
  it("drops the animal with the first arrow", () => {
    const target = animal();
    const shot = fireShot(swapWeapon(armed()).progress, target);
    expect(shot.weapon).toBe("bow");
    expect(shot.outcome).toBe("kill");
    expect(shot.progress.adventure.hunting.carcasses).toHaveLength(1);
    expect(shot.progress.adventure.hunting.wounded).toHaveLength(0);
    applyShotToAnimal(target, shot.outcome);
    expect(target.alive).toBe(false);
  });
});

describe("animals hurt in older saves", () => {
  const wound = () => {
    const target = animal();
    const p = armed();
    const shot = {
      progress: { ...p, adventure: woundWildlife(p.adventure, target) },
    };
    applyShotToAnimal(target, "wound");
    return { target, shot };
  };

  it("runs off fast and leaves a trail of dots to follow", () => {
    const { target } = wound();
    const before = { ...target.position };
    for (let i = 0; i < 200; i++) stepWildlife([target], context(), 0.1);
    const ran = Math.hypot(
      target.position.x - before.x,
      target.position.z - before.z,
    );
    expect(ran).toBeGreaterThan(20);
    expect(target.trail.length).toBeGreaterThan(3);
    expect(target.trail.length).toBeLessThanOrEqual(TRAIL_DOTS);
  });

  it("drops on its own four game hours later, right where it is", () => {
    const { target, shot } = wound();
    target.position.x = 1234;
    target.position.z = -567;
    const lookup = (id: string) => (id === target.id ? target : undefined);
    const waited = tickWounded(shot.progress.adventure, 3, lookup);
    expect(waited.dropped).toHaveLength(0);
    expect(waited.adventure.hunting.wounded[0].hoursLeft).toBeCloseTo(1);
    const done = tickWounded(waited.adventure, 1.5, lookup);
    expect(done.dropped).toEqual([target]);
    expect(done.adventure.hunting.wounded).toHaveLength(0);
    expect(done.adventure.hunting.carcasses[0].position).toEqual({
      x: 1234,
      y: 0,
      z: -567,
    });
    applyShotToAnimal(target, "kill");
    expect(target.alive).toBe(false);
    expect(target.trail).toHaveLength(0);
  });
});
