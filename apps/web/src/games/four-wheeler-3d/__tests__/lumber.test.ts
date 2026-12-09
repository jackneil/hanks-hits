import { describe, expect, it } from "vitest";
import { createAdventureProgress } from "../lib/adventureTypes";
import type { AdventureProgress } from "../lib/adventureTypes";
import { findOffer, isTrailer, resalePrice } from "../lib/catalog";
import {
  sellChainsaw,
  sellLogs,
  sellVehicle,
  buyOffer,
  type EconomyProgress,
} from "../lib/economy";
import {
  addLogs,
  addStack,
  buildStack,
  carriedLogs,
  CHAINSAW_PRICE,
  CHAINSAW_RESALE,
  fellTree,
  fellTreeProgress,
  holdingChainsaw,
  logCountFor,
  LOG_VALUE,
  LUMBER_TRAILER_CAPACITY,
  MAX_CARRY,
  MAX_LOGS,
  MAX_STACKS,
  nearestLog,
  pickUpLogProgress,
  sellBoxItems,
  stackLogsProgress,
  takeFromStack,
  takeStackProgress,
  toggleChainsawRack,
} from "../lib/lumber";
import { lumberInteractions } from "../lib/interactions";
import { migrateAdventure } from "../lib/migration";

const here = { x: -430, y: 2, z: -30 };
const money = (m = 20000): EconomyProgress => ({
  money: m,
  totalEarned: 0,
  ownedVehicles: ["atv"],
  adventure: createAdventureProgress(),
});
/** A save with a chainsaw in hand, standing at the origin of the test world. */
function withChainsaw(): AdventureProgress {
  const a = createAdventureProgress();
  a.inventory.chainsaw = 1;
  return a;
}

describe("felling a tree", () => {
  it("drops three to five logs around the stump, always the same for one tree", () => {
    for (const tree of [
      { x: 12.5, z: -40.25 },
      { x: -300.1, z: 88.75 },
      { x: 0, z: 0 },
    ]) {
      const { logs, nextSeq } = fellTree(tree, 7);
      expect(logs.length).toBe(logCountFor(tree));
      expect(logs.length).toBeGreaterThanOrEqual(3);
      expect(logs.length).toBeLessThanOrEqual(5);
      expect(nextSeq).toBe(7 + logs.length);
      expect(new Set(logs.map((l) => l.id)).size).toBe(logs.length);
      for (const log of logs) {
        const distance = Math.hypot(log.x - tree.x, log.z - tree.z);
        expect(distance).toBeGreaterThan(1);
        expect(distance).toBeLessThan(2);
      }
      expect(fellTree(tree, 7).logs).toEqual(logs);
    }
  });

  it("remembers the tree is gone and never grows the save without a limit", () => {
    let a = createAdventureProgress();
    a = fellTreeProgress(a, "tree:1.000:2.000", { x: 1, z: 2 });
    expect(a.activities.brokenProps).toContain("tree:1.000:2.000");
    expect(a.logs.length).toBeGreaterThanOrEqual(3);
    // The same tree twice never doubles up in the removed set.
    a = fellTreeProgress(a, "tree:1.000:2.000", { x: 1, z: 2 });
    expect(
      a.activities.brokenProps.filter((id) => id === "tree:1.000:2.000").length,
    ).toBe(1);
    for (let i = 0; i < 120; i++)
      a = fellTreeProgress(a, `tree:${i}:0`, { x: i, z: 0 });
    expect(a.logs.length).toBe(MAX_LOGS);
  });

  it("keeps the newest logs and stacks inside the saved limits", () => {
    const log = (id: string) => ({ id, x: 0, z: 0, heading: 0 });
    const logs = addLogs(
      Array.from({ length: MAX_LOGS }, (_, i) => log(`old-${i}`)),
      [log("new")],
    );
    expect(logs.length).toBe(MAX_LOGS);
    expect(logs.at(-1)!.id).toBe("new");
    expect(logs.some((l) => l.id === "old-0")).toBe(false);
    let stacks = Array.from({ length: MAX_STACKS }, (_, i) => ({
      ...log(`s-${i}`),
      count: 2,
    }));
    stacks = addStack(stacks, { ...log("fresh"), count: 3 });
    expect(stacks.length).toBe(MAX_STACKS);
    expect(stacks.at(-1)!.id).toBe("fresh");
  });
});

