/**
 * Hank, after #103 went live: "It still doesn't let the Humvee get on the
 * trailer or pull the trailer."
 *
 * Every ride and trailer here is made the way a kid gets it: the Humvee from
 * Army Sportsmanship (buyArmyItem) or with the whole army base (buyArmyBase),
 * every trailer from the store that sells it (buyOffer / buyAtRvTown).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  advanceTrailer,
  couplerPoint,
  hitchPointFor,
  hitchPosition,
  loadOrUnload,
  toggleHitch,
  withLiveRide,
} from "../lib/activities";
import { buyArmyBase, buyArmyItem } from "../lib/armyEconomy";
import { MILITARY, isArmyGround } from "../lib/armyCatalog";
import { createAdventureProgress, type AdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import { STORE_CATALOGS, isTrailer } from "../lib/catalog";
import { buyOffer, type EconomyProgress } from "../lib/economy";
import { trailerInteraction } from "../lib/interactions";
import { isTent } from "../lib/rvTownData";
import { isGooseneckTrailer } from "../lib/gooseneck";
import {
  atRampFoot,
  cantLoad,
  rampFoot,
  worldToHauler,
  type HaulerPose,
} from "../lib/toyHauler";
import { RAMP_SLOPE, REAR_Z, TOY_HAULER } from "../lib/toyHaulerShape";

const RICH = 50_000_000;
const start = (): EconomyProgress => ({
  money: RICH,
  totalEarned: 0,
  ownedVehicles: ["atv"],
  adventure: createAdventureProgress(),
});
const newIds = (before: AdventureProgress, after: AdventureProgress) =>
  Object.keys(after.fleet).filter((id) => !before.fleet[id]);

/** The Humvee bought at Army Sportsmanship, and the ones that come with the base. */
function boughtHumvees(): { how: string; p: EconomyProgress; id: string }[] {
  const out: { how: string; p: EconomyProgress; id: string }[] = [];
  const p0 = start();
  const shop = buyArmyItem(p0, "mil:army-humvee");
  if (!shop.ok) throw new Error(shop.message);
  const shopP = { ...p0, ...shop.patch };
  out.push({ how: "Army Sportsmanship", p: shopP, id: newIds(p0.adventure, shopP.adventure)[0] });
  const base = buyArmyBase(start());
  if (!base.ok) throw new Error(base.message);
  const baseP = { ...start(), ...base.patch };
  for (const id of Object.keys(baseP.adventure.fleet).filter((k) => baseP.adventure.fleet[k].type === "army-humvee"))
    out.push({ how: `army base (${id})`, p: baseP, id });
  return out;
}

/** Every trailer a store sells (tents are pitched, a plow is a blade: not towed). */
const TRAILER_OFFERS = Object.values(STORE_CATALOGS)
  .flat()
  .filter((o) => isTrailer(o.rideType ?? o.key) && !isTent(o.rideType ?? o.key) && (o.rideType ?? o.key) !== "plow");
/** Hank: only a pickup with a gooseneck pulls a fifth-wheel or the toy hauler. */
const BUMPER_PULL = TRAILER_OFFERS.filter((o) => !isGooseneckTrailer(o.rideType ?? o.key));
const GOOSENECK = TRAILER_OFFERS.filter((o) => isGooseneckTrailer(o.rideType ?? o.key));

/** Buy one trailer at its store, then park the Humvee so its ball is 1 m short of the coupler. */
function humveeBackedUpTo(p: EconomyProgress, humveeId: string, offerId: string) {
  const bought = buyOffer(p, offerId, { x: 0, y: 0, z: -30 });
  if (!bought.ok) throw new Error(`${offerId}: ${bought.message}`);
  const a = structuredClone(bought.patch.adventure);
  const trailerId = newIds(p.adventure, a).find((id) => isTrailer(a.fleet[id].type))!;
  const trailer = a.fleet[trailerId];
  trailer.position = { x: 0, y: 0, z: -30 };
  trailer.heading = 0;
  // Out of the way of the trailer: every other ride parks far off.
  for (const v of Object.values(a.fleet)) if (v.id !== trailerId && v.id !== humveeId) v.position = { x: 500, y: 0, z: 500 };
  const hv = a.fleet[humveeId];
  hv.heading = 0;
  hv.position = { x: 0, y: 0, z: 0 };
  const ball = hitchPointFor(hv, trailer),
    coupler = couplerPoint(trailer);
  a.activeVehicleId = humveeId;
  hv.parked = false;
  const live = { x: coupler.x - ball.x, y: 0, z: coupler.z - ball.z + 1, heading: 0 };
  return { a: withLiveRide(a, live), trailerId, live };
}

