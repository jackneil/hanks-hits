import { describe, expect, it } from "vitest";
import { DESTINATIONS } from "../lib/destinations";
import { mudfestTrailPieces, plannedRoads } from "../lib/roadNetwork";
import { noSignAreaAt, noSignAreas } from "../lib/noSignAreas";
import { MUDFEST_PADS } from "../lib/mudfest";
import { MUDFEST_TRAIL } from "../lib/mudfest";
import {
  BOARD_SPACING,
  MAX_BOARD_ROWS,
  SIGN_LAYOUT,
  angleDiff,
  rowOrder,
  forks,
  approachStartsInAreaForTests,
  roadComponentsForTests,
  onMainNetworkForTests,
  trailheadSigns,
  roadGraphStatsForTests,
  roadSigns,
  routesFrom,
  signColor,
  signsAtFork,
  signsNear,
  signHeight,
  signWidth,
} from "../lib/roadSigns";
import { distanceToRoad } from "../lib/terrain";

const byId = new Map(DESTINATIONS.map((d) => [d.id, d]));

describe("a sign at every fork in the road", () => {
  const all = forks();

  it("finds the forks all over the map, not just in town", () => {
    expect(all.length).toBeGreaterThan(20);
    const far = all.filter((f) => Math.hypot(f.x + 440, f.z + 50) > 400);
    expect(far.length).toBeGreaterThan(10);
    // A fork is where three or more roads meet.
    for (const f of all) expect(f.headings.length).toBeGreaterThanOrEqual(3);
    // Road ends that meet another road join it (only real dead ends stay loose).
    expect(roadGraphStatsForTests()[3]).toBeGreaterThan(20);
  });

  it("puts up a sign on every road coming into every fork", () => {
    for (const f of all) {
      const routes = routesFrom(f.id);
      const signs = signsAtFork(f.id);
      if (noSignAreaAt(f.x, f.z)) return;
      f.headings.forEach((_, approach) => {
        const ahead = routes.some((r) => r.road !== approach);
        // A road coming straight out of an area (a store lot, the town) has no room for one.
        if (!ahead || approachStartsInAreaForTests(f.id, approach)) return;
        expect(signs.some((s) => s.approach === approach), `fork ${f.id} road ${approach}`).toBe(true);
      });
    }
  });

  it("lists every place down each road across the boards, by the shortest drive", () => {
    for (const f of all) {
      const routes = routesFrom(f.id);
      const boards = signsAtFork(f.id);
      for (const approach of new Set(boards.map((b) => b.approach))) {
        const seq = boards.filter((b) => b.approach === approach).sort((a, b) => a.board - b.board);
        const listed = seq.flatMap((b) => b.panels.flatMap((p) => p.rows.map((r) => r.id)));
        // Every place that is not back the way you came is on a board, once.
        const ahead = routes.filter((r) => r.road !== approach).map((r) => r.id);
        expect(new Set(listed)).toEqual(new Set(ahead));
        expect(listed.length).toBe(ahead.length);
        // The board nearest the fork has the big and nearest places.
        for (let k = 1; k < seq.length; k++) {
          const before = seq[k - 1].panels.flatMap((p) => p.rows);
          const after = seq[k].panels.flatMap((p) => p.rows);
          const worst = [...before].sort(rowOrder).at(-1)!;
          const best = [...after].sort(rowOrder)[0];
          expect(rowOrder(worst, best), `${seq[k].id}`).toBeLessThanOrEqual(0);
        }
        seq.forEach((b, k) => {
          expect(b.board).toBe(k);
          expect(b.boards).toBe(seq.length);
        });
        // Each panel is one road: its places, big first, nearest first.
        for (const b of seq)
          for (const p of b.panels)
            for (let i = 1; i < p.rows.length; i++)
              expect(rowOrder(p.rows[i - 1], p.rows[i])).toBeLessThanOrEqual(0);
      }
    }
  });

  it("keeps every board readable: at most 10 places, about 4 m wide and not too tall", () => {
    for (const b of roadSigns()) {
      const rows = b.panels.reduce((n, p) => n + p.rows.length, 0);
      expect(rows).toBeGreaterThan(0);
      expect(rows).toBeLessThanOrEqual(MAX_BOARD_ROWS);
      expect(signWidth()).toBeLessThanOrEqual(4.2);
      expect(SIGN_LAYOUT.bottom + signHeight(b)).toBeLessThan(7);
    }
  });

  it("spaces a sequence of boards out down the road like a highway", () => {
    for (const f of all) {
      const boards = signsAtFork(f.id);
      for (const a of boards)
        for (const b of boards)
          if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.id} ${b.id}`).toBeGreaterThan(signWidth());
    }
    // Long roads get the full spacing.
    const long = roadSigns().filter((b) => b.board === 1);
    expect(long.length).toBeGreaterThan(0);
    const gaps = long.map((b) => {
      const first = roadSigns().find((x) => x.fork === b.fork && x.approach === b.approach && x.board === 0)!;
      return Math.hypot(first.roadX - b.roadX, first.roadZ - b.roadZ);
    });
    expect(Math.max(...gaps)).toBeGreaterThan(BOARD_SPACING * 0.7);
  });

  it("points each arrow the way that road really goes", () => {
    for (const sign of roadSigns())
      for (const p of sign.panels) {
        if (p.arrow === "left") expect(p.turn).toBeGreaterThan(0);
        if (p.arrow === "right") expect(p.turn).toBeLessThan(0);
        if (p.arrow === "straight") expect(Math.abs(p.turn)).toBeLessThan(Math.PI / 6);
      }
  });

  it("names every GPS place somewhere (outside the park every place is listed)", () => {
    const named = new Set(roadSigns().flatMap((s) => s.panels.flatMap((p) => p.rows.map((r) => r.id))));
    expect(DESTINATIONS.filter((d) => !named.has(d.id)).map((d) => d.id)).toEqual([]);
  });

  it("stands beside the road, never on it, with the whole board clear", () => {
    for (const sign of roadSigns()) {
      const half = signWidth() / 2;
      const rx = Math.cos(sign.facing),
        rz = -Math.sin(sign.facing);
      for (const s of [-1, 0, 1])
        expect(distanceToRoad(sign.x + rx * half * s, sign.z + rz * half * s), sign.id).toBeGreaterThan(0.5);
    }
  });

  it("stands on the driver's right, before the fork, facing the driver", () => {
    for (const f of all)
      for (const sign of signsAtFork(f.id)) {
        // The first board of each sequence (later ones stand further back down the road).
        if (sign.board > 0) continue;
        const driving = sign.facing + Math.PI;
        // The fork is ahead of the sign.
        const toFork = Math.atan2(f.x - sign.x, f.z - sign.z);
        expect(Math.abs(angleDiff(toFork, driving)), sign.id).toBeLessThan(Math.PI / 2);
      }
  });

  it("colours rows like real signs", () => {
    expect(signColor(byId.get("buckys")!)).toBe("blue");
    expect(signColor(byId.get("carWash")!)).toBe("blue");
    expect(signColor(byId.get("mudfest")!)).toBe("brown");
    expect(signColor(byId.get("mountain")!)).toBe("brown");
    expect(signColor(byId.get("anyStore")!)).toBe("green");
  });

  it("only mounts the signs near the rider", () => {
    const near = signsNear(0, -420, 400);
    expect(near.length).toBeGreaterThan(0);
    expect(near.length).toBeLessThan(roadSigns().length);
  });
});

describe("signs only out on the main roads, never inside an area", () => {
  it("knows the areas: town, army base, Mudfest and the other compounds", () => {
    const ids = noSignAreas().map((a) => a.id);
    for (const id of ["town", "armyBase", "mudfest", "summit"]) expect(ids).toContain(id);
    expect(ids.some((id) => id.startsWith("buckys-"))).toBe(true);
    expect(ids.some((id) => id.startsWith("stunt-"))).toBe(true);
    expect(noSignAreaAt(-417, -40)).toBe("town");
    expect(noSignAreaAt(-1020, -700)).toBe("mudfest");
    expect(noSignAreaAt(1650, 0)).toBe("armyBase");
  });

  it("puts no sign inside any area, and none at a fork inside one", () => {
    for (const b of roadSigns()) expect(noSignAreaAt(b.x, b.z), b.id).toBeNull();
    const inside = forks().filter((f) => noSignAreaAt(f.x, f.z));
    expect(inside.length).toBeGreaterThan(5);
    for (const f of inside) expect(signsAtFork(f.id)).toEqual([]);
  });

  it("drives as one road network (no road cut off where a sign could point nowhere)", () => {
    const parts = roadComponentsForTests().filter((c) => c.size >= 10);
    expect(parts.length).toBe(1);
  });

  it("signs every fork out in the country", () => {
    const outside = forks().filter((f) => !noSignAreaAt(f.x, f.z));
    expect(outside.length).toBeGreaterThan(15);
    for (const f of outside) expect(signsAtFork(f.id).length, `fork ${f.id}`).toBeGreaterThan(0);
  });

  it("signs where the trails start: the mountain road and the road to Mudfest", () => {
    const signed = forks().filter((f) => signsAtFork(f.id).length > 0);
    const lists = (f: (typeof signed)[number], id: string) =>
      signsAtFork(f.id).some((b) => b.panels.some((p) => p.rows.some((r) => r.id === id)));
    // The mountain road starts off plot 6's pad (no fork): a trailhead sign there.
    const start = plannedRoads().find((r) => r.id === "mountain-access")!.points[0];
    const head = trailheadSigns().filter((b) => b.id.startsWith("trailhead-mountain"));
    expect(head.length).toBeGreaterThan(0);
    expect(Math.hypot(head[0].x - start.x, head[0].z - start.z)).toBeLessThan(30);
    expect(head.some((b) => b.panels.some((p) => p.rows.some((r) => r.id === "mountain")))).toBe(true);
    expect(roadSigns()).toContain(head[0]);
    // The last signed fork before the Mudfest gate points to Mudfest.
    const gate = MUDFEST_PADS.entrance;
    const mudfestTurn = [...signed].sort(
      (a, b) => Math.hypot(a.x - gate.x, a.z - gate.z) - Math.hypot(b.x - gate.x, b.z - gate.z),
    )[0];
    expect(Math.hypot(mudfestTurn.x - gate.x, mudfestTurn.z - gate.z)).toBeLessThan(300);
    expect(lists(mudfestTurn, "mudfest")).toBe(true);
  });
});

describe("the Mudfest trail is part of the roads", () => {
  it("is joined to the park roads (its forks are inside Mudfest, so no signs there)", () => {
    expect(mudfestTrailPieces().length).toBeGreaterThan(0);
    const trailForks = forks().filter((f) =>
      MUDFEST_TRAIL.some((p) => Math.hypot(p.x - f.x, p.z - f.z) < 20),
    );
    expect(trailForks.length).toBeGreaterThan(0);
    for (const f of trailForks) expect(signsAtFork(f.id)).toEqual([]);
  });

  it("joins every piece of the trail to the road network", () => {
    for (const piece of mudfestTrailPieces())
      for (const p of piece) expect(onMainNetworkForTests(p.x, p.z), `${p.x},${p.z}`).toBe(true);
  });
});

describe("map and GPS", () => {
  it("lists every landmark on the GPS", () => {
    const ids = new Set(DESTINATIONS.map((d) => d.id));
    for (const id of ["armyBase", "mudfest", "mudfestHill", "mudfestCamp", "mudfestCarWash", "mountain", "buckys", "airfield"])
      expect(ids.has(id), id).toBe(true);
  });
});