describe("picking logs up", () => {
  it("fills your arms with four logs and no more", () => {
    let a = createAdventureProgress();
    a = { ...a, logs: fellTree({ x: 0, z: 0 }, 1).logs };
    const ids = a.logs.map((l) => l.id);
    for (let i = 0; i < Math.min(ids.length, MAX_CARRY); i++) {
      const result = pickUpLogProgress(a, ids[i])!;
      a = result.adventure;
      expect(carriedLogs(a.inventory)).toBe(i + 1);
    }
    expect(carriedLogs(a.inventory)).toBeLessThanOrEqual(MAX_CARRY);
    // A fifth log has nowhere to go until the kid stacks or sells.
    a = { ...a, inventory: { ...a.inventory, logs: MAX_CARRY } };
    const extra = { id: "extra", x: 0, z: 0, heading: 0 };
    const full = pickUpLogProgress({ ...a, logs: [extra] }, "extra")!;
    expect(carriedLogs(full.adventure.inventory)).toBe(MAX_CARRY);
    expect(full.adventure.logs).toHaveLength(1);
    expect(full.message).toContain("full");
  });

  it("loads the hitched lumber trailer instead when it is right there", () => {
    const a = createAdventureProgress();
    const ride = a.fleet["starter-atv"];
    a.fleet.lumber = {
      ...ride,
      id: "lumber",
      type: "lumbertrailer",
      position: { ...ride.position },
      capacity: 0,
      logLoad: 0,
    };
    a.fleet["starter-atv"] = { ...ride, hitch: "lumber" };
    a.logs = [{ id: "log-1", ...ride.position, heading: 0 }];
    const result = pickUpLogProgress(a, "log-1")!;
    expect(result.adventure.fleet.lumber.logLoad).toBe(1);
    expect(carriedLogs(result.adventure.inventory)).toBe(0);
    expect(result.adventure.logs).toHaveLength(0);
    // A full trailer stops taking logs.
    const packed = {
      ...result.adventure,
      logs: [{ id: "log-2", ...ride.position, heading: 0 }],
      fleet: {
        ...result.adventure.fleet,
        lumber: {
          ...result.adventure.fleet.lumber,
          logLoad: LUMBER_TRAILER_CAPACITY,
        },
      },
    };
    const spill = pickUpLogProgress(packed, "log-2")!;
    expect(carriedLogs(spill.adventure.inventory)).toBe(1);
  });

  it("finds the closest log within reach and ignores far ones", () => {
    const logs = [
      { id: "close", x: 1, z: 0, heading: 0 },
      { id: "closer", x: 0.3, z: 0, heading: 0 },
      { id: "far", x: 40, z: 0, heading: 0 },
    ];
    expect(nearestLog(logs, { x: 0, z: 0 })!.id).toBe("closer");
    expect(nearestLog(logs, { x: 40, z: 20 })).toBe(null);
  });
});

describe("stacking logs", () => {
  it("needs two logs, empties your arms and can be picked back up", () => {
    let a = createAdventureProgress();
    a.inventory.logs = 1;
    expect(stackLogsProgress(a, { x: 5, z: 5 }, 0)).toBe(null);
    a.inventory.logs = 3;
    const stacked = stackLogsProgress(a, { x: 5, z: 5 }, 1.2)!;
    a = stacked.adventure;
    expect(a.stacks).toHaveLength(1);
    expect(a.stacks[0].count).toBe(3);
    expect(a.stacks[0].heading).toBe(1.2);
    expect(carriedLogs(a.inventory)).toBe(0);
    const taken = takeStackProgress(a, a.stacks[0].id)!;
    expect(carriedLogs(taken.adventure.inventory)).toBe(3);
    expect(taken.adventure.stacks).toHaveLength(0);
  });

  it("leaves the rest of the pile behind when your arms fill up", () => {
    const stacks = [buildStack(10, { x: 0, z: 0 }, 0, "stack-1")];
    const { stacks: left, taken } = takeFromStack(stacks, "stack-1", MAX_CARRY);
    expect(taken).toBe(MAX_CARRY);
    expect(left[0].count).toBe(10 - MAX_CARRY);
    expect(takeFromStack(left, "missing", 2).taken).toBe(0);
  });
});

