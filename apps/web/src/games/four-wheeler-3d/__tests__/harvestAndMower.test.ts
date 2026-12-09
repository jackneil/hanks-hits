import { describe, expect, it } from "vitest";
import { createAdventureProgress, type AdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import { MOWER_LABELS, hitchedMower, mowerButtonLabel, mowerCuts, mowerSwitch } from "../lib/mowerSwitch";
import {
  cutCheck,
  drivenHarvester,
  HARVEST_LABELS,
  HARVEST_MAX_SPEED,
  harvestButtonLabel,
  headerSwitch,
  NO_TRAILER,
  pourGrain,
  spoutAt,
  TANK_FULL,
  tankLabel,
  trailerUnderSpout,
  UNLOAD_LABELS,
} from "../lib/harvester";
import { FIELDS, HARVESTED, RIPE, decodeField, harvestAt, COMBINES } from "../lib/fields";
import { NEAR_GRASS, bladesPerSquareMeter, grassVertices } from "../lib/grassDensity";
import { harvestCut, harvestFx, clearHarvestFx, mowCut, MAX_SWATH } from "../lib/harvestFx";

const ride = (id: string, type: string, x = 0, z = 0, extra: Partial<FleetVehicle> = {}): FleetVehicle => ({
  id, type, position: { x, y: 1, z }, heading: 0, paint: "#888888", speedUpgrade: 0, mud: 0, cargo: [], hitch: null, parked: true,
  purchasePrice: 0, capacity: 0, cornLoad: 0, parts: [], logLoad: 0, rackChainsaw: false, damage: 0, wear: 0, hours: 0, grainLoad: 0, grainType: null,
  ...extra,
});

describe("the pull-behind mower switch", () => {
  const world = (hitch: string | null): AdventureProgress => {
    const a = createAdventureProgress();
    a.fleet = { quad: ride("quad", "atv", 0, 0, { hitch }), mow: ride("mow", "mower", 0, -3), cart: ride("cart", "trailer", 5, 5) };
    a.activeVehicleId = "quad";
    return a;
  };
  it("says exactly what pressing it does", () => {
    expect(MOWER_LABELS).toEqual({ on: "🌱 Turn on mower", off: "🛑 Turn mower off" });
    expect(mowerButtonLabel(false)).toBe("🌱 Turn on mower");
    expect(mowerButtonLabel(true)).toBe("🛑 Turn mower off");
  });
  it("only counts a mower hitched to the ride you are driving", () => {
    expect(hitchedMower(world("mow"), "vehicle")).toBe("mow");
    expect(hitchedMower(world("mow"), "foot")).toBeNull();
    expect(hitchedMower(world("cart"), "vehicle")).toBeNull();
    expect(hitchedMower(world(null), "vehicle")).toBeNull();
  });
  it("starts off when hitched, and turns off on unhitch or hopping off", () => {
    expect(mowerSwitch(null, "mow", true)).toBe(false); // just hitched: off, even if the save said on
    expect(mowerSwitch("mow", "mow", true)).toBe(true); // still hitched: stays as you set it
    expect(mowerSwitch("mow", null, true)).toBe(false); // unhitched or hopped off
  });
  it("cuts nothing while off or standing still", () => {
    expect(mowerCuts("mow", false, 5)).toBe(false);
    expect(mowerCuts("mow", true, 0)).toBe(false);
    expect(mowerCuts(null, true, 5)).toBe(false);
    expect(mowerCuts("mow", true, 3)).toBe(true);
  });
});

describe("harvesting, FS25 style", () => {
  const world = () => {
    const a = createAdventureProgress();
    a.fleet = {
      combo: ride("combo", "combine", 0, 0, { grainLoad: 4000, grainType: "wheat" }),
      mega: ride("mega", "bigcombine", 40, 0),
      cart: ride("cart", "graintrailer", 0, 0),
      truck: ride("truck", "truck", 0, 0),
    };
    a.activeVehicleId = "combo";
    return a;
  };
  it("has a Start/Stop Harvesting button and an Unload grain button", () => {
    expect(HARVEST_LABELS).toEqual({ start: "🌾 Start Harvesting", stop: "🛑 Stop Harvesting" });
    expect(harvestButtonLabel(false)).toBe("🌾 Start Harvesting");
    expect(harvestButtonLabel(true)).toBe("🛑 Stop Harvesting");
    expect(UNLOAD_LABELS.start).toBe("⬇️ Unload grain");
  });
  it("works on both harvesters, only while you drive one", () => {
    const a = world();
    expect(drivenHarvester(a, "vehicle")?.id).toBe("combo");
    expect(drivenHarvester(a, "foot")).toBeNull();
    a.activeVehicleId = "mega";
    expect(drivenHarvester(a, "vehicle")?.id).toBe("mega");
    a.activeVehicleId = "truck";
    expect(drivenHarvester(a, "vehicle")).toBeNull();
  });
  it("is off by default and turns off when you hop off", () => {
    expect(headerSwitch(null, "combo", true)).toBe(false);
    expect(headerSwitch("combo", null, true)).toBe(false);
    expect(headerSwitch("combo", "combo", true)).toBe(true);
  });
  it("cuts only when on, moving at working speed, with room in the tank", () => {
    const tank = COMBINES.combine.tank;
    expect(cutCheck(false, 2, 0, tank)).toBe("off");
    expect(cutCheck(true, 0, 0, tank)).toBe("slow");
    expect(cutCheck(true, HARVEST_MAX_SPEED * 2, 0, tank)).toBe("too-fast");
    expect(cutCheck(true, 2, tank, tank)).toBe("full");
    expect(cutCheck(true, 2, 100, tank)).toBe("cut");
    expect(HARVEST_MAX_SPEED).toBeCloseTo(10 / 3.6, 3);
    expect(TANK_FULL).toBe("Tank full! Unload into a trailer.");
    expect(tankLabel(5040, 8000)).toBe("Grain tank 63%");
  });
  it("cuts ripe crop to stubble and leaves unripe or empty ground alone", () => {
    const def = FIELDS[0];
    const field = decodeField(def, undefined);
    field.cropId = "wheat";
    const cx = (def.rect.minX + def.rect.maxX) / 2,
      cz = (def.rect.minZ + def.rect.maxZ) / 2;
    // Nothing ripe: nothing cut.
    expect(harvestAt(field, cx, cz, 6).cells).toBe(0);
    field.cells.fill(RIPE);
    const cut = harvestAt(field, cx, cz, 6);
    expect(cut.cells).toBeGreaterThan(0);
    expect(cut.liters).toBeGreaterThan(0);
    expect(field.cells.filter((c) => c === HARVESTED).length).toBe(cut.cells);
    // The same strip again: already stubble, nothing more.
    expect(harvestAt(field, cx, cz, 6).cells).toBe(0);
    // A full tank stops the cut.
    expect(harvestAt(field, cx + 8, cz, 6, 0, 0).cells).toBe(0);
  });
  it("pours only into a crop trailer under the spout, never into one parked elsewhere", () => {
    const a = world();
    const spout = spoutAt(0, 0, 0, 3.4, 8.4);
    // Heading 0: the pipe is on the +x (left) side.
    expect(spout.x).toBeGreaterThan(5);
    a.fleet.cart = { ...a.fleet.cart, position: { x: spout.x, y: 1, z: spout.z } };
    expect(trailerUnderSpout(a, a.fleet.combo, spout, "wheat")?.id).toBe("cart");
    // Behind the combine, or on the right side: no.
    a.fleet.cart = { ...a.fleet.cart, position: { x: -spout.x, y: 1, z: spout.z } };
    expect(trailerUnderSpout(a, a.fleet.combo, spout, "wheat")).toBeNull();
    a.fleet.cart = { ...a.fleet.cart, position: { x: 0, y: 1, z: -12 } };
    expect(trailerUnderSpout(a, a.fleet.combo, spout, "wheat")).toBeNull();
    // A pickup is not a crop trailer.
    a.fleet.truck = { ...a.fleet.truck, position: { x: spout.x, y: 1, z: spout.z } };
    expect(trailerUnderSpout(a, a.fleet.combo, spout, "wheat")).toBeNull();
    // A trailer with another crop in it says no.
    a.fleet.cart = { ...a.fleet.cart, position: { x: spout.x, y: 1, z: spout.z }, grainLoad: 100, grainType: "corn" };
    expect(trailerUnderSpout(a, a.fleet.combo, spout, "wheat")).toBeNull();
    expect(NO_TRAILER).toBe("Drive beside a trailer to unload.");
  });
  it("moves grain from the tank to the trailer, a bit at a time", () => {
    const a = world();
    const r = pourGrain(a, "combo", "cart", 900);
    expect(r.moved).toBe(900);
    expect(r.adventure.fleet.combo.grainLoad).toBe(3100);
    expect(r.adventure.fleet.cart).toMatchObject({ grainLoad: 900, grainType: "wheat" });
    const all = pourGrain(r.adventure, "combo", "cart", 99999);
    expect(all.adventure.fleet.combo).toMatchObject({ grainLoad: 0, grainType: null });
    expect(all.adventure.fleet.cart.grainLoad).toBe(4000);
  });
  it("leaves a straw swath behind the combine and a grass windrow behind the mower", () => {
    clearHarvestFx();
    for (let i = 0; i < 20; i++) harvestCut(0, i * 0.6, 0, 6);
    const straw = harvestFx.pieces.filter((p) => p.kind === "straw");
    expect(straw.length).toBeGreaterThan(5);
    // Behind the machine, not under the header.
    expect(straw[0].z).toBeLessThan(0);
    for (let i = 0; i < 10; i++) mowCut(50, i * 2, 0);
    expect(harvestFx.pieces.some((p) => p.kind === "hay")).toBe(true);
    for (let i = 0; i < MAX_SWATH + 50; i++) mowCut(100 + i * 2, 0, 0);
    expect(harvestFx.pieces.length).toBe(MAX_SWATH);
  });
});

describe("thicker grass", () => {
  it("is much thicker near you, within a budget phones can draw", () => {
    // It was about 5.7 blades a square meter (6,000 clumps of 3 in a 56 m square).
    expect(bladesPerSquareMeter()).toBeGreaterThan(5.7 * 4);
    expect(bladesPerSquareMeter(true)).toBeGreaterThan(3.4 * 4);
    expect(grassVertices()).toBeLessThanOrEqual(350_000);
    expect(grassVertices(true)).toBeLessThanOrEqual(160_000);
  });
  it("keeps sensible rings, heights and a clear mowed height", () => {
    for (const ring of [NEAR_GRASS.outer, NEAR_GRASS.inner]) {
      expect(ring.radius).toBeLessThanOrEqual(ring.span / 2);
      expect(ring.touch).toBeLessThanOrEqual(ring.desktop);
    }
    expect(NEAR_GRASS.inner.radius).toBeLessThan(NEAR_GRASS.outer.radius);
    expect(NEAR_GRASS.blades).toBeGreaterThanOrEqual(3);
    expect(NEAR_GRASS.blades).toBeLessThanOrEqual(6);
    const tallest = (NEAR_GRASS.height.min + NEAR_GRASS.height.range) * NEAR_GRASS.height.tallBoost;
    expect(tallest).toBeLessThan(1.3);
    expect(NEAR_GRASS.height.min).toBeGreaterThan(0.2);
    expect(NEAR_GRASS.mowedHeight).toBeLessThan(0.5);
  });
});
