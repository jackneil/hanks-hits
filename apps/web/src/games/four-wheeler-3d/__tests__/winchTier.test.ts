import { describe, expect, it } from "vitest";
import { createAdventureProgress } from "../lib/adventureTypes";
import { adventureSchema } from "../lib/adventureSchema";
import { buyVehiclePart, type EconomyProgress } from "../lib/economy";
import { findPart, partPrice, partsFor } from "../lib/parts";
import {
  TOO_IMPORTANT_HINT,
  WEAK_WINCH_HINT,
  WINCH_TIERS,
  anchorPull,
  effectivePull,
  tierCable,
  tierPull,
  winchTier,
} from "../lib/winchTier";
import { createStuck, mudPitAt, pullStuck, pullNeeded, setStuckState, stepStuck, resetStuck, winchPull, type StuckState } from "../lib/stuck";
import { MUDFEST_SWAMP, swampFloods, swampPasses } from "../lib/swamp";
import { askHelp } from "../lib/helpTopics";
import { winchCapacity } from "../lib/winch";

// Hank: "customize your winch on your car and customize it to be super
// strong. Then it can pull you out of anything, or it can pull any tree down
// or anything down, or any car out of any mud."
const shop = (money = 1e6): EconomyProgress => {
  const adventure = createAdventureProgress();
  const base = Object.values(adventure.fleet)[0];
  adventure.fleet = {
    a: { ...base, id: "a", type: "truck", parts: [] },
    b: { ...base, id: "b", type: "truck", parts: [] },
  };
  adventure.activeVehicleId = "a";
  return { money, totalEarned: 0, ownedVehicles: ["truck"], adventure };
};
function buy(p: EconomyProgress, id: string, part: string): EconomyProgress {
  const r = buyVehiclePart(p, id, part);
  expect(r.ok, r.message).toBe(true);
  if (!r.ok) throw new Error(r.message);
  return { ...p, ...r.patch };
}

describe("winch upgrades in the shop", () => {
  it("sells Heavy-Duty for about $5,000 and the Super Winch for about $25,000", () => {
    expect(partPrice(findPart("winch-hd"))).toBe(5000);
    expect(partPrice(findPart("winch-super"))).toBe(25000);
    expect(partPrice(findPart("winch-stock"))).toBe(0);
    expect(partsFor("truck").map((p) => p.id)).toEqual(expect.arrayContaining(["winch-hd", "winch-super"]));
  });

  it("is per ride: upgrading one truck leaves the other on stock, and one winch at a time", () => {
    let p = shop();
    p = buy(p, "a", "winch-hd");
    expect(p.money).toBe(1e6 - 5000);
    p = buy(p, "a", "winch-super");
    expect(winchTier(p.adventure.fleet.a)).toBe("super");
    expect(p.adventure.fleet.a.parts.filter((id) => id.startsWith("winch-"))).toEqual(["winch-super"]);
    expect(winchTier(p.adventure.fleet.b)).toBe("stock");
  });

  it("says why when there is not enough money", () => {
    const r = buyVehiclePart(shop(1000), "a", "winch-super");
    expect(r.ok).toBe(false);
  });

  it("saves as a plain part id (old saves are stock)", () => {
    let p = shop();
    p = buy(p, "a", "winch-super");
    expect(adventureSchema.safeParse(p.adventure).success).toBe(true);
    expect(winchTier({ parts: [] })).toBe("stock");
    expect(winchTier(undefined)).toBe("stock");
  });
});

describe("what each winch can do", () => {
  it("Heavy-Duty pulls twice as hard with a longer cable; Super pulls anything", () => {
    const base = winchCapacity("truck");
    expect(tierPull(base, "hd")).toBe(base * 2);
    expect(tierCable("hd")).toBeGreaterThan(tierCable("stock"));
    expect(tierPull(base, "super")).toBeGreaterThan(tierPull(base, "hd") * 5);
    expect(WINCH_TIERS.super.drum).toBeGreaterThan(WINCH_TIERS.hd.drum);
    expect(WEAK_WINCH_HINT).toContain("Super Winch");
  });

  it("only the Super Winch pulls trees and rocks down, and never the important ones", () => {
    expect(anchorPull("stock", { kind: "tree", id: "tree:1" })).toBe("tow");
    expect(anchorPull("hd", { kind: "tree", id: "tree:1" })).toBe("tow");
    expect(anchorPull("super", { kind: "tree", id: "tree:1" })).toBe("down");
    expect(anchorPull("super", { kind: "rock", id: "rock:1" })).toBe("down");
    expect(anchorPull("super", { kind: "tree", id: "swamp-tree:4" })).toBe("protected");
    expect(anchorPull("super", { kind: "ride", id: "v9" })).toBe("tow");
    expect(TOO_IMPORTANT_HINT).toBe("That's too important to pull down!");
  });

  it("a weak winch on a heavy stuck truck can't do it; the Super Winch always can", () => {
    const needed = pullNeeded("nobody") * 4; // a heavy ride
    expect(effectivePull(1000, needed, "stock", true)).toBe(1000);
    expect(effectivePull(1000, needed, "super", true)).toBe(needed);
    expect(effectivePull(1000, needed, "super", false)).toBe(1000);
  });
});

