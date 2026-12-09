/**
 * Hank: "With the toy hauler camper, you should be able to go to the back of
 * it and click 'Open Vault.' ... When you click 'Put the rest of the way
 * down,' it will put the back of the trailer all the way down. Then you can
 * drive up to two cars into the toy hauler."
 */
import { describe, expect, it } from "vitest";
import { createAdventureProgress, type AdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import { adventureSchema } from "../lib/adventureSchema";
import { migrateAdventure } from "../lib/migration";
import { advanceTrailer } from "../lib/activities";
import { RV_TRAILER_SPECS } from "../lib/rvTownData";
import {
  CLOSE_BLOCKED,
  clampToGarage,
  doorAngle,
  FLOOR_Y,
  FULL,
  fitsToyHauler,
  GARAGE_FRONT_Z,
  haulerButtons,
  haulerToWorld,
  loadToyHauler,
  parkedInside,
  pressVault,
  REAR_Z,
  cargoSlots,
  NO_ROOM,
  TOO_BIG,
  TOY_HAULER,
  unloadToyHauler,
  VAULT_LABELS,
  isToyHaulerCommand,
  TOY_HAULER_COMMANDS,
  vaultActions,
  worldToHauler,
  haulerBoxes,
  standingHeight,
  STEP_RISE,
  STEP_RUN,
  WALKABLE_SLOPE,
  RAMP_SLOPE,
  type HaulerPose,
} from "../lib/toyHauler";

const ride = (id: string, type: string, x = 0, z = 0): FleetVehicle => ({
  id, type, position: { x, y: 1, z }, heading: 0, paint: "#888888", speedUpgrade: 0, mud: 0, cargo: [], hitch: null, parked: true,
  purchasePrice: 0, capacity: 0, cornLoad: 0, parts: [], logLoad: 0, rackChainsaw: false, damage: 0, wear: 0, hours: 0, grainLoad: 0, grainType: null,
});
function world(): AdventureProgress {
  const a = createAdventureProgress();
  a.fleet = {
    hauler: ride("hauler", "toyhauler", 100, 100),
    atv1: ride("atv1", "atv", 100, 80),
    tesla1: ride("tesla1", "tesla", 104, 80),
    utv1: ride("utv1", "utv", 96, 80),
    truck1: ride("truck1", "truck", 90, 80),
    monster1: ride("monster1", "monster", 85, 80),
    pickup: ride("pickup", "truck", 100, 120),
  };
  a.activeVehicleId = "atv1";
  return a;
}
const pose: HaulerPose = { x: 100, y: 2, z: 100, heading: 0.7 };

describe("toy hauler", () => {
  it("is a long 46-foot camper with a two-ride garage, ramp door and floor about a meter up", () => {
    expect(RV_TRAILER_SPECS.toyhauler.length).toBeGreaterThanOrEqual(13);
    expect(RV_TRAILER_SPECS.toyhauler.length).toBeLessThanOrEqual(14.5);
    expect(TOY_HAULER.capacity).toBe(2);
    expect(TOY_HAULER.floor).toBeCloseTo(0.95, 2);
    // Two 4.7 m Teslas fit nose to tail.
    expect(TOY_HAULER.garageDepth).toBeGreaterThanOrEqual(2 * 4.7);
    expect(GARAGE_FRONT_Z).toBeLessThan(TOY_HAULER.length / 2);
  });

  it("opens in Hank's order: Open Vault, then Put the rest of the way down, then Close Vault", () => {
    expect(VAULT_LABELS).toEqual({ open: "📦 Open Vault", down: "⬇️ Put the rest of the way down", close: "⬆️ Close Vault" });
    expect(vaultActions("closed")).toEqual(["open"]);
    expect(vaultActions("patio")).toEqual(["down", "close"]);
    expect(vaultActions("ramp")).toEqual(["close"]);
    const patio = pressVault("closed", "open");
    expect(patio).toMatchObject({ state: "patio" });
    const ramp = pressVault("patio", "down");
    expect(ramp).toMatchObject({ state: "ramp" });
    expect(pressVault("ramp", "close")).toMatchObject({ state: "closed" });
    expect(pressVault("patio", "close")).toMatchObject({ state: "closed" });
    // Out of order says what to do first.
    expect(pressVault("closed", "down")).toEqual({ error: "Tap 📦 Open Vault first!" });
    // A double tap (the same button again) does nothing, and never says "not ready".
    expect(pressVault("patio", "open")).toEqual({ state: "patio", message: null });
    expect(pressVault("ramp", "open")).toEqual({ state: "ramp", message: null });
    expect(pressVault("ramp", "down")).toEqual({ state: "ramp", message: null });
    expect(pressVault("closed", "close")).toEqual({ state: "closed", message: null });
    // The door: up when shut, flat for the patio, sloped to the ground as a ramp.
    expect(doorAngle("closed")).toBeCloseTo(Math.PI / 2);
    expect(doorAngle("patio")).toBe(0);
    expect(Math.sin(-doorAngle("ramp")) * TOY_HAULER.door).toBeCloseTo(TOY_HAULER.floor, 5);
    // The bar shows the steps in that order too.
    const a = world();
    expect(haulerButtons(a.fleet.hauler, "patio", a.fleet).map((b) => b.label)).toEqual(["⬇️ Put the rest of the way down", "⬆️ Close Vault"]);
  });

  it("only sends actions the runtime handles (and never the Cybertruck's)", () => {
    const a = world();
    a.fleet.hauler = { ...a.fleet.hauler, cargo: ["atv1"] };
    for (const state of ["closed", "patio", "ramp"] as const)
      for (const b of haulerButtons(a.fleet.hauler, state, a.fleet)) {
        expect(b.action.startsWith("toyhauler:"), b.action).toBe(true);
        expect(isToyHaulerCommand(b.action.slice("toyhauler:".length)), b.action).toBe(true);
        expect(JSON.parse(b.payload).id).toBe("hauler");
      }
    for (const action of Object.keys(VAULT_LABELS)) expect(isToyHaulerCommand(action)).toBe(true);
    expect([...TOY_HAULER_COMMANDS].sort()).toEqual(["close", "down", "driveout", "open", "unload"]);
  });

  it("won't close on a ride sitting on the ramp", () => {
    expect(pressVault("ramp", "close", true)).toEqual({ error: CLOSE_BLOCKED });
  });

  it("fits any car: pickups, the Cybertruck, every Tesla, sports cars, UTVs, ATVs, bikes and the army jeep", () => {
    for (const t of ["truck", "cybertruck", "kingofsea", "tesla", "teslax", "teslay", "lambo", "muscle", "racecar", "utv", "atv", "moto", "mtb", "army-humvee"])
      expect(fitsToyHauler(t), t).toBe(true);
  });

  it("only refuses the giants, with a kind tip", () => {
    for (const t of ["monster", "semi", "firetruck", "tractor", "bigtractor", "combine", "classa", "rv", "army-tank", "army-truck", "army-attackheli", "yacht", "toyhauler"])
      expect(fitsToyHauler(t), t).toBe(false);
    expect(TOO_BIG).toBe("Too tall for the toy hauler door! Try a flatbed trailer. 🚚");
    expect(loadToyHauler(world(), "hauler", "monster1")).toMatchObject({ ok: false, message: TOO_BIG });
  });

  it("a pickup takes most of the garage: an ATV still fits beside it, a Tesla doesn't", () => {
    let a = world();
    const truck = loadToyHauler(a, "hauler", "truck1");
    expect(truck).toMatchObject({ ok: true });
    expect(truck.message).toMatch(/Loaded! 1\/2.*Room for an ATV/);
    a = truck.adventure;
    expect(loadToyHauler(a, "hauler", "tesla1")).toMatchObject({ ok: false, message: NO_ROOM });
    expect(loadToyHauler(a, "hauler", "atv1")).toMatchObject({ ok: true, message: "🚗 Loaded! 2/2 in the toy hauler" });
    // Parked nose to tail, inside the garage, not overlapping.
    const [z0, z1] = cargoSlots(["truck", "atv"]);
    expect(z0 + 6.35 / 2).toBeLessThanOrEqual(GARAGE_FRONT_Z);
    expect(z1 + 2.3 / 2).toBeLessThan(z0 - 6.35 / 2);
    expect(z1 - 2.3 / 2).toBeGreaterThan(REAR_Z);
  });

  it("holds two rides: loaded 1/2, 2/2, then full; big trucks are too big", () => {
    let a = world();
    const one = loadToyHauler(a, "hauler", "atv1");
    expect(one).toMatchObject({ ok: true, message: "🚗 Loaded! 1/2 in the toy hauler" });
    expect(one.adventure.activeVehicleId).toBeNull();
    a = one.adventure;
    const two = loadToyHauler(a, "hauler", "tesla1");
    expect(two).toMatchObject({ ok: true, message: "🚗 Loaded! 2/2 in the toy hauler" });
    a = two.adventure;
    expect(a.fleet.hauler.cargo).toEqual(["atv1", "tesla1"]);
    expect(loadToyHauler(a, "hauler", "utv1")).toMatchObject({ ok: false, message: FULL });
    expect(FULL).toBe("The toy hauler is full! (2/2)");
    expect(loadToyHauler(world(), "hauler", "monster1")).toMatchObject({ ok: false, message: TOO_BIG });
  });

  it("keeps its rides when towed, saved and loaded again", () => {
    let a = world();
    a = loadToyHauler(a, "hauler", "atv1").adventure;
    a = loadToyHauler(a, "hauler", "tesla1").adventure;
    // Towing moves the hauler; the rides ride along inside.
    const towed = advanceTrailer(a.fleet.pickup, a.fleet.hauler, 0.5);
    expect(towed.cargo).toEqual(["atv1", "tesla1"]);
    a = { ...a, fleet: { ...a.fleet, hauler: towed } };
    const saved = JSON.parse(JSON.stringify(adventureSchema.parse(a)));
    const back = migrateAdventure(saved);
    expect(back.fleet.hauler.cargo).toEqual(["atv1", "tesla1"]);
    expect(back.fleet.atv1).toBeTruthy();
  });

  it("unloads a ride out behind the ramp, or into its slot to drive out", () => {
    let a = world();
    a = loadToyHauler(a, "hauler", "atv1").adventure;
    a = loadToyHauler(a, "hauler", "tesla1").adventure;
    const out = unloadToyHauler(a, "hauler", "atv1", pose, "ramp");
    expect(out.ok).toBe(true);
    expect(out.adventure.fleet.hauler.cargo).toEqual(["tesla1"]);
    const local = worldToHauler(pose, out.adventure.fleet.atv1.position.x, 0, out.adventure.fleet.atv1.position.z, { x: 0, y: 0, z: 0 });
    expect(local.z).toBeLessThan(REAR_Z - TOY_HAULER.door);
    const drive = unloadToyHauler(a, "hauler", "tesla1", pose, "slot");
    const at = worldToHauler(pose, drive.adventure.fleet.tesla1.position.x, drive.adventure.fleet.tesla1.position.y, drive.adventure.fleet.tesla1.position.z, { x: 0, y: 0, z: 0 });
    expect(at.z).toBeCloseTo(cargoSlots(["atv", "tesla"])[1], 5);
    expect(at.y).toBeGreaterThan(FLOOR_Y);
    expect(drive.adventure.fleet.hauler.cargo).toEqual(["atv1"]);
    expect(unloadToyHauler(a, "hauler", "utv1", pose, "ramp").ok).toBe(false);
  });

  it("is walkable: gentle steps up to the patio, the patio into the garage, and the ramp, with no gaps", () => {
    // Steps you see: about 19 cm up and 20 cm along; the slope under them is easy to climb.
    expect(STEP_RISE).toBeLessThanOrEqual(0.2);
    expect(Math.atan2(TOY_HAULER.floor, STEP_RUN)).toBeLessThan(WALKABLE_SLOPE - 0.2);
    expect(RAMP_SLOPE).toBeLessThan(WALKABLE_SLOPE);
    for (const state of ["patio", "ramp"] as const) {
      const boxes = haulerBoxes(state, []);
      // Walk from the ground behind the trailer, up and in, to the front wall.
      let last: number = TOY_HAULER.ground;
      const start = REAR_Z - TOY_HAULER.door - STEP_RUN - 0.5;
      for (let z = start; z < GARAGE_FRONT_Z - 0.3; z += 0.05) {
        const h = standingHeight(boxes, 0, z, last + 0.4) ?? TOY_HAULER.ground;
        expect(Math.abs(h - last), `${state} at z ${z.toFixed(2)}`).toBeLessThan(0.12);
        last = h;
      }
      expect(last).toBeCloseTo(FLOOR_Y, 2);
    }
  });

  it("has a solid garage floor, walls and roof, so you never fall through", () => {
    for (const state of ["closed", "patio", "ramp"] as const) {
      const boxes = haulerBoxes(state, ["atv"]);
      const names = boxes.map((b) => b.name);
      expect(names).toEqual(expect.arrayContaining(["floor", "wall-left", "wall-right", "roof", "living", "ride-0"]));
      // Floor everywhere in the garage, at floor height.
      for (let z = REAR_Z + 0.1; z < GARAGE_FRONT_Z; z += 0.5)
        for (const x of [-1.0, 0, 1.0]) expect(standingHeight(boxes.filter((b) => b.name === "floor"), x, z)).toBeCloseTo(FLOOR_Y, 3);
      // The walls reach from below the floor to the roof.
      const wall = boxes.find((b) => b.name === "wall-left")!;
      expect(wall.pos[1] - wall.half[1]).toBeLessThan(FLOOR_Y);
      expect(wall.pos[1] + wall.half[1]).toBeGreaterThan(FLOOR_Y + TOY_HAULER.headroom);
    }
    expect(haulerBoxes("closed", []).some((b) => b.name === "door")).toBe(true);
    // You can stand on the roof of the living area too.
    expect(standingHeight(haulerBoxes("closed", []), 0, GARAGE_FRONT_Z + 2)).toBeCloseTo(TOY_HAULER.ground + TOY_HAULER.height, 2);
  });

  it("parks a ride once it's all the way in, and keeps the camera under the roof", () => {
    const half = 1.15;
    expect(parkedInside({ x: 0, y: FLOOR_Y + 0.6, z: REAR_Z + half + 0.3 }, half, 1)).toBe(true);
    expect(parkedInside({ x: 0, y: FLOOR_Y + 0.6, z: REAR_Z + half - 0.4 }, half, 1)).toBe(false);
    expect(parkedInside({ x: 0, y: FLOOR_Y + 0.6, z: REAR_Z + 3 }, half, 8)).toBe(false);
    const inside = haulerToWorld(pose, 0.3, FLOOR_Y + 6, REAR_Z + 3);
    const cam = clampToGarage({ ...inside }, pose);
    const l = worldToHauler(pose, cam.x, cam.y, cam.z, { x: 0, y: 0, z: 0 });
    expect(l.y).toBeLessThan(FLOOR_Y + TOY_HAULER.headroom);
    // Behind the open door the camera is free.
    const behind = haulerToWorld(pose, 0, FLOOR_Y + 6, REAR_Z - 4);
    expect(clampToGarage({ ...behind }, pose)).toEqual(behind);
  });
});