describe("the chainsaw", () => {
  it("costs $5,000 at the Anything Store and the Hunting Store", () => {
    for (const id of ["anyStore:chainsaw", "huntStore:chainsaw"]) {
      const offer = findOffer(id)!;
      expect(offer.price).toBe(CHAINSAW_PRICE);
      expect(offer.kind).toBe("gear");
    }
    const bought = buyOffer(money(5000), "anyStore:chainsaw", here);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    expect(bought.patch.adventure.inventory.chainsaw).toBe(1);
    expect(bought.patch.money).toBe(0);
    // Buying a second one is refused: it would have nowhere to live.
    expect(
      buyOffer({ ...money(20000), ...bought.patch }, "huntStore:chainsaw", here)
        .ok,
    ).toBe(false);
  });

  it("lives in exactly one place: your hands or one rack", () => {
    const a = withChainsaw();
    expect(holdingChainsaw(a)).toBe(true);
    const racked = toggleChainsawRack(a, "starter-atv")!;
    expect(racked.adventure.fleet["starter-atv"].rackChainsaw).toBe(true);
    expect(holdingChainsaw(racked.adventure)).toBe(false);
    const moved = toggleChainsawRack(racked.adventure, "starter-truck-1")!;
    expect(moved.adventure.fleet["starter-atv"].rackChainsaw).toBe(false);
    expect(moved.adventure.fleet["starter-truck-1"].rackChainsaw).toBe(true);
    const back = toggleChainsawRack(moved.adventure, "starter-truck-1")!;
    expect(holdingChainsaw(back.adventure)).toBe(true);
    // A sailboat has no bed to put it on.
    expect(toggleChainsawRack(a, "starter-boat")).toBe(null);
  });

  it("offers the rack prompt beside your ride, with the L key wording", () => {
    const a = withChainsaw();
    const at = a.fleet["starter-atv"].position;
    const prompts = lumberInteractions(at, "foot", a);
    const rack = prompts.find((i) => i?.kind === "lumber-rack");
    expect(rack?.label).toBe("Put chainsaw on rack");
    const on = toggleChainsawRack(a, "starter-atv")!.adventure;
    expect(
      lumberInteractions(at, "foot", on).find((i) => i?.kind === "lumber-rack")
        ?.label,
    ).toBe("Take chainsaw");
    // Driving, not walking: no lumber prompts at all.
    expect(lumberInteractions(at, "vehicle", a)).toHaveLength(0);
  });

  it("sells back for half price from your hands or off the rack", () => {
    const p = { ...money(0), adventure: withChainsaw() };
    const sold = sellChainsaw(p);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.patch.money).toBe(CHAINSAW_RESALE);
    expect(sold.patch.adventure.inventory.chainsaw).toBe(0);
    const racked = {
      ...p,
      adventure: toggleChainsawRack(p.adventure, "starter-atv")!.adventure,
    };
    const off = sellChainsaw(racked);
    expect(off.ok).toBe(true);
    if (!off.ok) return;
    expect(off.patch.adventure.fleet["starter-atv"].rackChainsaw).toBe(false);
    expect(sellChainsaw({ ...money(0) }).ok).toBe(false);
  });
});