describe("the Super Winch frees you from every stuck state", () => {
  const DT = 1 / 60;
  /** Get stuck at a spot, then pull with the Super Winch until free. */
  function stuckThenSuper(ride: { type: string; parts: string[] }, x: number, z: number, mass: number): StuckState {
    const rules = { passes: swampPasses(ride), floods: swampFloods(ride) };
    let s = createStuck(mass);
    for (let i = 0; i < 120 && !s.stuck; i++)
      s = stepStuck(s, { dt: DT, pit: mudPitAt(x, z), speed: 0, rating: 0.2, swamp: rules });
    expect(s.stuck, `${x},${z}`).toBe(true);
    const needed = 0.4 * mass * 9.81;
    const force = effectivePull(tierPull(winchCapacity(ride.type), "super"), needed, "super", true);
    for (let i = 0; i < 200 && s.stuck; i++) s = pullStuck(s, force, DT, { x: 1, z: 0 });
    return s;
  }

  it("a deep pit, the swamp and a flooded engine", () => {
    const atv = { type: "atv", parts: [] };
    // The Mudfest deep bog.
    expect(stuckThenSuper(atv, -1128, -760, 400).stuck).toBe(false);
    // The swamp edge (bogged) and the deep middle (flooded).
    expect(stuckThenSuper({ type: "truck", parts: ["snorkel"] }, MUDFEST_SWAMP.x - MUDFEST_SWAMP.halfX * 0.7, MUDFEST_SWAMP.z, 3000).stuck).toBe(false);
    const flooded = stuckThenSuper(atv, MUDFEST_SWAMP.x, MUDFEST_SWAMP.z, 400);
    expect(flooded.stuck).toBe(false);
    // Freed with a slide out and grace: it does not bog again mid-pull.
    expect(flooded.graceFor).toBeGreaterThan(0);
  });

  it("frees a heavy semi a stock winch could not budge", () => {
    resetStuck();
    const mass = 15000;
    setStuckState("semi", { ...createStuck(mass), stuck: true, why: "mud" });
    const stock = tierPull(winchCapacity("atv"), "stock");
    let freed = false;
    for (let i = 0; i < 300 && !freed; i++) freed = winchPull("semi", stock, DT);
    expect(freed).toBe(false);
    const superForce = effectivePull(tierPull(winchCapacity("atv"), "super"), pullNeeded("semi"), "super", true);
    for (let i = 0; i < 300 && !freed; i++) freed = winchPull("semi", superForce, DT);
    expect(freed).toBe(true);
    resetStuck();
  });

  it("Help knows the Super Winch", () => {
    for (const q of ["super winch", "pull a tree"]) expect(askHelp(q).best?.id, q).toBe("super-winch");
  });
});

describe("the Super Winch pulls trees down and cars out", () => {
  it("a tree pulled down falls (saved like a chainsawed tree) and drops logs", async () => {
    const { toppleTree } = await import("../components/TreeCrash");
    const { useFourWheeler3dStore } = await import("../lib/store");
    const { propsForChunk } = await import("../lib/terrain");
    const { sceneryId } = await import("../lib/activities");
    let tree = null as ReturnType<typeof propsForChunk>["trees"][number] | null;
    for (let i = 0; i < 40 && !tree; i++) tree = propsForChunk(i, i).trees[0] ?? null;
    expect(tree).not.toBeNull();
    const id = sceneryId("tree", tree!);
    expect(anchorPull("super", { kind: "tree", id })).toBe("down");
    toppleTree(tree!, 0);
    expect(useFourWheeler3dStore.getState().progress.adventure.activities.brokenProps).toContain(id);
  });

  it("drags another truck parked in the swamp out onto the bank", async () => {
    const { dragToward } = await import("../lib/winch");
    const { inSwamp, swampPoint } = await import("../lib/swamp");
    let truck = swampPoint(0.3, Math.PI);
    const drum = swampPoint(1.5, Math.PI);
    for (let i = 0; i < 2000; i++) {
      const moved = dragToward(truck, drum, 0.05, 4);
      truck = moved;
      if (moved.arrived) break;
    }
    expect(inSwamp(truck.x, truck.z)).toBe(false);
  });
});

