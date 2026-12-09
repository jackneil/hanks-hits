/**
 * Hank: "make sure that there are some small Bucky's on the way, like on the
 * roads, and the Bucky's at the army should be called Hunty's."
 *
 * The little roadside Bucky's (Mini) stations and the HUNTY'S rename.
 */
import { describe, expect, it } from "vitest";
import { JUMP_RAMPS, JUMP_RAMP_REACH } from "../lib/jumpRamps";
import {
  ARMY_BUCKYS_SITE,
  atCharger,
  atGasPump,
  BUCKYS_SITE,
  BUCKYS_SITES,
  buckysSiteAt,
  chargerBayAt,
  lotToWorld,
  MINI_BUCKYS_SITES,
  MINI_LAYOUT,
  MUDDYS_SITE,
  nearestStation,
  onBuckysLot,
  storeWorld,
} from "../lib/buckys";
import { heightAt, isRoad } from "../lib/terrain";
import { MUD_PATCHES, YARD_PROPS } from "../lib/activities";
import { FIELDS } from "../lib/fields";
import { CABINS, hubBounds, LAKE, LANDMARKS, LAND_PLOTS, RUNWAY, TREESTANDS } from "../lib/landmarks";
import { DESTINATIONS } from "../lib/destinations";
import { distanceToArmyBase, insideArmyBase } from "../lib/armyBase";
import { inStuntArea } from "../lib/stuntRamp";
import { STORE_CATALOGS, STORE_LABELS } from "../lib/catalog";
import { fuelInteraction } from "../lib/fuelStops";
import { createAdventureProgress } from "../lib/adventureTypes";
import { askHelp } from "../lib/helpTopics";

const TOWARD: Record<string, string> = { "Mudfest": "mudfest", "the Mountain": "mountain", "the Army Base": "armyBase" };
const HUB = { x: (hubBounds.minX + hubBounds.maxX) / 2, z: (hubBounds.minZ + hubBounds.maxZ) / 2 };

