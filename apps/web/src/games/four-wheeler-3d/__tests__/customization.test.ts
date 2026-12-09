import { describe, expect, it } from "vitest";
import { createAdventureProgress } from "../lib/adventureTypes";
import {
  bodyLift,
  buyPart,
  canonicalPart,
  engineFactor,
  fittedInSlot,
  gripFactor,
  hasPart,
  nosSecondsFactor,
  PART_PRICE,
  partPrice,
  PARTS,
  findPart,
  liftProfile,
  suspensionProfile,
  tireProfile,
  topSpeedFactor,
  treadForParts,
  wadeBonus,
} from "../lib/parts";
import { treadFor } from "../components/models/WheelModel";
import { liftedTuning, parkedPose, tuningFor } from "../lib/vehicles";

function world(type = "truck") {
  const adventure = createAdventureProgress();
  adventure.fleet.rig = {
    ...structuredClone(adventure.fleet["starter-atv"]),
    id: "rig",
    type,
    parts: [],
  };
  adventure.activeVehicleId = "rig";
  return adventure;
}

/** Bolt a list of parts on one at a time, the way the shop does. */
function fit(type: string, ids: string[]) {
  let adventure = world(type);
  for (const id of ids) {
    const result = buyPart(adventure, "rig", id, 1e9);
    expect(result.ok).toBe(true);
    if (result.ok) adventure = result.adventure;
  }
  return adventure.fleet.rig;
}

describe("slots hold one part at a time", () => {
  it("swaps tires instead of stacking them", () => {
    const rig = fit("truck", ["tires-mud", "tires-street"]);
    expect(rig.parts).toEqual(["tires-street"]);
    expect(hasPart(rig, "tires-mud")).toBe(false);
    expect(fittedInSlot(rig, "tires")).toBe("tires-street");
  });

  it("swaps suspension and engines the same way", () => {
    const rig = fit("truck", [
      "susp-lifted",
      "engine-turbo",
      "susp-long-travel",
      "engine-supercharger",
    ]);
    expect(rig.parts).toEqual(["susp-long-travel", "engine-supercharger"]);
  });

  it("keeps bolt-on parts when tires change", () => {
    const rig = fit("truck", ["winch", "tires-mud", "tires-paddle"]);
    expect(rig.parts).toEqual(["winch", "tires-paddle"]);
  });

  it("refuses the tires that are already on", () => {
    const rig = fit("truck", ["tires-mud"]);
    const adventure = world();
    adventure.fleet.rig = rig;
    const result = buyPart(adventure, "rig", "tires-mud", 1e9);
    expect(result.ok).toBe(false);
  });

  it("puts stock tires back for free", () => {
    const rig = fit("truck", ["tires-no-tires", "tires-stock"]);
    expect(rig.parts).toEqual(["tires-stock"]);
    expect(partPrice(findPart("tires-stock"))).toBe(0);
    expect(partPrice(findPart("tires-mud"))).toBe(PART_PRICE);
    // No money at all still buys the stock set back.
    const adventure = world();
    adventure.fleet.rig = fit("truck", ["tires-no-tires"]);
    expect(buyPart(adventure, "rig", "tires-stock", 0).ok).toBe(true);
  });
});

describe("old saved ids", () => {
  it("still mean the same parts", () => {
    expect(canonicalPart("mud-tires")).toBe("tires-mud");
    expect(canonicalPart("lift-kit")).toBe("susp-lifted");
    const old = { parts: ["mud-tires", "lift-kit"] };
    expect(hasPart(old, "mud-tires")).toBe(true);
    expect(hasPart(old, "tires-mud")).toBe(true);
    expect(hasPart({ parts: ["tires-mud"] }, "mud-tires")).toBe(true);
    expect(fittedInSlot(old, "tires")).toBe("tires-mud");
    expect(fittedInSlot(old, "suspension")).toBe("susp-lifted");
  });
});