describe("the lumber trailer and the sell box", () => {
  it("is a trailer you can hitch and buy at the boat and trailer shop", () => {
    expect(isTrailer("lumbertrailer")).toBe(true);
    const offer = findOffer("boatDealer:lumbertrailer")!;
    expect(offer.kind).toBe("trailer");
    expect(resalePrice("lumbertrailer")).toBeGreaterThan(0);
  });

  it("lists logs, the chainsaw, the trailer and the ride on it", () => {
    const a = withChainsaw();
    a.inventory.logs = 3;
    const ride = a.fleet["starter-atv"];
    a.fleet.lumber = {
      ...ride,
      id: "lumber",
      type: "lumbertrailer",
      capacity: 1,
      logLoad: 12,
      cargo: ["starter-lambo-3"],
    };
    a.fleet["starter-atv"] = { ...ride, hitch: "lumber" };
    const items = sellBoxItems(a);
    const find = (text: string) => items.find((i) => i.label.includes(text));
    expect(find("3 logs you are carrying")?.price).toBe(3 * LOG_VALUE);
    expect(find("12 logs on the trailer")?.price).toBe(12 * LOG_VALUE);
    expect(find("Sell chainsaw")?.price).toBe(CHAINSAW_RESALE);
    // The trailer row pays for the wood riding on it too.
    expect(find("Lumber Trailer")?.price).toBe(
      resalePrice("lumbertrailer") + 12 * LOG_VALUE,
    );
    // Rides go by their real make and model (lib/brands.ts).
    expect(find("Lamborghini Huracan on trailer")).toBeTruthy();
    expect(find("Polaris Sportsman 570")).toBeTruthy();
  });

  it("pays $100 a log, from your arms or off the trailer", () => {
    const a = withChainsaw();
    a.inventory.logs = 4;
    a.fleet["starter-trailer"] = {
      ...a.fleet["starter-trailer"],
      type: "lumbertrailer",
      logLoad: 6,
    };
    const p: EconomyProgress = { ...money(0), adventure: a };
    const arms = sellLogs(p, "carried");
    expect(arms.ok).toBe(true);
    if (!arms.ok) return;
    expect(arms.patch.money).toBe(400);
    expect(arms.patch.adventure.inventory.logs).toBe(0);
    const deck = sellLogs(p, "starter-trailer");
    expect(deck.ok).toBe(true);
    if (!deck.ok) return;
    expect(deck.patch.money).toBe(600);
    expect(deck.patch.adventure.fleet["starter-trailer"].logLoad).toBe(0);
    expect(sellLogs({ ...money(0) }, "carried").ok).toBe(false);
  });

  it("gives the chainsaw back when the ride it was riding on is sold", () => {
    const a = toggleChainsawRack(withChainsaw(), "starter-truck-1")!.adventure;
    a.fleet["starter-truck-1"].logLoad = 2;
    const sold = sellVehicle({ ...money(0), adventure: a }, "starter-truck-1");
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.patch.money).toBe(resalePrice("truck") + 2 * LOG_VALUE);
    expect(sold.patch.adventure.inventory.chainsaw).toBe(1);
  });
});

describe("saved logs", () => {
  it("survives a reload and trims a save that grew too big", () => {
    const a = createAdventureProgress();
    a.logs = Array.from({ length: MAX_LOGS + 40 }, (_, i) => ({
      id: `log-${i}`,
      x: i,
      z: 0,
      heading: 0,
    }));
    a.stacks = [buildStack(5, { x: 2, z: 2 }, 0, "stack-1")];
    a.inventory.chainsaw = 1;
    a.fleet["starter-atv"].rackChainsaw = true;
    const saved = migrateAdventure(JSON.parse(JSON.stringify(a)));
    expect(saved.logs).toHaveLength(MAX_LOGS);
    expect(saved.logs.at(-1)!.id).toBe(`log-${MAX_LOGS + 39}`);
    expect(saved.stacks[0].count).toBe(5);
    expect(saved.fleet["starter-atv"].rackChainsaw).toBe(true);
    // A rack flag with no chainsaw owned is cleaned up on load.
    const orphan = migrateAdventure(
      JSON.parse(JSON.stringify({ ...a, inventory: {} })),
    );
    expect(orphan.fleet["starter-atv"].rackChainsaw).toBe(false);
  });
});
