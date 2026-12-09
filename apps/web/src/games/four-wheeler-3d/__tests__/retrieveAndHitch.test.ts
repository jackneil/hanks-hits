import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  trailerInteraction,
  nearestInteraction,
  HITCH_RANGE,
  UNHITCH_PRIORITY,
} from "../lib/interactions";
import {
  addRetrievable,
  clearRetrievable,
  nearestRetrievable,
  pruneRetrievables,
  RETRIEVE_LIMIT,
} from "../lib/hunting";
import type { Retrievable } from "../lib/adventureSession";
import type { FleetVehicle } from "../lib/adventureTypes";

const ride = (
  id: string,
  type: string,
  x: number,
  extra: Partial<FleetVehicle> = {},
): FleetVehicle => ({
  id,
  type,
  position: { x, y: 0, z: 0 },
  heading: 0,
  paint: "#fff",
  speedUpgrade: 0,
  mud: 0,
  cargo: [],
  hitch: null,
  parked: false,
  purchasePrice: 0,
  capacity: 0,
  cornLoad: 0,
  parts: [],
  logLoad: 0,
  rackChainsaw: false,
  damage: 0,
  wear: 0,
  hours: 0,
  grainLoad: 0,
  grainType: null,
  ...extra,
});
const world = (rides: FleetVehicle[], activeVehicleId: string | null) => ({
  fleet: Object.fromEntries(rides.map((v) => [v.id, v])),
  activeVehicleId,
  activities: { plowVehicleId: null },
});

describe("trailerInteraction", () => {
  it("offers the hitch when a land vehicle is parked beside a free trailer", () => {
    const prompt = trailerInteraction(
      world([ride("truck", "truck", 0), ride("t1", "trailer", 5)], "truck"),
      "vehicle",
    );
    expect(prompt?.label).toBe("Hitch to trailer");
    expect(prompt?.kind).toBe("trailer");
    expect(prompt?.ready).toBe(true);
    expect(prompt?.id).toBe("t1");
  });

  it("offers the release once a trailer is hitched", () => {
    const prompt = trailerInteraction(
      world(
        [ride("truck", "truck", 0, { hitch: "t1" }), ride("t1", "trailer", 5)],
        "truck",
      ),
      "vehicle",
    );
    expect(prompt?.label).toBe("Unhitch trailer");
    expect(prompt?.distance).toBe(UNHITCH_PRIORITY);
  });

  it("lets a store you drove up to keep the E button while towing", () => {
    const towing = trailerInteraction(
      world(
        [ride("truck", "truck", 0, { hitch: "t1" }), ride("t1", "trailer", 5)],
        "truck",
      ),
      "vehicle",
    );
    const store = {
      id: "store",
      label: "Enter the store",
      icon: "\u2302",
      kind: "shop",
      distance: 18,
      ready: true,
    };
    expect(nearestInteraction([towing, store])?.id).toBe("store");
  });

  it("says nothing on foot", () => {
    expect(
      trailerInteraction(
        world([ride("truck", "truck", 0), ride("t1", "trailer", 5)], "truck"),
        "foot",
      ),
    ).toBeNull();
  });

  it("says nothing when the trailer is out of hitch range", () => {
    expect(
      trailerInteraction(
        world(
          [ride("truck", "truck", 0), ride("t1", "trailer", HITCH_RANGE + 1)],
          "truck",
        ),
        "vehicle",
      ),
    ).toBeNull();
  });

  it("skips a trailer another ride already towed away", () => {
    expect(
      trailerInteraction(
        world(
          [
            ride("truck", "truck", 0),
            ride("t1", "trailer", 5),
            ride("utv", "utv", 6, { hitch: "t1" }),
          ],
          "truck",
        ),
        "vehicle",
      ),
    ).toBeNull();
  });

  it("names the snow plow when the plow is what the hitch would grab", () => {
    // It used to go quiet, so a kid saw no button at all near a parked plow.
    expect(
      trailerInteraction(
        world(
          [
            ride("truck", "truck", 0),
            ride("p1", "plow", 3),
            ride("t1", "trailer", 5),
          ],
          "truck",
        ),
        "vehicle",
      ),
    ).toMatchObject({ id: "p1", label: "Attach snow plow" });
  });
});

const item = (id: string, x: number) =>
  ({
    id,
    kind: "carcass",
    position: { x, y: 0, z: 0 },
    label: id,
  }) satisfies Retrievable;

describe("retrievables queue", () => {
  it("adds a fetch and never doubles one id", () => {
    const list = addRetrievable(addRetrievable([], item("a", 1)), item("a", 2));
    expect(list).toHaveLength(1);
    expect(list[0].position.x).toBe(2);
  });

  it("keeps only the newest fetches", () => {
    let list: Retrievable[] = [];
    for (let i = 0; i < RETRIEVE_LIMIT + 4; i++)
      list = addRetrievable(list, item(`a${i}`, i));
    expect(list).toHaveLength(RETRIEVE_LIMIT);
    expect(list[0].id).toBe("a4");
  });

  it("sends the dog to the closest one", () => {
    const list = [item("far", 40), item("near", 3), item("mid", 12)];
    expect(nearestRetrievable(list, { x: 0, z: 0 })?.id).toBe("near");
    expect(nearestRetrievable([], { x: 0, z: 0 })).toBeNull();
  });

  it("clears a fetch once the dog delivers it", () => {
    const list = [item("a", 1), item("b", 2)];
    expect(clearRetrievable(list, "a").map((r) => r.id)).toEqual(["b"]);
  });

  it("drops a carcass marker the player already picked up", () => {
    const list = [item("deer", 1), item("buck", 2)];
    expect(pruneRetrievables(list, [{ id: "buck" }]).map((r) => r.id)).toEqual([
      "buck",
    ]);
    expect(pruneRetrievables(list, [])).toHaveLength(0);
    expect(pruneRetrievables(list, [{ id: "deer" }, { id: "buck" }])).toBe(
      list,
    );
  });
});

describe("only shot animals go on the fetch list", () => {
  it("types every retrievable as a carcass, so fish can never be fetched", () => {
    const carcass: Retrievable = {
      id: "c1",
      kind: "carcass",
      position: { x: 0, y: 0, z: 0 },
      label: "Deer",
    };
    // @ts-expect-error fish are sold from the bag, never fetched by the dog
    const fish: Retrievable = { ...carcass, kind: "fish" };
    expect(addRetrievable([], carcass).map((r) => r.kind)).toEqual(["carcass"]);
    expect(fish.kind).toBe("fish");
  });

  it("never adds a landed fish to the fetch list", () => {
    const source = readFileSync(
      join(__dirname, "..", "components", "Fishing.tsx"),
      "utf8",
    );
    expect(source).not.toContain("addRetrievable");
    expect(source).not.toContain("retrievables:");
  });
});