describe("tire profiles", () => {
  const of = (id: string) => tireProfile({ parts: [id] });

  it("defaults to stock when nothing is chosen", () => {
    expect(tireProfile({ parts: [] })).toEqual(of("tires-stock"));
    expect(tireProfile(null).mudSpeed).toBeCloseTo(0.55);
  });

  it("makes mud tires the best in mud", () => {
    const mud = of("tires-mud").mudSpeed;
    for (const id of [
      "tires-stock",
      "tires-all-terrain",
      "tires-street",
      "tires-paddle",
      "tires-no-tires",
    ])
      expect(of(id).mudSpeed).toBeLessThan(mud);
  });

  it("makes street tires the fastest on road", () => {
    const road = of("tires-street").roadSpeed;
    for (const id of [
      "tires-stock",
      "tires-all-terrain",
      "tires-mud",
      "tires-paddle",
      "tires-no-tires",
    ])
      expect(of(id).roadSpeed).toBeLessThan(road);
  });

  it("makes all-terrains better than stock in mud and snow", () => {
    expect(of("tires-all-terrain").mudSpeed).toBeGreaterThan(
      of("tires-stock").mudSpeed,
    );
    expect(of("tires-all-terrain").snowGrip).toBeGreaterThan(
      of("tires-stock").snowGrip,
    );
    expect(of("tires-all-terrain").roadSpeed).toBeLessThan(1);
  });

  it("makes no tires the worst at everything", () => {
    const bare = of("tires-no-tires");
    for (const id of [
      "tires-stock",
      "tires-all-terrain",
      "tires-mud",
      "tires-street",
      "tires-paddle",
    ]) {
      const other = of(id);
      expect(bare.mudSpeed).toBeLessThan(other.mudSpeed);
      expect(bare.roadSpeed).toBeLessThan(other.roadSpeed);
      expect(bare.roadGrip).toBeLessThan(other.roadGrip);
      expect(bare.snowGrip).toBeLessThan(other.snowGrip);
    }
    expect(bare.wheelTread).toBe("bare");
  });
});

describe("tire looks", () => {
  it("keeps the stock look until tires are bought", () => {
    expect(treadFor("lambo")).toBe("street");
    // The F-250 wears its own heavy-duty 8-lug wheels (WheelModel hdWheel).
    expect(treadFor("truck", [])).toBe("hd");
    expect(treadFor("lambo", ["tires-stock"])).toBe("street");
  });

  it("draws whatever tires are fitted", () => {
    expect(treadFor("lambo", ["tires-mud"])).toBe("mud");
    expect(treadFor("truck", ["tires-paddle"])).toBe("paddle");
    expect(treadFor("truck", ["tires-no-tires"])).toBe("bare");
    // The old saved id still draws mud lugs.
    expect(treadForParts({ parts: ["mud-tires"] })).toBe("mud");
  });
});

describe("suspension", () => {
  it("lifts higher and wades deeper", () => {
    const lifted = { parts: ["susp-lifted"] };
    expect(suspensionProfile(lifted).rideHeight).toBeGreaterThan(0);
    expect(wadeBonus(lifted)).toBeCloseTo(0.4);
    expect(wadeBonus({ parts: [] })).toBe(0);
    // The old lift-kit id means the same lift kit, so it lifts for real too.
    expect(liftProfile({ parts: ["lift-kit"] }).restLength).toBeCloseTo(0.22);
  });

  it("lowers cars for more road grip", () => {
    const low = { parts: ["susp-lowered"] };
    expect(suspensionProfile(low).rideHeight).toBeLessThan(0);
    expect(gripFactor(low)).toBeGreaterThan(gripFactor({ parts: [] }));
  });

  it("puts the lift into the physics, not into a fake body offset", () => {
    const lift = liftProfile({ parts: ["susp-lifted", "tires-mud"] });
    expect(lift.restLength).toBeCloseTo(0.22);
    expect(lift.maxTravel).toBeCloseTo(0.1);
    expect(lift.wheelScale).toBeCloseTo(1.12);
    // Springs raise the frame on their own, so only the bigger tire needs the
    // body stepped up, and it steps up by exactly how much the tire grew.
    const base = tuningFor("truck");
    const tall = liftedTuning(base, lift);
    expect(bodyLift({ parts: ["susp-lifted"] }, base.wheelRadius)).toBe(0);
    expect(bodyLift({ parts: ["tires-mud"] }, tall.wheelRadius)).toBeCloseTo(
      tall.wheelRadius - base.wheelRadius,
    );
    expect(bodyLift({ parts: [] }, base.wheelRadius)).toBe(0);
  });

  it("long travel is mostly squish, lowered springs sit down", () => {
    expect(liftProfile({ parts: ["susp-long-travel"] })).toEqual({
      restLength: 0.12,
      maxTravel: 0.18,
      wheelScale: 1,
    });
    expect(liftProfile({ parts: ["susp-lowered"] }).restLength).toBeCloseTo(
      -0.08,
    );
  });

  it("all-terrain tires grow a little, mud tires grow a lot", () => {
    expect(
      liftProfile({ parts: ["tires-all-terrain"] }).wheelScale,
    ).toBeCloseTo(1.06);
    expect(liftProfile({ parts: [] }).wheelScale).toBe(1);
  });
});