describe("Hank: the Humvee pulls every bumper-pull trailer (bought the way a kid buys it)", () => {
  const humvees = boughtHumvees();

  it("finds the Humvees a kid can own, and every trailer a store sells", () => {
    expect(humvees.length).toBeGreaterThanOrEqual(3);
    for (const h of humvees) expect(h.p.adventure.fleet[h.id].type).toBe("army-humvee");
    const types = new Set(TRAILER_OFFERS.map((o) => o.rideType ?? o.key));
    for (const t of ["trailer", "megatrailer", "boattrailer", "camper", "fifthwheel", "toyhauler", "silverstream"]) expect(types).toContain(t);
    expect(GOOSENECK.map((o) => o.rideType ?? o.key).sort()).toEqual(["fifthwheel", "toyhauler"]);
  });

  for (const h of humvees)
    for (const offer of GOOSENECK)
      it(`the ${h.how} Humvee is kindly refused the ${offer.label}: only a pickup's gooseneck pulls it`, () => {
        const { a } = humveeBackedUpTo(h.p, h.id, offer.id);
        expect(trailerInteraction(a, "vehicle")?.label).toMatch(/needs a pickup/);
        const tried = toggleHitch(a, h.id);
        expect(tried.adventure.fleet[h.id].hitch).toBeNull();
        expect(tried.message).toMatch(/needs a pickup truck with a gooseneck hitch/);
      });

  it("no army ride pulls a fifth-wheel or the toy hauler", () => {
    const h = humvees[0];
    for (const offer of GOOSENECK)
      for (const type of MILITARY.filter((x) => isArmyGround(x.type)).map((x) => x.type)) {
        const { a } = humveeBackedUpTo(h.p, h.id, offer.id);
        a.fleet[h.id] = { ...a.fleet[h.id], type };
        const tried = toggleHitch(a, h.id);
        expect(tried.adventure.fleet[h.id].hitch, `${type} + ${offer.id}`).toBeNull();
        expect(tried.message).toMatch(/needs a pickup|Back up/);
      }
  });

  for (const h of humvees)
    for (const offer of BUMPER_PULL)
      it(`the ${h.how} Humvee hitches and tows the ${offer.label} (${offer.id})`, () => {
        const { a, trailerId, live } = humveeBackedUpTo(h.p, h.id, offer.id);
        expect(trailerInteraction(a, "vehicle")?.label).toBe("Hitch to trailer");
        const hitched = toggleHitch(a, h.id);
        expect(hitched.message).not.toMatch(/needs a pickup|Enter a land vehicle|Back up/);
        expect(hitched.adventure.fleet[h.id].hitch).toBe(trailerId);
        // Coupled on the Humvee's own bumper ball, a real length behind it.
        const placed = hitched.adventure.fleet[trailerId];
        const ball = hitchPointFor(hitched.adventure.fleet[h.id], placed);
        expect(ball).toEqual(hitchPosition(hitched.adventure.fleet[h.id]));
        const coupler = couplerPoint(placed);
        expect(Math.hypot(ball.x - coupler.x, ball.z - coupler.z)).toBeLessThan(1e-6);
        // Drive 5 m: the trailer follows.
        const moved = { ...hitched.adventure.fleet[h.id], position: { x: live.x, y: 0, z: live.z + 5 } };
        let t = placed;
        for (let i = 0; i < 30; i += 1) t = advanceTrailer(moved, t, 1 / 30);
        expect(t.position.z - placed.position.z).toBeCloseTo(5, 1);
      });
});

describe("Hank: the Humvee gets on every trailer that carries rides", () => {
  const humvees = boughtHumvees();
  const carriers = TRAILER_OFFERS.filter((o) => (o.capacity ?? 0) > 0);

  it("the stores sell the trailers that carry rides", () => {
    expect(carriers.map((o) => o.rideType ?? o.key).sort()).toEqual(expect.arrayContaining(["boattrailer", "megatrailer", "trailer"]));
  });

  for (const h of humvees)
    for (const offer of carriers)
      it(`the ${h.how} Humvee loads onto the ${offer.label} (${offer.id})`, () => {
        const bought = buyOffer(h.p, offer.id, { x: 0, y: 0, z: -4 });
        if (!bought.ok) throw new Error(bought.message);
        const a = structuredClone(bought.patch.adventure);
        const trailerId = newIds(h.p.adventure, a).find((id) => isTrailer(a.fleet[id].type))!;
        a.fleet[trailerId].position = { x: 0, y: 0, z: -4 };
        a.fleet[h.id].position = { x: 3, y: 0, z: -4 };
        a.fleet[h.id].parked = false;
        a.activeVehicleId = h.id;
        const r = loadOrUnload(a, { x: 3, y: 0, z: -4 }, h.id);
        expect(r.message).toMatch(/Vehicle loaded/);
        expect(r.adventure.fleet[trailerId].cargo).toContain(h.id);
        expect(r.exitVehicle).toBe(true);
      });
});

