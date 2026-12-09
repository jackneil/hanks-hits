/**
 * Hank: "When I enter the game on the internet, it says I have $0, but it
 * should say I have $20,000 when I first get on."
 *
 * A guest's save loads through the store's persist merge (with the
 * untouched-progress settle step). A brand-new game starts with $20,000, and
 * a save from before the farm-store release (#102) keeps exactly the wallet
 * it had: nothing in loading or migrating sets money to 0.
 */
import { describe, expect, it } from "vitest";
import { defaultProgress, useFourWheeler3dStore, type FourWheeler3dState, type FourWheeler3dActions } from "../lib/store";
import { START_MONEY } from "../lib/constants";
import { PROGRESS_TIME_MARKER } from "@/shared/lib/untouchedProgress";

type Store = FourWheeler3dState & FourWheeler3dActions;
const merge = useFourWheeler3dStore.persist.getOptions().merge as (saved: unknown, current: Store) => Store;
const current = () => useFourWheeler3dStore.getState();

/** The adventure fields and ride fields a save of the code before #102 held (854071a). */
const OLD_ADVENTURE_KEYS = ["activeVehicleId", "activities", "aircraftOwned", "bucket", "collectedBones", "collectedSkulls", "delivery", "dog", "feeders", "fireWater", "fleet", "garageDoorOpen", "heldKills", "helperTask", "horses", "hunting", "inventory", "ladderRaised", "nextId", "outfit", "plots", "rider", "rocketOwned", "space", "stands", "trainOwned", "trophyCounts", "version"];
const OLD_RIDE_KEYS = ["capacity", "cargo", "cornLoad", "heading", "hitch", "id", "mud", "paint", "parked", "position", "purchasePrice", "speedUpgrade", "type"];
const pick = (o: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));

function oldSave(money: number, extra: Record<string, unknown> = {}) {
  const p = JSON.parse(JSON.stringify(defaultProgress)) as Record<string, unknown> & { adventure: Record<string, unknown> & { fleet: Record<string, Record<string, unknown>> } };
  delete p.unlimitedMoney; // new in #102
  const fleet = Object.fromEntries(Object.entries(p.adventure.fleet).map(([id, v]) => [id, pick(v, OLD_RIDE_KEYS)]));
  return { progress: { ...p, adventure: { ...pick(p.adventure, OLD_ADVENTURE_KEYS), fleet }, money, ...extra }, [PROGRESS_TIME_MARKER]: 1 };
}

describe("Hank: $20,000 when I first get on", () => {
  it("a brand-new game (nothing saved) starts with $20,000", () => {
    expect(defaultProgress.money).toBe(START_MONEY);
    expect(START_MONEY).toBe(20_000);
    expect(merge(undefined, current()).progress.money).toBe(START_MONEY);
  });

  it("a never-played save from before #102 loads with $20,000", () => {
    expect(merge(oldSave(START_MONEY, { lastModified: 0 }), current()).progress.money).toBe(START_MONEY);
  });

  it("a played save from before #102 keeps its own wallet", () => {
    expect(merge(oldSave(20_250, { totalEarned: 250, lastModified: Date.now() - 86_400_000 }), current()).progress.money).toBe(20_250);
  });

  it("a save from before #102 that spent its $20,000 (the $20,000 F-250) loads with $0, as saved", () => {
    const spent = oldSave(0, { ownedVehicles: ["atv", "truck"], lastModified: Date.now() - 86_400_000 });
    const loaded = merge(spent, current()).progress;
    expect(loaded.money).toBe(0);
    expect(loaded.unlimitedMoney).toBe(false);
  });

  it("an unprefixed save with no marker (the oldest key) keeps its wallet", () => {
    const { progress } = oldSave(31_000, { lastModified: 1_700_000_000_000 });
    expect(merge({ progress }, current()).progress.money).toBe(31_000);
  });
});