describe("liftedTuning", () => {
  const base = tuningFor("truck");

  it("hands back the very same tuning when nothing is bolted on", () => {
    expect(liftedTuning(base, liftProfile({ parts: [] }))).toBe(base);
  });

  it("raises the rest length, the travel and the wheels", () => {
    const tall = liftedTuning(
      base,
      liftProfile({ parts: ["susp-lifted", "tires-mud"] }),
    );
    expect(tall.suspension.restLength).toBeCloseTo(
      base.suspension.restLength + 0.22,
    );
    expect(tall.suspension.maxTravel).toBeCloseTo(
      base.suspension.maxTravel + 0.1,
    );
    expect(tall.wheelRadius).toBeCloseTo(base.wheelRadius * 1.12);
    // A lifted F250 really does stand taller when it is parked.
    expect(parkedPose(tall).chassisY).toBeGreaterThan(
      parkedPose(base).chassisY + 0.2,
    );
  });

  it("never leaves a ride with no spring left and never edits the roster", () => {
    const slammed = liftedTuning(base, {
      restLength: -5,
      maxTravel: -5,
      wheelScale: 1,
    });
    expect(slammed.suspension.restLength).toBeGreaterThan(0);
    expect(slammed.suspension.maxTravel).toBeGreaterThan(0);
    expect(tuningFor("truck").suspension.restLength).toBe(
      base.suspension.restLength,
    );
  });
});

describe("engines", () => {
  it("scales the top speed", () => {
    expect(engineFactor({ parts: [] })).toBe(1);
    expect(engineFactor({ parts: ["engine-stock"] })).toBe(1);
    expect(engineFactor({ parts: ["engine-turbo"] })).toBeCloseTo(1.15);
    expect(engineFactor({ parts: ["engine-supercharger"] })).toBeCloseTo(1.3);
    expect(engineFactor({ parts: ["engine-nitro-tank"] })).toBe(1);
  });

  it("multiplies the engine by the tires for real top speed", () => {
    expect(
      topSpeedFactor({ parts: ["engine-turbo", "tires-street"] }),
    ).toBeCloseTo(1.15 * 1.1);
    expect(topSpeedFactor({ parts: ["tires-no-tires"] })).toBeCloseTo(0.55);
  });

  it("doubles the boost only with a big nitro tank", () => {
    expect(nosSecondsFactor({ parts: [] })).toBe(1);
    expect(nosSecondsFactor({ parts: ["engine-turbo"] })).toBe(1);
    expect(nosSecondsFactor({ parts: ["engine-nitro-tank"] })).toBe(2);
  });
});

describe("the shop shelves", () => {
  it("puts every slot part on its matching shelf", () => {
    for (const part of PARTS) {
      if (part.slot) expect(part.section).toBe(part.slot);
      expect(part.blurb).not.toContain("—");
    }
  });

  it("gives every ride with an engine a free way back to stock", () => {
    for (const slot of ["tires", "suspension", "engine"] as const) {
      const stock = PARTS.filter((p) => p.slot === slot && p.free);
      expect(stock).toHaveLength(1);
    }
  });
});