describe("Hank: the Humvee drives into the toy hauler", () => {
  // The hauler faces +x; its ramp is down behind it.
  const pose: HaulerPose = { x: 100, y: 0.56, z: 50, heading: Math.PI / 2 };
  const HALF = 4.9 / 2;
  const rampFootZ = REAR_Z - TOY_HAULER.door * Math.cos(RAMP_SLOPE);
  const local = (x: number, z: number) => worldToHauler(pose, x, 0, z, { x: 0, y: 0, z: 0 });
  /** A Humvee lined up behind the hauler, its nose `gap` m short of the ramp's foot. */
  const behind = (gap: number, sideways = 0) => {
    const z = rampFootZ - gap - HALF;
    return { x: pose.x + z * Math.sin(pose.heading) + sideways * Math.cos(pose.heading), z: pose.z + z * Math.cos(pose.heading) - sideways * Math.sin(pose.heading) };
  };

  it("the Humvee fits the garage; the big army rides are told kindly", () => {
    const hauler = { cargo: [] } as unknown as FleetVehicle;
    const a = { fleet: {} } as unknown as AdventureProgress;
    expect(cantLoad(a, hauler, "army-humvee")).toBeNull();
    expect(cantLoad(a, hauler, "army-tank")).toMatch(/./);
    expect(cantLoad(a, hauler, "army-truck")).toMatch(/./);
  });

  it("driving square into the lowered ramp parks it inside (it cannot climb like a car)", () => {
    // Pushed up against the ramp: the nose is on the ramp.
    const at = behind(-0.4);
    expect(atRampFoot(local(at.x, at.z), HALF, 0, 1.2)).toBe(true);
    // Backing in works too.
    expect(atRampFoot(local(at.x, at.z), HALF, Math.PI, -1.2)).toBe(true);
  });

  it("not when it is still on its way, crooked, beside the ramp, too fast, or driving away", () => {
    const far = behind(3);
    expect(atRampFoot(local(far.x, far.z), HALF, 0, 1.2)).toBe(false);
    const at = behind(-0.4);
    expect(atRampFoot(local(at.x, at.z), HALF, 1.0, 1.2)).toBe(false);
    const side = behind(-0.4, 2.5);
    expect(atRampFoot(local(side.x, side.z), HALF, 0, 1.2)).toBe(false);
    expect(atRampFoot(local(at.x, at.z), HALF, 0, 6)).toBe(false);
    expect(atRampFoot(local(at.x, at.z), HALF, 0, -1)).toBe(false);
    expect(atRampFoot(local(at.x, at.z), HALF, 0, 0)).toBe(false);
  });

  it("a Humvee set down behind the ramp (Unload) and driven off is never pulled back in", () => {
    const foot = rampFoot(pose);
    // Unloaded rides face away from the trailer and drive off forward.
    expect(atRampFoot(local(foot.x, foot.z), HALF, Math.PI, 1.5)).toBe(false);
    expect(atRampFoot(local(foot.x, foot.z), HALF, Math.PI, 0)).toBe(false);
  });

  it("the game parks army rides from the ramp, draws them in the garage, and drives them out down the ramp", () => {
    const runtime = readFileSync(join(__dirname, "..", "components", "ToyHaulerRuntime.tsx"), "utf8");
    expect(runtime).toMatch(/atRampFoot\(/);
    expect(runtime).toMatch(/isArmyGround\(ride\.type\)/);
    expect(runtime).toMatch(/isArmyGround\([^)]*\) \? "ramp" : "slot"/);
    const model = readFileSync(join(__dirname, "..", "components", "ToyHaulerModel.tsx"), "utf8");
    expect(model).toMatch(/<ArmyModel/);
    expect(isArmyGround("army-humvee")).toBe(true);
  });
});