describe("Bucky's (Mini): little stations on the long roads", () => {
  it("is 3 small Bucky's, toward Mudfest, the Mountain and the Army Base", () => {
    expect(MINI_BUCKYS_SITES).toHaveLength(3);
    expect(MINI_BUCKYS_SITES.map((s) => s.toward).sort()).toEqual(["Mudfest", "the Army Base", "the Mountain"]);
    for (const site of MINI_BUCKYS_SITES) {
      expect(BUCKYS_SITES).toContain(site);
      expect(site.label).toBe("Bucky's (Mini)");
      expect(site.storeId).toBe("buckys");
      expect(site.theme).toBe("classic");
      expect(site.layout).toBe(MINI_LAYOUT);
    }
  });

  it("is small: a little store, 4 gas pumps, 4 EV chargers and a short sign", () => {
    const L = MINI_LAYOUT,
      big = BUCKYS_SITE.layout;
    expect(L.pumpIslandX.length * L.pumpZ.length).toBe(4);
    expect(L.chargers).toHaveLength(4);
    expect(L.store.width * L.store.depth).toBeLessThan((big.store.width * big.store.depth) / 4);
    expect(L.sign.height).toBeLessThan(big.sign.height);
    // Everything fits on the lot, gas on the left and chargers on the right.
    const h = L.half;
    const inLot = (x: number, z: number) => Math.abs(x) <= h.x && Math.abs(z) <= h.z;
    expect(inLot(L.gas.minX, L.gas.minZ) && inLot(L.gas.maxX, L.gas.maxZ)).toBe(true);
    expect(inLot(L.ev.minX, L.ev.minZ) && inLot(L.ev.maxX, L.ev.maxZ)).toBe(true);
    expect(L.store.width / 2).toBeLessThan(Math.min(-L.gas.maxX, L.ev.minX));
    for (const c of L.chargers) expect(inLot(c.x, c.z)).toBe(true);
    expect(inLot(L.sign.x, L.sign.z)).toBe(true);
  });

  for (const site of MINI_BUCKYS_SITES) {
    describe(`the one toward ${site.toward}`, () => {
      const samples: { x: number; z: number }[] = [];
      for (let lx = -site.layout.half.x; lx <= site.layout.half.x; lx += 2)
        // The last 2 m of the front meets the road edge on purpose.
        for (let lz = -site.layout.half.z; lz <= site.layout.half.z - 2; lz += 2) samples.push(lotToWorld(lx, lz, site));

      it("faces the road, on the way there from town", () => {
        const front = lotToWorld(0, site.layout.half.z + 6, site);
        expect(isRoad(front.x, front.z)).toBe(true);
        const target = DESTINATIONS.find((d) => d.id === TOWARD[site.toward])!;
        const hubToTarget = Math.hypot(target.x - HUB.x, target.z - HUB.z);
        expect(Math.hypot(target.x - site.x, target.z - site.z)).toBeLessThan(hubToTarget * 0.8);
        expect(Math.hypot(site.x - HUB.x, site.z - HUB.z)).toBeLessThan(hubToTarget);
      });

      it("sits on flat ground", () => {
        const h = samples.map((p) => heightAt(p.x, p.z));
        expect(Math.max(...h) - Math.min(...h)).toBeLessThan(0.1);
      }, 30_000);

      it("is off every road, field, mud pit, the hub, lake, runway, stunt ramp and base", () => {
        for (const p of samples) {
          expect(isRoad(p.x, p.z), JSON.stringify(p)).toBe(false);
          for (const f of FIELDS)
            expect(p.x > f.rect.minX - 4 && p.x < f.rect.maxX + 4 && p.z > f.rect.minZ - 4 && p.z < f.rect.maxZ + 4).toBe(false);
          for (const m of MUD_PATCHES) expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeGreaterThan(m.radius + 10);
          expect(p.x >= hubBounds.minX && p.x <= hubBounds.maxX && p.z >= hubBounds.minZ && p.z <= hubBounds.maxZ).toBe(false);
          expect(Math.hypot(p.x - LAKE.x, p.z - LAKE.z)).toBeGreaterThan(LAKE.r + 40);
          expect(Math.abs(p.z - RUNWAY.z) < RUNWAY.width + 6 && Math.abs(p.x - RUNWAY.x) < RUNWAY.length / 2 + 6).toBe(false);
          expect(inStuntArea(p.x, p.z, 10)).toBe(false);
          expect(insideArmyBase(p.x, p.z)).toBe(false);
          expect(distanceToArmyBase(p.x, p.z)).toBeGreaterThan(30);
          for (const other of BUCKYS_SITES) if (other !== site) expect(onBuckysLot(p.x, p.z, 10, other)).toBe(false);
        }
      }, 30_000);

      it("leaves every landmark, plot, cabin, treestand and yard toy alone", () => {
        const spots = [
          ...Object.values(LANDMARKS),
          ...LAND_PLOTS,
          ...CABINS,
          ...TREESTANDS,
          ...YARD_PROPS.map((y) => ({ x: y.x, z: y.z })),
          ...DESTINATIONS.filter((d) => !d.id.startsWith("buckys:")),
        ];
        for (const s of spots) expect(onBuckysLot(s.x, s.z, 15, site), JSON.stringify(s)).toBe(false);
        for (const r of JUMP_RAMPS) expect(onBuckysLot(r.x, r.z, JUMP_RAMP_REACH + 4, site), JSON.stringify(r)).toBe(false);
      });

      it("is a real station: gas $200, a charge $300, and the Bucky's shop", () => {
        const a = createAdventureProgress();
        const [id] = Object.keys(a.fleet).filter((k) => a.fleet[k].type === "truck");
        const L = site.layout;
        const spot = lotToWorld(L.pumpIslandX[0] + 1.9, 5, site);
        a.fleet[id] = { ...a.fleet[id], position: { x: spot.x, y: 0, z: spot.z }, fuel: 8 };
        const me = lotToWorld(L.pumpIslandX[0] + 0.9, 7, site);
        expect(atGasPump(spot.x, spot.z)).toBe(true);
        expect(fuelInteraction(a, "foot", me)?.label).toBe("⛽ Fuel ($200)");
        const bay = lotToWorld(L.chargers[0].x, L.chargers[0].z + 3.2, site);
        expect(atCharger(bay.x, bay.z)).toBe(true);
        expect(chargerBayAt(bay.x, bay.z)).toBe(0);
        expect(buckysSiteAt(bay.x, bay.z)).toBe(site);
        expect(atGasPump(bay.x, bay.z)).toBe(false);
      });

      it("is on the GPS as Bucky's (Mini) with which way it is", () => {
        const dest = DESTINATIONS.find((d) => d.id === site.id)!;
        expect(dest.kind).toBe("shop");
        expect(dest.label).toBe(`Bucky's (Mini), toward ${site.toward}`);
        expect({ x: dest.x, z: dest.z }).toEqual(storeWorld(site));
        // The shop panel reads "buckys:..." as the Bucky's shelves.
        const [store] = dest.id.split(":");
        expect(STORE_CATALOGS[store as "buckys"]).toBe(STORE_CATALOGS.buckys);
        expect(dest.label).not.toMatch(/—/);
      });

      it("is where Go to Bucky's points when it is the closest", () => {
        const front = lotToWorld(0, site.layout.half.z + 6, site);
        expect(nearestStation(front.x, front.z)).toBe(site);
      });
    });
  }

  it("Go to Bucky's still picks the big one, Hunty's or Muddy's when they are closer", () => {
    for (const site of [BUCKYS_SITE, ARMY_BUCKYS_SITE, MUDDYS_SITE]) {
      const at = storeWorld(site);
      expect(nearestStation(at.x, at.z)).toBe(site);
    }
  });

  it("answers in Help", () => {
    const answer = askHelp("where is a mini buckys").best;
    expect(answer?.id).toBe("buckys");
    expect(answer?.steps.join(" ")).toMatch(/Bucky's \(Mini\)/);
  });
});

describe("HUNTY'S: the army base station, renamed", () => {
  it("is called Hunty's on its store, its shelves and the GPS", () => {
    expect(ARMY_BUCKYS_SITE.label).toBe("Hunty's");
    expect(STORE_LABELS.buckysArmy).toBe("Hunty's");
    expect(DESTINATIONS.find((d) => d.id === "buckysArmy")?.label).toBe("Hunty's");
    expect(ARMY_BUCKYS_SITE.theme).toBe("army");
  });

  it("answers Hunty's questions in Help", () => {
    const answer = askHelp("where is huntys").best;
    expect(answer?.id).toBe("buckys");
    expect(answer?.steps.join(" ")).toMatch(/Hunty's/);
  });
});