describe("pulled trees fall away from the puller", () => {
  it("never lands on the ride, whichever way the ride faces or the tree stands", async () => {
    const { treeFallHeading, trunkHitsRide, fallenTreeLength } = await import("../lib/winchTier");
    for (let a = 0; a < 24; a++)
      for (const dist of [4, 7, 12])
        for (const rideHeading of [0, 0.7, 1.6, 3.1, -2.2]) {
          const ride = { x: 0, z: 0, halfX: 1.2, halfZ: 2.9, heading: rideHeading };
          const tree = { x: Math.sin(a * 0.26) * dist, z: Math.cos(a * 0.26) * dist };
          const len = fallenTreeLength(1.4);
          const h = treeFallHeading(tree, ride, len);
          expect(trunkHitsRide(tree, h, len, ride), `${a} ${dist} ${rideHeading}`).toBe(false);
        }
  });

  it("falls straight away along the cable line", async () => {
    const { treeFallHeading } = await import("../lib/winchTier");
    const h = treeFallHeading({ x: 0, z: 10 }, { x: 0, z: 0, halfX: 1.2, halfZ: 2.9, heading: 0 }, 12);
    expect(h).toBeCloseTo(0);
  });
});

describe("the Super Winch rights a flipped ride", () => {
  it("Winch in on your roof: Super rolls you back over, smaller winches say why not", async () => {
    const { flipRescue } = await import("../lib/winchTier");
    expect(flipRescue("super", true, -1, 10)).toBe("right");
    expect(flipRescue("super", true, 0.1, 10)).toBe("right");
    expect(flipRescue("hd", true, -1, 10)).toBe("weak");
    expect(flipRescue("super", false, -1, 10)).toBeNull();
    expect(flipRescue("super", true, 1, 10)).toBeNull();
    // Not over and over: once every few seconds.
    expect(flipRescue("super", true, -1, 1)).toBeNull();
  });

  it("the righting press reaches the ride (the same reset the flip button uses)", async () => {
    const { pressUiOneShot, uiOneShots } = await import("../lib/controls");
    uiOneShots.clear();
    pressUiOneShot("reset");
    expect(uiOneShots.has("reset")).toBe(true);
    uiOneShots.clear();
  });
});

describe("any car out of any mud", () => {
  it("offers borrowed, army and world rides (stunt lot, motor pool) as winch anchors", async () => {
    const { anchorsNear } = await import("../components/Winch");
    const { registerSceneryRide, borrowedFleetId } = await import("../lib/sceneryRides");
    const { MILITARY_TYPES } = await import("../lib/armyCatalog");
    const adventure = createAdventureProgress();
    const base = Object.values(adventure.fleet)[0];
    const army = { ...base, id: "borrowed-army-1", type: MILITARY_TYPES[0], position: { x: 3, y: 0, z: 0 } };
    const off = registerSceneryRide({ id: "test-lot-truck", type: "truck", position: { x: -3, y: 0, z: 0 }, heading: 0 });
    const offShow = registerSceneryRide({ id: "test-show", type: "truck", position: { x: 0, y: 0, z: 3 }, heading: 0, display: true });
    const found = anchorsNear({ x: 0, z: 0 }, [army], [], []);
    off();
    offShow();
    const ids = found.map((x) => x.id);
    expect(ids).toContain("borrowed-army-1");
    expect(ids).toContain(borrowedFleetId("test-lot-truck"));
    expect(found.find((x) => x.id === borrowedFleetId("test-lot-truck"))?.scenery).toBe("test-lot-truck");
    // Dealer show rides only ever show their price.
    expect(ids).not.toContain(borrowedFleetId("test-show"));
  });

  it("hooking a world ride borrows it ($0, never sold) so it can be dragged out", async () => {
    const { borrowSceneryRide, borrowedFleetId } = await import("../lib/sceneryRides");
    const { dragToward } = await import("../lib/winch");
    const { inSwamp, swampPoint } = await import("../lib/swamp");
    const adventure = createAdventureProgress();
    const at = swampPoint(0.4, 0);
    const next = borrowSceneryRide(adventure, { id: "stuck-army", type: "truck", position: { x: at.x, y: 0, z: at.z }, heading: 0 })!;
    const ride = next.fleet[borrowedFleetId("stuck-army")];
    expect(ride.purchasePrice).toBe(0);
    let p = { x: ride.position.x, z: ride.position.z };
    const drum = swampPoint(1.5, 0);
    for (let i = 0; i < 3000; i++) {
      const m = dragToward(p, drum, 0.05, 4);
      p = m;
      if (m.arrived) break;
    }
    expect(inSwamp(p.x, p.z)).toBe(false);
  });
});
