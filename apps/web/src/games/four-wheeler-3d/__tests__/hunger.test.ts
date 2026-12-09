import { describe, it, expect, beforeEach } from "vitest";

import {
  HUNGER_HOURS,
  fullnessPercent,
  gameHours,
  hungerAlert,
  snoozeHunger,
  starvedBy,
  dogStarves,
  adoptDog,
  feedDog,
  ADOPT_DOG_PRICE,
} from "../lib/life";
import { useFourWheeler3dStore, defaultProgress } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { createAdventureProgress } from "../lib/adventureTypes";
import { START_MONEY } from "../lib/constants";

describe("hunger warnings", () => {
  it("reads a full meter as 100% and an empty one as 0%", () => {
    expect(fullnessPercent(0)).toBe(100);
    expect(fullnessPercent(HUNGER_HOURS)).toBe(0);
    expect(fullnessPercent(HUNGER_HOURS * 2)).toBe(0);
  });

  it("stays quiet above a quarter full", () => {
    expect(hungerAlert(17, 17, 0, null)).toBeNull();
  });

  it("warns under 25% for whoever is hungry", () => {
    expect(hungerAlert(18, 0, 0, null)).toEqual({
      you: true,
      dog: false,
      critical: false,
    });
    expect(hungerAlert(0, 18, 0, null)).toEqual({
      you: false,
      dog: true,
      critical: false,
    });
    expect(hungerAlert(19, 20, 0, null)?.you).toBe(true);
  });

  it("hides for two game hours after the X, then comes back", () => {
    const snooze = snoozeHunger(gameHours(1, 8), false);
    expect(snooze.untilHours).toBe(gameHours(1, 10));
    expect(hungerAlert(18, 0, gameHours(1, 9), snooze)).toBeNull();
    expect(hungerAlert(18, 0, gameHours(1, 10), snooze)?.you).toBe(true);
  });

  it("turns red under 10% and ignores a snooze taken while merely low", () => {
    const snooze = snoozeHunger(gameHours(1, 8), false);
    const alert = hungerAlert(22, 0, gameHours(1, 9), snooze);
    expect(alert?.critical).toBe(true);
  });

  it("lets the X hide the red card too", () => {
    const snooze = snoozeHunger(gameHours(1, 8), true);
    expect(hungerAlert(22, 0, gameHours(1, 9), snooze)).toBeNull();
  });

  it("names who starved once a meter hits empty", () => {
    expect(starvedBy(23.9, 23.9)).toBeNull();
    expect(starvedBy(24, 0)).toBe("you");
    expect(starvedBy(0, 24)).toBe("dog");
    // A dog that already died can't starve again.
    expect(starvedBy(0, 24, false)).toBeNull();
    expect(starvedBy(24, 24, false)).toBe("you");
  });
});

describe("starting over", () => {
  beforeEach(() => {
    useAdventureSession.getState().reset();
    useFourWheeler3dStore.setState({
      progress: {
        ...defaultProgress,
        money: 7,
        hunger: 24,
        trophies: 9,
        ownedVehicles: ["atv", "truck"],
        adventure: createAdventureProgress(),
      },
      hasStarted: true,
    });
    useFourWheeler3dStore.getState().progress.adventure.plots["plot-1"].owned =
      true;
    useFourWheeler3dStore.getState().progress.adventure.dog.hungerHours = 24;
  });

  it("gives back a brand-new game", () => {
    useFourWheeler3dStore.getState().startOver();
    const p = useFourWheeler3dStore.getState().progress;

    expect(p.money).toBe(START_MONEY);
    expect(p.hunger).toBe(0);
    expect(p.adventure.dog.hungerHours).toBe(0);
    expect(p.trophies).toBe(0);
    expect(p.ownedVehicles).toEqual(["atv"]);
    expect(p.adventure.plots["plot-1"].owned).toBe(false);
    expect(Object.keys(p.adventure.fleet)).toEqual(
      Object.keys(createAdventureProgress().fleet),
    );
    // A fresh timestamp is what tells the cloud sync to upload the wipe.
    expect(p.lastModified).toBeGreaterThan(0);
    expect(useFourWheeler3dStore.getState().hasStarted).toBe(false);
    expect(useAdventureSession.getState().starved).toBeNull();
  });

  it("keeps the comfort settings", () => {
    useFourWheeler3dStore.getState().updateSettings({ tiltEnabled: true });
    useFourWheeler3dStore.getState().startOver();
    expect(useFourWheeler3dStore.getState().progress.settings.tiltEnabled).toBe(
      true,
    );
  });
});

// Hank's rule: only the dog dies when it runs out of food.
describe("when the dog runs out of food", () => {
  const base = () => ({
    ...defaultProgress,
    money: 1000,
    hunger: 5,
    ownedVehicles: ["atv", "truck"],
  });

  it("only the dog dies: your money, rides and hunger stay", () => {
    const p = base();
    const after = dogStarves(p);
    expect(after.adventure.dog.alive).toBe(false);
    expect(after.money).toBe(1000);
    expect(after.hunger).toBe(5);
    expect(after.ownedVehicles).toEqual(["atv", "truck"]);
  });

  it("food can't bring the dog back, but a new puppy can", () => {
    const gone = dogStarves(base());
    expect(feedDog(gone)).toBeNull();
    const pup = adoptDog(gone)!;
    expect(pup.adventure.dog).toEqual({ alive: true, hungerHours: 0 });
    expect(pup.money).toBe(1000 - ADOPT_DOG_PRICE);
  });

  it("no puppy while you still have your dog, or without the money", () => {
    expect(adoptDog(base())).toBeNull();
    expect(adoptDog({ ...dogStarves(base()), money: ADOPT_DOG_PRICE - 1 })).toBeNull();
  });
});
