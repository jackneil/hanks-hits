import { describe, expect, it } from "vitest";
import { fleetLayoutKey } from "../components/Fleet";
import type { FleetVehicle } from "../lib/adventureTypes";

/** The layout Fleet drew before it subscribed to the key (distance sort, then cuts). */
function oldLayout(vehicles: FleetVehicle[], pos: { x: number; z: number }) {
  const visible = vehicles
    .map((v) => ({ v, distance: Math.hypot(v.position.x - pos.x, v.position.z - pos.z) }))
    .filter((item) => item.distance < 240)
    .sort((a, b) => a.distance - b.distance);
  const detailed = visible.filter((item) => item.distance < 70).slice(0, 24);
  const detailedIds = new Set(detailed.map((item) => item.v.id));
  return {
    detailed: detailed.map(({ v, distance }) => `${v.id}:${distance < 18}`),
    collision: visible.filter((i) => i.distance < 90 && !detailedIds.has(i.v.id)).map((i) => i.v.id).sort(),
    distant: visible.filter((i) => !detailedIds.has(i.v.id)).map((i) => i.v.id).sort(),
  };
}

function parse(key: string) {
  const [d, c, f] = key.split("\n");
  const ids = (list: string) => (list ? list.split("\t") : []);
  return {
    detailed: ids(d).map((e) => `${e.slice(2)}:${e[0] === "n"}`),
    collision: ids(c),
    distant: ids(f),
  };
}

function fleet(seed: number, count: number): FleetVehicle[] {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: count }, (_, i) => ({
    id: `ride-${i}`,
    type: "truck",
    position: { x: (rnd() - 0.5) * 500, y: 0, z: (rnd() - 0.5) * 500 },
    heading: 0,
  }) as FleetVehicle);
}

describe("fleet layout key", () => {
  it("draws the same rides, at the same detail, as the old per-snapshot layout", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rides = fleet(seed, 10 + (seed % 50));
      const pos = { x: (seed % 7) * 10, z: (seed % 5) * -12 };
      expect(parse(fleetLayoutKey(rides, pos)), `seed ${seed}`).toEqual(oldLayout(rides, pos));
    }
  });

  it("does not change while walking past rides that only swap places in the distance order", () => {
    const rides = fleet(7, 40).map((v, i) => ({ ...v, position: { x: 150 + i * 2, y: 0, z: 0 } }));
    // Every ride is distant (past 90 m): moving 5 m changes their order, not the layout.
    expect(fleetLayoutKey(rides, { x: 0, z: 0 })).toBe(fleetLayoutKey(rides, { x: 0, z: 5 }));
  });
});
